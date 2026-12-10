-- =====================================================================
-- Update 021: alle gegevens van één taak (ronde × object) voor het taakrapport (PDF). Uitvoeren na 020: SQL Editor → Run.
-- Veilig meerdere keren uit te voeren.
--
-- api_taak(p_taak) geeft voor de sleutel uit api_taken ('werkpakket-id|ronde-id|object-id') één JSON-object met:
--   taak          de regel uit api_taken (status, datums, uitgevoerd door, beoordeling, overslaanreden …)
--   project       naam, code, opdrachtgever, rapportinstellingen en eigen formuliervelden
--   werkpakket    de pakketgegevens (zonder objectenlijst), ronde: de ronde zelf
--   object        de objectgegevens met geometrie (voor de locatie), laag: de naam van de laag
--   registraties  de registraties die de uitkomst bepalen (zelfde als registratie_ids in api_taken), op datum
--   overgeslagen  de overslaanmelding (als die er is)
-- Dezelfde rechten als de andere API-functies: sleutel van het bedrijf, toegestane projecten, en bij "alleen
-- goedgekeurd" geen niet-goedgekeurde registraties. De PDF zelf maakt de Edge Function taak-pdf.
-- =====================================================================

create or replace function public.api_taak(p_taak text, p_sleutel text default null)
returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  s public.api_sleutels := public.api_controleer(p_sleutel);
  pid text := split_part(coalesce(p_taak, ''), '|', 1);
  rid text := split_part(coalesce(p_taak, ''), '|', 2);
  oid text := split_part(coalesce(p_taak, ''), '|', 3);
  pk public.werkpakketten;
  t jsonb;
  na text;
  laatste text;
  r record;
  n int;
begin
  if pid = '' or rid = '' or oid = '' then
    raise exception 'Ongeldige taak: gebruik de sleutel uit api_taken (werkpakket|ronde|object).' using errcode = '22023';
  end if;
  select * into pk from public.werkpakketten w where w.id = pid and not w.verwijderd;
  if not found or not public.api_project_toegestaan(s, pk.project_id) then
    raise exception 'Taak niet gevonden.' using errcode = 'P0002';
  end if;
  -- De taakregel uit api_taken (dezelfde status en datums als in taken.csv). Begin vlak vóór het object.
  na := concat_ws('|', pid, rid, left(oid, length(oid) - 1));
  loop
    n := 0;
    for r in select * from public.api_taken(pk.project_id, pid, null, na, 200, p_sleutel) loop
      n := n + 1;
      laatste := r.sleutel;
      if r.sleutel = p_taak then t := to_jsonb(r); exit; end if;
      if (r.werkpakket_id, r.ronde_id, r.object_id) > (pid, rid, oid) then n := -1; exit; end if;
    end loop;
    exit when t is not null or n < 200;
    na := laatste;
  end loop;
  if t is null then
    raise exception 'Taak niet gevonden.' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'taak', t,
    'project', (select jsonb_build_object('id', p.id, 'naam', p.data ->> 'naam', 'code', p.data ->> 'code', 'opdrachtgever', p.data ->> 'opdrachtgever',
                  'rapporten', p.data -> 'rapporten', 'velden', p.data -> 'velden', 'urenTonen', p.data -> 'urenTonen', 'kostenTonen', p.data -> 'kostenTonen')
                from public.projecten p where p.id = pk.project_id),
    'werkpakket', jsonb_build_object('id', pk.id) || (pk.data - 'objecten' - 'rondes' - 'uitScope'),
    'ronde', coalesce((select x - 'objectIds' from jsonb_array_elements(case when jsonb_typeof(pk.data -> 'rondes') = 'array' then pk.data -> 'rondes' else '[]'::jsonb end) x
                       where coalesce(nullif(x ->> 'id', ''), 'standaard') = rid limit 1),
                      jsonb_build_object('id', rid, 'nummer', 1, 'naam', coalesce(pk.data ->> 'naam', 'Ronde 1'))),
    'object', (select jsonb_build_object('id', o.id) || o.data from public.objecten o where o.id = oid and o.project_id = pk.project_id),
    'laag', (select l.data ->> 'naam' from public.objecten o join public.lagen l on l.id = o.data ->> 'laagId' where o.id = oid and o.project_id = pk.project_id),
    'registraties', coalesce((
      select jsonb_agg(x.d order by x.d ->> 'datum', x.d ->> 'id')
      from (
        select jsonb_build_object('id', w.id, 'bron', 'werk') || w.data as d from public.werkzaamheden w
        where w.project_id = pk.project_id and not w.verwijderd and w.id in (select jsonb_array_elements_text(t -> 'registratie_ids'))
        union all
        select jsonb_build_object('id', i.id, 'bron', 'inspectie') || i.data from public.inspecties i
        where i.project_id = pk.project_id and not i.verwijderd and i.id in (select jsonb_array_elements_text(t -> 'registratie_ids'))
      ) x), '[]'::jsonb),
    'overgeslagen', (select o.data from public.overgeslagen o
                     where o.project_id = pk.project_id and not o.verwijderd and o.data ->> 'pakketId' = pid
                       and coalesce(nullif(o.data ->> 'rondeId', ''), 'standaard') = rid and o.data ->> 'objectId' = oid
                     order by o.sync_tijd desc limit 1)
  );
end $$;

revoke all on function public.api_taak(text, text) from public;
grant execute on function public.api_taak(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
