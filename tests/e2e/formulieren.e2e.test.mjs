// Werkformulieren per werksoort (zoals de inspectietypen), soort inspectie vast uit het werkpakket en het weer automatisch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal, wachtTot } from './hulp.mjs';

const FOTO = process.env.SCHERMAFBEELDINGEN;

test('Werkformulieren per werksoort; soort inspectie vast; weer automatisch opgehaald', { timeout: 300_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  // Open-Meteo nabootsen: regen, 9 °C. Bijhouden welke positie er is gevraagd.
  const weerVragen = [];
  await P.context().route('https://api.open-meteo.com/**', (route) => {
    weerVragen.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ current: { weather_code: 63, temperature_2m: 9.2, wind_speed_10m: 21 } }) });
  });
  const { project, pakket } = await projectMetVoorbeelddata(P, 'Formulierproject');

  // --- Werkformulieren: menu zoals inspectietypen ---
  // Instellingen: één tabblad Formulieren met een eigen menu
  // Instellingen in het hoofdmenu opent het project; vijf tabbladen
  assert.equal(await P.getAttribute('a[data-nav=instellingen]', 'href'), '#/project');
  await P.click('a[data-nav=instellingen]');
  await P.waitForSelector('[data-blok=functies]');
  const tabs = await P.$$eval('.tabbalk a', (x) => x.map((a) => a.textContent.trim()));
  assert.deepEqual(tabs, ['Project', 'Formulieren', 'Objecten & GIS', 'Contract', 'Koppelingen']);
  assert.deepEqual(await P.$$eval('.subnav a', (x) => x.map((a) => a.textContent.trim())), ['Overzicht', 'Functies', 'Team en rollen']);
  assert.match(await P.textContent('[data-blok=gegevens]'), /Planningswijze/);
  assert.match(await P.getAttribute('[data-blok=gegevens] a.knop', 'href'), /bewerken\?stap=algemeen$/);
  if (FOTO) await P.screenshot({ path: `${FOTO}/project-overzicht.png`, fullPage: true });
  await P.click('.subnav a:has-text("Functies")');
  await P.waitForSelector('h1:has-text("Functies")');
  assert.match(await P.textContent('.tabbalk .actief'), /Project/);
  // Account en dit apparaat: via het synchronisatielabel rechtsboven, zonder tabbladen
  await P.click('#syncstatus');
  await P.waitForSelector('h1:has-text("Account en apparaat")');
  assert.equal(await P.$('.tabbalk'), null);
  // Wijzigen opent de wizard op de juiste stap
  await P.goto(`${server.url}/#/projecten/${project.id}/bewerken?stap=werkwijze`);
  await P.waitForSelector('input[name=planningswijze]');
  await P.goto(`${server.url}/#/formulieren`);
  await P.waitForSelector('.formkolommen');
  assert.deepEqual(await P.$$eval('.formkolom h2', (x) => x.map((h) => h.textContent.trim())), ['Werkzaamheden', 'Inspecties en schouw']);
  assert.match(await P.textContent('.formkolom[data-groep=werk]'), /Groenonderhoud/);
  assert.match(await P.textContent('.formkolom[data-groep=inspectie] .groepchip.g-schouw'), /Schouw/);
  assert.match(await P.textContent('.formkolom[data-groep=inspectie]'), /Inspectie na incident/);
  assert.match(await P.textContent('.subnav .actief'), /Overzicht/);
  await P.click('.subnav a:has-text("Werkformulieren")');
  await P.waitForSelector('#werkformulieren tbody tr');
  assert.match(await P.textContent('.tabbalk .actief'), /Formulieren/);
  assert.match(await P.textContent('.subnav .actief'), /Werkformulieren/);
  const rij = '#werkformulieren tr[data-werksoort="Groenonderhoud"]';
  assert.match(await P.textContent(rij), /Geen eigen vragen/);
  await P.click(`${rij} a`);
  await P.waitForSelector('h1:has-text("Vragen · Groenonderhoud")');
  assert.equal(await P.$('.tabs[role=tablist]'), null, 'geen tabbladen binnen één werkformulier');
  await P.click('#nieuw');
  await P.fill('#v-label', 'Gemaaide oppervlakte');
  await P.click('#veldform button[type=submit]');
  await wachtTot(async () => (await lokaal(P, 'projecten')).find((p) => p.id === project.id)?.velden?.some((d) => d.label === 'Gemaaide oppervlakte'), { wat: 'vraag opgeslagen' });
  const vraag = (await lokaal(P, 'projecten')).find((p) => p.id === project.id).velden.find((d) => d.label === 'Gemaaide oppervlakte');
  assert.deepEqual(vraag.alleenBij, ['Groenonderhoud']);
  assert.equal(vraag.formulier, 'werk');
  await P.click('.paginakop a:has-text("Werkformulieren")');
  await P.waitForSelector(rij);
  assert.match(await P.textContent(rij), /1 eigen vraag: Gemaaide oppervlakte/);
  if (FOTO) await P.screenshot({ path: `${FOTO}/werkformulieren.png`, fullPage: true });
  // In het werkformulier van een Groenonderhoud-pakket staat de vraag
  await P.goto(`${server.url}/#/werkzaamheden/nieuw?pakket=${pakket.id}&object=${pakket.objecten[0]}&ronde=${pakket.rondes[0].id}`);
  await P.waitForSelector('form [name=omschrijving]');
  await wachtTot(async () => /Gemaaide oppervlakte/.test(await P.textContent('#extra-blok')), { wat: 'eigen vraag in het werkformulier' });

  // --- Standaardvragen van het project: altijd bovenaan, apart voor werkzaamheden, inspecties en schouw ---
  const nieuweVraag = async (label, voor = null) => {
    await P.click('#nieuw');
    await P.fill('#v-label', label);
    if (voor !== null) await P.selectOption('#v-voor', voor);
    await P.click('#veldform button[type=submit]');
    try {
      await wachtTot(async () => (await lokaal(P, 'projecten')).find((p) => p.id === project.id)?.velden?.some((d) => d.label === label), { wat: `vraag ${label}` });
    } catch (fout) {
      // Diagnose bij een (zeldzame) fout: wat stond er op het scherm en wat is er opgeslagen?
      const scherm = await P.evaluate(() => ({ hash: location.hash, toasts: [...document.querySelectorAll('.toast')].map((t) => t.textContent),
        editor: document.querySelector('#veldform') ? { label: document.querySelector('#v-label')?.value, voor: document.querySelector('#v-voor')?.value } : 'geen editor open' }));
      const velden = (await lokaal(P, 'projecten')).find((p) => p.id === project.id)?.velden?.map((d) => `${d.label} (${d.voor ?? ''})`);
      console.log(`Diagnose "${label}": ${JSON.stringify(scherm)} · opgeslagen: ${JSON.stringify(velden)}`);
      throw fout;
    }
  };
  await P.goto(`${server.url}/#/standaardvragen`);
  await P.waitForSelector('h1:has-text("Standaardvragen")');
  assert.match(await P.textContent('.subnav .actief'), /Standaardvragen/);
  assert.match(await P.textContent('.tabs .tab.actief'), /Werkzaamheden/);
  assert.equal(await P.$('#v-voor'), null);
  await nieuweVraag('Werkplek veilig ingericht');
  // Inspecties en schouw: één tabblad; per vraag "bij beide", "alleen inspecties" of "alleen schouw"
  assert.deepEqual(await P.$$eval('.tabs .tab', (x) => x.map((a) => a.textContent.replace(/\d+/g, '').trim())), ['Werkzaamheden', 'Inspecties en schouw']);
  await P.goto(`${server.url}/#/standaardvragen?formulier=inspectie`);
  await P.waitForSelector('.tabs .tab.actief:has-text("Inspecties en schouw")');
  await P.click('#nieuw');
  assert.equal(await P.$eval('#v-voor', (s) => s.value), '', 'nieuwe vraag: standaard bij beide');
  assert.ok(await P.$eval('input[name=alleenBij]', (e) => e.closest('.veld').hidden), 'geen "alleen bij" bij standaardvragen');
  await P.click('#annuleer');
  await nieuweVraag('Schouwroute gevolgd', 'schouw');
  await nieuweVraag('Inspectie-instructie gelezen', 'inspectie');
  await nieuweVraag('Toegang geregeld');
  const vragen = (await lokaal(P, 'projecten')).find((p) => p.id === project.id).velden;
  assert.deepEqual(vragen.filter((d) => d.label !== 'Gemaaide oppervlakte').map((d) => [d.label, d.formulier, d.alleenBij.length, d.voor ?? '']),
    [['Werkplek veilig ingericht', 'werk', 0, ''], ['Schouwroute gevolgd', 'inspectie', 0, 'schouw'], ['Inspectie-instructie gelezen', 'inspectie', 0, 'inspectie'], ['Toegang geregeld', 'inspectie', 0, '']]);
  assert.match(await P.textContent('.veldlijst'), /Schouwroute gevolgd[\s\S]*Alleen schouw/, 'alle vragen in één lijst, met voor wie');
  for (const balk of ['.tabbalk', '.subnav', '.tabs']) {
    assert.ok(await P.$eval(balk, (e) => e.scrollHeight <= e.clientHeight), `${balk}: geen verticale schuifbalk`);
  }
  if (FOTO) await P.screenshot({ path: `${FOTO}/standaardvragen.png`, fullPage: true });
  // Het overzicht telt de standaardvragen per groep en de eigen vragen per werksoort
  await P.goto(`${server.url}/#/formulieren`);
  await P.waitForSelector('.formkolommen');
  assert.match(await P.textContent('.formkolom[data-groep=werk] .formstd'), /1 vraag/);
  assert.match(await P.textContent('.formkolom[data-groep=inspectie] .formstd'), /1 bij beide · 1 alleen inspecties · 1 alleen schouw\s*3 vragen/);
  assert.match(await P.textContent('.formkolom[data-groep=werk]'), /Groenonderhoud\s*1 eigen vraag/);
  if (FOTO) await P.screenshot({ path: `${FOTO}/formulieren-overzicht.png`, fullPage: true });
  await P.click('.formkolom[data-groep=inspectie] a:has-text("＋ Nieuwe schouw")');
  await P.waitForSelector('#typeform');
  assert.equal(await P.$eval('input[name=groep]:checked', (e) => e.value), 'schouw', 'nieuw type via ＋ Nieuwe schouw');
  // Werkformulier: standaardvraag bovenaan, daarna de vragen van de werksoort
  await P.goto(`${server.url}/#/werkzaamheden/nieuw?pakket=${pakket.id}&object=${pakket.objecten[0]}&ronde=${pakket.rondes[0].id}`);
  await wachtTot(async () => /Gemaaide oppervlakte/.test(await P.textContent('#extra-blok')), { wat: 'werkvragen' });
  const werkVolgorde = await P.$$eval('#extra-blok [data-extraveld]', (x) => x.map((e) => e.textContent.trim().split('\n')[0].trim()));
  assert.deepEqual(werkVolgorde, ['Werkplek veilig ingericht', 'Vragen bij dit formulier', 'Gemaaide oppervlakte']);
  if (FOTO) await P.screenshot({ path: `${FOTO}/werkformulier-standaardvragen.png`, fullPage: true });
  // Schouw (uit het werkpakket): de schouwvraag wel, de inspectievraag niet
  const schouwPakket = (await lokaal(P, 'werkpakketten')).find((p) => p.projectId === project.id && p.code === 'WP-DEMO-002');
  await P.goto(`${server.url}/#/inspecties/nieuw?pakket=${schouwPakket.id}&object=${schouwPakket.objecten[0]}&ronde=${schouwPakket.rondes[0].id}`);
  await wachtTot(async () => /Schouwroute gevolgd/.test(await P.textContent('#extra-blok')), { wat: 'schouwvraag in de schouw' });
  assert.doesNotMatch(await P.textContent('#extra-blok'), /Inspectie-instructie/);

  // --- Inspectie: soort ligt vast, weer wordt automatisch opgehaald ---
  const vak = (await lokaal(P, 'objecten')).find((o) => o.projectId === project.id && o.code === 'GV-001');
  await P.goto(`${server.url}/#/inspecties/nieuw?calamiteit=1&object=${vak.id}`);
  await P.waitForSelector('#gebrek-toevoegen');
  assert.equal(await P.$('select[name=soort]'), null, 'soort is geen keuzelijst meer');
  assert.equal(await P.$eval('input[name=soort]', (e) => e.value), 'Inspectie na incident / calamiteit');
  await wachtTot(async () => (await P.$eval('#f-weer', (s) => s.value)) === 'Regen', { wat: 'weer automatisch ingevuld' });
  assert.match(await P.textContent('#extra-blok'), /Inspectie-instructie gelezen/);
  assert.doesNotMatch(await P.textContent('#extra-blok'), /Schouwroute/, 'incident is een inspectie, geen schouw');
  assert.match(await P.textContent('#weer-bron'), /Automatisch opgehaald: 9 °C, wind 21 km\/u/);
  assert.match(weerVragen.at(-1), /latitude=52\.08&longitude=5\.13/, 'afgeronde positie van het object');
  if (FOTO) await P.screenshot({ path: `${FOTO}/inspectie-soort-weer.png` });
  // Zelf aanpassen kan nog
  await P.selectOption('#f-weer', 'Bewolkt');
  assert.equal(await P.textContent('#weer-bron'), '');
  await P.click('button[type=submit][data-status=concept]');
  await wachtTot(async () => (await lokaal(P, 'inspecties')).some((i) => i.objectId === vak.id && i.weer === 'Bewolkt'), { wat: 'inspectie met eigen weerkeuze' });
  assert.deepEqual(fouten, []);
});
