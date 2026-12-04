# Utiliser Parcours étape par étape

L’interface React connectée est désormais servie lorsqu’un build `frontend/dist/` existe. Suivre [son guide de lancement](../frontend/README.md) : les dossiers s’ouvrent dans un tiroir, la liste devient des cartes sur mobile, les premiers pas du collaborateur sont persistés et la session survit au rechargement dans le même onglet. Le guide ci-dessous décrit aussi l’interface Flask historique, sélectionnable avec `FRONTEND_ENABLED=false` ; ses détails de présentation et de conservation de session diffèrent.

Parcours est l’interface du moteur IAM. Elle présente le dossier, son responsable et sa prochaine étape, avec une version française et une version anglaise. Après le build React, l’API et l’interface utilisent la même adresse ; aucun serveur frontend distinct n’est nécessaire.

## Étape 1 — Ouvrir l’application

1. Suivre [le démarrage](backend.md) depuis la racine du dépôt.
2. Pour l’interface React, installer ses dépendances et construire le frontend une fois : `npm.cmd --prefix frontend ci`, puis `npm.cmd run frontend:build`. Flask sert alors le build à `http://127.0.0.1:5000` (ou au port configuré). Sans build, l’interface Flask historique reste disponible ; voir le [guide React](../frontend/README.md).
3. Se connecter avec les identifiants remis par l’IT. Pour la démo locale, consulter [les comptes de démonstration](comptes-demo.md) ; le mot de passe partagé se récupère uniquement depuis le fichier privé `instance/demo-credentials.json`.
4. Le bouton « Afficher le mot de passe » permet de contrôler sa saisie ; copier-coller et gestionnaires de mots de passe sont acceptés.
5. Si une erreur apparaît, suivre le lien de son récapitulatif pour revenir au champ concerné.

Les mots de passe ne sont pas affichés automatiquement dans la page. Le rôle découle du compte connecté. En mode démonstration uniquement, un sélecteur permet au jury de passer entre les cinq comptes actifs fictifs autorisés sans se déconnecter. Les huit comptes et leurs scénarios initiaux sont décrits dans le guide dédié. Le serveur émet une session rattachée à l’acteur choisi ; les droits des dossiers restent vérifiés par l’API. Cette route est interdite hors démonstration et aux comptes sans provenance de peuplement démo.

## Étape 2 — Adapter l’affichage

1. Utiliser `EN` ou `FR` dans l’en-tête pour changer de langue sans se déconnecter.
2. Ouvrir « Affichage » pour choisir 100 %, 115 % ou 125 %, renforcer les contrastes ou augmenter l’espacement de lecture.
3. Utiliser aussi le zoom du navigateur ; il n’est pas bloqué.
4. Au clavier, commencer par « Aller au contenu principal », puis naviguer avec Tab et Maj+Tab.
5. Ouvrir « Aide » pour retrouver les responsabilités et commandes clavier.

Les réglages sont conservés sur l’appareil. Le mode sombre suit la préférence du système, tout comme la réduction des mouvements. Le format des dates suit la langue de l’interface, avec le fuseau du compte explicitement affiché. Les messages déjà reçus restent dans la langue du destinataire, indiquée aux technologies d’assistance par `lang`. Le changement d’acteur démo applique sa langue et son fuseau.

## Étape 3 — Repérer les dossiers à traiter

Le tableau de bord affiche les effectifs en vérification IT, en blocage matériel, actifs et en suivi de départ. Les dossiers sont triés pour faire apparaître d’abord ceux sur lesquels vous pouvez intervenir. Le filtre « Actions qui me concernent » fournit une vue de votre travail restant.

1. Rechercher un nom ou une adresse e-mail.
2. Choisir un état pour restreindre la liste, si nécessaire.
3. Cocher « Actions qui me concernent » pour ne garder que vos actions disponibles.
4. Ouvrir un dossier par son bouton nommé, sans devoir cliquer une zone ambiguë.
5. Lire « Prochaine étape », les informations du collaborateur et l’historique.

Les comptes opérateurs ne figurent pas comme dossiers collaborateurs. Les employés voient leur dossier ; les managers voient leurs collaborateurs affectés ; RH et IT voient les dossiers autorisés par l’API. Un état actif reste un compte fonctionnel, même si les RH peuvent préparer son départ.

## Étape 4 — Préparer une arrivée avec les RH

1. Ouvrir « Nouvelle arrivée ».
2. Saisir nom, e-mail et manager ; service et pays sont facultatifs.
3. Renseigner la date et l’heure d’arrivée dans le **fuseau du navigateur indiqué sous le champ**.
4. Choisir séparément le fuseau du collaborateur et sa langue de notifications.
5. Créer la demande. En cas d’erreur, les informations déjà saisies restent dans la fenêtre.
6. Vérifier l’état « En cours — décision IT en attente » sur la fiche ouverte après enregistrement.

Le champ de date est converti en instant UTC avant l’envoi. Le fuseau du collaborateur ne modifie pas rétroactivement l’heure locale saisie : la distinction est affichée dans le formulaire.
Le détail affiche en tête le **suivi de la demande** (Envoyée, En cours, En pause, Validée ou Refusée), actualisé toutes les cinq secondes avec l’heure de synchronisation ; les sept étapes détaillées restent disponibles sous « Voir toutes les étapes du parcours ». L’IT peut accepter, mettre en pause avec motif obligatoire ou refuser avec motif obligatoire ; le demandeur voit la décision et son commentaire dans le journal.
Après activation, le collaborateur actif retrouve dans son dossier le résumé reçu par notification et une liste de premiers pas. L’IT provisionne le mot de passe séparément ; aucune notification ne contient de secret.

## Étape 5 — Préparer le matériel avec l’IT

1. Ouvrir un dossier « En cours — décision IT en attente ».
2. Choisir « Vérifier le matériel » puis une réponse explicite.
3. Si le matériel manque, enregistrer le blocage : la fiche affiche la référence d’investissement et la condition de reprise.
4. À réception, confirmer le matériel puis activer le compte.
5. Remettre séparément le mot de passe, via le canal de l’équipe IT et la [commande d’administration](exploitation.md).

La disponibilité du matériel et l’activation constituent deux actions distinctes. Les notifications permettent au manager de suivre leur résultat.

## Étape 6 — Accompagner le départ

1. Avec les RH, ouvrir un dossier actif puis « Préparer le départ ».
2. Saisir la date cible, choisir Standard (30 jours) ou Long (90, 180 ou 365 jours), puis renseigner la finalité et le fondement RGPD validé par le DPO/conseil juridique.
3. Vérifier la date cible et la fin de conservation dans la fiche, puis confirmer l’action.
4. Le compte reste actif jusqu’à la date cible. Le job planifié applique alors le départ et révoque les sessions.
5. Le job envoie un rappel quand la fin de conservation approche (trois jours ou moins). Dans une démo, RH ou IT peuvent simuler la prise d’effet et le rappel.
6. Après le rappel, l’IT puis le manager affecté peuvent utiliser « Confirmer ma partie de la clôture ».
7. Après les deux confirmations, vérifier l’état « Clôturé » et l’historique des deux décisions.

La deuxième confirmation clôt le dossier localement. L’application n’intègre pas de messagerie externe et ne supprime aucune boîte réelle ; l’exécution et la preuve de suppression auprès du système source restent à raccorder.

## Étape 7 — Lire les notifications

1. Ouvrir « Notifications » depuis la navigation, ou la cloche de l’en-tête pour utiliser le tiroir latéral.
2. Lire le titre, le message et la date ; l’état « Non lue » ou « Lue » est exprimé en texte.
3. Consulter le dossier correspondant ou marquer le message comme lu.
4. Le compteur vérifie les nouveaux messages toutes les trente secondes tant que la page est visible et qu’aucune fenêtre n’est ouverte. Les dossiers et le détail consulté sont également actualisés périodiquement ; les changements de statut sont annoncés. Utiliser « Actualiser » pour demander une mise à jour immédiate.

## Étape 8 — Gérer sa session

Une session dure huit heures. Un avertissement apparaît dans les cinq dernières minutes et propose une prolongation explicite. Si elle expire pendant une saisie, une reconnexion conserve le formulaire dans la page ; reprendre et valider l’action après reconnexion. Aucun envoi métier n’est rejoué automatiquement.

Le bouton de déconnexion demande confirmation. Une actualisation complète ou fermeture de l’onglet efface le jeton et les formulaires non envoyés : les données personnelles ne sont pas conservées comme brouillons dans le stockage du navigateur.

Suite : [accessibilité et vérifications](accessibilite.md) · [Sommaire](README.md).
