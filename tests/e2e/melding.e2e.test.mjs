// Storing of gebrek klaarzetten: exacte locatie bij een lijn of vlak, het punt van een puntobject, foto's
// en de urgenties uit het contract (Instellingen → Contract).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal } from './hulp.mjs';

// Kleine PNG (1×1) als foto.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('Melding: locatie bij lijn of vlak verplicht, punt automatisch, foto en urgenties per contract', { timeout: 180_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const a = await toestel(browser, server, { opties: { viewport: { width: 1400, height: 950 } } });
  const P = a.pagina;
  const { project } = await projectMetVoorbeelddata(P, 'Meldingproject');
  const [lijn, punt] = (await lokaal(P, 'objecten')).filter((x) => x.projectId === project.id);
  // Eén object als lijn, één als punt.
  await P.evaluate(([lijn, punt]) => new Promise((ok, mis) => {
    const q = indexedDB.open('inspectie-app');
    q.onsuccess = () => {
      const tx = q.result.transaction('objecten', 'readwrite');
      tx.objectStore('objecten').put({ ...lijn, geometrie: { type: 'LineString', coordinates: [[5.1, 52.1], [5.102, 52.1005]] } });
      tx.objectStore('objecten').put({ ...punt, geometrie: { type: 'Point', coordinates: [5.2, 52.2] } });
      tx.oncomplete = ok; tx.onerror = () => mis(tx.error);
    };
  }), [lijn, punt]);

  // Rechtstreeks in IndexedDB gezet (buiten de app om): herladen, zodat de geheugencache van de app ze ziet.
  await P.reload();
  // Urgenties uit het contract plakken en opslaan.
  await P.goto(`${server.url}/#/rapporten`);
  await P.waitForSelector('#ur-blok table');
  await P.click('#ur-plakknop');
  await P.fill('#ur-plaktekst', 'Urgentie; Termijn\nSpoed; binnen 2 uur\nHoog; binnen 24 uur\nLaag; binnen 4 weken');
  await P.click('#ur-plakover');
  await P.click('#ur-opslaan');
  await P.waitForFunction(() => document.querySelector('#ur-opslaan')?.disabled);
  const pr = (await lokaal(P, 'projecten')).find((x) => x.id === project.id);
  assert.deepEqual(pr.urgenties.map((u) => [u.label, u.termijn]), [['Spoed', 'binnen 2 uur'], ['Hoog', 'binnen 24 uur'], ['Laag', 'binnen 4 weken']]);

  // Lijnobject: zonder locatie niet op te slaan; tik op de kaart zet de speld.
  await P.goto(`${server.url}/#/storingen/nieuw?object=${encodeURIComponent(lijn.id)}`);
  await P.waitForSelector('#f-lockaart.leaflet-container');
  const segment = await P.$$eval('input[name=urgentie]', (x) => x.map((i) => [i.value, i.checked]));
  assert.equal(segment.length, 3, 'de urgenties van het contract');
  assert.equal(segment.find((x) => x[1])[0], pr.urgenties[2].id, 'kantoor: standaard de minst urgente');
  assert.match(await P.textContent('#f-locatieveld'), /tik op de kaart/i);
  await P.fill('#f-melding', 'Leuning los');
  // Uitzondering: nog een object bij deze melding.
  const derde = (await lokaal(P, 'objecten')).filter((x) => x.projectId === project.id && x.id !== lijn.id && x.id !== punt.id)[0];
  await P.click('[data-meer-kies="zoek"]');
  await P.click(`[data-kies="${derde.id}"]`);
  await P.waitForSelector('.meerchip');
  await P.click('#form button[type=submit]');
  await P.waitForSelector('#f-locatieveld.ontbreekt');
  assert.equal((await lokaal(P, 'meldingen')).length, 0, 'niet opgeslagen zonder locatie');
  const vak = await P.$('#f-lockaart');
  const b = await vak.boundingBox();
  await P.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await P.waitForSelector('#f-lockaart .leaflet-marker-icon');
  assert.match(await P.textContent('#f-loccoord'), /op de kaart gekozen/);
  await P.setInputFiles('#f-foto-input', { name: 'foto.png', mimeType: 'image/png', buffer: PNG });
  await P.waitForSelector('#f-fotos .foto img');
  await P.check(`input[name=urgentie][value="${pr.urgenties[0].id}"]`, { force: true });
  await P.click('#form button[type=submit]');
  await P.waitForFunction(() => location.hash === '#/storingen');
  let m = (await lokaal(P, 'meldingen'))[0];
  assert.equal(m.locatie.bron, 'kaart');
  assert.ok(Math.abs(m.locatie.lat - 52.1) < 0.01 && Math.abs(m.locatie.lng - 5.101) < 0.01, 'locatie op de lijn');
  assert.equal(m.fotoIds.length, 1);
  assert.ok((await lokaal(P, 'fotos')).some((f) => f.id === m.fotoIds[0] && f.meldingId === m.id), 'foto bewaard bij de melding');
  assert.equal(m.urgentie, pr.urgenties[0].id);
  assert.deepEqual(m.extraObjectIds, [derde.id]);
  // In het register: naam van de contract-urgentie in de rode chip, en het fototeken.
  await P.waitForSelector('.registertabel .label-status.urg-1');
  assert.match(await P.textContent('.registertabel .label-status.urg-1'), /Spoed/);
  assert.match(await P.textContent('.registertabel'), /1/);
  assert.ok(await P.$('.registertabel .regfoto'));
  assert.match(await P.textContent('.registertabel .regmeer'), new RegExp(derde.code));
  // Kolomfilter: object (ook het extra object telt) en urgentie.
  await P.fill('[data-kf=object]', derde.code);
  await P.waitForFunction(() => document.querySelectorAll('#s-rijen tr.reg-open').length === 1);
  await P.fill('[data-kf=object]', 'bestaat-niet-xyz');
  await P.waitForSelector('#s-rijen td.leeg');
  await P.click('#s-wis');
  await P.waitForFunction(() => document.querySelectorAll('#s-rijen tr.reg-open').length === 1 && !document.querySelector('[data-kf=object]').value);
  // Kolommen verplaatsen (via het menu) en onthouden.
  const koppen = () => P.$$eval('#s-kop th[data-kol]', (t) => t.map((x) => x.dataset.kol));
  assert.equal((await koppen())[0], 'nummer');
  await P.click('#s-kolommen');
  await P.click('[data-kolneer="nummer"]');
  await P.uncheck('[data-zien="uren"]');
  await P.click('.dialoog button[value=ok]');
  assert.deepEqual((await koppen()).slice(0, 2), ['status', 'nummer']);
  assert.ok(!(await koppen()).includes('uren'));
  // Slepen: 'melding' naar de eerste plek.
  await P.dragAndDrop('#s-kop th[data-kol=melding]', '#s-kop th[data-kol=status]');
  assert.equal((await koppen())[0], 'melding');
  await P.reload();
  await P.waitForSelector('#s-kop th[data-kol]');
  assert.equal((await koppen())[0], 'melding', 'volgorde onthouden');

  // Puntobject: locatie automatisch het punt, geen kaart.
  await P.goto(`${server.url}/#/storingen/nieuw?object=${encodeURIComponent(punt.id)}`);
  await P.waitForSelector('#f-locatieveld .mlocpunt');
  assert.equal(await P.$('#f-lockaart'), null);
  await P.fill('#f-melding', 'Paal scheef');
  await P.click('#form button[type=submit]');
  await P.waitForFunction(() => location.hash === '#/storingen');
  m = (await lokaal(P, 'meldingen')).find((x) => x.objectId === punt.id);
  assert.deepEqual(m.locatie, { lat: 52.2, lng: 5.2, bron: 'object' });
  assert.equal(m.urgentie, pr.urgenties[2].id);

  // Twee smaken herstel: eerst functioneel (blijft open, met wat nog nodig is), daarna definitief.
  const lijnMelding = (await lokaal(P, 'meldingen')).find((x) => x.objectId === lijn.id);
  const herstel = async (resultaat, wat, vervolg) => {
    await P.goto(`${server.url}/#/storing?zaak=${encodeURIComponent(lijnMelding.id)}&object=${encodeURIComponent(lijn.id)}`);
    await P.waitForSelector('input[name=resultaat]', { state: 'attached' });
    await P.click(`label:has(> input[name=resultaat][value=${resultaat}])`);
    assert.ok(await P.isChecked(`input[name=resultaat][value=${resultaat}]`));
    await P.fill('#f-omschrijving', wat);
    if (vervolg) { assert.match(await P.textContent('#f-vervolg-label'), /definitieve herstel/); await P.fill('#f-vervolg', vervolg); }
    await P.fill('#inzet-rijen input[data-iz=uren]', '1');
    await P.click('#form button[type=submit]');
    await P.waitForFunction(() => !location.hash.startsWith('#/storing?'));
  };
  await herstel('tijdelijk', 'Leuning provisorisch vastgezet', 'Nieuwe leuning plaatsen');
  await P.goto(`${server.url}/#/storingen`);
  await P.waitForSelector('.registertabel .label-status.functioneel');
  assert.match(await P.textContent('.registertabel'), /Definitief herstellen/);
  // Bij het definitieve herstel staat het functionele herstel en wat nog nodig was in beeld.
  await P.goto(`${server.url}/#/storing?zaak=${encodeURIComponent(lijnMelding.id)}&object=${encodeURIComponent(lijn.id)}`);
  await P.waitForSelector('.zaakbanner .label-status.functioneel');
  assert.match(await P.textContent('.zaakbanner'), /Nieuwe leuning plaatsen/);
  await herstel('opgelost', 'Nieuwe leuning geplaatst');
  await P.goto(`${server.url}/#/storingen`);
  await P.selectOption('#s-status', '');
  await P.waitForFunction(() => /Definitief hersteld/.test(document.querySelector('.registertabel')?.textContent ?? ''));
  assert.deepEqual(a.fouten, [], 'geen fouten in de app');
});
