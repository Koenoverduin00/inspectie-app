// Register areaalverschillen: verschillen tussen de werkelijkheid buiten en de areaalgegevens (GIS-objecten en de
// decompositie). De opdrachtgever wil dat de opdrachtnemer die bijhoudt, met een toelichting voorlegt (bijv. jaarlijks
// via een importsheet) en na akkoord verwerkt. Deze module bevat alleen de logica (geen DOM), getest in tests/areaal.test.js.
//
// Eén record per gemeld verschil (store 'areaalverschillen'):
// { id, projectId, nummer: 'AV-0001', soort, oorzaak, omschrijving,
//   objectId?, objectCode?, objectNaam?, laagId?,                 ← GIS-object (vastgelegd op het moment van melden)
//   knoopId?, knoopCode?, knoopNaam?, knoopNiveau?, knoopPad?,      ← onderdeel van de decompositie
//   veld?, veldLabel?, huidig?, voorgesteld?,                      ← bij soort 'gegevens'
//   lat?, lng?, nauwkeurigheid?, fotos: [fotoId],
//   gemeld, gemeldDoor, gemeldNaam, status, historie: [{ status, op, door, naam, toelichting }],
//   voorgelegd?: { op, kenmerk }, besluit?: { op, door, naam, toelichting }, verwerkt?: { op, door, naam, hoe },
//   gewijzigd }

export const SOORTEN = {
  ontbreekt: { label: 'Niet aanwezig in het veld', kort: 'Niet aanwezig', uitleg: 'Staat in de areaalgegevens, maar is buiten niet (meer) aanwezig.' },
  nieuw: { label: 'Ontbreekt in de areaalgegevens', kort: 'Ontbreekt in gegevens', uitleg: 'Is buiten aanwezig, maar staat niet in GIS of decompositie (nieuw object, element of bouwdeel).' },
  gegevens: { label: 'Gegevens wijken af', kort: 'Gegevens', uitleg: 'Een kenmerk klopt niet, bijv. type, materiaal, naam, code of hoeveelheid.' },
  ligging: { label: 'Ligging of vorm wijkt af', kort: 'Ligging', uitleg: 'De plek of de vorm op de kaart klopt niet met de werkelijkheid.' },
  indeling: { label: 'Indeling decompositie klopt niet', kort: 'Indeling', uitleg: 'Hangt in de decompositie onder het verkeerde onderdeel of op het verkeerde niveau.' },
};

export const OORZAKEN = {
  bestaand: 'Bestaande situatie (niet door onze werkzaamheden)',
  werkzaamheden: 'Ontstaan door uitgevoerde werkzaamheden (bijv. vervanging)',
};

export const STATUSSEN = {
  gemeld: { label: 'Gemeld', kleur: 'av-gemeld' },
  voorgelegd: { label: 'Voorgelegd aan opdrachtgever', kleur: 'ingediend' },
  akkoord: { label: 'Akkoord – nog verwerken', kleur: 'binnenkort' },
  afgewezen: { label: 'Afgewezen', kleur: '' },
  verwerkt: { label: 'Verwerkt', kleur: 'afgerond' },
};

/** Welke statusovergangen mogen. */
export const OVERGANGEN = {
  gemeld: ['voorgelegd', 'akkoord', 'afgewezen', 'verwerkt'],
  voorgelegd: ['akkoord', 'afgewezen', 'gemeld'],
  akkoord: ['verwerkt', 'voorgelegd'],
  afgewezen: ['gemeld'],
  verwerkt: ['akkoord'],
};

/** Nog niet afgehandeld (telt mee als 'open' op object, kaart en decompositie). */
export const isOpen = (av) => !av?.verwijderd && ['gemeld', 'voorgelegd', 'akkoord'].includes(av?.status ?? 'gemeld');

/** Velden van een GIS-object die je als 'gegevens wijken af' kunt melden (naast alle kenmerken uit het GIS-bestand). */
export const OBJECT_VELDEN = { naam: 'Naam', code: 'Objectcode', type: 'Objecttype', materiaal: 'Hoofdmateriaal', bouwjaar: 'Bouwjaar',
  lengte: 'Lengte (m)', breedte: 'Breedte (m)', beheerder: 'Beheerder / eigenaar', locatie: 'Locatieomschrijving' };
/** Velden van een onderdeel in de decompositie. */
export const KNOOP_VELDEN = { naam: 'Naam', code: 'Code', eenheid: 'Eenheid', hoeveelheid: 'Hoeveelheid', gis: 'GIS-code' };
const KENMERK = 'kenmerk:';

/** Label van een veldsleutel ('naam', 'kenmerk:beheertype', 'knoop:eenheid'). */
export function veldLabel(veld) {
  const v = String(veld ?? '');
  if (v.startsWith(KENMERK)) return v.slice(KENMERK.length);
  if (v.startsWith('knoop:')) return KNOOP_VELDEN[v.slice(6)] ?? v.slice(6);
  return OBJECT_VELDEN[v] ?? v;
}

/** De huidige waarde van een veld bij een object of onderdeel. */
export function huidigeWaarde(veld, { object = null, knoop = null } = {}) {
  const v = String(veld ?? '');
  if (v.startsWith('knoop:')) return knoop ? String(knoop[v.slice(6)] ?? '') : '';
  if (!object) return '';
  if (v.startsWith(KENMERK)) return String(object.kenmerken?.[v.slice(KENMERK.length)] ?? '');
  return String(object[v] ?? '');
}

/** Volgend nummer: AV-0001, AV-0002 … (op basis van het hoogste bestaande nummer, ook van verwijderde). */
export function volgendNummer(lijst) {
  let max = 0;
  for (const av of lijst ?? []) {
    const m = /^AV-(\d+)$/.exec(String(av?.nummer ?? ''));
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `AV-${String(max + 1).padStart(4, '0')}`;
}

/**
 * Maakt een nieuw record. Geeft { fout } bij ontbrekende gegevens, anders { record }.
 * Een verschil hoort bij een GIS-object, een onderdeel van de decompositie of (soort 'nieuw') een plek op de kaart.
 */
export function maak(gegevens, { lijst = [], object = null, knoop = null, knoopPad = '', id, projectId, op = new Date().toISOString(), door = '', naam = '' }) {
  const soort = gegevens.soort;
  if (!SOORTEN[soort]) return { fout: 'Kies wat er afwijkt.' };
  const omschrijving = String(gegevens.omschrijving ?? '').trim();
  const heeftPlek = Number.isFinite(Number(gegevens.lat)) && Number.isFinite(Number(gegevens.lng)) && gegevens.lat !== '' && gegevens.lng !== '' && gegevens.lat != null && gegevens.lng != null;
  if (!object && !knoop && !(soort === 'nieuw' && heeftPlek)) {
    return { fout: soort === 'nieuw' ? 'Kies een plek op de kaart (of gebruik je locatie), of een onderdeel van de decompositie.' : 'Kies het object of onderdeel waar het om gaat.' };
  }
  let veld = '';
  let huidig = '';
  let voorgesteld = '';
  if (soort === 'gegevens') {
    veld = String(gegevens.veld ?? '').trim();
    if (!veld) return { fout: 'Kies welk gegeven afwijkt.' };
    if (veld.startsWith('knoop:') && !knoop) return { fout: 'Dit gegeven hoort bij een onderdeel van de decompositie.' };
    if (!veld.startsWith('knoop:') && !object) return { fout: 'Dit gegeven hoort bij een GIS-object.' };
    huidig = huidigeWaarde(veld, { object, knoop });
    voorgesteld = String(gegevens.voorgesteld ?? '').trim();
    if (!voorgesteld) return { fout: 'Vul de juiste waarde in.' };
    if (voorgesteld === huidig) return { fout: 'De juiste waarde is gelijk aan de huidige waarde.' };
  }
  if (!omschrijving && soort !== 'gegevens') return { fout: 'Licht kort toe wat er afwijkt.' };
  const oorzaak = OORZAKEN[gegevens.oorzaak] ? gegevens.oorzaak : 'bestaand';
  const record = {
    id, projectId, nummer: volgendNummer(lijst), soort, oorzaak, omschrijving,
    ...(object ? { objectId: object.id, objectCode: object.code ?? '', objectNaam: object.naam ?? '', laagId: object.laagId ?? '' } : {}),
    ...(knoop ? { knoopId: knoop.id, knoopCode: knoop.code ?? '', knoopNaam: knoop.naam ?? '', knoopNiveau: knoop.niveau ?? '', knoopPad } : {}),
    ...(veld ? { veld, veldLabel: veldLabel(veld), huidig, voorgesteld } : {}),
    ...(heeftPlek ? { lat: Number(gegevens.lat), lng: Number(gegevens.lng), ...(gegevens.nauwkeurigheid ? { nauwkeurigheid: Number(gegevens.nauwkeurigheid) } : {}) } : {}),
    fotos: [...(gegevens.fotos ?? [])],
    gemeld: op, gemeldDoor: door, gemeldNaam: naam, status: 'gemeld',
    historie: [{ status: 'gemeld', op, door, naam }],
    gewijzigd: op,
  };
  return { record };
}

/** Zet een nieuwe status (met controle op de overgang). Geeft { fout } of { record }. */
export function zetStatus(av, status, { op = new Date().toISOString(), door = '', naam = '', toelichting = '', kenmerk = '', hoe = '' } = {}) {
  const van = av.status ?? 'gemeld';
  if (!STATUSSEN[status]) return { fout: 'Onbekende status.' };
  if (!(OVERGANGEN[van] ?? []).includes(status)) return { fout: `Van "${STATUSSEN[van].label}" kan niet naar "${STATUSSEN[status].label}".` };
  if (status === 'afgewezen' && !String(toelichting).trim()) return { fout: 'Geef aan waarom het verschil is afgewezen.' };
  const r = { ...av, status, gewijzigd: op, historie: [...(av.historie ?? []), { status, op, door, naam, ...(toelichting ? { toelichting } : {}) }] };
  if (status === 'voorgelegd') r.voorgelegd = { op, ...(kenmerk ? { kenmerk } : {}) };
  if (status === 'akkoord' || status === 'afgewezen') r.besluit = { op, door, naam, ...(toelichting ? { toelichting } : {}) };
  if (status === 'verwerkt') r.verwerkt = { op, door, naam, ...(hoe ? { hoe } : {}) };
  if (status === 'gemeld') { delete r.besluit; delete r.voorgelegd; }
  if (status !== 'verwerkt') delete r.verwerkt;
  return { record: r };
}

/** Kan de app het verschil zelf in de gegevens zetten (alleen 'gegevens wijken af' op een bekend veld)? */
export function kanToepassen(av) {
  return av?.soort === 'gegevens' && !!av.veld && av.voorgesteld != null && (av.veld.startsWith('knoop:') ? !!av.knoopId : !!av.objectId);
}

/** Past een 'gegevens'-verschil toe op het object. Geeft het bijgewerkte object, of null als dat niet kan. */
export function pasToeOpObject(av, object, op = new Date().toISOString()) {
  if (!kanToepassen(av) || av.veld.startsWith('knoop:') || !object || object.id !== av.objectId) return null;
  if (av.veld.startsWith(KENMERK)) {
    return { ...object, kenmerken: { ...(object.kenmerken ?? {}), [av.veld.slice(KENMERK.length)]: av.voorgesteld }, gewijzigd: op };
  }
  const getal = ['bouwjaar', 'lengte', 'breedte'].includes(av.veld);
  const waarde = getal && av.voorgesteld !== '' && Number.isFinite(Number(String(av.voorgesteld).replace(',', '.'))) ? Number(String(av.voorgesteld).replace(',', '.')) : av.voorgesteld;
  return { ...object, [av.veld]: waarde, gewijzigd: op };
}

/** Wijziging voor een onderdeel van de decompositie (voor pasKnoopAan), of null. */
export function knoopWijziging(av) {
  if (!kanToepassen(av) || !av.veld.startsWith('knoop:')) return null;
  return { [av.veld.slice(6)]: av.voorgesteld };
}

/** Aantal open verschillen per object en per onderdeel van de decompositie. */
export function openPer(lijst) {
  const object = new Map();
  const knoop = new Map();
  for (const av of lijst ?? []) {
    if (!isOpen(av)) continue;
    if (av.objectId) object.set(av.objectId, (object.get(av.objectId) ?? 0) + 1);
    if (av.knoopId) knoop.set(av.knoopId, (knoop.get(av.knoopId) ?? 0) + 1);
  }
  return { object, knoop };
}

/** Tellingen per status (zonder verwijderde). */
export function tellingen(lijst) {
  const uit = { totaal: 0, open: 0 };
  for (const s of Object.keys(STATUSSEN)) uit[s] = 0;
  for (const av of lijst ?? []) {
    if (av?.verwijderd) continue;
    uit.totaal++;
    uit[av.status ?? 'gemeld']++;
    if (isOpen(av)) uit.open++;
  }
  return uit;
}

const kleine = (t) => String(t ?? '').toLowerCase();

/** Filter voor de registerpagina. */
export function filter(lijst, { status = '', soort = '', bron = '', zoek = '' } = {}) {
  const termen = kleine(zoek).split(/\s+/).filter(Boolean);
  return (lijst ?? []).filter((av) => {
    if (av.verwijderd) return false;
    if (status === 'open' ? !isOpen(av) : status && (av.status ?? 'gemeld') !== status) return false;
    if (soort && av.soort !== soort) return false;
    if (bron === 'gis' && !av.objectId) return false;
    if (bron === 'decompositie' && !av.knoopId) return false;
    if (bron === 'plek' && (av.objectId || av.knoopId)) return false;
    if (termen.length) {
      const tekst = kleine([av.nummer, av.objectCode, av.objectNaam, av.knoopCode, av.knoopNaam, av.knoopPad, av.omschrijving, av.veldLabel, av.huidig, av.voorgesteld, av.gemeldNaam].join(' '));
      if (!termen.every((t) => tekst.includes(t))) return false;
    }
    return true;
  }).sort((a, b) => String(b.nummer).localeCompare(String(a.nummer), 'nl', { numeric: true }));
}

/** Kolommen van de export (in de geest van een DIS-importsheet: per wijziging de codes, het attribuut, oud/nieuw en waarom). */
export const EXPORT_KOLOMMEN = ['Nummer', 'Datum melding', 'Gemeld door', 'Soort wijziging', 'Ontstaan door', 'Niveau', 'Code beheerobject',
  'Code element', 'Code bouwdeel', 'Omschrijving onderdeel', 'Pad in decompositie', 'GIS-laag', 'Objectcode GIS', 'Naam GIS-object', 'Attribuut',
  'Huidige waarde', 'Voorgestelde waarde', 'Toelichting', 'RD X', 'RD Y', 'Status', 'Voorgelegd op', 'Kenmerk voorlegging', 'Besluit op',
  'Toelichting besluit', 'Verwerkt op'];

/**
 * Regels voor de export. pad(knoopId) geeft de keten [systeemdeel?, object, element, bouwdeel] van de decompositie
 * (zoals decompositie.pad), laagNaam(laagId) de naam van de laag, naarRd(lng, lat) → [x, y].
 */
export function exportRegels(lijst, { pad = () => [], laagNaam = (id) => id ?? '', naarRd = null } = {}) {
  const dag = (t) => (t ? String(t).slice(0, 10) : '');
  return (lijst ?? []).filter((av) => !av.verwijderd).map((av) => {
    const keten = av.knoopId ? pad(av.knoopId) : [];
    const code = (niveau) => keten.find((k) => k.niveau === niveau)?.code ?? '';
    let x = '';
    let y = '';
    if (naarRd && Number.isFinite(av.lat) && Number.isFinite(av.lng)) [x, y] = naarRd(av.lng, av.lat).map((v) => Math.round(v * 100) / 100);
    return [av.nummer, dag(av.gemeld), av.gemeldNaam || av.gemeldDoor || '', SOORTEN[av.soort]?.label ?? av.soort, OORZAKEN[av.oorzaak] ?? '',
      av.knoopNiveau ? av.knoopNiveau[0].toUpperCase() + av.knoopNiveau.slice(1) : '', code('object') || (av.knoopNiveau === 'object' ? av.knoopCode : ''),
      code('element'), code('bouwdeel'), av.knoopNaam ?? '', av.knoopPad ?? '', av.laagId ? laagNaam(av.laagId) : '', av.objectCode ?? '',
      av.objectNaam ?? '', av.veldLabel ?? '', av.huidig ?? '', av.voorgesteld ?? '', av.omschrijving ?? '', x, y,
      STATUSSEN[av.status ?? 'gemeld']?.label ?? av.status, dag(av.voorgelegd?.op), av.voorgelegd?.kenmerk ?? '', dag(av.besluit?.op),
      av.besluit?.toelichting ?? '', dag(av.verwerkt?.op)];
  });
}
