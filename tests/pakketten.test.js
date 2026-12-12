import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  voortgang, voorMij, rondeSoortSleutel, rondePastBijSoorten, filterObjecten, rondesVan, rondeView, pakketStatus, overslaanId, totaalVoortgang, objectStatus, teDoen, voortgangRegel,
  OVERSLAAN_REDENEN, VERKEERDE_ACTIVITEIT, overslaanTekst,
} from '../js/pakketten.js';
import { takenLijst } from '../js/taken.js';

const pakket = { id: 'p1', soort: 'werk', objecten: ['a', 'b', 'c', 'd', 'weg'] };

test('voortgang: gedaan, overgeslagen en open', () => {
  const v = voortgang(pakket, {
    objectIds: ['a', 'b', 'c', 'd'],
    werkzaamheden: [
      { id: 'w1', objectId: 'a', werkpakketId: 'p1', datum: '2026-05-01' },
      { id: 'w2', objectId: 'a', werkpakketId: 'p1', datum: '2026-05-03' },
      { id: 'w3', objectId: 'b', werkpakketId: 'ander', datum: '2026-05-01' }, // ander pakket telt niet
      { id: 'w4', objectId: 'x', werkpakketId: 'p1', datum: '2026-05-01' }, // niet in pakket
    ],
    overgeslagen: [
      { pakketId: 'p1', objectId: 'c', reden: 'Niet bereikbaar' },
      { pakketId: 'p1', objectId: 'a', reden: 'Anders' }, // al gedaan: telt als gedaan
    ],
  });
  assert.equal(v.totaal, 4, 'verwijderde objecten tellen niet mee');
  assert.deepEqual([...v.gedaan.keys()], ['a']);
  assert.equal(v.gedaan.get('a').id, 'w2', 'laatste registratie');
  assert.deepEqual([...v.overgeslagen.keys()], ['c']);
  assert.deepEqual(v.open, ['b', 'd']);
  assert.equal(v.percentage, 50);
});

test('voortgang inspectiepakket telt alleen afgeronde inspecties', () => {
  const p = { id: 'p2', soort: 'inspectie', objecten: ['a', 'b'] };
  const v = voortgang(p, {
    inspecties: [
      { objectId: 'a', werkpakketId: 'p2', status: 'afgerond', datum: '2026-01-01' },
      { objectId: 'b', werkpakketId: 'p2', status: 'concept', datum: '2026-01-01' },
    ],
  });
  assert.deepEqual([...v.gedaan.keys()], ['a']);
  assert.deepEqual(v.open, ['b']);
});

test('toewijzing en filters', () => {
  assert.ok(voorMij({ toegewezen: [] }, 'x@y.nl'));
  assert.ok(voorMij({ toegewezen: ['x@y.nl'] }, 'X@Y.nl'));
  assert.ok(!voorMij({ toegewezen: ['a@y.nl'] }, 'x@y.nl'));
  const objecten = [
    { id: '1', code: 'GV-1', naam: 'Gazon', laagId: 'L1', type: 'Groenvak', kenmerken: { beheertype: 'Gazon' } },
    { id: '2', code: 'GV-2', naam: 'Heg', laagId: 'L1', type: 'Groenvak', kenmerken: { beheertype: 'Heesters' } },
    { id: '3', code: 'KW-1', naam: 'Brug', type: 'Brug (vast)' },
  ];
  const status = new Map([['1', { conditie: 2, planning: 'verlopen' }], ['2', { conditie: null }], ['3', { conditie: 4 }]]);
  const ids = (f) => filterObjecten(objecten, f, { status }).map((o) => o.id);
  assert.deepEqual(ids({ laag: 'L1' }), ['1', '2']);
  assert.deepEqual(ids({ laag: '-' }), ['3']);
  assert.deepEqual(ids({ laag: 'L1', kenmerk: 'beheertype', waarde: 'Gazon' }), ['1']);
  assert.deepEqual(ids({ type: 'Brug (vast)' }), ['3']);
  assert.deepEqual(ids({ conditie: 'geen' }), ['2']);
  assert.deepEqual(ids({ planning: 'verlopen' }), ['1', '2', '3'], 'planningfilter (inspectie-interval) bestaat niet meer');
  assert.deepEqual(ids({ zoek: 'heg' }), ['2']);
});

test('open pakketobjecten worden taken', () => {
  const objecten = [{ id: 'a', code: 'A' }, { id: 'b', code: 'B' }];
  const lijst = takenLijst({
    objecten, inspecties: [], taken: [], planning: new Map([['a', { planning: 'verlopen' }]]), vandaag: '2026-06-01',
    pakketten: [{ pakket: { id: 'p', naam: 'Schouwronde', soort: 'inspectie', eind: '2026-05-01' }, open: ['a', 'b'] }],
  });
  const pak = lijst.filter((t) => t.bron === 'pakket');
  assert.equal(pak.length, 2);
  assert.equal(pak[0].rang, 2, 'verlopen pakket is hoog');
  assert.equal(pak[0].pakketId, 'p');
  assert.ok(!lijst.some((t) => t.bron === 'planning'), 'geen taken uit een inspectie-interval');
});

test('rondes: impliciete ronde, weergave en voortgang per ronde', () => {
  const oud = { id: 'p', naam: 'Oud', soort: 'werk', werksoort: 'Reiniging', status: 'actief', objecten: ['a', 'b'] };
  assert.equal(rondesVan(oud).length, 1);
  assert.equal(rondesVan(oud)[0].id, 'standaard');
  assert.equal(rondeView(oud, rondesVan(oud)[0]).naam, 'Oud');
  assert.equal(overslaanId('p', 'a'), 'p:a', 'oude id blijft gelijk');

  const p = {
    id: 'p', code: 'WP-1', naam: 'Groen 2027', objecten: ['a', 'b', 'c'],
    rondes: [
      { id: 'r2', nummer: 2, naam: 'Maaien juni', soort: 'werk', werksoort: 'Groenonderhoud', status: 'gepland', objectIds: ['c', 'x'] },
      { id: 'r1', nummer: 1, naam: 'Maaien april', soort: 'werk', werksoort: 'Groenonderhoud', status: 'actief', objectIds: null },
    ],
  };
  assert.deepEqual(rondesVan(p).map((r) => r.id), ['r1', 'r2'], 'op volgorde van nummer');
  const v1 = rondeView(p, rondesVan(p)[0]);
  const v2 = rondeView(p, rondesVan(p)[1]);
  assert.deepEqual(v1.objecten, ['a', 'b', 'c'], 'zonder selectie: alle objecten van het pakket');
  assert.deepEqual(v2.objecten, ['c'], 'deelselectie, alleen objecten die in het pakket zitten');
  assert.equal(v2.naam, 'Groen 2027 – Maaien juni');
  assert.equal(pakketStatus(p), 'actief');
  assert.equal(overslaanId('p', 'a', 'r2'), 'p:r2:a');

  const werkzaamheden = [
    { objectId: 'a', werkpakketId: 'p', rondeId: 'r1', datum: '2027-04-02' },
    { objectId: 'c', werkpakketId: 'p', rondeId: 'r2', datum: '2027-06-02' },
  ];
  const overgeslagen = [{ pakketId: 'p', rondeId: 'r1', objectId: 'b', reden: 'Niet bereikbaar' }];
  const g1 = voortgang(v1, { werkzaamheden, overgeslagen });
  const g2 = voortgang(v2, { werkzaamheden, overgeslagen });
  assert.deepEqual([g1.gedaan.size, g1.overgeslagen.size, g1.open], [1, 1, ['c']]);
  assert.deepEqual([g2.gedaan.size, g2.overgeslagen.size, g2.open], [1, 0, []]);
  const t = totaalVoortgang([g1, g2]);
  assert.deepEqual([t.totaal, t.gedaan.size, t.overgeslagen.size], [4, 2, 1]);
});

test('filterObjecten met meerdere kenmerken', async () => {
  const { filterObjecten } = await import('../js/pakketten.js');
  const o = [
    { id: 1, code: 'A', kenmerken: { wijk: 'Noord', frequentie: 4 } },
    { id: 2, code: 'B', kenmerken: { wijk: 'Noord', frequentie: 2 } },
    { id: 3, code: 'C', kenmerken: { wijk: 'Zuid', frequentie: 4 } },
  ];
  const ids = (f) => filterObjecten(o, f).map((x) => x.id);
  assert.deepEqual(ids({ kenmerken: [{ kenmerk: 'wijk', waarde: 'Noord' }, { kenmerk: 'frequentie', waarde: '4' }] }), [1]);
  assert.deepEqual(ids({ kenmerken: [{ kenmerk: 'wijk', waarde: ['Noord', 'Zuid'] }] }), [1, 2, 3]);
  assert.deepEqual(ids({ kenmerken: [{ kenmerk: 'wijk', waarde: '' }] }), [1, 2, 3]);
});

test('rondes op één locatie van elkaar onderscheiden', async () => {
  const P = await import('../js/pakketten.js');
  const pk = (code, start, objecten, rondes = 1) => ({ id: code, code, naam: 'Inspecteren verlichting', objecten,
    rondes: Array.from({ length: rondes }, (_, i) => ({ id: `${code}r${i}`, nummer: i + 1, naam: 'Inspecteren verlichting', soort: 'inspectie', inspectiesoort: 'Schouw', start, eind: '' })) });
  const views = [pk('WP-1', '2026-03-01', ['a', 'b']), pk('WP-2', '2026-03-01', ['a', 'b']), pk('WP-3', '2026-09-01', ['a']), pk('WP-4', '2026-03-01', ['a'], 2)]
    .flatMap((p) => P.rondesVan(p).slice(0, 1).map((r) => P.rondeView(p, r)));
  assert.equal(views[0].naam, 'Inspecteren verlichting'); // geen "X – X"
  const o = P.onderscheid(views);
  assert.deepEqual(o.get('WP-1:WP-1r0'), { code: 'WP-1', ronde: '', zelfdeNaam: true, dubbel: true });
  assert.equal(o.get('WP-3:WP-3r0').dubbel, false);
  assert.equal(o.get('WP-4:WP-4r0').ronde, 'R1');
  const p = { id: 'x', naam: 'Maaien', objecten: [], rondes: [{ id: 'r', nummer: 2, naam: 'Maaironde 2' }, { id: 's', nummer: 1, naam: 'Maaien' }] };
  assert.equal(P.rondeView(p, p.rondes[0]).naam, 'Maaien – Maaironde 2');
});

test('voortgangsregel: afgekeurd telt niet, ingediend telt (standaard)', () => {
  const p = { id: 'p', soort: 'werk', objecten: ['a', 'b', 'c', 'd'], rondeId: 'standaard' };
  const w = [
    { id: 1, werkpakketId: 'p', objectId: 'a', datum: '2026-11-01', beoordeling: { status: 'goedgekeurd' } },
    { id: 2, werkpakketId: 'p', objectId: 'b', datum: '2026-11-01', beoordeling: { status: 'afgekeurd' } },
    { id: 3, werkpakketId: 'p', objectId: 'c', datum: '2026-11-02', beoordeling: { status: 'ingediend' } },
    { id: 4, werkpakketId: 'p', objectId: 'd', datum: '2026-11-02' },
  ];
  const vg = voortgang(p, { werkzaamheden: w });
  assert.deepEqual([...vg.gedaan.keys()].sort(), ['a', 'c', 'd']);
  assert.equal(objectStatus(vg, 'b'), 'afgekeurd');
  assert.equal(teDoen(objectStatus(vg, 'b')), true);
  assert.deepEqual(vg.open, ['b']);
  assert.equal(vg.percentage, 75);
  // aparte kleur uit: gewoon te doen
  assert.equal(objectStatus(voortgang(p, { werkzaamheden: w, regel: { afgekeurdKleur: false } }), 'b'), 'open');
  // oude manier: afgekeurd telt als gedaan
  assert.equal(voortgang(p, { werkzaamheden: w, regel: { afgekeurd: 'telt' } }).percentage, 100);
});

test('voortgangsregel: alleen goedgekeurd telt (ingediend wacht)', () => {
  const p = { id: 'p', soort: 'werk', objecten: ['a', 'b', 'c'], rondeId: 'standaard' };
  const w = [
    { id: 1, werkpakketId: 'p', objectId: 'a', datum: '2026-11-01', beoordeling: { status: 'goedgekeurd' } },
    { id: 2, werkpakketId: 'p', objectId: 'b', datum: '2026-11-01', beoordeling: { status: 'ingediend' } },
    // c: eerst afgekeurd, daarna opnieuw ingediend
    { id: 3, werkpakketId: 'p', objectId: 'c', datum: '2026-11-01', beoordeling: { status: 'afgekeurd' } },
    { id: 4, werkpakketId: 'p', objectId: 'c', datum: '2026-11-03', beoordeling: { status: 'ingediend' } },
  ];
  const vg = voortgang(p, { werkzaamheden: w, regel: { ingediend: 'wacht' } });
  assert.deepEqual([...vg.gedaan.keys()], ['a']);
  assert.equal(objectStatus(vg, 'b'), 'ingediend');
  assert.equal(objectStatus(vg, 'c'), 'ingediend');
  assert.equal(teDoen('ingediend'), false);
  assert.deepEqual(vg.open, []);
  assert.equal(vg.percentage, 33);
  // standaardregel: opnieuw ingediend telt meteen
  assert.equal(objectStatus(voortgang(p, { werkzaamheden: w }), 'c'), 'gedaan');
});

test('voortgangRegel uit het project', () => {
  assert.deepEqual(voortgangRegel({}), { afgekeurd: 'teDoen', afgekeurdKleur: true, ingediend: 'telt' });
  assert.deepEqual(voortgangRegel({ voortgangRegel: { afgekeurd: 'telt', afgekeurdKleur: false, ingediend: 'wacht' } }), { afgekeurd: 'telt', afgekeurdKleur: false, ingediend: 'wacht' });
});

test('overslaan: verkeerde onderhoudsactiviteit met de activiteit die wel nodig is', () => {
  assert.ok(OVERSLAAN_REDENEN.includes(VERKEERDE_ACTIVITEIT));
  assert.equal(overslaanTekst({ reden: VERKEERDE_ACTIVITEIT, juisteActiviteit: 'Snoeien' }), 'Verkeerde onderhoudsactiviteit gekoppeld → Snoeien');
  assert.equal(overslaanTekst({ reden: VERKEERDE_ACTIVITEIT, juisteActiviteit: 'Snoeien', toelichting: 'is een haag' }, { toelichting: true }),
    'Verkeerde onderhoudsactiviteit gekoppeld → Snoeien: is een haag');
  assert.equal(overslaanTekst({ reden: 'Niet bereikbaar', juisteActiviteit: 'Snoeien' }), 'Niet bereikbaar');
  assert.equal(overslaanTekst(null), '');
});

test('rondeSoortSleutel en rondePastBijSoorten: filteren op soort werk', () => {
  const p = { soort: 'werk', werksoort: 'Maaien' };
  assert.equal(rondeSoortSleutel(p, { soort: 'werk' }), 'werk:Maaien');
  assert.equal(rondeSoortSleutel(p, { soort: 'werk', werksoort: 'Baggeren' }), 'werk:Baggeren');
  assert.equal(rondeSoortSleutel(p, { soort: 'inspectie', inspectiesoort: 'NEN 2767' }), 'inspectie:NEN 2767');
  assert.equal(rondeSoortSleutel({}, { soort: 'werk' }), 'werk:');
  assert.equal(rondePastBijSoorten(p, { soort: 'werk' }, new Set()), true);
  assert.equal(rondePastBijSoorten(p, { soort: 'werk' }, new Set(['werk:Maaien', 'werk:Baggeren'])), true);
  assert.equal(rondePastBijSoorten(p, { soort: 'werk' }, new Set(['werk:Baggeren'])), false);
});
