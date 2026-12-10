// Taakrapport als PDF: één taak (ronde × object) met de uitkomst, de overslaanreden en alle registraties die de
// uitkomst bepalen, elk in de opmaak van het project (rapport.js). Gebruikt door de Edge Function taak-pdf (zie
// supabase/functions/taak-pdf); de gegevens komen uit api_taak (update 021). Puur: geen DOM, geen netwerk.
import * as RP from './rapport.js';
import { CONDITIES, ERNST, URGENTIES, gebrekScore, inspectieScore } from './nen2767.js';
import * as TY from './inspectietypen.js';
import * as IZ from './inzet.js';
import * as velden from './velden.js';
import { middelpunt } from './gis.js';
import { BVK, wgs84NaarRd } from './bvc.js';

/** Grootste zijde in pixels per soort foto: klein genoeg voor een licht bestand, groot genoeg om te lezen. */
export const FOTO_MAX = { foto: 800, detail: 600, handtekening: 500 };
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

function locatieBlok(o) {
  let c = null;
  try { c = o?.geometrie ? middelpunt(o.geometrie) : null; } catch { c = null; }
  if (!c || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) return null;
  const rd = wgs84NaarRd(c[0], c[1]);
  return { wgs: `${c[1].toFixed(6)}, ${c[0].toFixed(6)}`, rd: `X ${rd[0].toFixed(1)} · Y ${rd[1].toFixed(1)}`, omschrijving: o?.locatie ?? '',
    link: `https://www.google.com/maps/search/?api=1&query=${c[1].toFixed(6)},${c[0].toFixed(6)}` };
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

function systeem(g, r, soortLabel) {
  return metWaarde([['Registratie-id', r.id], ['Soort registratie', soortLabel], ['Project', g.project?.naam], ['Project-id', g.project?.id],
    ['Object-id', g.object?.id], ['Objectcode', g.object?.code], ['Werkpakket-id', r.werkpakketId], ['Ronde-id', r.rondeId],
    ['Aangemaakt', r.aangemaakt], ['Laatst gewijzigd', r.gewijzigd]]);
}

/** Werkregistratie in de vorm die rapport.js verwacht (zoals rapportGegevens('werk') in de app). */
function werkGegevens(g, w, foto) {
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
    handtekeningen: extra.handtekeningen, locatie: locatieBlok(o), beoordeling: beoordelingBlok(w), systeem: systeem(g, w, RP.SOORTEN.werk.label),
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
function inspectieGegevens(g, i, foto) {
  const o = g.object;
  const extra = extraBlok(g, i, foto);
  const soort = i.bvc ? 'bvc' : i.stowa ? 'stowa' : 'inspectie';
  const gemeen = {
    soort, project: { naam: g.project?.naam ?? '', opdrachtgever: g.project?.opdrachtgever ?? '' }, uitvoerder: i.inspecteur, object: objectBlok(g),
    status: i.status === 'afgerond' ? 'Afgerond' : 'Concept',
    registratie: metWaarde([['Datum', datumNL(i.datum)], ['Soort', i.bvc ? 'Boomveiligheidscontrole' : i.stowa ? 'Inspectie waterkering' : i.soort], [i.bvc ? 'Controleur' : 'Inspecteur', i.inspecteur],
      ['Weer', i.weer], ['Werkpakket', pakketTekst(g)], ['Status', i.status === 'afgerond' ? 'Afgerond' : 'Concept']]),
    velden: extra.velden, handtekeningen: extra.handtekeningen, locatie: locatieBlok(o), beoordeling: beoordelingBlok(i), systeem: systeem(g, i, RP.SOORTEN[soort].label),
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
  const details = gebreken.map((gb) => {
    const c = m === 'nen' ? conditie(gb) : oordeelChip(gb);
    const loc = gb.locatie?.lat ? `${Number(gb.locatie.lat).toFixed(6)}, ${Number(gb.locatie.lng).toFixed(6)}` : '';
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
function taakblad(g) {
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
    regs.length
      ? { titel: `Registraties (${regs.length})`, tabel: { kolommen: ['#', 'Soort', 'Datum', 'Door', 'Beoordeling'],
        rijen: regs.map((r, n) => [String(n + 1), r.bron === 'werk' ? `Werk${r.gereed === false ? ' (deels)' : ''}${r.soort ? ` · ${r.soort}` : ''}` : (r.bvc ? 'BVC' : r.stowa ? 'Waterkering' : r.soort || 'Inspectie'),
          `${datumNL(r.datum)}${r.eindDatum && r.eindDatum !== r.datum ? ` – ${datumNL(r.eindDatum)}` : ''}`, r.uitvoerder || r.inspecteur || '', BEOORDELING[r.beoordeling?.status ?? 'goedgekeurd']]) } }
      : { titel: 'Registraties', tekst: 'Bij deze taak horen (nog) geen registraties.' },
  ];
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
    inhoud, object: objectBlok(g), locatie: locatieBlok(g.object),
    systeem: metWaarde([['Taak', t.sleutel], ['Project-id', t.project_id], ['Werkpakket-id', t.werkpakket_id], ['Ronde-id', t.ronde_id], ['Object-id', t.object_id],
      ['Registratie-ids', (t.registratie_ids ?? []).join(', ')]]),
    meta: { object: g.object?.code ?? t.object_code ?? '', kenmerk: [t.werkpakket_code, t.ronde_nummer ? `R${t.ronde_nummer}` : '', g.object?.code].filter(Boolean).join('-') },
  };
}

const TAAK_SJABLOON = (algemeen) => ({
  titel: 'Taakrapport', algemeen,
  blokken: [['samenvatting', ''], ['registratie', 'Taak'], ['inhoud', ''], ['object', 'Object'], ['locatie', 'Locatie'], ['systeem', 'Gegevens voor systemen']]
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

/**
 * pdfmake-definitie van het taakrapport.
 * @param g      antwoord van api_taak
 * @param fotos  Map foto-id → data-URL (JPEG/PNG, al verkleind); ontbrekende foto's worden overgeslagen
 */
export function taakDocument(g, fotos = new Map(), { vandaag = '', weggelaten = 0, onleesbaar = 0, fotoFout = '' } = {}) {
  const algemeen = { ...RP.ALGEMEEN_STANDAARD, ...(g.project?.rapporten?.algemeen ?? {}) };
  // Elke foto één keer in het bestand, ook als hij vaker voorkomt.
  const images = {};
  const sleutel = new Map();
  const foto = (ids) => (ids ?? []).map((id) => {
    const data = fotos.get(id);
    if (!data) return null;
    if (!sleutel.has(id)) { sleutel.set(id, `f${sleutel.size + 1}`); images[sleutel.get(id)] = data; }
    return { data: sleutel.get(id), onderschrift: '' };
  }).filter(Boolean);
  if (algemeen.logo) { images.logo = algemeen.logo; algemeen.logo = 'logo'; }

  const blad = taakblad(g);
  if (fotoFout) blad.inhoud.push({ titel: "Foto's", tekst: `De foto's konden niet in dit rapport worden opgenomen (${fotoFout}). Ze staan in de app.` });
  if (onleesbaar > 0) blad.inhoud.push({ titel: "Foto's", tekst: `${onleesbaar} foto('s) konden niet worden gelezen (beschadigd of onvolledig opgeslagen) en staan niet in dit rapport.` });
  if (weggelaten > 0) blad.inhoud.push({ titel: "Foto's", tekst: `${weggelaten} foto('s) zijn niet in dit rapport opgenomen, omdat het bestand anders te groot wordt. Ze staan in de app.` });
  const def = RP.documentDefinitie(blad, TAAK_SJABLOON(algemeen), { vandaag, datumNL });
  for (const r of g.registraties ?? []) {
    const d = r.bron === 'werk' ? werkGegevens(g, r, foto) : inspectieGegevens(g, r, foto);
    const sj = RP.sjabloon(g.project?.rapporten, d.soort);
    d.titel = sj.titel;
    const deel = RP.documentDefinitie(d, { ...sj, algemeen }, { vandaag, datumNL });
    deel.content[0] = { ...deel.content[0], pageBreak: 'before' };
    def.content.push(...deel.content);
  }
  def.images = images;
  def.info = { ...def.info, title: `Taakrapport ${blad.meta.kenmerk}`.trim(), subject: [g.taak?.werkpakket_naam, g.ronde?.naam, g.object?.code].filter(Boolean).join(' · '),
    keywords: [g.project?.naam, g.taak?.werkpakket_code, g.taak?.referentie, g.object?.code, g.taak?.status].filter(Boolean).join(', ') };
  return def;
}
