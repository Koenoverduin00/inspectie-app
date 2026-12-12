-- =====================================================================
-- Update 020: taken via de API, één regel per ronde × object. Uitvoeren na 015 (en 016-019): SQL Editor → Run.
-- Veilig meerdere keren uit te voeren.
--
-- api_taken geeft per werkpakket, ronde (taak) en object wat er is gebeurd, met dezelfde regels als de voortgang in
-- de app (js/pakketten.js → voortgang/objectStatus):
--   uitgevoerd   een registratie die meetelt (goedgekeurd, of ingediend als het project ingediend laat meetellen)
--   deels        alleen gedeeltelijke afmeldingen ("nog niet volledig klaar")
--   overgeslagen niet uitgevoerd, met reden
--   ingediend    wacht op beoordeling (alleen als het project instelt dat ingediend pas na goedkeuring telt)
--   afgekeurd    afgekeurd en opnieuw te doen
--   niet_nodig   afmelden op hoeveelheid: de hoeveelheden zijn bereikt, dit object hoefde niet meer
--   open         nog te doen
-- Met de gegevens van werkpakket (code, naam, omschrijving, referentie opdrachtgever), ronde (nummer, naam, status,
-- geplande start en eind, afronding), soort, object (code, naam, type) en registratie (ingediend/afgemeld op, start-
-- en einddatum zoals ingevuld, uitgevoerd door, beoordeling, uren) en het moment van de laatste wijziging.
--
-- Parameters: p_project, p_werkpakket (één pakket), p_sinds (alleen regels gewijzigd na dit moment),
-- p_na (de sleutel van de laatste regel van het vorige deel) en p_limiet (hoogstens 2000).
-- Volgende deel: p_na = sleutel van de laatste regel; minder regels dan p_limiet = klaar.
-- Sleutels met "alleen goedgekeurd" zien niet-goedgekeurde registraties niet: die objecten staan dan op open.
-- =====================================================================

create index if not exists werkpakketten_api_project_idx on public.werkpakketten (project_id, sync_tijd, id);
create index if not exists werkzaamheden_api_project_idx on public.werkzaamheden (project_id, sync_tijd, id);
create index if not exists inspecties_api_project_idx on public.inspecties (project_id, sync_tijd, id);
create index if not exists overgeslagen_api_project_idx on public.overgeslagen (project_id, sync_tijd, id);
create index if not exists meldingen_api_project_idx on public.meldingen (project_id, sync_tijd, id);

-- Getal uit tekst ("2,5" of "2.5"); anders null.
create or replace function public.api_getal(t text) returns numeric language sql immutable
as $$ select case when trim(coalesce(t, '')) ~ '^-?[0-9]+([.,][0-9]+)?$' then replace(trim(t), ',', '.')::numeric end $$;

create or replace function public.api_taken(p_project text default null, p_werkpakket text default null, p_sinds timestamptz default null,
                                            p_na text default null, p_limiet int default 1000, p_sleutel text default null)
returns table (
  sleutel text, project_id text, project text,
  werkpakket_id text, werkpakket_code text, werkpakket_naam text, werkpakket_omschrijving text, planningswijze text, referentie text,
  ronde_id text, ronde_nummer int, ronde_naam text, ronde_status text, ronde_start text, ronde_eind text,
  ronde_afgerond_op text, ronde_afgerond_door text, afroep_reden text, spoed boolean,
  soort text, soort_werk text,
  object_id text, object_code text, object_naam text, object_type text,
  status text, status_tekst text,
  datum_ingediend text, datum_start text, datum_eind text, uitgevoerd_door text,
  beoordeling text, beoordeeld_door text, beoordeeld_op text, beoordeling_opmerking text,
  uren numeric, aantal_gebreken int, aantal_registraties int, registratie_ids text[],
  reden_overgeslagen text, juiste_activiteit text, toelichting_overgeslagen text,
  laatst_gewijzigd timestamptz)
language plpgsql volatile security definer set search_path = public
-- De tussenresultaten zijn groot en de database schat ze te klein; met hash-joins blijft het snel bij veel objecten.
set enable_nestloop = off
set jit = off
set work_mem = '64MB'
as $$
#variable_conflict use_column
declare
  s public.api_sleutels := public.api_controleer(p_sleutel);
  ids text[] := array(select p.id from public.projecten p where (p_project is null or p.id = p_project) and public.api_project_toegestaan(s, p.id));
  ag boolean := coalesce(s.alleen_goedgekeurd, false);
  na1 text := coalesce(split_part(p_na, '|', 1), '');
  na2 text := coalesce(split_part(p_na, '|', 2), '');
  na3 text := coalesce(split_part(p_na, '|', 3), '');
  lim int := least(greatest(coalesce(p_limiet, 1000), 1), 2000);
begin
  return query
  with
  proj as materialized (
    select p.id, p.data ->> 'naam' as naam,
           coalesce(p.data -> 'voortgangRegel' ->> 'afgekeurd', '') = 'telt' as afgekeurd_telt,
           coalesce(p.data -> 'voortgangRegel' ->> 'ingediend', '') = 'wacht' as ingediend_wacht,
           coalesce(p.data -> 'voortgangRegel' -> 'afgekeurdKleur', 'true'::jsonb) <> 'false'::jsonb as afgekeurd_kleur
    from public.projecten p where p.id = any (ids)
  ),
  pk as materialized (
    select w.id, w.project_id, w.data as d, w.sync_tijd
    from public.werkpakketten w
    where w.project_id = any (ids) and not w.verwijderd and (p_werkpakket is null or w.id = p_werkpakket) and w.id >= na1
  ),
  -- Rondes; een pakket zonder rondes (oud formaat, niet op afroep) heeft één impliciete ronde 'standaard'.
  rd as materialized (
    select pk.id as pid, pk.project_id as prid, pk.d, pk.sync_tijd as psync, x.r,
           coalesce(nullif(x.r ->> 'id', ''), 'standaard') as rid,
           coalesce(nullif(x.r ->> 'soort', ''), nullif(pk.d ->> 'soort', ''), 'werk') as rsoort,
           array(select jsonb_array_elements_text(case when jsonb_typeof(pk.d -> 'objecten') = 'array' then pk.d -> 'objecten' else '[]'::jsonb end)) as pobj,
           case when jsonb_typeof(x.r -> 'objectIds') = 'array' and jsonb_array_length(x.r -> 'objectIds') > 0
                then array(select jsonb_array_elements_text(x.r -> 'objectIds')) end as robj,
           coalesce(x.r -> 'herstel' ->> 'koppelingId', '') <> '' as koppeling,
           array(select it ->> 'objectId' from jsonb_array_elements(case when jsonb_typeof(x.r -> 'herstel' -> 'items') = 'array' then x.r -> 'herstel' -> 'items' else '[]'::jsonb end) it
                 where coalesce(it ->> 'werkpuntId', '') <> '' and it ->> 'objectId' is not null) as punten,
           case when jsonb_typeof(pk.d -> 'uitScope') = 'object' and pk.d -> 'uitScope' <> '{}'::jsonb then pk.d -> 'uitScope' end as uit
    from pk cross join lateral jsonb_array_elements(
      case when jsonb_typeof(pk.d -> 'rondes') = 'array' and jsonb_array_length(pk.d -> 'rondes') > 0 then pk.d -> 'rondes'
           when pk.d ->> 'planning' = 'afroep' then '[]'::jsonb
           else jsonb_build_array(jsonb_build_object('id', 'standaard', 'nummer', 1, 'naam', coalesce(pk.d ->> 'naam', 'Ronde 1'),
                  'soort', coalesce(pk.d ->> 'soort', 'werk'), 'werksoort', coalesce(pk.d ->> 'werksoort', ''),
                  'inspectiesoort', coalesce(pk.d ->> 'inspectiesoort', ''), 'start', coalesce(pk.d ->> 'start', ''),
                  'eind', coalesce(pk.d ->> 'eind', ''), 'status', coalesce(pk.d ->> 'status', 'gepland')))
      end) as x(r)
  ),
  -- Objecten per ronde (zoals rondeView): deelselectie binnen het pakket, of alle objecten; herstelrondes uit het
  -- koppelschema alleen hun werklocaties; objecten buiten scope alleen in de rondes waar ze bleven of op wachten.
  ro as materialized (
    select distinct rd.pid, rd.rid, u.oid
    from rd cross join lateral (
      select b from unnest(case when rd.koppeling then '{}'::text[] when rd.robj is null then rd.pobj else rd.robj end) b
      where rd.koppeling or rd.robj is null or b = any (rd.pobj)
      union
      select unnest(rd.punten)
    ) u(oid)
    join public.objecten o on o.id = u.oid and o.project_id = rd.prid and not o.verwijderd
    where rd.uit is null or rd.uit -> u.oid is null
       or coalesce(rd.uit -> u.oid -> 'blijft', '[]'::jsonb) ? rd.rid
       or coalesce(rd.uit -> u.oid -> 'wacht', '[]'::jsonb) ? rd.rid
  ),
  -- Registraties bij deze pakketten (werk of afgeronde inspecties); ook verwijderde, alleen voor "laatst gewijzigd".
  regalle as materialized (
    select 'werk' as bron, w.id, w.data as d, w.sync_tijd, w.verwijderd, w.data ->> 'werkpakketId' as pid,
           coalesce(nullif(w.data ->> 'rondeId', ''), 'standaard') as rid, w.data ->> 'objectId' as oid,
           not ag or public.api_geaccepteerd(w.data, false) as zichtbaar
    from public.werkzaamheden w
    where w.project_id = any (ids) and w.data ->> 'werkpakketId' in (select id from pk)
    union all
    select 'inspectie', i.id, i.data, i.sync_tijd, i.verwijderd, i.data ->> 'werkpakketId',
           coalesce(nullif(i.data ->> 'rondeId', ''), 'standaard'), i.data ->> 'objectId',
           (i.data ->> 'status' = 'afgerond') and (not ag or public.api_geaccepteerd(i.data, true))
    from public.inspecties i
    where i.project_id = any (ids) and i.data ->> 'werkpakketId' in (select id from pk)
  ),
  -- Per registratie: telt hij mee, of is hij afgekeurd / wacht hij op beoordeling; deels = gedeeltelijke afmelding.
  reg as materialized (
    select ro.pid, ro.rid, ro.oid, g.bron, g.id, g.d, g.sync_tijd, coalesce(g.d ->> 'datum', '') as datum,
           case
             when coalesce(g.d -> 'beoordeling' ->> 'status', 'goedgekeurd') = 'afgekeurd' and not pr.afgekeurd_telt then 'afgekeurd'
             when coalesce(g.d -> 'beoordeling' ->> 'status', 'goedgekeurd') = 'ingediend' and pr.ingediend_wacht then 'ingediend'
             when g.bron = 'werk' and g.d -> 'gereed' = 'false'::jsonb then 'deels'
             else 'gedaan' end as cat
    from ro
    join rd on rd.pid = ro.pid and rd.rid = ro.rid
    join proj pr on pr.id = rd.prid
    join regalle g on g.pid = ro.pid and g.rid = ro.rid and g.oid = ro.oid and not g.verwijderd and g.zichtbaar
                  and g.bron = case when rd.rsoort = 'inspectie' then 'inspectie' else 'werk' end
  ),
  -- Afmelden op hoeveelheid: zijn alle bestekposten van de ronde bereikt?
  posten as (
    select rd.pid, rd.rid, x ->> 'id' as post, public.api_getal(x ->> 'hoeveelheid') as nodig
    from rd cross join lateral jsonb_array_elements(case when jsonb_typeof(case when rd.r ? 'posten' then rd.r -> 'posten' else rd.d -> 'posten' end) = 'array'
                                                        then case when rd.r ? 'posten' then rd.r -> 'posten' else rd.d -> 'posten' end else '[]'::jsonb end) x
    where rd.rsoort <> 'inspectie' and coalesce(rd.r ->> 'voortgangOp', rd.d ->> 'voortgangOp', '') = 'hoeveelheid'
      and coalesce(x ->> 'id', '') <> '' and public.api_getal(x ->> 'hoeveelheid') > 0
  ),
  opgeteld as (
    select ps.pid, ps.rid, ps.post, ps.nodig, round(coalesce(sum(public.api_getal(r.d -> 'hoeveelheden' ->> ps.post))
             filter (where public.api_getal(r.d -> 'hoeveelheden' ->> ps.post) > 0), 0), 2) as klaar
    from posten ps left join reg r on r.pid = ps.pid and r.rid = ps.rid and r.cat in ('gedaan', 'deels')
    group by ps.pid, ps.rid, ps.post, ps.nodig
  ),
  bereikt as (
    select pid, rid, bool_and(klaar >= nodig) as klaar from opgeteld group by pid, rid
  ),
  -- Per object: de laatste registratie (op datum) per soort uitkomst, in één keer.
  laatst_reg as (
    select pid, rid, oid,
           (array_agg(id order by datum desc, id) filter (where cat = 'gedaan'))[1] as g_id,
           (array_agg(id order by datum desc, id) filter (where cat = 'deels'))[1] as dl_id,
           (array_agg(id order by datum desc, id) filter (where cat = 'ingediend'))[1] as w_id,
           max(datum) filter (where cat = 'ingediend') as w_datum,
           (array_agg(id order by datum desc, id) filter (where cat = 'afgekeurd'))[1] as a_id,
           max(datum) filter (where cat = 'afgekeurd') as a_datum
    from reg group by pid, rid, oid
  ),
  over as materialized (
    select distinct on (o.data ->> 'pakketId', coalesce(nullif(o.data ->> 'rondeId', ''), 'standaard'), o.data ->> 'objectId')
           o.data ->> 'pakketId' as pid, coalesce(nullif(o.data ->> 'rondeId', ''), 'standaard') as rid, o.data ->> 'objectId' as oid,
           o.id, o.data as d, o.sync_tijd
    from public.overgeslagen o
    where o.project_id = any (ids) and not o.verwijderd and o.data ->> 'pakketId' in (select id from pk)
    order by o.data ->> 'pakketId', coalesce(nullif(o.data ->> 'rondeId', ''), 'standaard'), o.data ->> 'objectId', o.sync_tijd desc
  ),
  gewijzigd as (  -- ook verwijderde registraties en teruggedraaid overslaan veranderen de uitkomst
    select pid, rid, oid, max(t) as t from (
      select g.pid, g.rid, g.oid, g.sync_tijd as t from regalle g
      union all
      select o.data ->> 'pakketId', coalesce(nullif(o.data ->> 'rondeId', ''), 'standaard'), o.data ->> 'objectId', o.sync_tijd
      from public.overgeslagen o where o.project_id = any (ids) and o.data ->> 'pakketId' in (select id from pk)
    ) x group by pid, rid, oid
  ),
  st as (
    select ro.pid, ro.rid, ro.oid,
           lr.g_id is not null as gedaan, lr.dl_id is not null as deels, ov.id is not null and lr.g_id is null as over,
           lr.w_id is not null and (lr.a_id is null or lr.w_datum >= lr.a_datum) as wacht,
           lr.a_id is not null and (lr.w_id is null or lr.a_datum > lr.w_datum) as afgekeurd,
           coalesce(bk.klaar, false) as bereikt,
           lr.g_id, lr.dl_id, lr.w_id, lr.a_id
    from ro
    left join laatst_reg lr on lr.pid = ro.pid and lr.rid = ro.rid and lr.oid = ro.oid
    left join over ov on ov.pid = ro.pid and ov.rid = ro.rid and ov.oid = ro.oid
    left join bereikt bk on bk.pid = ro.pid and bk.rid = ro.rid
  ),
  uitkomst as (
    select x.pid, x.rid, x.oid, x.stat, x.tijd,
           case x.stat when 'uitgevoerd' then x.g_id when 'deels' then x.dl_id when 'ingediend' then x.w_id when 'afgekeurd' then x.a_id end as hoofd_id
    from (
      select st.*,
             case when st.gedaan then 'uitgevoerd'
                  when st.over then 'overgeslagen'
                  when st.wacht then 'ingediend'
                  when st.afgekeurd then case when pr.afgekeurd_kleur then 'afgekeurd' else 'open' end
                  when st.deels then 'deels'
                  when st.bereikt then 'niet_nodig'
                  else 'open' end as stat,
             greatest(rd.psync, gw.t) as tijd
      from st join rd on rd.pid = st.pid and rd.rid = st.rid join proj pr on pr.id = rd.prid
      left join gewijzigd gw on gw.pid = st.pid and gw.rid = st.rid and gw.oid = st.oid
    ) x
  ),
  pagina as materialized (
    select * from uitkomst u
    where (u.pid, u.rid, u.oid) > (na1, na2, na3) and (p_sinds is null or u.tijd > p_sinds)
    order by u.pid, u.rid, u.oid
    limit lim
  ),
  -- Registraties die bij de uitkomst horen: uitgevoerd/deels → alle meetellende (ook de delen); anders die ene.
  details as (
    select pg.pid, pg.rid, pg.oid,
           array_agg(r.id order by r.datum, r.id) as ids,
           min(nullif(r.datum, '')) as van,
           max(coalesce(nullif(r.d ->> 'eindDatum', ''), nullif(r.datum, ''))) as tot,
           max(coalesce(nullif(r.d -> 'beoordeling' ->> 'ingediendOp', ''), nullif(r.d ->> 'aangemaakt', ''), nullif(r.d ->> 'gewijzigd', ''))) as ingediend,
           string_agg(distinct nullif(coalesce(nullif(r.d ->> 'uitvoerder', ''), nullif(r.d ->> 'inspecteur', ''), r.d -> 'beoordeling' ->> 'ingediendDoor'), ''), ', ') as door,
           sum(public.api_getal(r.d ->> 'uren')) as uren
    from pagina pg
    join reg r on r.pid = pg.pid and r.rid = pg.rid and r.oid = pg.oid
      and ((pg.stat in ('uitgevoerd', 'deels') and r.cat in ('gedaan', 'deels')) or r.id = pg.hoofd_id)
    group by pg.pid, pg.rid, pg.oid
  ),
  -- Referentie uit een melding bij dit pakket en object (de laatste).
  meldref as (
    select distinct on (m.data ->> 'pakketId', m.data ->> 'objectId') m.data ->> 'pakketId' as pid, m.data ->> 'objectId' as oid, m.data ->> 'referentie' as ref
    from public.meldingen m
    where m.project_id = any (ids) and not m.verwijderd and coalesce(m.data ->> 'referentie', '') <> '' and m.data ->> 'pakketId' in (select id from pk)
    order by m.data ->> 'pakketId', m.data ->> 'objectId', m.sync_tijd desc
  )
  select concat_ws('|', pg.pid, pg.rid, pg.oid),
         rd.prid, pr.naam,
         pg.pid, rd.d ->> 'code', rd.d ->> 'naam', nullif(rd.d ->> 'omschrijving', ''),
         case when rd.d ->> 'planning' = 'afroep' then 'afroep' else 'gepland' end,
         coalesce(nullif(rd.r ->> 'referentie', ''), nullif(rd.d ->> 'referentie', ''), nullif(hoofd.d -> 'storing' ->> 'referentie', ''), mr.ref),
         pg.rid, public.api_getal(rd.r ->> 'nummer')::int, rd.r ->> 'naam', rd.r ->> 'status',
         nullif(rd.r ->> 'start', ''), nullif(rd.r ->> 'eind', ''),
         nullif(rd.r -> 'afronding' ->> 'op', ''), nullif(rd.r -> 'afronding' ->> 'door', ''),
         nullif(rd.r -> 'afroep' ->> 'reden', ''), coalesce(rd.r -> 'afroep' -> 'spoed' = 'true'::jsonb, false),
         rd.rsoort,
         case when rd.rsoort = 'inspectie' then coalesce(nullif(rd.r ->> 'inspectiesoort', ''), nullif(rd.d ->> 'inspectiesoort', ''))
              else coalesce(nullif(rd.r ->> 'werksoort', ''), nullif(rd.d ->> 'werksoort', '')) end,
         pg.oid, ob.d ->> 'code', ob.d ->> 'naam', ob.d ->> 'type',
         pg.stat,
         case pg.stat when 'uitgevoerd' then 'Uitgevoerd' when 'deels' then 'Deels uitgevoerd' when 'overgeslagen' then 'Overgeslagen'
                      when 'ingediend' then 'Ingediend, wacht op beoordeling' when 'afgekeurd' then 'Afgekeurd, opnieuw te doen'
                      when 'niet_nodig' then 'Niet nodig (hoeveelheid bereikt)' else 'Open' end,
         case when pg.stat = 'overgeslagen' then coalesce(nullif(ov.d ->> 'gewijzigd', ''), nullif(ov.d ->> 'op', '')) else dt.ingediend end,
         case when pg.stat = 'overgeslagen' then nullif(ov.d ->> 'op', '') else dt.van end,
         case when pg.stat = 'overgeslagen' then nullif(ov.d ->> 'op', '') else dt.tot end,
         case when pg.stat = 'overgeslagen' then nullif(ov.d ->> 'door', '') else dt.door end,
         case when hoofd.d is null then null else coalesce(hoofd.d -> 'beoordeling' ->> 'status', 'goedgekeurd') end,
         nullif(coalesce(hoofd.d -> 'beoordeling' ->> 'door', ''), ''), nullif(coalesce(hoofd.d -> 'beoordeling' ->> 'op', ''), ''),
         nullif(coalesce(hoofd.d -> 'beoordeling' ->> 'opmerking', ''), ''),
         dt.uren,
         case when rd.rsoort = 'inspectie' and hoofd.d is not null then coalesce(jsonb_array_length(case when jsonb_typeof(hoofd.d -> 'gebreken') = 'array' then hoofd.d -> 'gebreken' end), 0) end,
         coalesce(cardinality(dt.ids), 0), coalesce(dt.ids, '{}'::text[]),
         case when pg.stat = 'overgeslagen' then nullif(ov.d ->> 'reden', '') end,
         case when pg.stat = 'overgeslagen' then nullif(ov.d ->> 'juisteActiviteit', '') end,
         case when pg.stat = 'overgeslagen' then nullif(ov.d ->> 'toelichting', '') end,
         pg.tijd
  from pagina pg
  join rd on rd.pid = pg.pid and rd.rid = pg.rid
  join proj pr on pr.id = rd.prid
  left join details dt on dt.pid = pg.pid and dt.rid = pg.rid and dt.oid = pg.oid
  -- De registratie die de uitkomst bepaalt (de laatste uitgevoerde, anders de laatste gedeeltelijke, of de ingediende/afgekeurde).
  left join reg hoofd on hoofd.id = pg.hoofd_id and hoofd.pid = pg.pid and hoofd.rid = pg.rid and hoofd.oid = pg.oid
  left join over ov on pg.stat = 'overgeslagen' and ov.pid = pg.pid and ov.rid = pg.rid and ov.oid = pg.oid
  left join meldref mr on mr.pid = pg.pid and mr.oid = pg.oid
  left join lateral (select o.data - 'geometrie' as d from public.objecten o where o.id = pg.oid) ob on true
  order by pg.pid, pg.rid, pg.oid;
end $$;

revoke all on function public.api_getal(text) from public, anon;
revoke all on function public.api_taken(text, text, timestamptz, text, int, text) from public;
grant execute on function public.api_taken(text, text, timestamptz, text, int, text) to anon, authenticated;

notify pgrst, 'reload schema';
