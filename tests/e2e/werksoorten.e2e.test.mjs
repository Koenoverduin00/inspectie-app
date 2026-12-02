// Werksoorten per project: vaststellen bij het inrichten, hernoemen en terugzien in het werkformulier.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, nieuwProject, lokaal, wachtTot } from './hulp.mjs';

const FOTO = process.env.SCHERMAFBEELDINGEN;

test('Werksoorten: standaardlijst aanpassen en gebruiken', { timeout: 120_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  await nieuwProject(P, { naam: 'Werksoortproject' });
  await P.waitForSelector('.stappenlijst');
  assert.match(await P.textContent('.stappenlijst'), /Werksoorten vaststellen/);
  await P.goto(`${server.url}/#/werksoorten`);
  await P.waitForSelector('#ws-lijst .ws-rij');
  const namen = () => P.$$eval('[data-ws-naam]', (x) => x.map((e) => e.value));
  assert.ok(!(await namen()).some((n) => /afzetting/i.test(n)), 'geen afzetting in de standaardlijst');
  await P.fill('#ws-nieuw', 'Maaien gazons');
  await P.press('#ws-nieuw', 'Enter');
  await P.fill('[data-ws-naam="0"]', 'Klein onderhoud kunstwerken');
  await P.click('[data-ws=weg][data-i="1"]');
  if (FOTO) await P.screenshot({ path: `${FOTO}/werksoorten.png`, fullPage: true });
  await P.click('#ws-form button[type=submit]');
  await wachtTot(async () => (await lokaal(P, 'projecten')).find((p) => p.naam === 'Werksoortproject')?.werksoorten?.includes('Maaien gazons'), { wat: 'lijst opgeslagen' });
  const p = (await lokaal(P, 'projecten')).find((x) => x.naam === 'Werksoortproject');
  assert.equal(p.werksoorten[0], 'Klein onderhoud kunstwerken');
  assert.ok(!p.werksoorten.includes('Reparatie'), 'verwijderd');
  await P.goto(`${server.url}/#/werkzaamheden`);
  await P.waitForSelector('select#soort');
  const opties = await P.$$eval('select#soort option', (x) => x.map((o) => o.value).filter(Boolean));
  assert.ok(opties.includes('Maaien gazons') && !opties.includes('Reparatie'), `filter volgt de projectlijst: ${opties}`);
  await P.goto(`${server.url}/#/inrichting`);
  await P.waitForSelector('.stappenlijst');
  if (FOTO) await P.screenshot({ path: `${FOTO}/inrichting.png`, fullPage: true });
  assert.deepEqual(fouten, []);
});
