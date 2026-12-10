// Taakrapport als PDF: één taak (ronde × object) met de uitkomst, de overslaanreden en alle registraties die de
// uitkomst bepalen, elk in de opmaak van het project (rapport.js). Gebruikt door de Edge Function taak-pdf (zie
// supabase/functions/taak-pdf); de gegevens komen uit api_taak (update 021). Puur: geen DOM, geen netwerk.
import * as RP from './rapport.js';
import { CONDITIES, ERNST, URGENTIES, gebrekScore, inspectieScore } from './nen2767.js';
import * as TY from './inspectietypen.js';
import * as IZ from './inzet.js';
import * as velden from './velden.js';
import { mapCoords, middelpunt } from './gis.js';
import { BVK, wgs84NaarRd } from './bvc.js';

/** Grootste zijde in pixels per soort foto: klein genoeg voor een licht bestand, groot genoeg om te lezen. */
export const FOTO_MAX = { foto: 800, detail: 800, handtekening: 500 };
export const FOTO_KWALITEIT = 0.55;

export const STATUS = {
  uitgevoerd: { label: 'Uitgevoerd', kleur: '#1a7f37' },
  deels: { label: 'Deels uitgevoerd', kleur: '#e8a33d' },
  overgeslagen: { label: 'Overgeslagen', kleur: '#6b7785' },
  ingediend: { label: 'Ingediend, wacht op beoordeling', kleur: '#c9a400' },
  afgekeurd: { label: 'Afgekeurd, opnieuw te doen', kleur: '#d1452f' },
  niet_nodig: { label: 'Niet nodig (hoeveelheid bereikt)', kleur: '#9aa5b1' },
  open: { label: 'Open', kleur: '#5b6875' },
};
const BEOORDELING = { ingediend: 'Ingediend', goedgekeurd: 'Goedgekeurd', afgekeurd: 'Afgekeurd' };
const WERKSTATUS = { gereed: 'Gereed', vervolg: 'Vervolg nodig' };
const STORING_RESULTAAT = { opgelost: 'Opgelost', tijdelijk: 'Tijdelijk opgelost – vervolg nodig', niet: 'Niet opgelost – vervolg nodig' };

const DATUM = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Amsterdam' });
/** 2026-05-03 → "3 mei 2026" (zoals in de app). */
export function datumNL(iso) {
  if (!iso) return '–';
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? '–' : DATUM.format(d);
}
const datumTijdNL = (iso) => {
  if (!iso) return '';
  const s = String(iso);
  if (s.length <= 10) return datumNL(s);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  const tijd = new Intl.DateTimeFormat('nl-NL', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam' }).format(d);
  return `${DATUM.format(d)} ${tijd}`;
};
const getal = (x) => (x === '' || x == null || !Number.isFinite(Number(String(x).replace(',', '.'))) ? '' : String(Number(String(x).replace(',', '.'))).replace('.', ','));
const metWaarde = (lijst) => lijst.filter(([, v]) => v !== '' && v != null && v !== '–');

// ---------------------------------------------------------------------------
// Welke foto's zijn nodig (en hoe groot)
// ---------------------------------------------------------------------------
const extraDefs = (g, formulier) => (g.project?.velden ?? []).filter((d) => d.formulier === formulier);
const formulierVan = (r) => (r.bron === 'werk' ? 'werk' : 'inspectie');
const gebrekFotoIds = (gb) => gb.fotoIds ?? (gb.fotos ?? []).map((f) => f?.id).filter(Boolean);

/** Alle foto's van de registraties in dit rapport, elk met de grootste maat waarin hij voorkomt. */
export function fotoVerzoeken(g) {
  const uit = new Map();
  const zet = (id, max) => { if (id && typeof id === 'string') uit.set(id, Math.max(uit.get(id) ?? 0, max)); };
  for (const r of g.registraties ?? []) {
    for (const id of r.fotoIds ?? []) zet(id, FOTO_MAX.foto);
    for (const gb of r.gebreken ?? []) for (const id of gebrekFotoIds(gb)) zet(id, FOTO_MAX.detail);
    for (const w of r.waarnemingen ?? []) for (const id of w.fotoIds ?? []) zet(id, FOTO_MAX.foto);
    const defs = extraDefs(g, formulierVan(r));
    for (const d of defs) {
      const v = r.extra?.[d.id];
      if (d.type === 'foto') for (const id of v ?? []) zet(id, FOTO_MAX.foto);
      if (d.type === 'handtekening' && v?.foto) zet(v.foto, FOTO_MAX.handtekening);
    }
  }
  return [...uit].map(([id, max]) => ({ id, max }));
}

// ---------------------------------------------------------------------------
// Gegevens per onderdeel
// ---------------------------------------------------------------------------
function objectBlok(g) {
  const o = g.object;
  if (!o) return null;
  return {
    velden: metWaarde([['Objectcode', o.code], ['Naam', o.naam], ['Type', o.type], ['Materiaal', o.materiaal], ['Bouwjaar', o.bouwjaar], ['Locatie', o.locatie],
      ['Beheerder', o.beheerder], ['Laag', g.laag]]),
    gis: Object.entries(o.kenmerken ?? {}).filter(([, v]) => v !== '' && v != null && typeof v !== 'object').map(([k, v]) => [k, String(v)]),
  };
}

// ---------------------------------------------------------------------------
// Locatie als kaartje (PDOK): een luchtfoto van het object met de bevindingen en een overzichtskaart
// ---------------------------------------------------------------------------
/** Afmetingen van een kaartbeeld in pixels (verhouding 8:5). */
export const KAART = { breedte: 640, hoogte: 400 };
const KAART_DIENST = {
  detail: { url: 'https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0', laag: 'Actueel_orthoHR', titel: 'Luchtfoto', bron: 'Luchtfoto PDOK / Beeldmateriaal Nederland' },
  // BRT-achtergrondkaart in grijs: rustig, met straatnamen. Alleen als tegels (WMTS, PNG) te krijgen; de functie plakt
  // ze aan elkaar tot één beeld. Tegelschema EPSG:28992 van PDOK: oorsprong linksboven, niveau 0 = 3440,64 m per pixel.
  overzicht: { tegels: 'https://service.pdok.nl/brt/achtergrondkaart/wmts/v2_0/grijs/EPSG:28992/{z}/{x}/{y}.png', titel: 'Omgeving', bron: 'Kaart PDOK / Kadaster BRT' },
};
const TEGEL = { grootte: 256, x0: -285401.92, y0: 903401.92, resolutie0: 3440.64, maxNiveau: 14 };
/** Grofste tegelniveau waarop het beeld minstens `breedte` meter beslaat (resolutie in m per pixel). */
const tegelNiveau = (breedte) => {
  let z = TEGEL.maxNiveau;
  while (z > 0 && KAART.breedte * (TEGEL.resolutie0 / 2 ** z) < breedte) z -= 1;
  return { z, res: TEGEL.resolutie0 / 2 ** z };
};
/** Kleinste breedte van de luchtfoto in meters: bij een object met afmetingen en bij één los punt. */
export const KAART_MIN = { vorm: 30, punt: 50 };
const KLEUR_OBJECT = '#ffd400';
const KLEUR_BEVINDING = '#e5262b';

const rdVan = (c) => (Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]) ? wgs84NaarRd(c[0], c[1]) : null);

/** Vormen van een GeoJSON-geometrie in RD: [{ soort: 'punt'|'lijn'|'vlak', punten: [[x, y], ...] }]. */
function vormenRd(geom) {
  if (!geom) return [];
  if (geom.type === 'GeometryCollection') return (geom.geometries ?? []).flatMap(vormenRd);
  const rd = mapCoords(geom, (c) => rdVan(c) ?? [NaN, NaN]);
  const ok = (pts) => pts.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  const c = rd?.coordinates;
  if (!c) return [];
  switch (geom.type) {
    case 'Point': return ok([c]).map((p) => ({ soort: 'punt', punten: [p] }));
    case 'MultiPoint': return ok(c).map((p) => ({ soort: 'punt', punten: [p] }));
    case 'LineString': return [{ soort: 'lijn', punten: ok(c) }];
    case 'MultiLineString': return c.map((l) => ({ soort: 'lijn', punten: ok(l) }));
    case 'Polygon': return c.map((r) => ({ soort: 'vlak', punten: ok(r) }));
    case 'MultiPolygon': return c.flat().map((r) => ({ soort: 'vlak', punten: ok(r) }));
    default: return [];
  }
}

/** Bevindingen met een eigen plek, genummerd zoals in het rapport ("2" of, bij meer registraties, "1.2"). */
function bevindingPunten(g) {
  const regs = (g.registraties ?? []).filter((r) => r.bron !== 'werk');
  const metPlek = regs.filter((r) => (r.gebreken ?? []).some((gb) => gb.locatie?.lat != null));
  const uit = [];
  (g.registraties ?? []).forEach((r, ri) => (r.gebreken ?? []).forEach((gb, gi) => {
    const p = gb.locatie?.lat != null ? rdVan([Number(gb.locatie.lng), Number(gb.locatie.lat)]) : null;
    if (p) uit.push({ registratie: r.id, gebrek: gi, label: metPlek.length > 1 ? `${ri + 1}.${gi + 1}` : `${gi + 1}`, punt: p });
  }));
  return uit;
}

/** Gebied van de kaartjes in RD: { detail, overzicht } als [minX, minY, maxX, maxY] met verhouding 8:5, of null. */
export function kaartGebied(g) {
  const vormen = vormenRd(g.object?.geometrie);
  const alle = [...vormen.flatMap((v) => v.punten), ...bevindingPunten(g).map((b) => b.punt)];
  if (!alle.length) return null;
  const xs = alle.map((p) => p[0]);
  const ys = alle.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const r = KAART.breedte / KAART.hoogte;
  // De WMS van PDOK geeft een wit beeld als breedte/hoogte van het gebied niet exact 640/400 is: de hoogte op hele
  // decimeters en de breedte daar precies 1,6 keer van, het midden op centimeters.
  const kader = (cx, cy, b) => {
    const h = Math.ceil((b / r) * 10) / 10;
    const w = h * r;
    const mx = Math.round(cx * 100) / 100;
    const my = Math.round(cy * 100) / 100;
    return [mx - w / 2, my - h / 2, mx + w / 2, my + h / 2].map((v) => Math.round(v * 1000) / 1000);
  };
  // Detail: ingezoomd op de afmeting van de geometrie. Object en bevindingen beslaan ca. 2/3 van het beeld (in de
  // richting waarin ze het grootst zijn). Ondergrens 30 m breed (de luchtfoto heeft ca. 8 cm per pixel; nog verder
  // inzoomen maakt hem alleen wazig), bij een los punt 50 m zodat er genoeg omgeving te zien is.
  const b = Math.max(alle.length > 1 || vormen.some((v) => v.soort !== 'punt') ? KAART_MIN.vorm : KAART_MIN.punt, (x1 - x0) * 1.5, (y1 - y0) * 1.5 * r);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  // Overzicht: precies op het pixelraster van een tegelniveau (ca. 2 km breed), zodat de tegels niet geschaald hoeven.
  const { z, res } = tegelNiveau(Math.max(1500, b * 4));
  const px = Math.round((cx - TEGEL.x0) / res - KAART.breedte / 2);
  const py = Math.round((TEGEL.y0 - cy) / res - KAART.hoogte / 2);
  const overzicht = [TEGEL.x0 + px * res, TEGEL.y0 - (py + KAART.hoogte) * res, TEGEL.x0 + (px + KAART.breedte) * res, TEGEL.y0 - py * res].map((v) => Math.round(v * 1000) / 1000);
  return { detail: kader(cx, cy, b), overzicht, tegels: { z, px, py } };
}

/** Wat de functie moet ophalen: de luchtfoto als één WMS-beeld, het overzicht als tegels met hun plek in het beeld (pixels). */
export function kaartVerzoeken(g) {
  const gebied = kaartGebied(g);
  if (!gebied) return [];
  const d = KAART_DIENST.detail;
  const { z, px, py } = gebied.tegels;
  const G = TEGEL.grootte;
  const tegels = [];
  for (let ty = Math.floor(py / G); ty * G < py + KAART.hoogte; ty++) {
    for (let tx = Math.floor(px / G); tx * G < px + KAART.breedte; tx++) {
      tegels.push({ url: KAART_DIENST.overzicht.tegels.replace('{z}', String(z).padStart(2, '0')).replace('{x}', tx).replace('{y}', ty), x: tx * G - px, y: ty * G - py });
    }
  }
  return [
    { id: 'detail', url: `${d.url}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${d.laag}&STYLES=&CRS=EPSG:28992&BBOX=${gebied.detail.join(',')}&WIDTH=${KAART.breedte}&HEIGHT=${KAART.hoogte}&FORMAT=image/jpeg` },
    { id: 'overzicht', tegels, breedte: KAART.breedte, hoogte: KAART.hoogte },
  ];
}

/** Locatieblok voor rapport.js: de kaartjes (vormen als fracties 0–1 van het beeld) en de omschrijving, geen coördinaten. */
function locatieBlok(g, kaarten, registratie = null) {
  const o = g.object;
  const gebied = kaartGebied(g);
  let c = null;
  try { c = o?.geometrie ? middelpunt(o.geometrie) : null; } catch { c = null; }
  const link = c && Number.isFinite(c[0]) && Number.isFinite(c[1]) ? `https://www.google.com/maps/search/?api=1&query=${c[1].toFixed(6)},${c[0].toFixed(6)}` : '';
  if (!gebied && !link) return null;
  const naarBeeld = (k) => ([x, y]) => [Math.round(((x - k[0]) / (k[2] - k[0])) * 1000) / 1000, Math.round(((k[3] - y) / (k[3] - k[1])) * 1000) / 1000];
  const beelden = [];
  for (const id of ['detail', 'overzicht']) {
    if (!gebied || !kaarten?.has?.(id)) continue;
    const k = gebied[id];
    const f = naarBeeld(k);
    const vormen = id === 'detail'
      ? [...vormenRd(o?.geometrie).map((v) => ({ soort: v.soort, punten: v.punten.map(f), kleur: KLEUR_OBJECT })),
        ...bevindingPunten(g).filter((b) => !registratie || b.registratie === registratie).map((b) => ({ soort: 'punt', punten: [f(b.punt)], kleur: KLEUR_BEVINDING, label: b.label }))]
      : (c ? [{ soort: 'punt', punten: [f(rdVan(c))], kleur: KLEUR_BEVINDING }] : []); // overzicht: alleen een punt
    const breedte = k[2] - k[0];
    beelden.push({ data: `kaart-${id}`, verhouding: KAART.breedte / KAART.hoogte, vormen,
      onderschrift: `${KAART_DIENST[id].titel} · ca. ${breedte >= 1000 ? `${String(Math.round(breedte / 100) / 10).replace('.', ',')} km` : `${Math.round(breedte)} m`} breed · ${KAART_DIENST[id].bron}` });
  }
  // De omschrijving van de plek staat al bij het object (veld Locatie).
  return { kaarten: beelden, omschrijving: '', link, geenKaart: gebied && !beelden.length ? 'De kaart kon nu niet worden geladen.' : '' };
}

const beoordelingBlok = (r) => {
  if (!r?.beoordeling) return null;
  const st = r.beoordeling.status ?? 'goedgekeurd';
  return { status: BEOORDELING[st] ?? st, door: r.beoordeling.door ?? r.beoordeling.ingediendDoor ?? '', op: r.beoordeling.op ? datumNL(r.beoordeling.op) : '', reden: r.beoordeling.opmerking ?? '' };
};

function extraBlok(g, r, foto) {
  const defs = extraDefs(g, formulierVan(r));
  const bekend = new Map(defs.map((d) => [d.id, d]));
  const extra = r.extra ?? {};
  const regels = Object.keys(extra).map((id) => {
    const v = extra[id];
    const d = bekend.get(id) ?? { id, label: r.extraLabels?.[id] ?? 'Veld', type: Array.isArray(v) ? 'checklist' : v?.punten ? 'geometrie' : v?.lat != null ? 'locatie' : 'tekst' };
    return { d, v };
  }).filter(({ d, v }) => (d.type === 'janee' ? v === true || v === false : !velden.isLeeg({ ...d, type: 'lijst' }, v)));
  const lijst = regels.filter(({ d }) => !['foto', 'bijlage', 'handtekening'].includes(d.type)).map(({ d, v }) => [d.label, velden.toonWaarde(d, v, datumNL)]);
  for (const { d, v } of regels.filter((x) => x.d.type === 'bijlage')) lijst.push([d.label, (v ?? []).map((b) => b.naam).join(', ')]);
  const fotos = regels.filter((x) => x.d.type === 'foto').map(({ d, v }) => ({ titel: d.label, items: foto(v) }));
  const handtekeningen = regels.filter((x) => x.d.type === 'handtekening').map(({ d, v }) => ({ label: d.label, naam: velden.toonWaarde(d, v, datumNL), data: foto([v?.foto])[0]?.data ?? null }));
  return { velden: lijst, fotos, handtekeningen };
}

const pakketTekst = (g) => [g.werkpakket?.code, g.werkpakket?.naam].filter(Boolean).join(' ') + (g.ronde?.naam ? ` · R${g.ronde.nummer ?? 1} ${g.ronde.naam}` : '');

/** Werkregistratie in de vorm die rapport.js verwacht (zoals rapportGegevens('werk') in de app). */
function werkGegevens(g, w, foto, kaarten) {
  const o = g.object;
  const extra = extraBlok(g, w, foto);
  const voor = new Set(w.fotoIdsVoor ?? []);
  const vIds = (w.fotoIds ?? []).filter((x) => voor.has(x));
  const nIds = (w.fotoIds ?? []).filter((x) => !voor.has(x));
  const inzet = w.inzet?.length ? IZ.totalen(w.inzet) : null;
  const uren = inzet ? `${getal(inzet.totaal)} u` : getal(w.uren) ? `${getal(w.uren)} u` : '';
  return {
    soort: 'werk', titel: 'Werkregistratie', ondertitel: `${w.soort || 'Werkzaamheid'} · ${o ? `${o.code ?? ''} ${o.naam ?? ''}` : ''}`.trim(), uitvoerder: w.uitvoerder,
    project: { naam: g.project?.naam ?? '', opdrachtgever: g.project?.opdrachtgever ?? '' },
    object: objectBlok(g), status: WERKSTATUS[w.status] ?? 'Gereed',
    oordeel: w.gereed === false ? { titel: 'Uitvoering', label: 'Gedeeltelijk gedaan', kleur: '#e8a33d' } : null,
    registratie: metWaarde([['Soort werk', w.soort], ['Startdatum', datumNL(w.datum)], ['Einddatum', datumNL(w.eindDatum || w.datum)], ['Uitvoerder', w.uitvoerder],
      ['Werkpakket', pakketTekst(g)], ...(g.project?.urenTonen !== false ? [['Uren', uren]] : []), ['Materiaal', w.materiaal],
      ...(w.gereed === false ? [['Gedeeltelijk', w.deel || 'nog niet volledig klaar']] : []),
      ...(w.storing ? [['Storing', [w.storing.type, STORING_RESULTAAT[w.storing.resultaat]].filter(Boolean).join(' – ')], ['Referentie', w.storing.referentie], ['Melding', w.storing.melding]] : [])]),
    omschrijving: [{ titel: 'Omschrijving', tekst: w.omschrijving || '–' }, ...(w.status === 'vervolg' ? [{ titel: 'Vervolg nodig', tekst: w.vervolg || '–' }] : [])],
    velden: extra.velden,
    fotos: [...(vIds.length ? [{ titel: "Foto's vóór", items: foto(vIds) }] : []), ...(nIds.length ? [{ titel: vIds.length ? "Foto's ná" : "Foto's", items: foto(nIds) }] : []), ...extra.fotos],
    handtekeningen: extra.handtekeningen, locatie: locatieBlok(g, kaarten, w.id), beoordeling: beoordelingBlok(w),
    meta: { object: o?.code ?? '', kenmerk: String(w.id).slice(0, 8) },
  };
}

/** Losse gegevens van een BVC- of waterkeringformulier als secties (de app toont hier haar eigen detailweergave). */
function formulierSecties(titel, x) {
  if (!x || typeof x !== 'object') return [];
  const naam = (k) => k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
  const enkel = Object.entries(x).filter(([, v]) => v !== '' && v != null && typeof v !== 'object');
  const secties = [{ titel, velden: enkel.map(([k, v]) => [naam(k), v === true ? 'Ja' : v === false ? 'Nee' : String(v)]) }];
  for (const [k, v] of Object.entries(x)) {
    if (!Array.isArray(v) || !v.length || typeof v[0] !== 'object') continue;
    const kolommen = [...new Set(v.flatMap((r) => Object.keys(r ?? {}).filter((c) => !/^(id|fotoIds|fotos)$/.test(c) && typeof r[c] !== 'object')))].slice(0, 7);
    if (kolommen.length) secties.push({ titel: naam(k), tabel: { kolommen: kolommen.map(naam), rijen: v.map((r) => kolommen.map((c) => (r?.[c] == null ? '' : String(r[c])))) } });
  }
  return secties.filter((s) => s.velden?.length || s.tabel);
}

/** Inspectie (NEN 2767, schouw, eigen formulier, BVC of waterkering) in de vorm die rapport.js verwacht. */
function inspectieGegevens(g, i, foto, kaarten) {
  const o = g.object;
  const extra = extraBlok(g, i, foto);
  const soort = i.bvc ? 'bvc' : i.stowa ? 'stowa' : 'inspectie';
  const gemeen = {
    soort, project: { naam: g.project?.naam ?? '', opdrachtgever: g.project?.opdrachtgever ?? '' }, uitvoerder: i.inspecteur, object: objectBlok(g),
    status: i.status === 'afgerond' ? 'Afgerond' : 'Concept',
    registratie: metWaarde([['Datum', datumNL(i.datum)], ['Soort', i.bvc ? 'Boomveiligheidscontrole' : i.stowa ? 'Inspectie waterkering' : i.soort], [i.bvc ? 'Controleur' : 'Inspecteur', i.inspecteur],
      ['Weer', i.weer], ['Werkpakket', pakketTekst(g)], ['Status', i.status === 'afgerond' ? 'Afgerond' : 'Concept']]),
    velden: extra.velden, handtekeningen: extra.handtekeningen, locatie: locatieBlok(g, kaarten, i.id), beoordeling: beoordelingBlok(i),
    meta: { object: o?.code ?? '', kenmerk: String(i.id).slice(0, 8) },
  };
  const fotos = [{ titel: "Foto's", items: foto(i.fotoIds) }, ...extra.fotos];
  if (i.bvc || i.stowa) {
    const oordeel = i.bvc
      ? (i.bvc.niet ? { titel: 'Boomveiligheidsklasse', label: 'Niet aangetroffen', kleur: '#9aa5b1' } : { titel: 'Boomveiligheidsklasse', label: BVK[i.bvc.bvk]?.label ?? (i.bvc.bvk || 'Geen'), kleur: BVK[i.bvc.bvk]?.kleur ?? '#8a96a3' })
      : null;
    const wFotos = (i.stowa?.waarnemingen ?? []).flatMap((w) => foto(w.fotoIds));
    return { ...gemeen, titel: RP.SOORTEN[soort].titel, ondertitel: o ? `${o.code ?? ''} ${o.naam ?? ''}`.trim() : '', oordeel,
      inhoud: formulierSecties(i.bvc ? 'Boomveiligheidscontrole' : 'Waterkering', i.bvc ?? i.stowa),
      fotos: [...fotos, ...(wFotos.length ? [{ titel: 'Waarnemingen', items: wFotos }] : [])] };
  }
  const m = TY.methodiekVan(i);
  const typeOordeel = TY.oordeelVan(i);
  const score = m === 'nen' ? inspectieScore(i) : null;
  const gebreken = i.gebreken ?? [];
  const kosten = g.project?.kostenTonen !== false;
  const euro = (x) => (Number.isFinite(Number(x)) && x !== '' && x != null ? `€ ${Number(x).toLocaleString('nl-NL', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}` : '–');
  const urgentie = (gb) => URGENTIES.find((u) => u.id === gb.urgentie)?.label ?? '–';
  const conditie = (gb) => ({ chip: `${gebrekScore(gb)} · ${CONDITIES[gebrekScore(gb)]?.label ?? ''}`, kleur: CONDITIES[gebrekScore(gb)]?.kleur });
  const oordeelChip = (gb) => { const x = TY.bevindingOordeel(i, gb); return x ? { chip: x.label, kleur: x.kleur } : '–'; };
  const bevindingen = m === 'nen'
    ? { kolommen: ['#', 'Bouwdeel', 'Gebrek', 'E / I / O', 'Conditie', 'Urgentie', ...(kosten ? ['Raming'] : [])],
      rijen: gebreken.map((gb, n) => [String(n + 1), gb.bouwdeel, gb.gebrek, `${ERNST[gb.ernst]?.label ?? '–'} / ${gb.intensiteit ?? '–'} / ${gb.omvang === '' || gb.omvang == null ? '–' : `${gb.omvang}%`}`,
        conditie(gb), urgentie(gb), ...(kosten ? [euro(gb.kostenraming)] : [])]) }
    : { kolommen: ['#', ...(m === 'checklist' || TY.vraagtOnderdeel(i.type) ? [m === 'checklist' ? 'Controlepunt' : 'Onderdeel'] : []), ...(m === 'oordeel' ? [...(TY.vraagtGebrek(i.type) ? ['Gebrek'] : []), 'Oordeel'] : []), 'Maatregel', 'Urgentie', ...(kosten ? ['Raming'] : [])],
      rijen: gebreken.map((gb, n) => [String(n + 1), ...(m === 'checklist' || TY.vraagtOnderdeel(i.type) ? [gb.bouwdeel] : []), ...(m === 'oordeel' ? [...(TY.vraagtGebrek(i.type) ? [gb.gebrek] : []), oordeelChip(gb)] : []),
        gb.maatregel || '–', urgentie(gb), ...(kosten ? [euro(gb.kostenraming)] : [])]) };
  if (kosten) { bevindingen.kostenKolom = bevindingen.kolommen.length - 1; bevindingen.totaal = ['Totaal raming', euro(gebreken.reduce((t, gb) => t + (Number(gb.kostenraming) || 0), 0))]; }
  bevindingen.leeg = m === 'nen' ? 'Er zijn geen gebreken geconstateerd.' : 'Er zijn geen bevindingen.';
  // Een bevinding met een eigen plek staat genummerd op de kaart (coördinaten zeggen de lezer niets).
  const opKaart = kaarten?.has?.('detail') ? new Map(bevindingPunten(g).filter((b) => b.registratie === i.id).map((b) => [b.gebrek, b.label])) : new Map();
  const details = gebreken.map((gb, n) => {
    const c = m === 'nen' ? conditie(gb) : oordeelChip(gb);
    const loc = opKaart.has(n) ? `punt ${opKaart.get(n)} op de kaart` : '';
    return {
      titel: [gb.bouwdeel, gb.gebrek].filter(Boolean).join(' – ') || 'Bevinding', chip: c && c.chip ? { label: c.chip, kleur: c.kleur } : null,
      velden: metWaarde([...(m === 'nen' ? [['Ernst', ERNST[gb.ernst]?.label], ['Intensiteit', gb.intensiteit], ['Omvang', gb.omvang === '' || gb.omvang == null ? '' : `${gb.omvang}%`]] : []),
        ['Urgentie', urgentie(gb)], ...(kosten ? [['Raming', euro(gb.kostenraming)]] : []), ['Maatregel', gb.maatregelStatus === 'uitgevoerd' ? 'Uitgevoerd' : gb.maatregel || gb.urgentie ? 'Open' : ''],
        ['Plaats', [gb.plaatsOmschrijving, loc].filter(Boolean).join(' · ')]]),
      teksten: metWaarde([['Waarneming', gb.toelichting || gb.omschrijving || ''], ['Maatregel', gb.maatregel || '']]),
      fotos: foto(gebrekFotoIds(gb)),
    };
  });
  return {
    ...gemeen, titel: 'Inspectierapport', ondertitel: `${o ? `${o.code ?? ''} ${o.naam ?? ''}`.trim() : ''} · ${i.soort || ''}`,
    oordeel: typeOordeel ? { titel: 'Oordeel', label: typeOordeel.label, kleur: typeOordeel.kleur }
      : score ? { titel: 'Conditie', label: `${score} · ${CONDITIES[score].label}`, kleur: CONDITIES[score].kleur } : null,
    omschrijving: i.samenvatting ? [{ titel: 'Samenvatting', tekst: i.samenvatting }] : [],
    bevindingen, details, fotos,
    voetnoot: m === 'nen' ? 'Conditiescores volgens de systematiek van NEN 2767 (1 = uitstekend, 6 = zeer slecht). E / I / O = ernst / intensiteit / omvang.' : `Inspectie volgens het formulier "${i.type?.naam ?? i.soort ?? ''}".`,
  };
}

// ---------------------------------------------------------------------------
// Het rapport
// ---------------------------------------------------------------------------
/** Gegevens van het taakblad (eerste pagina). */
function taakblad(g, kaarten) {
  const t = g.taak ?? {};
  const st = STATUS[t.status] ?? STATUS.open;
  const ov = g.overgeslagen;
  const regs = g.registraties ?? [];
  const inhoud = [
    { titel: 'Uitkomst', velden: metWaarde([['Status', t.status_tekst || st.label], ['Ingediend / afgemeld', datumTijdNL(t.datum_ingediend)], ['Startdatum', t.datum_start ? datumNL(t.datum_start) : ''],
      ['Einddatum', t.datum_eind ? datumNL(t.datum_eind) : ''], ['Uitgevoerd door', t.uitgevoerd_door], ...(g.project?.urenTonen !== false ? [['Uren', getal(t.uren) ? `${getal(t.uren)} u` : '']] : []),
      ['Beoordeling', BEOORDELING[t.beoordeling] ?? t.beoordeling], ['Beoordeeld door', t.beoordeeld_door], ['Beoordeeld op', t.beoordeeld_op ? datumNL(t.beoordeeld_op) : ''],
      ['Opmerking beoordeling', t.beoordeling_opmerking], ['Aantal gebreken', t.aantal_gebreken], ['Laatst gewijzigd', datumTijdNL(t.laatst_gewijzigd)]]) },
    ...(ov ? [{ titel: 'Overgeslagen', velden: metWaarde([['Reden', ov.reden], ['Juiste activiteit', ov.juisteActiviteit], ['Toelichting', ov.toelichting], ['Door', ov.door], ['Datum', ov.op ? datumNL(ov.op) : '']]) }] : []),
    // Het overzicht alleen bij meer registraties; één registratie staat direct hieronder.
    regs.length > 1
      ? { titel: `Registraties (${regs.length})`, tabel: { kolommen: ['#', 'Soort', 'Datum', 'Door', 'Beoordeling'],
        rijen: regs.map((r, n) => [String(n + 1), r.bron === 'werk' ? `Werk${r.gereed === false ? ' (deels)' : ''}${r.soort ? ` · ${r.soort}` : ''}` : (r.bvc ? 'BVC' : r.stowa ? 'Waterkering' : r.soort || 'Inspectie'),
          `${datumNL(r.datum)}${r.eindDatum && r.eindDatum !== r.datum ? ` – ${datumNL(r.eindDatum)}` : ''}`, r.uitvoerder || r.inspecteur || '', BEOORDELING[r.beoordeling?.status ?? 'goedgekeurd']]) } }
      : regs.length ? null : { titel: 'Registraties', tekst: 'Bij deze taak horen (nog) geen registraties.' },
  ].filter(Boolean);
  return {
    soort: 'taak', titel: 'Taakrapport',
    ondertitel: [g.object ? `${g.object.code ?? ''} ${g.object.naam ?? ''}`.trim() : t.object_code, pakketTekst(g)].filter(Boolean).join(' · '),
    project: { naam: g.project?.naam ?? '', opdrachtgever: g.project?.opdrachtgever ?? '' },
    oordeel: { titel: 'Taak', label: t.status_tekst || st.label, kleur: st.kleur },
    registratie: metWaarde([['Werkpakket', [t.werkpakket_code, t.werkpakket_naam].filter(Boolean).join(' ')], ['Omschrijving', t.werkpakket_omschrijving], ['Referentie opdrachtgever', t.referentie],
      ['Ronde', `${t.ronde_nummer ?? ''} ${t.ronde_naam ?? ''}`.trim()], ['Soort', t.soort === 'inspectie' ? 'Inspectie' : 'Werk'], ['Soort werk', t.soort_werk],
      ['Planning', t.planningswijze === 'afroep' ? `Op afroep${t.spoed ? ' (spoed)' : ''}` : 'Gepland'], ['Reden afroep', t.afroep_reden],
      ['Geplande periode', t.ronde_start || t.ronde_eind ? `${datumNL(t.ronde_start)} – ${datumNL(t.ronde_eind)}` : ''], ['Status ronde', t.ronde_status],
      ['Ronde afgerond', [t.ronde_afgerond_op ? datumNL(t.ronde_afgerond_op) : '', t.ronde_afgerond_door].filter(Boolean).join(' · ')]]),
    inhoud, object: objectBlok(g), locatie: locatieBlok(g, kaarten),
    meta: { object: g.object?.code ?? t.object_code ?? '', kenmerk: [t.werkpakket_code, t.ronde_nummer ? `R${t.ronde_nummer}` : '', g.object?.code].filter(Boolean).join('-') },
  };
}

const TAAK_SJABLOON = (algemeen) => ({
  titel: 'Taakrapport', algemeen,
  blokken: [['samenvatting', ''], ['registratie', 'Taak'], ['inhoud', ''], ['object', 'Object'], ['locatie', 'Locatie']]
    .map(([id, titel]) => ({ id, aan: true, titel, opties: id === 'object' ? { gis: false } : {} })),
});

/** Bestandsnaam: Taak_<pakket>_R<n>_<object>_<datum>.pdf (met het patroon van het project als het {..}-delen heeft). */
export function taakBestandsnaam(g, vandaag = '') {
  const t = g.taak ?? {};
  return RP.bestandsnaam('{soort}_{project}_{pakket}_{ronde}_{object}_{datum}', {
    soort: 'Taak', project: g.project?.code || g.project?.naam, pakket: t.werkpakket_code || t.werkpakket_naam, ronde: t.ronde_nummer ? `R${t.ronde_nummer}` : '',
    object: g.object?.code ?? t.object_code, datum: t.datum_eind || t.datum_start || vandaag,
  });
}

const FOTO_TIJD = new Intl.DateTimeFormat('nl-NL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam' });
/** Onderschrift onder een foto: "27-11-2026 21:35 · Locatie" (link naar de kaart), of dat het niet is vastgelegd. */
export function fotoOnderschrift(info, kleur = '#0b4f6c') {
  const d = info?.op ? new Date(info.op) : null;
  const tijd = d && !Number.isNaN(d.getTime()) ? `${FOTO_TIJD.format(d).replace(',', '')}${info.bronTijd === 'upload' ? ' (upload)' : ''}` : '';
  const heeftPlek = Number.isFinite(Number(info?.lat)) && Number.isFinite(Number(info?.lng)) && info?.lat != null && info?.lng != null;
  if (!tijd && !heeftPlek) return 'Datum en locatie niet vastgelegd';
  return [
    tijd || 'Datum niet vastgelegd', '  ·  ',
    heeftPlek ? { text: 'Locatie', link: `https://www.google.com/maps/search/?api=1&query=${Number(info.lat).toFixed(6)},${Number(info.lng).toFixed(6)}`, color: kleur, decoration: 'underline' } : 'geen locatie',
  ];
}

// Blokken en velden die al op het taakrapport staan of niet in een rapport uit de API horen.
const REGISTRATIE_WEG = new Set(['systeem', 'object', 'locatie', 'samenvatting', 'beoordeling']);
const REGISTRATIE_VELD_WEG = new Set(['Datum', 'Startdatum', 'Einddatum', 'Soort', 'Soort werk', 'Inspecteur', 'Controleur', 'Uitvoerder', 'Werkpakket', 'Status']);

/** Kop van één registratie: "Registratie 2 · NEN 2767" met datum, uitvoerder, status en beoordeling, en het oordeel als label. */
function registratieKop(g, r, d, nummer, kleur) {
  // Bij één registratie staat de beoordeling al bij de uitkomst van de taak.
  const soort = r.bron === 'werk' ? `Werk${r.soort ? ` · ${r.soort}` : ''}` : r.bvc ? 'Boomveiligheidscontrole' : r.stowa ? 'Inspectie waterkering' : r.soort || 'Inspectie';
  const datum = `${datumNL(r.datum)}${r.eindDatum && r.eindDatum !== r.datum ? ` – ${datumNL(r.eindDatum)}` : ''}`;
  const beoordeling = nummer && d.beoordeling ? `${d.beoordeling.status}${d.beoordeling.door ? ` door ${d.beoordeling.door}` : ''}${d.beoordeling.op ? ` op ${d.beoordeling.op}` : ''}` : '';
  const regel = [datum, r.uitvoerder || r.inspecteur, d.status, beoordeling].filter(Boolean).join('  ·  ');
  return {
    stack: [
      { columns: [
        { width: '*', text: `${nummer ? `Registratie ${nummer}` : 'Registratie'} · ${soort}`, fontSize: 13, bold: true, color: kleur },
        ...(d.oordeel ? [{ width: 'auto', stack: [{ text: d.oordeel.titel || 'Oordeel', fontSize: 7.5, color: '#5b6875', alignment: 'right' },
          { table: { body: [[{ text: d.oordeel.label, color: '#ffffff', fillColor: d.oordeel.kleur, bold: true, fontSize: 8.5, margin: [4, 1, 4, 1] }]] }, layout: 'noBorders' }] }] : []),
      ] },
      { text: regel, fontSize: 9, color: '#5b6875', margin: [0, 2, 0, 0] },
      ...(d.beoordeling?.reden ? [{ text: `Toelichting beoordeling: ${d.beoordeling.reden}`, fontSize: 9, color: '#5b6875', margin: [0, 1, 0, 0] }] : []),
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 1, lineColor: kleur }], margin: [0, 4, 0, 0] },
    ],
    margin: [0, 22, 0, 0],
  };
}

/**
 * pdfmake-definitie van het taakrapport.
 * @param g      antwoord van api_taak
 * @param fotos  Map foto-id → data-URL (JPEG/PNG, al verkleind); ontbrekende foto's worden overgeslagen
 * @param kaarten Map 'detail'/'overzicht' → data-URL van het kaartbeeld (zie kaartVerzoeken); zonder kaarten geen kaartjes
 * Geen 'Gegevens voor systemen' (id's): die horen in de API, niet in een rapport voor mensen.
 */
export function taakDocument(g, fotos = new Map(), { vandaag = '', weggelaten = 0, onleesbaar = 0, fotoFout = '', kaarten = new Map() } = {}) {
  const algemeen = { ...RP.ALGEMEEN_STANDAARD, ...(g.project?.rapporten?.algemeen ?? {}) };
  // Elke foto één keer in het bestand, ook als hij vaker voorkomt.
  const images = {};
  const sleutel = new Map();
  const kleur = /^#[\da-f]{6}$/i.test(algemeen.kleur) ? algemeen.kleur : RP.ALGEMEEN_STANDAARD.kleur;
  // Datum, tijd en plek van elke foto (fotoInfo, door de app bij de registratie bewaard).
  const info = new Map((g.registraties ?? []).flatMap((r) => Object.entries(r.fotoInfo ?? {})));
  const foto = (ids) => (ids ?? []).map((id) => {
    const data = fotos.get(id);
    if (!data) return null;
    if (!sleutel.has(id)) { sleutel.set(id, `f${sleutel.size + 1}`); images[sleutel.get(id)] = data; }
    return { data: sleutel.get(id), onderschrift: fotoOnderschrift(info.get(id), kleur) };
  }).filter(Boolean);
  if (algemeen.logo) { images.logo = algemeen.logo; algemeen.logo = 'logo'; }

  for (const [id, data] of kaarten) images[`kaart-${id}`] = data;
  const blad = taakblad(g, kaarten);
  if (fotoFout) blad.inhoud.push({ titel: "Foto's", tekst: `De foto's konden niet in dit rapport worden opgenomen (${fotoFout}). Ze staan in de app.` });
  if (onleesbaar > 0) blad.inhoud.push({ titel: "Foto's", tekst: `${onleesbaar} foto('s) konden niet worden gelezen (beschadigd of onvolledig opgeslagen) en staan niet in dit rapport.` });
  if (weggelaten > 0) blad.inhoud.push({ titel: "Foto's", tekst: `${weggelaten} foto('s) zijn niet in dit rapport opgenomen, omdat het bestand anders te groot wordt. Ze staan in de app.` });
  const def = RP.documentDefinitie(blad, TAAK_SJABLOON(algemeen), { vandaag, datumNL });
  // Per registratie alleen wat bij die registratie hoort: een kop (soort, datum, door wie, oordeel en beoordeling) en de
  // inhoud. Object, locatie, werkpakket en project staan al op het taakrapport; geen id's en geen lege
  // handtekeningvakken (een PDF uit de API wordt niet ondertekend). Een in de app gezette handtekening blijft staan.
  const regs = g.registraties ?? [];
  regs.forEach((r, n) => {
    const d = r.bron === 'werk' ? werkGegevens(g, r, foto, kaarten) : inspectieGegevens(g, r, foto, kaarten);
    const sj = RP.sjabloon(g.project?.rapporten, d.soort);
    sj.blokken = sj.blokken.filter((b) => !REGISTRATIE_WEG.has(b.id)).map((b) => (b.id === 'handtekening' ? { ...b, opties: { ...b.opties, vakken: '' } }
      // Foto's groot (2 naast elkaar, of 1 als het project dat kiest), altijd met datum, tijd en locatie eronder.
      : b.id === 'fotos' ? { ...b, opties: { ...b.opties, grootte: b.opties?.grootte === 'heel' ? 'heel' : 'groot', onderschrift: true } } : b));
    for (const x of d.details ?? []) Object.assign(x, { fotoOnderschrift: true, fotosPerRij: 2 }); // ook bij een bevinding
    d.registratie = (d.registratie ?? []).filter(([k]) => !REGISTRATIE_VELD_WEG.has(k));
    d.omschrijving = (d.omschrijving ?? []).filter((x) => x.tekst && x.tekst !== '–');
    if (!/NEN 2767/.test(d.voetnoot ?? '')) d.voetnoot = ''; // het formulier staat al bij de taak (Soort werk)
    const deel = RP.documentDefinitie(d, { ...sj, titel: '', algemeen }, { vandaag, datumNL }).content.slice(2); // zonder titelblok en lijn
    const kop = registratieKop(g, r, d, regs.length > 1 ? n + 1 : 0, kleur);
    // De kop blijft bij het eerste onderdeel (niet los onderaan een pagina).
    def.content.push(deel.length ? { stack: [kop, deel[0]], unbreakable: true } : kop, ...deel.slice(1));
  });
  def.images = images;
  def.info = { ...def.info, title: `Taakrapport ${blad.meta.kenmerk}`.trim(), subject: [g.taak?.werkpakket_naam, g.ronde?.naam, g.object?.code].filter(Boolean).join(' · '),
    keywords: [g.project?.naam, g.taak?.werkpakket_code, g.taak?.referentie, g.object?.code, g.taak?.status].filter(Boolean).join(', ') };
  return def;
}
