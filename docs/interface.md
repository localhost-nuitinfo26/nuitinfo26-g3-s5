# Utiliser Parcours étape par étape

Parcours est l’interface du moteur IAM. Elle présente le dossier, son responsable et sa prochaine étape, avec une version française et une version anglaise. Le serveur et l’interface utilisent la même adresse ; aucune installation frontend séparée n’est nécessaire.

## Étape 1 — Ouvrir l’application

1. Suivre [le démarrage](backend.md) depuis la racine du dépôt.
2. Ouvrir `http://127.0.0.1:5000` dans un navigateur récent, ou le port configuré.
3. Se connecter avec les identifiants remis par l’IT. Dans une instance démo, l’administrateur retrouve les comptes dans `instance/demo-credentials.json`.
4. Le bouton « Afficher le mot de passe » permet de contrôler sa saisie ; copier-coller et gestionnaires de mots de passe sont acceptés.
5. Si une erreur apparaît, suivre le lien de son récapitulatif pour revenir au champ concerné.

Les mots de passe ne sont pas affichés automatiquement dans la page. Le rôle découle du compte connecté : aucun sélecteur de rôle ne contourne les permissions.

## Étape 2 — Adapter l’affichage

1. Utiliser `EN` ou `FR` dans l’en-tête pour changer de langue sans se déconnecter.
2. Ouvrir « Affichage » pour agrandir le texte ou renforcer les contrastes.
3. Utiliser aussi le zoom du navigateur ; il n’est pas bloqué.
4. Au clavier, commencer par « Aller au contenu principal », puis naviguer avec Tab et Maj+Tab.
5. Ouvrir « Aide » pour retrouver les responsabilités et commandes clavier.

Les réglages sont conservés sur l’appareil. Le format des dates suit la langue de l’interface, avec le fuseau du compte explicitement affiché. Les messages déjà reçus restent dans la langue de notification du destinataire, indiquée aux technologies d’assistance par `lang`.

## Étape 3 — Repérer les dossiers à traiter

Le tableau de bord affiche les effectifs des dossiers visibles, les actions de votre rôle, les blocages matériel et les départs. Les dossiers sont triés pour faire apparaître d’abord ceux sur lesquels vous pouvez intervenir.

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
6. Vérifier l’état « Vérification IT » sur la fiche ouverte après enregistrement.

Le champ de date est converti en instant UTC avant l’envoi. Le fuseau du collaborateur ne modifie pas rétroactivement l’heure locale saisie : la distinction est affichée dans le formulaire.

## Étape 5 — Préparer le matériel avec l’IT

1. Ouvrir un dossier « Vérification IT ».
2. Choisir « Vérifier le matériel » puis une réponse explicite.
3. Si le matériel manque, enregistrer le blocage : la fiche affiche la référence d’investissement et la condition de reprise.
4. À réception, confirmer le matériel puis activer le compte.
5. Remettre séparément le mot de passe, via le canal de l’équipe IT et la [commande d’administration](exploitation.md).

La disponibilité du matériel et l’activation constituent deux actions distinctes. Les notifications permettent au manager de suivre leur résultat.

## Étape 6 — Accompagner le départ

1. Avec les RH, ouvrir un dossier actif puis « Préparer le départ ».
2. Lire l’avertissement : **l’accès est révoqué immédiatement**, même si la date saisie est future.
3. Renseigner la date et la durée de suivi, puis cocher la confirmation des conséquences.
4. Vérifier la date de fin du suivi dans la fiche.
5. Dans une démo, RH ou IT peuvent simuler le rappel. En exploitation, le job planifié déclenche le rappel à l’approche de l’échéance.
6. Avec l’IT puis le manager affecté, utiliser « Confirmer ma partie de la clôture ».
7. Après les deux confirmations, vérifier l’état « Clôturé » et l’historique des deux décisions.

La deuxième confirmation clôture immédiatement, même avant la fin du suivi. L’avertissement l’explique avant validation. L’archivage reste local à cette application ; aucune messagerie externe n’est modifiée.

## Étape 7 — Lire les notifications

1. Ouvrir « Notifications » depuis la navigation.
2. Lire le titre, le message et la date ; l’état « Non lue » ou « Lue » est exprimé en texte.
3. Consulter le dossier correspondant ou marquer le message comme lu.
4. Utiliser « Actualiser » pour récupérer les nouveaux messages ; l’interface ne déplace pas automatiquement le focus lors d’un rafraîchissement périodique.

## Étape 8 — Gérer sa session

Une session dure huit heures. Un avertissement apparaît dans les cinq dernières minutes et propose une prolongation explicite. Si elle expire pendant une saisie, une reconnexion conserve le formulaire dans la page ; reprendre et valider l’action après reconnexion. Aucun envoi métier n’est rejoué automatiquement.

Le bouton de déconnexion demande confirmation. Une actualisation complète ou fermeture de l’onglet efface le jeton et les formulaires non envoyés : les données personnelles ne sont pas conservées comme brouillons dans le stockage du navigateur.

Suite : [accessibilité et vérifications](accessibilite.md) · [Sommaire](README.md).
