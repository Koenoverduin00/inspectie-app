// NEN 2767: bouwdeel uit een GIS-kolom, ingelezen gebrekenlijst met vaste ernst. Planning: eerst op Bewerken voor slepen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal, wachtTot } from './hulp.mjs';

const FOTO = process.env.SCHERMAFBEELDINGEN;
const CALAMITEIT = 'Inspectie na incident / calamiteit';

test('NEN 2767: bouwdeel uit GIS-kolom en gebrekenlijst met ernst; planning op slot tot Bewerken', { timeout: 300_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server);
  const { project } = await projectMetVoorbeelddata(P, 'NEN-project');

  // --- Planning: zonder Bewerken kun je niet slepen ---
  await P.goto(`${server.url}/#/planning`);
  await P.waitForSelector('.bord-balk');
  assert.ok(await P.$('#plan-slot'), 'melding dat de planning op slot staat');
  // Namenkolom verslepen (ook zonder Bewerken), per apparaat onthouden
  const kolom = () => P.$eval('.bord-kop .bord-label', (e) => Math.round(e.getBoundingClientRect().width));
  assert.equal(await kolom(), 300);
  const greep = await (await P.$('.bord-splitser')).boundingBox();
  await P.mouse.move(greep.x + 4, greep.y + 10); await P.mouse.down(); await P.mouse.move(greep.x + 124, greep.y + 10, { steps: 4 }); await P.mouse.up();
  assert.equal(await kolom(), 420, 'kolom 120 px breder');
  assert.equal(await P.$eval('.bord-rij:not(.pakketrij) .bord-label', (e) => Math.round(e.getBoundingClientRect().width)), 420, 'rijen schuiven mee');
  await P.reload();
  await P.waitForSelector('.bord-splitser');
  assert.equal(await kolom(), 420, 'breedte onthouden');
  await P.focus('.bord-splitser');
  await P.keyboard.press('ArrowLeft');
  assert.equal(await kolom(), 400, 'met de pijltjestoetsen');
  // Filter op soort werk: meerdere tegelijk aanvinken, onthouden, alles weer tonen
  const rijen = () => P.$$eval('.bord-rij[data-ronde]', (x) => x.length);
  const totaalRijen = await rijen();
  await P.click('#bord-soorten > summary');
  const keuzes = await P.$$eval('[data-plansoort]', (x) => x.map((c) => ({ v: c.value, n: Number(c.closest('label').querySelector('small')?.textContent || 0) })));
  assert.ok(keuzes.some((k) => k.v.startsWith('werk:')) && keuzes.some((k) => k.v.startsWith('inspectie:')), 'werk- en inspectiesoorten');
  const gebruikt = keuzes.filter((k) => k.n > 0);
  assert.ok(gebruikt.length >= 1, 'minstens één soort in gebruik');
  await P.click(`[data-plansoort][value="${gebruikt[0].v}"]`);
  await wachtTot(async () => (await rijen()) === gebruikt[0].n, { wat: 'gefilterd op één soort' });
  assert.ok(await P.$('#bord-soorten[open]'), 'menu blijft open tijdens aanvinken');
  const ongebruikt = keuzes.find((k) => !k.n);
  await P.click(`[data-plansoort][value="${ongebruikt.v}"]`);
  await wachtTot(async () => (await P.$eval('#bord-soorten .teller', (e) => e.textContent)) === '2', { wat: 'twee aangevinkt' });
  assert.equal(await rijen(), gebruikt[0].n, 'tweede soort telt op (hier zonder rondes)');
  if (gebruikt[1]) {
    await P.click(`[data-plansoort][value="${gebruikt[1].v}"]`);
    await wachtTot(async () => (await rijen()) === gebruikt[0].n + gebruikt[1].n, { wat: 'twee soorten samen' });
  }
  if (FOTO) await P.screenshot({ path: `${FOTO}/planning-soortfilter.png` });
  await P.reload();
  await P.waitForSelector('#bord-soortmelding');
  assert.ok(await P.$eval('#bord-soortmelding', (e) => e.textContent.includes('Alleen:')), 'keuze onthouden');
  await P.click('#bord-soortmelding [data-plansoort-wis]');
  await wachtTot(async () => (await rijen()) === totaalRijen, { wat: 'alles weer zichtbaar' });
  assert.equal(await P.$$eval('.bord-spoor.bewerkbaar', (x) => x.length), 0, 'geen sporen bewerkbaar');
  assert.equal(await P.$$eval('.bord-balk .greep', (x) => x.length), 0, 'geen grepen om te verlengen');
  const periode = async () => (await lokaal(P, 'werkpakketten')).find((p) => p.code === 'WP-DEMO-001').rondes[0];
  const voor = await periode();
  const balk = await P.$('.bord-rij[data-ronde] .bord-balk');
  const box = await balk.boundingBox();
  await P.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await P.mouse.down();
  await P.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 8 });
  await P.mouse.up();
  await P.waitForTimeout(400);
  await P.keyboard.press('Escape');
  assert.deepEqual([(await periode()).start, (await periode()).eind], [voor.start, voor.eind], 'slepen zonder Bewerken verandert niets');
  // Bewerken aan: grepen en bewerkbare sporen verschijnen
  await P.goto(`${server.url}/#/planning`);
  await P.waitForSelector('#plan-bewerken');
  await P.click('#plan-bewerken');
  await P.waitForSelector('.bord-spoor.bewerkbaar .greep');
  assert.equal(await P.$('#plan-slot'), null);
  assert.match(await P.textContent('#plan-bewerken'), /Klaar met bewerken/);
  if (FOTO) await P.screenshot({ path: `${FOTO}/planning-bewerken.png` });
  await P.click('#plan-bewerken');
  await P.waitForSelector('#plan-slot');
  // Opnieuw openen: weer op slot
  await P.click('#plan-bewerken');
  await P.waitForSelector('.greep');
  await P.goto(`${server.url}/#/werkpakketten`);
  await P.goto(`${server.url}/#/planning`);
  await P.waitForSelector('#plan-slot');

  // --- NEN 2767: inspectietype instellen ---
  const typeId = 'std-inspectie-na-incident-calamiteit';
  await P.goto(`${server.url}/#/inspectietypen/${typeId}`);
  await P.waitForSelector('#typeform');
  await P.check('input[name=methodiek][value=nen]');
  await P.check('input[name=bouwdeelBron][value=gis]');
  await P.waitForSelector('#nen-kolomveld:not([hidden])');
  await P.fill('#t-bdkolom', 'BEHEERTYPE'); // hoofdletters maken niet uit
  await wachtTot(async () => /Gazon/.test(await P.textContent('#t-bdkolom-voorbeeld')), { wat: 'voorbeeldwaarden uit de GIS-kolom' });
  const csv = 'Code;Bouwdeel;Gebrek;Ernst\nG1;Gazon;Kale plekken;serieus\nG2;Gazon;Verzakking;Ernstig\nH1;Heesters;Dode takken;gering\n;;Zwerfafval;gering\n';
  await P.setInputFiles('#nen-gl-import', { name: 'gebrekenlijst.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await wachtTot(async () => (await P.$$eval('#nen-gl tbody tr', (x) => x.length)) === 4, { wat: 'gebrekenlijst ingelezen' });
  assert.match(await P.textContent('#nen-gl'), /Ernstig/);
  if (FOTO) await P.screenshot({ path: `${FOTO}/nen-gebrekenlijst.png`, fullPage: true });
  await P.click('#typeform button[type=submit]');
  await wachtTot(async () => (await lokaal(P, 'projecten')).find((p) => p.id === project.id)?.inspectietypen?.find((x) => x.naam === CALAMITEIT)?.nen?.gebrekenlijst?.length === 4, { wat: 'type opgeslagen' });
  const opgeslagen = (await lokaal(P, 'projecten')).find((p) => p.id === project.id).inspectietypen.find((x) => x.naam === CALAMITEIT);
  assert.equal(opgeslagen.nen.bouwdeelBron, 'gis');
  assert.equal(opgeslagen.nen.bouwdeelKolom, 'BEHEERTYPE');

  // --- Inspectie: bouwdeel van het object staat klaar, gebreken volgen het bouwdeel en de ernst ligt vast ---
  const vak = (await lokaal(P, 'objecten')).find((o) => o.projectId === project.id && o.code === 'GV-002'); // Heesters
  await P.goto(`${server.url}/#/inspecties/nieuw?calamiteit=1&object=${vak.id}`);
  await P.waitForSelector('#gebrek-toevoegen');
  await P.click('#gebrek-toevoegen');
  const bd = '[data-g="0"][data-veld=bouwdeel]';
  const gb = '[data-g="0"][data-veld=gebrek]';
  await P.waitForSelector(bd);
  assert.equal(await P.$eval(bd, (s) => s.value), 'Heesters', 'bouwdeel = waarde uit de GIS-kolom van het object');
  const bouwdelen = await P.$$eval(`${bd} option`, (x) => x.map((o) => o.value).filter(Boolean));
  assert.deepEqual(bouwdelen, ['Heesters', 'Bloemrijk gras', 'Gazon'], 'eigen waarde eerst, dan de andere waarden uit de kolom');
  const gebreken = async () => P.$$eval(`${gb} option`, (x) => x.map((o) => o.value).filter(Boolean));
  assert.deepEqual(await gebreken(), ['Dode takken', 'Zwerfafval']);
  await P.selectOption(bd, 'Gazon');
  await wachtTot(async () => (await gebreken()).join() === 'Kale plekken,Verzakking,Zwerfafval', { wat: 'gebreken van Gazon' });
  assert.match(await P.$eval(`${gb} option[value=Verzakking]`, (o) => o.textContent), /G2 · Verzakking \(ernstig\)/);
  await P.selectOption(gb, 'Verzakking');
  assert.equal(await P.$eval('[data-g="0"][data-veld=ernst]', (s) => s.value), 'ernstig', 'ernst uit de gebrekenlijst');
  assert.match(await P.textContent('[data-ernst-bron="0"]'), /gebrekenlijst/);
  await P.selectOption(gb, 'Zwerfafval');
  assert.equal(await P.$eval('[data-g="0"][data-veld=ernst]', (s) => s.value), 'gering');
  await P.selectOption(gb, 'Kale plekken');
  if (FOTO) await P.screenshot({ path: `${FOTO}/nen-gebrek.png`, fullPage: true });
  await P.click('button[type=submit][data-status=concept]');
  await wachtTot(async () => (await lokaal(P, 'inspecties')).some((i) => i.objectId === vak.id && i.gebreken?.[0]?.gebrek === 'Kale plekken'), { wat: 'inspectie opgeslagen' });
  const insp = (await lokaal(P, 'inspecties')).find((i) => i.objectId === vak.id && i.gebreken?.[0]?.gebrek === 'Kale plekken');
  assert.equal(insp.gebreken[0].bouwdeel, 'Gazon');
  assert.equal(insp.gebreken[0].ernst, 'serieus');
  assert.equal(insp.type.nen.bouwdeelKolom, 'BEHEERTYPE', 'instellingen bewaard bij de inspectie');
  assert.deepEqual(fouten, []);
});
