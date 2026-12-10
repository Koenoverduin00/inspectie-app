-- Test update 021 (api_taak): draait na 020_api_test.sql in de ronde met 016 t/m 021 (gebruikt de gegevens van die test).
\set ON_ERROR_STOP 1
reset role;
insert into public.lagen (id, project_id, data, gewijzigd) values ('tL1', 'pA', '{"naam":"Watergangen"}', now()) on conflict do nothing;
update public.objecten set data = data || '{"laagId":"tL1"}' where id = 'tO1';
-- Groot pakket: 300 objecten vóór het gevraagde object 'h' (test het zoeken in delen)
insert into public.objecten (id, project_id, data, gewijzigd)
  select 'g' || lpad(n::text, 3, '0'), 'pA', jsonb_build_object('code', 'G-' || n), now() from generate_series(0, 299) n
  union all select 'h', 'pA', '{"code":"H-1"}', now()
on conflict do nothing;
insert into public.werkpakketten (id, project_id, data, gewijzigd) values
  ('tWPG', 'pA', jsonb_build_object('code', 'WP-G', 'naam', 'Groot', 'soort', 'werk',
     'objecten', (select jsonb_agg('g' || lpad(n::text, 3, '0')) from generate_series(0, 299) n) || '["h"]'::jsonb), now())
on conflict do nothing;
insert into public.werkzaamheden (id, project_id, data, gewijzigd) values
  ('tWH', 'pA', '{"werkpakketId":"tWPG","objectId":"h","datum":"2026-07-01","uitvoerder":"Ploeg Zuid","fotoIds":["f-h1"]}', now())
on conflict do nothing;
update public.projecten set data = data || '{"code":"PA","opdrachtgever":"Waterschap","rapporten":{"algemeen":{"organisatie":"Aannemer A"}}}' where id = 'pA';
set role authenticated; select set_config('request.jwt.claims', '{"email":"beheer@a.nl"}', false);
select set_config('t.k8', public.api_sleutel_maken('Taak A') ->> 'sleutel', false);
select set_config('t.k9', public.api_sleutel_maken('Taak A goedgekeurd', null, true) ->> 'sleutel', false);
select set_config('request.jwt.claims', '{"email":"beheer@b.nl"}', false);
select set_config('t.kB2', public.api_sleutel_maken('Taak B') ->> 'sleutel', false);
set role anon; select set_config('request.jwt.claims', '', false);

select public.t_kop('');
select public.t_is('zonder sleutel geweigerd', public.t_fout($$select public.api_taak('tWP|tR1|tO1')$$), 'API-sleutel ontbreekt: zet hem in de kop x-api-key.');
select public.t_kop(current_setting('t.k8'));
select public.t_is('ongeldige sleutel van de taak', public.t_fout($$select public.api_taak('tWP')$$), 'Ongeldige taak: gebruik de sleutel uit api_taken (werkpakket|ronde|object).');
select public.t_is('onbekende taak', public.t_fout($$select public.api_taak('tWP|tR1|bestaatniet')$$), 'Taak niet gevonden.');
select public.t_is('onbekend werkpakket', public.t_fout($$select public.api_taak('xx|tR1|tO1')$$), 'Taak niet gevonden.');
select public.t_is('taakregel zoals api_taken',
  (select concat_ws('|', t -> 'taak' ->> 'sleutel', t -> 'taak' ->> 'status', t -> 'taak' ->> 'uitgevoerd_door', t -> 'taak' ->> 'referentie')
   from public.api_taak('tWP|tR1|tO1') t), 'tWP|tR1|tO1|uitgevoerd|Ploeg Noord|PO-4711');
select public.t_is('project, pakket, ronde, object en laag',
  (select concat_ws('|', t -> 'project' ->> 'naam', t -> 'project' ->> 'code', t -> 'project' -> 'rapporten' -> 'algemeen' ->> 'organisatie',
     t -> 'werkpakket' ->> 'code', t -> 'werkpakket' ? 'objecten', t -> 'ronde' ->> 'naam', t -> 'object' ->> 'code',
     t -> 'object' -> 'geometrie' ->> 'type', t ->> 'laag')
   from public.api_taak('tWP|tR1|tO1') t), 'Project A|PA|Aannemer A|WP-T1|f|Maaironde 1|T-01|Point|Watergangen');
select public.t_is('registraties: alle delen op datum, met bron',
  (select string_agg((x ->> 'id') || ':' || (x ->> 'bron'), ',') from public.api_taak('tWP|tR1|tO2') t, jsonb_array_elements(t -> 'registraties') x),
  'tW2a:werk,tW2b:werk,tW2c:werk');
select public.t_is('overgeslagen: reden mee, geen registraties',
  (select concat_ws('|', t -> 'taak' ->> 'status', t -> 'overgeslagen' ->> 'reden', jsonb_array_length(t -> 'registraties'))
   from public.api_taak('tWP|tR1|tO3') t), 'overgeslagen|Verkeerde onderhoudsactiviteit|0');
select public.t_is('open taak in de inspectieronde',
  (select concat_ws('|', t -> 'taak' ->> 'status', t -> 'ronde' ->> 'naam', jsonb_array_length(t -> 'registraties')) from public.api_taak('tWP|tR2|tO1') t), 'open|Schouw|0');
select public.t_is('groot pakket: object na 300 andere gevonden (impliciete ronde)',
  (select concat_ws('|', t -> 'taak' ->> 'status', t -> 'object' ->> 'code', t -> 'registraties' -> 0 -> 'fotoIds' ->> 0) from public.api_taak('tWPG|standaard|h') t),
  'uitgevoerd|H-1|f-h1');
select public.t_is('groot pakket: eerste object', (select t -> 'object' ->> 'code' from public.api_taak('tWPG|standaard|g000') t), 'G-0');
select public.t_kop(current_setting('t.k9'));
select public.t_is('alleen goedgekeurd: ingediend deel niet in het rapport',
  (select string_agg(x ->> 'id', ',') from public.api_taak('tWP|tR1|tO2') t, jsonb_array_elements(t -> 'registraties') x), 'tW2a,tW2c');
select public.t_kop(current_setting('t.kB2'));
select public.t_is('sleutel B: taak van A niet te zien', public.t_fout($$select public.api_taak('tWP|tR1|tO1')$$), 'Taak niet gevonden.');
reset role;
select 'ALLE CONTROLES 021 GESLAAGD';
