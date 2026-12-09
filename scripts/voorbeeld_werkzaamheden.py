#!/usr/bin/env python3
"""
Voorbeeld: uitgevoerde werkzaamheden ophalen via de BaasOverBuiten-API en opslaan als CSV (bijv. voor Excel of een ERP).

Alleen standaard-Python (3.8 of nieuwer), geen extra pakketten nodig.

Wat het doet:
  1. Haalt de objecten en werkpakketten van het project op (voor objectcode, pakketcode en rondenaam).
  2. Haalt de werkzaamheden op in delen van 1000 (p_sinds + p_na_id).
  3. Schrijft werkzaamheden.csv (puntkomma's, opent direct goed in een Nederlandse Excel).
  4. Onthoudt in een standbestand tot waar hij is gekomen. De volgende keer komen alleen nieuwe en gewijzigde
     werkzaamheden (en verwijderde, die gaan uit de CSV). Met --opnieuw begin je weer bij het begin.

Gebruik:
    set BOB_SUPABASE_URL=https://<project>.supabase.co        (Linux/macOS: export ...)
    set BOB_ANON_KEY=<anon key van het Supabase-project>
    set BOB_API_SLEUTEL=bob_...                                (of laat leeg: dan vraagt het script erom)
    python voorbeeld_werkzaamheden.py --project <project-id> [--uitvoer werkzaamheden.csv] [--alleen-goedgekeurd] [--opnieuw]

Zet de API-sleutel nooit in dit bestand en plak hem niet in een chat of e-mail. Maak per systeem een eigen sleutel
(Instellingen → Koppelingen) zodat je hem los kunt intrekken.
"""
import argparse
import csv
import getpass
import json
import os
import sys
import urllib.error
import urllib.request

try:  # nette tekens ook in de Windows-console
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

KOLOMMEN = ["id", "datum", "eind_datum", "object_code", "object_naam", "werkpakket", "ronde", "soort", "omschrijving",
            "materiaal", "uitvoerder", "uren", "status", "beoordeling", "foto_aantal", "extra", "gewijzigd"]
STATUS = {"gereed": "Gereed", "vervolg": "Vervolg nodig"}


def roep(basis, anon, sleutel, functie, parameters):
    """Eén API-functie aanroepen; geeft de lijst met regels terug."""
    verzoek = urllib.request.Request(
        f"{basis.rstrip('/')}/rest/v1/rpc/{functie}",
        data=json.dumps(parameters).encode("utf-8"),
        headers={"apikey": anon, "Authorization": f"Bearer {anon}", "x-api-key": sleutel, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(verzoek, timeout=60) as antwoord:
            return json.loads(antwoord.read().decode("utf-8"))
    except urllib.error.HTTPError as fout:
        tekst = fout.read().decode("utf-8", "replace")[:300]
        if fout.code in (401, 403):
            sys.exit(f"Geweigerd ({fout.code}): controleer de API-sleutel en de anon key. {tekst}")
        sys.exit(f"Fout {fout.code} bij {functie}: {tekst}")
    except urllib.error.URLError as fout:
        sys.exit(f"Geen verbinding met {basis}: {fout.reason}")


def in_delen(basis, anon, sleutel, functie, project, sinds=None, na_id=None):
    """Alle regels ophalen in delen van 1000, op volgorde van (sync_tijd, id). Geeft (regels, laatste_sinds, laatste_id)."""
    alle = []
    while True:
        deel = roep(basis, anon, sleutel, functie, {"p_project": project, "p_sinds": sinds, "p_na_id": na_id, "p_limiet": 1000})
        alle.extend(deel)
        if deel:
            sinds, na_id = deel[-1]["sync_tijd"], deel[-1]["id"]
        if len(deel) < 1000:
            return alle, sinds, na_id


def main():
    a = argparse.ArgumentParser(description="Uitgevoerde werkzaamheden ophalen en opslaan als CSV.")
    a.add_argument("--url", default=os.environ.get("BOB_SUPABASE_URL"), help="https://<project>.supabase.co")
    a.add_argument("--anon", default=os.environ.get("BOB_ANON_KEY"), help="anon key van het Supabase-project")
    a.add_argument("--project", required=True, help="project-id (zie api_projecten of de app)")
    a.add_argument("--uitvoer", default="werkzaamheden.csv")
    a.add_argument("--alleen-goedgekeurd", action="store_true", help="alleen werk dat is goedgekeurd (of geen beoordeling nodig had)")
    a.add_argument("--opnieuw", action="store_true", help="alles opnieuw ophalen in plaats van alleen de wijzigingen")
    args = a.parse_args()
    if not args.url or not args.anon:
        sys.exit("Geef --url en --anon mee (of zet BOB_SUPABASE_URL en BOB_ANON_KEY).")
    sleutel = os.environ.get("BOB_API_SLEUTEL") or getpass.getpass("API-sleutel (bob_…, wordt niet getoond): ").strip()

    standbestand = f"{args.uitvoer}.stand.json"
    stand = {}
    if not args.opnieuw and os.path.exists(standbestand) and os.path.exists(args.uitvoer):
        with open(standbestand, encoding="utf-8") as f:
            stand = json.load(f)

    # Opzoeklijsten: objectcode en -naam, pakketcode en -naam, rondenaam.
    objecten, _, _ = in_delen(args.url, args.anon, sleutel, "api_objecten", args.project)
    pakketten, _, _ = in_delen(args.url, args.anon, sleutel, "api_werkpakketten", args.project)
    obj = {o["id"]: o for o in objecten}
    pak = {p["id"]: p for p in pakketten}
    ronde = {(p["id"], r.get("id")): r.get("naam", "") for p in pakketten for r in (p.get("rondes") or [])}

    # Bestaande CSV inlezen (bij bijwerken), dan de wijzigingen erover leggen.
    regels = {}
    if stand:
        with open(args.uitvoer, encoding="utf-8-sig", newline="") as f:
            regels = {r["id"]: r for r in csv.DictReader(f, delimiter=";")}
    nieuw, sinds, na_id = in_delen(args.url, args.anon, sleutel, "api_werkzaamheden", args.project, stand.get("sinds"), stand.get("na_id"))

    bij, weg = 0, 0
    for w in nieuw:
        if w.get("verwijderd") or (args.alleen_goedgekeurd and w.get("beoordeling") != "goedgekeurd"):
            weg += regels.pop(w["id"], None) is not None
            continue
        o = obj.get(w.get("object_id"), {})
        p = pak.get(w.get("werkpakket_id"), {})
        regels[w["id"]] = {
            "id": w["id"], "datum": w.get("datum") or "", "eind_datum": w.get("eind_datum") or "",
            "object_code": o.get("code", ""), "object_naam": o.get("naam", ""),
            "werkpakket": " ".join(x for x in [p.get("code"), p.get("naam")] if x),
            "ronde": ronde.get((w.get("werkpakket_id"), w.get("ronde_id")), ""),
            "soort": w.get("soort") or "", "omschrijving": w.get("omschrijving") or "", "materiaal": w.get("materiaal") or "",
            "uitvoerder": w.get("uitvoerder") or "",
            "uren": "" if w.get("uren") is None else str(w["uren"]).replace(".", ","),  # komma voor Nederlandse Excel
            "status": STATUS.get(w.get("status"), w.get("status") or ""), "beoordeling": w.get("beoordeling") or "",
            "foto_aantal": w.get("foto_aantal", 0),
            "extra": json.dumps(w.get("extra") or {}, ensure_ascii=False) if w.get("extra") else "",  # eigen formuliervragen
            "gewijzigd": w.get("gewijzigd") or "",
        }
        bij += 1

    with open(args.uitvoer, "w", encoding="utf-8-sig", newline="") as f:
        schrijf = csv.DictWriter(f, fieldnames=KOLOMMEN, delimiter=";")
        schrijf.writeheader()
        for r in sorted(regels.values(), key=lambda r: (r["datum"], r["object_code"])):
            schrijf.writerow(r)
    with open(standbestand, "w", encoding="utf-8") as f:
        json.dump({"sinds": sinds, "na_id": na_id}, f)

    print(f"{'Bijgewerkt' if stand else 'Opgehaald'}: {bij} nieuw of gewijzigd, {weg} verwijderd · {len(regels)} werkzaamheden in {args.uitvoer}")


if __name__ == "__main__":
    main()
