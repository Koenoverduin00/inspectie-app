-- =====================================================================
-- Update 016: veiligheid. Uitvoeren na 015 (SQL Editor → Run). Veilig meerdere keren uit te voeren.
--
-- Supabase geeft nieuwe functies standaard ook aan niet-ingelogde bezoekers (rol anon). Functies met verhoogde
-- rechten (security definer) horen alleen voor ingelogde gebruikers te zijn; alleen de API-functies uit update 015
-- blijven open (daar beslist de API-sleutel). De functies controleren zelf al wie je bent, dit is een extra slot.
-- Ook voor functies die later worden toegevoegd: standaard niet meer voor anon.
-- Controleren: supabase/veiligheidscontrole.sql (alles "OK").
-- =====================================================================
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and p.proname not in ('api_projecten', 'api_objecten', 'api_objectcodes', 'api_objectgegevens', 'api_overgeslagen', 'api_taak', 'api_taken', 'api_werkpakketten', 'api_werkzaamheden', 'api_inspecties', 'api_meldingen')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    -- Interne hulpfuncties van de API blijven ook voor ingelogden dicht (update 015).
    if f.proname not in ('api_controleer', 'api_project_toegestaan', 'api_mag_beheren') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

-- Nieuwe functies in public: niet meer automatisch voor anon of iedereen.
alter default privileges in schema public revoke execute on functions from public, anon;

notify pgrst, 'reload schema';
