// Natuur en omgeving: PDOK-lagen op de kaart, per object in welk gebied het ligt en de controle per werkpakket.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal, wachtTot } from './hulp.mjs';

const FOTO = process.env.SCHERMAFBEELDINGEN;
const ECHT = process.env.ECHTE_PDOK === '1'; // met echte PDOK-antwoorden (voor schermafbeeldingen)

test('Natuur en omgeving: kaartlagen, objectinformatie en controle per werkpakket', { timeout: 300_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  await P.context().route('https://api.open-meteo.com/**', (route) => route.fulfill({ status: 503, body: '' }));
  if (!ECHT) {
    await P.context().route(/service\.pdok\.nl\/.*GetFeatureInfo/i, (route) => {
      const url = route.request().url();
      const json = (features) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ type: 'FeatureCollection', features }) });
      if (url.includes('natura2000')) return json([{ properties: { naamN2K: 'Testduinen', beschermin: 'VR+HR', nr: '99' } }]);
      if (url.includes('Gemeentegebied')) return json([{ properties: { naam: 'Testgemeente', ligtInProvincieNaam: 'Utrecht' } }]);
      if (url.includes('dtm_05m')) return json([{ properties: { value_list: '1.25' } }]);
      if (url.includes('wetlands')) return route.fulfill({ status: 500, body: 'stuk' });
      return json([]);
    });
  }
  await projectMetVoorbeelddata(P, 'Omgevingproject');
  const objecten = (await lokaal(P, 'objecten')).filter((o) => o.lat !== '' && o.lat != null);
  const o = objecten[0];

  // --- Object: blok "Natuur en omgeving" ---
  await P.goto(`${server.url}/#/objecten/${o.id}`);
  await P.waitForSelector('#omgeving-info dl', { timeout: 30_000 });
  if (!ECHT) {
    assert.match(await P.textContent('#omgeving-info [data-omgeving=natura2000]'), /Testduinen\s*Vogel- en Habitatrichtlijn · gebied 99/);
    assert.match(await P.textContent('#omgeving-info [data-omgeving=nnn]'), /Nee/);
    assert.match(await P.textContent('#omgeving-info [data-omgeving=wetlands]'), /onbekend/, 'fout bij PDOK: onbekend, geen "Nee"');
    assert.match(await P.textContent('#omgeving-info [data-omgeving=gemeenten]'), /Testgemeente\s*provincie Utrecht/);
    assert.match(await P.textContent('#omgeving-info [data-omgeving=ahn]'), /1,25 m NAP/);
    assert.match(await P.textContent('#omgeving-info .omg-let'), /Ligt in Natura 2000\./);
  }
  if (FOTO) await (await P.$('#omgeving-info')).screenshot({ path: `${FOTO}/omgeving-object.png` });

  // --- Kaart: lagen aanzetten, onthouden per apparaat ---
  await P.goto(`${server.url}/#/kaart`);
  await P.waitForSelector('.kaartkeuze-knop');
  await P.click('.kaartkeuze-knop');
  await P.click('.kaartkeuze-omgeving summary');
  await P.check('[data-omg=natura2000]');
  await P.check('[data-omg=nnn]');
  await wachtTot(async () => (await P.$$('.omglaag-natura2000 img')).length > 0 && (await P.$$('.omglaag-nnn img')).length > 0, { wat: 'omgevingslagen op de kaart' });
  const tegel = await P.$eval('.omglaag-natura2000 img', (i) => i.src);
  assert.match(tegel, /service\.pdok\.nl\/rvo\/natura2000\/wms\/v1_0.*layers=natura2000/i);
  if (FOTO) { await P.waitForTimeout(ECHT ? 3000 : 300); await P.screenshot({ path: `${FOTO}/omgeving-kaart.png` }); }
  await P.reload();
  await P.waitForSelector('.omglaag-natura2000', { state: 'attached' });
  await P.click('.kaartkeuze-knop');
  assert.equal(await P.isChecked('[data-omg=natura2000]'), true, 'keuze onthouden');
  assert.equal(await P.$eval('.kaartkeuze-omgeving', (d) => d.open), true, 'paneel open als er een laag aan staat');
  await P.uncheck('[data-omg=natura2000]');
  await wachtTot(async () => !(await P.$('.omglaag-natura2000')), { wat: 'laag weer uit' });

  // --- Werkpakket: controle van alle objecten ---
  const metLoc = new Set(objecten.map((x) => x.id));
  const pakket = (await lokaal(P, 'werkpakketten')).find((p) => (p.objecten ?? []).some((oid) => metLoc.has(oid)));
  await P.goto(`${server.url}/#/werkpakketten/${pakket.id}`);
  await P.waitForSelector('#omg-controleer');
  await P.click('#omg-controleer');
  await wachtTot(async () => /objecten gecontroleerd/.test(await P.textContent('#omg-status')), { wat: 'controle klaar', tijd: 60_000 })
    .catch(async (e) => { console.log('STATUS', await P.textContent('#omg-status'), fouten); throw e; });
  if (!ECHT) {
    const n = (pakket.objecten ?? []).filter((oid) => metLoc.has(oid)).length;
    assert.match(await P.textContent('#omg-uitkomst'), new RegExp(`${n} van de ${n} objecten liggen in een beschermd gebied`));
    assert.match(await P.textContent('#omg-uitkomst'), /Natura 2000\s*Testduinen/);
    assert.ok(await P.$('#omg-uitkomst a[href^="#/objecten/"]'));
    assert.match(await P.textContent('#omg-status'), /Niet \(volledig\) op te vragen: Wetlands \(Ramsar\)/);
  }
  if (FOTO) await (await P.$('#omgevingcontrole')).screenshot({ path: `${FOTO}/omgeving-pakket.png` });
  assert.deepEqual(fouten.filter((f) => !/service\.pdok\.nl|Failed to load resource|status of 5\d\d/.test(f)), []);
});
