// Content-Security-Policy in index.html bijwerken: de hashes van de inline scripts (thema, inlogscherm, importmap)
// veranderen bij elke versie (importmap met ?v=NNN). Draai na elke versieverhoging: node scripts/csp.mjs
// (npm test controleert dat de CSP klopt, zie tests/csp.test.js).
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

/** Bronnen buiten de app zelf. Alleen wat de app echt gebruikt. */
export const BRONNEN = {
  // Supabase (opslag, inloggen, foto's); eigen Supabase-adres per apparaat kan ook een *.supabase.co zijn.
  supabase: ['https://*.supabase.co', 'wss://*.supabase.co'],
  // Kaarten en kilometrering (PDOK), OpenStreetMap-achtergrond, Digigids-voorbeeldfoto's (STOWA).
  kaart: ['https://service.pdok.nl', 'https://tile.openstreetmap.org'],
  digigids: ['https://digigids.stowa.nl'],
  // Weersomstandigheden automatisch invullen bij een inspectie (Open-Meteo, zonder account).
  weer: ['https://api.open-meteo.com'],
};

export function inlineHashes(html) {
  return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
}

export function maakCsp(html) {
  const { supabase, kaart, digigids, weer } = BRONNEN;
  return [
    "default-src 'self'",
    // Alleen eigen scripts en de inline scripts van index.html (op hash). wasm-unsafe-eval: sql.js (GeoPackage inlezen).
    `script-src 'self' 'wasm-unsafe-eval' ${inlineHashes(html).join(' ')}`,
    // Stijlen: style-attributen worden veel gebruikt (kleuren, breedtes); dit kan geen code uitvoeren.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${[...kaart, ...digigids, 'https://*.supabase.co'].join(' ')}`,
    `connect-src 'self' ${[...supabase, ...kaart, ...digigids, ...weer].join(' ')}`,
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "media-src 'self' blob: data:",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

const META = /<meta http-equiv="Content-Security-Policy" content="[^"]*">/;

export function metCsp(html) {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${maakCsp(html)}">`;
  return META.test(html) ? html.replace(META, meta) : html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n  ${meta}`);
}

export const huidigeCsp = (html) => html.match(META)?.[0].match(/content="([^"]*)"/)?.[1] ?? null;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pad = new URL('../index.html', import.meta.url);
  const oud = readFileSync(pad, 'utf8');
  const nieuw = metCsp(oud);
  if (nieuw !== oud) writeFileSync(pad, nieuw);
  console.log(nieuw === oud ? 'CSP was al actueel' : 'CSP in index.html bijgewerkt');
}
