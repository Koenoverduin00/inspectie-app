-- Beveiligingstest update 022: areaalverschillen volgen de toegang tot het project (draait na 014_werkpunten_test.sql).
\set ON_ERROR_STOP 1
reset role;
insert into public.areaalverschillen (id, project_id, data, gewijzigd) values ('avB', 'pB', '{"status":"open"}', now()) on conflict do nothing;
insert into public.areaalverschillen (id, project_id, data, gewijzigd) values ('avA', 'pA', '{"status":"open"}', now()) on conflict do nothing;
set role authenticated;
select set_config('request.jwt.claims', '{"email":"beheer@b.nl"}', false);
select public.t_is('beheerder B ziet alleen areaalverschillen van bedrijf B', public.t_ids('areaalverschillen'), 'avB');
select public.t_is('beheerder B kan areaalverschil B bijwerken', public.t_fout($$update public.areaalverschillen set data = '{"status":"gedaan"}' where id = 'avB'$$), 'GEEN FOUT');
select public.t_is('beheerder B kan geen areaalverschil in project A maken', (public.t_fout($$insert into public.areaalverschillen (id, project_id, data, gewijzigd) values ('avX', 'pA', '{}', now())$$) <> 'GEEN FOUT')::text, 'true');
select set_config('request.jwt.claims', '{"email":"beheer@a.nl"}', false);
select public.t_is('beheerder A ziet areaalverschil B niet', (public.t_ids('areaalverschillen') not like '%avB%')::text, 'true');
select set_config('request.jwt.claims', '{"email":"vreemde@x.nl"}', false);
select public.t_is('buitenstaander ziet niets', public.t_ids('areaalverschillen'), '');
select set_config('request.jwt.claims', '{"email":"eigenaar@platform.nl"}', false);
select public.t_is('platformbeheerder ziet alles', public.t_ids('areaalverschillen'), 'avA,avB');
select public.t_is('laatste_wijziging werkt', (public.laatste_wijziging() is not null)::text, 'true');
reset role;
select 'ALLE CONTROLES 022 GESLAAGD';
