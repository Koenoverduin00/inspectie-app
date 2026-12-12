// Externe inspectie inlezen: sjabloon downloaden, ingevuld Excel inlezen, controleren en opslaan als inspecties
// die op "te beoordelen" komen. Ernst/intensiteit/omvang én alleen een score; onbekend object wordt overgeslagen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal, wachtTot } from './hulp.mjs';

const FOTO = process.env.SCHERMAFBEELDINGEN;

test('Externe inspectie inlezen via Excel', { timeout: 180_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server, { opties: { acceptDownloads: true } });
  await projectMetVoorbeelddata(P, 'Externproject');
  await P.goto(`${server.url}/#/inspecties`);
  await P.click('a[href="#/inspecties/extern"]');
  await P.waitForSelector('#ex-sjabloon');
  const [dl] = await Promise.all([P.waitForEvent('download'), P.click('#ex-sjabloon')]);
  assert.equal(dl.suggestedFilename(), 'sjabloon-externe-inspectie.xlsx');

  // Een ingevuld bestand maken met de ExcelJS van de app zelf.
  const b64 = await P.evaluate(async () => {
    const { laadExcelJS } = await import('./js/pakketexcel.js');
    const ExcelJS = await laadExcelJS();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Gebreken');
    ws.addRow(['Objectcode *', 'Inspectiedatum *', 'Bouwdeelcode', 'Bouwdeel', 'Status bouwdeel', 'Reden niet geïnspecteerd', 'Gebrek', 'Ernst', 'Intensiteit', 'Omvang (%)', 'Conditiescore', 'Toelichting', 'Maatregel', 'Urgentie', 'Kostenraming (€)', 'Inspecteur', 'Bedrijf']);
    ws.addRow(['KW-001', new Date('2026-04-02T00:00:00Z'), '', 'Leuning', '', '', 'Corrosie staal', 'serieus', 2, 20, '', 'Roest', 'Conserveren', 'Binnen 1 jaar', 3000, 'A. Extern', '']);
    ws.addRow(['KW-001', new Date('2026-04-02T00:00:00Z'), '', 'Brugdek', '', '', 'Scheur', '', '', '', 5, '', 'Herstellen', 'Direct', '', 'A. Extern', '']);
    ws.addRow(['KW-002', '03-04-2026', '', 'Voeg', '', '', 'Voegschade', 'gering', 1, 1, '', '', '', '', '', 'A. Extern', '']);
    ws.addRow(['XX-404', '03-04-2026', '', '', '', '', 'Iets', '', '', '', 2, '', '', '', '', '', '']);
    const buf = await wb.xlsx.writeBuffer();
    let s = ''; new Uint8Array(buf).forEach((x) => { s += String.fromCharCode(x); });
    return btoa(s);
  });
  await P.setInputFiles('#ex-bestand', { name: 'aanlevering.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(b64, 'base64') });
  await P.fill('#ex-bedrijf', 'Inspectiebureau Test');
  await P.fill('#ex-systeem', 'Oud systeem');
  await P.click('#ex-form button[type=submit]');
  await P.waitForSelector('#ex-voorbeeld');
  const tekst = await P.textContent('#ex-voorbeeld');
  assert.match(tekst, /XX-404/, 'onbekend object gemeld');
  assert.match(await P.textContent('#ex-opslaan'), /2 inspecties inlezen/);
  if (FOTO) await P.screenshot({ path: `${FOTO}/extern.png`, fullPage: true });
  await P.click('#ex-opslaan');
  await P.waitForSelector('a[href="#/inspecties/extern"]');
  const ext = await wachtTot(async () => { const l = (await lokaal(P, 'inspecties')).filter((i) => i.extern); return l.length === 2 && l; }, { wat: 'twee externe inspecties' });
  const kw1 = ext.find((i) => i.gebreken.length === 2);
  assert.equal(kw1.extern.bedrijf, 'Inspectiebureau Test');
  assert.equal(kw1.beoordeling.status, 'ingediend');
  assert.equal(kw1.datum, '2026-04-02');
  assert.equal(kw1.gebreken.find((g) => g.gebrek === 'Scheur').conditieHandmatig, 5);
  assert.equal(kw1.gebreken.find((g) => g.gebrek === 'Corrosie staal').ernst, 'serieus');
  await P.goto(`${server.url}/#/inspecties/${kw1.id}`);
  await P.waitForSelector('.externlabel');
  assert.match(await P.textContent('dl.gegevens'), /Inspectiebureau Test/);
  assert.deepEqual(fouten, []);
});
