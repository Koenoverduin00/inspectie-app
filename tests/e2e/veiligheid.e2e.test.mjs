// Veiligheid: tekst van gebruikers en uit geïmporteerde bestanden mag nooit als HTML/script worden uitgevoerd (XSS).
// Alle vrije tekstvelden krijgen een aanvalstekst; daarna openen we de pagina's (pc en telefoon), popups en vensters.
// Wordt de aanval ergens uitgevoerd, dan staat de pagina in window.__xss.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal, wachtTot } from './hulp.mjs';

const AANVAL = (w) => `${w}"'><img src=x onerror="window.__xss.push(location.hash+' ${w}')"><svg onload="window.__xss.push('svg ${w}')">`;
const VRIJE_TEKST = ['naam', 'code', 'omschrijving', 'opmerking', 'notities', 'locatie', 'type', 'materiaal', 'beheerder', 'uitvoerder',
  'inspecteur', 'samenvatting', 'gebrek', 'bouwdeel', 'maatregel', 'melding', 'referentie', 'toelichting', 'vervolg', 'opdrachtgever',
  'plaatsOmschrijving', 'instructie', 'deskundige', 'aanleiding'];

/** Vrije tekst in een record (ook dieper: gebreken, rondes, knopen, kenmerken) vervangen door de aanval. */
function vergiftig(x, pad = '') {
  if (Array.isArray(x)) return x.map((y, i) => vergiftig(y, `${pad}[${i}]`));
  if (!x || typeof x !== 'object') return x;
  const uit = {};
  for (const [k, v] of Object.entries(x)) {
    if (k === 'kenmerken' && v && typeof v === 'object') {
      uit[k] = Object.fromEntries(Object.entries(v).map(([n, w]) => [AANVAL(`kenmerknaam ${n}`), typeof w === 'string' ? AANVAL(`kenmerk ${n}`) : w]));
    } else if (typeof v === 'string' && VRIJE_TEKST.includes(k) && v) uit[k] = AANVAL(`${pad}.${k}`);
    else uit[k] = vergiftig(v, `${pad}.${k}`);
  }
  return uit;
}

test('Veiligheid: geen XSS via tekst van gebruikers of geïmporteerde gegevens', { timeout: 600_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P } = await toestel(browser, server);
  const { project } = await projectMetVoorbeelddata(P, 'Veiligheidsproject');
  await P.addInitScript(() => { window.__xss = []; });
  // Deze test controleert het escapen zelf, los van de CSP (twee lagen): CSP hier weglaten.
  await P.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const r = await route.fetch();
    return route.fulfill({ response: r, body: (await r.text()).replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '') });
  });
  // Alle gegevens in de browser vergiftigen (zoals een kwaadwillende collega of een vals GIS/Excel-bestand zou doen).
  for (const store of ['objecten', 'werkpakketten', 'inspecties', 'werkzaamheden', 'meldingen', 'vrijgaven', 'taken', 'lagen', 'projecten', 'werkpunten']) {
    const recs = (await lokaal(P, store)).map((r) => vergiftig(r));
    if (!recs.length) continue;
    await P.evaluate(({ s, rs }) => new Promise((klaar) => {
      const q = indexedDB.open('inspectie-app');
      q.onsuccess = () => {
        const tx = q.result.transaction(s, 'readwrite');
        for (const r of rs) tx.objectStore(s).put(r);
        tx.oncomplete = () => klaar();
        tx.onerror = () => klaar();
      };
    }), { s: store, rs: recs });
  }
  // Opnieuw laden: de app leest de vergiftigde gegevens en window.__xss bestaat.
  await P.goto(`${server.url}/#/objecten`);
  await P.reload();
  await P.waitForSelector('#app');
  await wachtTot(() => P.evaluate(() => Array.isArray(window.__xss)), { wat: 'detectie actief' });
  // Controle 1: de detectie werkt (een bewust onveilig stukje HTML wordt gezien).
  await P.evaluate(() => { const d = document.createElement('div'); d.innerHTML = '<img src=x onerror="window.__xss.push(\'controle\')">'; document.body.append(d); });
  await wachtTot(() => P.evaluate(() => window.__xss.includes('controle')), { wat: 'detectie ziet een echte aanval' });
  await P.evaluate(() => { window.__xss.length = 0; });
  // Controle 2: de aanvalstekst staat echt (onschadelijk) op het scherm.
  await wachtTot(async () => (await P.textContent('#app')).includes('onerror='), { wat: 'aanvalstekst zichtbaar als tekst' });
  const ids = async (store) => (await lokaal(P, store)).filter((r) => r.projectId === project.id || store === 'projecten').map((r) => r.id);
  const [obj, pak, insp, werk, mld, vg] = await Promise.all(['objecten', 'werkpakketten', 'inspecties', 'werkzaamheden', 'meldingen', 'vrijgaven'].map(ids));
  const routes = [
    '#/', '#/objecten', `#/objecten/${obj[0]}`, `#/objecten/${obj[0]}/bewerken`, '#/werkpakketten', `#/werkpakketten/${pak[0]}`,
    `#/werkpakketten/${pak[0]}/bewerken`, `#/werkpakketten/${pak[1] ?? pak[0]}`, '#/inspecties', `#/inspecties/${insp[0]}`, `#/inspecties/${insp[0]}/rapport`,
    '#/werkzaamheden', `#/werkzaamheden/${werk[0]}`, '#/maatregelen', '#/storingen', ...(mld[0] ? [`#/storingen/${mld[0]}/bewerken`] : []),
    '#/vrijgaven', ...(vg[0] ? [`#/vrijgaven/${vg[0]}`] : []), '#/planning', '#/planning/overzicht', '#/taken', '#/kaart', '#/projecten',
    `#/projecten/${project.id}/bewerken`, '#/inbox', '#/koppelschema', '#/doorzetten', '#/eisen', '#/decompositie', '#/werksoorten',
    '#/personen', '#/instellingen', '#/rapporten', '#/conflicten',
    '#/m/werk', '#/m/kaart', `#/m/locatie/${obj[0]}`, '#/m/inspectie', '#/m/storingen', '#/m/vrijgaven',
  ];
  const fouten = [];
  for (const r of routes) {
    await P.goto(`${server.url}/${r}`);
    await P.waitForTimeout(900);
    // Popups op kaarten openen (een paar per kaart)
    await P.evaluate(() => {
      for (const el of document.querySelectorAll('.leaflet-container')) {
        let n = 0;
        el.leafletKaart?.eachLayer((l) => { if (n < 3 && l.getPopup?.() && l.openPopup) { try { l.openPopup(); n += 1; } catch { /* geen positie */ } } });
      }
    }).catch(() => {});
    await P.waitForTimeout(300);
    const x = await P.evaluate(() => window.__xss ?? []).catch(() => []);
    if (x.length) fouten.push(...x.map((y) => `${r}: ${y}`));
  }
  // Venster met alle eigenschappen (werkpakket samenstellen)
  await P.goto(`${server.url}/#/werkpakketten/${pak[0]}/bewerken`);
  await wachtTot(() => P.evaluate(() => Boolean(document.querySelector('#samenstelkaart')?.leafletKaart)), { wat: 'kaart' });
  await P.evaluate(() => { let klaar = false; document.querySelector('#samenstelkaart').leafletKaart.eachLayer((l) => { if (!klaar && l.object) { l.fire('click'); klaar = true; } }); });
  await P.waitForTimeout(500);
  fouten.push(...(await P.evaluate(() => window.__xss ?? [])).map((y) => `eigenschappen: ${y}`));
  assert.deepEqual([...new Set(fouten)], [], 'aanvalstekst is uitgevoerd');
});

test('Veiligheid: Content-Security-Policy actief, en PDF, Excel en GeoPackage werken ermee', { timeout: 120_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  const csp = await P.getAttribute('meta[http-equiv=Content-Security-Policy]', 'content');
  assert.match(csp, /script-src 'self'/);
  // Een ingevoegd script wordt geblokkeerd (de CSP werkt echt).
  const geblokkeerd = await P.evaluate(() => new Promise((klaar) => {
    document.addEventListener('securitypolicyviolation', () => klaar(true), { once: true });
    const s = document.createElement('script'); s.textContent = 'window.__ingevoegd = 1'; document.body.append(s);
    setTimeout(() => klaar(false), 1000);
  }));
  assert.equal(geblokkeerd, true, 'inline script geblokkeerd');
  assert.equal(await P.evaluate(() => window.__ingevoegd), undefined);
  fouten.length = 0; // de bewuste overtreding hierboven telt niet
  const laad = (src) => P.evaluate((u) => new Promise((ok, nee) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = () => nee(new Error(u)); document.head.append(s); }), src);
  await laad('vendor/pdfmake/pdfmake.min.js');
  await laad('vendor/pdfmake/vfs_fonts.js');
  const pdf = await P.evaluate(() => new Promise((ok) => window.pdfMake.createPdf({ content: ['Proef'] }).getBuffer((b) => ok(b.length))));
  assert.ok(pdf > 500, 'PDF gemaakt');
  await laad('vendor/exceljs/exceljs.bare.min.js');
  const xlsx = await P.evaluate(async () => { const w = new window.ExcelJS.Workbook(); w.addWorksheet('a').addRow([1, 'x']); return (await w.xlsx.writeBuffer()).byteLength; });
  assert.ok(xlsx > 1000, 'Excel gemaakt');
  await laad('vendor/sqljs/sql-wasm.js');
  const sql = await P.evaluate(async () => { const S = await window.initSqlJs({ locateFile: (f) => `vendor/sqljs/${f}` }); return new S.Database().exec('select 1+1')[0].values[0][0]; });
  assert.equal(sql, 2, 'sql.js (GeoPackage) werkt');
  await P.waitForTimeout(300);
  assert.deepEqual(fouten, []);
  // Clickjacking: in een frame van een andere site weigert de app.
  const ander = await browser.newPage();
  await ander.setContent(`<iframe src="${server.url}/" style="width:800px;height:400px"></iframe>`);
  const frame = await wachtTot(async () => ander.frames().find((f) => f.url().startsWith(server.url)), { wat: 'frame geladen' });
  await wachtTot(async () => /niet binnen een andere website/.test(await frame.textContent('body').catch(() => '')), { wat: 'app weigert in frame' });
  assert.equal(await frame.$('#i-email'), null, 'geen inlogscherm in het frame');
});
