import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as OMG from '../js/omgevingslagen.js';

test('infoUrl: GetFeatureInfo met lat,lng-volgorde en het punt in het midden', () => {
  const u = new URL(OMG.infoUrl('natura2000', 52.1, 5.85));
  assert.equal(u.origin + u.pathname, 'https://service.pdok.nl/rvo/natura2000/wms/v1_0');
  assert.equal(u.searchParams.get('request'), 'GetFeatureInfo');
  assert.equal(u.searchParams.get('query_layers'), 'natura2000');
  assert.equal(u.searchParams.get('crs'), 'EPSG:4326');
  const [a, b, c, d] = u.searchParams.get('bbox').split(',').map(Number);
  assert.ok(Math.abs((a + c) / 2 - 52.1) < 1e-6 && Math.abs((b + d) / 2 - 5.85) < 1e-6);
  assert.equal(u.searchParams.get('i'), '50');
});

test('leesInfo: Natura 2000, NNN, gemeente en hoogte leesbaar; dubbele namen één keer', () => {
  const n2k = { features: [{ properties: { naamN2K: 'Veluwe', beschermin: 'VR+HR', nr: '57' } }, { properties: { naamN2K: 'Veluwe', beschermin: 'VR+HR', nr: '57' } }] };
  assert.deepEqual(OMG.leesInfo('natura2000', n2k), [{ naam: 'Veluwe', extra: 'Vogel- en Habitatrichtlijn · gebied 57' }]);
  assert.equal(OMG.leesInfo('nnn', { features: [{ properties: { siteNameSpelling: 'Landgoederen bij Heemstede' } }] })[0].naam, 'Landgoederen bij Heemstede');
  assert.deepEqual(OMG.leesInfo('gemeenten', { features: [{ properties: { naam: 'Utrecht', ligtInProvincieNaam: 'Utrecht' } }] }), [{ naam: 'Utrecht', extra: 'provincie Utrecht' }]);
  assert.equal(OMG.leesInfo('ahn', { features: [{ properties: { value_list: '-0.0366' } }] })[0].naam, '-0,04 m NAP');
  assert.deepEqual(OMG.leesInfo('ahn', { features: [{ properties: { value_list: '3.4028234663852886e+38' } }] }), []); // geen waarde
  assert.deepEqual(OMG.leesInfo('natura2000', { features: [] }), []);
});

test('gebiedenOpPunt: per laag een lijst, null bij een fout; uitkomst wordt onthouden', async () => {
  OMG._wisCache();
  let n = 0;
  const fetchFn = async (url) => {
    n++;
    if (url.includes('wetlands')) throw new Error('offline');
    const inN2k = url.includes('natura2000');
    return { ok: true, json: async () => ({ features: inN2k ? [{ properties: { naamN2K: 'Veluwe', beschermin: 'HR' } }] : [] }) };
  };
  const r = await OMG.gebiedenOpPunt(52.1, 5.85, ['natura2000', 'nnn', 'wetlands'], { fetchFn });
  assert.deepEqual(r.natura2000, [{ naam: 'Veluwe', extra: 'Habitatrichtlijn' }]);
  assert.deepEqual(r.nnn, []);
  assert.equal(r.wetlands, null);
  const voor = n;
  await OMG.gebiedenOpPunt(52.10001, 5.85001, ['natura2000', 'nnn'], { fetchFn });
  assert.equal(n, voor, 'zelfde plek (±10 m): geen nieuw verzoek');
  assert.equal((await OMG.gebiedenOpPunt('', '', ['nnn'], { fetchFn })).nnn, null);
});

test('controleerObjecten + samenvatPerGebied: objecten per gebied', async () => {
  OMG._wisCache();
  const fetchFn = async (url) => ({ ok: true, json: async () => ({ features: url.includes('natura2000') && new URL(url).searchParams.get('bbox').startsWith('52.0') ? [{ properties: { naamN2K: 'Veluwe', beschermin: 'HR' } }] : [] }) });
  const stappen = [];
  const r = await OMG.controleerObjecten([{ id: 'a', lat: 52.1, lng: 5.8 }, { id: 'b', lat: 52.1, lng: 5.9 }, { id: 'c', lat: 53.2, lng: 6.5 }], OMG.NATUUR_LAGEN, { fetchFn, tegelijk: 2, voortgang: (x) => stappen.push(x) });
  assert.equal(r.size, 3);
  assert.deepEqual(stappen.sort(), [1, 2, 3]);
  const s = OMG.samenvatPerGebied(r);
  assert.deepEqual(s.perLaag.natura2000.map((g) => [g.naam, g.objecten.sort()]), [['Veluwe', ['a', 'b']]]);
  assert.equal(s.perLaag.nnn.length, 0);
  assert.equal(s.onbekend, 0);
  assert.deepEqual(s.mislukt, []);
  const deels = OMG.samenvatPerGebied(new Map([['x', { natura2000: [], nnn: null, wetlands: [], grondwater: [] }], ['y', { natura2000: null, nnn: null, wetlands: null, grondwater: null }]]));
  assert.equal(deels.onbekend, 1, 'alleen y is helemaal onbekend');
  assert.deepEqual(deels.mislukt, ['natura2000', 'nnn', 'wetlands', 'grondwater']);
});
