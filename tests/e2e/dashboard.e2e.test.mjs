// Dashboard: kerncijfers met zelf te kiezen tegels; tegels "alleen opdrachtnemer" ziet de opdrachtgever nooit.
// Ook: de stap Controleren bij een nieuw project staat netjes uitgelijnd.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, wachtTot } from './hulp.mjs';

const FOTO = process.env.SCHERMAFBEELDINGEN; // map voor schermafbeeldingen (optioneel)
const tegelIds = (P) => P.$$eval('.tegels .tegel', (x) => x.map((e) => e.dataset.tegelid));

test('Controleren: één kolomrand voor alle onderdelen', { timeout: 90_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P } = await toestel(browser, server);
  await P.goto(`${server.url}/#/projecten/nieuw`);
  await P.waitForSelector('#f-naam');
  await P.fill('#f-naam', 'Uitlijning');
  await P.fill('#f-projectnummer', 'P-1');
  await P.fill('#f-einddatum', '2031-01-01');
  await P.fill('#f-opdrachtgever', 'Gemeente Proefstad');
  for (let i = 0; i < 4; i += 1) await P.click('#pw-form button[type=submit]');
  await P.waitForSelector('#pw-form h2:has-text("Controleren")');
  const links = await P.$$eval('.pw-samen dd', (x) => [...new Set(x.map((e) => Math.round(e.getBoundingClientRect().left)))]);
  assert.equal(links.length, 1, `waarden beginnen overal op dezelfde plek (${links})`);
  if (FOTO) await P.screenshot({ path: `${FOTO}/controleren.png`, fullPage: true });
});

test('Kerncijfers: tegels kiezen, opdrachtgever ziet geen interne tegels', { timeout: 180_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  await projectMetVoorbeelddata(P, 'Dashboardproject');
  await P.goto(`${server.url}/#/`);
  await P.waitForSelector('.tegels .tegel');
  assert.ok((await tegelIds(P)).includes('lopendeRondes'), 'kerncijfers staan standaard bovenaan');

  await P.click('[data-dash=bewerk]');
  await P.click('[data-tegelkiezer] > summary');
  for (const id of ['urenWeek', 'voortgang', 'storingenOpen', 'raming']) {
    await P.check(`[data-tegel=${id}]`);
    await P.waitForSelector(`.tegel[data-tegelid=${id}]`);
  }
  await P.uncheck('[data-tegel=werkWeek]');
  await P.waitForSelector('.tegel[data-tegelid=werkWeek]', { state: 'detached' });
  assert.ok(await P.isVisible('[data-tegelkiezer][open]'), 'kiezer blijft open na een wijziging');
  if (FOTO) await P.screenshot({ path: `${FOTO}/tegelkiezer.png`, fullPage: true });
  const on = await tegelIds(P);
  assert.ok(on.includes('urenWeek') && on.includes('raming') && !on.includes('werkWeek'));
  // Als standaard voor het project zetten in de weergave opdrachtgever, met een interne tegel erin.
  await P.click('[data-dash=klaar]');
  await P.check('input[name=dashrol][value=opdrachtgever]');
  await P.waitForSelector('.paginakop p:has-text("Sturen op het contract")');
  await P.waitForSelector('.tegels .tegel');
  const og = await tegelIds(P);
  assert.ok(og.length > 0 && !og.some((id) => ['urenWeek', 'raming', 'teBeoordelen', 'vervolg', 'afgekeurd', 'overgeslagen', 'zonderVrijgave', 'doorzetbak'].includes(id)), `geen interne tegels: ${og}`);
  await P.click('[data-dash=bewerk]');
  await P.click('[data-tegelkiezer] > summary');
  assert.equal(await P.$$eval('[data-tegel=urenWeek], [data-tegel=raming], [data-tegel=teBeoordelen]', (x) => x.length), 0, 'interne tegels niet te kiezen');
  if (FOTO) await P.screenshot({ path: `${FOTO}/tegels-opdrachtgever.png`, fullPage: false });
  assert.deepEqual(fouten, []);
});

test('Dashboardkaart: objecten van een geplande ronde zijn te doen (rood), niet grijs', { timeout: 180_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  const { project, pakket } = await projectMetVoorbeelddata(P, 'Kaartproject');
  // Alle rondes van het pakket op "gepland", rond vandaag, en de kaart alleen dit pakket in voortgangskleur.
  const nu = new Date().toISOString().slice(0, 10);
  const plus = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
  await P.evaluate(({ id, start, eind }) => new Promise((r) => {
    const q = indexedDB.open('inspectie-app');
    q.onsuccess = () => {
      const st = q.result.transaction('werkpakketten', 'readwrite').objectStore('werkpakketten');
      const g = st.get(id);
      g.onsuccess = () => {
        const p = g.result;
        p.rondes = (p.rondes ?? [{ id: 'r1', nummer: 1, naam: 'Ronde 1', soort: 'werk' }]).map((x, n) => ({ ...x, status: 'gepland', start: n ? '' : start, eind: n ? '' : eind }));
        st.put(p).onsuccess = () => r();
      };
    };
  }), { id: pakket.id, start: nu, eind: plus(14) });
  await P.evaluate((k) => localStorage.setItem(k.sleutel, JSON.stringify([{ id: 'kaart', breed: true, opties: { pakketten: [k.id], kleur: 'voortgang' } }])),
    { sleutel: `inspectie-app:dashboard:${project.id}:opdrachtnemer`, id: pakket.id });
  await P.goto(`${server.url}/#/objecten`);
  await P.goto(`${server.url}/#/`);
  await P.waitForSelector('[data-dashkaart]');
  await wachtTot(() => P.evaluate(() => Boolean(document.querySelector('[data-dashkaart]')?.leafletKaart)), { wat: 'kaart geladen' });
  const kleuren = await wachtTot(async () => {
    const k = await P.evaluate((ids) => {
      const uit = [];
      document.querySelector('[data-dashkaart]').leafletKaart.eachLayer((l) => { if (l.object && ids.includes(l.object.id)) l.eachLayer?.((x) => uit.push(x.options.fillColor ?? x.options.color)) ?? uit.push(l.options.fillColor); });
      return uit;
    }, pakket.objecten);
    return k.length ? k : null;
  }, { wat: 'objecten van het pakket op de kaart' });
  const open = await P.evaluate(() => getComputedStyle(document.querySelector('[data-dashlegenda] span')).getPropertyValue('--k').trim());
  const grijs = '#8a96a3';
  assert.ok(!kleuren.includes(grijs), `geen grijze objecten: ${[...new Set(kleuren)]}`);
  assert.ok(kleuren.includes(open), `objecten die nog niet gedaan zijn in de kleur "te doen" (${open}): ${[...new Set(kleuren)]}`);
  if (FOTO) await P.screenshot({ path: `${FOTO}/dashkaart-gepland.png`, fullPage: true });
  // Werkpakketpagina: popup op de kaart → venster met alle eigenschappen
  await P.goto(`${server.url}/#/werkpakketten/${pakket.id}`);
  await wachtTot(() => P.evaluate(() => Boolean(document.querySelector('#pakketkaart')?.leafletKaart)), { wat: 'pakketkaart' });
  await wachtTot(() => P.evaluate(() => { let ok = false; document.querySelector('#pakketkaart').leafletKaart.eachLayer((l) => { if (!ok && l.feature && l.openPopup) { l.openPopup(); ok = true; } }); return ok; }), { wat: 'popup open' });
  await P.click('#pakketkaart [data-eigenschappen]');
  await P.waitForSelector('dialog.eigenschappen[open]');
  assert.match(await P.textContent('dialog.eigenschappen'), /Gegevens/);
  assert.ok(await P.evaluate(() => document.querySelector('#pakketkaart').offsetHeight) >= 420);
  assert.deepEqual(fouten, []);
});

test('Kaarten: kilometrering van vaarwegen en snelwegen (RWS) vanaf zoomniveau 14, aan/uit te zetten', { timeout: 180_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P } = await toestel(browser, server);
  const { project } = await projectMetVoorbeelddata(P, 'Kilometerproject');
  await P.evaluate((k) => localStorage.setItem(k, JSON.stringify([{ id: 'kaart', breed: true }])), `inspectie-app:dashboard:${project.id}:opdrachtnemer`);
  await P.goto(`${server.url}/#/objecten`);
  await P.goto(`${server.url}/#/`);
  await wachtTot(() => P.evaluate(() => Boolean(document.querySelector('[data-dashkaart]')?.leafletKaart)), { wat: 'kaart' });
  const kaart = (zoom, ll) => P.evaluate(([z, [lat, lng]]) => document.querySelector('[data-dashkaart]').leafletKaart.setView([lat, lng], z, { animate: false }), [zoom, ll]);
  const tegels = (id) => P.$$eval(`[data-dashkaart] .kmlaag-${id} img`, (x) => x.map((i) => i.src));
  const kmLabels = () => P.$$eval('[data-dashkaart] .km-vaarweg span', (x) => x.map((e) => e.textContent));
  // Uitgezoomd: niets
  await kaart(11, [52.07, 5.13]);
  await P.waitForTimeout(500);
  assert.equal((await tegels('wegen')).length, 0, 'niet zichtbaar bij uitzoomen');
  assert.equal((await kmLabels()).length, 0, 'geen vaarwegkilometers bij uitzoomen');
  // A27 bij Utrecht en het Amsterdam-Rijnkanaal: ingezoomd wel
  await kaart(15, [52.083, 5.149]);
  await wachtTot(async () => (await tegels('wegen')).length > 0, { wat: 'hectometrering geladen' });
  assert.ok((await tegels('wegen')).every((u) => /nwbwegen.*hectopunten/.test(u)));
  await P.waitForTimeout(2500);
  if (FOTO) await (await P.$('[data-dashkaart]')).screenshot({ path: `${FOTO}/kilometrering.png` });
  // Amsterdam-Rijnkanaal: eigen labels met de km-waarde, even groot op elk zoomniveau
  await kaart(15, [52.096, 5.072]);
  await wachtTot(async () => (await kmLabels()).includes('35,0'), { wat: 'km 35,0 op de kaart' });
  const grootte = () => P.$eval('[data-dashkaart] .km-vaarweg span', (e) => parseFloat(getComputedStyle(e).fontSize));
  assert.ok((await grootte()) >= 13, 'leesbaar label');
  await P.waitForTimeout(2000);
  if (FOTO) await (await P.$('[data-dashkaart]')).screenshot({ path: `${FOTO}/kilometrering-vaarweg.png` });
  await kaart(17, [52.096, 5.072]);
  await wachtTot(async () => (await kmLabels()).length > 0, { wat: 'labels na inzoomen' });
  assert.ok((await grootte()) >= 13, 'zelfde grootte na inzoomen');
  await kaart(15, [52.083, 5.149]);
  // Uitzetten in het kaartpaneel (per apparaat onthouden)
  await P.click('[data-dashkaart] .kaartkeuze-knop');
  await P.uncheck('[data-dashkaart] [data-km=wegen]');
  await wachtTot(async () => (await tegels('wegen')).length === 0, { wat: 'snelwegen uit' });
  await P.uncheck('[data-dashkaart] [data-km=vaarwegen]');
  await wachtTot(async () => (await kmLabels()).length === 0, { wat: 'vaarwegen uit' });
  assert.equal(await P.evaluate(() => localStorage.getItem('inspectie-app:km:wegen')), '0');
});
