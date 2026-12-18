import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as GH from '../js/gebrekhistorie.js';

const pakket = { id: 'P', rondes: [{ id: 'r1', nummer: 1, naam: 'Schouw 1' }, { id: 'r2', nummer: 2, naam: 'Schouw 2' }, { id: 'r3', nummer: 3, naam: 'Schouw 3' }] };
const insp = (id, rondeId, datum, gebreken, extra = {}) => ({ id, werkpakketId: 'P', objectId: 'o1', rondeId, datum, status: 'afgerond', gebreken, ...extra });

test('historie: voortgezet gebrek telt als één reeks met verloop', () => {
  const lijst = [
    insp('i1', 'r1', '2027-01-10', [{ id: 'g1', gebrek: 'Scheur', ernst: 'gering' }, { id: 'g2', gebrek: 'Graffiti', ernst: 'gering' }]),
    insp('i2', 'r2', '2027-03-10', [{ id: 'g3', reeks: 'g1', gebrek: 'Scheur', ernst: 'serieus' }], { afgemeld: [{ reeks: 'g2', status: 'hersteld' }] }),
    insp('ix', 'r2', '2027-03-11', [{ id: 'gx', gebrek: 'Ander object' }], { objectId: 'o2' }),
    insp('ia', 'r3', '2027-05-10', [{ id: 'gz', gebrek: 'Afgekeurd' }], { beoordeling: { status: 'afgekeurd' } }),
    insp('ic', 'r3', '2027-05-10', [{ id: 'gc', gebrek: 'Concept' }], { status: 'concept' }),
  ];
  const h = GH.historie(lijst, pakket, { objectId: 'o1' });
  assert.equal(h.length, 2);
  const scheur = h.find((r) => r.reeks === 'g1');
  assert.equal(scheur.keer, 2);
  assert.equal(scheur.eerste.ronde, 1);
  assert.equal(scheur.laatste.ronde, 2);
  assert.deepEqual(scheur.verloop.map((v) => v.ernst), ['gering', 'serieus']);
  assert.equal(h.find((r) => r.reeks === 'g2').status, 'hersteld');
  assert.deepEqual(GH.bekendeGebreken(lijst, pakket, 'o1').map((r) => r.naam), ['Scheur']);
  // De inspectie die nu wordt ingevuld telt niet mee
  assert.deepEqual(GH.bekendeGebreken(lijst, pakket, 'o1', { behalve: 'i2' }).map((r) => r.naam), ['Scheur', 'Graffiti']);
  assert.deepEqual(GH.samenvatting(GH.historie(lijst, pakket)), { totaal: 3, open: 2, hersteld: 1, vervallen: 0, herhaald: 1 });
});

test('voortzetten en afmelding', () => {
  const [r] = GH.historie([insp('i1', 'r1', '2027-01-10', [{ id: 'g1', gebrek: 'Scheur', ernst: 'gering', fotos: ['f'], maatregelStatus: 'uitgevoerd' }])], pakket);
  const kopie = GH.voortzetten(r, 'nieuw');
  assert.equal(kopie.id, 'nieuw');
  assert.equal(kopie.reeks, 'g1');
  assert.equal(kopie.gebrek, 'Scheur');
  assert.deepEqual(kopie.fotos, []);
  assert.equal(kopie.maatregelStatus, 'open');
  assert.equal(GH.bekendSindsTekst(kopie.bekendSinds), 'Bekend sinds R1 (2027-01-10)');
  assert.deepEqual(GH.afmelding(r, 'vervallen'), { reeks: 'g1', status: 'vervallen', naam: 'Scheur' });
  const rijen = GH.exportRijen([r], { objectCode: () => 'KW-1' });
  assert.equal(rijen[1][0], 'KW-1');
  assert.equal(rijen[1][2], 'Open');
});

test('reeksInplannen: elke 2 maanden, laatste dag van de maand bij korte maanden', () => {
  const rondes = GH.reeksInplannen({ soort: 'inspectie', inspectiesoort: 'Schouw' }, { start: '2027-01-31', elk: 2, eenheid: 'maanden', duur: 14, aantal: 3, volgnummer: 4, naamFn: (n) => `Schouw ${n}` });
  assert.deepEqual(rondes.map((r) => [r.nummer, r.naam, r.start, r.eind]), [
    [4, 'Schouw 4', '2027-01-31', '2027-02-13'], [5, 'Schouw 5', '2027-03-31', '2027-04-13'], [6, 'Schouw 6', '2027-05-31', '2027-06-13']]);
  assert.equal(rondes[0].inspectiesoort, 'Schouw');
  assert.equal(rondes[0].duurEenheid, 'weken');
  const weken = GH.reeksInplannen({}, { start: '2027-01-04', elk: 3, eenheid: 'weken', duur: 5, tot: '2027-02-20' });
  assert.deepEqual(weken.map((r) => r.start), ['2027-01-04', '2027-01-25', '2027-02-15']);
  assert.equal(weken[0].duurEenheid, 'dagen');
  assert.deepEqual(GH.reeksInplannen({}, { start: '' , aantal: 3 }), []);
});

test('koppeling: een voortgezet gebrek (zelfde reeks) geeft geen tweede werkpunt', async () => {
  const K = await import('../js/koppeling.js');
  const kop = { id: 'k', actief: true, bronPakketId: 'P', doelPakketId: 'D', modus: 'altijd', filter: {} };
  const i1 = insp('i1', 'r1', '2027-01-10', [{ id: 'g1', gebrek: 'Scheur', ernst: 'gering', maatregel: 'Herstellen', urgentie: 'direct' }]);
  const eerst = K.bijwerken(kop, [i1], new Map());
  assert.equal(eerst.nieuw.length, 1);
  const i2 = insp('i2', 'r2', '2027-03-10', [{ id: 'g3', reeks: 'g1', gebrek: 'Scheur', ernst: 'serieus', maatregel: 'Herstellen', urgentie: 'direct' }, { id: 'g4', gebrek: 'Nieuw', maatregel: 'Herstellen', urgentie: 'direct' }]);
  const daarna = K.bijwerken(kop, [i1, i2], new Map(eerst.nieuw.map((w) => [w.id, w])));
  assert.deepEqual(daarna.nieuw.map((w) => w.bron.gebrekId), ['g4']);
});

test('rondeNaamFn: volgnummer ophogen, jaartal niet', () => {
  assert.deepEqual([4, 5].map(GH.rondeNaamFn('Schouw 3', 3)), ['Schouw 4', 'Schouw 5']);
  assert.equal(GH.rondeNaamFn('Onderhoud 2026', 1)(2), 'Onderhoud 2026 – ronde 2');
  assert.equal(GH.rondeNaamFn('Voorjaarsschouw', 1)(1), 'Voorjaarsschouw – ronde 1');
});
