// Nieuw project in stappen: controle per stap, projectleden per regel met organisatie en rol, controleren en aanmaken;
// daarna bewerken (vrij springen tussen stappen). Ook: geen tekst buiten knoppen en geen zijwaarts scrollen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, devices, toestel, lokaal, wachtTot } from './hulp.mjs';

const S = '#pw-form button[type=submit]';
/** Elementen waarvan de tekst buiten het vak valt, en of de pagina zijwaarts scrolt. */
const overloop = (pagina) => pagina.evaluate(() => ({
  breed: document.documentElement.scrollWidth > innerWidth + 1,
  buiten: [...document.querySelectorAll('#app button, #app .knop, #app .fn-voorkeuze span, #app label.vink span')]
    .filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 40)),
}));

test('Nieuw project in stappen, met team en rollen', { timeout: 150_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const a = await toestel(browser, server);
  const P = a.pagina;
  await P.goto(`${server.url}/#/projecten/nieuw`);
  await P.waitForSelector('#f-naam');
  assert.equal(await P.$$eval('.pw-stappen button', (x) => x.length), 5);
  assert.equal(await P.$$eval('.pw-stappen button:disabled', (x) => x.length), 4, 'verdere stappen nog dicht');

  // Stap 1: verplicht
  await P.click(S);
  assert.equal(await P.textContent('#pw-form h2'), '1. Algemeen', 'zonder naam niet verder');
  await P.fill('#f-naam', 'Onderhoud Park Noord 2027');
  await P.click(S);
  assert.equal(await P.textContent('#pw-form h2'), '1. Algemeen', 'zonder projectnummer niet verder');
  await P.fill('#f-projectnummer', 'P-2027-014');
  await P.fill('#f-einddatum', '2020-01-01');
  await P.fill('#f-opdrachtgever', 'Gemeente Proefstad');
  await P.click(S);
  assert.equal(await P.textContent('#pw-form h2'), '1. Algemeen', 'einddatum in het verleden houdt tegen');
  assert.equal(await P.isVisible('#uitleg-einddatum'), false);
  await P.click('[data-uitleg="uitleg-einddatum"]');
  assert.match(await P.textContent('#uitleg-einddatum'), /gearchiveerd/);
  await P.fill('#f-einddatum', '2028-12-31');
  await P.click(S);

  // Stap 2: functies
  await P.waitForSelector('#f-functies');
  assert.match(await P.textContent('.pw-intro'), /Welke vorm van het programma/);
  await P.click('label:has(input[name=fn-voorkeuze][value=beheer])');
  await P.click(S);

  // Stap 3: team per regel
  await P.waitForSelector('#pw-lid-bij');
  const bij = async (naam, email, org, rol) => {
    await P.click('#pw-lid-bij');
    const rij = () => P.locator('.pw-lid[data-lid]').last();
    await rij().locator('[name=lid-naam]').fill(naam);
    await rij().locator('[name=lid-email]').fill(email);
    if (org) await rij().locator('[name=lid-org]').selectOption(org);
    if (rol) await rij().locator('[name=lid-rol]').selectOption(rol);
  };
  await bij('Piet Veld', 'piet@aannemer.nl', null, 'uitvoerder');
  await bij('Ingrid Schouw', 'ingrid@aannemer', 'onderaannemer', 'inspecteur');
  await bij('Olga Gemeente', 'olga@gemeente.nl', 'opdrachtgever');
  assert.match(await P.textContent('.pw-lid[data-lid="2"]'), /Kijkt mee via het dashboard/, 'opdrachtgever zonder rolkeuze');
  await P.click(S);
  assert.equal(await P.textContent('#pw-form h2'), '3. Team en rollen', 'ongeldig e-mailadres houdt tegen');
  await P.locator('.pw-lid[data-lid="1"] [name=lid-email]').fill('ingrid@aannemer.nl');
  await bij('Dubbel', 'piet@aannemer.nl');
  await P.click(S);
  assert.equal(await P.textContent('#pw-form h2'), '3. Team en rollen', 'dubbel e-mailadres houdt tegen');
  await P.click('[data-lid-weg="3"]');
  assert.equal(await P.$$eval('.pw-lid[data-lid]', (x) => x.length), 3);
  // Terug naar stap 1 en weer vooruit: alles blijft staan
  await P.click('.pw-stappen [data-naar="0"]');
  assert.equal(await P.inputValue('#f-naam'), 'Onderhoud Park Noord 2027');
  await P.click('.pw-stappen [data-naar="2"]');
  assert.equal(await P.$$eval('.pw-lid[data-lid]', (x) => x.length), 3, 'teamregels bewaard bij heen en weer');
  await P.click(S);

  // Stap 4: werkwijze (keuzekaarten)
  await P.waitForSelector('#pw-form h2:has-text("Werkwijze")');
  assert.ok(await P.$('input[name=planningswijze][value=afroep]'), 'afroep te kiezen (functie aan)');
  assert.match(await P.textContent('#pw-planuitleg'), /Vooraf gepland/);
  await P.click('label:has(input[name=planningswijze][value=afroep])');
  assert.match(await P.textContent('#pw-planuitleg'), /Op afroep.*melding/s, 'uitleg wisselt mee');
  assert.equal(await P.$$eval('.pw-werktdoor li', (x) => x.length), 8, 'kosten en uren: waar het doorwerkt');
  assert.match(await P.textContent('#pw-form'), /Niet aangevinkt:/);
  await P.click('label:has(input[name=vgIngediend][value=wacht])');
  await P.click('label:has(input[name=urenTonen])');
  await P.click(S);

  // Stap 5: controleren en aanmaken
  await P.waitForSelector('.pw-samen');
  const samen = (await P.textContent('#pw-form')).replace(/\s+/g, ' ');
  for (const w of ['Onderhoud Park Noord 2027', 'P-2027-014', '31 dec 2028', 'Onderaannemer', 'Gemeente Proefstad', 'Planning', 'Piet Veld', 'Uitvoerder', 'Inspecteur', 'Opdrachtgever', 'telt na goedkeuring', 'geen uren']) assert.ok(samen.includes(w), `samenvatting noemt ${w}`);
  await P.click(S);
  await P.waitForSelector('.stappenlijst');
  assert.match(await P.textContent('.stappenlijst li:first-child'), /Compleet/, 'stap 1 van het stappenplan meteen groen');
  assert.ok(await P.$('.stappenlijst li:first-child.klaar'), 'stap 1 klaar');
  assert.equal(await P.$('#demo'), null, 'geen voorbeelddata in het stappenplan');
  assert.ok(!(await P.textContent('.stappenlijst')).includes("Foto's en instellingen"), 'fotostap weg');
  await P.click('.stappenlijst a[href*="stap=gis"]');
  await P.waitForSelector('.stapdetail');
  assert.match(await P.textContent('.stapdetail'), /directe koppeling is met het contract of de werkomschrijving/);
  await P.click('.stappenlijst a[href*="stap=pakketten"]');
  await P.waitForFunction(() => /Wat is een ronde/.test(document.querySelector('.stapdetail')?.textContent ?? ''));
  const pr = await wachtTot(async () => (await lokaal(P, 'projecten')).find((x) => x.naam === 'Onderhoud Park Noord 2027'), { wat: 'project opgeslagen' });
  assert.deepEqual(pr.leden, ['piet@aannemer.nl', 'ingrid@aannemer.nl', 'olga@gemeente.nl']);
  assert.equal(pr.opdrachtgever, 'Gemeente Proefstad');
  assert.equal(pr.projectnummer, 'P-2027-014'); assert.equal(pr.einddatum, '2028-12-31');
  assert.equal(pr.ledenInfo['ingrid@aannemer.nl'].rol, 'onderaannemer');
  assert.equal(pr.ledenInfo['olga@gemeente.nl'].rol, 'opdrachtgever');
  assert.equal(pr.ledenInfo['piet@aannemer.nl'].rechten.werk, true);
  assert.equal(pr.ledenInfo['piet@aannemer.nl'].rechten.inspectie, false);
  assert.equal(pr.ledenInfo['ingrid@aannemer.nl'].rechten.inspectie, true);
  assert.equal(pr.ledenInfo['ingrid@aannemer.nl'].naam, 'Ingrid Schouw');
  assert.equal(pr.functies.planning, true); assert.equal(pr.functies.bvc, false);
  assert.equal(pr.voortgangRegel.ingediend, 'wacht'); assert.equal(pr.urenTonen, false);

  // Bewerken: vrij springen, rol wijzigen, opslaan
  await P.goto(`${server.url}/#/projecten/${pr.id}/bewerken`);
  await P.waitForSelector('#f-naam');
  assert.equal(await P.$$eval('.pw-stappen button:disabled', (x) => x.length), 0, 'bij bewerken alle stappen open');
  await P.click('.pw-stappen [data-naar="2"]');
  await P.locator('.pw-lid[data-lid="0"] [name=lid-rol]').selectOption('werkvoorbereider');
  await P.click('[data-opslaan]');
  await wachtTot(async () => (await lokaal(P, 'projecten')).find((x) => x.id === pr.id)?.ledenInfo['piet@aannemer.nl'].rechten.goedkeuren === true, { wat: 'rol gewijzigd' });

  // Einddatum voorbij → in het archief
  await P.goto(`${server.url}/#/projecten/${pr.id}/bewerken`);
  await P.waitForSelector('#f-einddatum');
  await P.fill('#f-einddatum', '2025-01-31');
  await P.click('[data-opslaan]');
  await P.waitForSelector('.projectarchief');
  assert.match(await P.textContent('.projectarchief'), /Onderhoud Park Noord 2027.*Gearchiveerd 31 jan 2025/s, 'gearchiveerd project apart');

  // Tweede project: collega zoeken in andere projecten, bekende gegevens worden overgenomen
  await P.goto(`${server.url}/#/projecten/nieuw`);
  await P.waitForSelector('#f-naam');
  await P.fill('#f-naam', 'Tweede project'); await P.fill('#f-projectnummer', 'P-2'); await P.fill('#f-einddatum', '2029-06-30'); await P.fill('#f-opdrachtgever', 'X');
  await P.click(S); await P.waitForSelector('#f-functies'); await P.click(S);
  await P.waitForSelector('#pw-zoek');
  await P.fill('#pw-zoek', 'ingr');
  await P.waitForSelector('[data-voeg="ingrid@aannemer.nl"]');
  assert.match(await P.textContent('#pw-zoekresultaat'), /Onderaannemer.*Inspecteur.*Onderhoud Park Noord 2027/s);
  await P.fill('#pw-zoek', 'olga');
  assert.equal(await P.$('[data-voeg="olga@gemeente.nl"]'), null, 'opdrachtgevers niet bij het zoeken naar uitvoerders');
  await P.fill('#pw-zoek', 'ingr');
  await P.click('[data-voeg="ingrid@aannemer.nl"]');
  const rij = P.locator('.pw-lid[data-lid]').first();
  assert.equal(await rij.locator('[name=lid-naam]').inputValue(), 'Ingrid Schouw');
  assert.equal(await rij.locator('[name=lid-org]').inputValue(), 'onderaannemer');
  assert.equal(await rij.locator('[name=lid-rol]').inputValue(), 'inspecteur');
  assert.deepEqual(a.fouten, []);
});

test('Stappen passen op pc, tablet en telefoon (geen tekst buiten knoppen)', { timeout: 150_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  for (const [naam, opties] of [['pc', {}], ['tablet', devices['iPad Mini']], ['telefoon', devices['Pixel 7']]]) {
    const a = await toestel(browser, server, { opties });
    const P = a.pagina;
    await P.goto(`${server.url}/#/projecten/nieuw`);
    await P.waitForSelector('#f-naam');
    await P.fill('#f-naam', 'Een project met een behoorlijk lange naam voor de proef');
    await P.fill('#f-projectnummer', 'P-2027-LANG-001'); await P.fill('#f-einddatum', '2030-01-31');
    await P.fill('#f-opdrachtgever', 'Hoogheemraadschap van de Lange Namen');
    for (let i = 0; i < 5; i += 1) {
      if (i === 2) { await P.click('#pw-lid-bij'); await P.locator('.pw-lid[data-lid] [name=lid-email]').last().fill('a@b.nl'); }
      const o = await overloop(P);
      assert.equal(o.breed, false, `${naam}, stap ${i + 1}: geen zijwaarts scrollen`);
      assert.deepEqual(o.buiten, [], `${naam}, stap ${i + 1}: geen tekst buiten knoppen`);
      if (i === 2 && naam === 'telefoon') await P.screenshot({ path: `${process.env.SCHERMAFBEELDINGEN ?? '/tmp'}/project-team-telefoon.png`, fullPage: true }).catch(() => {});
      if (i < 4) await P.click(S);
    }
    assert.deepEqual(a.fouten, []);
    await a.context.close();
  }
});
