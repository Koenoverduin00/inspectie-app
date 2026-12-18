// Telefoonkaart: open storingen en gebreken als eigen laag (icoontje per soort boven de omtrek van het object), pas bij inzoomen,
// met een venster om op te lossen; aan/uit onder Filter bij de werkpakketten, de keuze blijft bewaard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, wachtTot } from './hulp.mjs';

const FOTO = process.env.SCHERMAFBEELDINGEN;

test('Telefoonkaart: laag met open storingen en gebreken', { timeout: 240_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server, { opties: { viewport: { width: 1300, height: 900 } } });
  const { project, pakket } = await projectMetVoorbeelddata(P, 'Storingenkaart');
  // Een open storing (urgent) en een opgeloste: alleen de open staat op de kaart.
  const plek = await P.evaluate(async ({ projectId, objectId }) => {
    const db = await import('/js/db.js');
    const gis = await import('/js/gis.js');
    const o = await db.haal('objecten', objectId);
    const nu = new Date().toISOString();
    await db.bewaar('meldingen', { id: 'mk-open', projectId, objectId, type: 'Storing', melding: 'Slagboom blijft dicht', urgentie: 'direct',
      bron: 'kantoor', gemeldOp: nu, nummer: 'TEST-S-001', aangemaakt: nu, gewijzigd: nu });
    await db.bewaar('meldingen', { id: 'mk-dicht', projectId, objectId, type: 'Gebrek', melding: 'Al gedaan', bron: 'kantoor', gemeldOp: nu, vervallen: true, aangemaakt: nu, gewijzigd: nu });
    return gis.middelpunt(o.geometrie);
  }, { projectId: project.id, objectId: pakket.objecten[0] });

  // Pc-register: kolom "Vrij voor buiten" met een schuifje; uit = niet op de telefoons.
  const buitenVan = (id) => P.evaluate(async (i) => (await (await import('/js/db.js')).haal('meldingen', i))?.buiten, id);
  const regPc = async () => {
    await P.setViewportSize({ width: 1300, height: 900 });
    await P.goto(`${server.url}/#/storingen`);
    await P.reload();
    if (await P.locator('input[name=regw][value=lijst]').count()) await P.check('input[name=regw][value=lijst]');
    await P.waitForSelector('[data-buiten="mk-open"]', { state: 'attached' });
  };
  await regPc();
  assert.match(await P.textContent('#s-kop'), /Vrij voor buiten/);
  assert.equal(await P.isChecked('[data-buiten="mk-open"]'), true, 'standaard vrij voor buiten');
  await P.locator('label.schuifje:has([data-buiten="mk-open"])').click();
  await wachtTot(async () => (await buitenVan('mk-open')) === false, { wat: 'uit voor buiten opgeslagen' });
  assert.match(await P.textContent('label.schuifje:has([data-buiten="mk-open"])'), /Nee/);
  if (FOTO) await P.screenshot({ path: `${FOTO}/pc-register-vrij-buiten.png` });
  await P.setViewportSize({ width: 390, height: 844 });
  await P.goto(`${server.url}/#/m/storingen`);
  await P.reload();
  await P.waitForSelector('.mkop, .mleeg');
  await P.waitForTimeout(500);
  assert.doesNotMatch(await P.textContent('#app'), /TEST-S-001|Slagboom blijft dicht/, 'niet op de telefoon');
  await regPc();
  await P.locator('label.schuifje:has([data-buiten="mk-open"])').click();
  await wachtTot(async () => (await buitenVan('mk-open')) === true, { wat: 'weer vrij voor buiten' });

  await P.setViewportSize({ width: 390, height: 844 });
  await P.goto(`${server.url}/#/m/kaart`);
  await P.reload();
  await wachtTot(() => P.evaluate(() => Boolean(document.querySelector('#veldkaart')?.leafletKaart)), { wat: 'telefoonkaart' });
  const zoom = (z) => P.evaluate(([[lng, lat], zz]) => document.querySelector('#veldkaart').leafletKaart.setView([lat, lng], zz, { animate: false }), [plek, z]);

  // Uitgezoomd niet, ingezoomd wel.
  await zoom(11);
  await P.waitForTimeout(300);
  assert.equal(await P.locator('#veldkaart .storingpin').count(), 0, 'uitgezoomd geen storingen');
  await zoom(18);
  await P.waitForSelector('#veldkaart .storingpin');
  assert.equal(await P.locator('#veldkaart .storingpin').count(), 1, 'alleen de open storing');
  assert.equal(await P.locator('#veldkaart .storingpin.soort-storing').count(), 1, 'icoon van de soort storing');
  if (FOTO) await (await P.$('#veldkaart')).screenshot({ path: `${FOTO}/mobiel-storingen-kaart.png` });

  // Venster: nummer, omschrijving en Oplossen.
  await P.locator('#veldkaart .storingpin').click();
  await P.waitForSelector('.leaflet-popup-content:has-text("TEST-S-001")');
  assert.match(await P.textContent('.leaflet-popup-content'), /Slagboom blijft dicht/);
  if (FOTO) await (await P.$('#veldkaart')).screenshot({ path: `${FOTO}/mobiel-storing-popup.png` });
  await P.click('.leaflet-popup-content a:has-text("Oplossen")');
  await wachtTot(() => P.url().includes('#/m/storing?zaak=mk-open'), { wat: 'naar oplossen' });
  // Vanuit het register: type en soort werk liggen vast, het meldmoment staat ingevuld.
  await P.waitForSelector('form .vastwaarde');
  assert.equal(await P.$('select[name=stype]'), null, 'type niet aan te passen');
  assert.equal(await P.$('select[name=soort]'), null, 'soort werk niet aan te passen');
  assert.equal(await P.$eval('input[name=stype]', (e) => e.value), 'Storing');
  assert.ok(await P.$eval('input[name=soort]', (e) => e.value), 'soort werk ingevuld');
  assert.match(await P.$eval('#f-gemeld', (e) => e.value), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'meldmoment ingevuld');
  // Foto vóór uit de bibliotheek (invoer zonder camera-capture) naast de cameraknop.
  const bib = P.locator('#fotos-voor .fotobib input');
  assert.equal(await bib.count(), 1, 'knop Uit bibliotheek');
  assert.equal(await bib.getAttribute('capture'), null, 'bibliotheek opent geen camera');
  assert.ok(await P.isVisible('#fotos-voor .fotobib'));
  await bib.setInputFiles({ name: 'oud.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
  await P.waitForSelector('#fotos-voor .foto img');

  // Alleen storingen en gebreken: alle werkpakketten uit, storingen aan.
  await P.goto(`${server.url}/#/m/kaart`);
  await wachtTot(() => P.evaluate(() => Boolean(document.querySelector('#veldkaart')?.leafletKaart)), { wat: 'telefoonkaart' });
  await zoom(11);
  await P.click('#mfilter');
  await P.waitForSelector('dialog.mfilterblad[open] #mf-storingen:checked');
  await P.click('#mf-geen');
  await wachtTot(async () => /Toon 1 storing en gebreken/.test(await P.textContent('#mf-toon')), { wat: 'knop alleen storingen' });
  assert.equal(await P.isDisabled('#mf-toon'), false);
  await P.click('#mf-toon');
  await P.waitForSelector('#mpkchip.actief:has-text("Alleen storingen en gebreken")');
  await wachtTot(() => P.evaluate(() => Boolean(document.querySelector('#veldkaart')?.leafletKaart)), { wat: 'telefoonkaart' });
  await P.waitForSelector('#veldkaart .storingpin');
  assert.match(await P.textContent('#mtelling'), /^1 open storing en gebreken/, 'geen objecten van werkpakketten');
  assert.equal(await P.isVisible('.mtedoenseg'), false);
  // Het object van de storing blijft zichtbaar (omtrek in de kleur van de soort), ook zonder werkpakket op de kaart.
  assert.ok(await P.evaluate(() => {
    let omtrek = false;
    document.querySelector('#veldkaart').leafletKaart.eachLayer((l) => { if (l.getLatLngs && l.options?.color === '#ffcc00') omtrek = true; });
    return omtrek;
  }), 'omtrek van het object');
  if (FOTO) await P.screenshot({ path: `${FOTO}/mobiel-alleen-storingen.png` });
  // Terug naar alle werkpakketten met het kruisje.
  await P.click('#mpkchip [data-wis=pakketten]');
  await wachtTot(async () => !/Alleen storingen/.test(await P.textContent('#mfilterchips')), { wat: 'weer alle werkpakketten' });
  await wachtTot(async () => /te doen/.test(await P.textContent('#mtelling')), { wat: 'objecten terug' });

  // Uitzetten onder Filter (bij de werkpakketten): weg, telt als filter, en na herladen nog steeds uit.
  await P.goto(`${server.url}/#/m/kaart`);
  await wachtTot(() => P.evaluate(() => Boolean(document.querySelector('#veldkaart')?.leafletKaart)), { wat: 'telefoonkaart' });
  await P.click('#mfilter');
  await P.waitForSelector('dialog.mfilterblad[open] #mf-storingen:checked');
  assert.match(await P.textContent('.mfstoring'), /Storingen en gebreken\s*1 open/);
  if (FOTO) await P.screenshot({ path: `${FOTO}/mobiel-filter-storingen.png` });
  await P.locator('.mfstoring').click();
  await P.click('#mf-toon');
  await P.waitForSelector('#mfilterteller:not([hidden])');
  await P.reload();
  await P.click('#mfilter');
  await P.waitForSelector('dialog.mfilterblad[open] #mf-storingen:not(:checked)');
  await P.click('dialog.mfilterblad[open] .mfkop button');
  await wachtTot(() => P.evaluate(() => Boolean(document.querySelector('#veldkaart')?.leafletKaart)), { wat: 'telefoonkaart' });
  await zoom(18);
  await P.waitForTimeout(300);
  assert.equal(await P.locator('#veldkaart .storingpin').count(), 0, 'blijft uit');
  assert.deepEqual(fouten, []);
});
