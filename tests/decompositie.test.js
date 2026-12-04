import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../js/decompositie.js';

test('lijst-indeling met ouders, eenheid en GIS-code', () => {
  const { knopen, fouten, indeling } = D.leesDecompositie(D.SJABLOON);
  assert.equal(indeling, 'lijst');
  assert.deepEqual(fouten, []);
  assert.deepEqual(D.telling(knopen), { systeemdeel: 1, object: 1, element: 2, bouwdeel: 4 });
  const idx = D.index(knopen);
  const dek = knopen.find((k) => k.naam === 'Brugdek');
  assert.equal(dek.hoeveelheid, 240);
  assert.equal(D.pad(idx, dek.id).map((k) => k.niveau).join('>'), 'systeemdeel>object>element>bouwdeel');
  const obj = knopen.find((k) => k.niveau === 'object');
  assert.equal(D.bouwdelenOnder(idx, obj.id).length, 4);
  assert.equal(D.bouwdelenOnder(idx, dek.id).length, 1);
});

test('ids blijven gelijk bij opnieuw inlezen', () => {
  const a = D.leesDecompositie(D.SJABLOON).knopen.map((k) => k.id);
  const b = D.leesDecompositie(D.SJABLOON).knopen.map((k) => k.id);
  assert.deepEqual(a, b);
  assert.equal(new Set(a).size, a.length);
});

test('fouten in lijst-indeling', () => {
  const { knopen, fouten } = D.leesDecompositie([
    ['Code', 'Naam', 'Niveau', 'Bovenliggende code'],
    ['O1', 'Gemaal', 'object', ''],
    ['B1', 'Pomp', 'bouwdeel', 'O1'],
    ['E1', 'Werktuigbouw', 'element', 'XX'],
    ['Z', 'Raar', 'iets', ''],
  ]);
  assert.equal(knopen.length, 1);
  assert.equal(fouten.length, 3);
});

test('kolommen-indeling Object/Element/Bouwdeel', () => {
  const { knopen, fouten, indeling } = D.leesDecompositie([
    ['Objectcode', 'Object', 'Element', 'Bouwdeel', 'Eenheid', 'Hoeveelheid', 'GIS code'],
    ['KW1', 'Brug', 'Onderbouw', 'Landhoofd', 'st', '2', 'G1'],
    ['KW1', 'Brug', 'Onderbouw', 'Pijler', 'st', '3', ''],
    ['KW1', 'Brug', 'Bovenbouw', 'Dek', 'm2', '120,5', ''],
    ['', '', 'Wees', '', '', '', ''],
  ]);
  assert.equal(indeling, 'kolommen');
  assert.equal(fouten.length, 1);
  assert.deepEqual(D.telling(knopen), { systeemdeel: 0, object: 1, element: 2, bouwdeel: 3 });
  assert.equal(knopen.find((k) => k.naam === 'Dek').hoeveelheid, 120.5);
  assert.equal(knopen.find((k) => k.naam === 'Landhoofd').gis, 'G1');
});

test('csv lezen', () => {
  const r = D.leesCsvTekst('﻿Code;Naam;Niveau\r\nA;"Brug; oud";object\r\n');
  assert.deepEqual(r[1], ['A', 'Brug; oud', 'object']);
});

test('koppelen op code', () => {
  const { knopen } = D.leesDecompositie(D.SJABLOON);
  const lh = knopen.find((k) => k.naam === 'Landhoofd noord');
  const m = D.koppelOpCode(knopen, [{ id: 'a', code: 'kw-001-lh-n' }, { id: 'b', code: 'KW-001' }, { id: 'c', code: 'X' }, { id: 'd', code: 'KW-001', decomp: lh.id }]);
  assert.equal(m.get('a'), lh.id);
  assert.equal(knopen.find((k) => k.id === m.get('b')).niveau, 'object');
  assert.equal(m.has('c'), false);
  assert.equal(m.has('d'), false);
});

test('scores alleen per bouwdeel', () => {
  const i = {
    status: 'afgerond', datum: '2026-05-01', id: 'i1',
    bouwdelen: [{ id: 'b1' }, { id: 'b2' }, { id: 'b3', nietGeinspecteerd: true, reden: 'onder water' }],
    gebreken: [{ bouwdeelId: 'b1', conditieHandmatig: 4 }, { bouwdeelId: 'b1', conditieHandmatig: 2 }],
  };
  const s = D.bouwdeelScores(i);
  assert.deepEqual(s.map((b) => b.score), [4, 1, null]);
  assert.deepEqual(D.scoreVerdeling(i), { 1: 1, 2: 0, 3: 0, 4: 1, 5: 0, 6: 0, niet: 1 });
  assert.equal(D.perBouwdeel(i), true);
  assert.equal(D.perBouwdeel({ gebreken: [] }), false);
  const later = { ...i, id: 'i2', datum: '2026-09-01', bouwdelen: [{ id: 'b1' }], gebreken: [] };
  const l = D.laatsteBouwdeelScores([later, i]);
  assert.equal(l.get('b1').score, 1);
  assert.equal(l.get('b2').score, 1);
  assert.equal(l.has('b3'), false);
});

test('export naar regels is weer in te lezen', () => {
  const { knopen } = D.leesDecompositie(D.SJABLOON);
  const terug = D.leesDecompositie(D.naarRegels(knopen));
  assert.deepEqual(terug.fouten, []);
  assert.deepEqual(terug.knopen.map((k) => k.id).sort(), knopen.map((k) => k.id).sort());
});

test('bijwerken op een code die hetzelfde is gebleven', () => {
  const oud = D.leesDecompositie(D.SJABLOON).knopen;
  const regels = D.SJABLOON.map((r) => [...r]);
  regels[4][1] = 'Landhoofd noordzijde';          // naam gewijzigd
  regels[7][5] = 260;                              // hoeveelheid gewijzigd
  regels.splice(8, 1);                             // Leuning vervalt
  regels.push(['KW-001.2.3', 'Voegovergang', 'Bouwdeel', 'KW-001.2', 'm1', 12, '']);
  const nieuw = D.leesDecompositie(regels).knopen;
  const r = D.bijwerken(oud, nieuw, 'code');
  assert.equal(r.ongewijzigd, 5);
  assert.deepEqual(r.gewijzigd.map((g) => `${g.knoop.code}:${g.velden.join('+')}`).sort(), ['KW-001.1.1:naam', 'KW-001.2.1:hoeveelheid']);
  assert.deepEqual(r.toegevoegd.map((k) => k.naam), ['Voegovergang']);
  assert.deepEqual(r.vervallen.map((k) => k.naam), ['Leuning']);
  const lh = oud.find((k) => k.code === 'KW-001.1.1');
  assert.equal(r.knopen.find((k) => k.code === 'KW-001.1.1').id, lh.id);
  const ids = new Set(r.knopen.map((k) => k.id));
  assert.ok(r.knopen.every((k) => !k.ouder || ids.has(k.ouder)));
});

test('bijwerken op GIS-code behoudt id bij gewijzigde code', () => {
  const oud = D.leesDecompositie(D.SJABLOON).knopen;
  const regels = D.SJABLOON.map((r) => [...r]);
  regels[4][0] = 'NIEUW-1';
  const nieuw = D.leesDecompositie(regels.map((r, i) => (i === 4 ? [r[0], r[1], r[2], 'KW-001.1', r[4], r[5], r[6]] : r))).knopen;
  const lh = oud.find((k) => k.gis === 'KW-001-LH-N');
  const r = D.bijwerken(oud, nieuw, 'gis');
  const k = r.knopen.find((x) => x.gis === 'KW-001-LH-N');
  assert.equal(k.id, lh.id);
  assert.ok(r.gewijzigd.some((g) => g.knoop.id === lh.id && g.velden.includes('code')));
});

test('kolommen vergelijken', () => {
  const v = D.vergelijkKolommen(['Code', 'Naam', 'Niveau', 'Bovenliggende code'], ['code', 'Naam', 'Niveau', 'Ouder', 'Extra']);
  assert.deepEqual(v.ontbreekt, ['Bovenliggende code']);
  assert.deepEqual(v.extra, ['Ouder', 'Extra']);
});

test('aanpassen, toevoegen en verwijderen', () => {
  let kn = D.leesDecompositie(D.SJABLOON).knopen;
  const dek = kn.find((k) => k.naam === 'Brugdek');
  assert.ok(D.pasKnoopAan(kn, dek.id, { code: 'KW-001.2.2' }).fout);
  kn = D.pasKnoopAan(kn, dek.id, { naam: 'Brugdek (beton)', hoeveelheid: 250 }).knopen;
  assert.equal(kn.find((k) => k.id === dek.id).naam, 'Brugdek (beton)');
  const el = kn.find((k) => k.naam === 'Bovenbouw');
  const r = D.voegKnoopToe(kn, el.id, { naam: 'Voeg', code: 'KW-001.2.9' }, 'x1');
  assert.equal(r.knoop.niveau, 'bouwdeel');
  assert.ok(D.voegKnoopToe(r.knopen, 'x1', { naam: 'Te diep' }, 'x2').fout);
  assert.equal(D.voegKnoopToe(r.knopen, null, { naam: 'Gemaal' }, 'x3').knoop.niveau, 'object');
  const w = D.verwijderKnoop(r.knopen, el.id);
  assert.equal(w.weg.size, 4);
  assert.equal(D.telling(w.knopen).bouwdeel, 2);
});

test('werkboek met tabbladen per niveau', () => {
  const bladen = [
    { naam: 'Objecten', regels: [['Objectcode', 'Naam'], ['EP2', 'Europoortkering 2'], ['EP3', 'Europoortkering 3']] },
    { naam: 'Elementen', regels: [['Elementcode', 'Element', 'Objectcode'], ['EP2-D1', 'Europoortkering 2 sectie D1', 'EP2'], ['EP2-D2', 'Europoortkering 2 sectie D2', 'Europoortkering 2']] },
    { naam: 'Bouwdelen', regels: [['Bouwdeelcode', 'Bouwdeel', 'Elementcode', 'Eenheid', 'Hoeveelheid'], ['B1', 'Bekleding', 'EP2-D1', 'm2', '120'], ['B2', 'Kruin', 'EP2-D2', 'm1', '40'], ['B3', 'Teen', 'XX', '', '']] },
    { naam: 'Blad2', regels: [['iets'], ['anders']] },
  ];
  const r = D.leesBladen(bladen);
  assert.equal(r.indeling, 'tabbladen');
  assert.deepEqual(D.telling(r.knopen), { systeemdeel: 0, object: 2, element: 2, bouwdeel: 2 });
  assert.equal(r.fouten.length, 1);
  assert.match(r.fouten[0], /Tabblad "Bouwdelen", regel 4/);
  assert.deepEqual(r.bladen.map((b) => [b.naam, b.niveau, b.rijen, b.gebruikt]), [['Objecten', 'object', 2, true], ['Elementen', 'element', 2, true], ['Bouwdelen', 'bouwdeel', 3, true], ['Blad2', null, 0, false]]);
  const idx = D.index(r.knopen);
  const b2 = r.knopen.find((k) => k.code === 'B2');
  assert.equal(D.pad(idx, b2.id).map((k) => k.code).join('>'), 'EP2>EP2-D2>B2');
  assert.ok(r.kop.includes('Bouwdelen › Bouwdeelcode'));
});

test('werkboek met één blad met de hele decompositie', () => {
  const r = D.leesBladen([{ naam: 'Info', regels: [['Toelichting']] }, { naam: 'Decompositie', regels: D.SJABLOON }]);
  assert.equal(r.indeling, 'lijst');
  assert.equal(r.knopen.length, 8);
  assert.deepEqual(r.bladen.map((b) => b.gebruikt), [false, true]);
});

test('standaard het tabblad Bouwdelen met alle codes; namen uit de andere tabbladen', () => {
  const r = D.leesBladen([
    { naam: 'Objecten', regels: [['Objectcode', 'Naam'], ['EPK2', 'Europoortkering 2']] },
    { naam: 'Elementen', regels: [['Elementcode', 'Naam'], ['EPK2-D1', 'Europoortkering 2 sectie D1']] },
    { naam: 'Bouwdelen', regels: [['Objectcode', 'Elementcode', 'Bouwdeelcode', 'Bouwdeel', 'Eenheid', 'Hoeveelheid'],
      ['EPK2', 'EPK2-D1', 'B1', 'Steenbekleding', 'm2', '1200'], ['EPK2', 'EPK2-D1', 'B2', 'Kruin', 'm1', '300'], ['EPK2', 'EPK2-D2', 'B3', 'Teen', '', '']] },
    { naam: 'Blad2', regels: [['x']] },
  ]);
  assert.equal(r.indeling, 'tabblad-bouwdelen');
  assert.deepEqual(D.telling(r.knopen), { systeemdeel: 0, object: 1, element: 2, bouwdeel: 3 });
  assert.equal(r.knopen.find((k) => k.code === 'EPK2').naam, 'Europoortkering 2');
  assert.equal(r.knopen.find((k) => k.code === 'EPK2-D1').naam, 'Europoortkering 2 sectie D1');
  assert.equal(r.knopen.find((k) => k.code === 'EPK2-D2').naam, 'EPK2-D2');
  assert.equal(r.knopen.find((k) => k.code === 'B1').hoeveelheid, 1200);
  assert.deepEqual(r.bladen.map((b) => [b.naam, b.gebruikt, b.rol]), [['Objecten', false, 'namen'], ['Elementen', false, 'namen'], ['Bouwdelen', true, 'decompositie'], ['Blad2', false, '']]);
  assert.ok(r.kop.every((k) => k.startsWith('Bouwdelen › ')));
});

test('kolommen: losse kolom Code is de bouwdeelcode', () => {
  const r = D.leesDecompositie([['Object', 'Element', 'Bouwdeel', 'Code'], ['Brug', 'Onderbouw', 'Landhoofd', 'B-01']]);
  assert.equal(r.knopen.find((k) => k.niveau === 'bouwdeel').code, 'B-01');
});

test('tabbladen zonder codes: verwijzen op naam', () => {
  const r = D.leesBladen([
    { naam: 'Objecten', regels: [['Object'], ['Europoortkering 2']] },
    { naam: 'Elementen', regels: [['Element', 'Object'], ['Europoortkering 2 sectie D1', 'Europoortkering 2']] },
    { naam: 'Bouwdelen', regels: [['Bouwdeel', 'Element'], ['Bekleding', 'Europoortkering 2 sectie D1']] },
  ]);
  assert.deepEqual(r.fouten, []);
  assert.deepEqual(D.telling(r.knopen), { systeemdeel: 0, object: 1, element: 1, bouwdeel: 1 });
});

test('ruime herkenning van kolomnamen (ID, nummer, omschrijving, type)', () => {
  // Tabbladen per niveau met afwijkende koppen
  const r = D.leesBladen([
    { naam: 'Objecten', regels: [['Object ID', 'Objectnaam'], ['O1', 'Europoortkering 2 sectie D1']] },
    { naam: 'Elementen', regels: [['Element ID', 'Elementtype', 'Object ID'], ['E1', 'Bekleding', 'O1'], ['E2', 'Kruin', 'O1']] },
    { naam: 'Bouwdelen', regels: [['Bouwdeelnummer', 'Omschrijving', 'Element ID'], ['B1', 'Steen', 'E1'], ['B2', 'Gras', 'E2']] },
  ]);
  assert.deepEqual(D.telling(r.knopen), { systeemdeel: 0, object: 1, element: 2, bouwdeel: 2 });
  assert.match(r.bladen[1].herkend, /hoort bij object: Object ID/);
  // Tabblad Bouwdelen met de hele keten en afwijkende koppen
  const b = D.leesBladen([
    { naam: 'Objecten', regels: [['Object nr', 'Omschrijving'], ['O1', 'Europoortkering 2 sectie D1']] },
    { naam: 'Bouwdelen', regels: [['Object nr', 'Element nr', 'Omschrijving element', 'Bouwdeel nr', 'Omschrijving bouwdeel'],
      ['O1', 'E1', 'Bekleding', 'B1', 'Steen'], ['O1', 'E2', 'Kruin', 'B2', 'Gras']] },
  ]);
  assert.equal(b.indeling, 'tabblad-bouwdelen');
  assert.deepEqual(D.telling(b.knopen), { systeemdeel: 0, object: 1, element: 2, bouwdeel: 2 });
  assert.equal(b.knopen.find((k) => k.code === 'E1').naam, 'Bekleding');
  assert.equal(b.knopen.find((k) => k.code === 'O1').naam, 'Europoortkering 2 sectie D1');
  // Lijst-indeling blijft ongemoeid
  assert.equal(D.leesDecompositie(D.SJABLOON).knopen.length, 8);
});

test('koppelen op een gekozen kolom', () => {
  const kn = D.leesDecompositie(D.SJABLOON).knopen; // KW-001.1.1 heeft GIS-code KW-001-LH-N
  const lh = kn.find((k) => k.code === 'KW-001.1.1');
  const dek = kn.find((k) => k.naam === 'Brugdek');
  const objecten = [
    { id: 'a', code: 'X1', naam: 'Brugdek', kenmerken: { decomp_id: 'kw-001.1.1' }, laagId: 'L1' },
    { id: 'b', code: 'X2', naam: 'Iets', kenmerken: { decomp_id: 'KW-001.2.1' }, laagId: 'L1' },
    { id: 'c', code: 'X3', naam: 'Leuning', kenmerken: {}, laagId: 'L2' },
    { id: 'd', code: 'X4', naam: 'Onbekend', kenmerken: { decomp_id: 'ZZZ' }, laagId: 'L1', decomp: lh.id },
  ];
  // kenmerk vergelijken met de code
  let r = D.koppelOpKolom(kn, objecten, { kolom: 'kenmerk:decomp_id', veld: 'code' });
  assert.equal(r.wijzigingen.get('a'), lh.id);
  assert.equal(r.wijzigingen.get('b'), dek.id);
  assert.equal(r.zonderWaarde, 1);
  assert.deepEqual(r.zonderMatch.map((o) => o.id), ['d']);
  // naam vergelijken, alleen bouwdelen, alleen laag L1
  r = D.koppelOpKolom(kn, objecten, { kolom: 'naam', veld: 'naam', niveau: 'bouwdeel', laag: 'L1' });
  assert.deepEqual([...r.wijzigingen.keys()], ['a']);
  // bestaande koppeling niet overschrijven, wel als gevraagd
  const o2 = [{ id: 'e', code: 'KW-001-LH-N', decomp: dek.id }];
  r = D.koppelOpKolom(kn, o2, { kolom: 'code', veld: 'gis' });
  assert.equal(r.anders.length, 1);
  assert.equal(r.wijzigingen.size, 0);
  r = D.koppelOpKolom(kn, o2, { kolom: 'code', veld: 'gis', overschrijven: true });
  assert.equal(r.wijzigingen.get('e'), lh.id);
  // dubbele waarden worden niet gekoppeld
  r = D.koppelOpKolom(kn, [{ id: 'f', code: 'z', naam: 'Steenbekleding' }], { kolom: 'naam', veld: 'naam' });
  assert.equal(r.wijzigingen.size, 0);
});

test('alle kolommen worden per onderdeel bewaard en zijn te gebruiken bij koppelen', () => {
  // lijst
  const l = D.leesDecompositie([['Code', 'Naam', 'Niveau', 'Bovenliggende code', 'Beheerder', 'Vak ID'], ['O1', 'Brug', 'object', '', 'Gemeente', ''], ['B1', 'Dek', 'bouwdeel', 'E1', '', 'V-9'], ['E1', 'Boven', 'element', 'O1', '', '']]);
  assert.equal(l.knopen.find((k) => k.code === 'O1').kenmerken.Beheerder, 'Gemeente');
  assert.equal(l.knopen.find((k) => k.code === 'B1').kenmerken['Vak ID'], 'V-9');
  // kolommen: per niveau verdeeld, rest bij het bouwdeel
  const c = D.leesDecompositie([['Objectcode', 'Object GUID', 'Elementcode', 'Bouwdeelcode', 'Bouwdeel', 'Vak ID'], ['O1', 'g-1', 'E1', 'B1', 'Dek', 'V-1'], ['O1', 'g-1', 'E1', 'B2', 'Leuning', 'V-2']]);
  assert.deepEqual(c.knopen.find((k) => k.code === 'O1').kenmerken, { Objectcode: 'O1', 'Object GUID': 'g-1' });
  assert.equal(c.knopen.find((k) => k.code === 'B2').kenmerken['Vak ID'], 'V-2');
  assert.ok(!('Vak ID' in c.knopen.find((k) => k.code === 'E1').kenmerken));
  assert.deepEqual(D.decompKolommen(c.knopen, 'bouwdeel').map(([h]) => h).sort(), ['Bouwdeel', 'Bouwdeelcode', 'Vak ID']);
  // koppelen op een kolom uit de decompositie
  const r = D.koppelOpKolom(c.knopen, [{ id: 'x', code: 'GIS-1', kenmerken: { vak: 'v 2' } }], { kolom: 'kenmerk:vak', veld: 'kenmerk:Vak ID' });
  assert.equal(c.knopen.find((k) => k.id === r.wijzigingen.get('x')).code, 'B2');
  assert.equal(D.knoopWaarde(c.knopen.find((k) => k.code === 'B1'), 'kenmerk:Vak ID'), 'V-1');
  // tabbladen: kolommen uit Objecten komen bij het object
  const t = D.leesBladen([
    { naam: 'Objecten', regels: [['Objectcode', 'Naam', 'Beheerder'], ['O1', 'Brug', 'Gemeente']] },
    { naam: 'Bouwdelen', regels: [['Objectcode', 'Elementcode', 'Bouwdeelcode', 'Bouwdeel'], ['O1', 'E1', 'B1', 'Dek']] },
  ]);
  assert.equal(t.knopen.find((k) => k.code === 'O1').kenmerken.Beheerder, 'Gemeente');
});

test('systeemdeel: optionele groepering boven de objecten', () => {
  // lijst: object onder een systeemdeel én een object zonder systeemdeel
  const l = D.leesDecompositie([
    ['Code', 'Naam', 'Niveau', 'Bovenliggende code'],
    ['SD1', 'Kunstwerken', 'Systeemdeel', ''], ['O1', 'Brug', 'object', 'SD1'], ['E1', 'Dek', 'element', 'O1'], ['B1', 'Asfalt', 'bouwdeel', 'E1'],
    ['O2', 'Gemaal', 'object', ''], ['O3', 'Fout', 'object', 'E1'],
  ]);
  assert.deepEqual(D.telling(l.knopen), { systeemdeel: 1, object: 2, element: 1, bouwdeel: 1 });
  assert.equal(l.fouten.length, 1);
  const idx = D.index(l.knopen);
  const sd = l.knopen.find((k) => k.code === 'SD1');
  assert.equal(D.bouwdelenOnder(idx, sd.id).length, 1);
  assert.equal(D.padTekst(idx, l.knopen.find((k) => k.code === 'B1').id), 'SD1 Kunstwerken › O1 Brug › E1 Dek › B1 Asfalt');
  assert.equal(l.knopen.find((k) => k.code === 'O2').ouder, null);
  // kolommen: systeemdeel optioneel per regel
  const k = D.leesDecompositie([
    ['Systeemdeelcode', 'Systeemdeel', 'Objectcode', 'Object', 'Element', 'Bouwdeel'],
    ['SD-V', 'Verharding', 'W1', 'Weg 1', 'Rijbaan', 'Asfalt'],
    ['SD-V', 'Verharding', 'W2', 'Weg 2', 'Rijbaan', 'Klinkers'],
    ['', '', 'G1', 'Gemaal', 'Pomp', 'Motor'],
  ]);
  assert.deepEqual(k.fouten, []);
  assert.deepEqual(D.telling(k.knopen), { systeemdeel: 1, object: 3, element: 3, bouwdeel: 3 });
  assert.equal(k.knopen.filter((x) => x.niveau === 'object' && !x.ouder).length, 1);
  assert.match(D.herkendeKolommen(['Systeemdeelcode', 'Systeemdeel', 'Object']), /^systeemdeel: Systeemdeelcode \+ Systeemdeel/);
  assert.doesNotMatch(D.herkendeKolommen(['Object', 'Element']), /systeemdeel/);
  // tabbladen: Systeemdelen + Objecten met verwijzing
  const t = D.leesBladen([
    { naam: 'Systeemdelen', regels: [['Systeemdeelcode', 'Naam'], ['SD1', 'Waterkeringen']] },
    { naam: 'Objecten', regels: [['Objectcode', 'Naam', 'Systeemdeelcode'], ['O1', 'Dijk', 'SD1'], ['O2', 'Los', '']] },
    { naam: 'Elementen', regels: [['Elementcode', 'Naam', 'Objectcode'], ['E1', 'Bekleding', 'O1']] },
  ]);
  assert.deepEqual(t.fouten, []);
  assert.deepEqual(D.telling(t.knopen), { systeemdeel: 1, object: 2, element: 1, bouwdeel: 0 });
  assert.equal(t.knopen.find((x) => x.code === 'O1').ouder, t.knopen.find((x) => x.code === 'SD1').id);
  // tabblad Bouwdelen met de hele keten, namen uit Systeemdelen
  const b = D.leesBladen([
    { naam: 'Systeemdelen', regels: [['Systeemdeelcode', 'Naam'], ['SD1', 'Waterkeringen']] },
    { naam: 'Bouwdelen', regels: [['Systeemdeelcode', 'Objectcode', 'Elementcode', 'Bouwdeelcode', 'Bouwdeel'], ['SD1', 'O1', 'E1', 'B1', 'Steen']] },
  ]);
  assert.equal(b.indeling, 'tabblad-bouwdelen');
  assert.equal(b.knopen.find((x) => x.code === 'SD1').naam, 'Waterkeringen');
  // toevoegen: systeemdeel bovenaan, object eronder
  const v = D.voegKnoopToe([], null, { naam: 'Groen', code: 'SD-G' }, 's1', 'systeemdeel');
  assert.equal(v.knoop.niveau, 'systeemdeel');
  assert.equal(D.voegKnoopToe(v.knopen, 's1', { naam: 'Park', code: 'P1' }, 'o1').knoop.niveau, 'object');
  assert.equal(D.KIND_NIVEAU.systeemdeel, 'object');
});

test('systeemdelen uit een zelf gekozen kolom', () => {
  const res = D.leesDecompositie([
    ['Objectcode', 'Object', 'Element', 'Bouwdeel', 'Areaal', 'Areaalnaam'],
    ['W1', 'Weg 1', 'Rijbaan', 'Asfalt', 'VH', 'Verharding'],
    ['W1', 'Weg 1', 'Berm', 'Gras', 'GR', 'Groen'],
    ['W2', 'Weg 2', 'Rijbaan', 'Klinkers', 'VH', 'Verharding'],
    ['G1', 'Gemaal', 'Pomp', 'Motor', '', ''],
  ]);
  assert.equal(D.telling(res.knopen).systeemdeel, 0);
  const r = D.zetSysteemdelen(res, { kolom: 'Areaal', naam: 'Areaalnaam' });
  assert.deepEqual(D.telling(r.knopen), { systeemdeel: 1, object: 3, element: 4, bouwdeel: 4 });
  assert.deepEqual(r.systeemdelen, [{ code: 'VH', naam: 'Verharding', objecten: 2 }]);
  assert.equal(r.zonderSysteemdeel, 1);
  assert.match(r.fouten.at(-1), /1 object heeft meer dan één waarde in de kolom "Areaal"/);
  const idx = D.index(r.knopen);
  assert.equal(D.padTekst(idx, r.knopen.find((k) => k.naam === 'Klinkers').id), 'VH Verharding › W2 Weg 2 › Rijbaan › Klinkers');
  // ids van de objecten blijven gelijk, zodat koppelingen behouden blijven
  assert.deepEqual(r.knopen.filter((k) => k.niveau === 'object').map((k) => k.id), res.knopen.filter((k) => k.niveau === 'object').map((k) => k.id));
  // geen systeemdelen, en automatisch laat alles ongemoeid
  const met = D.leesDecompositie(D.SJABLOON);
  const geen = D.zetSysteemdelen(met, { kolom: '-' });
  assert.equal(D.telling(geen.knopen).systeemdeel, 0);
  assert.ok(geen.knopen.filter((k) => k.niveau === 'object').every((k) => !k.ouder));
  assert.equal(D.zetSysteemdelen(met, { kolom: '' }), met);
});

test('bijwerken: onderdelen zonder code worden herkend op hun vaste id', () => {
  const regels = [['Objectcode', 'Object', 'Element', 'Bouwdeel'], ['W1', 'Weg 1', 'Rijbaan', 'Asfalt'], ['W1', 'Weg 1', 'Berm', 'Gras']];
  const oud = D.leesDecompositie(regels).knopen;
  const r = D.bijwerken(oud, D.leesDecompositie([...regels, ['W1', 'Weg 1', 'Berm', 'Struiken']]).knopen, 'code');
  assert.equal(r.ongewijzigd, 5);
  assert.deepEqual(r.toegevoegd.map((k) => k.naam), ['Struiken']);
  assert.deepEqual(r.vervallen, []);
});

test('versies: definitief maken, concept na wijziging, werkpakketten gebruiken de definitieve boom', () => {
  let dec = { knopen: D.leesDecompositie(D.SJABLOON).knopen, bestand: 'a.csv' };
  assert.deepEqual(D.versieStatus(dec), { versie: null, op: '', door: '', concept: true, leeg: false });
  assert.equal(D.definitieveBoom(dec), null);
  dec = D.maakDefinitief(dec, { op: '2026-11-16T10:00:00Z', door: 'a@b.nl' });
  assert.equal(D.versieStatus(dec).versie, 1);
  assert.equal(D.versieStatus(dec).concept, false);
  // wijziging na v1: concept, maar werkpakketten zien nog v1
  const dek = dec.knopen.find((k) => k.naam === 'Brugdek');
  dec = { ...dec, knopen: D.pasKnoopAan(dec.knopen, dek.id, { naam: 'Brugdek (beton)' }).knopen };
  assert.equal(D.versieStatus(dec).concept, true);
  assert.equal(D.definitieveBoom(dec).knopen.find((k) => k.id === dek.id).naam, 'Brugdek');
  dec = D.maakDefinitief(dec, { door: 'a@b.nl' });
  assert.equal(D.definitieveBoom(dec).versie, 2);
  assert.deepEqual(dec.versies.map((v) => v.versie), [1, 2]);
  assert.equal(dec.versies[1].telling.bouwdeel, 4);
  // deelboom
  const idx = D.index(dec.knopen);
  const obj = dec.knopen.find((k) => k.niveau === 'object');
  assert.equal(D.deelboom(idx, obj.id).size, 7);
});

test('vrije koppeling: meerdere onderdelen per GIS-vlak', () => {
  const kn = D.leesDecompositie(D.SJABLOON).knopen;
  const idx = D.index(kn);
  const bd = kn.filter((k) => k.niveau === 'bouwdeel');
  const [a, b] = bd;
  // Twee decompositieregels met dezelfde koppelwaarde → met "meerdere" beide aan één vlak
  const kn2 = kn.map((k) => (k.id === a.id || k.id === b.id ? { ...k, kenmerken: { ...k.kenmerken, vlak: 'V-1' } } : k));
  const o = [{ id: 'v', code: 'V-1', kenmerken: { vlak: 'v-1' } }];
  let r = D.koppelOpKolom(kn2, o, { kolom: 'kenmerk:vlak', veld: 'kenmerk:vlak' });
  assert.equal(r.wijzigingen.size, 0, 'standaard: dubbel niet koppelen');
  r = D.koppelOpKolom(kn2, o, { kolom: 'kenmerk:vlak', veld: 'kenmerk:vlak', meerdere: true });
  assert.deepEqual(r.wijzigingen.get('v'), [a.id, b.id]);
  assert.equal(r.meervoudig.length, 1);
  const obj = { id: 'v', ...D.koppelVelden(r.wijzigingen.get('v')) };
  assert.deepEqual(D.knoopIdsVan(obj), [a.id, b.id]);
  assert.deepEqual(D.bouwdelenVanObject(idx, obj).map((x) => x.id), [a.id, b.id]);
  assert.equal(D.koppelOpKolom(kn2, [obj], { kolom: 'kenmerk:vlak', veld: 'kenmerk:vlak', meerdere: true }).alGoed, 0, 'kenmerk ontbreekt op obj');
  assert.equal(D.koppelOpKolom(kn2, [{ ...obj, kenmerken: { vlak: 'V-1' } }], { kolom: 'kenmerk:vlak', veld: 'kenmerk:vlak', meerdere: true }).alGoed, 1);
  // Handmatig wisselen
  const w = D.wisselKoppeling(obj, a.id);
  assert.deepEqual(D.knoopIdsVan(w), [b.id]);
  assert.deepEqual(D.knoopIdsVan(D.wisselKoppeling(w, a.id)), [b.id, a.id]);
  assert.deepEqual(D.koppelVelden(''), { decomp: '', decompMeer: [] });
  assert.equal(D.objectenPerKnoop([obj]).get(b.id).length, 1);
});

test('bouwdelen zonder GIS-vlak op x/y als punt', () => {
  const kn = D.leesDecompositie([
    ['Objectcode', 'Object', 'Elementcode', 'Element', 'Bouwdeelcode', 'Bouwdeel', 'X', 'Y'],
    ['O1', 'Brug', 'E1', 'Dek', 'B1', 'Dekplaat', '155000', '463000'],
    ['O1', 'Brug', 'E1', 'Dek', 'B2', 'Voeg', '', ''],
    ['O1', 'Brug', 'E2', 'Leuning', 'B3', 'Hek', '5,12', '52,1'],
    ['O2', 'Duiker', 'E3', 'Wand', 'B4', 'Wand', '160000', '470000'],
  ]).knopen;
  const b = (code) => kn.find((k) => k.code === code);
  assert.deepEqual(D.knoopPositie(b('B1')), { lat: 52.15517, lng: 5.387206 });
  assert.deepEqual(D.knoopPositie(b('B3')), { lat: 52.1, lng: 5.12 });
  assert.equal(D.knoopPositie(b('B2')), null);
  // O2 hangt aan een GIS-vlak → B4 is gedekt
  const objecten = [{ id: 'g', code: 'G', decomp: kn.find((k) => k.code === 'O2').id }];
  const z = D.bouwdelenZonderGis(kn, objecten);
  assert.deepEqual(z.metXY.map((x) => x.knoop.code), ['B1', 'B3']);
  assert.deepEqual(z.zonderXY.map((k) => k.code), ['B2']);
  assert.equal(z.gedekt, 1);
  const p = D.xyPunten({ knopen: kn, objecten, projectId: 'p', nu: 't' });
  assert.equal(p.nieuw.length, 2);
  assert.equal(p.nieuw[0].decomp, b('B1').id);
  assert.equal(p.nieuw[0].decompXY, true);
  assert.match(p.nieuw[0].locatie, /Brug/);
  // Opnieuw: niets nieuw; B1 krijgt een GIS-vlak → punt weg
  const alles = [...objecten, ...p.nieuw];
  assert.equal(D.xyPunten({ knopen: kn, objecten: alles, projectId: 'p' }).nieuw.length, 0);
  const p2 = D.xyPunten({ knopen: kn, objecten: [...alles, { id: 'h', code: 'H', decomp: b('B1').id }], projectId: 'p' });
  assert.deepEqual(p2.weg.map((o) => o.decomp), [b('B1').id]);
});

test('x/y-kolommen zelf kiezen en versienummer bij definitief maken', () => {
  const kn = D.leesDecompositie([
    ['Objectcode', 'Object', 'Elementcode', 'Element', 'Bouwdeelcode', 'Bouwdeel', 'Oost RD', 'Noord RD'],
    ['O1', 'Brug', 'E1', 'Dek', 'B1', 'Dekplaat', '155000', '463000'],
  ]).knopen;
  const b1 = kn.find((k) => k.code === 'B1');
  assert.equal(D.knoopPositie(b1), null, 'onbekende kolomnamen: niet automatisch');
  assert.deepEqual(D.xyKolommenHerkend(['Oost RD', 'Noord RD']), { x: '', y: '' });
  assert.deepEqual(D.xyKolommenHerkend(['Naam', 'X', 'Y']), { x: 'X', y: 'Y' });
  assert.deepEqual(D.knoopPositie(b1, { x: 'Oost RD', y: 'Noord RD' }), { lat: 52.15517, lng: 5.387206 });
  assert.equal(D.bouwdelenZonderGis(kn, [], { x: 'Oost RD', y: 'Noord RD' }).metXY.length, 1);
  const dec = { knopen: kn };
  const v1 = D.maakDefinitief(dec, { versie: 5, opmerking: 'levering opdrachtgever' });
  assert.equal(v1.definitief.versie, 5);
  assert.equal(v1.versies[0].opmerking, 'levering opdrachtgever');
  assert.equal(D.volgendeVersie(v1), 6);
  assert.equal(D.maakDefinitief(v1, { versie: 2 }).definitief.versie, 6, 'lager dan eerder → volgende');
  assert.equal(D.maakDefinitief(dec).definitief.versie, 1);
});

test('0/0 en coördinaten buiten Nederland tellen als zonder coördinaat', () => {
  assert.equal(D.positieUit(0, 0), null);
  assert.equal(D.positieUit(2.35, 48.85), null, 'Parijs');
  assert.equal(D.positieUit(13.4, 52.5), null, 'Berlijn');
  assert.equal(D.positieUit(155000, 0), null, 'y ontbreekt (0)');
  assert.ok(D.positieUit(5.12, 52.09), 'Utrecht in graden');
  assert.ok(D.positieUit(136500, 455800), 'Utrecht in RD');
  const k = (x, y) => ({ id: x + '-' + y, niveau: 'bouwdeel', code: 'B', naam: 'B', ouder: null, kenmerken: { X: x, Y: y } });
  assert.equal(D.knoopPositie(k('0', '0')), null);
  assert.equal(D.knoopPositie({ lat: 0, lng: 0 }), null);
  assert.equal(D.knoopPositie({ kenmerken: { lat: '40.7', lon: '-74' } }), null, 'New York');
  const z = D.bouwdelenZonderGis([k('0', '0'), k('136500', '455800')], []);
  assert.equal(z.metXY.length, 1);
  assert.equal(z.zonderXY.length, 1);
});

test('veldwaarden voor het SQL-filter van GIS-objecten en onderdelen', () => {
  const knopen = [
    { id: 'o1', code: 'O1', naam: 'Brug', niveau: 'object', ouder: null, kenmerken: {} },
    { id: 'e1', code: 'E1', naam: 'Dek', niveau: 'element', ouder: 'o1', kenmerken: {} },
    { id: 'b1', code: 'B1', naam: 'Dekplaat', niveau: 'bouwdeel', ouder: 'e1', gis: 'G1', kenmerken: { Materiaal: 'Beton' } },
  ];
  const objecten = [{ id: 'g1', code: 'G1', naam: 'Vlak 1', type: 'Brug', laagId: 'L1', kenmerken: { Eigenaar: 'Gemeente' } }, { id: 'g2', code: 'G2', laagId: 'L2', kenmerken: {} }];
  const idx = D.index(knopen);
  const laag = (id) => ({ L1: 'Kunstwerken', L2: 'Wegen' })[id];
  assert.equal(D.gisFilterWaarde(objecten[0], 'eigenaar', laag), 'Gemeente');
  assert.equal(D.gisFilterWaarde(objecten[0], 'type', laag), 'Brug');
  assert.equal(D.knoopFilterWaarde(idx, knopen[2], 'objectcode'), 'O1');
  assert.equal(D.knoopFilterWaarde(idx, knopen[0], 'objectcode'), 'O1', 'object zelf');
  assert.equal(D.gisFilterWaarde(objecten[1], 'laag', laag), 'Wegen');
  assert.equal(D.knoopFilterWaarde(idx, knopen[2], 'elementcode'), 'E1');
  assert.equal(D.knoopFilterWaarde(idx, knopen[2], 'MATERIAAL'), 'Beton', 'hoofdletters maken niet uit');
});

test('verwante onderdelen voor het filter in werkpakketten: eronder én erboven', () => {
  const knopen = [
    { id: 'o1', code: 'O1', naam: 'Brug', niveau: 'object', ouder: null },
    { id: 'e1', code: 'E1', naam: 'Dek', niveau: 'element', ouder: 'o1' },
    { id: 'b1', code: 'B1', naam: 'Dekplaat', niveau: 'bouwdeel', ouder: 'e1' },
    { id: 'e2', code: 'E2', naam: 'Leuning', niveau: 'element', ouder: 'o1' },
    { id: 'b2', code: 'B2', naam: 'Hekwerk', niveau: 'bouwdeel', ouder: 'e2' },
  ];
  const idx = D.index(knopen);
  assert.deepEqual([...D.verwanteKnopen(idx, ['b1'])].sort(), ['b1', 'e1', 'o1']);
  assert.deepEqual([...D.verwanteKnopen(idx, ['e2'])].sort(), ['b2', 'e2', 'o1']);
  assert.deepEqual([...D.metVoorouders(idx, ['b2'])].sort(), ['b2', 'e2', 'o1']);
});

test('staat van het areaal per laagste onderdeel, met gekoppelde GIS-objecten ook via de ouder', () => {
  const idx = D.index([
    { id: 'o', niveau: 'object', code: 'O1', naam: 'Brug' },
    { id: 'e', niveau: 'element', code: 'E1', naam: 'Dek', ouder: 'o' },
    { id: 'b1', niveau: 'bouwdeel', code: 'B1', naam: 'Dekplaat', ouder: 'e' },
    { id: 'b2', niveau: 'bouwdeel', code: 'B2', naam: 'Slijtlaag', ouder: 'e' },
    { id: 'e2', niveau: 'element', code: 'E2', naam: 'Leeg', ouder: 'o' },
  ]);
  const objecten = [{ id: 'g1', decomp: 'b1' }, { id: 'g2', decomp: 'e' }, { id: 'g3' }];
  const uit = D.staatPerOnderdeel(idx, objecten, new Map([['b2', { score: 4 }]]));
  assert.deepEqual(uit.map((x) => [x.knoop.id, x.score, x.objecten.map((o) => o.id)]), [
    ['b1', null, ['g2', 'g1']], ['b2', 4, ['g2']], ['e2', null, []],
  ]);
  assert.deepEqual(D.staatPerOnderdeel(null, objecten), []);
});
