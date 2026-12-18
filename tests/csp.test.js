import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { maakCsp, huidigeCsp, inlineHashes } from '../scripts/csp.mjs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('CSP in index.html is actueel (anders: node scripts/csp.mjs)', () => {
  assert.equal(huidigeCsp(html), maakCsp(html));
});

test('CSP: geen onveilige scripts, alleen de inline scripts op hash', () => {
  const csp = huidigeCsp(html);
  const script = csp.split(';').find((x) => x.trim().startsWith('script-src'));
  assert.ok(!/unsafe-inline|unsafe-eval'|\*/.test(script.replace("'wasm-unsafe-eval'", '')), script);
  assert.equal(inlineHashes(html).length, 3, 'thema, inlogscherm en importmap');
  for (const d of ["object-src 'none'", "base-uri 'self'", "frame-src 'none'"]) assert.ok(csp.includes(d), d);
});

test('Geen inline event-handlers in de app (worden door de CSP geblokkeerd)', () => {
  for (const f of ['app.js', 'sync.js', 'utils.js']) {
    const code = readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
    assert.equal(code.match(/\son(click|change|load|error|input|submit|mouseover|focus|blur)="/g), null, f);
  }
});

test('dataUrlNaarBlob: foto zonder fetch omzetten', async () => {
  const { dataUrlNaarBlob } = await import('../js/sync.js');
  const b = dataUrlNaarBlob('data:image/jpeg;base64,/9j/AA==');
  assert.equal(b.type, 'image/jpeg');
  assert.deepEqual([...new Uint8Array(await b.arrayBuffer())], [0xff, 0xd8, 0xff, 0x00]);
  assert.equal(await dataUrlNaarBlob('data:text/plain,a%20b').text(), 'a b');
});
