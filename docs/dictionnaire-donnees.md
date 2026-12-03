# Dictionnaire des données IAM

Ce dictionnaire suit [models.py](../backend/models.py). Pour le lire : identifier la table, vérifier la nullabilité et le défaut, puis consulter les domaines de valeurs en fin de document. Les types sont ceux déclarés au niveau SQLAlchemy et du DDL SQLite.

**Les valeurs par défaut sont appliquées par l’ORM**, pas par des clauses SQL `DEFAULT` dans [schema.sql](schema.sql). Les timestamps sont normalisés en UTC par `UTCDateTime`. Une insertion SQL directe doit fournir les attributs obligatoires et respecter elle-même les règles non garanties par la base.

## 1 — Utilisateur et dossier métier

Table `users`, classe `User`.

| Attribut | Type déclaré | NULL | Défaut ORM | Signification et contrainte |
| --- | --- | --- | --- | --- |
| `id` | INTEGER | Non | Généré à l’insertion | Clé primaire |
| `full_name` | VARCHAR(200) | Non | Aucun | Nom complet ; API non vide |
| `email` | VARCHAR(254) | Non | Aucun | Adresse unique ; normalisée en minuscules par l’application |
| `role` | VARCHAR(8) | Non | EMPLOYEE | Domaine Role, contrôlé en base |
| `department` | VARCHAR(120) | Oui | Aucun | Service du collaborateur |
| `country` | VARCHAR(100) | Oui | Aucun | Pays en texte libre ; pas une table de pays |
| `timezone` | VARCHAR(100) | Non | UTC | Fuseau IANA vérifié par l’application |
| `preferred_language` | VARCHAR(2) | Non | EN | FR ou EN, contrôlé en base |
| `manager_id` | INTEGER | Oui | Aucun | FK vers users.id ; différent de son propre id |
| `status` | VARCHAR(21) | Non | REQUESTED | Domaine Status ; API d’arrivée crée PENDING_IT_CHECK |
| `hardware_available` | BOOLEAN | Oui | Aucun | NULL : pas encore vérifié ; False : absent ; True : disponible |
| `investment_ticket_ref` | VARCHAR(64) | Oui | Aucun | Référence CAPEX unique générée en cas de blocage |
| `start_date` | DATETIME | Oui | Aucun | Début prévu ; obligatoire à la création via API |
| `departure_date` | DATETIME | Oui | Aucun | Date de départ donnée au lancement du départ |
| `mailbox_retention_days` | INTEGER | Non | 30 | Durée sélectionnée par l’API parmi 30, 90, 180 ou 365 jours |
| `mailbox_end_date` | DATETIME | Oui | Aucun | Départ UTC + durée en jours de 24 heures |
| `it_closure_confirmed` | BOOLEAN | Non | False | Confirmation IT enregistrée |
| `manager_closure_confirmed` | BOOLEAN | Non | False | Confirmation du manager affecté |
| `mailbox_archived_at` | DATETIME | Oui | Aucun | Instant de clôture et d’archivage local |
| `password_hash` | TEXT | Oui | Aucun | Hachage du mot de passe ; jamais retourné dans le profil API |
| `created_at` | DATETIME | Non | UTC courant | Création de la ligne |
| `updated_at` | DATETIME | Non | UTC courant | Mise à jour ORM ; aussi fixé par le moteur d’audit |
| `version` | INTEGER | Non | 1 | Compteur utilisé pour détecter les mises à jour concurrentes |

Le modèle unifie opérateurs et employés. Les comptes RH/IT/managers peuvent donc avoir des dates et un manager absents. Un employé créé par l’API doit fournir `manager_id` et `start_date` même si ces colonnes sont nullables pour le modèle global.

## 2 — Journal d’audit

Table `audit_logs`, classe `AuditLog`.

| Attribut | Type déclaré | NULL | Défaut ORM | Signification |
| --- | --- | --- | --- | --- |
| `id` | INTEGER | Non | Généré | Clé primaire |
| `target_user_id` | INTEGER | Non | Aucun | FK vers le dossier users.id concerné |
| `actor_id` | INTEGER | Oui | Aucun | FK vers users.id ; absent pour une opération système |
| `actor_role` | VARCHAR(20) | Non | Aucun | Rôle au moment de l’action ou SYSTEM |
| `action` | VARCHAR(80) | Non | Aucun | Nom de l’action, par exemple ACCOUNT_ACTIVATED |
| `previous_status` | VARCHAR(40) | Oui | Aucun | État précédent ; absent à certaines créations système |
| `new_status` | VARCHAR(40) | Non | Aucun | État après l’action ; peut être identique au précédent |
| `comment` | TEXT | Oui | Aucun | Commentaire métier ou origine de l’action |
| `timestamp` | DATETIME | Non | UTC courant | Horodatage de l’événement |

Les confirmations partielles sont auditées même sans changement d’état. Les actions automatiques et CLI utilisent `actor_role=SYSTEM` et `actor_id=NULL`. L’API ne permet pas de modifier ou supprimer une trace. Deux triggers SQLite bloquent UPDATE et DELETE sur `audit_logs`. Un administrateur capable de modifier le schéma peut supprimer ces protections : il ne s’agit pas d’un journal cryptographiquement inviolable.

## 3 — Notifications

Table `notifications`, classe `Notification`.

| Attribut | Type déclaré | NULL | Défaut ORM | Signification |
| --- | --- | --- | --- | --- |
| `id` | INTEGER | Non | Généré | Clé primaire |
| `recipient_id` | INTEGER | Non | Aucun | FK vers le destinataire users.id |
| `target_user_id` | INTEGER | Non | Aucun | FK vers le dossier users.id concerné |
| `title` | VARCHAR(200) | Non | Aucun | Titre localisé |
| `message` | TEXT | Non | Aucun | Texte FR/EN avec les dates du fuseau du destinataire |
| `type` | VARCHAR(15) | Non | Aucun | Domaine NotificationType |
| `is_read` | BOOLEAN | Non | False | Indicateur de lecture |
| `created_at` | DATETIME | Non | UTC courant | Création de la notification |

Une notification est lisible et modifiable uniquement par son destinataire via l’API, même si le lecteur possède le rôle HR ou IT.

## 4 — Sessions d’authentification

Table `auth_sessions`, classe `AuthSession`.

| Attribut | Type déclaré | NULL | Défaut ORM | Signification |
| --- | --- | --- | --- | --- |
| `token_hash` | VARCHAR(64) | Non | Aucun | Clé primaire ; SHA-256 hexadécimal du jeton opaque |
| `user_id` | INTEGER | Non | Aucun | FK vers users.id |
| `expires_at` | DATETIME | Non | Aucun | Fixé par la connexion à maintenant + 8 heures |

Le jeton brut est renvoyé à la connexion, mais n’est pas stocké en base. La déconnexion supprime la session courante. À la date effective du départ et lors d’un changement de mot de passe, toutes les sessions de l’utilisateur sont supprimées. Une session expirée est refusée même avant sa suppression physique.

## 5 — Tentatives de connexion

Table `login_attempts`, classe `LoginAttempt`.

| Attribut | Type déclaré | NULL | Défaut ORM | Signification |
| --- | --- | --- | --- | --- |
| `id` | INTEGER | Non | Généré | Clé primaire |
| `email` | VARCHAR(254) | Non | Aucun | Adresse saisie normalisée ; sans FK, peut être inconnue |
| `address` | VARCHAR(100) | Non | Aucun | Adresse réseau observée par le serveur, ou unknown |
| `timestamp` | DATETIME | Non | UTC courant | Date de la tentative |

Une requête de connexion validée et non déjà limitée est enregistrée avant la vérification du mot de passe : succès et échecs sont comptés. Dix tentatives dont l’adresse e-mail **ou** l’adresse réseau correspond sur quinze minutes bloquent la suivante. Ce n’est pas une garantie de quota atomique sous forte concurrence. Lors d’une nouvelle tentative, les anciennes entrées et sessions expirées sont nettoyées ; aucun job de purge autonome n’est fourni.

## 6 — Domaines de valeurs

| Domaine | Valeurs autorisées |
| --- | --- |
| Role | HR, IT, MANAGER, EMPLOYEE |
| Status | REQUESTED, PENDING_IT_CHECK, ON_HOLD_HARDWARE, ACCOUNT_PROVISIONED, ACTIVE, REJECTED, OFFBOARDING_INITIATED, MAILBOX_MONITORING, REMINDER_SENT, CLOSED |
| NotificationType | INFO, ACTION_REQUIRED, WARNING_CLOSURE, SUMMARY |
| preferred_language | FR, EN |

`REQUESTED` est l’état initial avant l’enregistrement de la demande. `OFFBOARDING_INITIATED` est conservé jusqu’à la date de départ, puis le job passe le dossier à `MAILBOX_MONITORING`. Le plan, la finalité et la base légale de conservation sont enregistrés dans le commentaire d’audit `OFFBOARDING_SCHEDULED`. `INFO` est autorisé mais le moteur actuel émet surtout les trois autres types de notification.

## 7 — Retrouver les schémas de validation API

| Schéma Pydantic | Usage |
| --- | --- |
| Payload | Refus des champs supplémentaires ; base des corps JSON |
| EmployeeData | Création employé, e-mail, fuseau, manager, date d’arrivée |
| HardwareCheck | Booléen strict et commentaire de contrôle matériel |
| Comment | Commentaire de résolution, au plus 2000 caractères |
| Offboarding | Date de départ avec fuseau, durée entière bornée |
| Login | E-mail et mot de passe ; espaces du mot de passe conservés |
| Pagination | limit entre 1 et 200, offset positif ou nul |
| DemoActor | Adresse e-mail du compte fictif à utiliser dans la démonstration |

Ces schémas ne créent pas de tables. Le détail des requêtes figure dans [API.md](API.md).

Suite : [MPD](MPD.md) · [Sommaire](README.md).
