-- =====================================================================
-- Update 018: overgeslagen objecten via de API. Uitvoeren na 015 (en 016, 017): SQL Editor → Run.
-- Veilig meerdere keren uit te voeren.
--
-- api_overgeslagen geeft per werkpakket en ronde de objecten die niet zijn uitgevoerd, met reden
-- (bijv. "Niet bereikbaar", "Verkeerde onderhoudsactiviteit" met de activiteit die wél nodig is), toelichting,
-- wie en wanneer. Zelfde werking als de andere API-functies: optioneel één project, in delen (p_sinds + p_na_id).
-- Is het overslaan later teruggedraaid, dan komt de regel mee met verwijderd = true.
-- =====================================================================

create index if not exists overgeslagen_api_project_idx on public.overgeslagen (project_id, sync_tijd, id);
create index if not exists overgeslagen_api_blader_idx on public.overgeslagen (sync_tijd, id);

create or replace function public.api_overgeslagen(p_project text default null, p_sinds timestamptz default null, p_na_id text default null,
                                                   p_limiet int default 1000, p_sleutel text default null)
returns table (id text, project_id text, werkpakket_id text, ronde_id text, object_id text, reden text, juiste_activiteit text,
               toelichting text, groep text, door text, datum text, verwijderd boolean, gewijzigd timestamptz, sync_tijd timestamptz)
language plpgsql volatile security definer set search_path = public
as $$
declare
  s public.api_sleutels := public.api_controleer(p_sleutel);
  ids text[] := array(select p.id from public.projecten p where (p_project is null or p.id = p_project) and public.api_project_toegestaan(s, p.id));
begin
  return query execute
    'select o.id, o.project_id, nullif(o.data ->> ''pakketId'', ''''), nullif(o.data ->> ''rondeId'', ''''), o.data ->> ''objectId'',
            o.data ->> ''reden'', nullif(o.data ->> ''juisteActiviteit'', ''''), nullif(o.data ->> ''toelichting'', ''''),
            nullif(o.data ->> ''groep'', ''''), o.data ->> ''door'', o.data ->> ''op'', o.verwijderd, o.gewijzigd, o.sync_tijd
     from public.overgeslagen o
     where o.project_id = any ($1) and (o.sync_tijd, o.id) > ($2, $3)
     order by o.sync_tijd, o.id
     limit $4'
    using ids, coalesce(p_sinds, '-infinity'::timestamptz), coalesce(p_na_id, ''), least(greatest(coalesce(p_limiet, 1000), 1), 1000);
end $$;

revoke all on function public.api_overgeslagen(text, timestamptz, text, int, text) from public;
grant execute on function public.api_overgeslagen(text, timestamptz, text, int, text) to anon, authenticated;

notify pgrst, 'reload schema';
