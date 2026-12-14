import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wachtwoordTekorten, WACHTWOORD_MIN } from '../js/utils.js';

test('wachtwoordeisen: 10 tekens, kleine letter, hoofdletter en cijfer', () => {
  assert.equal(WACHTWOORD_MIN, 10);
  assert.deepEqual(wachtwoordTekorten('Schouw2026x'), []);
  assert.deepEqual(wachtwoordTekorten('Kort1a'), ['minimaal 10 tekens']);
  assert.deepEqual(wachtwoordTekorten('alleenkleineletters'), ['een hoofdletter', 'een cijfer']);
  assert.deepEqual(wachtwoordTekorten('ALLEENHOOFD123'), ['een kleine letter']);
  assert.deepEqual(wachtwoordTekorten(''), ['minimaal 10 tekens', 'een kleine letter', 'een hoofdletter', 'een cijfer']);
  // Symbolen mogen, maar zijn niet verplicht; accenten tellen niet als kleine letter.
  assert.deepEqual(wachtwoordTekorten('Wachtwoord!9'), []);
  assert.deepEqual(wachtwoordTekorten('ÉÉNÉÉNÉÉN1'), ['een kleine letter']);
});
