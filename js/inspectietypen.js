// Inspectietypen: per inspectie een methodiek (NEN 2767, oordeel met eigen schaal, of checklist), per project in te
// stellen en via de formulierenbibliotheek van het bedrijf naar andere projecten te kopiëren. Puur en testbaar.

export const METHODIEKEN = {
  nen: {
    label: 'NEN 2767', kort: 'NEN 2767',
    uitleg: 'Gebreken met ernst, intensiteit en omvang; conditiescore 1–6. Met een decompositie per bouwdeel.',
  },
  oordeel: {
    label: 'Oordeel met eigen schaal', kort: 'Oordeel',
    uitleg: 'Per bevinding een onderdeel, gebrek en oordeel uit je eigen schaal (bijv. goed / matig / slecht). Eenvoudig en snel.',
  },
  checklist: {
    label: 'Checklist', kort: 'Checklist',
    uitleg: 'Vaste controlepunten: in orde, niet in orde of n.v.t. Bij "niet in orde" een foto, toelichting en eventueel een maatregel.',
  },
};

/** Kleuren die in de schaal kunnen worden gekozen (van goed naar slecht). */
export const KLEUREN = [
  ['#1a7f37', 'Groen'], ['#6aa84f', 'Lichtgroen'], ['#d99a00', 'Geel'], ['#e8710a', 'Oranje'], ['#d1452f', 'Rood'], ['#8b1a10', 'Donkerrood'], ['#5b6875', 'Grijs'],
];
export const STANDAARD_SCHAAL = [
  { waarde: 1, label: 'Goed', kleur: '#1a7f37' },
  { waarde: 2, label: 'Matig', kleur: '#d99a00' },
  { waarde: 3, label: 'Slecht', kleur: '#d1452f' },
];
export const CHECK = { ok: 'In orde', nok: 'Niet in orde', nvt: 'N.v.t.' };

// Standaardmethodiek voor de vaste inspectiesoorten (per project aan te passen).
const STANDAARD_METHODIEK = {
  'Conditiemeting NEN 2767': 'nen', 'Nadere / specialistische inspectie': 'nen', 'Duikinspectie': 'nen',
};

const slug = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const schoon = (lijst) => [...new Set((lijst ?? []).map((x) => String(x ?? '').trim()).filter(Boolean))];

/** Standaardtypen uit de vaste soorten (zonder de protocollen BVC en STOWA). */
export function standaardTypen(soorten, protocollen = []) {
  return soorten.filter((s) => !protocollen.includes(s)).map((naam) => ({
    id: `std-${slug(naam)}`, naam, standaard: true, methodiek: STANDAARD_METHODIEK[naam] ?? 'oordeel',
    omschrijving: '', schaal: STANDAARD_SCHAAL.map((x) => ({ ...x })), onderdelen: [], gebreken: [], punten: [], oordeelRegel: 'slechtste',
  }));
}

/**
 * De inspectietypen van een project: standaardtypen (eventueel aangepast of verborgen) plus eigen typen.
 * @returns {object[]} zichtbare typen, standaard eerst in vaste volgorde, daarna eigen typen op naam
 */
export function typenVan(project, soorten, protocollen = [], { ookVerborgen = false } = {}) {
  const eigen = project?.inspectietypen ?? [];
  const perNaam = new Map(eigen.map((t) => [t.naam, t]));
  const perId = new Map(eigen.map((t) => [t.id, t]));
  const std = standaardTypen(soorten, protocollen).map((s) => {
    const a = perId.get(s.id) ?? perNaam.get(s.naam);
    return a ? { ...s, ...a, id: s.id, standaard: true } : s;
  });
  const stdIds = new Set(std.map((s) => s.id));
  const stdNamen = new Set(std.map((s) => s.naam));
  const rest = eigen.filter((t) => !stdIds.has(t.id) && !stdNamen.has(t.naam))
    .sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  return [...std, ...rest].filter((t) => ookVerborgen || !t.verborgen);
}

export const typeVoor = (typen, soort) => (typen ?? []).find((t) => t.naam === soort) ?? null;

/** Methodiek van een opgeslagen inspectie; oude inspecties zonder type zijn NEN 2767. */
export function methodiekVan(i) {
  if (i?.bvc) return 'bvc';
  if (i?.stowa) return 'stowa';
  return i?.type?.methodiek ?? 'nen';
}

/** Vraagt het formulier per bevinding naar een onderdeel en een gebrek? Standaard wel; per formulier uit te zetten. */
export const vragenVan = (t) => ({ onderdeelAan: t?.onderdeelAan !== false, gebrekAan: t?.gebrekAan !== false });
/**
 * Is een inspectietype een inspectie of een schouw? (Bepaalt welke standaardvragen van het project erin staan.)
 * Zelf in te stellen per type; anders: "schouw" in de naam = schouw.
 */
export const GROEPEN = { inspectie: 'Inspectie', schouw: 'Schouw' };
export const groepVan = (t) => (GROEPEN[t?.groep] ? t.groep : /schouw/i.test(String(t?.naam ?? '')) ? 'schouw' : 'inspectie');

export const vraagtOnderdeel = (t) => t?.onderdeelAan !== false;
export const vraagtGebrek = (t) => t?.gebrekAan !== false;

/** Momentopname van het type die bij de inspectie wordt bewaard. */
export function momentopname(t) {
  if (!t) return null;
  const { id, naam, methodiek, schaal, onderdelen, gebreken, punten, oordeelRegel, overzichtsfotos, bron } = t;
  return { id, naam, methodiek, groep: groepVan(t), schaal, onderdelen, gebreken, punten, oordeelRegel, overzichtsfotos: Boolean(overzichtsfotos), ...vragenVan(t),
    ...(t.nen ? { nen: nenVan(t) } : {}), versie: bron?.versie ?? null };
}

const schaalVan = (i) => (i?.type?.schaal?.length ? i.type.schaal : STANDAARD_SCHAAL);
export const niveau = (schaal, waarde) => (schaal ?? STANDAARD_SCHAAL).find((x) => Number(x.waarde) === Number(waarde)) ?? null;

/**
 * Oordeel van een inspectie met methodiek 'oordeel' of 'checklist'.
 * @returns {{ waarde: number|null, label: string, kleur: string, tekst: string } | null}
 */
export function oordeelVan(i) {
  const m = methodiekVan(i);
  if (m === 'oordeel') {
    const schaal = schaalVan(i);
    let w;
    if (i.type?.oordeelRegel === 'handmatig') w = Number(i.oordeelHandmatig) || null;
    else {
      const ws = (i.gebreken ?? []).map((g) => Number(g.oordeel)).filter((x) => x > 0);
      w = ws.length ? Math.max(...ws) : Number(schaal[0]?.waarde ?? 1);
    }
    const n = w ? niveau(schaal, w) : null;
    return n ? { waarde: n.waarde, label: n.label, kleur: n.kleur, tekst: '' } : { waarde: null, label: 'Geen oordeel', kleur: '#8a96a3', tekst: '' };
  }
  if (m === 'checklist') {
    const c = checklistTelling(i);
    if (!c.totaal) return { waarde: null, label: 'Geen punten', kleur: '#8a96a3', tekst: '' };
    const label = c.nok ? `${c.nok} niet in orde` : 'Alles in orde';
    const kleur = c.nok ? (c.nok >= Math.max(2, Math.ceil(c.beoordeeld / 3)) ? '#d1452f' : '#e8710a') : '#1a7f37';
    return { waarde: c.nok, label, kleur, tekst: `${c.ok} in orde, ${c.nok} niet in orde${c.nvt ? `, ${c.nvt} n.v.t.` : ''}${c.open ? `, ${c.open} open` : ''}` };
  }
  return null;
}

export function checklistTelling(i) {
  const t = { totaal: 0, ok: 0, nok: 0, nvt: 0, open: 0, beoordeeld: 0 };
  for (const p of i?.checklist ?? []) {
    t.totaal += 1;
    if (p.status === 'ok') t.ok += 1; else if (p.status === 'nok') t.nok += 1; else if (p.status === 'nvt') t.nvt += 1; else t.open += 1;
  }
  t.beoordeeld = t.ok + t.nok;
  return t;
}

/** Oordeel van één bevinding (methodiek 'oordeel'). */
export function bevindingOordeel(i, g) {
  if (methodiekVan(i) === 'checklist') return { label: CHECK.nok, kleur: '#e8710a' };
  const n = niveau(schaalVan(i), g?.oordeel);
  return n ? { label: n.label, kleur: n.kleur } : { label: 'Geen oordeel', kleur: '#8a96a3' };
}

/** Maakt een type netjes en geldig; geeft { type, fouten }. */
export function controleer(t, { andereNamen = [] } = {}) {
  const fouten = [];
  const naam = String(t?.naam ?? '').trim();
  if (!naam) fouten.push('Geef het inspectietype een naam.');
  if (naam && andereNamen.some((x) => x.toLowerCase() === naam.toLowerCase())) fouten.push(`Er bestaat al een inspectietype "${naam}".`);
  const methodiek = METHODIEKEN[t?.methodiek] ? t.methodiek : 'oordeel';
  const schaal = (t?.schaal ?? []).map((x) => ({ label: String(x.label ?? '').trim(), kleur: KLEUREN.some(([k]) => k === x.kleur) ? x.kleur : '#5b6875' }))
    .filter((x) => x.label).map((x, n) => ({ waarde: n + 1, ...x }));
  if (methodiek === 'oordeel') {
    if (schaal.length < 2) fouten.push('Een schaal heeft minstens 2 niveaus.');
    if (schaal.length > 6) fouten.push('Een schaal heeft hoogstens 6 niveaus.');
    if (new Set(schaal.map((x) => x.label.toLowerCase())).size !== schaal.length) fouten.push('Elk niveau in de schaal heeft een eigen naam.');
  }
  const punten = schoon(t?.punten);
  if (methodiek === 'checklist' && !punten.length) fouten.push('Voeg minstens één controlepunt toe.');
  return {
    fouten,
    type: {
      ...t, naam, methodiek, groep: groepVan({ ...t, naam }), omschrijving: String(t?.omschrijving ?? '').trim(),
      schaal: schaal.length ? schaal : STANDAARD_SCHAAL.map((x) => ({ ...x })),
      onderdelen: schoon(t?.onderdelen), gebreken: schoon(t?.gebreken), punten,
      oordeelRegel: t?.oordeelRegel === 'handmatig' ? 'handmatig' : 'slechtste',
      // Overzichtsfoto's van de hele inspectie: standaard niet gevraagd, per type aan te zetten.
      overzichtsfotos: Boolean(t?.overzichtsfotos),
      // Onderdeel en gebrek per bevinding: standaard gevraagd, per formulier uit te zetten.
      ...vragenVan(t),
      ...(methodiek === 'nen' || t?.nen ? { nen: nenVan(t) } : {}),
    },
  };
}

/** Extra formuliervelden die (alleen) bij dit inspectietype horen. */
export function veldenVanType(velden, naam) {
  return (velden ?? []).filter((d) => d.formulier === 'inspectie' && (d.alleenBij ?? []).includes(naam));
}

/**
 * Zet een type (uit de bibliotheek of een ander project) in een project. Bestaat de naam al, dan wordt dat type
 * vervangen (zelfde id, zodat werkpakketten blijven kloppen). Velden die bij het type horen gaan mee.
 * @returns {{ inspectietypen: object[], velden: object[], type: object, vervangen: boolean }}
 */
export function zetInProject(project, type, { velden = [], bron = null, nieuwId }) {
  const lijst = [...(project?.inspectietypen ?? [])];
  const std = String(type.id ?? '').startsWith('std-') ? type.id : null;
  const i = lijst.findIndex((t) => t.naam.toLowerCase() === type.naam.toLowerCase() || (std && t.id === std));
  const { standaard, verborgen, ...rest } = type;
  const id = i >= 0 ? lijst[i].id : (std ?? nieuwId());
  const nieuw = { ...rest, id, bron: bron ?? rest.bron ?? null, verborgen: false };
  if (nieuw.bron) nieuw.bron = { ...nieuw.bron, aangepast: false };
  if (i >= 0) lijst[i] = nieuw; else lijst.push(nieuw);
  // Velden: bestaande velden bij dit type vervangen door die uit de bron.
  const anders = (project?.velden ?? []).filter((d) => !(d.formulier === 'inspectie' && (d.alleenBij ?? []).length === 1 && d.alleenBij[0] === type.naam));
  // Nieuwe ids; voorwaarden ("alleen tonen als …") wijzen naar de nieuwe ids van hetzelfde type.
  const nieuweIds = new Map(velden.map((d) => [d.id, nieuwId()]));
  const erbij = velden.map((d) => ({
    ...d, id: nieuweIds.get(d.id), formulier: 'inspectie', alleenBij: [type.naam],
    toonAls: d.toonAls?.veld && nieuweIds.has(d.toonAls.veld) ? { ...d.toonAls, veld: nieuweIds.get(d.toonAls.veld) } : null,
  }));
  return { inspectietypen: lijst, velden: [...anders, ...erbij], type: nieuw, vervangen: i >= 0 };
}

/** Velden voor de bibliotheek: los van het project (geen ids of voorwaarden naar andere velden buiten het type). */
export function veldenVoorBibliotheek(velden, naam) {
  const eigen = veldenVanType(velden, naam);
  const ids = new Set(eigen.map((d) => d.id));
  return eigen.map(({ alleenBij, ...d }) => ({ ...d, toonAls: d.toonAls && ids.has(d.toonAls.veld) ? d.toonAls : null }));
}

/** Staat er een nieuwere versie in de bibliotheek dan in het project? */
export function nieuwereVersie(type, items) {
  const b = type?.bron;
  if (!b?.bibId) return null;
  const item = (items ?? []).find((x) => x.id === b.bibId && !x.verwijderd);
  return item && Number(item.versie) > Number(b.versie) ? item : null;
}

export const VOORBEELDEN = [
  {
    naam: 'Staat verhardingen', methodiek: 'oordeel',
    omschrijving: 'Visuele beoordeling van rijbanen, fietspaden en trottoirs.',
    schaal: [
      { label: 'Goed', kleur: '#1a7f37' }, { label: 'Redelijk', kleur: '#6aa84f' }, { label: 'Matig', kleur: '#d99a00' }, { label: 'Slecht', kleur: '#d1452f' },
    ],
    onderdelen: ['Rijbaan', 'Fietspad', 'Trottoir', 'Parkeervak', 'Inrit', 'Opsluitband / kantstreep'],
    gebreken: ['Rafeling', 'Scheurvorming', 'Spoorvorming', 'Oneffenheden', 'Uitgezakte elementen', 'Wortelopdruk', 'Ontbrekende elementen', 'Plasvorming', 'Gaten / potholes'],
    punten: [], oordeelRegel: 'slechtste',
  },
  {
    naam: 'Bebording', methodiek: 'checklist',
    omschrijving: 'Controle van verkeers- en bewegwijzeringsborden.',
    schaal: [], onderdelen: [], gebreken: [],
    punten: ['Bord aanwezig en juist', 'Goed zichtbaar (geen begroeiing)', 'Reflectie voldoende', 'Bord onbeschadigd', 'Bord schoon', 'Paal recht en stevig', 'Bevestiging in orde'],
    oordeelRegel: 'slechtste',
  },
  {
    naam: 'Eenvoudige schouw', methodiek: 'oordeel',
    omschrijving: 'Snelle visuele schouw met drie niveaus.',
    schaal: STANDAARD_SCHAAL.map(({ label, kleur }) => ({ label, kleur })), onderdelen: [], gebreken: [], punten: [], oordeelRegel: 'slechtste',
  },
];

/** Tekst van een cel uit Excel (ExcelJS) of CSV: ook rich text, formules en hyperlinks. */
export function celTekst(c) {
  if (c == null) return '';
  if (typeof c !== 'object') return String(c).trim();
  if (c instanceof Date) return c.toISOString().slice(0, 10);
  if (Array.isArray(c.richText)) return c.richText.map((x) => x.text ?? '').join('').trim();
  if (c.text != null) return celTekst(c.text);
  if (c.result != null) return celTekst(c.result);
  return '';
}

/**
 * Onderdelen en gebreken uit een simpele tabel met twee kolommen: A = onderdeel, B = gebrek.
 * Een kopregel ("Onderdeel" / "Gebrek") en lege cellen worden overgeslagen; dubbele namen tellen één keer.
 * @param {any[][]} regels
 * @returns {{ onderdelen: string[], gebreken: string[] }}
 */
export function lijstenUitTabel(regels) {
  const rijen = (regels ?? []).map((r) => [celTekst(r?.[0]), celTekst(r?.[1])]);
  const kop = rijen.findIndex(([a, b]) => a || b);
  if (kop >= 0 && /^onderde/i.test(rijen[kop][0]) && (!rijen[kop][1] || /^gebrek/i.test(rijen[kop][1]))) rijen.splice(0, kop + 1);
  else if (kop >= 0 && !rijen[kop][0] && /^gebrek/i.test(rijen[kop][1])) rijen.splice(0, kop + 1);
  return { onderdelen: samenvoegen([], rijen.map((r) => r[0])), gebreken: samenvoegen([], rijen.map((r) => r[1])) };
}

/** Voegt namen toe aan een lijst zonder dubbelen (hoofdletters maken niet uit); lege namen vallen weg. */
export function samenvoegen(lijst, erbij) {
  const uit = [...(lijst ?? [])].map((x) => String(x).trim()).filter(Boolean);
  const gezien = new Set(uit.map((x) => x.toLowerCase()));
  for (const x of erbij ?? []) {
    const n = String(x ?? '').trim();
    if (n && !gezien.has(n.toLowerCase())) { gezien.add(n.toLowerCase()); uit.push(n); }
  }
  return uit;
}

// ---------------------------------------------------------------------------
// NEN 2767: waar komt het bouwdeel per gebrek vandaan, en welke gebreken (met vaste ernst) horen erbij.
// NEN 2767-4 legt per bouwdeel/materiaal vast welke gebreken er zijn en hoe ernstig die zijn (gering, serieus, ernstig).
// Die lijsten zijn van NEN (auteursrecht); de opdrachtgever of het bedrijf leest ze hier in uit Excel of CSV.
// ---------------------------------------------------------------------------
export const BOUWDEEL_BRONNEN = {
  decompositie: { label: 'Decompositie', uitleg: 'De bouwdelen uit de decompositie die bij het object horen (per bouwdeel een conditie). Heeft het object geen decompositie, dan de lijst hieronder.' },
  gis: { label: 'Kolom uit het GIS-bestand', uitleg: 'De waarden uit een kolom van de GIS-objecten (bijv. "bouwdeel" of "type"). Bij een nieuw gebrek staat de waarde van het object al ingevuld.' },
  lijst: { label: 'Gebrekenlijst', uitleg: 'De bouwdelen uit de ingelezen gebrekenlijst hieronder (zonder lijst: een algemene lijst).' },
};

const gelijk = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/** Ernst uit tekst of getal: gering/serieus/ernstig, G/S/E of 1/2/3. Onbekend = ''. */
export function ernstUit(x) {
  const v = String(x ?? '').trim().toLowerCase();
  if (!v) return '';
  if (/^(1|g|gering)/.test(v)) return 'gering';
  if (/^(2|s|serieus)/.test(v)) return 'serieus';
  if (/^(3|e|ernstig)/.test(v)) return 'ernstig';
  return '';
}

function schoneGebrekenlijst(lijst) {
  const gezien = new Set();
  const uit = [];
  for (const x of lijst ?? []) {
    const gebrek = String(x?.gebrek ?? '').trim();
    if (!gebrek) continue;
    const r = { code: String(x?.code ?? '').trim(), bouwdeel: String(x?.bouwdeel ?? '').trim(), gebrek, ernst: ernstUit(x?.ernst) };
    const k = `${r.bouwdeel.toLowerCase()}|${gebrek.toLowerCase()}`;
    if (gezien.has(k)) continue;
    gezien.add(k);
    uit.push(r);
  }
  return uit;
}

/** NEN-instellingen van een type, altijd compleet. */
export function nenVan(t) {
  const n = t?.nen ?? {};
  return {
    bouwdeelBron: BOUWDEEL_BRONNEN[n.bouwdeelBron] ? n.bouwdeelBron : 'decompositie',
    bouwdeelKolom: String(n.bouwdeelKolom ?? '').trim(),
    gebrekenlijst: schoneGebrekenlijst(n.gebrekenlijst),
  };
}

/**
 * Gebrekenlijst uit een tabel (Excel/CSV). Kolommen op kopregel: Code, Bouwdeel (of Element/Onderdeel/Materiaal), Gebrek, Ernst.
 * Zonder herkenbare kopregel: A = bouwdeel, B = gebrek, C = ernst.
 * @param {any[][]} regels
 * @returns {{ code: string, bouwdeel: string, gebrek: string, ernst: string }[]}
 */
export function gebrekenlijstUitTabel(regels) {
  const rijen = (regels ?? []).map((r) => (r ?? []).map(celTekst));
  // Kopregel: minstens twee gevulde cellen, waarvan één de gebrekkolom (een titel als "Gebrekenlijst …" telt niet).
  const kopNr = rijen.findIndex((r) => r.filter(Boolean).length >= 2 && r.some((c) => /gebrek/i.test(c) && !/code|ernst/i.test(c)));
  let kol = { bouwdeel: 0, gebrek: 1, ernst: 2, code: -1 };
  let start = 0;
  if (kopNr >= 0 && kopNr < 10) {
    const kop = rijen[kopNr];
    const zoek = (re, niet = /$^/) => kop.findIndex((c) => re.test(c) && !niet.test(c));
    kol = {
      gebrek: zoek(/gebrek/i, /code|ernst|nummer/i),
      bouwdeel: zoek(/bouwdeel|element|onderdeel|materiaal/i, /code/i),
      ernst: zoek(/ernst/i),
      code: zoek(/code|^nr\.?$|nummer/i),
    };
    start = kopNr + 1;
  }
  const cel = (r, i) => (i >= 0 ? r[i] ?? '' : '');
  return schoneGebrekenlijst(rijen.slice(start).map((r) => ({
    code: cel(r, kol.code), bouwdeel: cel(r, kol.bouwdeel), gebrek: cel(r, kol.gebrek), ernst: cel(r, kol.ernst),
  })));
}

const kenmerkVan = (o, kolom) => {
  if (!o?.kenmerken || !kolom) return '';
  const k = Object.keys(o.kenmerken).find((x) => gelijk(x, kolom));
  const v = k == null ? '' : o.kenmerken[k];
  return v == null ? '' : String(v).trim();
};

/** Kolomnamen van de GIS-kenmerken (voor de keuze van de bouwdeelkolom), op naam gesorteerd. */
export function gisKolommen(objecten) {
  const namen = new Map();
  for (const o of objecten ?? []) for (const k of Object.keys(o?.kenmerken ?? {})) if (!namen.has(k.toLowerCase())) namen.set(k.toLowerCase(), k);
  return [...namen.values()].sort((a, b) => a.localeCompare(b, 'nl'));
}

/**
 * Keuzelijst van bouwdelen voor een gebrek (als er niet per decompositie-bouwdeel wordt gescoord).
 * @param {object} t inspectietype
 * @param {{ object?: object, objecten?: object[], standaard?: string[] }} o
 */
export function nenBouwdelen(t, { object = null, objecten = [], standaard = [] } = {}) {
  const n = nenVan(t);
  if (n.bouwdeelBron === 'gis' && n.bouwdeelKolom) {
    const eigen = kenmerkVan(object, n.bouwdeelKolom);
    const alle = samenvoegen([], (objecten ?? []).map((o) => kenmerkVan(o, n.bouwdeelKolom))).sort((a, b) => a.localeCompare(b, 'nl', { numeric: true }));
    return samenvoegen(eigen ? [eigen] : [], alle);
  }
  const uitLijst = samenvoegen([], n.gebrekenlijst.map((x) => x.bouwdeel));
  if (uitLijst.length) return uitLijst;
  return t?.onderdelen?.length ? [...t.onderdelen] : [...standaard];
}

/** Het bouwdeel dat bij een nieuw gebrek alvast wordt ingevuld (de GIS-waarde van het object), anders ''. */
export function nenStandaardBouwdeel(t, object) {
  const n = nenVan(t);
  return n.bouwdeelBron === 'gis' ? kenmerkVan(object, n.bouwdeelKolom) : '';
}

/**
 * Gebreken om uit te kiezen bij een bouwdeel, met de ernst uit de gebrekenlijst ('' = zelf kiezen).
 * Eerst de gebreken van dat bouwdeel, dan de algemene (zonder bouwdeel). Geen treffer: de hele lijst.
 * @returns {{ gebrek: string, ernst: string, code: string }[]}
 */
export function nenGebreken(t, bouwdeel, standaard = []) {
  const lijst = nenVan(t).gebrekenlijst;
  if (!lijst.length) return (t?.gebreken?.length ? t.gebreken : standaard).map((gebrek) => ({ gebrek, ernst: '', code: '' }));
  const eigen = bouwdeel ? lijst.filter((x) => x.bouwdeel && gelijk(x.bouwdeel, bouwdeel)) : [];
  const algemeen = lijst.filter((x) => !x.bouwdeel);
  const keuze = eigen.length ? [...eigen, ...algemeen] : lijst;
  const gezien = new Set();
  return keuze.filter((x) => (gezien.has(x.gebrek.toLowerCase()) ? false : gezien.add(x.gebrek.toLowerCase()))).map(({ gebrek, ernst, code }) => ({ gebrek, ernst, code }));
}

/** Ernst die de gebrekenlijst voorschrijft voor dit gebrek (bij dit bouwdeel), anders ''. */
export function nenErnst(t, bouwdeel, gebrek) {
  return nenGebreken(t, bouwdeel).find((x) => gelijk(x.gebrek, gebrek))?.ernst ?? '';
}
