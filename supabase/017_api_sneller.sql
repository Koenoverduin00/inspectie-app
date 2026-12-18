-- =====================================================================
-- Update 017: snellere API bij grote projecten. Uitvoeren na 015 (en 016): SQL Editor → Run.
-- Veilig meerdere keren uit te voeren. Verandert niets aan wat een sleutel mag zien.
--
-- Probleem: bij elk deel van 1000 regels sorteerde de database alle regels opnieuw (inclusief geometrie), en
-- controleerde per regel het project. Bij ruim 10.000 objecten liep dat tegen de tijdslimiet van de API aan
-- ("canceling statement due to statement timeout").
-- Oplossing: indexen op (project, sync_tijd, id) en (sync_tijd, id), en de toegestane projecten één keer per
-- aanroep bepalen. Elk deel leest dan alleen nog de volgende 1000 regels uit de index.
-- Nieuw: api_objectcodes (objecten zonder geometrie, tot 5000 per keer). Lijnen en vlakken met veel punten maken een
-- deel van 1000 objecten zo groot dat het niet binnen de tijdslimiet past; wie alleen codes en namen nodig heeft,
-- gebruikt deze. Bij api_objecten met zware geometrie: vraag kleinere delen op (p_limiet, bijv. 200).
-- =====================================================================

-- 1. Indexen in de volgorde waarin de API bladert.
do $$
declare t text;
begin
  foreach t in array array['objecten', 'werkpakketten', 'werkzaamheden', 'inspecties', 'meldingen'] loop
    execute format('create index if not exists %I on public.%I (project_id, sync_tijd, id)', t || '_api_project_idx', t);
    execute format('create index if not exists %I on public.%I (sync_tijd, id)', t || '_api_blader_idx', t);
    execute format('analyze public.%I', t);
  end loop;
end $$;

-- 2. De gegevensfuncties: zelfde naam, parameters en kolommen als in 015.
--    Elk: toegestane projecten één keer bepalen; met een project alleen dat project (als het mag).
--    Dynamische SQL zodat de database per aanroep het beste plan kiest (project wel/niet gegeven).

create or replace function public.api_objecten(p_project text default null, p_sinds timestamptz default null, p_na_id text default null,
                                               p_limiet int default 1000, p_sleutel text default null)
returns table (id text, project_id text, code text, naam text, type text, status text, laag_id text,
               geometrie jsonb, kenmerken jsonb, verwijderd boolean, gewijzigd timestamptz, sync_tijd timestamptz)
language plpgsql volatile security definer set search_path = public
as $$
declare
  s public.api_sleutels := public.api_controleer(p_sleutel);
  ids text[] := array(select p.id from public.projecten p where (p_project is null or p.id = p_project) and public.api_project_toegestaan(s, p.id));
begin
  return query execute
    'select o.id, o.project_id, o.data ->> ''code'', o.data ->> ''naam'', o.data ->> ''type'', o.data ->> ''status'', o.data ->> ''laagId'',
            o.data -> ''geometrie'', o.data -> ''kenmerken'', o.verwijderd, o.gewijzigd, o.sync_tijd
     from public.objecten o
     where o.project_id = any ($1) and (o.sync_tijd, o.id) > ($2, $3)
     order by o.sync_tijd, o.id
     limit $4'
    using ids, coalesce(p_sinds, '-infinity'::timestamptz), coalesce(p_na_id, ''), least(greatest(coalesce(p_limiet, 1000), 1), 1000);
end $$;

create or replace function public.api_werkpakketten(p_project text default null, p_sinds timestamptz default null, p_na_id text default null,
                                                    p_limiet int default 1000, p_sleutel text default null)
returns table (id text, project_id text, code text, naam text, soort text, werksoort text, inspectiesoort text, status text,
               rondes jsonb, object_ids jsonb, verwijderd boolean, gewijzigd timestamptz, sync_tijd timestamptz)
language plpgsql volatile security definer set search_path = public
as $$
declare
  s public.api_sleutels := public.api_controleer(p_sleutel);
  ids text[] := array(select p.id from public.projecten p where (p_project is null or p.id = p_project) and public.api_project_toegestaan(s, p.id));
begin
  return query execute
    'select w.id, w.project_id, w.data ->> ''code'', w.data ->> ''naam'', w.data ->> ''soort'', w.data ->> ''werksoort'', w.data ->> ''inspectiesoort'',
            w.data ->> ''status'',
            (select coalesce(jsonb_agg(jsonb_build_object(''id'', r ->> ''id'', ''naam'', r ->> ''naam'', ''status'', r ->> ''status'',
                      ''start'', r ->> ''start'', ''eind'', r ->> ''eind'', ''werksoort'', r ->> ''werksoort'', ''inspectiesoort'', r ->> ''inspectiesoort'')), ''[]''::jsonb)
             from jsonb_array_elements(coalesce(w.data -> ''rondes'', ''[]''::jsonb)) r),
            coalesce(w.data -> ''objecten'', ''[]''::jsonb), w.verwijderd, w.gewijzigd, w.sync_tijd
     from public.werkpakketten w
     where w.project_id = any ($1) and (w.sync_tijd, w.id) > ($2, $3)
     order by w.sync_tijd, w.id
     limit $4'
    using ids, coalesce(p_sinds, '-infinity'::timestamptz), coalesce(p_na_id, ''), least(greatest(coalesce(p_limiet, 1000), 1), 1000);
end $$;

create or replace function public.api_werkzaamheden(p_project text default null, p_sinds timestamptz default null, p_na_id text default null,
                                                    p_limiet int default 1000, p_sleutel text default null)
returns table (id text, project_id text, object_id text, werkpakket_id text, ronde_id text, datum text, eind_datum text,
               soort text, omschrijving text, materiaal text, uitvoerder text, status text, uren numeric, beoordeling text,
               extra jsonb, foto_aantal int, verwijderd boolean, gewijzigd timestamptz, sync_tijd timestamptz)
language plpgsql volatile security definer set search_path = public
as $$
declare
  s public.api_sleutels := public.api_controleer(p_sleutel);
  ids text[] := array(select p.id from public.projecten p where (p_project is null or p.id = p_project) and public.api_project_toegestaan(s, p.id));
begin
  return query execute
    'select w.id, w.project_id, w.data ->> ''objectId'', nullif(w.data ->> ''werkpakketId'', ''''), nullif(w.data ->> ''rondeId'', ''''),
            w.data ->> ''datum'', nullif(w.data ->> ''eindDatum'', ''''), w.data ->> ''soort'', w.data ->> ''omschrijving'', w.data ->> ''materiaal'',
            w.data ->> ''uitvoerder'', w.data ->> ''status'',
            case when (w.data ->> ''uren'') ~ ''^[0-9]+([.,][0-9]+)?$'' then replace(w.data ->> ''uren'', '','', ''.'')::numeric end,
            coalesce(w.data -> ''beoordeling'' ->> ''status'', ''goedgekeurd''),
            coalesce(w.data -> ''extra'', ''{}''::jsonb), coalesce(jsonb_array_length(w.data -> ''fotoIds''), 0),
            w.verwijderd, w.gewijzigd, w.sync_tijd
     from public.werkzaamheden w
     where w.project_id = any ($1) and (w.sync_tijd, w.id) > ($2, $3)
       and (not $5 or w.verwijderd or public.api_geaccepteerd(w.data, false))
     order by w.sync_tijd, w.id
     limit $4'
    using ids, coalesce(p_sinds, '-infinity'::timestamptz), coalesce(p_na_id, ''), least(greatest(coalesce(p_limiet, 1000), 1), 1000),
          coalesce(s.alleen_goedgekeurd, false);
end $$;

create or replace function public.api_inspecties(p_project text default null, p_sinds timestamptz default null, p_na_id text default null,
                                                 p_limiet int default 1000, p_sleutel text default null)
returns table (id text, project_id text, object_id text, werkpakket_id text, ronde_id text, datum text, soort text,
               inspecteur text, status text, samenvatting text, gebreken jsonb, beoordeling text, extra jsonb, foto_aantal int,
               verwijderd boolean, gewijzigd timestamptz, sync_tijd timestamptz)
language plpgsql volatile security definer set search_path = public
as $$
declare
  s public.api_sleutels := public.api_controleer(p_sleutel);
  ids text[] := array(select p.id from public.projecten p where (p_project is null or p.id = p_project) and public.api_project_toegestaan(s, p.id));
begin
  return query execute
    'select i.id, i.project_id, i.data ->> ''objectId'', nullif(i.data ->> ''werkpakketId'', ''''), nullif(i.data ->> ''rondeId'', ''''),
            i.data ->> ''datum'', i.data ->> ''soort'', i.data ->> ''inspecteur'', i.data ->> ''status'', i.data ->> ''samenvatting'',
            (select coalesce(jsonb_agg(jsonb_build_object(''id'', g ->> ''id'', ''onderdeel'', g ->> ''bouwdeel'', ''gebrek'', g ->> ''gebrek'',
                      ''ernst'', g -> ''ernst'', ''omvang'', g -> ''omvang'', ''intensiteit'', g -> ''intensiteit'', ''maatregel'', g ->> ''maatregel'',
                      ''urgentie'', g ->> ''urgentie'', ''maatregel_status'', coalesce(g ->> ''maatregelStatus'', ''open''), ''opmerking'', g ->> ''opmerking'')), ''[]''::jsonb)
             from jsonb_array_elements(coalesce(i.data -> ''gebreken'', ''[]''::jsonb)) g),
            coalesce(i.data -> ''beoordeling'' ->> ''status'', ''goedgekeurd''),
            coalesce(i.data -> ''extra'', ''{}''::jsonb), coalesce(jsonb_array_length(i.data -> ''fotoIds''), 0),
            i.verwijderd, i.gewijzigd, i.sync_tijd
     from public.inspecties i
     where i.project_id = any ($1) and (i.sync_tijd, i.id) > ($2, $3)
       and (i.verwijderd or i.data ->> ''status'' = ''afgerond'')
       and (not $5 or i.verwijderd or public.api_geaccepteerd(i.data, true))
     order by i.sync_tijd, i.id
     limit $4'
    using ids, coalesce(p_sinds, '-infinity'::timestamptz), coalesce(p_na_id, ''), least(greatest(coalesce(p_limiet, 1000), 1), 1000),
          coalesce(s.alleen_goedgekeurd, false);
end $$;

create or replace function public.api_meldingen(p_project text default null, p_sinds timestamptz default null, p_na_id text default null,
                                                p_limiet int default 1000, p_sleutel text default null)
returns table (id text, project_id text, nummer text, object_id text, type text, melding text, urgentie text, referentie text,
               gemeld_op text, werkpakket_id text, vervallen boolean, verwijderd boolean, gewijzigd timestamptz, sync_tijd timestamptz)
language plpgsql volatile security definer set search_path = public
as $$
declare
  s public.api_sleutels := public.api_controleer(p_sleutel);
  ids text[] := array(select p.id from public.projecten p where (p_project is null or p.id = p_project) and public.api_project_toegestaan(s, p.id));
begin
  return query execute
    'select m.id, m.project_id, m.data ->> ''nummer'', m.data ->> ''objectId'', m.data ->> ''type'', m.data ->> ''melding'', m.data ->> ''urgentie'',
            m.data ->> ''referentie'', m.data ->> ''gemeldOp'', nullif(m.data ->> ''pakketId'', ''''), coalesce((m.data ->> ''vervallen'')::boolean, false),
            m.verwijderd, m.gewijzigd, m.sync_tijd
     from public.meldingen m
     where m.project_id = any ($1) and (m.sync_tijd, m.id) > ($2, $3)
     order by m.sync_tijd, m.id
     limit $4'
    using ids, coalesce(p_sinds, '-infinity'::timestamptz), coalesce(p_na_id, ''), least(greatest(coalesce(p_limiet, 1000), 1), 1000);
end $$;

-- Lichte variant voor koppelingen die alleen codes en namen nodig hebben (geen geometrie en kenmerken):
-- veel sneller bij lijnen en vlakken met veel punten.
create or replace function public.api_objectcodes(p_project text default null, p_sinds timestamptz default null, p_na_id text default null,
                                                  p_limiet int default 1000, p_sleutel text default null)
returns table (id text, project_id text, code text, naam text, type text, status text, verwijderd boolean, gewijzigd timestamptz, sync_tijd timestamptz)
language plpgsql volatile security definer set search_path = public
as $$
declare
  s public.api_sleutels := public.api_controleer(p_sleutel);
  ids text[] := array(select p.id from public.projecten p where (p_project is null or p.id = p_project) and public.api_project_toegestaan(s, p.id));
begin
  return query execute
    'select o.id, o.project_id, o.data ->> ''code'', o.data ->> ''naam'', o.data ->> ''type'', o.data ->> ''status'',
            o.verwijderd, o.gewijzigd, o.sync_tijd
     from public.objecten o
     where o.project_id = any ($1) and (o.sync_tijd, o.id) > ($2, $3)
     order by o.sync_tijd, o.id
     limit $4'
    using ids, coalesce(p_sinds, '-infinity'::timestamptz), coalesce(p_na_id, ''), least(greatest(coalesce(p_limiet, 1000), 1), 5000);
end $$;

-- 3. Rechten blijven als in 015/016: de gegevensfuncties voor anon (de API-sleutel beslist).
grant execute on function public.api_objecten(text, timestamptz, text, int, text) to anon, authenticated;
grant execute on function public.api_objectcodes(text, timestamptz, text, int, text) to anon, authenticated;
grant execute on function public.api_werkpakketten(text, timestamptz, text, int, text) to anon, authenticated;
grant execute on function public.api_werkzaamheden(text, timestamptz, text, int, text) to anon, authenticated;
grant execute on function public.api_inspecties(text, timestamptz, text, int, text) to anon, authenticated;
grant execute on function public.api_meldingen(text, timestamptz, text, int, text) to anon, authenticated;

notify pgrst, 'reload schema';
