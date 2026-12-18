// Werkzaamheid registreren: meer objecten toevoegen in het formulier (per object een registratie), einddatum staat
// standaard op de startdatum, en ver uitgezoomd krijgen kleine vlakken een bolletje op de kaart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal, wachtTot } from './hulp.mjs';

test('Werkformulier: meerdere objecten, einddatum = startdatum, bolletjes bij uitzoomen', { timeout: 240_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server, { opties: { viewport: { width: 1300, height: 900 } } });
  const { pakket } = await projectMetVoorbeelddata(P, 'Meer objecten');
  assert.ok(pakket.objecten.length >= 3, 'voorbeeldpakket met minstens 3 objecten');
  // Werk van meerdere dagen in dit pakket: de einddatum gaat niet vanzelf mee, maar staat wel eerst op de startdatum.
  await P.evaluate(async (id) => {
    const db = await import('/js/db.js');
    const p = await db.haal('werkpakketten', id);
    await db.bewaar('werkpakketten', { ...p, datumsGelijk: false });
  }, pakket.id);
  await P.reload();

  const [hoofd, tweede, derde] = pakket.objecten;
  await P.goto(`${server.url}/#/werkzaamheden/nieuw?${new URLSearchParams({ pakket: pakket.id, object: hoofd, ronde: pakket.rondes?.[0]?.id ?? '' })}`);
  await P.waitForSelector('form [name=omschrijving]');
  const start = await P.inputValue('#f-datum');
  assert.ok(start, 'startdatum ingevuld');
  assert.equal(await P.inputValue('#f-eind'), start, 'einddatum standaard gelijk aan de startdatum');

  // Meer objecten: zoeken, toevoegen, dubbel weigeren, weghalen.
  await P.click('[data-meerw-kies="zoek"]');
  await P.click(`dialog.objectkies [data-kies="${tweede}"]`);
  await P.waitForSelector('#f-meerveld .meerchip');
  await P.click('[data-meerw-kies="zoek"]');
  await P.click(`dialog.objectkies [data-kies="${derde}"]`);
  await wachtTot(async () => (await P.locator('#f-meerveld .meerchip').count()) === 2, { wat: 'twee extra objecten' });
  await P.click('[data-meerw-kies="zoek"]');
  await P.click(`dialog.objectkies [data-kies="${tweede}"]`);
  await P.waitForSelector('.toast:has-text("staat al bij")');
  await P.click(`[data-meerw-weg="${derde}"]`);
  assert.equal(await P.locator('#f-meerveld .meerchip').count(), 1);

  await P.fill('form [name=omschrijving]', 'Zetsteen hersteld op twee plekken');
  if (!(await P.$eval('form [name=soort]', (e) => e.value))) {
    await P.$eval('form [name=soort]', (e) => { e.value = [...e.options].find((o) => o.value)?.value ?? ''; e.dispatchEvent(new Event('change', { bubbles: true })); });
  }
  await P.click('form button[type=submit]');
  const regs = await wachtTot(async () => {
    const l = (await lokaal(P, 'werkzaamheden')).filter((w) => w.omschrijving === 'Zetsteen hersteld op twee plekken');
    return l.length === 2 ? l : null;
  }, { wat: 'twee registraties' });
  assert.deepEqual(regs.map((w) => w.objectId).sort(), [hoofd, tweede].sort());
  assert.ok(regs.every((w) => w.batch?.met === 2 && w.werkpakketId === pakket.id && w.eindDatum === start));

  // Kaart ver uitgezoomd: kleine vlakken als bolletje; klikken zoomt in.
  await P.goto(`${server.url}/#/kaart`);
  await P.waitForSelector('#kaart.leaflet-container');
  await P.evaluate(() => document.querySelector('#kaart').leafletKaart.setZoom(8, { animate: false }));
  const stippen = () => P.evaluate(() => { let n = 0; document.querySelector('#kaart').leafletKaart.eachLayer((l) => { if (l.options?.pane === 'stippen' && l.getLatLng) n += 1; }); return n; });
  await wachtTot(async () => (await stippen()) > 0, { wat: 'bolletjes bij uitzoomen' });
  await P.evaluate(() => document.querySelector('#kaart').leafletKaart.setZoom(19, { animate: false }));
  await wachtTot(async () => (await stippen()) === 0, { wat: 'geen bolletjes ingezoomd' });
  assert.deepEqual(fouten, []);
});
