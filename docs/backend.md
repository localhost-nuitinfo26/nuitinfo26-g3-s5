# Backend IAM FläktGroup

API Flask pour gérer les arrivées et départs, avec SQLAlchemy, SQLite, validation Pydantic, authentification et notifications FR/EN. Toutes les commandes ci-dessous se lancent depuis la racine du dépôt, avec Python 3.11 ou supérieur.

## Étape 1 — Vérifier le répertoire et Python

Ouvrir PowerShell à la racine du dépôt. Vérifier les prérequis :

```powershell
Get-Location
Test-Path backend/app.py
python --version
```

Résultat attendu : `Test-Path` renvoie `True` et la version de Python est au moins 3.11. Si le résultat est `False`, revenir au dossier qui contient `backend/` et `docs/` avant de poursuivre.

## Étape 2 — Installer les dépendances

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.lock.txt
.\.venv\Scripts\python.exe -m pip check
```

Si `.venv/` existe déjà, conserver cet environnement et commencer à la commande d’installation. Résultat attendu : `No broken requirements found.` Aucun script d’activation PowerShell n’est nécessaire.

## Étape 3 — Lancer le serveur

Dans ce premier terminal :

```powershell
.\.venv\Scripts\python.exe -m backend.app
```

Garder ce terminal ouvert. Le serveur s’arrête avec `Ctrl+C`. Ne pas démarrer une deuxième instance sur le même port.

## Étape 4 — Vérifier le service et les données initiales

Ouvrir un **second terminal PowerShell à la même racine**, puis exécuter :

```powershell
Invoke-RestMethod http://127.0.0.1:5000/api/health
Test-Path instance/iam.db
Test-Path instance/demo-credentials.json
```

Résultat attendu : `status = ok`, `mailbox_backend = local` et deux résultats `True` avec la configuration par défaut. Si un autre répertoire est configuré dans `IAM_INSTANCE_PATH`, y chercher les deux fichiers.

L’interface et l’API sont servies par Waitress sur `http://127.0.0.1:5000`. Construire l’interface React avec `npm.cmd --prefix frontend ci`, puis `npm.cmd run frontend:build` depuis la racine. Flask sert automatiquement `frontend/dist/` lorsque ce build existe. Sans build, l’ancienne interface reste disponible ; `FRONTEND_ENABLED=false` permet de la sélectionner explicitement. Node est nécessaire au build et aux tests, pas au serveur après compilation. Voir [le guide React](../frontend/README.md).

Au premier démarrage, le schéma et huit utilisateurs fictifs sont créés automatiquement dans `instance/iam.db`. Le fichier privé `instance/demo-credentials.json` contient leurs adresses et un mot de passe aléatoire commun à la démonstration. Ce fichier, la base et l’environnement virtuel sont exclus de Git. Le dossier `instance/` doit rester accessible uniquement au compte système qui exploite le service ; sous Windows les permissions dépendent des ACL du dossier parent.

Le peuplement est effectué uniquement si la table des utilisateurs est vide. Redémarrer ne réinitialise pas les dossiers. L’échec de création du fichier de credentials interrompt le peuplement plutôt que d’écraser un fichier existant.

| Identifiant initial | Adresse | Rôle | État initial |
| --- | --- | --- | --- |
| 1 | hr@example.com | HR | ACTIVE |
| 2 | it@example.com | IT | ACTIVE |
| 3 | manager.de@example.com | MANAGER | ACTIVE |
| 4 | manager.us@example.com | MANAGER | ACTIVE |
| 5 | employee1@example.com | EMPLOYEE | PENDING_IT_CHECK |
| 6 | employee2@example.com | EMPLOYEE | ON_HOLD_HARDWARE |
| 7 | employee3@example.com | EMPLOYEE | ACTIVE |
| 8 | employee4@example.com | EMPLOYEE | MAILBOX_MONITORING |

Les comptes inactifs ne peuvent pas se connecter. Le compte `employee3@example.com` permet de tester une connexion employé puis sa révocation.

## Étape 5 — Se connecter et créer un premier dossier

Dans le second terminal, les commandes suivantes chargent le mot de passe local sans l’afficher, ouvrent une session RH, listent les dossiers, puis créent un employé. Choisir une adresse différente si `sam@example.com` existe déjà.

```powershell
$demo = Get-Content -Raw instance/demo-credentials.json | ConvertFrom-Json
$loginBody = @{ email = 'hr@example.com'; password = $demo.password } | ConvertTo-Json
$login = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:5000/api/auth/login -ContentType application/json -Body $loginBody
$headers = @{ Authorization = "Bearer $($login.access_token)" }
Invoke-RestMethod -Uri http://127.0.0.1:5000/api/users -Headers $headers

$employee = @{
  full_name = 'Sam Exemple'
  email = 'sam@example.com'
  department = 'Engineering'
  country = 'France'
  timezone = 'Europe/Paris'
  preferred_language = 'FR'
  manager_id = 4
  start_date = '2026-12-10T09:00:00+01:00'
} | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:5000/api/workflow/onboard -Headers $headers -ContentType application/json -Body $employee
```

Pour agir comme IT ou manager, se reconnecter avec l’adresse correspondante et remplacer le jeton. L’API déduit l’acteur du jeton ; elle refuse tout `actor_id` transmis dans le JSON.

Résultat attendu : la liste contient initialement huit utilisateurs ; la création renvoie un profil en `PENDING_IT_CHECK`. Pour continuer toutes les étapes avec changement d’acteur, suivre [le tutoriel complet](tutoriel-api.md), qui utilise une adresse unique à chaque exécution.

## Étape 6 — Vérifier et exploiter le backend

```powershell
# Exécuter une fois les rappels arrivant à échéance ou déjà en retard.
.\.venv\Scripts\python.exe -m flask --app backend.app send-reminders

# Provisionner le mot de passe d’un nouvel employé, via une saisie masquée.
.\.venv\Scripts\python.exe -m flask --app backend.app set-password sam@example.com

# Vérifier les parcours et protections.
.\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v
```

Planifier `send-reminders` toutes les heures avec le Planificateur de tâches Windows ou cron, depuis la racine du dépôt et avec le même environnement. Le job ne tourne pas implicitement dans les workers web. Il est répétable : une fois le rappel envoyé, le dossier quitte `MAILBOX_MONITORING`. Un conflit concurrent fait échouer le job sans valider ses modifications ; le planificateur doit le relancer.

Exemple cron Linux, avec le chemin réel du projet à substituer :

```cron
0 * * * * cd /srv/iam && .venv/bin/python -m flask --app backend.app send-reminders
```

## Configuration

| Variable | Défaut | Effet |
| --- | --- | --- |
| `IAM_INSTANCE_PATH` | `instance/` à la racine du projet | Répertoire privé de données |
| `DATABASE_URL` | SQLite dans ce répertoire | URL SQLAlchemy |
| `DEMO_MODE` | `true` | Active la démonstration et sa route de rappel forcé |
| `SEED_DEMO` | `true` | Peuple une base vide, seulement si le mode démo est actif |
| `DEMO_PASSWORD` | Généré aléatoirement | Mot de passe initial des comptes fictifs uniquement |
| `AUTO_CREATE_SCHEMA` | `true` | Crée les tables absentes au démarrage |
| `CORS_ORIGINS` | Vide | Origines autorisées séparées par des virgules ; joker refusé |
| `HOST` | `127.0.0.1` | Interface d’écoute |
| `PORT` | `5000` | Port HTTP |

## Étape 7 — Préparer un déploiement hors démonstration

Suivre [le guide d’exploitation](exploitation.md) dans l’ordre. Le résumé ci-dessous utilise une base distincte de la démonstration.

Utiliser une nouvelle base, désactiver le mode démonstration avant le premier démarrage et provisionner les opérateurs depuis la CLI locale :

```powershell
$env:DEMO_MODE = 'false'
$env:SEED_DEMO = 'false'
$env:IAM_INSTANCE_PATH = Join-Path (Get-Location) 'instance/production'
$env:AUTO_CREATE_SCHEMA = 'false'
.\.venv\Scripts\python.exe -m flask --app backend.app init-db
.\.venv\Scripts\python.exe -m flask --app backend.app create-staff --email rh@example.com --name 'Responsable RH' --role HR --timezone Europe/Paris --language FR
.\.venv\Scripts\python.exe -m flask --app backend.app create-staff --email it@example.com --name 'Responsable IT' --role IT --timezone Europe/Paris --language FR
.\.venv\Scripts\python.exe -m flask --app backend.app create-staff --email manager@example.com --name 'Manager' --role MANAGER --timezone Europe/Berlin --language EN
.\.venv\Scripts\python.exe -m backend.app
```

Les commandes demandent un mot de passe de 12 à 1024 caractères sans l’inscrire dans l’historique du shell. La réinitialisation d’un mot de passe révoque les sessions existantes.

Prévoir un proxy HTTPS, des sauvegardes cohérentes SQLite et une supervision du job de rappels. Le limiteur de connexion compte au maximum dix tentatives par adresse IP ou adresse de compte sur quinze minutes ; il s’appuie sur la base et ne fait pas confiance à `X-Forwarded-For`. Derrière un proxy, toutes les requêtes peuvent donc partager son adresse : configurer la limitation au proxy ou adapter explicitement la chaîne de confiance avant une exposition publique.

Le schéma initial est disponible dans [schema.sql](schema.sql). `init-db` crée les tables ; ce n’est pas un outil de migration des schémas existants. Toute évolution ultérieure du modèle nécessite une migration versionnée et testée avant le déploiement. SQLite convient au prototype et à une petite instance ; une montée en charge nécessite une évaluation des accès concurrents et du stockage.

## Comportements métier retenus

- Les dates entrantes doivent inclure un fuseau ou un décalage UTC. Elles sont stockées en UTC et affichées selon le fuseau IANA du destinataire, avec son décalage explicite.
- `REQUESTED` apparaît comme état précédent dans l’audit initial ; la demande créée est en `PENDING_IT_CHECK`. L’IT peut accepter les prérequis, mettre en attente avec motif, ou refuser avec motif. Le refus terminal est `REJECTED`.
- Le contrôle matériel positif et la résolution du blocage produisent `ACCOUNT_PROVISIONED`, affiché comme « approuvé, prêt à activer ». Il s’agit du provisionnement local à l’application, sans création dans un annuaire externe.
- L’activation autorise la connexion. Pour un compte créé par l’API, l’IT doit aussi lui attribuer un mot de passe avec `set-password` et le transmettre séparément. Aucun mot de passe n’apparaît dans les notifications ou profils JSON.
- Le lancement du départ enregistre `OFFBOARDING_INITIATED`, une date cible et un plan Standard (30 jours) ou Long (90/180/365 jours), avec finalité et fondement de l’article 6(1). L’accès reste ouvert jusqu’à la date cible ; le job `send-reminders` applique alors le départ et révoque les sessions.
- Le rappel pré-clôture est envoyé à trois jours ou moins de la fin de conservation. Aucune confirmation de clôture n’est acceptée avant ce rappel. Les deux confirmations sont nécessaires ; les répétitions sont idempotentes. Seul le manager affecté peut fournir la confirmation manager.
- L’archivage de la messagerie est **local** : `mailbox_archived_at` marque l’opération dans le dossier. Aucune boîte Microsoft 365, Google Workspace ou autre n’est archivée réellement. La délégation et le suivi sont représentés par l’affectation du manager et les notifications.
- Les notifications sont persistées en base pour consultation par le frontend ; aucun e-mail externe n’est envoyé.
- Les routes de démonstration peuvent forcer la prise d’effet d’un départ ou un rappel sans modifier la date de fin ni l’horloge système. Elles sont réservées à IT/RH et désactivées hors mode démo.

## Organisation et validation

`models.py` décrit les données ; `workflow_engine.py` contient les règles métier ; `routes.py` expose l’API ; `seed.py` prépare les exemples ; `app.py` configure l’application et les commandes. `auth.py`, `schemas.py` et `database.py` isolent l’authentification, la validation et les sessions SQLAlchemy.

Les mutations métier, leur audit et leurs notifications appartiennent à une seule transaction. Les clés étrangères SQLite sont activées. Un compteur de version sur `User` détecte les modifications concurrentes et renvoie `409` plutôt que de perdre une confirmation.

Les tests couvrent le cycle complet, les permissions, la validation, la confidentialité des notifications, l’expiration des sessions, la révocation au départ, la limite des rappels, les changements d’heure et un conflit entre deux sessions de base.

Références d’implémentation : [fabriques Flask](https://flask.palletsprojects.com/en/stable/patterns/appfactories/), [contraintes SQLite dans SQLAlchemy](https://docs.sqlalchemy.org/en/20/dialects/sqlite.html#foreign-key-support), [compteur de version SQLAlchemy](https://docs.sqlalchemy.org/en/20/orm/versioning.html).

Voir [le contrat API](API.md) pour les routes et exemples de corps JSON.

Retour au [sommaire de la documentation](README.md).
