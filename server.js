/* =====================================================================
   ALLIANCE — mode serveur (Supabase)
   Ce fichier est chargé après l'application. Tant que config.js est vide,
   il ne fait rien : l'appli reste en démonstration.
   Une fois l'adresse et la clé publique du projet renseignées, les comptes,
   profils, photos, demandes, messages, blocages et signalements deviennent réels.
   ===================================================================== */
(function () {
  'use strict';
  const CFG = window.ALLIANCE_CONFIG || {};
  if (!CFG.supabaseUrl || !CFG.supabaseKey || !window.supabase || !window.supabase.createClient) return;

  const RECOVERY = /type=recovery/.test(location.hash + location.search);
  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'alliance-auth' },
  });
  window.allianceServeur = { sb };
  document.documentElement.classList.add('mode-serveur');
  const SITE = location.origin + location.pathname.replace(/index\.html$/, '');

  /* ---------- État ---------- */
  let myUid = null, me = null, prive = null, verif = null, stats = null, visits = [], myReports = [];
  let leaving = false;
  let syncOn = false, chan = null, lastLoad = 0, lastMembers = 0, myPhotoUrl = null, serverExport = null;
  const uid2id = new Map(), id2uid = new Map();
  let nextId = 1001;
  const blockedUids = new Set();
  const MEMBER_KEYS = [QUEST_KEY, LOC_KEY, 'alliance-prefs', 'alliance-sub', VERIF_KEY, TEMOIN_KEY, PRIVACY_KEY,
    BLOCK_KEY, REPORTS_KEY, NOTIF_KEY, 'alliance-screen'];
  const PROFILE_COLS = 'id,prenom,sexe,annee_naissance,ville,pays,lat,lng,metier,pratique,situation,enfants,qualites,' +
    'centres_interet,bio,verset,eglise,eglise_ville,bapteme,etudes,fume,temoin_nom,temoin_lien,photo_path,photo_privee,visibilite,verifie,statut,cree_le';

  /* Couleurs des portraits dessinés (pour les membres sans photo) */
  const PALETTES = { F: [], M: [] };
  PROFILES.forEach(p => PALETTES[p.sexe].push(p.colors));
  const ALL_TAGS = [...new Set(Object.values(TYPE_KEYWORDS).flat())];
  const ENFANTS = { oui: 'Souhaités', dieu: 'Si Dieu le veut', nsp: 'Pas encore décidé', non: 'Non souhaités' };
  const ETUDES = ['', 'Brevet ou moins', 'Bac', 'BTS / DUT', 'Licence', 'Master', 'Doctorat', 'Formation professionnelle'];
  const CAMERA_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';

  /* ---------- Outils ---------- */
  const year = () => new Date().getFullYear();
  const idOf = uid => {
    if (!uid2id.has(uid)) { uid2id.set(uid, nextId); id2uid.set(nextId, uid); nextId++; }
    return uid2id.get(uid);
  };
  const profileOf = id => PROFILES.find(p => p.id === id);
  function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
  function paletteFor(uid, sexe) { const l = PALETTES[sexe] || PALETTES.F; return l[hash(uid) % l.length]; }
  /* Pas de balises, de guillemets droits ni de « & » dans les textes montrés aux autres membres */
  function clean(s, max) {
    return String(s == null ? '' : s).replace(/[<>\\]/g, '').replace(/"/g, '”').replace(/&/g, 'et').replace(/\s+/g, ' ').trim().slice(0, max || 500);
  }
  function cleanLong(s, max) {
    return String(s == null ? '' : s).replace(/[<>\\]/g, '').replace(/"/g, '”').replace(/&/g, 'et').replace(/[ \t]+/g, ' ').trim().slice(0, max || 500);
  }
  function plural(n, one, many) { return n > 1 ? many : one; }
  const OWN_ERRORS = /^(Profil introuvable|Connexion requise|Alliance |Vous avez envoyé|Trop de|Caractères non autorisés|Demande introuvable|Réservé|Statut invalide|Année de naissance|Ce profil ne reçoit)/;
  function errText(e, fallback) {
    const m = String((e && (e.message || e.error_description || e.msg)) || '');
    const MAP = [
      [/Invalid login credentials/i, 'E-mail ou mot de passe incorrect.'],
      [/already registered|already been registered|already exists/i, 'Un compte existe déjà avec cet e-mail : connectez-vous.'],
      [/Email not confirmed/i, "Confirmez d'abord votre e-mail : ouvrez le lien que vous avez reçu."],
      [/Password should|weak.?password|password is too weak|at least \d+ characters/i, 'Mot de passe trop court ou trop simple (8 caractères minimum).'],
      [/rate.?limit|too many requests|after \d+ seconds/i, 'Trop de tentatives : réessayez dans quelques minutes.'],
      [/error sending .*email|sending (confirmation|recovery|magic link|invite) email/i, "L'envoi d'e-mails n'est pas encore activé sur le serveur : contactez l'équipe Alliance."],
      [/Unable to validate email|invalid format|email address.*invalid/i, 'Adresse e-mail invalide.'],
      [/messages_texte_check/i, 'Message vide ou trop long (2 000 caractères maximum).'],
      [/Failed to fetch|NetworkError|Load failed|network/i, 'Connexion impossible : vérifiez votre réseau.'],
      [/row-level security|permission denied|not authorized/i, 'Action non autorisée.'],
      [/mime type|invalid_mime|payload too large|maximum allowed size|exceeded the maximum/i, 'Image refusée : utilisez une photo JPG ou PNG de moins de 5 Mo.'],
    ];
    for (const [re, t] of MAP) if (re.test(m)) return t;
    if (OWN_ERRORS.test(m)) return m;
    return fallback || 'Une erreur est survenue. Réessayez.';
  }
  function fmtWhen(iso) {
    const d = new Date(iso), now = new Date();
    const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(now) - day(d)) / 86400000);
    if (diff <= 0) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    if (diff === 1) return 'Hier';
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  }
  function fmtDay(dateStr) {
    const diff = Math.round((Date.now() - new Date(dateStr + 'T12:00:00').getTime()) / 86400000);
    return diff <= 0 ? "Aujourd'hui" : diff === 1 ? 'Hier' : `Il y a ${diff} jours`;
  }
  function pickFile(selfie) {
    return new Promise(resolve => {
      const i = document.createElement('input');
      i.type = 'file';
      i.accept = 'image/*';
      if (selfie) i.setAttribute('capture', 'user');
      i.style.display = 'none';
      i.onchange = () => { resolve(i.files && i.files[0] || null); i.remove(); };
      document.body.appendChild(i);
      i.click();
    });
  }
  /* Réduit la photo (1 080 px) et la réenregistre en JPEG : cela retire aussi la position GPS cachée dans le fichier */
  async function resizeImage(file, max) {
    max = max || 1080;
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, ko) => { const im = new Image(); im.onload = () => ok(im); im.onerror = ko; im.src = url; });
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((ok, ko) => c.toBlob(b => b ? ok(b) : ko(new Error('image')), 'image/jpeg', 0.85));
    } finally { URL.revokeObjectURL(url); }
  }
  function showLoading(on) {
    let el = document.getElementById('srvLoading');
    if (on && !el) {
      el = document.createElement('div');
      el.id = 'srvLoading';
      el.setAttribute('role', 'status');
      el.innerHTML = '<div class="srv-spin"></div><p>Connexion…</p>';
      document.body.appendChild(el);
    }
    if (!on && el) el.remove();
  }

  /* ---------- Conversion entre la base et l'application ---------- */
  function mapProfile(r) {
    const id = idOf(r.id);
    return {
      id, uid: r.id, sexe: r.sexe, name: r.prenom, age: year() - r.annee_naissance,
      city: r.ville, country: r.pays, lat: r.lat, lng: r.lng, job: r.metier || '—', pratique: r.pratique,
      eglise: r.eglise ? r.eglise + (r.eglise_ville ? ' · ' + r.eglise_ville : '') : 'Non renseignée',
      bio: r.bio || r.verset || 'Pas encore de présentation.',
      tags: (r.centres_interet || []).slice(), enfants: ENFANTS[r.enfants] || 'Non renseigné',
      etudes: r.etudes || 'Non renseigné', fume: r.fume || 'Non renseigné', bapteme: r.bapteme || 'Non renseigné',
      temoin: r.temoin_nom ? (r.temoin_lien ? `${r.temoin_nom} (${r.temoin_lien})` : r.temoin_nom) : 'Non renseigné',
      colors: paletteFor(r.id, r.sexe), verified: !!r.verifie, photoPrivee: !!r.photo_privee,
      photoPath: r.photo_path, photoUrl: null, creeLe: r.cree_le, visibilite: r.visibilite || 'active',
    };
  }
  function meToQuest(r, pv) {
    const q = {
      prenom: r.prenom, sexe: r.sexe, age: year() - r.annee_naissance, job: r.metier, pratique: r.pratique,
      type: r.qualites || [], motivation: r.motivations || [], enfants: r.enfants, situation: r.situation,
      verset: r.verset, eglise: r.eglise, egliseVille: r.eglise_ville, bio: r.bio, tags: r.centres_interet || [],
      etudes: r.etudes,
    };
    if (r.bapteme) q.bapteme = r.bapteme;
    if (r.fume) q.fume = r.fume;
    if (pv) {
      q.consentAt = pv.consentement_le;
      if (pv.age_min) q.ageRange = [pv.age_min, pv.age_max];
      if (pv.rayon_km) q.radius = pv.rayon_km;
    }
    return q;
  }
  function questToProfile(q) {
    return {
      prenom: clean(q.prenom, 40), metier: clean(q.job, 60), pratique: q.pratique || 'Hebdomadaire',
      situation: q.situation || null, enfants: q.enfants || null,
      qualites: (q.type || []).slice(0, 3), motivations: (q.motivation || []).slice(0, 6),
      verset: cleanLong(q.verset, 280), eglise: clean(q.eglise, 60), eglise_ville: clean(q.egliseVille, 40),
      bapteme: q.bapteme || null, bio: cleanLong(q.bio, 500), etudes: clean(q.etudes, 40), fume: q.fume || null,
      centres_interet: (q.tags || []).map(t => clean(t, 30)).filter(Boolean).slice(0, 8),
    };
  }
  /* Position enregistrée : celle de la ville (jamais la position GPS exacte) */
  function locToProfile(l) {
    l = l || DEFAULT_LOC;
    const c = cityByName(l.name);
    return {
      ville: clean(l.name, 60) || 'Dakar', pays: clean(l.country, 60),
      lat: c ? c.lat : Math.round(l.lat * 10) / 10, lng: c ? c.lng : Math.round(l.lng * 10) / 10,
    };
  }

  /* ---------- Enregistrement automatique des réglages ---------- */
  const _writeJSON = writeJSON;
  const _set = store.set.bind(store), _del = store.del.bind(store);
  const SYNC_KEYS = [QUEST_KEY, LOC_KEY, PREFS_KEY, TEMOIN_KEY, PRIVACY_KEY, NOTIF_KEY];
  store.set = function (k, v) { _set(k, v); if (syncOn && myUid && SYNC_KEYS.includes(k)) planSync(k); };
  store.del = function (k) { _del(k); if (syncOn && myUid && SYNC_KEYS.includes(k)) planSync(k); };
  const pendingKeys = new Set();
  let syncTimer = null;
  function planSync(key) { pendingKeys.add(key); clearTimeout(syncTimer); syncTimer = setTimeout(flushSync, 350); }
  async function flushSync() {
    const keys = [...pendingKeys];
    pendingKeys.clear();
    const upd = {};
    let prv = null;
    if (keys.includes(QUEST_KEY)) Object.assign(upd, questToProfile(getMe()));
    if (keys.includes(LOC_KEY)) Object.assign(upd, locToProfile(getLoc()));
    if (keys.includes(TEMOIN_KEY)) { const t = getTemoin(); upd.temoin_nom = t ? clean(t.nom, 40) : ''; upd.temoin_lien = t ? clean(t.lien, 40) : ''; }
    if (keys.includes(PRIVACY_KEY)) upd.photo_privee = !!getPrivacy().photosPrivees;
    if (keys.includes('alliance-prefs')) {
      const p = readJSON('alliance-prefs') || {};
      prv = {};
      if (p.ageMin) { prv.age_min = Math.max(18, Math.min(p.ageMin, p.ageMax)); prv.age_max = Math.min(99, Math.max(p.ageMin, p.ageMax)); }
      if (p.distMax) prv.rayon_km = p.distMax;
    }
    if (keys.includes(NOTIF_KEY)) prv = Object.assign(prv || {}, { notifications: getNotifs() });
    try {
      if (Object.keys(upd).length) {
        const { data, error } = await sb.from('profiles').update(upd).eq('id', myUid).select().single();
        if (error) throw error;
        me = data;
      }
      if (prv && Object.keys(prv).length) {
        prv.modifie_le = new Date().toISOString();
        const { error } = await sb.from('membres_prives').update(prv).eq('id', myUid);
        if (error) throw error;
      }
    } catch (e) { toast(errText(e, 'Enregistrement impossible : vérifiez votre connexion.')); }
  }
  function writeLocalFromServer() {
    syncOn = false;
    _writeJSON(QUEST_KEY, meToQuest(me, prive));
    const prev = readJSON(LOC_KEY);
    if (!(prev && prev.name === me.ville)) _writeJSON(LOC_KEY, { name: me.ville, country: me.pays, lat: me.lat, lng: me.lng, precise: false });
    const prefs = readJSON('alliance-prefs') || { checks: {} };
    if (prive) {
      if (prive.age_min) { prefs.ageMin = prive.age_min; prefs.ageMax = prive.age_max; }
      if (prive.rayon_km) prefs.distMax = prive.rayon_km;
      if (prive.notifications && Object.keys(prive.notifications).length) _writeJSON(NOTIF_KEY, prive.notifications);
    }
    _writeJSON('alliance-prefs', prefs);
    if (me.temoin_nom) _writeJSON(TEMOIN_KEY, { nom: me.temoin_nom, lien: me.temoin_lien || TEMOIN_LIENS[0] }); else _del(TEMOIN_KEY);
    _writeJSON(PRIVACY_KEY, { photosPrivees: !!me.photo_privee });
    syncOn = true;
  }
  function clearMemberKeys() { syncOn = false; MEMBER_KEYS.forEach(k => _del(k)); }

  /* ---------- Chargement des données ---------- */
  function applyDemandes(rows) {
    const pend = [];
    matches.clear();
    proposed.clear();
    rows.forEach(d => {
      const other = d.de === myUid ? d.pour : d.de;
      if (!uid2id.has(other)) return;
      const id = uid2id.get(other);
      if (d.statut === 'acceptee') matches.add(id);
      else if (d.statut === 'en_attente') { if (d.pour === myUid) pend.push(id); else proposed.add(id); }
    });
    pendingRequests = pend.filter(id => !matches.has(id));
  }
  const toMsg = m => ({ mid: m.id, from: m.de === myUid ? 'me' : 'them', text: m.texte, at: m.cree_le, lu: !!m.lu_le });
  function applyMessages(rows) {
    const conv = {};
    rows.forEach(m => {
      const id = uid2id.get(m.de === myUid ? m.pour : m.de);
      if (id) (conv[id] = conv[id] || []).push(toMsg(m));
    });
    conversations = conv;
  }
  async function loadMembers() {
    const want = me.sexe === 'M' ? 'F' : 'M';
    const { data, error } = await sb.from('profiles').select(PROFILE_COLS).eq('sexe', want).neq('id', myUid)
      .order('cree_le', { ascending: true }).limit(1000);
    if (error) throw error;
    const keep = new Map(PROFILES.filter(p => p.photoUrl).map(p => [p.uid, p]));
    PROFILES.length = 0;
    data.forEach(r => {
      const p = mapProfile(r), prev = keep.get(r.id);
      if (prev && prev.photoPath === p.photoPath) p.photoUrl = prev.photoUrl;
      PROFILES.push(p);
    });
    lastMembers = Date.now();
  }
  async function loadLive() {
    const [dem, msg, blk, fav, rep, ver, st, vis] = await Promise.all([
      sb.from('demandes').select('de,pour,statut'),
      sb.from('messages').select('id,de,pour,texte,cree_le,lu_le').order('cree_le', { ascending: true }).limit(3000),
      sb.from('blocages').select('cible'),
      sb.from('favoris').select('cible'),
      sb.from('signalements').select('id,cible_prenom,motif,statut,decision,cree_le').eq('auteur', myUid).order('cree_le'),
      sb.from('verifications').select('statut,motif_refus').eq('user_id', myUid).maybeSingle(),
      sb.rpc('mes_stats'),
      sb.rpc('mes_visites'),
    ]);
    for (const r of [dem, msg, blk, fav, rep]) if (r.error) throw r.error;
    blockedUids.clear();
    blk.data.forEach(b => blockedUids.add(b.cible));
    favorites.clear();
    fav.data.forEach(f => { if (uid2id.has(f.cible)) favorites.add(uid2id.get(f.cible)); });
    applyDemandes(dem.data);
    applyMessages(msg.data);
    myReports = rep.data || [];
    verif = ver.data || null;
    stats = st.data || null;
    visits = vis.data || [];
    lastLoad = Date.now();
  }
  async function loadPhotos(onlyIds) {
    const list = PROFILES.filter(p => p.photoPath && !photoLocked(p) && (!onlyIds || onlyIds.includes(p.id)));
    if (!list.length) return;
    const { data, error } = await sb.storage.from('photos').createSignedUrls(list.map(p => p.photoPath), 6 * 3600);
    if (error || !data) return;
    const byPath = new Map(list.map(p => [p.photoPath, p]));
    data.forEach(d => { const p = byPath.get(d.path); if (p && d.signedUrl) p.photoUrl = d.signedUrl; });
    refreshView();
  }
  async function loadMyPhoto() {
    myPhotoUrl = null;
    if (me && me.photo_path) {
      const { data } = await sb.storage.from('photos').createSignedUrl(me.photo_path, 6 * 3600);
      myPhotoUrl = data && data.signedUrl || null;
    }
    paintMyPhoto();
  }
  function refreshView() {
    if (currentScreen !== 'app') return;
    if (currentView === 'detail' && currentDetailId) {
      const p = profileOf(currentDetailId);
      const ph = document.getElementById('detailPhoto');
      if (p && ph) { ph.querySelectorAll(':scope > svg, :scope > .ph-lock').forEach(e => e.remove()); ph.insertAdjacentHTML('afterbegin', portraitFor(p) + lockOverlay(p)); }
    } else if (currentView === 'chat' && currentChatId) {
      const p = profileOf(currentChatId);
      if (p) document.getElementById('chatAvatar').innerHTML = portraitFor(p);
    } else if (['home', 'search', 'favorites', 'messages', 'requests'].includes(currentView)) {
      const v = document.getElementById('view-' + currentView), top = v ? v.scrollTop : 0;
      switchView(currentView, false);
      if (v) v.scrollTop = top;
    }
  }

  /* ---------- Entrée dans l'espace membre ---------- */
  async function enterApp(user) {
    myUid = user.id;
    showLoading(true);
    try {
      const r = await sb.from('profiles').select('*').eq('id', myUid).maybeSingle();
      if (r.error) throw r.error;
      let row = r.data;
      if (!row) {
        const pend = readJSON('alliance-pending');
        if (pend && pend.q && pend.q.sexe && Date.now() - (pend.at || 0) < 7 * 86400000) {
          row = await createProfile(pend.q, pend.loc);
          _del('alliance-pending');
        } else {
          me = null;
          isLoggedIn = false;
          showLoading(false);
          goScreen('quest');
          toast('Créez votre profil pour continuer');
          return false;
        }
      }
      me = row;
      const pv = await sb.from('membres_prives').select('*').eq('id', myUid).maybeSingle();
      prive = pv.data || null;
      writeLocalFromServer();
      await loadMembers();
      await loadLive();
      subscribe();
      isLoggedIn = true;
      applyPrefsToForm();
      syncPrefsLoc();
      applyMe();
      goScreen('app');
      switchView('home', false);
      viewHistory = [];
      if (me.statut === 'suspendu') showSuspended();
      if (RECOVERY) askNewPassword();
      loadPhotos();
      loadMyPhoto();
      sb.from('profiles').update({ vu_le: new Date().toISOString() }).eq('id', myUid).then(() => {}, () => {});
      return true;
    } catch (e) {
      toast(errText(e, 'Connexion au serveur impossible. Réessayez.'));
      return false;
    } finally { showLoading(false); }
  }
  async function createProfile(q, loc) {
    const row = Object.assign({ id: myUid, sexe: q.sexe, annee_naissance: year() - q.age }, questToProfile(q), locToProfile(loc));
    const r = await sb.from('profiles').insert(row).select().single();
    if (r.error) throw r.error;
    const ar = q.ageRange || [22, 38];
    const pv = { consentement_le: q.consentAt || new Date().toISOString(), age_min: Math.max(18, Math.min(ar[0], ar[1])), age_max: Math.min(99, Math.max(ar[0], ar[1])), rayon_km: q.radius || 500 };
    let r2 = await sb.from('membres_prives').insert(pv);
    if (r2.error && r2.error.code === '23505') r2 = await sb.from('membres_prives').update(pv).eq('id', myUid);
    if (r2.error) throw r2.error;
    return r.data;
  }
  function leaveToPublic() {
    myUid = null;
    me = null;
    clearMemberKeys();
    isLoggedIn = false;
    if (currentScreen === 'app') goScreen('landing');
  }
  async function logout() {
    leaving = true;
    try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* hors ligne */ }
    clearMemberKeys();
    location.reload();
  }
  function showSuspended() {
    openSheet('Compte suspendu', `
      <p class="sheet-text">Votre compte a été suspendu par l'équipe de modération, à la suite d'un signalement. Vous ne pouvez plus voir les profils ni écrire aux membres.</p>
      <p class="sheet-text">${CFG.contact ? `Pour en savoir plus ou contester cette décision : <strong>${esc(CFG.contact)}</strong>` : "Pour en savoir plus, contactez l'équipe Alliance."}</p>`);
  }

  /* ---------- Messagerie et demandes en direct ---------- */
  function subscribe() {
    if (chan) sb.removeChannel(chan);
    chan = sb.channel('membre-' + myUid)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `pour=eq.${myUid}` }, p => onMessage(p.new))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'demandes', filter: `pour=eq.${myUid}` }, p => onDemande(p.new))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'demandes', filter: `de=eq.${myUid}` }, p => onDemande(p.new))
      .subscribe();
  }
  async function ensureMember(uid) {
    if (uid2id.has(uid) && profileOf(uid2id.get(uid))) return uid2id.get(uid);
    await loadMembers();
    return uid2id.has(uid) && profileOf(uid2id.get(uid)) ? uid2id.get(uid) : null;
  }
  async function onMessage(m) {
    if (!m || m.pour !== myUid) return;
    const id = await ensureMember(m.de);
    if (!id || isBlocked(id)) return;
    const list = conversations[id] = conversations[id] || [];
    if (list.some(x => x.mid === m.id)) return;
    list.push(toMsg(m));
    matches.add(id);
    const p = profileOf(id);
    if (currentScreen === 'app' && currentView === 'chat' && currentChatId === id && !document.hidden) {
      renderChatBody();
      markRead(id);
    } else {
      toast(`Nouveau message de ${p.name}`);
      if (currentView === 'messages') renderConversations();
      else if (currentView === 'home') paintHome();
      updateDot();
    }
  }
  async function onDemande(d) {
    if (!d || !d.de) return;
    const id = await ensureMember(d.de === myUid ? d.pour : d.de);
    if (!id) return;
    const p = profileOf(id);
    if (d.statut === 'acceptee') {
      const nouveau = !matches.has(id);
      matches.add(id);
      proposed.delete(id);
      pendingRequests = pendingRequests.filter(x => x !== id);
      if (nouveau && d.de === myUid) {
        toast(`${p.name} a accepté votre alliance : vous pouvez lui écrire`);
        loadPhotos([id]);
      }
    } else if (d.statut === 'en_attente' && d.pour === myUid && !pendingRequests.includes(id) && !matches.has(id)) {
      pendingRequests.push(id);
      toast(`Nouvelle demande d'alliance de ${p.name}`);
    }
    renderTrust();
    if (currentView === 'requests' || currentView === 'messages') switchView(currentView, false);
    if (currentView === 'detail' && currentDetailId === id) updateAllianceBtn(id);
  }
  function markRead(id) {
    const list = conversations[id] || [];
    if (!list.some(m => m.from === 'them' && !m.lu)) return;
    list.forEach(m => { if (m.from === 'them') m.lu = true; });
    updateDot();
    sb.rpc('marquer_lus', { autre: id2uid.get(id) }).then(() => {}, () => {});
  }
  /* Au retour sur l'appli : on rafraîchit (au cas où la connexion en direct a été coupée) */
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || !me || Date.now() - lastLoad < 45000) return;
    try {
      if (Date.now() - lastMembers > 10 * 60000) await loadMembers();
      await loadLive();
      loadPhotos();
      renderTrust();
      refreshView();
      if (currentView === 'chat' && currentChatId) { renderChatBody(); markRead(currentChatId); }
    } catch (e) { /* hors ligne */ }
  });

  /* ---------- Remplacements des fonctions de démonstration ---------- */
  seedDemoConversations = function () {};
  finishVerifLater = function () {};
  inviteWitness = function () { closeSheet(); toast('Bientôt : votre témoin pourra suivre les conversations que vous choisirez.'); };
  openVideoSheet = function () { toast("L'appel vidéo arrive bientôt. En attendant, échangez par messages."); };
  document.getElementById('videoBtn').onclick = openVideoSheet;

  const _goScreen = goScreen;
  goScreen = function (name) {
    if (me && (name === 'login' || name === 'quest')) name = 'app';
    else if (!me && name === 'app') name = myUid ? 'quest' : 'login';
    _goScreen(name);
  };

  /* Photos réelles (dans un SVG, pour garder la mise en page des portraits) */
  const _portraitFor = portraitFor;
  portraitFor = function (p) {
    if (p && p.photoUrl && !photoLocked(p)) {
      return `<svg viewBox="0 0 200 250" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice"><image href="${esc(p.photoUrl)}" width="200" height="250" preserveAspectRatio="xMidYMid slice"/></svg>`;
    }
    return _portraitFor(p);
  };
  distanceTo = function (p, from) {
    if (p && typeof p.lat === 'number' && typeof p.lng === 'number') return Math.round(haversineKm(from || getLoc(), p));
    const c = p && cityByName(p.city);
    return c ? Math.round(haversineKm(from || getLoc(), c)) : null;
  };
  getBlocked = function () { return [...blockedUids].map(u => uid2id.get(u)).filter(Boolean); };
  getVerif = function () {
    if (me && me.verifie) return 'verified';
    if (verif && verif.statut === 'en_attente') return 'pending';
    return 'none';
  };
  getReports = function () {
    return myReports.map(r => ({ name: r.cible_prenom, reason: r.motif, at: Date.parse(r.cree_le), statut: r.statut, decision: r.decision }));
  };

  /* Ma photo */
  function paintMyPhoto() {
    const el = document.getElementById('myPhoto');
    if (!el || !me) return;
    el.innerHTML = (myPhotoUrl ? `<img src="${esc(myPhotoUrl)}" alt="Ma photo">` : portrait(99, '#7a1e2b', '#b8893a', '#c89078', '#2a1a1a', me.sexe))
      + `<button type="button" class="photo-edit" id="photoEditBtn" aria-label="${myPhotoUrl ? 'Changer ma photo' : 'Ajouter ma photo'}">${CAMERA_SVG}</button>`;
    el.querySelector('#photoEditBtn').onclick = pickPhoto;
  }
  async function pickPhoto() {
    const file = await pickFile(false);
    if (!file) return;
    toast('Envoi de la photo…');
    try {
      const blob = await resizeImage(file);
      const path = `${myUid}/profil-${Date.now()}.jpg`;
      let r = await sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (r.error) throw r.error;
      const old = me.photo_path;
      r = await sb.from('profiles').update({ photo_path: path }).eq('id', myUid).select().single();
      if (r.error) throw r.error;
      me = r.data;
      if (old && old !== path) sb.storage.from('photos').remove([old]).then(() => {}, () => {});
      await loadMyPhoto();
      renderTrust();
      paintHome();
      toast('Photo enregistrée');
    } catch (e) { toast(errText(e, "La photo n'a pas pu être envoyée.")); }
  }

  const _applyMe = applyMe;
  applyMe = function () {
    _applyMe();
    if (!me) return;
    paintMyPhoto();
    const q = getMe();
    const bio = document.getElementById('myBio'), tags = document.getElementById('myTags');
    if (bio) bio.textContent = q.bio || 'Présentez-vous en quelques mots : ce qui compte pour vous, ce que vous cherchez.';
    if (tags) tags.innerHTML = (q.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('');
    const acc = document.getElementById('accountBtn');
    sb.auth.getUser().then(({ data }) => { if (acc && data && data.user) acc.textContent = data.user.email; }, () => {});
  };

  /* Ma présentation : profession, études, texte, centres d'intérêt */
  function openPresentationSheet() {
    const q = getMe();
    const chosen = new Set(q.tags || []);
    openSheet('Ma présentation', `
      <label class="sheet-label" for="presJob">Profession</label>
      <input class="sheet-input" id="presJob" maxlength="60" autocomplete="organization-title" placeholder="Ex. : infirmière, comptable, étudiant" value="${esc(q.job || '')}">
      <label class="sheet-label" for="presEtudes">Études</label>
      <select class="sheet-input" id="presEtudes">${ETUDES.map(e => `<option value="${esc(e)}"${e === (q.etudes || '') ? ' selected' : ''}>${e || '—'}</option>`).join('')}</select>
      <label class="sheet-label" for="presBio">Quelques mots sur vous et sur ce que vous cherchez</label>
      <textarea class="sheet-input" id="presBio" rows="5" maxlength="500" placeholder="Votre foi, votre famille, vos projets…">${esc(q.bio || '')}</textarea>
      <div class="sheet-label">Centres d'intérêt (8 au maximum)</div>
      <div class="quest-chips" id="presTags">${ALL_TAGS.map(t => `<button type="button" class="quest-chip${chosen.has(t) ? ' on' : ''}" aria-pressed="${chosen.has(t)}" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <label class="sheet-label" for="presFume" style="margin-top:12px">Fumeur ou fumeuse</label>
      <select class="sheet-input" id="presFume"><option value="">—</option><option value="Non"${q.fume === 'Non' ? ' selected' : ''}>Non</option><option value="Oui"${q.fume === 'Oui' ? ' selected' : ''}>Oui</option></select>
      <button type="button" class="btn primary sheet-submit" id="presSave" style="margin-top:14px">Enregistrer</button>`, root => {
      root.querySelectorAll('#presTags .quest-chip').forEach(b => b.onclick = () => {
        const t = b.dataset.t;
        if (chosen.has(t)) chosen.delete(t);
        else if (chosen.size >= 8) { toast("8 centres d'intérêt au maximum"); return; }
        else chosen.add(t);
        b.classList.toggle('on', chosen.has(t));
        b.setAttribute('aria-pressed', String(chosen.has(t)));
      });
      root.querySelector('#presSave').onclick = () => {
        writeJSON(QUEST_KEY, Object.assign({}, getMe(), {
          job: clean(root.querySelector('#presJob').value, 60), etudes: root.querySelector('#presEtudes').value,
          bio: cleanLong(root.querySelector('#presBio').value, 500), tags: [...chosen],
          fume: root.querySelector('#presFume').value || undefined,
        }));
        closeSheet();
        applyMe();
        toast('Présentation enregistrée');
      };
    });
  }

  /* Complétude du profil (avec la photo et la présentation) */
  renderTrust = function () {
    const q = getMe(), t = getTemoin(), v = getVerif(), priv = getPrivacy().photosPrivees, blocked = getBlocked();
    const items = [
      { ok: true, label: 'Questionnaire' },
      { ok: !!(me && me.photo_path), label: 'Ma photo', act: pickPhoto },
      { ok: !!(q.bio && q.job), label: 'Ma présentation', act: openPresentationSheet },
      { ok: !!q.verset, label: 'Verset de cœur', act: openVerseSheet },
      { ok: !!t, label: 'Témoin spirituel', act: () => openTemoinSheet() },
      { ok: !!q.eglise, label: 'Mon église', act: openEgliseSheet },
      { ok: v === 'verified', label: v === 'pending' ? 'Vérification en cours' : 'Profil vérifié', act: openVerifSheet },
    ];
    const pct = Math.round(items.filter(i => i.ok).length / items.length * 100);
    const card = document.getElementById('completeCard');
    card.innerHTML = `
      <div class="complete-head"><strong>Profil complété à ${pct} %</strong><small>${pct === 100 ? 'Bravo : votre profil inspire confiance.' : 'Un profil complet et vérifié inspire davantage confiance.'}</small></div>
      <div class="complete-bar" role="progressbar" aria-label="Profil complété" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
      <div class="complete-list">${items.map((it, i) => `<button type="button" class="complete-item ${it.ok ? 'ok' : ''}" data-i="${i}"${it.act ? '' : ' disabled'}>${it.ok ? '✓' : '+'} ${it.label}</button>`).join('')}</div>`;
    card.querySelectorAll('.complete-item').forEach(b => { const it = items[+b.dataset.i]; if (it.act) b.onclick = it.act; });
    document.getElementById('temoinBtn').textContent = t ? `${t.nom} (${t.lien})` : 'Choisir';
    const vb = document.getElementById('verifBtn');
    vb.textContent = v === 'verified' ? 'Vérifié ✓' : v === 'pending' ? 'En cours…' : 'Vérifier mon profil';
    vb.classList.toggle('ok', v === 'verified');
    const sw = document.getElementById('privacySwitch');
    sw.classList.toggle('on', !!priv);
    sw.setAttribute('aria-checked', String(!!priv));
    document.getElementById('blockedBtn').textContent = blocked.length ? `${blocked.length} profil${blocked.length > 1 ? 's' : ''}` : 'Aucun';
    document.getElementById('egliseBtn').textContent = q.eglise ? `${q.eglise}${q.egliseVille ? ' · ' + q.egliseVille : ''}` : 'Indiquer mon église';
    document.getElementById('baptemeBtn').textContent = q.bapteme || 'À renseigner';
    const nr = getReports().length;
    document.getElementById('reportsBtn').textContent = nr ? `${nr} signalement${nr > 1 ? 's' : ''}` : 'Aucun';
    document.getElementById('notifSettingsBtn').textContent = notifSummary(getNotifs());
    const nameEl = document.getElementById('myName');
    const badge = nameEl.querySelector('.vbadge');
    if (v === 'verified' && !badge) nameEl.insertAdjacentHTML('beforeend', VBADGE);
    if (v !== 'verified' && badge) badge.remove();
    document.getElementById('reqCount').textContent = pendingRequests.length;
    updateDot();
  };

  /* Accueil : compteurs réels, pastille de notification, carte photo, demandes restantes, visibilité */
  const unreadCount = () => Object.values(conversations).reduce((n, l) => n + l.filter(m => m.from === 'them' && !m.lu).length, 0);
  function updateDot() {
    const d = document.querySelector('#notifBtn .notif-dot');
    if (d) d.style.display = me && (unreadCount() || pendingRequests.length) ? '' : 'none';
  }
  const VIS_TEXT = {
    active: 'Profil actif : visible par tous les membres.',
    pause: 'En pause : seules les personnes avec qui vous êtes déjà en lien vous voient.',
    discussion: 'En discussion : vous restez visible, mais ne recevez plus de nouvelles demandes.',
  };
  function paintVisibility() {
    const v = (me && me.visibilite) || 'active';
    document.querySelectorAll('.vis-opt').forEach(x => {
      const on = x.dataset.vis === v;
      x.classList.toggle('on', on);
      x.setAttribute('aria-pressed', String(on));
      const c = x.querySelector('.current');
      if (on && !c) { const mk = document.createElement('div'); mk.className = 'current'; mk.textContent = '✓ Actuel'; x.appendChild(mk); }
      if (!on && c) c.remove();
    });
    let help = document.getElementById('visHelp');
    const card = document.querySelector('.visibility-card');
    if (card && !help) { card.insertAdjacentHTML('beforeend', '<p class="vis-help" id="visHelp"></p>'); help = document.getElementById('visHelp'); }
    if (help) help.textContent = VIS_TEXT[v];
  }
  document.querySelectorAll('.vis-opt').forEach(b => b.onclick = async () => {
    const v = b.dataset.vis;
    if (!me || me.visibilite === v) return;
    const r = await sb.from('profiles').update({ visibilite: v }).eq('id', myUid).select().single();
    if (r.error) { toast(errText(r.error)); return; }
    me = r.data;
    paintVisibility();
    toast(VIS_TEXT[v]);
  });
  function paintHome() {
    if (!me) return;
    const hs = document.querySelectorAll('.mini-hero-stats .stat');
    if (hs.length >= 3) {
      hs[0].querySelector('.stat-num').textContent = stats ? stats.visiteurs : 0;
      hs[1].querySelector('.stat-num').textContent = matches.size;
      hs[2].querySelector('.stat-num').textContent = unreadCount();
      hs[2].querySelector('.stat-label').textContent = 'Non lus';
    }
    const pb = document.getElementById('addPhotoBtn'), card = pb && pb.closest('.info-card');
    if (card) {
      card.style.display = me.photo_path ? 'none' : '';
      card.querySelector('.info-body strong').textContent = '◆ Votre photo';
      card.querySelector('.info-body h4').textContent = 'Aucune photo pour le moment';
      card.querySelector('.info-body p').textContent = 'Les profils avec photo inspirent confiance et reçoivent plus de demandes. Vous choisissez qui la voit : tous les membres, ou seulement vos alliances.';
      pb.onclick = pickPhoto;
    }
    const daily = document.querySelector('.daily-card');
    if (daily) {
      const max = (stats && stats.demandes_max_24h) || 20, left = Math.max(0, max - ((stats && stats.demandes_envoyees_24h) || 0));
      daily.querySelector('small').textContent = `${left} demande${left > 1 ? 's' : ''} restante${left > 1 ? 's' : ''} sur 24 heures`;
      daily.querySelector('.daily-count').innerHTML = `<span>${left}</span>/${max}`;
      const bar = daily.nextElementSibling;
      if (bar && bar.classList.contains('progress-bar') && bar.firstElementChild) bar.firstElementChild.style.width = Math.round(left / max * 100) + '%';
    }
    const sub = document.querySelector('.stat-card .stat-sub');
    if (sub) sub.textContent = 'Les 30 derniers jours';
    paintVisibility();
    updateDot();
  }

  /* Accueil : vraies statistiques et vraies visites */
  const _renderHome = renderHome;
  renderHome = function () {
    VISITS.length = 0;
    _renderHome();
    if (!me) return;
    const nums = document.querySelectorAll('.stats-grid .stat-box .box-num');
    if (nums.length >= 2) { nums[0].textContent = stats ? stats.visiteurs : 0; nums[1].textContent = stats ? stats.favoris_recus : 0; }
    if (!genderPool().length) {
      document.getElementById('suggestRow').innerHTML = `<div class="empty-state" style="min-width:100%"><div class="ico">✠</div>
        <h3>Vous êtes parmi les premiers membres</h3>
        <p>Les profils apparaîtront ici dès que d'autres célibataires vous rejoindront. Invitez votre paroisse et vos amis pour agrandir la communauté.</p>
        <button class="loc-banner-btn" id="welcomeInvite" type="button" style="margin-top:10px">Inviter ma paroisse</button></div>`;
      document.getElementById('welcomeInvite').onclick = () => openInviteSheet('paroisse');
    }
    const vl = document.getElementById('visitList');
    const rows = visits.map(v => ({ v, p: PROFILES.find(x => x.uid === v.visiteur) })).filter(x => x.p && !isBlocked(x.p.id)).slice(0, 6);
    vl.innerHTML = rows.length ? rows.map(({ v, p }) => `
      <div class="visit-row" data-id="${p.id}">
        <div class="visit-avatar">${portraitFor(p)}</div>
        <div class="visit-body"><strong>${esc(p.name)}, ${p.age}</strong><small>${esc(p.city)} · ${esc(p.job)}</small></div>
        <div class="visit-time">${fmtDay(v.derniere)}</div>
      </div>`).join('')
      : '<div class="empty-state small"><p>Les membres qui visitent votre profil apparaîtront ici.</p></div>';
    vl.querySelectorAll('.visit-row').forEach(r => r.onclick = () => openDetail(+r.dataset.id));
    /* Titres fidèles aux données : visites réelles, et pas de section vide */
    const vh = vl.previousElementSibling;
    if (vh && vh.classList.contains('section-head')) {
      vh.querySelector('.section-title').textContent = 'Visites de votre profil';
      const l = vh.querySelector('.section-link');
      if (l) l.style.display = 'none';
    }
    const ng = document.getElementById('newGrid'), nh = ng && ng.previousElementSibling;
    if (ng) {
      const empty = !ng.children.length;
      ng.style.display = empty ? 'none' : '';
      if (nh && nh.classList.contains('section-head')) nh.style.display = empty ? 'none' : '';
    }
    paintHome();
  };

  /* Fiche d'un membre : on note la visite */
  const _openDetail = openDetail;
  openDetail = function (id) {
    _openDetail(id);
    const uid = id2uid.get(id);
    if (uid && me) sb.rpc('noter_visite', { cible: uid }).then(() => {}, () => {});
  };
  document.getElementById('favToggle').onclick = async () => {
    const id = currentDetailId, uid = id2uid.get(id);
    if (!uid) return;
    const on = !favorites.has(id);
    const r = on ? await sb.from('favoris').insert({ cible: uid }) : await sb.from('favoris').delete().eq('cible', uid);
    if (r.error && r.error.code !== '23505') { toast(errText(r.error)); return; }
    if (on) favorites.add(id); else favorites.delete(id);
    const btn = document.getElementById('favToggle');
    btn.classList.toggle('on', on);
    btn.textContent = on ? '♥' : '♡';
    toast(on ? 'Ajouté aux favoris' : 'Retiré des favoris');
  };

  /* Demandes d'alliance */
  document.getElementById('allianceBtn').onclick = async () => {
    const p = profileOf(currentDetailId);
    if (!p) return;
    if (pendingRequests.includes(p.id)) { await acceptRequest(p.id); updateAllianceBtn(p.id); return; }
    if (matches.has(p.id)) { toast(`Vous êtes déjà en alliance avec ${p.name}`); return; }
    if (proposed.has(p.id)) { toast(`Demande déjà envoyée à ${p.name}`); return; }
    const { data, error } = await sb.rpc('envoyer_demande', { cible: p.uid });
    if (error) { toast(errText(error)); return; }
    if (data === 'alliance') {
      matches.add(p.id);
      pendingRequests = pendingRequests.filter(x => x !== p.id);
      toast(`Alliance conclue avec ${p.name} : vous pouvez lui écrire`);
      loadPhotos([p.id]);
    } else {
      proposed.add(p.id);
      if (stats) stats.demandes_envoyees_24h = (stats.demandes_envoyees_24h || 0) + 1;
      toast('Alliance proposée à ' + p.name);
    }
    updateAllianceBtn(p.id);
    renderTrust();
  };
  acceptRequest = async function (id) {
    const p = profileOf(id);
    if (!p) return;
    const { error } = await sb.rpc('repondre_demande', { auteur: p.uid, accepter: true });
    if (error) { toast(errText(error)); return; }
    pendingRequests = pendingRequests.filter(x => x !== id);
    matches.add(id);
    if (!conversations[id]) conversations[id] = [];
    renderTrust();
    if (currentView === 'requests') renderRequests();
    toast(`Alliance acceptée avec ${p.name}`);
    loadPhotos([id]);
  };
  declineRequest = async function (id) {
    const p = profileOf(id);
    if (!p) return;
    const { error } = await sb.rpc('repondre_demande', { auteur: p.uid, accepter: false });
    if (error) { toast(errText(error)); return; }
    pendingRequests = pendingRequests.filter(x => x !== id);
    renderTrust();
    renderRequests();
    toast('Demande déclinée, en toute discrétion');
  };

  /* Messagerie */
  const _openChat = openChat;
  openChat = function (id) {
    const p = profileOf(id);
    if (!p) return;
    if (!matches.has(id)) {
      toast(proposed.has(id)
        ? `Vous pourrez écrire à ${p.name} dès que votre demande d'alliance sera acceptée.`
        : `Proposez d'abord une alliance à ${p.name} : la messagerie s'ouvre quand elle est acceptée.`);
      return;
    }
    _openChat(id);
    markRead(id);
  };
  document.getElementById('chatForm').onsubmit = async e => {
    e.preventDefault();
    const input = document.getElementById('chatInput');
    const text = input.value.trim();
    const id = currentChatId;
    if (!text || !id) return;
    const p = profileOf(id);
    if (!p || !matches.has(id)) return;
    const local = { from: 'me', text, at: new Date().toISOString(), lu: true };
    (conversations[id] = conversations[id] || []).push(local);
    input.value = '';
    renderChatBody();
    const { data, error } = await sb.from('messages').insert({ pour: p.uid, texte: text }).select('id,cree_le').single();
    if (error) {
      conversations[id] = (conversations[id] || []).filter(m => m !== local);
      if (!input.value) input.value = text;
      if (currentView === 'chat' && currentChatId === id) renderChatBody();
      toast(errText(error, "Message non envoyé : vérifiez votre connexion."));
      return;
    }
    local.mid = data.id;
    local.at = data.cree_le;
  };
  renderConversations = function () {
    const list = document.getElementById('convList');
    const lastAt = x => x.msgs.length ? Date.parse(x.msgs[x.msgs.length - 1].at) || 0 : Date.now();
    const convs = PROFILES.filter(p => !isBlocked(p.id) && ((conversations[p.id] && conversations[p.id].length) || matches.has(p.id)))
      .map(p => ({ p, msgs: conversations[p.id] || [] }))
      .sort((a, b) => lastAt(b) - lastAt(a));
    if (!convs.length) {
      list.innerHTML = `<div class="empty-state"><div class="ico">✉</div><h3>Aucun message</h3><p>Vos conversations apparaîtront ici lorsqu'une alliance est acceptée.</p></div>`;
      return;
    }
    list.innerHTML = convs.map(({ p, msgs }) => {
      const last = msgs[msgs.length - 1];
      const unread = msgs.some(m => m.from === 'them' && !m.lu);
      return `
        <div class="conv ${unread ? 'unread' : ''}" data-id="${p.id}">
          <div class="avatar-sm">${portraitFor(p)}</div>
          <div class="conv-body"><strong>${esc(p.name)}</strong><p>${last ? esc(last.text) : 'Alliance acceptée : dites bonjour, par exemple avec un verset qui vous est cher.'}</p></div>
          <div class="conv-time">${last && last.at ? fmtWhen(last.at) : 'Nouveau'}</div>
        </div>`;
    }).join('');
    list.querySelectorAll('.conv').forEach(c => c.onclick = () => openChat(+c.dataset.id));
  };
  document.getElementById('notifBtn').onclick = () => {
    const unread = Object.values(conversations).reduce((n, l) => n + l.filter(m => m.from === 'them' && !m.lu).length, 0);
    const d = pendingRequests.length;
    if (!unread && !d) { toast('Rien de nouveau pour le moment'); return; }
    const parts = [];
    if (d) parts.push(`${d} demande${d > 1 ? 's' : ''} d'alliance`);
    if (unread) parts.push(`${unread} message${unread > 1 ? 's' : ''} non lu${unread > 1 ? 's' : ''}`);
    toast(parts.join(' · '));
    switchView(d ? 'requests' : 'messages');
  };

  /* Blocage */
  const _blockProfile = blockProfile;
  blockProfile = async function (id, silent) {
    const uid = id2uid.get(id);
    if (!uid) return;
    const { error } = await sb.from('blocages').insert({ cible: uid });
    if (error && error.code !== '23505') { toast(errText(error)); return; }
    blockedUids.add(uid);
    if (favorites.has(id)) sb.from('favoris').delete().eq('cible', uid).then(() => {}, () => {});
    _blockProfile(id, silent);
  };
  openBlockedSheet = function () {
    const ids = getBlocked();
    const rows = ids.map(id => {
      const p = profileOf(id);
      return p ? `<div class="sheet-person"><div class="avatar-sm">${portraitFor(p)}</div><strong>${esc(p.name)}, ${p.age}</strong><button type="button" class="btn ghost sm" data-id="${id}">Débloquer</button></div>` : '';
    }).join('');
    openSheet('Profils bloqués', rows || '<p class="sheet-text">Aucun profil bloqué.</p>', root => {
      root.querySelectorAll('[data-id]').forEach(b => b.onclick = async () => {
        const uid = id2uid.get(+b.dataset.id);
        const { error } = await sb.from('blocages').delete().eq('cible', uid);
        if (error) { toast(errText(error)); return; }
        blockedUids.delete(uid);
        try { await loadLive(); } catch (e) { /* hors ligne */ }
        toast('Profil débloqué');
        renderTrust();
        openBlockedSheet();
      });
    });
  };
  document.getElementById('blockedBtn').onclick = openBlockedSheet;

  /* Signalements : envoyés à l'équipe de modération */
  openReport = function (id) {
    const p = profileOf(id);
    if (!p) return;
    openSheet(`Signaler ${p.name}`, `
      <p class="sheet-text">Votre signalement est confidentiel : ${esc(p.name)} n'en est pas ${gw(p, 'prévenu', 'prévenue')}. Choisissez le motif.</p>
      <div class="sheet-choices" role="radiogroup" aria-label="Motif du signalement">
        ${REPORT_REASONS.map((r, i) => `<button type="button" class="sheet-choice" role="radio" aria-checked="false" data-i="${i}">${r}</button>`).join('')}
      </div>
      <label class="sheet-label" for="reportDetails">Précisions (facultatif)</label>
      <textarea class="sheet-input" id="reportDetails" rows="3" maxlength="1000" placeholder="Ce qui s'est passé, en quelques mots"></textarea>
      <label class="sheet-check" style="margin-top:10px"><input type="checkbox" id="reportAlsoBlock" checked> Bloquer aussi ce profil</label>
      <p class="sheet-note">L'équipe de modération examine chaque signalement. Vous suivez son traitement dans Profil › Mes signalements.</p>
      <button type="button" class="btn primary sheet-submit" id="reportSend" disabled>Envoyer le signalement</button>`, root => {
      let reason = null;
      root.querySelectorAll('.sheet-choice').forEach(b => b.onclick = () => {
        root.querySelectorAll('.sheet-choice').forEach(x => { x.classList.remove('on'); x.setAttribute('aria-checked', 'false'); });
        b.classList.add('on');
        b.setAttribute('aria-checked', 'true');
        reason = +b.dataset.i;
        root.querySelector('#reportSend').disabled = false;
      });
      root.querySelector('#reportSend').onclick = async () => {
        if (reason === null) return;
        const send = root.querySelector('#reportSend');
        send.disabled = true;
        const alsoBlock = root.querySelector('#reportAlsoBlock').checked;
        const { data, error } = await sb.from('signalements')
          .insert({ cible: p.uid, motif: REPORT_REASONS[reason], details: root.querySelector('#reportDetails').value.trim().slice(0, 1000) })
          .select('id,cible_prenom,motif,statut,decision,cree_le').single();
        if (error) { send.disabled = false; toast(errText(error)); return; }
        myReports.push(data);
        closeSheet();
        if (alsoBlock) await blockProfile(id, true);
        renderTrust();
        toast(alsoBlock ? `Signalement envoyé et ${p.name} ${gw(p, 'bloqué', 'bloquée')}. Merci.` : 'Signalement envoyé. Merci de protéger la communauté.');
      };
    });
  };
  openReportsSheet = function () {
    const list = getReports().slice().reverse();
    const steps = ['Reçu', "En cours d'examen", 'Examiné'];
    const STAGE = { recu: 1, en_cours: 2, traite: 3 };
    openSheet('Mes signalements', list.length ? `
      ${list.map(r => {
        const st = STAGE[r.statut] || 1;
        return `<div class="report-item"><strong>${esc(r.name)}</strong><small>${esc(r.reason)} · ${new Date(r.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small>
          <div class="report-steps">${steps.map((l, i) => `<span class="${i < st ? 'done' : ''}">${l}</span>`).join('')}</div>
          ${r.decision ? `<small class="report-decision">Décision : ${esc(r.decision)}</small>` : ''}</div>`;
      }).join('')}
      <p class="sheet-note">L'équipe de modération examine chaque signalement et vous tient informé(e) ici.</p>`
      : '<p class="sheet-text">Vous n\'avez fait aucun signalement.</p>');
  };
  document.getElementById('reportsBtn').onclick = openReportsSheet;

  /* Vérification par selfie, examinée par l'équipe */
  openVerifSheet = function () {
    const s = getVerif();
    if (s === 'verified') {
      openSheet('Profil vérifié', `<p class="sheet-text">${VBADGE} Votre profil porte le badge « Vérifié ». Les membres savent que vous êtes bien la personne de vos photos.</p>`);
      return;
    }
    if (s === 'pending') {
      openSheet('Vérification en cours', `<p class="sheet-text">Votre selfie est en cours d'examen par l'équipe. Le badge apparaîtra sur votre profil dès qu'il sera validé.</p>`);
      return;
    }
    const refus = verif && verif.statut === 'refusee'
      ? `<p class="sheet-note warn">Votre dernière demande n'a pas été validée${verif.motif_refus ? ' : ' + esc(verif.motif_refus) : ''}. Vous pouvez recommencer.</p>` : '';
    if (!me.photo_path) {
      openSheet('Vérifier mon profil', `${refus}
        <p class="sheet-text">Ajoutez d'abord une photo de profil : votre selfie sera comparé à cette photo.</p>
        <button type="button" class="btn primary sheet-submit" id="verifPhoto">Ajouter ma photo</button>`, root => {
        root.querySelector('#verifPhoto').onclick = () => { closeSheet(); pickPhoto(); };
      });
      return;
    }
    openSheet('Vérifier mon profil', `${refus}
      <p class="sheet-text">Le badge ${VBADGE} montre aux autres membres que vous êtes bien la personne de votre photo. Il protège toute la communauté contre les faux profils.</p>
      <ol class="sheet-steps">
        <li><strong>Prenez un selfie maintenant</strong>, de face, en levant trois doigts près de votre visage.</li>
        <li>L'équipe le compare à votre photo de profil, puis <strong>le supprime</strong>. Il n'est jamais montré aux membres.</li>
      </ol>
      <button type="button" class="btn primary sheet-submit" id="verifStart">Prendre mon selfie</button>`, root => {
      root.querySelector('#verifStart').onclick = async () => {
        const file = await pickFile(true);
        if (!file) return;
        const btn = root.querySelector('#verifStart');
        btn.disabled = true;
        try {
          const blob = await resizeImage(file, 1280);
          const old = await sb.storage.from('verifications').list(myUid, { limit: 20 });
          if (old.data && old.data.length) await sb.storage.from('verifications').remove(old.data.map(f => `${myUid}/${f.name}`));
          const path = `${myUid}/selfie-${Date.now()}.jpg`;
          let r = await sb.storage.from('verifications').upload(path, blob, { contentType: 'image/jpeg' });
          if (r.error) throw r.error;
          r = await sb.from('verifications').upsert({ selfie_path: path }, { onConflict: 'user_id' });
          if (r.error) throw r.error;
          verif = { statut: 'en_attente', motif_refus: '' };
          closeSheet();
          renderTrust();
          toast("Selfie envoyé : l'équipe va l'examiner");
        } catch (e) { btn.disabled = false; toast(errText(e, "Le selfie n'a pas pu être envoyé.")); }
      };
    });
  };
  document.getElementById('verifBtn').onclick = openVerifSheet;

  /* Mes données : export complet depuis le serveur */
  collectMyData = function () { return serverExport || {}; };
  openExportSheet = async function () {
    showLoading(true);
    try {
      const [u, p, pv, dem, msg, blk, fav, rep, ver] = await Promise.all([
        sb.auth.getUser(),
        sb.from('profiles').select('*').eq('id', myUid).single(),
        sb.from('membres_prives').select('*').eq('id', myUid).maybeSingle(),
        sb.from('demandes').select('*'),
        sb.from('messages').select('*').order('cree_le'),
        sb.from('blocages').select('*'),
        sb.from('favoris').select('*'),
        sb.from('signalements').select('*').eq('auteur', myUid),
        sb.from('verifications').select('*').eq('user_id', myUid).maybeSingle(),
      ]);
      const name = uid => uid === myUid ? 'moi' : (profileOf(uid2id.get(uid)) || {}).name || 'membre';
      serverExport = {
        application: 'Alliance', exporte_le: new Date().toISOString(),
        compte: u.data && u.data.user ? { email: u.data.user.email, cree_le: u.data.user.created_at } : null,
        profil: p.data, preferences_privees: pv.data,
        demandes_alliance: (dem.data || []).map(d => ({ de: name(d.de), pour: name(d.pour), statut: d.statut, le: d.cree_le })),
        messages: (msg.data || []).map(m => ({ de: name(m.de), pour: name(m.pour), texte: m.texte, le: m.cree_le })),
        profils_bloques: (blk.data || []).map(b => name(b.cible)), favoris: (fav.data || []).map(f => name(f.cible)),
        signalements: (rep.data || []).map(r => ({ concernant: r.cible_prenom, motif: r.motif, precisions: r.details, statut: r.statut, decision: r.decision, le: r.cree_le })),
        verification: ver.data ? { statut: ver.data.statut, le: ver.data.cree_le } : null,
      };
    } catch (e) { showLoading(false); toast(errText(e)); return; }
    showLoading(false);
    const json = JSON.stringify(serverExport, null, 2);
    openSheet('Mes données', `
      <p class="sheet-text">Voici toutes les informations qu'Alliance conserve sur vous. Vous pouvez les télécharger dans un fichier ou les copier.</p>
      <pre class="data-pre" id="dataPre" tabindex="0">${esc(json)}</pre>
      <div class="sheet-actions">
        ${downloadsNs ? '<button type="button" class="btn primary" id="dataDownload">Télécharger le fichier (.json)</button>' : ''}
        <button type="button" class="btn ghost" id="dataCopy">Copier</button>
      </div>`, root => {
      const dl = root.querySelector('#dataDownload');
      if (dl) dl.onclick = () => downloadsNs.save({ filename: 'alliance-mes-donnees.json', data: json })
        .then(r => { if (r && r.status === 'saved') toast('Téléchargement lancé'); }, () => toast('Téléchargement impossible ici : utilisez « Copier »'));
      root.querySelector('#dataCopy').onclick = () => copyText(json);
    });
  };
  document.getElementById('exportBtn').onclick = openExportSheet;

  /* Suppression définitive du compte */
  openDeleteSheet = function () {
    openSheet('Supprimer mon compte ?', `
      <p class="sheet-text">Toutes vos données seront effacées : profil, photos, préférences, demandes et conversations. Cette action est définitive. Un abonnement en cours n'est pas remboursé au prorata.</p>
      <p class="sheet-note">Vos éventuels signalements sont conservés sans votre nom, pour la sécurité de la communauté.</p>
      <label class="sheet-label" for="delConfirm">Pour confirmer, écrivez SUPPRIMER</label>
      <input class="sheet-input" id="delConfirm" autocomplete="off" autocapitalize="characters">
      <div class="sheet-row" style="margin-top:12px">
        <button type="button" class="btn ghost" data-act="cancel">Annuler</button>
        <button type="button" class="btn danger" data-act="ok" disabled>Supprimer</button>
      </div>`, root => {
      const ok = root.querySelector('[data-act="ok"]');
      root.querySelector('#delConfirm').addEventListener('input', e => { ok.disabled = !/^(SUPPRIMER|DELETE)$/i.test(e.target.value.trim()); });
      root.querySelector('[data-act="cancel"]').onclick = closeSheet;
      ok.onclick = async () => {
        ok.disabled = true;
        try {
          for (const bucket of ['photos', 'verifications']) {
            const l = await sb.storage.from(bucket).list(myUid, { limit: 100 });
            if (l.data && l.data.length) await sb.storage.from(bucket).remove(l.data.map(f => `${myUid}/${f.name}`));
          }
          const r = await sb.rpc('supprimer_mon_compte');
          if (r.error) throw r.error;
        } catch (e) { ok.disabled = false; toast(errText(e)); return; }
        leaving = true;
        try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* compte déjà supprimé */ }
        clearMemberKeys();
        closeSheet();
        toast('Votre compte a été supprimé');
        setTimeout(() => location.reload(), 1500);
      };
    });
  };
  document.getElementById('deleteAccountBtn').onclick = openDeleteSheet;

  /* ---------- Inscription, connexion, mot de passe ---------- */
  finishQuest = function () {
    questData.consentAt = new Date().toISOString();
    if (myUid && !me) { completeProfile(); return; }
    openSignupSheet();
  };
  async function completeProfile() {
    showLoading(true);
    try {
      await createProfile(questData, questLoc);
      if (questLoc) _writeJSON(LOC_KEY, questLoc);   /* la position exacte reste sur l'appareil */
      const ok = await enterApp({ id: myUid });
      if (ok) {
        toast(`Bienvenue ${me.prenom} ✠`);
        if (chosenPlan) goScreen('checkout');
      }
    } catch (e) { toast(errText(e, "Votre profil n'a pas pu être créé. Réessayez.")); }
    finally { showLoading(false); }
  }
  function openSignupSheet() {
    openSheet('Créer votre compte', `
      <p class="sheet-text">Dernière étape : votre e-mail et un mot de passe, pour retrouver votre profil sur tous vos appareils.</p>
      <label class="sheet-label" for="suEmail">E-mail</label>
      <input class="sheet-input" id="suEmail" type="email" autocomplete="email" maxlength="120" placeholder="votre.email@exemple.com">
      <label class="sheet-label" for="suPass">Mot de passe (8 caractères minimum)</label>
      <input class="sheet-input" id="suPass" type="password" autocomplete="new-password" minlength="8" maxlength="72">
      <label class="sheet-check" style="margin-top:12px"><input type="checkbox" id="suMajeur"> Je certifie avoir 18 ans ou plus</label>
      <button type="button" class="btn primary sheet-submit" id="suGo" disabled>Créer mon compte</button>
      <p class="sheet-note">Déjà inscrit(e) ? <button type="button" class="banner-link" id="suLogin">Se connecter</button></p>`, root => {
      const go = root.querySelector('#suGo');
      const majeur = root.querySelector('#suMajeur');
      majeur.addEventListener('change', () => { go.disabled = !majeur.checked; });
      root.querySelector('#suLogin').onclick = () => { closeSheet(); goScreen('login'); };
      go.onclick = async () => {
        const email = root.querySelector('#suEmail').value.trim();
        const password = root.querySelector('#suPass').value;
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Adresse e-mail invalide.'); return; }
        if (password.length < 8) { toast('Mot de passe trop court ou trop simple (8 caractères minimum).'); return; }
        go.disabled = true;
        const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: SITE } });
        if (error) { go.disabled = false; toast(errText(error)); return; }
        if (data.session && data.user) {
          myUid = data.user.id;
          closeSheet();
          await completeProfile();
          return;
        }
        /* Confirmation par e-mail activée : le profil sera créé au retour, depuis le lien */
        _writeJSON('alliance-pending', { q: questData, loc: questLoc, at: Date.now() });
        openSheet('Confirmez votre e-mail', `
          <p class="sheet-text">Nous avons envoyé un lien à <strong>${esc(email)}</strong>. Ouvrez-le sur cet appareil pour activer votre compte : votre profil sera créé automatiquement.</p>
          <p class="sheet-note">Pas reçu ? Regardez dans les courriers indésirables (spam).</p>`);
      };
    });
  }
  const loginForm = document.getElementById('loginForm');
  const loginEmail = loginForm.querySelector('input[type="email"]'), loginPass = loginForm.querySelector('input[type="password"]');
  loginEmail.setAttribute('autocomplete', 'email');
  loginEmail.name = 'email';
  loginPass.setAttribute('autocomplete', 'current-password');
  loginPass.name = 'password';
  loginForm.onsubmit = async e => {
    e.preventDefault();
    const email = loginEmail.value.trim(), password = loginPass.value;
    if (!email || !password) { toast('Indiquez votre e-mail et votre mot de passe'); return; }
    const btn = loginForm.querySelector('.submit-btn');
    btn.disabled = true;
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    btn.disabled = false;
    if (error) { toast(errText(error)); return; }
    loginPass.value = '';
    await enterApp(data.user);
  };
  const forgot = loginForm.querySelector('.forgot-link');
  if (forgot) {
    forgot.removeAttribute('data-soon');
    forgot.onclick = e => { e.preventDefault(); openForgotSheet(); };
    forgot.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openForgotSheet(); } });
  }
  function openForgotSheet() {
    openSheet('Mot de passe oublié', `
      <p class="sheet-text">Indiquez votre e-mail : vous recevrez un lien pour choisir un nouveau mot de passe.</p>
      <label class="sheet-label" for="fgEmail">E-mail</label>
      <input class="sheet-input" id="fgEmail" type="email" autocomplete="email" value="${esc(loginEmail.value)}">
      <button type="button" class="btn primary sheet-submit" id="fgGo" style="margin-top:12px">Recevoir le lien</button>`, root => {
      root.querySelector('#fgGo').onclick = async () => {
        const email = root.querySelector('#fgEmail').value.trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('Adresse e-mail invalide.'); return; }
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: SITE });
        if (error) { toast(errText(error)); return; }
        closeSheet();
        toast("Si un compte existe pour cette adresse, un e-mail vient d'être envoyé.");
      };
    });
  }
  /* Retour depuis le lien « mot de passe oublié » : la fenêtre ne s'ouvre qu'une fois
     (sinon une seconde ouverture effacerait ce que la personne vient de taper) */
  let recoveryAsked = false;
  function askNewPassword() {
    if (recoveryAsked) return;
    recoveryAsked = true;
    openNewPasswordSheet();
  }
  function openNewPasswordSheet() {
    openSheet('Nouveau mot de passe', `
      <label class="sheet-label" for="npPass">Nouveau mot de passe (8 caractères minimum)</label>
      <input class="sheet-input" id="npPass" type="password" autocomplete="new-password" minlength="8" maxlength="72">
      <button type="button" class="btn primary sheet-submit" id="npGo" style="margin-top:12px">Enregistrer</button>`, root => {
      root.querySelector('#npGo').onclick = async () => {
        const password = root.querySelector('#npPass').value;
        if (password.length < 8) { toast('Mot de passe trop court ou trop simple (8 caractères minimum).'); return; }
        const { error } = await sb.auth.updateUser({ password });
        if (error) { toast(errText(error)); return; }
        closeSheet();
        toast('Mot de passe enregistré');
        history.replaceState(null, '', location.pathname);
      };
    });
  }
  /* Déconnexion */
  document.addEventListener('click', e => {
    if (e.target.closest && e.target.closest('.logout-btn')) { e.preventDefault(); e.stopPropagation(); logout(); }
  }, true);

  /* ---------- Inscription : vrais nombres de membres par rayon ---------- */
  let questCounts = null, questCountsKey = '';
  questCountWithin = function (r) {
    if (!questCounts) return null;
    const i = RADIUS_CHOICES.findIndex(o => o.v === r);
    return i < 0 ? null : questCounts[i];
  };
  const radiusStep = QUEST_STEPS.find(s => s.key === 'radius');
  if (radiusStep) radiusStep.options = () => RADIUS_CHOICES.map(o => {
    const n = questCountWithin(o.v);
    return { v: o.v, icon: PIN_SVG, label: o.label, small: n ? `${o.km} · ${n} profil${n > 1 ? 's' : ''} aujourd'hui` : o.km };
  });
  const _renderQuest = renderQuest;
  renderQuest = function () {
    _renderQuest();
    const st = QUEST_STEPS[questStep];
    if (st && st.key === 'radius') fetchQuestCounts();
  };
  async function fetchQuestCounts() {
    if (!questLoc || !questData.sexe) return;
    const key = `${questLoc.lat},${questLoc.lng},${questData.sexe}`;
    if (key === questCountsKey) return;
    questCountsKey = key;
    const { data, error } = await sb.rpc('compter_membres', {
      p_lat: questLoc.lat, p_lng: questLoc.lng, p_sexe: questData.sexe === 'M' ? 'F' : 'M', p_rayons: RADIUS_CHOICES.map(o => o.v),
    });
    if (error || !data) return;
    questCounts = data;
    if (currentScreen === 'quest' && QUEST_STEPS[questStep] && QUEST_STEPS[questStep].key === 'radius') _renderQuest();
  }

  /* ---------- Éléments d'interface ajoutés ---------- */
  {
    const prof = document.getElementById('view-profile');
    const card = document.getElementById('completeCard');
    card.insertAdjacentHTML('afterend', `
      <div class="section" id="mySection">
        <h4>Ma présentation <button type="button" class="h4-btn" id="presEditBtn">Modifier</button></h4>
        <p id="myBio" class="my-bio"></p>
        <div class="detail-tags" id="myTags"></div>
      </div>`);
    document.getElementById('presEditBtn').onclick = openPresentationSheet;
    const langRow = document.getElementById('langBtn').closest('.field');
    langRow.insertAdjacentHTML('beforebegin', '<div class="field"><span>Mon compte</span><button type="button" class="field-btn" id="accountBtn">—</button></div>');
    document.getElementById('accountBtn').onclick = () => {
      openSheet('Mon compte', `
        <p class="sheet-text">E-mail de connexion : <strong>${esc(document.getElementById('accountBtn').textContent)}</strong></p>
        <button type="button" class="btn ghost sheet-submit" id="accPass">Changer mon mot de passe</button>`, root => {
        root.querySelector('#accPass').onclick = openNewPasswordSheet;
      });
    };
    if (prof) prof.dataset.serveur = '1';
  }

  /* ---------- Traductions anglaises des textes ajoutés ---------- */
  [
    ['Connexion…', 'Connecting…'],
    ['Créez votre profil pour continuer', 'Create your profile to continue'],
    ['Connexion au serveur impossible. Réessayez.', 'Could not reach the server. Please try again.'],
    ['Enregistrement impossible : vérifiez votre connexion.', 'Could not save: check your connection.'],
    ['E-mail ou mot de passe incorrect.', 'Incorrect email or password.'],
    ['Un compte existe déjà avec cet e-mail : connectez-vous.', 'An account already exists with this email: please log in.'],
    ["Confirmez d'abord votre e-mail : ouvrez le lien que vous avez reçu.", 'Please confirm your email first: open the link you received.'],
    ['Mot de passe trop court ou trop simple (8 caractères minimum).', 'Password too short or too simple (at least 8 characters).'],
    ['Trop de tentatives : réessayez dans quelques minutes.', 'Too many attempts: try again in a few minutes.'],
    ['Adresse e-mail invalide.', 'Invalid email address.'],
    ["L'envoi d'e-mails n'est pas encore activé sur le serveur : contactez l'équipe Alliance.", 'Sending emails is not enabled on the server yet: please contact the Alliance team.'],
    ['Message vide ou trop long (2 000 caractères maximum).', 'Message empty or too long (2,000 characters maximum).'],
    ['Connexion impossible : vérifiez votre réseau.', 'No connection: check your network.'],
    ['Action non autorisée.', 'Action not allowed.'],
    ['Image refusée : utilisez une photo JPG ou PNG de moins de 5 Mo.', 'Image refused: use a JPG or PNG photo under 5 MB.'],
    ['Une erreur est survenue. Réessayez.', 'Something went wrong. Please try again.'],
    ['Profil introuvable.', 'Profile not found.'],
    ['Connexion requise.', 'Please log in.'],
    ['Votre session a expiré : reconnectez-vous.', 'Your session has expired: please log in again.'],
    ['Ce profil ne reçoit pas de nouvelles demandes pour le moment.', 'This profile is not accepting new requests at the moment.'],
    ['Profil actif : visible par tous les membres.', 'Active profile: visible to all members.'],
    ['En pause : seules les personnes avec qui vous êtes déjà en lien vous voient.', 'Paused: only people you are already connected with can see you.'],
    ['En discussion : vous restez visible, mais ne recevez plus de nouvelles demandes.', 'In a conversation: you stay visible but receive no new requests.'],
    ['Non lus', 'Unread'],
    ['◆ Votre photo', '◆ Your photo'],
    ['Aucune photo pour le moment', 'No photo yet'],
    ['Les profils avec photo inspirent confiance et reçoivent plus de demandes. Vous choisissez qui la voit : tous les membres, ou seulement vos alliances.', 'Profiles with a photo inspire trust and receive more requests. You choose who sees it: all members, or only your alliances.'],
    ['Les 30 derniers jours', 'Last 30 days'],
    ['Visites de votre profil', 'Visits to your profile'],
    ['Alliance accompagne les rencontres entre un homme et une femme.', 'Alliance supports encounters between a man and a woman.'],
    ["Vous avez envoyé beaucoup de demandes aujourd'hui : réessayez demain.", 'You have sent many requests today: try again tomorrow.'],
    ['Trop de messages en peu de temps : patientez une minute.', 'Too many messages in a short time: wait a minute.'],
    ['Demande introuvable.', 'Request not found.'],
    ['Compte suspendu', 'Account suspended'],
    ["Votre compte a été suspendu par l'équipe de modération, à la suite d'un signalement. Vous ne pouvez plus voir les profils ni écrire aux membres.", 'Your account has been suspended by the moderation team following a report. You can no longer see profiles or write to members.'],
    ["Pour en savoir plus, contactez l'équipe Alliance.", 'To find out more, contact the Alliance team.'],
    ['Pour en savoir plus ou contester cette décision :', 'To find out more or appeal this decision:'],
    ['Bientôt : votre témoin pourra suivre les conversations que vous choisirez.', 'Coming soon: your witness will be able to follow the conversations you choose.'],
    ["L'appel vidéo arrive bientôt. En attendant, échangez par messages.", 'Video calls are coming soon. Meanwhile, keep talking by message.'],
    ['Changer ma photo', 'Change my photo'],
    ['Ajouter ma photo', 'Add my photo'],
    ['Ma photo', 'My photo'],
    ['Envoi de la photo…', 'Uploading photo…'],
    ['Photo enregistrée', 'Photo saved'],
    ["La photo n'a pas pu être envoyée.", 'The photo could not be uploaded.'],
    ['Ma présentation', 'About me'],
    ['Présentez-vous en quelques mots : ce qui compte pour vous, ce que vous cherchez.', 'Introduce yourself in a few words: what matters to you, what you are looking for.'],
    ['Profession', 'Occupation'],
    ['Ex. : infirmière, comptable, étudiant', 'E.g. nurse, accountant, student'],
    ['Études', 'Education'],
    ['Quelques mots sur vous et sur ce que vous cherchez', 'A few words about you and what you are looking for'],
    ['Votre foi, votre famille, vos projets…', 'Your faith, your family, your plans…'],
    ["Centres d'intérêt (8 au maximum)", 'Interests (8 maximum)'],
    ["8 centres d'intérêt au maximum", '8 interests maximum'],
    ['Fumeur ou fumeuse', 'Smoker'],
    ['Présentation enregistrée', 'Profile text saved'],
    ['Brevet ou moins', 'Middle school or less'],
    ['Bac', 'High school diploma'],
    ['BTS / DUT', 'Two-year degree'],
    ['Formation professionnelle', 'Vocational training'],
    ['Non renseigné', 'Not specified'],
    ['Non renseignée', 'Not specified'],
    ['Pas encore de présentation.', 'No introduction yet.'],
    ['Vous êtes parmi les premiers membres', 'You are among the first members'],
    ["Les profils apparaîtront ici dès que d'autres célibataires vous rejoindront. Invitez votre paroisse et vos amis pour agrandir la communauté.", 'Profiles will appear here as soon as other singles join you. Invite your parish and friends to grow the community.'],
    ['Inviter ma paroisse', 'Invite my parish'],
    ['Les membres qui visitent votre profil apparaîtront ici.', 'Members who visit your profile will appear here.'],
    ["Aujourd'hui", 'Today'],
    ['Hier', 'Yesterday'],
    ['Alliance acceptée : dites bonjour, par exemple avec un verset qui vous est cher.', 'Alliance accepted: say hello, for example with a verse that is dear to you.'],
    ["Vos conversations apparaîtront ici lorsqu'une alliance est acceptée.", 'Your conversations will appear here once an alliance is accepted.'],
    ['Rien de nouveau pour le moment', 'Nothing new for now'],
    ['Message non envoyé : vérifiez votre connexion.', 'Message not sent: check your connection.'],
    ['Demande déclinée, en toute discrétion', 'Request declined, discreetly'],
    ['Précisions (facultatif)', 'Details (optional)'],
    ["Ce qui s'est passé, en quelques mots", 'What happened, in a few words'],
    ["L'équipe de modération examine chaque signalement. Vous suivez son traitement dans Profil › Mes signalements.", 'The moderation team reviews every report. You can follow it under Profile › My reports.'],
    ["L'équipe de modération examine chaque signalement et vous tient informé(e) ici.", 'The moderation team reviews every report and keeps you informed here.'],
    ["Votre selfie est en cours d'examen par l'équipe. Le badge apparaîtra sur votre profil dès qu'il sera validé.", 'Your selfie is being reviewed by the team. The badge will appear on your profile as soon as it is approved.'],
    ["Ajoutez d'abord une photo de profil : votre selfie sera comparé à cette photo.", 'First add a profile photo: your selfie will be compared with it.'],
    ['Prendre mon selfie', 'Take my selfie'],
    ["Selfie envoyé : l'équipe va l'examiner", 'Selfie sent: the team will review it'],
    ["Le selfie n'a pas pu être envoyé.", 'The selfie could not be sent.'],
    ["Voici toutes les informations qu'Alliance conserve sur vous. Vous pouvez les télécharger dans un fichier ou les copier.", 'Here is all the information Alliance keeps about you. You can download it as a file or copy it.'],
    ["Toutes vos données seront effacées : profil, photos, préférences, demandes et conversations. Cette action est définitive. Un abonnement en cours n'est pas remboursé au prorata.", 'All your data will be erased: profile, photos, preferences, requests and conversations. This cannot be undone. A current subscription is not refunded pro rata.'],
    ['Vos éventuels signalements sont conservés sans votre nom, pour la sécurité de la communauté.', 'Any reports you made are kept without your name, for the safety of the community.'],
    ['Pour confirmer, écrivez SUPPRIMER', 'To confirm, type DELETE'],
    ['Votre compte a été supprimé', 'Your account has been deleted'],
    ['Créer votre compte', 'Create your account'],
    ['Dernière étape : votre e-mail et un mot de passe, pour retrouver votre profil sur tous vos appareils.', 'Last step: your email and a password, to find your profile on all your devices.'],
    ['E-mail', 'Email'],
    ['Mot de passe (8 caractères minimum)', 'Password (at least 8 characters)'],
    ['Je certifie avoir 18 ans ou plus', 'I confirm I am 18 or older'],
    ['Créer mon compte', 'Create my account'],
    ['Déjà inscrit(e) ?', 'Already registered?'],
    ['Confirmez votre e-mail', 'Confirm your email'],
    ['Pas reçu ? Regardez dans les courriers indésirables (spam).', 'Not received? Check your spam folder.'],
    ['Indiquez votre e-mail et votre mot de passe', 'Enter your email and password'],
    ['Mot de passe oublié', 'Forgot password'],
    ['Indiquez votre e-mail : vous recevrez un lien pour choisir un nouveau mot de passe.', 'Enter your email: you will receive a link to choose a new password.'],
    ['Recevoir le lien', 'Send me the link'],
    ["Si un compte existe pour cette adresse, un e-mail vient d'être envoyé.", 'If an account exists for this address, an email has just been sent.'],
    ['Nouveau mot de passe', 'New password'],
    ['Nouveau mot de passe (8 caractères minimum)', 'New password (at least 8 characters)'],
    ['Mot de passe enregistré', 'Password saved'],
    ['Mon compte', 'My account'],
    ['E-mail de connexion :', 'Login email:'],
    ['Changer mon mot de passe', 'Change my password'],
    ["Votre profil n'a pas pu être créé. Réessayez.", 'Your profile could not be created. Please try again.'],
  ].forEach(([fr, en]) => EN.set(fr, en));
  EN_PATTERNS.splice(EN_PATTERNS.length - 1, 0,
    [/^Nouveau message de (.+)$/, m => 'New message from ' + m[1]],
    [/^Nouvelle demande d'alliance de (.+)$/, m => 'New alliance request from ' + m[1]],
    [/^(.+) a accepté votre alliance : vous pouvez lui écrire$/, m => m[1] + ' accepted your alliance: you can now write'],
    [/^Alliance conclue avec (.+) : vous pouvez lui écrire$/, m => 'Alliance sealed with ' + m[1] + ': you can now write'],
    [/^Vous pourrez écrire à (.+) dès que votre demande d'alliance sera acceptée\.$/, m => 'You can write to ' + m[1] + ' once your alliance request is accepted.'],
    [/^Proposez d'abord une alliance à (.+) : la messagerie s'ouvre quand elle est acceptée\.$/, m => 'First propose an alliance to ' + m[1] + ': messaging opens once it is accepted.'],
    [/^Il y a (\d+) jours$/, m => m[1] + ' days ago'],
    [/^(\d+) demandes? restantes? sur 24 heures$/, m => m[1] + (m[1] === '1' ? ' request left' : ' requests left') + ' over 24 hours'],
    [/^(\d+) demandes? d'alliance$/, m => m[1] + (m[1] === '1' ? ' alliance request' : ' alliance requests')],
    [/^(\d+) messages? non lus?$/, m => m[1] + (m[1] === '1' ? ' unread message' : ' unread messages')],
    [/^Décision : (.+)$/, m => 'Decision: ' + m[1]],
    [/^Votre dernière demande n'a pas été validée(.*)\. Vous pouvez recommencer\.$/, m => 'Your last request was not approved' + m[1] + '. You can try again.'],
  );

  /* ---------- Démarrage ---------- */
  (async function start() {
    /* On retire tout ce qui relève de la démonstration */
    PROFILES.length = 0;
    VISITS.length = 0;
    conversations = {};
    matches.clear();
    favorites.clear();
    proposed.clear();
    accompanied.clear();
    pendingRequests = [];
    Object.keys(videoCalls).forEach(k => delete videoCalls[k]);
    if (lang === 'en') i18nWalk(document.body);
    sb.auth.onAuthStateChange(event => {
      if (event === 'PASSWORD_RECOVERY') setTimeout(askNewPassword, 300);
      /* Session fermée ailleurs (mot de passe changé, compte supprimé…) : retour à l'accueil */
      if (event === 'SIGNED_OUT' && myUid && !leaving) { clearMemberKeys(); location.reload(); }
    });
    let session = null;
    try { session = (await sb.auth.getSession()).data.session; } catch (e) { /* hors ligne */ }
    if (session) {
      /* La session enregistrée sur l'appareil est-elle toujours valable sur le serveur ? */
      let u = null;
      try { u = await sb.auth.getUser(); } catch (e) { /* hors ligne : on garde la session */ }
      const ue = u && u.error;
      if (ue && ue.name !== 'AuthRetryableFetchError' && !(ue.status >= 500)) {
        try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* rien */ }
        leaveToPublic();
        toast('Votre session a expiré : reconnectez-vous.');
        return;
      }
      await enterApp(session.user);
    } else leaveToPublic();
  })();
})();
