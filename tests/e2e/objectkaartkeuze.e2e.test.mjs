// Object kiezen op de kaart in een formulier: een klik op een vlak kiest het object, op pc en telefoon. Bewaakt dat
// geen bovenliggend canvas (zoals de bolletjes bij uitzoomen) de klikken afvangt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, wachtTot } from './hulp.mjs';

test('Formulier: object op de kaart kiezen', { timeout: 240_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server, { opties: { viewport: { width: 1300, height: 900 } } });
  await projectMetVoorbeelddata(P, 'Kaartkeuze');
  for (const [naam, b, h, route] of [['pc', 1300, 900, '#/storing'], ['telefoon', 390, 844, '#/m/storing']]) {
    await P.setViewportSize({ width: b, height: h });
    await P.goto(`${server.url}/${route}`);
    await P.reload();
    await P.click('[data-okies="kaart"]');
    await wachtTot(() => P.evaluate(() => {
      const m = document.querySelector('[data-okaart]')?.leafletKaart;
      let vlak = false;
      m?.eachLayer((l) => { if (l.getBounds && l.object) vlak = true; });
      return vlak;
    }), { wat: `kaart met vlakken (${naam})` });
    await P.waitForTimeout(400);
    // Midden van het eerste vlak in schermcoördinaten.
    const punt = await P.evaluate(() => {
      const el = document.querySelector('[data-okaart]');
      const m = el.leafletKaart;
      let p = null;
      m.eachLayer((l) => { if (!p && l.getBounds && l.object) p = m.latLngToContainerPoint(l.getBounds().getCenter()); });
      const r = el.getBoundingClientRect();
      return [p.x + r.x, p.y + r.y];
    });
    await P.mouse.click(punt[0], punt[1]);
    const kies = P.locator('[data-okaartkeuze] [data-kies]');
    await kies.waitFor({ timeout: 5000 });
    const gekozen = (await P.textContent('[data-okaartkeuze]')).split('\n')[0].trim();
    await kies.click();
    await wachtTot(async () => (await P.textContent('[data-okeuze-tekst]')).includes(gekozen.split(' – ')[0]), { wat: `object gekozen (${naam})` });
  }
  assert.deepEqual(fouten, []);
});
