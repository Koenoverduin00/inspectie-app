import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../js/sqlfilter.js';

const R = [
  { code: 'KW-001', naam: 'Brug Oude Gracht', type: 'Brug', k: { Beheerder: 'Gemeente', Lengte: '12,5', Jaar: '1998' } },
  { code: 'KW-002', naam: 'Sluis Noord', type: 'Sluis', k: { Beheerder: 'Provincie', Lengte: '40', Jaar: '' } },
  { code: 'GV-001', naam: "Gazon 't Veld", type: 'Groenvak', k: { Beheerder: 'gemeente', Lengte: '', Jaar: '2010' } },
];
const waardeVan = (r, v) => {
  const l = v.toLowerCase();
  if (['code', 'naam', 'type'].includes(l)) return r[l];
  const sleutel = Object.keys(r.k).find((x) => x.toLowerCase() === l);
  return sleutel ? r.k[sleutel] : undefined;
};
const codes = (tekst) => R.filter(F.maakFilter(tekst, waardeVan)).map((r) => r.code);

test('vergelijken: tekst zonder hoofdletters, getallen als getal (ook met komma)', () => {
  assert.deepEqual(codes("type = 'brug'"), ['KW-001']);
  assert.deepEqual(codes("Beheerder = 'Gemeente'"), ['KW-001', 'GV-001']);
  assert.deepEqual(codes("Beheerder <> 'gemeente'"), ['KW-002']);
  assert.deepEqual(codes('Lengte > 20'), ['KW-002']);
  assert.deepEqual(codes('Lengte >= 12.5'), ['KW-001', 'KW-002']);
  assert.deepEqual(codes('Lengte < 13'), ['KW-001'], 'leeg telt niet mee');
  assert.deepEqual(codes('Jaar BETWEEN 1990 AND 2000'), ['KW-001']);
  assert.deepEqual(codes(''), ['KW-001', 'KW-002', 'GV-001'], 'leeg = alles');
  assert.deepEqual(codes('WHERE type = \'Sluis\';'), ['KW-002'], 'WHERE en ; mogen');
});

test('LIKE, IN, IS NULL, NOT, haakjes, aanhalingstekens en EN/OF', () => {
  assert.deepEqual(codes("naam LIKE '%sluis%'"), ['KW-002']);
  assert.deepEqual(codes("naam NOT LIKE 'B%'"), ['KW-002', 'GV-001']);
  assert.deepEqual(codes("code LIKE 'KW-00_'"), ['KW-001', 'KW-002']);
  assert.deepEqual(codes("type IN ('Brug', 'sluis')"), ['KW-001', 'KW-002']);
  assert.deepEqual(codes("type NOT IN ('Brug')"), ['KW-002', 'GV-001']);
  assert.deepEqual(codes('Jaar IS NULL'), ['KW-002']);
  assert.deepEqual(codes('Lengte IS NOT NULL AND Jaar IS NOT NULL'), ['KW-001']);
  assert.deepEqual(codes("type = 'Brug' OR type = 'Sluis' AND Lengte > 100"), ['KW-001'], 'AND gaat voor OR');
  assert.deepEqual(codes("(type = 'Brug' OR type = 'Sluis') AND Lengte > 20"), ['KW-002']);
  assert.deepEqual(codes("NOT type = 'Brug'"), ['KW-002', 'GV-001']);
  assert.deepEqual(codes("naam = 'Gazon ''t Veld'"), ['GV-001'], "'' in een tekst");
  assert.deepEqual(codes('"Beheerder" = \'Provincie\''), ['KW-002'], 'veld tussen "…"');
  assert.deepEqual(codes("[Beheerder] = 'Provincie'"), ['KW-002'], 'veld tussen […]');
  assert.deepEqual(codes('onbekend IS NULL'), ['KW-001', 'KW-002', 'GV-001'], 'onbekend veld is leeg');
});

test('duidelijke foutmeldingen en controle op onbekende velden', () => {
  assert.throws(() => F.leesFilter("type = 'Brug"), /niet afgesloten/);
  assert.throws(() => F.leesFilter("type = 'Brug' type = 'x'"), /AND of OR/);
  assert.throws(() => F.leesFilter('type IN (1, 2'), /afgesloten/);
  assert.throws(() => F.leesFilter('(type = 1'), /sluithaakje/);
  assert.throws(() => F.leesFilter('type ='), /ontbreekt/);
  assert.throws(() => F.leesFilter('type IS 3'), /NULL/);
  assert.throws(() => F.leesFilter('type # 3'), /Onbekend teken/);
  const c = F.controleer("type = 'Brug' AND Kleur = 'rood'", ['code', 'naam', 'type']);
  assert.equal(c.ok, true);
  assert.deepEqual(c.onbekend, ['Kleur']);
  assert.equal(F.controleer('type =', []).ok, false);
  assert.equal(F.controleer('  ').leeg, true);
});

test('regels maken met de knoppen en toevoegen met EN/OF', () => {
  assert.equal(F.regel('type', '=', 'Brug'), "type = 'Brug'");
  assert.equal(F.regel('Lengte', '>', '20'), 'Lengte > 20');
  assert.equal(F.regel('Beheer door', 'bevat', "gemeente's"), `"Beheer door" LIKE '%gemeente''s%'`);
  assert.equal(F.regel('type', 'in', 'Brug, Sluis;Duiker'), "type IN ('Brug', 'Sluis', 'Duiker')");
  assert.equal(F.regel('Jaar', 'leeg'), 'Jaar IS NULL');
  assert.equal(F.regel('and', '=', 'x'), `"and" = 'x'`, 'sleutelwoord als veldnaam');
  const a = F.voegToe('', "type = 'Brug'");
  const b = F.voegToe(a, "type = 'Sluis'", 'OR');
  assert.equal(b, "type = 'Brug' OR type = 'Sluis'");
  const c = F.voegToe(b, 'Lengte > 20', 'AND');
  assert.equal(c, "(type = 'Brug' OR type = 'Sluis') AND Lengte > 20");
  assert.deepEqual(codes(c), ['KW-002']);
  // Alles wat de knoppen maken, is weer te lezen
  for (const b2 of F.BEWERKINGEN) assert.doesNotThrow(() => F.leesFilter(F.regel('Beheerder', b2.id, 'Gemeente, Provincie')), b2.id);
});
