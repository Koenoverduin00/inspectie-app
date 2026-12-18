// Hulpfuncties voor de end-to-endtesten (Playwright + testserver).
import { createRequire } from 'node:module';
import { WACHTWOORD } from './testserver.mjs';

const require = createRequire(import.meta.url);
export const { chromium, devices } = require('playwright');

/** Gegevens uit de lokale opslag (IndexedDB) van de app. Projecten met hun decompositie erbij (die staat apart). */
export const lokaal = (pagina, store) => pagina.evaluate((s) => new Promise((r) => {
  const q = indexedDB.open('inspectie-app');
  q.onsuccess = () => {
    try {
      const metDec = s === 'projecten' && q.result.objectStoreNames.contains('decomposities');
      const t = q.result.transaction(metDec ? [s, 'decomposities'] : [s]);
      const g = t.objectStore(s).getAll();
      const d = metDec ? t.objectStore('decomposities').getAll() : null;
      t.oncomplete = () => {
        const per = new Map((d?.result ?? []).map((x) => [x.id, x.decompositie]));
        r(g.result.map((x) => (per.has(x.id) ? { ...x, decompositie: per.get(x.id) } : x)));
      };
    } catch { r([]); }
  };
  q.onerror = () => r([]);
}), store);

/** Wacht tot een voorwaarde waar is (of gooi na de tijd een fout met uitleg). */
export async function wachtTot(fn, { tijd = 20_000, stap = 200, wat = 'voorwaarde' } = {}) {
  const eind = Date.now() + tijd;
  let laatste;
  while (Date.now() < eind) {
    laatste = await fn();
    if (laatste) return laatste;
    await new Promise((r) => setTimeout(r, stap));
  }
  throw new Error(`Na ${tijd / 1000} s nog niet: ${wat}`);
}

/** Status van de synchronisatie zoals de app hem toont (rechtsboven). */
export const syncStatus = (pagina) => pagina.evaluate(() => {
  const el = document.getElementById('syncstatus');
  return { fase: el?.dataset.fase ?? '', wachtend: Number(el?.dataset.wachtend ?? 0), tekst: el?.textContent ?? '' };
});

/** Wacht tot alles verstuurd is. */
export const wachtOpSync = (pagina, tijd = 30_000) => wachtTot(async () => { const s = await syncStatus(pagina); return s.fase === 'ok' && s.wachtend === 0; }, { tijd, wat: 'alles gesynchroniseerd' });

/**
 * Een toestel (browsercontext) dat met de testserver is verbonden en is ingelogd.
 * @returns {Promise<{ context, pagina, fouten: string[] }>}
 */
export async function toestel(browser, server, { email = 'beheer@test.nl', opties = {} } = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1300, height: 900 }, ...opties });
  await context.addInitScript(({ url }) => {
    localStorage.setItem('inspectie-app:supabase', JSON.stringify({ url, key: 'test-anon-key' }));
    localStorage.setItem('inspectie-app:weergave', 'pc');
  }, { url: server.url });
  // Elke overtreding van de Content-Security-Policy telt als fout (zo zien we het als de CSP iets van de app blokkeert).
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      setTimeout(() => { throw new Error(`CSP blokkeert ${e.effectiveDirective}: ${e.blockedURI || '(inline)'} ${e.sample || ''}`); });
    });
  });
  // De bevestiging "vastgelegd" na opslaan direct wegklikken.
  await context.addInitScript(() => {
    const ob = new MutationObserver(() => document.querySelector('.vastgelegd .vastgelegd-ok')?.click());
    document.addEventListener('DOMContentLoaded', () => ob.observe(document.body, { childList: true, subtree: true }));
  });
  const pagina = await context.newPage();
  const fouten = [];
  pagina.on('pageerror', (e) => fouten.push(e.message));
  pagina.on('dialog', (d) => { fouten.push(`browservenster: ${d.message()}`); d.dismiss(); });
  await pagina.goto(`${server.url}/#/`);
  await pagina.waitForSelector('#i-email');
  await pagina.fill('#i-email', email);
  await pagina.fill('#i-ww', WACHTWOORD);
  await pagina.click('#inlog button[type=submit]');
  await pagina.waitForFunction(() => !document.body.classList.contains('inlogscherm'), null, { timeout: 15_000 });
  return { context, pagina, fouten };
}

/**
 * Nieuw project via de stappen (Algemeen → Functies → Team → Werkwijze → Controleren).
 * leden: [{ naam, email, org: 'opdrachtnemer'|'opdrachtgever', rol }]
 */
export async function nieuwProject(pagina, { naam, opdrachtgever = 'Gemeente Proefstad', voorkeuze = 'basis', leden = [], projectnummer = 'P-TEST-001', einddatum = '2030-12-31' }) {
  await pagina.goto(`${pagina.url().split('#')[0]}#/projecten/nieuw`);
  await pagina.waitForSelector('#f-naam');
  await pagina.fill('#f-naam', naam);
  await pagina.fill('#f-projectnummer', projectnummer);
  await pagina.fill('#f-einddatum', einddatum);
  await pagina.fill('#f-opdrachtgever', opdrachtgever);
  await pagina.click('#pw-form button[type=submit]');
  await pagina.waitForSelector('#f-functies');
  await pagina.click(`label:has(input[name=fn-voorkeuze][value=${voorkeuze}])`);
  await pagina.click('#pw-form button[type=submit]');
  await pagina.waitForSelector('#pw-lid-bij');
  for (const l of leden) {
    await pagina.click('#pw-lid-bij');
    const rij = pagina.locator('.pw-lid[data-lid]').last();
    await rij.locator('[name=lid-naam]').fill(l.naam ?? '');
    await rij.locator('[name=lid-email]').fill(l.email);
    if (l.org && l.org !== 'opdrachtnemer') { await rij.locator('[name=lid-org]').selectOption(l.org); }
    if (l.rol) await pagina.locator('.pw-lid[data-lid]').last().locator('[name=lid-rol]').selectOption(l.rol);
  }
  await pagina.click('#pw-form button[type=submit]');
  await pagina.waitForSelector('#pw-form h2:has-text("Werkwijze")');
  await pagina.click('#pw-form button[type=submit]');
  await pagina.waitForSelector('#pw-form h2:has-text("Controleren")');
  await pagina.click('#pw-form button[type=submit]');
}

/** Nieuw project met alle functies aan en de voorbeelddata; wacht tot alles op de server staat. */
export async function projectMetVoorbeelddata(pagina, naam = 'Testproject') {
  await pagina.goto(`${pagina.url().split('#')[0]}#/projecten/nieuw`);
  await nieuwProject(pagina, { naam, voorkeuze: 'alles' });
  await pagina.waitForSelector('.stappenlijst'); // na aanmaken: het stappenplan
  await pagina.goto(`${pagina.url().split('#')[0]}#/`);
  await pagina.waitForSelector('#demo');
  await pagina.$eval('#demo', (e) => e.click());
  await wachtTot(async () => (await lokaal(pagina, 'werkpakketten')).length > 0, { wat: 'voorbeelddata geladen' });
  await wachtOpSync(pagina, 60_000);
  const project = (await lokaal(pagina, 'projecten')).find((p) => p.naam === naam);
  const pakketten = (await lokaal(pagina, 'werkpakketten')).filter((p) => p.projectId === project.id && p.soort !== 'inspectie' && (p.objecten ?? []).length);
  const pakket = pakketten.find((p) => p.code === 'WP-DEMO-001') ?? pakketten[0];
  return { project, pakket };
}

/** Registreer een werkzaamheid via het formulier op de pc; geeft het lokale record terug. */
export async function registreerWerk(pagina, { pakket, objectId, omschrijving }) {
  const basis = pagina.url().split('#')[0];
  await pagina.goto(`${basis}#/werkzaamheden/nieuw?${new URLSearchParams({ pakket: pakket.id, object: objectId, ...(pakket.rondes?.[0]?.id ? { ronde: pakket.rondes[0].id } : {}) })}`);
  await pagina.waitForSelector('form [name=omschrijving]');
  await pagina.fill('form [name=omschrijving]', omschrijving);
  // Soort werkzaamheid: komt normaal uit het werkpakket; anders de eerste keuze.
  if (!(await pagina.$eval('form [name=soort]', (e) => e.value))) {
    await pagina.$eval('form [name=soort]', (e) => { e.value = [...e.options].find((o) => o.value)?.value ?? ''; e.dispatchEvent(new Event('change', { bubbles: true })); });
  }
  await pagina.click('form button[type=submit]');
  return wachtTot(async () => (await lokaal(pagina, 'werkzaamheden')).find((w) => w.omschrijving === omschrijving), { wat: `werkzaamheid "${omschrijving}" lokaal opgeslagen` });
}

/** Het verzoek om direct te synchroniseren (knop "Nu synchroniseren" bij Instellingen). */
export async function synchroniseerNu(pagina) {
  const basis = pagina.url().split('#')[0];
  await pagina.goto(`${basis}#/instellingen`);
  await pagina.waitForSelector('#nu');
  await pagina.click('#nu');
}
