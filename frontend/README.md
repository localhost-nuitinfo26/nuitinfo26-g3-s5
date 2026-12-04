# Parcours — React, TypeScript et Tailwind

L’interface utilise exclusivement l’API Flask et SQLite/SQLAlchemy : aucun dossier, manager, compteur ou changement de statut simulé côté navigateur. Le logo fourni est présent dans `frontend/public/images/` et `backend/static/images/`. La photo de l’unité de traitement d’air est une image CC0 de Alf van Beem via Wikimedia Commons ([`HVAC Air Handler Unit, pic2.JPG`](https://commons.wikimedia.org/wiki/File:HVAC_Air_Handler_Unit,_pic2.JPG)), intégrée comme asset local. Lire `../DESIGN.md` avant toute modification UI.

## Lancer l’application

Depuis la racine du dépôt :

```powershell
npm.cmd --prefix frontend ci
npm.cmd run frontend:build
.\.venv\Scripts\python.exe -m backend.app
```

Ouvrir `http://127.0.0.1:5000`. Flask sert le build et l’API sur la même origine. Sans build, l’ancienne interface reste disponible ; `FRONTEND_ENABLED=false` la sélectionne explicitement.

Pour développer, garder Flask sur 5000 et lancer `npm.cmd run frontend:dev` dans un second terminal. Vite relaie `/api` vers Flask ; le logo est servi depuis `frontend/public/`. Pour utiliser un autre port backend, définir `$env:PARCOURS_API_ORIGIN = 'http://127.0.0.1:5001'` avant de lancer Vite. Aucune configuration CORS permissive n’est nécessaire.

## Données et sessions

Le mode de démonstration existant crée des comptes persistés lors du premier démarrage d’une base vide. Les huit comptes, leurs rôles et la récupération locale du mot de passe partagé sont documentés dans [`docs/comptes-demo.md`](../docs/comptes-demo.md). Les identifiants sont dans le fichier privé `instance/demo-credentials.json`, jamais intégrés au frontend ni au dépôt. Le sélecteur d’acteur utilise les choix retournés par le serveur et ouvre une vraie session autorisée. Hors démo, il n’apparaît pas. Pour une instance sans données de démonstration, suivre `docs/exploitation.md` (`DEMO_MODE=false`, `SEED_DEMO=false`, nouvelle base et opérateurs provisionnés par CLI).

Le jeton et son expiration sont conservés dans le stockage de session de l’onglet pour permettre un rechargement. Aucun dossier ni mot de passe n’y est stocké. Le serveur vérifie le rôle à chaque appel et révoque les sessions au départ effectif. La CSP n’autorise pas les scripts en ligne. Les préférences de lecture et langue sont locales. Une session expirée demande une reconnexion sans supprimer le formulaire ni rejouer automatiquement une mutation.

Chaque mutation utilise la réponse serveur puis recharge dossiers, compteurs, historique et notifications. Une interrogation toutes les cinq secondes actualise aussi les modifications d’autres acteurs lorsque la page est visible. Les saisies sont conservées en cas d’erreur. Les transitions du moteur restent transactionnelles, avec historique append-only.

## Parcours

- RH : créer une arrivée, affecter un manager réel, saisir une date dans le fuseau du navigateur ; pays, langue et fuseau restent éditables.
- IT : accepter le matériel, refuser avec motif ou mettre en attente avec CAPEX ; résoudre puis activer. Le récapitulatif est envoyé aux parties prenantes.
- Collaborateur actif : consulter le récapitulatif et cocher ses premiers pas. Chaque changement est persisté et journalisé.
- RH : planifier le départ avec durée Standard/Long, finalité et fondement validés. IT/RH peuvent simuler le départ et J−3 uniquement en démonstration.
- IT et manager affecté : confirmer chacun la clôture après rappel. Les deux confirmations sont nécessaires.

Les comptes et la messagerie sont locaux à l’application ; aucun annuaire ou fournisseur de messagerie externe n’est modifié. Programmer `flask --app backend.app send-reminders` comme indiqué dans le guide d’exploitation pour traiter les échéances en production. L’activation d’un nouveau compte requiert une remise de mot de passe séparée via la commande d’administration existante.

## Vérification

```powershell
npm.cmd ci
npm.cmd run test:ui
npm.cmd run test:ui:legacy
.\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v
```

Les tests React construisent l’application puis démarrent un serveur isolé avec une base SQLite temporaire. Ils vérifient les vrais endpoints et les parcours, le rechargement, les variantes mobiles, FR/EN, le clavier et axe-core. Aucun test ne touche `instance/iam.db`. Les captures et rapports sont dans `test-results/`. Les états de panne se vérifient en coupant le réseau, les validations avec des champs invalides et le vide avec une recherche sans résultat : aucun faux état n’est exposé aux utilisateurs.

Les scans automatisés ne constituent pas une certification WCAG : compléter par NVDA/VoiceOver et un véritable zoom à 200/400 %.
