# Choix de conception

## Traçabilité et responsabilités

Le parcours est une machine à états contrôlée côté serveur : les RH créent une demande, l’IT vérifie les prérequis, peut accepter, mettre en attente avec motif, refuser avec motif, puis activer le compte. Le manager est informé et intervient dans la clôture. Les transitions et leurs commentaires sont ajoutés à un journal append-only ; l’interface expose l’état courant, l’historique, les motifs et les prochaines actions. L’actualisation périodique complète l’action « Actualiser » sans remplacer la validation des rôles par le navigateur.

## Conservation et clôture

Le départ est planifié avec une date cible. Le compte reste utilisable jusqu’à cette date ; le traitement périodique révoque alors les sessions et démarre la conservation. Le choix est limité à un plan Standard de 30 jours ou Long de 90, 180 ou 365 jours. Le demandeur doit enregistrer une finalité et choisir le fondement de l’article 6(1) validé par son DPO ou son conseil juridique ; la décision est conservée à l’audit. Un rappel est envoyé au plus tard dans les trois jours précédant l’échéance. Les confirmations IT et manager ne sont possibles qu’après ce rappel.

Le projet n’intègre ni fournisseur de messagerie ni annuaire externe : il ne supprime pas de boîte réelle. `CLOSED` trace la clôture locale ; une mise en production exige de raccorder le job de rétention au système source, de contrôler la suppression effective et de définir séparément les durées applicables au dossier d’audit.

## Accessibilité inclusive

Les éléments HTML natifs, le lien d’évitement, les libellés, les états textuels et les régions `aria-live` servent clavier et lecteur d’écran. Les fenêtres modales reçoivent le focus, le conservent au clavier et le restituent à leur déclencheur ; les mises à jour de statut déplacent le focus uniquement si le détail consulté change. Les états ne reposent pas sur la couleur seule. Les couleurs, les cibles tactiles, le reflow et le zoom sont vérifiés par axe-core et Playwright ; les vérifications avec lecteurs d’écran, zoom réel et utilisateurs restent nécessaires avant toute déclaration de conformité certifiée.

Pour présenter le parcours : afficher d’abord une demande en attente, montrer une mise en attente avec motif, une acceptation puis le récapitulatif d’activation, et terminer par le départ planifié, le rappel préalable et les deux confirmations.
