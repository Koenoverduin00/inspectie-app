# BaasOverBuiten

Web-app voor het **registreren** van civieltechnische objecten (bruggen, viaducten, duikers, sluizen, kademuren,
wegvakken, …) en het **inspecteren** ervan volgens de systematiek van NEN 2767. De app werkt volledig in de browser,
ook **offline in het veld**, synchroniseert tussen pc en telefoon, en is te installeren op telefoon of tablet (PWA).

## Projecten, GIS en taken

- **Projecten** – na het openen kies je eerst een project; elk project heeft een eigen inhoud (objecten, GIS-lagen,
  inspecties, werkzaamheden, taken en foto's). Wisselen kan via de projectnaam in de kop.
- **Afbeelding op de projecttegel** (v277, v278) – een beheerder kiest in **Project bewerken → Algemeen** onder
  *Afbeelding op de projecttegel* een foto, bijvoorbeeld van het gebied, een kunstwerk of het logo van de
  opdrachtgever. In het overzicht staan geen knoppen hiervoor.
  - De afbeelding past zich aan de tegel aan (`background-size: cover`). De tegel blijft dus even groot als een tegel
    zonder afbeelding. De tekst staat wit op een donker waas, zodat hij op elke foto leesbaar blijft.
  - Naast het voorbeeld van de tegel staan:
    - **Uitsnede**: welk deel van de foto in beeld is (*Bovenkant*, *Midden* of *Onderkant*);
    - **Andere afbeelding**: vervangt de foto;
    - **Afbeelding verwijderen**: haalt de foto weg.
  - Alles wordt pas vastgelegd met **Opslaan**. Een vervangen of verwijderde afbeelding wordt dan opgeruimd.
  - De afbeelding wordt verkleind (max. 1600 px, JPEG) en is een gewone foto van het project (store `fotos`, soort
    `projecttegel`, veld `tegelFotoId` op het project). Hij gaat dus via de fotosynchronisatie naar de server en
    andere toestellen halen hem op zodra ze de projectenpagina openen. *Foto's van andere projecten verwijderen* laat
    tegelafbeeldingen staan.
  - Test: `tests/e2e/projecttegel.e2e.test.mjs`.
- **Toegang per project** – *beheerders* (tabel `teamleden` in Supabase) maken projecten aan en zien alles.
  *Projectleden* (e-mailadressen in de ledenlijst van een project) zien alleen hun eigen projecten. Dit wordt in de
  database afgedwongen met Row Level Security, ook voor foto's.
- **GIS inladen – één keer, daarna bijwerken** (*Kaart & GIS* → *GIS inladen*). Het areaal laad je eenmalig in;
  werkpakketten, inspecties en taken koppel je daarna aan die objecten. Sleep één of meer bestanden in het vak:
  GeoPackage (.gpkg, **alle lagen tegelijk**), Shapefile (.zip) of GeoJSON. De app doet de rest:
  - een laag met vlakken, lijnen én punten wordt automatisch gesplitst in drie lagen;
  - **naam van de objecten uit een kolom**: per laag kies je zichtbaar uit welke kolom de naam komt (bijv. `omschrijving` of
    `straat`), eventueel *aangevuld met* een tweede kolom (bijv. huisnummer), met voorbeeldwaarden. Zonder keuze wordt het
    *laagnaam + nummer*. **Ook achteraf**: bij *Kaart & GIS* staat per laag de knop **Naam**; kies de kolom(men), bekijk vooraf
    welke namen veranderen ("nu → wordt") en pas toe. Objecten zonder waarde in die kolom houden hun naam; codes, koppelingen en
    registraties blijven staan. De keuze wordt bij de laag bewaard en gebruikt bij een volgende versie van het bestand;
  - **objecttype uit een kolom (verplicht)**: per laag kies je de kolom waarin het type staat (bijv. `beheertype`);
    elk object krijgt de waarde uit die kolom, met de gevonden waarden en aantallen als controle. Een herkenbare
    kolom (type, objecttype, beheertype, categorie, soort…) is al voorgeselecteerd. Heeft het bestand geen
    typekolom, dan kies je bewust *Geen kolom: één vast type* (voorgevuld op basis van de laagnaam). Zolang een
    laag geen typekolom heeft, kan er niet worden ingeladen. Bij bijwerken wordt de gekozen kolom onthouden;
  - coördinatenstelsel (RD New, WGS84, Web Mercator), codekolom (een kolom met unieke waarden; anders automatisch
    nummeren) en naamkolom worden herkend; aanpassen kan onder *Instellingen*, maar is zelden nodig;
  - features zonder geometrie of met ongeldige coördinaten worden overgeslagen en gemeld; ligt de data buiten
    Nederland, dan krijg je een waarschuwing; vooraf zie je alles op een voorbeeldkaart;
  - **een al ingeladen laag wordt herkend** (zelfde bestand, of ≥ 50% dezelfde codes/geometrieën) en standaard
    *bijgewerkt* in plaats van dubbel ingeladen: ongewijzigd / bijgewerkt / nieuw / vervallen. Objecten behouden hun
    id, dus gekoppelde inspecties, werk en werkpakketten blijven intact; vervallen objecten met historie worden
    nooit verwijderd maar los gemaakt;
  - een laag wordt pas opgeslagen als al zijn objecten er zijn (geen halve lagen bij een fout).
  Per laag op de kaart: **↻** = nieuwere versie van het bestand inladen, **🗑** = verwijderen.
- **Taken** komen uit: zelf geplande taken (met prioriteit, deadline en toewijzing aan een projectlid, ook doorgezette
  bevindingen) en objecten in actieve werkpakketrondes. **Geen inspectie-interval per object**: een object kan meerdere soorten
  inspecties hebben (schouw, NEN 2767, BVC, …), elk met een eigen frequentie. Wanneer er geïnspecteerd wordt, volgt dus altijd uit de
  werkpakketten en hun rondes. Het veld *Inspectie-interval*, de planning *verlopen / binnenkort / nooit*, de dashboardtegel *Inspectie
  verlopen*, het blok *Inspectieplanning* en het planningfilter bij objecten zijn weg. De objectpagina toont onder *Conditie en
  inspecties* in welke werkpakketten het object zit, met de actieve of eerstvolgende ronde. Alleen de BVC geeft per boom nog de
  volgende controle volgens het protocol (ter info, geen taak). Een eerder ingevuld interval blijft in de gegevens staan, maar doet niets.
- **Bevindingen worden niet vanzelf een taak.** Bij een inspectie staat per gebrek (en per BVC-maatregel en
  STOWA-waarneming) de knop **➜ Als taak**, plus **Alle open bevindingen als taak**; in het maatregelenoverzicht
  een kolom *Taak*, een filter *nog geen taak / doorgezet* en **Zichtbare als taak**. Bij doorzetten stelt de app
  prioriteit en deadline voor op basis van de urgentie (direct → hoog, binnen 7 dagen; 3 maanden → hoog; 1 jaar →
  normaal, …) en kies je eventueel een uitvoerder. De taak verdwijnt zodra de maatregel is uitgevoerd.
  Per project kan **Alle bevindingen automatisch als taak** aan (projectinstellingen); standaard staat dat uit.
- **Logisch nu** (telefoon) – taken gesorteerd op urgentie én afstand tot je huidige locatie; sta je in een vlak, dan
  zegt de app dat en komen de taken van dat vlak bovenaan. Eén urgentiestap weegt even zwaar als 750 m afstand.
  Een taak aantikken opent direct het juiste formulier; na opslaan staat de taak op gereed.
  De vette titel is de naam van het werkpakket; daaronder staan de werkpakketcode, de ronde en het object.

## Werkpakketten

**Wie ziet welke werkpakketten?** Op de pc ziet een **beheerder alle werkpakketten** van het project (net als in de planning),
ook als ze aan anderen zijn toegewezen; andere gebruikers zien alleen de pakketten die aan hen zijn toegewezen (of aan iedereen).
Boven de lijst staan een **zoekveld** (code of naam, bijv. *OHA-0152*), een **statusfilter** en voor beheerders de keuze
*Alle werkpakketten* / *Aan mij toegewezen*; de keuze wordt onthouden. Op de telefoon kies je op de kaart zelf tussen
*Aan mij toegewezen* en *Alle actuele*.

**Referentie opdrachtgever:** bij een werkpakket (naast de pakketcode) en bij een afroep vul je de referentie van de
opdrachtgever in, bijv. een opdracht-, bestel- of meldingsnummer. Die staat op de pakketpagina (*Ref. …*) en komt mee in
de API (`api_taken`, kolom `referentie`: die van de afroep, anders die van het pakket). Bij het bewerken van een pakket
blijven gegevens van rondes die het formulier niet toont (afronding, herstel, afroep, referentie) bewaard.

Structuur: **werkpakket → rondes (taken) → objecten**. Een werkpakket is het contractonderdeel op een vaste set
objecten (bijv. *WP-2027-001 Groenonderhoud Park Zuid*); de rondes zijn de keren dat er iets gebeurt
(*R1 Maaien april*, *R2 Maaien juni*, *R3 Schouw*), elk met eigen soort, periode, status en voortgang.

- **Objecten koppelen** – objecten horen bij het pakket en een ronde geldt standaard voor álle objecten van het
  pakket. Alleen als een object maar in één ronde mee moet, geef je een *deelselectie* op (via Excel: kolom
  *Alleen in ronde*). Zo hoef je niets dubbel in te voeren en blijft een extra ronde één regel werk.
- **Samenstellen (pc)** – pakketcode (vaste sleutel, automatisch `WP-jjjj-nnn`), naam, uitvoerders, instructie en
  flora/fauna-vrijgave; daaronder de rondes (**＋ Ronde**) en de objecten via filter-dropdowns (GIS-laag,
  objecttype, kenmerk + waarde, conditie, planning, zoeken).
- **Voortgang per ronde** – een object is *gedaan* zodra er vanuit die ronde een werkzaamheid of afgeronde
  inspectie is vastgelegd; uitvoerders kunnen een object *overslaan* met verplichte reden. Het pakket toont het
  totaal over alle rondes, de detailpagina een tabel met per ronde de voortgang en de knop *Actief / Afronden*.
- **Verkeerde onderhoudsactiviteit** – bij overslaan kan de uitvoerder kiezen voor *Verkeerde onderhoudsactiviteit
  gekoppeld*. Het venster noemt de activiteit van het werkpakket en vraagt verplicht welke activiteit er wél nodig is
  (eerst de activiteiten uit de werkpakketten van het project, dan alle activiteiten, plus *Geen onderhoud nodig* en
  *Weet ik niet*). Dit wordt bewaard bij het overgeslagen object (`juisteActiviteit`, `gekoppeldeActiviteit`) en overal
  getoond als "Verkeerde onderhoudsactiviteit gekoppeld → Snoeien". Het rondevenster (planning/werkpakket) toont de
  beheerder bovenaan een oranje melding met deze objecten en een knop om ze in de objectenlijst te tonen.
- **Functies per project** – de basis staat altijd aan (objecten en GIS, werkpakketten met rondes, werkzaamheden,
  schouw en inspecties incl. NEN 2767, taken, dashboard, personen, rapporten en exports). De uitgebreide functies zet
  een beheerder aan of uit bij het maken van een project (snelkeuze *Basis*, *Beheer en onderhoud*, *Alles* of zelf
  kiezen) en later bij **Instellingen → Functies** (`js/functies.js`):
  - *Plannen en sturen*: Planning, Werk op afroep, Bestekposten en hoeveelheden;
  - *Uitvoering*: Storingen- en gebrekenregister, Koppelschema en doorzetbak, Scopebeheer;
  - *Assets*: Decompositie, Eisen en eisendossier;
  - *Specialistisch*: Flora en fauna, Boomveiligheid (BVC), Waterkeringen (STOWA).

  Wat uit staat verdwijnt voor iedereen in het project uit menu, tabbladen, tegels, knoppen en formulieren (centraal:
  alle links naar de pagina's van de functie en elementen met `data-fn`), en een directe link toont "… staat uit".
  Uitzetten verwijdert niets; aanzetten maakt alles weer zichtbaar. Zonder Planning kies je de startdatum per ronde in
  het werkpakket; zonder Decompositie wordt overal per bouwdeel afgemeld; koppelschema en scope worden dan niet
  verwerkt. Projecten van vóór deze instelling hebben alles aan; *Voorbeelddata laden* zet alles aan.
- **Feitje van de dag** – op de Vandaag-pagina (telefoon) staat een leuk weetje dat uit de projectgegevens wordt berekend
  (`js/feitjes.js`): de vlakken samen in voetbalvelden, de lijnen in rondjes atletiekbaan of Domtorens, het grootste vlak,
  het meest voorkomende objecttype, de drukste dag, het populairste object, hoeveel mensen meewerkten, vroege vogels
  (vóór 7 uur), foto's als fotoalbum, manuren in werkweken, gevonden en opgeloste gebreken en de oplostijd van storingen.
  Alleen feitjes waarvoor genoeg gegevens zijn verschijnen; elke dag een ander (voor het hele project hetzelfde), met
  *Nog een feitje* om verder te bladeren.
- **Telefoon** – alleen *actieve* rondes verschijnen. Zijn er meer tegelijk actief, dan kies je eerst de ronde.
  De ronde opent met een kaart (oranje = te doen, groen = gedaan, grijs = overgeslagen, blauw = jij), de lijst op
  afstand en **Volgende dichtbij**; na opslaan ga je terug naar de ronde. Open objecten staan ook in *Logisch nu*.
- **＋ Volgende ronde** voegt een ronde toe aan hetzelfde pakket (*Maaironde 3* → *Maaironde 4*); **CSV** en
  (bij BVC) **SUF-BVC** exporteren de gekozen ronde.

### Werkpakketten via Excel (grote onderhoudscontracten)

Op *Werkpakketten* staan drie knoppen: **📥 Excel-sjabloon**, **📤 Naar Excel** (alle pakketten, om te bewerken
en terug te laden) en **📂 Excel inladen**. Het `.xlsx`-bestand is zo gemaakt dat je alleen kunt invullen wat
gevraagd wordt:

| Blad | Eén regel per | Invullen |
|---|---|---|
| Werkpakketten | pakket | pakketcode (uniek), naam, uitvoerder 1–3 (keuzelijst projectleden), vrijgave Ja/Nee, instructie |
| Rondes | ronde | pakketcode (keuzelijst), rondenr (heel getal, uniek per pakket), naam, soort → werk-/inspectiesoort (afhankelijke keuzelijst), start, gereed (≥ start), status |
| Objecten | object of laag | pakketcode, objectcode (keuzelijst) **of** een hele GIS-laag, optioneel *Alleen in ronde* |

- Keuzelijsten komen uit het project (objecten, lagen, leden, werk- en inspectiesoorten); ongeldige waarden en
  datums worden in Excel direct geweigerd. Grijze kolommen (rondecode, objectnaam, type, laag, controle met ⚠)
  rekenen zichzelf uit. De bladen zijn beveiligd (zonder wachtwoord): alleen de witte invoerkolommen zijn
  bewerkbaar, de lijsten staan op een verborgen blad.
- Bij inladen controleert de app alles opnieuw en toont een overzicht per pakket (*nieuw / bijwerken*, rondes,
  objecten +/−) met fouten per blad en rij. Opslaan kan pas als er geen fouten meer zijn.
- Bijwerken gaat op pakketcode; R1 in het bestand blijft R1 in de app (registraties blijven gekoppeld). Pakketten
  die niet in het bestand staan en rondes worden nooit via Excel verwijderd. Optie (standaard aan): objecten die
  niet meer in het bestand staan uit het pakket halen, **behalve** objecten die al gedaan of overgeslagen zijn.

- De kaartbibliotheek (Leaflet) wordt meegeleverd, zodat de objecten ook zonder bereik op de kaart staan; alleen de
  achtergrondkaart heeft internet nodig.

### Resultaten van inspecties bekijken en exporteren

- **Inspectie openen** – oordeel bovenaan (conditie of boomveiligheidsklasse), een **kaartje** met de ligging van
  het object (overige objecten van de laag lichtgrijs), coördinaten en een navigatielink. Gebreken staan als
  overzichtelijke kaarten met kenmerken (ernst, intensiteit, omvang, urgentie, raming), waarneming en maatregel
  naast elkaar, en de foto's per gebrek in een galerij (klik = vergroten).
- **📊 Resultaten naar Excel** – vanuit een ronde van een werkpakket (bijv. *R1 van de bomeninspectie*: álle
  objecten van die ronde, ook open en overgeslagen) of vanuit *Inspecties* (de inspecties die je gefilterd hebt).
  Bladen: *Overzicht* (aantallen), *Resultaten* (één regel per object met oordeel in kleur, datum, inspecteur,
  maatregelen, volgende inspectie, BVC-gegevens, eigen velden, RD- en GPS-coördinaten), *Gebreken*, *Maatregelen*
  en optioneel *Foto's* (miniaturen per object en gebrek).

## Veldversie (telefoon)

- **Onderbalk met drie knoppen**: *Vandaag* (startscherm, werkpakketten, registreren), *Kaart* en *Ik* (account, foto's en opslag).
- **Kaart**: alle objecten van jouw actieve rondes (oranje = te doen, groen = gedaan, grijs = overgeslagen) met je eigen
  locatie. Tik op een object voor **▶ Start**, **⏭ Overslaan** of **🧭 Navigeer erheen** (opent de routeplanner).
- **Meerdere werkpakketten op één locatie**: staat een object in meer dan één actieve ronde, dan toont de kaart een
  badge met het aantal en meldt het kaartvenster *"2 werkpakketten op deze locatie"*. Met **Afmelden op deze locatie**
  open je een scherm met één regel per werkpakket. Elke regel meld je bewust los af: **Gereed melden** (bij een gedeeltelijk
  gedaan object **Volledig klaar melden**; bij een inspectie **Inspecteren**) of **Overslaan**. Gereed melden kan **alleen via het
  formulier** dat bij het werkpakket hoort: de knop opent dat formulier voor dit object en deze ronde; er is geen snel afvinken zonder
  formulier. Bij werk in delen staat er ook **Deels gedaan** (ook via het formulier). Na opslaan kom je terug op dit scherm
  zolang er op de locatie nog iets open staat. In de lijst *Nog te doen* staat bij zo'n object een label.
- **Statusregel** onder de kop: *✓ Alles verstuurd*, *⏳ 3 registraties wachten*, *📴 Offline – alles wordt bewaard*,
  *🔑 Niet ingelogd* of *⚠️ Versturen lukt niet*. Tik erop voor details.
- **Na opslaan** een groene bevestiging met het object en de knop **▶ Volgende** (volgend object dichtbij).
- **Minder keuzes**: maar één project → geen projectkeuze; *Flora & fauna vrijgave* staat er alleen als een actief pakket
  een vrijgave vereist (of er nog een concept open staat); uitvoerders zien alleen de pakketten die aan hen zijn toegewezen.
- **Installeren**: het startscherm legt uit hoe je de app op het beginscherm zet (iPhone: Deel → Zet op beginscherm;
  Android: knop *Installeren*). Met *Later* verdwijnt de uitleg 14 dagen.

## Logboek per object (pc)

Klik op de **objectenkaart** op een object: rechts naast de kaart opent het **logboek**, de volledige geschiedenis als
tijdlijn (nieuwste eerst, per maand): uitgevoerd onderhoud (met beoordeling), inspecties (met oordeel en open
maatregelen), afroepen, overgeslagen bezoeken (met reden) en flora- en fauna-vrijgaven, met datum, wie, werkpakket/ronde
en een link naar de registratie. Filteren op soort en jaar, en exporteren naar CSV. Hetzelfde logboek staat onderaan de
objectpagina.

## Bevestiging na vastleggen

Na het vastleggen van een werkzaamheid, inspectie (NEN, waterkering, boomcontrole), vrijgave, overslaan, "Gereed" op locatie of een afroep
verschijnt een duidelijke bevestiging met een groot groen vinkje, wat er is vastgelegd en op welk object. Daaronder staat of het al is opgestuurd:

- **Opgestuurd – staat klaar om te worden goedgekeurd** (online en verzonden);
- **Bewaard op dit toestel**, met de reden: geen verbinding (wordt automatisch opgestuurd), niet ingelogd, of opsturen lukt nu niet (de app probeert het opnieuw).

De bevestiging sluit na enkele seconden vanzelf, of met **OK** / een tik ernaast. Een concept geeft alleen een korte melding ("nog niet ingediend").

## Goedkeuren: inbox

Elke registratie van uitgevoerd werk en elke afgeronde inspectie krijgt een beoordelingsstatus:
**Ingediend** → **Goedgekeurd** (of **Afgekeurd** met een reden). Concepten worden nog niet ingediend.

- **Inbox** (menu, met teller): alles wat op beoordeling wacht. Goedkeuren of afkeuren per regel of in één keer voor
  een selectie; mappen *Te beoordelen*, *Afgekeurd* en *Goedgekeurd (30 dagen)*.
- **Eén regel per element.** Wordt een werkpakket per element (of beheerobject/systeemdeel) afgemeld, dan komen alle
  bouwdelen van dat element samen op één regel, met het element en het aantal bouwdelen. Goedkeuren of afkeuren geldt
  dan voor alle bouwdelen. Zijn er meerdere elementen tegelijk afgemeld, dan krijgt elk element een eigen regel. Losse
  objecten (ook als je er meerdere tegelijk afmeldt) blijven elk een eigen regel. De registraties onthouden daarvoor
  bij welk element ze horen (`batch.groep`); oudere registraties worden via de decompositie herkend.
- **Werkpakket voorop**: de vette titel van een regel is de naam van het werkpakket (bijv. *WP-003 Klein onderhoud
  kunstwerken · R1*); de soort werk of inspectie en de omschrijving staan eronder. Zo ook op de detailpagina van een
  werkzaamheid of inspectie (en rechts in de gesplitste inbox): titel = werkpakket, daaronder soort · datum · object.
  Zonder werkpakket (storing, calamiteit) blijft de soort de titel.
- **Filters per kolom**: onder elke kolomkop een filter (datum, registratie of soort, object/element, werkpakket,
  uitvoerder, ingediend/beoordeling), plus zoeken over alles. De filters blijven staan na goedkeuren; *Filters wissen*
  zet ze terug.
- **Scherm splitsen** (knop rechtsboven): het scherm splitst. Links de lijst, rechts de inhoud van de gekozen
  registratie met *Goedkeuren*, *Afkeuren* en *Openen* (hele pagina). Na beoordelen gaat het paneel direct door naar
  de volgende regel; met ↑/↓ (of de pijlknoppen) loop je door de lijst. De keuze wordt per apparaat onthouden; op een
  smal scherm staat het paneel onder de lijst. Getest in `tests/e2e/inbox.e2e.test.mjs`.
- **Afkeuren** vraagt altijd een reden. De medewerker ziet afgekeurde registraties bovenaan zijn startscherm op de
  telefoon, met de reden; in het formulier staat de reden bovenaan. Na opslaan is de registratie opnieuw ingediend.
- Op de detailpagina van een werkzaamheid of inspectie staat de beoordeling (wie, wanneer, opmerking) met de knoppen.
- Beoordelen mogen beheerders, en projectleden met het recht **Goedkeuren** (Werkpakketten → Toewijzen; standaard uit).
- Registraties van vóór deze functie gelden als goedgekeurd. Voortgang en dashboard tellen ingediend werk al mee.

Het overzicht *Werkzaamheden* toont geen uren en aantal foto's meer; de kolom Status toont de beoordeling.

## Planningsbord: overzichtelijke opmaak

- **Eén werkbalk**: *Bewerken* · ◀ *Vandaag* ▶ · *Weken / Maanden / Jaar* · periode · soort · zoeken, alles even hoog.
- **Meldingen als labels** onder de werkbalk in plaats van gele balken: *Alleen bekijken* (uitleg bij aanwijzen; `#plan-slot`),
  *N rondes nog niet ingepland*, *N rondes buiten 2026 verborgen · alle jaren tonen* (zet de periode direct op *Alle jaren*), en in
  bewerkmodus hoe je sleept.
- **Namenkolom verslepen**: sleep de rand rechts van *Werkpakket / ronde* (in de kop) om de kolom breder of smaller te maken
  (160–720 px), ook met de pijltjestoetsen; dubbelklik maakt hem passend voor de langste naam (nog eens: terug naar 300 px). De breedte
  wordt per apparaat onthouden. Bij aanwijzen van een ronde zie je ook altijd de volledige naam.
- **Filter op soort werk**: met de knop *Soort werk* vink je één of meer werksoorten (zoals ingesteld bij het project) en/of inspectiesoorten aan; het bord toont dan alleen de rondes van die soorten. Achter elke soort staat hoeveel rondes er in de gekozen periode zijn; *alle* vinkt een hele groep aan of uit, *Alles tonen* wist het filter. Werkt samen met *Werk en inspecties*, de periode en het zoekveld. De keuze wordt per project op dit apparaat onthouden en staat als regel boven het bord (*Alleen: …*).
- **Rijen**: kolom met namen standaard 300 px breed. Pakketnamen lopen over twee regels in plaats van af te breken, met de volledige naam bij
  aanwijzen. Rondes springen iets in onder hun pakket en lichten op bij aanwijzen.
- **Raster lichter**: dunne weeklijnen, zachte maandvlakken en een rood label *Vandaag*. De weeknummers volgen ISO 8601 (2026 heeft
  week 53). De legenda staat onder het bord.

## Planning wijzigen met bevestiging

**Eerst op Bewerken.** Het planbord staat standaard op slot: balken kun je niet per ongeluk verschuiven. Klik op
**Bewerken** om te slepen, randen te verlengen of in te plannen, en op **Klaar met bewerken** om weer op slot te zetten.
Elke keer dat je de planning opent, staat hij weer op slot. Klikken op een balk opent de ronde zoals altijd.

Elke wijziging door slepen op het planbord (verplaatsen, randen verlengen/inkorten, een periode trekken of in een lege rij
klikken) vraagt eerst bevestiging: het venster toont de oude en de nieuwe periode en waarschuwt extra als de ronde al
actief of afgerond is, er al objecten zijn afgemeld, het om een afroep gaat (gereed vóór verandert) of de nieuwe einddatum
in het verleden ligt. Bij *Annuleren* springt de balk terug.

## Werk op afroep (niet vooruit te plannen)

Niet al het werk is vooraf te plannen: correctief onderhoud, werk na afstemming met de opdrachtgever, na een melding of
na een storm. Daarvoor heeft elk werkpakket een **planningswijze**:

- **Vooraf gepland** – rondes met data (zoals voorheen).
- **Op afroep** – het pakket staat klaar als structuur: objecten, uitvoerders, instructie, soort werk en een standaard
  **reactietijd**. Er wordt niets vooruit gepland. Is er werk nodig, dan maakt de beheerder een **afroep** (knop
  *＋ Afroep* op het pakket, in de planning of op de objectpagina): aanleiding, reden (afstemming opdrachtgever, melding,
  storm, schade, calamiteit…), objecten (lijst of kaart), *gereed vóór* (standaard vandaag + reactietijd), toelichting en
  eventueel **spoed**. De afroep staat direct bij de uitvoerders op de telefoon (spoed bovenaan) en als balk A1, A2… in
  de planning; voortgang, toewijzen en "op schema" werken net als bij rondes.

In de projectgegevens leg je de **planningswijze van het contract** vast (vooraf gepland, op afroep of gemengd); dat is de
standaard voor nieuwe werkpakketten. De planning toont pakketten op afroep in een apart blok *Op afroep*. Bij een
Excel-import blijven de afroepen van een pakket op afroep ongemoeid.

## Nieuw project in stappen

Een nieuw project (en een project bewerken) gaat in vijf stappen, met bovenaan een stappenbalk waarop je terug kunt
klikken: **Algemeen** (projectnaam, projectnummer, geplande einddatum en opdrachtgever verplicht, omschrijving) → **Functies** → **Team en rollen** →
**Werkwijze** → **Controleren**. Volgende kan pas als de stap compleet is; bij bewerken spring je vrij tussen de stappen
en kun je op elke stap opslaan. Op de telefoon toont de balk genummerde rondjes met "Stap 3 van 5: …".

- **Geplande einddatum:** vanaf die datum is het project gearchiveerd (uitlegknopje ?): het staat dan onder
  *Gearchiveerde projecten* in de projectenlijst en wordt niet meer automatisch gekozen. Alles blijft bewaard.
- **Functies:** met uitleg welke vorm van het programma bij welk soort contract past (Basis, Beheer en onderhoud, Alles).
- **Team en rollen:** zoeken op naam of e-mail in je andere projecten; bekende gegevens (naam, organisatie, rol) worden
  overgenomen (opdrachtgevers worden daarbij niet voorgesteld). Per regel naam, e-mailadres, organisatie (opdrachtnemer,
  **onderaannemer** of opdrachtgever) en rol. Rollen zijn vaste sets rechten: *Uitvoerder en inspecteur*, *Uitvoerder*, *Inspecteur*,
  *Werkvoorbereider* (ook goedkeuren en planning bewerken); een opdrachtgever kijkt mee via het dashboard. Per persoon
  en per werkpakket aanpassen blijft mogelijk bij Toewijzen; afwijkende rechten tonen dan als *Eigen rechten*.
  Controle op ongeldige en dubbele e-mailadressen.
- **Werkwijze:** planningswijze met uitleg die meewisselt met de keuze (alleen als Werk op afroep aan staat), kosten en uren
  met per keuze vier voorbeelden van waar het doorwerkt (formulier, dashboard, rapport, export; grijs als het uit staat),
  planning vastzetten met uitleg wat er gebeurt als het niet is aangevinkt, voortgang en goedkeuring,
  planning (alleen als Planning aan staat), BVC-locatie (alleen als BVC aan staat) en bevindingen als taak, als
  keuzekaarten in plaats van keuzelijsten.
- **Controleren:** alles op een rij met per onderdeel *Wijzigen*.
- Keuzelijsten in de hele app knippen lange teksten af vóór het pijltje (niet meer over het pijltje of buiten het vak).
- Getest in `tests/e2e/project.e2e.test.mjs` (stappen, controles, team en rollen, bewerken; geen tekst buiten knoppen
  en geen zijwaarts scrollen op pc, tablet en telefoon).

## Project inrichten (stappenplan)

Na het aanmaken van een project opent het stappenplan. Stap 1 (Projectgegevens) staat dan al op groen, want die is bij het
aanmaken ingevuld. De stap voor het fotoformaat is weg: foto's zijn altijd **Compact** (1280 px, ± 150 kB) en dat is niet in
te stellen. Bij *Objecten inladen* staat als tip dat de GIS-bestanden een directe koppeling met het contract of de
werkomschrijving moeten hebben; bij *Werkpakketten* en *Rondes inplannen* staat uitgelegd wat een **ronde** is.


Na het aanmaken van een project opent het **stappenplan** (ook via de balk op het dashboard en *Project inrichten*).
Tien stappen, met per stap *wat je nodig hebt*, *zo gaat het snel* en *zo doe je het goed (voor later)*; de app ziet zelf
welke stappen klaar zijn:

1. Projectgegevens · 2. Objecten inladen (GIS) · 3. Categorieën controleren · 4. Extra formuliervelden (optioneel) ·
5. Foto's en instellingen (optioneel) · 6. Personen uitnodigen · 7. Werkpakketten aanmaken · 8. Rondes inplannen ·
9. Toewijzen en rechten · 10. Proefregistratie in het veld (optioneel)

De nadruk ligt op categorieën: objecttype en kenmerken consistent in het GIS-bestand, keuzelijsten in plaats van vrije
tekst, vaste pakketcodes en werksoorten uit de lijst, zodat filteren, dashboards en exports later direct kloppen.
Optionele stappen kun je overslaan, en een stap die de app niet kan herkennen markeer je zelf als klaar. Zolang je vanuit
het stappenplan aan het inrichten bent, staat bovenaan elke pagina een balk *Terug naar het stappenplan*.

## Personen uitnodigen (pc, alleen beheerders)

Onder **Instellingen → Personen** voegt een beheerder medewerkers toe: e-mailadres, naam en de projecten waar ze bij
mogen. Met *Uitnodiging per e-mail versturen* krijgt de persoon een mail met een inloglink. Wie op de link klikt is
direct ingelogd en krijgt een welkomstscherm om een wachtwoord in te stellen (of *Later*). In de lijst zie je per persoon
de projecten en wanneer/door wie de uitnodiging is verstuurd, met **Opnieuw**, **Projecten** en **Verwijderen**.

Alleen beheerders zien de pagina en kunnen de ledenlijst van projecten wijzigen (afgedwongen door de RLS-regels in
Supabase). Beheerders zelf (toegang tot alle projecten) staan in de tabel `teamleden`.

**Account en wachtwoord.** De kolom **Account** laat per persoon zien of hij al in het systeem zit: *Geen account* (nog nooit
aangemeld), *Nog nooit ingelogd* (uitgenodigd of account aangemaakt, maar nog niet ingelogd) of *Actief* met de datum en tijd van
de laatste keer inloggen. **Wachtwoorden zijn niet in te zien**, ook niet door een beheerder: Supabase bewaart alleen een
versleutelde (gehashte) versie. Is iemand zijn wachtwoord vergeten, gebruik dan **Wachtwoord resetten**: de persoon krijgt een
mail met een link om zelf een nieuw wachtwoord in te stellen. Voor de kolom Account is eenmalig het script
[`006_accountstatus.sql`](supabase/006_accountstatus.sql) nodig (een functie die alleen beheerders de accountstatus geeft,
zonder wachtwoorden); zolang dat niet is uitgevoerd, staat er een melding op de pagina.

**Eenmalig instellen in Supabase**
1. *Authentication → Emails → SMTP Settings*: stel een eigen mailserver in (bijv. het SMTP-account van je organisatie of
   een dienst als Postmark, Brevo of SendGrid). Zonder eigen SMTP verstuurt Supabase maar enkele mails per uur en alleen
   naar leden van het Supabase-team, dus dan komen uitnodigingen niet aan.
2. *Authentication → URL Configuration*: Site URL én Redirect URL = het adres van de app.
3. *Authentication → Emails → Templates*: pas de sjablonen **Magic Link** en **Confirm signup** aan naar een
   uitnodiging, bijvoorbeeld onderwerp *"Uitnodiging BaasOverBuiten"* en tekst *"Je bent uitgenodigd voor de app
   BaasOverBuiten. Klik op de knop om in te loggen: {{ .ConfirmationURL }}"*.
4. *Authentication → Sign In / Providers*: laat *Allow new users to sign up* aan staan (nodig om het account bij de
   uitnodiging aan te maken). Toegang tot gegevens krijgt alleen wie in een project of in `teamleden` staat.

## Toewijzen: wie ziet en doet wat (pc, alleen beheerders)

**Werkpakketten → Toewijzen** toont één raster: personen tegenover de lopende werkpakketten.
- Tik op een vakje om iemand een werkpakket te laten zien of niet. Per pakket: **Alle** / **Geen**; per persoon:
  **Niets tonen**. Onder elke naam staat precies wat die persoon nu op zijn telefoon ziet.
- **Strikte toewijzing** (per project): medewerkers zien alléén wat aan hen is toegewezen; een pakket zonder toewijzing
  ziet niemand. Uit = een pakket zonder toewijzing is voor iedereen in het project.
- **Wat mag iemand doen**: per persoon *Werk registreren*, *Inspecteren*, *Overslaan*, *Flora & fauna* en *Incident melden*.
  Zonder recht verdwijnen de knoppen en schermen; ook een directe link wordt geweigerd.
- Een medewerker zonder toegewezen pakket ziet op zijn startscherm: *"Er is op dit moment geen werkpakket aan jou
  toegewezen."* Een pakket van een ander openen via een link geeft een melding.

Beheerders zien altijd alles. De server (RLS) dwingt de toegang per project af; binnen een project regelt de app welke
werkpakketten en knoppen iemand ziet.

## Inloggen (pc en telefoon)

Zodra de online synchronisatie is ingesteld, start **BaasOverBuiten** op pc én telefoon met een inlogscherm over het
volledige scherm, zonder menu's. Op het scherm staan alleen:
- het e-mailadres (dat wordt onthouden);
- het wachtwoord, met een oogje om het te tonen;
- de knop **Inloggen**;
- de link **Wachtwoord vergeten?** naast het wachtwoordveld. Die stuurt een herstelmail en meldt daarna "Check je
  mail".

Er is **geen** optie om een account of project aan te maken, en ook niet om zonder account te werken. Nieuwe
gebruikers krijgen een uitnodiging van de beheerder (Personen → Uitnodigen); onderaan het scherm staat dat ook.
Na uitloggen (vanaf elke pagina, pc en telefoon) of een verlopen sessie ga je meteen terug naar dit scherm.
Na het inloggen kom je altijd eerst op de **projectenpagina**, ook als je via een andere link binnenkwam.
**Wachtwoordeisen** (v275): een nieuw wachtwoord (uitnodiging, wachtwoord vergeten) moet minimaal **10 tekens** hebben, met
een **kleine letter**, een **hoofdletter** en een **cijfer**. Dit staat op de server (Supabase → Authentication →
Providers → Email: *Minimum password length* 10, *Password requirements* "Lowercase, uppercase letters and digits") en de
app controleert het vooraf (`wachtwoordTekorten` in `js/utils.js`), met de eisen onder het invulveld. Bestaande, kortere
wachtwoorden blijven werken tot iemand ze wijzigt; het inlogscherm controleert alleen dat er iets is ingevuld.
Zodra het inloggen gelukt is, verdwijnt het blauwe inlogscherm meteen en staat er *Laden…* tot de projectenpagina klaar
is (eerder bleef het blauwe inlogblok onder de menubalk staan zolang de eerste synchronisatie de pagina ophield; v274).
Open je daar een project, dan krijg je **geen introductie** als het project al is ingericht.
- De balk *Project inrichten – volgende stap* verschijnt alleen zolang nog niet alle **verplichte** stappen zijn gedaan, en
  het project nog niet in gebruik is (objecten, werkpakketten en registraties). Optionele stappen blijven te vinden in
  het stappenplan.
- Staat het project nog niet op dit apparaat, dan toont het dashboard eerst *Projectgegevens ophalen…*, in plaats van
  *Project inrichten* bij een (nog) leeg project. Na het ophalen volgt meteen het dashboard; mislukt het ophalen, dan is
  er een knop *Opnieuw proberen*.
De link uit de herstelmail opent het scherm *Nieuw wachtwoord*.

> Zet in Supabase onder *Authentication → URL Configuration* de **Site URL** (en eventueel een Redirect URL) op het
> adres van de app, bijv. `https://<gebruiker>.github.io/inspectie-app/`, anders wijzen de links in de mails naar localhost.

## Dashboard: sturen op de uitvoering

**Kaartvenster en aanwijzen (alle objectkaarten):** met de muis boven een object licht het op (dikkere rand, punt iets groter)
en verschijnt een kaartje met kleurstip, code, naam en type. Een lange naam loopt door op de volgende regel (hoogstens
300 px breed), en bij een object aan de rand schuift het kaartje op zodat het altijd helemaal binnen de kaart staat. Klik je, dan opent een venster met de code als label, de naam en het
type, de conditie (met datum van de laatste inspectie, of *Nog niet geïnspecteerd*), per werkpakket een regel met de ronde en de
status als gekleurd label (*Te doen*, *Gedaan*, …) en de knop **Object openen →**. Ook in het donkere thema.

Bovenaan schakel je tussen twee weergaven; de keuze wordt per apparaat onthouden.

- **Opdrachtnemer** – *Uitgevoerde werkzaamheden* staat groot bovenaan: aantal en uren deze week (met trend t.o.v. vorige week),
  een weekgrafiek van de laatste 10 weken en de verdeling per werksoort en per uitvoerder (4 weken). Daaronder de lopende rondes
  met hun schema-signaal en de recente werkzaamheden en inspecties naast elkaar.
- **Opdrachtgever** – voortgang per werkpakket, rondes die achter liggen bovenaan, de uitgevoerde werkzaamheden,
  open maatregelen per urgentie (met raming) en de recente inspecties en werkzaamheden naast elkaar.

**Schema-signaal per ronde**: de voortgang (gedaan + overgeslagen) wordt vergeleken met het verstreken deel van de geplande
periode (streepje in de balk). Meer dan 10 procentpunt achter = *achter*, meer dan 25 = *flinke achterstand*, na de einddatum
niet klaar = *te laat*. Ook staat erbij hoeveel objecten per dag nog nodig zijn. Rondes die binnen 14 dagen starten staan eronder.

## Kaart op de telefoon: filteren

Bovenaan de kaart staat één compacte balk: **Kaart** met "x te doen · y klaar", een knop **Filter** (met het aantal actieve filters)
en **Mijn locatie**. Daaronder:

- **filterchips** die laten zien wat er nu getoond wordt: *Aan mij / Alle actuele*, de periode en de werkpakketten. Tik op een chip
  om dat deel van het filter te openen; met × bij de werkpakketten toon je weer alles;
- een vaste schakelaar **Alles | Alleen te doen** met aantallen, het meest gebruikte filter.

**Filter** opent een onderblad met alles op één plek: werkpakketten van (aan mij / alle actuele), periode, tonen (alles / alleen te
doen), een **zoekbalk** (code, naam of ronde) en een lijst met werkpakketten om aan te vinken (code + naam, "x te doen · y objecten").
Standaard staan **alle werkpakketten aangevinkt**; vink uit wat je niet wilt zien, of gebruik *Alle aan* / *Alle uit* (bij een
zoekopdracht: alleen de gevonden). Alles aangevinkt betekent "alles tonen", ook voor werkpakketten die later actueel worden; niets
aangevinkt kan niet. Verder: bouwdeelnamen op de kaart.

**Soort werk**: met chips filter je op de soort van het werkpakket, de werksoort (bijv. *Groenonderhoud*, *Klein onderhoud*) of
de inspectiesoort (bijv. *Schouw*), met het aantal werkpakketten erbij. Meerdere soorten tegelijk kan; *Alle soorten* zet het
filter uit. De werkpakketlijst toont dan alleen pakketten van die soort ("2 van andere soort"). Op de kaart verschijnt een chip
met de gekozen soort en een × om hem weer weg te halen.

**Bouwdeelnamen op de kaart** zijn maximaal zo breed als de kaart, lopen bij lange namen door op een tweede regel en schuiven
op als het object aan de rand ligt, zodat ze altijd helemaal in beeld staan. De knop **Toon N objecten** telt live mee; **Wis filters** zet alles terug. Annuleren verandert niets.
De keuzes worden per apparaat onthouden. De legenda met de knop *Opmaak* staat onder de kaart.

## Hoeveelheden per werkpakket (bestekposten)

Naast een frequentie kan een werkpakket voorgeschreven hoeveelheden hebben, bijvoorbeeld *300 m² zetsteen herstel*.

- **Optie per werkpakket**: zet *Afrekenen op hoeveelheden* aan als je het pakket op hoeveelheden afrekent; pas dan verschijnen de
  bestekposten om de hoeveelheden in te vullen (er staat meteen een lege regel klaar). Uit = geen bestekposten en voortgang op objecten.
  Bestaande pakketten met bestekposten hebben de optie aan.
- **Inrichten** (Werkpakketten → pakket bewerken → *Hoeveelheden*): voeg bestekposten toe met omschrijving, hoeveelheid en eenheid (m², m¹, m³, ton, kg, stuks, uur). De hoeveelheid geldt **per ronde**.
- **Voortgang meten op**: *Objecten* (elk gekoppeld object moet aan de beurt, zoals voorheen) of *Hoeveelheid*. Bij *Hoeveelheid* zijn de gekoppelde objecten de plekken waar het werk **kan** gebeuren; niet elk object hoeft aan de beurt. Is de hoeveelheid bereikt, dan staan de overige objecten op *Niet nodig* (grijs op de kaart) en telt de voortgang op de hoeveelheid.
- **Formulier**: bij elke registratie vraagt het werkformulier per post *Uitgevoerde hoeveelheid* (verplicht; 0 als het daar niet van toepassing was), met erbij hoeveel er in deze ronde al gedaan is en hoeveel er nog openstaat. Gedeeltelijke registraties tellen mee.
- **Pakketpagina**: per post een balk, bijvoorbeeld *120 / 300 m² (40%)*, met een waarschuwing als er meer is gedaan dan voorgeschreven.
- **Export uitkomsten**: per post een extra kolom, bijvoorbeeld *Zetsteen herstel (m²)*.

## Ronde openen in de planning: eigen weergave met stand, objecten en kerncijfers

Klik in de planning op een ronde. Het venster bestaat uit **blokken** die iedereen zelf kiest, net als het eigen dashboard.

**Blokken**

| Blok | Inhoud |
|---|---|
| **Tegels** | % uitgevoerd, gedaan, gedeeltelijk, nog niet gestart en overgeslagen; klik op een tegel voor die objecten in het blok Objecten |
| **Voortgangsbalk** | gedaan en overgeslagen, en de hoeveelheden per bestekpost |
| **Periode** | start – einde, werkdagen totaal en resterend, fase (niet ingepland, nog niet gestart, loopt, einddatum verstreken, klaar) |
| **Op schema?** | werkelijk % klaar tegenover het % dat volgens de tijd verwacht wordt, en hoeveel objecten voor of achter |
| **Tempo** | objecten per werkdag tot nu toe tegenover het nodige tempo (*te laag*) |
| **Prognose** | wanneer de ronde bij dit tempo klaar is, en hoeveel werkdagen vóór of na de einddatum |
| **Laatste activiteit** | datum en wie, hoe lang geleden, aantal registraties (*stil* na 14 dagen) |
| **Uren** | geregistreerde manuren, per object en een schatting voor de rest |
| **Uitvoerders** | wie hoeveel objecten heeft afgemeld |
| **Oordelen** (inspecties) | verdeling van de oordelen of condities |
| **Vervolg nodig** (werk) | objecten waar vervolg nodig is gemeld |
| **Redenen overslaan** | waarom objecten zijn overgeslagen |
| **Kaart** | de objecten in de kleur van hun status; optie **Alleen objecten die nog te doen zijn** |
| **Objecten** | alle objecten met status en details (gedaan: datum, wie, oordeel; gedeeltelijk: hoe vaak, laatste keer; overgeslagen: reden), filters (nog te doen, nog niet gestart, gedeeltelijk, gedaan, overgeslagen, niet meer nodig, alles), zoeken, 📍 op de kaart, **Registratie**, **Uitvoeren** / **Inspecteren** en **Lijst** (CSV); optie: welk filter standaard |
| **Planning** | start, gereed uiterlijk en status (wijzigen) |
| **Opmerkingen** | opmerkingen over de ronde |

**Weergave aanpassen** (knop rechtsboven in het venster): volgorde met ↑ ↓, **breed** of **smal**, standaard **ingeklapt** of **open**,
blokken weghalen (✕) of toevoegen, en de opties van de kaart en de objectenlijst. Elk blok is ook tijdens het kijken in en uit te klappen.

- **Je eigen weergave** wordt meteen bewaard en geldt voor jou in dit project (op dit apparaat). Zo kan iemand alleen *Planning* en
  *Opmerkingen* tonen, of alleen de *Kaart* met wat nog te doen is.
- **Als standaard voor dit project** (alleen beheerders): iedereen in het project start met deze weergave; wie al een eigen weergave
  heeft, houdt die.
- **Standaard herstellen**: terug naar de standaard van het project (of, als die er niet is, die van de app).
- Opslaan werkt ook als het blok Planning of Opmerkingen niet in de weergave staat: wat niet in beeld is, blijft ongewijzigd.

## Planningsoverleg: agenda en notulen (planning → Planningsoverleg)

Planning → **Planningsoverleg**: agenda en notulen voor het bespreken van de planning in het projectteam of met de opdrachtgever.
Je vult het tijdens het overleg in; een beheerder slaat het direct op in het project (andere gebruikers: alleen op het eigen apparaat).

**Kop en gegevens**: overlegnummer (#1, #2, …), datum, tijd, locatie, voorzitter, notulist, aanwezig en afwezig met bericht. Een nieuw overleg
neemt de deelnemers en de afgesproken datum van het vorige overleg over.

**Vaste agenda** (bovenaan als inhoudsopgave met aantallen; klikken springt naar het punt, ook via de tegels):

1. **Opening en vaststellen agenda**
2. **Actiepunten vorige overleggen**: alle nog open acties met actiehouder, gereed vóór (rood als te laat) en het overleg waar ze vandaan komen;
   per actie de status (*Open / Gereed / Vervallen*) en een toelichting. Gereed of vervallen gemelde acties komen niet meer terug.
3. **Had al af moeten zijn**: rondes over hun einddatum en taken over hun deadline.
4. **Lopend werk**: rondes in uitvoering, met voortgang, verwachte voortgang (streepje in de balk) en stand; plus open taken.
5. **Start binnenkort**: rondes die binnen het gekozen aantal weken beginnen (1–26 weken).
6. **Nog niet ingepland**: rondes zonder datums, elk met een link naar de planning en een veld *Wanneer inplannen?*.
7. **Besluiten**
8. **Nieuwe actiepunten**: actie, actiehouder (keuze uit de projectleden of vrij), gereed vóór. **＋ Actie** bij een regel maakt een actiepunt met
   die regel als onderwerp (bijv. *WP-001-R1 · Groenonderhoud*).
9. **Rondvraag**
10. **Volgend overleg en sluiting**: datum, tijd en locatie, met een handtekeningblok voor voorzitter en notulist.

Per regel (punten 3–5): code, werkpakket of taak (klikbaar: werkpakket met de juiste ronde, of de taak), ronde, soort, objecten gedaan,
hoeveelheden, uitvoerders, periode, voortgang en stand, en een vak **Bespreekpunt**.

**Opslaan en vaststellen**: wijzigingen worden automatisch opgeslagen (status rechtsboven). Kies een eerder overleg in de keuzelijst *Overleg*.
**Notulen vaststellen** legt de notulen vast én de planning zoals die in het overleg is besproken, zodat oude notulen kloppen als de planning
later verandert; een beheerder kan een vastgesteld overleg heropenen of verwijderen.

**Afdrukken / PDF** (de invulvelden worden gewone tekst) en **Excel** met de bladen *Overleg* (gegevens, aantallen, besluiten, rondvraag, volgend
overleg), *Planning* (alle besproken regels met bespreekpunt) en *Actiepunten* (uit vorige overleggen met status, en nieuw).

Filters (zolang het overleg niet is vastgesteld): start binnen 1–26 weken, soort (werk / inspecties) en wel of geen losse taken.

## Planning naar MS Project

Op de pagina **Planning** staat de knop **MS Project**.

**Indeling**

- **Eén regel per ronde** (standaard): elke ronde is een regel met de **begin- en einddatum van die ronde**, op startdatum gesorteerd. De naam is
  *rondenaam · werkpakket* (bijv. *Maaironde 2 · Groenonderhoud Park Zuid*); het werkpakket staat ook in de notitie en in de Excel-kolom *Werkpakket*.
- **Taakcode in een eigen kolom**: de rondecode (bijv. *WP-001-R2*, bij een werkpakket de werkpakketcode) staat in het veld **Tekst1** met de naam
  **Taakcode**. In Project: rechtsklik op een kolomkop → *Kolom invoegen* → *Taakcode*. In de Excel is het de kolom *Taakcode*. Taken met een deadline staan ertussen als **mijlpaal** (*Taak: …*).
- **Per werkpakket, rondes eronder**: elk werkpakket een samenvattingstaak met de rondes eronder; taken onder *Taken (deadlines)*.

Elke ronde krijgt **% voltooid** = de voortgang uit de app, de duur in werkdagen (ma–vr) en de uitvoerders van het werkpakket als resources,
met de **werkuren van de ronde** (8 uur per werkdag) op elke toewijzing. Zonder die werkuren rekent Project de duur terug naar 0 en valt het
einde op de begindatum. Met **Uitvoerders als resources toewijzen** uit staan de namen alleen in de notitie.
Standaard zijn alle regels **automatisch gepland**: elke regel begint *niet eerder dan* de begindatum uit de app (beperking *Niet eerder beginnen dan*)
en de duur is het aantal werkdagen van de ronde, zodat Project het einde uitrekent en je in Project koppelingen kunt maken.
Met **Handmatig plannen** staan begin- en einddatum vast. Een ronde zonder eigen datums krijgt de **periode van het
werkpakket** (dat staat in de notitie); een ronde zonder einddatum telt als één week. Rondes zonder enige datum gaan niet mee; het venster noemt ze.

**Filters**

- **Wat**: rondes en taken, alleen rondes, of alleen taken (met een deadline).
- **Soort**: werk en inspecties, alleen werkzaamheden of alleen inspecties.
- **Periode**: alles, dit jaar, volgend jaar, dit kwartaal, komende 3 maanden of een eigen periode. Rondes die (deels) in de periode vallen,
  taken met een deadline in de periode. De periode staat in de bestandsnaam.
- **Werkpakketten**: alle, of een eigen keuze (taken tellen dan mee als ze bij een gekozen werkpakket horen).
- **Ook afgeronde rondes en taken** aan of uit.

Het venster toont vooraf hoeveel rondes en taken in het bestand komen.

**Bestand**: **MS Project (XML)** openen via *Bestand → Openen*, bestandstype **XML-indeling** (Project 2010 en nieuwer), of **Excel** met
dezelfde regels (overzichtsnummer en -niveau, naam, begin- en einddatum, duur, % voltooid, mijlpaal, resources, werkpakket, notities) voor de
importwizard van Project. Het is een export (eenrichtingsverkeer): wijzigingen in Project komen niet terug in de app.


### Terug inlezen uit MS Project

Na het plannen in Project gaan de datums terug naar de app: sla in Project op via **Bestand → Opslaan als → XML-indeling**
en kies op de planning **Uit MS Project**. De app laat eerst zien wat er verandert (per ronde: nu, in Project, verschil in
dagen, gekoppeld via) met een vinkje per regel; pas na **Wijzigingen doorvoeren** worden de rondes aangepast.

- **Koppeling:** elke regel in de export heeft twee velden. *Taakcode* (Tekst1, leesbaar: `WP-2027-001-R2`) en *App-sleutel*
  (Tekst2, vast: `ronde:<pakket-id>:<ronde-id>`, `taak:<taak-id>`). De app koppelt eerst op de App-sleutel; die blijft gelijk
  als de pakketcode of het rondenummer verandert. Ontbreekt die, dan op de Taakcode.
- **Alleen datums:** begin en einde van rondes (en de deadline van taken). Namen, voortgang en uitvoerders blijven die
  van de app. Afgeronde rondes worden niet gewijzigd.
- **Niet gekoppeld:** regels die in Project zijn toegevoegd, of waarvan beide velden zijn gewist, worden getoond maar niet
  ingelezen. Een nieuwe ronde maak je in het werkpakket en exporteer je opnieuw.
- **Rechten:** zelfde als het planbord; een vastgezette planning moet eerst worden vrijgegeven.
- Code: `leesMspdi` en `koppelPlanning` in `js/msproject.js` (unittests in `tests/msproject.test.js`), heen-en-weertest in
  `tests/e2e/msproject.e2e.test.mjs`.

## Werk in delen: meerdere ploegen op hetzelfde vak

Soms werken twee ploegen aan hetzelfde vak, bijv. de ene **vanaf het land** en de andere **vanaf het water**. Allebei registreren ze,
maar het vak is pas klaar als de laatste ploeg dat meldt. Dit geldt alleen voor werkpakketten met werkzaamheden, niet voor inspecties.

**Per werkpakket aan te zetten**: in het werkpakketformulier staat **Gedeeltelijk afmelden per object toestaan** (standaard uit).
Staat het uit, dan is er geen knop *Deels gedaan* en geen vraag *Is het vak volledig klaar?*: één registratie maakt het vak gereed.
Op de werkpakketpagina staat bij een pakket met deze instelling het label *Deels afmelden aan*. Al vastgelegde deelregistraties
blijven gelden als de instelling later wordt uitgezet.

- **In het werkformulier** (binnen een werkpakket) staat de vraag **Is het vak volledig klaar?** – *Ja, volledig klaar* of
  *Nee, gedeeltelijk*. Bij *Nee* vul je in **welk deel** is gedaan (snelkeuzes: vanaf het land, vanaf het water, linker-/rechterzijde,
  eerste helft, of eigen tekst). Is er op het vak al een deel gedaan, dan staat dat bovenaan ("Al gedeeltelijk gedaan: 19 nov ·
  Ploeg A: vanaf het land") en is er **geen voorkeuze**: de tweede ploeg kiest bewust. Anders staat *Ja* voorgekozen.
- **Op de locatiepagina** (afmelden op locatie) staat naast *Gereed* een knop **Deels gedaan**. Die opent het **volledige
  formulier**, met *Nee, gedeeltelijk* al gekozen: ook bij een deel worden alle vragen beantwoord en is **minstens één foto**
  verplicht. Bovenaan staat een gele balk **Gedeeltelijke afmelding** ("je meldt alleen jouw deel af; het vak blijft te doen"),
  het veld *Status* verdwijnt, de knop heet **Deel afmelden** en de bevestiging zegt "Gedeeltelijk afgemeld – alleen dit deel: …".
  Een vak met een deelregistratie toont op de locatiepagina "Gedeeltelijk gedaan" met wie, wanneer en welk deel, en de knop
  heet dan **Volledig klaar**.
- **Status**: een gedeeltelijk gedaan vak telt als **nog te doen** (ook bij *Alleen te doen*, in de voortgang en de percentages) en
  krijgt op alle kaarten een eigen opmaak **Gedeeltelijk** (geel, gestreepte rand; aan te passen via *Opmaak*). Pas na een registratie
  met *Ja, volledig klaar* wordt het vak **gereed** (groen). Elke registratie wordt afzonderlijk ingediend en beoordeeld.
- **Overzichten en exports**: de werkpakketpagina toont "Gedeeltelijk" met de delen en een knop *Afmaken*; de detailpagina van de
  werkzaamheid en de exports (uitkomsten, CSV) tonen de status *Gedeeltelijk (vanaf het land)*.

Oudere registraties zonder deze vraag gelden als volledig klaar.

## Werkpakketcode overal vóór de naam

Een werkpakket (onderhoudstaak) staat in alle schermen als **code + naam**, bijv. **WP-DEMO-001** Groenonderhoud Park Zuid:
lijsten, dashboard, planning, kaarten (chips, legenda, popups), formulieren, detailpagina's, toewijzen, inbox, logboek,
meldingen en exports. Staat de code al vooraan in de naam, dan wordt hij niet dubbel getoond.

## Te doen valt op de kaart op

Op alle kaarten met voortgang (mobiele kaart, werkpakketkaart, dashboardkaart met kleur *voortgang*, rondekaart in de planning):

- **te doen**: fel oranje met een dikke donkerbruine rand, grotere punten, altijd bovenop;
- **gereed**: dun en doorzichtig groen, kleine punten; **overgeslagen**: grijs en gestippeld.
- **Alleen te doen** (schakelaar bij de legenda op de telefoon, onthouden per apparaat) verbergt alles wat klaar is.
  Op de pc kies je op de werkpakketpagina het filter *Open*.
- **Opmaak zelf instellen**: via de knop **Opmaak** bij elke kaartlegenda (en *Opmaak te doen / gedaan* op Kaart & GIS)
  stel je per status in: kleur, randkleur (of zelfde als kleur), lijndikte, vulling, zichtbaarheid van de lijn,
  puntgrootte en lijnstijl (doorgetrokken, gestreept, gestippeld), met een live voorbeeld. Een beheerder slaat het op
  **voor iedereen in het project** (wordt gesynchroniseerd); iedereen kan ook een eigen opmaak **alleen op dit apparaat**
  kiezen. *Standaard herstellen* zet alles terug. De voortgangsbalken en legenda's volgen dezelfde kleuren.

## Keuzelijsten

Alle keuzelijsten (dropdowns) hebben de stijl van de app:
- een eigen pijltje, een rustige rand en een hover-rand, en bij focus een blauwe rand met gloed;
- ze werken in licht en donker.

In Chrome, Edge en op Android is ook de uitklaplijst zelf opgemaakt (`appearance: base-select`):
- afgeronde hoeken en een schaduw;
- een vinkje bij de gekozen waarde;
- een lichte achtergrond onder de muis.

Andere browsers tonen de standaard uitklaplijst, maar wel met het nieuwe dichte veld.

## Storingen- en gebrekenregister: nummer en werkpakket

- **Eigen nummer:** elke storing en elk gebrek krijgt automatisch een nummer. Standaard bijv. **`OPZ-G26-0042`**:
  - `OPZ`: afkorting van het project (anders de projectcode, of de beginletters van de projectnaam).
  - `G`: soort (S storing, G gebrek, D schade, M melding, C calamiteit, A anders).
  - `26`: jaar van melden.
  - `0042`: volgnummer, per project per jaar doorlopend over alle soorten.
- **Nummering zelf instellen** (beheerder, *Nummering instellen* op de registerpagina): de opbouw is vrij te kiezen, zo
  sluit het register aan op de nummers die het bedrijf al gebruikt.
  - **Opbouw:** vaste tekst plus onderdelen: `{AFK}` afkorting, `{S}` soortletter, `{JJ}` of `{JJJJ}` jaar en het
    volgnummer `{NNN}` (verplicht, precies één keer; het aantal N's is het aantal cijfers). In plaats van `{NNN}` mag
    je ook `xxx` typen. Voorbeeld: **`TEB-FF-xxx`** geeft `TEB-FF-001`, `TEB-FF-002`, …
  - **Volgnummer:** loopt door vanaf het hoogste nummer met dezelfde opbouw. Staat het jaar in de opbouw, dan begint
    het elk jaar opnieuw; anders loopt het altijd door. Met `{S}` erin kan het ook **per soort apart**.
  - **Afkorting project** (`{AFK}`): letters, cijfers en streepjes, max. 12 tekens, bijv. `TEB-FF` (kleine letters en
    spaties worden hoofdletters en streepjes). Met opbouw `{AFK}-xxx` geeft dat `TEB-FF-001`.
  - **Beginnen bij:** het laagste volgnummer, bijv. 154 om verder te tellen na een eerder register.
  - Het venster toont meteen de volgende nummers. **Bestaande nummers blijven zoals ze zijn**; alleen nieuwe zaken
    krijgen de nieuwe opbouw. *Standaard* zet de opbouw terug.
- **Wanneer:** het nummer wordt gegeven bij klaarzetten (kantoor), melden (buiten), direct oplossen zonder melding, en
  bij gebreken die via het koppelschema in het register komen.
- **Oude zaken en dubbele nummers:** oude zaken krijgen bij het openen van het register alsnog een nummer, op volgorde
  van melden. Twee toestellen die offline hetzelfde nummer gaven, worden rechtgezet: de eerst gemelde houdt het nummer.
- **Referentie van de opdrachtgever:** het meldingsnummer van de opdrachtgever blijft apart bestaan als *Ref.
  opdrachtgever*, naast het eigen nummer.
- **Gemeld vanuit werkpakket:** een melding onthoudt uit welk werkpakket hij komt. Code en naam staan in de kolom
  *Melding*, in de kaartpopup en in de Excel-export (kolom *Gemeld vanuit werkpakket*).
  - Op de objectpagina in een werkpakket staat bij elk werkpakket de link **Storing of gebrek melden**, ook als het
    object al klaar is. Die vult het werkpakket vooraf in.
  - In het meldformulier kies je uit de werkpakketten van het object.
  - Gebreken uit het koppelschema krijgen het schouwpakket mee.
- **Zoeken:** het zoekveld vindt ook het nummer en het werkpakket.
- **Exporteren naar Excel** (knop op de registerpagina): kies wat er meegaat (wat nu in de lijst staat, of alles) en een
  periode.
  - Kies of de **registraties van het verhelpen** meegaan: van alles, alleen van de opgeloste, of niet.
  - Blad **Register**: per storing of gebrek de status, doorlooptijd, uren en wie het heeft opgelost met wat er is
    gedaan.
  - Blad **Registraties**, per registratie:
    - nummer, soort, status, melding en werkpakket;
    - wanneer, door wie en met welk resultaat;
    - wat is gedaan en eventueel vervolg;
    - materiaal, afgehandelde maatregelen en het aantal foto's;
    - bestede uren;
    - een kolom per eigen formuliervraag.
  - Blad **Bestede uren**: elke regel uit de tabel Bestede uren.

## Storingen- en gebrekenregister: vrij voor buiten

In het register op de pc staat de kolom **Vrij voor buiten** met een **schuifje** per klaargezette melding die nog open of in
behandeling is. Aan (standaard, ook voor bestaande meldingen): de melding staat op de telefoons (lijst *Storingen en gebreken*,
*Vandaag* en de telefoonkaart). Uit: alleen op kantoor, bijv. zolang de melding nog wordt voorbereid. Het schuifje slaat direct op
(veld `buiten` in de melding, gesynchroniseerd). Buiten gemelde zaken staan altijd buiten. De kolom heeft een filter (Ja / Nee) en
is net als de andere kolommen te verplaatsen of te verbergen via *Kolommen*.

## Foto's uit de bibliotheek (telefoon)

Naast elke cameraknop (foto's vóór en ná het werk, foto's bij inspecties en bevindingen, extra fotovelden en *Alleen melden*)
staat op de telefoon een knop **Uit bibliotheek**: die opent de fotogalerij in plaats van de camera, zodat je eerder gemaakte
foto's toevoegt (ook meerdere tegelijk). Op de pc is die knop er niet; daar kiest de gewone fotoknop al een bestand.

## Object op de kaart kiezen

In elk formulier met een objectveld opent **Op kaart** een kaart: klik op een vlak, lijn of punt en kies *Dit object kiezen*.
De bolletjes die ver uitgezoomd de kleine vlakken aanwijzen liggen op een eigen laag die klikken doorlaat, zodat de vlakken
eronder altijd aan te klikken blijven (ook in de objectkaart en de werkpakketkaarten).

## Storingen en gebreken op de telefoon (opmaak)

Het register op de telefoon (*Storingen en gebreken*) heeft twee tegels bovenaan (**Oplossen** en **Alleen melden**), een kop
*Klaar om op te lossen* met het aantal en een brede keuze **Lijst / Kaart**. Elke melding is een kaartje met links een kleurstreep
(urgentie/status, zelfde kleuren als de kaart), het nummer met urgentie, het object, de melding (max. twee regels), soort · tijd ·
referentie, eventueel werkpakket, toegewezen persoon en opmerking van kantoor, en rechtsonder de knop **Oplossen** (of *Vervolg* /
*Definitief herstellen*). De legenda bij de kaart toont alleen de kleuren die in deze lijst voorkomen.

## Storing of gebrek oplossen vanuit het register

Open je het formulier vanuit het storingen- en gebrekenregister (klaargezette melding of vervolg), dan liggen **Wat is het?** en
**Soort werkzaamheid** vast: ze staan als alleen-lezen vak met een slotje en gaan ongewijzigd mee bij opslaan. Het meldmoment
uit het register staat ingevuld in **Gemeld / ontdekt om** (in de eigen tijdzone). Zonder register (zelf oplossen) blijven beide keuzelijsten.

## Storingen- en gebrekenregister op de kaart

Het register heeft een omschakeling **Lijst / Kaart**, op de pc en op de telefoon. De keuze wordt per apparaat
onthouden.
- **Icoontjes per soort:** elke soort heeft een eigen vorm en kleur (ook herkenbaar bij kleurenblindheid):
  - Storing: geel driehoekje met een stroomteken.
  - Gebrek: oranje ruit met uitroepteken.
  - Schade: rood rondje met een scheur.
  - Melding (burger of klant): blauw tekstballonnetje.
  - Calamiteit: donkerrode achthoek met uitroepteken.
  - Anders: grijs vierkantje met vraagteken.
- **Stip onder het icoon:** het icoon staat op een steeltje dat de plek precies aanwijst. De stip onderaan heeft de kleur van status en urgentie:
  - open, meest urgent: donkerrood;
  - open, tweede urgentie: rood;
  - overige open: oranje;
  - in behandeling: geel;
  - opgelost: groen;
  - vervallen: grijs.
  Afgehandelde zaken zijn kleiner en vager. Er staat een legenda onder de kaart.
- **Object altijd zichtbaar:** het object waar de zaak aan hangt (vlak, lijn of punt) staat als omtrek in de kleur van de soort onder het
  icoon, ook als het in geen getoond werkpakket zit.
- **Plek:** de exacte locatie van de melding (op de kaart gekozen bij een lijn of vlak, of uit het koppelschema), anders het midden van het object.
  - Meer meldingen op hetzelfde object staan naast elkaar (op elk zoomniveau), zodat je ze apart kunt aantikken.
  - Meldingen bij een object zonder ligging staan alleen in de lijst; de kaart meldt hoeveel dat er zijn.
- **pc:** de kaart volgt dezelfde filters als de lijst (zoeken, status, soort, herkomst).
  - De popup toont object, status, urgentie, soort, wanneer en door wie gemeld, en de melding.
  - Vanuit de popup kun je oplossen, bewerken of naar het object. In de lijst staat per regel een kaartspeld die de
    melding op de kaart opent.
- **Telefoon:** de kaart toont wat klaarstaat om op te lossen, met in de popup *Oplossen* en de objectpagina.

## Koppelschema: schouw en inspectie als bron voor werkpakketten

De uitkomst van een schouw of inspectie (gebreken met een maatregel) kan de input zijn voor een werkpakket. Je legt
**relaties** aan van een schouw- of inspectiepakket naar een werkpakket. Logica in `js/koppeling.js`, getest in
`tests/koppeling.test.js`.

- **Koppelschema** (*Werkpakketten → Koppelschema*, beheerders):
  - **Lijnen trekken:** links de schouw- en inspectiepakketten, rechts de werkpakketten. Klik op het rondje links en
    dan op het werkpakket rechts, of sleep een lijn.
  - **Lijnstijl:** blauw doorgetrokken = *altijd*, oranje gestippeld = *met controle*, grijs gestippeld = uit.
  - **Teller op de lijn:** het aantal open en wachtende werklocaties.
  - **Per relatie:**
    - **Modus:** *Altijd* (direct door) of *Met controle* (eerst naar de doorzetbak).
    - **Ronde:** *lopende ronde*, *volgende ronde* of *aparte herstelronde*. Die laatste maakt de app zelf aan, met
      alleen de objecten van de werklocaties.
    - **Filter:** maatregelen, gebreken, urgentie (t/m) en conditie NEN 2767 (vanaf).
    - **Startdatum:** alleen inspecties vanaf vandaag, of ook eerdere.
    - **Aan of uit.**
  - Vóór het opslaan zie je hoeveel bevindingen er door zouden gaan.
- **Moment:** pas als de inspectie is **goedgekeurd** (of afgerond, als het project niet beoordeelt).
- **Welke bevindingen tellen:**
  - een maatregel of urgentie;
  - bij een checklist elk punt *niet in orde*;
  - bij een eigen oordeelschaal elk oordeel dat slechter is dan het beste niveau (bijv. *Afgekeurd*, *Matig*). Dat
    geldt ook zonder ingevulde maatregel.
  - In de relatie kun je filteren op **oordeel**.
  - Dit geldt ook voor **zelfgemaakte inspectietypen**: de eigen schaal, checklistpunten en gebrekenlijst worden
    gebruikt.
- **Onderdeel en gebrek per formulier uit te zetten** (*Inspectietypen → type → Onderdelen en gebreken*, methodiek
  *oordeel*): met twee schakelaars kies je of de inspecteur per bevinding naar het onderdeel en het gebrek wordt
  gevraagd.
  - Uitgezet: het veld verdwijnt uit het formulier, en de kolom verdwijnt uit het rapport en de PDF.
  - De keuzelijst blijft bewaard voor als je hem weer aanzet.
  - De instelling gaat mee in de momentopname bij elke inspectie en naar de bibliotheek.
- **Gekoppeld formulier:** het relatievenster leest het formulier (inspectietype) van de schouw direct in.
  - **Methodiek en regel:** welke methodiek het formulier gebruikt en wat er meetelt. Bij een eigen schaal staan de
    niveaus erbij, met een vinkje bij de niveaus die meetellen.
  - **Waarschuwingen:** het formulier is niet gevonden, de schaal heeft één niveau, de checklist is leeg, of er zijn
    inspecties met een oudere schaal.
  - De **keuzes om op te filteren** (oordelen, gebreken, checkpunten, BVC-maatregelen) komen uit het formulier zelf,
    dus ook als er nog geen inspecties zijn.
  - **Proef met de bestaande inspecties:** hoeveel inspecties en bevindingen er zijn, hoeveel volgens het formulier
    meetellen, hoeveel het filter doorlaat en hoeveel er nu doorgaan. Er komt een waarschuwing als er niets meetelt of
    het filter alles tegenhoudt.
  - **Doorzetten op een eigen vraag:** heeft het formulier eigen vragen per bevinding (ja/nee, keuze of meerkeuze,
    bijv. *Herstel door aannemer?*), dan kun je zeggen: elke bevinding waarbij deze vraag *Ja* is, gaat door. Dat
    geldt ook zonder maatregel of oordeel. Verandert het antwoord later, dan vervalt de werklocatie.
- **Waarom staat iets er niet in?** Bovenaan de doorzetbak staat per relatie wat nog wordt tegengehouden: wacht op
  goedkeuring, afgekeurde inspectie, concept, van vóór de startdatum, of buiten het filter. Is de lijst leeg, dan staat
  die uitleg open. Ook het relatievenster meldt hoeveel bevindingen van vóór de startdatum pas meetellen met *Ook
  eerdere inspecties*.
- **Binnen hetzelfde pakket** (bijv. BVC met snoeiwerk door dezelfde ploeg):
  - **Ter plekke uitgevoerd:** zet in het inspectie- of BVC-formulier per maatregel *Uitvoering* op **Direct
    uitgevoerd (ter plekke)**.
    - Bij afronden maakt de app per maatregel automatisch een **werkregistratie**: soort *Direct uitgevoerd bij
      inspectie*, met dezelfde datum, uitvoerder, foto's en het pakket van de inspectie. Die registratie is gekoppeld
      aan het gebrek en hoeft niet apart beoordeeld te worden, want de inspectie wordt beoordeeld.
    - Zet je hem weer op *Nog uitvoeren*, dan vervalt de automatische registratie, zolang die niet is aangepast.
    - In het koppelschema telt zo'n gebrek meteen als *uitgevoerd*. Er ontstaat geen open werklocatie.
  - **Later uitvoeren, in hetzelfde pakket:** klik in het koppelschema op **↺** bij de schouw. Je maakt dan een relatie
    van het pakket naar zichzelf; die staat als lus op het schema en als *Binnen dit pakket* in de tabel.
    - De gebreken gaan naar een werkronde in hetzelfde pakket: lopend, volgend, of een aparte herstelronde, bijv.
      *Snoeiwerk uit BVC 2026*.
    - Heeft het pakket nog geen werkronde, dan kan alleen de herstelronde.
    - Modus, filter en goedkeuring werken als bij andere relaties.
    - De voortgang van de controle (bomen) en van het herstel (werklocaties) blijft gescheiden.
- **Storingen en gebreken als doel:** het register staat rechts in het schema als werkpakket. Elk doorgezet gebrek
  wordt een melding, per relatie in te stellen als **gebrek** (standaard) of **storing** (*Laden als* in het
  relatievenster). De melding krijgt de urgentie van het gebrek: direct → direct, binnen 3 maanden → deze week,
  anders normaal. De melding komt op de telefoons onder *Storingen en gebreken*.
  - Bij het oplossen staat de maatregel van het gebrek vooraf aangevinkt. Opgelost = werklocatie *uitgevoerd*.
  - Wordt het gebrek teruggetrokken (afgekeurd, niet uitvoeren, vervallen) voordat er iets aan is gedaan, dan vervalt
    de melding.
  - Vaste id `wp:<werklocatie>`, dus nooit dubbel.
- **Doorzetbak** (*Werkpakketten → Doorzetbak*, beheerders en beoordelaars):
  - De bevindingen die op een besluit wachten, gesorteerd op urgentie, met raming, bron en doel.
  - **Selecteren:** *Voorstel* (urgent, of eerder bij dezelfde maatregel doorgezet), *Alle*, *Geen*, *Eerste N* of
    zelf aanvinken. Het totaal van de raming staat erbij.
  - **Besluiten:** *Doorzetten*, *Als meerwerk*, *Nader onderzoek* of *Niet uitvoeren* (met reden). Een besluit is
    terug te draaien met *Terug naar de doorzetbak*.
  - De andere tabbladen tonen alle werklocaties per status: open, uitgevoerd, niet uitvoeren, vervallen.
- **Werklocaties (datamodel):** elk doorgezet gebrek is één record in de nieuwe tabel `werkpunten`.
  - **Vaste sleutel** `inspectie:gebrek:relatie`, zodat er nooit iets dubbel ontstaat, ook niet bij twee toestellen.
  - **Velden:** status, besluit (wie, wanneer, reden), een momentopname van het gebrek, bron en doel.
  - **In de ronde:** het gebrek blijft in de inspectie staan. De werklocatie komt in de ronde als herstelitem, dus
    met kaartpunt op de exacte locatie, de tabel *Gebreken in deze ronde* en een vooraf aangevinkte maatregel in het
    werkformulier.
  - **Afvinken:** wordt de maatregel uitgevoerd, dan staat de werklocatie op *uitgevoerd*.
- **Als de bron verandert:**
  - **Inspectie afgekeurd:** de werklocatie gaat terug naar de doorzetbak en uit de ronde. Weer goedgekeurd: bij
    *altijd* gaat hij vanzelf weer door, bij *met controle* opnieuw beoordelen.
  - **Gebrek aangepast na het doorzetten:** terug naar controle.
  - **Gebrek verwijderd:** de werklocatie vervalt.
  - **Relatie verwijderd:** wat nog beoordeeld moest worden vervalt; open werklocaties blijven staan.
- **Server:** voer `supabase/014_werkpunten.sql` uit (nieuwe tabel met dezelfde toegangsregels als de andere
  projectgegevens). Getest in `supabase/tests/014_werkpunten_test.sql`. Zonder dit script werkt het koppelschema op
  het toestel, maar worden de werklocaties niet gedeeld.

## Vragen en bevestigen in de app

Bevestigingen ("Deze werkzaamheid inclusief foto's verwijderen?") en invulvragen ("Naam van de kopie") verschijnen als
venster in de stijl van de app. Eerder waren het de pop-ups van de browser, met "baasoverbuiten.nl meldt".
- `bevestig(tekst, { ja, nee, gevaar })` geeft `true` of `false`.
  - Bij verwijderen of wissen is de knop rood (*Verwijderen*, *Wissen*) en staat de focus op *Annuleren*.
  - Escape of *Annuleren* = nee.
- `vraagTekst(tekst, standaard)` geeft de ingevulde tekst, of `null` bij annuleren.
- **Hover-teksten** (de uitleg bij het aanwijzen van een knop) zijn ook in de stijl van de app: een witte ballon met
  een pijltje, die na een korte pauze verschijnt. Hij verschijnt ook bij toetsenbordfocus en werkt in vensters.
  - Elk element met `title` krijgt hem vanzelf. De `title` wordt bij het eerste aanwijzen verplaatst naar `data-tip`
    (en naar `aria-label` als het element geen tekst heeft), zodat de browser zijn eigen tooltip niet meer toont.
  - Op een touchscreen verschijnt geen ballon.
- Alleen de waarschuwing bij het sluiten van het tabblad met niet-opgeslagen wijzigingen blijft van de browser. Die
  kan een website niet zelf vormgeven.

## Rapporten als PDF

Elke registratie kun je als net PDF-bestand exporteren, om te delen met de opdrachtgever of in hun systemen in te
lezen. Dat geldt voor werkzaamheden, inspecties en schouwen, boomveiligheidscontroles, inspecties van waterkeringen en
flora- en fauna-vrijgaven. De PDF wordt op het toestel gemaakt met pdfmake (meegeleverd in `vendor/pdfmake`), dus het
werkt ook zonder verbinding zodra de module één keer is geladen. Logica in `js/rapport.js`, getest in
`tests/rapport.test.js`.

- **Exporteren:**
  - Op elke detailpagina staat de knop **PDF**; op de telefoon ook **Delen** (mail, WhatsApp, Teams…).
  - *Mijn geschiedenis* op de telefoon heeft geen PDF-knop: rapporten maak je op de pc (of via de API).
  - Op de rapportpagina van een inspectie staat de PDF-knop naast *Afdrukken*.
- **Inhoud (standaard):**
  - kop met titel, object en project;
  - oordeel of conditie met status en beoordeling;
  - objectgegevens en gegevens van de registratie;
  - omschrijving;
  - bij inspecties: tabel met bevindingen (E/I/O, conditie, urgentie, raming) en detailbevindingen met foto's;
  - bij BVC, waterkering en vrijgave: alle gegevens van het formulier;
  - eigen formuliervelden;
  - foto's (vóór en ná apart);
  - **Locatie** als twee kaartjes, net als in de taak-PDF van de API: links een luchtfoto (PDOK) ingezoomd op het object,
    met de vorm in geel en bevindingen met een plek als genummerde rode stippen (nummer = # in de bevindingentabel);
    rechts de grijze BRT-kaart van de omgeving (ca. 2 km). Geen coördinaten. De app haalt de kaartjes op bij het maken
    van de PDF (max. 6 s); offline of bij een trage PDOK staat er "De kaart kon nu niet worden geladen" met de link.
    Dit blok staat standaard aan; projecten die hun rapportinstellingen al hadden opgeslagen, zetten het aan bij
    Instellingen → Rapporten;
  - beoordeling en handtekeningvakken. Een digitale handtekening uit het formulier komt er vanzelf in.
- **Voor de systemen van de opdrachtgever:**
  - **Vaste bestandsnaam:** het patroon is instelbaar, met {project}, {object}, {soort}, {datum}, {uitvoerder}
    en {id}.
  - **PDF-metadata:** titel, onderwerp en trefwoorden.
  - **Kenmerk** in de voettekst.
  - **Blok *Gegevens voor systemen*** met alle id's.
  - **Gegevensbestand (.json)** naar keuze, met dezelfde naam (formaat `baasoverbuiten-registratie/1`).
- **Instellingen → Rapporten** (projectbeheerders):
  - **Algemeen:** organisatie en logo in de kop, accentkleur, voettekst, bestandsnaam, paginanummers,
    rapportdatum, JSON meeleveren.
  - **Per soort registratie:**
    - de titel van het rapport;
    - blokken aan of uit, volgorde met ↑ ↓, een eigen titel per blok;
    - eigen **tekstblokken**, bijv. voorwaarden of een disclaimer;
    - opties: fotogrootte (1 tot 4 per rij), onderschrift, GIS-kenmerken bij het object, kostenraming tonen,
      welke handtekeningvakken.
  - **Voorbeeld-PDF** maakt een rapport van de laatste registratie van die soort, met de instellingen zoals ze op
    het scherm staan.
  - De instellingen worden in het project bewaard (`project.rapporten`) en gelden voor iedereen.

## Kaart op de telefoon: teller bij meerdere werkpakketten

Staan er op één object meerdere werkpakketten open, dan toont de kaart een teller (bijv. **2**). Zo ziet de inspecteur
dat hij daar meer taken kan doen.
- De teller telt **alle** open werkpakketten op het object, ook als je er met het filter een paar hebt uitgezet.
- De teller staat alleen bij objecten die op de kaart **te zien** zijn. Is geen van de werkpakketten van dat object
  zichtbaar (filter op werkpakket of soort werk, of *alleen te doen*), dan verdwijnt de teller, zodat de kaart niet
  vervuilt.

## Areaalverschillen (GIS, objecten en decompositie)

Buiten klopt niet altijd met de areaalgegevens: een bank is weggehaald, een gazon is bloemrijk grasland geworden, er
staat een meerpaal die niet in GIS staat, of een bouwdeel in de decompositie heeft een verkeerde naam of hoeveelheid.
Zo'n **areaalverschil** leg je vast in de app, legt de beheerder (bijv. jaarlijks met een importsheet) voor aan de
opdrachtgever, en na akkoord verwerkt de app het in de gegevens.

**Melden** (knop *Afwijking melden*; ook voor de buitendienst):

- **Bij een object**: op de objectpagina, in het venster bij een object op de kaart (Objecten & GIS) en op de telefoon
  (*Klopt niet met de kaart*).
- **In de decompositie**: kies een onderdeel → *Afwijking melden*. Hoort het onderdeel bij een GIS-object, dan kun je
  ook gegevens van dat object melden. In de boom staat een driehoekje met het aantal open verschillen.
- **Op de kaart**: *Ontbrekend object melden* (Objecten & GIS → lagenpaneel, of het register): tik de plek aan.

Soorten: *niet aanwezig in het veld*, *ontbreekt in de areaalgegevens*, *gegevens wijken af* (kies het gegeven, de app
toont de huidige waarde, jij vult de juiste in), *ligging of vorm wijkt af* en *indeling decompositie wijkt af*. Bij elke
melding: toelichting, foto's, eventueel de plek (GPS of kaart) en of het verschil door eigen werkzaamheden is ontstaan.

**Register** (Objecten → *Areaalverschillen*): tellers per status, zoeken en filteren (soort, GIS /
decompositie / plek), een kaart met alle open verschillen, en **Excel (importsheet)**: één regel per verschil met
nummer, status, objectcode, decompositiepad, gegeven oud → nieuw, plek (ook in RD), toelichting en het verloop. Daarmee
lever je de verschillen aan bij de opdrachtgever.

**Verloop**: *gemeld* → *voorgelegd aan opdrachtgever* (met kenmerk) → *akkoord* of *afgewezen* (reden verplicht) →
*verwerkt*. Bij *verwerken* past de app zelf aan wat kan: een gegeven of kenmerk van het GIS-object, of naam, code,
omschrijving, hoeveelheid of eenheid van het onderdeel in de decompositie (die wordt dan een concept). Een ontbrekend
of verdwenen object en een andere ligging pas je zelf aan in GIS of decompositie; daarna zet je het verschil op
*Markeren als verwerkt*.
Elke stap staat met datum en naam in het verloop. Verschillen zijn ook zichtbaar op de objectpagina en als laag op de
GIS-kaart (paarse stippen). De functie staat onder Instellingen → Functies (*Areaalverschillen*, groep Assets).

## Objecten uit scope van het contract halen

Valt een object niet meer onder het contract, dan haal je het **uit scope**. Het blijft in het register met zijn
historie, maar gaat uit alle werk- en inspectiepakketten. Logica in `js/scope.js`, getest in `tests/scope.test.js`.

- **Wie:** alleen projectbeheerders.
- **Waar:**
  - op de objectpagina met *Uit scope halen*;
  - op de objectenpagina voor meerdere objecten tegelijk: selecteren en dan *Uit scope halen*.
- **Vastleggen:** je vult een ingangsdatum, reden, kenmerk (bijv. wijzigingsopdracht) en toelichting in. Vóór het
  bevestigen zie je per werkpakket welke rondes het object kwijtraken en welke blijven.
- **Wat er gebeurt per ronde:**
  - **Afgeronde rondes** en rondes die eindigen vóór de ingangsdatum blijven ongewijzigd.
  - **Rondes die op of na de ingangsdatum beginnen** verliezen het object. Dat geldt ook voor nieuwe rondes en afroepen.
  - **De ronde waarin de ingangsdatum valt** (of een ronde zonder datums): het object blijft staan als het daar al
    gedaan is (volledig, of ingediend en wachtend op beoordeling). Anders gaat het eruit. Gedeeltelijk gedaan telt als
    nog open.
  - Blijft er van een werkpakket niets over, dan gaat het object helemaal uit het pakket.
- **Ingangsdatum in de toekomst:**
  - Tot die datum blijft het object in de lopende rondes.
  - Op de ingangsdatum valt het besluit vanzelf: al gedaan → blijft staan, anders eruit. Dat gebeurt de eerste keer
    dat een projectbeheerder de app op of na die dag opent.
- **Werkpakketten:** per werkpakket wordt het besluit bewaard in `uitScope[objectId] = { per, blijft, wacht }`.
  `rondeView` in `pakketten.js` filtert daarop.
- **Daarna:**
  - Het object staat niet meer in de objectenlijst; zet het terug met *Ook buiten scope*. Je ziet het label
    *buiten scope* of *uit scope per …*.
  - Het is niet meer te kiezen bij registraties en werkpakketten. Het telt niet mee op het dashboard.
  - Open maatregelen van het object staan niet meer in de lijsten.
  - Registraties die al gedaan zijn blijven bewaard.
- **Weer in scope:** een geplande uit-scope kun je annuleren, of je zet het object weer in scope. Naar keuze komt het
  terug in de werkpakketten waar het uit is gehaald; anders voeg je het zelf weer toe.
- **Verantwoording:**
  - Elke wijziging staat in het logboek van het object.
  - *Objecten → Scopewijzigingen* toont het overzicht met CSV-export voor de verrekening met de opdrachtgever.
  - Op de planning staat bij een vastgezette versie hoeveel objecten sindsdien uit scope zijn gehaald.

## Objectenpagina: pagina's en kolommen

De lijst op de objectenpagina toont standaard **100 regels per pagina**, met knoppen *Vorige*, paginanummers en
*Volgende* en een telling (*"1–100 van 2.345 objecten"*). Logica in `js/objecttabel.js`, getest in
`tests/objecttabel.test.js`.

- **Regels per pagina:** kies 25, 50, 100, 250, 500 of Alle. Dit wordt op dit apparaat onthouden. Na een nieuwe
  zoekopdracht of filter begin je weer op pagina 1. *Alle gevonden selecteren* en het selectievak in de kop werken op
  alle gevonden objecten, niet alleen op de pagina.
- **Kolommen:** met de knop *Kolommen* kies je welke kolommen je ziet.
  - Standaard: naam, type, bouwjaar, conditie, laatste inspectie en planning. Je kunt er laag, materiaal, beheerder,
    locatie en status bij zetten.
  - **Uit de GIS-bestanden:** alle kolommen uit de geïmporteerde bestanden, in de volgorde van het bestand. Kolommen
    die bij geen enkel object gevuld zijn, vallen weg. Met een zoekveld, *Alle GIS-kolommen tonen* en
    *Geen GIS-kolommen*.
  - De keuze wordt per project op dit apparaat bewaard; *Standaard herstellen* zet hem terug. Bij veel kolommen scrolt de
    tabel zijwaarts.
- **CSV exporteren** bevat nu ook alle GIS-kolommen.

## Veiligheid

De app heeft meerdere lagen beveiliging; elke laag wordt automatisch getest.

- **Database (Supabase)**: rijbeveiliging (RLS) op alle tabellen; je ziet alleen projecten van je eigen bedrijf waar je lid van bent; de
  fotomap is privé; API-sleutels worden alleen als vingerafdruk (SHA-256) bewaard. **Update 016** (`supabase/016_veiligheid.sql`) zet alle
  functies met verhoogde rechten dicht voor niet-ingelogde bezoekers (Supabase geeft die standaard aan iedereen); alleen de API-functies
  blijven open, daar beslist de API-sleutel. Ook nieuwe functies zijn daarna standaard dicht.
- **Update 017** (`supabase/017_api_sneller.sql`): snellere API bij grote projecten. Indexen in de bladervolgorde en de
  toegestane projecten één keer per aanroep, zodat elk deel alleen de volgende regels leest. Nieuw is `api_objectcodes`:
  objecten zonder geometrie en kenmerken (tot 5000 per keer), voor koppelingen die alleen codes en namen nodig hebben.
  Zonder 017 kon het ophalen bij ruim 10.000 objecten met zware geometrie stoppen met *canceling statement due to statement
  timeout*. Wat een sleutel mag zien verandert niet (getest in `supabase/tests/017_api_test.sql`).
- **Update 018** (`supabase/018_api_overgeslagen.sql`): API-functie `api_overgeslagen` voor overgeslagen objecten (reden,
  juiste activiteit, toelichting, door, datum; teruggedraaid overslaan komt mee met `verwijderd = true`). Zelfde
  afscherming per sleutel en bedrijf (getest in `supabase/tests/018_api_test.sql`).
- **Update 019** (`supabase/019_api_objectgegevens.sql`): API-functie `api_objectgegevens`: alle tekstgegevens van
  objecten zonder geometrie (code, naam, type, status, laag en laagnaam, materiaal, bouwjaar, afmetingen, beheerder,
  locatie, notities, `kenmerken` met alle GIS-kolommen en `overig`), tot 2000 per keer. Het object wordt één keer
  uitgepakt en pas na het kiezen van het deel gelezen; ook `api_objectcodes` is daarmee sneller (bij zware geometrie
  ca. 7× resp. 25× sneller dan voorheen). Getest in `supabase/tests/019_api_test.sql`.
- **Update 020** (`supabase/020_api_taken.sql`): API-functie `api_taken`: per werkpakket, ronde en object de status en
  gegevens (zie *Taken per ronde en object* bij de API). Snel genoeg voor grote projecten (60.000 regels: < 1 s per deel
  lokaal); te zwaar in één keer, dan haalt het script per werkpakket op. Getest in `supabase/tests/020_api_test.sql` en
  met de kruiscontrole tegen de app (`supabase/tests/kruis`).
- **Update 021** (`supabase/021_api_taak.sql`): API-functie `api_taak`: alle gegevens van één taak (de taakregel uit
  `api_taken`, project met rapportinstellingen, pakket, ronde, object, de registraties die de uitkomst bepalen en de
  overslaanmelding) voor het taakrapport als PDF (Edge Function `taak-pdf`, zie *Taakrapport als PDF* bij de API).
  Zelfde rechten als de andere API-functies. Getest in `supabase/tests/021_api_test.sql`.
- **Update 022** (`supabase/022_areaalverschillen.sql`): tabel `areaalverschillen` (zie *Areaalverschillen*), met
  dezelfde toegangsregels als werklocaties (alleen het eigen bedrijf en project). Getest in
  `supabase/tests/022_areaalverschillen_test.sql`. Zonder deze update werkt de app gewoon; de verschillen blijven dan
  alleen op het toestel.
- **Zelf controleren**: plak `supabase/veiligheidscontrole.sql` in Supabase → SQL Editor → Run (alleen lezen). Elke regel hoort *OK*
  te zijn: RLS op alle tabellen, geen regels voor niet-ingelogden of "iedereen alles", geen open functies, vaste search_path,
  fotomap privé, API-sleutels afgeschermd.
- **Geen ingevoegde code (XSS)**: alle tekst van gebruikers en uit geïmporteerde bestanden (Excel, GIS, decompositie) wordt als tekst
  getoond, nooit als HTML. De test `tests/e2e/veiligheid.e2e.test.mjs` vult alle vrije tekstvelden met aanvalscode en opent alle pagina's
  (pc en telefoon), kaartpopups en vensters; de test controleert ook dat de detectie werkt.
- **Content-Security-Policy** (in `index.html`): de browser voert alleen scripts van de app zelf uit; ingevoegde of externe scripts,
  inline event-handlers, plug-ins en frames worden geblokkeerd, en gegevens gaan alleen naar Supabase, PDOK, OpenStreetMap, Digigids en Open-Meteo (weer).
  De hashes van de drie inline scripts veranderen bij elke versie: draai na het ophogen van de versie `node scripts/csp.mjs`
  (`npm test` faalt als de CSP niet klopt). In de e2e-tests telt elke CSP-overtreding als fout.
- **Clickjacking**: de app weigert te werken binnen een frame van een andere website. Links naar buiten openen met `rel="noopener"`.
- **Nog zelf te doen in Supabase**: update **016** uitvoeren (en 014/015 als dat nog niet is gebeurd), daarna de veiligheidscontrole.
  Aanbevolen instellingen bij Authentication: minimale wachtwoordlengte 10+, *Leaked password protection* aan, en voor beheerders
  tweestapsverificatie (MFA).

## Natuur en omgeving: Natura 2000 en andere PDOK-kaarten

Op alle kaarten zet je in het lagenpaneel (rechtsboven) onder **Natuur en omgeving** doorzichtige kaartlagen aan
(`js/omgevingslagen.js`, WMS van PDOK, per apparaat onthouden, standaard uit):

| Laag | Bron | PDOK-dienst / laag |
|---|---|---|
| Natura 2000 | RVO | `rvo/natura2000/wms/v1_0` · `natura2000` |
| Natuurnetwerk Nederland (NNN, voorheen EHS) | Provincies | `provincies/natuurnetwerk-nederland/wms/v1_0` · `PS.ProtectedSite` |
| Wetlands (Ramsar) | RVO | `rvo/wetlands/wms/v1_0` · `wetlands` |
| Grondwaterbeschermingsgebieden | Provincies | `provincies/grondwaterbeschermingsgebieden/wms/v1_0` · `AM.DrinkingWaterProtectionArea` |
| Gemeentegrenzen | Kadaster | `kadaster/bestuurlijkegebieden/wms/v1_0` · `Gemeentegebied` |
| Hoogtekaart maaiveld (AHN, 0,5 m) | Rijkswaterstaat / AHN | `rws/ahn/wms/v1_0` · `dtm_05m` |

Ze liggen tussen de achtergrond en de objecten, zodat klikken op objecten gewoon blijft werken.

- **Per object** (objectpagina, blok *Natuur en omgeving* onder de registratiegegevens): de app vraagt voor het punt van het object
  op in welk Natura 2000-gebied (met Vogel-/Habitatrichtlijn en gebiedsnummer), NNN-gebied, wetland en grondwaterbeschermingsgebied
  het ligt, in welke gemeente en provincie, en de maaiveldhoogte in m NAP. Ligt het in een beschermd gebied, dan staat er een groene
  melding om te controleren of het werk een vergunning, ecologische toets of extra maatregelen nodig heeft. Dit gebeurt met WMS
  *GetFeatureInfo*: alleen de kenmerken worden opgehaald, geen grote vlakken. Lukt een dienst niet, dan staat er *onbekend* (geen "Nee").
- **Per werkpakket** (detailpagina, blok *Natuur en omgeving*, knop **Controleren**): alle objecten met een locatie langs de vier
  beschermde gebieden, zes verzoeken tegelijk. Daarna zie je per gebied welke objecten erin liggen (met links). Objecten zonder locatie
  en diensten die niet antwoordden worden apart genoemd. Uitkomsten worden onthouden per ~10 m, dus opnieuw controleren is snel.
- Zonder internet staat er dat de controle niet kan; er wordt niets opgeslagen.

Getest in `tests/omgevingslagen.test.js` (adres, uitlezen, onthouden, per gebied) en `tests/e2e/omgeving.e2e.test.mjs` (met nagebootste
PDOK-antwoorden; met `ECHTE_PDOK=1` tegen de echte diensten).

## Bomen: binnen of buiten de bebouwde kom (vergunningcheck vellen)

Of een boom binnen of buiten de **bebouwde-komgrens houtopstanden** staat, bepaalt welke regels gelden bij vellen: binnen de
grens de regels van de gemeente (omgevingsplan, voorheen kapverordening/APV), buiten de grens de provinciale regels voor
houtopstanden (omgevingsverordening: meestal melding vooraf en herplantplicht). Er is geen landelijke kaart van deze grens (niet bij
PDOK, en het Nationaal Wegenbestand heeft geen kenmerk *bebouwde kom*): de gemeente stelt hem zelf vast. Let op: dit is een andere grens
dan de bebouwde kom van de Wegenverkeerswet (de borden).

- **Inladen** (beheerder): *Objecten & GIS → Kaart & lagen*, blok **Bebouwde-komgrens** → *Grens inladen* (GeoJSON, Shapefile-zip of
  GeoPackage, elk coördinatenstelsel dat de GIS-import kent). Vlakken worden overgenomen, een gesloten lijn wordt een vlak, punten en
  open lijnen worden overgeslagen. Gaten in een vlak tellen als buiten. De grens wordt bij het project bewaard (`project.komgrens`,
  coördinaten afgerond op 6 decimalen) en synchroniseert mee. Vervangen en verwijderen kan in hetzelfde blok, met daar ook de telling
  *N bomen binnen · N buiten*.
- **Rekenen gebeurt in de app** (`js/komgrens.js`), dus ook zonder internet. Bomen herkent de app aan het objecttype (boom, bomen,
  beplanting, houtopstand, houtwal, singel, bos).
- **Objectpagina**, blok *Natuur en omgeving*: *Binnen de bebouwde kom* (paars) of *Buiten de bebouwde kom* (groen), met bij bomen
  wat dat betekent voor vellen. Is er nog geen grens, dan staat bij een boom een verwijzing naar het inladen.
- **Kaart**: in het lagenpaneel onder *Natuur en omgeving* staat *Bebouwde-komgrens* als paarse gestreepte lijn (standaard aan als de
  grens er is, per apparaat te kiezen).
- **Werkpakket**: *Controleren* in het blok *Natuur en omgeving* toont ook welke bomen binnen en welke buiten de kom staan (met links).

Getest in `tests/komgrens.test.js` en `tests/e2e/omgeving.e2e.test.mjs` (inladen, kaart, binnen/buiten, werkpakket, verwijderen).

## Kilometrering vaarwegen en snelwegen op de kaarten

Op alle kaarten staan bij inzoomen de **kilometerraaien van de vaarwegen** en de **hectometerpaaltjes langs de rijkswegen**. Bron: het
Nationaal Wegenbestand van Rijkswaterstaat via PDOK.

- **Vaarwegen** (vanaf zoomniveau 13): de app haalt de kilometerpunten zelf op (WFS `nwbvaarwegen`, laag *kmmarkeringen*) en tekent ze als
  eigen markering: een blokje op de raai met een goed leesbaar label met de kilometerwaarde (bijv. *35,0*, met eventuele letter). De labels
  blijven even groot bij in- en uitzoomen en bewegen vloeiend mee. Liggen er raaien aan beide oevers, dan zie je ze allebei.
- **Rijkswegen** (vanaf zoomniveau 14): kaartbeelden van de hectopunten (WMS `nwbwegen`, laag *hectopunten*); die liggen te dicht op elkaar
  (elke 100 m, beide zijden) om los te tekenen. Witte gloed voor leesbaarheid op de luchtfoto.

Ze liggen boven de objecten, maar klikken gaat door naar het object eronder. In het kaartpaneel (knop lagen, rechtsboven) zet je
*Kilometrering vaarwegen* en *Hectometrering snelwegen* los aan of uit; de keuze wordt per apparaat onthouden (standaard aan).

## Objecten zoeken en de kaart in werkpakketten en inspecties

- **Zoeken** werkt op code, naam, type, locatie én GIS-kenmerken, met meerdere woorden tegelijk (bijv. `gazon noord`).
  Dat kan in de objectenlijst, bij het samenstellen van een werkpakket, in de objectentabel van een werkpakket
  (met filter op open / gedaan / overgeslagen) en op de telefoon in de lijst *Nog te doen* (vanaf 6 objecten).
- **Objecten**: schakel tussen **☰ Lijst** en **🗺️ Kaart**. Typ in het zoekveld: de kaart toont alleen de gevonden objecten
  en zoomt erop in (één treffer: direct naar het object, Enter = naar de eerste treffer). Rechts staat de lijst met treffers
  om aan te klikken; met 📍 in de lijst spring je naar het object op de kaart.
- **Werkpakket samenstellen**: de kaart toont de gefilterde objecten (groen = in pakket, grijs = niet).
  Klik op een object om het toe te voegen of eruit te halen, of gebruik **▭ Gebied toevoegen / eruit** en sleep een rechthoek.
- **Werkpakket bekijken**: zoeken filtert ook de kaart; met 📍 achter een objectcode spring je ernaartoe.
- **Inspecties**: schakel tussen **☰ Lijst** en **🗺️ Kaart**. De kaart volgt de filters en kleurt elk object naar het
  oordeel van de laatste inspectie (NEN-conditie, STOWA-urgentie of BVC-klasse); klik voor de inspecties van dat object.

## Snelheid bij grote projecten (paginawissel)

Een project kan tienduizenden GIS-objecten hebben (tientallen MB). Die bij elke paginawissel opnieuw uit de opslag van het
apparaat (IndexedDB) lezen kostte per keer bijna een seconde, en sommige pagina's deden dat meerdere keren. Daarom houdt de app
de gegevens van het **actieve project in het geheugen** (`db.inProject`):

- De eerste pagina na het starten leest ze één keer; daarna wisselt de app in een fractie van een seconde tussen Dashboard,
  Objecten, Werkpakketten, Register, Inbox en Planning (gemeten met 11.000 objecten: van 0,8–3,3 s naar 0,02–0,4 s per pagina).
- **Altijd actueel**: elke wijziging (eigen opslaan, binnengekomen synchronisatie, of een ander tabblad van de app via een
  BroadcastChannel) gooit de cache van die soort gegevens weg; de volgende pagina leest dan opnieuw.
- Elke pagina krijgt eigen kopieën, zodat sorteren of filteren de cache niet raakt. Alleen het project waarin je werkt staat in het geheugen.
- De projectenlijst telt objecten via de index in plaats van alle objecten van alle projecten te lezen.
- Na elke paginawissel verstuurt de app het event `pagina-klaar` (gebruikt door tests en metingen).
- **Bij het opstarten** begint de app meteen met het inlezen van de objecten, tegelijk met inloggen en de rest van het opstarten.
- **Objectstatus** (laatste inspectie en conditie per object, voor dashboard, objectenlijst, inbox en planning) wordt berekend via
  een index van de afgeronde inspecties per object en per bouwdeel, in plaats van voor elk object alle inspecties af te lopen.
- **Sorteren** op code en naam gebruikt één vaste Nederlandse sorteerder (`Intl.Collator`, cijfers als getal) in plaats van
  `localeCompare` met opties bij elke vergelijking (bij 11.000 objecten tientallen keren sneller).
- **Oppervlakte en lengte** van de lagen op de kaart worden per geometrie onthouden.
- Gemeten met 11.000 objecten na deze stappen: dashboard ~0,1 s, objecten ~0,2 s, planning ~0,15 s, inbox ~0,2 s, register
  ~0,02 s, kaart ~0,3–0,4 s (vooral het tekenen van alle vlakken), koude start tot de eerste pagina ~1,4 s.
- **Kaart (#/kaart)**: de kaartvormen worden per geometrie onthouden en bij een volgend bezoek hergebruikt (alleen de kleur
  opnieuw zetten); één klikafhandeling per laag opent de pop-up, in plaats van een pop-up per object. Alleen lagen die echt
  van plek moeten (lijnen boven vlakken, punten bovenop) worden verschoven. Een volgend kaartbezoek kost zo ~0,3 s rekentijd
  in plaats van ~0,5 s.
- **Leeskopie in blokken (koude start)**: IndexedDB rekent per record; 11.000–12.000 objecten los lezen kost bij het
  opstarten ongeveer een seconde, dezelfde objecten in blokken van 500 maar een zesde daarvan. Bij een project vanaf 1.000
  objecten schrijft de app daarom (als het stil is) een kopie in blokken in de store `blokken` (databaseversie 10). De
  gewone store `objecten` blijft de bron voor de wachtrij, de synchronisatie en wijzigingen per object.
  - Elke schrijfactie op de objecten (opslaan, verwijderen, synchronisatie, wissen) zet in **dezelfde transactie** een nieuwe
    *generatie*; een kopie van een oudere generatie wordt niet gebruikt. Dat geldt ook voor andere tabbladen. Daarnaast moet
    het aantal objecten kloppen. Bij twijfel leest de app gewoon per record en maakt daarna een nieuwe kopie.
  - Gemeten met 11.000 objecten: koude start tot de objectenlijst van ~1,2 s naar ~0,4 s (vanaf de tweede start).
  - De kopie kost evenveel opslag als de objecten zelf (bij 12.000 objecten zo'n 20–25 MB extra op het toestel).
  - Test: `tests/e2e/blokken.e2e.test.mjs` (wijziging in een ander tabblad en verwijderen via de synchronisatie zijn na
    herladen zichtbaar). Schrijft een test rechtstreeks in IndexedDB, dan geldt dit niet: houd zulke projecten onder de
    1.000 objecten, of wis de store `blokken`.
- **Project in het geheugen (v273)**: het project zelf kan groot zijn. Een ingelezen decompositie zit in het
  projectrecord en kan tientallen MB zijn (bij *Eerste project* ~33 MB). Elke pagina vraagt het actieve project op, en
  dat telkens uit IndexedDB lezen kostte per paginawissel ~0,5 s plus geheugenopruiming. `db.alle('projecten')` en
  `db.haal('projecten', id)` komen nu uit een geheugencache met hetzelfde ongeldig maken als hierboven (eigen opslaan,
  synchronisatie, ander tabblad); elke aanroep krijgt eigen ondiepe kopieën.
- **Decompositie apart opgeslagen (v276)**: de decompositie staat lokaal in een eigen store `decomposities`
  (`{ id: projectId, decompositie, hash }`, databaseversie 11); het projectrecord bevat alleen de vingerafdruk
  (`_decompHash`, alleen lokaal). Voor de rest van de app verandert niets: `db.haal`/`db.alle('projecten')` hangen
  `decompositie` er weer aan.
  - Opslaan van een project schrijft de decompositie alleen weg als het een ander object is (dus alleen na inlezen,
    bewerken of definitief maken); een gewone instelling opslaan ging bij 29 MB van ~440 ms naar ~2 ms.
  - Na opnieuw lezen wordt het decompositie-object in het geheugen hergebruikt als de vingerafdruk gelijk is.
  - De synchronisatie vergelijkt de bewaarde vingerafdruk met die van het bestand op de server
    (`db.decompositieHash`), in plaats van de hele decompositie om te zetten; na ophalen geeft hij de vingerafdruk van
    het bestand mee. Synchroniseren na een projectwijziging ging bij 29 MB van ~3,2 s naar ~2,1 s (zonder
    decompositie ~1,7 s).
  - Bij het bijwerken van de opslag worden bestaande projectrecords eenmalig omgezet; een oud record met de
    decompositie erin wordt ook nog gelezen (en bij de volgende keer opslaan omgezet).
  - Test: `tests/e2e/decompopslag.e2e.test.mjs`.
- **Planning**: datums worden opgemaakt met één vaste `Intl.DateTimeFormat` en per datum onthouden (`datumNL`). De
  takentabel onder de planning tekent pas als je het blok openklapt, en dan eerst 300 taken (knop *Alle … taken tonen*).
- **Decompositiepagina**: na *Overnemen* of *Bijwerken* tekent de pagina zichzelf alleen opnieuw als je er nog bent
  (eerder kon een late hertekening een pagina waar je intussen naartoe was gegaan overschrijven).
- Gemeten met de echte objecten van *Eerste project* (12.664) en een nagebootste decompositie van 30 MB:
  koude start tot het dashboard van ~2,2–2,5 s naar ~0,85 s; paginawissels van ~1,1 s naar 0,02–0,2 s; planning van
  ~2,2 s naar ~0,17 s.
- **Volumetest** (`npm run test:volume`, 20.000 objecten): dashboard ~1,2 s, objectenlijst ~0,2 s, kaart ~0,5 s,
  werkpakket met 5.000 objecten ~1,5 s.

## Foto's en opslag (snelheid)

- **Datum, tijd en locatie bij elke foto**: onder elke foto staat wanneer en waar hij is genomen, met coördinaten (WGS84, 6 decimalen)
  en op de detailpagina ook RD. De app haalt dit eerst uit de **EXIF-gegevens van de foto** (opnamemoment en GPS van de camera); ontbreken
  die, dan geldt het **moment van uploaden** en de **GPS-positie van het toestel** (met nauwkeurigheid). De herkomst staat erbij
  (*GPS foto* / *GPS toestel ±8 m*, *(upload)*). De gegevens worden bij de foto én in de registratie bewaard (veld `fotoInfo`), zodat ze
  op elk apparaat en na synchroniseren beschikbaar zijn.
- **In de PDF** (rapport uit de app én taakrapport uit de API): onder elke foto, ook bij een bevinding, een stempel
  *27-11-2026 21:35 · Locatie*: datum en tijd in Nederlandse tijd (*(upload)* als het het uploadmoment is) en *Locatie* als
  link naar de kaart, zonder coördinaten (`fotoStempel` in `js/rapport.js`, v257). Zonder gegevens: *Datum en locatie niet
  vastgelegd*. In de app (scherm) blijven de coördinaten staan.
- **In de export**: *Uitkomsten naar Excel* en *Resultaten ronde* krijgen altijd een blad **Foto's** met per foto: object, registratie,
  onderwerp, datum en tijd, breedte- en lengtegraad, X/Y (RD), herkomst van tijd en locatie. Met *Foto's opnemen* staat de foto er ook in.

Onder **Instellingen → Foto's en opslag** (op de telefoon onder Account):

- **Fotoformaat per project** (beheerder, alleen in te stellen op de pc, geldt voor iedereen): *Compact* 1280 px (~150 kB), *Standaard* 1600 px (~250 kB, standaard)
  of *Hoog* 2048 px (~500 kB). Elke foto wordt op het toestel verkleind vóór opslaan en versturen; een telefoonfoto van
  5–8 MB wordt zo 100–500 kB. Locatiegegevens (EXIF) gaan er daarbij af.
- **Foto's van collega's**: alleen die van het project waarin je werkt worden vooraf gedownload (andere projecten pas als
  je ze opent), of kies *pas downloaden bij openen* om data en opslag te sparen.
- **Opruimen**: verwijder foto's van andere projecten van dit apparaat (alleen als ze al online staan).
- De app vraagt de browser om de gegevens te beschermen tegen automatisch opruimen.

## Flora- en fauna-vrijgave (veldcheck)

Eigen tegel op de telefoon. Gebaseerd op de **Gedragscode Soortenbescherming Rijkswaterstaat 2025–2029**
(Omgevingswet; Bal art. 11.45, 11.53 en 11.59), waarin de *veldcheck* de controle is direct voorafgaand aan de
werkzaamheden op de actuele situatie van beschermde soorten en broedgevallen.

- **Gebied en werkzaamheden**: één of meer objecten/GIS-vlakken (of alle objecten van een werkpakket), geplande
  werkzaamheden, activiteit volgens de gedragscode (B&O hfst. 4 of kleinschalige RI hfst. 5) en uitvoeringsperiode.
- **EWP**: kenmerk en versie van het ecologisch werkprotocol; zonder door RWS geaccepteerd EWP kan niet worden
  afgerond (werkproces stap 9). Ook vast te leggen: EWP aanwezig op locatie.
- **Deskundigheid**: ecologisch deskundige (≥ 3 jaar ervaring met de soorten, gebiedskennis, kennis Ow) of een
  medewerker met minimaal certificaat flora en fauna niveau 2 onder aansturing van een deskundige.
- **Controles** (zorgvuldig handelen, tabel 4.2 en 4.13–4.16): bronnen/NDFF, broedgevallen en jaarrond beschermde
  nesten, verblijfplaatsen, kwetsbare periode, markering, verstoringsvrije afstand, werkrichting, fasering, maaihoogte.
- **Waarnemingen**: soortgroep, soort, type (nest, hol, verblijfplaats, groeiplaats …), beschermingsregime, aantal,
  verstoringsvrije afstand, markering, GPS-locatie en foto's.
- **Besluit**: vrijgegeven, onder voorwaarden of niet vrijgegeven, met geldigheid (t/m) en eventuele begeleiding.
  Bij waargenomen nesten, holen of verblijfplaatsen is "zonder voorwaarden" niet mogelijk.
- **Logboek** voor begeleiding, bijzonderheden, onverwacht aangetroffen soorten en afwijkingen (stap 10);
  archiveren minimaal 2 jaar na afloop. CSV-export voor rapportage en NDFF-aanlevering.
- Bij een **werkpakket** kun je "flora- en fauna-vrijgave vereist" aanzetten: uitvoerders zien per object of er een
  geldige vrijgave is en het werkformulier waarschuwt als die ontbreekt (inclusief de voorwaarden).

## Inspectie waterkering (STOWA)

Visuele inspectie van waterkeringen volgens de STOWA-systematiek: *Inspectiewijzers waterkeringen* (STOWA 2012-14,
technisch deel van de Handreiking inspecties waterkeringen) en de *Handreiking inspectie waterkeringen,
operationeel deel* (STOWA VIW 2008-02).

- **Starten**: kies bij een inspectie de soort *Inspectie waterkering (STOWA)*, of maak een werkpakket-ronde met die
  inspectiesoort; uitvoerders openen dan vanzelf het STOWA-formulier (pc en telefoon).
- **Hiërarchie**: type kering (rivierdijk, zeedijk, regionale kering, duin, (haven)dam, hoge grond, kunstwerk) →
  zone (bijv. buitentalud, kruin, binnentalud, teen, berm, teensloot; per type volgens bijlage C) → element en
  schadebeeld (de **61 inspectiewijzers** in 7 categorieën: oevers, gras-, steen- en asfaltbekleding, wegen, overig,
  duinen) → kenmerken. Bij een zone staan de passende schadebeelden bovenaan; de kenmerken per schadebeeld hebben
  de keuzelijsten uit bijlage D (bijv. breedte < 25 / 25-50 / 50-100 / > 100 cm, oorzaak graverij, zand meevoerend).
- **Schadebeeld kiezen in stappen**: elementgroep (grasbekledingen, steenbekledingen, asfaltbekledingen, bijzondere
  constructies, niet-waterkerende elementen, duinen) → element (bijv. zuilen of blokken) → schadebeeld. Daarin zitten
  alle Digigids-schadebeelden én de inspectiewijzers zonder Digigids-tegenhanger (125 in totaal). Na de keuze klapt
  het in tot één regel (groep › element › schadebeeld) met *Wijzig*.
- **Elk gebrek is een punt**: tik op het kaartje bij de waarneming (punt is versleepbaar) of gebruik *Mijn
  GPS-locatie*. Zonder punt kan een inspectie niet worden afgerond. Het resultaat toont alle punten genummerd op de
  kaart, met daaronder een overzichtstabel (elementgroep › element, schadebeeld, zone, Digigids-klasse, urgentie);
  de Excel-export bevat per gebrek RD- en GPS-coördinaten.
- **Per waarneming**: categorie schadebeeld of handhaving, **urgentie groen / oranje / rood** (geen directe actie /
  actie binnen 3 maanden / direct gevaar voor het kerend vermogen), locatie (tekst + GPS), toelichting, maatregel en
  type maatregel (monitoren / verbeteren / reconstrueren), overzichts- en detailfoto's. Rood vraagt een foto en
  geeft na afronden een melding om direct de beheerder te waarschuwen.
- **Digigids** (nationale catalogus schadebeelden, STOWA en Rijkswaterstaat): alle **100 schadebeelden** uit de 6
  categorieën – grasbekledingen, steenbekledingen, asfaltbekledingen, bijzondere constructies, niet-waterkerende
  elementen en duinen. Per schadebeeld beoordeel je de schade met de klassen **Goed / Redelijk / Matig / Slecht**:
  per klasse het criterium (bijv. "Overhang > 5 cm en < 10 cm") of, waar de Digigids geen criterium geeft, het
  bijschrift van de voorbeeldfoto's, met de voorbeeldfoto's zelf; tik de klasse die past, tik een foto om te
  vergroten. 51 schadebeelden zijn gekoppeld aan een STOWA-inspectiewijzer en verschijnen vanzelf bij die wijzer
  (staan er meer bij één wijzer, dan kies je welke); de overige 49 staan per categorie als groep *Digigids – …* in de
  keuzelijst. De foto's worden rechtstreeks van digigids.stowa.nl getoond (alleen met internet); criteria en
  bijschriften zitten in de app en werken offline. De klasse komt in detail, rapport en Excel-export.
  Opnieuw ophalen: `python3 scripts/digigids.py /gids/<categorie>`.
- **Soort inspectie**: voorjaarsinspectie, najaarsinspectie, droogte-inspectie, storminspectie en hoogwaterinspectie.
- **Resultaat**: detail en rapport met kaart (object + GPS-punten van de waarnemingen), waarnemingen als kaarten met
  kenmerken en foto's. Oranje en rood (en groen met maatregel) komen in *Maatregelen*, *Taken* en kunnen aan
  werkzaamheden gekoppeld worden; de Excel-export heeft per inspectie de aantallen rood/oranje/groen en per
  waarneming een regel. Het oordeel van een STOWA-inspectie is de zwaarste urgentie (geen NEN 2767-conditiescore).

## Boomveiligheidscontrole (BVC)

Onder de tegel *Schouw & inspectie* (keuze 🌳 Boomveiligheid). Gebaseerd op het **Boomveiligheidsprotocol
Rijkswaterstaat** (Loo Plan, 30 oktober 2019, definitief) en het CROW **Standaard Uitwisselingsformaat (SUF-BVC)**.

- **Opnamekenmerken (bijlage 2/4)**: KEY, RD-coördinaten, eigenaar, boomsoort (naamlijst RWS, bijlage 8), plantjaar,
  omgevingsrisicoklasse (ORK), controlefrequentie, controleur, datum, boomveiligheidsklasse (BVK), niet aangetroffen,
  gesloten beplanting (met aantal bomen) en opmerking. **KEY** is de sleutel van RWS als het GIS-bestand een kolom *KEY*/*GUID*
  heeft (niet muteren), anders de eigen id. **FOTO** vult de app bij de export automatisch met de fotonamen van de boom
  (bijv. `BM-101_1;BM-101_2`); de inspecteur vult geen fotonummer in, foto's zijn al aan de boom gekoppeld.
  **EIG** (eigenaar) wordt niet door de inspecteur ingevuld (bijlage 2: door RWS, naam district; bijlage 4: niet muteren):
  het staat bij het werkpakket, standaard de opdrachtgever van het project.
- **Boomgebreken (bijlage 3)** met type, plaats (kroon, stam, stamvoet, maaiveld) en gevolg (takbreuk, stambreuk,
  instabiliteit); hinderlijke takken en wortelopdruk worden als bruikbaarheid (geen boomveiligheid) aangeduid.
- **Conclusie**: BVK *geen gebreken / attentieboom / risicoboom / risico- en attentieboom*; de controlefrequentie
  volgt automatisch uit tabel 1 en 2 (6-jaarlijks, 3-jaarlijks of jaarlijks) en bepaalt de volgende controle.
- **Maatregelen**: boom verwijderen, veiligheidssnoei, nader onderzoek, boomband verwijderen, opdruk verharding
  verhelpen; urgentie *acuut (48 uur)* of *binnen 3 maanden*. Te vellen bomen moeten gemarkeerd zijn (oranje streep).
  BVC-maatregelen verschijnen in het maatregelenoverzicht, de taken en bij werkzaamheden.
- **Controles**: kwalificatie controleur (ETW, ETT, gecertificeerd boomveiligheidscontroleur of gelijkwaardig),
  methode (VTA/IBA/SIA), waarschuwing buiten de controleperiode juli–november, hint bijzondere boom (> 40 / > 90 cm dbh),
  melding bij beschermde soorten in de boom (koppeling naar een flora- en fauna-vrijgave).
- **Als werkpakket**: kies bij een ronde van een werkpakket *Schouw / inspectie* → *Boomveiligheidscontrole* en stel het samen uit
  de ingeladen GIS-lagen (bomen als punten, gesloten beplantingen als vlakken). Uitvoerders openen vanuit het pakket
  direct het BVC-formulier; de voortgang (bijv. 12/80), de samenvatting en de SUF-export per pakket volgen vanzelf.
  Bij het inladen worden laagnamen als *bomen* en *singels/houtwallen* herkend als *Boom* of *Gesloten beplanting*,
  kolommen als *boomnummer* als code, en kenmerken als *boomsoort* (Latijn of Nederlands), *plantjaar*,
  *diameter*, *ORK* en *aantal* gebruikt als voorinvulling van de controle.
- **Basisgegevens eenmalig instellen per BVC-werkpakket**: bij een ronde *Boomveiligheidscontrole* staat in het werkpakket
  het blok *Basisgegevens (eenmalig instellen)*. Kies per veld uit welke **kolom van het GIS-bestand of de decompositie**
  boomsoort, plantjaar, stamdiameter en ORK komen (herkenbare kolommen zijn voorgeselecteerd), met per veld hoeveel bomen een
  waarde hebben en voorbeelden; en vul de eigenaar (EIG) in. De inspecteur ziet de basisgegevens dan al ingevuld en ingeklapt
  (*Zomereik · 1968 · 58 cm · ORK Midden*), met per veld de herkomst, en controleert ze alleen (§ 6.2). Gegevens van een eerdere
  controle van dezelfde boom gaan voor. Boomsoorten worden herkend in Latijn of Nederlands (bijlage 8), plantjaren ook uit
  een datum. Stamdiameter is geen SUF-kenmerk en alleen nodig voor het criterium bijzondere boom (bijlage 7).
- **Samenhang ORK en BVK** (adviezen bij de conclusie): ORK is de plek, BVK de boom. *Risicoboom bij ORK Laag* kan (na de
  maatregel 6-jaarlijks, tabel 2). *Attentieboom bij ORK Laag/Midden*: volgens tabel 1 horen attentiebomen bij ORK Hoog.
  *ORK Geen*: buiten valafstand, alleen bureau-analyse. *Attentieboom in gesloten beplanting*: wordt niet onderscheiden.
  *Nader onderzoek*: alleen bij bijzondere bomen (§ 6.3.2).
- **Nieuwe boom inmeten** met GPS (protocol: max. ca. 3 m afwijking); basisgegevens worden bij de boom bewaard en
  bij elke controle geverifieerd.
- **Rapport** per boom (bijlage 5) en **SUF-BVC export** (boom, boomgebreken, maatregelen) per project of werkpakket;
  bij een BVC-werkpakket een samenvatting per klasse en maatregel.

## Storingen- en gebrekenregister (kantoor ↔ buiten)

Het register (**Werkpakketten → Storingen en gebreken**, of `#/storingen`) werkt twee kanten op:

- **Kantoor zet klaar**: *＋ Storing of gebrek klaarzetten* – object, wat het is, wat er aan de hand is, referentie (meldingsnummer),
  gemeld om, **urgentie**, **wie het oplost** (of iedereen) en een instructie voor buiten.
  - **Locatie:** bij een **puntobject** is de locatie automatisch dat punt. Bij een **lijn of vlak** vraagt het formulier de
    **exacte locatie**: tik op de kaart (de speld is versleepbaar) of gebruik *Mijn locatie gebruiken* (GPS van het toestel).
    Zonder locatie kun je de melding niet opslaan. Heeft het object geen ligging, dan mag je de plek optioneel aanwijzen.
  - **Foto's:** met *Foto toevoegen* (op de telefoon direct de camera) kun je een of meer foto's bij de melding zetten.
    Ze staan in het register (fototeken bij de melding) en bovenaan het storingsformulier van wie hem oplost, samen met de
    precieze plek (link naar de kaart).
  - **Urgenties per contract:** onder **Instellingen → Contract** staat het blok *Urgenties storingen en gebreken*. Daar zet je de
    urgenties uit het contract, van meest naar minst urgent, elk met een termijn (bijv. *Spoed – binnen 2 uur*). Inladen kan
    met *Importeren uit Excel* (kolom A = naam, kolom B = termijn, een kopregel mag) of *Plakken uit contract* (een regel per
    urgentie, naam en termijn gescheiden door tab of puntkomma). Zonder eigen lijst gelden de standaardurgenties (direct,
    binnen 24 uur, deze week, normaal). Buiten gemeld = standaard de bovenste, op kantoor = de onderste. De meest urgente
    krijgen in het register een kleur (rood, lichtrood, geel), de onderste niet. Meldingen uit het koppelschema krijgen de
    urgentie uit de lijst die het best past; oude meldingen houden hun urgentie.
- **Buiten** staat op de startpagina de tegel **Storingen en gebreken** met het aantal dat klaarstaat (en hoeveel *direct*). Daar zie
  je wat voor jou (of voor iedereen) klaarstaat; **Oplossen** opent het storingsformulier met object, melding, referentie en de
  instructie al ingevuld. Buiten kun je ook **nieuw** iets doen: *Storing of gebrek oplossen* (direct oplossen) of *Alleen melden –
  later oplossen* (komt als open melding in het register).
- **Filteren en kolommen (pc)**: onder de kolomkoppen staat een filterrij: nummer/referentie, urgentie, object (ook de extra
  objecten), soort, melding, werkpakket, gemeld (datum of naam), wie lost op en registraties. Bovenaan blijven zoeken, status en
  herkomst; *Filters wissen* zet alles terug en er staat hoeveel van het totaal je ziet. **Kolommen verplaatsen**: sleep een kolomkop
  naar een andere plek, of gebruik *Kolommen* (volgorde met ↑ ↓ en kolommen tonen of verbergen; *Standaard* zet het terug). De
  indeling wordt per apparaat onthouden. Het register gebruikt de volle schermbreedte.
- **Meer objecten bij één melding** (uitzondering, geen standaard): in het meldingsformulier staat onder het object de link
  *＋ Meer objecten bij deze melding*, bijv. als één kabelbreuk meerdere lantaarnpalen raakt. De extra objecten staan als chips
  (met × om weg te halen) en zijn te kiezen via zoeken of de kaart. In het register staat *＋ N objecten: codes* onder het
  hoofdobject, het objectfilter en zoeken vinden ook de extra objecten, en de Excel-export heeft de kolom *Ook betrokken
  objecten*. Wie de melding oplost, ziet de betrokken objecten bovenaan; de registratie gaat over het hoofdobject.
- **Twee smaken herstel**: bij het oplossen kies je **Functioneel hersteld** (het werkt weer, maar er volgt nog een definitief
  herstel – de melding blijft open, en je vult in wat er nog nodig is), **Definitief hersteld** (klaar, de melding gaat dicht) of
  **Niet hersteld** (vervolg nodig). Een functioneel herstelde zaak staat in het register en op de kaart in het blauw als
  *Functioneel hersteld*, met de knop *Definitief herstellen*; wie dat doet, ziet bovenaan wat er bij het functionele herstel is
  gedaan en wat er nog nodig was. Het statusfilter heeft de keuze *Functioneel hersteld*. De Excel-export heeft per zaak
  *Functioneel hersteld om* en *Hersteltijd functioneel (uur)* naast *Definitief hersteld om* en *Doorlooptijd definitief (uur)*
  (gemeld → hersteld; ging het meteen definitief, dan is functioneel hetzelfde moment).
- **Status per zaak**: *Open* (nog niets gedaan), *In behandeling* (wel geregistreerd, maar functioneel of niet hersteld – een volgende
  ploeg doet het **vervolg** of het definitieve herstel vanuit dezelfde zaak), *Definitief hersteld* of *Vervallen* (bijv. dubbel gemeld; weer te heropenen). Alle
  registraties van een zaak staan eronder, met datum, uitvoerder, resultaat, beoordeling en de opgetelde bestede uren.
- **Filters**: standaard *open en in behandeling*; verder op status, soort, herkomst (kantoor of buiten) en zoeken op object,
  referentie, object, melding of persoon. De **referentie** staat vooraan, als eerste kolom (op de telefoon vooraan in de regel). **Referentie vergeten?** Klik in het register op *＋ Koppelen* (of op het potloodje achter een bestaande referentie) om hem achteraf te koppelen, te wijzigen of te verwijderen. Hij geldt voor de hele zaak; wie en wanneer wordt vastgelegd.
- **Exporteren** (knop in het register): kies *wat nu in de lijst staat* (met de filters) of *alles*, en eventueel een periode
  (dit jaar, vorig jaar, deze maand of een eigen periode, op de meldingsdatum). Je krijgt een Excel met de bladen **Overzicht**
  (aantallen per status, manuren en materieeluren), **Register** (één regel per storing: referentie, status, urgentie, object,
  melding, gemeld om/door, toegewezen aan, laatste resultaat, vervolg, opgelost om, **doorlooptijd in uren**, manuren, materieeluren),
  **Registraties** (elke registratie, ook functioneel herstel en vervolg, met beoordeling) en **Bestede uren** (elke regel uit de
  urentabel: werknemer, auto, boot, … met aantal en uren). Datums zijn echte Excel-datums, uren echte getallen.
- **Server**: voer eenmalig `supabase/008_meldingen.sql` uit (alleen een nieuwe tabel; er wordt niets gewijzigd of verwijderd).
  Zolang dat niet is gebeurd, werkt alles lokaal en toont het register een melding; de rest van de synchronisatie gaat gewoon door.

## Storingen en gebreken – altijd open

Een storing of gebrek moet je altijd kunnen oplossen, ook ’s nachts en zonder dat er een werkpakket klaarstaat:

- **Telefoon**: tegel **Storing of gebrek oplossen** op het startscherm. **Pc**: Werkpakketten → kaart **Storingen en gebreken** → *Storing of gebrek
  oplossen*. Ook de werkpakketkiezer biedt deze optie als er geen passende ronde is.
- Formulier: object (zoeken, dichtbij, kaart of decompositie), **wat is het** (storing, gebrek, schade, melding, calamiteit), **wat was er aan de
  hand**, gemeld om, **wat heb je gedaan**, opgelost om, foto's en het **herstel**: functioneel hersteld, definitief hersteld of niet hersteld (dan vraagt de app
  welk vervolg of wat er voor het definitieve herstel nodig is). Openstaande maatregelen van het object kun je meteen afvinken als uitgevoerd.
- Het wordt een gewone werkregistratie (soort *Storing / gebrek verhelpen*) zonder werkpakket; hij gaat ter beoordeling naar de inbox, staat in
  Mijn geschiedenis en in het overzicht **Storingen en gebreken** (met doorlooptijd), en in de export **Uitkomsten naar Excel** als
  "Storingen en gebreken (zonder werkpakket)" met de storingsgegevens als kolommen. Vervolg nodig komt in het blad Vervolgacties.
- Recht **Storingen oplossen** (standaard aan) per persoon in te stellen bij Toewijzen. Werkt offline; versturen gebeurt zodra er verbinding is.


**Referentie** (optioneel): een vrij veld voor bijv. het meldingsnummer of ticket van de opdrachtgever. Het staat op de
detailpagina, in de storingenlijst (achter het type, en doorzoekbaar) en in de uitkomsten-export (*Storing: referentie*).

**Bestede uren** (verplicht): in het formulier *Storing of gebrek oplossen* staat een tabel waarin je per regel invult wat er is
ingezet – **Werknemer**, **Auto / bus**, **Vrachtwagen**, **Boot**, **Kraan / hoogwerker**, **Aggregaat / pomp** of **Overig
materieel** – met *wie / welke* (naam, kenteken, bootnummer), **aantal** en **uren**. Met *＋ Regel toevoegen* voeg je regels toe;
aantal × uren telt op tot een totaal, gesplitst in manuren en materieeluren. Minstens één regel met uren is verplicht. De tabel
staat op de detailpagina, het totaal in de storingenlijst, en de uitkomsten-export krijgt de kolommen *Storing: bestede uren*,
*manuren* en *materieeluren*. Het gewone veld *Uren* van de werkzaamheid krijgt de manuren.

## Object kiezen in een formulier

Waar je in een inspectie, schouw of werkzaamheid zelf het object kiest (bijv. een inspectie na incident, of een pakket met meerdere objecten),
staan drie knoppen in plaats van een lange keuzelijst:

- **Zoeken** – op code, naam, type of kenmerk; met **Dichtbij mij** staat het dichtstbijzijnde object bovenaan, met de afstand erbij.
- **Op kaart** – tik het object aan en kies **Dit object kiezen**; **Naar mijn locatie** centreert de kaart op je positie.
- **Decompositie** (als die is ingeladen) – kies in de boom object → element → bouwdeel het gekoppelde GIS-object. Bij een NEN 2767-inspectie
  verschijnen daarna direct de bouwdelen die bij dat object horen.

Binnen een werkpakket zie je alleen de objecten van dat pakket.

## NEN 2767: bouwdeel en gebrekenlijst per inspectietype

Bij een inspectietype met methodiek NEN 2767 (Instellingen → Inspectietypen) stel je in:

- **Bouwdeel per gebrek** komt uit:
  - **Decompositie** (standaard): de bouwdelen van de decompositie die bij het object horen; per bouwdeel een conditie.
    Heeft het object geen decompositie, dan de gebrekenlijst.
  - **Kolom uit het GIS-bestand**: kies een kolom van de GIS-objecten (bijv. *bouwdeel* of *beheertype*; hoofdletters maken niet uit).
    De keuzelijst bevat alle waarden uit die kolom; bij een nieuw gebrek staat de waarde van het object al ingevuld.
  - **Gebrekenlijst**: de bouwdelen uit de ingelezen gebrekenlijst.
- **Gebrekenlijst** (Excel of CSV, zie *Sjabloon*): kolommen **Code**, **Bouwdeel** (leeg = bij elk bouwdeel), **Gebrek** en **Ernst**
  (gering/serieus/ernstig, G/S/E of 1/2/3). Zoals NEN 2767-4 voorschrijft ligt de ernst per gebrek vast: de inspecteur ziet alleen
  de gebreken van het gekozen bouwdeel (plus de algemene), en de ernst wordt automatisch ingevuld (aan te passen).
  De officiële NEN 2767-4-gebrekenlijsten zijn van NEN (auteursrecht) en zitten daarom niet in de app; lees die van de
  opdrachtgever in. Zonder lijst geldt een algemene lijst (geen officiële NEN-lijst) en kiest de inspecteur de ernst zelf.

De instellingen gaan mee met het inspectietype in de bibliotheek en worden bij elke inspectie bewaard.

## Externe inspecties inlezen

Gebreken en conditiescores van een ander bedrijf of uit een ander systeem lees je in via **Inspecties → Externe inspectie
inlezen** (beheerders en beoordelaars; ook als optionele stap "Bestaande inspecties inlezen" in het stappenplan).

1. **Sjabloon downloaden**: tabblad *Gebreken* (één regel per gebrek), *Uitleg* (per kolom) en *Objecten en bouwdelen* met de
   object- en bouwdeelcodes van het project. Kolommen: Objectcode*, Inspectiedatum*, Bouwdeelcode, Bouwdeel, Status bouwdeel, Reden
   niet geïnspecteerd, Gebrek, Ernst, Intensiteit, Omvang (%), Conditiescore, Toelichting, Maatregel, Urgentie, Kostenraming, Inspecteur, Bedrijf.
   Andere gangbare kopnamen (bijv. "Object ID", "Conditie", "Opmerking") worden ook herkend.
2. **Score**: de voorkeur is **ernst, intensiteit en omvang** per gebrek; dan berekent de app de conditiescore volgens NEN 2767.
   **Alleen een conditiescore (1–6)** mag ook (opgeslagen als handmatige score). Half ingevulde ernst/intensiteit/omvang zonder score
   wordt geweigerd; staan beide er, dan telt de berekening en meldt de controle een afwijking.
3. **Bouwdelen** (bij een decompositie): "Geen gebreken" = score 1, "Niet geïnspecteerd" = geen score. Voor bouwdelen van het object die
   **niet in het bestand staan** kies je bij het inlezen: **score 1** (alleen gebreken aangeleverd) of **niet geïnspecteerd** (de vorige
   score blijft gelden).
4. **Controleren**: per object en datum één inspectie; regels met een onbekend object of bouwdeel of onleesbare waarden worden met
   regelnummer gemeld en overgeslagen. Hetzelfde bestand opnieuw inlezen werkt de inspecties bij (sleutel: object + datum + bedrijf).
5. **Opslaan**: gewone afgeronde inspecties met label **Extern** (bedrijf, systeem, bestand, datum van inlezen), op **te beoordelen**.
   Ze tellen mee in de staat van het areaal, bouwdeelscores, maatregelen, kaart en koppelschema.

Logica: `js/externeinspectie.js` (`leesRegels`, `maakInspecties`); inspectieveld `extern`.

## Werksoorten per project

Bij het inrichten (stappenplan, stap **Werksoorten vaststellen**, of Instellingen → **Werksoorten**) stel je de keuzelijst
"soort werk" voor het project vast. Je begint met de standaardlijst (Klein onderhoud, Reparatie, Reiniging, Groenonderhoud,
Conserveren / schilderen, Vervangen onderdeel, Voegen / kitwerk, Afwatering vrijmaken, Graffiti verwijderen, Storing verholpen,
Calamiteit / noodmaatregel, Overig); "Afzetting / verkeersmaatregel" staat er niet meer in. Toevoegen, weghalen, volgorde en
hernoemen kan; per soort zie je hoe vaak hij al gebruikt is. Hernoemen past werkpakketten (rondes, afroep) en formuliervelden
("alleen bij") mee aan; eerdere registraties houden de soort waarmee ze zijn vastgelegd en blijven filterbaar.

Waar je de werksoorten terugziet (zo werken ze als snelle filter): het werkformulier (pc en telefoon), werkpakketten/rondes/afroepen,
het filter in de lijst Werkzaamheden, het dashboard (per werksoort en het kaartblok), extra formuliervelden, object overslaan
("verkeerde onderhoudsactiviteit") en de Excel-exports. Logica: `js/werksoorten.js`; projectveld `werksoorten` (lijst met namen).

## Werkformulieren (zoals inspectietypen)

Instellingen → **Werkformulieren** toont per werksoort het formulier voor werkzaamheden: de vaste velden (datum, soort, uren,
uitvoerder, foto's en locatie) staan er altijd in, en per werksoort voeg je met **Vragen bewerken** eigen vragen toe (met voorbeeld
op telefoon en pc). **Vragen voor alle werkzaamheden** geldt voor elke werksoort. De medewerker krijgt automatisch het formulier van
de werksoort uit het werkpakket. Werksoorten toevoegen, hernoemen, volgorde en "locatie intekenen" blijven op **Werksoorten**.

## Standaardvragen per project (altijd bovenaan)

Instellingen → Formulieren → **Standaardvragen** heeft twee tabbladen: **Werkzaamheden** en **Inspecties en schouw**. Bij een inspectievraag kies je of hij bij beide, alleen bij inspecties of alleen bij een schouw hoort. Een vraag hier staat in
élk formulier van die soort, altijd bovenaan het blok met extra vragen. Daaronder, na de tussenkop *Vragen bij dit formulier*,
volgen de vragen van het formulier zelf: per werksoort (Werkformulieren) of per inspectietype (Inspectietypen).

- Bij schouw & inspectie kies je per standaardvraag: *Inspecties en schouw*, *Alleen inspecties* of *Alleen schouw*.
- Of een inspectietype een inspectie of een schouw is, stel je in bij het type (*Soort formulier*); standaard is een type met
  "schouw" in de naam een schouw.
- Technisch zijn standaardvragen de vragen zonder "alleen bij"; bestaande algemene vragen zijn dus automatisch standaardvragen
  (bij inspecties voor inspecties én schouw). In de exports staan ze zoals elke andere vraag (één kolom per vraag).

## Soort inspectie en weer

- **Soort inspectie** ligt vast in het formulier: die komt uit het werkpakket (de ronde), bij een incident is het
  "Inspectie na incident / calamiteit", en een bestaande inspectie houdt haar eigen soort. Er is geen keuzelijst meer.
- **Weersomstandigheden** worden bij een nieuwe inspectie (ook STOWA) automatisch ingevuld met het actuele weer op de plek van het object
  (zonder plek: de GPS van het toestel), via Open-Meteo (gratis, geen account). Alleen een afgeronde positie (ca. 1 km) wordt verstuurd.
  Onder het veld staat bijv. "Automatisch opgehaald: 9 °C, wind 21 km/u". Zelf een andere keuze maken kan altijd; zonder internet
  blijft het veld leeg. Logica: `js/weer.js`.

## Eigen dashboard

Op het dashboard (pc) kiest iedereen zelf wat hij ziet: **Dashboard aanpassen**. Blokken toevoegen of weghalen, de volgorde bepalen
(slepen of ↑ ↓) en per blok kiezen of het **breed** of **smal** (halve breedte) is. De indeling geldt per persoon, per project en per weergave
(opdrachtnemer / opdrachtgever) en wordt op het apparaat bewaard. **Standaard herstellen** zet de indeling terug. Een beheerder kan de
eigen indeling met **Als standaard voor dit project** instellen als startpunt voor iedereen in het project.

Beschikbare blokken: Kerncijfers (tegels), Uitgevoerde werkzaamheden, Lopende rondes – op schema?, Voortgang per werkpakket, Open
maatregelen, Vervolgacties, Te beoordelen (alleen voor beoordelaars), Staat van het areaal (verdeling conditie/oordeel; zie hieronder), Kaart, Recente inspecties en Recente werkzaamheden.

**Staat van het areaal** is gekoppeld aan de NEN 2767-decompositie: er wordt geteld per laagste onderdeel (meestal het bouwdeel), met de
laatst gemeten bouwdeelscore. Heeft een bouwdeel geen eigen score, dan telt de zwaarste uitkomst van de GIS-objecten die eraan (of aan het
element/object erboven) hangen. Zonder decompositie zijn de GIS-objecten de eenheden. Bomen met boomveiligheidsklasse *Geen gebreken* tellen
niet mee in deze tegel (attentie- en risicobomen wel).

**Kerncijfers (tegels)**: staat standaard bovenaan. In **Dashboard aanpassen** klap je in het blok **Tegels kiezen** open en vink je
aan welke tegels je ziet (volgorde = volgorde van aanvinken). De keuze hoort bij je indeling, dus ook bij *Als standaard voor dit project*.

| Groep | Tegel | Zichtbaar voor |
|---|---|---|
| Planning | Lopende rondes · Achter op schema · Voortgang lopende rondes (%) · Start binnen 14 dagen · Rondes afgerond (60 dagen) | beide |
| Uitvoering | Werk deze week · Werk (30 dagen) | beide |
| Uitvoering | Uren deze week (als uren aan staan) · Vervolg nodig · Overgeslagen (30 dagen) · Afgekeurd – opnieuw doen · Te beoordelen (alleen beoordelaars) | alleen opdrachtnemer |
| Inspectie en areaal | Open maatregelen · Directe maatregelen · Inspecties (30 dagen) · Objecten in beheer | beide |
| Inspectie en areaal | Raming open maatregelen (als kosten aan staan) | alleen opdrachtnemer |
| Storingen en gebreken (functie *storingen*) | Open storingen en gebreken · Urgente storingen | beide |
| Flora en fauna (functie *ecologie*) | Zonder geldige vrijgave | alleen opdrachtnemer |
| Koppelschema (functie *koppelschema*) | In de doorzetbak | alleen opdrachtnemer |

Tegels **alleen opdrachtnemer** worden in de weergave *Opdrachtgever* nooit getoond en zijn daar ook niet te kiezen, ook niet als ze in
een projectstandaard staan. Tegels van een functie die in het project uit staat, verdwijnen vanzelf. De catalogus staat in
`js/dashboard.js` (`TEGELS`, `zichtbareTegels`); de waarden worden in `dashboard()` in `js/app.js` berekend (`TEGEL_WAARDE`).

**Voortgang per werkpakket**: rechtsboven in het blok kies je **Compact** of **Uitgebreid**. *Uitgebreid* is de bekende weergave met een
kaart per werkpakket (status, rondes, voortgangsbalk en aantallen). *Compact* toont één regel per werkpakket: naam, balk, percentage en
status, handig bij veel werkpakketten. Tik op een regel om **dat werkpakket** open te klappen naar de uitgebreide weergave; zo kun je
per werkpakket kiezen wat je ziet. Zowel de weergave als welke werkpakketten zijn opengeklapt worden per apparaat onthouden.
Wisselen gebeurt direct, zonder dat de pagina opnieuw laadt of verspringt.

**Kaartblok**: kies met de knoppen boven de kaart welke werkpakketten je ziet (één, meerdere of "Alle objecten") en waarop de kleur is
gebaseerd: **voortgang** (te doen / gedaan / overgeslagen in de actieve ronde), **werkpakket** (elk pakket een eigen kleur) of **laatste oordeel**.
De legenda en het aantal objecten staan onder de kaart; een klik op een object toont per werkpakket de status. Je keuze wordt in je
dashboardindeling bewaard.
Ook **geplande** rondes tellen mee (niet alleen actieve en afgeronde): objecten die nog niet gedaan zijn, krijgen de kleur *Te doen* en
niet het grijs van *Overgeslagen*. (De mobiele kaart van de uitvoerders toont nog steeds alleen actieve rondes.)
Net als op de mobiele kaart telt per werkpakket alleen de **actuele ronde**: van de rondes in de periode die bovenaan het
dashboard is gekozen (standaard dit jaar) de ronde die het dichtst bij vandaag ligt; afgeronde rondes tellen mee. In de popup
staat welke ronde dat is (bijv. *Jaarlijkse schouw (Schouw 2026, 1 apr – 30 apr 2026): gedaan*). Kies *Volgend jaar* om de
volgende ronde te zien.

Met **Registraties** bekijk je de kaart per soort registratie: werkzaamheden (alle of per werksoort), inspecties (alle of per
inspectiesoort), open maatregelen, flora- en fauna-vrijgaven of overgeslagen objecten, over een **periode** (7/30/90 dagen, een jaar of alles).
De kaart toont dan alleen objecten met zo'n registratie, gekleurd naar de uitkomst van de laatste: werk gereed of vervolg nodig, het oordeel van de
inspectie, de urgentie van de maatregel of het besluit van de vrijgave. Gecombineerd met de werkpakketknoppen tellen alleen registraties uit die
pakketten mee. Een klik op een object toont de laatste registraties met een link ernaartoe.

## Objecten aan werkpakketten koppelen

Twee manieren, allebei op de pc (beheerders):

- **Vanuit Objecten**: filter op type, conditie, planning, laag en op **kenmerken** (bijv. `beheertype = Gazon` **en** `maaifrequentie = 4`;
  met **＋ Kenmerk** voeg je nog een voorwaarde toe). Vink objecten los aan of kies **Alle gevonden selecteren**. Daarna:
  **Aan werkpakket toevoegen** (kies een lopend pakket; objecten die er al in zitten worden overgeslagen) of
  **Nieuw werkpakket met selectie** (het pakketformulier opent met deze objecten al gekozen).
- **In het werkpakket (Objecten samenstellen)**: dezelfde kenmerkfilters, met meerdere voorwaarden tegelijk, plus aanvinken in de lijst,
  aanklikken op de kaart en een gebied slepen.

Kies je een andere laag of type, dan vervallen kenmerkfilters die daar niet voorkomen.

## Uitkomsten van werkpakketten naar Excel (pc)

Werkpakketten → **Uitkomsten naar Excel** (of op de pagina van één werkpakket). Kies de werkpakketten, eventueel een periode, welke registraties
(werkzaamheden, inspecties, overgeslagen objecten) en of je alleen goedgekeurde registraties wilt. Het bestand heeft vijf bladen:
Vink **Foto's opnemen** aan voor een extra blad *Foto's* met per object en registratie de foto's (algemeen, formulier, bevindingen,
boomgebreken, waarnemingen); handig bij de resultaten van een schouwronde. Het bestand wordt dan groter.

| Blad | Inhoud |
|---|---|
| **Overzicht** | Selectie en per werkpakket/ronde: objecten, gedaan, overgeslagen, open en percentage gereed |
| **Registraties** | Eén regel per registratie met álle antwoorden in kolommen: werk-/inspectiesoort, object, datum, uitvoerder/schouwer, status, beoordeling, oordeel, omschrijving, materiaal, vervolg, uren, reden overslaan, elk extra formulierveld en elk checklistpunt, coördinaten |
| **Antwoorden** | Dezelfde antwoorden onder elkaar (vraag / antwoord), handig voor draaitabellen |
| **Bevindingen** | Alle gebreken en bevindingen uit inspecties (NEN, eigen typen, checklist, BVC, STOWA) met oordeel, maatregel, urgentie, raming en GPS-locatie |
| **Vervolgacties** | Input voor nieuw werk: open maatregelen (met "uitvoeren vóór" uit de urgentie), werkzaamheden met "vervolg nodig" en overgeslagen objecten, gesorteerd op urgentie |

Kopieer de objectcodes uit Vervolgacties naar het blad Objecten van het werkpakket-sjabloon om er direct een nieuw werkpakket van te maken.
Kosten- en urenkolommen vervallen als die in het project zijn uitgezet. Alleen afgeronde inspecties tellen mee (geen concepten).

## Demo-accounts (iemand laten uitproberen)

Bij **Instellingen → Personen → Persoon uitnodigen** kies je bij *Organisatie* **Demo (uitproberen)** en een einddatum (standaard
14 dagen). De app maakt dan automatisch een eigen project **Demo – naam** met voorbeeldgegevens (objecten, werkpakketten, inspecties,
werkzaamheden) en zet alleen die persoon erin. Je echte projecten ziet hij niet – ook de server geeft ze niet.

- **Wat kan een demo-gebruiker**: dashboard (en zelf indelen), objecten, werkpakketten en planning bekijken, de kaart, werkzaamheden
  registreren, schouwen en inspecteren met foto's, storingen melden en oplossen, exporteren. Alles blijft in zijn demo-project.
- **Wat niet**: instellingen, personen, toewijzen, inbox (goedkeuren), GIS- en decompositie-import, eisbibliotheek, projecten,
  werkpakketten en objecten aanmaken of bewerken, en verwijderen. Directe links daarheen sturen terug naar het dashboard.
- **In beeld**: een gele balk *Demo · nog X dagen* bovenaan, en op het dashboard en de telefoon een kaart *Welkom! Probeer dit eens*
  met de mooiste functies om mee te beginnen (sluitbaar).
- **Einddatum**: na de einddatum toont de app "Je demo-toegang is verlopen". In de personenlijst staat de einddatum met een knop
  *+14 dagen* om te verlengen. Voer `supabase/009_demo.sql` eenmalig uit om de einddatum ook op de server af te dwingen.

## Opdrachtgever ziet alleen geaccepteerde registraties

Werkzaamheden en inspecties worden pas zichtbaar voor de **opdrachtgever** als iemand van de **opdrachtnemer** ze heeft
**goedgekeurd** (geaccepteerd).

- **Wie is opdrachtgever?** Kies het al bij het **uitnodigen** (Instellingen → Personen → *Organisatie*: Opdrachtnemer of
  Opdrachtgever; geldt voor de aangevinkte projecten). In de personenlijst staat een kolom **Organisatie** om het later te wijzigen
  (voor alle projecten van die persoon; projecten waar iemand opdrachtgever is, zijn geel gemarkeerd). Per project kan het ook in
  **Werkpakketten → Toewijzen**, tabel *Wat mag iemand doen*. Beheerders gelden altijd als opdrachtnemer.
- **Wat ziet een opdrachtgever?** Alleen goedgekeurde werkzaamheden en afgeronde, goedgekeurde inspecties – overal: dashboard,
  lijsten, kaarten, logboek, voortgang en percentages, rapporten en exports. Concepten, ingediende en afgekeurde registraties blijven
  onzichtbaar; een directe link toont "nog niet geaccepteerd door de opdrachtnemer". Registraties van vóór de goedkeuringsstap
  gelden als goedgekeurd. Eigen registraties ziet iemand altijd.
- **Alleen het dashboard**: een opdrachtgever heeft toegang tot het dashboard (op pc én telefoon), zijn account en de projectkeuze.
  Het menu toont alleen *Dashboard*; andere pagina's (ook via een directe link) sturen terug naar het dashboard. Koppelingen in de
  blokken ("Alle werkpakketten →", rijen, "Object openen" op de kaart) zijn voor hem uitgeschakeld. De weergave staat vast op
  *Opdrachtgever* (geen schakelaar), en met **Dashboard aanpassen** stelt hij zelf in welke blokken hij ziet (alleen voor hemzelf).
- **Uitleg bij het inloggen**: bovenaan het dashboard staat een uitlegkaart *Welkom – zo werkt jouw dashboard*: wat je ziet (alleen
  geaccepteerd werk), de periodekeuze, de kaart, zelf indelen in vier stappen en een uitklaplijst met alle blokken. Met *Begrepen*
  verdwijnt hij (per apparaat onthouden); de knop **Uitleg** bovenaan haalt hem terug.
- **Accepteren** gebeurt door de opdrachtnemer: een opdrachtgever kan niet goedkeuren (het recht *Goedkeuren* staat voor hem uit
  en de Inbox verschijnt niet).
- **Server**: voer eenmalig `supabase/007_opdrachtgever.sql` uit (Supabase → SQL Editor → Run). Dan stuurt de server niet-geaccepteerde
  werkzaamheden en inspecties niet eens naar het apparaat van een opdrachtgever. Zonder dit script regelt alleen de app het.

## Ingediende inspecties zijn alleen-lezen

Een schouw of inspectie kan worden aangepast zolang het een **concept** is. Na **Afronden** is hij ingediend en voor **iedereen**
alleen-lezen, ook voor beheerders en beoordelaars: openen toont "Deze inspectie is ingediend", Bewerken staat niet meer op de
detailpagina en ook de bewerken-link werkt niet. Pas als de beheerder of beoordelaar hem **afkeurt** (met een reden), kan hij weer
worden geopend, aangepast en opnieuw ingediend; daarna is hij weer vergrendeld. Vlak voor het opslaan controleert de app nog een keer,
zodat een formulier dat al open stond (bijv. op een ander apparaat) een ingediende inspectie niet kan overschrijven. Beheerders kunnen
een ingediende inspectie nog wel verwijderen en de opvolging van maatregelen (uitgevoerd/open) bijhouden. Dit geldt voor alle
inspecties (NEN, eigen typen, schouw, boomveiligheid, waterkering). De regel wordt in de app gehandhaafd; de server controleert alleen projecttoegang.

## Naam en organisatie: eenmalig bij de eerste inlog

Wie voor het eerst inlogt, krijgt eerst het scherm **Welkom!**: voor- en achternaam en de **organisatie** waar hij werkt (met
suggesties uit de projecten), plus een vinkje *Mijn naam en organisatie kloppen*. Pas daarna opent de app. De gegevens worden in het
eigen account vastgelegd (Supabase-gebruikersgegevens) en **staan daarna vast**:

- de **Ik-pagina** toont naam, organisatie en e-mail alleen-lezen ("Vastgelegd bij je eerste inlog"); er is geen naamveld meer;
- de naam die in formulieren als uitvoerder/inspecteur wordt voorgesteld, is altijd de naam uit het account;
- een **beheerder** ziet naam en organisatie in **Instellingen → Personen** (kolom Account) en kan ze met **Gegevens** corrigeren;
  de medewerker ziet de correctie bij de volgende synchronisatie of inlog.

Voer eenmalig `supabase/010_profiel.sql` uit, zodat beheerders de gegevens zien en kunnen corrigeren (vastleggen werkt ook zonder).
Wie de app zonder inloggen gebruikt (alleen lokaal), houdt het naamveld op de Ik-pagina.

## Mijn geschiedenis (telefoon, Ik-pagina)

Op de Ik-pagina staat **Mijn geschiedenis**: alles wat je in het actieve project hebt vastgelegd – werkzaamheden, inspecties, vrijgaven en
overgeslagen objecten – nieuwste eerst en per dag gegroepeerd. Per regel zie je het object, het werkpakket en de status (Ingediend,
Goedgekeurd, Afgekeurd met de reden, of Concept), bij inspecties ook het oordeel. Filter met de knoppen bovenaan; tik op een regel om hem te
openen of aan te passen. "Van jou" is wat je met je account hebt ingediend, of wat op jouw naam (inspecteur/uitvoerder) staat.
Er staat geen PDF-knop in de geschiedenis.

**Account en synchronisatie** (bovenaan de Ik-pagina, ook bij Instellingen op de pc): een statusblok met een gekleurde stip
(groen = gesynchroniseerd, blauw = bezig, oranje = offline, rood = fout), het tijdstip van de laatste synchronisatie
("vandaag 17:48") en hoeveel er nog te versturen is, met daaronder de grote knop **Nu synchroniseren**. Dan de
inklapbare lijst *Projecten op dit apparaat*, en onderaan **Verbinding testen** en **Uitloggen**. Op de telefoon staan je
e-mailadres en je rol bij **Je gegevens** (naam, organisatie, e-mail, rol); op de pc staan ze in het accountblok zelf.

De knop **Mijn locatie** op de kaart verschijnt alleen als er een ronde voor je loopt.

**Decompositie op de mobiele kaart.** Is er een NEN 2767-decompositie (de definitieve versie, of zolang die er niet is de ingelezen boom),
dan zie je per object de koppeling met het **bouwdeel**:
- **Per werkpakket**: met de chips boven de kaart kies je *Alle* of **één of meer werkpakketten tegelijk** (tik om aan of uit te zetten,
  een vinkje toont wat gekozen is); de kaart toont dan de objecten van al die werkpakketten samen en zoomt erop in. Onder de chips staat
  hoeveel werkpakketten en objecten in beeld zijn. *Alle* (of alles aanvinken) toont weer alles. De keuze wordt onthouden.
- **Popup**: de bouwdeelnaam staat groot (met code), daaronder het pad systeemdeel › object › element. Is een object aan een element of object
  gekoppeld, dan zie je de bouwdelen die eronder vallen.
- **Labels op de kaart**: vanaf zoomniveau 16 staat de bouwdeelnaam bij elk object (uit te zetten met *Bouwdelen op de kaart*).
- **Lijst onder de kaart**: *Bouwdelen in <werkpakket>* met per object het bouwdeel, de status (stip) en het pad, plus hoeveel objecten
  gekoppeld zijn en welke decompositieversie geldt. Tik op een regel om ernaartoe te zoomen.
- **Locatiepagina**: bovenaan staat het bouwdeel van het object.

**Eén actuele ronde per werkpakket.** Heeft een werkpakket meerdere rondes (bijvoorbeeld één per jaar), dan telt op de kaart en op de
locatiepagina alleen de **actuele ronde**: van de rondes in de gekozen periode (standaard dit kalenderjaar, dezelfde instelling als planning
en dashboard; te kiezen onder *Kaart*) de ronde waarvan de planning het dichtst bij vandaag ligt. Afgeronde rondes tellen mee, zodat werk
dat dit jaar al gedaan is groen blijft en de rondes van de komende jaren het object niet weer op *niet gereed* zetten. In de popup staat
welke ronde dat is (naam en periode). Kies *Volgend jaar* om de volgende ronde te bekijken. Pakketten op afroep houden al hun lopende afroepen.

**Twee keuzes bovenaan de mobiele kaart**: **Aan mij toegewezen** (de werkpakketten die jij ziet; zonder toewijzing geldt een pakket voor
iedereen) en **Alle actuele** (alle lopende werkpakketten van het project, ook die van collega's). Tussen haakjes staat het aantal
werkpakketten. De keuze wordt onthouden en geldt ook voor de locatiepagina. De kleur van een object geeft de status: **niet gereed**
(oranje), **gereed** (groen) of **overgeslagen** (grijs). Tik je op een object, dan zie je onder *Uit te voeren* de werkpakketten die daar
nog gedaan moeten worden (met code, en bij *Alle actuele* of het niet aan jou is toegewezen); wat al gereed of overgeslagen is staat er klein onder.

**Kaart toont werkpakketten, geen rondes.** De mobiele kaart, de chips erboven en de popups tonen alleen **werkpakketten** (met code als
namen gelijk zijn); een pakket met meerdere lopende rondes staat er één keer. Een object telt als *te doen* zolang er in één van de rondes
nog iets open is. Pas na **Afmelden op deze locatie** (of door op een werkpakket in de popup te tikken) zie je de afzonderlijke rondes,
met Start/Gereed/Overslaan per ronde; na het opslaan kom je terug op die locatie.

**Meerdere werkpakketten op één locatie.** Staan er meer werkpakketten (rondes) op hetzelfde GIS-object, dan zie je in de popup en op de
locatiepagina per werkpakket wat het verschil is: **pakketcode**, rondenummer (bij pakketten met meer rondes), **periode** en **aantal objecten**.
Op de locatiepagina staat per ronde het verschil (code, ronde, periode, objecten); in de popup staan alleen de werkpakketten met hun code. Zijn werkpakketten volledig gelijk (naam, soort, periode en objecten), dan meldt de app dat ze waarschijnlijk dubbel
zijn aangemaakt. Heet een ronde hetzelfde als het werkpakket, dan staat de naam nog maar één keer in beeld (niet "X – X").
Bij **Afmelden op deze locatie** staat de planning die het **dichtst bij vandaag** ligt bovenaan (*Loopt nu* of *Dichtst bij vandaag*):
eerst wat open is, op afstand van de periode tot vandaag (lopend, dan binnenkort, dan verlopen). Daaronder, onder *Afgemeld*, staan de
gedane en overgeslagen rondes in de **oorspronkelijke volgorde** (werkpakket, rondenummer), zodat je ziet wat er al gedaan is.
De popup gebruikt dezelfde volgorde.

## Inwinning coördinaten: punten, lijnen en vlakken

Naast de vraag *Locatie (punt op de kaart)* is er het veldtype **Inwinning coördinaten (punten, lijn of vlak)** (Instellingen → Formuliervelden). Per veld kies je wat er wordt ingewonnen:

- **Inspecteur kiest**: in het formulier kiest de inspecteur zelf *Punten*, *Lijn* of *Vlak*.
- **Alleen punten**, **alleen een lijn** of **alleen een vlak**: vast voor dat formulier.

In het formulier:

- **GPS-punt toevoegen**: de huidige GPS-positie wordt een punt (of hoekpunt). Bij een onnauwkeurige GPS (meer dan ± 25 m) komt er een waarschuwing.
- **Lopend inwinnen** (lijn en vlak): loop de lijn of de rand van het vlak af; de app volgt de route en zet een punt bij elke ~2 m verplaatsing. Posities met een onnauwkeurigheid boven ± 25 m worden overgeslagen; valt het signaal even weg, dan blijft hij zoeken. Het scherm blijft aan zolang de telefoon dat toestaat.
- **Op de kaart**: tik punten aan; elk punt is te verslepen om te verbeteren. Het object van de registratie staat gestippeld op de kaart.
- **Laatste punt weg** en **Wissen**.
- Lengte (lijn), oppervlakte en omtrek (vlak) worden direct berekend. Een lijn heeft minstens 2 en een vlak minstens 3 punten nodig.

Weergave en export:

- De registratie toont de omschrijving (bijv. *Vlak · 12 punten · 450 m² (omtrek 92 m) (GPS ± 4 m)*) met een schets, ook op de afdruk.
- **Uitkomsten naar Excel** krijgt per veld een kolom met de geometrie als WKT (WGS84); de CSV van werkzaamheden ook.
- In de uitkomstenexport kun je **Ingewonnen punten, lijnen en vlakken als GeoJSON** aanvinken: één bestand voor QGIS of ArcGIS met per vorm het veld, de registratie, datum, object, werkpakket, ronde, wie, lengte, oppervlakte en nauwkeurigheid.

### Ingewonnen gegevens: kaart in het formulier en export

- **Alleen op de kaart in het formulier.** Op de kaart bij *Inwinning coördinaten*, bij een *Locatie*-vraag en bij *Op kaart kiezen*
  (GPS per bevinding) staan ter oriëntatie de punten, lijnen en vlakken die **eerder in andere registraties** van het project zijn ingewonnen
  (magenta; de registratie die je bewerkt telt niet mee, die staat er zelf al op). Ze zijn niet aanklikbaar, zodat tikken op de kaart gewoon
  een punt zet. Aan/uit via de lagenknop, onder *Eerder ingewonnen*; daar kun je ook de **GPS-locaties van bevindingen** tonen (standaard uit).
  Op de overige kaarten (objecten, inspecties, Kaart & GIS, werkpakketten, planning, dashboard, mobiele kaart) staan ze niet.
- **Exporteren**: knop **Ingewonnen gegevens** op de pagina's *Inspecties* en *Werkzaamheden* en **Ingewonnen gegevens exporteren** op
  *Kaart & GIS*. Alle punten, lijnen en vlakken en antwoorden op locatievragen uit werkzaamheden, inspecties en taken van het project
  (ook per bevinding), naar keuze met de GPS-locaties van bevindingen, als:
  - **GeoJSON** (QGIS, ArcGIS),
  - **Excel**: één regel per vorm met formulier, registratie, datum, object, wie, vraag, bevinding, soort, aantal punten, lengte, oppervlakte,
    nauwkeurigheid, omschrijving en de geometrie als **WKT**,
  - **KML** (Google Earth, Google My Maps).
  Coördinaten in WGS84. Per werkpakket kan het ook via *Uitkomsten naar Excel* (WKT-kolom en optioneel GeoJSON).

### Vragen per bevinding (bijv. een lijn of vlak per gebrek)

Bij het inspectieformulier kies je **per vraag** waar hij staat:

- **Eenmaal per inspectie** – één keer in het formulier (bijv. weersomstandigheden of een handtekening).
- **Bij elke bevinding** – in elk gebrek (NEN 2767), elke bevinding (oordeel) en elk controlepunt dat *niet in orde* is.
  Zo wint de inspecteur per bevinding een punt, lijn of vlak in, of vult hij per bevinding een getal (bijv. lengte van de schade),
  keuze of ja/nee in. Foto's, handtekening en bijlage kunnen niet per bevinding (een bevinding heeft al foto's).

In het formulier staan deze vragen onder de toelichting van elke bevinding, ook op de telefoon. Een bevinding toevoegen, een foto maken of
een controlepunt omzetten wist niets: een lopende GPS-inwinning loopt gewoon door. Verplichte vragen worden bij **Afronden** per bevinding
gecontroleerd (bijv. *Bevinding 2: Lengte schade is verplicht*). Een voorwaarde ("alleen tonen als …") kan naar een andere vraag in dezelfde bevinding.

De detailpagina en het rapport tonen de antwoorden bij de bevinding, met een schets van de ingewonnen vorm. In **Uitkomsten naar Excel** krijgt
het blad *Bevindingen* de kolommen *Vragen per bevinding* en *Geometrie bevinding (WKT, WGS84)*; de **GeoJSON** bevat ook de vormen per bevinding,
met het nummer, onderdeel, gebrek, toelichting, maatregel en urgentie van die bevinding.

## GPS-locatie per gebrek of bevinding

Elk gebrek (NEN 2767, boomveiligheidscontrole), elke bevinding (oordeel) en elk controlepunt dat niet in orde is, heeft standaard een veld
**Locatie (GPS)**. Op de telefoon wordt de positie automatisch vastgelegd zodra je de bevinding toevoegt (je staat er meestal naast).
Kies daarna zelf: **Mijn locatie** (je huidige GPS-positie) of **Op kaart kiezen** – handig als je achteraf invult en niet meer op locatie bent:
je tikt de plek aan op een kaartje waarop het object oranje is omlijnd, en kunt de punaise nog verslepen. Met het kruisje wis je de locatie.
Bij de locatie staat of hij met GPS (± m) of op de kaart is bepaald. De nauwkeurigheid (± m) wordt
bewaard. Detailpagina en rapport tonen de coördinaten met een link naar de kaart; de Excel-export vult per gebrek X/Y (RD) en breedte-/lengtegraad.
Waterkeringinspecties (STOWA) hadden dit al per waarneming.

## Inspectietypen en formulierenbibliotheek

Niet elke inspectie volgt NEN 2767. Per **inspectietype** kies je de methodiek (Instellingen → Inspectietypen, alleen beheerders, pc):

| Methodiek | Formulier | Oordeel |
|---|---|---|
| **NEN 2767** | Bouwdeel, gebrek, ernst / intensiteit / omvang (met decompositie per bouwdeel) | Conditie 1–6 |
| **Oordeel met eigen schaal** | Onderdeel en gebrek (eigen keuzelijsten of vrij), oordeel uit de schaal, toelichting, maatregel, foto's | Slechtste bevinding, of de inspecteur kiest zelf |
| **Checklist** | Vaste controlepunten: in orde / niet in orde / n.v.t.; bij "niet in orde" toelichting, foto's en maatregel | Aantal punten niet in orde |

- **Eigen inspectie maken**: naam, methodiek, schaal (2–6 niveaus met eigen namen en kleuren), onderdelen, gebreken of controlepunten.
- **Overzichtsfoto's vragen** (per type, onder *Algemeen*): standaard uit, ook voor de standaardtypen en schouwrondes. Aan = het formulier krijgt
  één keer per inspectie het veld *Overzichtsfoto's*, naast de foto's per bevinding. Een inspectie die al overzichtsfoto's heeft, toont ze altijd.
- **Onderdelen en gebreken** (methodiek *oordeel*): twee lijsten met een regel per naam en **＋ Onderdeel** / **＋ Gebrek**, net als de schaal.
  Enter maakt een nieuwe regel; plak je meerdere regels (bijv. een kolom uit Excel), dan wordt elke regel een eigen regel.
  **Importeren uit Excel** leest een Excel- of CSV-bestand met twee kolommen: **A = onderdeel**, **B = gebrek** (een kopregel mag,
  lege cellen en dubbele namen worden overgeslagen; bestaande namen blijven staan). **Sjabloon** downloadt zo'n bestand, gevuld met de huidige lijsten.
  Extra velden (handtekening, meetwaarde, …) stel je in bij Formuliervelden met "Alleen bij: <type>".
- **Standaardtypen**: de vaste soorten blijven bestaan. *Conditiemeting NEN 2767*, *Nadere / specialistische inspectie* en *Duikinspectie*
  gebruiken NEN 2767; de overige (bijv. *Schouw*, *Visuele inspectie*) standaard een eenvoudig oordeel goed / matig / slecht. Per project aan te
  passen of te verbergen. Boomveiligheidscontrole en waterkering (STOWA) blijven vaste protocollen.
- **Werkpakket**: bij een inspectieronde kies je het type; de medewerker krijgt automatisch het juiste formulier.
- **Bestaande inspecties** houden het formulier waarmee ze zijn gedaan: elke inspectie bewaart een momentopname van haar type. Oude inspecties
  zonder type worden als NEN 2767 getoond.
- **Formulierenbibliotheek (per bedrijf)**, Instellingen → Bibliotheek: formulieren die je in elk project kunt zetten. Alleen beheerders zien de
  bibliotheek. Een project krijgt een **kopie met versienummer**: lopende projecten veranderen dus niet ongemerkt. Pas je een formulier in de
  bibliotheek aan, dan krijgt het een nieuwe versie; projecten met een ongewijzigde kopie kun je direct meenemen, andere projecten tonen
  "Bijwerken naar vN". Een type uit een project zet je met **Naar bibliotheek** in de bibliotheek (inclusief extra velden). Ook kopiëren
  **uit een ander project** kan. Voorbeelden: *Staat verhardingen*, *Bebording* en *Eenvoudige schouw*.
- Technisch: bibliotheekformulieren staan als aparte records (`soort: 'bibliotheek'`, zonder leden) in de projectentabel. De bestaande
  beveiliging zorgt dat alleen beheerders ze lezen en wijzigen; er is geen database-update nodig.


Welk formulier opent er? Het inspectietype van de ronde in het werkpakket. Is bij een inspectieronde (nog) geen soort opgeslagen, dan geldt de soort die bovenaan de keuzelijst staat (normaal *Visuele inspectie*), op de pc én op de telefoon. Het werkpakketscherm slaat die soort ook meteen op, zodat telefoon en pc altijd hetzelfde (aangepaste) formulier openen.

## NEN 2767-decompositie (scores per bouwdeel)

Voor opdrachtgevers die volgens NEN 2767 werken met een eigen decompositie (systeemdeel → object → element → bouwdeel).

- **Systeemdelen** zijn een optionele groepering één niveau boven de objecten (bijv. *Kunstwerken*, *Verharding*, *Waterkeringen*). Een object hoort
  onder een systeemdeel of staat zonder systeemdeel bovenaan; oude decomposities zonder systeemdelen werken ongewijzigd. Herkend als niveau
  *Systeemdeel* in de lijst (objecten verwijzen er met *Bovenliggende code* naar), als kolommen *Systeemdeel*/*Systeemdeelcode* in de
  kolommen-indeling of het tabblad Bouwdelen, of als tabblad *Systeemdelen* (objecten verwijzen met een kolom *Systeemdeelcode*). Klik je in de
  boom op een systeemdeel, dan toont de kaart alle GIS-vlakken van de objecten daaronder. In de app voeg je er een toe met *＋ Systeemdeel*.
  **Zelf de kolom kiezen**: in het voorbeeld van het inlezen kies je bij *Kolom met systeemdelen* elke kolom uit het bestand (bijv. *Areaal*),
  en eventueel een aparte kolom met de naam. Per object telt de waarde bij het object zelf of bij de onderdelen eronder; je ziet meteen welke
  systeemdelen er ontstaan, met het aantal objecten en hoeveel objecten geen waarde hebben. *Automatisch herkennen* gebruikt de standaardkolommen,
  *Geen systeemdelen* laat ze weg. De keuze wordt bewaard, op de decompositiepagina getoond en bij een volgende levering weer voorgesteld.

- **Inlezen** (Instellingen → Decompositie, alleen beheerders): Excel (.xlsx) of CSV van de opdrachtgever. Twee indelingen worden herkend:
  een lijst met *Code, Naam, Niveau, Bovenliggende code* (optioneel *Eenheid, Hoeveelheid, GIS-code*), kolommen *(Systeemdeel,) Object, Element, Bouwdeel*
  (met optionele codekolommen), of een werkboek met **tabbladen per niveau** (*(Systeemdelen,) Objecten*, *Elementen*, *Bouwdelen*; elementen verwijzen
  naar hun object en bouwdelen naar hun element, op code of naam). Overige tabbladen worden genegeerd; het voorbeeld toont welke
  tabbladen zijn gebruikt. **Standaard leest de app het tabblad Bouwdelen** als daarin per regel object-, element- en bouwdeelcode staan
  (de hele keten); Objecten en Elementen worden dan alleen gebruikt om ontbrekende namen aan te vullen. Een losse kolom *Code* in dat
  tabblad is de bouwdeelcode. Bij één tabblad met de hele decompositie neemt de app het tabblad met de meeste onderdelen. Je ziet eerst een voorbeeld met aantallen en meldingen; pas na "Overnemen" verandert er iets.
  Onderdelen houden een vaste id op basis van hun code, dus bij een nieuwe levering blijven koppelingen en scores behouden.
  Onderdelen zonder eigen code worden bij het bijwerken herkend op hun naam en plaats in de boom.
- **Vrije koppeling met GIS**: GIS en decompositie hoeven niet één op één overeen te komen (al heeft dat de voorkeur).
  - *Meer onderdelen per GIS-vlak*: bij het inlezen staat **Meer onderdelen per GIS-vlak toestaan** standaard aan. Komt de koppelwaarde
    vaker voor in de decompositie, dan hangt het vlak aan al die onderdelen (`decomp` + `decompMeer` op het GIS-object). Een inspectie op
    dat vlak scoort alle bouwdelen eronder; de objectpagina toont alle onderdelen. Uitgezet: dubbele waarden worden niet gekoppeld (zoals voorheen).
  - *Met de hand*: kies in de boom een onderdeel → **Koppelen op de kaart** → klik een GIS-vlak → **Koppelen** / **Ontkoppelen**. Bij de lijst
    *Direct gekoppeld* ontkoppel je met ×.
  - *Bouwdelen zonder GIS-vlak* (niet zelf gekoppeld en ook niet via een element of object erboven) worden op hun **x/y-coördinaten** als punt
    op de kaart gezet: kolommen *X*/*Y* (RD New, herkend aan het bereik) of *lat*/*lon* in het decompositiebestand. Dat gebeurt bij
    *Overnemen* (vinkje in het voorbeeld) en via **Punten bijwerken**; krijgt een bouwdeel later een GIS-vlak, dan verdwijnt zijn punt.
    De punten zijn gewone objecten (type *Bouwdeel (x/y uit decompositie)*, `decompXY`), dus te kiezen in werkpakketten en inspecties.
    Bouwdelen zonder GIS-vlak én zonder x/y worden apart gemeld. Heten de coördinaatkolommen anders (bijv. *Oost RD* / *Noord RD*), kies dan
    zelf de **X-kolom** en **Y-kolom** (in het voorbeeld bij stap 3, of later op de decompositiepagina); de keuze wordt bewaard als
    `decompositie.xyKolommen` en geldt ook voor *Punten bijwerken*.
    Een coördinaat van **0/0 of buiten Nederland** (ruim genomen: 50,6–53,7° N en 3,2–7,3° O) telt als *geen coördinaat*: zo'n
    bouwdeel komt niet op de kaart en staat in de tabel als *geen coördinaat · 0 of buiten Nederland*.
  - Logica: `js/decompositie.js` (`knoopIdsVan`, `koppelVelden`, `wisselKoppeling`, `bouwdelenVanObject`, `knoopPositie`, `bouwdelenZonderGis`, `xyPunten`).
- **Inleesscherm in vier stappen**: (1) *Bestand controleren* (systeemdelen, tabbladen, wat er bij een nieuwe levering verandert),
  (2) *Koppelen met GIS* (uitgelijnde keuze Laag · GIS-kolom = Veld · Niveau, tegels met de uitkomst, en een **lijst van GIS-objecten zonder match**
  met code, naam, type, laag en waarde, met een kaartje op verzoek), (3) *Bouwdelen zonder GIS-vlak* (tabel met code, naam, waar het onder hangt,
  X, Y en of het op coördinaat wordt geplaatst, ook met kaartje) en (4) *Opslaan*, met optioneel **Direct definitief maken** met een eigen versienummer en opmerking.
- **Versies / definitief maken**: na het inlezen of aanpassen is de decompositie een *concept*. Met **Definitief maken** leg je
  de boom vast met een **versienummer** (standaard het volgende; je mag een hoger nummer kiezen, bijv. het versienummer van de opdrachtgever)
  en een optionele opmerking (met datum en wie); de opmerking staat in de versiegeschiedenis. Werkpakketten gebruiken altijd de laatste definitieve versie; wijzig je daarna iets (nieuwe
  levering of aanpassing in de app), dan zie je *Concept: gewijzigd na versie N* en blijven werkpakketten op versie N tot je de nieuwe versie
  definitief maakt. De versiegeschiedenis staat op de decompositiepagina.
- **Werkpakket samenstellen: waar ligt het?** Kies je in de boom *Kiezen via de NEN 2767-decompositie* een object, element of bouwdeel, dan
  zoomt de kaart er automatisch naartoe en markeert de objecten eronder (gestippelde rand met de naam; klik op ✕ om de markering te wissen).
  Boven de knoppen staat een net label met het gekozen onderdeel, het pad erboven, hoeveel objecten eronder hangen en hoeveel er op de kaart
  staan, en of er objecten verborgen zijn door de andere filters; met **Op de kaart** zoom je opnieuw in, met **Wissen** haal je de keuze weg.
  In de lijst onderaan is elke code klikbaar (📍): de kaart zoomt naar dat object en markeert het; de regel blijft gemarkeerd. Objecten
  zonder locatie staan als *geen locatie* in de lijst.
- **Locatie intekenen (per werksoort, standaard uit)**: voor werk op specifieke plekken binnen grote vlakken, zoals schadeherstel. Zet bij
  *Instellingen → Werksoorten* het vinkje *Locatie intekenen* aan bij de werksoort. Heeft een werkpakket (ronde of afroep) zo'n werksoort,
  dan verschijnt bij *Objecten samenstellen* het blok **Locatie intekenen**: teken een **vlak**, **lijn** of **punt** op de kaart (klik de
  hoekpunten, dubbelklik of *Klaar* om af te ronden; *Laatste punt weg* en *Annuleren* tijdens het tekenen). Alle vlakken, lijnen en punten
  die de tekening raken, worden automatisch aan het werkpakket gekoppeld. Per tekening een omschrijving (bijv. *schade zetsteen*),
  de oppervlakte en het aantal gekoppelde vlakken; *Op de kaart* zoomt erheen. Verwijder je een tekening, dan vraagt de app of de vlakken
  die alleen via die tekening erin kwamen ook uit het pakket moeten. De tekeningen (`intekeningen` bij het werkpakket) staan op de kaart
  van het werkpakket en op de **telefoonkaart** (*Kaart*, voor de werkpakketten met een actieve ronde die het filter toont) in **magenta met witte rand en arcering**, met een label met de omschrijving
  (bijv. *⚠ Schade zetsteen*), zodat ze afsteken tegen de statuskleuren en de luchtfoto; klikken gaat door naar het vlak eronder.
  Ze verschijnen pas vanaf **zoomniveau 17** (straatniveau); uitgezoomd blijven ze weg. *Op de kaart* zoomt minstens zo ver in.
- **Klikken op de kaart** wijst een object standaard aan (markering op de kaart, regel gemarkeerd in de lijst) en opent een **venster met
  alle eigenschappen** van het vlak: gegevens (code, naam, type, laag, materiaal, bouwjaar, afmetingen, beheerder, locatie, geometrie met
  oppervlakte/lengte), laatste oordeel, de plek in de decompositie en álle GIS-kenmerken (met zoekveld bij veel kenmerken). Vanuit het
  venster haal je het object uit het pakket of voeg je het toe. Ook op de werkpakketpagina staat in de popup van een object
  *Alle eigenschappen*. De kaarten bij werkpakketten zijn hoger gemaakt. Toevoegen of
  verwijderen door te klikken is een optie: vink *Objecten aanklikken om toe te voegen of te verwijderen* aan boven de kaart. De knoppen
  *Gebied toevoegen* / *Gebied eruit* werken altijd.
- **Werkpakket samenstellen met een filter (optioneel, SQL)**: bij *Objecten samenstellen* (nieuw werkpakket én bewerken) staat onder de gewone filters het blok
  *Filteren met een voorwaarde*. Met knoppen, zonder SQL-kennis: kies een **veld**, een **voorwaarde** (*is gelijk aan*, *bevat*, *begint met*,
  *is één van*, *is groter dan*, *is leeg* …) en een **waarde** (de bestaande waarden worden voorgesteld) en klik **Toevoegen** (of Enter);
  daarna combineer je met **＋ EN (allebei)** of **＋ OF (één van beide)**, of draai je alles om met **Omdraaien (NOT)**. De app maakt er het
  WHERE-deel van een SQL-query van, bijv. `(type = 'Brug' OR type = 'Sluis') AND "Beheerder" LIKE '%gemeente%'`, dat je ook zelf kunt typen.
  Lijst en kaart tonen alleen wat voldoet (samen met de gewone filters); met **＋ Alle gefilterde toevoegen** zet je ze in het pakket.
  - *GIS-objecten*: velden *code*, *naam*, *type*, *laag* (naam) en alle kenmerken uit het GIS-bestand.
  - *Decompositie* (als er een definitieve versie is): *code*, *naam*, *niveau*, *gis*, *eenheid*, *hoeveelheid*, alle kolommen uit het bestand,
    en *systeemdeelcode*, *objectcode* en *elementcode*. Een GIS-object doet mee als het gekoppeld is aan een passend onderdeel, aan een
    onderdeel eronder of aan het onderdeel erboven (filter op bouwdelen van beton → ook het vlak van hun element). De boom toont dan alleen de
    passende onderdelen.
  - Je ziet direct hoeveel er meedoen; een fout in de voorwaarde wordt in gewone taal uitgelegd en het filter wordt dan niet gebruikt.
    Het filter bepaalt alleen wat lijst en kaart tonen, en wordt **per werkpakket** bewaard (`selectieFilter: { gis, dec }` op het pakket,
    gesynchroniseerd): bij het bewerken zie je het filter waarmee dát pakket is samengesteld, ook op een ander toestel of bij een collega.
    Een nieuw pakket begint zonder filter; een kopie neemt het filter van het origineel over.
  - Ondersteund: `= <> != < > <= >=`, `LIKE` / `NOT LIKE` (`%` = willekeurig, `_` = één teken), `IN (…)`, `BETWEEN … AND …`, `IS [NOT] NULL`,
    `AND`, `OR`, `NOT` en haakjes; veldnamen met spaties tussen `"…"` (of `[…]`), teksten tussen `'…'`. Hoofdletters maken niet uit,
    getallen (ook met komma) worden als getal vergeleken en een lege waarde telt als NULL.
  - Veilig: eigen parser in `js/sqlfilter.js` (geen `eval`, geen database); er wordt alleen gelezen en vergeleken.
  - Niet bij de koppeling tussen decompositie en GIS (inlezen of met de hand): daar blijft koppelen op kolom en op de kaart.
- **Objecten kiezen in werkpakketten via de decompositie**: is er een definitieve versie, dan staat bij *Objecten samenstellen* de boom
  *Kiezen via de NEN 2767-decompositie · versie N*. Per onderdeel zie je hoeveel gekoppelde GIS-objecten eronder hangen en hoeveel daarvan in het
  pakket zitten; klik op een onderdeel om lijst en kaart daarop te filteren (combineerbaar met de andere filters), of gebruik ＋/− om alles eronder
  toe te voegen of eruit te halen. Het pakket bewaart met welke versie het is samengesteld (zichtbaar op de pakketpagina). Is de decompositie nog
  niet definitief, dan zie je daar alleen een melding.
- **Bijwerken met een nieuwe levering**: lees het nieuwe bestand in en kies **welke code hetzelfde is gebleven** (Code of GIS-code). Je ziet per onderdeel
  wat ongewijzigd, gewijzigd, nieuw of vervallen is; herkende onderdelen houden hun GIS-koppelingen en scores. **De kolommen moeten dezelfde namen
  hebben als bij het eerste inlezen**: ontbreekt of heet een kolom anders, dan wordt het bijwerken geweigerd met de lijst van verwachte kolommen.
- **Aanpassen in de app**: kies een onderdeel en gebruik *Bewerken* (code, naam, eenheid, hoeveelheid, GIS-code), *＋ Object/Element/Bouwdeel eronder*,
  *＋ Systeemdeel*, *＋ Object* of *Verwijderen* (met alles eronder; GIS-koppelingen vervallen). Een code is verplicht en uniek per niveau. Wijzig je een code, dan
  vraagt de app om bevestiging: pas hem ook aan in het bestand van de opdrachtgever, of kies bij het bijwerken een andere code die hetzelfde is gebleven.
- **GIS koppelen gebeurt alleen bij het inlezen.** In het voorbeeld van het inlezen kies je welke **GIS-kolom** (objectcode, naam of een kenmerk
  uit het GIS-bestand) overeenkomt met welk **veld in de decompositie** (GIS-code, code, naam of **elke andere kolom uit het ingelezen bestand**),
  eventueel per **niveau** en per **laag**. Koppelen kan op object-, element- of bouwdeelniveau; een GIS-object hoort bij één onderdeel.
  Bij het inlezen bewaart de app alle kolommen per onderdeel (kolommen met "object", "element" of "bouwdeel" in de naam bij dat niveau, overige
  bij het bouwdeel; bij tabbladen per niveau de kolommen van het eigen tabblad). Bij een gekozen onderdeel zie je ze onder *Alle kolommen uit het bestand*.
  Je ziet vooraf hoeveel vlakken worden gekoppeld, al goed staan, al anders gekoppeld zijn, geen match hebben of op een dubbele waarde vallen,
  met een tabel "waarde → GIS-object → onderdeel". Pas na **Overnemen** verandert er iets; bestaande koppelingen worden alleen overschreven als je
  dat aanvinkt. Hoofdletters, spaties en streepjes tellen niet mee. De gekozen instelling wordt bewaard, op de decompositiepagina getoond en
  voorgesteld bij een volgende levering. Wil je de koppeling aanpassen, lees het bestand dan opnieuw in. Op de kaart, de decompositiepagina en
  de objectpagina kun je koppelingen alleen **bekijken**, niet wijzigen.
- **Hiërarchie op de kaart**: klik je in de boom op een object, element of bouwdeel, dan toont de kaart alleen de GIS-vlakken die daaronder hangen
  (direct gekoppeld en via onderliggende onderdelen) en zoomt erop in; de lijst ernaast toont ze per onderdeel. Zonder keuze zie je alle vlakken.
  Klik je op een vlak, dan zie je bij welk onderdeel het hoort, met *Toon in decompositie*.
- **Inspecteren**: bij een gekoppeld GIS-object toont het formulier de bouwdelen die erbij horen (het bouwdeel zelf, of alle bouwdelen onder het
  element/object). Elk gebrek hoort bij een bouwdeel; een bouwdeel dat niet kon worden bekeken vink je af met een reden.
- **Scores**: alleen bouwdelen krijgen een conditie (het slechtste gebrek op dat bouwdeel, of 1 zonder gebreken). Er wordt niets opgeteld naar
  element of object: lijsten tonen de verdeling (bijv. "1×3, 4×1"), detail en rapport een tabel per bouwdeel, de Excel-export een blad *Bouwdeelscores*.
  Een GIS-vlak dat aan een bouwdeel is gekoppeld, krijgt op de objectenkaart de laatst gemeten score van dat bouwdeel.
- Zonder decompositie of koppeling werkt de inspectie zoals voorheen (één conditie per object, maatgevend gebrek).
- **Opslag op de server**: de decompositie staat niet in de projectregel maar als **los, gecomprimeerd bestand** in de opslag
  (`<project>/decompositie-<vingerafdruk>.json.gz`, in de bucket `fotos`, met dezelfde toegang als de foto's van het project). De projectregel
  bevat alleen een verwijzing (`decompositieBestand`). Daardoor verstuurt een gewone projectwijziging een paar kB in plaats van vele MB's
  (een decompositie van 15 MB wordt een bestand van ca. 1,5 MB en een projectregel van 0,5 kB), en wordt de decompositie alleen verstuurd en
  opgehaald als hij echt verandert. Het vorige bestand wordt na een nieuwe versie opgeruimd. Lukt het ophalen even niet, dan houdt het apparaat
  de vorige versie en probeert het bij de volgende synchronisatie opnieuw. Oude projectregels met de decompositie erin worden gewoon gelezen en
  bij de eerstvolgende projectwijziging automatisch omgezet; er is geen SQL-script voor nodig.

## Kosten en uren uitzetten

In de projectgegevens staan twee schakelaars: **Kostenramingen gebruiken** en **Uren registreren**. Loopt dit bij een
bedrijf via een ander proces (ERP- of urensysteem), zet het dan uit: het veld wordt niet meer gevraagd en bedragen of
uren verdwijnen uit formulieren, overzichten, dashboard, inspectierapport, CSV- en Excel-exports. Al ingevulde waarden
blijven bewaard en komen terug als je het weer aanzet.

## Vragen toevoegen aan een inspectietype (standaardformulier)

Bij elk inspectietype (Instellingen → Inspectietypen → type) en elk formulier in de bibliotheek staat het blok **Vragen**, in twee groepen:
*Eenmaal per inspectie* en *Bij elke bevinding*. Klik een vraag om hem te bewerken, of kies:

- **＋ Vraag toevoegen** – de editor opent direct; de vraag komt alleen in dit inspectietype (je hoeft "Alleen bij" niet meer zelf aan te vinken).
- **＋ Coördinaten per bevinding** – in één klik een vraag *Inwinning coördinaten* die in elke bevinding staat (inspecteur kiest punten, lijn of vlak).
- **Vragen beheren** – volgorde wijzigen (per groep), verwijderen, eisvragen toevoegen.

**Voorbeeld van het formulier**: naast de vragen staat altijd *Zo ziet het formulier eruit* – het complete formulier zoals de
inspecteur het krijgt: de vaste velden (grijs), je eigen vragen (blauwe streep), de *Extra gegevens* en een voorbeeldbevinding (of een
controlepunt dat niet in orde is, of een NEN-gebrek) met de vragen per bevinding. De vraag die je bewerkt staat oranje omlijnd en verandert
mee terwijl je typt. Schakel tussen **Telefoon** en **Computer**; klik op een eigen vraag in het voorbeeld om hem te bewerken. Op de algemene
pagina Formuliervelden kies je bij welke soort je het voorbeeld ziet (ook voor werkzaamheden en taken).

Op de pagina *Vragen · <type>* staan alleen de vragen van dat type, met een terugknop naar het type. Vragen die in álle inspectieformulieren
staan, worden eronder genoemd. Pas je de vragen aan van een type dat uit de bibliotheek komt, dan staat het type daarna als *aangepast in dit project*.

**Bibliotheek**: de vragen van een bibliotheekformulier bewerk je nu ook rechtstreeks in de bibliotheek (Bibliotheek → formulier → Vragen).
Elke bewerkronde maakt een nieuwe versie, zodat projecten zien dat er een update is. Bij het overnemen in een project blijven voorwaarden
tussen vragen kloppen.

## Formulieren: kopiëren, eisen verwerken en importeren

**Kopie als basis.** Elk formulier kan de basis zijn voor een nieuw formulier; het origineel verandert niet.

- **Kopie** (knop per rij bij *Inspectietypen* en in de *Bibliotheek*): een kopie met een nieuwe naam (voorgesteld: *Naam (kopie)*), met
  methodiek, schaal, onderdelen, gebreken, controlepunten en alle vragen, ook eisvragen en voorwaarden. Je komt direct in de editor.
- **＋ Op basis van bestaand**: kies een formulier uit dit project, de bibliotheek of een ander project (met zoeken) en geef de nieuwe naam.
- **＋ Uit ander formulier** (op de pagina *Vragen* van een formulier): neem één of meer vragen over uit een ander formulier. Voorwaarden
  blijven kloppen als hun bronvraag ook meekomt.
- **Kopie van één vraag** (knop naast *Bewerken*): komt direct onder het origineel en opent in de editor. Een eiskoppeling gaat niet mee
  (anders telt de eis dubbel).

**Eisen verwerken.**

- **＋ Formulier uit eisen** (bij *Inspectietypen* en op de pagina *Eisen*): naam, eisen kiezen, klaar. Elke eisvraag wordt een vraag
  gekoppeld aan het eisnummer, met de eistekst eronder. Het formulier krijgt de schaal *Voldoet / Voldoet niet*; methodiek, schaal en extra
  vragen pas je daarna aan. Met **Tussenkop per contractstuk** worden de eisvragen gegroepeerd.
- **De eiskiezer** (ook bij *＋ Uit eisbibliotheek* in elk formulier, ook in de bibliotheek): zoeken op tekst of meerdere eisnummers,
  filteren op **contractstuk**, **alleen eisen die nog in geen formulier staan**, **Alle zichtbare aanvinken** / **Niets aanvinken**, en kiezen
  of de eisvragen **verplicht** zijn. Per eis zie je of hij al in dit of een ander formulier staat.

**Meer aanpasbaar.**

- **Tussenkop met uitleg** (veldtype *Kop*): deelt een formulier op in delen, met een uitleg eronder; geen antwoord, nooit verplicht,
  niet in exports.
- **Standaardwaarde**: tekst, getal, een keuze, Ja/Nee, een datum of *vandaag*, een tijd of *nu*. Staat al ingevuld in een **nieuw**
  formulier (of een nieuwe bevinding); bestaande registraties veranderen nooit. Een standaardwaarde die niet past, wordt geweigerd.
- Vragen tot 250 tekens (lange eisvragen) en een toelichting over meerdere regels.

**Importeren: veel formulieren tegelijk** (knop *Importeren* bij *Inspectietypen* en in de *Bibliotheek*).

- **Sjabloon met voorbeelden** downloadt een Excel met de bladen *Formulieren*, *Vragen*, *Uitleg* en (als het project eisen heeft)
  *Eisen (ter info)*.
- Blad **Vragen**: één regel per vraag. Kolommen: *Formulier, Vraag, Antwoordtype, Keuzes, Verplicht, Waar, Eisnummer, Toelichting,
  Eenheid, Min, Max, Standaardwaarde, Alleen tonen als*. *Waar* = Per inspectie, Per bevinding, Controlepunt, Onderdeel of Gebrek.
  Een lege formuliercel hoort bij het formulier erboven. Met alleen een eisnummer wordt de eisvraag (met type en keuzes) uit de
  eisbibliotheek gebruikt. *Alleen tonen als* = "Vraag = Waarde".
- Blad **Formulieren** (optioneel): *Formulier, Methodiek, Omschrijving, Schaal* (niveaus gescheiden door `;`, kleuren automatisch),
  *Onderdelen, Gebreken, Op basis van* (begin als kopie van een bestaand formulier), *Overzichtsfoto's*.
- **Voorbeeld vooraf**: per formulier nieuw of bestaat al, methodiek, schaal, aantallen (vragen, eisvragen, per bevinding,
  controlepunten, onderdelen, gebreken) en per regel de fouten en opmerkingen (bijv. onbekend antwoordtype, keuzes ontbreken, eis niet
  in de bibliotheek, voorwaarde niet gevonden). Formulieren met fouten worden overgeslagen; de rest gaat door.
- **Bestaande formulieren**: *Vervangen* (in een project blijft het type en dus de koppeling met werkpakketten; instellingen en eigen vragen
  worden vervangen; bestaande inspecties houden hun formulier) of *Overslaan*. In de bibliotheek wordt het een nieuwe versie.
- **Huidige formulieren als Excel** exporteert alle formulieren in hetzelfde formaat: aanpassen in Excel en weer inlezen.

## Eigen formuliervelden per project

Via **Projecten → Formuliervelden** stelt een beheerder per project extra regels in voor *werkzaamheden*,
*schouw & inspectie* en *taken*, naast de standaardvelden. Per veld kies je:

- **type**: tekst, getal (met eenheid en min/max), keuzelijst, ja/nee, datum, tijd, foto of checklist;
- **verplicht**: een concept-inspectie mag altijd, maar afronden of opslaan kan pas als alles is ingevuld
  (bij een checklist: alle punten afgevinkt);
- **alleen tonen bij** een bepaalde soort (bijv. "Gemaaide oppervlakte" alleen bij *Groenonderhoud*);
- een toelichting voor de invuller; de volgorde stel je in met ↑/↓.

De velden verschijnen automatisch op telefoon en pc in het blok *Extra gegevens*, staan bij het detail en in het
rapport, en krijgen een eigen kolom in de CSV-export van werkzaamheden. Antwoorden blijven bewaard als een veld
later wordt verwijderd.


**Veldtypen**: tekst, getal (eenheid, min/max), keuzelijst, ja/nee, datum, tijd, foto, checklist (alles afvinken),
**meerkeuze** (meerdere opties), **locatie** (GPS of punt op de kaart, met het object als achtergrond), **handtekening**
(tekenen met de vinger + naam ondertekenaar; opgeslagen als afbeelding), **begin- en eindtijd** (optioneel pauze en
aantal personen; duur en manuren worden berekend, over middernacht mag), **bijlage** (pdf/foto/document, max. 10 MB) en
**tussenkop met uitleg** (geen antwoord). Bij tekst, getal, keuze, ja/nee, datum en tijd kan een **standaardwaarde**.

**Alleen tonen als …**: een veld kan afhangen van een ja/nee-, keuze- of meerkeuzeveld (bijv. *Hoeveelheid* en
*Stortbon* alleen als *Afgevoerd?* = Ja). Verborgen velden zijn nooit verplicht en worden niet opgeslagen.

## Eisbibliotheek (contracteisen als eisvragen)

Onder **Instellingen → Eisen** leg je per project de eisen uit de contractstukken vast. Elke eis wordt omgeschreven
naar een **eisvraag** die in de formulieren komt, gekoppeld aan het **eisnummer** uit het contract.

- **Aanleveren als Excel of CSV** (knop *Sjabloon*) met de kolommen **Eisnummer**, **Eistekst** en **Eisvraag**.
  Optioneel: **Antwoordtype** (ja/nee – standaard –, keuze, meerkeuze, checklist, getal, tekst, datum, foto), **Keuzes**
  (gescheiden door `;` of `|`) en **Contractstuk** (bijv. *Bestek hfst. 3*).
- **Gewenst antwoord** (kolom *Gewenst antwoord*, of per eis aan te passen met het potlood in de eisenlijst): wanneer voldoet het
  antwoord aan de eis?
  - *ja/nee*: **Ja** (standaard) of **Nee**, bijv. "Liggen er maaiselresten?" → gewenst *Nee*;
  - *keuze*: één of meer toegestane keuzes, gescheiden door `;` (bijv. `A+;A;B`); *meerkeuze*: deze keuzes moeten zijn aangevinkt;
  - *getal*: `<= 10`, `>= 5`, `< 3`, `> 0`, `5 - 10` (grenzen inbegrepen), `max 10`, `min 5` of een vaste waarde;
  - *checklist*: altijd alle punten afgevinkt; *tekst*: optioneel een exacte tekst;
  - *foto*, *datum* en andere: geen norm, een ingevuld antwoord telt als bewijs.
  Een gewenst antwoord dat niet bij het type past, wordt bij het inlezen gemeld en genegeerd. Een nieuwe versie zonder deze kolom
  houdt de gewenste antwoorden die al waren ingesteld. In het formulier staat onder een eisvraag **Voldoet bij: …**.
- **Inlezen met voorbeeld**: je ziet vooraf welke eisen nieuw, gewijzigd en vervallen zijn, en welke regels fouten
  hebben (geen nummer, geen vraag, dubbel nummer).
- **In formulieren zetten**: in **Formuliervelden** kies je *＋ Uit eisbibliotheek*. Zoek op tekst of typ één of meer
  eisnummers (spatie ertussen) en vink aan; elke eisvraag wordt een verplicht veld met het eisnummer als label-badge
  en de eistekst eronder. Eisen die al in het formulier staan zijn grijs. *Ontkoppelen* maakt er een gewoon veld van.
- **Nieuwe versie inlezen** werkt de gekoppelde vragen automatisch bij; vervallen eisen krijgen een doorgestreepte
  badge (het veld en de antwoorden blijven bestaan).
- **Verificatie per eis**: elk antwoord wordt vergeleken met het gewenste antwoord (*Voldoet* / *Voldoet niet*). De eisenlijst toont
  per eis *Geverifieerd* (alles voldoet of is ingevuld), *Afwijking* (minstens één antwoord voldoet niet), *Nog niet geverifieerd* (in formulier, nog geen antwoord) of *Niet in een formulier*, met aantallen en de
  laatste datum. Filter op status en exporteer als CSV.
- **Uitkomsten-export**: kolommen van eisvragen heten *Eisnummer – vraag* en er komt een blad **Eisverificatie** bij.
- **Verificatiedossier** (knop op de pagina Eisen, en **Verificatiedossier** op elke werkpakketpagina): je kiest zelf de selectie:
  **werkpakket**, **ronde** (bij een werkpakket met meer rondes), **contractstuk** en **periode** (kalenderjaar, eigen periode of alles),
  in elke combinatie. De selectie staat in de kop van het dossier, in de Excel (blad *Samenvatting*) en in de bestandsnaam. Elk bewijs toont het
  **gewenste antwoord**, het **gegeven antwoord** en de **uitkomst** (*Voldoet* / *Voldoet niet*); *Afwijkingen* zijn de antwoorden die niet voldoen.
  Het dossier is een rapport over de gekozen selectie,
  met samenvatting (aantallen per status, afdekking), overzicht per eis, afwijkingen, verantwoording per eis (elk antwoord met
  datum, object, werkpakket/ronde en uitvoerder, klikbaar naar de registratie), de eisen die niet zijn geverifieerd en een
  ondertekeningsblok. Optioneel met foto's als bewijs. *Afdrukken / opslaan als PDF* geeft het dossier; *Excel* geeft
  dezelfde inhoud in de bladen Samenvatting, Eisen, Bewijs en Afwijkingen.

## Rondestatistieken naar oppervlakte en lengte

Het rondevenster heeft rechtsboven een **rood kruisje** om het te sluiten (zonder op te slaan, net als *Annuleren*).
Enter in een invulveld van het venster doet niets; eerder kon Enter het venster sluiten of de eerste knop activeren
(*Uit planning halen*).

In het rondevenster (planning → klik op een ronde) telt de voortgang standaard per stuk. Bij vlakken is dat scheef,
want een groot vlak is meer werk dan een klein vlak. Daarom toont het venster ook de voortgang **naar maat**. De logica
staat in `maatVoortgang()` in `js/rondestats.js`; de oppervlakte en lengte komen uit de geometrie (`gis.oppervlakte`,
`gis.lengte`).

- **Tegels.** Er staat een extra tegel **"% van de m² gedaan"** als de ronde vlakken heeft.
- **Blok *Oppervlakte en lengte*** (standaard in de weergave):
  - **Vlakken**: % gedaan, m² gedaan van het totaal, en een balk (gedaan, overgeslagen, gedeeltelijk). Daaronder het
    aantal vlakken en de m² die nog te doen zijn.
  - **Lijnen**: hetzelfde in strekkende meters.
  - Ter vergelijking het percentage per stuk.
- Grote getallen worden leesbaar weergegeven (bijv. *35.398 m²*, *25 ha*, *12,4 km*).
- Heb je de weergave van het rondevenster al eens aangepast? Voeg het blok toe via *Weergave aanpassen*. De tegel
  verschijnt altijd.

## Afmelden per element of beheerobject (hoger niveau in de decompositie)

Sommige opdrachtgevers willen het onderhoud niet per bouwdeel afgemeld zien, maar per **element** of per
**beheerobject** (NEN 2767). De koppeling met het onderhoud blijft altijd per bouwdeel (GIS-object). Logica in
`js/groepering.js`, getest in `tests/groepering.test.js`.

- **Instellen per werkpakket.** Kies in het werkpakketformulier bij *Registreren en afmelden op*: bouwdeel (standaard),
  element, object (beheerobject) of systeemdeel. Op de pakketpagina staat ook de schakelaar *Afmelden per …* om
  snel te wisselen. Je ziet alleen niveaus die in de decompositie voorkomen. Andere decompositiestelsels worden bij het
  inlezen op dezelfde vier niveaus gelegd, dus de keuze werkt voor elk stelsel.
- **Groeperen.** Alleen de bouwdelen **die in het werkpakket zitten** en onder **hetzelfde** element (of object)
  vallen, vormen samen een groep. Andere bouwdelen van dat element tellen niet mee. Een bouwdeel zonder hoger niveau
  blijft een eigen regel.
- **Afmelden.**
  - *Gereed melden* opent één werkformulier voor de groep (*"Element: E1 Grasvelden · 2 bouwdelen"*); per bouwdeel
    komt een eigen registratie. Dit geldt overal: op de kaart, de objectpagina, de pakketpagina, Volgende dichtbij en
    de rondedialoog.
  - Bouwdelen die al zijn afgemeld vallen af. Is er nog één over, dan opent gewoon het formulier van dat bouwdeel.
- **Overslaan.** Overslaat de nog openstaande bouwdelen van de groep in één keer, met dezelfde reden.
- **Meerdere objecten selecteren (telefoon).** Is het werkpakket ingepland per element of beheerobject, dan kun je in de
  selectiemodus geen losse bouwdelen kiezen: een tik op een bouwdeel kiest (of wist) alle nog open bouwdelen van dat
  element, ook bij *Alle in beeld*. De knop telt *2 elementen · 5 bouwdelen*. Eén element gekozen opent het
  groepsformulier; ook een losse link met bouwdelen wordt in het formulier aangevuld tot hele elementen.
- **Weergave.**
  - Op de telefoon toont de lijst van het werkpakket één regel per groep, met de bouwdelen erbij.
  - Op de objectpagina staat *"Wordt afgemeld per element: …"*.
  - In de objectentabel op de pc en in de kaartpopup staat de naam van de groep.
  - In het rondevenster van de planning (blok *Objecten*) staan de objecten als boom: bijv. **beheerobject →
    element → bouwdelen**, vanaf het gekozen afmeldniveau. Elke groep toont status en *"1/3 bouwdelen gedaan"*,
    met *Uitvoeren* op het afmeldniveau.
    - Per groep in- en uitklappen met ▸/▾, of in één keer met *Uitklappen tot* beheerobject / element / bouwdeel.
    - Het statusfilter en zoeken werken in de boom: een groep blijft staan als er een bouwdeel onder hangt dat past;
      zoeken op de naam van een element toont dat element met zijn bouwdelen.
    - *Per … groeperen* uitvinken geeft weer de platte lijst. De CSV (*Lijst*) krijgt kolommen voor element en
      beheerobject.
  - **Element of beheerobject op de kaart vinden.** Alle bouwdelen van de groep (uit dit werkpakket) krijgen een
    blauwe stippelrand, de kaart zoomt erop in en een label noemt het element. Tik op het label om de markering te wissen.
    - Rondevenster: kaartknop op elke groepsregel (beheerobject én element).
    - Pakketpagina (pc): kaartknop naast de groepsnaam in de objectentabel.
    - Telefoon: kaartknop op de regel van de groep, *Toon alle bouwdelen van dit element* in de kaartpopup van een
      bouwdeel, en *Op de kaart* op de objectpagina. Het zoekveld vindt ook de naam van het element.
- **Voortgang.** Blijft per bouwdeel tellen, zodat percentages en kaartkleuren gelijk blijven.
- Geldt voor werkzaamheden; inspecties en schouwen blijven per object.

## Bedrijven: aparte omgevingen per bedrijf

Eén app en één database, met per bedrijf een eigen, afgeschermde omgeving. Dat geldt voor projecten, personen,
formulierenbibliotheek, inspectietypen en eisen. Naam, logo, kleur en webadres zijn voor iedereen hetzelfde. Op de
server: `supabase/013_bedrijven.sql`.

| Rol | Waar vastgelegd | Ziet en beheert |
|---|---|---|
| **Platformbeheerder** | tabel `teamleden` (zoals voorheen de beheerders) | alle bedrijven: aanmaken, hernoemen, beheerders aanwijzen, overal meekijken |
| **Bedrijfsbeheerder** | `bedrijfsleden`, rol `beheerder` | alleen het eigen bedrijf: projecten, personen, bibliotheek |
| **Gebruiker** | `bedrijfsleden`, rol `lid` | alleen de projecten van het eigen bedrijf waar hij lid van is |

**Regels op de server (RLS).**
- Elk project heeft een `bedrijf_id`. Voor iedereen behalve de platformbeheerder bepaalt de server dat zelf: altijd het
  eigen bedrijf. Een project kan niet naar een ander bedrijf verhuizen.
- Alle toegangsregels hebben de bedrijfscontrole: projecten, alle gegevens, foto's, accountstatus, profielen en
  opdrachtgevers. Ook als iemand van bedrijf A in de ledenlijst van een project van bedrijf B staat, ziet hij dat
  project niet.
- **Eén bedrijf per e-mailadres.** Een adres dat al bij een ander bedrijf hoort, wordt geweigerd met een duidelijke
  melding. Werkt iemand voor twee bedrijven, dan krijgt hij een aparte uitnodiging met een ander e-mailadres.

**In de app.**
- **Het bedrijf linksboven in de kop** is de ingang naar de bedrijfsinstellingen (`#/bedrijven`). Het staat niet
  meer bij Instellingen.
  - **Gebruikers** zien alleen de naam van hun bedrijf; ze kunnen er niet op klikken.
  - **Bedrijfsbeheerders** klikken door naar *Bedrijfsinstellingen* van het eigen bedrijf:
    - de naam wijzigen;
    - beheerders en gebruikers beheren (hun eigen rol kunnen ze niet wijzigen, en zichzelf niet verwijderen);
    - de formulierenbibliotheek openen.
  - **Platformbeheerder (jij)** klikt door naar het overzicht van **alle bedrijven**:
    - een bedrijf aanmaken met de eerste beheerder (met uitnodiging). **Alleen vanaf een computer**: op een telefoon of tablet
      (geen muis/touchpad, of een venster smaller dan 1024 px) staat er een melding in plaats van het formulier, ook in de volledige weergave;
    - per bedrijf: *Openen* (daarin werken), *Beheerders en gebruikers*, *Formulierenbibliotheek* en *Naam wijzigen*.

    Op de projectenpagina staat ook een keuzelijst *Bedrijf*. Nieuwe projecten en bibliotheekformulieren komen in het
    gekozen bedrijf.
- **Bedrijfsbeheerder.** Op **Personen** staat de kolom *Rol in bedrijf* (gebruiker of beheerder) en een vinkje
  *Beheerder van het bedrijf* bij uitnodigen. Een beheerder hoeft niet aan projecten te worden gekoppeld; hij ziet alle
  projecten van het bedrijf. Verwijderen haalt iemand uit het bedrijf en uit alle projecten.
- **Formulieren.**
  - De ingebouwde typen (visuele inspectie, NEN 2767, schouw, BVC, STOWA) en de voorbeeldformulieren zijn in elk
    bedrijf beschikbaar.
  - De eigen formulierenbibliotheek is per bedrijf.
  - De platformbeheerder kan een formulier met **Naar bedrijf** als kopie in de bibliotheek van een ander bedrijf
    zetten.
- **Zonder update 013** (of lokaal zonder account) werkt de app zoals voorheen: één omgeving.

**Invoeren in Supabase.**
1. Voer `supabase/013_bedrijven.sql` uit (SQL Editor → Run). Bestaande projecten en bibliotheek komen in het bedrijf
   *Mijn bedrijf*; huidige projectleden worden gebruiker van dat bedrijf. Er wordt niets verwijderd.
2. Iedereen in `teamleden` is daarna **platformbeheerder** en ziet alle bedrijven. Collega's die alleen het eigen
   bedrijf mogen beheren, zet je om met de twee regels onderaan het script.
3. Hernoem *Mijn bedrijf* in de app (Instellingen → Bedrijven → Naam wijzigen).

**Getest.** De beveiliging is getest op een echte PostgreSQL met een nabootsing van Supabase (`supabase/tests/`,
50 controles). Zie `supabase/tests/README.md`.

## "Volgende dichtbij": eerst naar het object

In een werkpakket op de telefoon opent **Volgende dichtbij** (en *Volgende*) eerst de **objectpagina** (locatie) van
het dichtstbijzijnde te doen object, niet meteen het formulier. Op de objectpagina:
- staat het werkpakket waar je vandaan komt **bovenaan**, gemarkeerd als *Je werkpakket*;
- kies je zelf **Gereed melden**, *Deels gedaan* of *Overslaan*;
- brengt de terugknop je weer naar het werkpakket.

## Meerdere objecten tegelijk selecteren op de kaart (telefoon)

Alleen voor **werkzaamheden** (werkpakketten) en de **flora & fauna**-kaart, niet voor inspecties en schouw.

**Veldkaart (Kaart).**
- De knop **Meerdere** staat naast Filter. Zijn er meerdere werkpakketten met werk te doen, dan kies je er eerst één
  in een onderblad (titel met sluitknop, per werkpakket de volledige naam, het aantal objecten te doen en de periode).
  Inspectie- en schouwrondes staan niet in die lijst.
- **Selecteren.**
  - Tik objecten aan om ze toe te voegen; nogmaals tikken haalt ze weg. Er gaat geen popup open.
  - Gekozen objecten worden blauw. Objecten die niet bij het werkpakket horen of al klaar zijn, vallen weg (vervaagd);
    tikken daarop geeft een korte melding.
  - De filterknoppen verdwijnen zolang je selecteert. **Zoomniveau en kaartuitsnede blijven zoals ze waren**; zoom zelf
    in als objecten klein zijn of dicht op elkaar liggen.
- **De balk onderaan.**
  - **Alle in beeld**: kiest alle te doen objecten die in beeld zijn.
  - **Wissen**, en een kruisje om te stoppen.
  - **Gereed melden (n)** opent één werkformulier voor de n objecten (`#/m/werk/nieuw?pakket=…&ronde=…&objecten=a,b,c`).
- **Opslaan.** Er komt per object een eigen registratie, met dezelfde antwoorden en een **eigen kopie van de foto's**.
  Het veld `batch` legt vast dat ze samen zijn ingevoerd.
  - Bestekhoeveelheden vul je als **totaal** voor de selectie in; ze staan bij de eerste registratie, zodat de
    voortgang niet dubbel telt.
  - Gedeeltelijk afmelden en het koppelen van maatregelen doe je per object.

**Flora & fauna-kaart.**
- In de kaartweergave staat de knop **Meerdere selecteren**. Bij *alle werkpakketten* kies je eerst een werkpakket.
- **Vrijgave aanvragen (n)** opent één vrijgave voor alle gekozen objecten (`#/m/vrijgave/nieuw?pakket=…&objecten=…`).

## Flora & fauna in het veld: lijst en kaart per werkpakket

Op de telefoon opent de tegel **Flora & fauna vrijgave** op *Vandaag* het overzicht `#/m/vrijgaven`. Nieuw aanvragen
loopt via de knop *Nieuwe vrijgave*. De logica staat in `overzicht()` en `objectVrijgave()` in `js/ecologie.js`.

- **Tegel op Vandaag.** Zichtbaar als je een lopend werkpakket met *vrijgave vereist* hebt, of als het project
  vrijgaven heeft. Op de tegel staat met een teller hoeveel objecten in jouw werkpakketten nog **geen geldige
  vrijgave** hebben.
- **Filter op werkpakket.** Standaard *alle werkpakketten met vrijgave vereist* (plus objecten die al een vrijgave
  hebben). Je kunt ook één lopend werkpakket kiezen; die met vrijgave vereist staan bovenaan.
- **Filter op status.** Alles · Geen geldige vrijgave (geen, niet vrijgegeven, verlopen, concept) · Vrijgegeven ·
  Concept, elk met het aantal.
- **Lijst of kaart.**
  - Per object de status, met een gekleurde stip en label:
    - geldig: groen;
    - onder voorwaarden: geel, met de voorwaarden erbij;
    - nog niet geldig: blauw;
    - concept: paars;
    - verlopen of geen vrijgave: rood;
    - niet vrijgegeven: donkerrood.
  - Wat aandacht nodig heeft staat bovenaan.
  - Tikken opent de vrijgave of start een aanvraag voor dat object (met het werkpakket erbij).
  - De kaart kleurt de objecten op dezelfde manier; de popup heeft dezelfde knoppen.
- De keuzes (werkpakket, status, lijst of kaart) worden per project op het apparaat onthouden.

## Voortgang en goedkeuring: wanneer telt een registratie mee?

Per project in te stellen (Projectinstellingen → **Voortgang en goedkeuring**). Logica in `voortgang()` en
`voortgangRegel()` in `js/pakketten.js`. Kaarten, percentages, dashboard, planning, rondedialoog en exports volgen
dezelfde regel.

| Instelling | Keuzes (standaard eerst) |
|---|---|
| Afgekeurde registratie | **Telt niet: object weer te doen** · telt toch als gedaan |
| Weergave van afgekeurd | **Eigen kleur (rood): "Afgekeurd – opnieuw doen"** · gewoon als "te doen" |
| Ingediende registratie (nog niet beoordeeld) | **Telt meteen als gedaan** · telt pas na goedkeuring (paars: "Wacht op beoordeling") |

- **Afgekeurd.**
  - Het object staat weer op *te doen*. Op de kaart is het rood, en het telt mee bij "nog te doen".
  - Op de telefoon (locatiepagina) staan de reden van afkeuren en de knop **Registratie aanpassen en opnieuw
    indienen**. Op de pc staat de knop **Aanpassen**, in de objectenlijst van het werkpakket, in de kaartpopup en in de
    rondedialoog.
  - Na opslaan is de registratie weer *ingediend*. Volgens de regel telt die dan meteen, of pas na goedkeuring.
- **Wacht op beoordeling.** Het object is niet meer te doen voor de uitvoerder, maar telt ook nog niet als gedaan.
- **Regels per object:**
  - Een registratie zonder beoordeling (oude gegevens) telt als goedgekeurd.
  - Een nieuwere ingediende registratie gaat vóór een oudere afgekeurde.
  - Een goedgekeurde of meetellende registratie maakt het object gedaan.
- **Opdrachtgever.** Ziet altijd alleen goedgekeurd werk, ongeacht deze instelling.
- **Opmaak.** De kleuren van *afgekeurd* en *wacht op beoordeling* zijn net als de andere statussen aan te passen via
  **Opmaak** bij de kaart.

## Planning vastzetten met versienummers en wie de planning bewerkt

Per project in te stellen (Projectinstellingen → **Planning**). Logica in `js/planningversie.js` (getest in
`tests/planningversie.test.js`).

- **Alleen beheerders mogen de planning bewerken.** Staat standaard aan (`planningAlleenBeheer`).
  - Uit: ook projectleden met het recht **Planning bewerken** kunnen rondes inplannen en verschuiven. Dat recht staat
    standaard uit en zet je per persoon aan bij Toewijzen.
  - Wie niet mag bewerken, ziet de planning alleen-lezen, met de reden erbij.
- **Planning vastzetten met versienummers.** Staat standaard uit (`planningVastzetten`).
  - Een beheerder kiest **Vastzetten als v1**, met een optionele opmerking. De planning is dan voor iedereen vergrendeld,
    ook voor beheerders.
  - **Vrijgeven voor wijziging** (met reden) opent de concept-versie **v2**. Die zet je later weer vast.
  - Een versie is een compacte momentopname per ronde (start, eind, status) in `project.planningVersies`. Er worden
    maximaal 50 versies bewaard; vastzetten en vrijgeven staan in `project.planningLog`. Afroepen horen niet bij de
    planning.
  - Op het planningsbord staat een balk met de versie: "v2 · vastgezet … door …" of "v3 (concept) · 4 wijzigingen sinds
    v2".
  - Wijkt een ronde af van de laatst vastgezette versie, dan staat er een **streepjeslijn** op de plek uit die versie.
  - **Versies** toont alle versies. Per versie kun je *Vergelijk met nu* kiezen (verschoven met het aantal dagen, duur
    gewijzigd, nieuw, vervallen, ingepland) en een CSV downloaden. Bij het vastzetten zie je de wijzigingen ten opzichte
    van de vorige versie.
  - Het versienummer staat ook in de MS Project-export (bestandsnaam en projectnaam) en in de kop van het
    planningsoverleg.
- **Let op:** de vergrendeling werkt in de app. De server (RLS) controleert niet apart op de planning.

## Locatie van een gebrek: het puntobject is leidend

Bij **alle inspecties en schouwen** geldt: bij een **puntobject** (bijv. een boom, bord of put) zit het gebrek op het
punt. De locatie van het object is dan de locatie van het gebrek. Dit geldt voor:
- gewone inspecties en schouwen (NEN 2767, oordeel, checklist);
- BVC-gebreken en BVC-maatregelen;
- STOWA-waarnemingen.

- In het formulier staat **"Locatie van het object"** met de coördinaten van het punt. Op de telefoon wordt bij een
  puntobject geen GPS meer automatisch vastgelegd.
- **Uitzondering:** staat het puntobject niet goed op de kaart, dan kiest de inspecteur **Locatie aanpassen**. De app
  probeert meteen de GPS-positie; *Op kaart kiezen* kan ook. Het gebrek krijgt dan `locatieAangepast: true` en die
  locatie telt. Met **↺ Objectlocatie** ga je terug naar het punt.
- Bij **vlakken en lijnen** telt de eigen locatie van het gebrek (GPS of op de kaart), zoals voorheen.
- Bij het opslaan krijgt een gebrek op een puntobject de coördinaten van het object (`locatieBron: 'object'`).
- **Oudere registraties:** een eerder automatisch vastgelegde GPS-positie op een puntobject telt niet meer; de
  objectlocatie geldt. Een punt dat met de hand *op de kaart* is gezet telt wel als bewust aangepast.
- De regel staat in één functie (`gebrekLocatie` in `js/herstel.js`). Die wordt gebruikt door de formulieren, de
  detailpagina's en rapporten, de herstellijst en herstelkaart, en de Excel-exports (resultaten en uitkomsten).

## Ronde afronden, herstellijst en herstelronde

Uitgangspunt: **niets gaat automatisch**. De bediener bepaalt zelf welke gebreken worden uitgevoerd: alle, geen, de
eerste N, een selectie op urgentie of besluit, of helemaal niets. Logica in `js/herstel.js` (getest in
`tests/herstel.test.js`).

- **Exacte locatie bij BVC-maatregelen.** Elke maatregel heeft een eigen locatie: via GPS (*Mijn locatie*) of door te
  tikken op de kaart, waarop de omtrek van het object staat. Er is ook een *Plaatsomschrijving* (bijv. "3e boom vanaf
  de kruising") en een knop om de locatie van een gebrek over te nemen. Op de telefoon wordt de positie bij een nieuwe
  maatregel automatisch vastgelegd. De projectinstelling **Exacte locatie bij maatregelen** bepaalt of de locatie
  verplicht is bij het afronden:
  - verplicht bij vlakken en lijnen (standaard);
  - altijd verplicht;
  - niet verplicht.
- **Ronde afronden (pc).** De knop *Afronden* in de rondetabel van het werkpakket opent eerst een controle: welke
  objecten nog open zijn, welke inspecties nog concept zijn en wat nog op beoordeling wacht. Voor de open objecten kies
  je:
  - **open laten staan**;
  - **markeren als niet uitgevoerd**: worden overgeslagen met de reden "Niet uitgevoerd bij afronding";
  - **meenemen naar een nieuwe ronde**: een ronde "Restant Rn" met alleen die objecten.

  De afronding wordt vastgelegd op de ronde (`afronding`: wie, wanneer, open objecten, keuze). *Heropenen* zet de ronde
  weer op actief; de historie blijft bewaard.
- **Herstellijst** (`#/werkpakketten/<id>/herstel?ronde=<id>`, ook via de knop *Gebreken (n)* in de rondetabel).
  - Toont alle gebreken met een maatregel uit de afgeronde inspecties van die ronde, met de urgentste eerst.
  - Alleen hier staan alle gebreken als punten op de kaart: de kleur geeft de urgentie, een dikke rand betekent
    gekozen.
  - Per gebrek leg je een **besluit** vast: binnen onderhoud, meerwerk, nader onderzoek of niet uitvoeren.
  - Onder **Standaard per maatregel** stel je de projectstandaard in (`project.herstelStandaard`). Die geldt voor elk
    gebrek waar je niet apart iets kiest.
  - De lijst is te exporteren naar CSV.
- **Doorzetten.** Je zet de gekozen gebreken door naar:
  - een **nieuwe herstelronde in hetzelfde werkpakket** ("Gebreken uit Rn");
  - een **bestaande herstelronde**;
  - een **nieuwe ronde in een ander werkpakket**, bijvoorbeeld meerwerk. Ontbrekende objecten worden aan dat pakket
    toegevoegd.

  De herstelronde verwijst naar de gebreken (`ronde.herstel.items`); de gebreken zelf blijven in de inspectie staan.
  Opnieuw doorzetten verplaatst een gebrek.
- **Uitvoeren.** De pakketkaart van een herstelronde (pc en telefoon) toont de doorgezette gebreken op hun exacte
  locatie, met een lijst *Gebreken in deze ronde* (x van y hersteld). In het werkformulier staan de gebreken van het
  object vooraf aangevinkt (*Uit herstelronde*). Na het opslaan staat de maatregel op uitgevoerd; dat is ook terug te
  zien in de herstellijst.

## Werkformulier: uitvoerder uit het account, foto's vóór/ná, start- en einddatum

- **Uitvoerder / inspecteur wordt niet meer gevraagd.** Het werkformulier, het inspectieformulier, BVC en STOWA vullen de
  naam automatisch in vanuit het account dat is ingelogd (naam uit het profiel, anders de ingestelde naam, anders het
  e-mailadres). Het formulier toont "Uit je account". Bij het bewerken blijft de oorspronkelijke naam staan. Alleen zonder
  account en zonder ingestelde naam verschijnt een invulveld.
- **Foto's vóór en ná het werk** hebben elk een eigen regel met een eigen fotoknop. Ze worden opgeslagen als `fotoIds`
  (alle foto's) plus `fotoIdsVoor`. Oudere registraties zonder indeling tellen als "ná". De detailpagina toont beide
  groepen apart, en de CSV-export heeft de kolommen *Foto's vóór* en *Foto's ná*.
- **Startdatum en einddatum.** `datum` is de startdatum; daarnaast is er `eindDatum`. Een einddatum vóór de startdatum
  wordt geweigerd. De detailpagina en de CSV-export tonen beide datums.
- **Per werkpakket: "Start- en einddatum standaard gelijk"** (`datumsGelijk`, staat standaard aan). Met de instelling
  aan gaat de einddatum mee met de startdatum (werk op één dag), tenzij de uitvoerder de einddatum zelf aanpast. Met de
  instelling uit staat de einddatum eerst ook op de startdatum, maar gaat hij niet meer vanzelf mee; dat is bedoeld voor
  werk van meerdere dagen. Een nieuwe registratie heeft dus altijd een ingevulde einddatum.
- **Meer objecten bij één werkzaamheid** (pc en telefoon, binnen een werkpakket): onder het object staat
  *＋ Meer objecten bij deze werkzaamheid*. Kies extra objecten uit het werkpakket via zoeken of de kaart; ze staan als
  chips onder het object (× haalt er een weg). Bij opslaan krijgt elk object een eigen registratie met dezelfde
  gegevens en foto's, net als bij *Meerdere* selecteren op de kaart; hoeveelheden zijn het totaal en staan bij het
  eerste object. Niet bij storingen en niet bij een gedeeltelijke afmelding.

## Bolletjes bij ver uitzoomen

Op de kaarten met objecten (Kaart & GIS, objecten- en inspectiekaart, dashboard en de werkpakketkaart) zijn kleine
vlakken en lijnen ver uitgezoomd bijna onzichtbaar. Elk vlak of elke lijn die op het scherm kleiner is dan ongeveer
12 pixels krijgt dan een **bolletje in zijn eigen kleur** op zijn midden. Aanwijzen toont code en naam; klikken zoomt in
op het object. Inzoomen laat de bolletjes vanzelf verdwijnen. Punten hebben al een bolletje en krijgen er geen extra.

## Geschiedenis en aantekeningen bij storingen en gebreken

Elke storing of elk gebrek heeft een **geschiedenis**: een tijdlijn, oudste eerst. Daarin staan:
- **Gemeld of klaargezet:** wanneer, door wie, de melding en de opmerking van kantoor.
- **Elk bezoek** met het resultaat: functioneel hersteld, definitief hersteld, of *Geweest, niet hersteld*. Daarbij staan wat er is
  gedaan en welk vervolg nodig is.
- **Aantekeningen:** korte notities zonder bezoek, bijv. "klant gebeld" of "sleutel ligt bij de portier".

**Waarom niet hersteld?** Kies je bij *Herstel* voor *Niet hersteld*, dan vraagt het formulier de reden:
- Geen toegang
- Materiaal of onderdeel nodig
- Andere ploeg of specialist nodig
- Niet aangetroffen
- Weer of veiligheid
- Anders

De reden staat als rood label in de geschiedenis, zodat wie hierna komt ziet dat er al iemand is geweest.

**Waar staat de geschiedenis?**
- **Oplosformulier:** bovenaan, open zodra er al iemand is geweest of er aantekeningen zijn.
- **Telefoonregister:** elke kaart toont het laatste bezoek of de laatste aantekening (met de reden). Met de knop *Geschiedenis*
  (met het aantal) open je de hele tijdlijn.
- **Pc-register:** de knop *Geschiedenis* staat bij elke regel. Zoeken vindt ook tekst uit aantekeningen.
  - De kolom *Registraties* toont elk bezoek als een blokje met een gekleurde rand. Bovenaan staan het resultaat (met de reden en de
    beoordeling); daaronder datum en uitvoerder. Klik erop om de registratie te openen.
  - De knoppen staan in elke regel op dezelfde plek: de hoofdactie (*Oplossen*, *Vervolg* of *Definitief herstellen*), *Geschiedenis*
    en **⋯** met *Bewerken*, *Vervallen* of *Heropenen*.

**Aantekening toevoegen** kan op al deze plekken. De aantekening wordt meteen bewaard, ook zonder het formulier op te slaan. De
opdrachtgever kan alleen lezen. Aantekeningen worden alleen toegevoegd, niet gewijzigd. Ze staan op de melding (of bij een buiten gemelde
zaak op de eerste registratie). Bij synchroniseren worden aantekeningen van verschillende toestellen samengevoegd, zonder conflict.

## Telefoonkaart: storingen en gebreken als laag

Op de telefoonkaart (*Kaart*) staan de **open storingen en gebreken** uit het register als eigen laag. Ze hebben hetzelfde **icoontje per soort** als de registerkaart (storing geel met stroomteken, gebrek oranje, enz.).
- Het object van elke zaak staat er altijd als omtrek onder, ook als zijn werkpakket niet op de kaart staat.
- De plek is de vastgelegde locatie van de melding, anders het midden van het object. Meer zaken op één plek staan naast elkaar.
- Pas zichtbaar vanaf **zoomniveau 15**; uitgezoomd blijven ze weg.
- Tik op een icoontje: nummer, soort, object, status, urgentie en omschrijving, met **Oplossen** (met het recht *Storingen oplossen*) en **Object**.
- Aan/uit onder **Filter → Werkpakketten**: de optie *Storingen en gebreken* (met het aantal open) staat bovenaan de lijst. De keuze wordt
  per apparaat onthouden (standaard aan); uit telt mee in het aantal filters. *Wis filters* zet hem weer aan.
- **Alleen storingen en gebreken**: zet in het filter alle werkpakketten uit (*Alle uit*) en laat *Storingen en gebreken* aan; de knop
  wordt *Toon n storingen en gebreken*. De kaart toont dan geen objecten van werkpakketten, alle open storingen op elk zoomniveau en zoomt
  erop in. De chip *Alleen storingen en gebreken* staat boven de kaart; het kruisje zet alle werkpakketten terug.
- Alleen als de functie *Storingen* in het project aanstaat en er een kaart met werkpakketten is.

## Planning: werkpakketten inklappen

Met ▸/▾ voor de pakketnaam klap je de rondes van een werkpakket in of uit. Ingeklapt staan alle rondes als balkjes op
de pakketregel, met de rondenaam erin (smalle balkjes: R3 of alleen het nummer) (zelfde kleuren: gepland gestreept, afgerond groen, te laat rode rand), met het aantal rondes
en eventueel het aantal te late rondes. Een balkje aanklikken opent die ronde. Pakketten met 8 of meer rondes (bijv.
wekelijks werk) staan standaard ingeklapt; je keuze wordt per project op het apparaat onthouden. **Alles inklappen** /
**Alles uitklappen** werkt voor het hele bord. Zoek je op een rondenaam, dan klapt het pakket voor die zoekactie open.

## Volgorde op de kaart: vlakken onder, lijnen erboven, punten bovenop

Op alle kaarten met objecten (Kaart & GIS, objecten- en inspectiekaart, dashboard, planning en rondevenster, werkpakketkaart en de
mobiele kaart) liggen **vlakken onderop, lijnen daarboven en punten bovenop**, ongeacht de volgorde in het GIS-bestand of de laag. Zo dekt
een vlak nooit een lijn of punt af en is alles aan te klikken. Binnen dezelfde soort ligt *te doen* boven *klaar*. Lijnen en punten hebben
bovendien een klikmarge van 6 pixels, zodat je een dunne lijn ook op een telefoon raakt.

## Achtergrondkaart kiezen

Op elke kaart staat rechtsboven één knop (lagen-icoon). Die opent een paneel met voorbeeldtegels:

| Achtergrond | Bron | Handig voor |
|---|---|---|
| **Luchtfoto** | PDOK, actuele luchtfoto (8 cm) | standaard; wat er echt ligt |
| **Infrarood** | PDOK, infraroodluchtfoto | vegetatie (rood/roze = groen), water en verharding goed te onderscheiden |
| **Topo** | PDOK BRT-achtergrondkaart standaard | wegen, plaatsnamen, oriëntatie |
| **Grijs** | PDOK BRT grijs | rustige ondergrond: objecten vallen het meest op |
| **Pastel** | PDOK BRT pastel | lichte kleurenkaart |
| **Water** | PDOK BRT water | watergangen, kades en waterkeringen |
| **BGT** | PDOK BGT standaardvisualisatie | grootschalige topografie: verharding, groen, water, panden (vanaf zoomniveau 17; verder uitgezoomd grijs) |
| **BGT licht** | PDOK BGT achtergrondvisualisatie | idem, lichter |
| **OSM** | OpenStreetMap | buiten Nederland |

Daaronder **Perceelgrenzen (Kadaster)**: de kadastrale kaart als extra laag over elke achtergrond (vanaf zoomniveau 17), en de schuif
**Sterkte** (10–100%) voor de achtergrond. Het paneel sluit bij een klik of beweging op de kaart; past het niet in een kleine kaart, dan
scrolt het. Keuze, perceelgrenzen en sterkte worden per apparaat onthouden en gelden voor alle kaarten. Wisselen van achtergrond
verandert nooit het zoomniveau.

**Zoomen op telefoon en tablet**: alle kaarten zoomen in fijne stappen. Knijpen landt op kwartstappen en de +/− knoppen
zoomen een halve stap (op de pc een hele stap, met het scrollwiel halve stappen), zodat je bij uitzoomen niet meer te ver
wegschiet. Zoomen en schuiven gaan vloeiend (zoomanimatie, uitlopen na een veegbeweging, geen terugveren aan de zoomgrenzen);
tegels worden pas na het knijpen geladen en er wordt een ruimere rand vooruit geladen, zodat schuiven geen witte vlakken geeft.
Kaarten van een pagina die je verlaat worden direct opgeruimd, ook als er nog een zoomanimatie liep. Alles staat op één plek
(`stelLeafletIn` in `js/app.js`).

**Kaartbeeld onthouden**: de veldkaart en de kaart van een werkpakket (telefoon en pc) onthouden tijdens de sessie hun
uitsnede en zoom (per werkpakket en ronde, `kaartGeheugen`). Na afmelden, overslaan of het bekijken van een object kom je
terug op precies hetzelfde kaartbeeld in plaats van opnieuw ingezoomd op alle objecten. Een onthouden beeld vervalt na 8 uur.

## Mobiele app (Android en iOS)

Naast de website is er een echte app voor telefoons, gemaakt met [Capacitor](https://capacitorjs.com): dezelfde code, verpakt als
Android- en iOS-app, met de camera en GPS van de telefoon. Bedoeld voor eigen gebruik en klanten (besloten verspreiding).

- **Android**: bij elke push bouwt GitHub Actions (*Android-app bouwen*) een test-app (**APK**) die je als artefact downloadt en
  rechtstreeks op een Android-telefoon installeert. Met een ondertekensleutel in de GitHub-secrets (`ANDROID_KEYSTORE_BASE64`,
  `ANDROID_KEYSTORE_WACHTWOORD`, `ANDROID_SLEUTEL_ALIAS`, `ANDROID_SLEUTEL_WACHTWOORD`) bouwt hij ook een **AAB** voor de Play Store
  (gesloten test met een lijst e-mailadressen). Het versienummer loopt automatisch op.
- **iOS**: de workflow *iOS-app controleren* bouwt de app voor de simulator (zonder ondertekening). Uploaden naar **TestFlight**
  volgt zodra er een Apple Developer-account is.
- **Lokaal**: `npm run app:sync` zet de web-app in `www/` en kopieert hem naar `android/` en `ios/`; daarna openen met Android Studio
  (`npx cap open android`) of Xcode op een Mac (`npx cap open ios`).
- App-id: `nl.inspectieregistratie.app` (in `capacitor.config.json`; vóór de eerste upload naar een store nog te wijzigen, daarna niet).
- In de app is geen service worker nodig (alle bestanden zitten erin) en verschijnt geen "installeer de app"-kaart.

## Kleurthema

De app is standaard licht, ook als de pc of telefoon op donkere modus staat. Onder *Instellingen → Voorkeuren* kun je
per apparaat kiezen voor donker of 'volg instelling van het apparaat'.

## Twee weergaven

| | Telefoon – **veldversie** | Pc – **volledige versie** |
|---|---|---|
| Doel | Snel vastleggen buiten | Inrichten, beheren en rapporteren |
| Start | Twee grote knoppen: **Registratie werkzaamheden** en **Schouw & inspectie** | Stuurdashboard (opdrachtnemer / opdrachtgever) |
| Object kiezen | Zoeken of **📍 Dichtbij** (GPS, gesorteerd op afstand) | Lijsten met filters |
| Menu | Onderin: Vandaag · Kaart · Ik | Bovenin: Dashboard · Objecten · Werkpakketten · Planning · Flora & fauna · Instellingen |

De weergave wordt automatisch gekozen op schermbreedte. Onder *Instellingen → Weergave op dit apparaat* (of
*Account → Volledige versie openen* op de telefoon) kun je dat per apparaat vastzetten.

### Menu-indeling (pc)

- **Werkpakketten** met tabbladen *Werkpakketten · Inspecties · Werkzaamheden · Maatregelen*: inspecties en
  werkzaamheden worden uitgevoerd binnen werkpakketten, en maatregelen zijn altijd het resultaat daarvan.
- **Inspecties alleen binnen een werkpakket**, met één uitzondering: *Inspectie na incident / calamiteit* kan los
  (knop *⚠️ Incident / calamiteit* bij Inspecties, en onderaan elke keuzelijst; het formulier staat dan vast op die
  soort en toont een waarschuwing). Verder werkt het als bij werkzaamheden: eerst de actieve inspectieronde kiezen,
  vanaf een object direct naar de enige passende ronde, alleen objecten uit de ronde. Ook de boomveiligheidscontrole
  en de STOWA-inspectie lopen via hun ronde. Een nieuwe boom inmeten (*＋ Nieuwe boom op mijn locatie*) doe je op de
  telefoon binnen een actieve BVC-ronde; de boom wordt dan meteen aan het werkpakket toegevoegd.
- **Werkzaamheden alleen binnen een werkpakket.** Elke registratie hoort bij een actieve werkronde. Vanaf het
  dashboard, de lijst of de telefoon (*Registratie werkzaamheden*) kies je eerst de ronde; vanaf een object of taak
  gaat de app direct naar de enige passende ronde, of laat de keuze zien als er meer zijn. Zit het object in geen
  actieve werkronde, dan meldt de app dat (beheerders krijgen *+ Werkpakket met dit object*). In het formulier kies je
  alleen uit de objecten van de ronde. Oudere werkzaamheden zonder pakket blijven gewoon zichtbaar en bewerkbaar.
- **Werkpakket ↔ planning**: in het werkpakket geef je het **aantal rondes** en per ronde de **duur** (weken of
  dagen; elke ronde mag anders zijn). In de planning kies je de startdatum; wijzig je later de duur, dan schuift de
  einddatum mee, en verleng je een balk in de planning, dan past de duur in het werkpakket zich aan.
- **Objectenkaart** (Objecten → Kaart): standaard gekleurd per **laag** (niet op voortgang of oordeel); kies bij *Kleur op* zelf
  *Laag*, *Objecttype* of *Laatste oordeel*. De keuze wordt onthouden.
- **Planning**: werkpakketten maak je onder *Werkpakketten* (zonder datums); inplannen doe je hier op het
  **planningsbord**: per werkpakket de rondes als balken in de tijd (weken, maanden of jaar; ◀ Vandaag ▶).
  - **Waarschuwing ⚠ bij rondes die nog niet zijn ingepland** (geen startdatum): in de werkpakkettenlijst (met aantal), op de
    pakketpagina bij de ronde, op het planningsbord bij de ronde en vóór de pakketnaam (met aantal), en in het werkpakketformulier.
    De uitleg staat in de tooltip. Afgeronde rondes en pakketten op afroep krijgen geen waarschuwing.
  - **Leesbaarheid**: maandgrenzen zijn een dikke lijn met afwisselend gekleurde maanden, weekgrenzen een dunne lijn.
  - **Zoeken**: typ in *Zoek werkpakket of ronde…* een deel van de naam of code; alleen passende werkpakketten en rondes blijven staan.
  - **Klik op een ronde** (brede popup): rechts een **kaartje met de voortgang van die ronde** (elk object oranje = te doen,
    groen = gedaan, grijs = overgeslagen, met aantallen; klik op een object voor de status). Links het **percentage uitgevoerd**,
    **objecten gedaan x/y**, overgeslagen en nog open, en je kunt een
    **opmerking over deze ronde** plaatsen (bijv. vertraging door weer). De opmerking blijft bij de ronde (ook na bewerken van het
    werkpakket of bijwerken via Excel) en is op het bord te herkennen aan 💬; wie geen planningsrechten heeft, kan de opmerking wel opslaan.
  - **Takenlijst** onder het bord is standaard ingeklapt (klik op *Taken* om hem te openen), met een zoekveld op de naam van de taak.
  - **Periode** (📅-keuzelijst, ook op het dashboard): standaard zie je alleen rondes in **dit kalenderjaar**, zodat een pakket met een
    ronde per jaar niet alle jaren tegelijk toont. Kies *Volgend jaar*, *Komende 12 maanden*, een ander jaar, een *Eigen periode* (van/tot)
    of *Alle jaren*. Een ronde telt mee als ze de periode overlapt; niet ingeplande rondes staan er altijd bij. Je ziet hoeveel rondes
    buiten de periode verborgen zijn. De keuze geldt voor planning én dashboard (lopende rondes, achter op schema, start binnenkort,
    voortgang per werkpakket) en wordt per gebruiker onthouden.
  - **Inplannen**: klik in een lege rij op de startdatum (de duur uit het werkpakket wordt gebruikt), of trek de periode.
  - **Verschuiven / verlengen**: sleep de balk, of sleep de linker- of rechterrand.
  - **Klik op een balk**: datums precies invullen, status (gepland / actief / afgerond), uit de planning halen (met
    bevestigingsvraag; de ronde en registraties blijven bestaan).
  - Naast elke ronde het **voortgangspercentage** van die ronde. Afgeronde rondes blijven staan: **groen met ✓**.
  - Past de naam niet op een korte balk, dan wordt hij ingekort tot *R1 · 40%* of *R1*; bij heel korte balken staat
    het label ernaast.
  - Kleur = soort (oranje werkzaamheid, blauw inspectie), gestreept = gepland, donkere vulling = voortgang,
    rode rand = te laat, rode lijn = vandaag. Filter op soort.
  - Na het maken van een werkpakket ga je direct naar de planning, met dat pakket uitgelicht; op een werkpakket
    staat de knop *📅 Inplannen*. Gewone gebruikers zien het bord alleen-lezen.
  Daaronder alle taken (zelf gepland, openstaande maatregelen, inspectieplanning). Oude links naar `#/taken`
  openen de planning.
- **Flora & fauna**: ongewijzigd.
- **Instellingen** met voor beheerders het tabblad *Kaart & GIS* (lagen, GIS inladen). Gewone gebruikers zien geen
  kaart en GIS: het tabblad ontbreekt, de pagina is geblokkeerd en links naar de kaart zijn weg.

## Functies

- **Objectregistratie** – objectcode, naam, type, materiaal, bouwjaar, afmetingen, beheerder, locatie (met GPS-knop),
  status, inspectie-interval en notities.
- **Inspecties** – datum, inspecteur, soort (visueel, conditiemeting NEN 2767, schouw, …), weersomstandigheden,
  samenvatting en overzichtsfoto's. Opslaan als concept of afronden.
- **Gebreken** per inspectie – bouwdeel, gebrekstype, plaats, ernst, intensiteit, omvang (%), toelichting, foto's
  (camera direct vanaf mobiel, automatisch verkleind), advies maatregel, urgentie en kostenraming.
- **Conditiescore 1–6** wordt live berekend per gebrek; de conditie van de inspectie is die van het maatgevende gebrek.
  Per gebrek kan de conditie ook handmatig worden vastgesteld.
- **Werkzaamheden** – soort, datum, omschrijving, foto's voor/na, uren, uitvoerder, gebruikt materiaal en status
  (gereed / vervolg nodig). Openstaande maatregelen van het object kun je direct afvinken; ze worden dan op
  *uitgevoerd* gezet en gekoppeld aan het werk. Overzicht met filters en CSV-export op de pc.
- **Dashboard** – stuurdashboard met schakelaar *Opdrachtnemer | Opdrachtgever* (wordt onthouden)
  (verlopen / binnenkort / op schema, op basis van laatste afgeronde inspectie + interval).
- **Maatregelen** – alle onderhoudsadviezen gesorteerd op urgentie, totale raming, afvinken als uitgevoerd.
- **Kaart** – objecten op de PDOK-luchtfoto (standaard 50% sterkte, vervaagd naar wit; instelbaar met de 🛰️-schuif; wisselen via de lagenknop naar de **grijze kaart** van PDOK (BRT-achtergrondkaart grijs, waarop gekleurde objecten goed opvallen) of OpenStreetMap; de keuze wordt onthouden). Op **elke kaart** staat onder de zoomknoppen een knop **Zoom naar alle objecten** (vierkantje met stip): de kaart past zich aan zodat alle objecten die op dat moment op de kaart staan in beeld zijn. *Kaart & GIS* toont puur het areaal: kleur op laag, objecttype of een GIS-kenmerk, met aantallen, oppervlakte en lengte per laag. De achtergrond vereist internet.
- **Inspectierapport** – printvriendelijk rapport, op te slaan als PDF via de printfunctie van de browser.
- **Export / back-up** – CSV-export van objecten en maatregelen (Excel, puntkomma-gescheiden), JSON-back-up en -import.
- **Voorbeelddata** om de app direct te verkennen.

## Starten

Er zijn geen afhankelijkheden nodig, alleen Node.js (≥ 18) voor de lokale webserver:

```bash
npm start          # http://localhost:8080  (andere poort: PORT=3000 npm start)
npm test           # unittests (rekenregels, koppelschema, functies, …)
npm run test:e2e   # uitvaltesten en API-beheer in een echte browser (± 5 minuten)
npm run test:volume  # volumetest: 20.000 objecten (VOLUME=50000 npm run test:volume voor meer)
```

## API voor andere systemen (alleen lezen)

Andere systemen (ERP, beheersysteem van de opdrachtgever, BI) halen onderhoudsgegevens op via de API. Die draait in de
database zelf (`supabase/015_api.sql`): geen extra server nodig. Alleen lezen; via de API kan niets worden gewijzigd.

**Sleutels** maakt een beheerder bij **Instellingen → API**: een naam (welk systeem), eventueel alleen bepaalde projecten
en eventueel *alleen goedgekeurd werk*. De sleutel (`bob_` + 64 tekens) wordt één keer getoond; de database bewaart alleen
de SHA-256-vingerafdruk. Per sleutel zie je wanneer hij het laatst is gebruikt en hoe vaak. Intrekken werkt direct.
Een sleutel ziet nooit iets van een ander bedrijf.

**Aanroepen:** `POST https://<project>.supabase.co/rest/v1/rpc/<functie>` met de koppen `apikey: <anon key van het
Supabase-project>` en `x-api-key: <API-sleutel>` (systemen die geen eigen koppen kunnen zetten: parameter `p_sleutel`).
Het antwoord is een JSON-lijst. Ongeldige of ingetrokken sleutel → HTTP 403.

```bash
curl -X POST "https://<project>.supabase.co/rest/v1/rpc/api_werkzaamheden" \
  -H "apikey: <anon key>" -H "x-api-key: bob_…" -H "Content-Type: application/json" \
  -d '{"p_project": "<project-id>", "p_limiet": 500}'
```

| Functie | Velden |
|---|---|
| `api_projecten` | `id`, `naam`, `opdrachtgever`, `status`, `omschrijving`, `gewijzigd` |
| `api_objecten` | `id`, `project_id`, `code`, `naam`, `type`, `status`, `laag_id`, `geometrie` (GeoJSON, WGS84), `kenmerken` (GIS-attributen) |
| `api_werkpakketten` | `id`, `project_id`, `code`, `naam`, `soort`, `werksoort`, `inspectiesoort`, `status`, `rondes` (id, naam, status, start, eind), `object_ids` |
| `api_werkzaamheden` | `id`, `project_id`, `object_id`, `werkpakket_id`, `ronde_id`, `datum`, `eind_datum`, `soort`, `omschrijving`, `materiaal`, `uitvoerder`, `status`, `uren`, `beoordeling`, `extra` (eigen formuliervelden), `foto_aantal` |
| `api_inspecties` | `id`, `project_id`, `object_id`, `werkpakket_id`, `ronde_id`, `datum`, `soort`, `inspecteur`, `status`, `samenvatting`, `gebreken` (onderdeel, gebrek, ernst, omvang, intensiteit, maatregel, urgentie, maatregel_status), `beoordeling`, `extra`, `foto_aantal` — alleen afgeronde inspecties |
| `api_meldingen` | `id`, `project_id`, `nummer`, `object_id`, `type`, `melding`, `urgentie`, `referentie`, `gemeld_op`, `werkpakket_id`, `vervallen` |

Elke regel heeft ook `verwijderd`, `gewijzigd` en `sync_tijd`. **Parameters** (optioneel): `p_project`, `p_limiet` (hoogstens
1000), `p_sinds` + `p_na_id` (verder ophalen). **Ophalen in delen en daarna alleen wijzigingen:** de regels komen op volgorde
van (`sync_tijd`, `id`); geef die twee van de laatste regel mee als `p_sinds` en `p_na_id` voor het volgende deel, en bewaar
ze voor de volgende keer. Verwijderde regels komen mee met `verwijderd: true`.

**Zelf testen met je sleutel:** `scripts/api_test.py` (alleen standaard-Python 3.8+). Het script vraagt de sleutel zonder
hem te tonen (of leest `BOB_API_SLEUTEL`) en controleert verbinding, alle functies voor één project, ophalen in delen en
dat een verkeerde of ontbrekende sleutel wordt geweigerd. Met `--alles --opslaan map` haalt het alles op als JSON.

```bash
python scripts/api_test.py --url https://<project>.supabase.co --anon <anon key> [--project <id>] [--alles --opslaan uitvoer]
```

**Voorbeeld: uitgevoerde werkzaamheden ophalen als CSV:** `scripts/voorbeeld_werkzaamheden.py` (alleen
standaard-Python 3.8+). Het script haalt objecten en werkpakketten op (voor objectcode, pakketcode en rondenaam), haalt de
werkzaamheden op in delen van 1000 en schrijft een CSV met puntkomma's (opent direct in Excel). Het onthoudt in
`<uitvoer>.stand.json` tot waar het is: de volgende keer komen alleen nieuwe en gewijzigde regels mee, en verwijderde regels
gaan uit de CSV. `--opnieuw` haalt alles opnieuw op, `--alleen-goedgekeurd` laat werk weg dat (nog) niet is goedgekeurd.

```bash
export BOB_SUPABASE_URL=https://<project>.supabase.co BOB_ANON_KEY=<anon key>   # Windows: set ...
python scripts/voorbeeld_werkzaamheden.py --project <project-id> --uitvoer werkzaamheden.csv
```

**Alle registraties ophalen (sleutels in het script):** `scripts/registraties_ophalen.py` (alleen standaard-Python 3.8+).
Bovenin staat een blok *SLEUTELS*: het adres en de publieke anon key van de app zijn al ingevuld, de eigen API-sleutel
(`bob_…`) vul je zelf in bij `API_SLEUTEL`. Het script schrijft `taken.csv` (één regel per werkpakket, ronde en
object; zie hieronder; vraagt update 020), `objecten.csv` (alle objecten met hun tekstgegevens,
zonder geometrie: vaste velden, laagnaam en elk kenmerk uit het GIS-bestand als eigen kolom *kenmerk: …*; vraagt update
019), `inspecties.csv` (afgeronde inspecties), `gebreken.csv`
(één regel per gebrek), `werkzaamheden.csv`, `meldingen.csv` en `overgeslagen.csv` (objecten die in een ronde niet zijn
uitgevoerd: reden, bij een verkeerde activiteit de activiteit die wél nodig is, toelichting, wie en wanneer), met
projectnaam, objectcode, werkpakket en ronde erbij. `registraties.csv` zet alles samen: per werkpakket, ronde en object
wat er is gebeurd (*Uitgevoerd*, *Geïnspecteerd* of *Overgeslagen* met de reden). Verwijderde registraties en
teruggedraaid overslaan vallen weg. `overgeslagen.csv` vraagt update 018 (`supabase/018_api_overgeslagen.sql`, functie
`api_overgeslagen`). Opties: `--projecten` (welke projecten mag de sleutel zien), `--project <id>`,
`--soort taken|objecten|inspecties|werkzaamheden|meldingen|overgeslagen` (meerdere keren), `--sinds JJJJ-MM-DD` en `--map <map>`. Een
omgevingsvariabele (`BOB_API_SLEUTEL` enz.) gaat voor op de waarde in het script. Met de sleutel erin is het bestand
geheim: niet in Git zetten of rondsturen. Bij grote projecten: voer eerst `supabase/017_api_sneller.sql` uit; het script
haalt de objecten dan zonder geometrie op via `api_objectcodes`. Breekt de database een deel af (tijdslimiet), dan gaat het
script vanzelf verder in kleinere delen (1000 → 500 → 250 …).

```bash
python scripts/registraties_ophalen.py --projecten
python scripts/registraties_ophalen.py --project <project-id> --sinds 2026-01-01 --map uitvoer
```

**Taken per ronde en object (`api_taken`, update 020):** één regel per werkpakket × ronde × object, met:

| Groep | Kolommen |
|---|---|
| Werkpakket | `werkpakket_code`, `werkpakket_naam`, `werkpakket_omschrijving`, `planningswijze` (gepland/afroep), `referentie` (opdrachtgever: van de afroep/ronde, anders van het werkpakket, anders uit de storing of melding) |
| Ronde (taak) | `ronde_nummer`, `ronde_naam`, `ronde_status`, `ronde_start` en `ronde_eind` (gepland), `ronde_afgerond_op`/`_door`, `afroep_reden`, `spoed` |
| Soort | `soort` (werk/inspectie), `soort_werk` (werksoort of inspectiesoort) |
| Object | `object_code`, `object_naam`, `object_type` |
| Uitkomst | `status`: *uitgevoerd*, *deels*, *overgeslagen*, *ingediend* (wacht op beoordeling), *afgekeurd*, *niet_nodig* (hoeveelheid bereikt) of *open*, plus `status_tekst` |
| Registratie | `datum_ingediend` (moment van indienen/afmelden), `datum_start` en `datum_eind` (zoals ingevuld, ook als die later handmatig zijn aangepast), `uitgevoerd_door`, `beoordeling`, `beoordeeld_door`/`_op`, `beoordeling_opmerking`, `uren`, `aantal_gebreken`, `registratie_ids` |
| Overgeslagen | `reden_overgeslagen`, `juiste_activiteit`, `toelichting_overgeslagen` |
| Wijziging | `laatst_gewijzigd`: laatste wijziging aan pakket, registraties of overslaan van deze regel |

De status volgt precies de voortgang in de app (ook gedeeltelijk afmelden, beoordelen, afmelden op hoeveelheid en
objecten buiten scope); dat is met willekeurige gegevens nagerekend (`supabase/tests/kruis`). Bij deels uitgevoerd tellen
alle delen mee (eerste start, laatste eind, alle uitvoerders, uren opgeteld). Ophalen in delen: `p_na` = `sleutel` van de
laatste regel; alleen wijzigingen: `p_sinds`; één pakket: `p_werkpakket`. Een sleutel met *alleen goedgekeurd* ziet
niet-goedgekeurde registraties niet (het object staat dan op open). Het script gebruikt voor taken `--sinds` als
"gewijzigd sinds".

De kern is één aanroep per deel (zelfde werking met curl):

```bash
curl -X POST "$BOB_SUPABASE_URL/rest/v1/rpc/api_werkzaamheden" -H "apikey: $BOB_ANON_KEY" \
  -H "x-api-key: $BOB_API_SLEUTEL" -H "Content-Type: application/json" \
  -d '{"p_project": "<project-id>", "p_limiet": 1000, "p_sinds": null, "p_na_id": null}'
# volgende deel: p_sinds = sync_tijd en p_na_id = id van de laatste regel; minder dan 1000 regels = klaar
```

**Taakrapport als PDF (Edge Function `taak-pdf`, update 021):** per taak (ronde × object) één doorlopend rapport. Wat
voor de taak gelijk blijft staat één keer bovenaan: werkpakket en ronde, de uitkomst (status, wie, wanneer,
beoordeling), de overslaanreden, het object en de locatie (kaartjes). Daarna per registratie die de uitkomst bepaalt
alleen wat bij die registratie hoort: een kop (*Registratie · Ja/nee formulier*, datum, door wie, status en het
oordeel; bij meer registraties genummerd, met hun beoordeling en een overzichtstabel op het taakrapport) en de inhoud
(bevindingen, omschrijving, extra velden, foto's), in de rapportopmaak van het project (logo, kleur, blokken).
Object, locatie, werkpakket, project en datum/uitvoerder staan niet nog eens bij de registratie.

```bash
curl -o taak.pdf -H "x-api-key: $BOB_API_SLEUTEL" \
  "$BOB_SUPABASE_URL/functions/v1/taak-pdf?taak=<sleutel uit api_taken, bijv. wp1|r1|o1>"
# &fotos=nee: zonder foto's. Antwoord: de PDF (bestandsnaam in Content-Disposition), of JSON {"fout": …} met
# 400 (ongeldige taak), 401 (sleutel ontbreekt of ongeldig) of 404 (taak niet gevonden of niet toegestaan).
# 202 {"bezig": true}: foto's worden nog verkleind, vraag het over een seconde opnieuw op.
```

- **Foto's groot:** standaard 2 naast elkaar (ook bij bevindingen; kiest het project *heel groot*, dan 1 per rij).
- **Klein bestand:** foto's worden verkleind tot hoogstens 800 pixels (handtekeningen 500) en opnieuw
  gecomprimeerd (JPEG-kwaliteit 55); elke foto staat één keer in het bestand. 24 foto's: ca. 1,8 MB; zonder foto's ca. 30 kB.
- **Binnen de grenzen van Supabase:** verkleinen kost ca. 0,15 s rekentijd per foto en een functie krijgt maar ca. 2 s
  (en beperkt geheugen); een taak met veel foto's liep daardoor vast (lege 503). Nu verkleint de functie per aanroep
  hoogstens ca. 0,7 s aan foto's en bewaart die verkleinde foto's (`fotos/<project>/rapport/<foto-id>_<maat>.jpg`). Zijn
  nog niet alle foto's klaar, dan antwoordt hij **202** met `{"bezig": true, "nog": …}`: vraag dezelfde PDF na een
  seconde opnieuw op (de scripts doen dat vanzelf). Een volgende keer zijn de foto's al klein en komt de PDF meteen
  (ca. 0,2 s). Bij een betaald abonnement met beeldbewerking in Storage verkleint Supabase de foto's zelf.
  `&direct=ja`: niet wachten (wat nog niet verkleind is gaat mee in de grootte van de app). Boven 12 MB aan foto's
  worden de rest weggelaten, met een melding in de PDF.
- **Locatie als kaartje, geen coördinaten:** onder *Locatie* staan twee kaartjes van PDOK: een luchtfoto
  (Beeldmateriaal Nederland) met het object in geel (punt, lijn of vlak) en de bevindingen met een eigen plek als
  genummerde rode punten. De luchtfoto zoomt mee met de afmeting van de geometrie: object en bevindingen vullen ca. 2/3
  van het beeld (een sloot van 2 km: ca. 3 km breed; een vlak van 10 m: 30 m breed), met een ondergrens van 30 m (de
  luchtfoto heeft ca. 8 cm per pixel) en 50 m bij één los punt. Het gebied is altijd precies 8:5, want anders geeft de
  WMS van PDOK een wit beeld. Rechts staat de grijze BRT-achtergrondkaart (rustig, met straatnamen, ca. 2 km)
  met een rood punt op de plek van het object. Die kaart is er bij PDOK alleen als tegels (PNG); de functie
  plakt ze aan elkaar tot één JPEG (ca. 60 ms rekentijd). Bij een bevinding staat *Plaats: punt 2 op de kaart* (bij meer registraties met
  plekken: `1.2` = registratie 1, bevinding 2). Lukt het ophalen niet binnen 6 s, dan staat er *De kaart kon nu niet
  worden geladen* en de link *Bekijk op de kaart*. Kop `X-Kaarten`: aantal opgenomen kaartjes. Zet
  `TAAK_PDF_KAART=nee` als secret om de kaartjes uit te zetten. De kaartjes maken de PDF ca. 80 kB groter.
- **Datum, tijd en locatie onder elke foto:** onder iedere foto (ook bij een bevinding, en ook als het project
  onderschriften uit heeft) staat het opnamemoment in Nederlandse tijd (*(upload)* als het het moment van uploaden is)
  en een link *Locatie* naar de kaart, uit de gegevens die de app bij de foto bewaart (`fotoInfo`). Foto's van vóór
  die vastlegging hebben die gegevens niet: dan staat er *Datum en locatie niet vastgelegd*.
- **Geen ondertekening:** de lege handtekeningvakken (Inspecteur, Opdrachtgever, …) staan niet in de PDF: een rapport
  uit de API wordt niet ondertekend. Een handtekening die in de app is gezet (handtekeningveld) staat er wel in.
- **Geen gegevens voor systemen:** id's (taak, project, werkpakket, ronde, object, registraties) staan niet in de PDF,
  ook niet als het rapportsjabloon van het project ze aan heeft; ze zijn er via de API (`api_taken`, `api_taak`).
- **Bevinding zonder details:** een bevinding zonder urgentie, maatregel en plaats (bijv. bij een ja/nee-formulier) gaf
  een lege tabel, waarop pdfmake vastliep (in de functie én bij een PDF uit de app). Opgelost in `js/rapport.js` (v253).
- **Beschadigde foto's:** een foto die pdfmake niet kan lezen (beschadigd of onvolledig opgeslagen) liet het maken van de
  PDF zonder foutmelding stoppen. Nu wordt elke foto vooraf gecontroleerd; een onleesbare foto wordt overgeslagen en in
  de PDF genoemd (kop `X-Fotos-Onleesbaar`). Gaat het opmaken tóch mis, dan komt het rapport zonder foto's met de reden
  erin (kop `X-Fotos-Fout`, ook in de logs van de functie).
- **Rechten:** de functie vraagt de gegevens op met `api_taak` en de meegestuurde API-sleutel; de database controleert
  bedrijf, toegestane projecten en *alleen goedgekeurd*. Alleen foto's van die registraties, en alleen uit de map van het
  project, worden uit de afgeschermde fotomap gelezen, met de service-sleutel die Supabase alleen binnen de functie
  beschikbaar maakt. Die sleutel staat nergens in de app of in het script.
- **Code:** `js/taakrapport.js` (opmaak, puur, gebruikt `js/rapport.js` zoals de app) en `scripts/taak-pdf/server.js`.
  `node scripts/bouw-taak-pdf.mjs` maakt daar één bestand van: `supabase/functions/taak-pdf/index.ts`
  (`tests/taakpdf.test.js` controleert dat het bij is).
- **Script:** `python scripts/registraties_ophalen.py --soort taken --pdf --project <id> --map uitvoer` zet naast
  `taken.csv` een PDF per taak met een uitkomst in `uitvoer/pdf/` (`--pdf-alle`: ook open taken, `--zonder-fotos`). Een
  volgende keer worden alleen gewijzigde taken opnieuw opgehaald (bijgehouden in `uitvoer/pdf/taken-pdf.json`).
  Eén taak: `--taak "wp1|r1|o1"`.

**Eenmalig in Supabase zetten:**

1. SQL Editor: voer `supabase/021_api_taak.sql` uit (na 020), en daarna `supabase/veiligheidscontrole.sql` (alles *OK*).
2. Dashboard → **Edge Functions** → **Deploy a new function** → **Via Editor**. Naam: `taak-pdf`. Vervang de
   voorbeeldcode door de volledige inhoud van `supabase/functions/taak-pdf/index.ts` en klik **Deploy function**.
3. Bij de functie → **Details** (of *Settings*): zet **Verify JWT** (*Enforce JWT verification*) **uit** en sla op. De
   functie controleert zelf de API-sleutel; met JWT-controle aan weigert Supabase verzoeken met alleen een API-sleutel.
4. Geen sleutels invullen: `SUPABASE_URL`, `SUPABASE_ANON_KEY` en `SUPABASE_SERVICE_ROLE_KEY` geeft Supabase zelf aan de
   functie.

Met de Supabase-commandoregel kan het ook: `supabase functions deploy taak-pdf --no-verify-jwt`. Na een wijziging aan de
rapportopmaak: `node scripts/bouw-taak-pdf.mjs` en de functie opnieuw plaatsen. Getest met de functie in Deno tegen de
lokale testdatabase (`supabase/tests/021_api_test.sql` voor de rechten, `tests/taakpdf.test.js` voor de opmaak).

Getest in `supabase/tests/015_api_test.sql` (29 controles: scheiding per bedrijf en project, alleen goedgekeurd, geen
toegang zonder of met verkeerde/ingetrokken sleutel, `anon` kan de tabellen zelf niet lezen, ophalen in delen) en
`tests/e2e/api.e2e.test.mjs` (sleutel maken, één keer tonen, intrekken).

## Conflicten: twee toestellen tegelijk

Wijzigen twee mensen (bijvoorbeeld allebei offline) dezelfde registratie, dan won vroeger de laatste en verdween de andere
wijziging zonder melding. Nu gaat er niets meer stil verloren (`js/conflict.js`, `js/sync.js`):

- Bij elke lokale wijziging onthoudt de app op welke serverversie die is gebaseerd (`_basis`, alleen op het toestel).
- **Bij versturen** vraagt de app eerst de huidige versies op de server op. Heeft iemand anders intussen gewijzigd (of
  verwijderd), dan gaat de eigen versie mee mét de andere versie in `conflict.versies` (wie, wanneer, de gegevens).
- **Bij ophalen** wordt een eigen, nog niet verstuurde wijziging niet meer weggegooid als er een nieuwere serverversie
  binnenkomt: ook dan worden beide versies bewaard.
- Iedereen in het project ziet bovenaan een rode melding *"… op twee toestellen tegelijk gewijzigd"*. Op de pagina
  **Conflicten** kies je per veld: *deze versie*, *andere versie* of (bij teksten en foto's) *beide houden*. Was de registratie
  elders verwijderd, dan kies je *behouden* of *toch verwijderen*. Na opslaan verdwijnt de melding op alle toestellen.
- Geldt voor werkzaamheden, inspecties, meldingen, vrijgaven, taken, objecten en overgeslagen objecten. Projectinstellingen,
  werkpakketten en automatisch bijgewerkte gegevens (koppelschema) houden *laatste wijziging wint*. Administratieve
  verschillen (zoals het tijdstip van indienen) tellen niet als conflict.
- **Tijden als tijdstip vergelijken.** De server geeft tijden terug als `…+00:00`, de app bewaart ze als `…Z`. Tot v222 werden
  ze als tekst vergeleken, waardoor elke eigen wijziging van een al gesynchroniseerd record op een conflict leek. Dat viel op
  bij het bijwerken van de decompositie, omdat dan duizenden GIS-objecten tegelijk een nieuwe koppeling krijgen. Nu vergelijkt
  `zelfdeTijd()` het tijdstip; de testserver geeft tijden in dezelfde notatie als Supabase terug, zodat dit in de e2e-tests opvalt.
- **Onterechte conflicten worden vanzelf opgeruimd**: bij GIS-objecten waar alleen de koppeling met de decompositie verschilt
  (`decomp`, `decompMeer`), punten die de app zelf uit x/y maakt (`decompXY`) en versies met gelijke inhoud. Echte verschillen blijven staan.
- De melding noemt wat er in conflict is (bijv. *"3 objecten en 1 inspectie"*). Op de pagina Conflicten staan hoogstens 50 kaarten,
  met de knop **Bij alle N: de versie van dit toestel houden**.
- Extra kosten: per verstuurde groep registraties één klein leesverzoek vooraf.

## Testen: uitval en grote hoeveelheden

De end-to-endtesten (`tests/e2e/`) draaien de app in een echte browser (Playwright, Chromium) tegen een **testserver** die
Supabase nabootst (`tests/e2e/testserver.mjs`: inloggen, tabellen, foto-opslag, in het geheugen). De testen zetten zelf
storingen aan en uit. Er is geen echte Supabase of internet voor nodig, en er wordt nooit aan productiegegevens gekomen.

**Uitvaltesten** (`uitval.e2e.test.mjs`):

| # | Scenario | Verwacht gedrag |
|---|---|---|
| 1 | Geen internet | Doorwerken; registratie blijft wachtend en wordt na herstel automatisch verstuurd |
| 2 | Offline de app afsluiten en opnieuw openen | App start uit de offline-cache; wachtend werk is er nog en gaat later alsnog mee |
| 3 | Server overbelast (foutmeldingen) | Niets kwijt, uitleg bij de fout, geen bestorming van de server; daarna alsnog versturen |
| 4 | Server antwoordt niet | App blijft bruikbaar; na de wachttijd een melding; daarna versturen |
| 5 | Antwoord van de server gaat verloren | Opnieuw versturen geeft geen dubbele registratie |
| 6 | Zeer trage verbinding (2,5 s per verzoek) | Opslaan wacht niet op de server; alles komt precies één keer aan |
| 7 | Foto-upload mislukt halverwege | Foto komt er alsnog |
| 8 | Kaartachtergrond (PDOK) onbereikbaar | Objecten blijven zichtbaar en aan te klikken |
| 9 | Inlogsleutel verlopen | Automatisch vernieuwd, niets kwijt, ingelogd blijven |
| 10 | Twee toestellen wijzigen offline dezelfde registratie | Beide versies bewaard, melding op beide toestellen, per veld kiezen of samenvoegen |
| 10b | Ophalen terwijl een eigen wijziging nog wacht | De eigen wijziging wordt niet weggegooid; beide versies bewaard |
| 10c | Twee keer snel opslaan terwijl het versturen loopt | Geen onterecht conflict met je eigen vorige versie |
| 11 | Eerste keer inloggen met een groot project | Projectkeuze direct, met "gegevens worden opgehaald" (niet "je bent nog niet toegevoegd") |
| 12 | Eerste keer inloggen zonder projecten | Na het ophalen de juiste melding |

**Volumetest** (`volume.e2e.test.mjs`): een nieuw toestel haalt een groot project op (standaard 20.000 objecten, een
werkpakket met 5.000 objecten en 2.000 registraties) en meet de tijden van de belangrijkste pagina's op pc en telefoon,
de opslag op het toestel en het werkgeheugen. Gemeten op de testmachine:

| | 20.000 objecten | 50.000 objecten |
|---|---|---|
| Eerste keer alles ophalen | 5 s | ± 50 s |
| Opslag op het toestel | 19 MB | 44 MB |
| Dashboard / objectenlijst | 1,8 / 1,3 s | 4,5 / 3,1 s |
| Kaart & GIS (alle objecten) | 0,9 s | 1,6 s |
| Werkpakket met 5.000 objecten | 1,9 s | 2,3 s |
| Telefoon: werkpakketkaart / veldkaart | 1,2 / 0,7 s | 1,9 / 1,1 s |
| Telefoon: werkgeheugen | 86 MB | 131 MB |

Een echte (oudere) telefoon over 4G is trager dan deze testmachine: neem deze cijfers als ondergrens en herhaal de test
op de toestellen van het bedrijf. Belasting van de échte server (veel gebruikers tegelijk) en het terugzetten van een
back-up test je tegen een aparte test-Supabase; zie het testplan.

Elke andere statische webserver (of GitHub Pages) werkt ook. Voor installatie als app en offline gebruik
moet de app via `http://localhost` of `https://` worden geopend.

## Conditiebepaling

| Score | Conditie    | Omschrijving                                              |
|-------|-------------|-----------------------------------------------------------|
| 1     | Uitstekend  | Incidenteel geringe gebreken                              |
| 2     | Goed        | Incidenteel beginnende veroudering                        |
| 3     | Redelijk    | Plaatselijk zichtbare veroudering                         |
| 4     | Matig       | Functievervulling van bouw- en installatiedelen in gevaar |
| 5     | Slecht      | De veroudering is onomkeerbaar                            |
| 6     | Zeer slecht | Technisch rijp voor sloop                                 |

De automatische score combineert **ernst** (gering / serieus / ernstig) en **intensiteit** (begin-, gevorderd,
eindstadium) tot een zwaarte 1–5, en vermenigvuldigt die met de **omvangklasse** (< 2 %, 2–10 %, 10–30 %,
30–70 %, ≥ 70 %). Dit is een *indicatieve* vertaling van de NEN 2767-systematiek; de officiële normtabellen en
gebrekenbibliotheek zijn niet opgenomen. Gebruik voor formele conditiemetingen de handmatige conditie waar nodig.
De logica staat in [`js/nen2767.js`](js/nen2767.js) en is gedekt door tests.

## Opslag en synchronisatie (pc ↔ telefoon)

De app werkt *offline-first*: alle gegevens (incl. foto's) staan lokaal in de browser (IndexedDB), zodat je in het
veld zonder bereik kunt inspecteren. Ben je ingelogd, dan worden wijzigingen automatisch gesynchroniseerd met
[Supabase](https://supabase.com), en zie je op pc en telefoon dezelfde objecten, inspecties en foto's.

- Wijzigingen gaan in een wachtrij en worden verstuurd zodra er verbinding is (indicator rechtsboven).
- Nieuwe gegevens van andere apparaten worden opgehaald bij het openen van de app, elke minuut en na elke wijziging.
- **Alleen je eigen projecten op het apparaat** (Instellingen → Account → *Projecten op dit apparaat*): een apparaat haalt alleen de
  gegevens op van projecten waar je lid van bent, die je zelf hebt aangemaakt of die je hier opent. De projectenlijst zelf komt altijd
  binnen; een ander project open je gewoon via de projectkeuze en het wordt dan direct opgehaald. Per project aan/uit te zetten;
  beheerders kunnen kiezen voor *Alle projecten* (bijv. op de pc voor overzichten). Bij de eerste start na de update blijven het actieve
  project en projecten met nog niet verstuurde wijzigingen er in elk geval op. Eigen wijzigingen worden altijd verstuurd; een project
  uitzetten verwijdert niets. Wordt een project weer aangezet, dan wordt wat tussendoor is gewijzigd eenmalig ingehaald.
- **Alleen het eigen project lezen**: de lokale opslag heeft een index op project. Een pagina leest alleen de gegevens van het project
  waarin je werkt, niet alles van alle projecten; bij het starten en na een synchronisatie wordt alleen geteld (geen foto's meer
  ingelezen). Gemeten op een telefoon met 20 projecten, 40.000 objecten en 300 foto's: starten van 4,3 naar 0,3 s, objectenlijst
  van 5,2 naar 0,8 s. Bij de eerste start na de update wordt de opslag eenmalig bijgewerkt; er gaat niets verloren.
- **Lichte toegangscontrole** (update [`012_snellere_toegang.sql`](supabase/012_snellere_toegang.sql)): wie wat mag blijft precies gelijk,
  maar "ben ik beheerder?" wordt één keer per opdracht bepaald in plaats van per rij. Getest op een kopie van de inrichting met
  20.000 objecten: rechten in 70 controles identiek; een pagina objecten voor een beheerder van 784 ms naar 3 ms.
- **Server overbelast?** Bij een time-out, serverfout of *statement timeout* stopt de app direct (geen nieuwe pogingen per regel)
  en wacht steeds langer: 30 s, 1, 2, 5 en 10 minuten. *Nu synchroniseren* werkt altijd direct. Hoogstens 3 tabellen tegelijk,
  bladeren op sleutel in plaats van een oplopende offset, en de voortgang wordt per pagina bewaard.
- **Snelle synchronisatie** (update [`011_snelle_sync.sql`](supabase/011_snelle_sync.sql)): de app vraagt elke 5 seconden
  met één klein verzoek of er op de server iets is gewijzigd en haalt alleen dan op. Een wijziging op de pc (bijv. een
  werkpakket) staat dan binnen enkele seconden op de telefoon in plaats van binnen een minuut. Zonder het script blijft
  het bij eens per minuut. Alle tabellen worden tegelijk opgevraagd, zodat ook een volledige synchronisatie sneller is.
- **Eén synchronisatie, niet twee achter elkaar**: tijdens elke synchronisatie onthoudt de app de stand van de server
  (na het versturen, dus inclusief de eigen wijzigingen). De snelle controle start daarna alleen weer een synchronisatie
  als er sindsdien echt iets op de server is gewijzigd. En start het opslaan zelf een synchronisatie, dan vervalt de
  synchronisatie die voor die wijziging al gepland stond. Getest in `tests/e2e/uitval.e2e.test.mjs` (test 11).
- Bij gelijktijdige wijzigingen aan hetzelfde object of dezelfde inspectie wint de laatst opgeslagen versie.
- **Ingelogd blijven**: de inlogsleutel wordt ongeveer elk uur vernieuwd. Dat gebeurt één keer tegelijk, ook met meerdere tabbladen open,
  zodat je niet onverwacht wordt uitgelogd als de app na een tijd weer opent.
- **Nooit eindeloos 'Synchroniseren…'**: elk verzoek aan de server heeft een tijdslimiet (30 s, foto's 120 s). Reageert de server niet,
  dan staat er een duidelijke melding en probeert de app het vanzelf opnieuw. Tijdens het versturen zie je de voortgang
  (*Versturen: 13 van 28*); foto's van anderen worden daarna op de achtergrond opgehaald (*Foto's ophalen: 2 van 10*) en houden de rest niet op.
- **Verbinding testen** (Instellingen → Account, ook op de telefoon onder Ik → Account): controleert stap voor stap het inloggen,
  of je in *teamleden* staat, je rol, elke tabel op de server (ontbreekt er een, dan staat erbij welk SQL-script nog moet), de snelle
  synchronisatie (011) en verstuurt per soort één wachtende wijziging, met de exacte reden als de server die weigert.
  Alle controles lopen tegelijk en wachten elk hoogstens 10 seconden; de uitkomsten verschijnen zodra ze binnen zijn, met de tijd
  die de server nodig had. Met **Resultaat kopiëren** stuur je de uitkomst eenvoudig door.
- **Synchroniseren terwijl de app dicht is** kan een website niet betrouwbaar (iPhone helemaal niet, Android beperkt). De app synchroniseert
  daarom direct bij het openen, bij terugkeer naar de app, zodra er weer verbinding is, elke 5 seconden een korte controle en elke minuut volledig.
- Zonder inloggen werkt de app gewoon lokaal; wat je dan invoert wordt verstuurd zodra je inlogt.

### Eenmalig instellen

1. **Database inrichten** – open in Supabase de *SQL Editor*, plak de inhoud van
   [`supabase/schema.sql`](supabase/schema.sql), vervang onderaan `jouw@email.nl` door je eigen e-mailadres en klik *Run*.
   Haal in stap 5 van het script de `--` weg voor de `insert`-regel en vul je eigen adres in.
   Voer daarna in volgorde [`002_werkzaamheden.sql`](supabase/002_werkzaamheden.sql) en
   [`003_projecten_gis_taken.sql`](supabase/003_projecten_gis_taken.sql), [`004_werkpakketten.sql`](supabase/004_werkpakketten.sql) en
   [`005_vrijgaven.sql`](supabase/005_vrijgaven.sql) en [`006_accountstatus.sql`](supabase/006_accountstatus.sql)
   uit (alle scripts zijn veilig opnieuw uit te voeren).
   Alleen e-mailadressen in de tabel `teamleden` hebben toegang tot de gegevens; collega's voeg je later toe met
   `insert into public.teamleden (email) values ('collega@bedrijf.nl');`.
2. **Sleutel invullen** – zet de *Project URL* en de *publishable/anon key* (Supabase → *Project Settings → API*) in
   [`js/config.js`](js/config.js). Gebruik **nooit** de `service_role`/secret key. (Of vul ze per apparaat in onder
   *Instellingen* in de app.)
3. **Online zetten** – kies in GitHub *Settings → Pages → Source: GitHub Actions*. De workflow
   [`.github/workflows/pages.yml`](.github/workflows/pages.yml) publiceert de app bij elke push naar `main`
   op `https://<gebruiker>.github.io/inspectie-app/`.
4. **Inloggen** – maak je eigen account aan in Supabase (*Authentication → Users → Add user*) en log in op de
   pc. Doe hetzelfde op je telefoon en zet de app op het beginscherm.
5. **Aanbevolen** – zet daarna in Supabase onder *Authentication → Sign In / Providers* de optie
   *Allow new users to sign up* uit, en maak accounts voor collega's aan via *Authentication → Users → Invite*.

Maak daarnaast af en toe een back-up via **Instellingen → Back-up downloaden**.


**Geweigerde wijzigingen blokkeren niets meer.** Weigert de server een wijziging van een apparaat (bijvoorbeeld projectinstellingen die door iemand zonder beheerdersrechten zijn aangepast), dan haalt dat apparaat toch alle wijzigingen van anderen op. De status toont dan *Synchronisatiefout* met uitleg welke wijziging is geweigerd en waarom; op de telefoon staat *x wijziging geweigerd door de server; de rest is bijgewerkt*. Onder *Instellingen → Account* (pc) of *Account* (telefoon) staat de knop **Geweigerde wijzigingen terugdraaien**: die zet de versie van de server terug. Nieuw werk dat nog niet op de server staat, blijft bewaard en wachten. Komt er een nieuwere versie van de server binnen, dan vervangt die de geweigerde wijziging vanzelf.

## Iconen

De app gebruikt lijn-iconen uit [Lucide](https://lucide.dev) (ISC-licentie) in plaats van emoji, voor een zakelijke,
rustige uitstraling die op elk toestel hetzelfde oogt. De iconen staan in `js/iconen.js` (gebruik: `${I.pakket}` of
`ico('pakket')`); ze nemen de tekstkleur over en schalen mee met de lettergrootte.

## Structuur

```
index.html            app-shell en navigatie
css/styles.css        opmaak (licht/donker, mobiel, print)
js/app.js             router en alle schermen
js/db.js              IndexedDB-opslag, wachtrij, export/import
js/sync.js            inloggen en synchronisatie met Supabase
js/gis.js             GIS inlezen (GeoJSON, Shapefile, GeoPackage), RD→WGS84, geometrie
js/taken.js           taken samenstellen en sorteren op urgentie en locatie
js/velden.js          eigen formuliervelden: zichtbaarheid, controle en weergave
js/eisen.js           eisbibliotheek: inlezen, vergelijken, eisvragen en verificatie per eis (ook per periode)
js/eisdossier.js      verificatiedossier als Excel (samenvatting, eisen, bewijs, afwijkingen)
js/storingenexcel.js  export van het storingenregister naar Excel
js/geominwinning.js  inwinning van punten, lijnen en vlakken: lengte, oppervlakte, WKT, GeoJSON
js/rondestats.js     kerncijfers van een ronde (schema, tempo, prognose, uren, uitvoerders) en de objectenlijst
js/formulierimport.js formulieren kopiëren, vragen overnemen, inlezen uit en exporteren naar Excel
js/msproject.js      planning naar Microsoft Project (MSPDI-XML) en een Excel-tabel voor de importwizard
js/ingewonnen.js     ingewonnen vormen, locaties en GPS van bevindingen uit de formulieren verzamelen (kaartlaag)
js/voortgangsoverzicht.js  voortgangsoverzicht voor overleg: achterstallig, lopend en binnenkort (afdruk en Excel)
js/storingen.js       storingenregister: meldingen + registraties → zaken met status
js/inzet.js           bestede uren bij storingen (regels, totalen, controle)
js/kaartopmaak.js     opmaak van te doen / gedaan / overgeslagen op de kaarten (standaard ← project ← apparaat)
js/pakketten.js       werkpakketten en rondes: voortgang, toewijzing en objectfilters
js/pakketexcel.js     Excel-sjabloon (keuzelijsten, controles, beveiliging) en import met controle
js/resultatenexcel.js inspectieresultaten naar Excel (resultaten, gebreken, maatregelen, foto's)
js/stowa.js           STOWA-systematiek waterkeringen: zones, 61 inspectiewijzers, keuzelijsten, urgentie
js/planning.js        planningsbord: dagen, weken, balkposities en verslepen (pure functies)
js/digigids.js        Digigids: 100 schadebeelden (6 categorieën) met klassen, criteria en voorbeeldfoto's
js/gisimport.js       GIS inladen: splitsen per geometrie, instellingen raden, controles, bestaande laag bijwerken
js/bvc.js             boomveiligheidscontrole volgens protocol RWS, SUF-BVC, RD-coördinaten
js/ecologie.js        flora- en fauna-vrijgave (veldcheck) volgens Gedragscode Soortenbescherming RWS
vendor/               shpjs, sql.js, Leaflet en ExcelJS, lokaal meegeleverd zodat import en kaart ook offline werken
js/config.js          Supabase-URL en publishable key
js/nen2767.js         conditieberekening en planning (pure functies)
js/catalogus.js       keuzelijsten: objecttypen, bouwdelen, gebreken
js/demo.js            voorbeelddata
sw.js                 service worker (offline)
supabase/diagnose.sql alleen-lezen controle bij een trage of vastgelopen database
server.js             minimale statische server
tests/                unittests (node --test)
supabase/schema.sql   database, beveiliging (RLS) en foto-opslag voor Supabase
.github/workflows/    automatisch publiceren op GitHub Pages
```

**Versie bij een update**: verhoog het versienummer in `sw.js` (`inspectie-app-vNN`) en alle `?v=NN` in `index.html` (app.js, de
opmaak en de *import map*). De import map laat élke module met hetzelfde versienummer laden, zodat de browser nooit een oude module naast
een nieuwe `app.js` gebruikt. Een nieuwe module voeg je toe aan de import map én aan de lijst in `sw.js`.

**Snel starten (service worker)**: bestanden met het versienummer van de geïnstalleerde versie komen direct van het toestel, zonder op het
netwerk te wachten. De startpagina komt eerst van de server (zo zie je een update meteen), maar de app wacht daar hoogstens 3 seconden op.
Na een update haalt de app alle bestanden van de nieuwe versie vers op en ruimt de oude cache op. Gemeten met 300 ms vertraging per bestand:
herhaald starten van 2,5 s (37 bestanden van de server) naar 0,4 s (2 bestanden); zonder internet van 2,5 naar 0,4 s.

## Terugkerende schouw: gebrekenhistorie en rondes als reeks inplannen

Voor contracten met een vaste schouw (bijvoorbeeld elke 2 maanden) bouwt het werkpakket per object een overzicht van gebreken op.

**Aanzetten:** werkpakket → Bewerken → **Gebrekenhistorie bijhouden (terugkerende schouw)**. De optie staat standaard uit.

**In het inspectieformulier** staat dan het blok **Bekende gebreken uit eerdere rondes**. Daarin staan de openstaande gebreken van dit object uit afgeronde, niet-afgekeurde inspecties van eerdere rondes. Per gebrek kies je:

- **Nog aanwezig**: het gebrek komt terug in deze inspectie, met dezelfde gegevens en hetzelfde reeksnummer (`reeks`), maar zonder foto's. Je legt het oordeel of de ernst van nu vast. Het label *Bekend sinds R1 (datum)* blijft erbij staan.
- **Hersteld** of **Niet meer van toepassing**: het gebrek wordt bij deze inspectie afgemeld (`afgemeld`) en komt niet meer terug in de volgende ronde.

Een teller laat zien hoeveel gebreken al zijn nagelopen. Dit geldt voor NEN 2767 en voor oordeel-inspecties. Checklist, BVC en STOWA hebben hun eigen opbouw en doen niet mee.

**Gebrekenhistorie** (knop op de werkpakketpagina) toont per object en per gebrek:

- de status;
- eerst en laatst gezien (ronde en datum);
- hoe vaak het gebrek is gezien;
- het verloop van de ernst of het oordeel, bijvoorbeeld `oordeel 2 → oordeel 3`.

Je kunt filteren op status en zoeken. Met **Exporteren (CSV)** krijg je één regel per gebrek.

**Koppelschema:** een gebrek dat in een volgende ronde *nog aanwezig* is, maakt geen tweede werkpunt aan. Het werkpunt van de eerste melding blijft gelden (werkpunten bewaren `bron.reeks`).

**Reeks inplannen:** de knop staat op drie plekken. Op de **werkpakketpagina** en in de **planning** (in *Bewerken*, knop *Reeks* bij het pakket) worden de rondes direct opgeslagen. In het **werkpakketformulier** (bij *Rondes / taken*) worden ze toegevoegd en bewaar je ze met *Opslaan*. Je vult in:

- de startdatum;
- de tussenpoos (*elke N maanden of weken*; bij een schouw standaard 2 maanden);
- de duur per ronde;
- het aantal rondes of een einddatum.

Alle rondes worden in één keer aangemaakt, met dezelfde soort als de laatste ronde. Bij maanden blijft de dag van de maand gelijk; bestaat die dag niet, dan wordt het de laatste dag van de maand. Is de laatste ronde nog niet ingepland, dan begint de reeks met die ronde. Een voorbeeld onder het venster laat de datums vooraf zien. Daarna kun je de datums in de planning nog verschuiven. Namen lopen door (*Schouw 3* → *Schouw 4*); een jaartal aan het eind telt niet als volgnummer (*Onderhoud 2026* → *Onderhoud 2026 – ronde 2*).

**Planningswijze wisselen:**
- **Van *Op afroep* naar *Vooraf gepland*:** het formulier begint met één ronde in de soort van de afroepen. Die kun je direct aanvullen met *＋ Ronde* of *Reeks inplannen*.
- **Van *Vooraf gepland* naar *Op afroep*:** de app vraagt eerst om bevestiging, omdat de geplande rondes dan vervallen. Registraties blijven bewaard.

Code: `js/gebrekhistorie.js` (historie, voortzetten, afmelden, export, `reeksInplannen`) met tests in `tests/gebrekhistorie.test.js` en `tests/e2e/gebrekhistorie.e2e.test.mjs`.

## Instellingen opnieuw ingedeeld: vijf tabbladen

Instellingen had twaalf tabbladen. Die zijn gebundeld tot vijf. Elk gebundeld tabblad heeft een eigen menu eronder (`subnav`, zie `SUBMENUS` in `js/app.js`).

| Tabblad | Menu eronder | Was |
|---|---|---|
| **Project** (`#/project`) | Overzicht · Functies · Team en rollen | Functies, Personen |
| **Formulieren** (`#/formulieren`) | Overzicht · Standaardvragen · Werkformulieren · Inspectietypen · Bibliotheek (organisatie) | Standaardvragen, Werkformulieren, Inspectietypen, Bibliotheek |
| **Objecten & GIS** (`#/kaart`) | Kaart & lagen · Decompositie | Kaart & GIS, Decompositie |
| **Contract** (`#/rapporten`) | Rapportsjablonen · Eisen | Rapporten, Eisen |
| **Koppelingen** (`#/api`) | – | API |

Toelichting:

- **Project:** het overzicht toont drie blokken: *Gegevens en werkwijze*, *Functies* en *Team en rollen*, elk met een knop *Wijzigen*. Bij Gegevens en werkwijze opent *Wijzigen* de projectwizard direct op de juiste stap (`#/projecten/<id>/bewerken?stap=algemeen|functies|team|werkwijze`). Zolang het stappenplan niet af is, staat er bovenaan een balk met de voortgang.
- **Formulieren:** het overzicht heeft twee kolommen: **Werkzaamheden** en **Inspecties en schouw**. Een schouw is een inspectietype met het label *Schouw*. Per kolom zie je het aantal standaardvragen (bij inspecties uitgesplitst in *bij beide*, *alleen inspecties* en *alleen schouw*) en daaronder elke werksoort of elk inspectietype met het aantal eigen vragen. Een update uit de bibliotheek wordt erbij gemeld. Met *＋ Nieuwe schouw* of *＋ Nieuwe inspectie* maak je direct een type van die soort.
- **Standaardvragen:** twee tabbladen, *Werkzaamheden* en *Inspecties en schouw*. Per inspectievraag kies je *Standaardvraag bij*: inspecties en schouw, alleen inspecties of alleen schouw.
- **Tabbalken** tonen geen schuifbalk meer. Op een smal scherm veeg je ze opzij.
- **Bibliotheek:** blijft de verzameling van de organisatie, die je in elk project als kopie gebruikt. De inrichting per project gebeurt bij Inspectietypen.
- **Functies die uit staan:** Decompositie en Eisen verdwijnen dan vanzelf uit het menu.
- **Account en apparaat** (`#/instellingen`, eerder *Algemeen*): geen tabblad meer. Je opent het via het synchronisatielabel rechtsboven. *Instellingen* in het hoofdmenu opent voor beheerders het project, voor anderen *Account en apparaat*.
- **Oude adressen** zoals `#/standaardvragen`, `#/inspectietypen`, `#/functies` en `#/personen` blijven werken. Ze openen het juiste tabblad met het juiste menu-onderdeel.
