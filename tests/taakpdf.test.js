// Taakrapport (PDF per taak via de Edge Function taak-pdf): opmaak en het gebouwde functiebestand.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as TR from '../js/taakrapport.js';
import { bouw, DOEL } from '../scripts/bouw-taak-pdf.mjs';

const g = {
  taak: { sleutel: 'wp|r1|o1', status: 'uitgevoerd', status_tekst: 'Uitgevoerd', werkpakket_code: 'WP-1', werkpakket_naam: 'Maaien', ronde_nummer: 1, ronde_naam: 'Ronde 1',
    datum_start: '2026-05-03', datum_eind: '2026-05-05', uitgevoerd_door: 'Ploeg', referentie: 'PO-1', registratie_ids: ['w1', 'i1'] },
  project: { id: 'p1', naam: 'Park Zuid', code: 'PZ', rapporten: { algemeen: { organisatie: 'Aannemer', logo: 'data:image/png;base64,AAAA' } },
    velden: [{ id: 'h', label: 'Handtekening', type: 'handtekening', formulier: 'werk' }, { id: 'x', label: 'Extra', type: 'foto', formulier: 'werk' }] },
  werkpakket: { id: 'wp', code: 'WP-1', naam: 'Maaien' }, ronde: { id: 'r1', nummer: 1, naam: 'Ronde 1' },
  object: { id: 'o1', code: 'KW-1', naam: 'Brug', geometrie: { type: 'Point', coordinates: [5, 52] } },
  registraties: [
    { id: 'w1', bron: 'werk', datum: '2026-05-03', uitvoerder: 'Ploeg', fotoIds: ['a', 'b'], fotoIdsVoor: ['a'], extra: { h: { foto: 'hs', naam: 'J' }, x: ['a'] } },
    { id: 'i1', bron: 'inspectie', datum: '2026-05-07', status: 'afgerond', soort: 'NEN 2767', gebreken: [{ bouwdeel: 'Dek', gebrek: 'Scheur', ernst: 'ernstig', intensiteit: 3, omvang: 40, fotoIds: ['c'] }], fotoIds: ['a'] },
  ],
  overgeslagen: null,
};

test('fotoVerzoeken: elke foto één keer, in de grootste maat', () => {
  const v = Object.fromEntries(TR.fotoVerzoeken(g).map((f) => [f.id, f.max]));
  assert.deepEqual(v, { a: TR.FOTO_MAX.foto, b: TR.FOTO_MAX.foto, c: TR.FOTO_MAX.detail, hs: TR.FOTO_MAX.handtekening });
});

test('foto\'s groot: 2 naast elkaar, ook bij een bevinding', () => {
  const fotos = new Map(['a', 'b', 'c', 'hs'].map((id) => [id, `data:image/jpeg;base64,${id}`]));
  const json = JSON.stringify(TR.taakDocument(g, fotos).content);
  const breedte = (515 - 8) / 2;
  assert.ok(json.includes(`"fit":[${breedte},${breedte * 0.75}]`));
  assert.ok(!json.includes(`"fit":[${(515 - 24) / 4},`) && !json.includes(`"fit":[${(515 - 16) / 3},`));
});

test('taakDocument: taakblad, dan elke registratie op een nieuwe pagina; foto\'s één keer in het bestand', () => {
  const fotos = new Map(['a', 'b', 'c', 'hs'].map((id) => [id, `data:image/jpeg;base64,${id}`]));
  const def = TR.taakDocument(g, fotos, { vandaag: '2026-12-10' });
  const json = JSON.stringify(def.content);
  // Eén doorlopend rapport: per registratie een kop met alleen wat bij die registratie hoort.
  assert.equal(def.content.filter((c) => c.pageBreak === 'before').length, 0);
  assert.match(json, /Taakrapport/);
  assert.match(json, /Registratie 1 · Werk/);
  assert.match(json, /Registratie 2 · NEN 2767/);
  assert.doesNotMatch(json, /Werkregistratie|Inspectierapport/);
  assert.equal((json.match(/"text":"Object"/g) ?? []).length, 1, 'object alleen op het taakrapport');
  assert.doesNotMatch(json, /"text":"Werkpakket","style":"label"\}.*"text":"Werkpakket","style":"label"/);
  assert.match(json, /PO-1/);
  assert.equal(Object.keys(def.images).length, 5); // 4 foto's + logo
  assert.equal(def.images.logo, 'data:image/png;base64,AAAA');
  assert.ok(!json.includes('data:image'), 'foto\'s staan alleen in images');
  // Geen coördinaten en geen 'Gegevens voor systemen' (id's) in het rapport; zonder kaartbeeld een korte melding.
  assert.doesNotMatch(json, /WGS84|RD \(EPSG|Gegevens voor systemen|Registratie-id/);
  assert.match(json, /De kaart kon nu niet worden geladen/);
  // Geen lege handtekeningvakken; de in de app gezette handtekening (veld 'Handtekening') wel.
  assert.doesNotMatch(json, /Naam en datum|"Opdrachtgever"/);
  assert.match(json, /Getekend door J/);
});

test('kaartjes: PDOK-verzoeken rond het object en de bevindingen, vormen en genummerde bevinding op de kaart', () => {
  const metPlek = { ...g, registraties: g.registraties.map((r) => (r.id === 'i1' ? { ...r, gebreken: [{ ...r.gebreken[0], locatie: { lat: 52.0002, lng: 5.0003 } }] } : r)) };
  const verzoeken = TR.kaartVerzoeken(metPlek);
  assert.deepEqual(verzoeken.map((v) => v.id), ['detail', 'overzicht']);
  assert.match(verzoeken[0].url, /^https:\/\/service\.pdok\.nl\/hwh\/luchtfotorgb\/wms.*CRS=EPSG:28992&BBOX=[\d.]+,[\d.]+,[\d.]+,[\d.]+&WIDTH=640&HEIGHT=400&FORMAT=image\/jpeg$/);
  // Overzicht: grijze BRT-tegels die samen precies het beeld van 640 × 400 pixels bedekken.
  const ov = verzoeken[1];
  assert.ok(ov.tegels.length >= 4 && ov.tegels.length <= 12);
  assert.ok(ov.tegels.every((t) => /achtergrondkaart\/wmts\/v2_0\/grijs\/EPSG:28992\/\d\d\/\d+\/\d+\.png$/.test(t.url)));
  assert.ok(ov.tegels.every((t) => t.x > -256 && t.x < 640 && t.y > -256 && t.y < 400));
  assert.ok(ov.tegels.some((t) => t.x <= 0 && t.y <= 0) && ov.tegels.some((t) => t.x + 256 >= 640 && t.y + 256 >= 400));
  const gebied = TR.kaartGebied(metPlek);
  assert.ok(gebied.detail[2] - gebied.detail[0] >= 30 && gebied.overzicht[2] - gebied.overzicht[0] >= 1500);
  // Op het pixelraster van het tegelniveau: 640 pixels × resolutie = breedte.
  const res = 3440.64 / 2 ** gebied.tegels.z;
  assert.ok(Math.abs((gebied.overzicht[2] - gebied.overzicht[0]) - 640 * res) < 0.01);
  // Precies 8:5, anders geeft de WMS van PDOK een wit beeld.
  for (const m of [5, 37.3, 100, 1234.5]) {
    const k = TR.kaartGebied({ ...g, object: { id: 'o', geometrie: { type: 'LineString', coordinates: [[5.1234, 52.1], [5.1234 + m / 68600, 52.1003]] } }, registraties: [] }).detail;
    assert.ok(Math.abs((k[2] - k[0]) / (k[3] - k[1]) - 1.6) < 1e-6, `${m}: ${k}`);
  }
  assert.equal(TR.kaartGebied({ ...g, object: { id: 'o1' }, registraties: [] }), null);
  const kaarten = new Map([['detail', 'data:image/jpeg;base64,D'], ['overzicht', 'data:image/jpeg;base64,O']]);
  const def = TR.taakDocument(metPlek, new Map(), { kaarten });
  const json = JSON.stringify(def.content);
  assert.equal(def.images['kaart-detail'], 'data:image/jpeg;base64,D');
  assert.match(json, /"image":"kaart-detail"/);
  assert.match(json, /"image":"kaart-overzicht"/);
  assert.match(json, /"type":"ellipse"/);
  assert.doesNotMatch(json, /"type":"rect"/); // geen kader om het gebied van de luchtfoto
  assert.match(json, /"relativePosition"/);
  assert.match(json, /Luchtfoto · ca\. \d+ m breed/);
  assert.match(json, /punt 1 op de kaart/);
  assert.doesNotMatch(json, /52\.000200|5\.000300|De kaart kon nu niet/);
});

test('taakDocument: ontbrekende foto\'s en overgeslagen taak', () => {
  const ov = { ...g, taak: { ...g.taak, status: 'overgeslagen', status_tekst: 'Overgeslagen', registratie_ids: [] }, registraties: [],
    overgeslagen: { reden: 'Niet bereikbaar', juisteActiviteit: 'Baggeren' } };
  const def = TR.taakDocument(ov, new Map());
  const json = JSON.stringify(def.content);
  assert.match(json, /Niet bereikbaar/);
  assert.match(json, /Baggeren/);
  assert.match(json, /geen registraties/);
});

test('kaartjes: de luchtfoto zoomt mee met de afmeting van de geometrie', () => {
  const breedte = (geometrie, registraties = []) => { const k = TR.kaartGebied({ ...g, object: { id: 'o', geometrie }, registraties }).detail; return k[2] - k[0]; };
  const vlak = (m) => ({ type: 'Polygon', coordinates: [[[5, 52], [5 + m / 68600, 52], [5 + m / 68600, 52 + m / 111200], [5, 52 + m / 111200], [5, 52]]] });
  assert.equal(Math.round(breedte({ type: 'Point', coordinates: [5, 52] })), TR.KAART_MIN.punt);
  assert.equal(Math.round(breedte(vlak(5))), TR.KAART_MIN.vorm); // klein vlak: ondergrens
  const middel = breedte(vlak(100)); // hoogte bepaalt: 100 m × 1,5 × 1,6
  assert.ok(middel > 230 && middel < 250, String(middel));
  const lijn = breedte({ type: 'LineString', coordinates: [[5, 52], [5 + 2000 / 68600, 52]] });
  assert.ok(lijn > 2900 && lijn < 3100, String(lijn)); // 2 km lijn × 1,5
  assert.ok(breedte(vlak(5), [{ id: 'i', gebreken: [{ locatie: { lat: 52, lng: 5 + 60 / 68600 } }] }]) > 85); // bevinding verderop telt mee
});

test('foto-onderschrift: datum en tijd (Nederlandse tijd) en een locatielink onder elke foto, ook bij bevindingen', () => {
  assert.deepEqual(TR.fotoOnderschrift({ op: '2026-11-27T20:35:01Z', lat: 52.1, lng: 4.4, bronTijd: 'foto' }, '#123456'),
    ['27-11-2026 21:35', '  ·  ', { text: 'Locatie', link: 'https://www.google.com/maps/search/?api=1&query=52.100000,4.400000', color: '#123456', decoration: 'underline' }]);
  assert.equal(TR.fotoOnderschrift({ op: '2026-07-01T10:00:00Z', bronTijd: 'upload' })[0], '01-07-2026 12:00 (upload)');
  assert.equal(TR.fotoOnderschrift({ op: '2026-07-01T10:00:00Z' })[2], 'geen locatie');
  assert.equal(TR.fotoOnderschrift(undefined), 'Datum en locatie niet vastgelegd');
  // Ook als het project onderschriften uit heeft, en onder de foto's van een bevinding.
  const metInfo = { ...g, project: { ...g.project, rapporten: { soorten: { inspectie: { blokken: [{ id: 'fotos', aan: true, opties: { onderschrift: false } }, { id: 'details', aan: true }] } } } },
    registraties: g.registraties.map((r) => ({ ...r, fotoInfo: { a: { op: '2026-05-07T08:00:00Z', lat: 52, lng: 5 }, c: { op: '2026-05-07T08:05:00Z', lat: 52, lng: 5 } } })) };
  const json = JSON.stringify(TR.taakDocument(metInfo, new Map(['a', 'c'].map((id) => [id, `data:image/jpeg;base64,${id}`]))).content);
  assert.match(json, /07-05-2026 10:00/);
  assert.match(json, /07-05-2026 10:05/); // foto c hoort bij de bevinding
});

test('taakBestandsnaam', () => {
  assert.equal(TR.taakBestandsnaam(g), 'Taak_PZ_WP-1_R1_KW-1_2026-05-05.pdf');
});

test('supabase/functions/taak-pdf/index.ts is bij (anders: node scripts/bouw-taak-pdf.mjs)', () => {
  assert.equal(fs.readFileSync(DOEL, 'utf8'), bouw());
});

test('taakDocument: melding als foto\'s zijn weggelaten', () => {
  const json = JSON.stringify(TR.taakDocument(g, new Map(), { weggelaten: 3 }).content);
  assert.match(json, /3 foto\('s\) zijn niet in dit rapport opgenomen/);
});

test('bevinding zonder urgentie, maatregel of plaats: geen lege tabel (pdfmake loopt daarop vast)', () => {
  const schouw = { ...g, registraties: [{ id: 'i2', bron: 'inspectie', status: 'afgerond', type: { methodiek: 'checklist' }, gebreken: [{ bouwdeel: 'Hekwerk' }] }] };
  const leeg = [];
  const zoek = (n) => { if (n && typeof n === 'object') { if (n.table && !n.table.body?.length) leeg.push(n); Object.values(n).forEach(zoek); } };
  zoek(TR.taakDocument(schouw, new Map()).content);
  assert.equal(leeg.length, 0);
});
