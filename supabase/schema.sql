-- =====================================================================
-- ALLIANCE : base de données du serveur (Supabase)
-- À coller en entier dans Supabase > SQL Editor, puis « Run ».
-- Le script peut être relancé sans danger : il ne supprime aucune donnée.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------

-- Profils : ce que les autres membres connectés peuvent voir.
create table if not exists public.profiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  prenom          text not null check (char_length(btrim(prenom)) between 2 and 40),
  sexe            text not null check (sexe in ('M', 'F')),
  annee_naissance smallint not null,
  ville           text not null check (char_length(ville) between 1 and 60),
  pays            text not null default '' check (char_length(pays) <= 60),
  lat             double precision check (lat between -90 and 90),
  lng             double precision check (lng between -180 and 180),
  metier          text not null default '' check (char_length(metier) <= 60),
  pratique        text not null default 'Hebdomadaire' check (pratique in ('Quotidienne', 'Hebdomadaire', 'Occasionnelle', 'En chemin')),
  situation       text check (situation in ('celib', 'veuf', 'divorce')),
  enfants         text check (enfants in ('oui', 'dieu', 'nsp', 'non')),
  qualites        text[] not null default '{}' check (cardinality(qualites) <= 3
                    and qualites <@ array['priere', 'parole', 'service', 'louange', 'famille', 'actif']),
  motivations     text[] not null default '{}' check (cardinality(motivations) <= 6
                    and motivations <@ array['foyer', 'epoux', 'foi', 'guide', 'nouveau']),
  centres_interet text[] not null default '{}' check (cardinality(centres_interet) <= 8),
  bio             text not null default '' check (char_length(bio) <= 500),
  verset          text not null default '' check (char_length(verset) <= 280),
  eglise          text not null default '' check (char_length(eglise) <= 60),
  eglise_ville    text not null default '' check (char_length(eglise_ville) <= 40),
  bapteme         text check (bapteme in ('Oui', 'En préparation', 'Non')),
  etudes          text not null default '' check (char_length(etudes) <= 40),
  fume            text check (fume in ('Oui', 'Non')),
  temoin_nom      text not null default '' check (char_length(temoin_nom) <= 40),
  temoin_lien     text not null default '' check (char_length(temoin_lien) <= 40),
  photo_path      text check (photo_path is null or photo_path like (id::text || '/%')),
  photo_privee    boolean not null default false,
  visibilite      text not null default 'active' check (visibilite in ('active', 'pause', 'discussion')),
  verifie         boolean not null default false,   -- modifiable par la modération seulement
  statut          text not null default 'actif' check (statut in ('actif', 'suspendu')),   -- idem
  cree_le         timestamptz not null default now(),
  vu_le           timestamptz not null default now()
);

alter table public.profiles add column if not exists etudes text not null default '' check (char_length(etudes) <= 40);
alter table public.profiles add column if not exists fume text check (fume in ('Oui', 'Non'));
-- Visibilité : « active » (visible par tous), « pause » (visible seulement par les personnes déjà en lien),
-- « discussion » (visible, mais ne reçoit plus de nouvelles demandes).
alter table public.profiles add column if not exists visibilite text not null default 'active'
  check (visibilite in ('active', 'pause', 'discussion'));

-- Informations privées : visibles par la personne seule.
create table if not exists public.membres_prives (
  id              uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  consentement_le timestamptz not null,
  age_min         smallint check (age_min between 18 and 99),
  age_max         smallint check (age_max between 18 and 99),
  rayon_km        integer check (rayon_km between 1 and 20000),
  notifications   jsonb not null default '{}'::jsonb,
  modifie_le      timestamptz not null default now()
);

-- Équipe de modération (à remplir à la main, voir le guide).
create table if not exists public.moderateurs (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  ajoute_le timestamptz not null default now()
);

-- Demandes d'alliance.
create table if not exists public.demandes (
  de         uuid not null references public.profiles(id) on delete cascade,
  pour       uuid not null references public.profiles(id) on delete cascade,
  statut     text not null default 'en_attente' check (statut in ('en_attente', 'acceptee', 'declinee')),
  cree_le    timestamptz not null default now(),
  repondu_le timestamptz,
  primary key (de, pour),
  check (de <> pour)
);
create index if not exists demandes_pour_idx on public.demandes (pour, statut);

-- Messages (seulement entre deux membres en alliance).
create table if not exists public.messages (
  id      bigint generated always as identity primary key,
  de      uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  pour    uuid not null references public.profiles(id) on delete cascade,
  texte   text not null check (char_length(btrim(texte)) between 1 and 2000),
  cree_le timestamptz not null default now(),
  lu_le   timestamptz
);
create index if not exists messages_de_idx on public.messages (de, pour, cree_le);
create index if not exists messages_pour_idx on public.messages (pour, de, cree_le);

-- Blocages.
create table if not exists public.blocages (
  auteur  uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  cible   uuid not null references public.profiles(id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (auteur, cible),
  check (auteur <> cible)
);
create index if not exists blocages_cible_idx on public.blocages (cible);

-- Favoris.
create table if not exists public.favoris (
  auteur  uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  cible   uuid not null references public.profiles(id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (auteur, cible),
  check (auteur <> cible)
);
create index if not exists favoris_cible_idx on public.favoris (cible);

-- Visites de profil (une ligne par visiteur, profil et jour).
create table if not exists public.visites (
  visiteur uuid not null references public.profiles(id) on delete cascade,
  visite   uuid not null references public.profiles(id) on delete cascade,
  jour     date not null default current_date,
  primary key (visiteur, visite, jour),
  check (visiteur <> visite)
);
create index if not exists visites_visite_idx on public.visites (visite, jour);

-- Signalements (conservés même si un compte est supprimé).
create table if not exists public.signalements (
  id           bigint generated always as identity primary key,
  auteur       uuid default auth.uid() references auth.users(id) on delete set null,
  cible        uuid references auth.users(id) on delete set null,
  cible_prenom text not null default '',
  motif        text not null check (motif in ('Demande d''argent ou de cadeaux', 'Faux profil ou photos volées', 'Propos irrespectueux ou déplacés', 'Personne déjà mariée ou engagée', 'Autre motif')),
  details      text not null default '' check (char_length(details) <= 1000),
  statut       text not null default 'recu' check (statut in ('recu', 'en_cours', 'traite')),
  decision     text not null default '' check (char_length(decision) <= 500),
  cree_le      timestamptz not null default now(),
  traite_le    timestamptz
);
create index if not exists signalements_statut_idx on public.signalements (statut, cree_le);

-- Demandes de vérification par selfie.
create table if not exists public.verifications (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  selfie_path text not null check (selfie_path like (user_id::text || '/%')),
  statut      text not null default 'en_attente' check (statut in ('en_attente', 'validee', 'refusee')),
  motif_refus text not null default '' check (char_length(motif_refus) <= 300),
  cree_le     timestamptz not null default now(),
  traite_le   timestamptz
);

-- ---------------------------------------------------------------------
-- 2. Fonctions d'aide (utilisées par les règles de sécurité)
-- ---------------------------------------------------------------------

create or replace function public.est_moderateur() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.moderateurs m where m.user_id = auth.uid());
$$;

create or replace function public.membre_actif() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.statut = 'actif');
$$;

-- Vrai si « proprio » a bloqué la personne connectée.
create or replace function public.m_a_bloque(proprio uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocages b where b.auteur = proprio and b.cible = auth.uid());
$$;

-- Ne répond que si la personne connectée est l'une des deux parties (sinon : faux),
-- pour qu'un membre ne puisse pas sonder les blocages entre deux autres personnes.
create or replace function public.bloque_entre(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() in (a, b)
     and exists (select 1 from public.blocages x where (x.auteur = a and x.cible = b) or (x.auteur = b and x.cible = a));
$$;

-- Même principe : impossible de savoir si deux autres membres sont en alliance.
create or replace function public.en_alliance(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() in (a, b)
     and exists (select 1 from public.demandes d where d.statut = 'acceptee'
                 and ((d.de = a and d.pour = b) or (d.de = b and d.pour = a)));
$$;

-- Vrai si la personne connectée est déjà en lien avec « autre » (alliance, ou demande en attente dans un sens ou l'autre).
create or replace function public.relation_avec(autre uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.demandes d where d.statut in ('acceptee', 'en_attente')
                 and ((d.de = auth.uid() and d.pour = autre) or (d.de = autre and d.pour = auth.uid())));
$$;

-- Une photo du stockage « photos » est-elle visible pour la personne connectée ?
create or replace function public.photo_visible(chemin text) returns boolean
language sql stable security definer set search_path = '' as $$
  select
    (storage.foldername(chemin))[1] = auth.uid()::text
    or public.est_moderateur()
    or (
      public.membre_actif()
      and exists (
        select 1 from public.profiles p
        where p.id::text = (storage.foldername(chemin))[1]
          and p.statut = 'actif'
          and (p.visibilite <> 'pause' or public.relation_avec(p.id))
          and (not p.photo_privee or public.en_alliance(p.id, auth.uid()))
          and not public.bloque_entre(p.id, auth.uid())
      )
    );
$$;

-- ---------------------------------------------------------------------
-- 3. Contrôles automatiques (âge, limites anti-abus)
-- ---------------------------------------------------------------------

create or replace function public.controle_profil() returns trigger
language plpgsql set search_path = '' as $$
declare an integer := extract(year from now())::integer;
begin
  if new.annee_naissance > an - 18 then raise exception 'Alliance est réservée aux personnes majeures (18 ans et plus).'; end if;
  if new.annee_naissance < an - 100 then raise exception 'Année de naissance invalide.'; end if;
  new.prenom := btrim(new.prenom);
  -- Protection : pas de balises ni de guillemets droits dans les textes affichés aux autres membres
  if concat_ws(' ', new.prenom, new.ville, new.pays, new.metier, new.bio, new.verset, new.eglise, new.eglise_ville,
                new.temoin_nom, new.temoin_lien, new.etudes, array_to_string(new.centres_interet, ' ')) ~ '[<>"&\\]' then
    raise exception 'Caractères non autorisés dans le profil : < > " & \\';
  end if;
  return new;
end $$;
drop trigger if exists controle_profil on public.profiles;
create trigger controle_profil before insert or update on public.profiles
  for each row execute function public.controle_profil();

create or replace function public.limite_messages() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.messages m where m.de = new.de and m.cree_le > now() - interval '1 minute') >= 20 then
    raise exception 'Trop de messages en peu de temps : patientez une minute.';
  end if;
  new.texte := btrim(new.texte);
  new.cree_le := now();
  new.lu_le := null;
  return new;
end $$;
drop trigger if exists limite_messages on public.messages;
create trigger limite_messages before insert on public.messages
  for each row execute function public.limite_messages();

create or replace function public.preparer_signalement() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.signalements s where s.auteur = new.auteur and s.cree_le > now() - interval '1 day') >= 10 then
    raise exception 'Trop de signalements aujourd''hui : contactez l''équipe.';
  end if;
  select p.prenom into new.cible_prenom from public.profiles p where p.id = new.cible;
  new.cible_prenom := coalesce(new.cible_prenom, '');
  new.statut := 'recu';
  new.decision := '';
  new.cree_le := now();
  new.traite_le := null;
  return new;
end $$;
drop trigger if exists preparer_signalement on public.signalements;
create trigger preparer_signalement before insert on public.signalements
  for each row execute function public.preparer_signalement();

create or replace function public.preparer_verification() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.statut := 'en_attente';
  new.motif_refus := '';
  new.cree_le := now();
  new.traite_le := null;
  return new;
end $$;
drop trigger if exists preparer_verification on public.verifications;
create trigger preparer_verification before insert or update of selfie_path on public.verifications
  for each row execute function public.preparer_verification();

-- ---------------------------------------------------------------------
-- 4. Règles de sécurité (chacun ne voit que ce qu'il a le droit de voir)
-- ---------------------------------------------------------------------

alter table public.profiles       enable row level security;
alter table public.membres_prives enable row level security;
alter table public.moderateurs    enable row level security;
alter table public.demandes       enable row level security;
alter table public.messages       enable row level security;
alter table public.blocages       enable row level security;
alter table public.favoris        enable row level security;
alter table public.visites        enable row level security;
alter table public.signalements   enable row level security;
alter table public.verifications  enable row level security;

-- Droits par colonne : un membre ne peut ni se déclarer « vérifié », ni lever une suspension.
revoke all on public.profiles, public.membres_prives, public.moderateurs, public.demandes, public.messages,
  public.blocages, public.favoris, public.visites, public.signalements, public.verifications from anon, authenticated;

grant select on public.profiles to authenticated;
grant insert (id, prenom, sexe, annee_naissance, ville, pays, lat, lng, metier, pratique, situation, enfants, qualites,
  motivations, centres_interet, bio, verset, eglise, eglise_ville, bapteme, etudes, fume, temoin_nom, temoin_lien, photo_path, photo_privee,
  visibilite)
  on public.profiles to authenticated;
grant update (prenom, ville, pays, lat, lng, metier, pratique, situation, enfants, qualites, motivations, centres_interet,
  bio, verset, eglise, eglise_ville, bapteme, etudes, fume, temoin_nom, temoin_lien, photo_path, photo_privee, visibilite, vu_le)
  on public.profiles to authenticated;

grant select, insert, update, delete on public.membres_prives to authenticated;
grant select on public.demandes to authenticated;
grant select on public.messages to authenticated;
grant insert (pour, texte) on public.messages to authenticated;
grant select, delete on public.blocages to authenticated;
grant insert (cible) on public.blocages to authenticated;
grant select, delete on public.favoris to authenticated;
grant insert (cible) on public.favoris to authenticated;
grant select on public.signalements to authenticated;
grant insert (cible, motif, details) on public.signalements to authenticated;
grant select on public.verifications to authenticated;
grant insert (selfie_path) on public.verifications to authenticated;
grant update (selfie_path) on public.verifications to authenticated;

-- Profils
drop policy if exists profils_lecture on public.profiles;
create policy profils_lecture on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or public.est_moderateur()
  or (statut = 'actif' and public.membre_actif() and not public.m_a_bloque(id)
      and (visibilite <> 'pause' or public.relation_avec(id)))
);
drop policy if exists profils_creation on public.profiles;
create policy profils_creation on public.profiles for insert to authenticated with check (id = (select auth.uid()));
drop policy if exists profils_modification on public.profiles;
create policy profils_modification on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Informations privées
drop policy if exists prives_proprietaire on public.membres_prives;
create policy prives_proprietaire on public.membres_prives for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Demandes : l'expéditeur ne voit jamais un refus (discrétion).
drop policy if exists demandes_lecture on public.demandes;
create policy demandes_lecture on public.demandes for select to authenticated using (
  pour = (select auth.uid()) or (de = (select auth.uid()) and statut <> 'declinee')
);

-- Messages
drop policy if exists messages_lecture on public.messages;
create policy messages_lecture on public.messages for select to authenticated using (
  ((select auth.uid()) in (de, pour) and not public.bloque_entre(de, pour))
  or (public.est_moderateur() and exists (
        select 1 from public.signalements s
        where (s.auteur = messages.de and s.cible = messages.pour) or (s.auteur = messages.pour and s.cible = messages.de)))
);
drop policy if exists messages_envoi on public.messages;
create policy messages_envoi on public.messages for insert to authenticated with check (
  de = (select auth.uid())
  and public.membre_actif()
  and public.en_alliance(de, pour)
  and not public.bloque_entre(de, pour)
);

-- Blocages et favoris : chacun gère sa propre liste.
drop policy if exists blocages_proprietaire on public.blocages;
create policy blocages_proprietaire on public.blocages for all to authenticated
  using (auteur = (select auth.uid())) with check (auteur = (select auth.uid()));
drop policy if exists favoris_proprietaire on public.favoris;
create policy favoris_proprietaire on public.favoris for all to authenticated
  using (auteur = (select auth.uid())) with check (auteur = (select auth.uid()) and public.membre_actif());

-- Signalements : l'auteur suit les siens, la modération voit tout.
drop policy if exists signalements_lecture on public.signalements;
create policy signalements_lecture on public.signalements for select to authenticated using (
  auteur = (select auth.uid()) or public.est_moderateur()
);
drop policy if exists signalements_envoi on public.signalements;
create policy signalements_envoi on public.signalements for insert to authenticated with check (
  auteur = (select auth.uid()) and cible is not null and cible <> (select auth.uid())
);

-- Vérifications
drop policy if exists verifications_lecture on public.verifications;
create policy verifications_lecture on public.verifications for select to authenticated using (
  user_id = (select auth.uid()) or public.est_moderateur()
);
drop policy if exists verifications_envoi on public.verifications;
create policy verifications_envoi on public.verifications for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists verifications_renvoi on public.verifications;
create policy verifications_renvoi on public.verifications for update to authenticated
  using (user_id = (select auth.uid()) and statut <> 'validee') with check (user_id = (select auth.uid()));

-- (moderateurs et visites : aucun accès direct, seulement par les fonctions ci-dessous)

-- ---------------------------------------------------------------------
-- 5. Actions de l'application (fonctions appelées par le site)
-- ---------------------------------------------------------------------

-- Envoyer une demande d'alliance. Si l'autre personne en avait déjà envoyé une, l'alliance est conclue.
create or replace function public.envoyer_demande(cible uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  moi uuid := auth.uid();
  mon_sexe text; son_sexe text; inverse text; existant text; n integer;
begin
  if moi is null or not public.membre_actif() then raise exception 'Connexion requise.'; end if;
  select sexe into mon_sexe from public.profiles where id = moi;
  select sexe into son_sexe from public.profiles where id = cible and statut = 'actif';
  if son_sexe is null or cible = moi or public.bloque_entre(moi, cible) then raise exception 'Profil introuvable.'; end if;
  if son_sexe = mon_sexe then raise exception 'Alliance accompagne les rencontres entre un homme et une femme.'; end if;
  select statut into inverse from public.demandes where de = cible and pour = moi;
  if inverse = 'acceptee' then return 'alliance'; end if;
  if inverse = 'en_attente' then
    update public.demandes set statut = 'acceptee', repondu_le = now() where de = cible and pour = moi;
    return 'alliance';
  end if;
  select statut into existant from public.demandes where de = moi and pour = cible;
  if existant = 'acceptee' then return 'alliance'; end if;
  if existant is not null then return 'envoyee'; end if;   -- en attente, ou refusée sans que l'expéditeur le sache
  if (select visibilite from public.profiles where id = cible) <> 'active' then
    raise exception 'Ce profil ne reçoit pas de nouvelles demandes pour le moment.';
  end if;
  select count(*) into n from public.demandes where de = moi and cree_le > now() - interval '1 day';
  if n >= 20 then raise exception 'Vous avez envoyé beaucoup de demandes aujourd''hui : réessayez demain.'; end if;
  insert into public.demandes (de, pour) values (moi, cible);
  return 'envoyee';
end $$;

create or replace function public.repondre_demande(auteur uuid, accepter boolean) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.membre_actif() then raise exception 'Connexion requise.'; end if;
  update public.demandes
     set statut = case when accepter then 'acceptee' else 'declinee' end, repondu_le = now()
   where de = auteur and pour = auth.uid() and statut = 'en_attente';
  if not found then raise exception 'Demande introuvable.'; end if;
  return case when accepter then 'alliance' else 'declinee' end;
end $$;

create or replace function public.marquer_lus(autre uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.messages set lu_le = now() where pour = auth.uid() and de = autre and lu_le is null;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.noter_visite(cible uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or cible = auth.uid() or not public.membre_actif() then return; end if;
  if not exists (select 1 from public.profiles where id = cible and statut = 'actif') then return; end if;
  insert into public.visites (visiteur, visite) values (auth.uid(), cible) on conflict do nothing;
end $$;

-- Mes visiteurs récents (30 jours), sans les profils bloqués ou suspendus.
create or replace function public.mes_visites() returns table (visiteur uuid, derniere date)
language sql stable security definer set search_path = '' as $$
  select v.visiteur, max(v.jour)
    from public.visites v join public.profiles p on p.id = v.visiteur
   where v.visite = auth.uid() and v.jour > current_date - 30 and p.statut = 'actif'
     and not public.bloque_entre(v.visiteur, auth.uid())
   group by v.visiteur
   order by max(v.jour) desc
   limit 20;
$$;

create or replace function public.mes_stats() returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'visiteurs', (select count(distinct v.visiteur) from public.visites v where v.visite = auth.uid() and v.jour > current_date - 30),
    'favoris_recus', (select count(*) from public.favoris f where f.cible = auth.uid()),
    'demandes_recues', (select count(*) from public.demandes d where d.pour = auth.uid() and d.statut = 'en_attente'),
    'demandes_envoyees_24h', (select count(*) from public.demandes d where d.de = auth.uid() and d.cree_le > now() - interval '1 day'),
    'demandes_max_24h', 20
  );
$$;

-- Nombre de membres par rayon autour d'un point (affiché pendant l'inscription, sans connexion).
create or replace function public.compter_membres(p_lat double precision, p_lng double precision, p_sexe text, p_rayons integer[])
returns integer[]
language sql stable security definer set search_path = '' as $$
  with m as (
    select 2 * 6371 * asin(sqrt(
             power(sin(radians(p.lat - p_lat) / 2), 2)
             + cos(radians(p_lat)) * cos(radians(p.lat)) * power(sin(radians(p.lng - p_lng) / 2), 2))) as km
      from public.profiles p
     where p.statut = 'actif' and p.visibilite <> 'pause' and p.sexe = p_sexe and p.lat is not null and p.lng is not null
  )
  -- rayon minimal 25 km et 10 rayons au plus : impossible de localiser finement un membre
  select array_agg((select count(*) from m where r >= 5000 or m.km <= greatest(r, 25))::integer order by i)
    from unnest(p_rayons) with ordinality as t(r, i)
   where i <= 10;
$$;

-- Supprimer définitivement son compte (les photos sont effacées par le site juste avant).
create or replace function public.supprimer_mon_compte() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Connexion requise.'; end if;
  delete from auth.users where id = auth.uid();
end $$;

-- ----- Modération -----

create or replace function public.moderer_signalement(sid bigint, nouveau_statut text, texte_decision text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_moderateur() then raise exception 'Réservé à la modération.'; end if;
  if nouveau_statut not in ('recu', 'en_cours', 'traite') then raise exception 'Statut invalide.'; end if;
  update public.signalements
     set statut = nouveau_statut,
         decision = left(coalesce(texte_decision, ''), 500),
         traite_le = case when nouveau_statut = 'traite' then now() else null end
   where id = sid;
end $$;

create or replace function public.suspendre_membre(membre uuid, suspendre boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_moderateur() then raise exception 'Réservé à la modération.'; end if;
  update public.profiles set statut = case when suspendre then 'suspendu' else 'actif' end where id = membre;
end $$;

create or replace function public.moderer_verification(membre uuid, valider boolean, motif text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_moderateur() then raise exception 'Réservé à la modération.'; end if;
  update public.verifications
     set statut = case when valider then 'validee' else 'refusee' end,
         motif_refus = case when valider then '' else left(coalesce(motif, ''), 300) end,
         traite_le = now()
   where user_id = membre;
  update public.profiles set verifie = valider where id = membre;
end $$;

-- Droits d'exécution : rien pour les visiteurs non connectés, sauf le compteur d'inscription.
revoke execute on function public.est_moderateur(), public.membre_actif(), public.m_a_bloque(uuid), public.bloque_entre(uuid, uuid),
  public.en_alliance(uuid, uuid), public.relation_avec(uuid), public.photo_visible(text), public.envoyer_demande(uuid), public.repondre_demande(uuid, boolean),
  public.marquer_lus(uuid), public.noter_visite(uuid), public.mes_visites(), public.mes_stats(), public.supprimer_mon_compte(),
  public.moderer_signalement(bigint, text, text), public.suspendre_membre(uuid, boolean), public.moderer_verification(uuid, boolean, text),
  public.compter_membres(double precision, double precision, text, integer[]),
  public.controle_profil(), public.limite_messages(), public.preparer_signalement(), public.preparer_verification()
  from public, anon;
grant execute on function public.est_moderateur(), public.membre_actif(), public.m_a_bloque(uuid), public.bloque_entre(uuid, uuid),
  public.en_alliance(uuid, uuid), public.relation_avec(uuid), public.photo_visible(text), public.envoyer_demande(uuid), public.repondre_demande(uuid, boolean),
  public.marquer_lus(uuid), public.noter_visite(uuid), public.mes_visites(), public.mes_stats(), public.supprimer_mon_compte(),
  public.moderer_signalement(bigint, text, text), public.suspendre_membre(uuid, boolean), public.moderer_verification(uuid, boolean, text),
  public.compter_membres(double precision, double precision, text, integer[])
  to authenticated;
grant execute on function public.compter_membres(double precision, double precision, text, integer[]) to anon;

-- ---------------------------------------------------------------------
-- 6. Messagerie en direct
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
      alter publication supabase_realtime add table public.messages;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'demandes') then
      alter publication supabase_realtime add table public.demandes;
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 7. Stockage des photos (privé : jamais accessible sans connexion)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
       ('verifications', 'verifications', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists alliance_photos_lecture on storage.objects;
create policy alliance_photos_lecture on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.photo_visible(name));
drop policy if exists alliance_photos_ajout on storage.objects;
create policy alliance_photos_ajout on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists alliance_photos_maj on storage.objects;
create policy alliance_photos_maj on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists alliance_photos_suppression on storage.objects;
create policy alliance_photos_suppression on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists alliance_selfies_lecture on storage.objects;
create policy alliance_selfies_lecture on storage.objects for select to authenticated
  using (bucket_id = 'verifications' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.est_moderateur()));
drop policy if exists alliance_selfies_ajout on storage.objects;
create policy alliance_selfies_ajout on storage.objects for insert to authenticated
  with check (bucket_id = 'verifications' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists alliance_selfies_maj on storage.objects;
create policy alliance_selfies_maj on storage.objects for update to authenticated
  using (bucket_id = 'verifications' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'verifications' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists alliance_selfies_suppression on storage.objects;
create policy alliance_selfies_suppression on storage.objects for delete to authenticated
  using (bucket_id = 'verifications' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.est_moderateur()));
