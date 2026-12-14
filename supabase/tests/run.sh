#!/bin/bash
# Gebruik: start een lege PostgreSQL 16 op poort 54330 met socket in $PGTEST (zie supabase/tests/README.md) en voer dit script uit.
# Verse testdatabase: Supabase-nabootsing, alle updates, beginsituatie, update 013 (2x) en de beveiligingstest.
N=${PGTEST:-/var/tmp/pgtest}
P="psql -q -h $N -p 54330 -U postgres -v ON_ERROR_STOP=1"
$P -d postgres -c "drop database if exists test" -c "create database test" >/dev/null || exit 1
cd "$(dirname "$0")/.."
$P -d test -f tests/supabase-shim.sql >/dev/null || exit 1
for f in schema.sql 002_werkzaamheden.sql 003_projecten_gis_taken.sql 004_werkpakketten.sql 005_vrijgaven.sql 006_accountstatus.sql 007_opdrachtgever.sql 008_meldingen.sql 009_demo.sql 010_profiel.sql 011_snelle_sync.sql 012_snellere_toegang.sql; do $P -d test -f $f >/dev/null 2>&1 || { echo "FOUT in $f"; exit 1; }; done
$P -d test >/dev/null <<'SQL'
insert into public.teamleden (email) values ('eigenaar@platform.nl');
insert into auth.users (email) values ('eigenaar@platform.nl'), ('inspecteur@a.nl'), ('opdrachtgever@a.nl');
insert into public.projecten (id, data, gewijzigd) values
  ('pA', '{"naam":"Project A","leden":["inspecteur@a.nl","opdrachtgever@a.nl"],"ledenInfo":{"opdrachtgever@a.nl":{"rol":"opdrachtgever"}}}', now()),
  ('bibA', '{"naam":"Formulier X","soort":"bibliotheek"}', now());
insert into public.objecten (id, project_id, data, gewijzigd) values ('oA1', 'pA', '{"code":"A1"}', now());
insert into public.werkzaamheden (id, project_id, data, gewijzigd) values ('wA1', 'pA', '{"objectId":"oA1","beoordeling":{"status":"ingediend","ingediendDoor":"inspecteur@a.nl"}}', now());
insert into storage.objects (bucket_id, name) values ('fotos', 'pA/f1.jpg');
SQL
$P -d test -f 013_bedrijven.sql >/dev/null 2>&1 || { echo "FOUT in 013 (1e keer)"; exit 1; }
$P -d test -f 013_bedrijven.sql >/dev/null 2>&1 || { echo "FOUT in 013 (2e keer)"; exit 1; }
$P -d test -f tests/013_bedrijven_test.sql 2>&1 | grep -E "MISLUKT|ERROR|GESLAAGD|ok " | sed 's/psql:[^:]*:[0-9]*: //'
$P -d test -f 014_werkpunten.sql >/dev/null 2>&1 || { echo "FOUT in 014 (1e keer)"; exit 1; }
$P -d test -f 014_werkpunten.sql >/dev/null 2>&1 || { echo "FOUT in 014 (2e keer)"; exit 1; }
$P -d test -f tests/014_werkpunten_test.sql 2>&1 | grep -E "MISLUKT|ERROR|GESLAAGD|ok " | sed 's/psql:[^:]*:[0-9]*: //'
$P -d test -f 015_api.sql >/dev/null 2>&1 || { echo "FOUT in 015 (1e keer)"; exit 1; }
$P -d test -f 015_api.sql >/dev/null 2>&1 || { echo "FOUT in 015 (2e keer)"; exit 1; }
$P -d test -f tests/015_api_test.sql 2>&1 | grep -E "MISLUKT|ERROR|GESLAAGD|ok " | sed 's/psql:[^:]*:[0-9]*: //'
# Update 017 (snellere API): moet herhaalbaar zijn; de API-tests op 017 draaien in de tweede ronde.
$P -d test -f 017_api_sneller.sql >/dev/null 2>&1 || { echo "FOUT in 017 (1e keer)"; exit 1; }
$P -d test -f 017_api_sneller.sql >/dev/null 2>&1 || { echo "FOUT in 017 (2e keer)"; exit 1; }
for n in 1 2; do $P -d test -f 018_api_overgeslagen.sql >/dev/null 2>&1 || { echo "FOUT in 018 (${n}e keer)"; exit 1; }; done
for n in 1 2; do $P -d test -f 019_api_objectgegevens.sql >/dev/null 2>&1 || { echo "FOUT in 019 (${n}e keer)"; exit 1; }; done
for n in 1 2; do $P -d test -f 020_api_taken.sql >/dev/null 2>&1 || { echo "FOUT in 020 (${n}e keer)"; exit 1; }; done
for n in 1 2; do $P -d test -f 021_api_taak.sql >/dev/null 2>&1 || { echo "FOUT in 021 (${n}e keer)"; exit 1; }; done
for n in 1 2; do $P -d test -f 022_areaalverschillen.sql >/dev/null 2>&1 || { echo "FOUT in 022 (${n}e keer)"; exit 1; }; done
$P -d test -f tests/022_areaalverschillen_test.sql 2>&1 | grep -E "MISLUKT|ERROR|GESLAAGD|ok " | sed 's/psql:[^:]*:[0-9]*: //'

# Tweede ronde: verse database met alle updates én 016 (na het nabootsen van de Supabase-standaard: functies voor anon),
# daarna alle beveiligingstests: ingelogde gebruikers en de API moeten precies zo blijven werken.
$P -d postgres -c "drop database if exists test" -c "create database test" >/dev/null || exit 1
$P -d test -f tests/supabase-shim.sql >/dev/null || exit 1
for f in schema.sql 002_werkzaamheden.sql 003_projecten_gis_taken.sql 004_werkpakketten.sql 005_vrijgaven.sql 006_accountstatus.sql 007_opdrachtgever.sql 008_meldingen.sql 009_demo.sql 010_profiel.sql 011_snelle_sync.sql 012_snellere_toegang.sql; do $P -d test -f $f >/dev/null 2>&1 || { echo "FOUT in $f"; exit 1; }; done
$P -d test >/dev/null <<'SQL'
insert into public.teamleden (email) values ('eigenaar@platform.nl');
insert into auth.users (email) values ('eigenaar@platform.nl'), ('inspecteur@a.nl'), ('opdrachtgever@a.nl');
insert into public.projecten (id, data, gewijzigd) values
  ('pA', '{"naam":"Project A","leden":["inspecteur@a.nl","opdrachtgever@a.nl"],"ledenInfo":{"opdrachtgever@a.nl":{"rol":"opdrachtgever"}}}', now()),
  ('bibA', '{"naam":"Formulier X","soort":"bibliotheek"}', now());
insert into public.objecten (id, project_id, data, gewijzigd) values ('oA1', 'pA', '{"code":"A1"}', now());
insert into public.werkzaamheden (id, project_id, data, gewijzigd) values ('wA1', 'pA', '{"objectId":"oA1","beoordeling":{"status":"ingediend","ingediendDoor":"inspecteur@a.nl"}}', now());
insert into storage.objects (bucket_id, name) values ('fotos', 'pA/f1.jpg');
SQL
for f in 013_bedrijven.sql 014_werkpunten.sql 015_api.sql; do $P -d test -f $f >/dev/null 2>&1 || { echo "FOUT in $f"; exit 1; }; done
$P -d test -c "grant execute on all functions in schema public to anon, authenticated" >/dev/null || exit 1
$P -d test -f veiligheidscontrole.sql | grep -q "LET OP" || { echo "FOUT: controle ziet de open functies niet"; exit 1; }
$P -d test -f 016_veiligheid.sql >/dev/null 2>&1 || { echo "FOUT in 016 (1e keer)"; exit 1; }
$P -d test -f 016_veiligheid.sql >/dev/null 2>&1 || { echo "FOUT in 016 (2e keer)"; exit 1; }
for n in 1 2; do $P -d test -f 017_api_sneller.sql >/dev/null 2>&1 || { echo "FOUT in 017 na 016 (${n}e keer)"; exit 1; }; done
for n in 1 2; do $P -d test -f 018_api_overgeslagen.sql >/dev/null 2>&1 || { echo "FOUT in 018 na 016 (${n}e keer)"; exit 1; }; done
for n in 1 2; do $P -d test -f 019_api_objectgegevens.sql >/dev/null 2>&1 || { echo "FOUT in 019 na 016 (${n}e keer)"; exit 1; }; done
for n in 1 2; do $P -d test -f 020_api_taken.sql >/dev/null 2>&1 || { echo "FOUT in 020 na 016 (${n}e keer)"; exit 1; }; done
for n in 1 2; do $P -d test -f 021_api_taak.sql >/dev/null 2>&1 || { echo "FOUT in 021 na 016 (${n}e keer)"; exit 1; }; done
for n in 1 2; do $P -d test -f 022_areaalverschillen.sql >/dev/null 2>&1 || { echo "FOUT in 022 na 016 (${n}e keer)"; exit 1; }; done
if $P -d test -f veiligheidscontrole.sql | grep "LET OP"; then echo "VEILIGHEIDSCONTROLE MISLUKT"; else echo " VEILIGHEIDSCONTROLE 016: ALLES OK"; fi
for t in 013_bedrijven 014_werkpunten 015_api 017_api 018_api 019_api 020_api 021_api 022_areaalverschillen; do $P -d test -f tests/${t}_test.sql 2>&1 | grep -E "MISLUKT|ERROR|GESLAAGD" | sed "s/^/ met 016-021:/;s/psql:[^:]*:[0-9]*: //"; done
