import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as EX from '../js/externeinspectie.js';
import * as D from '../js/decompositie.js';

const kop = EX.KOLOMMEN.map(([, k]) => k);
let n = 0;
const nieuwId = () => `id${++n}`;
const objecten = [{ id: 'o1', code: 'KW-001' }, { id: 'o2', code: 'KW-002' }];
const scope = [{ id: 'b1', code: 'BD-01', naam: 'Leuning' }, { id: 'b2', code: 'BD-02', naam: 'Brugdek' }, { id: 'b3', code: 'BD-03', naam: 'Landhoofd' },
  { id: 'b4', code: 'BD-04', naam: 'Oplegging' }, { id: 'b5', code: 'BD-05', naam: 'Voegovergang' }];
const bouwdelenVan = (o) => (o.id === 'o1' ? scope : []);

test('extern: kolommen herkennen, ook andere kopnamen', () => {
  const k = EX.herkenKolommen(['Object ID', 'Datum', 'Code bouwdeel', 'Conditie', 'Opmerking']);
  assert.deepEqual(k, { objectcode: 0, datum: 1, bouwdeelcode: 2, score: 3, toelichting: 4 });
  assert.deepEqual(EX.leesRegels([['X', 'Y']]).fouten.length, 2);
});

test('extern: waarden lezen', () => {
  assert.equal(EX.leesDatum('12-5-2026'), '2026-05-12');
  assert.equal(EX.leesDatum(new Date('2026-05-12T00:00:00Z')), '2026-05-12');
  assert.equal(EX.leesDatum(46154), '2026-05-12');
  assert.equal(EX.leesErnst('Serieus'), 'serieus');
  assert.equal(EX.leesErnst('heel erg'), null);
  assert.equal(EX.leesIntensiteit('Eindstadium'), 3);
  assert.equal(EX.leesUrgentie('Binnen 3 maanden'), '3maanden');
  assert.equal(EX.leesUrgentie('direct'), 'direct');
});

test('extern: voorkeur ernst/intensiteit/omvang, alleen score mag ook, half ingevuld niet', () => {
  const { regels } = EX.leesRegels([kop, ...EX.VOORBEELD,
    ['KW-001', '2026-05-12', 'BD-05', '', '', '', 'Lekkage', 'serieus', '', '', '', '', '', '', '', '', ''],
    ['KW-001', '2026-05-12', 'BD-05', '', '', '', 'Lekkage', 'serieus', 2, 40, 2, '', '', '', '', '', '']]);
  assert.equal(regels[0].methode, 'eio');
  assert.equal(regels[1].methode, 'score');
  assert.equal(regels[2].status, 'geen');
  assert.equal(regels[3].status, 'niet');
  assert.match(regels[4].meldingen.join(), /ernst, intensiteit én omvang/);
  assert.match(regels[5].waarschuwing, /berekend/);
});

test('extern: inspecties per object en datum, met bouwdeelscores en rest = score 1 of niet', () => {
  const { regels } = EX.leesRegels([kop, ...EX.VOORBEELD]);
  const r1 = EX.maakInspecties({ regels, objecten, bouwdelenVan, rest: 'score1', nieuwId, basis: { bestand: 'x.xlsx', projectId: 'p' } });
  assert.equal(r1.inspecties.length, 1);
  const i = r1.inspecties[0];
  assert.equal(i.status, 'afgerond');
  assert.equal(i.beoordeling.status, 'ingediend');
  const s = Object.fromEntries(D.bouwdeelScores(i).map((b) => [b.code, b.score]));
  assert.deepEqual(s, { 'BD-01': 3, 'BD-02': 4, 'BD-03': 1, 'BD-04': null, 'BD-05': 1 });
  const r2 = EX.maakInspecties({ regels, objecten, bouwdelenVan, rest: 'niet', nieuwId, basis: {} });
  const s2 = D.bouwdeelScores(r2.inspecties[0]).find((b) => b.code === 'BD-05');
  assert.equal(s2.score, null);
  assert.equal(s2.reden, 'Niet in de aanlevering');
  // Opnieuw inlezen: dezelfde inspectie wordt bijgewerkt
  const r3 = EX.maakInspecties({ regels, objecten, bouwdelenVan, nieuwId, bestaande: r1.inspecties, basis: {} });
  assert.equal(r3.inspecties[0].id, i.id);
  assert.equal(r3.overzicht[0].bijwerken, true);
});

test('extern: onbekend object, onbekend bouwdeel en object zonder decompositie', () => {
  const { regels } = EX.leesRegels([kop,
    ['KW-999', '2026-01-01', '', '', '', '', 'X', '', '', '', 3],
    ['KW-001', '2026-01-01', 'BD-77', '', '', '', 'X', '', '', '', 3],
    ['KW-002', '2026-01-01', '', 'Hekwerk', '', '', 'Roest', 'ernstig', 3, 50]]);
  const r = EX.maakInspecties({ regels, objecten, bouwdelenVan, nieuwId, basis: {} });
  assert.equal(r.problemen.length, 2);
  assert.equal(r.inspecties.length, 1);
  assert.equal(r.inspecties[0].bouwdelen, undefined);
  assert.equal(r.inspecties[0].gebreken[0].bouwdeel, 'Hekwerk');
});
