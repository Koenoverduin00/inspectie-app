import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isConflict, metConflict, verschillen, oplossen, verschilt, kanBeide, beide, waardeTekst } from '../js/conflict.js';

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
