# MCD du domaine IAM

Le modèle conceptuel des données décrit les objets métier et leurs liens, indépendamment des types SQL. Il correspond au périmètre actuel : un utilisateur porte son identité et, s’il est employé, son dossier d’arrivée ou de départ. Il n’existe pas de dossier séparé permettant plusieurs cycles d’emploi pour la même identité.

## Étape 1 — Identifier les entités métier

| Entité | Identifiant conceptuel | Rôle |
| --- | --- | --- |
| Utilisateur | Identifiant utilisateur | Personne connue du système ; rôle RH, IT, manager ou employé |
| Événement d’audit | Identifiant événement | Trace datée d’une action et de son résultat sur un dossier |
| Notification | Identifiant notification | Message adressé à une personne au sujet d’un utilisateur |

Le rôle et l’état sont des domaines de valeurs, pas des entités autonomes. Le matériel, le ticket CAPEX et la boîte mail sont représentés par des attributs du dossier ; le backend ne gère ni inventaire matériel, ni ticket d’investissement externe, ni contenu de messagerie.

## Étape 2 — Lire les associations et cardinalités

Notation textuelle : `(0,N)` signifie zéro à plusieurs ; `(0,1)` signifie facultatif et unique ; `(1,1)` signifie obligatoire et unique.

| Association | Cardinalité du premier côté | Cardinalité du second côté | Sens |
| --- | --- | --- | --- |
| Utilisateur manager — encadre — Utilisateur suivi | Manager `(0,N)` | Utilisateur suivi `(0,1)` | Un manager peut suivre plusieurs personnes ; une personne a au plus un manager |
| Utilisateur cible — concerne — Événement d’audit | Utilisateur `(0,N)` | Événement `(1,1)` | Chaque trace appartient à un seul dossier |
| Utilisateur acteur — effectue — Événement d’audit | Acteur `(0,N)` | Événement `(0,1)` | Une trace automatique peut ne pas avoir d’acteur humain |
| Utilisateur destinataire — reçoit — Notification | Utilisateur `(0,N)` | Notification `(1,1)` | Un message a exactement un destinataire |
| Utilisateur cible — fait l’objet de — Notification | Utilisateur `(0,N)` | Notification `(1,1)` | Un message concerne exactement un dossier |

Dans le parcours de création d’un employé, le manager est **obligatoire et actif**. Le `(0,1)` du modèle global tient compte des comptes opérateurs sans manager. Cette restriction métier est plus forte que la simple association facultative stockée en base.

## Étape 3 — Visualiser le modèle

Ce diagramme utilise une notation entité-association Mermaid avec les mêmes cardinalités que le tableau ; les types physiques et clés étrangères sont réservés au MLD et au MPD.

```mermaid
erDiagram
    UTILISATEUR o|--o{ UTILISATEUR : encadre
    UTILISATEUR ||--o{ EVENEMENT_AUDIT : est_la_cible
    UTILISATEUR o|--o{ EVENEMENT_AUDIT : est_l_acteur
    UTILISATEUR ||--o{ NOTIFICATION : recoit
    UTILISATEUR ||--o{ NOTIFICATION : est_le_sujet
```

Pour lire la première ligne : chaque utilisateur suivi possède zéro ou un manager ; un utilisateur manager encadre zéro à plusieurs utilisateurs suivis. Les deux associations entre utilisateur et notification sont distinctes : le destinataire d’une notification n’est pas nécessairement la personne concernée par le dossier.

## Étape 4 — Ajouter les données techniques nécessaires

Le système ajoute deux objets techniques au modèle métier :

- **Session d’authentification** : appartient exactement à un utilisateur ; un utilisateur peut avoir zéro à plusieurs sessions. Elle conserve un hachage de jeton et une expiration.
- **Tentative de connexion** : conserve une adresse e-mail saisie, une adresse réseau et une date. Elle n’est pas reliée à un utilisateur, car une tentative peut viser une adresse inconnue.

Ces objets figurent dans le [MLD complet](MLD.md). Le système automatique n’est pas un utilisateur fictif : une trace automatique utilise un acteur absent et le libellé `SYSTEM`.

## Étape 5 — Appliquer les règles métier

1. Seules les RH créent une demande d’arrivée ou lancent un départ.
2. Seule l’IT contrôle le matériel, lève le blocage et active le compte.
3. La confirmation manager appartient au manager affecté à l’employé.
4. Le dossier n’est clôturé que lorsque les confirmations IT et manager sont toutes deux présentes.
5. Une transition, sa trace et ses notifications sont validées dans une même transaction.
6. Un compte hors de l’état `ACTIVE` ne peut pas utiliser une session applicative.

Le code ne fournit pas de parcours de réembauche après `CLOSED`, de réaffectation du manager ou de rôles multiples. Ces évolutions nécessiteraient un nouveau cadrage du modèle.

Suite : [MLD](MLD.md) · [Sommaire](README.md).
