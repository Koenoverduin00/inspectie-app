// Uitvaltesten: wat doet de app als het netwerk, de server of een andere dienst het laat afweten?
// Draaien: node --test --test-concurrency=1 tests/e2e/
// Elke test start een eigen testserver (nagebootste Supabase) en een schone browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestserver } from './testserver.mjs';
import {
  chromium, toestel, projectMetVoorbeelddata, registreerWerk, wachtOpSync, wachtTot, syncStatus, lokaal, synchroniseerNu,
} from './hulp.mjs';

/** Zet een schone omgeving op: server, browser, ingelogd toestel met een project vol voorbeelddata. */
async function omgeving(t) {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const a = await toestel(browser, server);
  const { project, pakket } = await projectMetVoorbeelddata(a.pagina);
  return { server, browser, a, project, pakket };
}
const geenFouten = (toestelLijst) => assert.deepEqual(toestelLijst.flatMap((x) => x.fouten), [], 'geen fouten in de app');

test('1. Geen internet: gewoon doorwerken, later automatisch versturen', async (t) => {
  const { server, a, pakket } = await omgeving(t);
  await a.context.setOffline(true);
  await wachtTot(async () => (await syncStatus(a.pagina)).fase === 'offline', { wat: 'status offline' });
  const w = await registreerWerk(a.pagina, { pakket, objectId: pakket.objecten[0], omschrijving: 'Offline gemaaid' });
  const st = await syncStatus(a.pagina);
  assert.ok(st.wachtend >= 1, `wachtend getoond (${st.tekst})`);
  assert.equal(server.rij('werkzaamheden', w.id), null, 'nog niet op de server');
  await a.context.setOffline(false);
  await wachtOpSync(a.pagina);
  assert.equal(server.rij('werkzaamheden', w.id)?.data.omschrijving, 'Offline gemaaid', 'na herstel op de server');
  geenFouten([a]);
});

test('2. Offline en de app opnieuw starten: app start op en wachtend werk blijft bewaard', async (t) => {
  // Met service worker (zoals bij een echte installatie): de app zelf komt dan uit de offline-cache.
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const a = await toestel(browser, server, { opties: { serviceWorkers: 'allow' } });
  const { pakket } = await projectMetVoorbeelddata(a.pagina);
  await a.pagina.evaluate(() => navigator.serviceWorker.ready);
  await wachtTot(() => a.pagina.evaluate(async () => {
    const k = await caches.keys(); if (!k.length) return false;
    return (await (await caches.open(k[0])).keys()).length > 20;
  }), { tijd: 30_000, wat: 'app staat in de offline-cache' });
  await a.context.setOffline(true);
  const w = await registreerWerk(a.pagina, { pakket, objectId: pakket.objecten[0], omschrijving: 'Voor herstart' });
  // App helemaal sluiten en zonder internet opnieuw openen.
  await a.pagina.close();
  a.pagina = await a.context.newPage();
  a.pagina.on('pageerror', (e) => a.fouten.push(e.message));
  await a.pagina.goto(`${server.url}/#/`);
  await a.pagina.waitForSelector('#syncstatus');
  await a.pagina.waitForSelector('#app h1, #app .mgroet, #app .dashblok', { timeout: 15_000 });
  assert.ok((await lokaal(a.pagina, 'werkzaamheden')).some((x) => x.id === w.id), 'registratie na herstart nog op het toestel');
  await wachtTot(async () => (await syncStatus(a.pagina)).wachtend >= 1, { wat: 'nog wachtend na herstart' });
  await a.context.setOffline(false);
  await wachtOpSync(a.pagina);
  assert.ok(server.rij('werkzaamheden', w.id), 'na herstel op de server');
  geenFouten([a]);
});

test('3. Server overbelast (foutmeldingen): niets kwijt, nette melding, daarna alsnog versturen', async (t) => {
  const { server, a, pakket } = await omgeving(t);
  server.storing.fout = 'POST /rest/v1/werkzaamheden';
  const w = await registreerWerk(a.pagina, { pakket, objectId: pakket.objecten[0], omschrijving: 'Tijdens overbelasting' });
  await wachtTot(async () => (await syncStatus(a.pagina)).fase === 'fout', { wat: 'status fout' });
  const st = await syncStatus(a.pagina);
  assert.ok(st.wachtend >= 1, 'blijft wachtend');
  await synchroniseerNu(a.pagina); // nog steeds storing: melding met uitleg
  await wachtTot(async () => /overbelast|traag/i.test(await a.pagina.textContent('#st-fout').catch(() => '')), { wat: 'uitleg bij de fout' });
  const pogingen = server.telling.fout;
  // Geen bestorming van de server: in 5 seconden komen er niet steeds nieuwe pogingen bij.
  await new Promise((r) => setTimeout(r, 5000));
  assert.ok(server.telling.fout - pogingen <= 1, `app wacht tussen pogingen (${server.telling.fout - pogingen} extra pogingen in 5 s)`);
  server.herstel();
  await a.pagina.click('#nu');
  await wachtOpSync(a.pagina);
  assert.equal(server.rij('werkzaamheden', w.id)?.data.omschrijving, 'Tijdens overbelasting');
  geenFouten([a]);
});

test('4. Server antwoordt niet: app blijft bruikbaar, na de wachttijd een melding, daarna versturen', { timeout: 120_000 }, async (t) => {
  const { server, a, pakket } = await omgeving(t);
  server.storing.hang = 'POST /rest/v1/werkzaamheden';
  const w = await registreerWerk(a.pagina, { pakket, objectId: pakket.objecten[0], omschrijving: 'Server hangt' });
  // Ondertussen gewoon verder werken.
  const t0 = Date.now();
  await a.pagina.goto(`${server.url}/#/objecten`);
  await a.pagina.waitForSelector('#app table, #app .objectlijst, #app tbody', { timeout: 10_000 });
  assert.ok(Date.now() - t0 < 5000, 'andere pagina opent snel terwijl de server hangt');
  await wachtTot(async () => (await syncStatus(a.pagina)).fase === 'fout', { tijd: 60_000, wat: 'melding na de wachttijd' });
  server.herstel();
  await synchroniseerNu(a.pagina);
  await wachtOpSync(a.pagina);
  assert.ok(server.rij('werkzaamheden', w.id), 'na herstel op de server');
  geenFouten([a]);
});

test('5. Antwoord van de server gaat verloren: opnieuw versturen maakt geen dubbele registratie', { timeout: 120_000 }, async (t) => {
  const { server, a, pakket } = await omgeving(t);
  const voor = server.rijen('werkzaamheden').length;
  server.storing.verwerkMaarHang = 'POST /rest/v1/werkzaamheden';
  const w = await registreerWerk(a.pagina, { pakket, objectId: pakket.objecten[0], omschrijving: 'Antwoord kwijt' });
  await wachtTot(async () => server.telling.verwerkMaarHang >= 1, { wat: 'server heeft opgeslagen' });
  await wachtTot(async () => (await syncStatus(a.pagina)).fase === 'fout', { tijd: 60_000, wat: 'app merkt dat het antwoord uitblijft' });
  server.herstel();
  await synchroniseerNu(a.pagina);
  await wachtOpSync(a.pagina);
  const metDezeTekst = server.rijen('werkzaamheden').filter((r) => r.data.omschrijving === 'Antwoord kwijt');
  assert.equal(metDezeTekst.length, 1, 'precies één keer op de server');
  assert.equal(server.rijen('werkzaamheden').length, voor + 1);
  assert.ok(server.log.filter((x) => x === 'POST /rest/v1/werkzaamheden').length >= 2, 'wel opnieuw verstuurd');
  assert.equal(metDezeTekst[0].id, w.id);
  geenFouten([a]);
});

test('6. Zeer trage verbinding: invoer blijft snel, alles komt precies één keer aan', { timeout: 180_000 }, async (t) => {
  const { server, a, pakket } = await omgeving(t);
  server.storing.vertraging = 2500;
  const ids = [];
  for (const [n, oid] of pakket.objecten.slice(0, 3).entries()) {
    const t0 = Date.now();
    ids.push((await registreerWerk(a.pagina, { pakket, objectId: oid, omschrijving: `Traag ${n + 1}` })).id);
    assert.ok(Date.now() - t0 < 8000, `opslaan ${n + 1} wacht niet op de server (${Date.now() - t0} ms)`);
  }
  await wachtOpSync(a.pagina, 120_000);
  for (const id of ids) assert.ok(server.rij('werkzaamheden', id), `${id} op de server`);
  assert.equal(server.rijen('werkzaamheden').filter((r) => /^Traag \d$/.test(r.data.omschrijving)).length, 3, 'geen dubbele');
  geenFouten([a]);
});

test('7. Foto-upload mislukt halverwege: foto komt er alsnog', async (t) => {
  const { server, a, pakket } = await omgeving(t);
  server.storing.fout = 'POST /storage/v1/object/fotos/';
  server.storing.foutAantal = 1;
  const basis = `${server.url}/`;
  await a.pagina.goto(`${basis}#/werkzaamheden/nieuw?${new URLSearchParams({ pakket: pakket.id, object: pakket.objecten[0], ronde: pakket.rondes?.[0]?.id ?? '' })}`);
  await a.pagina.waitForSelector('form [name=omschrijving]');
  await a.pagina.fill('form [name=omschrijving]', 'Met foto');
  // 1x1 JPEG
  const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
  await a.pagina.setInputFiles('.foto-input >> nth=0', { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: jpeg });
  await wachtTot(async () => (await a.pagina.$$('.fotoraster img, .fotos img, [data-foto] img')).length > 0, { wat: 'foto in het formulier' }).catch(() => {});
  await a.pagina.click('form button[type=submit]');
  const w = await wachtTot(async () => (await lokaal(a.pagina, 'werkzaamheden')).find((x) => x.omschrijving === 'Met foto'), { wat: 'opgeslagen' });
  assert.ok((w.fotoIds ?? []).length >= 1, 'foto hoort bij de registratie');
  await wachtTot(async () => server.telling.fout >= 1, { wat: 'eerste upload mislukt' });
  await synchroniseerNu(a.pagina);
  await wachtOpSync(a.pagina);
  assert.ok(server.fotos().some((k) => k.includes(w.fotoIds[0])), 'foto staat op de server');
  geenFouten([a]);
});

test('8. Kaartachtergrond (PDOK) onbereikbaar: objecten blijven zichtbaar en aan te klikken', async (t) => {
  const { server, a, pakket } = await omgeving(t);
  await a.context.route(/pdok\.nl|kadaster/i, (r) => r.abort());
  await a.pagina.goto(`${server.url}/#/werkpakketten/${pakket.id}`);
  await a.pagina.waitForSelector('#pakketkaart.leaflet-container');
  const n = await wachtTot(() => a.pagina.evaluate(() => {
    const m = document.querySelector('#pakketkaart').leafletKaart; let x = 0;
    m.eachLayer((l) => { if (l.feature) x += 1; }); return x;
  }), { wat: 'objecten op de kaart' });
  assert.ok(n >= 1, `${n} objecten getekend zonder achtergrond`);
  geenFouten([a]);
});

test('9. Inlogsleutel verlopen: automatisch vernieuwen, niets kwijt, ingelogd blijven', async (t) => {
  const { server, a, pakket } = await omgeving(t);
  server.storing.tokenVerlopen = true;
  const w = await registreerWerk(a.pagina, { pakket, objectId: pakket.objecten[0], omschrijving: 'Na verlopen sleutel' });
  await wachtOpSync(a.pagina);
  assert.ok(server.telling.verlopen >= 1, 'sleutel werd geweigerd');
  assert.ok(server.telling.vernieuwd >= 1, 'sleutel werd vernieuwd');
  assert.ok(server.rij('werkzaamheden', w.id), 'registratie op de server');
  assert.notEqual((await syncStatus(a.pagina)).fase, 'uitgelogd');
  geenFouten([a]);
});

test('10. Twee toestellen wijzigen offline dezelfde registratie: beide versies bewaard, kiezen en samenvoegen', { timeout: 180_000 }, async (t) => {
  const { server, browser, a, project, pakket } = await omgeving(t);
  const w = await registreerWerk(a.pagina, { pakket, objectId: pakket.objecten[0], omschrijving: 'Origineel' });
  await wachtOpSync(a.pagina);
  // Toestel B: zelfde account, project kiezen en ophalen.
  const b = await toestel(browser, server);
  await b.pagina.goto(`${server.url}/#/projecten`);
  await b.pagina.click(`text=${project.naam}`);
  await wachtTot(async () => (await lokaal(b.pagina, 'werkzaamheden')).some((x) => x.id === w.id), { tijd: 40_000, wat: 'B heeft de registratie' });
  await wachtOpSync(b.pagina); // eerste synchronisatie van B helemaal klaar (anders tekent die het formulier opnieuw)
  await a.context.setOffline(true); await b.context.setOffline(true);
  const wijzig = async (x, tekst) => {
    await x.pagina.goto(`${server.url}/#/werkzaamheden/${w.id}/bewerken`);
    await x.pagina.waitForSelector('form [name=omschrijving]');
    await x.pagina.fill('form [name=omschrijving]', tekst);
    await x.pagina.click('form button[type=submit]');
    await wachtTot(async () => (await lokaal(x.pagina, 'werkzaamheden')).find((y) => y.id === w.id)?.omschrijving === tekst, { wat: `${tekst} lokaal` });
  };
  await wijzig(a, 'Aanvulling van toestel A');
  await new Promise((r) => setTimeout(r, 1100));
  await wijzig(b, 'Aanvulling van toestel B');
  await a.context.setOffline(false); await wachtOpSync(a.pagina);
  await b.context.setOffline(false); await wachtOpSync(b.pagina);
  // Op de server: de versie van B, met die van A bewaard als conflict.
  const opServer = server.rij('werkzaamheden', w.id).data;
  t.diagnostic(`op de server: "${opServer.omschrijving}" + bewaarde versie "${opServer.conflict?.versies?.[0]?.data?.omschrijving}"`);
  assert.equal(opServer.omschrijving, 'Aanvulling van toestel B');
  assert.equal(opServer.conflict?.versies?.[0]?.data?.omschrijving, 'Aanvulling van toestel A', 'versie van A bewaard');
  // A haalt dat op en ziet ook de melding.
  await synchroniseerNu(a.pagina);
  await wachtTot(async () => (await lokaal(a.pagina, 'werkzaamheden')).find((y) => y.id === w.id)?.conflict, { tijd: 30_000, wat: 'A heeft het conflict' });
  for (const x of [a, b]) {
    await x.pagina.goto(`${server.url}/#/werkzaamheden`);
    await x.pagina.waitForSelector('.conflictbanner', { timeout: 10_000 });
  }
  // B lost het op: beide teksten houden.
  await b.pagina.click('.conflictbanner');
  await b.pagina.waitForSelector('.conflictveld');
  t.diagnostic(`verschillen: ${(await b.pagina.$$eval('.conflictveld legend', (x) => x.map((e) => e.textContent))).join(', ')}`);
  await b.pagina.click('.conflictveld:has(legend:text("Omschrijving")) label:has(input[value=beide])');
  await b.pagina.click('[data-los]');
  await b.pagina.waitForSelector('#conflicten .leeg, #conflicten :text("geen conflicten")');
  await wachtOpSync(b.pagina);
  const opgelost = server.rij('werkzaamheden', w.id).data;
  assert.equal(opgelost.omschrijving, 'Aanvulling van toestel B\n\nAanvulling van toestel A', 'beide teksten bewaard');
  assert.equal(opgelost.conflict, undefined, 'conflict opgelost op de server');
  // A krijgt de opgeloste versie en de melding verdwijnt.
  await synchroniseerNu(a.pagina);
  await wachtTot(async () => !(await lokaal(a.pagina, 'werkzaamheden')).find((y) => y.id === w.id)?.conflict, { tijd: 30_000, wat: 'A heeft de oplossing' });
  await a.pagina.goto(`${server.url}/#/werkzaamheden`);
  await a.pagina.waitForSelector('#app h1');
  assert.equal(await a.pagina.$('.conflictbanner'), null, 'melding weg op A');
  geenFouten([a, b]);
});

test('10b. Ophalen terwijl er nog een eigen wijziging wacht: niets weggooien', { timeout: 180_000 }, async (t) => {
  const { server, browser, a, project, pakket } = await omgeving(t);
  const w = await registreerWerk(a.pagina, { pakket, objectId: pakket.objecten[0], omschrijving: 'Origineel' });
  await wachtOpSync(a.pagina);
  const b = await toestel(browser, server);
  await b.pagina.goto(`${server.url}/#/projecten`);
  await b.pagina.click(`text=${project.naam}`);
  await wachtTot(async () => (await lokaal(b.pagina, 'werkzaamheden')).some((x) => x.id === w.id), { tijd: 40_000, wat: 'B heeft de registratie' });
  await wachtOpSync(b.pagina); // eerste synchronisatie van B helemaal klaar (anders tekent die het formulier opnieuw)
  // A wijzigt en verstuurt; B wijzigt terwijl het versturen voor B steeds mislukt (server weigert B's verzoek).
  await b.context.setOffline(true);
  await b.pagina.goto(`${server.url}/#/werkzaamheden/${w.id}/bewerken`);
  await b.pagina.waitForSelector('form [name=omschrijving]');
  await b.pagina.fill('form [name=omschrijving]', 'Eerder gewijzigd op B');
  await b.pagina.click('form button[type=submit]');
  await wachtTot(async () => (await lokaal(b.pagina, 'werkzaamheden')).find((y) => y.id === w.id)?.omschrijving === 'Eerder gewijzigd op B', { wat: 'B lokaal' });
  await new Promise((r) => setTimeout(r, 1100));
  await a.pagina.goto(`${server.url}/#/werkzaamheden/${w.id}/bewerken`);
  await a.pagina.waitForSelector('form [name=omschrijving]');
  await a.pagina.fill('form [name=omschrijving]', 'Later gewijzigd op A');
  await a.pagina.click('form button[type=submit]');
  await wachtTot(() => server.rij('werkzaamheden', w.id)?.data.omschrijving === 'Later gewijzigd op A', { wat: 'A op de server' });
  await b.context.setOffline(false);
  await wachtOpSync(b.pagina);
  const r = server.rij('werkzaamheden', w.id).data;
  const alles = JSON.stringify(r);
  assert.ok(alles.includes('Eerder gewijzigd op B') && alles.includes('Later gewijzigd op A'), 'beide versies bewaard');
  assert.ok(r.conflict?.versies?.length, 'als conflict gemarkeerd');
  geenFouten([a, b]);
});

test('10c. Eén toestel slaat twee keer snel op terwijl het versturen loopt: geen onterecht conflict', { timeout: 180_000 }, async (t) => {
  const { server, a, pakket } = await omgeving(t);
  const w = await registreerWerk(a.pagina, { pakket, objectId: pakket.objecten[0], omschrijving: 'Eerste' });
  await wachtOpSync(a.pagina);
  server.storing.vertraging = 2500;
  const bewerk = async (tekst) => {
    await a.pagina.goto(`${server.url}/#/werkzaamheden/${w.id}/bewerken`);
    await a.pagina.waitForSelector('form [name=omschrijving]');
    await a.pagina.fill('form [name=omschrijving]', tekst);
    await a.pagina.click('form button[type=submit]');
    await wachtTot(async () => (await lokaal(a.pagina, 'werkzaamheden')).find((y) => y.id === w.id)?.omschrijving === tekst, { wat: tekst });
  };
  await bewerk('Tweede');
  await wachtTot(async () => (await syncStatus(a.pagina)).fase === 'bezig', { wat: 'versturen loopt' });
  await bewerk('Derde');
  await wachtOpSync(a.pagina, 120_000);
  server.herstel();
  await synchroniseerNu(a.pagina);
  await wachtOpSync(a.pagina);
  const r = server.rij('werkzaamheden', w.id).data;
  assert.equal(r.omschrijving, 'Derde');
  assert.equal(r.conflict, undefined, 'geen conflict op de server');
  assert.equal((await lokaal(a.pagina, 'werkzaamheden')).find((y) => y.id === w.id).conflict, undefined, 'geen conflict lokaal');
  geenFouten([a]);
});

test('11. Eerste keer inloggen met een groot project: projectkeuze direct, geen misleidende melding', { timeout: 180_000 }, async (t) => {
  const { randomUUID } = await import('node:crypto');
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const pid = randomUUID(); const nu = new Date().toISOString();
  server.vul('projecten', [{ id: pid, project_id: pid, data: { id: pid, naam: 'Groot project', leden: ['beheer@test.nl'], status: 'actief', gewijzigd: nu } }]);
  server.vul('objecten', Array.from({ length: 30_000 }, (_, i) => { const id = randomUUID(); return { id, project_id: pid, data: { id, projectId: pid, code: `O-${i}`, naam: `Object ${i}`, type: 'Groenvak', geometrie: { type: 'Point', coordinates: [5.1 + (i % 200) * 0.0005, 52 + Math.floor(i / 200) * 0.0004] }, gewijzigd: nu } }; }));
  server.storing.vertraging = 300;
  const a = await toestel(browser, server);
  const t0 = Date.now();
  await a.pagina.waitForSelector('text=Groot project', { timeout: 15_000 });
  t.diagnostic(`project zichtbaar na ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const tekst = await a.pagina.textContent('#app');
  assert.doesNotMatch(tekst, /nog niet aan een project toegevoegd/i);
  assert.match(tekst, /worden opgehaald/i, 'laat zien dat er nog wordt opgehaald');
  await wachtOpSync(a.pagina, 150_000);
  await wachtTot(async () => !/worden opgehaald/i.test(await a.pagina.textContent('#app')), { wat: 'daarna de echte stand' });
  geenFouten([a]);
});

test('12. Eerste keer inloggen zonder projecten: na het ophalen de juiste melding', async (t) => {
  const server = await startTestserver();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await server.stop(); });
  const a = await toestel(browser, server);
  await wachtOpSync(a.pagina);
  await wachtTot(async () => /nog geen projecten|niet aan een project toegevoegd/i.test(await a.pagina.textContent('#app')), { wat: 'melding zonder projecten' });
  assert.doesNotMatch(await a.pagina.textContent('#app'), /worden opgehaald/i);
  geenFouten([a]);
});

test('11. Eén synchronisatie, geen tweede er vlak achteraan (na openen en na versturen); wijziging elders komt wel binnen', { timeout: 120_000 }, async (t) => {
  const { browser, server, a, pakket } = await omgeving(t);
  await wachtOpSync(a.pagina, 60_000);
  // Volledige synchronisaties tellen aan de hand van het ophalen van de projectentabel.
  let n = 0;
  a.pagina.on('request', (r) => { if (new URL(r.url()).pathname === '/rest/v1/projecten' && r.method() === 'GET') n += 1; });
  await a.pagina.reload();
  await wachtOpSync(a.pagina, 30_000);
  await a.pagina.waitForTimeout(7_000); // langer dan de snelle controle (5 s)
  assert.equal(n, 1, `na het openen één synchronisatie (was ${n})`);
  n = 0;
  await registreerWerk(a.pagina, { pakket, objectId: pakket.objecten[0], omschrijving: 'Eén keer versturen' });
  await wachtOpSync(a.pagina, 30_000);
  await a.pagina.waitForTimeout(7_000);
  assert.equal(n, 1, `na het versturen één synchronisatie (was ${n})`);
  // Een wijziging van een ander toestel wordt nog steeds snel opgemerkt.
  const b = await toestel(browser, server);
  await wachtOpSync(b.pagina, 60_000);
  const w = await registreerWerk(b.pagina, { pakket, objectId: pakket.objecten[1] ?? pakket.objecten[0], omschrijving: 'Van toestel B' });
  await wachtOpSync(b.pagina, 30_000);
  await wachtTot(async () => (await lokaal(a.pagina, 'werkzaamheden')).some((x) => x.id === w.id), { tijd: 15_000, wat: 'wijziging van B op A' });
  geenFouten([a, b]);
});
