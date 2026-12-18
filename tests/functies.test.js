import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FUNCTIES, aan, keuze, voorPad, uit, verbergCss, voorkeuzeVan, VOORKEUZES, VERBERG } from '../js/functies.js';

test('oude projecten (zonder keuze) hebben alles aan', () => {
  for (const f of FUNCTIES) assert.equal(aan({ naam: 'x' }, f.id), true);
  assert.equal(verbergCss({}), '');
  assert.equal(voorkeuzeVan({}), 'alles');
});

test('keuze bewaart elke functie expliciet; uit = false', () => {
  const k = keuze(['planning', 'storingen']);
  assert.equal(Object.keys(k).length, FUNCTIES.length);
  assert.equal(k.planning, true); assert.equal(k.bvc, false);
  const p = { functies: k };
  assert.equal(aan(p, 'planning'), true); assert.equal(aan(p, 'bvc'), false);
  assert.deepEqual(uit(p).map((f) => f.id).sort(), FUNCTIES.map((f) => f.id).filter((x) => !['planning', 'storingen'].includes(x)).sort());
  assert.equal(voorkeuzeVan({ functies: keuze([]) }), 'basis');
  assert.equal(voorkeuzeVan({ functies: keuze(VOORKEUZES.beheer.aan) }), 'beheer');
  assert.equal(voorkeuzeVan(p), '');
});

test('pagina’s horen bij de juiste functie', () => {
  const v = (pad) => voorPad(pad)?.id ?? null;
  assert.equal(v('/planning'), 'planning'); assert.equal(v('/planning/overzicht'), 'planning');
  assert.equal(v('/storingen'), 'storingen'); assert.equal(v('/storing'), 'storingen'); assert.equal(v('/m/storingen'), 'storingen');
  assert.equal(v('/m/melding/nieuw'), 'storingen'); assert.equal(v('/storingen/abc/bewerken'), 'storingen');
  assert.equal(v('/vrijgaven/nieuw'), 'ecologie'); assert.equal(v('/m/vrijgave/x/bewerken'), 'ecologie');
  assert.equal(v('/bvc/nieuw'), 'bvc'); assert.equal(v('/m/bvc'), 'bvc'); assert.equal(v('/m/stowa/nieuw'), 'stowa');
  assert.equal(v('/werkpakketten/abc/afroep'), 'afroep'); assert.equal(v('/objecten/scope'), 'scope');
  assert.equal(v('/koppelschema'), 'koppelschema'); assert.equal(v('/doorzetten'), 'koppelschema');
  assert.equal(v('/eisen/dossier'), 'eisen'); assert.equal(v('/decompositie'), 'decompositie');
  // Basis blijft altijd bereikbaar
  for (const pad of ['/', '/objecten', '/objecten/abc', '/werkpakketten', '/werkpakketten/abc', '/inspecties', '/werkzaamheden/nieuw', '/m/werk', '/m/inspectie', '/m/kaart', '/m/pakket/x', '/taken', '/kaart', '/instellingen', '/functies']) assert.equal(v(pad), null, pad);
});

test('verbergen: links en data-fn van uitgeschakelde functies', () => {
  const css = verbergCss({ functies: keuze(FUNCTIES.map((f) => f.id).filter((x) => x !== 'storingen')) });
  assert.match(css, /a\[href\^="#\/storing"\]/); assert.match(css, /\[data-fn~="storingen"\]/);
  assert.doesNotMatch(css, /planning/);
  assert.match(css, /display: none !important/);
  for (const f of FUNCTIES) assert.ok(Array.isArray(VERBERG[f.id]), f.id);
});
