# Contrat de l’API IAM

Pour une première utilisation, suivre ces étapes :

1. [Démarrer le serveur et vérifier sa santé](backend.md).
2. Ouvrir une session avec `POST /api/auth/login`.
3. Réutiliser le jeton dans `Authorization: Bearer <jeton>` pour chaque requête protégée.
4. Exécuter [le tutoriel complet](tutoriel-api.md), puis utiliser les tableaux ci-dessous comme référence.
5. Terminer la session avec `POST /api/auth/logout`.

Préfixe : `/api`. Les requêtes et réponses utilisent JSON. Toutes les routes, sauf `/health` et `/auth/login`, exigent `Authorization: Bearer <jeton>`. Les sessions expirent après huit heures et sont révoquées au départ ou lors d’une réinitialisation du mot de passe. Leur prolongation exige une action explicite sur `/auth/refresh` avec une session encore valide.

Les propriétés inconnues dans les corps JSON sont refusées. Les endpoints sans données acceptent `{}` ou un corps vide. Aucune route ne permet à un client de choisir son rôle, son état ou l’identité de l’acteur.

## Authentification

`GET /api/config` est public et retourne `demo_mode` et `mailbox_backend`. `GET /api/demo/actors` exige une session et retourne les acteurs persistés accessibles au changement de rôle de démonstration ; la réponse est vide hors démo ou pour un compte non issu du peuplement autorisé. Les entrées de `GET /api/users` incluent désormais `pending_actions`, calculé côté serveur pour l’acteur connecté.

| Méthode | Route | Corps | Résultat |
| --- | --- | --- | --- |
| GET | `/health` | Aucun | État du service et type de backend de messagerie |
| POST | `/auth/login` | `email`, `password` | `access_token`, `token_type`, `expires_at`, `user_id` |
| GET | `/auth/me` | Aucun | Profil de l’utilisateur connecté |
| POST | `/auth/logout` | `{}` | Révocation du jeton courant |
| POST | `/auth/refresh` | `{}` | Prolonge la session valide de huit heures ; renvoie `expires_at` |
| POST | `/demo/switch-actor` | `email` | En démo uniquement : session pour un compte fictif autorisé, avec `access_token`, `token_type`, `expires_at`, `user` |

Le changement d’acteur exige une session authentifiée appartenant à un compte fictif connu. Les choix sont `hr@example.com`, `it@example.com`, `manager.de@example.com`, `manager.us@example.com` et `employee3@example.com`. Le compte cible doit être actif et sa provenance démo vérifiée. Le serveur journalise `DEMO_ACTOR_SWITCHED`. Hors mode démonstration, la route renvoie 403 ; elle ne permet pas d’usurper un compte réel ou arbitraire.

## Utilisateurs et notifications

| Méthode | Route | Paramètres et autorisation |
| --- | --- | --- |
| GET | `/users` | Filtres `role`, `status`, `manager_id` ; pagination `limit` (1–200, défaut 100), `offset` (défaut 0) |
| GET | `/users/<id>/timeline` | Profil, audit chronologique et actions restantes |
| GET | `/notifications/<user_id>` | Destinataire uniquement ; `unread=true` filtre les non-lues ; `limit`, `offset` |
| PATCH | `/notifications/<notif_id>/read` | Destinataire uniquement ; corps `{}` ; opération répétable |
| GET | `/users/<id>/checklist` | Même périmètre que le dossier ; étapes `identity`, `credentials`, `access`, `support` |
| PATCH | `/users/<id>/checklist/<key>` | Collaborateur actif propriétaire uniquement ; `{"completed": true}` ou `false` ; état persisté et changement journalisé |

Une étape non encore cochée est renvoyée avec `completed: false`. Une écriture identique est idempotente et ne double pas le journal. Une clé inconnue retourne 404 ; un booléen invalide retourne 400 ; un autre acteur retourne 403. La table `onboarding_steps` est créée au démarrage avec `AUTO_CREATE_SCHEMA=true`, sinon par la commande `init-db`.

RH et IT peuvent consulter tous les dossiers. Un manager voit son profil et les collaborateurs qui lui sont affectés. Un employé actif voit son propre profil. Les filtres ne peuvent pas étendre ce périmètre.

Les listes sont des tableaux JSON. La timeline a la forme `{"user": {...}, "audit_logs": [...], "pending_actions": [...]}`. Une action restante indique `role`, `action`, `assigned_user_id` (manager, sinon `null`) et `can_execute` pour le lecteur courant.

Le profil contient les champs métier du modèle, `mailbox_archived_at`, `version`, `created_at` et `updated_at`. Les mots de passe et hachages ne sont jamais exposés. Les horodatages retournés sont au format ISO 8601 UTC ; le texte des notifications contient les dates locales du destinataire.

## Transitions

| POST | Rôle | État de départ | Résultat |
| --- | --- | --- | --- |
| `/workflow/onboard` | HR | Nouveau dossier | `PENDING_IT_CHECK`, HTTP 201 |
| `/workflow/<id>/hardware-check` | IT | `PENDING_IT_CHECK` | `ACCOUNT_PROVISIONED` ou `ON_HOLD_HARDWARE` |
| `/workflow/<id>/resolve-hardware` | IT | `ON_HOLD_HARDWARE` | `ACCOUNT_PROVISIONED` |
| `/workflow/<id>/reject` | IT | `PENDING_IT_CHECK`, `ON_HOLD_HARDWARE`, `ACCOUNT_PROVISIONED` | `REJECTED` |
| `/workflow/<id>/activate` | IT | `ACCOUNT_PROVISIONED` | `ACTIVE` |
| `/workflow/<id>/offboard` | HR | `ACTIVE` | `OFFBOARDING_INITIATED` |
| `/workflow/<id>/simulate-departure` | IT ou HR, démo active | `OFFBOARDING_INITIATED` | `MAILBOX_MONITORING` |
| `/workflow/<id>/simulate-reminder` | IT ou HR, démo active | `MAILBOX_MONITORING` | `REMINDER_SENT` |
| `/workflow/<id>/confirm-closure` | IT ou manager affecté | `REMINDER_SENT` | Confirmation partielle ou `CLOSED` |

Les transitions renvoient le profil mis à jour en HTTP 200, sauf la création en 201. Le refus exige un `reason` non vide, enregistré dans le journal append-only et communiqué aux RH et au manager. Un contrôle matériel négatif exige un commentaire expliquant la mise en attente. L’état `PENDING_IT_CHECK` rend visible la décision IT attendue ; le matériel accepté mène à `ACCOUNT_PROVISIONED` (« approuvé, prêt à activer »). Le rappel forcé et la simulation de départ renvoient `{"triggered": true, "user": {...}}` ; une répétition donne `triggered: false`. Une clôture avant le rappel préalable est interdite.

### Création d’un dossier

```json
{
  "full_name": "Sam Exemple",
  "email": "sam@example.com",
  "department": "Engineering",
  "country": "France",
  "timezone": "Europe/Paris",
  "preferred_language": "FR",
  "manager_id": 4,
  "start_date": "2026-12-10T09:00:00+01:00"
}
```

`full_name`, `email`, `manager_id` et `start_date` sont obligatoires. Le manager doit être actif. `timezone` vaut `UTC` par défaut, `preferred_language` vaut `EN` ; `department` et `country` sont facultatifs. L’adresse e-mail est normalisée en minuscules et unique.

### Contrôle du matériel

```json
{"is_available": false, "comment": "Ordinateur en attente de livraison"}
```

`is_available` est un booléen JSON strict. `comment` est limité à 2 000 caractères. Il est obligatoire (au moins trois caractères utiles) pour un résultat négatif et facultatif pour un résultat positif. La résolution du blocage accepte seulement `{"comment": "Matériel reçu"}`.

### Refus d’une demande

```json
{"reason": "Le rôle demandé ne correspond pas à la politique d’accès approuvée"}
```

Le motif est obligatoire (3 à 2 000 caractères), inscrit dans l’historique et inclus dans la notification au demandeur RH et au manager responsable.

### Départ

```json
{
  "departure_date": "2027-01-15T17:00:00+01:00",
  "retention_plan": "LONG",
  "retention_days": 180,
  "retention_legal_basis": "6(1)(f)",
  "retention_purpose": "Préservation limitée des éléments nécessaires à la gestion des litiges"
}
```

`departure_date` est obligatoire et ne doit pas précéder `start_date`. `retention_plan` vaut `STANDARD` (30 jours) ou `LONG` (90, 180 ou 365 jours) ; durée et plan doivent correspondre. `retention_legal_basis` choisit un fondement de l’article 6(1)(a)-(f), à valider par le DPO/conseil juridique. `retention_purpose` décrit la finalité (10 à 1 000 caractères). Plan, durée, finalité et fondement sont conservés dans le journal d’audit.

La date de fin est calculée à partir de la date de départ. L’appel planifie le départ ; il ne révoque pas l’accès avant cette date. Le traitement externe `send-reminders` applique à l’échéance le départ planifié, révoque les sessions, puis envoie un rappel quand la fin de conservation approche (trois jours ou moins). Les deux confirmations IT et manager ne sont possibles qu’après ce rappel.

Le compte, la messagerie et l’archivage restent simulés localement : aucune boîte réelle n’est effacée ou modifiée. La clôture `CLOSED` est une trace dans l’application, pas une preuve de suppression auprès d’un fournisseur externe.

## Erreurs

```json
{
  "error": {
    "code": "invalid_transition",
    "message": "Action is not allowed in state ACTIVE"
  }
}
```

| Code HTTP | Signification |
| --- | --- |
| 400 | JSON invalide, champ refusé, données incohérentes, doublon ou transition interdite |
| 401 | Jeton absent, invalide ou expiré ; identifiants invalides à la connexion |
| 403 | Rôle ou périmètre insuffisant, compte désactivé, mode démo désactivé |
| 404 | Ressource absente |
| 409 | Mise à jour concurrente : recharger le dossier et réessayer |
| 413 | Corps supérieur à 64 Kio |
| 429 | Limite des tentatives de connexion atteinte ; `Retry-After: 900` |
| 500 | Erreur interne masquée |
| 503 | Base temporairement indisponible |

Les erreurs de validation peuvent ajouter `details`, un tableau de champs et messages. Les valeurs soumises, notamment les mots de passe, ne sont pas recopiées dans ces erreurs.

Les propriétés des réponses sont détaillées dans [le dictionnaire des données](dictionnaire-donnees.md). Retour au [sommaire](README.md).
