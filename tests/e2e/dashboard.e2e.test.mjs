// Dashboard: kerncijfers met zelf te kiezen tegels; tegels "alleen opdrachtnemer" ziet de opdrachtgever nooit.
// Ook: de stap Controleren bij een nieuw project staat netjes uitgelijnd.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata } from './hulp.mjs';

const FOTO = process.env.SCHERMAFBEELDINGEN; // map voor schermafbeeldingen (optioneel)
const tegelIds = (P) => P.$$eval('.tegels .tegel', (x) => x.map((e) => e.dataset.tegelid));

test('Controleren: één kolomrand voor alle onderdelen', { timeout: 90_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P } = await toestel(browser, server);
  await P.goto(`${server.url}/#/projecten/nieuw`);
  await P.waitForSelector('#f-naam');
  await P.fill('#f-naam', 'Uitlijning');
  await P.fill('#f-projectnummer', 'P-1');
  await P.fill('#f-einddatum', '2031-01-01');
  await P.fill('#f-opdrachtgever', 'Gemeente Proefstad');
  for (let i = 0; i < 4; i += 1) await P.click('#pw-form button[type=submit]');
  await P.waitForSelector('#pw-form h2:has-text("Controleren")');
  const links = await P.$$eval('.pw-samen dd', (x) => [...new Set(x.map((e) => Math.round(e.getBoundingClientRect().left)))]);
  assert.equal(links.length, 1, `waarden beginnen overal op dezelfde plek (${links})`);
  if (FOTO) await P.screenshot({ path: `${FOTO}/controleren.png`, fullPage: true });
});

test('Kerncijfers: tegels kiezen, opdrachtgever ziet geen interne tegels', { timeout: 180_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  await projectMetVoorbeelddata(P, 'Dashboardproject');
  await P.goto(`${server.url}/#/`);
  await P.waitForSelector('.tegels .tegel');
  assert.ok((await tegelIds(P)).includes('lopendeRondes'), 'kerncijfers staan standaard bovenaan');

  await P.click('[data-dash=bewerk]');
  await P.click('[data-tegelkiezer] > summary');
  for (const id of ['urenWeek', 'voortgang', 'storingenOpen', 'raming']) {
    await P.check(`[data-tegel=${id}]`);
    await P.waitForSelector(`.tegel[data-tegelid=${id}]`);
  }
  await P.uncheck('[data-tegel=werkWeek]');
  await P.waitForSelector('.tegel[data-tegelid=werkWeek]', { state: 'detached' });
  assert.ok(await P.isVisible('[data-tegelkiezer][open]'), 'kiezer blijft open na een wijziging');
  if (FOTO) await P.screenshot({ path: `${FOTO}/tegelkiezer.png`, fullPage: true });
  const on = await tegelIds(P);
  assert.ok(on.includes('urenWeek') && on.includes('raming') && !on.includes('werkWeek'));
  // Als standaard voor het project zetten in de weergave opdrachtgever, met een interne tegel erin.
  await P.click('[data-dash=klaar]');
  await P.check('input[name=dashrol][value=opdrachtgever]');
  await P.waitForSelector('.paginakop p:has-text("Sturen op het contract")');
  await P.waitForSelector('.tegels .tegel');
  const og = await tegelIds(P);
  assert.ok(og.length > 0 && !og.some((id) => ['urenWeek', 'raming', 'teBeoordelen', 'vervolg', 'afgekeurd', 'overgeslagen', 'zonderVrijgave', 'doorzetbak'].includes(id)), `geen interne tegels: ${og}`);
  await P.click('[data-dash=bewerk]');
  await P.click('[data-tegelkiezer] > summary');
  assert.equal(await P.$$eval('[data-tegel=urenWeek], [data-tegel=raming], [data-tegel=teBeoordelen]', (x) => x.length), 0, 'interne tegels niet te kiezen');
  if (FOTO) await P.screenshot({ path: `${FOTO}/tegels-opdrachtgever.png`, fullPage: false });
  assert.deepEqual(fouten, []);
});
