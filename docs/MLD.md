# MLD relationnel du backend IAM

Le modèle logique des données traduit les entités et associations du [MCD](MCD.md) en relations. Il décrit les cinq tables réellement déclarées dans [models.py](../backend/models.py).

## Étape 1 — Lire les conventions

`PK` désigne une clé primaire, `FK` une clé étrangère, `UQ` une contrainte d’unicité et `?` un attribut nullable. Un attribut sans `?` est obligatoire en base. « Obligatoire en base » ne signifie pas nécessairement « fourni par le client » : l’ORM peut le générer.

## Étape 2 — Lire les relations

```text
users(
  id PK, full_name, email UQ, role, department?, country?, timezone,
  preferred_language, manager_id? FK -> users.id, status,
  hardware_available?, investment_ticket_ref? UQ,
  start_date?, departure_date?, mailbox_retention_days, mailbox_end_date?,
  it_closure_confirmed, manager_closure_confirmed, mailbox_archived_at?,
  password_hash?, created_at, updated_at, version
)

audit_logs(
  id PK, target_user_id FK -> users.id, actor_id? FK -> users.id,
  actor_role, action, previous_status?, new_status, comment?, timestamp
)

notifications(
  id PK, recipient_id FK -> users.id, target_user_id FK -> users.id,
  title, message, type, is_read, created_at
)

auth_sessions(
  token_hash PK, user_id FK -> users.id, expires_at
)

login_attempts(
  id PK, email, address, timestamp
)
```

La relation réflexive d’encadrement devient `users.manager_id`. Les associations vers l’audit et les notifications produisent des clés étrangères distinctes selon le rôle joué par l’utilisateur. Aucune association plusieurs-à-plusieurs n’impose de table de jonction dans ce périmètre.

## Étape 3 — Suivre les clés étrangères

```mermaid
erDiagram
    users o|--o{ users : manager_id
    users ||--o{ audit_logs : target_user_id
    users o|--o{ audit_logs : actor_id
    users ||--o{ notifications : recipient_id
    users ||--o{ notifications : target_user_id
    users ||--o{ auth_sessions : user_id
    users {
        int id PK
        string email UK
        int manager_id FK
        string status
        int version
    }
    audit_logs {
        int id PK
        int target_user_id FK
        int actor_id FK
        string action
    }
    notifications {
        int id PK
        int recipient_id FK
        int target_user_id FK
        string type
    }
    auth_sessions {
        string token_hash PK
        int user_id FK
        datetime expires_at
    }
    login_attempts {
        int id PK
        string email
        string address
        datetime timestamp
    }
```

Le diagramme abrège les attributs ; la liste relationnelle ci-dessus et le [dictionnaire](dictionnaire-donnees.md) sont exhaustifs. `login_attempts` est volontairement isolée : même une adresse inconnue doit pouvoir être comptabilisée.

## Étape 4 — Comprendre les choix de stockage

- `email` est unique dans `users` et normalisé en minuscules par l’application. La contrainte SQL seule ne rend pas toutes les comparaisons insensibles à la casse.
- `investment_ticket_ref` est unique lorsqu’elle est renseignée. Plusieurs utilisateurs peuvent conserver `NULL` dans SQLite.
- `actor_role`, `previous_status` et `new_status` sont des instantanés dans l’audit. Ils permettent de lire une action sans recalculer le rôle ou l’état courant.
- `mailbox_end_date` est une donnée calculée et persistée pour rechercher les échéances. `mailbox_archived_at` décrit uniquement l’archivage local.
- Les notifications conservent leur texte déjà localisé. Changer une langue ou un fuseau ne retraduit pas les messages existants.
- `version` sert au contrôle optimiste de concurrence sur une ligne utilisateur.

## Étape 5 — Vérifier l’intégrité référentielle

Les clés étrangères n’ont pas de suppression en cascade déclarée. Avec les clés étrangères activées, supprimer directement un utilisateur encore référencé échoue. Aucune route de suppression d’utilisateur n’est exposée. Le départ supprime explicitement ses sessions ; il conserve le profil et l’historique.

Une clé étrangère garantit l’existence d’un utilisateur référencé, pas son rôle ni son état. Le moteur vérifie que le manager est actif et possède le rôle `MANAGER`.

Suite : [dictionnaire des données](dictionnaire-donnees.md), puis [MPD](MPD.md) · [Sommaire](README.md).
