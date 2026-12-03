# Ergonomie et accessibilité de Parcours

Référence de conception : **WCAG 2.2 niveau AA**. Dernière vérification locale : 3 décembre 2026. L’interface applique les exigences du document de cadrage du jury, mais ne revendique pas de certification ni de taux de conformité de 100 %. Les tests automatiques couvrent des écrans et parcours déterminés ; les vérifications humaines restantes sont indiquées ci-dessous.

## Étape 1 — Comprendre la réponse au thème

| Besoin du défi | Réponse dans l’application |
| --- | --- |
| Coordination RH, IT et managers | Dossiers filtrés par rôle, prochaines actions et historique |
| Étapes oubliées | Progression détaillée, notifications, compteurs et rappels |
| Blocage matériel | État explicite avec symbole pause, ticket CAPEX et action de reprise |
| Managers internationaux | Interface FR/EN, dates dans le fuseau du compte, notifications localisées |
| Démonstration au jury | Sélecteur de cinq acteurs fictifs et simulation du rappel J−3 |
| Responsabilité de la clôture | Deux validations affichées séparément et confirmation avant action |
| Navigation inclusive | Commandes natives, clavier, focus, erreurs associées aux champs et régions d’annonce |
| Lisibilité adaptable | Thèmes clair/sombre, contraste renforcé, texte 100/115/125 %, espacement et reflow |

La démonstration utilise des sessions réelles pour les comptes fictifs. Le changement de rôle n’est pas une simple modification visuelle : chaque appel métier reste soumis aux contrôles du serveur. L’instance hors démo refuse la route de changement d’acteur.

## Étape 2 — Relier les critères aux mécanismes

| Sujet | Critères WCAG concernés | Implémentation et vérification |
| --- | --- | --- |
| Structure et noms | 1.3.1, 2.4.6, 4.1.2 | Header, nav, main, aside, footer ; titres structurés ; libellés de champs ; scans axe-core |
| Contournement de navigation | 2.4.1 | Lien « Aller au contenu principal » testé au clavier |
| Langue | 3.1.1, 3.1.2 | `html lang` FR/EN ; langue explicite pour les notifications |
| Clavier et absence de piège | 2.1.1, 2.1.2 | Commandes natives ; Tab/Maj+Tab ; boucle dans les fenêtres ; Échap pour fermer |
| Ordre et visibilité du focus | 2.4.3, 2.4.7, 2.4.11 | Focus sur le titre après navigation, sur les erreurs après échec, et retour au déclencheur après fermeture |
| Contrastes | 1.4.3, 1.4.11 | Palette conçue pour 4,5:1 sur le texte courant et 3:1 sur les composants essentiels ; contrôles automatiques clair/sombre et contraste renforcé |
| Informations indépendantes des couleurs | 1.4.1 | Libellés et symboles d’état ; étape actuelle, terminée, bloquée, future ou non requise en texte |
| Agrandissement et reflow | 1.4.4, 1.4.10 | Pas de limite de zoom ; mises en page réorganisées aux petites largeurs ; vérification à 320 pixels avec texte agrandi |
| Espacement | 1.4.12 | Préférence de lecture sans hauteurs fixes sur les textes ; vérification avec espacement renforcé |
| Gestes et cibles | 2.5.1, 2.5.7, 2.5.8 | Aucun glisser-déposer ; commandes et libellés cliquables d’au moins 44 px de haut |
| Identification et correction des erreurs | 3.3.1, 3.3.2, 3.3.3 | Récapitulatif focalisé, liens vers champs, `aria-invalid`, descriptions et alertes |
| Prévention d’action irréversible | 3.3.4 | Avertissement de révocation immédiate et case de confirmation avant départ/clôture |
| Authentification accessible | 3.3.8 | Collage et gestionnaires autorisés ; pas de CAPTCHA ni exercice cognitif ; mot de passe affichable |
| Temps disponible | 2.2.1 | Avertissement à cinq minutes, prolongation explicite de huit heures, reconnexion sans effacer le formulaire courant |
| Messages d’état | 4.1.3 | Annonces polies des actions, résultats filtrés et changements d’acteur ; alertes pour les erreurs |
| Préférences système | Complément ergonomique | Mode sombre et réduction des mouvements respectés ; pas d’animation indispensable |

Cette correspondance décrit des mécanismes concrets, pas une déclaration selon laquelle chaque critère a été audité exhaustivement. Les préférences d’espacement peuvent aider certains lecteurs ; elles ne sont pas présentées comme un traitement ou une garantie pour la dyslexie.

## Étape 3 — Reproduire les tests automatisés

Prérequis : environnement Python installé, Node.js et Microsoft Edge sur Windows. Depuis la racine du dépôt :

```powershell
npm.cmd ci --no-audit --no-fund
npm.cmd run test:ui
.\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v
```

Node et npm ne sont nécessaires qu’aux tests, pas au lancement de l’application Flask. Le suffixe `.cmd` évite la dépendance à la politique d’exécution des scripts PowerShell.

Le test navigateur crée une base temporaire séparée, lance le serveur de test sur `127.0.0.1:5011`, puis l’arrête. Ne pas lancer deux suites simultanément sur ce port. Aucune opération ne vise `instance/iam.db`. L’endpoint d’arrêt existe uniquement dans le module de test, pas dans l’application normale.

Sur un système sans Edge, installer Chromium pour Playwright puis configurer le canal :

```powershell
npx.cmd playwright install chromium
$env:PLAYWRIGHT_CHANNEL = 'chromium'
npm.cmd run test:ui
```

Sur Linux, utiliser `npm`/`npx` et `PLAYWRIGHT_CHANNEL=chromium npm run test:ui`. La configuration choisit automatiquement `.venv/bin/python`.

## Étape 4 — Lire les preuves disponibles

**Résultat du 3 décembre 2026 : 23 tests backend réussis, six scénarios navigateur réussis et aucune violation signalée par les dix-huit scans axe-core.** Le [résumé JSON](verification-accessibilite.json) conserve les écrans, les résultats à examiner, les calculs de contraste et les empreintes des fichiers vérifiés. Les captures montrent [une fiche sur ordinateur](captures/dossier-desktop.png) et [le tableau de bord mobile avec texte agrandi](captures/tableau-mobile.png).

La suite [Playwright](../tests/ui/accessibility.spec.cjs) comporte six scénarios :

1. Connexion, lien d’évitement, erreurs de saisie et boucle de focus d’une fenêtre.
2. Recherche, filtres, préférences, version anglaise et absence de débordement à 1280, 768, 375 et 320 pixels.
3. Cycle réel sur base de test : création RH, blocage matériel, reprise IT, activation, départ, rappel, confirmations IT et manager, lecture des notifications.
4. Réponse 401 simulée pendant une saisie et reconnexion sans perte du formulaire.
5. Changement d’acteur côté serveur, tiroir, retour du focus, thème sombre, contraste et espacement renforcés sur mobile.
6. Ouverture, saisie et annulation d’un formulaire uniquement au clavier.

Dix-huit scans axe-core sont associés à ces scénarios. Ils ciblent les tags `wcag2a`, `wcag2aa`, `wcag21aa`, `wcag22aa` et `best-practice`. Chaque scan joint un JSON contenant les violations, les résultats nécessitant une vérification humaine (`incomplete`) et le nombre de règles réussies. Le rapport complet `test-results/results.json` conserve ces pièces dans les résultats Playwright ; ce dossier est exclu de Git. Les jetons des comptes de test sont réutilisés pour ne pas saturer volontairement le limiteur de connexions ; le parcours métier appelle la vraie API.

Les résultats `incomplete` de cette exécution concernent le contraste de symboles décoratifs et de sélecteurs dont le chevron est dessiné en image de fond. Ils ne sont pas assimilés à des critères automatiquement validés. Pour les sélecteurs, les contrastes texte/fond calculés depuis le CSS sont 14,20:1 en clair, 17,64:1 en clair renforcé, 12,99:1 en sombre et 14,33:1 en sombre renforcé. Les bordures de champs atteignent 3,81:1 en clair et 3,76:1 en sombre. Les symboles sont doublés de texte et masqués aux lecteurs d’écran ; les contrôles visuels des états natifs restent dans la procédure humaine.

Les [23 tests backend](../backend/tests/test_workflow.py) incluent les permissions et transitions, le journal non modifiable, la double confirmation concurrente, les dates et fuseaux, les sessions révoquées, la prolongation et l’interdiction du changement d’acteur hors démo. Ils ne constituent pas des tests de lecteurs d’écran.

## Étape 5 — Effectuer les validations humaines restantes

Ces contrôles doivent être réalisés avant de revendiquer une conformité intégrale. Ils ne sont pas déclarés réalisés par les tests automatiques :

1. **NVDA avec Firefox ou Edge** : parcourir connexion, tableau de bord, création, détails et notifications par titres et repères ; vérifier les noms, descriptions et annonces.
2. **VoiceOver avec Safari** : refaire les parcours essentiels, notamment l’ouverture/fermeture des fenêtres natives, le tiroir et les contrôles de date.
3. **Zoom réel** : vérifier à 200 % puis 400 % le contenu, les commandes, les erreurs, les fenêtres et la position du focus. Une largeur simulée de 320 px ne remplace pas entièrement ce contrôle.
4. **Espacement WCAG personnalisé** : appliquer hauteur de ligne 1,5, espacement des paragraphes 2 fois la taille de police, lettres 0,12 em et mots 0,16 em ; vérifier l’absence de contenu perdu.
5. **Contrastes et focus** : compléter les rapports axe `incomplete`, les états survol/focus, les composants natifs de date, les couleurs forcées et les états désactivés.
6. **Session réelle** : contrôler l’avertissement, sa lecture, la prolongation et la récupération après une véritable expiration, sans automatisation accélérée uniquement.
7. **Utilisateurs** : faire réaliser une arrivée bloquée puis un départ à une personne peu familière du processus ; relever erreurs, hésitations, compréhension des dates et du double accord.
8. **Critères du jury** : confronter les résultats aux critères officiellement publiés du défi et joindre les observations. Le thème « Ergonomie / Accessibilité » ne fournit pas à lui seul un barème de certification WCAG.

Pour chaque observation, consigner navigateur, technologie d’assistance, rôle, étape, résultat attendu, résultat observé et correction. Ne pas enregistrer de mot de passe ni de jeton dans le rapport.

## Étape 6 — Présenter la démonstration au jury

1. Montrer le lien d’évitement et une fenêtre contrôlée entièrement au clavier.
2. Créer une arrivée avec le compte RH, puis passer à IT via le sélecteur démo.
3. Bloquer le matériel : montrer le libellé, le symbole pause, la référence CAPEX et la condition de reprise.
4. Résoudre puis activer. Passer au manager américain pour montrer l’anglais, les dates locales et le résumé reçu.
5. Repasser aux RH et lancer un départ en lisant l’avertissement explicite.
6. Simuler J−3, puis montrer l’alerte dans les espaces IT et manager.
7. Donner les deux confirmations et examiner les deux décisions dans le journal.
8. Activer le contraste, le texte à 125 % et l’espacement, puis présenter la version mobile.
9. Terminer par le rapport de tests et les vérifications humaines restantes, sans annoncer un taux non mesuré.

## Références

Les critères et numéros proviennent de la [référence rapide WCAG 2.2 du W3C](https://www.w3.org/WAI/WCAG22/quickref/). Le comportement des fenêtres suit les principes de focus, de clavier et de retour au déclencheur du [modèle de dialogue modal WAI-ARIA](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/). Le contexte métier est présenté dans [l’étude du défi](etude-flaktgroup.md).

Retour au [sommaire](README.md).
