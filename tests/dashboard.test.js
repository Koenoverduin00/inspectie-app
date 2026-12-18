import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schema, perWeek, telPer, startBinnenkort } from '../js/dashboard.js';

test('schema-signaal per ronde', () => {
  const r = { start: '2027-03-01', eind: '2027-03-10', status: 'actief' };
  const vg = (pct, open) => ({ percentage: pct, open: Array(open).fill('x'), totaal: 10 });
  assert.equal(schema(r, vg(0, 10), '2027-03-01').signaal, 'op schema', 'startdag: nog niets verwacht');
  assert.equal(schema(r, vg(40, 6), '2027-03-05').signaal, 'op schema', '4 van 10 dagen verstreken en 40% gedaan');
  assert.equal(schema(r, vg(25, 7), '2027-03-05').signaal, 'achter');
  assert.equal(schema(r, vg(10, 9), '2027-03-06').signaal, 'flinke achterstand');
  assert.equal(schema(r, vg(80, 2), '2027-03-12').signaal, 'te laat');
  assert.equal(schema(r, vg(0, 10), '2027-02-20').signaal, 'nog niet gestart');
  assert.equal(schema({ status: 'actief' }, vg(0, 10), '2027-03-01').signaal, 'ongepland');
  assert.equal(schema({ ...r, status: 'afgerond' }, vg(100, 0), '2027-04-01').signaal, 'afgerond');
  const s = schema(r, vg(40, 6), '2027-03-07');
  assert.equal(s.verwacht, 60);
  assert.equal(s.resterendDagen, 4);
  assert.equal(s.tempo, 1.5, '6 objecten in 4 dagen');
});

test('werk per week, tellen en binnenkort', () => {
  const w = [{ datum: '2027-03-10', uren: 2 }, { datum: '2027-03-11', uren: 3 }, { datum: '2027-03-02', uren: 1 }, { datum: '2026-01-01' }];
  const pw = perWeek(w, '2027-03-12', 4);
  assert.equal(pw.length, 4);
  assert.deepEqual(pw.map((x) => x.aantal), [0, 0, 1, 2]);
  assert.equal(pw[3].uren, 5);
  assert.equal(pw[3].week, 10);
  assert.deepEqual(telPer([{ s: 'A' }, { s: 'B' }, { s: 'A' }], (x) => x.s), [['A', 2], ['B', 1]]);
  const rondes = [{ r: { status: 'gepland', start: '2027-03-20' } }, { r: { status: 'gepland', start: '2027-05-01' } }, { r: { status: 'actief', start: '2027-03-13' } }];
  assert.equal(startBinnenkort(rondes, '2027-03-12').length, 1);
});

test('eigen dashboard: indeling en verplaatsen', async () => {
  const { indeling, verplaats } = await import('../js/dashboard.js');
  const std = [{ id: 'werk', breed: true }, { id: 'rondes', breed: true }, { id: 'recent' }];
  assert.deepEqual(indeling(null, std, ['werk', 'rondes', 'recent']).map((b) => b.id), ['werk', 'rondes', 'recent']);
  assert.deepEqual(indeling([{ id: 'recent', breed: true }, { id: 'onbekend' }, { id: 'recent' }], std, ['werk', 'recent']), [{ id: 'recent', breed: true }]);
  assert.deepEqual(indeling([{ id: 'inbox' }], std, ['werk', 'rondes', 'recent']).map((b) => b.id), ['werk', 'rondes', 'recent']);
  const l = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(verplaats(l, 'c', { stap: -1 }).map((b) => b.id), ['a', 'c', 'b']);
  assert.deepEqual(verplaats(l, 'a', { stap: -1 }).map((b) => b.id), ['a', 'b', 'c']);
  assert.deepEqual(verplaats(l, 'a', { naar: 'c' }).map((b) => b.id), ['b', 'c', 'a']);
  assert.deepEqual(verplaats(l, 'c', { naar: 'a' }).map((b) => b.id), ['c', 'a', 'b']);
});

test('kaartblok: opties blijven bewaard en status over pakketten', async () => {
  const { indeling, objectStatusInPakketten } = await import('../js/dashboard.js');
  const r = indeling([{ id: 'kaart', breed: true, opties: { pakketten: ['p1'], kleur: 'pakket' } }], [], ['kaart']);
  assert.deepEqual(r[0].opties, { pakketten: ['p1'], kleur: 'pakket' });
  const a = { gedaan: new Map([['x', 1]]), overgeslagen: new Map(), open: ['y'] };
  const b = { gedaan: new Map(), overgeslagen: new Map([['x', 1]]), open: [] };
  assert.equal(objectStatusInPakketten('y', [a, b]), 'open');
  assert.equal(objectStatusInPakketten('x', [a]), 'gedaan');
  assert.equal(objectStatusInPakketten('x', [a, b]), 'overgeslagen');
  assert.equal(objectStatusInPakketten('z', [a, b]), null);
});

import { TEGELS, zichtbareTegels, kiesbareTegels, tegelMag, wisselTegel, STANDAARD_TEGELS } from '../js/dashboard.js';

test('tegels: opdrachtgever ziet geen interne tegels, ook niet als ze gekozen zijn', () => {
  const gekozen = ['achter', 'urenWeek', 'raming', 'maatregelen', 'teBeoordelen'];
  assert.deepEqual(zichtbareTegels({ gekozen, rol: 'opdrachtgever' }), ['achter', 'maatregelen']);
  assert.deepEqual(zichtbareTegels({ gekozen, rol: 'opdrachtnemer' }), gekozen);
  for (const id of Object.keys(TEGELS)) if (TEGELS[id].voor === 'opdrachtnemer') assert.equal(tegelMag(id, { rol: 'opdrachtgever' }), false, id);
});

test('tegels: standaard per weergave, functies en rechten', () => {
  assert.deepEqual(zichtbareTegels({}), STANDAARD_TEGELS);
  assert.ok(!zichtbareTegels({ rol: 'opdrachtgever' }).some((id) => TEGELS[id].voor === 'opdrachtnemer'));
  const uit = (f) => f !== 'storingen';
  assert.deepEqual(zichtbareTegels({ gekozen: ['storingenOpen', 'objecten'], aan: uit }), ['objecten'], 'functie uit → tegel weg');
  assert.deepEqual(zichtbareTegels({ gekozen: ['teBeoordelen', 'objecten'], niet: ['teBeoordelen'] }), ['objecten'], 'geen recht → weg');
  assert.deepEqual(zichtbareTegels({ gekozen: [] }), [], 'bewust leeg blijft leeg');
  assert.deepEqual(zichtbareTegels({ gekozen: ['bestaatNiet', 'achter'] }), ['achter']);
});

test('tegels: kiezen per groep en aan/uit zetten', () => {
  const og = kiesbareTegels({ rol: 'opdrachtgever', aan: () => false });
  assert.ok(og.every(([, ids]) => ids.every((id) => TEGELS[id].voor === 'beide' && !TEGELS[id].functie)));
  assert.ok(!og.some(([g]) => g === 'Koppelschema'), 'lege groep weg');
  assert.deepEqual(wisselTegel(['a', 'b'], 'c', true), ['a', 'b', 'c']);
  assert.deepEqual(wisselTegel(['a', 'b'], 'a', false), ['b']);
  assert.deepEqual(wisselTegel(['a'], 'a', true), ['a']);
});
