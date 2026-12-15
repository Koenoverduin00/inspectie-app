// Nummering van het storingen- en gebrekenregister zelf instellen: eigen opbouw (bijv. TEB-FF-xxx), beginnummer, en
// bestaande nummers blijven staan. De instelling gaat mee naar de server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import { chromium, toestel, projectMetVoorbeelddata, lokaal, wachtTot, wachtOpSync, synchroniseerNu } from './hulp.mjs';

test('Registernummer: eigen opbouw instellen, beginnummer, oude nummers blijven', { timeout: 180_000 }, async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const { pagina: P, fouten } = await toestel(browser, server, { opties: { viewport: { width: 1300, height: 900 } } });
  const { project } = await projectMetVoorbeelddata(P, 'Onderhoud Park Zuid');
  const punt = (await lokaal(P, 'objecten')).find((o) => o.projectId === project.id);
  await P.evaluate((punt) => new Promise((ok, mis) => {
    const q = indexedDB.open('inspectie-app');
    q.onsuccess = () => {
      const tx = q.result.transaction('objecten', 'readwrite');
      tx.objectStore('objecten').put({ ...punt, geometrie: { type: 'Point', coordinates: [5.2, 52.2] } });
      tx.oncomplete = ok; tx.onerror = () => mis(tx.error);
    };
  }), punt);
  await P.reload();

  const klaarzetten = async (tekst) => {
    await P.goto(`${server.url}/#/storingen/nieuw?object=${encodeURIComponent(punt.id)}`);
    await P.waitForSelector('#f-locatieveld .mlocpunt');
    await P.fill('#f-melding', tekst);
    await P.click('#form button[type=submit]');
    await P.waitForFunction(() => location.hash === '#/storingen');
    await wachtTot(async () => (await lokaal(P, 'meldingen')).some((m) => m.melding === tekst && m.nummer), { wat: `nummer voor ${tekst}` });
    return (await lokaal(P, 'meldingen')).find((m) => m.melding === tekst).nummer;
  };

  // Standaard: afkorting-soort+jaar-volgnummer.
  const jj = new Date().toISOString().slice(2, 4);
  const eerste = await klaarzetten('Eerste melding');
  assert.equal(eerste, `OPZ-S${jj}-0001`);

  // Eigen opbouw zoals bij het bedrijf: TEB-FF-xxx, verder tellen vanaf 154.
  await P.waitForSelector('#s-afk');
  assert.match(await P.textContent('.regnummering'), new RegExp(`OPZ-S${jj}-0001 \\(OPZ = project`), 'uitleg van de opbouw');
  await P.click('#s-afk');
  await P.waitForSelector('dialog.regnummerdialoog');
  assert.match(await P.textContent('.rn-voorbeeld'), new RegExp(`OPZ-S${jj}-0002`), 'voorbeeld telt door na het bestaande nummer');
  await P.fill('#rn-formaat', 'TEB-FF-');
  await P.waitForSelector('.rn-voorbeeld .rn-fout:has-text("precies één keer")');
  assert.equal(await P.isDisabled('#rn-persoort'), true, 'per soort kan alleen met {S}');
  await P.fill('#rn-formaat', 'TEB-FF-xxx');
  await P.fill('#rn-begin', '154');
  await P.waitForSelector('.rn-voorbeeld:has-text("TEB-FF-154")');
  await P.waitForSelector('.rn-voorbeeld:has-text("TEB-FF-155")');
  await P.click('dialog.regnummerdialoog button[type=submit]');
  await P.waitForSelector('dialog.regnummerdialoog', { state: 'detached' });
  const pr = (await lokaal(P, 'projecten')).find((x) => x.id === project.id);
  assert.deepEqual(pr.registerNummering, { formaat: 'TEB-FF-{NNN}', begin: 154, perSoort: false });
  await P.waitForSelector('.regnummering:has-text("TEB-FF-154")');

  assert.equal(await klaarzetten('Tweede melding'), 'TEB-FF-154');
  assert.equal(await klaarzetten('Derde melding'), 'TEB-FF-155');
  assert.equal((await lokaal(P, 'meldingen')).find((m) => m.melding === 'Eerste melding').nummer, eerste, 'oud nummer blijft');
  await P.waitForSelector(`#s-lijstblok:has-text("TEB-FF-155")`);

  // Afkorting met een streepje: {AFK} = TEB-FF telt door op de nummers hierboven.
  await P.click('#s-afk');
  await P.fill('#rn-afk', 'teb-ff');
  await P.fill('#rn-formaat', '{AFK}-xxx');
  await P.waitForSelector('.rn-voorbeeld:has-text("TEB-FF-156")');
  await P.click('dialog.regnummerdialoog button[type=submit]');
  await P.waitForSelector('dialog.regnummerdialoog', { state: 'detached' });
  assert.equal((await lokaal(P, 'projecten')).find((x) => x.id === project.id).registerAfkorting, 'TEB-FF');
  assert.equal(await klaarzetten('Melding met streepje'), 'TEB-FF-156');
  await P.click('#s-afk');
  await P.fill('#rn-afk', 'TEB');

  // Met de onderdeelknoppen: jaar en soort erbij, per soort tellen.
  await P.fill('#rn-formaat', 'TEB-');
  await P.click('.rn-delen [data-deel="{S}"]');
  await P.click('.rn-delen [data-deel="{JJJJ}"]');
  await P.press('#rn-formaat', 'End');
  await P.type('#rn-formaat', '-xxxx');
  await P.fill('#rn-begin', '1');
  await P.check('#rn-persoort');
  await P.waitForSelector(`.rn-voorbeeld:has-text("TEB-S20${jj}-0001")`);
  await P.click('dialog.regnummerdialoog button[type=submit]');
  await P.waitForSelector('dialog.regnummerdialoog', { state: 'detached' });
  assert.equal(await klaarzetten('Vierde melding'), `TEB-S20${jj}-0001`);

  // Naar de server.
  await synchroniseerNu(P);
  await wachtOpSync(P);
  const opServer = server.rij('projecten', project.id);
  const gegevens = opServer?.data ?? opServer;
  assert.deepEqual(gegevens.registerNummering, { formaat: 'TEB-{S}{JJJJ}-{NNNN}', begin: 1, perSoort: true });
  assert.deepEqual(fouten, []);
});
