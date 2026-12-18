#!/usr/bin/env python3
"""
Een paar registraties ophalen uit BaasOverBuiten via de API en op het scherm tonen (om de koppeling te testen).
Alleen standaard-Python (3.8 of nieuwer).

INSTELLEN: vul hieronder bij API_SLEUTEL je eigen sleutel in (bob_…, maken via Instellingen -> Koppelingen).
Daarna:
    python paar_registraties.py                  de laatste 5 werkzaamheden en 5 inspecties
    python paar_registraties.py 10               de laatste 10 van elk
    python paar_registraties.py 3 <project-id>   3 van elk, uit één project
    python paar_registraties.py 5 --pdf          ook als PDF (het taakrapport) in de map pdf/ naast dit script

PDF: per taak (ronde × object) waar de registratie bij hoort, met alle registraties en foto's van die taak. Vraagt
update 021 en de Edge Function taak-pdf in Supabase (zie README). Losse registraties zonder werkpakket hebben geen taak.

Let op: met de sleutel erin is dit bestand geheim. Niet in Git zetten, mailen of in een chat plakken.
De omgevingsvariabele BOB_API_SLEUTEL gaat voor op de waarde hieronder.
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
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


def taak_pdf(taak, map_):
    """Het taakrapport ophalen bij de Edge Function taak-pdf en opslaan; geeft het pad (of een foutmelding) terug.
    Antwoordt de functie 202 (foto's worden nog verkleind), dan vraagt het script het vanzelf opnieuw."""
    sleutel = (os.environ.get("BOB_API_SLEUTEL") or API_SLEUTEL).strip()
    url = f"{SUPABASE_URL}/functions/v1/taak-pdf?{urllib.parse.urlencode({'taak': taak})}"
    storingen = 0
    for _ in range(60):
        verzoek = urllib.request.Request(url, headers={"apikey": ANON_KEY, "x-api-key": sleutel})
        try:
            with urllib.request.urlopen(verzoek, timeout=150) as antwoord:
                inhoud = antwoord.read()
                if antwoord.status == 202:
                    print(f"    {json.loads(inhoud).get('bericht', 'bezig…')}")
                    time.sleep(1)
                    continue
                m = re.search(r'filename="([^"]+)"', antwoord.headers.get("Content-Disposition") or "")
                if antwoord.headers.get("X-Fotos-Fout"):
                    print(f"    LET OP: zonder foto's, want: {urllib.parse.unquote(antwoord.headers['X-Fotos-Fout'])}")
                break
        except urllib.error.HTTPError as fout:
            tekst = fout.read().decode("utf-8", "replace")[:300]
            if fout.code in (502, 503, 504, 546) and storingen < 3:
                storingen += 1
                time.sleep(3 * storingen)
                continue
            if fout.code == 404 and "Taak niet gevonden" not in tekst:
                tekst = "de functie taak-pdf staat nog niet in Supabase (zie README) of update 021 ontbreekt"
            return None, f"fout {fout.code}: {tekst or 'de functie liep vast (zie Supabase -> Edge Functions -> taak-pdf -> Logs)'}"
        except urllib.error.URLError as fout:
            return None, f"geen verbinding: {fout.reason}"
    else:
        return None, "de foto's werden niet op tijd verkleind; probeer het later opnieuw"
    naam = re.sub(r"[^\w.-]+", "_", m.group(1) if m else taak)
    os.makedirs(map_, exist_ok=True)
    pad = os.path.join(map_, naam if naam.lower().endswith(".pdf") else naam + ".pdf")
    with open(pad, "wb") as f:
        f.write(inhoud)
    return pad, None


def regel(tekst):
    tekst = " ".join(str(tekst or "").split())
    return f"\n            {tekst[:100]}" if tekst else ""


def main():
    pdf = "--pdf" in sys.argv
    rest = [a for a in sys.argv[1:] if a != "--pdf"]
    aantal = int(rest[0]) if rest else 5
    project = rest[1] if len(rest) > 1 else None
    gekozen = []
    projecten = {p["id"]: p.get("naam") or p["id"] for p in roep("api_projecten", {})}
    print(f"De sleutel ziet {len(projecten)} project(en): {', '.join(projecten.values()) or '-'}\n")

    print(f"=== Laatste {aantal} werkzaamheden ===")
    for w in laatste("api_werkzaamheden", aantal, project):
        gekozen.append(w)
        print(f"{w.get('datum') or '?':10}  {projecten.get(w['project_id'], w['project_id'])}  ·  {w.get('soort') or 'Werk'}"
              f"  ·  {w.get('uitvoerder') or '-'}  ·  {w.get('beoordeling') or 'goedgekeurd'}"
              f"  ·  {w.get('foto_aantal') or 0} foto('s)" + regel(w.get('omschrijving')) +
              f"\n            id {w['id']}  object {w.get('object_id') or '-'}")

    print(f"\n=== Laatste {aantal} inspecties ===")
    for i in laatste("api_inspecties", aantal, project):
        gekozen.append(i)
        gebreken = i.get("gebreken") or []
        print(f"{i.get('datum') or '?':10}  {projecten.get(i['project_id'], i['project_id'])}  ·  {i.get('soort') or 'Inspectie'}"
              f"  ·  {i.get('inspecteur') or '-'}  ·  {len(gebreken)} gebrek(en)  ·  {i.get('beoordeling') or 'goedgekeurd'}"
              + regel(i.get('samenvatting')) +
              f"\n            id {i['id']}  object {i.get('object_id') or '-'}")

    if pdf:
        map_ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pdf")
        print(f"\n=== PDF's (taakrapport) in {map_} ===")
        gedaan = set()
        for r in gekozen:
            if not r.get("werkpakket_id") or not r.get("object_id"):
                print(f"  {r['id']}: geen werkpakket, dus geen taakrapport")
                continue
            taak = f"{r['werkpakket_id']}|{r.get('ronde_id') or 'standaard'}|{r['object_id']}"
            if taak in gedaan:
                continue
            gedaan.add(taak)
            pad, fout = taak_pdf(taak, map_)
            print(f"  {pad}" if pad else f"  {taak}: {fout}")


if __name__ == "__main__":
    main()
