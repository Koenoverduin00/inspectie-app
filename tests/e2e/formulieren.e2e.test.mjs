// Werkformulieren per werksoort (zoals de inspectietypen), soort inspectie vast uit het werkpakket en het weer automatisch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal, wachtTot } from './hulp.mjs';

const FOTO = process.env.SCHERMAFBEELDINGEN;

test('Werkformulieren per werksoort; soort inspectie vast; weer automatisch opgehaald', { timeout: 300_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  // Open-Meteo nabootsen: regen, 9 °C. Bijhouden welke positie er is gevraagd.
  const weerVragen = [];
  await P.context().route('https://api.open-meteo.com/**', (route) => {
    weerVragen.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ current: { weather_code: 63, temperature_2m: 9.2, wind_speed_10m: 21 } }) });
  });
  const { project, pakket } = await projectMetVoorbeelddata(P, 'Formulierproject');

  // --- Werkformulieren: menu zoals inspectietypen ---
  await P.goto(`${server.url}/#/werkformulieren`);
  await P.waitForSelector('#werkformulieren tbody tr');
  assert.match(await P.textContent('.tabbalk .actief'), /Werkformulieren/);
  const rij = '#werkformulieren tr[data-werksoort="Groenonderhoud"]';
  assert.match(await P.textContent(rij), /Geen eigen vragen/);
  await P.click(`${rij} a`);
  await P.waitForSelector('h1:has-text("Vragen · Groenonderhoud")');
  assert.equal(await P.$('.tabs[role=tablist]'), null, 'geen tabbladen binnen één werkformulier');
  await P.click('#nieuw');
  await P.fill('#v-label', 'Gemaaide oppervlakte');
  await P.click('#veldform button[type=submit]');
  await wachtTot(async () => (await lokaal(P, 'projecten')).find((p) => p.id === project.id)?.velden?.some((d) => d.label === 'Gemaaide oppervlakte'), { wat: 'vraag opgeslagen' });
  const vraag = (await lokaal(P, 'projecten')).find((p) => p.id === project.id).velden.find((d) => d.label === 'Gemaaide oppervlakte');
  assert.deepEqual(vraag.alleenBij, ['Groenonderhoud']);
  assert.equal(vraag.formulier, 'werk');
  await P.click('a:has-text("Werkformulieren")');
  await P.waitForSelector(rij);
  assert.match(await P.textContent(rij), /1 eigen vraag: Gemaaide oppervlakte/);
  if (FOTO) await P.screenshot({ path: `${FOTO}/werkformulieren.png`, fullPage: true });
  // In het werkformulier van een Groenonderhoud-pakket staat de vraag
  await P.goto(`${server.url}/#/werkzaamheden/nieuw?pakket=${pakket.id}&object=${pakket.objecten[0]}&ronde=${pakket.rondes[0].id}`);
  await P.waitForSelector('form [name=omschrijving]');
  await wachtTot(async () => /Gemaaide oppervlakte/.test(await P.textContent('#extra-blok')), { wat: 'eigen vraag in het werkformulier' });

  // --- Inspectie: soort ligt vast, weer wordt automatisch opgehaald ---
  const vak = (await lokaal(P, 'objecten')).find((o) => o.projectId === project.id && o.code === 'GV-001');
  await P.goto(`${server.url}/#/inspecties/nieuw?calamiteit=1&object=${vak.id}`);
  await P.waitForSelector('#gebrek-toevoegen');
  assert.equal(await P.$('select[name=soort]'), null, 'soort is geen keuzelijst meer');
  assert.equal(await P.$eval('input[name=soort]', (e) => e.value), 'Inspectie na incident / calamiteit');
  await wachtTot(async () => (await P.$eval('#f-weer', (s) => s.value)) === 'Regen', { wat: 'weer automatisch ingevuld' });
  assert.match(await P.textContent('#weer-bron'), /Automatisch opgehaald: 9 °C, wind 21 km\/u/);
  assert.match(weerVragen[0], /latitude=52\.08&longitude=5\.13/, 'afgeronde positie van het object');
  if (FOTO) await P.screenshot({ path: `${FOTO}/inspectie-soort-weer.png` });
  // Zelf aanpassen kan nog
  await P.selectOption('#f-weer', 'Bewolkt');
  assert.equal(await P.textContent('#weer-bron'), '');
  await P.click('button[type=submit][data-status=concept]');
  await wachtTot(async () => (await lokaal(P, 'inspecties')).some((i) => i.objectId === vak.id && i.weer === 'Bewolkt'), { wat: 'inspectie met eigen weerkeuze' });
  assert.deepEqual(fouten, []);
});
