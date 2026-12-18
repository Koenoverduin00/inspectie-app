// Decompositie apart opgeslagen (db.js, store 'decomposities'): het projectrecord blijft klein, een gewone
// projectwijziging schrijft de decompositie niet opnieuw weg, de synchronisatie verstuurt hem alleen als hij verandert,
// en een oud projectrecord (decompositie erin) wordt bij het bijwerken van de opslag omgezet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver, WACHTWOORD } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal, wachtTot, wachtOpSync, synchroniseerNu } from './hulp.mjs';

/** De ruwe records zoals ze in IndexedDB staan (zonder dat de app iets aanvult). */
const ruw = (P, store, id) => P.evaluate(([s, i]) => new Promise((r) => {
  const q = indexedDB.open('inspectie-app');
  q.onsuccess = () => { const g = q.result.transaction(s).objectStore(s).get(i); g.onsuccess = () => r(g.result ?? null); };
}), [store, id]);
const zetMarkering = (P, id) => P.evaluate((i) => new Promise((r) => {
  const q = indexedDB.open('inspectie-app');
  q.onsuccess = () => {
    const t = q.result.transaction('decomposities', 'readwrite');
    const s = t.objectStore('decomposities');
    const g = s.get(i);
    g.onsuccess = () => s.put({ ...g.result, markering: 'niet-herschreven' });
    t.oncomplete = () => r();
  };
}), id);

test('Decompositie apart: klein projectrecord, niet opnieuw wegschrijven, synchroniseren naar een ander toestel', { timeout: 240_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  const { project } = await projectMetVoorbeelddata(P, 'Opslagproject');

  // Decompositie inlezen via de app.
  await P.goto(`${server.url}/#/decompositie`);
  await P.waitForSelector('#d-bestand', { state: 'attached' });
  const csv = ['Objectcode;Object;Elementcode;Element;Bouwdeelcode;Bouwdeel;GIS-code',
    'O1;Brug;E1;Dek;B1;Dekplaat;KW-001', 'O1;Brug;E1;Dek;B2;Slijtlaag;KW-002', 'O1;Brug;E2;Leuning;B3;Hekwerk;KW-003'].join('\n');
  await P.setInputFiles('#d-bestand', { name: 'decompositie.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await P.waitForSelector('#d-overnemen');
  await P.click('#d-overnemen');
  await wachtTot(async () => Boolean(await ruw(P, 'decomposities', project.id)), { wat: 'decompositie apart opgeslagen' });

  // Het projectrecord zelf heeft geen decompositie meer, alleen de vingerafdruk; de app ziet hem gewoon.
  const pr = await ruw(P, 'projecten', project.id);
  const dr = await ruw(P, 'decomposities', project.id);
  assert.equal(pr.decompositie, undefined, 'geen decompositie in het projectrecord');
  assert.ok(pr._decompHash && pr._decompHash === dr.hash, 'vingerafdruk bij het project');
  assert.equal(dr.decompositie.knopen.filter((k) => k.niveau === 'bouwdeel').length, 3);
  const inApp = await P.evaluate(async (id) => (await (await import('/js/db.js')).haal('projecten', id)).decompositie?.knopen?.length, project.id);
  assert.equal(inApp, dr.decompositie.knopen.length, 'de app krijgt de decompositie erbij');

  // Een gewone projectwijziging (en de synchronisatie daarna) schrijft de decompositie niet opnieuw weg.
  await synchroniseerNu(P);
  await wachtOpSync(P);
  await zetMarkering(P, project.id);
  await P.evaluate(async (id) => {
    const db = await import('/js/db.js');
    const p = await db.haal('projecten', id);
    await db.bewaar('projecten', { ...p, omschrijving: 'Gewijzigde omschrijving', gewijzigd: new Date().toISOString() });
  }, project.id);
  await synchroniseerNu(P);
  await wachtOpSync(P);
  assert.equal((await ruw(P, 'decomposities', project.id)).markering, 'niet-herschreven', 'decompositie niet herschreven');
  assert.equal((await ruw(P, 'projecten', project.id)).omschrijving, 'Gewijzigde omschrijving');

  // Op de server: alleen de verwijzing naar het bestand, geen decompositie en geen lokale vingerafdruk.
  const srv = server.rij('projecten', project.id).data;
  assert.equal(srv.omschrijving, 'Gewijzigde omschrijving');
  assert.equal(srv.decompositie, undefined);
  assert.equal(srv._decompHash, undefined);
  assert.equal(srv.decompositieBestand?.hash, dr.hash, 'bestand op de server hoort bij deze decompositie');

  // Tweede toestel: haalt het project op, met de decompositie apart.
  const b = await toestel(browser, server);
  await b.pagina.goto(`${server.url}/#/projecten`);
  await b.pagina.waitForSelector('text=Opslagproject');
  await b.pagina.click('text=Opslagproject');
  await wachtTot(async () => Boolean(await ruw(b.pagina, 'decomposities', project.id)), { tijd: 30_000, wat: 'decompositie op het tweede toestel' });
  const pr2 = await ruw(b.pagina, 'projecten', project.id);
  const dr2 = await ruw(b.pagina, 'decomposities', project.id);
  assert.equal(pr2.decompositie, undefined);
  assert.equal(dr2.hash, dr.hash, 'zelfde vingerafdruk als het bestand');
  assert.equal(pr2._decompHash, dr.hash);
  assert.equal((await lokaal(b.pagina, 'projecten')).find((p) => p.id === project.id).decompositie.knopen.length, dr.decompositie.knopen.length);
  assert.deepEqual(fouten, []);
  assert.deepEqual(b.fouten, []);
});

test('Decompositie apart: een oud projectrecord (decompositie erin) wordt omgezet bij het bijwerken van de opslag', { timeout: 120_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.addInitScript(({ url }) => {
    localStorage.setItem('inspectie-app:supabase', JSON.stringify({ url, key: 'test-anon-key' }));
    localStorage.setItem('inspectie-app:weergave', 'pc');
  }, { url: server.url });
  const P = await context.newPage();
  const fouten = [];
  P.on('pageerror', (e) => fouten.push(e.message));
  // Eerst de opslag zoals een oudere versie van de app hem achterliet (versie 10), zonder de app te starten.
  await P.route('**/js/app.js*', (r) => r.abort());
  await P.goto(`${server.url}/`);
  const knopen = [{ id: 'k1', code: 'O1', naam: 'Brug', niveau: 'object', ouder: null }, { id: 'k2', code: 'B1', naam: 'Dekplaat', niveau: 'bouwdeel', ouder: 'k1' }];
  await P.evaluate((knopen) => new Promise((r, mis) => {
    const q = indexedDB.open('inspectie-app', 10);
    q.onupgradeneeded = () => q.result.createObjectStore('projecten', { keyPath: 'id' });
    q.onsuccess = () => {
      const tx = q.result.transaction('projecten', 'readwrite');
      tx.objectStore('projecten').put({ id: 'p-oud', naam: 'Oud project', status: 'actief', leden: ['beheer@test.nl'], aangemaakt: '2026-01-01T00:00:00Z', gewijzigd: '2026-01-01T00:00:00Z', decompositie: { knopen } });
      tx.oncomplete = () => { q.result.close(); r(); };
      tx.onerror = () => mis(tx.error);
    };
  }), knopen);
  await P.unroute('**/js/app.js*');
  await P.goto(`${server.url}/?opnieuw=1#/`); // echt opnieuw laden (alleen de hash wijzigen laadt de app niet)
  await P.waitForSelector('#i-email');
  await P.fill('#i-email', 'beheer@test.nl');
  await P.fill('#i-ww', WACHTWOORD);
  await P.click('#inlog button[type=submit]');
  await P.waitForFunction(() => !document.body.classList.contains('inlogscherm'));
  await wachtTot(async () => Boolean(await ruw(P, 'decomposities', 'p-oud')), { wat: 'decompositie omgezet' });
  const pr = await ruw(P, 'projecten', 'p-oud');
  const dr = await ruw(P, 'decomposities', 'p-oud');
  assert.equal(pr.decompositie, undefined, 'uit het projectrecord gehaald');
  assert.equal(pr._decompHash, dr.hash);
  assert.deepEqual(dr.decompositie.knopen.map((k) => k.code), ['O1', 'B1']);
  const inApp = await P.evaluate(async () => (await (await import('/js/db.js')).haal('projecten', 'p-oud')).decompositie.knopen.length);
  assert.equal(inApp, 2);
  assert.deepEqual(fouten, []);
});
