/**
 * Omgevingslagen van PDOK: Natura 2000, Natuurnetwerk Nederland, wetlands, grondwaterbeschermingsgebieden, gemeentegrenzen
 * en de hoogtekaart (AHN). Op de kaart als doorzichtige kaartbeelden (WMS); per punt op te vragen in welk gebied een object
 * ligt (WMS GetFeatureInfo: alleen de kenmerken, geen grote vlakken downloaden).
 */
export const PDOK_URL = 'https://service.pdok.nl';

const naamUit = (p) => p?.siteNameSpelling || p?.naamN2K || p?.naam || p?.name || p?.text || p?.gebiedsnaam || '';

export const BESCHERMING_N2K = { HR: 'Habitatrichtlijn', VR: 'Vogelrichtlijn', 'VR+HR': 'Vogel- en Habitatrichtlijn', 'HR+VR': 'Vogel- en Habitatrichtlijn' };

export const OMGEVINGSLAGEN = {
  natura2000: {
    naam: 'Natura 2000', kort: 'Natura 2000', paneel: 'Natura 2000', bron: 'RVO', pad: 'rvo/natura2000/wms/v1_0', laag: 'natura2000', controle: true,
    uitleg: 'Europees beschermde natuurgebieden (Vogel- en Habitatrichtlijn). Werk hier kan een vergunning of ecologische toets nodig hebben.',
    info: (p) => ({ naam: p.naamN2K || naamUit(p), extra: [BESCHERMING_N2K[p.beschermin] ?? p.beschermin, p.nr ? `gebied ${p.nr}` : ''].filter(Boolean).join(' · ') }),
  },
  nnn: {
    naam: 'Natuurnetwerk Nederland (NNN)', kort: 'NNN', paneel: 'Natuurnetwerk (NNN)', bron: 'Provincies', pad: 'provincies/natuurnetwerk-nederland/wms/v1_0', laag: 'PS.ProtectedSite', controle: true,
    uitleg: 'Het provinciale natuurnetwerk (voorheen EHS). Provinciale regels in de omgevingsverordening.',
    info: (p) => ({ naam: naamUit(p) || 'Natuurnetwerk', extra: '' }),
  },
  wetlands: {
    naam: 'Wetlands (Ramsar)', kort: 'Wetlands', paneel: 'Wetlands (Ramsar)', bron: 'RVO', pad: 'rvo/wetlands/wms/v1_0', laag: 'wetlands', controle: true,
    uitleg: 'Internationaal beschermde watergebieden (Ramsar-verdrag).',
    info: (p) => ({ naam: naamUit(p), extra: '' }),
  },
  grondwater: {
    naam: 'Grondwaterbeschermingsgebieden', kort: 'Grondwater', paneel: 'Grondwaterbescherming', bron: 'Provincies', pad: 'provincies/grondwaterbeschermingsgebieden/wms/v1_0', laag: 'AM.DrinkingWaterProtectionArea', controle: true,
    uitleg: 'Gebieden rond drinkwaterwinningen. Graven, boren en bestrijdingsmiddelen zijn hier aan regels gebonden.',
    info: (p) => ({ naam: naamUit(p) || 'Grondwaterbeschermingsgebied', extra: '' }),
  },
  gemeenten: {
    naam: 'Gemeentegrenzen', kort: 'Gemeenten', paneel: 'Gemeentegrenzen', bron: 'Kadaster', pad: 'kadaster/bestuurlijkegebieden/wms/v1_0', laag: 'Gemeentegebied', controle: true, dekking: true,
    uitleg: 'Grenzen van gemeenten (bevoegd gezag, vergunningen).',
    info: (p) => ({ naam: p.naam || naamUit(p), extra: p.ligtInProvincieNaam ? `provincie ${p.ligtInProvincieNaam}` : '' }),
  },
  ahn: {
    naam: 'Hoogtekaart maaiveld (AHN)', kort: 'Hoogte', paneel: 'Hoogtekaart (AHN)', bron: 'Rijkswaterstaat / AHN', pad: 'rws/ahn/wms/v1_0', laag: 'dtm_05m', controle: true, dekking: true, dekkend: true,
    uitleg: 'Hoogte van het maaiveld (0,5 m raster) ten opzichte van NAP.',
    info: (p) => {
      const v = Number(String(p.value_list ?? p.value ?? '').split(/[ ,;]/)[0]);
      return Number.isFinite(v) && Math.abs(v) < 1000 ? { naam: `${v.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m NAP`, extra: '' } : null;
    },
  },
};

/** Lagen die bij een object worden gecontroleerd, in deze volgorde getoond. */
export const CONTROLE_LAGEN = Object.keys(OMGEVINGSLAGEN).filter((id) => OMGEVINGSLAGEN[id].controle);
/** Beschermde gebieden: voor de waarschuwing in een werkpakket. */
export const NATUUR_LAGEN = ['natura2000', 'nnn', 'wetlands', 'grondwater'];

export const wmsUrl = (id) => `${PDOK_URL}/${OMGEVINGSLAGEN[id].pad}`;

/** GetFeatureInfo-adres voor één punt (WMS 1.3.0, EPSG:4326: as-volgorde lat,lng). */
export function infoUrl(id, lat, lng) {
  const l = OMGEVINGSLAGEN[id];
  const d = 0.0002; // ±20 m; het punt ligt precies in het midden van het beeld
  const bbox = [lat - d, lng - d, lat + d, lng + d].map((x) => x.toFixed(7)).join(',');
  return `${wmsUrl(id)}?service=WMS&version=1.3.0&request=GetFeatureInfo&layers=${encodeURIComponent(l.laag)}&query_layers=${encodeURIComponent(l.laag)}`
    + `&styles=&crs=EPSG:4326&bbox=${bbox}&width=101&height=101&i=50&j=50&info_format=application/json&feature_count=${id === 'ahn' ? 1 : 5}`;
}

/** Antwoord van GetFeatureInfo → lijst met { naam, extra } (zonder dubbele namen). */
export function leesInfo(id, json) {
  const uit = [];
  for (const f of json?.features ?? []) {
    const r = OMGEVINGSLAGEN[id].info(f.properties ?? {});
    if (r?.naam && !uit.some((x) => x.naam === r.naam)) uit.push(r);
  }
  return uit;
}

const cache = new Map();
const sleutel = (id, lat, lng) => `${id}:${Number(lat).toFixed(4)}:${Number(lng).toFixed(4)}`; // ±10 m

/**
 * In welke gebieden ligt dit punt? Geeft { laagId: [{naam, extra}] | null } — null = niet op te vragen (offline, fout).
 * Uitkomsten worden onthouden (per ~10 m), zodat een werkpakket met veel objecten op dezelfde plek snel is.
 */
export async function gebiedenOpPunt(lat, lng, ids = CONTROLE_LAGEN, { fetchFn = globalThis.fetch, signal } = {}) {
  const leeg = lat === '' || lat == null || lng === '' || lng == null;
  lat = Number(lat); lng = Number(lng);
  const uit = {};
  if (leeg || !Number.isFinite(lat) || !Number.isFinite(lng)) return Object.fromEntries(ids.map((id) => [id, null]));
  await Promise.all(ids.map(async (id) => {
    const k = sleutel(id, lat, lng);
    if (cache.has(k)) { uit[id] = cache.get(k); return; }
    try {
      const r = await fetchFn(infoUrl(id, lat, lng), { signal });
      if (!r.ok) throw new Error(String(r.status));
      uit[id] = leesInfo(id, await r.json());
      if (cache.size > 5000) cache.clear();
      cache.set(k, uit[id]);
    } catch { uit[id] = null; }
  }));
  return uit;
}

/**
 * Veel objecten controleren (werkpakket): per object de beschermde gebieden, met een paar verzoeken tegelijk.
 * punten: [{ id, lat, lng }]; voortgang(n, totaal) wordt tussendoor aangeroepen.
 * Geeft Map objectId → { laagId: [...] | null }.
 */
export async function controleerObjecten(punten, ids = NATUUR_LAGEN, { tegelijk = 6, voortgang, signal, fetchFn } = {}) {
  const uit = new Map();
  let i = 0, klaar = 0;
  const werker = async () => {
    while (i < punten.length && !signal?.aborted) {
      const p = punten[i++];
      uit.set(p.id, await gebiedenOpPunt(p.lat, p.lng, ids, { signal, fetchFn }));
      voortgang?.(++klaar, punten.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(tegelijk, punten.length) }, werker));
  return uit;
}

/** Samenvatting voor een werkpakket: per laag de gebieden met hun objecten, hoeveel objecten helemaal niet te controleren waren
 *  en welke lagen (deels) niet op te vragen waren. */
export function samenvatPerGebied(uitkomsten, ids = NATUUR_LAGEN) {
  const perLaag = Object.fromEntries(ids.map((id) => [id, new Map()]));
  let onbekend = 0;
  const mislukt = new Set();
  for (const [oid, r] of uitkomsten) {
    if (ids.every((id) => r[id] == null)) onbekend++;
    for (const id of ids) if (r[id] == null) mislukt.add(id);
    for (const id of ids) for (const g of r[id] ?? []) {
      const m = perLaag[id];
      if (!m.has(g.naam)) m.set(g.naam, { ...g, objecten: [] });
      m.get(g.naam).objecten.push(oid);
    }
  }
  return { perLaag: Object.fromEntries(Object.entries(perLaag).map(([id, m]) => [id, [...m.values()].sort((a, b) => b.objecten.length - a.objecten.length)])), onbekend, mislukt: ids.filter((id) => mislukt.has(id)) };
}

export function _wisCache() { cache.clear(); }
