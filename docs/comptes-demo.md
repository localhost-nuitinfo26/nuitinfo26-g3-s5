# Comptes de démonstration

Ces comptes sont fictifs et réservés à une instance de démonstration. Ne pas
activer le mode démo avec des données personnelles réelles.

## Accès

Le peuplement initial crée huit comptes. Ils partagent un mot de passe généré
localement ; seuls les cinq comptes actifs peuvent se connecter au départ.
L’authentification vérifie l’état du compte : les comptes collaborateurs en
attente, bloqués ou en suivi de départ ne peuvent pas ouvrir de session tant
qu’ils ne sont pas actifs.

| Adresse | Rôle | Langue | État initial / scénario |
| --- | --- | --- | --- |
| `hr@example.com` | RH | Français | Actif ; pilotage des dossiers |
| `it@example.com` | IT | Français | Actif ; décisions matériel et accès |
| `manager.de@example.com` | Manager | Anglais | Actif ; équipe Allemagne |
| `manager.us@example.com` | Manager | Anglais | Actif ; équipe États-Unis |
| `employee1@example.com` | Collaborateur | Français | En attente de vérification IT |
| `employee2@example.com` | Collaborateur | Français | En attente de matériel |
| `employee3@example.com` | Collaborateur | Français | Actif ; premiers pas persistés |
| `employee4@example.com` | Collaborateur | Français | Suivi de messagerie après départ |

Le sélecteur de rôle de la démo propose les cinq comptes actifs au moment du
peuplement : RH, IT, les deux managers et `employee3@example.com`. Les états
évoluent au fil des actions ; les mots de passe ne changent pas avec eux.

## Retrouver le mot de passe partagé

Le mot de passe est aléatoire par défaut. Il est enregistré uniquement dans le
fichier privé `instance/demo-credentials.json`, ignoré par Git ; la base ne
conserve que son hachage. Depuis PowerShell, à la racine du dépôt :

```powershell
$demoCredentials = Get-Content -Raw '.\instance\demo-credentials.json' | ConvertFrom-Json
$demoCredentials.password
```

Si l’instance utilise `IAM_INSTANCE_PATH`, chercher le fichier dans ce
répertoire. Il est créé une seule fois lors du peuplement d’une base vide. Une
base déjà peuplée n’est pas réinitialisée et son mot de passe n’est pas remplacé
par un nouveau lancement.

`DEMO_PASSWORD` peut définir le mot de passe avant le premier peuplement.
Après création des comptes, utiliser la commande `set-password` décrite dans
[le guide d’exploitation](exploitation.md) pour modifier un mot de passe.

Sur Render, le Blueprint génère `DEMO_PASSWORD` comme variable secrète. Lire sa
valeur dans les paramètres privés du service ; le fichier local
`instance/demo-credentials.json` n’est pas persistant sur le plan gratuit.

Ne pas copier ce mot de passe dans le code, la documentation versionnée, les
captures d’écran ou les journaux. Ne jamais réutiliser un mot de passe de démo
sur un autre service.
