/**
 * Bebouwde-komgrens voor houtopstanden (bomen): ligt een boom binnen of buiten de bebouwde kom?
 * Van belang voor de vergunningcheck bij vellen: binnen de grens gelden de regels van de gemeente (omgevingsplan),
 * buiten de grens de provinciale regels voor houtopstanden (melding en herplantplicht).
 *
 * Er is geen landelijke kaart: de gemeente stelt de grens vast. De beheerder laadt het bestand van de gemeente in
 * (GeoJSON, Shapefile-zip of GeoPackage); de app bewaart de vlakken bij het project en rekent zelf (ook offline).
 */
import { inVlak } from './gis.js';

const rond = (c) => [Math.round(c[0] * 1e6) / 1e6, Math.round(c[1] * 1e6) / 1e6];
const zelfde = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];

/** Gesloten lijn → ring (een grens wordt soms als lijn aangeleverd). */
function ringUitLijn(lijn) {
  if (!Array.isArray(lijn) || lijn.length < 4) return null;
  const r = lijn.map(rond);
  return zelfde(r[0], r[r.length - 1]) ? r : null;
}

/**
 * Lagen uit gis.leesBestand → { geometrie: MultiPolygon, vlakken, overgeslagen }.
 * Vlakken worden overgenomen, gesloten lijnen worden vlakken, al het andere telt als overgeslagen.
 */
export function uitLagen(lagen) {
  const polys = [];
  let overgeslagen = 0;
  const neem = (g) => {
    if (!g) { overgeslagen++; return; }
    if (g.type === 'Polygon') polys.push(g.coordinates.map((ring) => ring.map(rond)));
    else if (g.type === 'MultiPolygon') for (const p of g.coordinates) polys.push(p.map((ring) => ring.map(rond)));
    else if (g.type === 'LineString') { const r = ringUitLijn(g.coordinates); if (r) polys.push([r]); else overgeslagen++; }
    else if (g.type === 'MultiLineString') for (const l of g.coordinates) { const r = ringUitLijn(l); if (r) polys.push([r]); else overgeslagen++; }
    else if (g.type === 'GeometryCollection') g.geometries.forEach(neem);
    else overgeslagen++;
  };
  for (const laag of lagen ?? []) for (const f of laag.features ?? []) neem(f.geometry);
  if (!polys.length) throw new Error('Geen vlakken gevonden. De bebouwde-komgrens moet als vlak (of gesloten lijn) in het bestand staan.');
  return { geometrie: { type: 'MultiPolygon', coordinates: polys }, vlakken: polys.length, overgeslagen };
}

/** 'binnen' | 'buiten' | null (geen grens ingesteld of geen locatie). */
export function ligging(komgrens, lat, lng) {
  if (!komgrens?.geometrie || lat === '' || lat == null || lng === '' || lng == null) return null;
  const x = Number(lng); const y = Number(lat);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return inVlak([x, y], komgrens.geometrie) ? 'binnen' : 'buiten';
}

/** Gaat het om een boom of houtopstand? (op objecttype) */
export const isBoom = (o) => /boom|bomen|beplanting|houtopstand|houtwal|singel|bosplantsoen|\bbos\b/i.test(`${o?.type ?? ''}`);

export const LIGGING_TEKST = { binnen: 'Binnen de bebouwde kom', buiten: 'Buiten de bebouwde kom' };

/** Korte uitleg voor de vergunningcheck bij vellen. */
export function vergunningTekst(l) {
  if (l === 'binnen') return 'Vellen binnen de bebouwde kom: de regels van de gemeente gelden (omgevingsplan, voorheen kapverordening/APV). Controleer of een omgevingsvergunning voor het vellen nodig is.';
  if (l === 'buiten') return 'Vellen buiten de bebouwde kom: de provinciale regels voor houtopstanden gelden (omgevingsverordening): meestal een melding vooraf en een herplantplicht. Controleer ook of de gemeente een vergunning eist.';
  return '';
}

/** Telling voor een lijst objecten: { binnen: [ids], buiten: [ids], onbekend: [ids] }. */
export function verdeel(komgrens, objecten) {
  const uit = { binnen: [], buiten: [], onbekend: [] };
  for (const o of objecten) uit[ligging(komgrens, o.lat, o.lng) ?? 'onbekend'].push(o.id);
  return uit;
}

/** Grootte van de opgeslagen grens (aantal punten), voor de melding bij inladen. */
export const aantalPunten = (komgrens) => (komgrens?.geometrie?.coordinates ?? []).reduce((t, p) => t + p.reduce((s, r) => s + r.length, 0), 0);
