// Planning heen en weer met MS Project: exporteren, in het bestand een ronde verschuiven (zoals in Project), terug inlezen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal, wachtOpSync, wachtTot } from './hulp.mjs';

test('Planning naar MS Project en terug: alleen de gewijzigde ronde verandert', { timeout: 150_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const a = await toestel(browser, server, { opties: { acceptDownloads: true } });
  const { project } = await projectMetVoorbeelddata(a.pagina);
  const pakketten = (await lokaal(a.pagina, 'werkpakketten')).filter((p) => p.projectId === project.id && (p.rondes ?? []).some((r) => r.start && r.status !== 'afgerond'));
  const pk = pakketten[0];
  const ronde = pk.rondes.find((r) => r.start && r.status !== 'afgerond');
  const code = `${pk.code || 'WP'}-R${ronde.nummer ?? 1}`;

  // 1. Exporteren
  await a.pagina.goto(`${server.url}/#/planning`);
  await a.pagina.waitForSelector('[data-msproject]');
  await a.pagina.click('[data-msproject]');
  await a.pagina.waitForSelector('dialog[open] button[type=submit]');
  const [dl] = await Promise.all([a.pagina.waitForEvent('download'), a.pagina.click('dialog[open] button[type=submit]')]);
  let xml = (await (await dl.createReadStream()).toArray()).join('');
  assert.match(xml, new RegExp(`<Value>ronde:${pk.id}:${ronde.id}</Value>`), 'App-sleutel in de export');

  // 2. In "Project" de ronde een week later zetten
  const plus = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const eind = ronde.eind || plus(ronde.start, 6);
  const nieuwStart = plus(ronde.start, 7);
  const nieuwEind = plus(eind, 7);
  const voor = xml;
  xml = xml.replace(new RegExp(`(<Task>(?:(?!</Task>)[\\s\\S])*?<Start>)[^<]+(</Start><Finish>)[^<]+(</Finish>(?:(?!</Task>)[\\s\\S])*?<Value>${code}</Value>)`),
    `$1${nieuwStart}T08:00:00$2${nieuwEind}T17:00:00$3`);
  assert.notEqual(xml, voor, 'ronde gevonden in het bestand');

  // 3. Terug inlezen
  const [kiezer] = await Promise.all([a.pagina.waitForEvent('filechooser'), a.pagina.click('[data-msproject-import]')]);
  await kiezer.setFiles({ name: 'planning.xml', mimeType: 'application/xml', buffer: Buffer.from(xml) });
  await a.pagina.waitForSelector('dialog.mpimport');
  const tekst = (await a.pagina.textContent('dialog.mpimport')).replace(/\s+/g, ' ');
  t.diagnostic(tekst.slice(0, 300));
  assert.equal(await a.pagina.$$eval('dialog.mpimport [data-mpi]', (x) => x.length), 1, 'precies één wijziging');
  assert.match(tekst, /\+7 d/);
  await a.pagina.click('#mpi-door');
  await wachtTot(async () => {
    const r = (await lokaal(a.pagina, 'werkpakketten')).find((p) => p.id === pk.id)?.rondes.find((x) => x.id === ronde.id);
    return r?.start === nieuwStart && r?.eind === nieuwEind;
  }, { wat: 'ronde verschoven in de app' });
  await wachtOpSync(a.pagina);
  const opServer = server.rij('werkpakketten', pk.id).data.rondes.find((x) => x.id === ronde.id);
  assert.deepEqual([opServer.start, opServer.eind], [nieuwStart, nieuwEind], 'ook op de server');
  // Andere rondes ongewijzigd
  const andere = (await lokaal(a.pagina, 'werkpakketten')).flatMap((p) => (p.rondes ?? []).map((r) => [p.id, r.id, r.start, r.eind]))
    .filter(([p, r]) => !(p === pk.id && r === ronde.id));
  const andereVoor = pakketten.flatMap((p) => p.rondes.map((r) => [p.id, r.id, r.start, r.eind])).filter(([p, r]) => !(p === pk.id && r === ronde.id));
  for (const x of andereVoor) assert.deepEqual(andere.find((y) => y[0] === x[0] && y[1] === x[1]), x);
  assert.deepEqual(a.fouten, []);
});
