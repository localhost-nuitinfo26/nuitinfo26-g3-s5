# Documentation du projet FläktGroup

La documentation du backend est centralisée dans ce dossier. Les commandes s’exécutent depuis **la racine du dépôt**, où se trouvent `backend/`, `docs/` et `.venv/`, et non depuis `docs/`. Les guides restent en français pour conserver la langue du projet.

## Parcours de lecture étape par étape

1. Lire [l’étude de FläktGroup](etude-flaktgroup.md) pour comprendre le contexte du défi.
2. Suivre [le démarrage du backend](backend.md) pour installer les dépendances, lancer le serveur et vérifier l’API.
3. Exécuter [le tutoriel du cycle de vie](tutoriel-api.md) pour parcourir une arrivée, un blocage matériel, un départ et une clôture.
4. Consulter [le contrat API](API.md) pour les routes, corps JSON, autorisations et erreurs.
5. Étudier [le MCD](MCD.md) pour les entités métier, associations et cardinalités.
6. Lire [le MLD](MLD.md), puis [le dictionnaire des données](dictionnaire-donnees.md), pour les tables, clés et attributs.
7. Examiner [le MPD](MPD.md) et [le schéma SQL](schema.sql) pour le stockage SQLite, les index et les contraintes.
8. Lire [l’architecture et les traitements](architecture.md) pour les responsabilités des modules et les transitions.
9. Suivre [l’exploitation et la validation](exploitation.md) pour les rappels, les sauvegardes et les tests, puis [le déploiement de la démo Render](render-deploy.md) pour l’hébergement public.
10. Consulter [les comptes de démonstration](comptes-demo.md) pour les rôles et la récupération locale du mot de passe.
11. Utiliser [le guide de l’interface](interface.md) pour les parcours visuels, [le dossier d’accessibilité](accessibilite.md) pour les contrôles et [les choix de conception](choix-conception.md) pour la justification du workflow, de la rétention et de l’accessibilité.

Les résultats de la vérification du 3 décembre 2026 sont conservés dans [verification-accessibilite.json](verification-accessibilite.json).

## Sources de vérité

L’interface React connectée, son lancement et ses tests sont décrits dans [frontend/README.md](../frontend/README.md). Son [DESIGN.md](../DESIGN.md) fixe les tokens, l’identité FläktGroup et les règles responsive. Les dossiers, décisions et premiers pas sont persistés par l’API ; l’ancien frontend reste disponible pour comparaison via `FRONTEND_ENABLED=false`.

Les modèles exécutables sont dans [models.py](../backend/models.py), les validations d’entrée dans [schemas.py](../backend/schemas.py), les transitions dans [workflow_engine.py](../backend/workflow_engine.py) et les routes dans [routes.py](../backend/routes.py). Le SQL présent ici est une représentation documentaire du schéma initial : l’application crée ses tables depuis les modèles SQLAlchemy et ne lit pas ce fichier au démarrage.

Le MCD décrit le domaine ; le MLD et le MPD décrivent l’implémentation actuelle. Les différences entre règles métier et contraintes réellement imposées par SQLite sont explicites dans ces documents.

## Limites du périmètre

Le compte et l’archivage de messagerie sont locaux à l’application. Les notifications sont stockées en base ; aucun e-mail ni changement dans un annuaire externe n’est effectué. L’interface web est servie par Flask à la racine `/`. Les opérations de production et les migrations futures demandent les préparatifs décrits dans le guide d’exploitation.
