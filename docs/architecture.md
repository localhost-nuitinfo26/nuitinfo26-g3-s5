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

L’interface React (`frontend/src/`) est compilée dans `frontend/dist/` et servie sur la même origine que l’API. Son jeton et son expiration restent dans le stockage de session de l’onglet pour permettre un rechargement ; aucun dossier ni mot de passe n’y est stocké. Les préférences sont dans localStorage. Une expiration pendant une saisie ouvre une fenêtre de reconnexion sans supprimer le formulaire. L’ancienne interface sous `backend/static/` reste disponible avec `FRONTEND_ENABLED=false` et garde son jeton uniquement en mémoire.

Le client React recharge les données après chaque mutation et vérifie les changements toutes les cinq secondes lorsque la page est visible. Les permissions `pending_actions` et choix d’acteurs démo viennent du serveur. La table `onboarding_steps` persiste la checklist du collaborateur avec une clé composée `(user_id, key)` ; chaque changement réel ajoute un événement au journal append-only. Les nouveaux tests navigateur sont dans `tests/react/`.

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
    PENDING_IT_CHECK --> REJECTED: IT, motif obligatoire
    ON_HOLD_HARDWARE --> ACCOUNT_PROVISIONED: IT, resolution CAPEX
    ON_HOLD_HARDWARE --> REJECTED: IT, motif obligatoire
    ACCOUNT_PROVISIONED --> REJECTED: IT, motif obligatoire
    ACCOUNT_PROVISIONED --> ACTIVE: IT, activation
    ACTIVE --> OFFBOARDING_INITIATED: RH, depart
    OFFBOARDING_INITIATED --> MAILBOX_MONITORING: date cible, job
    MAILBOX_MONITORING --> REMINDER_SENT: rappel a J-3 ou moins
    REMINDER_SENT --> CLOSED: deux confirmations
    CLOSED --> [*]
```

`REQUESTED` est transitoire dans la transaction de création ; l’API renvoie `PENDING_IT_CHECK`. Le matériel accepté mène à `ACCOUNT_PROVISIONED` ; l’IT peut aussi refuser avec un motif obligatoire, ou placer la demande en pause avec le motif matériel. `OFFBOARDING_INITIATED` reste l’état du dossier jusqu’à la date de départ. Le job périodique passe ensuite à `MAILBOX_MONITORING` et révoque les sessions. Le rappel préalable fait passer à `REMINDER_SENT`; avant cela, les confirmations de clôture sont refusées. Une première confirmation ajoute une trace, sans changer nécessairement l’état du dossier. La deuxième déclenche `CLOSED`.

## Étape 4 — Associer traitements, droits et notifications

| Traitement | Acteur | Destinataires et effet |
| --- | --- | --- |
| Demande d’arrivée | HR | IT active : action requise |
| Matériel absent | IT | RH actives et manager affecté : motif, blocage et référence CAPEX |
| Matériel prêt ou blocage résolu | IT | IT, RH et manager : compte approuvé, prêt à activer |
| Refus | IT | RH et manager : décision et motif d’audit |
| Activation | IT | Collaborateur, RH, IT et manager : résumé structuré, identifiant, rôle applicatif et prochaines étapes |
| Départ planifié | HR | IT, RH et manager : date cible, durée de conservation et finalité/base légale |
| Départ effectif | SYSTEM | À la date cible : accès révoqué, suivi de conservation démarré |
| Rappel planifié | SYSTEM | IT active et manager : avertissement avant l’échéance |
| Rappel forcé en démo | IT ou HR | Même avertissement ; audit avec acteur humain |
| Confirmation de clôture | IT ou manager affecté | Audit de chaque confirmation ; résumé aux deux parties quand CLOSED |

La sélection des opérateurs IT/RH porte sur tous les comptes actifs du rôle, pas sur une région ou un département. Chaque destinataire reçoit un message dans sa langue FR/EN et son fuseau. Aucun mot de passe ne figure dans le message.

## Étape 5 — Lire les traitements automatiques

1. Le planificateur externe lance `send-reminders`.
2. Le moteur passe les dossiers `OFFBOARDING_INITIATED` dont la date de départ est atteinte à `MAILBOX_MONITORING`, révoque leurs sessions et notifie les parties.
3. Il sélectionne les dossiers de suivi dont la fin de conservation est dans trois jours ou moins, y compris les échéances dépassées.
4. Il passe ces dossiers en `REMINDER_SENT`, ajoute l’audit SYSTEM et les notifications, puis valide la transaction. Un second passage ne renvoie pas les mêmes rappels.

Les routes de démonstration forcent respectivement la prise d’effet d’un départ et le rappel sans avancer l’horloge ni modifier l’échéance. Le stockage de messagerie étant simulé, aucun fournisseur externe ne supprime les données ; `CLOSED` trace la clôture locale.

## Étape 6 — Retrouver les scénarios de validation

Le [tutoriel](tutoriel-api.md) montre le parcours manuel. Les tests automatisés couvrent les rôles, la confidentialité, le parcours complet, les dates, les sessions révoquées, les écritures concurrentes et l’annulation d’une transition si ses notifications ne peuvent être préparées.

Retour au [sommaire](README.md).
