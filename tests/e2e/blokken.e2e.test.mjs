// Leeskopie in blokken (db.js): een groot project leest bij het opstarten uit blokken van 500 objecten. Elke wijziging
// via de app (ook in een ander tabblad) maakt die kopie ongeldig, zodat je nooit oude gegevens ziet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata } from './hulp.mjs';

test('Blokkenkopie: sneller opstarten, wijzigingen maken de kopie ongeldig', { timeout: 180_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const a = await toestel(browser, server);
  const P = a.pagina;
  const { project } = await projectMetVoorbeelddata(P, 'Blokken');
  const N = 1500;
  await P.evaluate(([pid, N]) => new Promise((ok, mis) => {
    const q = indexedDB.open('inspectie-app');
    q.onsuccess = () => {
      const tx = q.result.transaction('objecten', 'readwrite');
      for (let i = 0; i < N; i++) {
        tx.objectStore('objecten').put({ id: `blok-${i}`, projectId: pid, code: `B-${i}`, naam: `Vak ${i}`, type: 'Groenvak',
          geometrie: { type: 'Point', coordinates: [5 + i * 1e-4, 52] }, aangemaakt: '2026-01-01T00:00:00Z', gewijzigd: '2026-01-01T00:00:00Z' });
      }
      tx.oncomplete = ok; tx.onerror = () => mis(tx.error);
    };
  }), [project.id, N]);

  const blokken = () => P.evaluate(() => new Promise((ok) => { const q = indexedDB.open('inspectie-app'); q.onsuccess = () => { const r = q.result.transaction('blokken').objectStore('blokken').getAllKeys(); r.onsuccess = () => ok(r.result.filter((k) => k.startsWith('blok\u0000')).length); }; }));
  const lees = () => P.evaluate(async (pid) => { const db = await import('/js/db.js'); const l = await db.inProject('objecten', pid); return { aantal: l.length, namen: Object.fromEntries(l.map((o) => [o.id, o.naam])) }; }, project.id);

  // Herladen: de app leest per record en schrijft daarna (als het stil is) de kopie in blokken.
  await P.reload();
  await P.waitForFunction(() => document.querySelector('#app h1'));
  const voor = (await lees()).aantal;
  assert.ok(voor >= N);
  await P.waitForFunction(() => new Promise((ok) => { const q = indexedDB.open('inspectie-app'); q.onsuccess = () => { const r = q.result.transaction('blokken').objectStore('blokken').count(); r.onsuccess = () => ok(r.result > 2); }; }), null, { timeout: 30_000, polling: 500 });
  assert.equal(await blokken(), Math.ceil(voor / 500), 'kopie in blokken van 500');

  // Na herladen komt alles uit de kopie, en het is hetzelfde.
  await P.reload();
  await P.waitForFunction(() => document.querySelector('#app h1'));
  let r = await lees();
  assert.equal(r.aantal, voor);
  assert.equal(r.namen['blok-7'], 'Vak 7');

  // Wijzigen via de app in een ander tabblad: na herladen de nieuwe naam, niet die uit de oude kopie.
  const B = await a.context.newPage();
  await B.goto(`${server.url}/#/`);
  await B.waitForFunction(() => document.querySelector('#app h1'));
  await B.evaluate(async () => { const db = await import('/js/db.js'); const o = await db.haal('objecten', 'blok-7'); await db.bewaar('objecten', { ...o, naam: 'Gewijzigd vak' }); });
  await P.reload();
  await P.waitForFunction(() => document.querySelector('#app h1'));
  r = await lees();
  assert.equal(r.namen['blok-7'], 'Gewijzigd vak', 'wijziging uit het andere tabblad zichtbaar');

  // Verwijderen via de synchronisatie: ook weg na herladen.
  await P.waitForTimeout(3000); // nieuwe kopie laten maken
  await B.evaluate(async () => { const db = await import('/js/db.js'); await db.sync.verwijder('objecten', 'blok-8'); });
  await P.reload();
  await P.waitForFunction(() => document.querySelector('#app h1'));
  r = await lees();
  assert.equal(r.aantal, voor - 1);
  assert.equal(r.namen['blok-8'], undefined);
  assert.deepEqual(a.fouten, []);
});
