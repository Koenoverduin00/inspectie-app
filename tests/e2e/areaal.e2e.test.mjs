// Areaalverschillen: melden bij een object, in de decompositie en als ontbrekend object op de kaart; voorleggen,
// akkoord en verwerken (de app past GIS of decompositie aan); register, export en een tweede toestel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal, wachtTot, wachtOpSync, synchroniseerNu } from './hulp.mjs';

// Na "Melden": wacht tot het verschil is opgeslagen (de bevestiging klikt hulp.mjs zelf weg).
const gemeld = async (P, aantal) => {
  await P.waitForSelector('dialog.areaaldialoog', { state: 'detached' });
  await wachtTot(async () => (await lokaal(P, 'areaalverschillen')).length === aantal, { wat: `${aantal} areaalverschil(len) opgeslagen` });
  await P.waitForSelector('.vastgelegd', { state: 'detached' });
};
const verschillen = async (P) => (await lokaal(P, 'areaalverschillen')).sort((a, b) => a.nummer.localeCompare(b.nummer));

/** Een stap in het detailvenster: open het verschil in het register en klik op de stap. */
async function stap(P, server, nummer, naar, toelichting = '') {
  await P.goto(`${server.url}/#/objecten/areaal`);
  await P.click('[data-avtegel=""]');
  await P.selectOption('#av-bron', '');
  await P.fill('#av-zoek', nummer);
  await P.click(`#av-rijen tr:has-text("${nummer}")`);
  await P.waitForSelector('dialog.areaaldetail');
  if (toelichting) await P.fill('#avd-toel', toelichting);
  await P.click(`dialog.areaaldetail [data-avstap="${naar}"]`);
  if (naar === 'verwerkt' && await P.$('dialog.appvraag')) await P.click('dialog.appvraag [data-av=ja]');
  await P.waitForSelector('dialog.areaaldetail', { state: 'detached' });
}

test('Areaalverschillen: melden (object, decompositie, kaart), voorleggen, akkoord, verwerken en synchroniseren', { timeout: 300_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server, { opties: { viewport: { width: 1300, height: 900 } } });
  const { project } = await projectMetVoorbeelddata(P, 'Areaalproject');
  const objecten = (await lokaal(P, 'objecten')).filter((o) => o.projectId === project.id);
  const obj = objecten.find((o) => o.geometrie) ?? objecten[0];

  // 1. Bij een object: het materiaal klopt niet.
  await P.goto(`${server.url}/#/objecten/${obj.id}`);
  await P.click('#avmeld');
  await P.waitForSelector('dialog.areaaldialoog');
  await P.check('dialog.areaaldialoog input[value=gegevens]');
  await P.selectOption('#av-veld', 'materiaal');
  assert.match(await P.textContent('#av-huidig'), /Nu:/);
  await P.fill('#av-nieuw', 'Gewapend beton');
  await P.fill('#av-oms', 'Bij de schouw gezien: beton, geen staal.');
  await P.click('dialog.areaaldialoog button[type=submit]');
  await gemeld(P, 1);
  let lijst = await verschillen(P);
  assert.equal(lijst.length, 1);
  assert.equal(lijst[0].nummer, 'AV-0001');
  assert.equal(lijst[0].objectId, obj.id);
  assert.equal(lijst[0].voorgesteld, 'Gewapend beton');
  assert.equal(lijst[0].huidig, String(obj.materiaal ?? ''));
  await P.waitForSelector('#avblok:has-text("AV-0001")');

  // Zonder soort of toelichting: melding, niets opgeslagen.
  await P.click('#avmeld');
  await P.check('dialog.areaaldialoog input[value=ontbreekt]');
  await P.click('dialog.areaaldialoog button[type=submit]');
  await P.waitForSelector('.toast:has-text("Licht kort toe")');
  await P.click('[data-avnee]');
  assert.equal((await verschillen(P)).length, 1);

  // 2. In de decompositie: de naam van een bouwdeel klopt niet.
  await P.goto(`${server.url}/#/decompositie`);
  await P.waitForSelector('#d-bestand', { state: 'attached' });
  const csv = ['Objectcode;Object;Elementcode;Element;Bouwdeelcode;Bouwdeel;GIS-code',
    'O1;Brug;E1;Dek;B1;Dekplaat;KW-001', 'O1;Brug;E1;Dek;B2;Slijtlaag;KW-002'].join('\n');
  await P.setInputFiles('#d-bestand', { name: 'decompositie.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await P.waitForSelector('#d-overnemen');
  await P.click('#d-overnemen');
  await P.waitForSelector('.dk-rij:has-text("Dekplaat")');
  await P.click('.dk-rij:has-text("Dekplaat")');
  await P.click('#d-selectie [data-actie=areaal]');
  await P.waitForSelector('dialog.areaaldialoog');
  assert.equal(await P.locator('dialog.areaaldialoog input[value=indeling]').count(), 1, 'indeling kan bij een onderdeel');
  await P.check('dialog.areaaldialoog input[value=gegevens]');
  await P.selectOption('#av-veld', 'knoop:naam');
  await P.fill('#av-nieuw', 'Dekplaat beton');
  await P.click('dialog.areaaldialoog button[type=submit]');
  await gemeld(P, 2);
  await P.waitForSelector('.dk-rij:has-text("Dekplaat") .dk-av');
  await P.waitForSelector('#d-selectie .dk-avlijst:has-text("AV-0002")');

  // 3. Op de kaart (Objecten & GIS): iets wat buiten staat maar niet in de gegevens.
  await P.goto(`${server.url}/#/kaart`);
  await P.waitForSelector('#avplek');
  assert.equal(await P.isChecked('#avlaag'), true, 'laag met open verschillen staat aan');
  await P.click('#avplek');
  await P.waitForSelector('dialog.kaartkies .kaartkies-kaart .leaflet-tile-pane', { state: 'attached' });
  await P.click('dialog.kaartkies .kaartkies-kaart', { position: { x: 300, y: 200 } });
  await P.click('dialog.kaartkies [data-ok]');
  await P.waitForSelector('dialog.areaaldialoog');
  assert.equal(await P.isChecked('dialog.areaaldialoog input[value=nieuw]'), true);
  await P.fill('#av-oms', 'Extra afvalbak bij de steiger');
  await P.setInputFiles('#av-foto', { name: 'bak.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
  await P.waitForSelector('#av-fototel:has-text("1 foto")');
  await P.click('dialog.areaaldialoog button[type=submit]');
  await gemeld(P, 3);
  lijst = await verschillen(P);
  assert.equal(lijst.length, 3);
  const plek = lijst[2];
  assert.equal(plek.soort, 'nieuw');
  assert.ok(Number.isFinite(plek.lat) && Number.isFinite(plek.lng), 'plek vastgelegd');
  assert.equal(plek.objectId, undefined);
  assert.equal(plek.fotoIds.length, 1);

  // 4. Register: tellingen, filter, voorleggen → akkoord → verwerken (de app past object en decompositie aan).
  await P.goto(`${server.url}/#/objecten/areaal`);
  await P.waitForSelector('[data-avtegel=open] strong:has-text("3")');
  await P.selectOption('#av-bron', 'decompositie');
  assert.equal(await P.locator('#av-rijen tr[data-av]').count(), 1);
  await stap(P, server, 'AV-0001', 'voorgelegd', 'DIS 2027-01');
  await stap(P, server, 'AV-0001', 'akkoord', 'Akkoord OG');
  await stap(P, server, 'AV-0001', 'verwerkt');
  await wachtTot(async () => (await lokaal(P, 'objecten')).find((o) => o.id === obj.id).materiaal === 'Gewapend beton', { wat: 'materiaal aangepast in GIS' });
  await stap(P, server, 'AV-0002', 'akkoord');
  await stap(P, server, 'AV-0002', 'verwerkt');
  await wachtTot(async () => (await P.evaluate(async (id) => (await (await import('/js/db.js')).haal('projecten', id)).decompositie?.knopen?.some((k) => k.naam === 'Dekplaat beton'), project.id)), { wat: 'naam aangepast in de decompositie' });
  // Afwijzen vraagt een reden.
  await P.fill('#av-zoek', plek.nummer);
  await P.click(`#av-rijen tr:has-text("${plek.nummer}")`);
  await P.click('dialog.areaaldetail [data-avstap=afgewezen]');
  await P.waitForSelector('.toast:has-text("waarom")');
  await P.click('dialog.areaaldetail [data-weg]');
  lijst = await verschillen(P);
  assert.deepEqual(lijst.map((a) => a.status), ['verwerkt', 'verwerkt', 'gemeld']);
  assert.equal(lijst[0].voorgelegd.kenmerk, 'DIS 2027-01');
  assert.equal(lijst[0].besluit.toelichting, 'Akkoord OG');
  assert.match(lijst[0].verwerkt.hoe, /GIS: Hoofdmateriaal/);
  assert.deepEqual(lijst[0].historie.map((h) => h.status), ['gemeld', 'voorgelegd', 'akkoord', 'verwerkt']);

  // Export (alle verschillen).
  await P.goto(`${server.url}/#/objecten/areaal`);
  await P.click('[data-avtegel=""]');
  const [download] = await Promise.all([P.waitForEvent('download'), P.click('#av-export')]);
  assert.match(download.suggestedFilename(), /^areaalverschillen-.*\.xlsx$/);

  // 5. Naar de server en op een ander toestel zichtbaar.
  await synchroniseerNu(P);
  await wachtOpSync(P);
  assert.equal(server.rijen('areaalverschillen').length, 3);
  const b = await toestel(browser, server);
  await b.pagina.goto(`${server.url}/#/objecten/areaal`);
  await b.pagina.click('[data-avtegel=""]');
  await b.pagina.waitForSelector('#av-rijen tr:has-text("AV-0003")', { timeout: 30_000 });
  assert.equal(await b.pagina.locator('#av-rijen tr[data-av]').count(), 3);
  assert.deepEqual(fouten, []);
  assert.deepEqual(b.fouten, []);
});
