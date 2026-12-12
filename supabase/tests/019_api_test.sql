-- Test update 019 (api_objectgegevens): draait na 015_api_test.sql in de ronde met 016 t/m 019.
\set ON_ERROR_STOP 1
reset role;
insert into public.lagen (id, project_id, data, gewijzigd) values ('lA1', 'pA', '{"naam":"Duikers 2026"}', now()) on conflict do nothing;
insert into public.objecten (id, project_id, data, gewijzigd) values
  ('oG1', 'pA', '{"code":"DU-01","naam":"Duiker Kerkweg","type":"Duiker","status":"In gebruik","laagId":"lA1","materiaal":"Beton","bouwjaar":1985,
    "kenmerken":{"DIAMETER":"800","EIGENAAR":"Waterschap"},"stowaKering":"primair",
    "geometrie":{"type":"LineString","coordinates":[[5.1,52.1],[5.2,52.2]]}}', now())
on conflict do nothing;
set role authenticated; select set_config('request.jwt.claims', '{"email":"beheer@a.nl"}', false);
select set_config('t.k5', public.api_sleutel_maken('Objectgegevens A') ->> 'sleutel', false);
select set_config('request.jwt.claims', '{"email":"beheer@b.nl"}', false);
select set_config('t.kB', public.api_sleutel_maken('Objectgegevens B') ->> 'sleutel', false);
set role anon; select set_config('request.jwt.claims', '', false);

select public.t_kop('');
select public.t_is('zonder sleutel geweigerd', public.t_fout($$select * from public.api_objectgegevens()$$), 'API-sleutel ontbreekt: zet hem in de kop x-api-key.');
select public.t_kop(current_setting('t.k5'));
select public.t_is('vaste velden en laagnaam', (select concat_ws('|', code, naam, type, status, laag, materiaal, bouwjaar) from public.api_objectgegevens() where id = 'oG1'),
  'DU-01|Duiker Kerkweg|Duiker|In gebruik|Duikers 2026|Beton|1985');
select public.t_is('kenmerken uit het GIS-bestand', (select kenmerken ->> 'DIAMETER' || '|' || (kenmerken ->> 'EIGENAAR') from public.api_objectgegevens() where id = 'oG1'), '800|Waterschap');
select public.t_is('overige gegevens mee', (select overig ->> 'stowaKering' from public.api_objectgegevens() where id = 'oG1'), 'primair');
select public.t_is('geen geometrie', (select (overig ? 'geometrie')::text from public.api_objectgegevens() where id = 'oG1'), 'false');
select public.t_is('zelfde objecten als api_objecten', (select string_agg(id, ',' order by id) from public.api_objectgegevens()), (select string_agg(id, ',' order by id) from public.api_objecten()));
select public.t_is('project van B geeft niets', (select count(*) from public.api_objectgegevens(p_project => 'pB'))::text, '0');
select public.t_kop(current_setting('t.kB'));
select public.t_is('sleutel B ziet geen objecten van A', (select count(*) from public.api_objectgegevens() where project_id = 'pA')::text, '0');
reset role;
select 'ALLE CONTROLES 019 GESLAAGD';
