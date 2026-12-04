// Stuurinformatie voor het dashboard (puur, testbaar): ligt een ronde op schema, hoeveel werk is er per week
// uitgevoerd, en wat staat er de komende tijd te starten.
import { dagNr, isoVan, maandag, weeknummer, periode } from './planning.js';

/**
 * Schema-signaal van een ronde: verwachte voortgang (verstreken deel van de periode) tegenover de werkelijke.
 * @param {object} r            ronde (start, eind, status)
 * @param {{ totaal: number, percentage: number, open: string[] }} vg  voortgang van de ronde
 * @param {string} vandaagIso
 */
export function schema(r, vg, vandaagIso) {
  const p = periode(r);
  const vandaag = dagNr(vandaagIso);
  const werkelijk = vg?.percentage ?? 0;
  const resterendObj = vg?.open?.length ?? 0;
  if (r.status === 'afgerond') return { signaal: 'afgerond', verwacht: 100, werkelijk, resterendObj, resterendDagen: 0, tempo: 0 };
  if (!p) return { signaal: 'ongepland', verwacht: null, werkelijk, resterendObj, resterendDagen: null, tempo: null };
  const duur = p.eind - p.start + 1;
  // Verwacht: het deel van de periode dat tot en met gisteren verstreken is (op de startdag nog 0%).
  const verstreken = Math.min(duur, Math.max(0, vandaag - p.start));
  const verwacht = Math.round((verstreken / duur) * 100);
  const resterendDagen = Math.max(0, p.eind - vandaag + 1);
  const tempo = resterendDagen ? Math.ceil((resterendObj / resterendDagen) * 10) / 10 : resterendObj;
  let signaal;
  if (vandaag < p.start) signaal = 'nog niet gestart';
  else if (vandaag > p.eind && werkelijk < 100) signaal = 'te laat';
  else if (verwacht - werkelijk > 25) signaal = 'flinke achterstand';
  else if (verwacht - werkelijk > 10) signaal = 'achter';
  else signaal = 'op schema';
  return { signaal, verwacht, werkelijk, resterendObj, resterendDagen, tempo };
}

export const SIGNAAL = {
  'op schema': { klasse: 'afgerond', ernst: 0 },
  'nog niet gestart': { klasse: 'gepland', ernst: 1 },
  ongepland: { klasse: '', ernst: 1 },
  achter: { klasse: 'binnenkort', ernst: 2 },
  'flinke achterstand': { klasse: 'verlopen', ernst: 3 },
  'te laat': { klasse: 'verlopen', ernst: 4 },
  afgerond: { klasse: 'afgerond', ernst: -1 },
};

/** Uitgevoerde werkzaamheden per week (laatste n weken, t/m de huidige). */
export function perWeek(werkzaamheden, vandaagIso, weken = 8) {
  const deze = maandag(dagNr(vandaagIso));
  const lijst = Array.from({ length: weken }, (_, i) => {
    const van = deze - (weken - 1 - i) * 7;
    return { van: isoVan(van), week: weeknummer(van), aantal: 0, uren: 0 };
  });
  for (const w of werkzaamheden) {
    const d = dagNr(w.datum);
    if (d === null) continue;
    const i = weken - 1 - Math.floor((deze - maandag(d)) / 7);
    if (i < 0 || i >= weken) continue;
    lijst[i].aantal += 1;
    lijst[i].uren += Number(w.uren) || 0;
  }
  return lijst;
}

/** Tellen per sleutel, gesorteerd van groot naar klein. */
export function telPer(lijst, sleutel) {
  const m = new Map();
  for (const x of lijst) {
    const k = sleutel(x) || '(onbekend)';
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'nl'));
}

/** Rondes die binnen n dagen starten en nog niet actief zijn. */
export function startBinnenkort(rondes, vandaagIso, dagen = 14) {
  const v = dagNr(vandaagIso);
  return rondes.filter((x) => x.r.status === 'gepland' && x.r.start && dagNr(x.r.start) <= v + dagen)
    .sort((a, b) => String(a.r.start).localeCompare(String(b.r.start)));
}

/**
 * Indeling van een eigen dashboard: [{ id, breed }] in volgorde. Onbekende of dubbele blokken vallen weg;
 * zonder geldige eigen indeling geldt de standaard.
 * @param {any} opgeslagen       eigen indeling (of null)
 * @param {{id: string, breed?: boolean}[]} standaard
 * @param {string[]} beschikbaar ids van de blokken die er (voor deze gebruiker) zijn
 */
export function indeling(opgeslagen, standaard, beschikbaar) {
  const mag = new Set(beschikbaar);
  const schoon = (lijst) => {
    const gezien = new Set();
    return (Array.isArray(lijst) ? lijst : []).filter((b) => b && mag.has(b.id) && !gezien.has(b.id) && gezien.add(b.id))
      .map((b) => ({ id: b.id, breed: Boolean(b.breed), ...(b.opties && typeof b.opties === 'object' ? { opties: b.opties } : {}) }));
  };
  const eigen = schoon(opgeslagen);
  return eigen.length ? eigen : schoon(standaard);
}

/** Verplaatst een blok in de indeling (naar positie van doel, of omhoog/omlaag). */
export function verplaats(lijst, id, { naar = null, stap = 0 } = {}) {
  const i = lijst.findIndex((b) => b.id === id);
  if (i < 0) return lijst;
  const kopie = [...lijst];
  const [blok] = kopie.splice(i, 1);
  let j;
  if (naar) {
    j = kopie.findIndex((b) => b.id === naar);
    if (j < 0) return lijst;
    if (i <= j) j += 1; // naar beneden: na het doel
  } else j = Math.max(0, Math.min(kopie.length, i + stap));
  kopie.splice(j, 0, blok);
  return kopie;
}

/**
 * Status van een object over de gekozen werkpakketten heen: open als het in één ervan nog open is, anders
 * overgeslagen, anders gedaan. null = het object zit in geen van de gekozen pakketten.
 * @param {string} objectId
 * @param {{gedaan: Map, overgeslagen: Map, open: string[]}[]} voortgangen  de rondes die meetellen
 */
export function objectStatusInPakketten(objectId, voortgangen) {
  let in_ = false;
  let over = false;
  let gedaan = false;
  let deels = false;
  let afgekeurd = false;
  let wacht = false;
  for (const vg of voortgangen) {
    // Afgekeurd (met eigen kleur) gaat voor: dat moet opnieuw.
    if (vg.afgekeurd?.has(objectId) && !vg.gedaan.has(objectId)) { if (vg.afgekeurdKleur === false) return 'open'; afgekeurd = true; continue; }
    if (vg.open.includes(objectId) && !vg.deels?.has(objectId)) return 'open';
    if (vg.deels?.has(objectId)) { deels = true; continue; }
    if (vg.wacht?.has(objectId)) { wacht = true; continue; }
    if (vg.overgeslagen.has(objectId)) { in_ = true; over = true; } else if (vg.gedaan.has(objectId)) { in_ = true; gedaan = true; }
  }
  if (afgekeurd) return 'afgekeurd';
  if (deels) return 'deels';
  if (wacht) return 'ingediend';
  if (!in_) return null;
  return over ? 'overgeslagen' : gedaan ? 'gedaan' : null;
}

// ---------------------------------------------------------------------------
// Kerncijfers: tegels om zelf te kiezen. voor = 'beide' (ook de opdrachtgever) of 'opdrachtnemer' (alleen intern).
// functie = alleen als die functie in het project aan staat (zie functies.js).
// ---------------------------------------------------------------------------
export const TEGELGROEPEN = ['Planning', 'Uitvoering', 'Inspectie en areaal', 'Storingen en gebreken', 'Flora en fauna', 'Koppelschema'];
export const TEGELS = {
  lopendeRondes: { label: 'Lopende rondes', groep: 'Planning', uitleg: 'Rondes die nu actief zijn.', voor: 'beide' },
  achter: { label: 'Achter op schema', groep: 'Planning', uitleg: 'Actieve rondes die achterlopen op de planning.', voor: 'beide' },
  voortgang: { label: 'Voortgang lopende rondes', groep: 'Planning', uitleg: 'Deel van de objecten in de actieve rondes dat klaar is.', voor: 'beide' },
  startBinnenkort: { label: 'Start binnen 14 dagen', groep: 'Planning', uitleg: 'Rondes die binnenkort beginnen.', voor: 'beide' },
  afgerond: { label: 'Rondes afgerond (60 dagen)', groep: 'Planning', uitleg: 'Rondes die de afgelopen 60 dagen zijn afgerond.', voor: 'beide' },
  werkWeek: { label: 'Werk deze week', groep: 'Uitvoering', uitleg: 'Geregistreerde werkzaamheden deze week.', voor: 'beide' },
  werk30: { label: 'Werk (30 dagen)', groep: 'Uitvoering', uitleg: 'Geregistreerde werkzaamheden de afgelopen 30 dagen.', voor: 'beide' },
  urenWeek: { label: 'Uren deze week', groep: 'Uitvoering', uitleg: 'Bestede uren deze week.', voor: 'opdrachtnemer' },
  vervolg: { label: 'Vervolg nodig', groep: 'Uitvoering', uitleg: 'Werkzaamheden waarbij nog een vervolg nodig is.', voor: 'opdrachtnemer' },
  overgeslagen: { label: 'Overgeslagen (30 dagen)', groep: 'Uitvoering', uitleg: 'Objecten die de afgelopen 30 dagen zijn overgeslagen.', voor: 'opdrachtnemer' },
  afgekeurd: { label: 'Afgekeurd – opnieuw doen', groep: 'Uitvoering', uitleg: 'Registraties die zijn afgekeurd en opnieuw moeten.', voor: 'opdrachtnemer' },
  teBeoordelen: { label: 'Te beoordelen', groep: 'Uitvoering', uitleg: 'Ingediende registraties die op goedkeuring wachten.', voor: 'opdrachtnemer' },
  maatregelen: { label: 'Open maatregelen', groep: 'Inspectie en areaal', uitleg: 'Maatregelen uit inspecties die nog open staan.', voor: 'beide' },
  direct: { label: 'Directe maatregelen', groep: 'Inspectie en areaal', uitleg: 'Open maatregelen met urgentie direct.', voor: 'beide' },
  raming: { label: 'Raming open maatregelen', groep: 'Inspectie en areaal', uitleg: 'Opgetelde kostenraming van de open maatregelen.', voor: 'opdrachtnemer' },
  inspectieVerlopen: { label: 'Inspectie verlopen', groep: 'Inspectie en areaal', uitleg: 'Objecten waarvan de volgende inspectie over tijd is.', voor: 'beide' },
  inspecties30: { label: 'Inspecties (30 dagen)', groep: 'Inspectie en areaal', uitleg: 'Afgeronde schouwen en inspecties de afgelopen 30 dagen.', voor: 'beide' },
  objecten: { label: 'Objecten in beheer', groep: 'Inspectie en areaal', uitleg: 'Objecten in het project (zonder objecten buiten scope).', voor: 'beide' },
  storingenOpen: { label: 'Open storingen en gebreken', groep: 'Storingen en gebreken', uitleg: 'Meldingen die open of in behandeling zijn.', voor: 'beide', functie: 'storingen' },
  storingenDirect: { label: 'Urgente storingen', groep: 'Storingen en gebreken', uitleg: 'Open meldingen met urgentie direct.', voor: 'beide', functie: 'storingen' },
  zonderVrijgave: { label: 'Zonder geldige vrijgave', groep: 'Flora en fauna', uitleg: 'Objecten in werkpakketten met vrijgaveplicht zonder geldige vrijgave.', voor: 'opdrachtnemer', functie: 'ecologie' },
  doorzetbak: { label: 'In de doorzetbak', groep: 'Koppelschema', uitleg: 'Gebreken uit schouwen die wachten op een besluit.', voor: 'opdrachtnemer', functie: 'koppelschema' },
};
export const STANDAARD_TEGELS = ['lopendeRondes', 'achter', 'werkWeek', 'maatregelen', 'inspectieVerlopen', 'teBeoordelen'];
export const STANDAARD_TEGELS_OPDRACHTGEVER = ['voortgang', 'achter', 'werk30', 'maatregelen', 'direct', 'inspectieVerlopen'];

/** Mag deze tegel in deze weergave en dit project? niet = ids die hier sowieso niet kunnen (bijv. geen recht, uren uit). */
export function tegelMag(id, { rol = 'opdrachtnemer', aan = () => true, niet = [] } = {}) {
  const t = TEGELS[id];
  return Boolean(t) && !(rol === 'opdrachtgever' && t.voor === 'opdrachtnemer') && (!t.functie || aan(t.functie)) && !niet.includes(id);
}
/** De tegels die je ziet: je eigen keuze (of de standaard voor de weergave), zonder wat hier niet mag. */
export function zichtbareTegels({ gekozen = null, rol = 'opdrachtnemer', aan, niet } = {}) {
  const lijst = Array.isArray(gekozen) ? gekozen : rol === 'opdrachtgever' ? STANDAARD_TEGELS_OPDRACHTGEVER : STANDAARD_TEGELS;
  return lijst.filter((id) => tegelMag(id, { rol, aan, niet }));
}
/** Tegels om uit te kiezen, per groep, in catalogusvolgorde. */
export function kiesbareTegels({ rol, aan, niet } = {}) {
  return TEGELGROEPEN.map((groep) => [groep, Object.keys(TEGELS).filter((id) => TEGELS[id].groep === groep && tegelMag(id, { rol, aan, niet }))]).filter(([, ids]) => ids.length);
}
/** Een tegel aan- of uitzetten in de keuze (volgorde blijft; nieuw komt achteraan). */
export function wisselTegel(huidig, id, aanzetten) {
  const lijst = [...huidig];
  if (aanzetten && !lijst.includes(id)) lijst.push(id);
  if (!aanzetten) return lijst.filter((x) => x !== id);
  return lijst;
}
