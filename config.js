/* Configuration du serveur Alliance (Supabase).
   Laissez les deux premières valeurs vides : l'appli reste en démonstration.
   Renseignez-les (Supabase > Project Settings > API Keys / Data API) pour activer les vrais comptes.
   Ces deux valeurs sont publiques par nature : elles peuvent figurer dans le site.
   Ne mettez JAMAIS ici la clé « secret » ou « service_role ». */
window.ALLIANCE_CONFIG = {
  supabaseUrl: '',   // ex. : 'https://abcdefgh.supabase.co'
  supabaseKey: '',   // la clé « publishable » (ou « anon public »)
  contact: ''        // e-mail de l'équipe, montré aux membres suspendus (facultatif)
};
