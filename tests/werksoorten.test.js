import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as WS from '../js/werksoorten.js';

test('werksoorten: standaardlijst zonder afzetting/verkeersmaatregel', () => {
  assert.ok(!WS.STANDAARD.some((x) => /afzetting/i.test(x)));
  assert.ok(WS.STANDAARD.includes('Overig'));
});

test('werksoorten: per project, opgeschoond, anders standaard', () => {
  assert.deepEqual(WS.vanProject({}), WS.STANDAARD);
  assert.deepEqual(WS.vanProject({ werksoorten: [] }), WS.STANDAARD);
  assert.deepEqual(WS.vanProject({ werksoorten: [' Maaien  gazon ', 'maaien gazon', '', 'Snoeien'] }), ['Maaien gazon', 'Snoeien']);
  assert.equal(WS.ingesteld({}), false);
  assert.equal(WS.ingesteld({ werksoorten: ['Maaien'] }), true);
});

test('werksoorten: gebruik tellen en hernoemen in werkpakketten', () => {
  const pakketten = [{ id: 'a', werksoort: 'Maaien', rondes: [{ werksoort: 'Maaien' }, { werksoort: 'Snoeien' }] }, { id: 'b', afroepWerksoort: 'Snoeien' }];
  const g = WS.gebruik({ werkzaamheden: [{ soort: 'Maaien' }, { soort: 'Maaien' }], pakketten });
  assert.deepEqual(g.get('Maaien'), { werk: 2, pakketten: 1 });
  assert.deepEqual(g.get('Snoeien'), { werk: 0, pakketten: 2 });
  const h = WS.hernoemInPakket(pakketten[0], 'Maaien', 'Maaien gras');
  assert.equal(h.werksoort, 'Maaien gras');
  assert.deepEqual(h.rondes.map((r) => r.werksoort), ['Maaien gras', 'Snoeien']);
  assert.equal(WS.hernoemInPakket(pakketten[1], 'Maaien', 'x'), null);
  assert.deepEqual(WS.keuzes(['A'], 'B'), ['A', 'B']);
  assert.deepEqual(WS.keuzes(['A'], 'A'), ['A']);
});

test('intekenen per werksoort: standaard uit, aan per werksoort', () => {
  const pakket = { rondes: [{ werksoort: 'Schadeherstel' }, { werksoort: 'Maaien' }] };
  assert.equal(WS.pakketIntekenen({}, pakket), false, 'standaard uit');
  assert.equal(WS.pakketIntekenen({ werksoortIntekenen: ['schadeherstel'] }, pakket), true);
  assert.equal(WS.pakketIntekenen({ werksoortIntekenen: ['Reinigen'] }, pakket), false);
  assert.deepEqual(WS.intekenSoorten({ werksoortIntekenen: [' Schadeherstel ', 'schadeherstel', ''] }), ['Schadeherstel']);
});
