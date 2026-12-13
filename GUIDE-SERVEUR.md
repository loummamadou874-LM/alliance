# Alliance — mettre en marche le serveur (Supabase)

Ce guide rend l'application **réellement fonctionnelle** : vrais comptes, profils visibles entre membres, photos, demandes d'alliance, messagerie en direct, blocage, signalements traités par une équipe de modération, export et suppression des données.

Tant que `config.js` est vide, le site reste en **mode démonstration** (comme aujourd'hui). Dès qu'il est rempli, il passe en **mode réel**.

Durée : 20 à 30 minutes. Aucune installation sur votre ordinateur.

---

## Étape 1 — Créer le projet Supabase (gratuit)

1. Allez sur **supabase.com** → *Start your project* → connectez-vous avec GitHub.
2. *New project* :
   - **Name** : `Alliance`
   - **Database password** : cliquez sur *Generate a password*, puis **gardez-le pour vous** (gestionnaire de mots de passe). Ne l'envoyez à personne, pas même à Claude.
   - **Region** : *West EU (Paris)*, la plus proche de Dakar parmi les régions proposées.
   - **Plan** : *Free*.
3. Attendez 1 à 2 minutes que le projet soit prêt.

## Étape 2 — Installer la base de données

1. Ouvrez le fichier **`supabase/schema.sql`** (dans ce dépôt GitHub, ou dans le dossier Google Drive « Alliance ») et copiez **tout** son contenu.
2. Dans Supabase, menu de gauche : **SQL Editor** → *New query*.
3. Collez, puis cliquez **Run**. Si Supabase signale des « opérations destructrices », confirmez : le script ne supprime que d'anciennes règles pour les remplacer.
4. Résultat attendu : *Success. No rows returned*.

Le script crée les tables, les règles de sécurité (chaque membre ne voit que ce qu'il a le droit de voir), les espaces de stockage privés pour les photos et les selfies, et la messagerie en direct.
**Il peut être relancé sans risque** : c'est aussi la façon d'installer une mise à jour de la base.

## Étape 3 — Régler la connexion des membres

Menu **Authentication** :

1. **URL Configuration**
   - *Site URL* : `https://loummamadou874-lm.github.io/alliance/`
   - *Redirect URLs* → *Add URL* : `https://loummamadou874-lm.github.io/alliance/**`
   (Sans cela, les liens reçus par e-mail ne ramènent pas vers le site.)
2. **Sign In / Providers → Email**
   - *Minimum password length* : **8**.
   - *Confirm email* : voir l'encadré ci-dessous.

> **Confirmation par e-mail : à lire avant de lancer.**
> Le service d'e-mails fourni par Supabase n'envoie qu'**aux adresses des membres de votre équipe Supabase**, et seulement quelques messages par heure. Il ne suffit donc pas pour de vrais membres.
> - **Pour un premier test entre volontaires connus** : désactivez *Confirm email*. L'inscription est immédiate. En revanche, « mot de passe oublié » ne fonctionnera pas.
> - **Avant l'ouverture au public** : branchez un service d'envoi d'e-mails (par exemple **Brevo**, offre gratuite d'environ 300 e-mails par jour) dans **Authentication → Emails → SMTP Settings**, puis **réactivez *Confirm email***. La confirmation empêche quelqu'un de s'inscrire avec l'adresse d'une autre personne.
>
> L'application gère les deux cas. Avec confirmation, la personne reçoit un lien. En l'ouvrant, son profil est créé automatiquement, même si elle ouvre le lien sur un autre appareil.

(Les intitulés exacts des menus Supabase peuvent légèrement changer avec le temps.)

## Étape 4 — Brancher le site sur le serveur

Il faut deux informations **publiques par nature** (elles sont faites pour figurer dans le site) :

- **Project URL** : bouton **Connect** en haut du tableau de bord, ou *Project Settings → Data API*. Elle a la forme `https://xxxxxxxx.supabase.co`.
- **Publishable key** : *Project Settings → API Keys*. Elle commence par `sb_publishable_…`. Une ancienne clé « anon public » convient aussi.

> ⚠️ Ne copiez jamais la clé **secret** (`sb_secret_…`), la clé **service_role**, ni le mot de passe de la base. Elles donnent tous les droits sur toutes les données.

Deux possibilités :

- **Envoyez ces deux informations à Claude**, qui remplit `config.js` et met le site à jour.
- **Ou faites-le vous-même sur GitHub** :
  1. Ouvrez le dépôt `alliance`, puis le fichier `config.js`.
  2. Cliquez sur le crayon (*Edit*).
  3. Remplissez les deux premières lignes entre les apostrophes :
     ```js
     supabaseUrl: 'https://xxxxxxxx.supabase.co',
     supabaseKey: 'sb_publishable_xxxxxxxxxxxx',
     contact: 'contact@votre-domaine.sn'   // facultatif : montré aux membres suspendus
     ```
  4. Cliquez *Commit changes*. Le site est à jour en 1 à 2 minutes.

## Étape 5 — Vérifier que tout marche

1. Ouvrez le site → *Commencer sur le web* → répondez au questionnaire → créez votre compte.
2. Sur un autre appareil (ou en navigation privée), inscrivez une personne de l'autre sexe.
3. Elle doit vous voir dans « Près de chez vous ». Proposez une alliance, acceptez-la, puis écrivez-vous : les messages arrivent en direct.

## Étape 6 — Désigner l'équipe de modération

1. Créez d'abord votre compte dans l'application (étape 5).
2. Dans **SQL Editor**, exécutez (avec votre e-mail) :
   ```sql
   insert into public.moderateurs (user_id)
   select id from auth.users where email = 'votre.email@exemple.com';
   ```
3. Ouvrez **`https://loummamadou874-lm.github.io/alliance/moderation.html`** et connectez-vous avec ce même compte.

La page de modération contient trois onglets :

- **Signalements** : lire le motif et les précisions, voir la conversation entre les deux personnes, prendre en charge, clore avec une décision. L'auteur du signalement voit cette décision dans *Profil › Mes signalements*. Vous pouvez aussi suspendre ou réactiver le compte signalé.
- **Vérifications** : comparer le selfie à la photo de profil, puis valider (badge « Vérifié ») ou refuser avec un motif. Le selfie est supprimé dès la décision.
- **Membres** : rechercher un membre, le suspendre ou le réactiver. Un compte suspendu ne voit plus personne et ne peut plus écrire.

Pour retirer un modérateur :
```sql
delete from public.moderateurs where user_id = (select id from auth.users where email = 'email@exemple.com');
```

---

## Ce qui fonctionne réellement en mode serveur

- **Comptes** : inscription par e-mail et mot de passe, connexion depuis n'importe quel appareil, mot de passe oublié (avec un service d'e-mails, voir l'étape 3), déconnexion. Une session est fermée automatiquement si le mot de passe a été changé ailleurs.
- **Profils** : questionnaire, présentation, centres d'intérêt, église, verset, témoin. Les réglages sont enregistrés sur le serveur.
- **Photos** : envoi depuis le téléphone, réduites et nettoyées (la position GPS cachée dans les photos est retirée), stockées en privé. Chaque membre peut réserver sa photo à ses alliances.
- **Rencontres** : seuls les profils de l'autre sexe sont proposés, triés par distance et par compatibilité. Le comptage des membres pendant l'inscription est réel.
- **Visibilité** :
  - *Profil actif* : visible par tous ;
  - *En pause* : seules les personnes déjà en lien vous voient ;
  - *En discussion* : vous restez visible, mais ne recevez plus de nouvelles demandes.
- **Demandes d'alliance** : 20 au maximum par 24 heures. Le refus est discret : l'expéditeur n'en est pas informé. Deux demandes croisées concluent l'alliance.
- **Messagerie en direct** : ouverte seulement entre personnes en alliance, avec un indicateur de messages non lus. Limite de 20 messages par minute contre les abus.
- **Sécurité** : blocage, signalements, suspension, vérification par selfie. Le texte saisi par les membres est neutralisé, pour empêcher l'injection de code.
- **Données personnelles** : export complet (*Profil › Mes données*) et suppression définitive du compte, photos comprises. Les signalements sont conservés sans lien avec le compte supprimé.

## Ce qui reste en démonstration

- **Paiements** : aucun prélèvement réel. Un vrai paiement demande un prestataire, par exemple Wave, Orange Money ou PayDunya.
- **Appel vidéo** : affiche « bientôt ».
- **Invitation du témoin spirituel** : affiche « bientôt ».
- **Notifications** : pas d'e-mail ni de notification sur le téléphone. Les nouveautés apparaissent seulement quand l'application est ouverte.
- **Coach** et **Académie du mariage** : contenus fixes.

## À savoir sur l'offre gratuite de Supabase

- Un projet **sans activité pendant 7 jours est mis en pause**. Il se réactive depuis le tableau de bord, et les données sont conservées.
- Volumes inclus : environ 500 Mo de base de données, 1 Go de photos, 50 000 utilisateurs actifs par mois. C'est largement suffisant pour démarrer.
- **Pas de sauvegarde automatique téléchargeable** sur l'offre gratuite. Avant l'ouverture au public, passez à l'offre Pro (environ 25 $ par mois). Elle supprime aussi la mise en pause et ajoute des sauvegardes quotidiennes.

## Avant toute ouverture au public (obligations)

- **CDP (Commission de protection des données personnelles, Sénégal)** : Alliance traite des données sensibles au sens de la loi n° 2008-12, notamment la religion. Une déclaration, voire une demande d'autorisation, est nécessaire **avant** de collecter les données de vrais membres. L'appli enregistre la date du consentement de chaque membre.
- **Politique de confidentialité** : le modèle présent dans l'application doit être complété (éléments entre crochets) et **validé par un juriste**.
- **Localisation des données** : la région Paris est dans l'Union européenne. À indiquer dans la politique de confidentialité et dans la déclaration à la CDP, au titre des transferts hors du Sénégal.
- **Phase pilote** : commencez avec quelques volontaires informés (une ou deux paroisses), avec au moins une personne de modération disponible chaque jour.
