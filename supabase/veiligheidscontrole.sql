-- =====================================================================
-- Veiligheidscontrole van de database. ALLEEN LEZEN: wijzigt niets.
-- Plak in Supabase → SQL Editor → Run. Elke regel hoort "OK" te zijn; bij "LET OP" staat erbij wat er mis is.
-- =====================================================================
with
-- 1. Elke tabel van de app heeft rijbeveiliging (RLS) aan.
zonder_rls as (
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
),
-- 2. Geen regel (policy) die niet-ingelogde bezoekers (anon/public) iets laat zien of wijzigen.
anon_regels as (
  select tablename || '.' || policyname as naam from pg_policies
  where schemaname in ('public', 'storage') and (roles && array['anon', 'public']::name[])
),
-- 3. Geen regel die iedereen alles geeft (using true / with check true).
open_regels as (
  select schemaname || '.' || tablename || '.' || policyname as naam from pg_policies
  where schemaname in ('public', 'storage') and (trim(coalesce(qual, '')) = 'true' or trim(coalesce(with_check, '')) = 'true')
),
-- 4. Functies met verhoogde rechten (security definer) die niet-ingelogd aan te roepen zijn.
--    Toegestaan: de API-functies (de API-sleutel beslist, zie update 015).
anon_functies as (
  select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as naam
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')
    and p.proname not in ('api_projecten', 'api_objecten', 'api_objectcodes', 'api_objectgegevens', 'api_overgeslagen', 'api_taak', 'api_taken', 'api_werkpakketten', 'api_werkzaamheden', 'api_inspecties', 'api_meldingen')
),
-- 5. Functies met verhoogde rechten zonder vaste search_path (kunnen worden misleid).
zonder_pad as (
  select p.proname as naam from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) x where x like 'search_path=%')
),
-- 6. De fotomap is privé.
fotomap as (select coalesce((select public from storage.buckets where id = 'fotos'), false) as openbaar),
-- 7. Niet-ingelogd kan de API-sleutels niet lezen.
sleutels as (
  select to_regclass('public.api_sleutels') is not null and has_table_privilege('anon', 'public.api_sleutels', 'select') as leesbaar
)
select 1 as nr, 'Rijbeveiliging (RLS) op alle tabellen' as controle,
       case when exists (select 1 from zonder_rls) then 'LET OP' else 'OK' end as status,
       coalesce((select 'Zonder RLS: ' || string_agg(relname, ', ') from zonder_rls), '') as toelichting
union all
select 2, 'Geen toegang voor niet-ingelogde bezoekers via regels',
       case when exists (select 1 from anon_regels) then 'LET OP' else 'OK' end,
       coalesce((select 'Regels voor anon/public: ' || string_agg(naam, ', ') from anon_regels), '')
union all
select 3, 'Geen regels die iedereen alles geven',
       case when exists (select 1 from open_regels) then 'LET OP' else 'OK' end,
       coalesce((select 'Regels met "true": ' || string_agg(naam, ', ') from open_regels), '')
union all
select 4, 'Functies met verhoogde rechten niet aan te roepen zonder inloggen (behalve de API)',
       case when exists (select 1 from anon_functies) then 'LET OP' else 'OK' end,
       coalesce((select 'Draai update 016_veiligheid.sql. Nu open: ' || string_agg(naam, ', ') from anon_functies), '')
union all
select 5, 'Functies met verhoogde rechten hebben een vaste search_path',
       case when exists (select 1 from zonder_pad) then 'LET OP' else 'OK' end,
       coalesce((select 'Zonder search_path: ' || string_agg(naam, ', ') from zonder_pad), '')
union all
select 6, 'Fotomap is privé', case when (select openbaar from fotomap) then 'LET OP' else 'OK' end,
       case when (select openbaar from fotomap) then 'De bucket "fotos" staat op openbaar: zet hem in Storage op privé.' else '' end
union all
select 7, 'API-sleutels niet leesbaar zonder inloggen', case when (select leesbaar from sleutels) then 'LET OP' else 'OK' end,
       case when (select leesbaar from sleutels) then 'Draai update 015_api.sql opnieuw.' else '' end
order by nr;
