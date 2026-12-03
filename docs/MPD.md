# MPD et stockage SQLite

Le modèle physique des données décrit comment le [MLD](MLD.md) est matérialisé dans SQLite. La définition exécutable vient de [models.py](../backend/models.py) ; [schema.sql](schema.sql) en est l’export documentaire initial.

## Étape 1 — Localiser la base

Par défaut, la base est `instance/iam.db` à la racine du dépôt. `IAM_INSTANCE_PATH` change le répertoire privé ; `DATABASE_URL` remplace l’URL de connexion entière. Le déplacement de la documentation n’a changé aucun de ces chemins.

Lire les variables utilisées dans le terminal de lancement avant d’inspecter une base :

```powershell
Get-Item Env:IAM_INSTANCE_PATH, Env:DATABASE_URL -ErrorAction SilentlyContinue
```

Une variable absente signifie que le défaut de l’application s’applique. Ne pas publier une URL de base contenant des identifiants.

## Étape 2 — Comprendre la représentation physique

| Élément | Représentation |
| --- | --- |
| Identifiants numériques | INTEGER PRIMARY KEY, générés par SQLite ; sans clause AUTOINCREMENT explicite |
| Chaînes | VARCHAR(n) ou TEXT ; SQLite ne garantit pas la longueur VARCHAR(n) |
| Énumérations | VARCHAR et contraintes CHECK sur les valeurs |
| Booléens | BOOLEAN, valeurs 0/1 gérées par l’ORM ; pas de CHECK booléen explicite dans cet export |
| Dates | DATETIME ; valeurs normalisées en UTC, sans décalage stocké, réattachées à UTC à la lecture ORM |
| Jeton de session | Hachage SHA-256 hexadécimal dans VARCHAR(64), clé primaire |
| Concurrence utilisateur | INTEGER version, contrôlé par les UPDATE ORM |

SQLite n’est pas configuré en mode STRICT. Les validations API et le type SQLAlchemy contribuent donc à l’intégrité, au-delà du DDL.

## Étape 3 — Examiner contraintes et index

Les cinq tables possèdent leur clé primaire. `users.email` et `users.investment_ticket_ref` ont des contraintes d’unicité. Les références utilisateur sont des clés étrangères, y compris `users.manager_id` vers la même table.

Les CHECK garantissent les domaines `role`, `status`, `notificationtype`, la langue FR/EN, la durée de conservation entre 0 et 3650, et l’interdiction d’être son propre manager.

| Index explicite | Colonnes | Requête concernée |
| --- | --- | --- |
| ix_users_manager_id | manager_id | Filtrage des dossiers d’un manager |
| ix_users_reminders | status, mailbox_end_date | Recherche des rappels dus |
| ix_audit_logs_target_user_id | target_user_id | Historique d’un dossier |
| ix_notifications_inbox | recipient_id, is_read, id | Boîte de notifications et lecture |
| ix_notifications_target_user_id | target_user_id | Messages concernant un dossier |
| ix_auth_sessions_user_id | user_id | Révocation des sessions d’un utilisateur |
| ix_auth_sessions_expires_at | expires_at | Nettoyage des sessions expirées |
| ix_login_attempts_email | email | Recherche des tentatives par compte |
| ix_login_attempts_address | address | Recherche des tentatives par adresse réseau |
| ix_login_attempts_timestamp | timestamp | Fenêtre de limitation et nettoyage |

Les index automatiques associés aux clés et contraintes d’unicité ne sont pas répétés dans ce tableau. Aucun index ne garantit à lui seul un temps de réponse constant.

## Étape 4 — Distinguer contraintes SQL et règles applicatives

| Règle | Contrôle actuel |
| --- | --- |
| E-mail unique | UNIQUE SQL ; normalisation en minuscules applicative |
| Manager existant | FK SQL |
| Manager actif et rôle MANAGER | Moteur métier et CLI de création des comptes |
| Employé avec manager et date d’arrivée | Schéma API ; colonnes globalement nullables |
| Transition autorisée pour le rôle | WorkflowEngine |
| Deux confirmations avant CLOSED | WorkflowEngine ; aucun CHECK de combinaison d’états |
| Fin de suivi = départ + durée | WorkflowEngine ; pas de colonne SQL calculée |
| Identité de l’acteur | Authentification de la route |
| Chronologie des événements | Dates UTC et ordre timestamp, id ; pas de trigger SQL |
| Audit sans modification ni suppression | Absence de routes d’édition ; triggers SQLite interdisant UPDATE et DELETE |

## Étape 5 — Comprendre les transactions

Chaque requête ouvre une session SQLAlchemy et la ferme en fin de traitement. Une opération métier valide ensemble le dossier, l’audit et les notifications. Une erreur annule les modifications de cette transaction. La connexion constitue un cas séparé : la tentative est validée avant le contrôle du mot de passe afin de conserver les échecs.

Chaque connexion SQLite active `foreign_keys=ON`, un délai d’attente de verrou de 10 000 ms et le mode WAL. Les fichiers `iam.db-wal` et `iam.db-shm` peuvent donc accompagner la base. Une copie isolée de `iam.db` pendant des écritures ne constitue pas une sauvegarde fiable ; suivre [la procédure de sauvegarde](exploitation.md).

Une mise à jour d’utilisateur utilise sa version courante. Une version devenue obsolète provoque un conflit `409` dans l’API. Cette protection concerne les écritures ORM versionnées, pas une modification SQL directe.

## Étape 6 — Initialiser et faire évoluer le schéma

1. Pour une démo neuve, lancer l’application avec les réglages par défaut : l’ORM crée les tables.
2. Pour une instance hors démo, suivre [le déploiement](exploitation.md) et exécuter `init-db` avant le serveur.
3. Pour étudier le SQL, ouvrir [schema.sql](schema.sql). Ne pas l’exécuter sur une base de travail existante : les instructions CREATE ne sont pas un script de migration.
4. Avant toute évolution de modèle, sauvegarder la base, écrire une migration versionnée et la vérifier sur une copie.
5. Mettre à jour ensemble modèle ORM, export SQL, MLD et dictionnaire. Le projet ne fournit actuellement aucun moteur de migration.

L’export SQL ne contient ni données de démonstration, ni mots de passe, ni valeurs DEFAULT serveur. Il inclut les triggers `audit_logs_no_update` et `audit_logs_no_delete`. La création ORM les installe, et le démarrage les ajoute aussi aux bases existantes sans changer leurs lignes. Les paramètres WAL et busy_timeout relèvent de [database.py](../backend/database.py), pas du fichier exporté.

Suite : [architecture](architecture.md) · [Sommaire](README.md).
