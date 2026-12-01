#!/usr/bin/env python3
"""
Test van de BaasOverBuiten-API (update 015) voor één project.

Alleen standaard-Python (3.8 of nieuwer), geen extra pakketten nodig.

Gebruik:
    python api_test.py --url https://<project>.supabase.co --anon <anon key>
    python api_test.py --url ... --anon ... --project <project-id> --alles --opslaan uitvoer

De API-sleutel (bob_...) wordt gevraagd zonder dat hij op het scherm komt. Je kunt hem ook meegeven als
omgevingsvariabele BOB_API_SLEUTEL. Zet hem nooit in dit bestand en plak hem niet in een chat of e-mail.
Ook --url en --anon kunnen als omgevingsvariabele: BOB_SUPABASE_URL en BOB_ANON_KEY.

Wat het script controleert:
  1. Verbinding en sleutel: welke projecten ziet de sleutel?
  2. Per functie (objecten, werkpakketten, werkzaamheden, inspecties, meldingen): antwoord, aantal, tijd, voorbeeldregel.
  3. Ophalen in delen: twee opeenvolgende delen overlappen niet en sluiten op elkaar aan.
  4. Beveiliging: een verkeerde sleutel en een verzoek zonder sleutel worden geweigerd.
  5. Met --alles: alles van het project ophalen (in delen van 1000) en de totalen tonen, met --opslaan ook als JSON.

Eindigt met code 0 als alles klopt, anders 1.
"""
import argparse
import getpass
import json
import os
import sys
import time
import urllib.error
import urllib.request

try:  # nette tekens ook in de Windows-console
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

FUNCTIES = [
    ("api_objecten", "Objecten"),
    ("api_werkpakketten", "Werkpakketten"),
    ("api_werkzaamheden", "Werkzaamheden"),
    ("api_inspecties", "Inspecties"),
    ("api_meldingen", "Meldingen (storingen en gebreken)"),
]
VOORBEELD_VELDEN = {
    "api_objecten": ["code", "naam", "type"],
    "api_werkpakketten": ["code", "naam", "soort", "status"],
    "api_werkzaamheden": ["datum", "soort", "omschrijving", "uitvoerder", "beoordeling"],
    "api_inspecties": ["datum", "soort", "inspecteur", "status"],
    "api_meldingen": ["nummer", "type", "melding", "urgentie"],
}

resultaten = []


def meld(ok, tekst, detail=""):
    resultaten.append(ok)
    print(f"  [{'OK  ' if ok else 'FOUT'}] {tekst}" + (f"\n         {detail}" if detail else ""))


class ApiFout(Exception):
    def __init__(self, status, tekst):
        super().__init__(f"HTTP {status}: {tekst}" if status else tekst)
        self.status = status
        self.tekst = tekst


def roep(basis, anon, sleutel, functie, parameters=None, timeout=60):
    """POST naar /rest/v1/rpc/<functie>; geeft (lijst, milliseconden)."""
    kop = {"apikey": anon, "Authorization": f"Bearer {anon}", "Content-Type": "application/json", "Accept": "application/json"}
    if sleutel is not None:
        kop["x-api-key"] = sleutel
    verzoek = urllib.request.Request(f"{basis}/rest/v1/rpc/{functie}", data=json.dumps(parameters or {}).encode("utf-8"), headers=kop, method="POST")
    t0 = time.monotonic()
    try:
        with urllib.request.urlopen(verzoek, timeout=timeout) as antwoord:
            inhoud = antwoord.read().decode("utf-8")
    except urllib.error.HTTPError as fout:
        tekst = fout.read().decode("utf-8", "replace")
        try:
            tekst = json.loads(tekst).get("message", tekst)
        except Exception:
            pass
        raise ApiFout(fout.code, tekst) from None
    except urllib.error.URLError as fout:
        raise ApiFout(0, f"geen verbinding met {basis} ({fout.reason})") from None
    except (TimeoutError, OSError) as fout:
        raise ApiFout(0, f"geen antwoord van {basis} binnen {timeout} s ({fout})") from None
    return (json.loads(inhoud) if inhoud else []), round((time.monotonic() - t0) * 1000)


def kort(waarde, lengte=60):
    tekst = "" if waarde is None else str(waarde)
    return tekst if len(tekst) <= lengte else tekst[: lengte - 1] + "…"


def alles_ophalen(basis, anon, sleutel, functie, project):
    """Alle regels in delen van 1000 (p_sinds + p_na_id), zoals een ander systeem het zou doen."""
    regels, sinds, na_id, delen = [], None, None, 0
    while True:
        parameters = {"p_project": project, "p_limiet": 1000}
        if sinds:
            parameters.update(p_sinds=sinds, p_na_id=na_id)
        deel, _ = roep(basis, anon, sleutel, functie, parameters, timeout=120)
        delen += 1
        regels.extend(deel)
        if len(deel) < 1000:
            return regels, delen
        sinds, na_id = deel[-1]["sync_tijd"], deel[-1]["id"]


def main():
    p = argparse.ArgumentParser(description="Test de BaasOverBuiten-API voor één project.")
    p.add_argument("--url", default=os.environ.get("BOB_SUPABASE_URL"), help="adres van het Supabase-project, bijv. https://abcd.supabase.co")
    p.add_argument("--anon", default=os.environ.get("BOB_ANON_KEY"), help="openbare (anon) sleutel van het Supabase-project")
    p.add_argument("--project", help="project-id (zonder: het eerste project dat de sleutel ziet)")
    p.add_argument("--alles", action="store_true", help="alles ophalen in delen en de totalen tonen")
    p.add_argument("--opslaan", metavar="MAP", help="met --alles: de opgehaalde gegevens als JSON in deze map zetten")
    a = p.parse_args()
    if not a.url or not a.anon:
        p.error("geef --url en --anon mee (of zet BOB_SUPABASE_URL en BOB_ANON_KEY)")
    basis = a.url.rstrip("/")
    sleutel = os.environ.get("BOB_API_SLEUTEL") or getpass.getpass("API-sleutel (bob_…, wordt niet getoond): ").strip()
    if not sleutel:
        p.error("geen API-sleutel opgegeven")

    print(f"\nBaasOverBuiten-API testen op {basis}\n")

    # 1. Verbinding en projecten
    print("1. Verbinding en sleutel")
    try:
        projecten, ms = roep(basis, a.anon, sleutel, "api_projecten")
    except ApiFout as f:
        if f.status == 403:
            meld(False, "Sleutel geweigerd", f"{f.tekst} Controleer of je de juiste sleutel hebt en of hij niet is ingetrokken.")
        elif f.status == 404:
            meld(False, "API niet gevonden", "Is supabase/015_api.sql uitgevoerd in dit Supabase-project?")
        elif f.status == 401:
            meld(False, "Supabase weigert de anon key", f.tekst)
        else:
            meld(False, "Verbinding mislukt", str(f))
        return 1
    meld(True, f"Sleutel geaccepteerd ({ms} ms), {len(projecten)} project(en) zichtbaar")
    for pr in projecten:
        print(f"         - {pr['id']}  {pr.get('naam') or ''}{'  (' + pr['opdrachtgever'] + ')' if pr.get('opdrachtgever') else ''}")
    if not projecten:
        meld(False, "De sleutel ziet geen projecten", "Kies bij het maken van de sleutel een project, of controleer het bedrijf.")
        return 1
    if a.project and a.project not in [pr["id"] for pr in projecten]:
        meld(False, f"Project {a.project} is niet zichtbaar voor deze sleutel")
        return 1
    project = a.project or projecten[0]["id"]
    naam = next(pr.get("naam") for pr in projecten if pr["id"] == project)
    print(f"\n   Getest project: {naam} ({project})" + ("" if a.project or len(projecten) == 1 else "  -> ander project: --project <id>"))

    # 2. Elke functie
    print("\n2. Gegevens per onderdeel (eerste 5 regels)")
    aantallen = {}
    for functie, label in FUNCTIES:
        try:
            regels, ms = roep(basis, a.anon, sleutel, functie, {"p_project": project, "p_limiet": 5})
        except ApiFout as f:
            meld(False, f"{label}: fout", str(f))
            continue
        aantallen[functie] = len(regels)
        vreemd = [r["id"] for r in regels if r.get("project_id") not in (None, project)]
        meld(not vreemd, f"{label}: {len(regels)} regel(s) in {ms} ms" + (f" - REGELS VAN ANDER PROJECT: {vreemd}" if vreemd else ""))
        if regels:
            voorbeeld = regels[0]
            delen = [f"{v}={kort(voorbeeld.get(v), 40)}" for v in VOORBEELD_VELDEN[functie] if voorbeeld.get(v) not in (None, "")]
            print(f"         voorbeeld: {', '.join(delen) or voorbeeld['id']}")

    # 3. Ophalen in delen
    print("\n3. Ophalen in delen")
    functie = max(aantallen, key=aantallen.get, default=None)
    if not functie or aantallen[functie] < 2:
        print("  [--  ] Te weinig gegevens in dit project om delen te testen (minstens 2 regels nodig).")
    else:
        deel1, _ = roep(basis, a.anon, sleutel, functie, {"p_project": project, "p_limiet": 1})
        deel2, _ = roep(basis, a.anon, sleutel, functie, {"p_project": project, "p_limiet": 1, "p_sinds": deel1[-1]["sync_tijd"], "p_na_id": deel1[-1]["id"]})
        beide, _ = roep(basis, a.anon, sleutel, functie, {"p_project": project, "p_limiet": 2})
        meld(bool(deel2) and deel1[0]["id"] != deel2[0]["id"], f"{functie}: tweede deel bevat een andere regel dan het eerste")
        meld([r["id"] for r in deel1 + deel2] == [r["id"] for r in beide], f"{functie}: twee delen van 1 = één deel van 2 (geen gat, geen dubbele)")

    # 4. Beveiliging
    print("\n4. Beveiliging")
    for omschrijving, andere in (("verkeerde sleutel", "bob_" + "0" * 64), ("geen sleutel", None)):
        try:
            roep(basis, a.anon, andere, "api_projecten")
            meld(False, f"{omschrijving} wordt geweigerd", "Het verzoek werd toch beantwoord!")
        except ApiFout as f:
            meld(f.status in (401, 403), f"{omschrijving} wordt geweigerd (HTTP {f.status})")

    # 5. Alles ophalen
    if a.alles:
        print("\n5. Alles ophalen (in delen van 1000)")
        if a.opslaan:
            os.makedirs(a.opslaan, exist_ok=True)
        for functie, label in FUNCTIES:
            t0 = time.monotonic()
            try:
                regels, delen = alles_ophalen(basis, a.anon, sleutel, functie, project)
            except ApiFout as f:
                meld(False, f"{label}: fout bij alles ophalen", str(f))
                continue
            ids = [r["id"] for r in regels]
            verwijderd = sum(1 for r in regels if r.get("verwijderd"))
            meld(len(ids) == len(set(ids)), f"{label}: {len(regels)} regels in {delen} deel/delen, {round(time.monotonic() - t0, 1)} s"
                 + (f", waarvan {verwijderd} verwijderd" if verwijderd else "") + ("" if len(ids) == len(set(ids)) else " - DUBBELE REGELS"))
            if a.opslaan:
                pad = os.path.join(a.opslaan, f"{functie}.json")
                with open(pad, "w", encoding="utf-8") as f:
                    json.dump(regels, f, ensure_ascii=False, indent=2)
        if a.opslaan:
            print(f"         opgeslagen in: {os.path.abspath(a.opslaan)}")

    goed, fout = resultaten.count(True), resultaten.count(False)
    print(f"\nResultaat: {goed} controle(s) goed, {fout} fout.\n")
    return 0 if fout == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
