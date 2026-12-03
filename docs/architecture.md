# Architecture et traitements du backend

Ce document complète les modèles de données par le chemin d’une requête et les règles du cycle de vie. Les liens pointent vers les modules existants ; déplacer la documentation ne déplace pas ces modules.

## Étape 1 — Identifier les responsabilités

| Module | Responsabilité |
| --- | --- |
| [app.py](../backend/app.py) | Fabrique Flask, configuration, erreurs JSON, commandes CLI et lancement Waitress |
| [database.py](../backend/database.py) | Moteur SQLAlchemy, paramètres SQLite, session par requête |
| [models.py](../backend/models.py) | Tables, contraintes, énumérations et type UTC |
| [schemas.py](../backend/schemas.py) | Validation des entrées avec Pydantic |
| [auth.py](../backend/auth.py) | Connexion, jetons opaques, vérification d’état, limitation des tentatives |
| [routes.py](../backend/routes.py) | Routes HTTP, visibilité des dossiers, sérialisation et commit |
| [workflow_engine.py](../backend/workflow_engine.py) | Transitions, permissions métier, audit et notifications |
| [seed.py](../backend/seed.py) | Jeu initial fictif sur une base démo vide |
| [errors.py](../backend/errors.py) | Erreurs métier structurées |
| [tests](../backend/tests/test_workflow.py) | Validation fonctionnelle sur des bases temporaires |
| [index.html](../backend/templates/index.html) | Structure HTML sémantique et fenêtres natives |
| [app.js](../backend/static/app.js) | Interface, appels API, formulaires, focus et gestion de session |
| [i18n.js](../backend/static/i18n.js) | Textes français et anglais de l’interface |
| [app.css](../backend/static/app.css) | Affichage responsive, contrastes, zoom et préférences |
| [tests navigateur](../tests/ui/accessibility.spec.cjs) | Parcours, clavier, reflow et contrôles axe-core |

L’interface est servie sur la même origine que l’API. Le jeton reste en mémoire JavaScript, sans localStorage ni cookie. Seules les préférences de langue et d’affichage sont enregistrées localement. Un rechargement complet demande une nouvelle connexion. Une expiration pendant une saisie ouvre une fenêtre de reconnexion sans supprimer le formulaire existant.

## Étape 2 — Suivre une requête métier

1. Waitress transmet la requête à Flask.
2. Flask ouvre une session de base.
3. Le décorateur d’authentification retrouve le hachage du jeton et vérifie son expiration et l’état ACTIVE de l’acteur.
4. La route valide les champs du JSON, puis passe l’identifiant de l’acteur authentifié au moteur.
5. Le moteur vérifie rôle, état du dossier et manager ; il prépare la mutation, l’audit et les notifications.
6. La route valide la transaction et retourne le profil JSON. En cas d’erreur, le gestionnaire annule la transaction et retourne une erreur structurée.
7. Flask ferme la session.

Le moteur ne fait pas lui-même de commit : un appel depuis la CLI ou un autre composant doit posséder explicitement sa transaction.

## Étape 3 — Lire les états du dossier

```mermaid
stateDiagram-v2
    [*] --> REQUESTED
    REQUESTED --> PENDING_IT_CHECK: demande RH
    PENDING_IT_CHECK --> ON_HOLD_HARDWARE: IT, materiel absent
    PENDING_IT_CHECK --> ACCOUNT_PROVISIONED: IT, materiel disponible
    ON_HOLD_HARDWARE --> ACCOUNT_PROVISIONED: IT, resolution CAPEX
    ACCOUNT_PROVISIONED --> ACTIVE: IT, activation
    ACTIVE --> OFFBOARDING_INITIATED: RH, depart
    OFFBOARDING_INITIATED --> MAILBOX_MONITORING: suivi et revocation
    MAILBOX_MONITORING --> REMINDER_SENT: echeance ou rappel demo
    MAILBOX_MONITORING --> CLOSED: deux confirmations
    REMINDER_SENT --> CLOSED: deux confirmations
    CLOSED --> [*]
```

`REQUESTED` est transitoire dans la transaction de création ; l’API renvoie `PENDING_IT_CHECK`. `OFFBOARDING_INITIATED` est enregistré dans l’audit, puis le dossier passe à `MAILBOX_MONITORING` dans la même transaction. Une première confirmation change un indicateur et ajoute une trace, sans changer nécessairement l’état du dossier. La deuxième confirmation déclenche `CLOSED`.

## Étape 4 — Associer traitements, droits et notifications

| Traitement | Acteur | Destinataires et effet |
| --- | --- | --- |
| Demande d’arrivée | HR | IT active : action requise |
| Matériel absent | IT | RH actives et manager affecté : blocage et référence CAPEX |
| Matériel prêt ou blocage résolu | IT | IT active : compte prêt à activer |
| Activation | IT | Manager affecté : résumé, identifiant, matériel et date locale |
| Départ | HR | IT active et manager : date de fin ; sessions employé révoquées immédiatement |
| Rappel planifié | SYSTEM | IT active et manager : avertissement de clôture |
| Rappel forcé en démo | IT ou HR | Même avertissement ; audit avec acteur humain |
| Confirmation de clôture | IT ou manager affecté | Audit de chaque confirmation ; résumé aux deux parties quand CLOSED |

La sélection des opérateurs IT/RH porte sur tous les comptes actifs du rôle, pas sur une région ou un département. Chaque destinataire reçoit un message dans sa langue FR/EN et son fuseau. Aucun mot de passe ne figure dans le message.

## Étape 5 — Lire les traitements automatiques

1. Le planificateur externe lance `send-reminders`.
2. Le moteur sélectionne les employés `MAILBOX_MONITORING` dont la fin de conservation est au plus tard dans trois jours, y compris les échéances dépassées.
3. Il passe ces dossiers en `REMINDER_SENT`, ajoute l’audit SYSTEM et les notifications.
4. La CLI valide la transaction. Un second passage ne sélectionne plus les mêmes dossiers.

La route de démonstration force la sélection d’un dossier, sans avancer l’horloge ni modifier son échéance. Les confirmations peuvent clôturer un dossier avant sa date de fin : ce comportement suit le périmètre implémenté, et ne constitue pas une politique de conservation externe.

## Étape 6 — Retrouver les scénarios de validation

Le [tutoriel](tutoriel-api.md) montre le parcours manuel. Les tests automatisés couvrent les rôles, la confidentialité, le parcours complet, les dates, les sessions révoquées, les écritures concurrentes et l’annulation d’une transition si ses notifications ne peuvent être préparées.

Retour au [sommaire](README.md).
