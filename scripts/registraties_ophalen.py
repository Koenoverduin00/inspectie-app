#!/usr/bin/env python3
"""
Registraties ophalen uit BaasOverBuiten via de API en opslaan als CSV (opent direct goed in een Nederlandse Excel).

Alleen standaard-Python (3.8 of nieuwer), geen extra pakketten nodig.

Wat je krijgt (per project of voor alle projecten die de sleutel mag zien):
  taken.csv           per werkpakket, ronde (taak) en object: status (uitgevoerd, deels, overgeslagen, ingediend,
                      afgekeurd, niet nodig of open), datum ingediend/afgemeld, start- en einddatum, uitgevoerd door,
                      beoordeling, referentie opdrachtgever en laatst gewijzigd (vereist supabase/020_api_taken.sql).
                      Met --sinds: alleen taken die sinds die datum zijn gewijzigd.
  objecten.csv        alle objecten met hun tekstgegevens (geen geometrie): vaste velden, laag en elk kenmerk uit het
                      GIS-bestand als eigen kolom (vereist supabase/019_api_objectgegevens.sql in Supabase)
  inspecties.csv      afgeronde inspecties (concepten niet), met objectcode, werkpakket en ronde
  gebreken.csv        de gebreken/bevindingen van die inspecties, één regel per gebrek
  werkzaamheden.csv   uitgevoerde werkzaamheden
  meldingen.csv       meldingen
  registraties.csv    alles samen: per werkpakket, ronde en object wat er is gebeurd (uitgevoerd, geïnspecteerd of
                      overgeslagen met de reden)
  overgeslagen.csv    objecten die in een ronde niet zijn uitgevoerd, met reden, toelichting, wie en wanneer
                      (vereist supabase/018_api_overgeslagen.sql in Supabase)
Verwijderde registraties (en teruggedraaid overslaan) worden weggelaten.

PDF per taak (vereist supabase/021_api_taak.sql en de Edge Function taak-pdf, zie README):
  --pdf               bij elke taak met een uitkomst (uitgevoerd, deels, overgeslagen, ingediend, afgekeurd) het
                      taakrapport als PDF in <map>/pdf/, met foto's (verkleind). Ongewijzigde taken worden niet
                      opnieuw opgehaald. --pdf-alle: ook open taken; --zonder-fotos: kleinere bestanden.
  --taak <sleutel>    alleen de PDF van deze taak (de sleutel uit taken.csv, bijv. wp1|r1|o1); meerdere keren mogelijk.

Grote projecten: voer in Supabase ook supabase/017_api_sneller.sql uit. Dan haalt het script de objecten op zonder
geometrie (veel sneller). Breekt de database een deel toch af (tijdslimiet), dan gaat het script vanzelf verder in
kleinere delen.

INSTELLEN: vul hieronder de drie sleutels in (blok "SLEUTELS"). Daarna:
    python registraties_ophalen.py                       alles, alle projecten
    python registraties_ophalen.py --project <id>        één project (id: zie --projecten)
    python registraties_ophalen.py --projecten           laat zien welke projecten de sleutel mag zien
    python registraties_ophalen.py --soort taken --project <id>      alleen de taken per ronde en object
    python registraties_ophalen.py --soort objecten --project <id>   alleen de objecten met al hun gegevens
    python registraties_ophalen.py --soort inspecties --soort meldingen --sinds 2026-01-01 --map uitvoer
    python registraties_ophalen.py --soort taken --pdf --project <id> --map uitvoer   taken.csv + een PDF per taak
    python registraties_ophalen.py --taak "wp1|r1|o1" --map uitvoer                   één taakrapport

Let op: met de API-sleutel in dit bestand is het bestand zelf geheim. Zet het niet in Git, mail of chat het niet,
en maak per systeem een eigen sleutel (Instellingen -> Koppelingen) zodat je hem los kunt intrekken.
Een omgevingsvariabele (BOB_SUPABASE_URL, BOB_ANON_KEY, BOB_API_SLEUTEL) gaat altijd voor op de waarde hieronder.
"""
import argparse
import csv
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

# ============================== SLEUTELS ==============================
# Adres van de Supabase-database van de app (staat ook in js/config.js).
SUPABASE_URL = "https://dreuvdlnoxgljujgokmt.supabase.co"
# Publieke (anon/publishable) key van de app. Niet geheim: hij staat ook in de app zelf.
ANON_KEY = "sb_publishable_7gZ8xb6KffsJ5PR0QBAOGQ_ZsxSM3sd"
# Jouw API-sleutel (begint met bob_). Maak hem in de app: Instellingen -> Koppelingen -> Nieuwe sleutel.
# GEHEIM: alleen hier invullen, nooit de service_role key van Supabase gebruiken.
API_SLEUTEL = ""
# ======================================================================

try:  # nette tekens ook in de Windows-console
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

SOORTEN = ("taken", "objecten", "inspecties", "werkzaamheden", "meldingen", "overgeslagen")
STATUS_WERK = {"gereed": "Gereed", "vervolg": "Vervolg nodig"}


def instellingen():
    basis = os.environ.get("BOB_SUPABASE_URL") or SUPABASE_URL
    anon = os.environ.get("BOB_ANON_KEY") or ANON_KEY
    sleutel = os.environ.get("BOB_API_SLEUTEL") or API_SLEUTEL
    if not sleutel.strip():
        sys.exit("Vul eerst API_SLEUTEL in bovenin dit script (of zet de omgevingsvariabele BOB_API_SLEUTEL).")
    if "service_role" in anon or anon.startswith("sb_secret_"):
        sys.exit("ANON_KEY lijkt een geheime service-sleutel. Gebruik de publieke anon/publishable key.")
    return basis.rstrip("/"), anon.strip(), sleutel.strip()


class TeTraag(Exception):
    """De database brak het verzoek af (tijdslimiet): opnieuw proberen met een kleiner deel."""


class Onbekend(Exception):
    """De functie bestaat (nog) niet in de database."""


def roep(cfg, functie, parameters):
    """Eén API-functie aanroepen; geeft de lijst met regels terug."""
    basis, anon, sleutel = cfg
    verzoek = urllib.request.Request(
        f"{basis}/rest/v1/rpc/{functie}",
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
            sys.exit(f"Geweigerd ({fout.code}): controleer API_SLEUTEL en ANON_KEY (ingetrokken of verlopen?). {tekst}")
        if fout.code == 404:
            raise Onbekend(f"Functie {functie} niet gevonden: is supabase/015_api.sql al uitgevoerd? {tekst}")
        if "57014" in tekst or "statement timeout" in tekst:
            raise TeTraag(tekst)
        sys.exit(f"Fout {fout.code} bij {functie}: {tekst}")
    except urllib.error.URLError as fout:
        sys.exit(f"Geen verbinding met {basis}: {fout.reason}")


def alles(cfg, functie, project, sinds=None, limiet=1000):
    """Alle regels ophalen in delen (doorbladeren op sync_tijd + id). Is een deel te zwaar (tijdslimiet van de
    database), dan wordt het deel steeds kleiner gemaakt en opnieuw geprobeerd."""
    regels, na_tijd, na_id = [], None, None
    while True:
        try:
            deel = roep(cfg, functie, {"p_project": project, "p_sinds": na_tijd, "p_na_id": na_id, "p_limiet": limiet})
        except TeTraag:
            if limiet <= 25:
                sys.exit(f"{functie} blijft te traag, ook in delen van {limiet}. Voer supabase/017_api_sneller.sql uit in Supabase.")
            limiet = max(limiet // 2, 25)
            print(f"  {functie}: deel te zwaar, verder in delen van {limiet}…")
            continue
        regels.extend(deel)
        if len(deel) < limiet:
            break
        na_tijd, na_id = deel[-1]["sync_tijd"], deel[-1]["id"]
        print(f"  {functie}: {len(regels)} opgehaald…")
    regels = [r for r in regels if not r.get("verwijderd")]
    if sinds:  # filter op de datum van de registratie zelf (JJJJ-MM-DD)
        regels = [r for r in regels if str(r.get("datum") or r.get("gemeld_op") or "")[:10] >= sinds]
    return regels


def objectenlijst(cfg, project, met_gegevens=False):
    """Objecten voor codes en namen. Liefst zonder geometrie (api_objectcodes, update 017): veel sneller.
    Met met_gegevens: alle tekstgegevens en kenmerken (api_objectgegevens, update 019)."""
    if met_gegevens:
        try:
            return alles(cfg, "api_objectgegevens", project, limiet=2000), True
        except Onbekend:
            print("  (api_objectgegevens nog niet beschikbaar: voer supabase/019_api_objectgegevens.sql uit voor objecten.csv)")
    return objectcodes(cfg, project), False


def objectcodes(cfg, project):
    try:
        return alles(cfg, "api_objectcodes", project, limiet=5000)
    except Onbekend:
        print("  (api_objectcodes nog niet beschikbaar: voer supabase/017_api_sneller.sql uit voor snel ophalen)")
        return alles(cfg, "api_objecten", project)


TAAK_KOLOMMEN = ["werkpakket_code", "werkpakket_naam", "werkpakket_omschrijving", "referentie", "planningswijze",
                 "ronde_nummer", "ronde_naam", "ronde_status", "ronde_start", "ronde_eind", "ronde_afgerond_op", "ronde_afgerond_door",
                 "soort", "soort_werk", "object_code", "object_naam", "object_type", "status", "status_tekst",
                 "datum_ingediend", "datum_start", "datum_eind", "uitgevoerd_door", "beoordeling", "beoordeeld_door", "beoordeeld_op",
                 "beoordeling_opmerking", "uren", "aantal_gebreken", "reden_overgeslagen", "juiste_activiteit", "toelichting_overgeslagen",
                 "afroep_reden", "spoed", "aantal_registraties", "registratie_ids", "project", "laatst_gewijzigd", "werkpakket_id",
                 "ronde_id", "object_id", "sleutel"]


def taken(cfg, project, sinds, pakket_ids, limiet=1000):
    """Taken (ronde × object) via api_taken, in delen (p_na = sleutel van de laatste regel). Is een heel project te
    zwaar (tijdslimiet), dan per werkpakket."""
    def blader(extra):
        regels, na, lim = [], None, limiet
        while True:
            try:
                deel = roep(cfg, "api_taken", {**extra, "p_sinds": sinds, "p_na": na, "p_limiet": lim})
            except TeTraag:
                if lim <= 100:
                    raise
                lim = max(lim // 2, 100)
                continue
            regels.extend(deel)
            if len(deel) < lim:
                return regels
            na = deel[-1]["sleutel"]
            print(f"  api_taken: {len(regels)} opgehaald…")
    try:
        return blader({"p_project": project})
    except TeTraag:
        print(f"  api_taken: project te groot in één keer, verder per werkpakket ({len(pakket_ids)})…")
        regels = []
        for n, pid in enumerate(sorted(pakket_ids), 1):
            try:
                regels.extend(blader({"p_project": project, "p_werkpakket": pid}))
            except TeTraag:
                sys.exit(f"api_taken blijft te traag, ook voor werkpakket {pid} alleen. Neem contact op met de beheerder van de app.")
            if n % 20 == 0:
                print(f"  api_taken: {n} van {len(pakket_ids)} werkpakketten…")
        return regels


PDF_STATUSSEN = ("uitgevoerd", "deels", "overgeslagen", "ingediend", "afgekeurd")


def taak_pdf(cfg, sleutel_taak, map_, fotos=True):
    """Het taakrapport van één taak ophalen bij de Edge Function taak-pdf en opslaan; geeft het pad terug."""
    basis, anon, sleutel = cfg
    query = urllib.parse.urlencode({"taak": sleutel_taak, **({} if fotos else {"fotos": "nee"})})
    verzoek = urllib.request.Request(f"{basis}/functions/v1/taak-pdf?{query}", headers={"apikey": anon, "x-api-key": sleutel})
    storingen = 0
    for _ in range(60):
        try:
            with urllib.request.urlopen(urllib.request.Request(verzoek.full_url, headers=dict(verzoek.header_items())), timeout=150) as antwoord:
                inhoud = antwoord.read()
                kop = antwoord.headers.get("Content-Disposition") or ""
                if antwoord.headers.get("X-Fotos-Fout"):
                    print(f"  LET OP {sleutel_taak}: zonder foto's, want: {urllib.parse.unquote(antwoord.headers['X-Fotos-Fout'])}")
                if antwoord.status == 202:  # foto's worden nog verkleind: opnieuw vragen
                    time.sleep(1)
                    continue
                break
        except urllib.error.HTTPError as fout:
            tekst = fout.read().decode("utf-8", "replace")[:300]
            if fout.code in (502, 503, 504, 546) and storingen < 3:
                storingen += 1
                time.sleep(3 * storingen)
                continue
            try:
                tekst = json.loads(tekst).get("fout") or tekst
            except ValueError:
                pass
            if fout.code == 404 and "Taak niet gevonden" not in tekst:
                raise Onbekend(f"De functie taak-pdf staat (nog) niet in Supabase, of update 021 ontbreekt: {tekst}")
            if fout.code == 401:
                sys.exit(f"Geweigerd: {tekst}")
            raise RuntimeError(f"{fout.code}: {tekst or 'de functie liep vast (zie Supabase -> Edge Functions -> taak-pdf -> Logs)'}")
        except urllib.error.URLError as fout:
            raise RuntimeError(f"geen verbinding: {fout.reason}")
    else:
        raise RuntimeError("de foto's werden niet op tijd verkleind; probeer het later opnieuw")
    m = re.search(r'filename="([^"]+)"', kop)
    naam = re.sub(r"[^\w.-]+", "_", m.group(1) if m else sleutel_taak) or "taak"
    if not naam.lower().endswith(".pdf"):
        naam += ".pdf"
    os.makedirs(map_, exist_ok=True)
    pad = os.path.join(map_, naam)
    with open(pad, "wb") as f:
        f.write(inhoud)
    return pad


def taak_pdfs(cfg, taken_, map_, fotos=True):
    """PDF's voor een lijst taken; slaat taken over die sinds de vorige keer niet zijn gewijzigd."""
    register = os.path.join(map_, "taken-pdf.json")
    try:
        with open(register, encoding="utf-8") as f:
            eerder = json.load(f)
    except (OSError, ValueError):
        eerder = {}
    nieuw = gelukt = overgeslagen = 0
    for n, t in enumerate(taken_, 1):
        s, gewijzigd = t["sleutel"], t.get("laatst_gewijzigd") or ""
        vorige = eerder.get(s) or {}
        if vorige.get("gewijzigd") == gewijzigd and vorige.get("fotos") == fotos and os.path.exists(os.path.join(map_, vorige.get("bestand", ""))):
            overgeslagen += 1
            continue
        try:
            pad = taak_pdf(cfg, s, map_, fotos)
        except RuntimeError as fout:
            print(f"  PDF {s}: mislukt ({fout})")
            continue
        eerder[s] = {"gewijzigd": gewijzigd, "fotos": fotos, "bestand": os.path.basename(pad)}
        gelukt += 1
        nieuw += 1
        if nieuw % 10 == 0:
            print(f"  PDF's: {n} van {len(taken_)}…")
            with open(register, "w", encoding="utf-8") as f:
                json.dump(eerder, f, ensure_ascii=False, indent=1)
    with open(register, "w", encoding="utf-8") as f:
        json.dump(eerder, f, ensure_ascii=False, indent=1)
    print(f"  {map_}: {gelukt} PDF's gemaakt, {overgeslagen} ongewijzigd overgeslagen")


def schrijf(pad, kolommen, regels):
    with open(pad, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(kolommen)
        for r in regels:
            w.writerow(["" if r.get(k) is None else (json.dumps(r[k], ensure_ascii=False) if isinstance(r[k], (dict, list)) else r[k]) for k in kolommen])
    print(f"  {pad}: {len(regels)} regels")


def getal(x):
    """Getallen met een komma, zodat Excel ze als getal leest."""
    return "" if x is None or x == "" else str(x).replace(".", ",")


def main():
    ap = argparse.ArgumentParser(description="Registraties ophalen uit BaasOverBuiten")
    ap.add_argument("--project", help="project-id (standaard: alle projecten van de sleutel)")
    ap.add_argument("--projecten", action="store_true", help="alleen de projecten tonen die de sleutel mag zien")
    ap.add_argument("--soort", action="append", choices=SOORTEN, help="welke registraties (meerdere keren mogelijk; standaard alle)")
    ap.add_argument("--sinds", help="alleen registraties vanaf deze datum (JJJJ-MM-DD)")
    ap.add_argument("--map", default=".", help="map voor de CSV-bestanden (standaard: huidige map)")
    ap.add_argument("--pdf", action="store_true", help="ook een PDF per taak (taakrapport) in <map>/pdf")
    ap.add_argument("--pdf-alle", action="store_true", help="met --pdf: ook taken die nog open zijn")
    ap.add_argument("--zonder-fotos", action="store_true", help="PDF's zonder foto's")
    ap.add_argument("--taak", action="append", help="alleen de PDF van deze taak (sleutel uit taken.csv); meerdere keren mogelijk")
    args = ap.parse_args()
    cfg = instellingen()

    if args.taak:
        for s in args.taak:
            try:
                print(f"  {taak_pdf(cfg, s, os.path.join(args.map, 'pdf'), not args.zonder_fotos)}")
            except RuntimeError as fout:
                print(f"  PDF {s}: mislukt ({fout})")
        return

    projecten = roep(cfg, "api_projecten", {})
    if args.projecten:
        for p in projecten:
            print(f"{p['id']}  {p.get('naam') or ''}  ({p.get('status') or ''})")
        return
    if args.project and args.project not in {p["id"] for p in projecten}:
        sys.exit("Dit project is niet bekend of de sleutel mag het niet zien. Kijk met --projecten welke er zijn.")
    os.makedirs(args.map, exist_ok=True)
    soorten = args.soort or list(SOORTEN)
    if (args.pdf or args.pdf_alle) and "taken" not in soorten:
        soorten.append("taken")
    projectnaam = {p["id"]: p.get("naam") or "" for p in projecten}

    print("Objecten en werkpakketten ophalen (voor codes en namen)…")
    lijst, met_gegevens = objectenlijst(cfg, args.project, "objecten" in soorten)
    objecten = {o["id"]: o for o in lijst}
    pakketten = {w["id"]: w for w in alles(cfg, "api_werkpakketten", args.project)}

    def context(r):
        o = objecten.get(r.get("object_id")) or {}
        w = pakketten.get(r.get("werkpakket_id")) or {}
        ronde = next((x for x in (w.get("rondes") or []) if x.get("id") == r.get("ronde_id")), {})
        return {
            "project": projectnaam.get(r.get("project_id"), ""),
            "object_code": o.get("code") or "", "object_naam": o.get("naam") or "", "object_type": o.get("type") or "",
            "werkpakket": " ".join(x for x in (w.get("code"), w.get("naam")) if x), "ronde": ronde.get("naam") or "",
        }

    if "taken" in soorten:
        print("Taken ophalen (per ronde en object)…")
        try:
            sinds = f"{args.sinds}T00:00:00Z" if args.sinds else None
            lijst_taken = taken(cfg, args.project, sinds, list(pakketten))
            rijen = [{**t, "uren": getal(t.get("uren")), "spoed": "ja" if t.get("spoed") else "",
                      "registratie_ids": ", ".join(t.get("registratie_ids") or [])}
                     for t in lijst_taken]
            schrijf(os.path.join(args.map, "taken.csv"), TAAK_KOLOMMEN, rijen)
        except Onbekend:
            lijst_taken = None
            print("  Taken niet beschikbaar: voer supabase/020_api_taken.sql uit in Supabase.")
        if (args.pdf or args.pdf_alle) and lijst_taken is not None:
            kies = [t for t in lijst_taken if args.pdf_alle or t.get("status") in PDF_STATUSSEN]
            print(f"Taakrapporten (PDF) ophalen: {len(kies)} taken…")
            try:
                taak_pdfs(cfg, kies, os.path.join(args.map, "pdf"), not args.zonder_fotos)
            except Onbekend as fout:
                print(f"  {fout}")

    if "objecten" in soorten and met_gegevens:
        # Vaste velden, dan elk kenmerk uit het GIS-bestand als eigen kolom (in volgorde van eerste voorkomen).
        kenmerken = list(dict.fromkeys(k for o in lijst for k in (o.get("kenmerken") or {})))
        vast = ["id", "project", "code", "naam", "type", "status", "laag", "materiaal", "bouwjaar", "lengte", "breedte",
                "beheerder", "locatie", "notities"]
        rijen = []
        for o in lijst:
            if o.get("verwijderd"):
                continue
            k = o.get("kenmerken") or {}
            rijen.append({**o, "project": projectnaam.get(o.get("project_id"), ""),
                          "lengte": getal(o.get("lengte")), "breedte": getal(o.get("breedte")),
                          **{f"kenmerk: {n}": k.get(n) for n in kenmerken},
                          "overig": o.get("overig") or None, "gewijzigd": o.get("gewijzigd")})
        rijen.sort(key=lambda r: (r.get("project") or "", str(r.get("code") or "")))
        schrijf(os.path.join(args.map, "objecten.csv"), vast + [f"kenmerk: {n}" for n in kenmerken] + ["overig", "gewijzigd"], rijen)

    samen = []  # registraties.csv: alles wat per object en ronde is vastgelegd, in één lijst

    if "inspecties" in soorten:
        print("Inspecties ophalen…")
        rijen, gebreken = [], []
        for i in alles(cfg, "api_inspecties", args.project, args.sinds):
            c = context(i)
            lijst = i.get("gebreken") or []
            rijen.append({**i, **c, "aantal_gebreken": len(lijst)})
            samen.append({**c, "datum": i.get("datum"), "uitkomst": "Geïnspecteerd", "soort": i.get("soort"),
                          "details": f"{len(lijst)} gebrek(en)" + (f" · {i['samenvatting']}" if i.get("samenvatting") else ""),
                          "door": i.get("inspecteur"), "registratie_id": i["id"]})
            for g in lijst:
                gebreken.append({"inspectie_id": i["id"], "datum": i.get("datum"), **c, **g,
                                 "ernst": getal(g.get("ernst")), "omvang": getal(g.get("omvang")), "intensiteit": getal(g.get("intensiteit"))})
        schrijf(os.path.join(args.map, "inspecties.csv"),
                ["id", "datum", "project", "object_code", "object_naam", "object_type", "werkpakket", "ronde", "soort", "inspecteur",
                 "samenvatting", "aantal_gebreken", "beoordeling", "foto_aantal", "extra", "gewijzigd"], rijen)
        schrijf(os.path.join(args.map, "gebreken.csv"),
                ["inspectie_id", "datum", "project", "object_code", "object_naam", "werkpakket", "ronde", "onderdeel", "gebrek", "ernst",
                 "omvang", "intensiteit", "maatregel", "urgentie", "maatregel_status", "opmerking"], gebreken)

    if "werkzaamheden" in soorten:
        print("Werkzaamheden ophalen…")
        rijen = [{**w, **context(w), "status": STATUS_WERK.get(w.get("status"), w.get("status") or ""), "uren": getal(w.get("uren"))}
                 for w in alles(cfg, "api_werkzaamheden", args.project, args.sinds)]
        samen.extend({**{k: w[k] for k in ("project", "object_code", "object_naam", "object_type", "werkpakket", "ronde")},
                      "datum": w.get("datum"), "uitkomst": "Uitgevoerd" + (" (vervolg nodig)" if w.get("status") == "Vervolg nodig" else ""),
                      "soort": w.get("soort"), "details": w.get("omschrijving"), "door": w.get("uitvoerder"), "registratie_id": w["id"]}
                     for w in rijen)
        schrijf(os.path.join(args.map, "werkzaamheden.csv"),
                ["id", "datum", "eind_datum", "project", "object_code", "object_naam", "werkpakket", "ronde", "soort", "omschrijving",
                 "materiaal", "uitvoerder", "uren", "status", "beoordeling", "foto_aantal", "extra", "gewijzigd"], rijen)

    if "meldingen" in soorten:
        print("Meldingen ophalen…")
        rijen = [{**m, **context(m), "vervallen": "ja" if m.get("vervallen") else "nee"}
                 for m in alles(cfg, "api_meldingen", args.project, args.sinds)]
        schrijf(os.path.join(args.map, "meldingen.csv"),
                ["id", "nummer", "gemeld_op", "project", "object_code", "object_naam", "type", "melding", "urgentie", "referentie",
                 "werkpakket", "vervallen", "gewijzigd"], rijen)
    if "overgeslagen" in soorten:
        print("Overgeslagen objecten ophalen…")
        try:
            rijen = [{**o, **context(o)} for o in alles(cfg, "api_overgeslagen", args.project, args.sinds)]
            samen.extend({**{k: o[k] for k in ("project", "object_code", "object_naam", "object_type", "werkpakket", "ronde")},
                          "datum": o.get("datum"), "uitkomst": "Overgeslagen", "soort": "",
                          "details": ": ".join(x for x in ((o.get("reden") or "") + (f" → {o['juiste_activiteit']}" if o.get("juiste_activiteit") else ""),
                                                           o.get("toelichting") or "") if x),
                          "door": o.get("door"), "registratie_id": o["id"]} for o in rijen)
            schrijf(os.path.join(args.map, "overgeslagen.csv"),
                    ["id", "datum", "project", "object_code", "object_naam", "object_type", "werkpakket", "ronde", "reden",
                     "juiste_activiteit", "toelichting", "door", "groep", "gewijzigd"], rijen)
        except Onbekend:
            print("  Overgeslagen niet beschikbaar: voer supabase/018_api_overgeslagen.sql uit in Supabase.")
    if len(soorten) > 1 and samen:
        samen.sort(key=lambda r: (r.get("project") or "", r.get("werkpakket") or "", r.get("ronde") or "", r.get("object_code") or "", r.get("datum") or ""))
        schrijf(os.path.join(args.map, "registraties.csv"),
                ["project", "werkpakket", "ronde", "object_code", "object_naam", "object_type", "datum", "uitkomst", "soort", "details",
                 "door", "registratie_id"], samen)
    print("Klaar.")


if __name__ == "__main__":
    try:
        main()
    except Onbekend as fout:
        sys.exit(str(fout))
