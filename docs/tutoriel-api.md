# Tutoriel du cycle de vie complet

Ce parcours utilise PowerShell et une instance **de démonstration** démarrée selon [le guide backend](backend.md). Exécuter les étapes dans l’ordre dans le second terminal, depuis la racine du dépôt. Elles créent un nouveau dossier fictif et le clôturent ; elles ne modifient aucun compte externe.

## Étape 1 — Préparer les appels et ouvrir trois sessions

```powershell
$baseUrl = 'http://127.0.0.1:5000/api'
$demo = Get-Content -Raw instance/demo-credentials.json | ConvertFrom-Json

function Open-DemoSession([string]$email) {
    $body = @{ email = $email; password = $demo.password } | ConvertTo-Json
    $session = Invoke-RestMethod -Method Post -Uri "$baseUrl/auth/login" -ContentType application/json -Body $body
    return @{ Authorization = "Bearer $($session.access_token)" }
}

function Send-Workflow([string]$path, [hashtable]$headers, [hashtable]$payload) {
    Invoke-RestMethod -Method Post -Uri "$baseUrl/workflow/$path" -Headers $headers -ContentType application/json -Body ($payload | ConvertTo-Json)
}

$hrHeaders = Open-DemoSession 'hr@example.com'
$itHeaders = Open-DemoSession 'it@example.com'
$managerHeaders = Open-DemoSession 'manager.us@example.com'
$manager = Invoke-RestMethod -Uri "$baseUrl/auth/me" -Headers $managerHeaders
```

Résultat attendu : trois sessions distinctes et un profil manager. Les jetons ne sont pas affichés. Si la connexion renvoie 429, attendre quinze minutes ; relancer plusieurs fois la connexion compte aussi comme plusieurs tentatives.

## Étape 2 — Créer la demande avec le compte RH

```powershell
$suffix = [guid]::NewGuid().ToString('N').Substring(0, 12)
$employee = Send-Workflow 'onboard' $hrHeaders @{
    full_name = 'Demo Documentation'
    email = "demo-$suffix@example.com"
    manager_id = $manager.id
    start_date = [DateTimeOffset]::UtcNow.AddDays(-1).ToString('o')
    timezone = 'Europe/Paris'
    preferred_language = 'FR'
    department = 'Engineering'
    country = 'France'
}
$employeeId = $employee.id
$employee | Select-Object id, email, status
```

Résultat attendu : `PENDING_IT_CHECK`. L’adresse aléatoire permet de rejouer le tutoriel sans collision.

## Étape 3 — Déclarer le matériel indisponible avec le compte IT

```powershell
$employee = Send-Workflow "$employeeId/hardware-check" $itHeaders @{
    is_available = $false
    comment = 'Ordinateur en attente de livraison'
}
$employee | Select-Object status, hardware_available, investment_ticket_ref
```

Résultat attendu : `ON_HOLD_HARDWARE`, matériel `False`, référence `CAPEX-...`. Les RH et le manager reçoivent une notification et voient le motif dans l’historique. Une activation à ce stade est refusée. L’IT peut aussi refuser la demande avec un motif via `/workflow/<id>/reject`.

## Étape 4 — Résoudre le blocage puis activer

```powershell
$employee = Send-Workflow "$employeeId/resolve-hardware" $itHeaders @{ comment = 'Ordinateur reçu' }
$employee.status
$employee = Send-Workflow "$employeeId/activate" $itHeaders @{}
$employee.status
```

Résultats attendus, dans l’ordre : `ACCOUNT_PROVISIONED`, puis `ACTIVE`. Le manager reçoit un résumé en anglais, avec la date dans le fuseau de New York.

Le dossier créé via l’API n’a pas encore de mot de passe. Si l’on souhaite tester sa connexion, exécuter la commande suivante, choisir un mot de passe dans la saisie masquée, puis utiliser `/auth/login` avec son adresse. Cette opération est facultative pour continuer le tutoriel :

```powershell
.\.venv\Scripts\python.exe -m flask --app backend.app set-password $employee.email
```

## Étape 5 — Lire et marquer une notification du manager

```powershell
$notifications = Invoke-RestMethod -Uri "$baseUrl/notifications/$($manager.id)?unread=true" -Headers $managerHeaders
$notice = $notifications | Where-Object { $_.target_user_id -eq $employeeId } | Select-Object -First 1
$notice | Select-Object title, message, type
Invoke-RestMethod -Method Patch -Uri "$baseUrl/notifications/$($notice.id)/read" -Headers $managerHeaders -ContentType application/json -Body '{}'
```

Résultat attendu : `is_read = True`. Si une base de démonstration contient plus de 100 notifications non lues, utiliser la pagination documentée dans [API.md](API.md). Cette route refuse l’accès à la boîte d’un autre destinataire.

## Étape 6 — Lancer le départ avec le compte RH

```powershell
$employee = Send-Workflow "$employeeId/offboard" $hrHeaders @{
    departure_date = [DateTimeOffset]::UtcNow.AddDays(1).ToString('o')
    retention_plan = 'STANDARD'
    retention_days = 30
    retention_legal_basis = '6(1)(f)'
    retention_purpose = 'Continuité opérationnelle et clôture administrative'
}
$employee | Select-Object status, departure_date, mailbox_end_date
```

Résultat attendu : `OFFBOARDING_INITIATED`, avec une fin de suivi à départ + 30 jours. Choisir en production uniquement la base légale validée par le DPO/conseil juridique. L’accès reste possible jusqu’à la date cible.

Dans une démo, appliquer la prise d’effet sans attendre cette date :

```powershell
$departure = Send-Workflow "$employeeId/simulate-departure" $itHeaders @{}
$departure.user | Select-Object status
```

Résultat attendu : `MAILBOX_MONITORING`. Les sessions employé sont alors révoquées ; après cela, son ancien jeton doit être refusé. Hors démo, le job périodique `send-reminders` applique la prise d’effet à la date cible.

## Étape 7 — Forcer le rappel en démonstration

```powershell
$reminder = Send-Workflow "$employeeId/simulate-reminder" $itHeaders @{}
$reminder.triggered
$reminder.user.status
```

Résultat attendu : `True`, puis `REMINDER_SENT`. La date de fin n’a pas changé. Un deuxième appel renvoie `triggered = False`. Hors mode démo, l’appel renvoie 403 ; le job planifié assure alors les rappels à l’échéance.

## Étape 8 — Confirmer une fois avec IT, puis avec le manager affecté

```powershell
$employee = Send-Workflow "$employeeId/confirm-closure" $itHeaders @{}
$employee | Select-Object status, it_closure_confirmed, manager_closure_confirmed

$employee = Send-Workflow "$employeeId/confirm-closure" $managerHeaders @{}
$employee | Select-Object status, it_closure_confirmed, manager_closure_confirmed, mailbox_archived_at
```

Premier résultat : le dossier reste `REMINDER_SENT`, avec seulement la confirmation IT. Deuxième résultat : `CLOSED`, deux confirmations `True` et une date d’archivage local. Le parcours autorise cette clôture avant les trente jours : aucun service de messagerie réel n’est modifié.

## Étape 9 — Examiner l’historique et fermer les sessions

```powershell
$timeline = Invoke-RestMethod -Uri "$baseUrl/users/$employeeId/timeline" -Headers $hrHeaders
$timeline.audit_logs | Select-Object timestamp, actor_role, action, previous_status, new_status
$timeline.pending_actions

foreach ($sessionHeaders in @($hrHeaders, $itHeaders, $managerHeaders)) {
    Invoke-RestMethod -Method Post -Uri "$baseUrl/auth/logout" -Headers $sessionHeaders -ContentType application/json -Body '{}'
}
```

Résultat attendu : dix événements métier, aucune action restante, puis trois confirmations de déconnexion. Le départ planifié et sa prise d’effet sont audités séparément. Si le mot de passe a été attribué à l’étape 4, l’audit comporte aussi `PASSWORD_RESET`. Le dossier reste en base pour conserver son historique ; aucun fournisseur de messagerie externe n’est supprimé ou modifié.

Suite : [modèles de données](MCD.md) · [Exploitation](exploitation.md) · [Sommaire](README.md).
