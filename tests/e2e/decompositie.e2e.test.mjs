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

test('Werkpakket samenstellen met een filter: voorwaarde bouwen met knoppen, op GIS en op de decompositie', { timeout: 180_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  await projectMetVoorbeelddata(P, 'Filterproject');
  // Decompositie met materiaal per bouwdeel, direct definitief
  const csv = ['Objectcode;Object;Elementcode;Element;Bouwdeelcode;Bouwdeel;GIS-code;Materiaal',
    'O1;Brug;E1;Dek;B1;Dekplaat;KW-001;Beton', 'O1;Brug;E1;Dek;B2;Slijtlaag;KW-002;Asfalt', 'O1;Brug;E2;Groen;B3;Gras;GV-001;Gras'].join('\n');
  await P.goto(`${server.url}/#/decompositie`);
  await P.waitForSelector('#d-bestand', { state: 'attached' });
  await P.setInputFiles('#d-bestand', { name: 'decompositie.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await P.waitForSelector('#d-vb-koppel .tegels');
  assert.equal(await P.locator('#d-vb-koppel .dv-filter').count(), 0, 'geen filter bij de koppeling decompositie–GIS');
  await P.check('#d-def');
  await P.click('#d-overnemen');
  await P.waitForSelector('#d-xy');
  assert.equal(await P.locator('#d-handfilter').count(), 0, 'geen filter bij het handmatig koppelen');
  // Staat van het areaal: per bouwdeel van de decompositie (niet per GIS-object)
  const prId = (await lokaal(P, 'projecten')).find((x) => x.decompositie?.knopen?.length).id;
  await P.evaluate((k) => localStorage.setItem(k, JSON.stringify([{ id: 'condities' }])), `inspectie-app:dashboard:${prId}:opdrachtnemer`);
  await P.goto(`${server.url}/#/`);
  await P.waitForSelector('[data-staat]');
  assert.equal(await P.getAttribute('[data-staat]', 'data-staat'), 'decompositie');
  assert.match(await P.textContent('[data-staat]'), /Per bouwdeel van de NEN 2767-decompositie \(3\)/);
  assert.equal((await P.$$eval('[data-staat] .balk strong', (x) => x.map((e) => Number(e.textContent)))).reduce((a, b) => a + b, 0), 3, 'drie bouwdelen geteld');
  if (FOTO) await (await P.$('[data-staat]')).screenshot({ path: `${FOTO}/staat-areaal.png` });

  await P.goto(`${server.url}/#/werkpakketten/nieuw`);
  await P.waitForSelector('#pk-sqlfilter .dv-filter');
  const rijen = async () => P.$$eval('#z-rijen tr [data-kies]', (r) => r.length);
  const alle = await rijen();
  assert.ok(alle >= 8);
  await P.click('#pk-sqlfilter .dv-filter > summary');
  // GIS: type is niet gelijk aan Groenvak (Enter voegt toe en verstuurt het formulier niet)
  const gis = '.dv-filterblok[data-filter=pgis]';
  await P.selectOption(`${gis} [data-fv=veld]`, 'type');
  await P.selectOption(`${gis} [data-fv=bew]`, '<>');
  await P.fill(`${gis} [data-fv=waarde]`, 'Groenvak');
  await P.press(`${gis} [data-fv=waarde]`, 'Enter');
  await wachtTot(async () => (await P.inputValue(`${gis} textarea`)) === "type <> 'Groenvak'", { wat: 'voorwaarde gemaakt' });
  assert.match(P.url(), /werkpakketten\/nieuw/, 'formulier niet verstuurd');
  const zonderGroen = await rijen();
  assert.ok(zonderGroen < alle && zonderGroen > 1, `${zonderGroen} van ${alle}`);
  // Decompositie: bouwdelen van beton (hoofdletters maken niet uit) → alleen het vlak van B1
  const dec = '.dv-filterblok[data-filter=pdec]';
  await P.selectOption(`${dec} [data-fv=veld]`, 'Materiaal');
  await P.fill(`${dec} [data-fv=waarde]`, 'beton');
  await P.click(`${dec} [data-fk=AND]`);
  await wachtTot(async () => (await rijen()) === 1, { wat: 'alleen KW-001' });
  assert.match(await P.textContent('#z-rijen'), /KW-001/);
  assert.match(await P.textContent(`${dec} .dv-filteruitkomst`), /1\s*van 6 onderdelen/);
  assert.equal(await P.$$eval('#pk-boom .dk-rij', (r) => r.length), 3, 'boom toont O1 › E1 › B1');
  // OF: ook asfalt
  await P.fill(`${dec} [data-fv=waarde]`, 'asfalt');
  await P.click(`${dec} [data-fk=OR]`);
  await wachtTot(async () => (await rijen()) === 2, { wat: 'KW-001 en KW-002' });
  // Fout met de hand: uitleg, filter niet gebruikt
  await P.fill(`${gis} textarea`, "type <> 'Groenvak");
  await P.press(`${gis} textarea`, 'Tab');
  await P.waitForSelector(`${gis} .dv-filteruitkomst.fout`);
  assert.match(await P.textContent(`${gis} .dv-filteruitkomst`), /niet afgesloten/);
  await P.fill(`${gis} textarea`, "type <> 'Groenvak'");
  await P.press(`${gis} textarea`, 'Tab');
  await P.waitForSelector(`${gis} .dv-filteruitkomst:not(.fout)`);
  if (FOTO) await P.screenshot({ path: `${FOTO}/pakket-filter.png`, fullPage: true });
  await P.click('#alles-erin');
  await wachtTot(async () => /2 objecten in pakket/.test(await P.textContent('#teller')), { wat: '2 in pakket' });
  // Onderdeel kiezen in de boom: net label, en de kaart zoomt naar de objecten eronder met een markering
  const pr = (await lokaal(P, 'projecten')).find((x) => x.decompositie?.knopen?.some((k) => k.code === 'B1'));
  const b1 = pr.decompositie.knopen.find((k) => k.code === 'B1').id;
  const zoom = () => P.evaluate(() => document.querySelector('#samenstelkaart').leafletKaart.getZoom());
  const zoomVoor = await zoom();
  await P.click(`[data-dfilter="${b1}"]`);
  await P.waitForSelector('.pk-gekozen');
  assert.match(await P.textContent('.pk-gekozen'), /B1 Dekplaat/);
  assert.match(await P.textContent('.pk-gekozen'), /O1 Brug › E1 Dek/);
  assert.match(await P.textContent('.pk-gekozen'), /1 object hieronder · 1 op de kaart/);
  await P.waitForSelector('#samenstelkaart .groepmarkering');
  assert.match(await P.textContent('#samenstelkaart .groepmarkering'), /Bouwdeel B1 Dekplaat/);
  assert.ok((await zoom()) > zoomVoor, 'ingezoomd op het gekozen onderdeel');
  if (FOTO) await (await P.$('#pk-decompfilter')).evaluate((el) => el.closest('section').scrollIntoView());
  if (FOTO) await P.screenshot({ path: `${FOTO}/pakket-gekozen.png`, clip: await P.evaluate(() => { const r = document.querySelector('#pk-decompfilter').getBoundingClientRect(); const k = document.querySelector('#samenstelkaart').getBoundingClientRect(); return { x: r.x - 20, y: r.y + window.scrollY - 20, width: r.width + 40, height: k.bottom - r.top + 40 }; }), fullPage: true });
  await P.click('.pk-gekozen [data-dwis]');
  await wachtTot(async () => (await P.locator('#samenstelkaart .groepmarkering').count()) === 0, { wat: 'markering weg' });
  // Klik op een code in de lijst: naar dat object op de kaart
  await P.click('#z-rijen [data-naar]:has-text("KW-002")');
  await P.waitForSelector('#samenstelkaart .groepmarkering');
  assert.match(await P.textContent('#samenstelkaart .groepmarkering'), /KW-002/);
  assert.equal(await P.locator('#z-rijen tr.aangewezen').count(), 1);
  if (FOTO) await P.screenshot({ path: `${FOTO}/pakket-naar-object.png`, fullPage: true });
  // Klikken op de kaart: standaard alleen aanwijzen; toevoegen/verwijderen is een optie
  const klikOpKaart = (code) => P.evaluate((c) => document.querySelector('#samenstelkaart').leafletKaart.eachLayer((l) => { if (l.object?.code === c) l.fire('click'); }), code);
  assert.equal(await P.isChecked('#kaart-kiezen'), false, 'kiezen via de kaart staat standaard uit');
  await klikOpKaart('KW-001');
  await wachtTot(async () => /KW-001/.test(await P.textContent('#z-rijen tr.aangewezen')), { wat: 'KW-001 aangewezen in de lijst' });
  // Venster met alle eigenschappen van het vlak
  await P.waitForSelector('dialog.eigenschappen[open]');
  const eig = await P.textContent('dialog.eigenschappen');
  assert.match(eig, /KW-001/);
  assert.match(eig, /In dit werkpakket/);
  assert.match(eig, /GIS-kenmerken/);
  assert.match(eig, /Decompositie/);
  if (FOTO) await P.screenshot({ path: `${FOTO}/pakket-eigenschappen.png` });
  await P.click('dialog.eigenschappen [data-weg]');
  await P.waitForSelector('dialog.eigenschappen', { state: 'detached' });
  assert.match(await P.textContent('#teller'), /2 objecten in pakket/, 'klik veranderde niets aan het pakket');
  assert.ok(await P.evaluate(() => document.querySelector('#samenstelkaart').offsetHeight) >= 520, 'kaart is hoger');
  // Uit het venster: uit het pakket halen en weer toevoegen
  await klikOpKaart('KW-001');
  await P.click('dialog.eigenschappen [data-eigknop]');
  await wachtTot(async () => /1 objecten in pakket/.test(await P.textContent('#teller')), { wat: 'KW-001 eruit via het venster' });
  await klikOpKaart('KW-001');
  assert.match(await P.textContent('dialog.eigenschappen'), /Niet in dit werkpakket/);
  await P.click('dialog.eigenschappen [data-eigknop]');
  await wachtTot(async () => /2 objecten in pakket/.test(await P.textContent('#teller')), { wat: 'KW-001 erin via het venster' });
  await P.check('#kaart-kiezen');
  await wachtTot(async () => /toe te voegen of eruit te halen/.test(await P.textContent('#kaart-hint')), { wat: 'hint kiezen' });
  await klikOpKaart('KW-001');
  await wachtTot(async () => /1 objecten in pakket/.test(await P.textContent('#teller')), { wat: 'KW-001 eruit via de kaart' });
  await klikOpKaart('KW-001');
  await wachtTot(async () => /2 objecten in pakket/.test(await P.textContent('#teller')), { wat: 'KW-001 erin via de kaart' });
  // Hoeveelheden: alleen als je erop afrekent
  assert.equal(await P.isChecked('#f-ophoeveelheid'), false);
  assert.equal(await P.isVisible('#posten'), false, 'geen bestekposten zonder afrekenen op hoeveelheden');
  await P.check('#f-ophoeveelheid');
  await P.waitForSelector('#posten [data-pf=omschrijving]');
  await P.fill('#posten [data-pf=omschrijving]', 'Zetsteen herstel');
  await P.fill('#posten [data-pf=hoeveelheid]', '300');
  if (FOTO) await (await P.$('.hoeveelhedenkaart')).screenshot({ path: `${FOTO}/pakket-hoeveelheden.png` });
  // Opslaan, en daarna bij het bewerken van het bestaande pakket verder filteren
  await P.fill('#f-code', 'WP-FILTER-1');
  await P.fill('#form [name=naam]', 'Pakket met filter');
  await P.click('#form button[type=submit]');
  const pakket = await wachtTot(async () => (await lokaal(P, 'werkpakketten')).find((x) => x.code === 'WP-FILTER-1'), { wat: 'pakket opgeslagen' });
  assert.equal(pakket.objecten.length, 2);
  assert.equal(pakket.opHoeveelheid, true);
  assert.deepEqual(pakket.posten.map((x) => [x.omschrijving, x.hoeveelheid]), [['Zetsteen herstel', 300]]);
  assert.deepEqual(pakket.selectieFilter, { gis: "type <> 'Groenvak'", dec: "Materiaal = 'beton' OR Materiaal = 'asfalt'" }, 'filter bewaard bij het pakket');
  // Een nieuw pakket begint zonder filter (eerst wachten tot de app na opslaan is doorgegaan, anders staat het oude formulier nog in beeld)
  await P.waitForFunction(() => !location.hash.startsWith('#/werkpakketten/nieuw'));
  await P.waitForSelector('#pk-sqlfilter', { state: 'detached' });
  await P.goto(`${server.url}/#/werkpakketten/nieuw`);
  await P.waitForSelector('#pk-sqlfilter .dv-filter');
  assert.equal(await P.locator('#pk-sqlfilter .dv-filter[open]').count(), 0);
  assert.equal(await P.inputValue(`${gis} textarea`), '');
  assert.equal(await rijen(), alle);
  await P.goto(`${server.url}/#/werkpakketten/${pakket.id}/bewerken`);
  await P.waitForSelector('#pk-sqlfilter .dv-filter[open]');
  assert.equal(await P.inputValue(`${gis} textarea`), "type <> 'Groenvak'", 'eigen filter van dit pakket');
  await wachtTot(async () => /2 objecten in pakket/.test(await P.textContent('#teller')), { wat: 'bestaande objecten' });
  assert.equal(await P.isChecked('#f-ophoeveelheid'), true, 'hoeveelheden blijven aan bij bewerken');
  await P.uncheck('#f-ophoeveelheid');
  await P.click(`${dec} [data-fk=wis]`);
  await P.fill(`${gis} textarea`, "code = 'KW-003'");
  await P.press(`${gis} textarea`, 'Tab');
  await wachtTot(async () => (await rijen()) === 1, { wat: 'alleen KW-003' });
  await P.click('#alles-erin');
  await wachtTot(async () => /3 objecten in pakket/.test(await P.textContent('#teller')), { wat: '3 in pakket' });
  await P.click('#form button[type=submit]');
  await wachtTot(async () => (await lokaal(P, 'werkpakketten')).find((x) => x.id === pakket.id).objecten.length === 3, { wat: 'bewerkt pakket opgeslagen' });
  assert.deepEqual((await lokaal(P, 'werkpakketten')).find((x) => x.id === pakket.id).posten, [], 'uit = geen hoeveelheden');
  assert.deepEqual((await lokaal(P, 'werkpakketten')).find((x) => x.id === pakket.id).selectieFilter, { gis: "code = 'KW-003'", dec: '' }, 'aangepast filter bewaard');
  assert.deepEqual(fouten, []);
});
