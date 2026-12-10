#!/usr/bin/env python3
"""
Een paar registraties ophalen uit BaasOverBuiten via de API en op het scherm tonen (om de koppeling te testen).
Alleen standaard-Python (3.8 of nieuwer).

INSTELLEN: vul hieronder bij API_SLEUTEL je eigen sleutel in (bob_…, maken via Instellingen -> Koppelingen).
Daarna:
    python paar_registraties.py                  de laatste 5 werkzaamheden en 5 inspecties
    python paar_registraties.py 10               de laatste 10 van elk
    python paar_registraties.py 3 <project-id>   3 van elk, uit één project

Let op: met de sleutel erin is dit bestand geheim. Niet in Git zetten, mailen of in een chat plakken.
De omgevingsvariabele BOB_API_SLEUTEL gaat voor op de waarde hieronder.
"""
import json
import os
import sys
import urllib.error
import urllib.request

# ============================== SLEUTELS ==============================
SUPABASE_URL = "https://dreuvdlnoxgljujgokmt.supabase.co"
ANON_KEY = "sb_publishable_7gZ8xb6KffsJ5PR0QBAOGQ_ZsxSM3sd"   # publiek, mag in het script
API_SLEUTEL = ""                                               # <-- jouw bob_… sleutel hier
# ======================================================================


def roep(functie, parameters):
    sleutel = (os.environ.get("BOB_API_SLEUTEL") or API_SLEUTEL).strip()
    if not sleutel:
        sys.exit("Vul eerst API_SLEUTEL in bovenin dit script.")
    verzoek = urllib.request.Request(
        f"{SUPABASE_URL}/rest/v1/rpc/{functie}",
        data=json.dumps(parameters).encode("utf-8"),
        headers={"apikey": ANON_KEY, "Authorization": f"Bearer {ANON_KEY}", "x-api-key": sleutel,
                 "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(verzoek, timeout=60) as antwoord:
            return json.loads(antwoord.read().decode("utf-8"))
    except urllib.error.HTTPError as fout:
        sys.exit(f"Fout {fout.code} bij {functie}: {fout.read().decode('utf-8', 'replace')[:300]}")
    except urllib.error.URLError as fout:
        sys.exit(f"Geen verbinding: {fout.reason}")


def laatste(functie, aantal, project):
    """De API levert de oudste eerst; haal alles in delen op en houd de laatste <aantal> (op datum)."""
    regels, sinds, na = [], None, None
    while True:
        deel = roep(functie, {"p_project": project, "p_sinds": sinds, "p_na_id": na, "p_limiet": 1000})
        regels.extend(r for r in deel if not r.get("verwijderd"))
        if len(deel) < 1000:
            break
        sinds, na = deel[-1]["sync_tijd"], deel[-1]["id"]
    regels.sort(key=lambda r: (r.get("datum") or "", r.get("gewijzigd") or ""), reverse=True)
    return regels[:aantal]


def regel(tekst):
    tekst = " ".join(str(tekst or "").split())
    return f"\n            {tekst[:100]}" if tekst else ""


def main():
    aantal = int(sys.argv[1]) if len(sys.argv) > 1 else 5
    project = sys.argv[2] if len(sys.argv) > 2 else None
    projecten = {p["id"]: p.get("naam") or p["id"] for p in roep("api_projecten", {})}
    print(f"De sleutel ziet {len(projecten)} project(en): {', '.join(projecten.values()) or '-'}\n")

    print(f"=== Laatste {aantal} werkzaamheden ===")
    for w in laatste("api_werkzaamheden", aantal, project):
        print(f"{w.get('datum') or '?':10}  {projecten.get(w['project_id'], w['project_id'])}  ·  {w.get('soort') or 'Werk'}"
              f"  ·  {w.get('uitvoerder') or '-'}  ·  {w.get('beoordeling') or 'goedgekeurd'}"
              f"  ·  {w.get('foto_aantal') or 0} foto('s)" + regel(w.get('omschrijving')) +
              f"\n            id {w['id']}  object {w.get('object_id') or '-'}")

    print(f"\n=== Laatste {aantal} inspecties ===")
    for i in laatste("api_inspecties", aantal, project):
        gebreken = i.get("gebreken") or []
        print(f"{i.get('datum') or '?':10}  {projecten.get(i['project_id'], i['project_id'])}  ·  {i.get('soort') or 'Inspectie'}"
              f"  ·  {i.get('inspecteur') or '-'}  ·  {len(gebreken)} gebrek(en)  ·  {i.get('beoordeling') or 'goedgekeurd'}"
              + regel(i.get('samenvatting')) +
              f"\n            id {i['id']}  object {i.get('object_id') or '-'}")


if __name__ == "__main__":
    main()
