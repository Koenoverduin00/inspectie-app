// Lokale opslag in IndexedDB: werkt offline in het veld.
// Wijzigingen aan objecten, inspecties en foto's worden in een wachtrij gezet
// zodat ze naar de server kunnen worden gesynchroniseerd zodra er verbinding is.
const DB_NAAM = 'inspectie-app';
const DB_VERSIE = 12; // 8: index op projectId, zodat een pagina alleen het eigen project leest; 9: werkpunten (koppelschema); 10: blokken; 11: decomposities apart; 12: areaalverschillen
export const STORES = ['projecten', 'lagen', 'objecten', 'inspecties', 'werkzaamheden', 'taken', 'werkpakketten', 'overgeslagen', 'vrijgaven', 'meldingen', 'werkpunten', 'areaalverschillen', 'fotos'];
const WACHTRIJ = 'wachtrij';
// Leeskopie in blokken (zie leesProject): alleen voor stores waar een project heel veel records kan hebben.
const BLOKKEN = 'blokken';
const BLOK_STORES = new Set(['objecten']);
const BLOK_GROOTTE = 500;
const BLOK_VANAF = 1000; // kleinere projecten lezen even snel per record
// Decompositie van een project: apart van het projectrecord (zie hieronder bij 'Decomposities apart').
const DECOMP = 'decomposities';
/** Stores met een projectId (alles behalve de projecten zelf). */
const PROJECT_STORES = STORES.filter((s) => s !== 'projecten');

let dbPromise;
const luisteraars = new Set();

/** Wordt aangeroepen na elke lokale wijziging die gesynchroniseerd moet worden. */
export function bijWijziging(fn) {
  luisteraars.add(fn);
}

function meld() {
  luisteraars.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
}

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAAM, DB_VERSIE);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const naam of [...STORES, WACHTRIJ, BLOKKEN, DECOMP]) {
          if (!db.objectStoreNames.contains(naam)) db.createObjectStore(naam, { keyPath: 'id' });
        }
        // Van versie 10 of ouder: de decompositie uit de projectrecords halen en apart bewaren (eenmalig).
        if (req.transaction.objectStore('projecten')) {
          const c = req.transaction.objectStore('projecten').openCursor();
          c.onsuccess = () => {
            const cur = c.result;
            if (!cur) return;
            const { decompositie, ...rest } = cur.value;
            if (decompositie != null) {
              const hash = vingerafdruk(JSON.stringify(decompositie));
              req.transaction.objectStore(DECOMP).put({ id: rest.id, decompositie, hash });
              cur.update({ ...rest, _decompHash: hash });
            }
            cur.continue();
          };
        }
        // Index op project: alleen de gegevens van het project waarin je werkt lezen, niet alles van alle projecten.
        for (const naam of PROJECT_STORES) {
          const s = req.transaction.objectStore(naam);
          if (!s.indexNames.contains('projectId')) s.createIndex('projectId', 'projectId', { unique: false });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        // Een nieuwere versie van de app (ander tabblad) wil de opslag bijwerken: niet tegenhouden.
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      req.onblocked = () => {
        console.warn('Opslag wacht: sluit andere tabbladen van de app.');
        try { window.dispatchEvent(new CustomEvent('opslag-geblokkeerd')); } catch { /* geen venster */ }
      };
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

// Voert fn uit binnen één transactie over de opgegeven stores.
async function tx(stores, modus, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, modus);
    const resultaat = fn(t);
    t.oncomplete = () => resolve(resultaat?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

function zetInWachtrij(t, store, id, actie, projectId = null) {
  t.objectStore(WACHTRIJ).put({
    id: `${store}:${id}`, store, recordId: id, actie, projectId, tijd: new Date().toISOString(),
  });
}

const projectVan = (store, item) => (store === 'projecten' ? item?.id : item?.projectId) ?? null;

/** Korte, stabiele vingerafdruk van een tekst (2× FNV-1a, 64 bit). */
export function vingerafdruk(tekst) {
  let a = 2166136261;
  let b = 0x9747b28c;
  for (let i = 0; i < tekst.length; i += 1) {
    const c = tekst.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b ^ c, 0x5bd1e995);
    b ^= b >>> 15;
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${tekst.length.toString(36)}`;
}

// ---------------------------------------------------------------------------
// Decomposities apart. Een ingelezen decompositie kan tientallen MB zijn (bij één project ~33 MB). In het projectrecord
// werd die bij elke projectwijziging (een instelling, een urgentie, de synchronisatie) opnieuw weggeschreven, en
// moest de synchronisatie hem steeds helemaal omzetten om te zien of hij was veranderd. Nu staat hij in de store
// 'decomposities' (per project: { id, decompositie, hash }) en het projectrecord heeft alleen de vingerafdruk
// (_decompHash, alleen lokaal). Voor de rest van de app verandert niets: bij het lezen hangt project.decompositie er
// gewoon aan. Bij opslaan wordt hij alleen geschreven als het een ander object is dan het bewaarde; de vingerafdruk
// wordt dan één keer berekend. Bij opnieuw lezen (na elke projectwijziging) wordt het object dat al in het geheugen
// staat hergebruikt als de vingerafdruk gelijk is: de MB's worden dan niet opnieuw ingelezen.
// ---------------------------------------------------------------------------
const decompBekend = new Map(); // projectId → { decompositie, hash } zoals nu opgeslagen
const metDecomp = (store, stores) => (store === 'projecten' ? [...stores, DECOMP] : stores);
/**
 * Binnen een schrijftransactie (die DECOMP omvat): het record zoals het in 'projecten' komt (zonder decompositie).
 * Geeft ook de nieuwe bekende stand terug, die pas na een geslaagde transactie geldt.
 */
function splitsProject(t, store, item, nieuw) {
  if (store !== 'projecten' || !item) return item;
  const { decompositie, _decompositieHash, _decompHash, ...rest } = item;
  const bekend = decompBekend.get(item.id);
  if (decompositie == null) {
    if (bekend !== null) t.objectStore(DECOMP).delete(item.id);
    nieuw.set(item.id, null);
    return rest;
  }
  if (bekend?.decompositie === decompositie) return { ...rest, _decompHash: bekend.hash };
  const hash = _decompositieHash || vingerafdruk(JSON.stringify(decompositie));
  t.objectStore(DECOMP).put({ id: item.id, decompositie, hash });
  nieuw.set(item.id, { decompositie, hash });
  return { ...rest, _decompHash: hash };
}
const neemOver = (nieuw) => nieuw.forEach((v, id) => decompBekend.set(id, v));

/**
 * Vingerafdruk van de decompositie van een project, zonder hem om te zetten als het de bewaarde is.
 * (Voor de synchronisatie: is hij veranderd ten opzichte van het bestand op de server?)
 */
export async function decompositieHash(pid, decompositie) {
  if (decompositie == null) return null;
  await heleStore('projecten');
  const b = decompBekend.get(pid);
  return b?.decompositie === decompositie ? b.hash : vingerafdruk(JSON.stringify(decompositie));
}


// ---------------------------------------------------------------------------
// Geheugencache voor inProject: een project kan tienduizenden objecten hebben (tientallen MB). Die bij elke
// paginawissel opnieuw uit IndexedDB lezen kost per keer bijna een seconde. Elke wijziging (lokaal, door de
// synchronisatie of in een ander tabblad) gooit de cache van die store weg.
// ---------------------------------------------------------------------------
const cache = new Map(); // 'store\u0000projectId' → { versie, belofte }
const versies = new Map();
let cacheProject = null;
const kanaal = typeof BroadcastChannel === 'function' ? new BroadcastChannel('inspectie-app-db') : null;
function vergeet(store, { lokaal = false } = {}) {
  versies.set(store, (versies.get(store) ?? 0) + 1);
  for (const k of [...cache.keys()]) if (k.startsWith(`${store}\u0000`)) cache.delete(k);
  heelCache.delete(store);
  if (!lokaal) { try { kanaal?.postMessage({ store }); } catch { /* kanaal dicht */ } }
}
if (kanaal) kanaal.onmessage = (e) => { if (e.data?.store) vergeet(e.data.store, { lokaal: true }); };
try { kanaal?.unref?.(); } catch { /* alleen in Node */ }
// Projecten: weinig records, maar één project kan een decompositie van tientallen MB bevatten. Elke pagina vraagt het
// actieve project op; dat telkens uit IndexedDB lezen kostte per paginawissel ~0,5 s. Daarom de hele store in het
// geheugen (zelfde ongeldig maken als hierboven); elke aanroep krijgt eigen ondiepe kopieën.
const HEEL = new Set(['projecten']);
const heelCache = new Map(); // store → { versie, belofte }
function heleStore(store) {
  const versie = versies.get(store) ?? 0;
  let item = heelCache.get(store);
  if (!item || item.versie !== versie) {
    item = { versie, belofte: store === 'projecten' ? leesProjecten() : tx(store, 'readonly', (t) => t.objectStore(store).getAll()) };
    heelCache.set(store, item);
    item.belofte.then(() => {
      if ((versies.get(store) ?? 0) !== versie && heelCache.get(store) === item) heelCache.delete(store);
    }, () => { if (heelCache.get(store) === item) heelCache.delete(store); });
  }
  return item.belofte;
}
/** Projecten met hun decompositie erbij (uit de aparte store; een oud record met de decompositie erin kan ook). */
async function leesProjecten() {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(['projecten', DECOMP], 'readonly');
    const uit = [];
    const p = t.objectStore('projecten').getAll();
    p.onsuccess = () => {
      for (const pr of p.result) {
        if (pr.decompositie != null) { decompBekend.set(pr.id, undefined); uit.push(pr); continue; } // oud record
        if (!pr._decompHash) { decompBekend.set(pr.id, null); uit.push(pr); continue; }
        const b = decompBekend.get(pr.id);
        if (b && b.hash === pr._decompHash) { uit.push({ ...pr, decompositie: b.decompositie }); continue; }
        const plek = uit.push(pr) - 1;
        const g = t.objectStore(DECOMP).get(pr.id);
        g.onsuccess = () => {
          const r = g.result;
          decompBekend.set(pr.id, r ? { decompositie: r.decompositie, hash: r.hash } : null);
          if (r) uit[plek] = { ...pr, decompositie: r.decompositie };
        };
      }
    };
    t.oncomplete = () => resolve(uit);
    t.onerror = () => reject(t.error);
  });
}
export const alle = (store) => (HEEL.has(store)
  ? heleStore(store).then((l) => l.map((r) => ({ ...r })))
  : tx(store, 'readonly', (t) => t.objectStore(store).getAll()));

/** Cache helemaal leeg (bijv. na inloggen als iemand anders of bij geheugengebrek). */
export function vergeetAlles() { for (const s of STORES) vergeet(s); }

// ---------------------------------------------------------------------------
// Leeskopie in blokken. IndexedDB rekent per record: 12.000 objecten los lezen kost bij het opstarten ongeveer een
// seconde, dezelfde objecten in 25 blokken van 500 maar een zesde daarvan. De gewone store blijft de bron (wachtrij,
// synchronisatie, wijzigingen per object); de blokken zijn een kopie die alleen geldt zolang de store niet is
// gewijzigd. Elke schrijfactie op zo'n store zet in dezelfde transactie een nieuwe 'generatie' (ook in andere
// tabbladen dus meteen ongeldig); een kopie met een oudere generatie wordt niet gebruikt.
// ---------------------------------------------------------------------------
const genSleutel = (store) => `gen\u0000${store}`;
const metaSleutel = (store, pid) => `meta\u0000${store}\u0000${pid}`;
const blokSleutel = (store, pid, n) => `blok\u0000${store}\u0000${pid}\u0000${String(n).padStart(5, '0')}`;
const nieuweGeneratie = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
/** Binnen een schrijftransactie (die BLOKKEN omvat): alle leeskopieën van deze store ongeldig maken. */
function blokkenOngeldig(t, store) {
  if (BLOK_STORES.has(store)) t.objectStore(BLOKKEN).put({ id: genSleutel(store), gen: nieuweGeneratie() });
}
const metBlokken = (store, stores) => (BLOK_STORES.has(store) ? [...stores, BLOKKEN] : stores);

function leesProject(store, pid) {
  return open().then((db) => new Promise((resolve, reject) => {
    const blok = BLOK_STORES.has(store) && db.objectStoreNames.contains(BLOKKEN);
    const t = db.transaction(blok ? [store, BLOKKEN] : [store], 'readonly');
    const s = t.objectStore(store);
    if (!blok) {
      const req = s.indexNames.contains('projectId') ? s.index('projectId').getAll(pid) : s.getAll();
      t.oncomplete = () => resolve(s.indexNames.contains('projectId') ? req.result : req.result.filter((r) => r.projectId === pid));
      t.onerror = () => reject(t.error);
      return;
    }
    // Eerst kijken of er een geldige kopie is; anders binnen dezelfde transactie gewoon per record lezen.
    const b = t.objectStore(BLOKKEN);
    const gen = b.get(genSleutel(store));
    const meta = b.get(metaSleutel(store, pid));
    const telling = s.index('projectId').count(pid);
    let uitKopie = null;
    let los = null;
    telling.onsuccess = () => {
      const m = meta.result;
      const g = gen.result?.gen ?? '';
      if (m && m.gen === g && m.aantal === telling.result) {
        const req = b.getAll(IDBKeyRange.bound(blokSleutel(store, pid, 0), blokSleutel(store, pid, 99999)));
        req.onsuccess = () => {
          const lijst = req.result.flatMap((r) => r.items);
          if (lijst.length === telling.result) uitKopie = lijst;
          else los = s.index('projectId').getAll(pid);
        };
      } else {
        los = s.index('projectId').getAll(pid);
        los.generatie = g;
      }
    };
    t.oncomplete = () => {
      if (uitKopie) { resolve(uitKopie); return; }
      const lijst = los.result;
      if (lijst.length >= BLOK_VANAF && los.generatie !== undefined) maakKopie(store, pid, lijst, los.generatie);
      resolve(lijst);
    };
    t.onerror = () => reject(t.error);
  }));
}

/** De kopie in blokken schrijven, als de app even niets te doen heeft; alleen als er intussen niets is gewijzigd. */
const bezigMetKopie = new Set();
function maakKopie(store, pid, lijst, gen) {
  const sleutel = `${store}\u0000${pid}`;
  if (bezigMetKopie.has(sleutel)) return;
  bezigMetKopie.add(sleutel);
  const later = typeof requestIdleCallback === 'function' ? (fn) => requestIdleCallback(fn, { timeout: 5000 }) : (fn) => setTimeout(fn, 2000);
  later(async () => {
    try {
      const db = await open();
      await new Promise((resolve, reject) => {
        const t = db.transaction(BLOKKEN, 'readwrite');
        const b = t.objectStore(BLOKKEN);
        const nu = b.get(genSleutel(store));
        nu.onsuccess = () => {
          if ((nu.result?.gen ?? '') !== gen) return; // intussen gewijzigd: geen kopie
          b.delete(IDBKeyRange.bound(blokSleutel(store, pid, 0), blokSleutel(store, pid, 99999)));
          for (let i = 0, n = 0; i < lijst.length; i += BLOK_GROOTTE, n++) b.put({ id: blokSleutel(store, pid, n), items: lijst.slice(i, i + BLOK_GROOTTE) });
          b.put({ id: metaSleutel(store, pid), gen, aantal: lijst.length });
        };
        t.oncomplete = resolve;
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      });
    } catch (e) {
      console.warn('Leeskopie niet bewaard', e); // niet erg: dan de volgende keer weer per record lezen
    } finally {
      bezigMetKopie.delete(sleutel);
    }
  });
}

/**
 * Alleen de records van één project (via de index; zonder index: alles lezen en filteren). Uit de geheugencache als
 * er sinds de vorige keer niets is gewijzigd. Elke aanroep krijgt een eigen lijst met eigen (ondiepe) kopieën, zodat
 * sorteren of een veld aanpassen de cache niet raakt.
 */
export async function inProject(store, pid) {
  if (!pid) return [];
  // Alleen het project waarin je werkt in het geheugen houden.
  if (cacheProject !== pid) { cache.clear(); cacheProject = pid; }
  const sleutel = `${store}\u0000${pid}`;
  const versie = versies.get(store) ?? 0;
  let item = cache.get(sleutel);
  if (!item || item.versie !== versie) {
    item = { versie, belofte: leesProject(store, pid) };
    cache.set(sleutel, item);
    item.belofte.then((lijst) => {
      // Tijdens het lezen gewijzigd: niet bewaren, de volgende keer opnieuw lezen.
      if ((versies.get(store) ?? 0) !== versie && cache.get(sleutel) === item) cache.delete(sleutel);
      return lijst;
    }, () => { if (cache.get(sleutel) === item) cache.delete(sleutel); });
  }
  const lijst = await item.belofte;
  return lijst.map((r) => ({ ...r }));
}

/** Aantal records van één project, zonder ze te lezen. */
export async function aantalInProject(store, pid) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readonly');
    const s = t.objectStore(store);
    const req = s.indexNames.contains('projectId') ? s.index('projectId').count(pid) : null;
    const alles = req ? null : s.getAll();
    t.oncomplete = () => resolve(req ? req.result : alles.result.filter((r) => r.projectId === pid).length);
    t.onerror = () => reject(t.error);
  });
}

/** Aantal records, zonder ze te lezen. */
export const aantal = (store) => tx(store, 'readonly', (t) => t.objectStore(store).count());

/** Zijn er records zonder project? Snel: vergelijkt het totaal met het aantal in de projectindex. */
export async function heeftZonderProject(store) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readonly');
    const s = t.objectStore(store);
    if (!s.indexNames.contains('projectId')) { resolve(true); return; }
    const totaal = s.count();
    const met = s.index('projectId').count();
    t.oncomplete = () => resolve(totaal.result !== met.result);
    t.onerror = () => reject(t.error);
  });
}
export const haal = (store, id) => (HEEL.has(store)
  ? heleStore(store).then((l) => { const r = l.find((x) => x.id === id); return r ? { ...r } : undefined; })
  : tx(store, 'readonly', (t) => t.objectStore(store).get(id)));

export async function bewaar(store, item) {
  await bewaarVeel(store, [item]);
}

// Bewerkingen vlak vóór het opslaan (bijv. de datum en locatie van foto's in de registratie zetten).
const voorOpslaanFns = [];
export function voorOpslaan(fn) { voorOpslaanFns.push(fn); }

export async function bewaarVeel(store, itemsIn) {
  if (!itemsIn.length) return;
  const items = voorOpslaanFns.length ? itemsIn.map((i) => voorOpslaanFns.reduce((x, fn) => fn(store, x) ?? x, i)) : itemsIn;
  if (store === 'projecten') await heleStore('projecten'); // zodat bekend is welke decompositie al is opgeslagen
  const nieuw = new Map();
  await tx(metDecomp(store, metBlokken(store, [store, WACHTRIJ])), 'readwrite', (t) => {
    blokkenOngeldig(t, store);
    const s = t.objectStore(store);
    for (const item of items) {
      // Conflictcontrole: onthoud op welke serverversie deze wijziging is gebaseerd (_basis = 'gewijzigd' van de versie
      // die je had vóór je eerste wijziging). Bij versturen ziet de synchronisatie zo of iemand anders intussen ook wijzigde.
      const req = s.get(item.id);
      req.onsuccess = () => {
        const oud = req.result;
        const basis = oud ? (oud._basis !== undefined ? oud._basis : (oud.gewijzigd ?? null)) : null;
        s.put(splitsProject(t, store, { ...item, _basis: basis }, nieuw));
        zetInWachtrij(t, store, item.id, 'opslaan', projectVan(store, item));
      };
    }
  });
  neemOver(nieuw);
  vergeet(store);
  meld();
}

export async function verwijder(store, id) {
  await tx(metDecomp(store, metBlokken(store, [store, WACHTRIJ])), 'readwrite', (t) => {
    blokkenOngeldig(t, store);
    const s = t.objectStore(store);
    const req = s.get(id);
    req.onsuccess = () => {
      // Het project onthouden: de server heeft het nodig om de verwijdering toe te staan.
      zetInWachtrij(t, store, id, 'verwijderen', projectVan(store, req.result));
      s.delete(id);
      if (store === 'projecten') t.objectStore(DECOMP).delete(id);
    };
  });
  if (store === 'projecten') decompBekend.set(id, null);
  vergeet(store);
  meld();
}

export async function verwijderVeel(store, ids) {
  if (!ids.length) return;
  await tx(metDecomp(store, metBlokken(store, [store, WACHTRIJ])), 'readwrite', (t) => {
    blokkenOngeldig(t, store);
    const s = t.objectStore(store);
    for (const id of ids) {
      const req = s.get(id);
      req.onsuccess = () => {
        zetInWachtrij(t, store, id, 'verwijderen', projectVan(store, req.result));
        s.delete(id);
        if (store === 'projecten') t.objectStore(DECOMP).delete(id);
      };
    }
  });
  if (store === 'projecten') ids.forEach((id) => decompBekend.set(id, null));
  vergeet(store);
  meld();
}

// ---- Functies voor de synchronisatie: wijzigen lokaal zonder wachtrij ----
export const sync = {
  wachtrij: () => tx(WACHTRIJ, 'readonly', (t) => t.objectStore(WACHTRIJ).getAll()),
  aantalInWachtrij: () => tx(WACHTRIJ, 'readonly', (t) => t.objectStore(WACHTRIJ).count()),
  // Verwijder alleen als de wachtrijregel niet intussen opnieuw is gewijzigd.
  async afgehandeld(regel) {
    await tx(WACHTRIJ, 'readwrite', (t) => {
      const s = t.objectStore(WACHTRIJ);
      const req = s.get(regel.id);
      req.onsuccess = () => {
        if (req.result && req.result.tijd === regel.tijd) s.delete(regel.id);
      };
    });
  },
  async bewaar(store, item) {
    if (store === 'projecten') await heleStore('projecten');
    const nieuw = new Map();
    try {
      await tx(metDecomp(store, metBlokken(store, [store])), 'readwrite', (t) => { blokkenOngeldig(t, store); return t.objectStore(store).put(splitsProject(t, store, item, nieuw)); });
      neemOver(nieuw);
    } finally { vergeet(store); }
  },
  async verwijder(store, id) {
    try {
      await tx(metDecomp(store, metBlokken(store, [store])), 'readwrite', (t) => {
        blokkenOngeldig(t, store);
        if (store === 'projecten') t.objectStore(DECOMP).delete(id);
        return t.objectStore(store).delete(id);
      });
      if (store === 'projecten') decompBekend.set(id, null);
    } finally { vergeet(store); }
  },
  verwijderUitWachtrij: (store, id) => tx(WACHTRIJ, 'readwrite', (t) => t.objectStore(WACHTRIJ).delete(`${store}:${id}`)),
  fotoIds: () => tx('fotos', 'readonly', (t) => t.objectStore('fotos').getAllKeys()),
  heeftWachtend:(store, id) => tx(WACHTRIJ, 'readonly', (t) => t.objectStore(WACHTRIJ).count(`${store}:${id}`)).then((n) => n > 0),
  zetAllesInWachtrij: async () => {
    for (const store of STORES) {
      const items = await alle(store);
      await tx(WACHTRIJ, 'readwrite', (t) => items.forEach((i) => zetInWachtrij(t, store, i.id, 'opslaan', projectVan(store, i))));
    }
    meld();
  },
};

/** Wist alleen de gegevens op dit apparaat (niet op de server). */
export async function wisLokaal() {
  await tx([...STORES, WACHTRIJ, BLOKKEN, DECOMP], 'readwrite', (t) => {
    [...STORES, WACHTRIJ, BLOKKEN, DECOMP].forEach((s) => t.objectStore(s).clear());
  });
  decompBekend.clear();
  vergeetAlles();
}

export async function exporteer() {
  const data = { app: 'inspectie-app', versie: 1, geexporteerd: new Date().toISOString() };
  for (const store of STORES) data[store] = await alle(store);
  return data;
}

export async function importeer(data, { vervangen = false } = {}) {
  if (!data || data.app !== 'inspectie-app') throw new Error('Geen geldig back-upbestand van de inspectie-app.');
  if (vervangen) await wisLokaal();
  for (const store of STORES) {
    if (Array.isArray(data[store])) await bewaarVeel(store, data[store].filter((i) => i && i.id));
  }
}
