// Volumetest: hoe gedraagt de app zich bij een groot areaal?
// Standaard 20.000 objecten, een werkpakket met 5.000 objecten en 2.000 registraties. Aantal aanpassen:
//   VOLUME=50000 node --test tests/e2e/volume.e2e.test.mjs
// De gemeten tijden komen als "diagnostic" in de uitvoer; de grenzen zijn ruim (een trage testmachine mag niet falen),
// het gaat erom dat niets vastloopt en dat je ziet waar de tijd zit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startTestserver } from './testserver.mjs';
import { chromium, devices, toestel, lokaal, wachtTot } from './hulp.mjs';

const N = Number(process.env.VOLUME) || 20_000;
const IN_PAKKET = Math.min(5_000, N);
const REGISTRATIES = Math.min(2_000, IN_PAKKET);
const TYPEN = ['Groenvak', 'Boom', 'Verharding', 'Watergang', 'Lichtmast', 'Bank'];

/** Een groot, nep maar realistisch project: vlakken in een raster rond Utrecht, punten voor bomen en masten. */
function grootProject() {
  const nu = new Date().toISOString();
  const projectId = randomUUID();
  const laagId = randomUUID();
  const kolommen = Math.ceil(Math.sqrt(N));
  const objecten = Array.from({ length: N }, (_, i) => {
    const type = TYPEN[i % TYPEN.length];
    const x = 5.05 + (i % kolommen) * 0.0009;
    const y = 52.05 + Math.floor(i / kolommen) * 0.0006;
    const r = (v) => Math.round(v * 1e7) / 1e7;
    const geometrie = type === 'Boom' || type === 'Lichtmast' || type === 'Bank'
      ? { type: 'Point', coordinates: [r(x), r(y)] }
      : { type: 'Polygon', coordinates: [[[x, y], [x + 0.0007, y], [x + 0.0007, y + 0.0004], [x, y + 0.0004], [x, y]].map(([a, b]) => [r(a), r(b)])] };
    return { id: randomUUID(), projectId, code: `OBJ-${String(i + 1).padStart(6, '0')}`, naam: `${type} ${i + 1}`, type, status: 'In gebruik', laagId, geometrie,
      kenmerken: { wijk: `Wijk ${1 + (i % 25)}`, beheerder: i % 2 ? 'Gemeente' : 'Waterschap', jaar: 1990 + (i % 30) }, aangemaakt: nu, gewijzigd: nu };
  });
  const laag = { id: laagId, projectId, naam: 'Areaal', bron: 'volumetest', kleur: '#1f78b4', soort: 'vlak', aantal: N, velden: ['wijk', 'beheerder', 'jaar'], aangemaakt: nu, gewijzigd: nu };
  const rondeId = randomUUID();
  const pakket = { id: randomUUID(), projectId, code: 'WP-VOL-001', naam: 'Groot onderhoudspakket', soort: 'werk', werksoort: 'Klein onderhoud', status: 'actief',
    objecten: objecten.slice(0, IN_PAKKET).map((o) => o.id), toegewezen: [], omschrijving: '', aangemaakt: nu, gewijzigd: nu,
    rondes: [{ id: rondeId, nummer: 1, naam: 'Ronde 1', soort: 'werk', werksoort: 'Klein onderhoud', status: 'actief', start: '2026-11-01', eind: '2026-12-31' }] };
  const werk = objecten.slice(0, REGISTRATIES).map((o, i) => ({ id: randomUUID(), projectId, objectId: o.id, werkpakketId: pakket.id, rondeId,
    datum: `2026-11-${String(1 + (i % 28)).padStart(2, '0')}`, soort: 'Klein onderhoud', omschrijving: `Werk ${i + 1}`, uitvoerder: 'Volumetest', status: 'gereed', uren: 1, fotoIds: [], aangemaakt: nu, gewijzigd: nu }));
  const project = { id: projectId, naam: `Volumetest ${N}`, status: 'actief', leden: ['beheer@test.nl'], aangemaakt: nu, gewijzigd: nu };
  return { project, laag, objecten, pakket, werk };
}

const rij = (projectId) => (data) => ({ id: data.id, project_id: projectId, data });

test(`Volume: ${N.toLocaleString('nl-NL')} objecten, ${IN_PAKKET.toLocaleString('nl-NL')} in een werkpakket, ${REGISTRATIES.toLocaleString('nl-NL')} registraties`, { timeout: 900_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const g = grootProject();
  server.vul('projecten', [{ id: g.project.id, project_id: g.project.id, data: g.project }]);
  server.vul('lagen', [rij(g.project.id)(g.laag)]);
  server.vul('objecten', g.objecten.map(rij(g.project.id)));
  server.vul('werkpakketten', [rij(g.project.id)(g.pakket)]);
  server.vul('werkzaamheden', g.werk.map(rij(g.project.id)));

  const metingen = {};
  const meet = async (naam, fn) => { const t0 = Date.now(); const r = await fn(); metingen[naam] = Date.now() - t0; t.diagnostic(`${naam}: ${(metingen[naam] / 1000).toFixed(1)} s`); return r; };

  // 1. Eerste keer ophalen op een nieuw toestel
  const a = await toestel(browser, server);
  await meet('projectkeuze zichtbaar na inloggen', async () => {
    await a.pagina.goto(`${server.url}/#/projecten`);
    await a.pagina.waitForSelector(`text=${g.project.naam}`, { timeout: 600_000 });
  });
  await meet('eerste synchronisatie (alles ophalen)', async () => {
    await a.pagina.click(`text=${g.project.naam}`);
    await wachtTot(async () => (await lokaal(a.pagina, 'objecten')).length >= N && (await lokaal(a.pagina, 'werkzaamheden')).length >= REGISTRATIES,
      { tijd: 600_000, stap: 2000, wat: 'alle objecten en registraties op het toestel' });
  });
  const opslag = await a.pagina.evaluate(async () => (await navigator.storage.estimate()).usage);
  t.diagnostic(`opslag op het toestel: ${(opslag / 1e6).toFixed(1)} MB`);

  // 2. Pagina's op de pc
  const pagina = async (naam, hash, klaar) => meet(naam, async () => {
    await a.pagina.evaluate(() => { document.querySelector('#app').innerHTML = ''; });
    // Staat de app al op dit adres (na het kiezen van het project op het dashboard), dan verandert er niets: herladen.
    if (await a.pagina.evaluate((h) => location.hash === h, `#${hash}`)) await a.pagina.reload();
    else await a.pagina.goto(`${server.url}/#${hash}`);
    await a.pagina.waitForFunction(klaar, null, { timeout: 120_000, polling: 100 });
  });
  await pagina('dashboard', '/', () => document.querySelector('#app .dashblok, #app h1'));
  await pagina('objectenlijst (eerste pagina)', '/objecten', () => document.querySelectorAll('#app tbody tr').length > 10);
  await meet('zoeken in objecten', async () => {
    await a.pagina.fill('#app input[type=search]', `OBJ-${String(Math.floor(N / 2)).padStart(6, '0')}`);
    await a.pagina.waitForFunction(() => document.querySelectorAll('#app tbody tr').length <= 3, null, { timeout: 60_000, polling: 100 });
  });
  const gezocht = `OBJ-${String(Math.floor(N / 2)).padStart(6, '0')}`;
  assert.match(await a.pagina.textContent('#app tbody tr'), new RegExp(gezocht), 'zoeken vindt het juiste object');
  await pagina('kaart & GIS (alle objecten)', '/kaart', () => { const c = document.querySelector('#kaart'); return c?.classList.contains('leaflet-container') && c.querySelector('canvas'); });
  await pagina(`werkpakket met ${IN_PAKKET} objecten`, `/werkpakketten/${g.pakket.id}`, () => document.querySelector('#pakketkaart.leaflet-container canvas'));
  await pagina('werkzaamhedenoverzicht', '/werkzaamheden', () => document.querySelectorAll('#app tbody tr').length > 5);

  // 3. Telefoon
  const tel = await toestel(browser, server, { opties: { ...devices['Pixel 7'] } });
  await tel.pagina.evaluate((pid) => { localStorage.setItem('inspectie-app:weergave', 'mobiel'); localStorage.setItem('inspectie-app:project', pid); }, g.project.id);
  await tel.pagina.goto(`${server.url}/#/projecten`);
  await tel.pagina.waitForSelector(`text=${g.project.naam}`, { timeout: 600_000 });
  await tel.pagina.click(`text=${g.project.naam}`);
  await wachtTot(async () => (await lokaal(tel.pagina, 'objecten')).length >= N, { tijd: 600_000, stap: 2000, wat: 'telefoon heeft alles' });
  await meet('telefoon: kaart van het werkpakket', async () => {
    await tel.pagina.goto(`${server.url}/#/m/pakket/${g.pakket.id}?ronde=${g.pakket.rondes[0].id}`);
    await tel.pagina.waitForFunction(() => document.querySelector('#pakketkaart.leaflet-container canvas'), null, { timeout: 120_000, polling: 100 });
  });
  await meet('telefoon: veldkaart', async () => {
    await tel.pagina.goto(`${server.url}/#/m/kaart`);
    await tel.pagina.waitForFunction(() => document.querySelector('#veldkaart.leaflet-container canvas'), null, { timeout: 120_000, polling: 100 });
  });
  const geheugen = await tel.pagina.evaluate(() => performance.memory?.usedJSHeapSize ?? 0);
  if (geheugen) t.diagnostic(`telefoon: werkgeheugen ${(geheugen / 1e6).toFixed(0)} MB`);

  // Grenzen: ruim, bedoeld om vastlopers te vangen (een echte telefoon is trager dan deze testmachine).
  const GRENS = { 'projectkeuze zichtbaar na inloggen': 300_000, 'eerste synchronisatie (alles ophalen)': 300_000, dashboard: 20_000, 'objectenlijst (eerste pagina)': 20_000, 'zoeken in objecten': 10_000 };
  for (const [naam, ms] of Object.entries(metingen)) assert.ok(ms < (GRENS[naam] ?? 30_000), `${naam} duurde ${(ms / 1000).toFixed(1)} s`);
  assert.deepEqual([...a.fouten, ...tel.fouten], [], 'geen fouten in de app');
});
