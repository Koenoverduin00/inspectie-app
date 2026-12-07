// Weersomstandigheden automatisch ophalen bij een inspectie: het actuele weer op de plek van het object (Open-Meteo,
// gratis en zonder account). Alleen een ruwe positie (afgerond op ca. 1 km) gaat de deur uit. Puur en testbaar.

export const BRON = 'https://api.open-meteo.com/v1/forecast';

/** Adres om het huidige weer op te vragen; coördinaten afgerond op 2 decimalen (ca. 1 km). */
export function weerUrl(lat, lng) {
  const r = (x) => Math.round(Number(x) * 100) / 100;
  return `${BRON}?latitude=${r(lat)}&longitude=${r(lng)}&current=weather_code,temperature_2m,wind_speed_10m&wind_speed_unit=kmh&timezone=auto`;
}

const SNEEUW = new Set([71, 73, 75, 77, 85, 86]);
const MIST = new Set([45, 48]);
const LICHTE_REGEN = new Set([51, 53, 55, 56, 57, 61, 80]);
const REGEN = new Set([63, 65, 66, 67, 81, 82, 95, 96, 99]);

/**
 * Van het antwoord van Open-Meteo naar een keuze uit de weerlijst van de app.
 * Volgorde: neerslag en mist gaan voor, dan harde wind (≥ 50 km/u, 7 Bft), dan vorst, dan bewolking, anders droog.
 * @returns {{ weer: string, temperatuur: number|null, wind: number|null } | null}
 */
export function weerUitAntwoord(antwoord) {
  const c = antwoord?.current;
  if (!c || c.weather_code == null) return null;
  const code = Number(c.weather_code);
  const t = c.temperature_2m == null ? null : Number(c.temperature_2m);
  const w = c.wind_speed_10m == null ? null : Number(c.wind_speed_10m);
  let weer = 'Droog';
  if (SNEEUW.has(code)) weer = 'Sneeuw';
  else if (MIST.has(code)) weer = 'Mist';
  else if (REGEN.has(code)) weer = 'Regen';
  else if (LICHTE_REGEN.has(code)) weer = 'Lichte regen';
  else if (w != null && w >= 50) weer = 'Harde wind';
  else if (t != null && t <= 0) weer = 'Vorst';
  else if (code === 2 || code === 3) weer = 'Bewolkt';
  return { weer, temperatuur: t, wind: w };
}

/** Korte tekst onder het veld, bijv. "Automatisch: 12 °C, wind 18 km/u". */
export function weerTekst(r) {
  if (!r) return '';
  const delen = [];
  if (r.temperatuur != null) delen.push(`${Math.round(r.temperatuur)} °C`);
  if (r.wind != null) delen.push(`wind ${Math.round(r.wind)} km/u`);
  return `Automatisch opgehaald${delen.length ? `: ${delen.join(', ')}` : ''}`;
}

/** Huidig weer op een plek ophalen; null bij geen internet of een fout (dan vult de inspecteur het zelf in). */
export async function haalWeer(lat, lng, { fetchFn = fetch, tijd = 6000 } = {}) {
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return null;
  const ctrl = new AbortController();
  const klok = setTimeout(() => ctrl.abort(), tijd);
  try {
    const res = await fetchFn(weerUrl(lat, lng), { signal: ctrl.signal });
    if (!res.ok) return null;
    return weerUitAntwoord(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(klok);
  }
}
