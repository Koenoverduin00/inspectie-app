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

test('Projecttegel: afbeelding via Bewerken inladen, uitsnede, vervangen, verwijderen en op een ander toestel', { timeout: 240_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server, { opties: { viewport: { width: 1300, height: 900 } } });
  const { project } = await projectMetVoorbeelddata(P, 'Bruggen en kunstwerken');
  const tegel = `.project:has([data-kies="${project.id}"])`;
  const tegelHoogte = async () => (await P.locator(tegel).boundingBox()).height;
  const overzicht = async () => { await P.goto(`${server.url}/#/projecten`); await P.waitForSelector(tegel); };
  const bewerken = async () => { await P.goto(`${server.url}/#/projecten/${project.id}/bewerken?stap=algemeen`); await P.waitForSelector('#f-beeld', { state: 'attached' }); };
  const opslaan = async () => { await P.click('[data-opslaan]'); };
  const proj = async () => (await lokaal(P, 'projecten')).find((p) => p.id === project.id);

  await overzicht();
  assert.equal(await P.locator(`${tegel}.metbeeld`).count(), 0, 'nog geen afbeelding');
  assert.equal(await P.locator(`${tegel} input[type=file], ${tegel} select`).count(), 0, 'geen afbeeldingknoppen in het overzicht');
  const hoogteZonder = await tegelHoogte();

  // Inladen in Bewerken → Algemeen: eerst alleen een voorbeeld, pas bij Opslaan op het project.
  await bewerken();
  await P.setInputFiles('#f-beeld', { name: 'brug.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(await maakFoto(P), 'base64') });
  await P.waitForFunction(() => document.querySelector('#f-beeldvoorbeeld.metbeeld')?.style.getPropertyValue('--beeld').includes('data:image/jpeg'));
  assert.equal((await proj()).tegelFotoId ?? null, null, 'nog niet opgeslagen');
  await P.selectOption('#f-beeldpos', 'boven');
  assert.match(await P.$eval('#f-beeldvoorbeeld', (e) => e.style.getPropertyValue('--beeldpos')), /20%/);
  if (process.env.TEGEL_FORM) { await P.$eval('.tegelbeeld', (e) => e.scrollIntoView({ block: 'center' })); await P.screenshot({ path: process.env.TEGEL_FORM }); }
  await opslaan();
  await wachtTot(async () => (await proj()).tegelFotoId, { wat: 'afbeelding opgeslagen' });
  let pr = await proj();
  const eerste = pr.tegelFotoId;
  assert.equal(pr.tegelPositie, 'boven');
  const foto = (await lokaal(P, 'fotos')).find((f) => f.id === eerste);
  assert.equal(foto.soort, 'projecttegel');
  assert.equal(foto.projectId, project.id);

  // In het overzicht: de afbeelding vult de tegel, de tegel blijft even groot, de tekst blijft wit.
  await overzicht();
  await P.waitForFunction((s) => document.querySelector(s)?.style.getPropertyValue('--beeld').includes('data:image/jpeg'), `${tegel}.metbeeld`);
  assert.match(await P.$eval(tegel, (e) => e.style.getPropertyValue('--beeldpos')), /20%/);
  assert.ok(Math.abs(await tegelHoogte() - hoogteZonder) < 2, 'tegel even hoog als zonder afbeelding');
  assert.equal(await P.$eval(`${tegel} .projectnaam`, (e) => getComputedStyle(e).color), 'rgb(255, 255, 255)');
  await P.screenshot({ path: process.env.TEGEL_FOTO || '/dev/null', fullPage: false }).catch(() => {});

  // Naar de server en zichtbaar op een ander toestel.
  await synchroniseerNu(P);
  await wachtOpSync(P);
  assert.ok(server.fotos().some((pad) => pad.includes(eerste)), 'afbeelding op de server');
  const b = await toestel(browser, server);
  await b.pagina.goto(`${server.url}/#/projecten`);
  await b.pagina.waitForFunction((s) => document.querySelector(s)?.style.getPropertyValue('--beeld').includes('data:image'), `${tegel}.metbeeld`, { timeout: 30_000 });

  // Vervangen: de vorige afbeelding verdwijnt; het formulier toont de huidige afbeelding.
  await bewerken();
  await P.waitForSelector('#f-beeldvoorbeeld.metbeeld');
  assert.equal(await P.inputValue('#f-beeldpos'), 'boven');
  await P.setInputFiles('#f-beeld', { name: 'brug2.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(await maakFoto(P, 60), 'base64') });
  await P.waitForSelector('#f-beeldweg');
  await opslaan();
  await wachtTot(async () => { const x = await proj(); return x.tegelFotoId && x.tegelFotoId !== eerste; }, { wat: 'nieuwe afbeelding' });
  assert.equal((await lokaal(P, 'fotos')).some((f) => f.id === eerste), false, 'oude afbeelding opgeruimd');

  // Verwijderen.
  await bewerken();
  await P.waitForSelector('#f-beeldweg');
  const tweede = (await proj()).tegelFotoId;
  await P.click('#f-beeldweg');
  await P.waitForSelector('#f-beeldvoorbeeld:not(.metbeeld)');
  await opslaan();
  await wachtTot(async () => !(await proj()).tegelFotoId, { wat: 'afbeelding weg' });
  assert.equal((await lokaal(P, 'fotos')).some((f) => f.id === tweede), false, 'afbeelding opgeruimd');
  await overzicht();
  await P.waitForSelector(`${tegel}:not(.metbeeld)`);
  pr = await proj();
  assert.equal(pr.tegelFotoId, null);
  assert.deepEqual(fouten, []);
  assert.deepEqual(b.fouten, []);
});
