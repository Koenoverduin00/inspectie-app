// Vrije koppeling GIS ↔ decompositie: meer onderdelen per GIS-vlak, met de hand ontkoppelen, en bouwdelen zonder
// GIS-vlak als punt op hun x/y-coördinaten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal, wachtTot } from './hulp.mjs';

const FOTO = process.env.SCHERMAFBEELDINGEN;
const CSV = [
  'Objectcode;Object;Elementcode;Element;Bouwdeelcode;Bouwdeel;GIS-code;Oost RD;Noord RD',
  'O1;Brug Oude Gracht;E1;Dek;B1;Dekplaat;KW-001;;',
  'O1;Brug Oude Gracht;E1;Dek;B2;Slijtlaag;KW-001;;',
  'O1;Brug Oude Gracht;E2;Leuning;B3;Hekwerk;;136500;455800',
  'O1;Brug Oude Gracht;E2;Leuning;B4;Handregel;;;',
  'O1;Brug Oude Gracht;E2;Leuning;B5;Plint;;0;0',
].join('\n');

test('Decompositie: meer onderdelen per vlak, met de hand koppelen en punten op x/y', { timeout: 180_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  const { project } = await projectMetVoorbeelddata(P, 'Decompproject');
  await P.goto(`${server.url}/#/decompositie`);
  await P.waitForSelector('#d-bestand', { state: 'attached' });
  await P.setInputFiles('#d-bestand', { name: 'decompositie.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
  await P.waitForSelector('#d-vb-koppel .tegels');
  assert.ok(await P.isChecked('[data-kpv=meerdere]'), 'meer onderdelen per vlak staat standaard aan');
  assert.match(await P.textContent('#d-vb-koppel'), /1 GIS-vlak hangt aan meer dan één onderdeel/);
  // GIS-objecten zonder match staan in een lijst met naam, met een kaartje op verzoek
  assert.ok(await P.isVisible('#d-zonder-match table tbody tr'), 'lijst GIS-objecten zonder match');
  await P.click('#d-zonder-match [data-dv-kaart=match]');
  await P.waitForSelector('[data-dv-kaartvak=match].leaflet-container');
  // Kolomnamen Oost/Noord worden niet herkend: zelf kiezen
  assert.match(await P.textContent('#d-zonder-vlak'), /0\s*op coördinaat/);
  await P.selectOption('[data-xy=x]', 'Oost RD');
  await P.selectOption('[data-xy=y]', 'Noord RD');
  await wachtTot(async () => /1\s*op coördinaat/.test(await P.textContent('#d-zonder-vlak')), { wat: 'x/y gekozen' });
  const rijen = await P.$$eval('#d-zonder-vlak tbody tr', (r) => r.map((x) => x.textContent));
  assert.equal(rijen.length, 3);
  assert.ok(rijen.some((x) => /Hekwerk/.test(x) && /136500/.test(x) && /op coördinaat/.test(x)));
  assert.ok(rijen.some((x) => /Handregel/.test(x) && /geen coördinaat/.test(x)));
  assert.ok(rijen.some((x) => /Plint/.test(x) && /geen coördinaat/.test(x) && /0 of buiten Nederland/.test(x)), '0/0 telt als zonder coördinaat');
  // Direct definitief met eigen versienummer
  await P.check('#d-def');
  await P.fill('#d-versie-nr', '3');
  await P.fill('#d-versie-opm', 'Levering december');
  if (FOTO) await P.screenshot({ path: `${FOTO}/decomp-inlezen.png`, fullPage: true });
  await P.click('#d-overnemen');
  await P.waitForSelector('#d-xy');
  const objecten = await wachtTot(async () => { const l = await lokaal(P, 'objecten'); return l.some((o) => o.decompXY) && l; }, { wat: 'punt op x/y aangemaakt' });
  const kw1 = objecten.find((o) => o.code === 'KW-001' && o.projectId === project.id);
  const pr = (await lokaal(P, 'projecten')).find((p) => p.id === project.id);
  const kn = (c) => pr.decompositie.knopen.find((k) => k.code === c);
  assert.deepEqual([kw1.decomp, ...kw1.decompMeer], [kn('B1').id, kn('B2').id], 'KW-001 hangt aan twee bouwdelen');
  const punt = objecten.find((o) => o.decompXY);
  assert.equal(punt.decomp, kn('B3').id);
  assert.ok(Math.abs(punt.lat - 52.09) < 0.02 && Math.abs(punt.lng - 5.12) < 0.02, `RD omgerekend: ${punt.lat}, ${punt.lng}`);
  assert.match(await P.textContent('#d-xy'), /2 zonder x\/y/);
  assert.deepEqual(pr.decompositie.xyKolommen, { x: 'Oost RD', y: 'Noord RD' });
  assert.equal(pr.decompositie.definitief.versie, 3);
  assert.equal(pr.decompositie.versies.at(-1).opmerking, 'Levering december');
  assert.match(await P.textContent('#d-versie'), /Definitief versie 3/);
  // Met de hand ontkoppelen: B1 los van KW-001
  await P.click(`[data-knoop="${kn('B1').id}"]`).catch(async () => {
    await P.fill('#d-zoek', 'Dekplaat');
    await P.click(`[data-knoop="${kn('B1').id}"]`);
  });
  await P.waitForSelector(`[data-ontkoppel="${kw1.id}"]`);
  assert.ok(await P.isVisible('[data-actie=koppelmodus]'));
  await P.click(`[data-ontkoppel="${kw1.id}"]`);
  await wachtTot(async () => { const o = (await lokaal(P, 'objecten')).find((x) => x.id === kw1.id); return o.decomp === kn('B2').id && !o.decompMeer.length; }, { wat: 'B1 ontkoppeld' });
  await P.click('[data-actie=koppelmodus]');
  await P.waitForSelector('.dk-koppelbalk.actief');
  if (FOTO) await P.screenshot({ path: `${FOTO}/decomp-koppelen.png`, fullPage: true });
  // Objectpagina toont alle onderdelen; het punt is herkenbaar
  await P.goto(`${server.url}/#/objecten/${punt.id}`);
  await P.waitForSelector('dl.gegevens');
  assert.match(await P.textContent('#app'), /punt op x\/y/);
  assert.deepEqual(fouten, []);
});
