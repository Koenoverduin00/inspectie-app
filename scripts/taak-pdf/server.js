// Edge Function taak-pdf: het taakrapport (één ronde × object) als PDF, op te vragen met een API-sleutel.
//   GET /functions/v1/taak-pdf?taak=<sleutel uit api_taken>        kop x-api-key: <API-sleutel>
//   optioneel &fotos=nee (zonder foto's)
// De rechten controleert de database (api_taak, update 021) met dezelfde regels als de rest van de API. De foto's staan
// in de afgeschermde opslag; alleen foto's van de registraties die de sleutel mag zien worden opgehaald, met de
// service-sleutel die Supabase alleen binnen de functie beschikbaar maakt. Foto's worden verkleind (zie FOTO_MAX).
import pdfMake from 'npm:pdfmake@0.2.20/build/pdfmake.js';
import vfs from 'npm:pdfmake@0.2.20/build/vfs_fonts.js';
import jpeg from 'npm:jpeg-js@0.4.4';
import * as TR from '../../js/taakrapport.js';

const URL_ = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '');
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'x-api-key, apikey, authorization, content-type', 'Access-Control-Expose-Headers': 'content-disposition, x-fotos, x-fotos-weggelaten, x-fotos-fout' };
// Verkleinen kost rekentijd (ca. 0,15 s per foto) en Supabase geeft een functie maar ca. 2 s. Daarom: een verkleinde foto
// wordt één keer gemaakt en bewaard (fotos/<project>/rapport/<id>_<maat>.jpg); lukt het niet om alle foto's binnen de
// rekentijd klaar te zetten, dan antwoordt de functie 202 ("bezig, vraag opnieuw") en gaat een volgende aanroep verder.
// Zo blijft elke aanroep binnen de grenzen en komt de PDF met kleine foto's.
const VERKLEIN_BUDGET_MS = Number(Deno.env.get('TAAK_PDF_VERKLEIN_MS') ?? 700);
const MAX_BYTES = Number(Deno.env.get('TAAK_PDF_MAX_MB') ?? 12) * 1e6;
// Zo'n fout gaat naar de PDF die op dat moment wordt gemaakt, zodat de echte oorzaak in het antwoord en de logs staat.
const wachtend = new Set();
const meld = (reden) => { console.error('taak-pdf (pdfmake):', reden); for (const stop of wachtend) stop(reden); };
globalThis.addEventListener('unhandledrejection', (e) => { e.preventDefault(); meld(e.reason); });
globalThis.addEventListener('error', (e) => { e.preventDefault(); meld(e.error ?? e.message); });

const fout = (status, bericht) => new Response(JSON.stringify({ fout: bericht }), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });

async function taakGegevens(taak, sleutel) {
  const res = await fetch(`${URL_}/rest/v1/rpc/api_taak`, {
    method: 'POST',
    headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json', 'x-api-key': sleutel },
    body: JSON.stringify({ p_taak: taak }),
  });
  const tekst = await res.text();
  if (res.ok) return JSON.parse(tekst);
  let f = {};
  try { f = JSON.parse(tekst); } catch { /* geen JSON */ }
  const status = { 28000: 401, P0002: 404, 22023: 400, PGRST202: 501 }[f.code] ?? (res.status >= 500 ? 502 : res.status);
  const bericht = f.code === 'PGRST202' ? 'api_taak ontbreekt: voer update 021 uit in Supabase.' : f.message || `Fout ${res.status} bij api_taak`;
  throw Object.assign(new Error(bericht), { status });
}

const base64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const isJpeg = (b) => b[0] === 0xff && b[1] === 0xd8;
const isPng = (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;

/** Kan pdfmake deze foto lezen? JPEG: de markeringen tot het beeldformaat (SOF) moeten kloppen; PNG: kop en einde. */
export function leesbaar(b) {
  if (isPng(b)) {
    const tekst = (i, n) => String.fromCharCode(...b.subarray(i, i + n));
    return b.length > 57 && tekst(12, 4) === 'IHDR' && tekst(b.length - 8, 4) === 'IEND';
  }
  if (!isJpeg(b)) return false;
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return false;
    const m = b[i + 1];
    if (m === 0xff) { i += 1; continue; }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return i + 9 <= b.length && ((b[i + 5] << 8) | b[i + 6]) > 0 && ((b[i + 7] << 8) | b[i + 8]) > 0;
    if (m === 0xd9 || m === 0xda) return false; // einde of beelddata vóór het formaat
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  return false;
}

/** JPEG verkleinen tot max pixels (gemiddelde per blok, scherp genoeg voor een rapport) en opnieuw comprimeren. */
export function verklein(bytes, max, kwaliteit = TR.FOTO_KWALITEIT) {
  const img = jpeg.decode(bytes, { useTArray: true, maxMemoryUsageInMB: 256, formatAsRGBA: true });
  const f = Math.min(1, max / Math.max(img.width, img.height));
  if (f === 1 && bytes.length < 250_000) return bytes;
  const b = Math.max(1, Math.round(img.width * f));
  const h = Math.max(1, Math.round(img.height * f));
  const uit = new Uint8Array(b * h * 4);
  const sx = img.width / b;
  const sy = img.height / h;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * sy);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
    for (let x = 0; x < b; x++) {
      const x0 = Math.floor(x * sx);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
      let r = 0; let g = 0; let bl = 0; let n = 0;
      for (let yy = y0; yy < y1; yy++) {
        let p = (yy * img.width + x0) * 4;
        for (let xx = x0; xx < x1; xx++, p += 4) { r += img.data[p]; g += img.data[p + 1]; bl += img.data[p + 2]; n++; }
      }
      const q = (y * b + x) * 4;
      uit[q] = r / n; uit[q + 1] = g / n; uit[q + 2] = bl / n; uit[q + 3] = 255;
    }
  }
  const klein = jpeg.encode({ data: uit, width: b, height: h }, Math.round(kwaliteit * 100)).data;
  return klein.length < bytes.length ? klein : bytes;
}

const paden = (projectId, id) => [`${encodeURIComponent(projectId)}/${encodeURIComponent(id)}.jpg`, `${encodeURIComponent(id)}.jpg`];
const koppen = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` };

async function haalFoto(projectId, id) {
  for (const pad of paden(projectId, id)) {
    const res = await fetch(`${URL_}/storage/v1/object/authenticated/fotos/${pad}`, { headers: koppen });
    if (res.ok) return new Uint8Array(await res.arrayBuffer());
    await res.body?.cancel();
  }
  return null;
}

// Beeldbewerking van Supabase Storage (bij een betaald abonnement): verkleint zonder rekentijd van de functie.
let transformeren = !/^(nee|0|false|uit)$/i.test(Deno.env.get('TAAK_PDF_TRANSFORM') ?? 'ja');
async function haalKlein(projectId, id, max) {
  if (!transformeren) return null;
  const q = `width=${max}&height=${max}&resize=contain&quality=${Math.round(TR.FOTO_KWALITEIT * 100)}`;
  for (const pad of paden(projectId, id)) {
    const res = await fetch(`${URL_}/storage/v1/render/image/authenticated/fotos/${pad}?${q}`, { headers: { ...koppen, Accept: 'image/jpeg,image/png' } });
    if (res.ok) {
      const b = new Uint8Array(await res.arrayBuffer());
      if (isJpeg(b) || isPng(b)) return b;
    } else await res.body?.cancel();
  }
  return null;
}

const cachePad = (projectId, id, max) => `${encodeURIComponent(projectId)}/rapport/${encodeURIComponent(id)}_${max}.jpg`;

async function haalCache(projectId, id, max) {
  const res = await fetch(`${URL_}/storage/v1/object/authenticated/fotos/${cachePad(projectId, id, max)}`, { headers: koppen });
  if (!res.ok) { await res.body?.cancel(); return null; }
  const b = new Uint8Array(await res.arrayBuffer());
  return isJpeg(b) ? b : null;
}

async function bewaarCache(projectId, id, max, bytes) {
  const res = await fetch(`${URL_}/storage/v1/object/fotos/${cachePad(projectId, id, max)}`, {
    method: 'POST', headers: { ...koppen, 'Content-Type': 'image/jpeg', 'x-upsert': 'true' }, body: bytes,
  });
  await res.body?.cancel();
}

/** Alle foto's zo klein mogelijk ophalen (6 tegelijk); geeft { fotos, nog, weggelaten }. nog: nog niet verkleind. */
async function fotosVoor(g, verzoeken, { alles = false } = {}) {
  const pid = g.project.id;
  const uit = new Map();
  let rekentijd = 0;
  let totaal = 0;
  let weggelaten = 0;
  let onleesbaar = 0;
  let nog = 0;
  let n = 0;
  const neem = (id, bytes) => {
    if (!leesbaar(bytes)) { onleesbaar += 1; console.error(`taak-pdf: foto ${id} is onleesbaar en wordt overgeslagen`); return; }
    if (totaal + bytes.length > MAX_BYTES) { weggelaten += 1; return; }
    totaal += bytes.length;
    uit.set(id, `data:image/${isPng(bytes) ? 'png' : 'jpeg'};base64,${base64(bytes)}`);
  };
  const werker = async () => {
    while (n < verzoeken.length) {
      const { id, max } = verzoeken[n++];
      try {
        let bytes = await haalCache(pid, id, max) ?? await haalKlein(pid, id, max);
        if (bytes) { neem(id, bytes); continue; }
        bytes = await haalFoto(pid, id);
        if (!bytes) continue;
        transformeren = false; // de foto bestaat, dus de beeldbewerking van Storage is er niet: niet meer proberen
        if (isPng(bytes) || (isJpeg(bytes) && bytes.length <= 120_000)) { neem(id, bytes); continue; }
        if (!isJpeg(bytes)) continue;
        if (rekentijd >= VERKLEIN_BUDGET_MS) {
          if (alles) neem(id, bytes); else nog += 1;
          continue;
        }
        const t = performance.now();
        let klein = bytes;
        try { klein = verklein(bytes, max); } catch { /* origineel houden */ }
        rekentijd += performance.now() - t;
        if (klein !== bytes) await bewaarCache(pid, id, max, klein).catch(() => {});
        neem(id, klein);
      } catch { /* foto overslaan */ }
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, verzoeken.length) }, werker));
  return { fotos: uit, nog, weggelaten, onleesbaar };
}

/** PNG lezen (8 bits per kanaal, niet-interlaced; grijs, RGB, palet, met of zonder alfa) naar RGBA. Uitpakken doet Deno zelf. */
export async function leesPng(b) {
  if (!isPng(b)) throw new Error('geen PNG');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 8;
  let breedte = 0; let hoogte = 0; let diepte = 0; let soort = 0; let interlace = 0;
  let palet = null; let alfa = null;
  const idat = [];
  while (i + 8 <= b.length) {
    const n = dv.getUint32(i);
    const type = String.fromCharCode(...b.subarray(i + 4, i + 8));
    const data = b.subarray(i + 8, i + 8 + n);
    if (type === 'IHDR') { breedte = dv.getUint32(i + 8); hoogte = dv.getUint32(i + 12); diepte = data[8]; soort = data[9]; interlace = data[12]; }
    else if (type === 'PLTE') palet = data;
    else if (type === 'tRNS') alfa = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    i += 12 + n;
  }
  if (diepte !== 8 || interlace) throw new Error(`PNG-variant niet ondersteund (diepte ${diepte}, interlace ${interlace})`);
  const kanalen = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[soort];
  if (!kanalen) throw new Error(`PNG-kleursoort ${soort} niet ondersteund`);
  const ruw = new Uint8Array(await new Response(new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const rij = breedte * kanalen;
  const pix = new Uint8Array(rij * hoogte);
  for (let y = 0; y < hoogte; y++) {
    const f = ruw[y * (rij + 1)];
    const bron = y * (rij + 1) + 1;
    const doel = y * rij;
    for (let x = 0; x < rij; x++) {
      const a = x >= kanalen ? pix[doel + x - kanalen] : 0;
      const up = y ? pix[doel - rij + x] : 0;
      const c = x >= kanalen && y ? pix[doel - rij + x - kanalen] : 0;
      let v = ruw[bron + x];
      if (f === 1) v += a;
      else if (f === 2) v += up;
      else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const p = a + up - c; const pa = Math.abs(p - a); const pb = Math.abs(p - up); const pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      pix[doel + x] = v;
    }
  }
  const rgba = new Uint8Array(breedte * hoogte * 4);
  for (let p = 0, q = 0; p < breedte * hoogte; p++, q += 4) {
    if (soort === 6) { rgba.set(pix.subarray(p * 4, p * 4 + 4), q); continue; }
    if (soort === 2) { rgba[q] = pix[p * 3]; rgba[q + 1] = pix[p * 3 + 1]; rgba[q + 2] = pix[p * 3 + 2]; rgba[q + 3] = 255; continue; }
    if (soort === 3) { const k = pix[p]; rgba[q] = palet[k * 3]; rgba[q + 1] = palet[k * 3 + 1]; rgba[q + 2] = palet[k * 3 + 2]; rgba[q + 3] = alfa && k < alfa.length ? alfa[k] : 255; continue; }
    const g = pix[p * kanalen];
    rgba[q] = g; rgba[q + 1] = g; rgba[q + 2] = g; rgba[q + 3] = soort === 4 ? pix[p * 2 + 1] : 255;
  }
  return { breedte, hoogte, rgba };
}

/** Tegels op een witte ondergrond tot één JPEG-beeld. */
export async function plakTegels({ tegels, breedte, hoogte }, haal) {
  const uit = new Uint8Array(breedte * hoogte * 4).fill(255);
  const beelden = await Promise.all(tegels.map(async (t) => ({ t, png: await leesPng(await haal(t.url)) })));
  for (const { t, png } of beelden) {
    for (let y = Math.max(0, -t.y); y < png.hoogte && t.y + y < hoogte; y++) {
      for (let x = Math.max(0, -t.x); x < png.breedte && t.x + x < breedte; x++) {
        const p = (y * png.breedte + x) * 4;
        const q = ((t.y + y) * breedte + t.x + x) * 4;
        const a = png.rgba[p + 3] / 255;
        uit[q] = png.rgba[p] * a + 255 * (1 - a); uit[q + 1] = png.rgba[p + 1] * a + 255 * (1 - a); uit[q + 2] = png.rgba[p + 2] * a + 255 * (1 - a);
      }
    }
  }
  return jpeg.encode({ data: uit, width: breedte, height: hoogte }, 80).data;
}

/** Kaartjes van PDOK: luchtfoto (één WMS-beeld) en de grijze BRT-kaart (tegels). Lukt het niet binnen 6 s, dan geen kaart. */
async function kaartenVoor(g) {
  const uit = new Map();
  if (/^(nee|0|false|uit)$/i.test(Deno.env.get('TAAK_PDF_KAART') ?? 'ja')) return uit;
  const signaal = AbortSignal.timeout(6000);
  const haal = async (url) => {
    const res = await fetch(url, { signal: signaal });
    const b = new Uint8Array(await res.arrayBuffer());
    if (!res.ok) throw new Error(`${res.status} bij ${url}`);
    return b;
  };
  await Promise.all(TR.kaartVerzoeken(g).map(async (v) => {
    try {
      const b = v.tegels ? await plakTegels(v, haal) : await haal(v.url);
      if (isJpeg(b) && leesbaar(b)) uit.set(v.id, `data:image/jpeg;base64,${base64(b)}`);
      else console.error(`taak-pdf: kaart ${v.id} is geen bruikbaar beeld`);
    } catch (e) { console.error(`taak-pdf: kaart ${v.id} niet geladen:`, String(e?.message ?? e)); }
  }));
  return uit;
}

const pdfBuffer = (def) => new Promise((ok, mis) => {
  let klok = 0;
  const klaar = (fn) => (x) => { clearTimeout(klok); wachtend.delete(stop); fn(x); };
  const stop = klaar((r) => mis(r instanceof Error ? r : new Error(String(r?.message ?? r))));
  wachtend.add(stop);
  klok = setTimeout(() => stop(new Error('pdfmake gaf na 60 s geen antwoord')), 60_000);
  try { pdfMake.createPdf(def, null, null, vfs).getBuffer(klaar(ok)); } catch (e) { stop(e); }
});

export async function verwerk(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...CORS, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' } });
  if (!['GET', 'POST'].includes(req.method)) return fout(405, 'Gebruik GET.');
  const url = new URL(req.url);
  let params = Object.fromEntries(url.searchParams);
  if (req.method === 'POST') { try { params = { ...params, ...(await req.json()) }; } catch { /* geen body */ } }
  const sleutel = req.headers.get('x-api-key') ?? '';
  if (!sleutel) return fout(401, 'API-sleutel ontbreekt: zet hem in de kop x-api-key.');
  if (!params.taak) return fout(400, 'Geef de taak op: ?taak=<sleutel uit api_taken>.');
  if (!URL_ || !ANON) return fout(500, 'SUPABASE_URL of SUPABASE_ANON_KEY ontbreekt in de functie.');
  try {
    const g = await taakGegevens(String(params.taak), sleutel);
    const metFotos = !/^(nee|0|false|uit)$/i.test(String(params.fotos ?? 'ja'));
    // &direct=ja: niet wachten op het verkleinen (de rest van de foto's dan in de oorspronkelijke grootte).
    const direct = /^(ja|1|true)$/i.test(String(params.direct ?? ''));
    const kaartenKlaar = kaartenVoor(g);
    const { fotos, nog, weggelaten, onleesbaar } = metFotos && SERVICE ? await fotosVoor(g, TR.fotoVerzoeken(g), { alles: direct }) : { fotos: new Map(), nog: 0, weggelaten: 0, onleesbaar: 0 };
    const kaarten = nog > 0 ? new Map() : await kaartenKlaar;
    if (nog > 0) {
      return new Response(JSON.stringify({ bezig: true, klaar: fotos.size, nog, bericht: `Foto's worden verkleind (nog ${nog}). Vraag dezelfde PDF over een paar seconden opnieuw op.` }),
        { status: 202, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': '1' } });
    }
    const vandaag = new Date().toISOString().slice(0, 10);
    let pdf;
    let fotoFout = '';
    try {
      pdf = await pdfBuffer(TR.taakDocument(g, fotos, { vandaag, weggelaten, onleesbaar, kaarten }));
    } catch (e) {
      if (!fotos.size) throw e;
      // Meestal een foto die pdfmake niet kan lezen: dan het rapport zonder foto's, met de reden erin.
      fotoFout = String(e?.message ?? e).slice(0, 300);
      console.error('taak-pdf: opnieuw zonder foto\'s:', fotoFout);
      pdf = await pdfBuffer(TR.taakDocument(g, new Map(), { vandaag, fotoFout, kaarten }));
    }
    const naam = TR.taakBestandsnaam(g, vandaag);
    return new Response(pdf, {
      headers: { ...CORS, 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${naam}"`, 'Cache-Control': 'no-store',
        'X-Taak-Status': String(g.taak?.status ?? ''), 'X-Fotos': `${fotos.size}`, 'X-Kaarten': `${kaarten.size}`, 'X-Fotos-Weggelaten': `${weggelaten}`, 'X-Fotos-Onleesbaar': `${onleesbaar}`,
        ...(fotoFout ? { 'X-Fotos-Fout': encodeURIComponent(fotoFout) } : {}) },
    });
  } catch (e) {
    console.error('taak-pdf:', e);
    return fout(e.status ?? 500, e.message ?? String(e));
  }
}

Deno.serve(verwerk);
