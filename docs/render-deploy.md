# Déployer la démo sur Render

Le Blueprint [`render.yaml`](../render.yaml) crée un service web Docker et une
base PostgreSQL dans la région de Francfort. Le conteneur construit le frontend
React puis lance Flask/Waitress ; `/api/health` sert de contrôle de santé.

## Créer le service

1. Dans le tableau de bord, créer un **Blueprint** depuis l’URL publique du
   dépôt et choisir la branche `feat/iam-workflow`.
2. Vérifier les ressources proposées : `parcours-demo` et `parcours-demo-db`,
   toutes deux sur le plan gratuit, puis confirmer leur création.
3. Attendre que le déploiement et le contrôle `/api/health` réussissent.
4. Ouvrir l’URL `onrender.com` du service. Le premier démarrage crée les comptes
   fictifs dans PostgreSQL.

Cette instance utilise l’URL publique du dépôt, sans connexion GitHub Render :
l’auto-déploiement n’est donc pas disponible. Après un push, ouvrir le service
et choisir **Manual Deploy → Deploy latest commit**. Pour prendre en compte une
modification de `render.yaml`, lancer aussi **Manual sync** depuis le Blueprint.

Le Blueprint génère `DEMO_PASSWORD` comme variable secrète Render. Pour les
comptes de démonstration, consulter les [adresses et rôles](comptes-demo.md) ;
le mot de passe initial est celui de cette variable Render. Ne pas le copier
dans Git, les journaux ou les captures.

## Limites du plan gratuit

- Le service web peut s’arrêter après une période d’inactivité et mettre environ
  une minute à redémarrer à la prochaine visite. Son système de fichiers est
  éphémère ; la base PostgreSQL, et non le disque du conteneur, conserve les
  dossiers entre les déploiements.
- La base PostgreSQL gratuite expire 30 jours après sa création. Render la rend
  inaccessible à l’échéance puis la supprime après 14 jours supplémentaires si
  elle n’est pas mise à niveau. Les données de démonstration ne sont pas
  sauvegardées par ce plan.
- Cette configuration expose des comptes fictifs avec le mode démo activé.
  Elle n’est pas destinée à des données personnelles réelles ni à la production.

Avant l’expiration, exporter les données ou mettre la base à niveau depuis
Render. Pour une instance durable, désactiver le mode démo, utiliser une base
PostgreSQL payante et provisionner les opérateurs par une procédure
d’administration sécurisée.
