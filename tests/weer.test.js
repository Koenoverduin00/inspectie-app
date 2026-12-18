import test from 'node:test';
import assert from 'node:assert/strict';
import * as WR from '../js/weer.js';
import { WEER } from '../js/catalogus.js';

const antw = (code, t = 12, w = 10) => ({ current: { weather_code: code, temperature_2m: t, wind_speed_10m: w } });

test('Weer: code van Open-Meteo naar de weerlijst van de app', () => {
  const geval = [[0, 'Droog'], [1, 'Droog'], [3, 'Bewolkt'], [45, 'Mist'], [51, 'Lichte regen'], [61, 'Lichte regen'], [63, 'Regen'],
    [95, 'Regen'], [73, 'Sneeuw'], [85, 'Sneeuw']];
  for (const [code, weer] of geval) assert.equal(WR.weerUitAntwoord(antw(code)).weer, weer, `code ${code}`);
  assert.equal(WR.weerUitAntwoord(antw(3, 8, 62)).weer, 'Harde wind');
  assert.equal(WR.weerUitAntwoord(antw(1, -3)).weer, 'Vorst');
  assert.equal(WR.weerUitAntwoord(antw(61, -1, 70)).weer, 'Lichte regen', 'neerslag gaat voor');
  assert.equal(WR.weerUitAntwoord({}), null);
  for (const c of [0, 3, 45, 51, 63, 73]) assert.ok(WEER.includes(WR.weerUitAntwoord(antw(c)).weer));
  assert.equal(WR.weerTekst(WR.weerUitAntwoord(antw(3, 11.6, 17.2))), 'Automatisch opgehaald: 12 °C, wind 17 km/u');
});

test('Weer: alleen een afgeronde positie gaat de deur uit; fouten geven null', async () => {
  const url = WR.weerUrl(52.087654, 5.123456);
  assert.match(url, /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?latitude=52\.09&longitude=5\.12&/);
  assert.equal(await WR.haalWeer(52, 5, { fetchFn: async () => ({ ok: true, json: async () => antw(63) }) }).then((r) => r.weer), 'Regen');
  assert.equal(await WR.haalWeer(52, 5, { fetchFn: async () => { throw new Error('offline'); } }), null);
  assert.equal(await WR.haalWeer(52, 5, { fetchFn: async () => ({ ok: false }) }), null);
  assert.equal(await WR.haalWeer(null, 5), null);
});
