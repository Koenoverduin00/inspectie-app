"""Zet de gegenereerde gegevens in de testdatabase en vergelijk api_taken met de verwachte status van de app."""
import json
import os
import subprocess
import sys

PSQL = ["psql", "-q", "-h", os.environ.get("PGTEST", "/var/tmp/pgtest"), "-p", "54330", "-U", "postgres", "-d", "test", "-v", "ON_ERROR_STOP=1", "-tA"]


def sql(tekst):
    r = subprocess.run(PSQL, input=tekst, capture_output=True, text=True)
    if r.returncode:
        sys.exit(r.stderr)
    return r.stdout


def lit(x):
    return "'" + str(x).replace("'", "''") + "'"


data = json.load(open(sys.argv[1]))
regels = ["reset role;", "delete from public.werkzaamheden where project_id like 'kx%';", "delete from public.inspecties where project_id like 'kx%';",
          "delete from public.overgeslagen where project_id like 'kx%';", "delete from public.werkpakketten where project_id like 'kx%';",
          "delete from public.objecten where project_id like 'kx%';", "delete from public.projecten where id like 'kx%';"]
for r in data["rijen"]:
    d = lit(json.dumps(r["data"]))
    if r["tabel"] == "projecten":
        regels.append(f"insert into public.projecten (id, data, gewijzigd, bedrijf_id) values ({lit(r['id'])}, {d}, now(), (select bedrijf_id from public.projecten where id = 'pA'));")
    else:
        regels.append(f"insert into public.{r['tabel']} (id, project_id, data, gewijzigd, verwijderd) values ({lit(r['id'])}, {lit(r['project_id'])}, {d}, now(), {str(r['verwijderd']).lower()});")
sql("\n".join(regels))
sleutel = sql("""set role authenticated; select set_config('request.jwt.claims', '{"email":"beheer@a.nl"}', false);
select public.api_sleutel_maken('kruis') ->> 'sleutel';""").strip().splitlines()[-1]

kreeg, na, delen = {}, None, 0
while True:
    deel = sql(f"""set role anon; select sleutel || chr(9) || status from public.api_taken(p_limiet => 37, p_na => {lit(na) if na else 'null'}, p_sleutel => {lit(sleutel)})
                   where project_id like 'kx%';""").strip().splitlines()
    alle = sql(f"""set role anon; select count(*) from public.api_taken(p_limiet => 37, p_na => {lit(na) if na else 'null'}, p_sleutel => {lit(sleutel)});""").strip()
    delen += 1
    for regel in deel:
        k, st = regel.split("\t")
        if k in kreeg:
            sys.exit(f"DUBBEL: {k}")
        kreeg[k] = st
    laatste = sql(f"""set role anon; select sleutel from public.api_taken(p_limiet => 37, p_na => {lit(na) if na else 'null'}, p_sleutel => {lit(sleutel)}) order by sleutel desc limit 1;""").strip()
    if int(alle) < 37:
        break
    na = laatste

verwacht = data["verwacht"]
fout = [(k, verwacht.get(k), kreeg.get(k)) for k in sorted(set(verwacht) | set(kreeg)) if verwacht.get(k) != kreeg.get(k)]
telling = {}
for v in verwacht.values():
    telling[v] = telling.get(v, 0) + 1
print(f"{len(verwacht)} verwacht, {len(kreeg)} gekregen in {delen} delen; statussen: {telling}")
for k, v, g in fout[:15]:
    print(f"  VERSCHIL {k}: app={v} api={g}")
print("GELIJK" if not fout else f"{len(fout)} VERSCHILLEN")
