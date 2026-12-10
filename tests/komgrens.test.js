import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as KG from '../js/komgrens.js';

// Vierkant "kom" rond (5.10–5.12, 52.08–52.10) met een gat (park) in het midden.
const kom = [[5.10, 52.08], [5.12, 52.08], [5.12, 52.10], [5.10, 52.10], [5.10, 52.08]];
const gat = [[5.108, 52.088], [5.112, 52.088], [5.112, 52.092], [5.108, 52.092], [5.108, 52.088]];

test('uitLagen: vlakken, multivlakken en gesloten lijnen worden de grens; punten tellen als overgeslagen', () => {
  const r = KG.uitLagen([{ features: [
    { geometry: { type: 'Polygon', coordinates: [kom, gat] } },
    { geometry: { type: 'MultiPolygon', coordinates: [[[[6, 52], [6.01, 52], [6.01, 52.01], [6, 52]]]] } },
    { geometry: { type: 'LineString', coordinates: [[7, 52], [7.01, 52], [7.01, 52.01], [7, 52]] } },
    { geometry: { type: 'LineString', coordinates: [[8, 52], [8.01, 52]] } },
    { geometry: { type: 'Point', coordinates: [5, 52] } },
  ] }]);
  assert.equal(r.geometrie.type, 'MultiPolygon');
  assert.equal(r.vlakken, 3);
  assert.equal(r.overgeslagen, 2);
  assert.throws(() => KG.uitLagen([{ features: [{ geometry: { type: 'Point', coordinates: [5, 52] } }] }]), /Geen vlakken/);
});

test('ligging: binnen, buiten (ook in een gat), geen grens of locatie → null', () => {
  const kg = { naam: 'Kom', geometrie: KG.uitLagen([{ features: [{ geometry: { type: 'Polygon', coordinates: [kom, gat] } }] }]).geometrie };
  assert.equal(KG.ligging(kg, 52.085, 5.105), 'binnen');
  assert.equal(KG.ligging(kg, '52.085', '5.105'), 'binnen', 'tekst uit het objectformulier');
  assert.equal(KG.ligging(kg, 52.09, 5.11), 'buiten', 'in het gat (bijv. een park buiten de kom)');
  assert.equal(KG.ligging(kg, 52.2, 5.3), 'buiten');
  assert.equal(KG.ligging(null, 52.085, 5.105), null);
  assert.equal(KG.ligging(kg, '', ''), null);
  const v = KG.verdeel(kg, [{ id: 'a', lat: 52.085, lng: 5.105 }, { id: 'b', lat: 52.2, lng: 5.3 }, { id: 'c', lat: '', lng: '' }]);
  assert.deepEqual(v, { binnen: ['a'], buiten: ['b'], onbekend: ['c'] });
});

test('isBoom en vergunningtekst', () => {
  assert.ok(KG.isBoom({ type: 'Boom' }));
  assert.ok(KG.isBoom({ type: 'Laanbomen' }));
  assert.ok(KG.isBoom({ type: 'Houtwal' }));
  assert.ok(!KG.isBoom({ type: 'Duiker' }));
  assert.match(KG.vergunningTekst('binnen'), /gemeente/);
  assert.match(KG.vergunningTekst('buiten'), /provinc/);
  assert.equal(KG.vergunningTekst(null), '');
});
