// Testserver voor de end-to-endtesten: serveert de app en speelt Supabase na (inloggen, tabellen, foto-opslag),
// in het geheugen. De testen sturen hem rechtstreeks aan om storingen na te bootsen: foutmeldingen, een server die
// niet antwoordt, een trage verbinding, een verlopen inlog, of een verzoek dat wel verwerkt wordt maar waarvan het
// antwoord verloren gaat.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm' };
const TABELLEN = ['projecten', 'lagen', 'objecten', 'inspecties', 'werkzaamheden', 'taken', 'werkpakketten', 'overgeslagen', 'vrijgaven', 'meldingen', 'werkpunten', 'areaalverschillen'];
export const WACHTWOORD = 'geheim1';

const lees = (req) => new Promise((r) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => r(Buffer.concat(c))); });
const json = (res, code, d) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); };
const wacht = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Start de testserver.
 * @returns {Promise<TestServer>}
 */
export async function startTestserver({ poort = 0 } = {}) {
  const tabellen = Object.fromEntries(TABELLEN.map((t) => [t, new Map()]));
  const opslag = new Map();
  const apiSleutels = new Map();
  const log = [];
  /** Storingen; patronen zijn reguliere expressies op "METHODE /pad". */
  const storing = {
    fout: null,            // antwoord 500 (statement timeout, zoals een overbelaste database)
    foutAantal: Infinity,  // zoveel keer, daarna weer normaal
    hang: null,            // nooit antwoorden
    verwerkMaarHang: null, // wel opslaan, maar het antwoord gaat verloren
    vertraging: 0,         // ms vertraging op elk serververzoek
    tokenVerlopen: false,  // het volgende verzoek met de huidige sleutel krijgt 401 (sleutel verlopen)
  };
  const telling = { fout: 0, hang: 0, verwerkMaarHang: 0, verlopen: 0, vernieuwd: 0 };
  const verlopenTokens = new Set();
  let tokenNr = 0;

  const sessie = (email) => {
    tokenNr += 1;
    return { access_token: `tok-${email}~${tokenNr}`, refresh_token: `ref-${email}`, expires_in: 3600, token_type: 'bearer',
      user: { id: `u-${email}`, email, user_metadata: { naam: `Test ${email.split('@')[0]}`, organisatie: 'Testbedrijf' } } };
  };
  const emailUit = (auth) => String(auth ?? '').replace(/^Bearer tok-/, '').split('~')[0].toLowerCase();

  const server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const p = u.pathname;
    if (!/^\/(auth|rest|storage)\//.test(p)) {
      try {
        const f = join(ROOT, p === '/' ? 'index.html' : decodeURIComponent(p));
        if (!f.startsWith(ROOT)) throw new Error('buiten de app');
        const d = await readFile(f);
        res.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream' });
        return res.end(d);
      } catch { res.writeHead(404); return res.end(); }
    }
    const regel = `${req.method} ${p}`;
    log.push(regel);
    if (storing.vertraging) await wacht(storing.vertraging);
    if (storing.hang && new RegExp(storing.hang).test(regel)) { telling.hang += 1; return; } // nooit antwoorden
    if (storing.fout && storing.foutAantal > 0 && new RegExp(storing.fout).test(regel)) {
      telling.fout += 1; storing.foutAantal -= 1;
      return json(res, 500, { code: '57014', message: 'canceling statement due to statement timeout' });
    }
    if (!req.headers.apikey) return json(res, 401, { message: 'No API key found' });

    if (p === '/auth/v1/token') {
      const b = JSON.parse(await lees(req));
      if (u.searchParams.get('grant_type') === 'refresh_token') { telling.vernieuwd += 1; return json(res, 200, sessie(String(b.refresh_token).slice(4))); }
      if (b.password !== WACHTWOORD) return json(res, 400, { error_description: 'Invalid login credentials' });
      return json(res, 200, sessie(String(b.email).toLowerCase()));
    }
    if (p === '/auth/v1/logout') { res.writeHead(204); return res.end(); }
    if (p === '/auth/v1/user') { const e = emailUit(req.headers.authorization); return json(res, 200, { id: `u-${e}`, email: e, user_metadata: { naam: `Test ${e.split('@')[0]}`, organisatie: 'Testbedrijf' } }); }

    const auth = String(req.headers.authorization ?? '');
    const apiData = /^\/rest\/v1\/rpc\/api_(projecten|objecten|werkpakketten|werkzaamheden|inspecties|meldingen)$/.test(p); // met de anon key, zoals bij Supabase
    if (!auth.startsWith('Bearer tok-') && !apiData) return json(res, 401, { message: 'unauthorized' });
    if (storing.tokenVerlopen) { storing.tokenVerlopen = false; verlopenTokens.add(auth); }
    if (verlopenTokens.has(auth)) { telling.verlopen += 1; return json(res, 401, { code: 'PGRST301', message: 'JWT expired' }); }

    if (p === '/rest/v1/rpc/mijn_rol') return json(res, 200, 'beheerder');
    if (p === '/rest/v1/rpc/is_teamlid') return json(res, 200, true);
    if (p === '/rest/v1/rpc/laatste_wijziging') {
      let mx = null;
      for (const t of Object.values(tabellen)) for (const r of t.values()) if (!mx || r.sync_tijd > mx) mx = r.sync_tijd;
      return json(res, 200, mx);
    }
    // API-sleutels (update 015), vereenvoudigd: de echte regels worden getest in supabase/tests/015_api_test.sql.
    if (p === '/rest/v1/rpc/api_sleutels_lijst') return json(res, 200, [...apiSleutels.values()].map(({ sleutel, ...k }) => k).reverse());
    if (p === '/rest/v1/rpc/api_sleutel_maken') {
      const b = JSON.parse((await lees(req)).toString() || '{}');
      if (!String(b.p_naam ?? '').trim()) return json(res, 400, { message: 'Geef de sleutel een naam.' });
      const id = `k${apiSleutels.size + 1}`; const sleutel = `bob_${randomUUID().replace(/-/g, '')}${randomUUID().replace(/-/g, '')}`;
      apiSleutels.set(id, { id, naam: b.p_naam.trim(), sleutel, voorvoegsel: sleutel.slice(0, 12), projecten: b.p_projecten ?? null, alleen_goedgekeurd: Boolean(b.p_alleen_goedgekeurd), aangemaakt: new Date().toISOString(), aangemaakt_door: emailUit(auth), laatst_gebruikt: null, aanroepen: 0, ingetrokken: null });
      const { sleutel: _s, ...rest } = apiSleutels.get(id);
      return json(res, 200, { ...rest, sleutel });
    }
    if (p === '/rest/v1/rpc/api_sleutel_intrekken') {
      const b = JSON.parse((await lees(req)).toString() || '{}');
      const k = apiSleutels.get(b.p_id); if (!k) return json(res, 403, { message: 'Sleutel niet gevonden' });
      k.ingetrokken ??= new Date().toISOString(); return json(res, 200, true);
    }
    // Gegevensfuncties van de API (vereenvoudigd, zonder bedrijven): sleutel, projectbeperking, volgorde en delen.
    const apiTabel = { api_projecten: 'projecten', api_objecten: 'objecten', api_werkpakketten: 'werkpakketten', api_werkzaamheden: 'werkzaamheden', api_inspecties: 'inspecties', api_meldingen: 'meldingen' }[p.slice(13)];
    if (apiTabel) {
      const b = req.method === 'POST' ? JSON.parse((await lees(req)).toString() || '{}') : Object.fromEntries(u.searchParams);
      const ruw = b.p_sleutel || req.headers['x-api-key'];
      if (!ruw) return json(res, 403, { code: '28000', message: 'API-sleutel ontbreekt: zet hem in de kop x-api-key.' });
      const k = [...apiSleutels.values()].find((x) => x.sleutel === ruw && !x.ingetrokken);
      if (!k) return json(res, 403, { code: '28000', message: 'API-sleutel ongeldig of ingetrokken.' });
      k.aanroepen += 1; k.laatst_gebruikt = new Date().toISOString();
      const mag = (pid) => !k.projecten || k.projecten.includes(pid);
      let rijen = [...tabellen[apiTabel].values()].filter((r) => (apiTabel === 'projecten' ? mag(r.id) && !r.verwijderd : mag(r.project_id) && (!b.p_project || r.project_id === b.p_project)));
      if (apiTabel === 'projecten') return json(res, 200, rijen.map((r) => ({ id: r.id, naam: r.data.naam, opdrachtgever: r.data.opdrachtgever ?? null, status: r.data.status ?? 'actief', omschrijving: r.data.omschrijving ?? null, gewijzigd: r.gewijzigd })));
      if (apiTabel === 'inspecties') rijen = rijen.filter((r) => r.verwijderd || r.data.status === 'afgerond');
      rijen.sort((x, y) => x.sync_tijd.localeCompare(y.sync_tijd) || x.id.localeCompare(y.id));
      if (b.p_sinds) rijen = rijen.filter((r) => r.sync_tijd > b.p_sinds || (r.sync_tijd === b.p_sinds && r.id > (b.p_na_id ?? '')));
      const lim = Math.min(Math.max(Number(b.p_limiet) || 1000, 1), 1000);
      const veld = (r, ...namen) => Object.fromEntries(namen.map(([uit, inn]) => [uit, r.data[inn] ?? null]));
      const velden = { objecten: [['code', 'code'], ['naam', 'naam'], ['type', 'type'], ['geometrie', 'geometrie'], ['kenmerken', 'kenmerken']],
        werkpakketten: [['code', 'code'], ['naam', 'naam'], ['soort', 'soort'], ['status', 'status']],
        werkzaamheden: [['object_id', 'objectId'], ['werkpakket_id', 'werkpakketId'], ['datum', 'datum'], ['soort', 'soort'], ['omschrijving', 'omschrijving'], ['uitvoerder', 'uitvoerder'], ['status', 'status']],
        inspecties: [['object_id', 'objectId'], ['datum', 'datum'], ['soort', 'soort'], ['inspecteur', 'inspecteur'], ['status', 'status'], ['gebreken', 'gebreken']],
        meldingen: [['nummer', 'nummer'], ['object_id', 'objectId'], ['type', 'type'], ['melding', 'melding'], ['urgentie', 'urgentie']] }[apiTabel];
      return json(res, 200, rijen.slice(0, lim).map((r) => ({ id: r.id, project_id: r.project_id, ...veld(r, ...velden), verwijderd: Boolean(r.verwijderd), gewijzigd: r.gewijzigd, sync_tijd: r.sync_tijd })));
    }
    if (p.startsWith('/rest/v1/rpc/')) return json(res, 404, { code: 'PGRST202', message: `Could not find the function ${p.slice(13)}` });

    const m = p.match(/^\/rest\/v1\/(\w+)$/);
    if (m) {
      const t = tabellen[m[1]];
      if (!t) return json(res, 404, { code: 'PGRST205', message: `Could not find the table 'public.${m[1]}' in the schema cache` });
      if (req.method === 'POST') {
        const b = JSON.parse(await lees(req));
        for (const rij of (Array.isArray(b) ? b : [b])) {
          const oud = t.get(rij.id);
          if (!oud || !(rij.gewijzigd < oud.gewijzigd)) t.set(rij.id, { ...rij, sync_tijd: new Date(Date.now() + t.size / 1000).toISOString() });
        }
        if (storing.verwerkMaarHang && new RegExp(storing.verwerkMaarHang).test(regel)) { telling.verwerkMaarHang += 1; return; }
        res.writeHead(201); return res.end();
      }
      let rijen = [...t.values()];
      const vanaf = u.searchParams.get('sync_tijd');
      if (vanaf) rijen = rijen.filter((r) => r.sync_tijd >= vanaf.slice(4));
      const pin = u.searchParams.get('project_id');
      if (pin?.startsWith('in.(')) { const set = new Set([...pin.slice(4, -1).matchAll(/"([^"]*)"/g)].map((x) => x[1])); rijen = rijen.filter((r) => set.has(r.project_id)); }
      const of = u.searchParams.get('or');
      if (of) {
        const mm = of.match(/^\(sync_tijd\.gt\."([^"]+)",and\(sync_tijd\.eq\."([^"]+)",id\.gt\."([^"]+)"\)\)$/);
        if (!mm) return json(res, 400, { message: `or onbekend: ${of}` });
        rijen = rijen.filter((r) => r.sync_tijd > mm[1] || (r.sync_tijd === mm[2] && r.id > mm[3]));
      }
      const ids = u.searchParams.get('id');
      if (ids?.startsWith('in.(')) { const set = new Set([...ids.slice(4, -1).matchAll(/"?([^",)]+)"?/g)].map((x) => x[1])); rijen = rijen.filter((r) => set.has(r.id)); }
      rijen.sort((a, b) => a.sync_tijd.localeCompare(b.sync_tijd) || a.id.localeCompare(b.id));
      const off = Number(u.searchParams.get('offset')) || 0;
      const lim = Number(u.searchParams.get('limit')) || 1000;
      // Zoals PostgREST: timestamptz komt terug als "…+00:00", niet als "…Z" (de app moet tijden als tijdstip vergelijken).
      const pgTijd = (v) => { const d = new Date(v ?? ''); return Number.isFinite(d.getTime()) ? d.toISOString().replace('Z', '+00:00') : v; };
      return json(res, 200, rijen.slice(off, off + lim).map((r) => ('gewijzigd' in r ? { ...r, gewijzigd: pgTijd(r.gewijzigd) } : r)));
    }
    let s = p.match(/^\/storage\/v1\/object\/authenticated\/fotos\/(.+)$/);
    if (s) { const f = opslag.get(s[1]); if (!f) return json(res, 400, { message: 'Object not found' }); res.writeHead(200, { 'Content-Type': 'image/jpeg' }); return res.end(f); }
    s = p.match(/^\/storage\/v1\/object\/fotos\/(.+)$/);
    if (s && req.method === 'POST') {
      opslag.set(s[1], await lees(req));
      if (storing.verwerkMaarHang && new RegExp(storing.verwerkMaarHang).test(regel)) { telling.verwerkMaarHang += 1; return; }
      return json(res, 200, { Key: s[1] });
    }
    if (p === '/storage/v1/object/fotos' && req.method === 'DELETE') { JSON.parse(await lees(req)).prefixes.forEach((x) => opslag.delete(x)); return json(res, 200, []); }
    return json(res, 404, { message: `onbekend ${p}` });
  });

  await new Promise((r) => server.listen(poort, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    url,
    storing,
    telling,
    log,
    /** Rijen van een tabel op de server. */
    rijen: (tabel) => [...tabellen[tabel].values()],
    rij: (tabel, id) => tabellen[tabel].get(id) ?? null,
    fotos: () => [...opslag.keys()],
    apiSleutels: () => [...apiSleutels.values()],
    /** Zet rijen rechtstreeks op de server (bijv. een groot testproject). */
    vul(tabel, lijst) {
      const t0 = Date.now();
      lijst.forEach((rij, n) => tabellen[tabel].set(rij.id, { id: rij.id, project_id: rij.project_id ?? null, data: rij.data, gewijzigd: rij.data.gewijzigd, verwijderd: false, sync_tijd: new Date(t0 + n).toISOString() }));
    },
    /** Alle storingen uit. */
    herstel() { Object.assign(storing, { fout: null, foutAantal: Infinity, hang: null, verwerkMaarHang: null, vertraging: 0, tokenVerlopen: false }); verlopenTokens.clear(); },
    stop: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
  };
}
