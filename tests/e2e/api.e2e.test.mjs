// API-beheer in de app (Instellingen → API): sleutel maken, één keer tonen, intrekken.
// De beveiliging van de API zelf wordt getest in supabase/tests/015_api_test.sql.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, wachtTot } from './hulp.mjs';

test('API-sleutel maken, één keer tonen en intrekken', { timeout: 120_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const a = await toestel(browser, server);
  const { project } = await projectMetVoorbeelddata(a.pagina);
  await a.pagina.goto(`${server.url}/#/api`);
  await a.pagina.waitForSelector('#api-nieuw');
  assert.match(await a.pagina.textContent('#app'), /Nog geen sleutels/);
  assert.match(await a.pagina.textContent('.apivoorbeeld'), /rest\/v1\/rpc\/api_werkzaamheden/);
  // Zonder naam: melding
  await a.pagina.click('#api-nieuw button[type=submit]');
  await a.pagina.fill('#api-naam', 'ERP opdrachtgever');
  await a.pagina.click(`label.chip:has(input[name=api-project][value="${project.id}"])`);
  await a.pagina.click('label:has(#api-goedgekeurd)');
  await a.pagina.click('#api-nieuw button[type=submit]');
  await a.pagina.waitForSelector('#api-sleutel');
  const sleutel = await a.pagina.textContent('#api-sleutel');
  assert.match(sleutel, /^bob_[0-9a-f]{64}$/, 'sleutel getoond');
  const opServer = server.apiSleutels()[0];
  assert.deepEqual(opServer.projecten, [project.id]);
  assert.equal(opServer.alleen_goedgekeurd, true);
  assert.match(await a.pagina.textContent('.apisleutels'), /ERP opdrachtgever/);
  assert.match(await a.pagina.textContent('.apisleutels'), /Alleen goedgekeurd werk/);
  // Na herladen is de sleutel zelf weg, alleen het voorvoegsel
  await a.pagina.reload();
  await a.pagina.waitForSelector('.apisleutels');
  assert.equal(await a.pagina.$('#api-sleutel'), null, 'sleutel maar één keer getoond');
  assert.ok((await a.pagina.textContent('.apisleutels')).includes(`${sleutel.slice(0, 12)}…`), 'voorvoegsel zichtbaar');
  assert.ok(!(await a.pagina.textContent('#app')).includes(sleutel), 'volledige sleutel nergens meer');
  // Intrekken (bevestigen in de app)
  await a.pagina.click('[data-intrekken]');
  await a.pagina.click('dialog.appvraag [data-av=ja]');
  await wachtTot(async () => /Ingetrokken/.test(await a.pagina.textContent('.apisleutels')), { wat: 'ingetrokken' });
  assert.ok(server.apiSleutels()[0].ingetrokken, 'ingetrokken op de server');
  assert.deepEqual(a.fouten, []);
});
