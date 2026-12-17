// Conflicten: twee toestellen wijzigen (offline) dezelfde registratie. Vroeger won de laatste en verdween de andere
// wijziging zonder melding. Nu gaan bij versturen beide versies mee: de eigen versie wordt opgeslagen en de andere
// versie(s) komen in record.conflict.versies. Iedereen ziet daarna een melding en kiest per veld welke waarde blijft.
// Puur rekenwerk (geen opslag of netwerk), zodat het goed te testen is.

/** Tabellen met conflictcontrole: registraties en wat mensen met de hand wijzigen. */
export const STORES = ['werkzaamheden', 'inspecties', 'meldingen', 'vrijgaven', 'taken', 'objecten', 'overgeslagen'];

/** Velden die niet tot de inhoud horen (tijden, sync-administratie). */
const META = new Set(['id', 'projectId', 'gewijzigd', 'gewijzigdDoor', 'aangemaakt', '_basis', 'conflict', 'sync_tijd',
  // Administratie die bij elke opslag meeverandert (opnieuw ingediend); gaat mee met de gekozen versie.
  'beoordeling',
  // Aantekeningen worden altijd samengevoegd (metAantekeningen), nooit als conflict gezien.
  'aantekeningen']);

/** De inhoud van een record, zonder administratie. */
export function inhoud(rec) {
  return Object.fromEntries(Object.entries(rec ?? {}).filter(([k, v]) => !META.has(k) && v !== undefined));
}

/** Stabiele tekst van een waarde (sleutels gesorteerd), om te vergelijken. */
export function vast(v) {
  if (Array.isArray(v)) return `[${v.map(vast).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${vast(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

/** Verschilt de inhoud van twee versies? */
export const verschilt = (a, b) => vast(inhoud(a)) !== vast(inhoud(b));

/**
 * Is er een conflict? Ja als de server intussen een andere versie heeft dan die waarop de eigen wijziging is
 * gebaseerd, en die versie inhoudelijk anders is.
 * @param {object} lokaal  eigen record (met _basis)
 * @param {{ gewijzigd: string, verwijderd?: boolean, data: object }|null} server  huidige rij op de server
 */
/**
 * Zelfde tijdstip? De server geeft tijden terug als "2026-12-02T10:00:00.123+00:00", de app bewaart
 * "2026-12-02T10:00:00.123Z": als tekst verschillend, als tijdstip gelijk. Daarom vergelijken op het tijdstip.
 */
export function zelfdeTijd(a, b) {
  if (a === b) return true;
  const ta = Date.parse(a ?? '');
  const tb = Date.parse(b ?? '');
  return Number.isFinite(ta) && ta === tb;
}

export function isConflict(lokaal, server) {
  if (!server || typeof lokaal?._basis !== 'string') return false; // nieuw, of onbekend waarop gebaseerd
  if (zelfdeTijd(server.gewijzigd, lokaal._basis) || zelfdeTijd(server.gewijzigd, lokaal.gewijzigd)) return false;
  if (server.verwijderd) return true; // op een ander toestel verwijderd
  return verschilt(lokaal, server.data);
}

/**
 * Aantekeningen (een lijst met id's, alleen toevoegen) van twee versies samengevoegd. Zo gaat een aantekening van een
 * ander toestel nooit verloren en geeft alleen een nieuwe aantekening geen conflict. Gewijzigd wordt 'nu' als er iets
 * bij kwam, zodat de samengevoegde versie wint.
 */
export function metAantekeningen(lokaal, serverData, { nu = new Date().toISOString() } = {}) {
  const eigen = lokaal?.aantekeningen ?? [];
  const ids = new Set(eigen.map((x) => x.id));
  const extra = (serverData?.aantekeningen ?? []).filter((x) => x?.id && !ids.has(x.id));
  if (!extra.length) return lokaal;
  return { ...lokaal, aantekeningen: [...eigen, ...extra].sort((x, y) => String(x.op ?? '').localeCompare(String(y.op ?? ''))), gewijzigd: nu };
}

/**
 * De eigen versie met de andere versie erbij bewaard. Eerdere (nog niet opgeloste) versies blijven ook bewaard.
 * gewijzigd wordt 'nu', zodat de server deze versie accepteert en alle toestellen haar overnemen.
 */
export function metConflict(lokaal, server, { nu = new Date().toISOString(), door = '' } = {}) {
  const versie = server.verwijderd
    ? { gewijzigd: server.gewijzigd, door: '', verwijderd: true, data: null }
    : { gewijzigd: server.gewijzigd, door: server.data?.gewijzigdDoor ?? '', data: inhoud(server.data) };
  const eerder = [...(lokaal.conflict?.versies ?? []), ...(server.data?.conflict?.versies ?? [])];
  const versies = [...eerder, versie].filter((v, i, l) => l.findIndex((x) => x.gewijzigd === v.gewijzigd && vast(x.data) === vast(v.data)) === i)
    // een versie gelijk aan de eigen inhoud is geen conflict
    .filter((v) => v.verwijderd || vast(v.data) !== vast(inhoud(lokaal)));
  const { _basis, ...rest } = lokaal;
  if (!versies.length) return { ...rest, gewijzigd: nu };
  return { ...rest, gewijzigd: nu, conflict: { versies, ontdekt: lokaal.conflict?.ontdekt ?? nu, door } };
}

/**
 * Verschillen per veld tussen de huidige (eigen) versie en een andere versie.
 * @returns {{ veld: string, huidig: any, ander: any }[]}
 */
export function verschillen(huidig, ander) {
  const a = inhoud(huidig);
  const b = ander ?? {};
  const velden = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !META.has(k));
  return velden.filter((k) => vast(a[k]) !== vast(b[k])).map((veld) => ({ veld, huidig: a[veld], ander: b[veld] }));
}

/**
 * Het conflict oplossen: per veld de gekozen waarde ('huidig' of 'ander', standaard huidig), conflict weg.
 * @param {object} rec  het record met conflict
 * @param {number} n  welke andere versie (index in conflict.versies)
 * @param {Record<string, 'huidig'|'ander'|'beide'>} keuzes
 */
export function oplossen(rec, n, keuzes = {}, { nu = new Date().toISOString(), door = '' } = {}) {
  const versie = rec.conflict?.versies?.[n];
  const uit = { ...rec, gewijzigd: nu, gewijzigdDoor: door || rec.gewijzigdDoor };
  if (versie?.data) {
    for (const { veld, huidig, ander } of verschillen(rec, versie.data)) {
      if (keuzes[veld] === 'beide' && kanBeide(huidig, ander)) uit[veld] = beide(huidig, ander);
      else if (keuzes[veld] === 'ander') { if (ander === undefined) delete uit[veld]; else uit[veld] = ander; }
    }
  }
  const rest = (rec.conflict?.versies ?? []).filter((_, i) => i !== n);
  if (rest.length) uit.conflict = { ...rec.conflict, versies: rest };
  else delete uit.conflict;
  delete uit._basis;
  return uit;
}

/** Kunnen beide waarden samen? Lijsten (bijv. foto's) en teksten. */
export const kanBeide = (a, b) => (Array.isArray(a) || Array.isArray(b) || a === undefined || b === undefined)
  ? Array.isArray(a) && Array.isArray(b) && a.length > 0 && b.length > 0 // beide lijsten met inhoud (bijv. foto's van beide toestellen)
  : typeof a === 'string' && typeof b === 'string' && a.trim() !== '' && b.trim() !== '';
/** Beide waarden samen: lijsten zonder dubbele, teksten onder elkaar. */
export function beide(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) {
    const lijst = [...(a ?? []), ...(b ?? [])];
    return lijst.filter((x, i) => lijst.findIndex((y) => vast(y) === vast(x)) === i);
  }
  return [a, b].filter(Boolean).join('\n\n');
}

/** Leesbare naam van een veld. */
export const VELDNAMEN = {
  omschrijving: 'Omschrijving', datum: 'Datum', eindDatum: 'Einddatum', soort: 'Soort', status: 'Status', uitvoerder: 'Uitvoerder',
  inspecteur: 'Inspecteur', materiaal: 'Materiaal', vervolg: 'Vervolg', uren: 'Uren', inzet: 'Inzet', fotoIds: "Foto's", gebreken: 'Gebreken',
  maatregelen: 'Maatregelen', samenvatting: 'Samenvatting', extra: 'Extra velden', score: 'Score', weer: 'Weer', naam: 'Naam', code: 'Code',
  type: 'Type', melding: 'Melding', urgentie: 'Urgentie', referentie: 'Referentie', toelichting: 'Toelichting', reden: 'Reden', titel: 'Titel',
  deadline: 'Deadline', prioriteit: 'Prioriteit', toegewezenAan: 'Toegewezen aan', geometrie: 'Ligging', kenmerken: 'Kenmerken', locatie: 'Locatie',
  storing: 'Storing', beoordeling: 'Beoordeling', hoeveelheden: 'Hoeveelheden', besluit: 'Besluit', onderdelen: 'Onderdelen',
};
export const veldNaam = (k) => VELDNAMEN[k] ?? k;

/** Korte tekst van een waarde voor op het scherm. */
export function waardeTekst(v) {
  if (v === undefined || v === null || v === '') return '–';
  if (typeof v === 'boolean') return v ? 'ja' : 'nee';
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return `${v.slice(8, 10)}-${v.slice(5, 7)}-${v.slice(0, 4)} ${v.slice(11, 16)}`;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return `${v.slice(8, 10)}-${v.slice(5, 7)}-${v.slice(0, 4)}`;
  if (Array.isArray(v)) return v.length ? `${v.length} ${v.length === 1 ? 'item' : 'items'}${v.every((x) => typeof x === 'string' && x.length < 40) ? `: ${v.slice(0, 4).join(', ')}${v.length > 4 ? ', …' : ''}` : ''}` : 'geen';
  if (typeof v === 'object') return Object.entries(v).filter(([, x]) => x !== null && x !== '' && typeof x !== 'object').slice(0, 4).map(([k, x]) => `${k}: ${x}`).join(' · ') || '(gegevens)';
  return String(v);
}

/** Velden van een GIS-object die alleen de koppeling met de decompositie vastleggen (beheer: de nieuwste wint). */
export const KOPPELVELDEN = new Set(['decomp', 'decompMeer']);

/**
 * Is deze andere versie geen echt conflict? Bij GIS-objecten tellen verschillen in alleen de koppeling met de
 * decompositie niet (die wordt in één keer voor duizenden objecten bijgewerkt), en punten die de app zelf uit de
 * x/y van de decompositie maakt (decompXY) ook niet. Ook versies die inhoudelijk gelijk zijn aan de eigen versie niet.
 */
export function onterechteVersie(store, rec, versie) {
  if (!versie) return true;
  if (!versie.verwijderd && versie.data && !verschillen(rec, versie.data).length) return true;
  if (store !== 'objecten') return false;
  if (rec.decompXY) return true;
  return !versie.verwijderd && Boolean(versie.data) && verschillen(rec, versie.data).every((v) => KOPPELVELDEN.has(v.veld));
}

/**
 * Record zonder de onterechte conflictversies, of null als er niets verandert.
 * gewijzigd wordt 'nu', zodat de opgeschoonde versie bij alle toestellen aankomt.
 */
export function zonderOnterecht(store, rec, { nu = new Date().toISOString() } = {}) {
  const versies = rec?.conflict?.versies ?? [];
  if (!versies.length) return null;
  const blijft = versies.filter((v) => !onterechteVersie(store, rec, v));
  if (blijft.length === versies.length) return null;
  const { _basis, conflict, ...rest } = rec;
  return blijft.length ? { ...rest, gewijzigd: nu, conflict: { ...conflict, versies: blijft } } : { ...rest, gewijzigd: nu };
}
