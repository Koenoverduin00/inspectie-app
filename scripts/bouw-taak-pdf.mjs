// Bouwt supabase/functions/taak-pdf/index.ts: één bestand met de server (scripts/taak-pdf/server.js) en de modules van
// de app die het rapport opmaken (js/taakrapport.js en wat die gebruikt). Zo is het in het Supabase-dashboard in één keer
// te plakken, en blijft de opmaak gelijk aan die van de app. Na een wijziging aan die modules opnieuw draaien:
//   node scripts/bouw-taak-pdf.mjs            (tests/taakpdf.test.js controleert dat het bestand bij is)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DOEL = path.join(ROOT, 'supabase/functions/taak-pdf/index.ts');
const SERVER = path.join(ROOT, 'scripts/taak-pdf/server.js');

const IMPORT = /^import\s+(\*\s+as\s+(\w+)|\{([^}]*)\}|(\w+))\s+from\s+'([^']+)';\s*$/gm;

/** Modules in volgorde van afhankelijkheid (eerst wat gebruikt wordt). */
function verzamel(bestand, gezien = new Map(), volgorde = []) {
  if (gezien.has(bestand)) return volgorde;
  gezien.set(bestand, true);
  const code = fs.readFileSync(bestand, 'utf8');
  for (const m of code.matchAll(IMPORT)) if (m[5].startsWith('.')) verzamel(path.resolve(path.dirname(bestand), m[5]), gezien, volgorde);
  volgorde.push(bestand);
  return volgorde;
}

const naamVan = (bestand) => `__${path.relative(ROOT, bestand).replace(/[^\w]/g, '_')}`;

/** Lokale imports vervangen door de modulevariabelen; npm-imports blijven (alleen in de server). */
function herschrijfImports(code, bestand) {
  return code.replace(IMPORT, (regel, _a, ster, lijst, standaard, bron) => {
    if (!bron.startsWith('.')) return regel;
    const mod = naamVan(path.resolve(path.dirname(bestand), bron));
    if (ster) return `const ${ster} = ${mod};`;
    if (standaard) return `const ${standaard} = ${mod}.default;`;
    return `const { ${lijst.split(',').map((x) => x.trim()).filter(Boolean).map((x) => x.replace(/\s+as\s+/, ': ')).join(', ')} } = ${mod};`;
  });
}

function module(bestand) {
  let code = herschrijfImports(fs.readFileSync(bestand, 'utf8'), bestand);
  const namen = [];
  code = code.replace(/^export\s+(async\s+function\*?|function\*?|const|let|class)\s+(\w+)/gm, (_, soort, naam) => { namen.push(naam); return `${soort} ${naam}`; });
  if (/^export\s/m.test(code)) throw new Error(`${path.relative(ROOT, bestand)}: onbekende export-vorm`);
  return `// ---- ${path.relative(ROOT, bestand)} ----\nconst ${naamVan(bestand)} = (() => {\n${code.trim()}\nreturn { ${namen.join(', ')} };\n})();\n`;
}

export function bouw() {
  const server = fs.readFileSync(SERVER, 'utf8');
  const npm = [...server.matchAll(IMPORT)].filter((m) => !m[5].startsWith('.')).map((m) => m[0]);
  const modules = verzamel(SERVER).filter((b) => b !== SERVER);
  const rest = herschrijfImports(server, SERVER).replace(IMPORT, '').replace(/^export\s+(async\s+function|function)/gm, '$1');
  return [
    '// @ts-nocheck',
    '// GEMAAKT DOOR scripts/bouw-taak-pdf.mjs — niet met de hand wijzigen (wijzig de bronbestanden en bouw opnieuw).',
    '// Supabase Edge Function "taak-pdf": het taakrapport als PDF. Uitleg: README, kopje "Taakrapport als PDF via de API".',
    ...npm,
    '',
    ...modules.map(module),
    `// ---- ${path.relative(ROOT, SERVER)} ----`,
    rest.replace(/^\s*\n/, '').trim(),
    '',
  ].join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.dirname(DOEL), { recursive: true });
  fs.writeFileSync(DOEL, bouw());
  console.log(`${path.relative(ROOT, DOEL)} gebouwd (${fs.statSync(DOEL).size} bytes)`);
}
