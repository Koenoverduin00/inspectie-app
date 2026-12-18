// Filteren met een eenvoudige SQL-voorwaarde (het WHERE-deel), bijvoorbeeld:
//   type = 'Brug' AND "Beheerder" IN ('Gemeente', 'Provincie')
//   naam LIKE '%sluis%' OR hoeveelheid >= 10
// Eigen parser (geen eval, geen database): alleen lezen en vergelijken. Hoofdletters maken bij waarden en veldnamen
// niet uit, getallen (ook met komma) worden als getal vergeleken, en een lege waarde telt als NULL.
// Puur rekenwerk, zodat het goed te testen is.

const SLEUTELWOORDEN = new Set(['AND', 'OR', 'NOT', 'LIKE', 'ILIKE', 'IN', 'IS', 'NULL', 'BETWEEN', 'TRUE', 'FALSE']);
const VERGELIJK = new Set(['=', '==', '!=', '<>', '<', '>', '<=', '>=']);

/** Fout in de voorwaarde, met de plek (teken) waar het misgaat. */
export class FilterFout extends Error {
  constructor(bericht, plek) {
    super(bericht);
    this.plek = plek;
  }
}

/** Tekst → tokens: { s: 'woord'|'veld'|'tekst'|'getal'|'op'|'(' |')'|',', w: waarde, p: plek } */
export function tokens(tekst) {
  const uit = [];
  const t = String(tekst ?? '');
  let i = 0;
  while (i < t.length) {
    const c = t[i];
    if (/\s/.test(c)) { i += 1; continue; }
    const p = i;
    if (c === "'" || c === '‘' || c === '’') {
      let w = '';
      i += 1;
      for (;;) {
        if (i >= t.length) throw new FilterFout(`Een tekst die begint op teken ${p + 1} wordt niet afgesloten met '.`, p);
        if ((t[i] === "'" || t[i] === '’') && t[i + 1] === "'") { w += "'"; i += 2; continue; }
        if (t[i] === "'" || t[i] === '’' || t[i] === '‘') { i += 1; break; }
        w += t[i]; i += 1;
      }
      uit.push({ s: 'tekst', w, p });
      continue;
    }
    if (c === '"' || c === '“' || c === '”' || c === '[' || c === '`') {
      const sluit = c === '[' ? ']' : c === '`' ? '`' : null;
      let w = '';
      i += 1;
      for (;;) {
        if (i >= t.length) throw new FilterFout(`Een veldnaam die begint op teken ${p + 1} wordt niet afgesloten.`, p);
        const x = t[i];
        if (sluit ? x === sluit : (x === '"' || x === '”' || x === '“')) {
          if (!sluit && t[i + 1] === '"') { w += '"'; i += 2; continue; }
          i += 1; break;
        }
        w += x; i += 1;
      }
      uit.push({ s: 'veld', w, p });
      continue;
    }
    const getal = t.slice(i).match(/^-?\d+(?:[.,]\d+)?(?![\p{L}_])/u);
    if (getal && (c !== '-' || !uit.length || ['op', '(', ',', 'woord'].includes(uit.at(-1).s) && (uit.at(-1).s !== 'woord' || SLEUTELWOORDEN.has(uit.at(-1).w.toUpperCase())))) {
      uit.push({ s: 'getal', w: Number(getal[0].replace(',', '.')), p });
      i += getal[0].length;
      continue;
    }
    const op = t.slice(i, i + 2);
    if (['<=', '>=', '<>', '!=', '=='].includes(op)) { uit.push({ s: 'op', w: op, p }); i += 2; continue; }
    if ('=<>'.includes(c)) { uit.push({ s: 'op', w: c, p }); i += 1; continue; }
    if (c === '(' || c === ')' || c === ',') { uit.push({ s: c, w: c, p }); i += 1; continue; }
    const woord = t.slice(i).match(/^[\p{L}\p{N}_.]+/u);
    if (woord) { uit.push({ s: 'woord', w: woord[0], p }); i += woord[0].length; continue; }
    if (c === ';') { i += 1; continue; }
    throw new FilterFout(`Onbekend teken "${c}" op plek ${p + 1}.`, p);
  }
  return uit;
}

/**
 * Leest een voorwaarde. Lege tekst = geen filter (null).
 * @returns {object|null} boom van de voorwaarde
 * @throws {FilterFout}
 */
export function leesFilter(tekst) {
  const lijst = tokens(String(tekst ?? '').replace(/^\s*where\s+/i, ''));
  if (!lijst.length) return null;
  let n = 0;
  const kijk = () => lijst[n];
  const isWoord = (w, x = kijk()) => x?.s === 'woord' && x.w.toUpperCase() === w;
  const neem = () => lijst[n++];
  const verwacht = (s, uitleg) => {
    const x = neem();
    if (!x || x.s !== s) throw new FilterFout(`${uitleg}${x ? ` (bij "${x.w}", plek ${x.p + 1})` : ' (de voorwaarde houdt te vroeg op)'}.`, x?.p ?? -1);
    return x;
  };
  const operand = () => {
    const x = neem();
    if (!x) throw new FilterFout('Er ontbreekt een waarde aan het eind.', -1);
    if (x.s === 'tekst') return { t: 'waarde', w: x.w };
    if (x.s === 'getal') return { t: 'waarde', w: x.w };
    if (x.s === 'veld') return { t: 'veld', naam: x.w };
    if (x.s === 'woord') {
      const u = x.w.toUpperCase();
      if (u === 'NULL') return { t: 'waarde', w: null };
      if (u === 'TRUE' || u === 'FALSE') return { t: 'waarde', w: u === 'TRUE' };
      if (SLEUTELWOORDEN.has(u)) throw new FilterFout(`Hier wordt een veld of waarde verwacht, niet "${x.w}" (plek ${x.p + 1}).`, x.p);
      return { t: 'veld', naam: x.w };
    }
    throw new FilterFout(`Hier wordt een veld of waarde verwacht, niet "${x.w}" (plek ${x.p + 1}).`, x.p);
  };
  const vergelijking = () => {
    if (kijk()?.s === '(') {
      neem();
      const binnen = of();
      verwacht(')', 'Er ontbreekt een sluithaakje )');
      return binnen;
    }
    const links = operand();
    const x = kijk();
    if (!x || x.s === ')' || isWoord('AND') || isWoord('OR')) return { t: 'waar', a: links }; // los veld: "heeft een waarde"
    let niet = false;
    if (isWoord('NOT')) { neem(); niet = true; }
    if (isWoord('LIKE') || isWoord('ILIKE')) {
      neem();
      return { t: 'like', a: links, b: operand(), niet };
    }
    if (isWoord('IN')) {
      neem();
      verwacht('(', 'Na IN hoort een lijst tussen haakjes, bijv. IN (\'a\', \'b\')');
      const lijstje = [operand()];
      while (kijk()?.s === ',') { neem(); lijstje.push(operand()); }
      verwacht(')', 'De lijst na IN wordt niet afgesloten met )');
      return { t: 'in', a: links, lijst: lijstje, niet };
    }
    if (isWoord('BETWEEN')) {
      neem();
      const van = operand();
      if (!isWoord('AND')) throw new FilterFout('Na BETWEEN hoort: waarde AND waarde.', kijk()?.p ?? -1);
      neem();
      return { t: 'tussen', a: links, van, tot: operand(), niet };
    }
    if (niet) throw new FilterFout(`Na NOT wordt LIKE, IN of BETWEEN verwacht (plek ${x.p + 1}).`, x.p);
    if (isWoord('IS')) {
      neem();
      let isNiet = false;
      if (isWoord('NOT')) { neem(); isNiet = true; }
      if (!isWoord('NULL')) throw new FilterFout('Na IS hoort NULL of NOT NULL.', kijk()?.p ?? -1);
      neem();
      return { t: 'leeg', a: links, niet: isNiet };
    }
    if (x.s === 'op' && VERGELIJK.has(x.w)) {
      neem();
      return { t: 'vgl', op: x.w === '==' ? '=' : x.w === '!=' ? '<>' : x.w, a: links, b: operand() };
    }
    throw new FilterFout(`Onverwacht "${x.w}" op plek ${x.p + 1}. Gebruik bijv. =, <>, LIKE, IN of IS NULL.`, x.p);
  };
  const niet = () => {
    if (isWoord('NOT')) { neem(); return { t: 'niet', a: niet() }; }
    return vergelijking();
  };
  const en = () => {
    let a = niet();
    while (isWoord('AND')) { neem(); a = { t: 'en', a, b: niet() }; }
    return a;
  };
  function of() {
    let a = en();
    while (isWoord('OR')) { neem(); a = { t: 'of', a, b: en() }; }
    return a;
  }
  const boom = of();
  if (n < lijst.length) {
    const x = lijst[n];
    throw new FilterFout(`Onverwacht "${x.w}" op plek ${x.p + 1}. Vergeet je AND of OR?`, x.p);
  }
  return boom;
}

/** Alle veldnamen in een voorwaarde. */
export function veldenIn(boom) {
  const uit = new Set();
  const loop = (x) => {
    if (!x || typeof x !== 'object') return;
    if (x.t === 'veld') uit.add(x.naam);
    for (const v of Object.values(x)) if (Array.isArray(v)) v.forEach(loop); else if (v && typeof v === 'object') loop(v);
  };
  loop(boom);
  return [...uit];
}

const isLeeg = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');
const alsGetal = (v) => {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return NaN;
  const s = v.trim().replace(/\s/g, '');
  if (!/^-?\d+(?:[.,]\d+)?$/.test(s)) return NaN;
  return Number(s.replace(',', '.'));
};
const tekstVan = (v) => (typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v)).trim().toLocaleLowerCase('nl');

/** Vergelijkt twee waarden: als getal als dat kan, anders als tekst (hoofdletters maken niet uit). */
function vergelijk(a, b) {
  const x = alsGetal(a);
  const y = alsGetal(b);
  if (Number.isFinite(x) && Number.isFinite(y)) return x === y ? 0 : x < y ? -1 : 1;
  return tekstVan(a).localeCompare(tekstVan(b), 'nl', { numeric: true });
}

const likeRegex = (patroon) => new RegExp(`^${String(patroon).split('').map((c) => (c === '%' ? '.*' : c === '_' ? '.' : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('')}$`, 'is');

/**
 * Een filterfunctie uit een voorwaarde.
 * @param {string} tekst  de voorwaarde (leeg = alles)
 * @param {(record: any, veld: string) => any} waardeVan  haalt de waarde van een veld (onbekend veld → undefined)
 * @returns {(record: any) => boolean}
 * @throws {FilterFout}
 */
export function maakFilter(tekst, waardeVan) {
  const boom = leesFilter(tekst);
  if (!boom) return () => true;
  const likes = new Map();
  const waarde = (x, r) => (x.t === 'waarde' ? x.w : waardeVan(r, x.naam));
  const test = (x, r) => {
    switch (x.t) {
      case 'en': return test(x.a, r) && test(x.b, r);
      case 'of': return test(x.a, r) || test(x.b, r);
      case 'niet': return !test(x.a, r);
      case 'waar': { const v = waarde(x.a, r); return !isLeeg(v) && v !== false && tekstVan(v) !== 'false' && tekstVan(v) !== 'nee'; }
      case 'leeg': return isLeeg(waarde(x.a, r)) !== x.niet;
      case 'vgl': {
        const a = waarde(x.a, r);
        const b = waarde(x.b, r);
        if (isLeeg(a) || isLeeg(b)) return false; // NULL vergelijkt nooit (zoals in SQL); gebruik IS NULL
        const c = vergelijk(a, b);
        return x.op === '=' ? c === 0 : x.op === '<>' ? c !== 0 : x.op === '<' ? c < 0 : x.op === '>' ? c > 0 : x.op === '<=' ? c <= 0 : c >= 0;
      }
      case 'like': {
        const a = waarde(x.a, r);
        const p = waarde(x.b, r);
        if (isLeeg(a) || isLeeg(p)) return false;
        if (!likes.has(p)) likes.set(p, likeRegex(p));
        return likes.get(p).test(String(a).trim()) !== x.niet;
      }
      case 'in': {
        const a = waarde(x.a, r);
        if (isLeeg(a)) return false;
        return x.lijst.some((y) => { const b = waarde(y, r); return !isLeeg(b) && vergelijk(a, b) === 0; }) !== x.niet;
      }
      case 'tussen': {
        const a = waarde(x.a, r);
        const van = waarde(x.van, r);
        const tot = waarde(x.tot, r);
        if (isLeeg(a) || isLeeg(van) || isLeeg(tot)) return false;
        return (vergelijk(a, van) >= 0 && vergelijk(a, tot) <= 0) !== x.niet;
      }
      default: return false;
    }
  };
  return (r) => test(boom, r);
}

/** Controle zonder te filteren: { ok, fout, velden, onbekend } (onbekend = veldnamen die niet in `bekend` staan). */
export function controleer(tekst, bekend = []) {
  try {
    const boom = leesFilter(tekst);
    const velden = veldenIn(boom);
    const set = new Set(bekend.map((v) => String(v).toLocaleLowerCase('nl')));
    return { ok: true, leeg: !boom, fout: '', velden, onbekend: velden.filter((v) => !set.has(v.toLocaleLowerCase('nl'))) };
  } catch (fout) {
    return { ok: false, leeg: false, fout: fout.message, velden: [], onbekend: [] };
  }
}

/** Veldnaam voor in een voorwaarde: kaal als het kan, anders tussen "…". */
export function veldTekst(naam) {
  const s = String(naam);
  return /^[\p{L}_][\p{L}\p{N}_]*$/u.test(s) && !SLEUTELWOORDEN.has(s.toUpperCase()) ? s : `"${s.replace(/"/g, '""')}"`;
}

/** Waarde voor in een voorwaarde: getal als het een getal is, anders tussen '…'. */
export function waardeTekst(v) {
  const s = String(v ?? '').trim();
  return /^-?\d+(?:\.\d+)?$/.test(s) ? s : `'${s.replace(/'/g, "''")}'`;
}

/** De bewerkingen voor de knoppen, met uitleg in gewone taal. */
export const BEWERKINGEN = [
  { id: '=', label: 'is gelijk aan', waarde: true },
  { id: '<>', label: 'is niet gelijk aan', waarde: true },
  { id: 'bevat', label: 'bevat', waarde: true },
  { id: 'bevatniet', label: 'bevat niet', waarde: true },
  { id: 'begint', label: 'begint met', waarde: true },
  { id: 'eindigt', label: 'eindigt op', waarde: true },
  { id: 'in', label: 'is één van (komma ertussen)', waarde: true },
  { id: '>', label: 'is groter dan', waarde: true },
  { id: '>=', label: 'is groter dan of gelijk aan', waarde: true },
  { id: '<', label: 'is kleiner dan', waarde: true },
  { id: '<=', label: 'is kleiner dan of gelijk aan', waarde: true },
  { id: 'leeg', label: 'is leeg', waarde: false },
  { id: 'nietleeg', label: 'is niet leeg', waarde: false },
];

/** Eén regel uit de knoppen als voorwaarde: veld + bewerking + waarde. */
export function regel(veld, bewerking, waarde = '') {
  const v = veldTekst(veld);
  const w = String(waarde ?? '').trim();
  const like = (p) => `'${p.replace(/'/g, "''")}'`;
  switch (bewerking) {
    case 'bevat': return `${v} LIKE ${like(`%${w}%`)}`;
    case 'bevatniet': return `${v} NOT LIKE ${like(`%${w}%`)}`;
    case 'begint': return `${v} LIKE ${like(`${w}%`)}`;
    case 'eindigt': return `${v} LIKE ${like(`%${w}`)}`;
    case 'in': return `${v} IN (${w.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean).map(waardeTekst).join(', ')})`;
    case 'leeg': return `${v} IS NULL`;
    case 'nietleeg': return `${v} IS NOT NULL`;
    default: return `${v} ${bewerking} ${waardeTekst(w)}`;
  }
}

/** Voegt een regel toe aan een bestaande voorwaarde met AND of OR (met haakjes waar nodig). */
export function voegToe(bestaand, nieuw, met = 'AND') {
  const b = String(bestaand ?? '').trim();
  if (!b) return nieuw;
  let boom = null;
  try { boom = leesFilter(b); } catch { /* ongeldig: gewoon achteraan plakken */ }
  const anders = met === 'AND' ? 'of' : 'en';
  const haakjes = boom?.t === anders;
  return `${haakjes ? `(${b})` : b} ${met} ${nieuw}`;
}
