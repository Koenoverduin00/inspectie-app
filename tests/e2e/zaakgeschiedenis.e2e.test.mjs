// Geschiedenis van een storing of gebrek: eerdere bezoeken (ook "geweest, niet hersteld" met de reden) en aantekeningen
// zijn zichtbaar in het oplosformulier, op de telefoon en op de pc; aantekeningen zijn overal toe te voegen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, wachtTot } from './hulp.mjs';

const FOTO = process.env.SCHERMAFBEELDINGEN;

test('Storingen: geschiedenis en aantekeningen', { timeout: 240_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server, { opties: { viewport: { width: 1300, height: 900 } } });
  const { project, pakket } = await projectMetVoorbeelddata(P, 'Geschiedenis');
  const objectId = pakket.objecten[0];
  await P.evaluate(async ({ projectId, objectId: oid }) => {
    const db = await import('/js/db.js');
    const nu = new Date().toISOString();
    await db.bewaar('meldingen', { id: 'mg1', projectId, objectId: oid, type: 'Storing', melding: 'Slagboom blijft dicht', bron: 'kantoor', door: 'Kantoor',
      gemeldOp: '2026-12-01T08:00', nummer: 'TEST-S-007', aangemaakt: nu, gewijzigd: nu });
    // Eerder bezoek: geweest, niets kunnen doen (geen toegang).
    await db.bewaar('werkzaamheden', { id: 'wg1', projectId, objectId: oid, datum: '2026-12-01', uitvoerder: 'Jan Eerder', omschrijving: 'Kast zat op slot',
      status: 'vervolg', vervolg: 'Sleutel regelen', soort: 'Storingen en gebreken',
      storing: { meldingId: 'mg1', zaakId: 'mg1', type: 'Storing', resultaat: 'niet', reden: 'toegang', opgelostOp: '2026-12-01T10:00' }, aangemaakt: nu, gewijzigd: nu });
  }, { projectId: project.id, objectId });
  const aantekeningen = () => P.evaluate(async () => ((await (await import('/js/db.js')).haal('meldingen', 'mg1'))?.aantekeningen ?? []).map((a) => a.tekst));

  // Telefoon: register toont het laatste bezoek met de reden; de geschiedenis opent in een venster.
  await P.setViewportSize({ width: 390, height: 844 });
  await P.goto(`${server.url}/#/m/storingen`);
  await P.reload();
  await P.waitForSelector('.mregkaart');
  assert.match(await P.textContent('.mreglaatst'), /Geweest, niet hersteld – Geen toegang/);
  if (FOTO) await P.screenshot({ path: `${FOTO}/mobiel-register-laatst.png` });
  await P.click('.mreggesch');
  await P.waitForSelector('dialog.geschdialoog[open] .zaaktijdlijn');
  assert.equal(await P.locator('dialog.geschdialoog .zaaktijdlijn li').count(), 2, 'gemeld + bezoek');
  assert.match(await P.textContent('dialog.geschdialoog'), /Kast zat op slot[\s\S]*Vervolg: Sleutel regelen/);
  await P.fill('dialog.geschdialoog [data-aantekening-tekst]', 'Klant gebeld: sleutel ligt bij de portier');
  await P.click('dialog.geschdialoog [data-aantekening-bewaar]');
  await wachtTot(async () => (await aantekeningen()).length === 1, { wat: 'aantekening op de melding' });
  await P.waitForSelector('dialog.geschdialoog .tl-aantekening');
  if (FOTO) await P.screenshot({ path: `${FOTO}/mobiel-geschiedenis.png` });
  await P.click('dialog.geschdialoog [data-sluit]');
  await wachtTot(async () => /Aantekening/.test(await P.textContent('.mreglaatst')), { wat: 'laatste is de aantekening' });

  // Oplosformulier: geschiedenis open bovenaan, reden alleen bij niet hersteld, aantekening toevoegen zonder op te slaan.
  await P.goto(`${server.url}/#/m/storing?zaak=mg1&object=${encodeURIComponent(objectId)}`);
  await P.waitForSelector('details.zaakgeschblok[open] .zaaktijdlijn');
  assert.equal(await P.locator('.zaakgeschblok .zaaktijdlijn li').count(), 3);
  assert.match(await P.textContent('.zaakgeschblok'), /Geen toegang[\s\S]*sleutel ligt bij de portier/);
  assert.equal(await P.isVisible('#reden-veld'), false, 'reden pas bij niet hersteld');
  await P.locator('label:has(input[name=resultaat][value=niet])').click();
  assert.equal(await P.isVisible('#reden-veld'), true);
  assert.equal(await P.locator('#f-reden option').count(), 7);
  await P.fill('.zaakgeschblok [data-aantekening-tekst]', 'Onderdeel besteld');
  await P.click('.zaakgeschblok [data-aantekening-bewaar]');
  await wachtTot(async () => (await aantekeningen()).length === 2, { wat: 'tweede aantekening' });
  assert.equal(await P.locator('.zaakgeschblok .zaaktijdlijn li').count(), 4);
  if (FOTO) await P.screenshot({ path: `${FOTO}/mobiel-oplossen-geschiedenis.png`, fullPage: true });

  // Pc-register: knop Geschiedenis met het aantal, venster met alles.
  await P.setViewportSize({ width: 1300, height: 900 });
  await P.goto(`${server.url}/#/storingen`);
  await P.reload();
  if (await P.locator('input[name=regw][value=lijst]').count()) await P.check('input[name=regw][value=lijst]');
  await P.waitForSelector('[data-gesch="mg1"]');
  assert.match(await P.textContent('[data-gesch="mg1"]'), /Geschiedenis\s*3/);
  await P.click('[data-gesch="mg1"]');
  await P.waitForSelector('dialog.geschdialoog[open]');
  assert.match(await P.textContent('dialog.geschdialoog'), /TEST-S-007[\s\S]*Geen toegang[\s\S]*Onderdeel besteld/);
  if (FOTO) await P.screenshot({ path: `${FOTO}/pc-geschiedenis.png` });
  assert.deepEqual(fouten, []);
});
