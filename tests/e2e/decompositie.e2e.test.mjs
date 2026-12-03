// Vrije koppeling GIS ↔ decompositie: meer onderdelen per GIS-vlak, met de hand ontkoppelen, en bouwdelen zonder
// GIS-vlak als punt op hun x/y-coördinaten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal, wachtTot, wachtOpSync, synchroniseerNu } from './hulp.mjs';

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

// Regressie: bij het bijwerken van de decompositie werden alle opnieuw gekoppelde GIS-objecten als "op twee toestellen
// tegelijk gewijzigd" gemeld, omdat de server tijden als "…+00:00" teruggeeft en de app ze als tekst vergeleek.
test('Decompositie bijwerken na synchroniseren geeft geen onterechte conflicten', { timeout: 180_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  const { project } = await projectMetVoorbeelddata(P, 'Conflictproject');
  const lees = async (csv) => {
    await P.goto(`${server.url}/#/decompositie`);
    await P.waitForSelector('#d-bestand', { state: 'attached' });
    await P.setInputFiles('#d-bestand', { name: 'decompositie.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await P.waitForSelector('#d-vb-koppel .tegels');
    if (!(await P.isChecked('[data-kpv=overschrijven]'))) await P.check('[data-kpv=overschrijven]');
    await P.waitForSelector('#d-overnemen');
    await P.click('#d-overnemen');
    await P.waitForSelector('#d-xy');
  };
  const kop = 'Objectcode;Object;Elementcode;Element;Bouwdeelcode;Bouwdeel;GIS-code';
  await lees([kop, 'O1;Brug;E1;Dek;B1;Dekplaat;KW-001', 'O1;Brug;E1;Dek;B2;Slijtlaag;KW-002', 'O1;Brug;E2;Leuning;B3;Hekwerk;KW-003'].join('\n'));
  await synchroniseerNu(P);
  await wachtOpSync(P);
  // Nieuwe levering: de GIS-vlakken schuiven door naar andere bouwdelen (alle koppelingen veranderen)
  await lees([kop, 'O1;Brug;E1;Dek;B1;Dekplaat;KW-002', 'O1;Brug;E1;Dek;B2;Slijtlaag;KW-003', 'O1;Brug;E2;Leuning;B3;Hekwerk;KW-001'].join('\n'));
  await synchroniseerNu(P);
  await wachtOpSync(P);
  await synchroniseerNu(P);
  await wachtOpSync(P);
  const metConflict = (await lokaal(P, 'objecten')).filter((o) => o.projectId === project.id && o.conflict);
  assert.deepEqual(metConflict.map((o) => o.code), [], 'geen objecten met een conflict');
  const pr = (await lokaal(P, 'projecten')).find((p) => p.id === project.id);
  const kw1 = (await lokaal(P, 'objecten')).find((o) => o.code === 'KW-001' && o.projectId === project.id);
  assert.equal(kw1.decomp, pr.decompositie.knopen.find((k) => k.code === 'B3').id, 'nieuwe koppeling is opgeslagen');
  await P.goto(`${server.url}/#/objecten`);
  await P.waitForSelector('.paginakop');
  await P.waitForTimeout(500);
  assert.equal(await P.locator('.conflictbanner').count(), 0, 'geen conflictmelding');
  // Al eerder ontstane onterechte conflicten (alleen de koppeling verschilt) worden vanzelf opgeruimd; een echt verschil blijft.
  await P.evaluate(async ({ pid }) => {
    const db = await import('./js/db.js');
    const alle = (await db.alle('objecten')).filter((o) => o.projectId === pid);
    const kw1 = alle.find((o) => o.code === 'KW-001');
    const kw2 = alle.find((o) => o.code === 'KW-002');
    const t = '2026-11-30T09:00:00+00:00';
    await db.bewaar('objecten', { ...kw1, conflict: { versies: [{ gewijzigd: t, door: 'beheer@test.nl', data: { ...kw1, decomp: 'oud', decompMeer: [], conflict: undefined } }] } });
    await db.bewaar('objecten', { ...kw2, conflict: { versies: [{ gewijzigd: t, door: 'ander@test.nl', data: { ...kw2, naam: 'Andere naam', conflict: undefined } }] } });
  }, { pid: project.id });
  await P.goto(`${server.url}/#/`);
  await P.waitForSelector('.conflictbanner');
  assert.match(await P.textContent('.conflictbanner'), /1 object is op twee toestellen/);
  await wachtTot(async () => { const o = (await lokaal(P, 'objecten')).find((x) => x.code === 'KW-001' && x.projectId === project.id); return !o.conflict; }, { wat: 'onterecht conflict opgeruimd' });
  // Alles in één keer: de eigen versie houden
  await P.goto(`${server.url}/#/conflicten`);
  await P.waitForSelector('.conflictkaart');
  assert.equal(await P.locator('#c-alles-hier').count(), 0, 'bij één conflict geen knop voor alles');
  await P.evaluate(async ({ pid }) => {
    const db = await import('./js/db.js');
    const kw3 = (await db.alle('objecten')).find((o) => o.projectId === pid && o.code === 'KW-003');
    await db.bewaar('objecten', { ...kw3, conflict: { versies: [{ gewijzigd: '2026-11-30T09:00:00+00:00', door: 'ander@test.nl', data: { ...kw3, naam: 'Nog een naam', conflict: undefined } }] } });
  }, { pid: project.id });
  await P.goto(`${server.url}/#/`);
  await P.goto(`${server.url}/#/conflicten`);
  await P.waitForSelector('#c-alles-hier');
  assert.match(await P.textContent('.conflictalles'), /2 objecten/);
  await P.click('#c-alles-hier');
  await P.click('[data-av=ja]');
  await P.waitForSelector('#conflicten .leeg, #conflicten :text("geen conflicten")');
  assert.equal((await lokaal(P, 'objecten')).filter((o) => o.projectId === project.id && o.conflict).length, 0);
  assert.deepEqual(fouten, []);
});

test('Koppelen met een filter: voorwaarde bouwen met knoppen, fout blokkeert overnemen', { timeout: 180_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  const { project } = await projectMetVoorbeelddata(P, 'Filterproject');
  const csv = ['Objectcode;Object;Elementcode;Element;Bouwdeelcode;Bouwdeel;GIS-code;Materiaal',
    'O1;Brug;E1;Dek;B1;Dekplaat;KW-001;Beton', 'O1;Brug;E1;Dek;B2;Slijtlaag;KW-002;Asfalt', 'O1;Brug;E2;Groen;B3;Gras;GV-001;Gras'].join('\n');
  await P.goto(`${server.url}/#/decompositie`);
  await P.waitForSelector('#d-bestand', { state: 'attached' });
  await P.setInputFiles('#d-bestand', { name: 'decompositie.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await P.waitForSelector('#d-vb-koppel .tegels');
  const gekoppeld = async () => Number(await P.textContent('.dv-tegels .tegel:first-child strong'));
  assert.equal(await gekoppeld(), 3);
  await P.click('.dv-filter > summary');
  // GIS: type is niet gelijk aan Groenvak
  const gis = '.dv-filterblok[data-filter=gis]';
  await P.selectOption(`${gis} [data-fv=veld]`, 'type');
  await P.selectOption(`${gis} [data-fv=bew]`, '<>');
  await P.fill(`${gis} [data-fv=waarde]`, 'Groenvak');
  await P.click(`${gis} [data-fk=AND]`);
  await wachtTot(async () => (await P.inputValue(`${gis} textarea`)) === "type <> 'Groenvak'", { wat: 'voorwaarde gemaakt' });
  assert.equal(await gekoppeld(), 2);
  assert.match(await P.textContent(`${gis} .dv-filteruitkomst`), /doen mee/);
  // Decompositie: Materiaal is gelijk aan beton (hoofdletters maken niet uit)
  const dec = '.dv-filterblok[data-filter=dec]';
  await P.selectOption(`${dec} [data-fv=veld]`, 'Materiaal');
  await P.fill(`${dec} [data-fv=waarde]`, 'beton');
  await P.click(`${dec} [data-fk=AND]`);
  await wachtTot(async () => (await gekoppeld()) === 1, { wat: 'alleen B1' });
  assert.match(await P.textContent(`${dec} .dv-filteruitkomst`), /1\s*van 6 onderdelen/);
  // Met de hand een fout maken: duidelijke melding, overnemen geblokkeerd
  await P.fill(`${dec} textarea`, "Materiaal = 'beton");
  await P.press(`${dec} textarea`, 'Tab');
  await P.waitForSelector(`${dec} .dv-filteruitkomst.fout`);
  assert.match(await P.textContent(`${dec} .dv-filteruitkomst`), /niet afgesloten/);
  await P.click('#d-overnemen');
  await P.waitForSelector('.toast-fout:has-text("filter")');
  await P.fill(`${dec} textarea`, "Materiaal = 'beton' OR elementcode = 'E2'");
  await P.press(`${dec} textarea`, 'Tab');
  await wachtTot(async () => (await gekoppeld()) === 1, { wat: 'B1 (B3 valt af door GIS-filter)' });
  if (FOTO) await P.screenshot({ path: `${FOTO}/decomp-filter.png`, fullPage: true });
  await P.click('#d-overnemen');
  await P.waitForSelector('#d-xy');
  const pr = (await lokaal(P, 'projecten')).find((p) => p.id === project.id);
  assert.equal(pr.decompositie.koppeling.gisFilter, "type <> 'Groenvak'");
  assert.equal(pr.decompositie.koppeling.decFilter, "Materiaal = 'beton' OR elementcode = 'E2'");
  const obj = (await lokaal(P, 'objecten')).filter((o) => o.projectId === project.id);
  const kn = (c) => pr.decompositie.knopen.find((k) => k.code === c).id;
  assert.equal(obj.find((o) => o.code === 'KW-001').decomp, kn('B1'));
  assert.ok(!obj.find((o) => o.code === 'KW-002').decomp, 'KW-002 niet gekoppeld (Asfalt valt buiten het filter)');
  assert.ok(!obj.find((o) => o.code === 'GV-001').decomp, 'GV-001 niet gekoppeld (Groenvak valt buiten het filter)');
  assert.deepEqual(fouten, []);
});
