# Parcours — Nuit de l’Info 2026 · G3 · Défi secondaire S5 FläktGroup

**Parcours** accompagne les arrivées et les départs de collaborateurs FläktGroup : interface FR/EN, moteur IAM transactionnel et contrôles d’accessibilité.

| Attendu du défi | Où le trouver |
| --- | --- |
| Arrivée en étapes : demande validée par l’IT (accepter, refuser, mettre en pause) | [Interface](docs/interface.md), étapes 4 et 5 |
| Suivi en temps réel : Envoyée → En cours → En pause → Validée | Fiche du dossier, bloc « Suivi de la demande » |
| Récapitulatif à l’activation et prise en main guidée | Fiche d’un collaborateur actif ; notifications `SUMMARY` |
| Départ maîtrisé : échéance, conservation Standard/Longue, rappel RGPD | [Interface](docs/interface.md), étape 6 |
| Accessibilité clavier, lecteur d’écran, contrastes | [Accessibilité](docs/accessibilite.md) |
| Choix de conception | [Choix de conception](docs/choix-conception.md) |

## Démarrer

```powershell
npm.cmd --prefix frontend ci
npm.cmd run frontend:build
.\.venv\Scripts\python.exe -m backend.app
```

Puis ouvrir `http://127.0.0.1:5000`. Détails : [backend](docs/backend.md) · [interface React](frontend/README.md) · [comptes de démonstration](docs/comptes-demo.md) · [déploiement Render](docs/render-deploy.md).

## Documentation

Tout est indexé dans [docs/README.md](docs/README.md) : [étude FläktGroup](docs/etude-flaktgroup.md), [système de design](DESIGN.md), [MCD](docs/MCD.md), [MLD](docs/MLD.md), [MPD](docs/MPD.md), [API](docs/API.md).
