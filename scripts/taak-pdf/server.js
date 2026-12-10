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
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'x-api-key, apikey, authorization, content-type', 'Access-Control-Expose-Headers': 'content-disposition' };
// Verkleinen kost rekentijd; Supabase geeft een functie maar beperkt rekentijd. Daarna de foto's zoals ze zijn.
const VERKLEIN_BUDGET_MS = Number(Deno.env.get('TAAK_PDF_VERKLEIN_MS') ?? 900);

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

async function haalFoto(projectId, id) {
  for (const pad of [`${encodeURIComponent(projectId)}/${encodeURIComponent(id)}.jpg`, `${encodeURIComponent(id)}.jpg`]) {
    const res = await fetch(`${URL_}/storage/v1/object/authenticated/fotos/${pad}`, { headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` } });
    if (res.ok) return new Uint8Array(await res.arrayBuffer());
    await res.body?.cancel();
  }
  return null;
}

/** Alle foto's ophalen (6 tegelijk) en verkleinen zolang er rekentijd over is. */
async function fotosVoor(g, verzoeken) {
  const uit = new Map();
  const start = performance.now();
  let n = 0;
  const werker = async () => {
    while (n < verzoeken.length) {
      const { id, max } = verzoeken[n++];
      let bytes = null;
      try { bytes = await haalFoto(g.project.id, id); } catch { bytes = null; }
      if (!bytes) continue;
      if (isJpeg(bytes)) {
        if (performance.now() - start < VERKLEIN_BUDGET_MS) { try { bytes = verklein(bytes, max); } catch { /* origineel houden */ } }
        uit.set(id, `data:image/jpeg;base64,${base64(bytes)}`);
      } else if (isPng(bytes)) uit.set(id, `data:image/png;base64,${base64(bytes)}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, verzoeken.length) }, werker));
  return uit;
}

const pdfBuffer = (def) => new Promise((ok, mis) => {
  try { pdfMake.createPdf(def, null, null, vfs).getBuffer((b) => ok(b)); } catch (e) { mis(e); }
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
    const fotos = metFotos && SERVICE ? await fotosVoor(g, TR.fotoVerzoeken(g)) : new Map();
    const vandaag = new Date().toISOString().slice(0, 10);
    const def = TR.taakDocument(g, fotos, { vandaag });
    const pdf = await pdfBuffer(def);
    const naam = TR.taakBestandsnaam(g, vandaag);
    return new Response(pdf, {
      headers: { ...CORS, 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${naam}"`, 'Cache-Control': 'no-store',
        'X-Taak-Status': String(g.taak?.status ?? ''), 'X-Fotos': `${fotos.size}` },
    });
  } catch (e) {
    return fout(e.status ?? 500, e.message ?? String(e));
  }
}

Deno.serve(verwerk);
