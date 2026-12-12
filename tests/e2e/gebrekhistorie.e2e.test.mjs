// Terugkerende schouw: reeks rondes in één keer inplannen en gebreken van eerdere rondes nalopen (gebrekenhistorie).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal, wachtTot } from './hulp.mjs';

const FOTO = process.env.SCHERMAFBEELDINGEN;

test('Schouw: reeks inplannen en gebrekenhistorie over rondes', { timeout: 300_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  await P.context().route('https://api.open-meteo.com/**', (route) => route.fulfill({ status: 503, body: '' }));
  await projectMetVoorbeelddata(P, 'Schouwproject');
  const pakketNu = async () => (await lokaal(P, 'werkpakketten')).find((p) => p.code === 'WP-DEMO-002');
  const schouw = await pakketNu();

  // --- Werkpakket: gebrekenhistorie aan en zes rondes, elke 2 maanden, in één keer ---
  await P.goto(`${server.url}/#/werkpakketten/${schouw.id}/bewerken`);
  await P.waitForSelector('#reeks-inplannen');
  await P.check('input[name=gebrekenVolgen]');
  await P.click('#reeks-inplannen');
  await P.waitForSelector('dialog.reeksdialoog');
  await P.fill('#rk-start', '2027-01-11');
  assert.equal(await P.$eval('#rk-elk', (e) => e.value), '2', 'schouw: standaard elke 2 maanden');
  assert.equal(await P.$eval('#rk-eenheid', (e) => e.value), 'maanden');
  await P.fill('#rk-duur', '14');
  await P.fill('#rk-aantal', '6');
  await wachtTot(async () => /6 rondes: 11 jan\.? 2027, 11 mrt\.? 2027/.test(await P.textContent('#rk-voorbeeld')), { wat: 'voorbeeld van de reeks' });
  if (FOTO) await P.screenshot({ path: `${FOTO}/reeks-inplannen.png` });
  await P.click('#rk-ok');
  await wachtTot(async () => (await P.$$eval('#rondes .ronde', (x) => x.length)) === 6, { wat: 'zes rondes in het formulier' });
  await P.click('#form button[type=submit]');
  await wachtTot(async () => (await pakketNu()).rondes.length === 6, { wat: 'rondes opgeslagen' });
  const pk = await pakketNu();
  assert.equal(pk.gebrekenVolgen, true);
  assert.deepEqual(pk.rondes.map((r) => [r.nummer, r.start, r.eind, r.inspectiesoort]), [
    [1, '2027-01-11', '2027-01-24', 'Schouw'], [2, '2027-03-11', '2027-03-24', 'Schouw'], [3, '2027-05-11', '2027-05-24', 'Schouw'],
    [4, '2027-07-11', '2027-07-24', 'Schouw'], [5, '2027-09-11', '2027-09-24', 'Schouw'], [6, '2027-11-11', '2027-11-24', 'Schouw']]);
  assert.equal(pk.rondes[0].id, schouw.rondes[0].id, 'de nog lege eerste ronde is de start van de reeks');
  const [r1, r2, r3] = pk.rondes;
  const obj = pk.objecten[0];

  // --- Ronde 1: twee gebreken vastleggen en afronden ---
  // Schouw werkt met een oordeel (eigen schaal): bouwdeel en gebrek zijn vrije tekst.
  const gebrekVastleggen = async (n, bouwdeel, gebrek, oordeel) => {
    await P.click('#gebrek-toevoegen');
    await P.waitForSelector(`[data-g="${n}"][data-veld=gebrek]`);
    await P.fill(`[data-g="${n}"][data-veld=bouwdeel]`, bouwdeel);
    await P.fill(`[data-g="${n}"][data-veld=gebrek]`, gebrek);
    await P.check(`[data-g="${n}"][data-veld=oordeel][value="${oordeel}"]`);
    return gebrek;
  };
  await P.goto(`${server.url}/#/inspecties/nieuw?pakket=${pk.id}&object=${obj}&ronde=${r1.id}`);
  await P.waitForSelector('#gebrek-toevoegen');
  assert.ok(await P.$eval('#historie-blok', (e) => e.hidden), 'eerste ronde: nog geen historie');
  const g1 = await gebrekVastleggen(0, 'Leuning', 'Roestvorming', 2);
  const g2 = await gebrekVastleggen(1, 'Wegdek', 'Graffiti', 2);
  await P.click('button[type=submit][data-status=afgerond]');
  await wachtTot(async () => (await lokaal(P, 'inspecties')).some((i) => i.rondeId === r1.id && i.status === 'afgerond'), { wat: 'ronde 1 afgerond' });
  const i1 = (await lokaal(P, 'inspecties')).find((i) => i.rondeId === r1.id);

  // --- Ronde 2: bekende gebreken nalopen ---
  await P.goto(`${server.url}/#/inspecties/nieuw?pakket=${pk.id}&object=${obj}&ronde=${r2.id}`);
  await P.waitForSelector('#historie-blok:not([hidden]) .historielijst li');
  assert.equal(await P.$$eval('#historie-blok li', (x) => x.length), 2);
  assert.match(await P.textContent('#historie-blok'), /Bekend sinds R1 \(/);
  assert.match(await P.textContent('#historie-teller'), /0 van 2 nagelopen/);
  await P.click(`#historie-blok li[data-reeks="${i1.gebreken[0].id}"] [data-hist=aanwezig]`);
  await P.waitForSelector('[data-g="0"][data-veld=gebrek]');
  assert.equal(await P.$eval('[data-g="0"][data-veld=gebrek]', (s) => s.value), g1, 'gebrek overgenomen');
  assert.match(await P.textContent('#gebreken .bekendlabel'), /Bekend sinds R1/);
  await P.click(`#historie-blok li[data-reeks="${i1.gebreken[1].id}"] [data-hist=hersteld]`);
  await wachtTot(async () => /2 van 2 nagelopen/.test(await P.textContent('#historie-teller')), { wat: 'alles nagelopen' });
  if (FOTO) await P.screenshot({ path: `${FOTO}/schouw-bekende-gebreken.png`, fullPage: true });
  await P.check('[data-g="0"][data-veld=oordeel][value="3"]');
  await P.click('button[type=submit][data-status=afgerond]');
  await wachtTot(async () => (await lokaal(P, 'inspecties')).some((i) => i.rondeId === r2.id && i.status === 'afgerond'), { wat: 'ronde 2 afgerond' });
  const i2 = (await lokaal(P, 'inspecties')).find((i) => i.rondeId === r2.id);
  assert.equal(i2.gebreken.length, 1);
  assert.equal(i2.gebreken[0].reeks, i1.gebreken[0].id);
  assert.notEqual(i2.gebreken[0].id, i1.gebreken[0].id);
  assert.deepEqual(i2.afgemeld.map((a) => [a.reeks, a.status, a.naam]), [[i1.gebreken[1].id, 'hersteld', g2]]);

  // --- Ronde 3: alleen het nog openstaande gebrek komt terug ---
  await P.goto(`${server.url}/#/inspecties/nieuw?pakket=${pk.id}&object=${obj}&ronde=${r3.id}`);
  await P.waitForSelector('#historie-blok:not([hidden]) .historielijst li');
  assert.equal(await P.$$eval('#historie-blok li', (x) => x.length), 1);
  assert.match(await P.textContent('#historie-blok'), /2× gezien/);

  // --- Overzicht op het werkpakket ---
  await P.goto(`${server.url}/#/werkpakketten/${pk.id}`);
  await P.click('a:has-text("Gebrekenhistorie")');
  await P.waitForSelector('#gh-tabel');
  assert.match(await P.textContent('.paginakop'), /2 gebreken · 1 open · 1 hersteld/);
  const zichtbaar = async () => P.$$eval('#gh-tabel tr[data-status]:not([hidden])', (x) => x.map((r) => r.dataset.status));
  assert.deepEqual(await zichtbaar(), ['open'], 'standaard alleen de open gebreken');
  await P.selectOption('#gh-status', '');
  assert.deepEqual(await zichtbaar(), ['open', 'hersteld']);
  assert.match(await P.textContent('#gh-tabel tr[data-status=open]'), /2×/);
  assert.match(await P.textContent('#gh-tabel tr[data-status=open]'), /oordeel 2 → oordeel 3/);
  if (FOTO) await P.screenshot({ path: `${FOTO}/gebrekenhistorie.png`, fullPage: true });
  const [dl] = await Promise.all([P.waitForEvent('download'), P.click('#gh-export')]);
  assert.match(dl.suggestedFilename(), /^gebrekenhistorie-WP-DEMO-002-/);

  // --- Reeks vanaf de werkpakketpagina: direct opgeslagen, jaartal in de naam blijft staan ---
  const werk = (await lokaal(P, 'werkpakketten')).find((p) => p.code === 'WP-DEMO-003');
  await P.goto(`${server.url}/#/werkpakketten/${werk.id}`);
  await P.click('#reeks-direct');
  await P.waitForSelector('dialog.reeksdialoog');
  await P.fill('#rk-start', '2027-02-01');
  await P.selectOption('#rk-eenheid', 'weken');
  await P.fill('#rk-elk', '4');
  await P.fill('#rk-aantal', '3');
  await P.click('#rk-ok');
  await wachtTot(async () => (await lokaal(P, 'werkpakketten')).find((p) => p.id === werk.id).rondes.length === werk.rondes.length + 3, { wat: 'reeks direct opgeslagen' });
  const werkNa = (await lokaal(P, 'werkpakketten')).find((p) => p.id === werk.id).rondes.slice(-3);
  assert.deepEqual(werkNa.map((r) => [r.naam, r.start]), [['Onderhoud 2026 – ronde 2', '2027-02-01'], ['Onderhoud 2026 – ronde 3', '2027-03-01'], ['Onderhoud 2026 – ronde 4', '2027-03-29']]);
  await P.waitForSelector('.rondetabel tbody tr:nth-child(4)');

  // --- Reeks vanuit de planning (in Bewerken) ---
  await P.goto(`${server.url}/#/planning`);
  await P.waitForSelector('#plan-bewerken');
  assert.equal(await P.$('[data-reeks]'), null, 'op slot: geen reeksknop');
  await P.click('#plan-bewerken');
  await P.click(`[data-reeks="${werk.id}"]`);
  await P.waitForSelector('dialog.reeksdialoog');
  await P.fill('#rk-aantal', '2');
  await P.click('#rk-ok');
  await wachtTot(async () => (await lokaal(P, 'werkpakketten')).find((p) => p.id === werk.id).rondes.length === werk.rondes.length + 5, { wat: 'reeks vanuit de planning' });

  // --- Planningswijze wisselen: gepland → op afroep (met bevestiging) → weer gepland, met een ronde om in te plannen ---
  const groen = (await lokaal(P, 'werkpakketten')).find((p) => p.code === 'WP-DEMO-001');
  await P.goto(`${server.url}/#/werkpakketten/${groen.id}/bewerken`);
  await P.waitForSelector('#form');
  await P.click('input[name=planning][value=afroep] + span');
  await P.click('#form button[type=submit]');
  await P.waitForSelector('dialog.appvraag');
  assert.match(await P.textContent('dialog.appvraag'), /geplande rondes vervallen/);
  await P.click('dialog.appvraag [data-av=ja]');
  await wachtTot(async () => (await lokaal(P, 'werkpakketten')).find((p) => p.id === groen.id).planning === 'afroep', { wat: 'op afroep' });
  await P.goto(`${server.url}/#/werkpakketten/${groen.id}/bewerken`);
  await P.waitForSelector('#form.modus-afroep');
  await P.click('input[name=planning][value=gepland] + span');
  assert.equal(await P.$$eval('#rondes .ronde', (x) => x.length), 1, 'terug naar gepland: één ronde klaar');
  await P.click('#reeks-inplannen');
  await P.waitForSelector('dialog.reeksdialoog');
  await P.fill('#rk-start', '2027-04-05');
  await P.fill('#rk-aantal', '3');
  await P.click('#rk-ok');
  await wachtTot(async () => (await P.$$eval('#rondes .ronde', (x) => x.length)) === 3, { wat: 'drie rondes' });
  await P.click('#form button[type=submit]');
  await wachtTot(async () => { const x = (await lokaal(P, 'werkpakketten')).find((p) => p.id === groen.id); return x.planning === 'gepland' && x.rondes.length === 3; }, { wat: 'weer gepland met rondes' });
  const groenNa = (await lokaal(P, 'werkpakketten')).find((p) => p.id === groen.id);
  assert.deepEqual(groenNa.rondes.map((r) => [r.naam, r.start, r.soort]), [['Ronde 1', '2027-04-05', 'werk'], ['Ronde 2', '2027-05-03', 'werk'], ['Ronde 3', '2027-05-31', 'werk']]);
  assert.deepEqual(fouten, []);
});
