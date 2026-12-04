-- =====================================================================
-- Update 015: API voor andere systemen (onderhoudsgegevens ophalen, alleen lezen).
-- Uitvoeren na 013 en 014 (SQL Editor → Run). Het script kan veilig meerdere keren worden uitgevoerd.
--
-- Hoe het werkt
--   * Een beheerder maakt in de app (Instellingen → API) een API-sleutel voor een ander systeem, eventueel beperkt
--     tot bepaalde projecten en tot goedgekeurd werk. De sleutel wordt één keer getoond; de database bewaart alleen
--     een vingerafdruk (SHA-256), zodat een uitgelekte database geen bruikbare sleutels bevat.
--   * Het andere systeem roept de functies api_* aan via de REST-laag van Supabase:
--       POST https://<project>.supabase.co/rest/v1/rpc/api_werkzaamheden
--       headers: apikey: <anon key van het Supabase-project>   x-api-key: <de API-sleutel>
--       body:    {"p_project": "…", "p_limiet": 500}           (alle parameters zijn optioneel)
--   * Alleen lezen. Elke sleutel ziet alleen de projecten van het eigen bedrijf (en, als ingesteld, alleen de gekozen
--     projecten en alleen goedgekeurd werk). Intrekken werkt direct.
--   * Ophalen in delen: de antwoorden zijn gesorteerd op (sync_tijd, id). Geef de sync_tijd en het id van de laatste
--     regel mee als p_sinds en p_na_id om het volgende deel (of later: alleen wat sindsdien is gewijzigd) op te halen.
--     Verwijderde regels komen ook mee (verwijderd = true), zodat een ander systeem ze ook kan verwijderen.
-- =====================================================================

-- 1. Sleutels. Geen policies: alleen bereikbaar via de functies hieronder.
create table if not exists public.api_sleutels (
  id                 uuid primary key default gen_random_uuid(),
  bedrijf_id         text not null,
  naam               text not null,
  sleutel_hash       text not null unique,          -- sha256 van de sleutel (hex)
  voorvoegsel        text not null,                 -- eerste tekens, om de sleutel te herkennen in de lijst
  projecten          text[],                        -- null = alle projecten van het bedrijf
  alleen_goedgekeurd boolean not null default false,
  aangemaakt         timestamptz not null default now(),
  aangemaakt_door    text,
  laatst_gebruikt    timestamptz,
  aanroepen          bigint not null default 0,
  ingetrokken        timestamptz
);
alter table public.api_sleutels enable row level security;
revoke all on public.api_sleutels from anon, authenticated;

-- 2. Beheer van sleutels (ingelogde beheerder van het bedrijf, of platformbeheerder).
create or replace function public.api_mag_beheren(p_bedrijf text)
returns boolean language sql stable security definer set search_path = public
as $$
  select public.is_platformbeheerder()
      or (public.is_bedrijfsbeheerder() and p_bedrijf is not null and p_bedrijf = public.mijn_bedrijf())
$$;

create or replace function public.api_sleutel_maken(p_naam text, p_projecten text[] default null,
                                                     p_alleen_goedgekeurd boolean default false, p_bedrijf text default null)
returns jsonb language plpgsql volatile security definer set search_path = public
as $$
declare
  b text := coalesce(p_bedrijf, public.mijn_bedrijf());
  sleutel text := 'bob_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  nieuw public.api_sleutels;
begin
  if b is null or not public.api_mag_beheren(b) then
    raise exception 'Alleen een beheerder van het bedrijf kan API-sleutels maken.' using errcode = '42501';
  end if;
  if coalesce(trim(p_naam), '') = '' then raise exception 'Geef de sleutel een naam (bijv. het systeem dat hem gebruikt).'; end if;
  if p_projecten is not null and exists (
    select 1 from unnest(p_projecten) x
    where not exists (select 1 from public.projecten p where p.id = x and p.bedrijf_id = b and not p.verwijderd)
  ) then
    raise exception 'Een of meer projecten horen niet bij dit bedrijf.' using errcode = '42501';
  end if;
  insert into public.api_sleutels (bedrijf_id, naam, sleutel_hash, voorvoegsel, projecten, alleen_goedgekeurd, aangemaakt_door)
  values (b, trim(p_naam), encode(sha256(convert_to(sleutel, 'UTF8')), 'hex'), left(sleutel, 12),
          case when cardinality(p_projecten) > 0 then p_projecten end, coalesce(p_alleen_goedgekeurd, false), public.mijn_email())
  returning * into nieuw;
  -- De sleutel zelf alleen nu: daarna is hij nergens meer op te vragen.
  return jsonb_build_object('id', nieuw.id, 'naam', nieuw.naam, 'sleutel', sleutel, 'voorvoegsel', nieuw.voorvoegsel,
                            'projecten', nieuw.projecten, 'alleen_goedgekeurd', nieuw.alleen_goedgekeurd, 'aangemaakt', nieuw.aangemaakt);
end $$;

create or replace function public.api_sleutels_lijst(p_bedrijf text default null)
returns jsonb language plpgsql stable security definer set search_path = public
as $$
declare b text := coalesce(p_bedrijf, public.mijn_bedrijf());
begin
  if b is null or not public.api_mag_beheren(b) then
    raise exception 'Alleen een beheerder van het bedrijf kan API-sleutels zien.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', id, 'naam', naam, 'voorvoegsel', voorvoegsel, 'projecten', projecten, 'alleen_goedgekeurd', alleen_goedgekeurd,
      'aangemaakt', aangemaakt, 'aangemaakt_door', aangemaakt_door, 'laatst_gebruikt', laatst_gebruikt,
      'aanroepen', aanroepen, 'ingetrokken', ingetrokken) order by aangemaakt desc)
    from public.api_sleutels where bedrijf_id = b), '[]'::jsonb);
end $$;

create or replace function public.api_sleutel_intrekken(p_id uuid)
returns boolean language plpgsql volatile security definer set search_path = public
as $$
declare b text;
begin
  select bedrijf_id into b from public.api_sleutels where id = p_id;
  if b is null or not public.api_mag_beheren(b) then
    raise exception 'Sleutel niet gevonden of geen recht om hem in te trekken.' using errcode = '42501';
  end if;
  update public.api_sleutels set ingetrokken = coalesce(ingetrokken, now()) where id = p_id;
  return true;
end $$;

-- 3. De sleutel uit het verzoek controleren (kop x-api-key, of p_sleutel voor systemen die geen koppen kunnen zetten).
create or replace function public.api_controleer(p_sleutel text default null)
returns public.api_sleutels language plpgsql volatile security definer set search_path = public
as $$
declare
  ruw text := coalesce(nullif(p_sleutel, ''), nullif(current_setting('request.headers', true), '')::json ->> 'x-api-key');
  s public.api_sleutels;
begin
  if coalesce(ruw, '') = '' then
    raise exception 'API-sleutel ontbreekt: zet hem in de kop x-api-key.' using errcode = '28000';
  end if;
  select * into s from public.api_sleutels
  where sleutel_hash = encode(sha256(convert_to(ruw, 'UTF8')), 'hex') and ingetrokken is null;
  if not found then
    raise exception 'API-sleutel ongeldig of ingetrokken.' using errcode = '28000';
  end if;
  -- Gebruik bijhouden (lukt niet bij een alleen-lezen GET-verzoek; dan gewoon overslaan).
  begin
    update public.api_sleutels set laatst_gebruikt = now(), aanroepen = aanroepen + 1 where id = s.id;
  exception when read_only_sql_transaction then null;
  end;
  return s;
end $$;

-- Mag deze sleutel dit project zien?
create or replace function public.api_project_toegestaan(s public.api_sleutels, pid text)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.projecten p
                 where p.id = pid and p.bedrijf_id = s.bedrijf_id and not p.verwijderd
                   and coalesce(p.data ->> 'soort', '') <> 'bibliotheek'
                   and (s.projecten is null or pid = any (s.projecten)))
$$;

-- Goedgekeurd werk (zelfde regel als voor de opdrachtgever, update 007/012).
create or replace function public.api_geaccepteerd(d jsonb, is_inspectie boolean)
returns boolean language sql immutable
as $$ select coalesce(d -> 'beoordeling' ->> 'status', 'goedgekeurd') = 'goedgekeurd' and (not is_inspectie or d ->> 'status' = 'afgerond') $$;

-- 4. De gegevens. Elke functie: optioneel één project, ophalen in delen (p_sinds + p_na_id), hoogstens 1000 per keer.
create or replace function public.api_projecten(p_sleutel text default null)
returns table (id text, naam text, opdrachtgever text, status text, omschrijving text, gewijzigd timestamptz)
language plpgsql volatile security definer set search_path = public
as $$
declare s public.api_sleutels := public.api_controleer(p_sleutel);
begin
  return query
    select p.id, p.data ->> 'naam', p.data ->> 'opdrachtgever', coalesce(p.data ->> 'status', 'actief'), p.data ->> 'omschrijving', p.gewijzigd
    from public.projecten p
    where public.api_project_toegestaan(s, p.id)
    order by p.data ->> 'naam';
end $$;

create or replace function public.api_objecten(p_project text default null, p_sinds timestamptz default null, p_na_id text default null,
                                               p_limiet int default 1000, p_sleutel text default null)
returns table (id text, project_id text, code text, naam text, type text, status text, laag_id text,
               geometrie jsonb, kenmerken jsonb, verwijderd boolean, gewijzigd timestamptz, sync_tijd timestamptz)
language plpgsql volatile security definer set search_path = public
as $$
declare s public.api_sleutels := public.api_controleer(p_sleutel);
begin
  return query
    select o.id, o.project_id, o.data ->> 'code', o.data ->> 'naam', o.data ->> 'type', o.data ->> 'status', o.data ->> 'laagId',
           o.data -> 'geometrie', o.data -> 'kenmerken', o.verwijderd, o.gewijzigd, o.sync_tijd
    from public.objecten o
    where (p_project is null or o.project_id = p_project) and public.api_project_toegestaan(s, o.project_id)
      and (p_sinds is null or (o.sync_tijd, o.id) > (p_sinds, coalesce(p_na_id, '')))
    order by o.sync_tijd, o.id
    limit least(greatest(coalesce(p_limiet, 1000), 1), 1000);
end $$;

create or replace function public.api_werkpakketten(p_project text default null, p_sinds timestamptz default null, p_na_id text default null,
                                                    p_limiet int default 1000, p_sleutel text default null)
returns table (id text, project_id text, code text, naam text, soort text, werksoort text, inspectiesoort text, status text,
               rondes jsonb, object_ids jsonb, verwijderd boolean, gewijzigd timestamptz, sync_tijd timestamptz)
language plpgsql volatile security definer set search_path = public
as $$
declare s public.api_sleutels := public.api_controleer(p_sleutel);
begin
  return query
    select w.id, w.project_id, w.data ->> 'code', w.data ->> 'naam', w.data ->> 'soort', w.data ->> 'werksoort', w.data ->> 'inspectiesoort',
           w.data ->> 'status',
           (select coalesce(jsonb_agg(jsonb_build_object('id', r ->> 'id', 'naam', r ->> 'naam', 'status', r ->> 'status',
                     'start', r ->> 'start', 'eind', r ->> 'eind', 'werksoort', r ->> 'werksoort', 'inspectiesoort', r ->> 'inspectiesoort')), '[]'::jsonb)
            from jsonb_array_elements(coalesce(w.data -> 'rondes', '[]'::jsonb)) r),
           coalesce(w.data -> 'objecten', '[]'::jsonb), w.verwijderd, w.gewijzigd, w.sync_tijd
    from public.werkpakketten w
    where (p_project is null or w.project_id = p_project) and public.api_project_toegestaan(s, w.project_id)
      and (p_sinds is null or (w.sync_tijd, w.id) > (p_sinds, coalesce(p_na_id, '')))
    order by w.sync_tijd, w.id
    limit least(greatest(coalesce(p_limiet, 1000), 1), 1000);
end $$;

create or replace function public.api_werkzaamheden(p_project text default null, p_sinds timestamptz default null, p_na_id text default null,
                                                    p_limiet int default 1000, p_sleutel text default null)
returns table (id text, project_id text, object_id text, werkpakket_id text, ronde_id text, datum text, eind_datum text,
               soort text, omschrijving text, materiaal text, uitvoerder text, status text, uren numeric, beoordeling text,
               extra jsonb, foto_aantal int, verwijderd boolean, gewijzigd timestamptz, sync_tijd timestamptz)
language plpgsql volatile security definer set search_path = public
as $$
declare s public.api_sleutels := public.api_controleer(p_sleutel);
begin
  return query
    select w.id, w.project_id, w.data ->> 'objectId', nullif(w.data ->> 'werkpakketId', ''), nullif(w.data ->> 'rondeId', ''),
           w.data ->> 'datum', nullif(w.data ->> 'eindDatum', ''), w.data ->> 'soort', w.data ->> 'omschrijving', w.data ->> 'materiaal',
           w.data ->> 'uitvoerder', w.data ->> 'status',
           case when (w.data ->> 'uren') ~ '^[0-9]+([.,][0-9]+)?$' then replace(w.data ->> 'uren', ',', '.')::numeric end,
           coalesce(w.data -> 'beoordeling' ->> 'status', 'goedgekeurd'),
           coalesce(w.data -> 'extra', '{}'::jsonb), coalesce(jsonb_array_length(w.data -> 'fotoIds'), 0),
           w.verwijderd, w.gewijzigd, w.sync_tijd
    from public.werkzaamheden w
    where (p_project is null or w.project_id = p_project) and public.api_project_toegestaan(s, w.project_id)
      and (not s.alleen_goedgekeurd or w.verwijderd or public.api_geaccepteerd(w.data, false))
      and (p_sinds is null or (w.sync_tijd, w.id) > (p_sinds, coalesce(p_na_id, '')))
    order by w.sync_tijd, w.id
    limit least(greatest(coalesce(p_limiet, 1000), 1), 1000);
end $$;

create or replace function public.api_inspecties(p_project text default null, p_sinds timestamptz default null, p_na_id text default null,
                                                 p_limiet int default 1000, p_sleutel text default null)
returns table (id text, project_id text, object_id text, werkpakket_id text, ronde_id text, datum text, soort text,
               inspecteur text, status text, samenvatting text, gebreken jsonb, beoordeling text, extra jsonb, foto_aantal int,
               verwijderd boolean, gewijzigd timestamptz, sync_tijd timestamptz)
language plpgsql volatile security definer set search_path = public
as $$
declare s public.api_sleutels := public.api_controleer(p_sleutel);
begin
  return query
    select i.id, i.project_id, i.data ->> 'objectId', nullif(i.data ->> 'werkpakketId', ''), nullif(i.data ->> 'rondeId', ''),
           i.data ->> 'datum', i.data ->> 'soort', i.data ->> 'inspecteur', i.data ->> 'status', i.data ->> 'samenvatting',
           (select coalesce(jsonb_agg(jsonb_build_object('id', g ->> 'id', 'onderdeel', g ->> 'bouwdeel', 'gebrek', g ->> 'gebrek',
                     'ernst', g -> 'ernst', 'omvang', g -> 'omvang', 'intensiteit', g -> 'intensiteit', 'maatregel', g ->> 'maatregel',
                     'urgentie', g ->> 'urgentie', 'maatregel_status', coalesce(g ->> 'maatregelStatus', 'open'), 'opmerking', g ->> 'opmerking')), '[]'::jsonb)
            from jsonb_array_elements(coalesce(i.data -> 'gebreken', '[]'::jsonb)) g),
           coalesce(i.data -> 'beoordeling' ->> 'status', 'goedgekeurd'),
           coalesce(i.data -> 'extra', '{}'::jsonb), coalesce(jsonb_array_length(i.data -> 'fotoIds'), 0),
           i.verwijderd, i.gewijzigd, i.sync_tijd
    from public.inspecties i
    where (p_project is null or i.project_id = p_project) and public.api_project_toegestaan(s, i.project_id)
      and (i.verwijderd or i.data ->> 'status' = 'afgerond')   -- concepten (nog bezig) niet
      and (not s.alleen_goedgekeurd or i.verwijderd or public.api_geaccepteerd(i.data, true))
      and (p_sinds is null or (i.sync_tijd, i.id) > (p_sinds, coalesce(p_na_id, '')))
    order by i.sync_tijd, i.id
    limit least(greatest(coalesce(p_limiet, 1000), 1), 1000);
end $$;

create or replace function public.api_meldingen(p_project text default null, p_sinds timestamptz default null, p_na_id text default null,
                                                p_limiet int default 1000, p_sleutel text default null)
returns table (id text, project_id text, nummer text, object_id text, type text, melding text, urgentie text, referentie text,
               gemeld_op text, werkpakket_id text, vervallen boolean, verwijderd boolean, gewijzigd timestamptz, sync_tijd timestamptz)
language plpgsql volatile security definer set search_path = public
as $$
declare s public.api_sleutels := public.api_controleer(p_sleutel);
begin
  return query
    select m.id, m.project_id, m.data ->> 'nummer', m.data ->> 'objectId', m.data ->> 'type', m.data ->> 'melding', m.data ->> 'urgentie',
           m.data ->> 'referentie', m.data ->> 'gemeldOp', nullif(m.data ->> 'pakketId', ''), coalesce((m.data ->> 'vervallen')::boolean, false),
           m.verwijderd, m.gewijzigd, m.sync_tijd
    from public.meldingen m
    where (p_project is null or m.project_id = p_project) and public.api_project_toegestaan(s, m.project_id)
      and (p_sinds is null or (m.sync_tijd, m.id) > (p_sinds, coalesce(p_na_id, '')))
    order by m.sync_tijd, m.id
    limit least(greatest(coalesce(p_limiet, 1000), 1), 1000);
end $$;

-- 5. Rechten: de gegevensfuncties zijn voor iedereen met de anon key aan te roepen (de API-sleutel beslist);
--    het beheer alleen voor ingelogde gebruikers (de functie controleert of je beheerder bent).
revoke all on function public.api_controleer(text) from public, anon, authenticated;
revoke all on function public.api_project_toegestaan(public.api_sleutels, text) from public, anon, authenticated;
revoke all on function public.api_mag_beheren(text) from public, anon, authenticated;
revoke all on function public.api_sleutel_maken(text, text[], boolean, text) from public, anon;
revoke all on function public.api_sleutels_lijst(text) from public, anon;
revoke all on function public.api_sleutel_intrekken(uuid) from public, anon;
grant execute on function public.api_sleutel_maken(text, text[], boolean, text) to authenticated;
grant execute on function public.api_sleutels_lijst(text) to authenticated;
grant execute on function public.api_sleutel_intrekken(uuid) to authenticated;
grant execute on function public.api_projecten(text) to anon, authenticated;
grant execute on function public.api_objecten(text, timestamptz, text, int, text) to anon, authenticated;
grant execute on function public.api_werkpakketten(text, timestamptz, text, int, text) to anon, authenticated;
grant execute on function public.api_werkzaamheden(text, timestamptz, text, int, text) to anon, authenticated;
grant execute on function public.api_inspecties(text, timestamptz, text, int, text) to anon, authenticated;
grant execute on function public.api_meldingen(text, timestamptz, text, int, text) to anon, authenticated;
