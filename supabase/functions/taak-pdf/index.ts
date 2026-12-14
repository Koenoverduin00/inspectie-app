// @ts-nocheck
// GEMAAKT DOOR scripts/bouw-taak-pdf.mjs — niet met de hand wijzigen (wijzig de bronbestanden en bouw opnieuw).
// Supabase Edge Function "taak-pdf": het taakrapport als PDF. Uitleg: README, kopje "Taakrapport als PDF via de API".
import pdfMake from 'npm:pdfmake@0.2.20/build/pdfmake.js';
import vfs from 'npm:pdfmake@0.2.20/build/vfs_fonts.js';
import jpeg from 'npm:jpeg-js@0.4.4';

// ---- js/rapport.js ----
const __js_rapport_js = (() => {
// Rapporten als PDF: elke registratie (werkzaamheid, inspectie/schouw, BVC, waterkering, flora & fauna) als net
// PDF-bestand om te delen met de opdrachtgever, met vaste bestandsnamen en metadata zodat het ook in hun systemen past.
// Per project stelt de beheerder per soort het rapport samen: welke blokken, in welke volgorde, met welke titels,
// eigen tekstblokken en handtekeningvakken. Deze module is puur (geen DOM): gegevens + sjabloon → pdfmake-definitie.

const SOORTEN = {
  werk: { label: 'Werkregistratie', titel: 'Werkregistratie' },
  inspectie: { label: 'Inspectie / schouw', titel: 'Inspectierapport' },
  bvc: { label: 'Boomveiligheidscontrole', titel: 'Rapport boomveiligheidscontrole' },
  stowa: { label: 'Inspectie waterkering', titel: 'Inspectierapport waterkering' },
  vrijgave: { label: 'Flora & fauna vrijgave', titel: 'Flora- en fauna-vrijgave' },
};

/** Alle blokken die in een rapport kunnen staan. soorten: voor welke registraties het blok zinvol is. */
const BLOKKEN = {
  samenvatting: { titel: 'Oordeel en status', uitleg: 'Oordeel, conditie of besluit met de status bovenaan het rapport.', soorten: ['werk', 'inspectie', 'bvc', 'stowa', 'vrijgave'] },
  object: { titel: 'Object', uitleg: 'Objectcode, naam, type, locatie en beheerder.', soorten: ['werk', 'inspectie', 'bvc', 'stowa'], opties: { gis: false } },
  registratie: { titel: 'Gegevens registratie', uitleg: 'Datum, uitvoerder of inspecteur, werkpakket en ronde, uren.', soorten: ['werk', 'inspectie', 'bvc', 'stowa', 'vrijgave'] },
  omschrijving: { titel: 'Omschrijving', uitleg: 'Omschrijving, samenvatting, vervolg en opmerkingen.', soorten: ['werk', 'inspectie'] },
  bevindingen: { titel: 'Overzicht bevindingen', uitleg: 'Tabel met gebreken of bevindingen, maatregel, urgentie en raming.', soorten: ['inspectie'], opties: { kosten: true } },
  details: { titel: 'Detailbevindingen', uitleg: 'Per gebrek of bevinding alle gegevens met foto\'s.', soorten: ['inspectie'] },
  inhoud: { titel: 'Gegevens', uitleg: 'Alle gegevens van het formulier (boom, waterkering, besluit en waarnemingen).', soorten: ['bvc', 'stowa', 'vrijgave'] },
  velden: { titel: 'Extra gegevens', uitleg: 'Eigen formuliervelden van het project.', soorten: ['werk', 'inspectie', 'bvc', 'stowa', 'vrijgave'] },
  fotos: { titel: "Foto's", uitleg: "Foto's (vóór en ná apart), met onderschrift.", soorten: ['werk', 'inspectie', 'bvc', 'stowa', 'vrijgave'], opties: { grootte: 'middel', onderschrift: true } },
  locatie: { titel: 'Locatie', uitleg: 'Luchtfoto van het object met de bevindingen en een kaart van de omgeving (PDOK), met een link naar de kaart.', soorten: ['werk', 'inspectie', 'bvc', 'stowa', 'vrijgave'] },
  beoordeling: { titel: 'Beoordeling', uitleg: 'Goedkeuring of afkeuring van de registratie.', soorten: ['werk', 'inspectie', 'bvc', 'stowa'] },
  handtekening: { titel: 'Ondertekening', uitleg: 'Handtekeningvakken (met de digitale handtekening als die er is).', soorten: ['werk', 'inspectie', 'bvc', 'stowa', 'vrijgave'], opties: { vakken: 'Uitvoerder, Opdrachtgever' } },
  systeem: { titel: 'Gegevens voor systemen', uitleg: 'Unieke kenmerken (registratie-id, object-id, codes, tijdstippen) om het rapport in andere systemen te koppelen.', soorten: ['werk', 'inspectie', 'bvc', 'stowa', 'vrijgave'] },
};
const TEKSTBLOK = 'tekst:';
const FOTO_GROOTTE = { klein: 4, middel: 3, groot: 2, heel: 1 };

const STANDAARD_VOLGORDE = {
  werk: ['samenvatting', 'object', 'registratie', 'omschrijving', 'velden', 'fotos', 'locatie', 'beoordeling', 'handtekening', 'systeem'],
  inspectie: ['samenvatting', 'object', 'registratie', 'omschrijving', 'bevindingen', 'details', 'velden', 'fotos', 'locatie', 'beoordeling', 'handtekening', 'systeem'],
  bvc: ['samenvatting', 'object', 'registratie', 'inhoud', 'velden', 'fotos', 'locatie', 'beoordeling', 'handtekening', 'systeem'],
  stowa: ['samenvatting', 'object', 'registratie', 'inhoud', 'velden', 'fotos', 'locatie', 'beoordeling', 'handtekening', 'systeem'],
  vrijgave: ['samenvatting', 'registratie', 'inhoud', 'velden', 'fotos', 'locatie', 'handtekening', 'systeem'],
};
// Locatie staat aan: de app laat er kaartjes in zien (luchtfoto + omgeving), geen coördinaten.
const STANDAARD_UIT = new Set(['systeem']);

const ALGEMEEN_STANDAARD = {
  organisatie: '', logo: '', kleur: '#0b4f6c', voettekst: '', paginanummers: true, rapportdatum: true,
  bestandsnaam: '{project}_{object}_{soort}_{datum}', json: false,
};

/** Standaardsjabloon voor één soort. */
const VAKKEN = { werk: 'Uitvoerder, Opdrachtgever', inspectie: 'Inspecteur, Opdrachtgever', bvc: 'Boomveiligheidscontroleur, Opdrachtgever', stowa: 'Inspecteur, Opdrachtgever', vrijgave: 'Ecoloog, Opdrachtgever' };
const standaardOpties = (id, soort) => ({ ...(BLOKKEN[id]?.opties ?? {}), ...(id === 'handtekening' ? { vakken: VAKKEN[soort] ?? BLOKKEN.handtekening.opties.vakken } : {}) });
function standaardSoort(soort) {
  return {
    titel: SOORTEN[soort]?.titel ?? 'Rapport',
    blokken: (STANDAARD_VOLGORDE[soort] ?? []).map((id) => ({ id, aan: !STANDAARD_UIT.has(id), titel: BLOKKEN[id].titel, opties: standaardOpties(id, soort) })),
  };
}

/**
 * Het sjabloon voor een soort uit de projectinstellingen, aangevuld met de standaard: nieuwe blokken van de app komen
 * er (uitgeschakeld) achter, onbekende blokken vallen weg, eigen tekstblokken blijven.
 */
function sjabloon(rapporten, soort) {
  const eigen = rapporten?.soorten?.[soort];
  const std = standaardSoort(soort);
  const algemeen = { ...ALGEMEEN_STANDAARD, ...(rapporten?.algemeen ?? {}) };
  if (!eigen?.blokken) return { ...std, titel: eigen?.titel || std.titel, algemeen };
  const geldig = (b) => b.id.startsWith(TEKSTBLOK) || BLOKKEN[b.id]?.soorten.includes(soort);
  const blokken = eigen.blokken.filter(geldig).map((b) => ({ ...b, opties: { ...standaardOpties(b.id, soort), ...(b.opties ?? {}) } }));
  for (const b of std.blokken) if (!blokken.some((x) => x.id === b.id)) blokken.push({ ...b, aan: false });
  return { titel: eigen.titel || std.titel, blokken, algemeen };
}

/** Bestandsnaam uit het patroon, bijv. {project}_{object}_{soort}_{datum} → "Park_Zuid_KW-001_Inspectierapport_2026-11-26.pdf". */
function bestandsnaam(patroon, delen, extensie = 'pdf') {
  const schoon = (x) => String(x ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  const naam = String(patroon || ALGEMEEN_STANDAARD.bestandsnaam).replace(/\{(\w+)\}/g, (_, k) => schoon(delen[k])).replace(/_+/g, '_').replace(/^[_.-]+|[_.-]+$/g, '');
  return `${(naam || 'rapport').slice(0, 150)}.${extensie}`;
}

/** Machineleesbare versie van het rapport (zonder foto's), voor import in andere systemen. */
function gegevensJson(d, { gemaakt = '' } = {}) {
  const kv = (lijst) => Object.fromEntries((lijst ?? []).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, v]));
  return {
    formaat: 'baasoverbuiten-registratie/1', gemaakt, soort: d.soort, titel: d.titel,
    project: d.project, kenmerken: kv(d.systeem), object: kv(d.object?.velden), objectGis: kv(d.object?.gis),
    oordeel: d.oordeel?.label ?? null, status: d.status ?? null, registratie: kv(d.registratie),
    omschrijving: Object.fromEntries((d.omschrijving ?? []).map((x) => [x.titel, x.tekst])),
    bevindingen: d.bevindingen ? d.bevindingen.rijen.map((r) => Object.fromEntries(d.bevindingen.kolommen.map((k, n) => [k, r[n]]))) : [],
    gegevens: (d.inhoud ?? []).map((s) => ({ titel: s.titel, velden: kv(s.velden), tabel: s.tabel ?? null })),
    extra: kv(d.velden), locatie: d.locatie ?? null, beoordeling: d.beoordeling ?? null,
    fotos: (d.fotos ?? []).map((g) => ({ titel: g.titel, aantal: g.items.length })),
  };
}

// ---------------------------------------------------------------------------
// pdfmake-definitie
// ---------------------------------------------------------------------------
const GRIJS = '#5b6875';
const LIJN = '#d5dbe1';
const tekst = (v) => (v === null || v === undefined || v === '' ? '–' : String(v));
const lichtVan = (hex, f = 0.88) => {
  const m = /^#?([\da-f]{6})$/i.exec(String(hex ?? ''));
  if (!m) return '#eef2f5';
  const n = parseInt(m[1], 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((x) => Math.round(x + (255 - x) * f));
  return `#${c.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
};
const contrast = (hex) => {
  const m = /^#?([\da-f]{6})$/i.exec(String(hex ?? ''));
  if (!m) return '#ffffff';
  const n = parseInt(m[1], 16);
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 160 ? '#1d2a36' : '#ffffff';
};
const kop = (t, kleur) => ({ text: t, style: 'h2', color: kleur, margin: [0, 14, 0, 6] });
/** Breedte van de inhoud op A4 met marges van 40 pt. */
const INHOUD_BREEDTE = 595.28 - 80;
/**
 * Een kaartbeeld met daarover de vormen (fracties 0–1 van het beeld, y naar beneden): het object, de bevindingen
 * (genummerd) of het kader van de detailkaart. De tekening ligt los over het beeld (relativePosition).
 */
function kaartBeeld(k, breedte) {
  const h = breedte / (k.verhouding || 1.6);
  const P = ([fx, fy]) => ({ x: Math.max(0, Math.min(breedte, fx * breedte)), y: Math.max(0, Math.min(h, fy * h)) });
  const lijnen = [];
  const punten = [];
  for (const v of k.vormen ?? []) {
    if (!v.punten?.length) continue;
    if (v.soort === 'vlak' && v.punten.length > 2) lijnen.push({ type: 'polyline', points: v.punten.map(P), closePath: true, lineWidth: 2, lineColor: v.kleur, color: v.kleur, fillOpacity: 0.18 });
    else if (v.soort === 'lijn' && v.punten.length > 1) lijnen.push({ type: 'polyline', points: v.punten.map(P), lineWidth: 3, lineColor: v.kleur, lineCap: 'round' });
    else if (v.soort === 'kader') {
      const [a, b] = v.punten.map(P);
      lijnen.push({ type: 'rect', x: a.x, y: a.y, w: Math.max(3, b.x - a.x), h: Math.max(3, b.y - a.y), lineWidth: 1.5, lineColor: v.kleur });
    } else punten.push({ ...P(v.punten[0]), kleur: v.kleur, label: v.label });
  }
  // Een punt zonder nummer (het object) krijgt een witte en een donkere rand: zichtbaar op luchtfoto en kaart.
  const tekening = [...lijnen, ...punten.flatMap((p) => (p.label
    ? [{ type: 'ellipse', x: p.x, y: p.y, r1: 6.5, r2: 6.5, color: p.kleur, lineColor: '#ffffff', lineWidth: 1.2 }]
    : [{ type: 'ellipse', x: p.x, y: p.y, r1: 7, r2: 7, lineColor: '#ffffff', lineWidth: 2 }, { type: 'ellipse', x: p.x, y: p.y, r1: 5, r2: 5, color: p.kleur, lineColor: '#1d2a36', lineWidth: 1 }]))];
  return [
    { image: k.data, width: breedte, height: h },
    ...(tekening.length ? [{ canvas: tekening, relativePosition: { x: 0, y: -h } }] : []),
    ...punten.filter((p) => p.label).map((p) => {
      const grootte = p.label.length > 2 ? 5.5 : 7;
      return { text: p.label, fontSize: grootte, bold: true, color: '#ffffff', relativePosition: { x: p.x - p.label.length * grootte * 0.29, y: p.y - h - grootte * 0.62 } };
    }),
    { text: k.onderschrift, style: 'klein', color: GRIJS, margin: [0, 2, 0, 0] },
  ];
}
// Een lege tabel laat pdfmake vastlopen ("reading 'length'"), bijv. een bevinding zonder urgentie, maatregel en plaats.
const sleutelwaarde = (rijen, opties) => (rijen?.length ? sleutelwaardeTabel(rijen, opties) : { text: '' });
const sleutelwaardeTabel = (rijen, { klein = false } = {}) => ({
  table: { widths: [rijen.some(([k]) => String(k ?? '').length > 34) ? 230 : klein ? 130 : 150, '*'], body: rijen.map(([k, v]) => [{ text: k, style: 'label' }, { text: tekst(v), style: klein ? 'klein' : 'waarde' }]) },
  layout: { hLineWidth: (i, node) => (i === 0 || i === node.table.body.length ? 0 : 0.5), vLineWidth: () => 0, hLineColor: () => LIJN, paddingTop: () => 3, paddingBottom: () => 3, paddingLeft: () => 0 },
});
const tabel = ({ kolommen, rijen }, kleur, { totaal = null } = {}) => ({
  table: {
    headerRows: 1, dontBreakRows: true,
    widths: kolommen.map((_, n) => (n === 0 && kolommen.length > 3 ? 'auto' : '*')),
    body: [
      kolommen.map((k) => ({ text: k, style: 'th', fillColor: lichtVan(kleur, 0.86) })),
      ...rijen.map((r) => r.map((c) => (c && typeof c === 'object' && c.chip ? chip(c.chip, c.kleur) : { text: tekst(c), style: 'td' }))),
      ...(totaal ? [[{ text: totaal[0], style: 'td', bold: true, colSpan: kolommen.length - 1 }, ...Array(kolommen.length - 2).fill(''), { text: totaal[1], style: 'td', bold: true }]] : []),
    ],
  },
  layout: { hLineWidth: (i) => (i === 0 ? 0 : 0.5), vLineWidth: () => 0, hLineColor: () => LIJN, paddingTop: () => 4, paddingBottom: () => 4 },
});
const chip = (label, kleur) => ({
  table: { body: [[{ text: tekst(label), color: contrast(kleur), fillColor: kleur || '#8a96a3', bold: true, fontSize: 8.5, margin: [4, 1, 4, 1] }]] },
  layout: 'noBorders',
});
const FOTO_TIJD = new Intl.DateTimeFormat('nl-NL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam' });
/**
 * Stempel onder een foto (app-PDF én API-export): "27-11-2026 21:35 · Locatie", met Locatie als link naar de kaart.
 * Geen coördinaten: die zeggen de lezer niets. Tijd in Nederlandse tijd; "(upload)" als het het moment van uploaden is.
 * @param info fotoInfo { op, lat, lng, bronTijd } (door de app bij de foto bewaard)
 */
function fotoStempel(info, kleur = ALGEMEEN_STANDAARD.kleur) {
  const d = info?.op ? new Date(info.op) : null;
  const tijd = d && !Number.isNaN(d.getTime()) ? `${FOTO_TIJD.format(d).replace(',', '')}${info.bronTijd === 'upload' ? ' (upload)' : ''}` : '';
  const heeftPlek = info?.lat != null && info?.lng != null && Number.isFinite(Number(info.lat)) && Number.isFinite(Number(info.lng));
  if (!tijd && !heeftPlek) return 'Datum en locatie niet vastgelegd';
  return [
    tijd || 'Datum niet vastgelegd', '  ·  ',
    heeftPlek ? { text: 'Locatie', link: `https://www.google.com/maps/search/?api=1&query=${Number(info.lat).toFixed(6)},${Number(info.lng).toFixed(6)}`, color: kleur, decoration: 'underline' } : 'geen locatie',
  ];
}

const fotoRaster = (items, n, onderschrift) => {
  const breedte = (515 - (n - 1) * 8) / n;
  const rijen = [];
  for (let i = 0; i < items.length; i += n) {
    rijen.push({
      columns: Array.from({ length: n }, (_, k) => {
        const f = items[i + k];
        if (!f) return { width: breedte, text: '' };
        return { width: breedte, stack: [{ image: f.data, fit: [breedte, breedte * 0.75] }, ...(onderschrift && f.onderschrift ? [{ text: f.onderschrift, style: 'onderschrift' }] : [])] };
      }),
      columnGap: 8, margin: [0, 0, 0, 8], unbreakable: true,
    });
  }
  return rijen;
};

/**
 * pdfmake-documentdefinitie voor één registratie.
 * @param d   genormaliseerde gegevens (zie rapportGegevens in app.js)
 * @param sj  sjabloon (zie sjabloon())
 */
function documentDefinitie(d, sj, { vandaag = '', datumNL = (x) => x } = {}) {
  const a = sj.algemeen ?? ALGEMEEN_STANDAARD;
  const kleur = /^#[\da-f]{6}$/i.test(a.kleur) ? a.kleur : ALGEMEEN_STANDAARD.kleur;
  const inhoud = [];
  // Titelblok
  inhoud.push({
    columns: [
      { width: '*', stack: [
        { text: sj.titel || d.titel, style: 'h1', color: kleur },
        ...(d.ondertitel ? [{ text: d.ondertitel, style: 'ondertitel' }] : []),
        { text: [d.project?.naam, d.project?.opdrachtgever ? `Opdrachtgever: ${d.project.opdrachtgever}` : ''].filter(Boolean).join('  ·  '), style: 'klein', color: GRIJS, margin: [0, 2, 0, 0] },
      ] },
      ...(a.rapportdatum ? [{ width: 'auto', stack: [{ text: 'Rapportdatum', style: 'label', alignment: 'right' }, { text: datumNL(vandaag), alignment: 'right', fontSize: 10 }] }] : []),
    ],
    margin: [0, 0, 0, 4],
  });
  inhoud.push({ canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 2, lineColor: kleur }], margin: [0, 4, 0, 6] });

  const blokken = (sj.blokken ?? []).filter((b) => b.aan);
  for (const b of blokken) {
    const titel = b.titel || BLOKKEN[b.id]?.titel || '';
    if (b.id.startsWith(TEKSTBLOK)) {
      if (b.opties?.tekst || titel) inhoud.push({ stack: [...(titel ? [kop(titel, kleur)] : []), { text: b.opties?.tekst ?? '', style: 'waarde' }], unbreakable: true });
      continue;
    }
    switch (b.id) {
      case 'samenvatting': {
        const cel = [];
        if (d.oordeel) cel.push({ stack: [{ text: d.oordeel.titel || 'Oordeel', style: 'label' }, chip(d.oordeel.label, d.oordeel.kleur)] });
        if (d.status) cel.push({ stack: [{ text: 'Status', style: 'label' }, { text: d.status, bold: true, fontSize: 10 }] });
        if (d.beoordeling?.status) cel.push({ stack: [{ text: 'Beoordeling', style: 'label' }, { text: d.beoordeling.status, bold: true, fontSize: 10 }] });
        if (d.kernTekst) cel.push({ width: '*', stack: [{ text: d.kernTekst.titel, style: 'label' }, { text: d.kernTekst.tekst, fontSize: 10 }] });
        if (cel.length) inhoud.push({ table: { widths: ['*'], body: [[{ columns: cel.map((c) => ({ width: c.width ?? 'auto', ...c })), columnGap: 24, fillColor: lichtVan(kleur, 0.93), margin: [8, 6, 8, 6] }]] }, layout: 'noBorders', margin: [0, 4, 0, 2] });
        break;
      }
      case 'object':
        if (!d.object) break;
        inhoud.push({ stack: [kop(titel, kleur), sleutelwaarde(d.object.velden), ...(b.opties?.gis && d.object.gis?.length ? [{ text: 'Kenmerken uit het GIS-bestand', style: 'label', margin: [0, 6, 0, 2] }, sleutelwaarde(d.object.gis, { klein: true })] : [])], unbreakable: !b.opties?.gis });
        break;
      case 'registratie':
        if (d.registratie?.length) inhoud.push({ stack: [kop(titel, kleur), sleutelwaarde(d.registratie)], unbreakable: true });
        break;
      case 'omschrijving':
        if (d.omschrijving?.length) inhoud.push(kop(titel, kleur), ...d.omschrijving.map((x) => ({ stack: [...(x.titel && x.titel !== titel ? [{ text: x.titel, style: 'label' }] : []), { text: tekst(x.tekst), style: 'waarde', margin: [0, 1, 0, 6] }] })));
        break;
      case 'bevindingen':
        if (!d.bevindingen) break;
        if (!d.bevindingen.rijen.length) { inhoud.push(kop(titel, kleur), { text: d.bevindingen.leeg || 'Geen bevindingen.', style: 'waarde' }); break; }
        {
          const metKosten = b.opties?.kosten !== false && d.bevindingen.kostenKolom != null;
          const weg = metKosten ? -1 : d.bevindingen.kostenKolom;
          const kolommen = d.bevindingen.kolommen.filter((_, n) => n !== weg);
          const rijen = d.bevindingen.rijen.map((r) => r.filter((_, n) => n !== weg));
          inhoud.push(kop(titel, kleur), tabel({ kolommen, rijen }, kleur, { totaal: metKosten ? d.bevindingen.totaal : null }));
        }
        break;
      case 'details':
        if (!d.details?.length) break;
        inhoud.push(kop(titel, kleur));
        d.details.forEach((x, n) => {
          inhoud.push({
            stack: [
              { columns: [{ text: `${n + 1}. ${x.titel}`, bold: true, fontSize: 11, width: '*' }, ...(x.chip ? [{ width: 'auto', ...chip(x.chip.label, x.chip.kleur) }] : [])], margin: [0, 6, 0, 4] },
              sleutelwaarde(x.velden ?? []),
              ...(x.teksten ?? []).map(([k, v]) => ({ stack: [{ text: k, style: 'label', margin: [0, 4, 0, 0] }, { text: tekst(v), style: 'waarde' }] })),
              ...(x.fotos?.length ? [{ text: '', margin: [0, 4] }, ...fotoRaster(x.fotos, x.fotosPerRij ?? 4, x.fotoOnderschrift !== false)] : []),
            ],
            margin: [0, 0, 0, 6], unbreakable: (x.fotos?.length ?? 0) <= 4,
          });
        });
        break;
      case 'inhoud':
        for (const s of d.inhoud ?? []) {
          const delen = [kop(s.titel || titel, kleur)];
          if (s.velden?.length) delen.push(sleutelwaarde(s.velden));
          if (s.tekst) delen.push({ text: s.tekst, style: 'waarde' });
          if (s.tabel?.rijen?.length) delen.push(tabel(s.tabel, kleur));
          inhoud.push({ stack: delen, unbreakable: (s.velden?.length ?? 0) < 14 && !(s.tabel?.rijen?.length > 6) });
        }
        break;
      case 'velden':
        if (d.velden?.length) inhoud.push({ stack: [kop(titel, kleur), sleutelwaarde(d.velden)] });
        break;
      case 'fotos': {
        const groepen = (d.fotos ?? []).filter((g) => g.items.length);
        if (!groepen.length) break;
        const n = FOTO_GROOTTE[b.opties?.grootte] ?? FOTO_GROOTTE.middel;
        // De kop en de naam van de groep blijven bij de eerste rij foto's (geen losse kop onderaan een pagina).
        groepen.forEach((g, gi) => {
          const rijen = fotoRaster(g.items, n, b.opties?.onderschrift !== false);
          const kopjes = [...(gi === 0 ? [kop(titel, kleur)] : []), ...(groepen.length > 1 || g.titel !== titel ? [{ text: `${g.titel} (${g.items.length})`, style: 'label', margin: [0, 2, 0, 4] }] : [])];
          rijen[0] = { stack: [...kopjes, rijen[0]], unbreakable: true };
          inhoud.push(...rijen);
        });
        break;
      }
      case 'locatie':
        if (!d.locatie) break;
        if (d.locatie.kaarten) {
          // Kaartjes in plaats van coördinaten (taakrapport): naast elkaar, met het object en de bevindingen erop.
          const n = d.locatie.kaarten.length;
          const breedte = n > 1 ? (INHOUD_BREEDTE - 12) / 2 : INHOUD_BREEDTE;
          inhoud.push({ stack: [kop(titel, kleur),
            ...(n ? [{ columns: d.locatie.kaarten.map((k) => ({ width: breedte, stack: kaartBeeld(k, breedte) })), columnGap: 12 }] : []),
            ...(d.locatie.geenKaart ? [{ text: d.locatie.geenKaart, style: 'klein', color: GRIJS }] : []),
            ...(d.locatie.omschrijving ? [sleutelwaarde([['Omschrijving', d.locatie.omschrijving]])] : []),
            ...(d.locatie.link ? [{ text: 'Bekijk op de kaart', link: d.locatie.link, color: kleur, decoration: 'underline', fontSize: 9, margin: [0, 4, 0, 0] }] : [])], unbreakable: true });
          break;
        }
        inhoud.push({ stack: [kop(titel, kleur), sleutelwaarde([['WGS84', d.locatie.wgs], ['RD (EPSG:28992)', d.locatie.rd], ['Omschrijving', d.locatie.omschrijving]].filter(([, v]) => v)), ...(d.locatie.link ? [{ text: 'Bekijk op de kaart', link: d.locatie.link, color: kleur, decoration: 'underline', fontSize: 9, margin: [0, 4, 0, 0] }] : [])], unbreakable: true });
        break;
      case 'beoordeling':
        if (d.beoordeling) inhoud.push({ stack: [kop(titel, kleur), sleutelwaarde([['Status', d.beoordeling.status], ['Door', d.beoordeling.door], ['Datum', d.beoordeling.op], ['Toelichting', d.beoordeling.reden]].filter(([, v]) => v))], unbreakable: true });
        break;
      case 'handtekening': {
        const labels = String(b.opties?.vakken ?? '').split(',').map((x) => x.trim()).filter(Boolean);
        const digitaal = d.handtekeningen ?? [];
        const vakken = [...digitaal.map((h) => ({ label: h.label, naam: h.naam, data: h.data, datum: h.datum })),
          ...labels.filter((l) => !digitaal.some((h) => h.label.toLowerCase() === l.toLowerCase())).map((l) => ({ label: l, naam: /^(uitvoer|inspect|controleur|boomveiligheid|ecolo|deskundige)/i.test(l) ? d.uitvoerder : '' }))];
        if (!vakken.length) break;
        const rijen = [];
        for (let i = 0; i < vakken.length; i += 2) {
          rijen.push({
            columns: [0, 1].map((k) => {
              const v = vakken[i + k];
              if (!v) return { width: '*', text: '' };
              return { width: '*', stack: [
                { text: v.label, style: 'label' },
                v.data ? { image: v.data, fit: [180, 60], margin: [0, 4, 0, 2] } : { text: ' ', margin: [0, 30, 0, 0] },
                { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 220, y2: 0, lineWidth: 0.7, lineColor: '#6b7785' }] },
                { text: [v.naam, v.datum].filter(Boolean).join('  ·  ') || 'Naam en datum', style: 'klein', color: v.naam ? '#1d2a36' : GRIJS, margin: [0, 2, 0, 0] },
              ] };
            }),
            columnGap: 30, margin: [0, 4, 0, 10],
          });
        }
        inhoud.push({ stack: [kop(titel, kleur), ...rijen], unbreakable: true });
        break;
      }
      case 'systeem':
        if (d.systeem?.length) inhoud.push({ stack: [kop(titel, kleur), sleutelwaarde(d.systeem, { klein: true })], unbreakable: true });
        break;
      default:
    }
  }
  if (d.voetnoot) inhoud.push({ text: d.voetnoot, style: 'onderschrift', margin: [0, 14, 0, 0] });

  return {
    pageSize: 'A4',
    pageMargins: [40, a.logo || a.organisatie ? 64 : 44, 40, 48],
    info: {
      title: `${sj.titel || d.titel}${d.meta?.object ? ` ${d.meta.object}` : ''}`,
      author: a.organisatie || d.project?.naam || '',
      subject: d.meta?.onderwerp ?? '',
      keywords: (d.meta?.trefwoorden ?? []).filter(Boolean).join(', '),
      creator: 'BaasOverBuiten',
      producer: 'BaasOverBuiten',
    },
    header: a.logo || a.organisatie ? () => ({
      columns: [
        ...(a.logo ? [{ image: a.logo, fit: [110, 30], width: 'auto' }] : []),
        { text: a.organisatie || '', bold: true, fontSize: 10, color: kleur, margin: [a.logo ? 10 : 0, 8, 0, 0], width: '*' },
        { text: `${sj.titel || d.titel}${d.meta?.object ? ` · ${d.meta.object}` : ''}`, fontSize: 8, color: GRIJS, alignment: 'right', margin: [0, 10, 0, 0], width: 'auto' },
      ],
      margin: [40, 22, 40, 0],
    }) : undefined,
    footer: (pagina, aantal) => ({
      columns: [
        { text: [a.voettekst, d.meta?.kenmerk ? `Kenmerk ${d.meta.kenmerk}` : ''].filter(Boolean).join('  ·  '), fontSize: 7.5, color: GRIJS, width: '*' },
        ...(a.paginanummers !== false ? [{ text: `Pagina ${pagina} van ${aantal}`, fontSize: 7.5, color: GRIJS, alignment: 'right', width: 'auto' }] : []),
      ],
      margin: [40, 16, 40, 0],
    }),
    content: inhoud,
    defaultStyle: { font: 'Roboto', fontSize: 9.5, lineHeight: 1.15, color: '#1d2a36' },
    styles: {
      h1: { fontSize: 19, bold: true },
      ondertitel: { fontSize: 11, color: '#1d2a36', margin: [0, 2, 0, 0] },
      h2: { fontSize: 12, bold: true },
      label: { fontSize: 7.5, color: GRIJS, bold: true, characterSpacing: 0.3 },
      waarde: { fontSize: 9.5 },
      klein: { fontSize: 8.5 },
      th: { fontSize: 8, bold: true, color: '#1d2a36' },
      td: { fontSize: 8.5 },
      onderschrift: { fontSize: 7.5, color: GRIJS, margin: [0, 2, 0, 0] },
    },
  };
}
return { SOORTEN, BLOKKEN, TEKSTBLOK, FOTO_GROOTTE, ALGEMEEN_STANDAARD, standaardSoort, sjabloon, bestandsnaam, gegevensJson, fotoStempel, documentDefinitie };
})();

// ---- js/nen2767.js ----
const __js_nen2767_js = (() => {
// Conditiebepaling volgens de systematiek van NEN 2767 (indicatief).
// Een gebrek wordt beoordeeld op ernst, intensiteit en omvang; samen leveren
// die een conditiescore van 1 (uitstekend) t/m 6 (zeer slecht) op.
// Pure functies, zonder afhankelijkheden van de browser, zodat ze testbaar zijn.

const CONDITIES = {
  1: { label: 'Uitstekend', omschrijving: 'Incidenteel geringe gebreken', kleur: '#1a7f37' },
  2: { label: 'Goed', omschrijving: 'Incidenteel beginnende veroudering', kleur: '#4c9a2a' },
  3: { label: 'Redelijk', omschrijving: 'Plaatselijk zichtbare veroudering', kleur: '#c9a400' },
  4: { label: 'Matig', omschrijving: 'Functievervulling van bouw- en installatiedelen in gevaar', kleur: '#e07b00' },
  5: { label: 'Slecht', omschrijving: 'De veroudering is onomkeerbaar', kleur: '#d1452f' },
  6: { label: 'Zeer slecht', omschrijving: 'Technisch rijp voor sloop', kleur: '#8b1a1a' },
};

const ERNST = {
  gering: { waarde: 1, label: 'Gering' },
  serieus: { waarde: 2, label: 'Serieus' },
  ernstig: { waarde: 3, label: 'Ernstig' },
};

const INTENSITEIT = {
  1: 'Beginstadium',
  2: 'Gevorderd stadium',
  3: 'Eindstadium',
};

const OMVANG_KLASSEN = [
  { klasse: 1, max: 2, label: 'Incidenteel (< 2%)' },
  { klasse: 2, max: 10, label: 'Plaatselijk (2–10%)' },
  { klasse: 3, max: 30, label: 'Regelmatig (10–30%)' },
  { klasse: 4, max: 70, label: 'Aanzienlijk (30–70%)' },
  { klasse: 5, max: Infinity, label: 'Algemeen (≥ 70%)' },
];

const URGENTIES = [
  { id: 'direct', label: 'Direct (veiligheid)', rang: 1 },
  { id: '3maanden', label: 'Binnen 3 maanden', rang: 2 },
  { id: '1jaar', label: 'Binnen 1 jaar', rang: 2 },
  { id: '3jaar', label: 'Binnen 3 jaar', rang: 3 },
  { id: '5jaar', label: 'Binnen 5 jaar', rang: 4 },
  { id: 'monitoren', label: 'Monitoren', rang: 5 },
];

function omvangKlasse(percentage) {
  const p = Number(percentage);
  if (!Number.isFinite(p) || p < 0) return 1;
  return OMVANG_KLASSEN.find((k) => p < k.max).klasse;
}

// Zwaarte van een gebrek: ernst (1-3) gecombineerd met intensiteit (1-3) → 1-5.
function zwaarte(ernst, intensiteit) {
  const e = ERNST[ernst]?.waarde ?? 1;
  const i = clamp(Number(intensiteit) || 1, 1, 3);
  return e + i - 1;
}

// Conditiescore (1-6) van één gebrek.
function gebrekScore(gebrek) {
  const handmatig = Number(gebrek?.conditieHandmatig);
  if (handmatig >= 1 && handmatig <= 6) return handmatig;
  const product = zwaarte(gebrek?.ernst, gebrek?.intensiteit) * omvangKlasse(gebrek?.omvang);
  if (product <= 1) return 1;
  if (product <= 3) return 2;
  if (product <= 6) return 3;
  if (product <= 10) return 4;
  if (product <= 16) return 5;
  return 6;
}

// De conditie van een inspectie wordt bepaald door het maatgevende (slechtste) gebrek.
// Zonder gebreken is de conditie 1.
function inspectieScore(inspectie) {
  const gebreken = inspectie?.gebreken ?? [];
  if (gebreken.length === 0) return 1;
  return Math.max(...gebreken.map(gebrekScore));
}

// Datum (YYYY-MM-DD) van de volgende inspectie op basis van het interval in jaren.
function volgendeInspectie(laatsteDatum, intervalJaren) {
  if (!laatsteDatum) return null;
  const d = new Date(`${laatsteDatum}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  const jaren = Number(intervalJaren) > 0 ? Number(intervalJaren) : 1;
  const maanden = Math.round(jaren * 12);
  const doel = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + maanden, 1));
  const laatsteDag = new Date(Date.UTC(doel.getUTCFullYear(), doel.getUTCMonth() + 1, 0)).getUTCDate();
  doel.setUTCDate(Math.min(d.getUTCDate(), laatsteDag));
  return doel.toISOString().slice(0, 10);
}

// Status van de inspectieplanning ten opzichte van vandaag.
function planningStatus(volgendeDatum, vandaag) {
  if (!volgendeDatum) return 'onbekend';
  const dagen = Math.round((Date.parse(volgendeDatum) - Date.parse(vandaag)) / 86400000);
  if (dagen < 0) return 'verlopen';
  if (dagen <= 90) return 'binnenkort';
  return 'gepland';
}

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}
return { CONDITIES, ERNST, INTENSITEIT, OMVANG_KLASSEN, URGENTIES, omvangKlasse, zwaarte, gebrekScore, inspectieScore, volgendeInspectie, planningStatus };
})();

// ---- js/inspectietypen.js ----
const __js_inspectietypen_js = (() => {
// Inspectietypen: per inspectie een methodiek (NEN 2767, oordeel met eigen schaal, of checklist), per project in te
// stellen en via de formulierenbibliotheek van het bedrijf naar andere projecten te kopiëren. Puur en testbaar.

const METHODIEKEN = {
  nen: {
    label: 'NEN 2767', kort: 'NEN 2767',
    uitleg: 'Gebreken met ernst, intensiteit en omvang; conditiescore 1–6. Met een decompositie per bouwdeel.',
  },
  oordeel: {
    label: 'Oordeel met eigen schaal', kort: 'Oordeel',
    uitleg: 'Per bevinding een onderdeel, gebrek en oordeel uit je eigen schaal (bijv. goed / matig / slecht). Eenvoudig en snel.',
  },
  checklist: {
    label: 'Checklist', kort: 'Checklist',
    uitleg: 'Vaste controlepunten: in orde, niet in orde of n.v.t. Bij "niet in orde" een foto, toelichting en eventueel een maatregel.',
  },
};

/** Kleuren die in de schaal kunnen worden gekozen (van goed naar slecht). */
const KLEUREN = [
  ['#1a7f37', 'Groen'], ['#6aa84f', 'Lichtgroen'], ['#d99a00', 'Geel'], ['#e8710a', 'Oranje'], ['#d1452f', 'Rood'], ['#8b1a10', 'Donkerrood'], ['#5b6875', 'Grijs'],
];
const STANDAARD_SCHAAL = [
  { waarde: 1, label: 'Goed', kleur: '#1a7f37' },
  { waarde: 2, label: 'Matig', kleur: '#d99a00' },
  { waarde: 3, label: 'Slecht', kleur: '#d1452f' },
];
const CHECK = { ok: 'In orde', nok: 'Niet in orde', nvt: 'N.v.t.' };

// Standaardmethodiek voor de vaste inspectiesoorten (per project aan te passen).
const STANDAARD_METHODIEK = {
  'Conditiemeting NEN 2767': 'nen', 'Nadere / specialistische inspectie': 'nen', 'Duikinspectie': 'nen',
};

const slug = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const schoon = (lijst) => [...new Set((lijst ?? []).map((x) => String(x ?? '').trim()).filter(Boolean))];

/** Standaardtypen uit de vaste soorten (zonder de protocollen BVC en STOWA). */
function standaardTypen(soorten, protocollen = []) {
  return soorten.filter((s) => !protocollen.includes(s)).map((naam) => ({
    id: `std-${slug(naam)}`, naam, standaard: true, methodiek: STANDAARD_METHODIEK[naam] ?? 'oordeel',
    omschrijving: '', schaal: STANDAARD_SCHAAL.map((x) => ({ ...x })), onderdelen: [], gebreken: [], punten: [], oordeelRegel: 'slechtste',
  }));
}

/**
 * De inspectietypen van een project: standaardtypen (eventueel aangepast of verborgen) plus eigen typen.
 * @returns {object[]} zichtbare typen, standaard eerst in vaste volgorde, daarna eigen typen op naam
 */
function typenVan(project, soorten, protocollen = [], { ookVerborgen = false } = {}) {
  const eigen = project?.inspectietypen ?? [];
  const perNaam = new Map(eigen.map((t) => [t.naam, t]));
  const perId = new Map(eigen.map((t) => [t.id, t]));
  const std = standaardTypen(soorten, protocollen).map((s) => {
    const a = perId.get(s.id) ?? perNaam.get(s.naam);
    return a ? { ...s, ...a, id: s.id, standaard: true } : s;
  });
  const stdIds = new Set(std.map((s) => s.id));
  const stdNamen = new Set(std.map((s) => s.naam));
  const rest = eigen.filter((t) => !stdIds.has(t.id) && !stdNamen.has(t.naam))
    .sort((a, b) => a.naam.localeCompare(b.naam, 'nl'));
  return [...std, ...rest].filter((t) => ookVerborgen || !t.verborgen);
}

const typeVoor = (typen, soort) => (typen ?? []).find((t) => t.naam === soort) ?? null;

/** Methodiek van een opgeslagen inspectie; oude inspecties zonder type zijn NEN 2767. */
function methodiekVan(i) {
  if (i?.bvc) return 'bvc';
  if (i?.stowa) return 'stowa';
  return i?.type?.methodiek ?? 'nen';
}

/** Vraagt het formulier per bevinding naar een onderdeel en een gebrek? Standaard wel; per formulier uit te zetten. */
const vragenVan = (t) => ({ onderdeelAan: t?.onderdeelAan !== false, gebrekAan: t?.gebrekAan !== false });
/**
 * Is een inspectietype een inspectie of een schouw? (Bepaalt welke standaardvragen van het project erin staan.)
 * Zelf in te stellen per type; anders: "schouw" in de naam = schouw.
 */
const GROEPEN = { inspectie: 'Inspectie', schouw: 'Schouw' };
const groepVan = (t) => (GROEPEN[t?.groep] ? t.groep : /schouw/i.test(String(t?.naam ?? '')) ? 'schouw' : 'inspectie');

const vraagtOnderdeel = (t) => t?.onderdeelAan !== false;
const vraagtGebrek = (t) => t?.gebrekAan !== false;

/** Momentopname van het type die bij de inspectie wordt bewaard. */
function momentopname(t) {
  if (!t) return null;
  const { id, naam, methodiek, schaal, onderdelen, gebreken, punten, oordeelRegel, overzichtsfotos, bron } = t;
  return { id, naam, methodiek, groep: groepVan(t), schaal, onderdelen, gebreken, punten, oordeelRegel, overzichtsfotos: Boolean(overzichtsfotos), ...vragenVan(t),
    ...(t.nen ? { nen: nenVan(t) } : {}), versie: bron?.versie ?? null };
}

const schaalVan = (i) => (i?.type?.schaal?.length ? i.type.schaal : STANDAARD_SCHAAL);
const niveau = (schaal, waarde) => (schaal ?? STANDAARD_SCHAAL).find((x) => Number(x.waarde) === Number(waarde)) ?? null;

/**
 * Oordeel van een inspectie met methodiek 'oordeel' of 'checklist'.
 * @returns {{ waarde: number|null, label: string, kleur: string, tekst: string } | null}
 */
function oordeelVan(i) {
  const m = methodiekVan(i);
  if (m === 'oordeel') {
    const schaal = schaalVan(i);
    let w;
    if (i.type?.oordeelRegel === 'handmatig') w = Number(i.oordeelHandmatig) || null;
    else {
      const ws = (i.gebreken ?? []).map((g) => Number(g.oordeel)).filter((x) => x > 0);
      w = ws.length ? Math.max(...ws) : Number(schaal[0]?.waarde ?? 1);
    }
    const n = w ? niveau(schaal, w) : null;
    return n ? { waarde: n.waarde, label: n.label, kleur: n.kleur, tekst: '' } : { waarde: null, label: 'Geen oordeel', kleur: '#8a96a3', tekst: '' };
  }
  if (m === 'checklist') {
    const c = checklistTelling(i);
    if (!c.totaal) return { waarde: null, label: 'Geen punten', kleur: '#8a96a3', tekst: '' };
    const label = c.nok ? `${c.nok} niet in orde` : 'Alles in orde';
    const kleur = c.nok ? (c.nok >= Math.max(2, Math.ceil(c.beoordeeld / 3)) ? '#d1452f' : '#e8710a') : '#1a7f37';
    return { waarde: c.nok, label, kleur, tekst: `${c.ok} in orde, ${c.nok} niet in orde${c.nvt ? `, ${c.nvt} n.v.t.` : ''}${c.open ? `, ${c.open} open` : ''}` };
  }
  return null;
}

function checklistTelling(i) {
  const t = { totaal: 0, ok: 0, nok: 0, nvt: 0, open: 0, beoordeeld: 0 };
  for (const p of i?.checklist ?? []) {
    t.totaal += 1;
    if (p.status === 'ok') t.ok += 1; else if (p.status === 'nok') t.nok += 1; else if (p.status === 'nvt') t.nvt += 1; else t.open += 1;
  }
  t.beoordeeld = t.ok + t.nok;
  return t;
}

/** Oordeel van één bevinding (methodiek 'oordeel'). */
function bevindingOordeel(i, g) {
  if (methodiekVan(i) === 'checklist') return { label: CHECK.nok, kleur: '#e8710a' };
  const n = niveau(schaalVan(i), g?.oordeel);
  return n ? { label: n.label, kleur: n.kleur } : { label: 'Geen oordeel', kleur: '#8a96a3' };
}

/** Maakt een type netjes en geldig; geeft { type, fouten }. */
function controleer(t, { andereNamen = [] } = {}) {
  const fouten = [];
  const naam = String(t?.naam ?? '').trim();
  if (!naam) fouten.push('Geef het inspectietype een naam.');
  if (naam && andereNamen.some((x) => x.toLowerCase() === naam.toLowerCase())) fouten.push(`Er bestaat al een inspectietype "${naam}".`);
  const methodiek = METHODIEKEN[t?.methodiek] ? t.methodiek : 'oordeel';
  const schaal = (t?.schaal ?? []).map((x) => ({ label: String(x.label ?? '').trim(), kleur: KLEUREN.some(([k]) => k === x.kleur) ? x.kleur : '#5b6875' }))
    .filter((x) => x.label).map((x, n) => ({ waarde: n + 1, ...x }));
  if (methodiek === 'oordeel') {
    if (schaal.length < 2) fouten.push('Een schaal heeft minstens 2 niveaus.');
    if (schaal.length > 6) fouten.push('Een schaal heeft hoogstens 6 niveaus.');
    if (new Set(schaal.map((x) => x.label.toLowerCase())).size !== schaal.length) fouten.push('Elk niveau in de schaal heeft een eigen naam.');
  }
  const punten = schoon(t?.punten);
  if (methodiek === 'checklist' && !punten.length) fouten.push('Voeg minstens één controlepunt toe.');
  return {
    fouten,
    type: {
      ...t, naam, methodiek, groep: groepVan({ ...t, naam }), omschrijving: String(t?.omschrijving ?? '').trim(),
      schaal: schaal.length ? schaal : STANDAARD_SCHAAL.map((x) => ({ ...x })),
      onderdelen: schoon(t?.onderdelen), gebreken: schoon(t?.gebreken), punten,
      oordeelRegel: t?.oordeelRegel === 'handmatig' ? 'handmatig' : 'slechtste',
      // Overzichtsfoto's van de hele inspectie: standaard niet gevraagd, per type aan te zetten.
      overzichtsfotos: Boolean(t?.overzichtsfotos),
      // Onderdeel en gebrek per bevinding: standaard gevraagd, per formulier uit te zetten.
      ...vragenVan(t),
      ...(methodiek === 'nen' || t?.nen ? { nen: nenVan(t) } : {}),
    },
  };
}

/** Extra formuliervelden die (alleen) bij dit inspectietype horen. */
function veldenVanType(velden, naam) {
  return (velden ?? []).filter((d) => d.formulier === 'inspectie' && (d.alleenBij ?? []).includes(naam));
}

/**
 * Zet een type (uit de bibliotheek of een ander project) in een project. Bestaat de naam al, dan wordt dat type
 * vervangen (zelfde id, zodat werkpakketten blijven kloppen). Velden die bij het type horen gaan mee.
 * @returns {{ inspectietypen: object[], velden: object[], type: object, vervangen: boolean }}
 */
function zetInProject(project, type, { velden = [], bron = null, nieuwId }) {
  const lijst = [...(project?.inspectietypen ?? [])];
  const std = String(type.id ?? '').startsWith('std-') ? type.id : null;
  const i = lijst.findIndex((t) => t.naam.toLowerCase() === type.naam.toLowerCase() || (std && t.id === std));
  const { standaard, verborgen, ...rest } = type;
  const id = i >= 0 ? lijst[i].id : (std ?? nieuwId());
  const nieuw = { ...rest, id, bron: bron ?? rest.bron ?? null, verborgen: false };
  if (nieuw.bron) nieuw.bron = { ...nieuw.bron, aangepast: false };
  if (i >= 0) lijst[i] = nieuw; else lijst.push(nieuw);
  // Velden: bestaande velden bij dit type vervangen door die uit de bron.
  const anders = (project?.velden ?? []).filter((d) => !(d.formulier === 'inspectie' && (d.alleenBij ?? []).length === 1 && d.alleenBij[0] === type.naam));
  // Nieuwe ids; voorwaarden ("alleen tonen als …") wijzen naar de nieuwe ids van hetzelfde type.
  const nieuweIds = new Map(velden.map((d) => [d.id, nieuwId()]));
  const erbij = velden.map((d) => ({
    ...d, id: nieuweIds.get(d.id), formulier: 'inspectie', alleenBij: [type.naam],
    toonAls: d.toonAls?.veld && nieuweIds.has(d.toonAls.veld) ? { ...d.toonAls, veld: nieuweIds.get(d.toonAls.veld) } : null,
  }));
  return { inspectietypen: lijst, velden: [...anders, ...erbij], type: nieuw, vervangen: i >= 0 };
}

/** Velden voor de bibliotheek: los van het project (geen ids of voorwaarden naar andere velden buiten het type). */
function veldenVoorBibliotheek(velden, naam) {
  const eigen = veldenVanType(velden, naam);
  const ids = new Set(eigen.map((d) => d.id));
  return eigen.map(({ alleenBij, ...d }) => ({ ...d, toonAls: d.toonAls && ids.has(d.toonAls.veld) ? d.toonAls : null }));
}

/** Staat er een nieuwere versie in de bibliotheek dan in het project? */
function nieuwereVersie(type, items) {
  const b = type?.bron;
  if (!b?.bibId) return null;
  const item = (items ?? []).find((x) => x.id === b.bibId && !x.verwijderd);
  return item && Number(item.versie) > Number(b.versie) ? item : null;
}

const VOORBEELDEN = [
  {
    naam: 'Staat verhardingen', methodiek: 'oordeel',
    omschrijving: 'Visuele beoordeling van rijbanen, fietspaden en trottoirs.',
    schaal: [
      { label: 'Goed', kleur: '#1a7f37' }, { label: 'Redelijk', kleur: '#6aa84f' }, { label: 'Matig', kleur: '#d99a00' }, { label: 'Slecht', kleur: '#d1452f' },
    ],
    onderdelen: ['Rijbaan', 'Fietspad', 'Trottoir', 'Parkeervak', 'Inrit', 'Opsluitband / kantstreep'],
    gebreken: ['Rafeling', 'Scheurvorming', 'Spoorvorming', 'Oneffenheden', 'Uitgezakte elementen', 'Wortelopdruk', 'Ontbrekende elementen', 'Plasvorming', 'Gaten / potholes'],
    punten: [], oordeelRegel: 'slechtste',
  },
  {
    naam: 'Bebording', methodiek: 'checklist',
    omschrijving: 'Controle van verkeers- en bewegwijzeringsborden.',
    schaal: [], onderdelen: [], gebreken: [],
    punten: ['Bord aanwezig en juist', 'Goed zichtbaar (geen begroeiing)', 'Reflectie voldoende', 'Bord onbeschadigd', 'Bord schoon', 'Paal recht en stevig', 'Bevestiging in orde'],
    oordeelRegel: 'slechtste',
  },
  {
    naam: 'Eenvoudige schouw', methodiek: 'oordeel',
    omschrijving: 'Snelle visuele schouw met drie niveaus.',
    schaal: STANDAARD_SCHAAL.map(({ label, kleur }) => ({ label, kleur })), onderdelen: [], gebreken: [], punten: [], oordeelRegel: 'slechtste',
  },
];

/** Tekst van een cel uit Excel (ExcelJS) of CSV: ook rich text, formules en hyperlinks. */
function celTekst(c) {
  if (c == null) return '';
  if (typeof c !== 'object') return String(c).trim();
  if (c instanceof Date) return c.toISOString().slice(0, 10);
  if (Array.isArray(c.richText)) return c.richText.map((x) => x.text ?? '').join('').trim();
  if (c.text != null) return celTekst(c.text);
  if (c.result != null) return celTekst(c.result);
  return '';
}

/**
 * Onderdelen en gebreken uit een simpele tabel met twee kolommen: A = onderdeel, B = gebrek.
 * Een kopregel ("Onderdeel" / "Gebrek") en lege cellen worden overgeslagen; dubbele namen tellen één keer.
 * @param {any[][]} regels
 * @returns {{ onderdelen: string[], gebreken: string[] }}
 */
function lijstenUitTabel(regels) {
  const rijen = (regels ?? []).map((r) => [celTekst(r?.[0]), celTekst(r?.[1])]);
  const kop = rijen.findIndex(([a, b]) => a || b);
  if (kop >= 0 && /^onderde/i.test(rijen[kop][0]) && (!rijen[kop][1] || /^gebrek/i.test(rijen[kop][1]))) rijen.splice(0, kop + 1);
  else if (kop >= 0 && !rijen[kop][0] && /^gebrek/i.test(rijen[kop][1])) rijen.splice(0, kop + 1);
  return { onderdelen: samenvoegen([], rijen.map((r) => r[0])), gebreken: samenvoegen([], rijen.map((r) => r[1])) };
}

/** Voegt namen toe aan een lijst zonder dubbelen (hoofdletters maken niet uit); lege namen vallen weg. */
function samenvoegen(lijst, erbij) {
  const uit = [...(lijst ?? [])].map((x) => String(x).trim()).filter(Boolean);
  const gezien = new Set(uit.map((x) => x.toLowerCase()));
  for (const x of erbij ?? []) {
    const n = String(x ?? '').trim();
    if (n && !gezien.has(n.toLowerCase())) { gezien.add(n.toLowerCase()); uit.push(n); }
  }
  return uit;
}

// ---------------------------------------------------------------------------
// NEN 2767: waar komt het bouwdeel per gebrek vandaan, en welke gebreken (met vaste ernst) horen erbij.
// NEN 2767-4 legt per bouwdeel/materiaal vast welke gebreken er zijn en hoe ernstig die zijn (gering, serieus, ernstig).
// Die lijsten zijn van NEN (auteursrecht); de opdrachtgever of het bedrijf leest ze hier in uit Excel of CSV.
// ---------------------------------------------------------------------------
const BOUWDEEL_BRONNEN = {
  decompositie: { label: 'Decompositie', uitleg: 'De bouwdelen uit de decompositie die bij het object horen (per bouwdeel een conditie). Heeft het object geen decompositie, dan de lijst hieronder.' },
  gis: { label: 'Kolom uit het GIS-bestand', uitleg: 'De waarden uit een kolom van de GIS-objecten (bijv. "bouwdeel" of "type"). Bij een nieuw gebrek staat de waarde van het object al ingevuld.' },
  lijst: { label: 'Gebrekenlijst', uitleg: 'De bouwdelen uit de ingelezen gebrekenlijst hieronder (zonder lijst: een algemene lijst).' },
};

const gelijk = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/** Ernst uit tekst of getal: gering/serieus/ernstig, G/S/E of 1/2/3. Onbekend = ''. */
function ernstUit(x) {
  const v = String(x ?? '').trim().toLowerCase();
  if (!v) return '';
  if (/^(1|g|gering)/.test(v)) return 'gering';
  if (/^(2|s|serieus)/.test(v)) return 'serieus';
  if (/^(3|e|ernstig)/.test(v)) return 'ernstig';
  return '';
}

function schoneGebrekenlijst(lijst) {
  const gezien = new Set();
  const uit = [];
  for (const x of lijst ?? []) {
    const gebrek = String(x?.gebrek ?? '').trim();
    if (!gebrek) continue;
    const r = { code: String(x?.code ?? '').trim(), bouwdeel: String(x?.bouwdeel ?? '').trim(), gebrek, ernst: ernstUit(x?.ernst) };
    const k = `${r.bouwdeel.toLowerCase()}|${gebrek.toLowerCase()}`;
    if (gezien.has(k)) continue;
    gezien.add(k);
    uit.push(r);
  }
  return uit;
}

/** NEN-instellingen van een type, altijd compleet. */
function nenVan(t) {
  const n = t?.nen ?? {};
  return {
    bouwdeelBron: BOUWDEEL_BRONNEN[n.bouwdeelBron] ? n.bouwdeelBron : 'decompositie',
    bouwdeelKolom: String(n.bouwdeelKolom ?? '').trim(),
    gebrekenlijst: schoneGebrekenlijst(n.gebrekenlijst),
  };
}

/**
 * Gebrekenlijst uit een tabel (Excel/CSV). Kolommen op kopregel: Code, Bouwdeel (of Element/Onderdeel/Materiaal), Gebrek, Ernst.
 * Zonder herkenbare kopregel: A = bouwdeel, B = gebrek, C = ernst.
 * @param {any[][]} regels
 * @returns {{ code: string, bouwdeel: string, gebrek: string, ernst: string }[]}
 */
function gebrekenlijstUitTabel(regels) {
  const rijen = (regels ?? []).map((r) => (r ?? []).map(celTekst));
  // Kopregel: minstens twee gevulde cellen, waarvan één de gebrekkolom (een titel als "Gebrekenlijst …" telt niet).
  const kopNr = rijen.findIndex((r) => r.filter(Boolean).length >= 2 && r.some((c) => /gebrek/i.test(c) && !/code|ernst/i.test(c)));
  let kol = { bouwdeel: 0, gebrek: 1, ernst: 2, code: -1 };
  let start = 0;
  if (kopNr >= 0 && kopNr < 10) {
    const kop = rijen[kopNr];
    const zoek = (re, niet = /$^/) => kop.findIndex((c) => re.test(c) && !niet.test(c));
    kol = {
      gebrek: zoek(/gebrek/i, /code|ernst|nummer/i),
      bouwdeel: zoek(/bouwdeel|element|onderdeel|materiaal/i, /code/i),
      ernst: zoek(/ernst/i),
      code: zoek(/code|^nr\.?$|nummer/i),
    };
    start = kopNr + 1;
  }
  const cel = (r, i) => (i >= 0 ? r[i] ?? '' : '');
  return schoneGebrekenlijst(rijen.slice(start).map((r) => ({
    code: cel(r, kol.code), bouwdeel: cel(r, kol.bouwdeel), gebrek: cel(r, kol.gebrek), ernst: cel(r, kol.ernst),
  })));
}

const kenmerkVan = (o, kolom) => {
  if (!o?.kenmerken || !kolom) return '';
  const k = Object.keys(o.kenmerken).find((x) => gelijk(x, kolom));
  const v = k == null ? '' : o.kenmerken[k];
  return v == null ? '' : String(v).trim();
};

/** Kolomnamen van de GIS-kenmerken (voor de keuze van de bouwdeelkolom), op naam gesorteerd. */
function gisKolommen(objecten) {
  const namen = new Map();
  for (const o of objecten ?? []) for (const k of Object.keys(o?.kenmerken ?? {})) if (!namen.has(k.toLowerCase())) namen.set(k.toLowerCase(), k);
  return [...namen.values()].sort((a, b) => a.localeCompare(b, 'nl'));
}

/**
 * Keuzelijst van bouwdelen voor een gebrek (als er niet per decompositie-bouwdeel wordt gescoord).
 * @param {object} t inspectietype
 * @param {{ object?: object, objecten?: object[], standaard?: string[] }} o
 */
function nenBouwdelen(t, { object = null, objecten = [], standaard = [] } = {}) {
  const n = nenVan(t);
  if (n.bouwdeelBron === 'gis' && n.bouwdeelKolom) {
    const eigen = kenmerkVan(object, n.bouwdeelKolom);
    const alle = samenvoegen([], (objecten ?? []).map((o) => kenmerkVan(o, n.bouwdeelKolom))).sort((a, b) => a.localeCompare(b, 'nl', { numeric: true }));
    return samenvoegen(eigen ? [eigen] : [], alle);
  }
  const uitLijst = samenvoegen([], n.gebrekenlijst.map((x) => x.bouwdeel));
  if (uitLijst.length) return uitLijst;
  return t?.onderdelen?.length ? [...t.onderdelen] : [...standaard];
}

/** Het bouwdeel dat bij een nieuw gebrek alvast wordt ingevuld (de GIS-waarde van het object), anders ''. */
function nenStandaardBouwdeel(t, object) {
  const n = nenVan(t);
  return n.bouwdeelBron === 'gis' ? kenmerkVan(object, n.bouwdeelKolom) : '';
}

/**
 * Gebreken om uit te kiezen bij een bouwdeel, met de ernst uit de gebrekenlijst ('' = zelf kiezen).
 * Eerst de gebreken van dat bouwdeel, dan de algemene (zonder bouwdeel). Geen treffer: de hele lijst.
 * @returns {{ gebrek: string, ernst: string, code: string }[]}
 */
function nenGebreken(t, bouwdeel, standaard = []) {
  const lijst = nenVan(t).gebrekenlijst;
  if (!lijst.length) return (t?.gebreken?.length ? t.gebreken : standaard).map((gebrek) => ({ gebrek, ernst: '', code: '' }));
  const eigen = bouwdeel ? lijst.filter((x) => x.bouwdeel && gelijk(x.bouwdeel, bouwdeel)) : [];
  const algemeen = lijst.filter((x) => !x.bouwdeel);
  const keuze = eigen.length ? [...eigen, ...algemeen] : lijst;
  const gezien = new Set();
  return keuze.filter((x) => (gezien.has(x.gebrek.toLowerCase()) ? false : gezien.add(x.gebrek.toLowerCase()))).map(({ gebrek, ernst, code }) => ({ gebrek, ernst, code }));
}

/** Ernst die de gebrekenlijst voorschrijft voor dit gebrek (bij dit bouwdeel), anders ''. */
function nenErnst(t, bouwdeel, gebrek) {
  return nenGebreken(t, bouwdeel).find((x) => gelijk(x.gebrek, gebrek))?.ernst ?? '';
}
return { METHODIEKEN, KLEUREN, STANDAARD_SCHAAL, CHECK, standaardTypen, typenVan, typeVoor, methodiekVan, vragenVan, GROEPEN, groepVan, vraagtOnderdeel, vraagtGebrek, momentopname, niveau, oordeelVan, checklistTelling, bevindingOordeel, controleer, veldenVanType, zetInProject, veldenVoorBibliotheek, nieuwereVersie, VOORBEELDEN, celTekst, lijstenUitTabel, samenvoegen, BOUWDEEL_BRONNEN, ernstUit, nenVan, gebrekenlijstUitTabel, gisKolommen, nenBouwdelen, nenStandaardBouwdeel, nenGebreken, nenErnst };
})();

// ---- js/inzet.js ----
const __js_inzet_js = (() => {
// Bestede uren bij een storing of gebrek: een tabel met per regel wat er is ingezet (werknemer, auto, boot, …),
// hoeveel en hoe lang. Puur, zonder DOM.

const MIDDELEN = ['Werknemer', 'Auto / bus', 'Vrachtwagen', 'Boot', 'Kraan / hoogwerker', 'Aggregaat / pomp', 'Overig materieel'];
const MENS = 'Werknemer';

const getal = (v) => {
  const n = Number(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
};

/** Regels opschonen: lege regels weg, getallen als getal (komma mag), aantal standaard 1. */
function normaliseer(rijen) {
  return (rijen ?? []).map((r) => ({
    middel: String(r?.middel ?? '').trim() || MENS,
    omschrijving: String(r?.omschrijving ?? '').trim().slice(0, 120),
    aantal: getal(r?.aantal) || 1,
    uren: getal(r?.uren),
  })).filter((r) => r.uren > 0 || r.omschrijving);
}

/** Totalen: manuren (werknemers), materieeluren (de rest) en per middel; uren × aantal. */
function totalen(rijen) {
  const per = new Map();
  let mens = 0;
  let materieel = 0;
  for (const r of normaliseer(rijen)) {
    const u = Math.round(r.uren * r.aantal * 100) / 100;
    per.set(r.middel, Math.round(((per.get(r.middel) ?? 0) + u) * 100) / 100);
    if (r.middel === MENS) mens += u; else materieel += u;
  }
  const rond = (x) => Math.round(x * 100) / 100;
  return { manuren: rond(mens), materieeluren: rond(materieel), totaal: rond(mens + materieel), per };
}

const nl = (x) => String(x).replace('.', ',');

/** Korte tekst voor exports: "Werknemer (Jan) 2 × 1,5 u; Boot 1 × 2 u". */
function tekst(rijen) {
  return normaliseer(rijen).map((r) => `${r.middel}${r.omschrijving ? ` (${r.omschrijving})` : ''} ${nl(r.aantal)} × ${nl(r.uren)} u`).join('; ');
}

/** Klopt de tabel? Minstens één regel met uren. */
function fouten(rijen) {
  const n = normaliseer(rijen);
  if (!n.some((r) => r.uren > 0)) return ['Vul bij Bestede uren minstens één regel met uren in.'];
  if (n.some((r) => !r.uren)) return ['Vul bij elke regel van Bestede uren het aantal uren in.'];
  return [];
}
return { MIDDELEN, MENS, normaliseer, totalen, tekst, fouten };
})();

// ---- js/geominwinning.js ----
const __js_geominwinning_js = (() => {
// Inwinning van coördinaten in een formulier: punt, lijn of vlak, op basis van GPS (los of lopend) of op de kaart.
// Puur en testbaar: rekenen, controleren en weergeven. De kaart en de GPS staan in app.js.
//
// Antwoord in een registratie (extra[veldId]):
//   { soort: 'punt' | 'lijn' | 'vlak', punten: [{ lng, lat, nk?, bron: 'gps' | 'kaart', t? }], lengte?: m, oppervlakte?: m² }
// nk = nauwkeurigheid van de GPS in meters.

const SOORTEN = { punt: 'Punten', lijn: 'Lijn', vlak: 'Vlak' };
const SOORT_ENKEL = { punt: 'punt', lijn: 'lijn', vlak: 'vlak' };
/** Keuze in de veldeditor: één vaste soort of de inspecteur kiest zelf. */
const INWINNING = { keuze: 'Inspecteur kiest: punten, lijn of vlak', punt: 'Alleen punten', lijn: 'Alleen een lijn', vlak: 'Alleen een vlak' };
const MINIMUM = { punt: 1, lijn: 2, vlak: 3 };

/** Welke soorten mag de invuller kiezen? */
const toegestaan = (def) => (def?.inwinning && def.inwinning !== 'keuze' && SOORTEN[def.inwinning] ? [def.inwinning] : Object.keys(SOORTEN));

const R = 6371008.8;
const rad = (x) => (x * Math.PI) / 180;

/** Afstand in meters tussen twee punten ({lng, lat}). */
function afstand(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Lengte van een lijn (of omtrek als gesloten). */
function lengte(punten, gesloten = false) {
  let m = 0;
  for (let i = 1; i < punten.length; i += 1) m += afstand(punten[i - 1], punten[i]);
  if (gesloten && punten.length > 2) m += afstand(punten[punten.length - 1], punten[0]);
  return m;
}

/** Oppervlakte van een vlak in m² (sferische benadering, nauwkeurig genoeg voor percelen en taluds). */
function oppervlakte(punten) {
  if (punten.length < 3) return 0;
  let s = 0;
  for (let i = 0; i < punten.length; i += 1) {
    const a = punten[i];
    const b = punten[(i + 1) % punten.length];
    s += rad(b.lng - a.lng) * (2 + Math.sin(rad(a.lat)) + Math.sin(rad(b.lat)));
  }
  return Math.abs((s * R * R) / 2);
}

const rond = (x, n = 7) => Number(Number(x).toFixed(n));

/**
 * Een GPS-positie toevoegen tijdens lopend inwinnen: alleen als hij nauwkeurig genoeg is en ver genoeg van het vorige punt.
 * @returns {{ punten: object[], toegevoegd: boolean, reden?: string }}
 */
function voegGpsToe(punten, pos, { minAfstand = 2, maxNauwkeurigheid = 25 } = {}) {
  const p = { lng: rond(pos.lng), lat: rond(pos.lat), bron: 'gps', ...(pos.nk != null ? { nk: Math.round(pos.nk) } : {}), ...(pos.t ? { t: pos.t } : {}) };
  if (pos.nk != null && pos.nk > maxNauwkeurigheid) return { punten, toegevoegd: false, reden: 'onnauwkeurig' };
  const vorige = punten[punten.length - 1];
  if (vorige && afstand(vorige, p) < minAfstand) return { punten, toegevoegd: false, reden: 'te dichtbij' };
  return { punten: [...punten, p], toegevoegd: true };
}

/** Antwoord netjes maken: afgeronde coördinaten en lengte/oppervlakte erbij. */
function maak(soort, punten) {
  const lijst = (punten ?? []).filter((p) => Number.isFinite(Number(p?.lng)) && Number.isFinite(Number(p?.lat)))
    .map((p) => ({ ...p, lng: rond(p.lng), lat: rond(p.lat) }));
  const v = { soort, punten: lijst };
  if (soort === 'lijn' && lijst.length >= 2) v.lengte = Math.round(lengte(lijst) * 10) / 10;
  if (soort === 'vlak' && lijst.length >= 3) {
    v.oppervlakte = Math.round(oppervlakte(lijst) * 10) / 10;
    v.lengte = Math.round(lengte(lijst, true) * 10) / 10;
  }
  return v;
}

const isLeeg = (v) => !v?.punten?.length;
/** Genoeg punten voor de gekozen soort? */
const isCompleet = (v) => Boolean(v?.soort && (v.punten?.length ?? 0) >= (MINIMUM[v.soort] ?? 1));

const nl = (x, n = 1) => Number(x).toLocaleString('nl-NL', { maximumFractionDigits: n });
/** "Lijn · 12 punten · 85,4 m (GPS ± 4 m)" */
function tekst(v) {
  if (isLeeg(v)) return '–';
  const n = v.punten.length;
  const gps = v.punten.filter((p) => p.bron === 'gps');
  const nk = gps.map((p) => p.nk).filter((x) => x != null);
  const bron = gps.length === n ? `GPS${nk.length ? ` ± ${Math.max(...nk)} m` : ''}` : gps.length ? 'GPS en kaart' : 'op de kaart';
  const maat = v.soort === 'lijn' && v.lengte != null ? ` · ${nl(v.lengte)} m`
    : v.soort === 'vlak' && v.oppervlakte != null ? ` · ${nl(v.oppervlakte)} m² (omtrek ${nl(v.lengte ?? 0)} m)` : '';
  const enkel = v.soort === 'punt' && n === 1 ? ` · ${v.punten[0].lat.toFixed(6)}, ${v.punten[0].lng.toFixed(6)}` : '';
  return `${SOORTEN[v.soort] ?? 'Geometrie'} · ${n} ${n === 1 ? 'punt' : 'punten'}${maat}${enkel} (${bron})`;
}

/** GeoJSON-geometrie (WGS84, [lng, lat]). */
function geometrie(v) {
  if (isLeeg(v)) return null;
  const c = v.punten.map((p) => [p.lng, p.lat]);
  if (v.soort === 'lijn') return c.length >= 2 ? { type: 'LineString', coordinates: c } : { type: 'Point', coordinates: c[0] };
  if (v.soort === 'vlak') return c.length >= 3 ? { type: 'Polygon', coordinates: [[...c, c[0]]] } : { type: 'LineString', coordinates: c };
  return c.length === 1 ? { type: 'Point', coordinates: c[0] } : { type: 'MultiPoint', coordinates: c };
}

/** WKT (voor Excel en GIS-pakketten). */
function wkt(v) {
  const g = geometrie(v);
  if (!g) return '';
  const xy = (c) => `${c[0]} ${c[1]}`;
  if (g.type === 'Point') return `POINT (${xy(g.coordinates)})`;
  if (g.type === 'MultiPoint') return `MULTIPOINT (${g.coordinates.map((c) => `(${xy(c)})`).join(', ')})`;
  if (g.type === 'LineString') return `LINESTRING (${g.coordinates.map(xy).join(', ')})`;
  return `POLYGON ((${g.coordinates[0].map(xy).join(', ')}))`;
}

/** Kleine schets als SVG-pad (zonder ondergrond), voor de weergave en de afdruk. */
function schets(v, { breedte = 220, hoogte = 140, marge = 10 } = {}) {
  if (isLeeg(v)) return null;
  const midLat = v.punten.reduce((t, p) => t + p.lat, 0) / v.punten.length;
  const kx = Math.cos(rad(midLat));
  const xs = v.punten.map((p) => p.lng * kx);
  const ys = v.punten.map((p) => p.lat);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const schaal = Math.min((breedte - 2 * marge) / (x1 - x0 || 1e-9), (hoogte - 2 * marge) / (y1 - y0 || 1e-9));
  const ox = (breedte - (x1 - x0) * schaal) / 2;
  const oy = (hoogte - (y1 - y0) * schaal) / 2;
  const pt = xs.map((x, i) => [Math.round((ox + (x - x0) * schaal) * 10) / 10, Math.round((hoogte - oy - (ys[i] - y0) * schaal) * 10) / 10]);
  const pad = pt.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ') + (v.soort === 'vlak' && pt.length > 2 ? ' Z' : '');
  return { breedte, hoogte, pad, punten: pt };
}

/** GeoJSON-feature van een antwoord, met eigenschappen (voor export naar GIS). */
function feature(v, eigenschappen = {}) {
  const g = geometrie(v);
  if (!g) return null;
  return { type: 'Feature', geometry: g, properties: { ...eigenschappen, soort: v.soort, punten: v.punten.length,
    ...(v.lengte != null ? { lengte_m: v.lengte } : {}), ...(v.oppervlakte != null ? { oppervlakte_m2: v.oppervlakte } : {}),
    ...(v.punten.some((p) => p.nk != null) ? { nauwkeurigheid_m: Math.max(...v.punten.map((p) => p.nk ?? 0)) } : {}) } };
}
return { SOORTEN, SOORT_ENKEL, INWINNING, MINIMUM, toegestaan, afstand, lengte, oppervlakte, voegGpsToe, maak, isLeeg, isCompleet, tekst, geometrie, wkt, schets, feature };
})();

// ---- js/velden.js ----
const __js_velden_js = (() => {
// Extra formuliervelden per project: definities, zichtbaarheid, controle en weergave.
// Een project bevat `velden: [{ id, formulier, label, type, ... }]`; een registratie
// bewaart de antwoorden in `extra: { [veldId]: waarde }`.
const GI = __js_geominwinning_js;
const FORMULIEREN = {
  werk: 'Werkzaamheden',
  inspectie: 'Schouw & inspectie',
  taak: 'Taken',
};

const VELDTYPEN = {
  tekst: 'Tekst',
  getal: 'Getal',
  keuze: 'Keuzelijst',
  janee: 'Ja / nee',
  datum: 'Datum',
  tijd: 'Tijd',
  foto: 'Foto',
  checklist: 'Checklist (alles afvinken)',
  meerkeuze: 'Meerkeuze (meerdere opties)',
  locatie: 'Locatie (punt op de kaart)',
  geometrie: 'Inwinning coördinaten (punten, lijn of vlak)',
  handtekening: 'Handtekening',
  tijdsduur: 'Begin- en eindtijd (+ ploeg)',
  bijlage: 'Bijlage (pdf of document)',
  kop: 'Tussenkop met uitleg (geen antwoord)',
};

/** Typen met een standaardwaarde die vooraf wordt ingevuld. */
const STANDAARD_TYPEN = ['tekst', 'getal', 'keuze', 'janee', 'datum', 'tijd'];
/** Is dit een vraag met een antwoord (een tussenkop is alleen opmaak)? */
const isInvoer = (d) => d?.type !== 'kop';

/**
 * Standaardwaarde van een vraag zoals hij in een nieuw formulier wordt ingevuld (undefined = leeg laten).
 * Datum: 'vandaag' of een datum; tijd: 'nu' of een tijd; ja/nee: 'Ja' of 'Nee'; keuze: één van de keuzes.
 */
function standaardWaarde(d, nu = new Date()) {
  const s = String(d?.standaard ?? '').trim();
  if (!s || !STANDAARD_TYPEN.includes(d.type)) return undefined;
  const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  switch (d.type) {
    case 'janee': return /^(ja|j|yes|true|1)$/i.test(s) ? true : /^(nee|n|no|false|0)$/i.test(s) ? false : undefined;
    case 'getal': return Number.isFinite(Number(s.replace(',', '.'))) ? s.replace(',', '.') : undefined;
    case 'keuze': return (d.opties ?? []).find((o) => o.toLowerCase() === s.toLowerCase());
    case 'datum': return /^vandaag$/i.test(s) ? iso(nu) : /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
    case 'tijd': return /^nu$/i.test(s) ? `${String(nu.getHours()).padStart(2, '0')}:${String(nu.getMinutes()).padStart(2, '0')}` : /^\d{1,2}:\d{2}$/.test(s) ? s.padStart(5, '0') : undefined;
    default: return s;
  }
}

/**
 * Waar een vraag van het inspectieformulier staat: één keer per inspectie, of in elke bevinding (gebrek of
 * controlepunt dat niet in orde is). Zo wint de inspecteur bijvoorbeeld per bevinding een punt, lijn of vlak in.
 */
const NIVEAUS = { inspectie: 'Eenmaal per inspectie', bevinding: 'Bij elke bevinding' };
/** Typen die per bevinding kunnen (foto's heeft een bevinding al; handtekening en bijlage horen bij de inspectie). */
const BEVINDING_TYPEN = Object.keys(VELDTYPEN).filter((t) => !['foto', 'handtekening', 'bijlage', 'kop'].includes(t));
/** Staat dit veld in elke bevinding? */
const isBevindingVeld = (d) => d?.formulier === 'inspectie' && d?.niveau === 'bevinding';
/** Velden van één niveau ('inspectie' of 'bevinding'). */
const opNiveau = (defs, niveau) => (defs ?? []).filter((d) => isBevindingVeld(d) === (niveau === 'bevinding'));

/** Velden waarvan het antwoord als voorwaarde voor een ander veld kan dienen. */
const VOORWAARDE_TYPEN = ['janee', 'keuze', 'meerkeuze'];

/** Voldoet het antwoord op het bronveld aan de voorwaarde? */
function voldoetAan(bron, waarde, verwacht) {
  if (!bron) return true;
  if (bron.type === 'janee') return (verwacht === 'Ja' && waarde === true) || (verwacht === 'Nee' && waarde === false);
  if (bron.type === 'meerkeuze') return (waarde ?? []).includes(verwacht);
  return waarde === verwacht;
}

/**
 * Velden voor een formulier, gefilterd op de gekozen soort (leeg 'alleenBij' = altijd) en, als de antwoorden
 * worden meegegeven, op voorwaarden ("alleen tonen als …"). Een veld waarvan het bronveld verborgen is, is ook verborgen.
 */
// Standaardvragen van het project: vragen zonder "alleen bij" staan in elk formulier van die soort, altijd bovenaan.
// Bij schouw & inspectie kies je per standaardvraag of hij bij inspecties, bij schouw of bij beide hoort (voor).
const VOOR = { '': 'Inspecties en schouw', inspectie: 'Alleen inspecties', schouw: 'Alleen schouw' };
const GROEPEN = { werk: 'Werkzaamheden', inspectie: 'Inspecties', schouw: 'Schouw' };
const isStandaard = (d) => !(d?.alleenBij ?? []).length;
/** Hoort een vraag bij een formulier van deze groep (inspectie of schouw)? Lege groep = niet filteren. */
const pastBijGroep = (d, groep) => !groep || d?.formulier !== 'inspectie' || !d?.voor || d.voor === groep;
/** Standaardvragen eerst, daarna de vragen van het formulier zelf (volgorde verder ongewijzigd). */
const standaardEerst = (defs) => [...defs.filter(isStandaard), ...defs.filter((d) => !isStandaard(d))];

function zichtbareVelden(defs, formulier, soort = '', extra = null, { groep = '' } = {}) {
  // soort === null: niet op soort filteren (dat is al gebeurd).
  const opSoort = standaardEerst((defs ?? []).filter((d) => d.formulier === formulier
    && (soort === null || !d.alleenBij?.length || d.alleenBij.includes(soort)) && pastBijGroep(d, groep)));
  if (!extra) return opSoort;
  const perId = new Map(opSoort.map((d) => [d.id, d]));
  const zichtbaar = new Map();
  const isZichtbaar = (d, diepte = 0) => {
    if (zichtbaar.has(d.id)) return zichtbaar.get(d.id);
    let ok = true;
    if (d.toonAls?.veld && diepte < 10) {
      const bron = perId.get(d.toonAls.veld);
      ok = Boolean(bron) && isZichtbaar(bron, diepte + 1) && voldoetAan(bron, extra[bron.id], d.toonAls.waarde);
    }
    zichtbaar.set(d.id, ok);
    return ok;
  };
  return opSoort.filter((d) => isZichtbaar(d));
}

/** Duur in minuten van een tijdsduur-antwoord (over middernacht mag), minus pauze. */
function duurMinuten(v) {
  const min = (t) => { const m = String(t ?? '').match(/^(\d{1,2}):(\d{2})$/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const b = min(v?.begin);
  const e = min(v?.eind);
  if (b === null || e === null) return null;
  return Math.max(0, (e >= b ? e - b : e + 1440 - b) - (Number(v?.pauze) || 0));
}
const uurTekst = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} u`;

function isLeeg(def, waarde) {
  if (def.type === 'janee') return waarde !== true && waarde !== false;
  if (def.type === 'checklist') return (def.opties ?? []).some((o) => !(waarde ?? []).includes(o));
  if (def.type === 'locatie') return !(Number.isFinite(Number(waarde?.lat)) && Number.isFinite(Number(waarde?.lng)) && waarde?.lat !== '' && waarde?.lat != null);
  if (def.type === 'geometrie') return GI.isLeeg(waarde);
  if (def.type === 'handtekening') return !waarde?.foto;
  if (def.type === 'tijdsduur') return !waarde?.begin || !waarde?.eind;
  if (Array.isArray(waarde)) return waarde.length === 0;
  return waarde === undefined || waarde === null || String(waarde).trim() === '';
}

/** Controleert verplichte velden en grenzen; geeft een lijst met meldingen terug. */
function controleer(defs, extra) {
  const fouten = [];
  for (const d of defs) {
    if (!isInvoer(d)) continue;
    const v = extra?.[d.id];
    if (d.verplicht && isLeeg(d, v)) {
      fouten.push(d.type === 'checklist' ? `${d.label}: vink alle punten af` : `${d.label} is verplicht`);
      continue;
    }
    if (d.type === 'geometrie' && !GI.isLeeg(v) && !GI.isCompleet(v)) {
      fouten.push(`${d.label}: een ${GI.SOORT_ENKEL[v.soort]} heeft minstens ${GI.MINIMUM[v.soort]} punten nodig`);
      continue;
    }
    if (d.type === 'handtekening' && d.verplicht && !String(v?.naam ?? '').trim()) fouten.push(`${d.label}: vul de naam van de ondertekenaar in`);
    if (d.type === 'tijdsduur' && v?.begin && v?.eind && duurMinuten(v) === 0) fouten.push(`${d.label}: de eindtijd moet na de begintijd liggen`);
    if (d.type === 'tijdsduur' && (v?.begin ? !v?.eind : v?.eind)) fouten.push(`${d.label}: vul zowel begin- als eindtijd in`);
    if (d.type === 'getal' && v !== '' && v != null) {
      const n = Number(v);
      if (!Number.isFinite(n)) fouten.push(`${d.label} moet een getal zijn`);
      else if (d.min !== '' && d.min != null && n < Number(d.min)) fouten.push(`${d.label} moet minimaal ${d.min} zijn`);
      else if (d.max !== '' && d.max != null && n > Number(d.max)) fouten.push(`${d.label} mag maximaal ${d.max} zijn`);
    }
  }
  return fouten;
}

/** Leesbare weergave van een antwoord (foto's worden apart getoond). */
function toonWaarde(def, waarde, datumFn = (x) => x) {
  if (def.type === 'janee') return waarde === true ? 'Ja' : waarde === false ? 'Nee' : '–';
  if (isLeeg({ ...def, type: def.type === 'checklist' ? 'lijst' : def.type }, waarde)) return '–';
  switch (def.type) {
    case 'getal': return `${String(waarde).replace('.', ',')}${def.eenheid ? ` ${def.eenheid}` : ''}`;
    case 'datum': return datumFn(waarde);
    case 'checklist': {
      const lijst = waarde ?? [];
      return `${lijst.length} van ${(def.opties ?? []).length} afgevinkt${lijst.length ? `: ${lijst.join(', ')}` : ''}`;
    }
    case 'foto': return `${waarde.length} foto('s)`;
    case 'meerkeuze': return (waarde ?? []).join(', ');
    case 'locatie': return `${Number(waarde.lat).toFixed(6)}, ${Number(waarde.lng).toFixed(6)}${waarde.bron === 'gps' ? ` (GPS${waarde.nauwkeurigheid ? ` ± ${waarde.nauwkeurigheid} m` : ''})` : ' (op de kaart gezet)'}`;
    case 'geometrie': return GI.tekst(waarde);
    case 'handtekening': return `Getekend${waarde.naam ? ` door ${waarde.naam}` : ''}${waarde.op ? ` op ${datumFn(String(waarde.op).slice(0, 10))}` : ''}`;
    case 'tijdsduur': {
      const duur = duurMinuten(waarde);
      const ploeg = Number(waarde.personen) || 1;
      return `${waarde.begin}–${waarde.eind}${duur != null ? ` · ${uurTekst(duur)}` : ''}${waarde.pauze ? ` (pauze ${waarde.pauze} min)` : ''}${ploeg > 1 && duur != null ? ` · ${ploeg} personen = ${(Math.round((duur * ploeg) / 6) / 10).toString().replace('.', ',')} manuur` : ''}`;
    }
    case 'bijlage': return (waarde ?? []).map((b) => b.naam).join(', ');
    default: return String(waarde);
  }
}

/** Alle foto-id's uit foto-velden. */
function extraFotoIds(defs, extra) {
  return (defs ?? []).flatMap((d) => {
    const v = extra?.[d.id];
    if (d.type === 'foto') return v ?? [];
    if (d.type === 'handtekening') return v?.foto ? [v.foto] : [];
    if (d.type === 'bijlage') return (v ?? []).map((b) => b.id);
    return [];
  });
}

/** Maakt een veld schoon: alleen relevante eigenschappen per type. */
function normaliseer(def) {
  const d = {
    id: def.id, formulier: def.formulier, label: String(def.label ?? '').trim(), type: def.type,
    verplicht: Boolean(def.verplicht), hulptekst: String(def.hulptekst ?? '').trim(),
    alleenBij: [...new Set(def.alleenBij ?? [])],
  };
  // Standaardvraag bij schouw & inspectie: alleen inspecties, alleen schouw, of (leeg) beide.
  if (d.formulier === 'inspectie' && !d.alleenBij.length && (def.voor === 'inspectie' || def.voor === 'schouw')) d.voor = def.voor;
  if (d.type === 'getal') Object.assign(d, { eenheid: String(def.eenheid ?? '').trim(), min: def.min ?? '', max: def.max ?? '' });
  if (d.type === 'keuze' || d.type === 'checklist' || d.type === 'meerkeuze') {
    d.opties = [...new Set((def.opties ?? []).map((o) => String(o).trim()).filter(Boolean))];
  }
  if (d.type === 'geometrie') d.inwinning = GI.INWINNING[def.inwinning] ? def.inwinning : 'keuze';
  if (d.type === 'tijdsduur') Object.assign(d, { pauze: Boolean(def.pauze), ploeg: Boolean(def.ploeg) });
  if (d.type === 'kop') d.verplicht = false;
  if (STANDAARD_TYPEN.includes(d.type) && String(def.standaard ?? '').trim()) d.standaard = String(def.standaard).trim();
  if (def.formulier === 'inspectie' && def.niveau === 'bevinding' && BEVINDING_TYPEN.includes(d.type) && !def.eis?.nummer) d.niveau = 'bevinding';
  if (def.toonAls?.veld && def.toonAls?.waarde) d.toonAls = { veld: def.toonAls.veld, waarde: String(def.toonAls.waarde) };
  // Koppeling met een eis uit de contractstukken (eisbibliotheek).
  if (def.eis?.nummer) {
    d.eis = { nummer: String(def.eis.nummer), tekst: String(def.eis.tekst ?? ''), bron: String(def.eis.bron ?? ''),
      ...(def.eis.gewenst ? { gewenst: String(def.eis.gewenst) } : {}), ...(def.eis.vervallen ? { vervallen: true } : {}) };
  }
  return d;
}
return { FORMULIEREN, VELDTYPEN, STANDAARD_TYPEN, isInvoer, standaardWaarde, NIVEAUS, BEVINDING_TYPEN, isBevindingVeld, opNiveau, VOORWAARDE_TYPEN, voldoetAan, VOOR, GROEPEN, isStandaard, pastBijGroep, standaardEerst, zichtbareVelden, duurMinuten, isLeeg, controleer, toonWaarde, extraFotoIds, normaliseer };
})();

// ---- js/gis.js ----
const __js_gis_js = (() => {
// GIS: inlezen van GeoJSON, Shapefile (.zip) en GeoPackage (.gpkg), omrekenen naar
// WGS84 (GPS-coördinaten) en rekenen met geometrie (in vlak? afstand? oppervlakte?).
// Geometrie volgt GeoJSON: coördinaten zijn [lengtegraad, breedtegraad].

// ---------------------------------------------------------------------------
// Coördinatenstelsels
// ---------------------------------------------------------------------------

/** RD New (EPSG:28992) → WGS84, benadering van Schreutelkamp & Strang van Hees (± 1 m). */
function rdNaarWgs84(x, y) {
  const dX = (x - 155000) * 1e-5;
  const dY = (y - 463000) * 1e-5;
  const somN = 3235.65389 * dY - 32.58297 * dX ** 2 - 0.2475 * dY ** 2 - 0.84978 * dX ** 2 * dY
    - 0.0655 * dY ** 3 - 0.01709 * dX ** 2 * dY ** 2 - 0.00738 * dX + 0.0053 * dX ** 4
    - 0.00039 * dX ** 2 * dY ** 3 + 0.00033 * dX ** 4 * dY - 0.00012 * dX * dY;
  const somE = 5260.52916 * dX + 105.94684 * dX * dY + 2.45656 * dX * dY ** 2 - 0.81885 * dX ** 3
    + 0.05594 * dX * dY ** 3 - 0.05607 * dX ** 3 * dY + 0.01199 * dY - 0.00256 * dX ** 3 * dY ** 2
    + 0.00128 * dX * dY ** 4 + 0.00022 * dY ** 2 - 0.00022 * dX ** 2 + 0.00026 * dX ** 5;
  return [5.387206 + somE / 3600, 52.15517 + somN / 3600];
}

/** Web Mercator (EPSG:3857) → WGS84. */
function mercatorNaarWgs84(x, y) {
  const R = 6378137;
  return [(x / R) * (180 / Math.PI), (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * (180 / Math.PI)];
}

const OMREKENING = {
  wgs84: null,
  rd: rdNaarWgs84,
  mercator: mercatorNaarWgs84,
};

const CRS_NAAM = { wgs84: 'WGS84 (EPSG:4326)', rd: 'RD New (EPSG:28992)', mercator: 'Web Mercator (EPSG:3857)' };

/** Bepaalt het coördinatenstelsel uit een EPSG-code. */
function crsUitEpsg(code) {
  const n = Number(code);
  if ([4326, 4258, 4979, 4936].includes(n)) return 'wgs84';
  if (n === 28992) return 'rd';
  if ([3857, 900913, 3785, 102100].includes(n)) return 'mercator';
  return null;
}

/** Herkent het stelsel aan de hand van een crs-tekst of, als die ontbreekt, aan de getallen. */
function herkenCrs(voorbeeld, crsTekst = '') {
  const m = String(crsTekst).match(/(?:EPSG)?[:/]{1,2}(\d{4,6})\b/i) || String(crsTekst).match(/\b(28992|3857|900913|4326)\b/);
  if (/CRS84/i.test(crsTekst)) return 'wgs84';
  if (m) {
    const crs = crsUitEpsg(m[1]);
    if (crs) return crs;
    throw new Error(`Coördinatenstelsel EPSG:${m[1]} wordt niet ondersteund. Exporteer naar RD New (EPSG:28992) of WGS84 (EPSG:4326).`);
  }
  if (!voorbeeld) return 'wgs84';
  const [x, y] = voorbeeld;
  if (Math.abs(x) <= 180 && Math.abs(y) <= 90) return 'wgs84';
  if (x > -7000 && x < 300000 && y > 289000 && y < 629000) return 'rd';
  if (Math.abs(x) <= 20037509 && Math.abs(y) > 1e6 && Math.abs(y) <= 20037509) return 'mercator';
  throw new Error('Het coördinatenstelsel van dit bestand is niet te herkennen. Exporteer naar RD New (EPSG:28992) of WGS84 (EPSG:4326).');
}

// ---------------------------------------------------------------------------
// Geometrie-hulpfuncties
// ---------------------------------------------------------------------------

function mapCoords(geom, fn) {
  if (!geom) return null;
  const diep = (c, d) => (d === 0 ? fn(c) : c.map((x) => diep(x, d - 1)));
  const diepte = { Point: 0, MultiPoint: 1, LineString: 1, MultiLineString: 2, Polygon: 2, MultiPolygon: 3 }[geom.type];
  if (geom.type === 'GeometryCollection') return { type: geom.type, geometries: geom.geometries.map((g) => mapCoords(g, fn)) };
  if (diepte === undefined) return null;
  return { type: geom.type, coordinates: diep(geom.coordinates, diepte) };
}

function eersteCoordinaat(geom) {
  if (!geom) return null;
  if (geom.type === 'GeometryCollection') return eersteCoordinaat(geom.geometries[0]);
  let c = geom.coordinates;
  while (Array.isArray(c) && Array.isArray(c[0])) [c] = c;
  return Array.isArray(c) && typeof c[0] === 'number' ? c : null;
}

/** Rekent om naar WGS84, laat hoogte weg en rondt af op 7 decimalen (± 1 cm). */
function naarWgs84(geom, crs) {
  const reken = OMREKENING[crs];
  return mapCoords(geom, (c) => {
    const [lng, lat] = reken ? reken(c[0], c[1]) : [c[0], c[1]];
    return [Math.round(lng * 1e7) / 1e7, Math.round(lat * 1e7) / 1e7];
  });
}

function soortGeometrie(geom) {
  const t = geom?.type ?? '';
  if (t.includes('Polygon')) return 'vlak';
  if (t.includes('LineString')) return 'lijn';
  if (t.includes('Point')) return 'punt';
  return 'onbekend';
}

function polygonen(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') return [geom.coordinates];
  if (geom.type === 'MultiPolygon') return geom.coordinates;
  if (geom.type === 'GeometryCollection') return geom.geometries.flatMap(polygonen);
  return [];
}

function lijnen(geom) {
  if (!geom) return [];
  switch (geom.type) {
    case 'LineString': return [geom.coordinates];
    case 'MultiLineString': return geom.coordinates;
    case 'Polygon': return geom.coordinates;
    case 'MultiPolygon': return geom.coordinates.flat();
    case 'GeometryCollection': return geom.geometries.flatMap(lijnen);
    default: return [];
  }
}

function punten(geom) {
  if (!geom) return [];
  if (geom.type === 'Point') return [geom.coordinates];
  if (geom.type === 'MultiPoint') return geom.coordinates;
  if (geom.type === 'GeometryCollection') return geom.geometries.flatMap(punten);
  return [];
}

function inRing(pt, ring) {
  let binnen = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) binnen = !binnen;
  }
  return binnen;
}

/** Ligt het punt [lng, lat] binnen het vlak (rekening houdend met gaten)? */
function inVlak(pt, geom) {
  return polygonen(geom).some(([buiten, ...gaten]) => inRing(pt, buiten) && !gaten.some((g) => inRing(pt, g)));
}

// Lokale projectie in meters rond een referentiepunt (nauwkeurig genoeg op enkele km).
function lokaal(ref) {
  // Meters per graad op de breedtegraad van het referentiepunt (WGS84-ellipsoïde).
  const f = (ref[1] * Math.PI) / 180;
  const kx = 111412.84 * Math.cos(f) - 93.5 * Math.cos(3 * f) + 0.118 * Math.cos(5 * f);
  const ky = 111132.954 - 559.822 * Math.cos(2 * f) + 1.175 * Math.cos(4 * f);
  return (c) => [(c[0] - ref[0]) * kx, (c[1] - ref[1]) * ky];
}

function afstandTotSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Kortste afstand in meters van punt [lng, lat] tot een geometrie (0 als het punt in het vlak ligt). */
function afstandTot(pt, geom) {
  if (!geom || !pt) return null;
  if (inVlak(pt, geom)) return 0;
  const proj = lokaal(pt);
  const p = [0, 0];
  let min = Infinity;
  for (const lijn of lijnen(geom)) {
    for (let i = 1; i < lijn.length; i++) min = Math.min(min, afstandTotSegment(p, proj(lijn[i - 1]), proj(lijn[i])));
    if (lijn.length === 1) min = Math.min(min, Math.hypot(...proj(lijn[0])));
  }
  for (const c of punten(geom)) min = Math.min(min, Math.hypot(...proj(c)));
  return Number.isFinite(min) ? min : null;
}

function bbox(geom) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  mapCoords(geom, (c) => {
    b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]);
    b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]);
    return c;
  });
  return Number.isFinite(b[0]) ? b : null;
}

function ringOppervlak(ring, proj) {
  let s = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = proj(ring[j]);
    const [x2, y2] = proj(ring[i]);
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

/** Oppervlakte in m² (vlakken). */
function oppervlakte(geom) {
  const b = bbox(geom);
  if (!b) return 0;
  const proj = lokaal([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]);
  return polygonen(geom).reduce((t, [buiten, ...gaten]) => t + ringOppervlak(buiten, proj) - gaten.reduce((g, r) => g + ringOppervlak(r, proj), 0), 0);
}

/** Lengte in meters (lijnen). */
function lengte(geom) {
  const b = bbox(geom);
  if (!b) return 0;
  const proj = lokaal([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]);
  const ls = geom.type.includes('LineString') ? lijnen(geom) : [];
  let totaal = 0;
  for (const l of ls) {
    for (let i = 1; i < l.length; i++) {
      const a = proj(l[i - 1]);
      const b = proj(l[i]);
      totaal += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
  }
  return totaal;
}

/** Een representatief punt dat bij vlakken altijd binnen het vlak ligt. */
function middelpunt(geom) {
  const pts = punten(geom);
  if (pts.length) return pts[0];
  const polys = polygonen(geom);
  if (polys.length) {
    const grootste = polys.reduce((a, p) => (oppervlakte({ type: 'Polygon', coordinates: p }) > oppervlakte({ type: 'Polygon', coordinates: a }) ? p : a));
    const ring = grootste[0];
    let sx = 0; let sy = 0; let sa = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
      sx += (ring[j][0] + ring[i][0]) * f; sy += (ring[j][1] + ring[i][1]) * f; sa += f;
    }
    const c = sa ? [sx / (3 * sa), sy / (3 * sa)] : ring[0];
    if (inVlak(c, { type: 'Polygon', coordinates: grootste })) return c;
    // Terugvaloptie: midden tussen de eerste twee snijpunten van een horizontale lijn door het zwaartepunt.
    const snij = [];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x1, y1] = ring[j]; const [x2, y2] = ring[i];
      if ((y1 > c[1]) !== (y2 > c[1])) snij.push(x1 + ((c[1] - y1) * (x2 - x1)) / (y2 - y1));
    }
    snij.sort((a, b) => a - b);
    return snij.length >= 2 ? [(snij[0] + snij[1]) / 2, c[1]] : ring[0];
  }
  const ls = lijnen(geom);
  if (ls.length) {
    const l = ls[0];
    return l[Math.floor(l.length / 2)];
  }
  return null;
}

// ---------------------------------------------------------------------------
// Inlezen
// ---------------------------------------------------------------------------

/** Maakt een laag-kandidaat: { naam, crs, features: [{ geometry, properties }] } in WGS84. */
function maakLaag(naam, features, crsTekst = '') {
  const bruikbaar = features.filter((f) => f && f.geometry && eersteCoordinaat(f.geometry));
  if (!bruikbaar.length) return null;
  const crs = herkenCrs(eersteCoordinaat(bruikbaar[0].geometry), crsTekst);
  return {
    naam,
    crs,
    features: bruikbaar.map((f) => ({ geometry: naarWgs84(f.geometry, crs), properties: f.properties ?? {} })),
    overgeslagen: features.length - bruikbaar.length,
  };
}

function leesGeojson(tekst, naam = 'Laag') {
  let data;
  try {
    data = JSON.parse(tekst);
  } catch {
    throw new Error('Het bestand is geen geldige GeoJSON.');
  }
  let features;
  if (data.type === 'FeatureCollection') features = data.features ?? [];
  else if (data.type === 'Feature') features = [data];
  else if (data.type && data.coordinates) features = [{ geometry: data, properties: {} }];
  else throw new Error('Geen GeoJSON gevonden (verwacht een FeatureCollection).');
  const laag = maakLaag(naam, features, data.crs?.properties?.name ?? '');
  if (!laag) throw new Error('Het bestand bevat geen geometrie.');
  return [laag];
}

const scripts = new Map();
function laadScript(src) {
  if (!scripts.has(src)) {
    scripts.set(src, new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => { scripts.delete(src); reject(new Error(`Kon ${src} niet laden.`)); };
      document.head.append(s);
    }));
  }
  return scripts.get(src);
}

async function leesShapefile(buffer, naam = 'Laag') {
  await laadScript('vendor/shpjs/shp.min.js');
  let resultaat;
  try {
    resultaat = await window.shp(buffer);
  } catch (fout) {
    throw new Error(`Shapefile kon niet worden gelezen: ${fout.message}. Zitten .shp, .dbf en .prj samen in de zip?`);
  }
  const verzamelingen = Array.isArray(resultaat) ? resultaat : [resultaat];
  // shpjs rekent met het .prj-bestand al om naar WGS84; zonder .prj herkennen we het stelsel zelf.
  const lagen = verzamelingen
    .map((fc) => maakLaag(fc.fileName ? fc.fileName.split('/').pop() : naam, fc.features ?? []))
    .filter(Boolean);
  if (!lagen.length) throw new Error('De shapefile bevat geen geometrie.');
  return lagen;
}

// --- GeoPackage ---------------------------------------------------------------

/** Leest WKB (ook ISO- en EWKB-varianten met Z/M) naar een GeoJSON-geometrie (2D). */
function leesWkb(bytes, start = 0) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = start;
  const lees = () => {
    const le = dv.getUint8(pos) === 1;
    pos += 1;
    let type = dv.getUint32(pos, le);
    pos += 4;
    let dims = 2;
    if (type & 0x80000000) dims += 1;
    if (type & 0x40000000) dims += 1;
    if (type & 0x20000000) pos += 4; // EWKB SRID
    type &= 0x0fffffff;
    if (type > 1000) {
      const z = Math.floor(type / 1000);
      dims = z === 3 ? 4 : 3;
      type %= 1000;
    }
    const punt = () => {
      const x = dv.getFloat64(pos, le);
      const y = dv.getFloat64(pos + 8, le);
      pos += 8 * dims;
      return [x, y];
    };
    const reeks = () => {
      const n = dv.getUint32(pos, le);
      pos += 4;
      return Array.from({ length: n }, punt);
    };
    const aantal = () => {
      const n = dv.getUint32(pos, le);
      pos += 4;
      return n;
    };
    switch (type) {
      case 1: return { type: 'Point', coordinates: punt() };
      case 2: return { type: 'LineString', coordinates: reeks() };
      case 3: return { type: 'Polygon', coordinates: Array.from({ length: aantal() }, reeks) };
      case 4: return { type: 'MultiPoint', coordinates: Array.from({ length: aantal() }, () => lees().coordinates) };
      case 5: return { type: 'MultiLineString', coordinates: Array.from({ length: aantal() }, () => lees().coordinates) };
      case 6: return { type: 'MultiPolygon', coordinates: Array.from({ length: aantal() }, () => lees().coordinates) };
      case 7: return { type: 'GeometryCollection', geometries: Array.from({ length: aantal() }, lees) };
      default: throw new Error(`Geometrietype ${type} wordt niet ondersteund (alleen punten, lijnen en vlakken).`);
    }
  };
  return lees();
}

/** Leest de geometrie uit een GeoPackage-blob (GP-header + WKB). */
function leesGpkgGeometrie(blob) {
  if (!blob || blob.length < 8) return null;
  if (blob[0] !== 0x47 || blob[1] !== 0x50) return leesWkb(blob); // geen GP-header: kale WKB
  const vlaggen = blob[3];
  if (vlaggen & 0x10) return null; // lege geometrie
  const envelop = [0, 32, 48, 48, 64][(vlaggen >> 1) & 0x07] ?? 0;
  return leesWkb(blob, 8 + envelop);
}

let sqlBelofte;
async function laadSqlJs() {
  await laadScript('vendor/sqljs/sql-wasm.js');
  sqlBelofte ??= window.initSqlJs({ locateFile: (f) => `vendor/sqljs/${f}` });
  return sqlBelofte;
}

async function leesGeopackage(buffer) {
  const SQL = await laadSqlJs();
  const db = new SQL.Database(new Uint8Array(buffer));
  try {
    const rijen = (sql, params = []) => {
      const st = db.prepare(sql);
      st.bind(params);
      const uit = [];
      while (st.step()) uit.push(st.getAsObject());
      st.free();
      return uit;
    };
    let tabellen;
    try {
      tabellen = rijen(`select c.table_name as tabel, g.column_name as kolom, g.srs_id as srs,
        s.organization as org, s.organization_coordsys_id as code
        from gpkg_contents c join gpkg_geometry_columns g on g.table_name = c.table_name
        left join gpkg_spatial_ref_sys s on s.srs_id = g.srs_id where c.data_type = 'features'`);
    } catch {
      throw new Error('Dit is geen geldig GeoPackage-bestand.');
    }
    const lagen = [];
    for (const t of tabellen) {
      const code = String(t.org ?? '').toUpperCase() === 'EPSG' ? t.code : t.srs;
      const crsTekst = `EPSG:${code}`;
      const features = [];
      for (const r of rijen(`select * from "${String(t.tabel).replace(/"/g, '""')}"`)) {
        const blob = r[t.kolom];
        delete r[t.kolom];
        const geometry = blob instanceof Uint8Array ? leesGpkgGeometrie(blob) : null;
        for (const [k, v] of Object.entries(r)) if (v instanceof Uint8Array) delete r[k];
        if (geometry) features.push({ geometry, properties: r });
      }
      const laag = maakLaag(t.tabel, features, crsTekst);
      if (laag) lagen.push(laag);
    }
    if (!lagen.length) throw new Error('Het GeoPackage bevat geen lagen met geometrie.');
    return lagen;
  } finally {
    db.close();
  }
}

/** Leest een bestand op basis van de extensie. Geeft een lijst met lagen terug. */
async function leesBestand(bestand) {
  const naam = bestand.name.replace(/\.[^.]+$/, '');
  const ext = (bestand.name.match(/\.([^.]+)$/)?.[1] ?? '').toLowerCase();
  if (ext === 'geojson' || ext === 'json') return leesGeojson(await bestand.text(), naam);
  if (ext === 'zip') return leesShapefile(await bestand.arrayBuffer(), naam);
  if (ext === 'gpkg') return leesGeopackage(await bestand.arrayBuffer());
  if (ext === 'shp') throw new Error('Pak de shapefile samen met de .dbf, .shx en .prj in één .zip-bestand en laad die zip in.');
  throw new Error('Onbekend bestandstype. Gebruik GeoJSON (.geojson), Shapefile (.zip) of GeoPackage (.gpkg).');
}

/** Velden (kolommen) die in de kenmerken van een laag voorkomen. */
function velden(features) {
  const set = new Set();
  for (const f of features.slice(0, 500)) Object.keys(f.properties ?? {}).forEach((k) => set.add(k));
  return [...set];
}

function snijden(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const op = (p, q, r) => Math.min(p[0], r[0]) <= q[0] && q[0] <= Math.max(p[0], r[0]) && Math.min(p[1], r[1]) <= q[1] && q[1] <= Math.max(p[1], r[1]);
  const o1 = o(a, b, c); const o2 = o(a, b, d); const o3 = o(c, d, a); const o4 = o(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  return (o1 === 0 && op(a, c, b)) || (o2 === 0 && op(a, d, b)) || (o3 === 0 && op(c, a, d)) || (o4 === 0 && op(c, b, d));
}

/**
 * Raken twee geometrieën elkaar (overlap, snijding of de een binnen de ander)? Voor vlakken, lijnen en punten.
 * Gebruikt om bij een ingetekende schadelocatie de onderliggende vlakken te vinden.
 */
function overlapt(a, b) {
  const ba = bbox(a); const bb = bbox(b);
  if (!ba || !bb || ba[0] > bb[2] || bb[0] > ba[2] || ba[1] > bb[3] || bb[1] > ba[3]) return false;
  const hoeken = (g) => [...lijnen(g).flat(), ...punten(g)];
  if (hoeken(a).some((p) => inVlak(p, b)) || hoeken(b).some((p) => inVlak(p, a))) return true;
  const la = lijnen(a); const lb = lijnen(b);
  for (const x of la) for (let i = 1; i < x.length; i++) for (const y of lb) for (let j = 1; j < y.length; j++) if (snijden(x[i - 1], x[i], y[j - 1], y[j])) return true;
  // Punt op een lijn (bijv. een ingetekend punt op een leiding): binnen 0,5 m.
  const pa = punten(a); const pb = punten(b);
  if (pa.some((p) => (afstandTot(p, b) ?? Infinity) < 0.5) || pb.some((p) => (afstandTot(p, a) ?? Infinity) < 0.5)) return true;
  return false;
}
return { rdNaarWgs84, mercatorNaarWgs84, CRS_NAAM, crsUitEpsg, herkenCrs, mapCoords, naarWgs84, soortGeometrie, inVlak, afstandTot, bbox, oppervlakte, lengte, middelpunt, leesGeojson, leesShapefile, leesWkb, leesGpkgGeometrie, leesGeopackage, leesBestand, velden, overlapt };
})();

// ---- js/bvc.js ----
const __js_bvc_js = (() => {
// Boomveiligheidscontrole (BVC) volgens het Boomveiligheidsprotocol Rijkswaterstaat
// (Loo Plan, 30 oktober 2019, status definitief) en het CROW Standaard
// Uitwisselingsformaat (SUF-BVC). Paragraafnummers verwijzen naar dat protocol.
const { rdNaarWgs84 } = __js_gis_js;
const BVC_SOORT = 'Boomveiligheidscontrole';

// § 4.5, tabel 1 – omgevingsrisicoklasse (ORK)
const ORK = {
  Geen: { label: 'Geen', jaren: 6, uitleg: 'Buiten valafstand (> ca. 30 m van kant asfalt/objecten); 6-jaarlijkse bureau-analyse.' },
  Laag: { label: 'Laag', jaren: 6, uitleg: 'Binnen valafstand, maar (tijdelijk) geen of verwaarloosbare schade, of zeer lage kans (bijv. schouwpad).' },
  Midden: { label: 'Midden', jaren: 3, uitleg: 'Binnen valafstand; kan in potentie schade aan personen of objecten toebrengen ((half)volwassen gezonde bomen).' },
  Hoog: { label: 'Hoog', jaren: 1, uitleg: 'Binnen valafstand met hogere kans op schade (bijv. populier, wilg, bomen > 80 jaar, attentiebomen).' },
};

// § 6.3.3, tabel 2 – boomveiligheidsklasse (BVK)
const BVK = {
  geen: { label: 'Boom zonder gebreken', kort: 'Geen gebreken', kleur: '#1a7f37' },
  attentie: { label: 'Attentieboom', kort: 'Attentieboom', kleur: '#c9a400' },
  risico: { label: 'Risicoboom', kort: 'Risicoboom', kleur: '#d1452f' },
  risicoattentie: { label: 'Risico- en attentieboom', kort: 'Risico + attentie', kleur: '#8b1a1a' },
};

const CONTROLEFREQUENTIE = { 1: 'Jaarlijks', 3: '3-jaarlijks', 6: '6-jaarlijks' };

/** Controlefrequentie in jaren volgens tabel 1 en 2 (attentiebomen altijd jaarlijks). */
function frequentie(bvk, ork) {
  if (bvk === 'attentie' || bvk === 'risicoattentie') return 1;
  return ORK[ork]?.jaren ?? 1;
}

// Bijlage 2 – opnamekenmerken boomgebrek
const PLAATS = ['Kroon', 'Stam', 'Stamvoet', 'Maaiveld'];
const GEVOLG = ['Takbreuk', 'Stambreuk', 'Instabiliteit'];

// Bijlage 3 – uitwerking boomgebrek (type → omschrijvingen)
const GEBREKEN = {
  Algemeen: ['Hinderlijke takken', 'Scheefstand', 'Afgestorven boom', 'Onbalans lengte-diameterverhouding', 'Boomband ingegroeid', 'Overig, zie opmerking'],
  'Probleem maaiveld': ['Grondscheuren', 'Kantelende kluit', 'Onderspoeling', 'Opgebrachte grond', 'Graafschade', 'Wortelopdruk', 'Probleem maaiveld overig, zie opmerking'],
  'Mechanisch defect': ['Afgestorven tak', 'Afstervingsverschijnselen', 'Beschadigd bastweefsel', 'Afgestorven bast', 'Blikseminslag',
    'Draai/torsiegroei', 'Elleboogtak', 'Gebroken/losse tak', 'Holte', 'Houtscheur', 'Ingerotte snoeiwond(en)', 'Ingevallen zone',
    'Klankafwijking', 'Mechanische overbelasting', 'Plakoksel', 'Rib', 'Rotting', 'Schuurtak', 'Spechtengat', 'Ent/onderstamprobleem',
    'Vezelknik', 'Mechanisch defect overig, zie opmerking'],
  Insect: ['Eikenprachtkever', 'Eikenspintkever', 'Essenbastkever', 'Grote populierenboktor', 'Horzelvlinder', 'Wilgenhoutrups', 'Insect overig, zie opmerking'],
  'Ziekte/bacterie': ['Bastwoekering', 'Bacterievuur', 'Bastwoekerziekte', 'Bloedingen', 'Essentaksterfte', 'Kastanjebloedingsziekte',
    'Verwelkingsziekte', 'Watermerkziekte', 'Iepziekte', 'Ziekte/bacterie overig, zie opmerking'],
  Zwam: ['Berkenzwam', 'Biefstukzwam', 'Dennevoetzwam', 'Dikrandtonderzwam', 'Echte honingzwam', 'Echte tonderzwam', 'Echte vuurzwam',
    'Eikhaas', 'Fluweelpootje', 'Gesteelde lakzwam', 'Gewone oesterzwam', 'Gewoon elfenbankje', 'Goudvliesbundelzwam', 'Korsthoutskoolzwam',
    'Paarse korstzwam', 'Massaria', 'Platte tonderzwam', 'Porseleinzwam', 'Reuzenzwam', 'Ruige weerschijnzwam', 'Schubbige bundelzwam',
    'Sombere honingzwam', 'Waslakzwam', 'Zadelzwam', 'Zwavelzwam', 'Zwam overig, zie opmerking'],
};

/** Type bij een gebrek (automatisch, bijlage 2). */
function gebrekType(omschrijving) {
  return Object.entries(GEBREKEN).find(([, lijst]) => lijst.includes(omschrijving))?.[0] ?? '';
}

// Gebreken die bruikbaarheid betreffen en geen boomveiligheid (§ 6.3.2)
const BRUIKBAARHEID = ['Hinderlijke takken', 'Wortelopdruk'];

// Bijlage 2 – boomveiligheidsmaatregelen en urgentie (§ 6.3.4)
const MAATREGELEN = ['Boom verwijderen', 'Veiligheidssnoei', 'Nader onderzoek', 'Boomband verwijderen', 'Opdruk verharding verhelpen'];
const URGENTIE = {
  acuut: { label: 'Acuut (binnen 48 uur)', uren: 48 },
  '3maanden': { label: 'Binnen 3 maanden', maanden: 3 },
};

// § 6.1 – deskundigheid controleur en controlemethoden
const KWALIFICATIES = ['ETW (European Tree Worker)', 'ETT (European Tree Technician)', 'Gecertificeerd boomveiligheidscontroleur', 'Gelijkwaardig'];
const METHODEN = ['VTA', 'IBA', 'SIA', 'Anders'];

// Bijlage 2 – soort bij gesloten beplanting zonder uniforme boomsoort
const GB_SOORTEN = ['Loofboomsoorten', 'Naaldboomsoorten', 'Gemengd loof en naald'];

// Bijlage 8 – naamlijst boomsoorten in areaal Rijkswaterstaat [wetenschappelijk, Nederlands]
const BOOMSOORTEN = [
  ["Acer campestre", "Spaanse aak (incl. cultivars)"],
  ["Acer negundo", "Vederesdoorn"],
  ["Acer platanoides", "Noorse esdoorn (incl. cultivars)"],
  ["Acer pseudoplatanus", "Gewone esdoorn (incl. cultivars)"],
  ["Aesculus hippocastanum", "Witte paardenkastanje (incl. cultivars)"],
  ["Aesculus x carnea 'Briotii'", "Rode paardenkastanje 'Briotii'"],
  ["Alnus cordata", "Hartbladige els"],
  ["Alnus glutinosa", "Zwarte els (incl. cultivars)"],
  ["Alnus incana", "Witte els"],
  ["Alnus x spaethii", "Els spaethii of spaeth"],
  ["Amelanchier lamarckii", "Amerikaans krentenboompje"],
  ["Betula pendula", "Ruwe berk"],
  ["Betula pubescens", "Zachte berk"],
  ["Carpinus betulus", "Haagbeuk (incl. cultivars)"],
  ["Castanea sativa", "Tamme kastanje"],
  ["Cedrus libani", "Ceder"],
  ["Cornus controversa", "Reuzenkornoelje"],
  ["Cornus mas", "Gele kornoelje"],
  ["Corylus avellana", "Hazelaar"],
  ["Corylus colurna", "Boomhazelaar"],
  ["Crataegus laevigata", "Tweestijlige meidoorn (incl. cultivars)"],
  ["Crataegus monogyna", "Eenstijlige meidoorn (incl. cultivars)"],
  ["Fagus sylvatica", "Beuk (incl. cultivars)"],
  ["Fagus sylvatica 'Atropunicea'", "Rode beuk"],
  ["Fraxinus excelsior", "Es"],
  ["Fraxinus ornus", "Pluimes"],
  ["Ginkgo biloba", "Ginkgo"],
  ["Ilex aquifolium", "Hulst"],
  ["Juglans nigra", "Zwarte walnoot"],
  ["Juglans regia", "Okkernoot"],
  ["Larix decidua", "Larix / Europese lork"],
  ["Magnolia species", "Magnolia (vele soorten)"],
  ["Malus domestica", "Appel (incl. cultivars)"],
  ["Malus floribunda", "Sierappel"],
  ["Picea abies", "Fijnspar"],
  ["Pinus sylvestris", "Grove den"],
  ["Platanus hispanica", "Plataan"],
  ["Populus alba", "Witte abeel"],
  ["Populus nigra", "Zwarte populier (incl. cultivars)"],
  ["Populus nigra 'Italica'", "Italiaanse populier"],
  ["Populus nigra 'Vereecken'", "Zwarte populier 'Vereecken'"],
  ["Populus tremula", "Ratelpopulier"],
  ["Populus x canadensis 'Agathe F.'", "Canadapopulier 'Agathe F.'"],
  ["Populus x canadensis 'Ellert'", "Canadapopulier 'Ellert'"],
  ["Populus x canadensis 'Gelrica'", "Canadapopulier 'Gelrica'"],
  ["Populus x canadensis 'Grimminge'", "Canadapopulier 'Grimminge'"],
  ["Populus x canadensis 'Koster'", "Canadapopulier 'Koster'"],
  ["Populus x canadensis 'Marilandica'", "Canadapopulier 'Marilandica'"],
  ["Populus x canadensis 'Muur'", "Canadapopulier 'Muur'"],
  ["Populus x canadensis 'Robusta'", "Canadapopulier 'Robusta'"],
  ["Populus x canadensis", "Canadapopulier (incl. cultivars)"],
  ["Populus x canescens", "Grauwe abeel (incl. cultivars)"],
  ["Prunus avium", "Zoete kers (incl. cultivars)"],
  ["Prunus cerasifera", "Kerspruim (incl. cultivars)"],
  ["Prunus domestica", "Pruim (incl. cultivars)"],
  ["Prunus padus", "Gewone vogelkers"],
  ["Prunus serotina", "Amerikaanse vogelkers"],
  ["Prunus serrulata", "Japanse sierkers"],
  ["Prunus spinosa", "Sleedoorn"],
  ["Pseudotsuga menziesii", "Douglasspar"],
  ["Pterocarya fraxinifolia", "Kaukasische vleugelnoot"],
  ["Pyrus calleryana 'Chanticleer'", "Callerypeer"],
  ["Pyrus communis", "Peer (incl. cultivars)"],
  ["Quercus cerris", "Moseik"],
  ["Quercus palustris", "Moeraseik"],
  ["Quercus petraea", "Wintereik"],
  ["Quercus robur", "Zomereik"],
  ["Quercus rubra", "Amerikaanse eik"],
  ["Rhamnus frangula", "Sporkenhout"],
  ["Robinia pseudacacia", "Robinia"],
  ["Rosa canina", "Hondsroos"],
  ["Rosa rugosa", "Rimpelroos"],
  ["Salix alba knot", "Knotwilg (incl. cultivars; geknotte vorm van Schietwilg: knotwilg)"],
  ["Salix alba boom", "Schietwilg (incl. cultivars)"],
  ["Salix aurita", "Geoorde wilg"],
  ["Salix caprea", "Boswilg"],
  ["Salix cinerea", "Grauwe wilg"],
  ["Salix pentandra", "Laurierwilg"],
  ["Salix purpurea", "Bittere wilg"],
  ["Salix species", "Wilg (ongespecificeerd)"],
  ["Salix x babylonica 'Tortuosa'", "Kronkelwilg"],
  ["Salix x sepulcralis 'Chrysocoma'", "Treurwilg"],
  ["Sambucus nigra", "Gewone vlier"],
  ["Sorbus aria", "Meelbes (incl. cultivars)"],
  ["Sorbus aucuparia", "Wilde lijsterbes"],
  ["Sorbus intermedia", "Zweedse lijsterbes"],
  ["Syringa vulgaris", "Sering"],
  ["Taxodium distichum", "Moerascypres"],
  ["Thuja species", "Levensboom (ongespecificeerd)"],
  ["Tilia cordata", "Winterlinde (incl. cultivars)"],
  ["Tilia platyphyllos", "Zomerlinde"],
  ["Tilia species", "Linde (ongespecificeerd)"],
  ["Tilia tomentosa", "Zilverlinde (incl. cultivars)"],
  ["Tilia x euchlora", "Krimlinde"],
  ["Tilia x vulgaris", "Hollandse linde"],
  ["Tsuga heterophylla", "Westelijke hemlockspar"],
  ["Ulmus glabra (incl. cultivars)", "Ruwe iep"],
  ["Ulmus laevis", "Fladderiep"],
  ["Ulmus minor", "Gladde iep"],
  ["Ulmus 'New Horizon'", "Iep 'New Horizon'"],
  ["Ulmus species", "Iep (ongespecificeerd)"],
  ["Ulmus x hollandica", "Hollandse iep"],
  ["Viburnum opulus", "Gelderse roos"]
];

/** Uiterste datum voor een maatregel (acuut: 48 uur na signalering; anders 3 maanden). */
function uitvoerenVoor(urgentie, datum) {
  const d = new Date(`${datum}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  if (urgentie === 'acuut') { d.setUTCDate(d.getUTCDate() + 2); return d.toISOString().slice(0, 10); }
  // 3 maanden later; bestaat die dag niet (bijv. 30 november → februari), dan de laatste dag van die maand.
  const dag = d.getUTCDate();
  const doel = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 3, 1, 12));
  const laatste = new Date(Date.UTC(doel.getUTCFullYear(), doel.getUTCMonth() + 1, 0)).getUTCDate();
  doel.setUTCDate(Math.min(dag, laatste));
  return doel.toISOString().slice(0, 10);
}

/** Bijzondere boom (bijlage 7) op basis van de stamdiameter (dbh, cm) en standplaats. */
function bijzondereBoomHint(dbh) {
  const d = Number(dbh);
  if (!(d > 0)) return '';
  if (d > 90) return 'Extreme afmetingen (> 90 cm dbh): bijzondere boom volgens bijlage 7.';
  if (d > 40) return 'Dikker dan 40 cm dbh: mogelijk bijzondere boom (solitair, in rij met gat > 5 bomen na kap, of vormbepalend in groep).';
  return '';
}

/** Is de controledatum binnen de voorgeschreven periode juli t/m november (§ 6.1)? */
function inControleperiode(datum) {
  const m = Number(String(datum).slice(5, 7));
  return m >= 7 && m <= 11;
}

/** Controle op volledigheid en samenhang van een BVC-registratie. Geeft meldingen terug. */
function controleer(b) {
  const fouten = [];
  if (!b.controleur) fouten.push('Vul de naam van de controleur in (INSP).');
  if (!b.kwalificatie) fouten.push('Kies de kwalificatie van de controleur (ETW, ETT, gecertificeerd of gelijkwaardig).');
  if (b.niet) return fouten; // niet aangetroffen boom: verder niets verplicht
  if (!b.soort) fouten.push('Kies de boomsoort (SOORT).');
  if (!ORK[b.ork]) fouten.push('Kies de omgevingsrisicoklasse (ORK).');
  if (!BVK[b.bvk]) fouten.push('Kies de boomveiligheidsklasse (BVK).');
  const gebreken = b.gebreken ?? [];
  const maatregelen = b.maatregelen ?? [];
  gebreken.forEach((g, i) => {
    if (!g.omschrijving) fouten.push(`Gebrek ${i + 1}: kies het gebrek.`);
    if (!PLAATS.includes(g.plaats)) fouten.push(`Gebrek ${i + 1}: kies de plaats (kroon, stam, stamvoet, maaiveld).`);
    if (!GEVOLG.includes(g.gevolg)) fouten.push(`Gebrek ${i + 1}: kies het gevolg (takbreuk, stambreuk, instabiliteit).`);
  });
  maatregelen.forEach((m, i) => {
    if (!MAATREGELEN.includes(m.bvcMaatregel)) fouten.push(`Maatregel ${i + 1}: kies de maatregel.`);
    if (!URGENTIE[m.termijn]) fouten.push(`Maatregel ${i + 1}: kies de urgentie (acuut of binnen 3 maanden).`);
  });
  const veiligheidsgebreken = gebreken.filter((g) => !BRUIKBAARHEID.includes(g.omschrijving));
  if (b.bvk === 'geen' && veiligheidsgebreken.length) fouten.push('Een boom zonder gebreken kan geen boomgebreken hebben; kies attentie- of risicoboom.');
  if (b.bvk && b.bvk !== 'geen' && !veiligheidsgebreken.length) fouten.push('Leg minimaal één boomgebrek vast bij een attentie- of risicoboom.');
  if ((b.bvk === 'risico' || b.bvk === 'risicoattentie') && !maatregelen.length) fouten.push('Een risicoboom vereist een maatregel.');
  if (maatregelen.some((m) => m.bvcMaatregel === 'Boom verwijderen') && !b.gemarkeerd) {
    fouten.push('Te vellen bomen worden direct in het veld gemarkeerd met een oranje streep (blesverf); vink dit aan.');
  }
  if (b.gb && !(Number(b.aantalBomen) > 0)) fouten.push('Vul bij een gesloten beplanting het aantal bomen in.');
  return fouten;
}

/**
 * Samenhang tussen omgevingsrisicoklasse (ORK, de plek) en boomveiligheidsklasse (BVK, de boom): adviezen, geen blokkades.
 *  - Risicoboom kan bij elke ORK binnen valafstand (ook Laag: na de maatregel 6-jaarlijks, tabel 2).
 *  - Attentiebomen vallen volgens tabel 1 onder ORK Hoog (controle jaarlijks).
 *  - ORK Geen = buiten valafstand: alleen 6-jaarlijkse bureau-analyse, geen veldopname (tabel 1).
 * @returns {{ niveau: 'let'|'info', tekst: string }[]}
 */
function samenhang(b) {
  const uit = [];
  if (!b || b.niet) return uit;
  const attentie = b.bvk === 'attentie' || b.bvk === 'risicoattentie';
  if (b.ork === 'Geen' && b.bvk) {
    uit.push({ niveau: 'let', tekst: 'ORK Geen betekent: buiten valafstand (> ca. 30 m). Zulke bomen worden alleen in de 6-jaarlijkse bureau-analyse bekeken, niet in het veld opgenomen (tabel 1). Staat de boom binnen valafstand, kies dan Laag, Midden of Hoog.' });
  }
  if (attentie && (b.ork === 'Laag' || b.ork === 'Midden')) {
    uit.push({ niveau: 'let', tekst: `Attentiebomen vallen volgens tabel 1 onder ORK Hoog (jaarlijkse controle). Overweeg ORK Hoog in plaats van ${b.ork}.` });
  }
  if (b.gb && attentie) {
    uit.push({ niveau: 'let', tekst: 'In gesloten beplanting worden geen attentiebomen onderscheiden (tabel 2): een gevaarzettende boom wordt geveld. Kies Risicoboom met maatregel "Boom verwijderen", of Boom zonder gebreken.' });
  }
  if ((b.maatregelen ?? []).some((m) => m.bvcMaatregel === 'Nader onderzoek') && !b.bijzonder) {
    uit.push({ niveau: 'let', tekst: 'Nader onderzoek wordt bij RWS als regel niet toegepast, alleen bij bijzondere bomen (§ 6.3.2, bijlage 7). Vink "Bijzondere boom" aan of kies een andere maatregel.' });
  }
  if (b.bvk === 'risico' && b.ork === 'Laag') {
    uit.push({ niveau: 'info', tekst: 'Risicoboom bij ORK Laag kan: de maatregel blijft nodig (binnen 3 maanden, acuut binnen 48 uur). Daarna wordt het een boom zonder gebreken met 6-jaarlijkse controle (tabel 2).' });
  }
  return uit;
}

// ---------------------------------------------------------------------------
// Basisgegevens uit het GIS-bestand of de decompositie (§ 6.2: eenmalig ingevuld, bij elke controle geverifieerd).
// Per BVC-werkpakket stelt de beheerder één keer in uit welke kolom boomsoort, plantjaar, stamdiameter en ORK komen.
// Een bron is 'gis:<kolom>' (kenmerk van het GIS-object) of 'decomp:<kolom>' (kolom uit de ingelezen decompositie,
// van het gekoppelde onderdeel of de onderdelen erboven).
// ---------------------------------------------------------------------------
const BASIS_VELDEN = {
  soort: { label: 'Boomsoort (SOORT)', hint: /^(boomsoort|soort|soortnaam|latijnse_?naam|wetenschappelijke_?naam|species|taxon|boomsoort_?lat|sortiment)$/i },
  plantjaar: { label: 'Plantjaar (JAAR)', hint: /^(plantjaar|aanlegjaar|jaar_?aanleg|plant_?jaar|jaar|aanleg)$/i },
  dbh: { label: 'Stamdiameter (cm)', hint: /^(dbh|diameter|stamdiameter|stamdiam|diam|stam_?diameter|diameter_?cm|stamdikte)$/i },
  ork: { label: 'Omgevingsrisicoklasse (ORK)', hint: /^(ork|omgevingsrisico(klasse)?|risicoklasse)$/i },
};

const leeg = (v) => v === null || v === undefined || typeof v === 'object' || String(v).trim() === '';

/** Ruwe waarde uit een bron voor één boom. @param {object[]} decKetting gekoppeld onderdeel en de onderdelen erboven */
function bronWaarde(object, decKetting, bron) {
  if (!bron) return '';
  const [soort, ...rest] = String(bron).split(':');
  const kolom = rest.join(':');
  if (soort === 'gis') { const v = object?.kenmerken?.[kolom]; return leeg(v) ? '' : String(v).trim(); }
  if (soort === 'decomp') {
    for (const k of decKetting ?? []) { const v = k?.kenmerken?.[kolom]; if (!leeg(v)) return String(v).trim(); }
  }
  return '';
}

/** Boomsoort uit een vrije waarde: Latijnse of Nederlandse naam uit de RWS-naamlijst (bijlage 8), anders de waarde zelf. */
function soortUit(ruw) {
  const v = String(ruw ?? '').trim();
  if (!v) return '';
  const l = v.toLowerCase();
  const hit = BOOMSOORTEN.find(([w, n]) => w.toLowerCase() === l || n.toLowerCase() === l || n.toLowerCase().startsWith(`${l} (`));
  return hit ? hit[0] : v;
}
const jaarUit = (ruw) => { const m = String(ruw ?? '').match(/\b(1[6-9]\d\d|20\d\d|2100)\b/); return m ? m[1] : ''; };
const dbhUit = (ruw) => { const n = Number(String(ruw ?? '').replace(',', '.').replace(/[^\d.]/g, '')); return n > 0 ? String(Math.round(n)) : ''; };
const orkUit = (ruw) => ({ geen: 'Geen', laag: 'Laag', midden: 'Midden', hoog: 'Hoog' }[String(ruw ?? '').trim().toLowerCase()] ?? '');
const OMZET = { soort: soortUit, plantjaar: jaarUit, dbh: dbhUit, ork: orkUit };

/** Basisgegevens van één boom volgens de instellingen: { soort, plantjaar, dbh, ork } met per veld de bron. */
function basisUitBronnen(object, decKetting, inst = {}) {
  const uit = {};
  const bron = {};
  for (const veld of Object.keys(BASIS_VELDEN)) {
    const w = OMZET[veld](bronWaarde(object, decKetting, inst[veld]));
    if (w) { uit[veld] = w; bron[veld] = inst[veld]; }
  }
  return { waarden: uit, bron };
}

/** Raadt per basisveld een bron uit de beschikbare kolommen (GIS eerst, dan decompositie). */
function raadBronnen(gisKolommen = [], decKolommen = []) {
  const uit = {};
  for (const [veld, { hint }] of Object.entries(BASIS_VELDEN)) {
    const g = gisKolommen.find((k) => hint.test(k));
    const d = decKolommen.find((k) => hint.test(k));
    uit[veld] = g ? `gis:${g}` : d ? `decomp:${d}` : '';
  }
  return uit;
}

/** Leesbare naam van een bron. */
const bronTekst = (bron) => {
  if (!bron) return '';
  const [s, ...r] = String(bron).split(':');
  return `${s === 'gis' ? 'GIS-kolom' : 'decompositie'} "${r.join(':')}"`;
};

/** FOTO voor de SUF (bijlage 4: bij export in te vullen): de fotonamen van deze boom, max. 60 tekens. */
function fotoVeld(code, aantal) {
  if (!(aantal > 0)) return '';
  const namen = Array.from({ length: aantal }, (_, n) => `${code}_${n + 1}`);
  let uit = '';
  for (const x of namen) { const volgende = uit ? `${uit};${x}` : x; if (volgende.length > 60) break; uit = volgende; }
  return uit;
}

/** WGS84 → RD New (inverse van rdNaarWgs84 met Newton-iteratie, nauwkeurig op < 1 cm t.o.v. die formule). */
function wgs84NaarRd(lng, lat) {
  let x = 155000 + (lng - 5.387206) * 68000;
  let y = 463000 + (lat - 52.15517) * 111200;
  for (let i = 0; i < 8; i++) {
    const [l0, b0] = rdNaarWgs84(x, y);
    const [lx, bx] = rdNaarWgs84(x + 1, y);
    const [ly, by] = rdNaarWgs84(x, y + 1);
    const a = lx - l0; const b = ly - l0; const c = bx - b0; const d = by - b0;
    const det = a * d - b * c;
    const dl = lng - l0; const db = lat - b0;
    x += (d * dl - b * db) / det;
    y += (-c * dl + a * db) / det;
  }
  return [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
}

/** KEY voor de SUF: de sleutel van RWS uit het GIS-bestand (bijlage 4: niet muteren), anders de eigen id. */
function sufKey(o) {
  const k = Object.keys(o?.kenmerken ?? {}).find((x) => /^(key|guid|bvc_?key)$/i.test(x));
  const v = k ? String(o.kenmerken[k] ?? '').trim() : '';
  return v || o?.id || '';
}

const jjjjmmdd = (iso) => String(iso ?? '').slice(0, 10).replaceAll('-', '');

/**
 * Rijen voor het Standaard Uitwisselingsformaat (bijlage 4): boom, boomgebreken en maatregelen.
 * @param {{ object: object, inspectie: object }[]} lijst
 */
function sufRijen(lijst, { eigenaar = '' } = {}) {
  const bomen = [['KEY', 'X', 'Y', 'EIG', 'SOORT', 'JAAR', 'ORK', 'CONFREQ', 'INSP', 'DATUM', 'BVK', 'NIET', 'GB', 'OPMERK', 'FOTO']];
  const gebreken = [['KEY', 'datum', 'omschrijving', 'type', 'plaats', 'gevolg']];
  const maatregelen = [['KEY', 'datum', 'bvcmaatregel', 'urgentie']];
  for (const { object: o, inspectie: i } of lijst) {
    const b = i.bvc ?? {};
    const lat = parseFloat(o.lat); const lng = parseFloat(o.lng);
    const [x, y] = Number.isFinite(lat) && Number.isFinite(lng) ? wgs84NaarRd(lng, lat) : ['', ''];
    const datum = jjjjmmdd(i.datum);
    const opmerking = [b.opmerking, b.gb && b.aantalBomen ? `${b.aantalBomen} bomen` : ''].filter(Boolean).join('; ');
    const fotos = (i.fotoIds?.length ?? 0) + (b.gebreken ?? []).reduce((t, g) => t + (g.fotoIds?.length ?? 0), 0);
    const key = sufKey(o);
    bomen.push([key, x, y, b.eigenaar || eigenaar || o.beheerder || '', b.soort ?? '', b.plantjaar ?? '', b.ork ?? '', CONTROLEFREQUENTIE[frequentie(b.bvk, b.ork)] ?? '',
      i.inspecteur ?? b.controleur ?? '', datum, BVK[b.bvk]?.label ?? '', b.niet ? 'X' : '', b.gb ? 'X' : '', opmerking.slice(0, 255), fotoVeld(o.code || o.id, fotos) || (b.fotonummer ?? '')]);
    for (const g of b.gebreken ?? []) gebreken.push([key, datum, g.omschrijving, gebrekType(g.omschrijving), g.plaats, g.gevolg]);
    for (const m of b.maatregelen ?? []) maatregelen.push([key, datum, m.bvcMaatregel, m.termijn === 'acuut' ? 'Acuut' : 'Binnen 3 maanden']);
  }
  return { bomen, gebreken, maatregelen };
}
return { BVC_SOORT, ORK, BVK, CONTROLEFREQUENTIE, frequentie, PLAATS, GEVOLG, GEBREKEN, gebrekType, BRUIKBAARHEID, MAATREGELEN, URGENTIE, KWALIFICATIES, METHODEN, GB_SOORTEN, BOOMSOORTEN, uitvoerenVoor, bijzondereBoomHint, inControleperiode, controleer, samenhang, BASIS_VELDEN, bronWaarde, soortUit, jaarUit, dbhUit, orkUit, basisUitBronnen, raadBronnen, bronTekst, fotoVeld, wgs84NaarRd, sufKey, sufRijen };
})();

// ---- js/taakrapport.js ----
const __js_taakrapport_js = (() => {
// Taakrapport als PDF: één taak (ronde × object) met de uitkomst, de overslaanreden en alle registraties die de
// uitkomst bepalen, elk in de opmaak van het project (rapport.js). Gebruikt door de Edge Function taak-pdf (zie
// supabase/functions/taak-pdf); de gegevens komen uit api_taak (update 021). Puur: geen DOM, geen netwerk.
const RP = __js_rapport_js;
const { CONDITIES, ERNST, URGENTIES, gebrekScore, inspectieScore } = __js_nen2767_js;
const TY = __js_inspectietypen_js;
const IZ = __js_inzet_js;
const velden = __js_velden_js;
const { mapCoords, middelpunt } = __js_gis_js;
const { BVK, wgs84NaarRd } = __js_bvc_js;
/** Grootste zijde in pixels per soort foto: klein genoeg voor een licht bestand, groot genoeg om te lezen. */
const FOTO_MAX = { foto: 800, detail: 800, handtekening: 500 };
const FOTO_KWALITEIT = 0.55;

const STATUS = {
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
const STORING_RESULTAAT = { tijdelijk: 'Functioneel hersteld – definitief herstel volgt', opgelost: 'Definitief hersteld', niet: 'Niet hersteld – vervolg nodig' };

const DATUM = new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Amsterdam' });
/** 2026-05-03 → "3 mei 2026" (zoals in de app). */
function datumNL(iso) {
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
function fotoVerzoeken(g) {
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
const KAART = { breedte: 640, hoogte: 400 };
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
const KAART_MIN = { vorm: 30, punt: 50 };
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
function kaartGebied(g) {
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
function kaartVerzoeken(g) {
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

/** Locatieblok voor rapport.js: de kaartjes (vormen als fracties 0–1 van het beeld) en de omschrijving, geen coördinaten.
 * Ook gebruikt door de PDF-export in de app (g = { object, registraties }). */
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
function taakBestandsnaam(g, vandaag = '') {
  const t = g.taak ?? {};
  return RP.bestandsnaam('{soort}_{project}_{pakket}_{ronde}_{object}_{datum}', {
    soort: 'Taak', project: g.project?.code || g.project?.naam, pakket: t.werkpakket_code || t.werkpakket_naam, ronde: t.ronde_nummer ? `R${t.ronde_nummer}` : '',
    object: g.object?.code ?? t.object_code, datum: t.datum_eind || t.datum_start || vandaag,
  });
}

/** Onderschrift onder een foto: dezelfde stempel als in de PDF uit de app (rapport.js). */
const fotoOnderschrift = RP.fotoStempel;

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
function taakDocument(g, fotos = new Map(), { vandaag = '', weggelaten = 0, onleesbaar = 0, fotoFout = '', kaarten = new Map() } = {}) {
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
return { FOTO_MAX, FOTO_KWALITEIT, STATUS, datumNL, fotoVerzoeken, KAART, KAART_MIN, kaartGebied, kaartVerzoeken, locatieBlok, taakBestandsnaam, fotoOnderschrift, taakDocument };
})();

// ---- scripts/taak-pdf/server.js ----
// Edge Function taak-pdf: het taakrapport (één ronde × object) als PDF, op te vragen met een API-sleutel.
//   GET /functions/v1/taak-pdf?taak=<sleutel uit api_taken>        kop x-api-key: <API-sleutel>
//   optioneel &fotos=nee (zonder foto's)
// De rechten controleert de database (api_taak, update 021) met dezelfde regels als de rest van de API. De foto's staan
// in de afgeschermde opslag; alleen foto's van de registraties die de sleutel mag zien worden opgehaald, met de
// service-sleutel die Supabase alleen binnen de functie beschikbaar maakt. Foto's worden verkleind (zie FOTO_MAX).



const TR = __js_taakrapport_js;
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
function leesbaar(b) {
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
function verklein(bytes, max, kwaliteit = TR.FOTO_KWALITEIT) {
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
async function leesPng(b) {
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
async function plakTegels({ tegels, breedte, hoogte }, haal) {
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

async function verwerk(req) {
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
