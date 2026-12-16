// Werksoorten per project: vaststellen bij het inrichten, hernoemen en terugzien in het werkformulier.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, nieuwProject, lokaal, wachtTot } from './hulp.mjs';

const FOTO = process.env.SCHERMAFBEELDINGEN;

test('Werksoorten: standaardlijst aanpassen en gebruiken', { timeout: 120_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  await nieuwProject(P, { naam: 'Werksoortproject' });
  await P.waitForSelector('.stappenlijst');
  assert.match(await P.textContent('.stappenlijst'), /Werksoorten vaststellen/);
  await P.goto(`${server.url}/#/werksoorten`);
  await P.waitForSelector('#ws-lijst .ws-rij');
  const namen = () => P.$$eval('[data-ws-naam]', (x) => x.map((e) => e.value));
  assert.ok(!(await namen()).some((n) => /afzetting/i.test(n)), 'geen afzetting in de standaardlijst');
  await P.fill('#ws-nieuw', 'Maaien gazons');
  await P.press('#ws-nieuw', 'Enter');
  await P.fill('[data-ws-naam="0"]', 'Klein onderhoud kunstwerken');
  await P.click('[data-ws=weg][data-i="1"]');
  if (FOTO) await P.screenshot({ path: `${FOTO}/werksoorten.png`, fullPage: true });
  await P.click('#ws-form button[type=submit]');
  await wachtTot(async () => (await lokaal(P, 'projecten')).find((p) => p.naam === 'Werksoortproject')?.werksoorten?.includes('Maaien gazons'), { wat: 'lijst opgeslagen' });
  const p = (await lokaal(P, 'projecten')).find((x) => x.naam === 'Werksoortproject');
  assert.equal(p.werksoorten[0], 'Klein onderhoud kunstwerken');
  assert.ok(!p.werksoorten.includes('Reparatie'), 'verwijderd');
  await P.goto(`${server.url}/#/werkzaamheden`);
  await P.waitForSelector('select#soort');
  const opties = await P.$$eval('select#soort option', (x) => x.map((o) => o.value).filter(Boolean));
  assert.ok(opties.includes('Maaien gazons') && !opties.includes('Reparatie'), `filter volgt de projectlijst: ${opties}`);
  await P.goto(`${server.url}/#/inrichting`);
  await P.waitForSelector('.stappenlijst');
  if (FOTO) await P.screenshot({ path: `${FOTO}/inrichting.png`, fullPage: true });
  assert.deepEqual(fouten, []);
});

test('Locatie intekenen per werksoort: standaard uit; ingetekende schade koppelt de vlakken eronder', { timeout: 240_000 }, async (t) => {
  const { projectMetVoorbeelddata } = await import('./hulp.mjs');
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  const { project } = await projectMetVoorbeelddata(P, 'Tekenproject');
  const objecten = (await lokaal(P, 'objecten')).filter((o) => o.projectId === project.id);
  const vlak = objecten.find((o) => o.geometrie?.type === 'Polygon');
  assert.ok(vlak, 'voorbeelddata heeft een vlak');
  const ring = vlak.geometrie.coordinates[0];
  const midden = [ring.reduce((s, c) => s + c[0], 0) / ring.length, ring.reduce((s, c) => s + c[1], 0) / ring.length];

  // Standaard uit: geen intekenblok bij een nieuw werkpakket
  await P.goto(`${server.url}/#/werkpakketten/nieuw`);
  await P.waitForSelector('#pk-intekenen', { state: 'attached' });
  assert.equal(await P.isVisible('#pk-intekenen'), false, 'intekenen staat standaard uit');

  // Aanzetten bij een (nieuwe) werksoort
  await P.goto(`${server.url}/#/werksoorten`);
  await P.waitForSelector('#ws-lijst .ws-rij');
  assert.equal(await P.$$eval('[data-ws-teken]:checked', (x) => x.length), 0, 'bij geen enkele werksoort aan');
  await P.fill('#ws-nieuw', 'Schadeherstel');
  await P.press('#ws-nieuw', 'Enter');
  const n = (await P.$$eval('[data-ws-naam]', (x) => x.map((e) => e.value))).indexOf('Schadeherstel');
  await P.check(`[data-ws-teken="${n}"]`);
  if (FOTO) await P.screenshot({ path: `${FOTO}/werksoort-intekenen.png`, fullPage: true });
  await P.click('#ws-form button[type=submit]');
  await wachtTot(async () => (await lokaal(P, 'projecten')).find((p) => p.id === project.id)?.werksoortIntekenen?.includes('Schadeherstel'), { wat: 'instelling opgeslagen' });

  // Werkpakket met die werksoort: blok verschijnt
  await P.goto(`${server.url}/#/werkpakketten/nieuw`);
  await P.waitForSelector('[data-veld=werksoort]');
  assert.equal(await P.isVisible('#pk-intekenen'), false);
  await P.selectOption('[data-veld=werksoort]', 'Schadeherstel');
  await P.waitForSelector('#pk-intekenen:not([hidden])');
  await wachtTot(() => P.evaluate(() => Boolean(document.querySelector('#samenstelkaart')?.leafletKaart)), { wat: 'kaart' });
  await P.evaluate(([lng, lat]) => document.querySelector('#samenstelkaart').leafletKaart.setView([lat, lng], 19, { animate: false }), midden);
  await P.click('[data-teken=vlak]');
  await P.waitForSelector('#pk-int-bezig:not([hidden])');
  const box = await (await P.$('#samenstelkaart')).boundingBox();
  const cx = box.x + box.width / 2; const cy = box.y + box.height / 2;
  for (const [dx, dy] of [[-25, -25], [25, -25], [25, 25], [-25, 25]]) { await P.mouse.click(cx + dx, cy + dy); await P.waitForTimeout(400); }
  assert.match(await P.textContent('#pk-int-hint'), /4 punten/);
  await P.click('#pk-int-klaar');
  await P.waitForSelector('#pk-int-lijst li');
  await wachtTot(async () => await P.$eval(`[data-kies="${vlak.id}"]`, (x) => x.checked).catch(() => false), { wat: 'vlak onder de schade in het pakket' });
  assert.match(await P.textContent('#pk-int-lijst'), /vlak(ken)? gekoppeld/);
  await P.fill('[data-int-oms="0"]', 'Schade zetsteen');
  if (FOTO) await (await P.$('#samenstelkaart')).evaluate((el) => el.closest('section').scrollIntoView());
  if (FOTO) await P.screenshot({ path: `${FOTO}/pakket-intekenen.png` });
  await P.fill('#f-code', 'WP-SCHADE-1');
  await P.fill('#f-referentie', 'PO-2026-0815');
  await P.fill('#form [name=naam]', 'Schadeherstel oever');
  await P.click('#form button[type=submit]');
  const pakket = await wachtTot(async () => (await lokaal(P, 'werkpakketten')).find((x) => x.code === 'WP-SCHADE-1'), { wat: 'pakket opgeslagen' });
  assert.equal(pakket.intekeningen.length, 1);
  assert.equal(pakket.referentie, 'PO-2026-0815', 'referentie opdrachtgever opgeslagen');
  assert.equal(pakket.intekeningen[0].omschrijving, 'Schade zetsteen');
  assert.equal(pakket.intekeningen[0].geometrie.type, 'Polygon');
  assert.ok(pakket.objecten.includes(vlak.id) && pakket.intekeningen[0].objectIds.includes(vlak.id));
  // Pakketpagina: de schade valt op (label met omschrijving, magenta met arcering)
  await P.goto(`${server.url}/#/werkpakketten/${pakket.id}`);
  await wachtTot(() => P.evaluate(() => Boolean(document.querySelector('#pakketkaart')?.leafletKaart)), { wat: 'pakketkaart' });
  // Uitgezoomd geen schade (pas vanaf straatniveau), ingezoomd wel.
  await P.evaluate(([lng, lat]) => document.querySelector('#pakketkaart').leafletKaart.setView([lat, lng], 14, { animate: false }), midden);
  await P.waitForTimeout(300);
  assert.equal(await P.locator('#pakketkaart .intekenlabel').count(), 0, 'uitgezoomd geen schadelabel');
  await P.evaluate(([lng, lat]) => document.querySelector('#pakketkaart').leafletKaart.setView([lat, lng], 20, { animate: false }), midden);
  await P.waitForSelector('#pakketkaart .intekenlabel');
  assert.match(await P.textContent('[data-referentie]'), /PO-2026-0815/, 'referentie op de pakketpagina');
  assert.match(await P.textContent('#pakketkaart .intekenlabel'), /Schade zetsteen/);
  assert.equal(await P.locator('#pakketkaart pattern[id^=arcering]').count(), 1, 'arcering');
  await P.waitForTimeout(800);
  if (FOTO) await (await P.$('#pakketkaart')).screenshot({ path: `${FOTO}/pakket-schade-kaart.png` });
  // Telefoonkaart: de schade staat ook daar bovenop het grote vlak
  // (alleen actieve rondes staan op de telefoonkaart)
  await P.evaluate((id) => new Promise((r, mis) => {
    const q = indexedDB.open('inspectie-app');
    q.onsuccess = () => {
      const tx = q.result.transaction('werkpakketten', 'readwrite');
      const s = tx.objectStore('werkpakketten');
      const g = s.get(id);
      g.onsuccess = () => { const p = g.result; p.rondes = p.rondes.map((x) => ({ ...x, status: 'actief' })); s.put(p); };
      tx.oncomplete = () => { q.result.close(); r(); };
      tx.onerror = () => mis(tx.error);
    };
  }), pakket.id);
  await P.setViewportSize({ width: 390, height: 844 });
  await P.goto(`${server.url}/#/m/kaart`);
  await P.reload();
  await wachtTot(() => P.evaluate(() => Boolean(document.querySelector('#veldkaart')?.leafletKaart)), { wat: 'telefoonkaart' });
  await P.evaluate(([lng, lat]) => document.querySelector('#veldkaart').leafletKaart.setView([lat, lng], 18, { animate: false }), midden);
  await P.waitForSelector('#veldkaart .intekenlabel');
  assert.match(await P.textContent('#veldkaart .intekenlabel'), /Schade zetsteen/);
  if (FOTO) await (await P.$('#veldkaart')).screenshot({ path: `${FOTO}/mobiel-schade-kaart.png` });
  await P.setViewportSize({ width: 1280, height: 900 });
  // Bewerken: tekening is er nog; verwijderen met de vlakken erbij
  await P.goto(`${server.url}/#/werkpakketten/${pakket.id}/bewerken`);
  await P.waitForSelector('#pk-int-lijst li');
  await P.click('[data-int-weg="0"]');
  await P.click('.dialoog button:has-text("Ja, ook eruit halen")');
  await wachtTot(async () => (await P.locator('#pk-int-lijst li').count()) === 0, { wat: 'tekening weg' });
  assert.equal(await P.$eval(`[data-kies="${vlak.id}"]`, (x) => x.checked).catch(() => false), false, 'vlak uit het pakket');
  assert.deepEqual(fouten, []);
});
