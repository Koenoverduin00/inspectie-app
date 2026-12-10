-- Test update 017 (snellere API, api_objectcodes): draait na 015_api_test.sql in de ronde met 016 en 017.
\set ON_ERROR_STOP 1
reset role;
insert into public.objecten (id, project_id, data, gewijzigd)
select 'oA' || (n + 1), 'pA', jsonb_build_object('code', 'A' || (n + 1), 'naam', 'Object ' || (n + 1), 'type', 'Duiker',
  'geometrie', jsonb_build_object('type', 'Point', 'coordinates', jsonb_build_array(5.1, 52.1))), now()
from generate_series(1, 4) n on conflict do nothing;
set role authenticated; select set_config('request.jwt.claims', '{"email":"beheer@a.nl"}', false);
select set_config('t.k3', public.api_sleutel_maken('Codes A') ->> 'sleutel', false);
select set_config('request.jwt.claims', '{"email":"beheer@b.nl"}', false);
select set_config('t.kB', public.api_sleutel_maken('Codes B') ->> 'sleutel', false);
set role anon; select set_config('request.jwt.claims', '', false);

select public.t_kop('');
select public.t_is('objectcodes zonder sleutel geweigerd', public.t_fout($$select * from public.api_objectcodes()$$), 'API-sleutel ontbreekt: zet hem in de kop x-api-key.');
select public.t_kop(current_setting('t.k3'));
select public.t_is('objectcodes: dezelfde objecten als api_objecten',
  (select string_agg(id || ':' || coalesce(code, ''), ',' order by id) from public.api_objectcodes()),
  (select string_agg(id || ':' || coalesce(code, ''), ',' order by id) from public.api_objecten()));
select public.t_is('objectcodes: alleen van A', (select count(*) from public.api_objectcodes() where project_id <> 'pA')::text, '0');
select public.t_is('objectcodes: project van B geeft niets', (select count(*) from public.api_objectcodes(p_project => 'pB'))::text, '0');
select public.t_is('objecten: project van B geeft niets', (select count(*) from public.api_objecten(p_project => 'pB'))::text, '0');
select public.t_is('objecten: één project', (select count(*) from public.api_objecten(p_project => 'pA'))::text, '5');
-- Doorbladeren in delen van 2: alle 5, elk één keer, in volgorde
do $$
declare t timestamptz; i text; n int := 0; deel int; r record; alle text := '';
begin
  loop
    deel := 0;
    for r in select * from public.api_objecten(p_project => 'pA', p_sinds => t, p_na_id => i, p_limiet => 2) loop
      deel := deel + 1; n := n + 1; t := r.sync_tijd; i := r.id; alle := alle || r.id || ',';
    end loop;
    exit when deel < 2;
  end loop;
  perform public.t_is('doorbladeren per 2 geeft alle 5 objecten precies één keer', n::text, '5');
  perform public.t_is('geen dubbele', (select count(distinct x)::text from unnest(string_to_array(trim(trailing ',' from alle), ',')) x), '5');
end $$;
select public.t_is('objectcodes: tot 5000 per keer', (select count(*) from public.api_objectcodes(p_limiet => 9999))::text, '5');
select public.t_kop(current_setting('t.kB'));
select public.t_is('sleutel B ziet geen objecten van A', (select count(*) from public.api_objectcodes() where project_id = 'pA')::text, '0');
reset role;
select 'ALLE CONTROLES 017 GESLAAGD';
