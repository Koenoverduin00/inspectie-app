import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isConflict, metConflict, metAantekeningen, verschillen, oplossen, verschilt, kanBeide, beide, waardeTekst } from '../js/conflict.js';

const T0 = '2026-11-30T08:00:00.000Z';
const TA = '2026-11-30T09:00:00.000Z';
const TB = '2026-11-30T09:05:00.000Z';
const basis = { id: 'w1', projectId: 'p', omschrijving: 'Gemaaid', fotoIds: ['f1'], uren: 2, gewijzigd: T0 };

test('geen conflict: nieuw record, zelfde basis, eigen versie of gelijke inhoud', () => {
  const b = { ...basis, omschrijving: 'Gemaaid en geruimd', gewijzigd: TB, _basis: T0 };
  assert.equal(isConflict(b, null), false, 'nog niet op de server');
  assert.equal(isConflict({ ...b, _basis: null }, { gewijzigd: TA, data: basis }), false, 'nieuw record');
  assert.equal(isConflict({ ...b, _basis: undefined }, { gewijzigd: TA, data: basis }), false, 'basis onbekend');
  assert.equal(isConflict(b, { gewijzigd: T0, data: basis }), false, 'server nog op de basisversie');
  assert.equal(isConflict(b, { gewijzigd: TB, data: b }), false, 'server heeft al de eigen versie');
  assert.equal(isConflict(b, { gewijzigd: TA, data: { ...b, gewijzigd: TA, gewijzigdDoor: 'x' } }), false, 'zelfde inhoud');
});

test('conflict: iemand anders wijzigde intussen', () => {
  const a = { ...basis, omschrijving: 'Aanvulling A', gewijzigd: TA, gewijzigdDoor: 'a@x.nl' };
  const b = { ...basis, omschrijving: 'Aanvulling B', fotoIds: ['f1', 'f2'], gewijzigd: TB, _basis: T0 };
  const srv = { gewijzigd: TA, data: a };
  assert.equal(isConflict(b, srv), true);
  const met = metConflict(b, srv, { nu: '2026-11-30T10:00:00.000Z', door: 'b@x.nl' });
  assert.equal(met.gewijzigd, '2026-11-30T10:00:00.000Z', 'nieuwer, zodat de server hem accepteert');
  assert.equal(met._basis, undefined);
  assert.equal(met.omschrijving, 'Aanvulling B', 'eigen versie blijft de huidige');
  assert.equal(met.conflict.versies.length, 1);
  assert.equal(met.conflict.versies[0].data.omschrijving, 'Aanvulling A', 'andere versie bewaard');
  assert.equal(met.conflict.versies[0].door, 'a@x.nl');
  assert.deepEqual(verschillen(met, met.conflict.versies[0].data).map((d) => d.veld).sort(), ['fotoIds', 'omschrijving']);
});

test('op een ander toestel verwijderd telt ook als conflict', () => {
  const b = { ...basis, omschrijving: 'Nog aangevuld', gewijzigd: TB, _basis: T0 };
  const srv = { gewijzigd: TA, verwijderd: true, data: {} };
  assert.equal(isConflict(b, srv), true);
  assert.equal(metConflict(b, srv).conflict.versies[0].verwijderd, true);
});

test('eerdere onopgeloste versies blijven bewaard, zonder dubbele', () => {
  const a = { ...basis, omschrijving: 'A', gewijzigd: TA, conflict: { versies: [{ gewijzigd: T0, door: 'c', data: { omschrijving: 'C' } }] } };
  const b = { ...basis, omschrijving: 'B', gewijzigd: TB, _basis: T0, conflict: { versies: [{ gewijzigd: T0, door: 'c', data: { omschrijving: 'C' } }] } };
  const met = metConflict(b, { gewijzigd: TA, data: a });
  assert.deepEqual(met.conflict.versies.map((v) => v.data.omschrijving), ['C', 'A']);
});

test('oplossen per veld: huidig, ander of beide', () => {
  const rec = { ...basis, omschrijving: 'B', fotoIds: ['f1', 'f2'], uren: 3, gewijzigd: TB,
    conflict: { versies: [{ gewijzigd: TA, door: 'a', data: { ...basis, omschrijving: 'A', fotoIds: ['f1', 'f3'], uren: 4 } }] } };
  const uit = oplossen(rec, 0, { omschrijving: 'beide', fotoIds: 'beide', uren: 'ander' }, { nu: '2026-11-30T11:00:00.000Z', door: 'b' });
  assert.equal(uit.omschrijving, 'B\n\nA');
  assert.deepEqual(uit.fotoIds, ['f1', 'f2', 'f3']);
  assert.equal(uit.uren, 4);
  assert.equal(uit.conflict, undefined, 'opgelost');
  assert.equal(uit.gewijzigd, '2026-11-30T11:00:00.000Z');
  const zelf = oplossen(rec, 0, {});
  assert.equal(zelf.omschrijving, 'B', 'standaard: deze versie houden');
});

test('hulpjes', () => {
  assert.equal(verschilt({ a: 1, gewijzigd: 'x' }, { a: 1, gewijzigd: 'y' }), false);
  assert.equal(verschilt({ a: { x: 1, y: 2 } }, { a: { y: 2, x: 1 } }), false, 'volgorde van sleutels telt niet');
  assert.equal(kanBeide('a', 'b'), true); assert.equal(kanBeide('a', ''), false, 'één kant leeg: kiezen is genoeg');
  assert.equal(kanBeide(['a'], ['b']), true); assert.equal(kanBeide(['a'], undefined), false); assert.equal(kanBeide(2, 3), false);
  assert.deepEqual(beide(['a'], ['a', 'b']), ['a', 'b']);
  assert.equal(waardeTekst(['f1', 'f2']), '2 items: f1, f2'); assert.equal(waardeTekst(''), '–'); assert.equal(waardeTekst(true), 'ja');
});

test('tijden van de server (+00:00) en van de app (Z) zijn hetzelfde tijdstip: geen conflict', async () => {
  const { zelfdeTijd } = await import('../js/conflict.js');
  assert.ok(zelfdeTijd('2026-11-30T08:00:00.000Z', '2026-11-30T08:00:00+00:00'));
  assert.ok(zelfdeTijd('2026-11-30T08:00:00.123Z', '2026-11-30T08:00:00.123+00:00'));
  assert.ok(!zelfdeTijd('2026-11-30T08:00:00.123Z', '2026-11-30T08:00:00.124+00:00'));
  assert.ok(!zelfdeTijd(null, undefined), 'onbekend is geen zelfde tijd');
  // Eigen wijziging op basis van T0; de server staat nog op T0, maar in Postgres-notatie
  const b = { ...basis, omschrijving: 'Gewijzigd', gewijzigd: TB, _basis: T0 };
  assert.equal(isConflict(b, { gewijzigd: '2026-11-30T08:00:00+00:00', data: basis }), false);
  // Een echte andere versie blijft wel een conflict
  assert.equal(isConflict(b, { gewijzigd: '2026-11-30T09:00:00+00:00', data: { ...basis, omschrijving: 'Anders' } }), true);
});

test('onterechte conflicten opruimen: alleen de decompositiekoppeling van GIS-objecten, punten uit x/y, gelijke inhoud', async () => {
  const { zonderOnterecht, onterechteVersie } = await import('../js/conflict.js');
  const obj = { id: 'o1', projectId: 'p', code: 'KW-1', naam: 'Brug', decomp: 'k2', decompMeer: [], gewijzigd: TB };
  const alleenKoppeling = { gewijzigd: TA, door: 'x', data: { code: 'KW-1', naam: 'Brug', decomp: 'k1', decompMeer: ['k3'] } };
  const echteWijziging = { gewijzigd: TA, door: 'y', data: { code: 'KW-1', naam: 'Brug Oost', decomp: 'k2', decompMeer: [] } };
  assert.ok(onterechteVersie('objecten', obj, alleenKoppeling));
  assert.ok(!onterechteVersie('objecten', obj, echteWijziging));
  assert.ok(!onterechteVersie('werkzaamheden', obj, alleenKoppeling), 'alleen bij GIS-objecten');
  assert.ok(onterechteVersie('werkzaamheden', obj, { gewijzigd: TA, data: { code: 'KW-1', naam: 'Brug', decomp: 'k2', decompMeer: [] } }), 'gelijke inhoud');
  assert.ok(onterechteVersie('objecten', { ...obj, decompXY: true }, echteWijziging), 'zelfgemaakt punt');
  const schoon = zonderOnterecht('objecten', { ...obj, conflict: { versies: [alleenKoppeling] } }, { nu: '2026-12-03T10:00:00.000Z' });
  assert.equal(schoon.conflict, undefined);
  assert.equal(schoon.gewijzigd, '2026-12-03T10:00:00.000Z');
  const deels = zonderOnterecht('objecten', { ...obj, conflict: { versies: [alleenKoppeling, echteWijziging] } });
  assert.deepEqual(deels.conflict.versies, [echteWijziging]);
  assert.equal(zonderOnterecht('objecten', { ...obj, conflict: { versies: [echteWijziging] } }), null, 'niets te doen');
});

test('aantekeningen: samengevoegd, nooit een conflict', () => {
  const a1 = { id: 'a1', op: '2026-11-30T09:00:00.000Z', door: 'Jan', tekst: 'Geen toegang' };
  const a2 = { id: 'a2', op: '2026-11-30T09:01:00.000Z', door: 'Piet', tekst: 'Klant gebeld' };
  const lokaal = { ...basis, aantekeningen: [a1], gewijzigd: TA, _basis: T0 };
  const server = { gewijzigd: TB, data: { ...basis, aantekeningen: [a2], gewijzigd: TB } };
  const samen = metAantekeningen(lokaal, server.data, { nu: '2026-11-30T09:10:00.000Z' });
  assert.deepEqual(samen.aantekeningen.map((x) => x.id), ['a1', 'a2']);
  assert.equal(isConflict(samen, server), false, 'alleen aantekeningen verschillen');
  assert.equal(metAantekeningen(samen, server.data), samen, 'niets nieuws: zelfde record');
  // Een echte wijziging blijft wel een conflict.
  assert.equal(isConflict({ ...samen, omschrijving: 'Anders' }, server), true);
});
