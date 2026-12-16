// Planning: een werkpakket met veel rondes (bijv. wekelijks) staat ingeklapt met de rondes als balkjes op één regel;
// in- en uitklappen per pakket en voor alles, de keuze blijft bewaard, en zoeken op een ronde klapt het pakket open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, wachtTot } from './hulp.mjs';

test('Planning: werkpakket met wekelijkse rondes in- en uitklappen', { timeout: 240_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server, { opties: { viewport: { width: 1300, height: 900 } } });
  const { pakket } = await projectMetVoorbeelddata(P, 'Wekelijks');
  // Twaalf wekelijkse rondes rond vandaag (ook over de jaargrens).
  await P.evaluate(async (id) => {
    const db = await import('/js/db.js');
    const p = await db.haal('werkpakketten', id);
    const basis = p.rondes[0];
    const dag = (n) => { const d = new Date(); d.setUTCDate(d.getUTCDate() - 14 + n); return d.toISOString().slice(0, 10); };
    const rondes = Array.from({ length: 12 }, (_, i) => ({ ...basis, id: `wk-${i + 1}`, nummer: i + 1, naam: `Week ${i + 1}`,
      start: dag(i * 7), eind: dag(i * 7 + 2), duur: 3, status: i < 2 ? 'afgerond' : i === 2 ? 'actief' : 'gepland' }));
    await db.bewaar('werkpakketten', { ...p, rondes });
  }, pakket.id);
  await P.goto(`${server.url}/#/planning`);
  const pk = `#bord-${pakket.id}`;
  await P.waitForSelector('.bord');
  if (await P.locator('[data-periode-alles]').count()) await P.click('[data-periode-alles]'); // ook rondes na de jaargrens
  await P.waitForSelector(`${pk}.ingeklapt .bord-mini[data-ronde="wk-12"]`);
  assert.equal(await P.locator(`${pk} .bord-mini`).count(), 12, 'alle rondes als balkje op de pakketregel');
  assert.equal(await P.locator(`${pk} .bord-rij[data-ronde]`).first().isVisible(), false, 'rondes verborgen');
  assert.match(await P.textContent(`${pk} .pakketrij`), /12 rondes/);

  // Balkje openen: het rondevenster van die ronde.
  await P.locator(`${pk} .bord-mini[data-ronde="wk-3"]`).click();
  await P.waitForSelector('dialog[open]');
  assert.match(await P.textContent('dialog[open]'), /Week 3/);
  await P.keyboard.press('Escape');

  // Uitklappen, en de keuze blijft na herladen.
  await P.click(`${pk} [data-klap]`);
  await wachtTot(async () => P.locator(`${pk} .bord-rij[data-ronde="wk-1"]`).isVisible(), { wat: 'rondes zichtbaar' });
  assert.equal(await P.locator(`${pk} .bord-mini`).first().isVisible(), false, 'balkjes weg als uitgeklapt');
  await P.reload();
  await P.waitForSelector(`${pk}:not(.ingeklapt) .bord-rij[data-ronde="wk-1"]`);

  // Alles inklappen, dan zoeken op een rondenaam: het pakket klapt voor die zoekactie open.
  await P.click('#bord-klapalles');
  await P.waitForSelector(`${pk}.ingeklapt`);
  assert.equal(await P.textContent('#bord-klapalles'), 'Alles uitklappen');
  await P.fill('#bord-zoek', 'Week 5');
  await wachtTot(async () => P.locator(`${pk} .bord-rij[data-ronde="wk-5"]`).isVisible(), { wat: 'gezochte ronde zichtbaar' });
  assert.equal(await P.locator(`${pk} .bord-rij[data-ronde="wk-6"]`).isVisible(), false, 'andere rondes blijven verborgen');
  await P.fill('#bord-zoek', '');
  await wachtTot(async () => !(await P.locator(`${pk} .bord-rij[data-ronde="wk-5"]`).isVisible()), { wat: 'weer ingeklapt' });
  assert.deepEqual(fouten, []);
});
