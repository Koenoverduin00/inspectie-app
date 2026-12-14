// Storingen- en gebrekenregister: meldingen die kantoor klaarzet én storingen die buiten direct worden opgelost,
// samengevoegd tot zaken met een status. Puur, zonder DOM.
import * as IZ from './inzet.js';

export const URGENTIES = [['direct', 'Direct'], ['24u', 'Binnen 24 uur'], ['week', 'Deze week'], ['normaal', 'Normaal']];
export const URGENTIE_LABEL = Object.fromEntries(URGENTIES);
const URGENTIE_RANG = { direct: 0, '24u': 1, week: 2, normaal: 3, '': 4 };

// ---------------------------------------------------------------------------
// Urgenties per contract: elk project kan zijn eigen lijst hebben (van meest naar minst urgent), met een termijn.
// Zonder eigen lijst gelden de standaardurgenties hierboven.
export const STANDAARD_URGENTIES = URGENTIES.map(([id, label]) => ({ id, label, termijn: '' }));

/** De urgenties van een project (eigen lijst uit het contract, anders de standaard). */
export function urgentiesVan(project) {
  const eigen = (project?.urgenties ?? []).filter((u) => u?.id && String(u.label ?? '').trim());
  return eigen.length ? eigen : STANDAARD_URGENTIES;
}

/** Leesbare naam van een urgentie; ook voor oude waarden die niet (meer) in de lijst staan. */
export function urgentieNaam(id, lijst = STANDAARD_URGENTIES) {
  if (!id) return '';
  return lijst.find((u) => u.id === id)?.label ?? URGENTIE_LABEL[id] ?? String(id);
}

/** Plaats in de lijst: 0 = meest urgent. Onbekend of leeg komt achteraan. */
export function urgentieRang(id, lijst = STANDAARD_URGENTIES) {
  const n = lijst.findIndex((u) => u.id === id);
  if (n >= 0) return n;
  if (id && id in URGENTIE_RANG) return Math.round((URGENTIE_RANG[id] / 3) * (lijst.length - 1)) + 0.5;
  return lijst.length;
}

/** Kleurniveau voor chip en kaart: 1 (meest urgent), 2, 3, of 0 (de minst urgente: geen kleur). */
export function urgentieNiveau(id, lijst = STANDAARD_URGENTIES) {
  if (!id) return 0;
  const r = Math.floor(urgentieRang(id, lijst));
  const laatste = lijst.length - 1;
  if (r >= laatste) return 0;
  if (r === 0) return 1;
  return r === 1 && laatste > 2 ? 2 : 3;
}

/** Een urgentie (bijv. uit het koppelschema of een oude melding) omzetten naar een urgentie uit de lijst van het project. */
export function passendeUrgentie(id, lijst = STANDAARD_URGENTIES) {
  if (!lijst.length) return id || '';
  if (lijst.some((u) => u.id === id)) return id;
  const r = id in URGENTIE_RANG ? URGENTIE_RANG[id] : 3;
  return lijst[Math.min(lijst.length - 1, Math.round((Math.min(r, 3) / 3) * (lijst.length - 1)))].id;
}

const slug = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'urgentie';

/** Een eigen id voor een nieuwe urgentie, uniek binnen de lijst. */
export function nieuweUrgentieId(label, lijst = []) {
  const basis = slug(label);
  const bezet = new Set(lijst.map((u) => u.id));
  let id = basis; let n = 2;
  while (bezet.has(id)) id = `${basis}-${n++}`;
  return id;
}

/**
 * Urgenties uit een tabel (Excel, CSV of geplakte tekst uit het contract): kolom A = naam, kolom B = termijn.
 * Een kopregel wordt overgeslagen. Bestaande urgenties met dezelfde naam houden hun id.
 */
export function urgentiesUitTabel(regels, bestaand = []) {
  const uit = [];
  for (const [n, r] of (regels ?? []).entries()) {
    const label = String(r?.[0] ?? '').trim();
    const termijn = String(r?.[1] ?? '').trim();
    if (!label) continue;
    if (n === 0 && /^(urgentie|prioriteit|naam|klasse|categorie)s?$/i.test(label)) continue;
    if (uit.some((u) => u.label.toLowerCase() === label.toLowerCase())) continue;
    const oud = bestaand.find((u) => String(u.label).toLowerCase() === label.toLowerCase());
    uit.push({ id: oud?.id ?? nieuweUrgentieId(label, [...bestaand, ...uit]), label, termijn });
  }
  return uit;
}

/** Geplakte tekst: een regel per urgentie, naam en termijn gescheiden door tab, puntkomma of " - ". */
export const regelsUitTekst = (tekst) => String(tekst ?? '').split(/\r?\n/).map((r) => r.split(/\t|;|\s[-–]\s/).map((x) => x.trim()));

// Resultaat van een herstelregistratie. Twee smaken herstel: functioneel (het werkt weer, definitief herstel volgt;
// de zaak blijft open) en definitief (de zaak is opgelost). De sleutels 'tijdelijk' en 'opgelost' blijven voor oude data.
export const RESULTAAT = {
  tijdelijk: { label: 'Functioneel hersteld – definitief herstel volgt', kort: 'Functioneel hersteld' },
  opgelost: { label: 'Definitief hersteld', kort: 'Definitief hersteld' },
  niet: { label: 'Niet hersteld – vervolg nodig', kort: 'Niet hersteld' },
};

export const STATUS = {
  open: { label: 'Open', klasse: 'binnenkort' },
  bezig: { label: 'In behandeling', klasse: 'deels' },
  opgelost: { label: 'Definitief hersteld', klasse: 'afgerond' },
  vervallen: { label: 'Vervallen', klasse: '' },
};
const STATUS_RANG = { open: 0, bezig: 1, opgelost: 2, vervallen: 3 };

/** Status als tekst; een zaak in behandeling die functioneel is hersteld heet zo. */
export const statusLabel = (z) => (z?.herstel === 'functioneel' ? 'Functioneel hersteld' : STATUS[z?.status]?.label ?? '');
export const statusKlasse = (z) => (z?.herstel === 'functioneel' ? 'functioneel' : STATUS[z?.status]?.klasse ?? '');

/** Bij welke zaak hoort een storingsregistratie? Een klaargezette melding, een eerdere registratie (vervolg) of zichzelf. */
export const zaakVan = (w) => w?.storing?.zaakId || w?.storing?.meldingId || w?.id;

const moment = (w) => String(w?.storing?.opgelostOp || w?.datum || '');

/**
 * Alle zaken: per melding (kantoor) of per storing die buiten is gemeld en opgelost (veld), met de acties erbij.
 * Status: open (nog niets gedaan), bezig (wel gedaan, niet opgelost), opgelost of vervallen.
 */
export function zaken({ meldingen = [], werk = [], urgenties = STANDAARD_URGENTIES }) {
  const perZaak = new Map();
  for (const w of werk) {
    if (!w?.storing) continue;
    const z = zaakVan(w);
    perZaak.set(z, [...(perZaak.get(z) ?? []), w]);
  }
  // Op tijdstip; binnen dezelfde minuut (het formulier rekent in minuten) op het moment van vastleggen.
  for (const l of perZaak.values()) l.sort((a, b) => moment(a).localeCompare(moment(b)) || String(a.aangemaakt ?? a.gewijzigd ?? '').localeCompare(String(b.aangemaakt ?? b.gewijzigd ?? '')));
  const uit = [];
  for (const m of meldingen) {
    if (!m || m.verwijderd) continue;
    const acties = perZaak.get(m.id) ?? [];
    perZaak.delete(m.id);
    uit.push(maak(m.id, m.bron === 'buiten' ? 'veld' : 'kantoor', m, acties));
  }
  for (const [id, acties] of perZaak) {
    const eerste = acties.find((a) => a.id === id) ?? acties[0];
    uit.push(maak(id, 'veld', {
      objectId: eerste.objectId, type: eerste.storing.type, melding: eerste.storing.melding, gemeldOp: eerste.storing.gemeldOp,
      referentie: '', urgentie: '', toegewezenAan: '', door: eerste.uitvoerder || eerste.beoordeling?.ingediendDoor || '',
      nummer: eerste.storing?.nummer || '', pakketId: eerste.werkpakketId || '',
    }, acties));
  }
  return uit.sort((a, b) => STATUS_RANG[a.status] - STATUS_RANG[b.status]
    || urgentieRang(a.urgentie, urgenties) - urgentieRang(b.urgentie, urgenties)
    || String(b.gemeldOp || b.laatsteOp).localeCompare(String(a.gemeldOp || a.laatsteOp)));
}

function maak(id, bron, m, acties) {
  const laatste = acties[acties.length - 1] ?? null;
  const status = m.vervallen ? 'vervallen' : !laatste ? 'open' : laatste.storing?.resultaat === 'opgelost' ? 'opgelost' : 'bezig';
  const inzet = acties.flatMap((a) => a.storing?.inzet ?? []);
  return {
    id, bron, melding: m.id ? m : null,
    objectId: m.objectId, type: m.type || laatste?.storing?.type || '', omschrijving: m.melding || '',
    referentie: m.referentie || acties.map((a) => a.storing?.referentie).find(Boolean) || '',
    nummer: m.nummer || acties.map((a) => a.storing?.nummer).find(Boolean) || '',
    pakketId: m.pakketId || acties.map((a) => a.werkpakketId).find(Boolean) || '',
    gemeldOp: m.gemeldOp || '', urgentie: m.urgentie || '', toegewezenAan: m.toegewezenAan || '', door: m.door || '',
    locatie: m.locatie ?? null, fotoIds: m.fotoIds ?? [],
    objectIds: [...new Set([m.objectId, ...(m.extraObjectIds ?? [])].filter(Boolean))],
    acties, laatste, laatsteOp: laatste ? moment(laatste) : '', status,
    opgelostOp: status === 'opgelost' ? moment(laatste) : '',
    // Functioneel hersteld: het eerste moment dat het weer werkte (ook als dat meteen definitief was).
    functioneelOp: moment(acties.find((a) => ['tijdelijk', 'opgelost'].includes(a.storing?.resultaat))) || '',
    herstel: status === 'bezig' && laatste?.storing?.resultaat === 'tijdelijk' ? 'functioneel' : status === 'opgelost' ? 'definitief' : '',
    uren: IZ.totalen(inzet),
  };
}

/** Wat een ploeg buiten nog moet doen: open en in behandeling; toegewezen aan mij of aan niemand. */
export function voorBuiten(lijst, email = '') {
  const ik = String(email).toLowerCase();
  return lijst.filter((z) => (z.status === 'open' || z.status === 'bezig') && (!z.toegewezenAan || !ik || z.toegewezenAan.toLowerCase() === ik));
}

/** Telling per status (voor tegels en badges). */
export function telling(lijst) {
  const t = { open: 0, bezig: 0, opgelost: 0, vervallen: 0 };
  for (const z of lijst) t[z.status] += 1;
  return t;
}

// ---------------------------------------------------------------------------
// Registernummer: elke storing en elk gebrek krijgt automatisch een eigen nummer, bijv. OPZ-S26-0042.
//   OPZ   = afkorting van het project (instelbaar; anders de projectcode of de beginletters van de naam)
//   S/G   = soort: S storing, G gebrek, D schade, M melding, C calamiteit, A anders
//   26    = jaar waarin het is gemeld
//   0042  = volgnummer, per project per jaar doorlopend over alle soorten
// Het eigen nummer staat los van de referentie van de opdrachtgever (die kan er altijd naast).
// ---------------------------------------------------------------------------
const LETTER = { storing: 'S', gebrek: 'G', schade: 'D', melding: 'M', calamiteit: 'C', anders: 'A' };
export const soortLetter = (type) => LETTER[String(type ?? '').trim().split(/\s/)[0].toLowerCase()] ?? 'S';

/** Afkorting voor het project: zelf ingesteld, de projectcode, of de beginletters van de naam (zonder getallen). */
export function projectAfkorting(project) {
  const schoon = (x) => String(x ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const eigen = schoon(project?.registerAfkorting) || schoon(project?.code);
  if (eigen) return eigen.slice(0, 8);
  const woorden = String(project?.naam ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[\s\-_/]+/).filter((w) => /^[A-Za-z]/.test(w));
  const letters = woorden.map((w) => w[0].toUpperCase()).join('').slice(0, 4);
  return letters.length >= 2 ? letters : (schoon(project?.naam).slice(0, 3) || 'REG');
}

const PATROON = /^([A-Z0-9]+)-([A-Z])(\d{2})-(\d{4,})$/;
/** Ontleed een nummer, of null. */
export function ontleed(nummer) {
  const m = PATROON.exec(String(nummer ?? ''));
  return m ? { afk: m[1], letter: m[2], jj: m[3], nr: Number(m[4]) } : null;
}

/** Het volgende vrije nummer voor dit project en jaar. */
export function nieuwNummer({ afkorting, type, datum, bestaande = [] }) {
  const jj = String(datum || '').slice(2, 4) || String(new Date().getFullYear()).slice(2);
  let max = 0;
  for (const n of bestaande) {
    const o = ontleed(n);
    if (o && o.afk === afkorting && o.jj === jj && o.nr > max) max = o.nr;
  }
  return `${afkorting}-${soortLetter(type)}${jj}-${String(max + 1).padStart(4, '0')}`;
}

/**
 * Zaken zonder nummer (van vóór deze functie) of met een dubbel nummer (twee toestellen tegelijk offline): nieuwe
 * nummers, op volgorde van melden. De eerst gemelde houdt bij een dubbel zijn nummer.
 * @returns {{ id: string, nummer: string }[]}
 */
export function nummersBijwerken(zaken, afkorting) {
  const op = (z) => String(z.gemeldOp || z.acties?.[0]?.datum || '');
  const gesorteerd = [...zaken].sort((a, b) => op(a).localeCompare(op(b)) || String(a.id).localeCompare(String(b.id)));
  const gezien = new Set();
  const bestaande = zaken.map((z) => z.nummer).filter(Boolean);
  const uit = [];
  for (const z of gesorteerd) {
    if (z.nummer && !gezien.has(z.nummer)) { gezien.add(z.nummer); continue; }
    const nummer = nieuwNummer({ afkorting, type: z.type, datum: op(z) || undefined, bestaande: [...bestaande, ...uit.map((x) => x.nummer)] });
    uit.push({ id: z.id, nummer });
    gezien.add(nummer);
  }
  return uit;
}

// ---------------------------------------------------------------------------
// Kolommen van het register: volgorde per apparaat (onbekende weg, nieuwe achteraan) en verplaatsen.
/** Opgeslagen volgorde opschonen tegen de kolommen die er nu zijn. */
export function kolomVolgorde(opgeslagen, alle) {
  const bekend = (Array.isArray(opgeslagen) ? opgeslagen : []).filter((id, n, l) => alle.includes(id) && l.indexOf(id) === n);
  return [...bekend, ...alle.filter((id) => !bekend.includes(id))];
}

/** Kolom `id` op de plek van `doel` zetten (de rest schuift op). */
export function verplaatsKolom(volgorde, id, doel) {
  if (id === doel || !volgorde.includes(id) || !volgorde.includes(doel)) return [...volgorde];
  // Naar rechts: achter het doel; naar links: ervoor.
  const naar = volgorde.indexOf(doel);
  const uit = volgorde.filter((x) => x !== id);
  uit.splice(naar, 0, id);
  return uit;
}
