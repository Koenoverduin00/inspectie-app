-- Beveiligingstest update 015 (API): draait na 013_bedrijven_test.sql en 014_werkpunten_test.sql.
-- Bedrijf A (bedrijf-1) heeft project pA, bedrijf B (bedrijf-2) project pB.
\set ON_ERROR_STOP 1
reset role;
insert into public.werkzaamheden (id, project_id, data, gewijzigd) values
  ('wA2', 'pA', '{"objectId":"oA1","datum":"2026-11-20","soort":"Maaien","omschrijving":"Gemaaid","uren":"2,5","beoordeling":{"status":"goedgekeurd"}}', now()),
  ('wB1', 'pB', '{"objectId":"oB1","omschrijving":"Van bedrijf B"}', now()) on conflict do nothing;
insert into public.inspecties (id, project_id, data, gewijzigd) values
  ('iA1', 'pA', '{"objectId":"oA1","status":"afgerond","soort":"Schouw","gebreken":[{"id":"g1","gebrek":"Scheur","ernst":2,"maatregel":"Herstellen","urgentie":"1jaar"}]}', now()),
  ('iA2', 'pA', '{"objectId":"oA1","status":"concept"}', now()) on conflict do nothing;
insert into public.meldingen (id, project_id, data, gewijzigd) values ('mA1', 'pA', '{"nummer":"A-S26-0001","type":"Storing","melding":"Lamp kapot"}', now()) on conflict do nothing;
create or replace function public.t_kop(sleutel text) returns void language sql as
$$ select set_config('request.headers', json_build_object('x-api-key', sleutel)::text, false) $$;
grant execute on function public.t_kop(text) to anon, authenticated;

-- ===== Beheer van sleutels =====
set role authenticated; select set_config('request.jwt.claims', '{"email":"beheer@a.nl"}', false);
select set_config('t.k1json', public.api_sleutel_maken('ERP van de opdrachtgever')::text, false);
select set_config('t.k1', current_setting('t.k1json')::jsonb ->> 'sleutel', false);
select set_config('t.k1id', current_setting('t.k1json')::jsonb ->> 'id', false);
select set_config('t.k2', public.api_sleutel_maken('Alleen goedgekeurd', null, true) ->> 'sleutel', false);
select public.t_is('sleutel heeft het voorvoegsel bob_ en 68 tekens', (current_setting('t.k1') like 'bob\_%' and length(current_setting('t.k1')) = 68)::text, 'true');
select public.t_is('beheerder A ziet zijn 2 sleutels', jsonb_array_length(public.api_sleutels_lijst())::text, '2');
select public.t_is('de lijst bevat de sleutel zelf niet', (public.api_sleutels_lijst()::text not like '%' || current_setting('t.k1') || '%')::text, 'true');
select public.t_is('beheerder A kan geen sleutel voor project van B maken', (public.t_fout($$select public.api_sleutel_maken('x', array['pB'])$$) <> 'GEEN FOUT')::text, 'true');
select public.t_is('sleutel zonder naam geweigerd', (public.t_fout($$select public.api_sleutel_maken('  ')$$) <> 'GEEN FOUT')::text, 'true');
select set_config('request.jwt.claims', '{"email":"beheer@b.nl"}', false);
select public.t_is('beheerder B ziet de sleutels van A niet', jsonb_array_length(public.api_sleutels_lijst())::text, '0');
select public.t_is('beheerder B kan sleutel van A niet intrekken',
  (public.t_fout(format('select public.api_sleutel_intrekken(%L)', current_setting('t.k1id'))) <> 'GEEN FOUT')::text, 'true');
select set_config('t.kB', public.api_sleutel_maken('Systeem B') ->> 'sleutel', false);
select set_config('request.jwt.claims', '{"email":"inspecteur@b.nl"}', false);
select public.t_is('gewoon lid kan geen sleutel maken', (public.t_fout($$select public.api_sleutel_maken('x')$$) <> 'GEEN FOUT')::text, 'true');
reset role;
select public.t_is('alleen de vingerafdruk is bewaard', (select count(*) from public.api_sleutels where sleutel_hash = current_setting('t.k1'))::text, '0');

-- ===== Ophalen als ander systeem (anon key + x-api-key) =====
set role anon; select set_config('request.jwt.claims', '', false);
select public.t_is('zonder sleutel geweigerd', public.t_fout($$select * from public.api_projecten()$$), 'API-sleutel ontbreekt: zet hem in de kop x-api-key.');
select public.t_kop('bob_verzonnen');
select public.t_is('verkeerde sleutel geweigerd', public.t_fout($$select * from public.api_projecten()$$), 'API-sleutel ongeldig of ingetrokken.');
select public.t_is('anon kan de sleuteltabel niet lezen', (public.t_fout($$select * from public.api_sleutels$$) <> 'GEEN FOUT')::text, 'true');
select public.t_is('anon kan geen sleutel maken', (public.t_fout($$select public.api_sleutel_maken('x')$$) <> 'GEEN FOUT')::text, 'true');
select public.t_is('anon kan de tabellen zelf niet lezen', (public.t_fout($$select count(*) from public.werkzaamheden$$) <> 'GEEN FOUT')::text, 'true');

select public.t_kop(current_setting('t.k1'));
select public.t_is('sleutel A: alleen project A', (select string_agg(id, ',') from public.api_projecten()), 'pA');
select public.t_is('sleutel A: objecten van A', (select string_agg(id, ',' order by id) from public.api_objecten()), 'oA1');
select public.t_is('sleutel A: werkzaamheden van A (ook ingediend)', (select string_agg(id, ',' order by id) from public.api_werkzaamheden()), 'wA1,wA2');
select public.t_is('uren als getal', (select uren::text from public.api_werkzaamheden() where id = 'wA2'), '2.5');
select public.t_is('project van B opvragen geeft niets', (select count(*) from public.api_werkzaamheden(p_project => 'pB'))::text, '0');
select public.t_is('inspecties: alleen afgerond', (select string_agg(id, ',') from public.api_inspecties()), 'iA1');
select public.t_is('inspectie: gebreken mee', (select gebreken -> 0 ->> 'gebrek' from public.api_inspecties() where id = 'iA1'), 'Scheur');
select public.t_is('meldingen met nummer', (select nummer from public.api_meldingen()), 'A-S26-0001');
-- In delen ophalen
select public.t_is('limiet 1 geeft 1 regel', (select count(*) from public.api_werkzaamheden(p_limiet => 1))::text, '1');
select set_config('t.eerste', (select id || '|' || sync_tijd from public.api_werkzaamheden(p_limiet => 1)), false);
select public.t_is('volgende deel geeft de andere regel',
  (select string_agg(id, ',') from public.api_werkzaamheden(p_sinds => split_part(current_setting('t.eerste'), '|', 2)::timestamptz, p_na_id => split_part(current_setting('t.eerste'), '|', 1))),
  (select string_agg(id, ',') from public.api_werkzaamheden() where id <> split_part(current_setting('t.eerste'), '|', 1)));

select public.t_kop(current_setting('t.k2'));
select public.t_is('sleutel "alleen goedgekeurd": ingediend werk niet', (select string_agg(id, ',' order by id) from public.api_werkzaamheden()), 'wA2');

select public.t_kop(current_setting('t.kB'));
select public.t_is('sleutel B: alleen werk van B', (select string_agg(id, ',' order by id) from public.api_werkzaamheden()), 'wB1');

select public.t_kop('');
select public.t_is('sleutel als parameter werkt ook', (select string_agg(id, ',') from public.api_projecten(p_sleutel => current_setting('t.k1'))), 'pA');

-- Gebruik wordt bijgehouden; intrekken werkt direct
reset role;
select public.t_is('aanroepen geteld', ((select aanroepen from public.api_sleutels where naam = 'ERP van de opdrachtgever') >= 9)::text, 'true');
set role authenticated; select set_config('request.jwt.claims', '{"email":"beheer@a.nl"}', false);
select public.api_sleutel_intrekken(current_setting('t.k1id')::uuid);
set role anon; select set_config('request.jwt.claims', '', false);
select public.t_kop(current_setting('t.k1'));
select public.t_is('ingetrokken sleutel geweigerd', public.t_fout($$select * from public.api_projecten()$$), 'API-sleutel ongeldig of ingetrokken.');
reset role;
select 'ALLE CONTROLES 015 GESLAAGD';
