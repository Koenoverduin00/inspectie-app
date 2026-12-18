import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as MP from '../js/msproject.js';

const invoer = {
  naam: 'Park & <Zuid>', nu: '2026-11-23T10:00:00.000Z',
  groepen: [
    { code: 'WP-001', naam: 'Groen', uitvoerders: ['Jan', 'Ploeg 2'], rondes: [
      { code: 'WP-001-R2', naam: 'Ronde 2', start: '2026-06-01', eind: '', percentage: 40.4 },
      { code: 'WP-001-R1', naam: 'Ronde 1', start: '2026-04-01', eind: '2026-04-30', percentage: 100 },
      { code: 'WP-001-R3', naam: 'Zonder datum' }] },
    { code: 'WP-009', naam: 'Leeg', rondes: [{ naam: 'x' }] },
  ],
  mijlpalen: [{ naam: 'Brug', datum: '2026-05-15', uitvoerder: 'Jan' }, { naam: 'Geen datum', datum: '' }],
};

test('werkdagen en periode', () => {
  assert.equal(MP.werkdagen('2026-04-01', '2026-04-30'), 22);
  assert.equal(MP.werkdagen('2026-11-21', '2026-11-22'), 1); // weekend: minimaal 1
  assert.deepEqual(MP.periodeVan({ start: '2026-06-01', eind: '' }), { start: '2026-06-01', eind: '2026-06-07', open: true });
  assert.equal(MP.periodeVan({ start: '' }), null);
});

test('MSPDI: hiërarchie, datums, handmatig gepland, resources en niet-geplande rondes', () => {
  const r = MP.mspdi(invoer);
  assert.equal(r.taken, 3);
  assert.deepEqual(r.nietGepland, ['WP-001 Groen – WP-001-R3 Zonder datum', 'WP-009 Leeg – x']);
  const x = r.xml;
  assert.match(x, /^<\?xml version="1.0" encoding="UTF-8" standalone="yes"\?>\n<Project xmlns="http:\/\/schemas.microsoft.com\/project">/);
  assert.match(x, /<Title>Park &amp; &lt;Zuid&gt;<\/Title>/);
  // Rondes op startdatum, onder het werkpakket
  const namen = [...x.matchAll(/<OutlineNumber>([\d.]+)<\/OutlineNumber>/g)].map((m) => m[1]);
  assert.deepEqual(namen, ['0', '1', '1.1', '1.2', '2', '2.1']);
  assert.match(x, /<Name>Ronde 1<\/Name>.*?<Start>2026-04-01T08:00:00<\/Start><Finish>2026-04-30T17:00:00<\/Finish><Duration>PT176H0M0S<\/Duration>/s);
  // Standaard automatisch gepland: niet eerder dan de begindatum (ConstraintType 4), geen handmatige datums
  assert.match(x, /<Name>Ronde 2<\/Name><Active>1<\/Active><Manual>0<\/Manual>/);
  assert.match(x, /<ConstraintType>4<\/ConstraintType><CalendarUID>-1<\/CalendarUID><ConstraintDate>2026-06-01T08:00:00<\/ConstraintDate>/);
  assert.doesNotMatch(x, /<ManualStart>/);
  // Taakcode in een eigen veld (Tekst1, alias Taakcode)
  assert.match(x, /<ExtendedAttributes><ExtendedAttribute><FieldID>188743731<\/FieldID><FieldName>Text1<\/FieldName><Alias>Taakcode<\/Alias>/);
  assert.match(x, /<Name>Ronde 1<\/Name>[\s\S]*?<ExtendedAttribute><FieldID>188743731<\/FieldID><Value>WP-001-R1<\/Value><\/ExtendedAttribute>\n<\/Task>/);
  assert.match(x, /<Name>Groen<\/Name>[\s\S]*?<Value>WP-001<\/Value>/);
  assert.match(x, /<PercentComplete>40<\/PercentComplete>/);
  assert.match(x, /als één week ingepland/);
  assert.match(x, /<Name>Brug<\/Name>.*?<Milestone>1<\/Milestone>/s);
  assert.equal((x.match(/<Resource><UID>[12]<\/UID>/g) ?? []).length, 2);
  assert.equal((x.match(/<Assignment>/g) ?? []).length, 5);
  // Volgorde volgens het MSPDI-schema binnen een taak
  const taak = x.match(/<Task>\n<UID>2<\/UID>[\s\S]*?<\/Task>/)[0];
  const volgorde = [...taak.matchAll(/<(\w+)>/g)].map((m) => m[1]).filter((n) => n !== 'Task');
  const schema = ['UID', 'ID', 'Name', 'Active', 'Manual', 'Type', 'IsNull', 'CreateDate', 'WBS', 'OutlineNumber', 'OutlineLevel', 'Priority', 'Start', 'Finish',
    'Duration', 'ManualStart', 'ManualFinish', 'ManualDuration', 'DurationFormat', 'Work', 'EffortDriven', 'Recurring', 'Estimated', 'Milestone', 'Summary',
    'PercentComplete', 'ConstraintType', 'CalendarUID', 'ConstraintDate', 'Notes', 'ExtendedAttribute', 'FieldID', 'Value'];
  assert.deepEqual(volgorde, schema.filter((n) => volgorde.includes(n)));
});

test('Excel-regels voor de importwizard', () => {
  const r = MP.mspdi(invoer);
  const rijen = MP.excelRegels(r.regels);
  assert.equal(rijen.length, 5);
  assert.deepEqual(rijen[1].slice(0, 9), ['1.1', 2, 'WP-001-R1', 'Ronde 1', '2026-04-01', '2026-04-30', 22, 100, 'Nee']);
  assert.equal(rijen[1][9], 'Jan;Ploeg 2');
  assert.deepEqual(rijen[4].slice(2, 10), ['', 'Brug', '2026-05-15', '2026-05-15', 0, 0, 'Ja', 'Jan']);
});

test('één regel per ronde: platte lijst op startdatum, werkpakket in naam en kolom, taken als mijlpaal', () => {
  const r = MP.mspdi({ ...invoer, indeling: 'rondes' });
  const nummers = [...r.xml.matchAll(/<OutlineNumber>([\d.]+)<\/OutlineNumber>.*?<OutlineLevel>(\d)<\/OutlineLevel>/gs)].map((m) => `${m[1]}:${m[2]}`);
  assert.deepEqual(nummers, ['0:0', '1:1', '2:1', '3:1']);
  assert.equal((r.xml.match(/<Summary>1<\/Summary>/g) ?? []).length, 1); // alleen de projectregel
  assert.deepEqual(r.regels.map((t) => [t.naam, t.start, t.eind, t.werkpakket]), [
    ['Ronde 1 · Groen', '2026-04-01', '2026-04-30', 'WP-001 Groen'],
    ['Taak: Brug', '2026-05-15', '2026-05-15', ''],
    ['Ronde 2 · Groen', '2026-06-01', '2026-06-07', 'WP-001 Groen']]);
  assert.deepEqual(r.regels.map((t) => t.code), ['WP-001-R1', '', 'WP-001-R2']);
  assert.match(r.xml, /<Name>Taak: Brug<\/Name>.*?<Milestone>1<\/Milestone>/s);
  assert.match(r.xml, /Werkpakket: WP-001 Groen/);
  assert.equal(r.taken, 3);
  assert.equal(r.nietGepland.length, 2);
  assert.equal(MP.excelRegels(r.regels)[0][10], 'WP-001 Groen');
});

test('periode-overlap', () => {
  assert.equal(MP.inPeriode('2026-04-01', '2026-04-30', '2026-04-15', '2026-05-01'), true);
  assert.equal(MP.inPeriode('2026-04-01', '2026-04-30', '2026-05-01', ''), false);
  assert.equal(MP.inPeriode('2026-04-01', '2026-04-30', '', '2026-03-31'), false);
  assert.equal(MP.inPeriode('2026-04-01', '', '2026-04-01', '2026-04-01'), true);
  assert.equal(MP.inPeriode('', '', '', ''), false);
});

test('toewijzingen krijgen werkuren, zodat Project de duur niet naar 0 terugrekent', () => {
  const r = MP.mspdi({ naam: 'X', groepen: [{ code: 'OHA', naam: 'Calamiteitenroute', uitvoerders: ['Jan', 'Piet'],
    rondes: [{ code: 'OHA-R1', naam: 'Ronde 1', start: '2026-11-02', eind: '2026-11-30' }] }], indeling: 'rondes' });
  const taak = r.xml.match(/<Task>\n<UID>1<\/UID>[\s\S]*?<\/Task>/)[0];
  assert.match(taak, /<Start>2026-11-02T08:00:00<\/Start><Finish>2026-11-30T17:00:00<\/Finish><Duration>PT168H0M0S<\/Duration>/);
  assert.match(taak, /<Work>PT336H0M0S<\/Work>/);
  const toew = [...r.xml.matchAll(/<Assignment>([\s\S]*?)<\/Assignment>/g)].map((m) => m[1]);
  assert.equal(toew.length, 2);
  for (const a of toew) {
    assert.match(a, /<Finish>2026-11-30T17:00:00<\/Finish>.*<Start>2026-11-02T08:00:00<\/Start><Units>1<\/Units><Work>PT168H0M0S<\/Work>/);
    // schemavolgorde binnen een toewijzing
    const volg = [...a.matchAll(/<(\w+)>/g)].map((m) => m[1]);
    assert.deepEqual(volg, ['UID', 'TaskUID', 'ResourceUID', 'Finish', 'RegularWork', 'RemainingWork', 'Start', 'Units', 'Work']);
  }
});

test('handmatig plannen blijft mogelijk: datums vast', () => {
  const x = MP.mspdi({ ...invoer, planning: 'handmatig' }).xml;
  assert.match(x, /<Name>Ronde 2<\/Name><Active>1<\/Active><Manual>1<\/Manual>/);
  assert.match(x, /<ManualStart>2026-06-01T08:00:00<\/ManualStart><ManualFinish>2026-06-07T17:00:00<\/ManualFinish>/);
  assert.doesNotMatch(x, /<ConstraintType>4<\/ConstraintType>/);
});

// ===== Terug inlezen uit MS Project =====
const { rondeCode: rcode } = { rondeCode: (p, r) => `${p.code || 'WP'}-R${r.nummer ?? 1}` };
const pakketten = [
  { id: 'p1', code: 'WP-001', naam: 'Maaien', rondes: [
    { id: 'r1', nummer: 1, naam: 'Ronde 1', start: '2027-03-01', eind: '2027-03-12', status: 'gepland' },
    { id: 'r2', nummer: 2, naam: 'Ronde 2', start: '2027-05-03', eind: '2027-05-14', status: 'gepland' },
    { id: 'r3', nummer: 3, naam: 'Ronde 3', start: '2026-10-01', eind: '2026-10-10', status: 'afgerond' }] },
  { id: 'p2', code: 'WP-002', naam: 'Snoeien', rondes: [{ id: 'r9', nummer: 1, naam: 'Winter', start: '2027-01-11', eind: '2027-01-22', status: 'gepland' }] },
];
const rondesVan = (p) => p.rondes;
const appTaken = [{ id: 't1', titel: 'Bomen controleren', deadline: '2027-02-15' }];
const exporteer = (indeling = 'werkpakketten') => MP.mspdi({ naam: 'Proef', indeling, planning: 'handmatig',
  groepen: pakketten.map((p) => ({ id: p.id, code: p.code, naam: p.naam, rondes: p.rondes.map((r) => ({ id: r.id, code: rcode(p, r), naam: r.naam, start: r.start, eind: r.eind })) })),
  mijlpalen: appTaken.map((x) => ({ id: x.id, naam: x.titel, datum: x.deadline })) }).xml;
/** Een taak in de XML verschuiven zoals in Project (Start en Finish van de regel met deze taakcode). */
const verschuif = (xml, code, start, eind) => xml.replace(new RegExp(`(<Task>(?:(?!</Task>)[\\s\\S])*?<Start>)[^<]+(</Start><Finish>)[^<]+(</Finish>(?:(?!</Task>)[\\s\\S])*?<Value>${code}</Value>)`),
  `$1${start}T08:00:00$2${eind}T17:00:00$3`);

test('export bevat de App-sleutel (Tekst2) naast de Taakcode', () => {
  const xml = exporteer();
  assert.match(xml, /<Alias>App-sleutel<\/Alias>/);
  assert.match(xml, /<Value>ronde:p1:r2<\/Value>/);
  assert.match(xml, /<Value>taak:t1<\/Value>/);
  assert.match(xml, /<Value>pakket:p1<\/Value>/);
});

test('ongewijzigd terug inlezen: niets te doen', () => {
  const { taken } = MP.leesMspdi(exporteer());
  const k = MP.koppelPlanning({ msTaken: taken, pakketten, taken: appTaken, rondesVan, rondeCode: rcode });
  assert.equal(k.wijzigingen.length, 0);
  assert.equal(k.gelijk.length, 4, '3 open rondes + 1 taak gelijk (afgeronde rondes tellen niet mee)');
  assert.equal(k.overgeslagen.length, 0, 'afgeronde ronde ongewijzigd: geen melding');
  assert.equal(k.nietGekoppeld.length, 0);
});

test('verschoven in Project → wijzigingen; afgeronde ronde blijft; nieuwe taak in Project niet gekoppeld', () => {
  let xml = exporteer();
  xml = verschuif(xml, 'WP-001-R2', '2027-05-10', '2027-05-21');
  xml = verschuif(xml, 'WP-001-R3', '2026-10-05', '2026-10-15');
  xml = xml.replace(/(<Task>(?:(?!<\/Task>)[\s\S])*?<Start>)[^<]+(<\/Start><Finish>)[^<]+(<\/Finish>(?:(?!<\/Task>)[\s\S])*?<Value>taak:t1<\/Value>)/, '$12027-02-20T08:00:00$22027-02-20T08:00:00$3');
  xml = xml.replace('</Tasks>', '<Task><UID>99</UID><Name>Extra overleg</Name><OutlineLevel>1</OutlineLevel><Start>2027-04-01T08:00:00</Start><Finish>2027-04-01T17:00:00</Finish></Task>\n</Tasks>');
  const { taken } = MP.leesMspdi(xml);
  const k = MP.koppelPlanning({ msTaken: taken, pakketten, taken: appTaken, rondesVan, rondeCode: rcode });
  const r2 = k.wijzigingen.find((w) => w.rondeId === 'r2');
  assert.deepEqual(r2.nieuw, { start: '2027-05-10', eind: '2027-05-21' });
  assert.equal(r2.dagen, 7); assert.equal(r2.via, 'App-sleutel');
  assert.equal(k.wijzigingen.find((w) => w.soort === 'taak').nieuw.start, '2027-02-20');
  assert.equal(k.wijzigingen.length, 2);
  assert.match(k.overgeslagen[0].reden, /afgerond/);
  assert.deepEqual(k.nietGekoppeld.map((x) => x.naam), ['Extra overleg']);
});

test('koppelen op Taakcode als de App-sleutel ontbreekt (bijv. regel opnieuw gemaakt in Project)', () => {
  let xml = exporteer('rondes');
  xml = xml.replace(/\n<ExtendedAttribute><FieldID>188743734<\/FieldID><Value>ronde:p2:r9<\/Value><\/ExtendedAttribute>/, '');
  xml = verschuif(xml, 'WP-002-R1', '2027-01-18', '2027-01-29');
  const k = MP.koppelPlanning({ msTaken: MP.leesMspdi(xml).taken, pakketten, taken: appTaken, rondesVan, rondeCode: rcode });
  const w = k.wijzigingen.find((x) => x.rondeId === 'r9');
  assert.equal(w.via, 'Taakcode');
  assert.deepEqual(w.nieuw, { start: '2027-01-18', eind: '2027-01-29' });
});

test('leesMspdi: tekens, einde om middernacht en verkeerd bestand', () => {
  const xml = `<?xml version="1.0"?><Project xmlns="http://schemas.microsoft.com/project"><Title>Plan &amp; co</Title><Tasks>
    <Task><UID>0</UID><Name>Project</Name></Task>
    <Task><UID>1</UID><Name>Maaien &lt;noord&gt;</Name><Start>2027-03-01T08:00:00</Start><Finish>2027-03-06T00:00:00</Finish><Summary>0</Summary></Task>
    <Task><UID>2</UID><IsNull>1</IsNull></Task></Tasks></Project>`;
  const r = MP.leesMspdi(xml);
  assert.equal(r.naam, 'Plan & co');
  assert.deepEqual(r.taken.map((x) => [x.naam, x.start, x.eind]), [['Maaien <noord>', '2027-03-01', '2027-03-05']]);
  assert.throws(() => MP.leesMspdi('<html></html>'), /geen MS Project XML/);
});
