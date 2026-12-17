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

/** Waarom niet hersteld? Zo is zichtbaar dat iemand is geweest maar niets kon doen. */
export const REDENEN = [['toegang', 'Geen toegang'], ['materiaal', 'Materiaal of onderdeel nodig'], ['specialist', 'Andere ploeg of specialist nodig'],
  ['nietgevonden', 'Niet aangetroffen'], ['weer', 'Weer of veiligheid'], ['anders', 'Anders']];
export const REDEN_LABEL = Object.fromEntries(REDENEN);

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
    // Vrij voor buiten: kantoor kan een melding (nog) van de telefoons houden; buiten gemelde zaken staan altijd buiten.
    buiten: m.buiten !== false,
    objectIds: [...new Set([m.objectId, ...(m.extraObjectIds ?? [])].filter(Boolean))],
    acties, laatste, laatsteOp: laatste ? moment(laatste) : '', status,
    opgelostOp: status === 'opgelost' ? moment(laatste) : '',
    // Functioneel hersteld: het eerste moment dat het weer werkte (ook als dat meteen definitief was).
    functioneelOp: moment(acties.find((a) => ['tijdelijk', 'opgelost'].includes(a.storing?.resultaat))) || '',
    herstel: status === 'bezig' && laatste?.storing?.resultaat === 'tijdelijk' ? 'functioneel' : status === 'opgelost' ? 'definitief' : '',
    uren: IZ.totalen(inzet),
    // Aantekeningen staan op de melding, of bij een buiten gemelde zaak op de eerste registratie (zie aantekeningPlek).
    aantekeningen: uniekOpId([...(m.aantekeningen ?? []), ...acties.flatMap((a) => a.aantekeningen ?? [])]).sort((a, b) => tijdVan(a.op) - tijdVan(b.op)),
  };
}

const uniekOpId = (l) => l.filter((x, i) => x?.id && l.findIndex((y) => y?.id === x.id) === i);
/** Tijdstip als getal: ISO (UTC) en lokale tijden uit het formulier ('jjjj-mm-ddTuu:mm') door elkaar. */
const tijdVan = (v) => { const t = Date.parse(String(v ?? '')); return Number.isFinite(t) ? t : 0; };

/** Waar komt een nieuwe aantekening bij een zaak: op de melding, anders op de eerste registratie. */
export function aantekeningPlek(z) {
  if (z?.melding?.id) return { store: 'meldingen', id: z.melding.id };
  const eerste = z?.acties?.find((a) => a.id === z.id) ?? z?.acties?.[0];
  return eerste ? { store: 'werkzaamheden', id: eerste.id } : null;
}

/** Nieuwe aantekening (alleen toevoegen; aantekeningen worden bij synchroniseren samengevoegd). */
export function nieuweAantekening(tekst, { door = '', nu = new Date().toISOString(), id = `an-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` } = {}) {
  return { id, op: nu, door, tekst: String(tekst ?? '').trim() };
}

/**
 * Geschiedenis van een zaak, oudste eerst: gemeld, elk bezoek (met resultaat, en bij niet hersteld de reden),
 * aantekeningen en vervallen.
 * @returns {{ soort: 'gemeld'|'bezoek'|'aantekening'|'vervallen', op: string, door: string, titel: string, tekst: string,
 *   resultaat?: string, reden?: string, vervolg?: string, werkId?: string }[]}
 */
export function geschiedenis(z) {
  if (!z) return [];
  const uit = [];
  uit.push({ soort: 'gemeld', op: z.gemeldOp || '', door: z.door || '', titel: z.bron === 'kantoor' ? 'Klaargezet' : 'Gemeld',
    tekst: [z.omschrijving, z.melding?.opmerking].filter(Boolean).join('\n') });
  for (const a of z.acties ?? []) {
    const r = a.storing?.resultaat || 'opgelost';
    uit.push({ soort: 'bezoek', op: moment(a), door: a.uitvoerder || '', resultaat: r,
      titel: r === 'niet' ? 'Geweest, niet hersteld' : RESULTAAT[r]?.kort ?? 'Geweest',
      reden: r === 'niet' ? (REDEN_LABEL[a.storing?.reden] ?? '') : '', tekst: a.omschrijving || '', vervolg: r === 'opgelost' ? '' : (a.vervolg || ''), werkId: a.id });
  }
  for (const n of z.aantekeningen ?? []) uit.push({ soort: 'aantekening', op: n.op, door: n.door || '', titel: 'Aantekening', tekst: n.tekst || '' });
  if (z.status === 'vervallen') uit.push({ soort: 'vervallen', op: z.melding?.gewijzigd || '', door: '', titel: 'Vervallen', tekst: '' });
  // Gemeld blijft vooraan (ook zonder tijdstip); de rest op tijd.
  const [eerst, ...rest] = uit;
  return [eerst, ...rest.map((x, i) => [x, i]).sort(([a, i], [b, j]) => (tijdVan(a.op) - tijdVan(b.op)) || i - j).map(([x]) => x)];
}

/** Wat een ploeg buiten nog moet doen: open en in behandeling; toegewezen aan mij of aan niemand. */
export function voorBuiten(lijst, email = '') {
  const ik = String(email).toLowerCase();
  return lijst.filter((z) => z.buiten !== false && (z.status === 'open' || z.status === 'bezig') && (!z.toegewezenAan || !ik || z.toegewezenAan.toLowerCase() === ik));
}

/** Telling per status (voor tegels en badges). */
export function telling(lijst) {
  const t = { open: 0, bezig: 0, opgelost: 0, vervallen: 0 };
  for (const z of lijst) t[z.status] += 1;
  return t;
}

// ---------------------------------------------------------------------------
// Registernummer: elke storing en elk gebrek krijgt automatisch een eigen nummer. De opbouw is per project in te
// stellen met een sjabloon; standaard {AFK}-{S}{JJ}-{NNNN}, bijv. OPZ-S26-0042:
//   {AFK}  = afkorting van het project (instelbaar; anders de projectcode of de beginletters van de naam)
//   {S}    = soort: S storing, G gebrek, D schade, M melding, C calamiteit, A anders
//   {JJ}   = jaar waarin het is gemeld (2 cijfers), {JJJJ} = 4 cijfers
//   {NNNN} = volgnummer; het aantal N's is het aantal cijfers (aangevuld met nullen), precies één keer verplicht
// Alle andere tekens zijn vaste tekst, bijv. TEB-FF-{NNN} → TEB-FF-001. Het volgnummer loopt door per jaar als het
// jaar in het sjabloon staat (anders altijd door), en desgewenst per soort apart. "Beginnen bij" is het laagste nummer
// (bijv. om verder te tellen na een eerder register).
// Het eigen nummer staat los van de referentie van de opdrachtgever (die kan er altijd naast).
// ---------------------------------------------------------------------------
const LETTER = { storing: 'S', gebrek: 'G', schade: 'D', melding: 'M', calamiteit: 'C', anders: 'A' };
export const soortLetter = (type) => LETTER[String(type ?? '').trim().split(/\s/)[0].toLowerCase()] ?? 'S';

/**
 * Zelf ingestelde afkorting netjes maken: hoofdletters, cijfers en streepjes (bijv. TEB-FF), geen streepje aan het begin
 * of eind en geen dubbele; maximaal 12 tekens. Leeg als er geen letter of cijfer in staat.
 */
export function schoonAfkorting(x) {
  const a = String(x ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[\s_]+/g, '-').replace(/[^A-Z0-9-]/g, '')
    .replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 12).replace(/-$/, '');
  return /[A-Z0-9]/.test(a) ? a : '';
}

/** Afkorting voor het project: zelf ingesteld, de projectcode, of de beginletters van de naam (zonder getallen). */
export function projectAfkorting(project) {
  const schoon = (x) => String(x ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const eigen = schoonAfkorting(project?.registerAfkorting);
  if (eigen) return eigen;
  const code = schoon(project?.code);
  if (code) return code.slice(0, 8);
  const woorden = String(project?.naam ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[\s\-_/]+/).filter((w) => /^[A-Za-z]/.test(w));
  const letters = woorden.map((w) => w[0].toUpperCase()).join('').slice(0, 4);
  return letters.length >= 2 ? letters : (schoon(project?.naam).slice(0, 3) || 'REG');
}

export const STANDAARD_FORMAAT = '{AFK}-{S}{JJ}-{NNNN}';
const DEEL = /\{(AFK|S|JJJJ|JJ|N+)\}/g;
const MAX_BEGIN = 999_999_999;

/** Fout in een sjabloon, of '' als het goed is. */
export function formaatFout(formaat) {
  const f = String(formaat ?? '');
  if (!f.trim()) return 'Vul een opbouw in.';
  if (f.length > 40) return 'De opbouw is te lang (maximaal 40 tekens).';
  const tellers = f.match(/\{N+\}/g) ?? [];
  if (tellers.length !== 1) return 'Zet het volgnummer er precies één keer in, bijv. {NNN}.';
  if (tellers[0].length - 2 > 9) return 'Het volgnummer kan maximaal 9 cijfers hebben.';
  const rest = f.replace(DEEL, '');
  if (/[{}]/.test(rest)) return `Onbekend onderdeel: ${(/\{[^}]*\}?/.exec(rest) ?? ['{'])[0]}. Gebruik {AFK}, {S}, {JJ}, {JJJJ} of {NNN}.`;
  if (/[^A-Za-z0-9 ._\-/#]/.test(rest)) return 'Gebruik als vaste tekst alleen letters, cijfers, spatie en . _ - / #';
  return '';
}

/**
 * Sjabloon zoals mensen het intikken netjes maken: xxx (of XXX) voor het volgnummer wordt {NNN} als er nog geen
 * volgnummer in staat; {afk}, {jj} enz. mogen ook in kleine letters.
 */
export function normaliseerFormaat(formaat) {
  let f = String(formaat ?? '').trim().replace(/\{(afk|s|jjjj|jj|n+)\}/gi, (m) => m.toUpperCase());
  if (!/\{N+\}/.test(f)) {
    const m = [...f.matchAll(/(^|[^A-Za-z])([xX]{2,9})(?![A-Za-z])/g)].pop();
    if (m) {
      const plek = m.index + m[1].length;
      f = `${f.slice(0, plek)}{${'N'.repeat(m[2].length)}}${f.slice(plek + m[2].length)}`;
    }
  }
  return f;
}

/** Instelling van de nummering van een project (altijd geldig; een fout sjabloon valt terug op de standaard). */
export function nummerInstelling(project) {
  const n = project?.registerNummering ?? {};
  const formaat = !formaatFout(n.formaat) ? String(n.formaat) : STANDAARD_FORMAAT;
  const begin = Math.min(MAX_BEGIN, Math.max(1, Math.floor(Number(n.begin) || 1)));
  return { formaat, begin, perSoort: Boolean(n.perSoort), afkorting: projectAfkorting(project) };
}

const escRe = (x) => String(x).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const jaarVan = (datum) => String(datum || '').slice(0, 4).match(/^\d{4}$/)?.[0] ?? String(new Date().getFullYear());

/** Herkenpatroon voor nummers volgens dit sjabloon; geeft per nummer { jaar, letter, nr } of null. */
function herkenner(formaat, afkorting) {
  const delen = [];
  let re = '^';
  let i = 0;
  for (const m of String(formaat).matchAll(DEEL)) {
    re += escRe(formaat.slice(i, m.index));
    const d = m[1];
    if (d === 'AFK') re += escRe(afkorting);
    else if (d === 'S') { re += '([A-Z])'; delen.push('letter'); }
    else if (d === 'JJ') { re += '(\\d{2})'; delen.push('jj'); }
    else if (d === 'JJJJ') { re += '(\\d{4})'; delen.push('jjjj'); }
    else { re += '(\\d+)'; delen.push('nr'); }
    i = m.index + m[0].length;
  }
  re += `${escRe(formaat.slice(i))}$`;
  const r = new RegExp(re);
  return (nummer) => {
    const m = r.exec(String(nummer ?? ''));
    if (!m) return null;
    const uit = {};
    delen.forEach((d, n) => { uit[d] = m[n + 1]; });
    return { jaar: uit.jjjj ?? uit.jj ?? '', letter: uit.letter ?? '', nr: Number(uit.nr) };
  };
}

/** Nummer volgens het sjabloon invullen. */
export function vulIn(formaat, { afkorting, type, datum, nr }) {
  const jaar = jaarVan(datum);
  return String(formaat).replace(DEEL, (_, d) => (d === 'AFK' ? afkorting : d === 'S' ? soortLetter(type) : d === 'JJ' ? jaar.slice(2)
    : d === 'JJJJ' ? jaar : String(nr).padStart(d.length, '0')));
}

/** Ontleed een nummer in de standaardopbouw (AFK-S26-0001), of null. */
export function ontleed(nummer) {
  const m = /^([A-Z0-9]+)-([A-Z])(\d{2})-(\d{4,})$/.exec(String(nummer ?? ''));
  return m ? { afk: m[1], letter: m[2], jj: m[3], nr: Number(m[4]) } : null;
}

/**
 * Het volgende vrije nummer. Telt verder vanaf het hoogste bestaande nummer met dezelfde opbouw (en hetzelfde jaar als
 * het jaar in de opbouw staat, en dezelfde soort bij "per soort"), maar nooit lager dan "beginnen bij".
 * Zonder `formaat` de standaardopbouw (zoals vroeger).
 */
export function nieuwNummer({ afkorting, type, datum, bestaande = [], formaat = STANDAARD_FORMAAT, begin = 1, perSoort = false }) {
  const f = formaatFout(formaat) ? STANDAARD_FORMAAT : formaat;
  const jaar = jaarVan(datum);
  const metJaar = /\{JJ(JJ)?\}/.test(f);
  const metSoort = perSoort && f.includes('{S}');
  const letter = soortLetter(type);
  const herken = herkenner(f, afkorting);
  let max = 0;
  for (const n of bestaande) {
    const o = herken(n);
    if (!o) continue;
    if (metJaar && o.jaar !== jaar.slice(-o.jaar.length)) continue;
    if (metSoort && o.letter !== letter) continue;
    if (o.nr > max) max = o.nr;
  }
  const volgende = Math.max(max + 1, Math.max(1, Math.floor(Number(begin) || 1)));
  let nummer = vulIn(f, { afkorting, type, datum: jaar, nr: volgende });
  // Vangnet: bestaat het toch al (bijv. per soort aan maar een vast nummer), dan verder tellen.
  const set = new Set(bestaande);
  for (let n = volgende + 1; set.has(nummer) && n < volgende + 100_000; n += 1) nummer = vulIn(f, { afkorting, type, datum: jaar, nr: n });
  return nummer;
}

/** Voorbeeldnummers voor het instelvenster: eerste storing en gebrek van dit jaar. */
export function voorbeeldNummers(instelling, datum) {
  const { formaat, begin, perSoort, afkorting } = instelling;
  const s = nieuwNummer({ afkorting, type: 'Storing', datum, formaat, begin, perSoort });
  const g = nieuwNummer({ afkorting, type: 'Gebrek', datum, formaat, begin, perSoort, bestaande: [s] });
  return [s, g];
}

/**
 * Zaken zonder nummer (van vóór deze functie) of met een dubbel nummer (twee toestellen tegelijk offline): nieuwe
 * nummers, op volgorde van melden. De eerst gemelde houdt bij een dubbel zijn nummer.
 * `instelling` is een afkorting (oud) of { afkorting, formaat, begin, perSoort }.
 * @returns {{ id: string, nummer: string }[]}
 */
export function nummersBijwerken(zaken, instelling) {
  const inst = typeof instelling === 'string' ? { afkorting: instelling } : (instelling ?? {});
  const op = (z) => String(z.gemeldOp || z.acties?.[0]?.datum || '');
  const gesorteerd = [...zaken].sort((a, b) => op(a).localeCompare(op(b)) || String(a.id).localeCompare(String(b.id)));
  const gezien = new Set();
  const bestaande = zaken.map((z) => z.nummer).filter(Boolean);
  const uit = [];
  for (const z of gesorteerd) {
    if (z.nummer && !gezien.has(z.nummer)) { gezien.add(z.nummer); continue; }
    const nummer = nieuwNummer({ ...inst, type: z.type, datum: op(z) || undefined, bestaande: [...bestaande, ...uit.map((x) => x.nummer)] });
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
