// Afbeelding op de projecttegel: inladen door de beheerder, uitsnede kiezen, vervangen, verwijderen, en zichtbaar op
// een ander toestel (via de fotosynchronisatie).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal, wachtTot, wachtOpSync, synchroniseerNu } from './hulp.mjs';

/** Een lichte 'foto' (lucht, gras, een brug) gemaakt met een canvas: het lastigste geval voor leesbare tekst. */
const maakFoto = (P, tint = 0) => P.evaluate((tint) => {
  const c = document.createElement('canvas');
  c.width = 1200; c.height = 800;
  const g = c.getContext('2d');
  const lucht = g.createLinearGradient(0, 0, 0, 500);
  lucht.addColorStop(0, `hsl(${200 + tint}, 80%, 75%)`); lucht.addColorStop(1, '#f4fbff');
  g.fillStyle = lucht; g.fillRect(0, 0, 1200, 520);
  g.fillStyle = `hsl(${100 + tint}, 45%, 62%)`; g.fillRect(0, 520, 1200, 280);
  g.strokeStyle = '#ffffff'; g.lineWidth = 26; g.beginPath(); g.arc(600, 760, 420, Math.PI, 0); g.stroke();
  return c.toDataURL('image/jpeg', 0.9).split(',')[1];
}, tint);

test('Projecttegel: afbeelding inladen, uitsnede, vervangen, verwijderen en op een ander toestel', { timeout: 240_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server, { opties: { viewport: { width: 1300, height: 900 } } });
  const { project } = await projectMetVoorbeelddata(P, 'Bruggen en kunstwerken');
  await P.goto(`${server.url}/#/projecten`);
  const tegel = `.project:has([data-kies="${project.id}"])`;
  await P.waitForSelector(tegel);
  assert.equal(await P.locator(`${tegel}.metbeeld`).count(), 0, 'nog geen afbeelding');

  // Inladen.
  await P.setInputFiles(`${tegel} [data-beeld]`, { name: 'brug.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(await maakFoto(P), 'base64') });
  await P.waitForFunction((s) => document.querySelector(s)?.style.getPropertyValue('--beeld').includes('data:image/jpeg'), `${tegel}.metbeeld`);
  let pr = (await lokaal(P, 'projecten')).find((p) => p.id === project.id);
  const eerste = pr.tegelFotoId;
  assert.ok(eerste, 'tegelFotoId op het project');
  const foto = (await lokaal(P, 'fotos')).find((f) => f.id === eerste);
  assert.equal(foto.soort, 'projecttegel');
  assert.equal(foto.projectId, project.id);
  // Tekst blijft leesbaar: wit op een donker verloop.
  assert.equal(await P.$eval(`${tegel} .projectnaam`, (e) => getComputedStyle(e).color), 'rgb(255, 255, 255)');
  await P.screenshot({ path: process.env.TEGEL_FOTO || '/dev/null', fullPage: false }).catch(() => {});

  // Uitsnede kiezen.
  await P.selectOption(`${tegel} [data-beeldpos]`, 'boven');
  await wachtTot(async () => (await lokaal(P, 'projecten')).find((p) => p.id === project.id).tegelPositie === 'boven', { wat: 'uitsnede opgeslagen' });
  assert.match(await P.$eval(tegel, (e) => e.style.getPropertyValue('--beeldpos')), /20%/);

  // Naar de server en zichtbaar op een ander toestel.
  await synchroniseerNu(P);
  await wachtOpSync(P);
  assert.ok(server.fotos().some((pad) => pad.includes(eerste)), 'afbeelding op de server');
  const b = await toestel(browser, server);
  await b.pagina.goto(`${server.url}/#/projecten`);
  await b.pagina.waitForFunction((s) => document.querySelector(s)?.style.getPropertyValue('--beeld').includes('data:image'), `${tegel}.metbeeld`, { timeout: 30_000 });

  // Vervangen: de vorige afbeelding verdwijnt.
  await P.goto(`${server.url}/#/projecten`);
  await P.waitForSelector(`${tegel} [data-beeld]`, { state: 'attached' });
  await P.setInputFiles(`${tegel} [data-beeld]`, { name: 'brug2.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(await maakFoto(P, 60), 'base64') });
  await wachtTot(async () => { const x = (await lokaal(P, 'projecten')).find((p) => p.id === project.id); return x.tegelFotoId && x.tegelFotoId !== eerste; }, { wat: 'nieuwe afbeelding' });
  assert.equal((await lokaal(P, 'fotos')).some((f) => f.id === eerste), false, 'oude afbeelding opgeruimd');

  // Verwijderen.
  await P.waitForSelector(`${tegel} [data-beeldweg]`);
  await P.click(`${tegel} [data-beeldweg]`);
  await P.click('dialog.appvraag [data-av=ja]');
  await wachtTot(async () => !(await lokaal(P, 'projecten')).find((p) => p.id === project.id).tegelFotoId, { wat: 'afbeelding weg' });
  await P.waitForSelector(`${tegel}:not(.metbeeld)`);
  pr = (await lokaal(P, 'projecten')).find((p) => p.id === project.id);
  assert.equal(pr.tegelFotoId, null);
  assert.deepEqual(fouten, []);
  assert.deepEqual(b.fouten, []);
});
