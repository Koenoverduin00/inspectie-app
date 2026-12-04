// Externe inspecties inlezen: gebreken en conditiescores uit een ander systeem of van een ander bedrijf, via een
// Excel-sjabloon met één regel per gebrek. Puur: geen DOM, geen opslag. De app zet het resultaat om in inspecties.
//
// Voorkeur: per gebrek ernst, intensiteit en omvang (dan rekent de app de score volgens NEN 2767). Alleen een
// conditiescore (1–6) mag ook. Bouwdelen van het object die niet in het bestand staan krijgen naar keuze score 1
// (geïnspecteerd, geen gebreken) of "niet geïnspecteerd".
import { ERNST, URGENTIES, gebrekScore } from './nen2767.js';

/** Kolommen van het sjabloon: [sleutel, kop, verplicht, uitleg]. */
export const KOLOMMEN = [
  ['objectcode', 'Objectcode', true, 'Code van het object zoals in het GIS (bijv. KW-001).'],
  ['datum', 'Inspectiedatum', true, 'Datum van de inspectie (dd-mm-jjjj of jjjj-mm-dd).'],
  ['bouwdeelcode', 'Bouwdeelcode', false, 'Code van het bouwdeel uit de decompositie. Voorkeur boven de naam.'],
  ['bouwdeel', 'Bouwdeel', false, 'Naam van het bouwdeel (als er geen code is).'],
  ['status', 'Status bouwdeel', false, 'Leeg = gebrek op deze regel. "Geen gebreken" = geïnspecteerd zonder gebreken. "Niet geïnspecteerd" = niet gedaan.'],
  ['reden', 'Reden niet geïnspecteerd', false, 'Bijv. niet bereikbaar.'],
  ['gebrek', 'Gebrek', false, 'Omschrijving van het gebrek.'],
  ['ernst', 'Ernst', false, 'Gering, serieus of ernstig. Voorkeur: vul ernst, intensiteit en omvang in.'],
  ['intensiteit', 'Intensiteit', false, '1 = beginstadium, 2 = gevorderd, 3 = eindstadium.'],
  ['omvang', 'Omvang (%)', false, 'Percentage van het bouwdeel met dit gebrek (0–100).'],
  ['score', 'Conditiescore', false, '1 t/m 6. Alleen nodig als ernst, intensiteit en omvang ontbreken.'],
  ['toelichting', 'Toelichting', false, ''],
  ['maatregel', 'Maatregel', false, 'Voorgestelde maatregel.'],
  ['urgentie', 'Urgentie', false, 'Direct, binnen 3 maanden, binnen 1 jaar, binnen 3 jaar, binnen 5 jaar of monitoren.'],
  ['kostenraming', 'Kostenraming (€)', false, 'Bedrag zonder €-teken.'],
  ['inspecteur', 'Inspecteur', false, 'Naam van de inspecteur.'],
  ['bedrijf', 'Bedrijf', false, 'Bedrijf dat de inspectie heeft gedaan (ook in te vullen bij het inlezen).'],
];

export const REST = {
  score1: 'Score 1 (geïnspecteerd, geen gebreken)',
  niet: 'Niet geïnspecteerd',
};

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const ALIAS = {
  objectcode: ['objectcode', 'object', 'code object', 'gis code', 'beheer id', 'object id', 'objectnummer'],
  datum: ['inspectiedatum', 'datum', 'datum inspectie'],
  bouwdeelcode: ['bouwdeelcode', 'code bouwdeel', 'decompositiecode', 'bouwdeel id'],
  bouwdeel: ['bouwdeel', 'bouwdeel naam', 'naam bouwdeel', 'onderdeel'],
  status: ['status bouwdeel', 'status', 'bouwdeelstatus'],
  reden: ['reden niet geinspecteerd', 'reden'],
  gebrek: ['gebrek', 'gebrek omschrijving', 'gebreksoort', 'defect'],
  ernst: ['ernst'],
  intensiteit: ['intensiteit'],
  omvang: ['omvang', 'omvang procent', 'omvang %'],
  score: ['conditiescore', 'conditie', 'score', 'conditie score'],
  toelichting: ['toelichting', 'opmerking', 'opmerkingen'],
  maatregel: ['maatregel', 'herstelmaatregel'],
  urgentie: ['urgentie', 'termijn'],
  kostenraming: ['kostenraming', 'kosten', 'raming'],
  inspecteur: ['inspecteur', 'naam inspecteur'],
  bedrijf: ['bedrijf', 'inspectiebedrijf', 'uitvoerder'],
};

/** Welke kolom (index) hoort bij welk veld? Herkent ook veelgebruikte andere kopnamen. */
export function herkenKolommen(kop) {
  const n = (kop ?? []).map(norm);
  const uit = {};
  for (const [veld, namen] of Object.entries(ALIAS)) {
    const i = n.findIndex((x) => namen.map(norm).includes(x));
    if (i >= 0) uit[veld] = i;
  }
  return uit;
}

/** Datum uit Excel (Date, getal of tekst) als jjjj-mm-dd, of '' als hij niet te lezen is. */
export function leesDatum(v) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}

const getal = (v) => {
  if (v === '' || v == null) return null;
  const n = Number(String(v).replace('%', '').replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};
export function leesErnst(v) {
  const s = norm(v);
  if (!s) return '';
  if (ERNST[s]) return s;
  return { 1: 'gering', 2: 'serieus', 3: 'ernstig', klein: 'gering', gemiddeld: 'serieus', groot: 'ernstig' }[s] ?? null;
}
export function leesIntensiteit(v) {
  const s = norm(v);
  if (!s) return '';
  const n = Number(s);
  if ([1, 2, 3].includes(n)) return n;
  if (s.startsWith('begin')) return 1;
  if (s.startsWith('gevorderd')) return 2;
  if (s.startsWith('eind')) return 3;
  return null;
}
export function leesUrgentie(v) {
  const s = norm(v);
  if (!s) return '';
  const u = URGENTIES.find((x) => norm(x.id) === s || norm(x.label) === s || norm(x.label).startsWith(s));
  if (u) return u.id;
  if (/direct|veilig/.test(s)) return 'direct';
  const m = s.match(/(\d+)\s*(maand|jaar)/);
  if (m) return ({ '3maand': '3maanden', '1jaar': '1jaar', '3jaar': '3jaar', '5jaar': '5jaar' })[`${m[1]}${m[2]}`] ?? null;
  if (/monitor/.test(s)) return 'monitoren';
  return null;
}
const leesStatus = (v) => {
  const s = norm(v);
  if (!s) return '';
  if (/^niet|n g$|^ng$/.test(s)) return 'niet';
  if (/geen gebrek|in orde|^ok$|^goed$/.test(s)) return 'geen';
  return 'gebrek';
};

/**
 * Regels lezen en controleren.
 * @param {any[][]} regels  eerste regel = koppen
 * @returns {{ regels: object[], fouten: string[], kolommen: object }}  per regel { nr, ...waarden, meldingen: [] }
 */
export function leesRegels(regels) {
  const [kop = [], ...rest] = regels ?? [];
  const k = herkenKolommen(kop);
  const fouten = [];
  if (k.objectcode == null) fouten.push('Kolom "Objectcode" niet gevonden.');
  if (k.datum == null) fouten.push('Kolom "Inspectiedatum" niet gevonden.');
  const cel = (r, veld) => (k[veld] == null ? '' : r[k[veld]] ?? '');
  const tekst = (r, veld) => String(cel(r, veld) ?? '').trim();
  const uit = [];
  rest.forEach((r, i) => {
    if (!r || r.every((c) => String(c ?? '').trim() === '')) return;
    const m = [];
    const x = {
      nr: i + 2, objectcode: tekst(r, 'objectcode'), datum: leesDatum(cel(r, 'datum')), bouwdeelcode: tekst(r, 'bouwdeelcode'), bouwdeel: tekst(r, 'bouwdeel'),
      status: leesStatus(cel(r, 'status')), reden: tekst(r, 'reden'), gebrek: tekst(r, 'gebrek'), toelichting: tekst(r, 'toelichting'), maatregel: tekst(r, 'maatregel'),
      inspecteur: tekst(r, 'inspecteur'), bedrijf: tekst(r, 'bedrijf'),
    };
    if (!x.objectcode) m.push('geen objectcode');
    if (!x.datum) m.push('geen of onleesbare inspectiedatum');
    const ernst = leesErnst(cel(r, 'ernst'));
    const int = leesIntensiteit(cel(r, 'intensiteit'));
    const omv = getal(cel(r, 'omvang'));
    const score = getal(cel(r, 'score'));
    const urg = leesUrgentie(cel(r, 'urgentie'));
    const kosten = getal(cel(r, 'kostenraming'));
    if (ernst === null) m.push(`ernst "${tekst(r, 'ernst')}" onbekend (gering, serieus of ernstig)`);
    if (int === null) m.push(`intensiteit "${tekst(r, 'intensiteit')}" onbekend (1, 2 of 3)`);
    if (Number.isNaN(omv) || (omv !== null && (omv < 0 || omv > 100))) m.push('omvang moet een percentage 0–100 zijn');
    if (Number.isNaN(score) || (score !== null && !(Number.isInteger(score) && score >= 1 && score <= 6))) m.push('conditiescore moet 1 t/m 6 zijn');
    if (urg === null) m.push(`urgentie "${tekst(r, 'urgentie')}" onbekend`);
    if (Number.isNaN(kosten)) m.push('kostenraming is geen bedrag');
    const eio = Boolean(ernst && int && omv !== null && !Number.isNaN(omv));
    const deels = !eio && Boolean(ernst || int || (omv !== null && !Number.isNaN(omv)));
    if (!x.status) x.status = x.gebrek || eio || deels || score ? 'gebrek' : '';
    if (x.status === 'gebrek' && !eio && !(score >= 1 && score <= 6)) m.push(deels ? 'vul ernst, intensiteit én omvang in, of een conditiescore' : 'geen ernst/intensiteit/omvang en geen conditiescore');
    if (x.status === '' ) m.push('regel zonder gebrek of status');
    x.ernst = ernst || ''; x.intensiteit = int || ''; x.omvang = omv === null || Number.isNaN(omv) ? '' : omv;
    x.score = score >= 1 && score <= 6 && Number.isInteger(score) ? score : '';
    x.urgentie = urg || ''; x.kostenraming = kosten === null || Number.isNaN(kosten) ? '' : kosten;
    x.methode = x.status !== 'gebrek' ? '' : eio ? 'eio' : 'score';
    if (x.methode === 'eio' && x.score) {
      const berekend = gebrekScore({ ernst: x.ernst, intensiteit: x.intensiteit, omvang: x.omvang });
      if (berekend !== x.score) x.waarschuwing = `opgegeven score ${x.score}, berekend uit ernst/intensiteit/omvang ${berekend} (de berekende telt)`;
    }
    x.meldingen = m;
    uit.push(x);
  });
  return { regels: uit, fouten, kolommen: k };
}

/**
 * Regels omzetten in inspecties: één per object en datum (en bedrijf).
 * @param {object} c
 * @param {object[]} c.regels  uit leesRegels (alleen regels zonder meldingen worden gebruikt)
 * @param {object[]} c.objecten  objecten van het project ({ id, code })
 * @param {(o:object)=>object[]} c.bouwdelenVan  bouwdelen ({ id, code, naam }) uit de decompositie bij een object
 * @param {'score1'|'niet'} c.rest  wat er gebeurt met bouwdelen die niet in het bestand staan
 * @param {object[]} c.bestaande  eerder ingelezen inspecties (met extern.sleutel): die worden bijgewerkt
 * @param {()=>string} c.nieuwId
 * @param {object} c.basis  { soort, type, bedrijf, systeem, bestand, projectId, door }
 * @returns {{ inspecties: object[], overzicht: object[], problemen: object[] }}
 */
export function maakInspecties({ regels, objecten, bouwdelenVan = () => [], rest = 'score1', bestaande = [], nieuwId, basis = {}, nu = new Date().toISOString() }) {
  const perCode = new Map(objecten.map((o) => [norm(o.code), o]));
  const problemen = [];
  const groepen = new Map();
  for (const r of regels) {
    if (r.meldingen?.length) { problemen.push({ nr: r.nr, tekst: r.meldingen.join('; ') }); continue; }
    const o = perCode.get(norm(r.objectcode));
    if (!o) { problemen.push({ nr: r.nr, tekst: `object "${r.objectcode}" staat niet in het project` }); continue; }
    const bedrijf = r.bedrijf || basis.bedrijf || '';
    const sleutel = `${o.id}|${r.datum}|${norm(bedrijf)}`;
    if (!groepen.has(sleutel)) groepen.set(sleutel, { o, datum: r.datum, bedrijf, regels: [] });
    groepen.get(sleutel).regels.push(r);
  }
  const bestaandPer = new Map(bestaande.filter((i) => i.extern?.sleutel).map((i) => [i.extern.sleutel, i]));
  const inspecties = [];
  const overzicht = [];
  for (const [sleutel, g] of groepen) {
    const scope = bouwdelenVan(g.o) ?? [];
    const zoekBd = (r) => {
      if (!scope.length) return null;
      if (r.bouwdeelcode) { const b = scope.find((x) => norm(x.code) === norm(r.bouwdeelcode)); if (b) return b; }
      if (r.bouwdeel) { const b = scope.find((x) => norm(x.naam) === norm(r.bouwdeel) || norm(x.code) === norm(r.bouwdeel)); if (b) return b; }
      return undefined;
    };
    const bdStatus = new Map(); // id → { niet, reden }
    const gebreken = [];
    let gebruikt = 0;
    for (const r of g.regels) {
      const b = zoekBd(r);
      if (b === undefined) { problemen.push({ nr: r.nr, tekst: `bouwdeel "${r.bouwdeelcode || r.bouwdeel || '(leeg)'}" hoort niet bij ${g.o.code} in de decompositie` }); continue; }
      gebruikt += 1;
      if (r.status === 'niet') { if (b) bdStatus.set(b.id, { niet: true, reden: r.reden }); continue; }
      if (b && !bdStatus.has(b.id)) bdStatus.set(b.id, { niet: false });
      if (b && bdStatus.get(b.id).niet) bdStatus.set(b.id, { niet: false });
      if (r.status !== 'gebrek') continue;
      gebreken.push({
        id: nieuwId(), bouwdeelId: b?.id ?? '', bouwdeel: b ? b.naam : (r.bouwdeel || r.bouwdeelcode), gebrek: r.gebrek,
        ernst: r.methode === 'eio' ? r.ernst : '', intensiteit: r.methode === 'eio' ? r.intensiteit : 1, omvang: r.methode === 'eio' ? r.omvang : '',
        conditieHandmatig: r.methode === 'score' ? r.score : '', toelichting: r.toelichting, maatregel: r.maatregel, urgentie: r.urgentie,
        kostenraming: r.kostenraming, maatregelStatus: 'open', locatie: '', fotoIds: [], extern: { regel: r.nr, methode: r.methode, ...(r.score ? { score: r.score } : {}) },
      });
    }
    if (!gebruikt) continue;
    const bouwdelen = scope.length ? scope.map((b) => {
      const s = bdStatus.get(b.id);
      const niet = s ? s.niet : rest === 'niet';
      return { id: b.id, code: b.code ?? '', naam: b.naam, nietGeinspecteerd: niet, reden: niet ? (s?.reden || (s ? '' : 'Niet in de aanlevering')) : '' };
    }) : undefined;
    if (bouwdelen && bouwdelen.every((b) => b.nietGeinspecteerd)) { problemen.push({ nr: g.regels[0].nr, tekst: `${g.o.code} (${g.datum}): geen enkel bouwdeel geïnspecteerd, overgeslagen` }); continue; }
    const oud = bestaandPer.get(sleutel);
    const inspecteur = g.regels.map((r) => r.inspecteur).find(Boolean) || g.bedrijf || 'Extern';
    inspecties.push({
      ...(oud ?? {}),
      id: oud?.id ?? nieuwId(), projectId: basis.projectId ?? oud?.projectId, objectId: g.o.id, werkpakketId: oud?.werkpakketId ?? '', rondeId: oud?.rondeId ?? '',
      datum: g.datum, inspecteur, soort: basis.soort ?? 'Conditiemeting NEN 2767', weer: '', status: 'afgerond',
      samenvatting: `Ingelezen uit ${basis.bestand || 'Excel'}${g.bedrijf ? ` · ${g.bedrijf}` : ''}${basis.systeem ? ` · ${basis.systeem}` : ''}`,
      fotoIds: oud?.fotoIds ?? [], bouwdelen, gebreken, ...(basis.type ? { type: basis.type } : {}),
      extern: { sleutel, bedrijf: g.bedrijf, systeem: basis.systeem ?? '', bestand: basis.bestand ?? '', ingelezenOp: nu, ingelezenDoor: basis.door ?? '', rest: scope.length ? rest : '' },
      beoordeling: { status: 'ingediend', ingediendOp: nu, ingediendDoor: basis.door ?? '' },
      aangemaakt: oud?.aangemaakt ?? nu, gewijzigd: nu,
    });
    overzicht.push({ object: g.o, datum: g.datum, bedrijf: g.bedrijf, gebreken: gebreken.length, bouwdelen: bouwdelen?.length ?? 0,
      gemeld: bdStatus.size, nietGedaan: bouwdelen?.filter((b) => b.nietGeinspecteerd).length ?? 0, bijwerken: Boolean(oud) });
  }
  return { inspecties, overzicht, problemen };
}

/** Voorbeeldregels voor het sjabloon (tweede tabblad toont de uitleg per kolom). */
export const VOORBEELD = [
  ['KW-001', '2026-05-12', 'BD-01', 'Leuning', '', '', 'Corrosie staal', 'gering', 2, 8, '', 'Oppervlakkige roest noordzijde', 'Schuren en conserveren', 'Binnen 3 jaar', 4500, 'J. Jansen', 'Inspectiebureau X'],
  ['KW-001', '2026-05-12', 'BD-02', 'Brugdek', '', '', 'Scheurvorming', '', '', '', 4, 'Alleen score bekend uit het oude systeem', 'Nader onderzoek', 'Binnen 1 jaar', '', 'J. Jansen', 'Inspectiebureau X'],
  ['KW-001', '2026-05-12', 'BD-03', 'Landhoofd', 'Geen gebreken', '', '', '', '', '', '', '', '', '', '', 'J. Jansen', 'Inspectiebureau X'],
  ['KW-001', '2026-05-12', 'BD-04', 'Oplegging', 'Niet geïnspecteerd', 'Niet bereikbaar zonder hoogwerker', '', '', '', '', '', '', '', '', '', 'J. Jansen', 'Inspectiebureau X'],
];
