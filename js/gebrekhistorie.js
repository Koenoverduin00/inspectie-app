// Gebrekenhistorie over schouwrondes: een terugkerende schouw (bijv. elke 2 maanden) bouwt per object een "database" van gebreken op.
// Een gebrek dat in een volgende ronde nog aanwezig is, krijgt hetzelfde reeksnummer (reeks); zo zie je hoe lang het al openstaat.
// Puur en testbaar: geen DOM, geen opslag.

/** Reeks van een gebrek: het id van de eerste keer dat het werd gezien. */
export const reeksVan = (g) => String(g?.reeks || g?.id || '');

export const AFMELDINGEN = {
  hersteld: 'Hersteld',
  vervallen: 'Niet meer van toepassing',
};

const telt = (i) => i?.status === 'afgerond' && (i.beoordeling?.status ?? 'goedgekeurd') !== 'afgekeurd';
const naamVan = (g) => String(g?.gebrek || g?.omschrijving || g?.checkpunt || g?.code || 'Gebrek').trim();
const volgordeInsp = (rondeNr) => (a, b) => (rondeNr(a) - rondeNr(b)) || String(a.datum ?? '').localeCompare(String(b.datum ?? ''))
  || String(a.aangemaakt ?? '').localeCompare(String(b.aangemaakt ?? ''));

/**
 * Alle reeksen van gebreken in een werkpakket (optioneel beperkt tot één object).
 * @param inspecties  inspecties van het project
 * @param pakket      het werkpakket (voor de rondenummers)
 * @param opties.objectId  alleen dit object
 * @param opties.behalve   id van een inspectie die niet meetelt (de inspectie die nu wordt ingevuld)
 * @returns reeksen, oudste eerst: { reeks, objectId, naam, eerste, laatste, keer, verloop[], status, afgemeld }
 */
export function historie(inspecties, pakket, { objectId = null, behalve = null } = {}) {
  const nummers = new Map((pakket?.rondes ?? []).map((r) => [r.id, Number(r.nummer) || 0]));
  const namen = new Map((pakket?.rondes ?? []).map((r) => [r.id, r.naam ?? '']));
  const rondeNr = (i) => nummers.get(i.rondeId) ?? 0;
  const lijst = inspecties
    .filter((i) => i.werkpakketId === pakket?.id && i.id !== behalve && telt(i) && (!objectId || i.objectId === objectId))
    .sort(volgordeInsp(rondeNr));
  const reeksen = new Map();
  for (const i of lijst) {
    const moment = { inspectieId: i.id, rondeId: i.rondeId ?? '', ronde: rondeNr(i), rondeNaam: namen.get(i.rondeId) ?? '', datum: i.datum ?? '' };
    for (const g of i.gebreken ?? []) {
      if (!g?.id) continue;
      const k = `${i.objectId}|${reeksVan(g)}`;
      let r = reeksen.get(k);
      if (!r) {
        r = { reeks: reeksVan(g), objectId: i.objectId, naam: naamVan(g), eerste: moment, laatste: moment, keer: 0, verloop: [], status: 'open', afgemeld: null, gebrek: g };
        reeksen.set(k, r);
      }
      r.keer += 1;
      r.laatste = moment;
      r.gebrek = g;
      r.naam = naamVan(g);
      r.status = 'open';
      r.afgemeld = null;
      r.verloop.push({ ...moment, gebrekId: g.id, ernst: g.ernst ?? '', oordeel: g.oordeel ?? '', omvang: g.omvang ?? '', intensiteit: g.intensiteit ?? '', toelichting: g.toelichting ?? g.omschrijving ?? '' });
    }
    for (const a of i.afgemeld ?? []) {
      const r = reeksen.get(`${i.objectId}|${a.reeks}`);
      if (!r) continue;
      r.status = AFMELDINGEN[a.status] ? a.status : 'hersteld';
      r.afgemeld = { ...moment, status: r.status, toelichting: a.toelichting ?? '' };
    }
  }
  return [...reeksen.values()];
}

/** Ernst (NEN 2767) of oordeel (eigen schaal) van één moment, voor het verloop. */
export const zwaarte = (v) => (v?.ernst ? String(v.ernst) : v?.oordeel ? `oordeel ${v.oordeel}` : '');

/** Openstaande gebreken van eerdere rondes op één object: wat de inspecteur nu moet nalopen. */
export function bekendeGebreken(inspecties, pakket, objectId, { behalve = null } = {}) {
  return historie(inspecties, pakket, { objectId, behalve }).filter((r) => r.status === 'open');
}

/** Kopie van een bekend gebrek voor de huidige inspectie: zelfde gegevens en reeks, nieuw id, zonder foto's. */
export function voortzetten(reeks, nieuwId) {
  const { id: _id, fotos: _f, maatregelStatus: _m, uitgevoerdOp: _u, ...rest } = reeks.gebrek ?? {};
  return { ...rest, id: nieuwId, reeks: reeks.reeks, bekendSinds: { ronde: reeks.eerste.ronde, rondeNaam: reeks.eerste.rondeNaam, datum: reeks.eerste.datum }, fotos: [], maatregelStatus: 'open' };
}

/** Afmelding van een bekend gebrek (hersteld of niet meer van toepassing), te bewaren in de inspectie. */
export function afmelding(reeks, status, toelichting = '') {
  return { reeks: reeks.reeks, status: AFMELDINGEN[status] ? status : 'hersteld', naam: reeks.naam, ...(toelichting ? { toelichting } : {}) };
}

/** Korte tekst voor het label bij een voortgezet gebrek: "Bekend sinds R1 (12-02-2027)". */
export function bekendSindsTekst(b, datumFn = (d) => d) {
  if (!b) return '';
  return `Bekend sinds ${b.ronde ? `R${b.ronde}` : 'een eerdere ronde'}${b.datum ? ` (${datumFn(b.datum)})` : ''}`;
}

/** Tellingen voor het overzicht. */
export function samenvatting(reeksen) {
  const t = { totaal: reeksen.length, open: 0, hersteld: 0, vervallen: 0, herhaald: 0 };
  for (const r of reeksen) {
    t[r.status] = (t[r.status] ?? 0) + 1;
    if (r.keer > 1) t.herhaald += 1;
  }
  return t;
}

/** Rijen voor de export (CSV/Excel): één regel per reeks. */
export function exportRijen(reeksen, { objectCode = (id) => id } = {}) {
  const STATUS = { open: 'Open', ...AFMELDINGEN };
  return [
    ['Object', 'Gebrek', 'Status', 'Eerst gezien (ronde)', 'Eerst gezien (datum)', 'Laatst gezien (ronde)', 'Laatst gezien (datum)', 'Aantal keer gezien', 'Ernst/oordeel (laatst)', 'Verloop ernst/oordeel', 'Afgemeld op'],
    ...reeksen.map((r) => [
      objectCode(r.objectId), r.naam, STATUS[r.status] ?? r.status,
      r.eerste.ronde ? `R${r.eerste.ronde}` : '', r.eerste.datum, r.laatste.ronde ? `R${r.laatste.ronde}` : '', r.laatste.datum, r.keer,
      zwaarte(r.verloop.at(-1)), r.verloop.map((v) => zwaarte(v) || '–').join(' → '), r.afgemeld?.datum ?? '',
    ]),
  ];
}

/**
 * Naam voor ronde n in een reeks die volgt op een ronde met naam `naam` en nummer `basis`.
 * "Schouw 3" → "Schouw 4", "Schouw 5"; een jaartal aan het eind telt niet als volgnummer ("Onderhoud 2026" → "Onderhoud 2026 – ronde 4").
 */
export function rondeNaamFn(naam, basis) {
  const tekst = String(naam ?? '').trim() || 'Ronde';
  const m = tekst.match(/^(.*?)(\d+)(\D*)$/);
  const teller = m && Number(m[2]) < 1000 && !/^\d{4}$/.test(m[2]);
  return (nummer) => (teller ? `${m[1]}${Number(m[2]) + (nummer - basis)}${m[3]}` : `${tekst} – ronde ${nummer}`);
}

/**
 * Een reeks rondes in één keer inplannen.
 * @param laatste   de laatste ronde (soort, inspectiesoort, naam worden doorgezet)
 * @param opties    start (ISO), elk (aantal), eenheid ('weken'|'maanden'), duur (dagen), aantal of tot (ISO), volgnummer, naamFn
 * @returns nieuwe rondes (zonder id: die geeft de aanroeper)
 */
export function reeksInplannen(laatste, { start, elk = 2, eenheid = 'maanden', duur = 7, aantal = 0, tot = '', volgnummer = 1, naamFn = (n) => `Ronde ${n}` } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(start ?? ''))) return [];
  const stap = Math.max(1, Math.round(Number(elk) || 1));
  const d = Math.max(1, Math.round(Number(duur) || 1));
  const max = aantal ? Math.min(60, Math.max(1, Math.round(Number(aantal)))) : 60;
  const [j, m, dg] = start.split('-').map(Number);
  const iso = (dt) => dt.toISOString().slice(0, 10);
  const datumNa = (n) => {
    if (eenheid === 'weken') return iso(new Date(Date.UTC(j, m - 1, dg + n * stap * 7)));
    // Maanden: zelfde dag van de maand; bestaat die niet (31 → februari), dan de laatste dag.
    const doelMaand = m - 1 + n * stap;
    const laatsteDag = new Date(Date.UTC(j, doelMaand + 1, 0)).getUTCDate();
    return iso(new Date(Date.UTC(j, doelMaand, Math.min(dg, laatsteDag))));
  };
  const plus = (s, n) => { const [a, b, c] = s.split('-').map(Number); return iso(new Date(Date.UTC(a, b - 1, c + n))); };
  const uit = [];
  for (let n = 0; n < max; n++) {
    const s = datumNa(n);
    if (tot && s > tot) break;
    if (!aantal && !tot) break;
    const nummer = volgnummer + n;
    uit.push({
      ...laatste, nummer, naam: naamFn(nummer, n), start: s, eind: plus(s, d - 1), status: 'gepland', objectIds: null,
      duur: d, duurEenheid: d % 7 === 0 ? 'weken' : 'dagen',
    });
  }
  return uit;
}
