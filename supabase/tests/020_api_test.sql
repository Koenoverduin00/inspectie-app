-- Test update 020 (api_taken): draait na 015_api_test.sql in de ronde met 016 t/m 020.
-- De status per ronde × object is daarnaast met willekeurige gegevens vergeleken met de app (zie README in deze map).
\set ON_ERROR_STOP 1
reset role;
insert into public.objecten (id, project_id, data, gewijzigd) values
  ('tO1', 'pA', '{"code":"T-01","naam":"Sloot 1","type":"Watergang","geometrie":{"type":"Point","coordinates":[5,52]}}', now()),
  ('tO2', 'pA', '{"code":"T-02","naam":"Sloot 2","type":"Watergang"}', now()),
  ('tO3', 'pA', '{"code":"T-03","naam":"Sloot 3","type":"Watergang"}', now())
on conflict do nothing;
insert into public.werkpakketten (id, project_id, data, gewijzigd) values
  ('tWP', 'pA', '{"code":"WP-T1","naam":"Maaien 2026","omschrijving":"Beide oevers","referentie":"PO-4711","soort":"werk","planning":"gepland",
    "objecten":["tO1","tO2","tO3"],
    "rondes":[{"id":"tR1","nummer":1,"naam":"Maaironde 1","soort":"werk","werksoort":"Maaien","status":"afgerond","start":"2026-05-01","eind":"2026-05-31",
               "afronding":{"op":"2026-06-01T08:00:00Z","door":"planner@a.nl"}},
              {"id":"tR2","nummer":2,"naam":"Schouw","soort":"inspectie","inspectiesoort":"Schouw","status":"gepland","start":"2026-09-01","eind":"2026-09-30","referentie":"SCH-9"}]}', now())
on conflict do nothing;
insert into public.werkzaamheden (id, project_id, data, gewijzigd) values
  ('tW1', 'pA', '{"werkpakketId":"tWP","rondeId":"tR1","objectId":"tO1","datum":"2026-05-03","eindDatum":"2026-05-05","uitvoerder":"Ploeg Noord","uren":"6,5",
    "aangemaakt":"2026-05-05T16:00:00Z","beoordeling":{"status":"goedgekeurd","door":"toezicht@a.nl","op":"2026-05-06T09:00:00Z","ingediendOp":"2026-05-05T16:10:00Z"}}', now()),
  ('tW2a', 'pA', '{"werkpakketId":"tWP","rondeId":"tR1","objectId":"tO2","datum":"2026-05-10","uitvoerder":"Ploeg Land","uren":"2","gereed":false}', now()),
  ('tW2b', 'pA', '{"werkpakketId":"tWP","rondeId":"tR1","objectId":"tO2","datum":"2026-05-12","uitvoerder":"Ploeg Water","uren":"3","gereed":false,
    "beoordeling":{"status":"ingediend","ingediendOp":"2026-05-12T15:00:00Z"}}', now())
on conflict do nothing;
insert into public.overgeslagen (id, project_id, data, gewijzigd) values
  ('tWP:tR1:tO3', 'pA', '{"pakketId":"tWP","rondeId":"tR1","objectId":"tO3","reden":"Verkeerde onderhoudsactiviteit","juisteActiviteit":"Baggeren","toelichting":"Vol slib","door":"Ploeg Noord","op":"2026-05-04","gewijzigd":"2026-05-04T11:00:00Z"}', now())
on conflict do nothing;
set role authenticated; select set_config('request.jwt.claims', '{"email":"beheer@a.nl"}', false);
select set_config('t.k6', public.api_sleutel_maken('Taken A') ->> 'sleutel', false);
select set_config('t.k7', public.api_sleutel_maken('Taken A goedgekeurd', null, true) ->> 'sleutel', false);
select set_config('request.jwt.claims', '{"email":"beheer@b.nl"}', false);
select set_config('t.kB', public.api_sleutel_maken('Taken B') ->> 'sleutel', false);
set role anon; select set_config('request.jwt.claims', '', false);

select public.t_kop('');
select public.t_is('zonder sleutel geweigerd', public.t_fout($$select * from public.api_taken()$$), 'API-sleutel ontbreekt: zet hem in de kop x-api-key.');
select public.t_kop(current_setting('t.k6'));
select public.t_is('6 regels: 2 rondes × 3 objecten', (select count(*) from public.api_taken(p_werkpakket => 'tWP'))::text, '6');
select public.t_is('status per object in ronde 1',
  (select string_agg(object_code || '=' || status, ',' order by object_code) from public.api_taken(p_werkpakket => 'tWP') where ronde_id = 'tR1'),
  'T-01=uitgevoerd,T-02=deels,T-03=overgeslagen');
select public.t_is('ronde 2 nog open', (select string_agg(distinct status, ',') from public.api_taken(p_werkpakket => 'tWP') where ronde_id = 'tR2'), 'open');
select public.t_is('pakket- en rondegegevens',
  (select concat_ws('|', werkpakket_code, werkpakket_naam, werkpakket_omschrijving, planningswijze, ronde_nummer, ronde_naam, ronde_status, ronde_start, ronde_eind, ronde_afgerond_op, ronde_afgerond_door, soort, soort_werk)
   from public.api_taken(p_werkpakket => 'tWP') where sleutel = 'tWP|tR1|tO1'),
  'WP-T1|Maaien 2026|Beide oevers|gepland|1|Maaironde 1|afgerond|2026-05-01|2026-05-31|2026-06-01T08:00:00Z|planner@a.nl|werk|Maaien');
select public.t_is('referentie: van de ronde, anders van het pakket',
  (select string_agg(distinct ronde_id || '=' || referentie, ',') from public.api_taken(p_werkpakket => 'tWP')), 'tR1=PO-4711,tR2=SCH-9');
select public.t_is('uitgevoerd: datums, door, beoordeling, uren',
  (select concat_ws('|', object_code, object_naam, datum_ingediend, datum_start, datum_eind, uitgevoerd_door, beoordeling, beoordeeld_door, beoordeeld_op, uren, aantal_registraties)
   from public.api_taken(p_werkpakket => 'tWP') where sleutel = 'tWP|tR1|tO1'),
  'T-01|Sloot 1|2026-05-05T16:10:00Z|2026-05-03|2026-05-05|Ploeg Noord|goedgekeurd|toezicht@a.nl|2026-05-06T09:00:00Z|6.5|1');
select public.t_is('start = datum, eind = handmatige einddatum',
  (select datum_start || '..' || datum_eind from public.api_taken(p_werkpakket => 'tWP') where sleutel = 'tWP|tR1|tO1'), '2026-05-03..2026-05-05');
select public.t_is('deels: beide delen, beide ploegen, uren opgeteld, laatste beoordeling',
  (select concat_ws('|', datum_start, datum_eind, uitgevoerd_door, uren, aantal_registraties, array_to_string(registratie_ids, ','), beoordeling, datum_ingediend)
   from public.api_taken(p_werkpakket => 'tWP') where sleutel = 'tWP|tR1|tO2'),
  '2026-05-10|2026-05-12|Ploeg Land, Ploeg Water|5|2|tW2a,tW2b|ingediend|2026-05-12T15:00:00Z');
select public.t_is('overgeslagen: reden, juiste activiteit, door, datum',
  (select concat_ws('|', status_tekst, reden_overgeslagen, juiste_activiteit, toelichting_overgeslagen, uitgevoerd_door, datum_start, datum_ingediend)
   from public.api_taken(p_werkpakket => 'tWP') where sleutel = 'tWP|tR1|tO3'),
  'Overgeslagen|Verkeerde onderhoudsactiviteit|Baggeren|Vol slib|Ploeg Noord|2026-05-04|2026-05-04T11:00:00Z');
-- In delen: p_na = sleutel van de laatste regel
select public.t_is('in delen van 4: eerst 4, dan 2',
  (select count(*) from public.api_taken(p_werkpakket => 'tWP', p_limiet => 4))::text || '+' ||
  (select count(*) from public.api_taken(p_werkpakket => 'tWP', p_limiet => 4,
     p_na => (select max(sleutel) from public.api_taken(p_werkpakket => 'tWP', p_limiet => 4))))::text, '4+2');
-- Alleen gewijzigd: na een nieuwe registratie komt alleen die regel mee
select set_config('t.nu', (select max(laatst_gewijzigd)::text from public.api_taken(p_werkpakket => 'tWP')), false);
reset role;
insert into public.werkzaamheden (id, project_id, data, gewijzigd) values ('tW2c', 'pA', '{"werkpakketId":"tWP","rondeId":"tR1","objectId":"tO2","datum":"2026-05-14","uitvoerder":"Ploeg Water"}', now());
set role anon;
select public.t_is('p_sinds: alleen de gewijzigde regel, nu uitgevoerd',
  (select string_agg(sleutel || '=' || status, ',') from public.api_taken(p_werkpakket => 'tWP', p_sinds => current_setting('t.nu')::timestamptz)), 'tWP|tR1|tO2=uitgevoerd');
-- Sleutel "alleen goedgekeurd": niet-goedgekeurde registraties tellen niet
select public.t_kop(current_setting('t.k7'));
select public.t_is('alleen goedgekeurd: ingediende delen niet zichtbaar',
  (select array_to_string(registratie_ids, ',') from public.api_taken(p_werkpakket => 'tWP') where sleutel = 'tWP|tR1|tO2'), 'tW2a,tW2c');
select public.t_kop(current_setting('t.kB'));
select public.t_is('sleutel B ziet geen taken van A', (select count(*) from public.api_taken() where project_id = 'pA')::text, '0');
select public.t_is('sleutel B: pakket van A opvragen geeft niets', (select count(*) from public.api_taken(p_werkpakket => 'tWP'))::text, '0');
reset role;
select 'ALLE CONTROLES 020 GESLAAGD';
