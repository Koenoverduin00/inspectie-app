import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/areaal.js';
import * as D from '../js/decompositie.js';

const obj = { id: 'o1', code: 'GZ-01', naam: 'Gazon sluis', type: 'Gazon', laagId: 'L1', bouwjaar: 1990, kenmerken: { beheertype: 'Gazon', maaifrequentie: '12' } };
const knopen = [
  { id: 'k1', niveau: 'object', code: 'BO-1', naam: 'Schutsluis', ouder: null },
  { id: 'k2', niveau: 'element', code: 'EL-1', naam: 'Terrein', ouder: 'k1' },
  { id: 'k3', niveau: 'bouwdeel', code: 'BD-1', naam: 'Gazon', ouder: 'k2', eenheid: 'm2', hoeveelheid: '100' },
];
const basis = { id: 'x', projectId: 'p', op: '2026-01-05T10:00:00Z', door: 'a@b.nl', naam: 'Anna' };

test('nummering: AV-0001 en verder na het hoogste nummer', () => {
  assert.equal(A.volgendNummer([]), 'AV-0001');
  assert.equal(A.volgendNummer([{ nummer: 'AV-0009' }, { nummer: 'AV-0002' }, { nummer: 'X' }]), 'AV-0010');
});

test('maak: controles per soort', () => {
  assert.match(A.maak({ soort: '' }, basis).fout, /Kies wat/);
  assert.match(A.maak({ soort: 'ontbreekt', omschrijving: 'weg' }, basis).fout, /object of onderdeel/);
  assert.match(A.maak({ soort: 'ontbreekt' }, { ...basis, object: obj }).fout, /toelichten|Licht kort toe/);
  assert.match(A.maak({ soort: 'nieuw', omschrijving: 'bank' }, basis).fout, /plek/);
  const nieuw = A.maak({ soort: 'nieuw', omschrijving: 'Nieuwe bank', lat: 52.5, lng: 5.4, nauwkeurigheid: 4 }, basis).record;
  assert.equal(nieuw.nummer, 'AV-0001');
  assert.equal(nieuw.lat, 52.5);
  assert.equal(nieuw.nauwkeurigheid, 4);
  assert.equal(nieuw.status, 'gemeld');
  assert.equal(nieuw.objectId, undefined);
  // gegevens: veld en een andere waarde verplicht
  assert.match(A.maak({ soort: 'gegevens', voorgesteld: 'x' }, { ...basis, object: obj }).fout, /welk gegeven/);
  assert.match(A.maak({ soort: 'gegevens', veld: 'kenmerk:beheertype', voorgesteld: 'Gazon' }, { ...basis, object: obj }).fout, /gelijk/);
  assert.match(A.maak({ soort: 'gegevens', veld: 'knoop:naam', voorgesteld: 'x' }, { ...basis, object: obj }).fout, /decompositie/);
  const g = A.maak({ soort: 'gegevens', veld: 'kenmerk:beheertype', voorgesteld: 'Bloemrijk grasland', oorzaak: 'werkzaamheden' }, { ...basis, object: obj, lijst: [{ nummer: 'AV-0003' }] }).record;
  assert.equal(g.nummer, 'AV-0004');
  assert.equal(g.huidig, 'Gazon');
  assert.equal(g.veldLabel, 'beheertype');
  assert.equal(g.objectCode, 'GZ-01');
  assert.equal(g.oorzaak, 'werkzaamheden');
});

test('statusovergangen en historie', () => {
  const r = A.maak({ soort: 'ontbreekt', omschrijving: 'Bank is weg' }, { ...basis, object: obj }).record;
  assert.match(A.zetStatus(r, 'afgewezen', {}).fout, /waarom/);
  const v = A.zetStatus(r, 'voorgelegd', { kenmerk: 'DIS 2027', op: '2027-02-01' }).record;
  assert.equal(v.voorgelegd.kenmerk, 'DIS 2027');
  const ak = A.zetStatus(v, 'akkoord', { toelichting: 'ok', naam: 'OG' }).record;
  assert.equal(ak.besluit.toelichting, 'ok');
  assert.ok(A.isOpen(ak));
  const vw = A.zetStatus(ak, 'verwerkt', { hoe: 'In GIS aangepast' }).record;
  assert.equal(vw.verwerkt.hoe, 'In GIS aangepast');
  assert.ok(!A.isOpen(vw));
  assert.equal(vw.historie.map((h) => h.status).join(), 'gemeld,voorgelegd,akkoord,verwerkt');
  assert.match(A.zetStatus(vw, 'gemeld').fout, /kan niet/);
  const terug = A.zetStatus(vw, 'akkoord').record;
  assert.equal(terug.verwerkt, undefined);
});

test('toepassen op object (kenmerk en vast veld) en op de decompositie', () => {
  const k = A.maak({ soort: 'gegevens', veld: 'kenmerk:maaifrequentie', voorgesteld: '6' }, { ...basis, object: obj }).record;
  assert.ok(A.kanToepassen(k));
  assert.equal(A.pasToeOpObject(k, obj, 'T').kenmerken.maaifrequentie, '6');
  assert.equal(A.pasToeOpObject(k, obj, 'T').kenmerken.beheertype, 'Gazon');
  const b = A.maak({ soort: 'gegevens', veld: 'bouwjaar', voorgesteld: '2004' }, { ...basis, object: obj }).record;
  assert.equal(A.pasToeOpObject(b, obj).bouwjaar, 2004);
  assert.equal(A.pasToeOpObject(b, { ...obj, id: 'ander' }), null);
  const kn = A.maak({ soort: 'gegevens', veld: 'knoop:hoeveelheid', voorgesteld: '140' }, { ...basis, knoop: knopen[2] }).record;
  assert.equal(kn.huidig, '100');
  const r = D.pasKnoopAan(knopen, kn.knoopId, A.knoopWijziging(kn));
  assert.equal(r.knopen.find((x) => x.id === 'k3').hoeveelheid, '140');
  assert.equal(A.kanToepassen({ soort: 'ligging', objectId: 'o1' }), false);
});

test('open per object/onderdeel, tellingen en filter', () => {
  const lijst = [
    { nummer: 'AV-0001', status: 'gemeld', objectId: 'o1', soort: 'gegevens', omschrijving: 'type' },
    { nummer: 'AV-0002', status: 'verwerkt', objectId: 'o1', soort: 'ontbreekt' },
    { nummer: 'AV-0003', status: 'akkoord', knoopId: 'k3', soort: 'indeling', omschrijving: 'onder ander element' },
    { nummer: 'AV-0004', status: 'gemeld', soort: 'nieuw', lat: 1, lng: 2, omschrijving: 'nieuwe bank' },
    { nummer: 'AV-0005', status: 'gemeld', objectId: 'o1', verwijderd: true },
  ];
  const o = A.openPer(lijst);
  assert.equal(o.object.get('o1'), 1);
  assert.equal(o.knoop.get('k3'), 1);
  const t = A.tellingen(lijst);
  assert.deepEqual([t.totaal, t.open, t.verwerkt, t.akkoord], [4, 3, 1, 1]);
  assert.deepEqual(A.filter(lijst, { status: 'open' }).map((a) => a.nummer), ['AV-0004', 'AV-0003', 'AV-0001']);
  assert.deepEqual(A.filter(lijst, { bron: 'plek' }).map((a) => a.nummer), ['AV-0004']);
  assert.deepEqual(A.filter(lijst, { zoek: 'bank' }).map((a) => a.nummer), ['AV-0004']);
  assert.deepEqual(A.filter(lijst, { bron: 'decompositie' }).map((a) => a.nummer), ['AV-0003']);
});

test('export: codes uit de keten van de decompositie, RD-coördinaten en status', () => {
  const idx = D.index(knopen);
  const r = A.maak({ soort: 'gegevens', veld: 'knoop:hoeveelheid', voorgesteld: '140', lat: 52.1, lng: 5.1 }, { ...basis, knoop: knopen[2], knoopPad: D.padTekst(idx, 'k3') }).record;
  const [regel] = A.exportRegels([r], { pad: (id) => D.pad(idx, id), naarRd: () => [155000.123, 463000.456] });
  const v = Object.fromEntries(A.EXPORT_KOLOMMEN.map((k, i) => [k, regel[i]]));
  assert.equal(regel.length, A.EXPORT_KOLOMMEN.length);
  assert.equal(v['Code beheerobject'], 'BO-1');
  assert.equal(v['Code element'], 'EL-1');
  assert.equal(v['Code bouwdeel'], 'BD-1');
  assert.equal(v.Niveau, 'Bouwdeel');
  assert.equal(v.Attribuut, 'Hoeveelheid');
  assert.equal(v['Huidige waarde'], '100');
  assert.equal(v['Voorgestelde waarde'], '140');
  assert.equal(v['RD X'], 155000.12);
  assert.equal(v.Status, 'Gemeld');
  assert.equal(v['Datum melding'], '2026-01-05');
});
