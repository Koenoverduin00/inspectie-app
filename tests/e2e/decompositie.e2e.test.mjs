// Vrije koppeling GIS ↔ decompositie: meer onderdelen per GIS-vlak, met de hand ontkoppelen, en bouwdelen zonder
// GIS-vlak als punt op hun x/y-coördinaten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal, wachtTot } from './hulp.mjs';

const FOTO = process.env.SCHERMAFBEELDINGEN;
const CSV = [
  'Objectcode;Object;Elementcode;Element;Bouwdeelcode;Bouwdeel;GIS-code;X;Y',
  'O1;Brug Oude Gracht;E1;Dek;B1;Dekplaat;KW-001;;',
  'O1;Brug Oude Gracht;E1;Dek;B2;Slijtlaag;KW-001;;',
  'O1;Brug Oude Gracht;E2;Leuning;B3;Hekwerk;;136500;455800',
  'O1;Brug Oude Gracht;E2;Leuning;B4;Handregel;;;',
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
  assert.match(await P.textContent('#d-vb-koppel'), /1 bouwdeel zonder GIS-vlak op x\/y intekenen/);
  assert.match(await P.textContent('#d-vb-koppel'), /1 bouwdeel heeft geen GIS-vlak en geen x\/y/);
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
  assert.match(await P.textContent('#d-xy'), /1 zonder x\/y/);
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
