// Werksoorten per project: de keuzelijst voor "soort werk". Standaard de lijst uit catalogus.js; bij het inrichten
// van een project aan te passen. Puur: geen DOM, geen opslag.
import { WERKSOORTEN } from './catalogus.js';

export const STANDAARD = WERKSOORTEN;

/** Opschonen: spaties weg, lege regels weg, dubbele (ongeacht hoofdletters) weg; volgorde blijft. */
export function schoon(lijst) {
  const gezien = new Set();
  return (Array.isArray(lijst) ? lijst : []).map((x) => String(x ?? '').replace(/\s+/g, ' ').trim())
    .filter((x) => x && !gezien.has(x.toLowerCase()) && gezien.add(x.toLowerCase()));
}

/** De werksoorten van een project: eigen lijst, of de standaardlijst als die (nog) niet is ingesteld. */
export function vanProject(p) {
  const eigen = schoon(p?.werksoorten);
  return eigen.length ? eigen : [...STANDAARD];
}

/** Is de lijst bij het inrichten bewust vastgesteld? */
export const ingesteld = (p) => Array.isArray(p?.werksoorten) && schoon(p.werksoorten).length > 0;

/** Werksoorten van een werkpakket (pakket zelf, afroep en rondes). */
export function vanPakket(p) {
  return [p?.werksoort, p?.afroepWerksoort, ...(p?.rondes ?? []).map((r) => r?.werksoort)].filter(Boolean);
}

/** Hoe vaak wordt elke werksoort gebruikt? Map naam → { werk, pakketten }. */
export function gebruik({ werkzaamheden = [], pakketten = [] } = {}) {
  const m = new Map();
  const tel = (naam, sleutel) => { if (!naam) return; const x = m.get(naam) ?? { werk: 0, pakketten: 0 }; x[sleutel] += 1; m.set(naam, x); };
  for (const w of werkzaamheden) tel(w?.soort, 'werk');
  for (const p of pakketten) for (const n of new Set(vanPakket(p))) tel(n, 'pakketten');
  return m;
}

/** Een werkpakket met een hernoemde werksoort (of null als er niets verandert). */
export function hernoemInPakket(p, oud, nieuw) {
  if (!oud || oud === nieuw || !vanPakket(p).includes(oud)) return null;
  const r = { ...p };
  if (r.werksoort === oud) r.werksoort = nieuw;
  if (r.afroepWerksoort === oud) r.afroepWerksoort = nieuw;
  if (Array.isArray(r.rondes)) r.rondes = r.rondes.map((x) => (x?.werksoort === oud ? { ...x, werksoort: nieuw } : x));
  return r;
}

/** Keuzelijst voor een formulier: de projectlijst, plus de huidige waarde als die er (niet meer) in staat. */
export function keuzes(lijst, huidig = '') {
  return huidig && !lijst.includes(huidig) ? [...lijst, huidig] : lijst;
}

/** Werksoorten waarbij je de exacte locatie (bijv. de schade) zelf intekent; standaard bij geen enkele. */
export function intekenSoorten(p) {
  return schoon(p?.werksoortIntekenen);
}

/** Mag/moet je bij dit werkpakket de locatie zelf intekenen? (Een van de werksoorten van het pakket staat op intekenen.) */
export function pakketIntekenen(project, pakket) {
  const aan = new Set(intekenSoorten(project).map((x) => x.toLowerCase()));
  return aan.size > 0 && vanPakket(pakket).some((s) => aan.has(String(s).toLowerCase()));
}
