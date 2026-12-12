// Planning naar Microsoft Project: MSPDI-XML (Project opent dit direct via Bestand → Openen → XML-indeling).
// Werkpakket = samenvattingstaak, ronde = taak eronder (handmatig gepland, zodat de datums precies blijven zoals in de app),
// taken met een deadline = mijlpalen. Uitvoerders worden resources met toewijzingen. Puur: geen DOM, geen database.

const DAG = 86400000;
const xml = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // Tekens die in XML 1.0 niet mogen (stuurtekens) weglaten.
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const isDatum = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '');
const dagNr = (d) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAG);
const isoVan = (n) => new Date(n * DAG).toISOString().slice(0, 10);

/** Aantal werkdagen (ma–vr) van start t/m eind; minimaal 1. */
export function werkdagen(start, eind) {
  let n = 0;
  for (let d = dagNr(start); d <= dagNr(eind); d += 1) {
    const wd = new Date(d * DAG).getUTCDay();
    if (wd !== 0 && wd !== 6) n += 1;
  }
  return Math.max(1, n);
}
const duur = (uren) => `PT${uren}H0M0S`;
/** Veld Tekst1 (Text1) van een taak; in Project heet de kolom "Taakcode". */
export const TAAKCODE_VELD = 188743731;
/**
 * Veld Tekst2 (Text2): de vaste sleutel van de app ("App-sleutel"), voor het terug inlezen. Blijft gelijk als de pakketcode
 * of het rondenummer verandert: ronde:<pakket-id>:<ronde-id>, taak:<taak-id> of pakket:<pakket-id>.
 */
export const SLEUTEL_VELD = 188743734;

/**
 * Periode van een ronde zoals de app hem tekent: zonder einddatum telt één week; zonder start is hij niet gepland.
 * @returns {{start: string, eind: string, open: boolean} | null}
 */
export function periodeVan(r) {
  if (!isDatum(r?.start)) return null;
  const open = !isDatum(r?.eind) || r.eind < r.start;
  return { start: r.start, eind: open ? isoVan(dagNr(r.start) + 6) : r.eind, open };
}

/**
 * @param {object} invoer
 * @param {string} invoer.naam projectnaam
 * @param {{code?:string, naam:string, notitie?:string, uitvoerders?:string[],
 *          rondes:{code?:string, naam:string, start?:string, eind?:string, percentage?:number, notitie?:string, status?:string}[]}[]} invoer.groepen
 * @param {{naam:string, datum:string, notitie?:string, uitvoerder?:string}[]} [invoer.mijlpalen]
 * @param {string} [invoer.auteur]
 * @param {'werkpakketten'|'rondes'} [invoer.indeling]  werkpakketten = samenvattingstaak met de rondes eronder;
 *   rondes = één regel per ronde (en per taak), op startdatum, met het werkpakket in de naam
 * @param {'automatisch'|'handmatig'} [invoer.planning]  automatisch = Project plant (begin niet eerder dan de begindatum, duur in werkdagen);
 *   handmatig = de begin- en einddatum staan vast
 * @param {string} [invoer.nu] ISO-tijd van aanmaken
 * @returns {{ xml: string, taken: number, nietGepland: string[] }}
 */
export function mspdi({ naam, groepen = [], mijlpalen = [], auteur = '', nu = new Date().toISOString(), indeling = 'werkpakketten', planning = 'automatisch' }) {
  const plat = indeling === 'rondes';
  const handmatig = planning === 'handmatig';
  const nietGepland = [];
  const resources = new Map(); // naam → UID
  const resource = (n) => {
    const s = String(n ?? '').trim();
    if (!s) return null;
    if (!resources.has(s)) resources.set(s, resources.size + 1);
    return resources.get(s);
  };
  const taken = []; // { uid, naam, niveau, nummer, start, eind, samenvatting, mijlpaal, pct, notitie, resources, werkpakket }
  let uid = 0;
  let nr1 = 0;
  if (plat) {
    // Eén regel per ronde: alle rondes van alle werkpakketten op startdatum, daarna de taken met een deadline.
    const regels = [];
    for (const g of groepen) {
      const wp = [g.code, g.naam].filter(Boolean).join(' ');
      const res = (g.uitvoerders ?? []).map(resource).filter(Boolean);
      for (const r of g.rondes ?? []) {
        const p = periodeVan(r);
        const titel = [r.code, r.naam].filter(Boolean).join(' ');
        if (!p) { nietGepland.push(`${wp} – ${titel}`); continue; }
        regels.push({ naam: [r.naam, g.naam].filter(Boolean).join(' · ') || titel, code: r.code ?? '', sleutel: g.id && r.id ? `ronde:${g.id}:${r.id}` : '', start: p.start, eind: p.eind, werkpakket: wp,
          pct: Math.max(0, Math.min(100, Math.round(Number(r.percentage) || 0))),
          notitie: [`Werkpakket: ${wp}`, r.notitie, p.open ? 'Geen einddatum in de app: als één week ingepland.' : ''].filter(Boolean).join('\n'), resources: res });
      }
    }
    for (const m of mijlpalen.filter((x) => isDatum(x.datum))) {
      regels.push({ naam: `Taak: ${m.naam}`, code: m.code ?? '', sleutel: m.id ? `taak:${m.id}` : '', start: m.datum, eind: m.datum, mijlpaal: true, werkpakket: m.werkpakket ?? '', notitie: m.notitie ?? '', resources: [resource(m.uitvoerder)].filter(Boolean) });
    }
    regels.sort((a, b) => a.start.localeCompare(b.start) || a.eind.localeCompare(b.eind) || a.naam.localeCompare(b.naam, 'nl', { numeric: true }));
    regels.forEach((t) => { nr1 += 1; taken.push({ ...t, uid: ++uid, niveau: 1, nummer: `${nr1}` }); });
  }
  for (const g of plat ? [] : groepen) {
    const kinderen = [];
    for (const r of g.rondes ?? []) {
      const p = periodeVan(r);
      const titel = [r.code, r.naam].filter(Boolean).join(' ');
      if (!p) { nietGepland.push(`${[g.code, g.naam].filter(Boolean).join(' ')} – ${titel}`); continue; }
      kinderen.push({ r, p, titel });
    }
    if (!kinderen.length) continue;
    nr1 += 1;
    const res = (g.uitvoerders ?? []).map(resource).filter(Boolean);
    const groep = { uid: ++uid, naam: g.naam || g.code || '', code: g.code ?? '', sleutel: g.id ? `pakket:${g.id}` : '', niveau: 1, nummer: `${nr1}`, samenvatting: true, notitie: g.notitie ?? '', werkpakket: [g.code, g.naam].filter(Boolean).join(' '),
      start: kinderen.reduce((m, k) => (k.p.start < m ? k.p.start : m), kinderen[0].p.start),
      eind: kinderen.reduce((m, k) => (k.p.eind > m ? k.p.eind : m), kinderen[0].p.eind), resources: [] };
    taken.push(groep);
    kinderen.sort((a, b) => a.p.start.localeCompare(b.p.start)).forEach((k, i) => {
      taken.push({ uid: ++uid, naam: k.r.naam || k.titel, code: k.r.code ?? '', sleutel: g.id && k.r.id ? `ronde:${g.id}:${k.r.id}` : '', niveau: 2, nummer: `${nr1}.${i + 1}`, start: k.p.start, eind: k.p.eind, werkpakket: groep.naam,
        pct: Math.max(0, Math.min(100, Math.round(Number(k.r.percentage) || 0))),
        notitie: [k.r.notitie, k.p.open ? 'Geen einddatum in de app: als één week ingepland.' : ''].filter(Boolean).join('\n'), resources: res });
    });
  }
  const mp = plat ? [] : mijlpalen.filter((m) => isDatum(m.datum)).sort((a, b) => a.datum.localeCompare(b.datum));
  if (mp.length) {
    nr1 += 1;
    taken.push({ uid: ++uid, naam: 'Taken (deadlines)', niveau: 1, nummer: `${nr1}`, samenvatting: true, start: mp[0].datum, eind: mp.at(-1).datum, resources: [] });
    mp.forEach((m, i) => taken.push({ uid: ++uid, naam: m.naam, code: m.code ?? '', sleutel: m.id ? `taak:${m.id}` : '', niveau: 2, nummer: `${nr1}.${i + 1}`, start: m.datum, eind: m.datum, mijlpaal: true,
      notitie: m.notitie ?? '', resources: [resource(m.uitvoerder)].filter(Boolean) }));
  }
  const begin = taken.reduce((m, t) => (!m || t.start < m ? t.start : m), '') || nu.slice(0, 10);
  const einde = taken.reduce((m, t) => (!m || t.eind > m ? t.eind : m), '') || begin;
  const tijd = (d, eind = false) => `${d}T${eind ? '17:00:00' : '08:00:00'}`;

  const taakXml = (t) => {
    const uren = t.mijlpaal ? 0 : werkdagen(t.start, t.eind) * 8;
    return `<Task>
<UID>${t.uid}</UID><ID>${t.uid}</ID><Name>${xml(t.naam)}</Name><Active>1</Active><Manual>${handmatig && !t.samenvatting ? 1 : 0}</Manual><Type>1</Type><IsNull>0</IsNull>
<CreateDate>${nu.slice(0, 19)}</CreateDate><WBS>${t.nummer}</WBS><OutlineNumber>${t.nummer}</OutlineNumber><OutlineLevel>${t.niveau}</OutlineLevel><Priority>500</Priority>
<Start>${tijd(t.start)}</Start><Finish>${tijd(t.eind, !t.mijlpaal)}</Finish><Duration>${duur(uren)}</Duration>${t.samenvatting || !handmatig ? '' : `<ManualStart>${tijd(t.start)}</ManualStart><ManualFinish>${tijd(t.eind, !t.mijlpaal)}</ManualFinish><ManualDuration>${duur(uren)}</ManualDuration>`}<DurationFormat>7</DurationFormat>${t.samenvatting ? '' : `<Work>${duur(uren * t.resources.length)}</Work>`}
<EffortDriven>0</EffortDriven><Recurring>0</Recurring><Estimated>0</Estimated><Milestone>${t.mijlpaal ? 1 : 0}</Milestone><Summary>${t.samenvatting ? 1 : 0}</Summary>
${t.samenvatting ? '' : `<PercentComplete>${t.pct ?? 0}</PercentComplete>`}${t.samenvatting || handmatig
    ? '<ConstraintType>0</ConstraintType><CalendarUID>-1</CalendarUID>'
    // Automatisch gepland: niet eerder beginnen dan de begindatum uit de app; Project rekent het einde uit met de duur.
    : `<ConstraintType>4</ConstraintType><CalendarUID>-1</CalendarUID><ConstraintDate>${tijd(t.start)}</ConstraintDate>`}${t.notitie ? `<Notes>${xml(t.notitie)}</Notes>` : ''}${t.code ? `
<ExtendedAttribute><FieldID>${TAAKCODE_VELD}</FieldID><Value>${xml(t.code)}</Value></ExtendedAttribute>` : ''}${t.sleutel ? `
<ExtendedAttribute><FieldID>${SLEUTEL_VELD}</FieldID><Value>${xml(t.sleutel)}</Value></ExtendedAttribute>` : ''}
</Task>`;
  };
  const werkdag = (n) => `<WeekDay><DayType>${n}</DayType><DayWorking>1</DayWorking><WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime><WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes></WeekDay>`;
  const toewijzingen = taken.flatMap((t) => t.resources.map((r) => ({ taak: t, r })));
  const out = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Project xmlns="http://schemas.microsoft.com/project">
<SaveVersion>14</SaveVersion><Name>${xml(naam)}.xml</Name><Title>${xml(naam)}</Title>${auteur ? `<Author>${xml(auteur)}</Author>` : ''}<CreationDate>${nu.slice(0, 19)}</CreationDate>
<ScheduleFromStart>1</ScheduleFromStart><StartDate>${tijd(begin)}</StartDate><FinishDate>${tijd(einde, true)}</FinishDate><CalendarUID>1</CalendarUID>
<DefaultStartTime>08:00:00</DefaultStartTime><DefaultFinishTime>17:00:00</DefaultFinishTime><MinutesPerDay>480</MinutesPerDay><MinutesPerWeek>2400</MinutesPerWeek><DaysPerMonth>20</DaysPerMonth>
<ExtendedAttributes><ExtendedAttribute><FieldID>${TAAKCODE_VELD}</FieldID><FieldName>Text1</FieldName><Alias>Taakcode</Alias></ExtendedAttribute><ExtendedAttribute><FieldID>${SLEUTEL_VELD}</FieldID><FieldName>Text2</FieldName><Alias>App-sleutel</Alias></ExtendedAttribute></ExtendedAttributes>
<Calendars><Calendar><UID>1</UID><Name>Standaard</Name><IsBaseCalendar>1</IsBaseCalendar><BaseCalendarUID>-1</BaseCalendarUID><WeekDays>
<WeekDay><DayType>1</DayType><DayWorking>0</DayWorking></WeekDay>${[2, 3, 4, 5, 6].map(werkdag).join('')}<WeekDay><DayType>7</DayType><DayWorking>0</DayWorking></WeekDay>
</WeekDays></Calendar></Calendars>
<Tasks>
<Task><UID>0</UID><ID>0</ID><Name>${xml(naam)}</Name><Active>1</Active><Manual>0</Manual><Type>1</Type><IsNull>0</IsNull><WBS>0</WBS><OutlineNumber>0</OutlineNumber><OutlineLevel>0</OutlineLevel><Start>${tijd(begin)}</Start><Finish>${tijd(einde, true)}</Finish><Summary>1</Summary></Task>
${taken.map(taakXml).join('\n')}
</Tasks>
<Resources>
<Resource><UID>0</UID><ID>0</ID><Type>1</Type><IsNull>0</IsNull></Resource>
${[...resources].map(([n, id]) => `<Resource><UID>${id}</UID><ID>${id}</ID><Name>${xml(n)}</Name><Type>1</Type><IsNull>0</IsNull><MaxUnits>1.00</MaxUnits></Resource>`).join('\n')}
</Resources>
<Assignments>
${toewijzingen.map((a, i) => {
    // Werk = de duur van de taak (8 uur per werkdag): zonder werk rekent Project de duur terug naar 0 en valt het einde op de begindatum.
    const uren = a.taak.mijlpaal ? 0 : werkdagen(a.taak.start, a.taak.eind) * 8;
    return `<Assignment><UID>${i + 1}</UID><TaskUID>${a.taak.uid}</TaskUID><ResourceUID>${a.r}</ResourceUID><Finish>${tijd(a.taak.eind, !a.taak.mijlpaal)}</Finish>`
      + `<RegularWork>${duur(uren)}</RegularWork><RemainingWork>${duur(uren)}</RemainingWork><Start>${tijd(a.taak.start)}</Start><Units>1</Units><Work>${duur(uren)}</Work></Assignment>`;
  }).join('\n')}
</Assignments>
</Project>
`;
  const naamVan = new Map([...resources].map(([n, id]) => [id, n]));
  return { xml: out, taken: taken.filter((t) => !t.samenvatting).length, nietGepland, regels: taken.map((t) => ({ ...t, resources: t.resources.map((id) => naamVan.get(id)) })) };
}

/** Kolommen voor een Excel-tabel die de importwizard van MS Project kan inlezen (velden koppelen per kolom). */
export const EXCEL_KOLOMMEN = ['Overzichtsnummer', 'Overzichtsniveau', 'Taakcode', 'Naam', 'Begindatum', 'Einddatum', 'Duur (werkdagen)', '% voltooid', 'Mijlpaal', 'Resourcenamen', 'Werkpakket', 'Notities', 'App-sleutel'];
export function excelRegels(regels) {
  return regels.map((t) => [t.nummer, t.niveau, t.code ?? '', t.naam, t.start, t.eind, t.mijlpaal ? 0 : werkdagen(t.start, t.eind),
    t.samenvatting ? '' : (t.pct ?? 0), t.mijlpaal ? 'Ja' : 'Nee', t.resources.join(';'), t.werkpakket ?? '', t.notitie ?? '', t.sleutel ?? '']);
}

// ---------------------------------------------------------------------------
// Terug inlezen: de planning uit MS Project (Bestand → Opslaan als → XML-indeling) naar de app.
// Alleen de datums gaan terug: namen, voortgang en uitvoerders blijven die van de app.
// ---------------------------------------------------------------------------
const ontsnap = (t) => String(t).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&');
const element = (blok, naam) => { const m = blok.match(new RegExp(`<${naam}>([\\s\\S]*?)</${naam}>`)); return m ? ontsnap(m[1]).trim() : ''; };
const datumUit = (v) => (/^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '');
/** Einddatum: een einde om middernacht (00:00) hoort bij de dag ervoor. */
function einddatumUit(v, start) {
  const d = datumUit(v);
  if (!d) return '';
  if (/T00:00(:00)?$/.test(v) && start && d > start) return isoVan(dagNr(d) - 1);
  return d;
}

/**
 * Leest een MS Project XML-bestand (MSPDI).
 * @returns {{ naam: string, taken: { uid: string, naam: string, niveau: number, samenvatting: boolean, mijlpaal: boolean,
 *   start: string, eind: string, pct: number, taakcode: string, sleutel: string }[] }}
 */
export function leesMspdi(tekst) {
  const t = String(tekst ?? '');
  if (!/<Project[\s>]/.test(t) || !/schemas\.microsoft\.com\/project/.test(t)) {
    throw new Error('Dit is geen MS Project XML-bestand. Sla de planning in Project op via Bestand → Opslaan als → XML-indeling (*.xml).');
  }
  const deel = (t.match(/<Tasks>([\s\S]*?)<\/Tasks>/) ?? [])[1] ?? '';
  const taken = [];
  for (const [, blok] of deel.matchAll(/<Task>([\s\S]*?)<\/Task>/g)) {
    const uid = element(blok, 'UID');
    if (uid === '0' || element(blok, 'IsNull') === '1' || element(blok, 'Active') === '0') continue; // projectregel, lege of inactieve regel
    const ext = new Map([...blok.matchAll(/<ExtendedAttribute>([\s\S]*?)<\/ExtendedAttribute>/g)].map(([, e]) => [Number(element(e, 'FieldID')), element(e, 'Value')]));
    const start = datumUit(element(blok, 'Start'));
    taken.push({
      uid, naam: element(blok, 'Name'), niveau: Number(element(blok, 'OutlineLevel')) || 1,
      samenvatting: element(blok, 'Summary') === '1', mijlpaal: element(blok, 'Milestone') === '1',
      start, eind: einddatumUit(element(blok, 'Finish'), start), pct: Number(element(blok, 'PercentComplete')) || 0,
      taakcode: ext.get(TAAKCODE_VELD) ?? '', sleutel: ext.get(SLEUTEL_VELD) ?? '',
    });
  }
  return { naam: element(t.split('<Tasks>')[0], 'Title') || element(t.split('<Tasks>')[0], 'Name'), taken };
}

/**
 * Koppelt de taken uit MS Project aan de rondes en taken (deadlines) in de app en zegt wat er zou veranderen.
 * Koppelen: eerst op de App-sleutel (Tekst2), anders op de Taakcode (Tekst1, bijv. WP-2027-001-R2).
 * @param {object} g
 * @param {ReturnType<typeof leesMspdi>['taken']} g.msTaken
 * @param {object[]} g.pakketten   werkpakketten van het project
 * @param {object[]} [g.taken]      taken van het project (met deadline)
 * @param {(p: object) => object[]} g.rondesVan
 * @param {(p: object, r: object) => string} g.rondeCode
 */
export function koppelPlanning({ msTaken, pakketten, taken = [], rondesVan, rondeCode }) {
  const rondeOpSleutel = new Map();
  const rondeOpCode = new Map();
  for (const p of pakketten) {
    for (const r of rondesVan(p)) {
      rondeOpSleutel.set(`ronde:${p.id}:${r.id}`, { p, r });
      rondeOpCode.set(rondeCode(p, r).toLowerCase(), { p, r });
    }
  }
  const taakOpSleutel = new Map(taken.map((x) => [`taak:${x.id}`, x]));
  const wijzigingen = [];
  const gelijk = [];
  const overgeslagen = [];
  const nietGekoppeld = [];
  const gezien = new Set();
  for (const m of msTaken) {
    if (m.samenvatting) continue; // werkpakketregels en kopjes: de rondes eronder tellen
    let doel = null;
    let via = '';
    if (m.sleutel && (rondeOpSleutel.has(m.sleutel) || taakOpSleutel.has(m.sleutel))) { doel = m.sleutel; via = 'App-sleutel'; }
    else if (m.taakcode && rondeOpCode.has(m.taakcode.toLowerCase())) {
      const { p, r } = rondeOpCode.get(m.taakcode.toLowerCase());
      doel = `ronde:${p.id}:${r.id}`; via = 'Taakcode';
    }
    if (!doel) { nietGekoppeld.push({ naam: m.naam, taakcode: m.taakcode, start: m.start, eind: m.eind }); continue; }
    if (gezien.has(doel)) { overgeslagen.push({ label: m.naam, reden: 'Komt meer dan eens voor in het bestand; de eerste regel telt.' }); continue; }
    gezien.add(doel);
    if (!m.start) { overgeslagen.push({ label: m.naam, reden: 'Geen begindatum in MS Project.' }); continue; }
    if (doel.startsWith('taak:')) {
      const x = taakOpSleutel.get(doel);
      const item = { soort: 'taak', taakId: x.id, label: `Taak: ${x.titel || 'zonder titel'}`, oud: { start: x.deadline ?? '', eind: x.deadline ?? '' }, nieuw: { start: m.start, eind: m.start }, via };
      ((x.deadline ?? '') === m.start ? gelijk : wijzigingen).push(item);
      continue;
    }
    const { p, r } = rondeOpSleutel.get(doel);
    const label = `${rondeCode(p, r)} ${r.naam || p.naam || ''}`.trim();
    const eind = m.eind && m.eind >= m.start ? m.eind : m.start;
    const item = { soort: 'ronde', pakketId: p.id, rondeId: r.id, label, oud: { start: r.start ?? '', eind: r.eind ?? '' }, nieuw: { start: m.start, eind }, via,
      dagen: r.start ? dagNr(m.start) - dagNr(r.start) : null };
    if (r.status === 'afgerond') { if ((r.start ?? '') !== m.start || (r.eind ?? '') !== eind) overgeslagen.push({ label, reden: 'Ronde is afgerond: de datums blijven zoals ze waren.' }); continue; }
    ((r.start ?? '') === m.start && (r.eind ?? '') === eind ? gelijk : wijzigingen).push(item);
  }
  return { wijzigingen, gelijk, overgeslagen, nietGekoppeld };
}

/** Overlapt de periode van een ronde (of de datum van een taak) met [van, tot]? Leeg = open grens. */
export function inPeriode(start, eind, van = '', tot = '') {
  if (!isDatum(start)) return false;
  return (!tot || start <= tot) && (!van || (isDatum(eind) ? eind : start) >= van);
}
