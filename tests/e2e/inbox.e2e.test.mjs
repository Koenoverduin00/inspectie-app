// Inbox: één regel per afgemeld element, filters per kolom en de gesplitste weergave (lijst + registratie).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal } from './hulp.mjs';

test('Inbox: element-regels, kolomfilters en gesplitste weergave met beoordelen en doorgaan', { timeout: 180_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const a = await toestel(browser, server, { opties: { viewport: { width: 1500, height: 950 } } });
  const P = a.pagina;
  const { project, pakket } = await projectMetVoorbeelddata(P, 'Inboxproject');
  const o = (await lokaal(P, 'objecten')).filter((x) => x.projectId === project.id).map((x) => x.id);
  const nu = new Date().toISOString();
  const rec = (id, oid, extra) => ({ id, projectId: project.id, objectId: oid, werkpakketId: pakket.id, soort: 'Groenonderhoud', datum: nu.slice(0, 10),
    omschrijving: 'Element afgemeld', uitvoerder: 'Piet Ploeg', status: 'gereed', fotoIds: [], aangemaakt: nu, gewijzigd: nu,
    beoordeling: { status: 'ingediend', ingediendOp: nu, ingediendDoor: 'piet@test.nl' }, ...extra });
  // In één keer afgemeld: element A (3 bouwdelen) en element B (2 bouwdelen); daarnaast een los object.
  const recs = [
    ...['x1', 'x2', 'x3'].map((id, n) => rec(id, o[n], { batch: { met: 5, eerste: 'x1', groep: 'EL-A' } })),
    ...['x4', 'x5'].map((id, n) => rec(id, o[3 + n], { batch: { met: 5, eerste: 'x1', groep: 'EL-B' } })),
    rec('x6', o[5], { omschrijving: 'Los object', uitvoerder: 'Anna Test' }),
  ];
  await P.evaluate((recs) => new Promise((ok, mis) => {
    const q = indexedDB.open('inspectie-app');
    q.onsuccess = () => { const tx = q.result.transaction('werkzaamheden', 'readwrite'); recs.forEach((r) => tx.objectStore('werkzaamheden').put(r)); tx.oncomplete = ok; tx.onerror = () => mis(tx.error); };
  }), recs);
  // Rechtstreeks in IndexedDB gezet (buiten de app om): herladen, zodat de geheugencache van de app ze ziet.
  await P.reload();
  await P.evaluate(() => localStorage.removeItem('inspectie-app:inbox-gesplitst'));
  await P.goto(`${server.url}/#/inbox`);
  await P.waitForSelector('#ib-rijen tr[data-sleutel="werkzaamheden:x1"]');
  const rijen = await P.$$eval('#ib-rijen tr[data-sleutel]', (t) => t.map((x) => x.dataset.sleutel));
  assert.ok(rijen.includes('werkzaamheden:x1') && rijen.includes('werkzaamheden:x4') && rijen.includes('werkzaamheden:x6'), 'element A, element B en het losse object');
  for (const weg of ['x2', 'x3', 'x5']) assert.ok(!rijen.includes(`werkzaamheden:${weg}`), `${weg} zit in de regel van zijn element`);
  assert.match(await P.textContent('tr[data-sleutel="werkzaamheden:x1"]'), /3 bouwdelen/);
  assert.match(await P.textContent('tr[data-sleutel="werkzaamheden:x4"]'), /2 bouwdelen/);
  // Kolomfilter: uitvoerder.
  await P.selectOption('#ib-f-wie', 'Anna Test');
  assert.deepEqual(await P.$$eval('#ib-rijen tr[data-sleutel]', (t) => t.map((x) => x.dataset.sleutel)), ['werkzaamheden:x6']);
  await P.click('#ib-wis');
  // Gesplitst: rechts de registratie; goedkeuren keurt alle bouwdelen van het element goed en gaat door naar de volgende.
  await P.click('#ib-splits');
  await P.click('tr[data-sleutel="werkzaamheden:x4"] td:nth-child(2)');
  await P.waitForSelector('.ib-detail h1');
  assert.match(await P.textContent('.ib-groepinfo'), /2 bouwdelen/);
  await P.click('.ib-paneelbalk [data-goed]');
  await P.waitForSelector('tr[data-sleutel="werkzaamheden:x4"]', { state: 'detached' });
  await P.waitForFunction(() => /open=/.test(location.hash) && !/x4/.test(location.hash) && document.querySelector('tr.ib-open') && document.querySelector('.ib-detail h1'));
  const st = Object.fromEntries((await lokaal(P, 'werkzaamheden')).filter((x) => /^x\d$/.test(x.id)).map((x) => [x.id, x.beoordeling?.status]));
  assert.deepEqual(st, { x1: 'ingediend', x2: 'ingediend', x3: 'ingediend', x4: 'goedgekeurd', x5: 'goedgekeurd', x6: 'ingediend' });
  assert.deepEqual(a.fouten, [], 'geen fouten in de app');
});
