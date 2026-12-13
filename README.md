# Alliance — rencontres chrétiennes en vue du mariage

Application web installable (PWA) : rencontres sérieuses en vue du mariage, ouvertes à toutes les églises, pour le Sénégal, l'Afrique de l'Ouest et la diaspora.

- **Site** : https://loummamadou874-lm.github.io/alliance/
- **Installer sur téléphone** : ouvrir le site, puis « Installer l'appli » (iPhone : Partager → « Sur l'écran d'accueil » ; Android : menu ⋮ → « Installer l'application »).

## Deux modes

- **Démonstration** (tant que `config.js` est vide) : profils fictifs, données gardées dans le navigateur.
- **Réel** (serveur Supabase) : vrais comptes, profils, photos privées, demandes d'alliance, messagerie en direct, blocage, signalements et modération, export et suppression des données.

**État actuel : mode réel activé** (projet Supabase « Alliance », région Paris). E-mails envoyés par Brevo, en français : confirmation de l'adresse à l'inscription et « mot de passe oublié ».

Mise en marche du serveur : **[GUIDE-SERVEUR.md](GUIDE-SERVEUR.md)** (base de données : `supabase/schema.sql`, page de modération : `moderation.html`).

Avant toute ouverture au public : politique de confidentialité validée par un juriste et déclaration à la CDP (loi 2008-12, données sensibles).
