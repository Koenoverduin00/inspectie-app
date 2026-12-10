-- Test update 018 (api_overgeslagen): draait na 015_api_test.sql in de ronde met 016, 017 en 018.
\set ON_ERROR_STOP 1
reset role;
insert into public.overgeslagen (id, project_id, data, gewijzigd, verwijderd) values
  ('wp1:r1:oA1', 'pA', '{"pakketId":"wp1","rondeId":"r1","objectId":"oA1","reden":"Verkeerde onderhoudsactiviteit","juisteActiviteit":"Baggeren","toelichting":"Sloot vol slib","door":"inspecteur@a.nl","op":"2026-11-20"}', now(), false),
  ('wp1:r2:oA1', 'pA', '{"pakketId":"wp1","rondeId":"r2","objectId":"oA1","reden":"Niet bereikbaar"}', now(), true),
  ('wpB:oB1', 'pB', '{"pakketId":"wpB","objectId":"oB1","reden":"Niet nodig"}', now(), false)
on conflict do nothing;
set role authenticated; select set_config('request.jwt.claims', '{"email":"beheer@a.nl"}', false);
select set_config('t.k4', public.api_sleutel_maken('Overgeslagen A') ->> 'sleutel', false);
set role anon; select set_config('request.jwt.claims', '', false);

select public.t_kop('');
select public.t_is('zonder sleutel geweigerd', public.t_fout($$select * from public.api_overgeslagen()$$), 'API-sleutel ontbreekt: zet hem in de kop x-api-key.');
select public.t_kop(current_setting('t.k4'));
select public.t_is('sleutel A: alleen overgeslagen van A (ook teruggedraaid)', (select string_agg(id, ',' order by id) from public.api_overgeslagen()), 'wp1:r1:oA1,wp1:r2:oA1');
select public.t_is('reden en juiste activiteit', (select reden || ' → ' || juiste_activiteit from public.api_overgeslagen() where id = 'wp1:r1:oA1'), 'Verkeerde onderhoudsactiviteit → Baggeren');
select public.t_is('ronde, object en datum', (select werkpakket_id || '|' || ronde_id || '|' || object_id || '|' || datum from public.api_overgeslagen() where id = 'wp1:r1:oA1'), 'wp1|r1|oA1|2026-11-20');
select public.t_is('teruggedraaid komt mee als verwijderd', (select verwijderd::text from public.api_overgeslagen() where id = 'wp1:r2:oA1'), 'true');
select public.t_is('project van B geeft niets', (select count(*) from public.api_overgeslagen(p_project => 'pB'))::text, '0');
select public.t_is('limiet 1 geeft 1 regel', (select count(*) from public.api_overgeslagen(p_limiet => 1))::text, '1');
reset role;
select 'ALLE CONTROLES 018 GESLAAGD';
