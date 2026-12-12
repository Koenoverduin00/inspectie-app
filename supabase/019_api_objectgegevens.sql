-- =====================================================================
-- Update 019: alle tekstgegevens van objecten via de API, zonder geometrie. Uitvoeren na 015 (en 016-018):
-- SQL Editor → Run. Veilig meerdere keren uit te voeren.
--
-- api_objectgegevens geeft per object de vaste velden (code, naam, type, status, laag, materiaal, bouwjaar, afmetingen,
-- beheerder, locatie, notities), de kenmerken uit het GIS-bestand (alle kolommen) en de overige gegevens. De geometrie
-- (lijnen en vlakken) gaat niet mee; daardoor blijft het snel, ook bij grote projecten. Tot 2000 per keer.
-- Werkt als de andere API-functies: optioneel één project, in delen (p_sinds + p_na_id).
-- =====================================================================

create index if not exists objecten_api_project_idx on public.objecten (project_id, sync_tijd, id);
create index if not exists objecten_api_blader_idx on public.objecten (sync_tijd, id);

create or replace function public.api_objectgegevens(p_project text default null, p_sinds timestamptz default null, p_na_id text default null,
                                                     p_limiet int default 1000, p_sleutel text default null)
returns table (id text, project_id text, code text, naam text, type text, status text, laag_id text, laag text,
               materiaal text, bouwjaar text, lengte text, breedte text, beheerder text, locatie text, notities text,
               kenmerken jsonb, overig jsonb, verwijderd boolean, gewijzigd timestamptz, sync_tijd timestamptz)
language plpgsql volatile security definer set search_path = public
as $$
declare
  s public.api_sleutels := public.api_controleer(p_sleutel);
  ids text[] := array(select p.id from public.projecten p where (p_project is null or p.id = p_project) and public.api_project_toegestaan(s, p.id));
begin
  -- Eerst de volgende regels kiezen (uit de index) en de geometrie er één keer afhalen; daarna alleen nog dat kleine
  -- deel lezen. Anders pakt de database bij elk veld het hele object (met geometrie) opnieuw uit.
  return query execute
    'with deel as materialized (
       select o.id, o.project_id, o.verwijderd, o.gewijzigd, o.sync_tijd, o.data - ''geometrie'' as d
       from public.objecten o
       where o.project_id = any ($1) and (o.sync_tijd, o.id) > ($2, $3)
       order by o.sync_tijd, o.id
       limit $4)
     select x.id, x.project_id, x.d ->> ''code'', x.d ->> ''naam'', x.d ->> ''type'', x.d ->> ''status'',
            nullif(x.d ->> ''laagId'', ''''), l.data ->> ''naam'',
            nullif(x.d ->> ''materiaal'', ''''), nullif(x.d ->> ''bouwjaar'', ''''), nullif(x.d ->> ''lengte'', ''''),
            nullif(x.d ->> ''breedte'', ''''), nullif(x.d ->> ''beheerder'', ''''), nullif(x.d ->> ''locatie'', ''''),
            nullif(x.d ->> ''notities'', ''''),
            coalesce(x.d -> ''kenmerken'', ''{}''::jsonb),
            x.d - array[''kenmerken'', ''id'', ''projectId'', ''code'', ''naam'', ''type'', ''status'', ''laagId'',
                        ''materiaal'', ''bouwjaar'', ''lengte'', ''breedte'', ''beheerder'', ''locatie'', ''notities'', ''gewijzigd''],
            x.verwijderd, x.gewijzigd, x.sync_tijd
     from deel x
     left join public.lagen l on l.id = x.d ->> ''laagId'' and l.project_id = x.project_id
     order by x.sync_tijd, x.id'
    using ids, coalesce(p_sinds, '-infinity'::timestamptz), coalesce(p_na_id, ''), least(greatest(coalesce(p_limiet, 1000), 1), 2000);
end $$;

-- api_objectcodes (update 017) op dezelfde manier sneller: het object één keer uitpakken in plaats van per veld.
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
    'with deel as materialized (
       select o.id, o.project_id, o.verwijderd, o.gewijzigd, o.sync_tijd,
              o.data - ''geometrie'' as d
       from public.objecten o
       where o.project_id = any ($1) and (o.sync_tijd, o.id) > ($2, $3)
       order by o.sync_tijd, o.id
       limit $4)
     select x.id, x.project_id, x.d ->> ''code'', x.d ->> ''naam'', x.d ->> ''type'', x.d ->> ''status'', x.verwijderd, x.gewijzigd, x.sync_tijd
     from deel x order by x.sync_tijd, x.id'
    using ids, coalesce(p_sinds, '-infinity'::timestamptz), coalesce(p_na_id, ''), least(greatest(coalesce(p_limiet, 1000), 1), 5000);
end $$;
grant execute on function public.api_objectcodes(text, timestamptz, text, int, text) to anon, authenticated;

revoke all on function public.api_objectgegevens(text, timestamptz, text, int, text) from public;
grant execute on function public.api_objectgegevens(text, timestamptz, text, int, text) to anon, authenticated;

notify pgrst, 'reload schema';
