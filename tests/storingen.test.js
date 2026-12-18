import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/storingen.js';

test('storingenregister: kantoor-meldingen en veldregistraties tot zaken met status', () => {
  const meldingen = [
    { id: 'm1', objectId: 'o1', type: 'Storing', melding: 'Slagboom', referentie: 'MLD-1', urgentie: 'direct', gemeldOp: '2026-11-18T08:00', toegewezenAan: 'jan@x.nl' },
    { id: 'm2', objectId: 'o2', type: 'Gebrek', melding: 'Losse tegel', urgentie: 'week', gemeldOp: '2026-11-17T08:00' },
    { id: 'm3', objectId: 'o3', type: 'Storing', melding: 'Lamp', urgentie: 'normaal', gemeldOp: '2026-11-16T08:00' },
    { id: 'm4', objectId: 'o4', type: 'Storing', melding: 'Dubbel', vervallen: true },
  ];
  const werk = [
    { id: 'w1', objectId: 'o2', datum: '2026-11-18', storing: { meldingId: 'm2', resultaat: 'tijdelijk', opgelostOp: '2026-11-18T10:00', inzet: [{ middel: 'Werknemer', aantal: 1, uren: 2 }] } },
    { id: 'w2', objectId: 'o3', datum: '2026-11-18', storing: { meldingId: 'm3', resultaat: 'opgelost', opgelostOp: '2026-11-18T11:00' } },
    { id: 'w3', objectId: 'o5', datum: '2026-11-19', uitvoerder: 'Piet', storing: { type: 'Calamiteit', melding: 'Boom op pad', referentie: 'R-9', resultaat: 'niet', opgelostOp: '2026-11-19T09:00' } },
    { id: 'w4', objectId: 'o5', datum: '2026-11-19', storing: { zaakId: 'w3', resultaat: 'opgelost', opgelostOp: '2026-11-19T15:00', inzet: [{ middel: 'Boot', aantal: 1, uren: 1.5 }] } },
    { id: 'w5', objectId: 'o6', datum: '2026-11-19', storing: { type: 'Storing', melding: 'Pomp', resultaat: 'tijdelijk', opgelostOp: '2026-11-19T07:00' } },
  ];
  const z = S.zaken({ meldingen, werk });
  const per = Object.fromEntries(z.map((x) => [x.id, x]));
  assert.deepEqual([per.m1.status, per.m2.status, per.m3.status, per.m4.status, per.w3.status, per.w5.status], ['open', 'bezig', 'opgelost', 'vervallen', 'opgelost', 'bezig']);
  assert.equal(z.length, 6); // w4 hoort bij zaak w3
  assert.equal(per.w3.acties.length, 2);
  assert.equal(per.w3.bron, 'veld');
  assert.equal(per.w3.referentie, 'R-9');
  assert.equal(per.w3.uren.materieeluren, 1.5);
  assert.equal(per.m2.uren.manuren, 2);
  assert.deepEqual(z.map((x) => x.id).slice(0, 3), ['m1', 'm2', 'w5']); // open eerst, dan bezig (op urgentie)
  assert.deepEqual(S.voorBuiten(z, 'piet@x.nl').map((x) => x.id), ['m2', 'w5']); // m1 is aan Jan toegewezen
  assert.deepEqual(S.voorBuiten(z, 'jan@x.nl').map((x) => x.id), ['m1', 'm2', 'w5']);
  assert.deepEqual(S.telling(z), { open: 1, bezig: 2, opgelost: 2, vervallen: 1 });
});

test('storingenregister: twee registraties in dezelfde minuut – volgorde op vastleggen', () => {
  const werk = [
    { id: 'b', objectId: 'o', datum: '2026-11-19', aangemaakt: '2026-11-19T14:55:40Z', storing: { zaakId: 'a', resultaat: 'opgelost', opgelostOp: '2026-11-19T14:55' } },
    { id: 'a', objectId: 'o', datum: '2026-11-19', aangemaakt: '2026-11-19T14:55:10Z', storing: { type: 'Storing', melding: 'x', resultaat: 'tijdelijk', opgelostOp: '2026-11-19T14:55' } },
  ];
  const [z] = S.zaken({ werk });
  assert.deepEqual(z.acties.map((x) => x.id), ['a', 'b']);
  assert.equal(z.status, 'opgelost');
});

test('storingen-export: rijen per zaak, registratie en bestede uren', async () => {
  const SX = await import('../js/storingenexcel.js');
  const z = S.zaken({
    meldingen: [{ id: 'm1', objectId: 'o1', type: 'Storing', melding: 'Slagboom', referentie: 'MLD-1', urgentie: 'direct', gemeldOp: '2026-11-18T08:00', opmerking: 'Sleutel' }],
    werk: [
      { id: 'w1', objectId: 'o1', datum: '2026-11-18', uitvoerder: 'Jan', omschrijving: 'Gereset', vervolg: 'Motor', storing: { meldingId: 'm1', resultaat: 'tijdelijk', opgelostOp: '2026-11-18T09:30', inzet: [{ middel: 'Werknemer', omschrijving: 'Jan', aantal: 2, uren: 1 }] } },
      { id: 'w2', objectId: 'o1', datum: '2026-11-18', uitvoerder: 'Piet', omschrijving: 'Motor vervangen', storing: { meldingId: 'm1', resultaat: 'opgelost', opgelostOp: '2026-11-18T14:00', inzet: [{ middel: 'Boot', aantal: 1, uren: 1.5 }] } },
    ],
  });
  const fmt = { object: () => ({ code: 'KW-1', naam: 'Brug' }), naam: (e) => e ?? '', resultaat: (k) => k, beoordeling: () => 'Ingediend' };
  const r = SX.rijen(z, fmt);
  assert.equal(r.zaakRijen.length, 1);
  const zr = r.zaakRijen[0].waarden;
  const kol = (naam) => zr[SX.ZAAK_KOLOMMEN.findIndex(([k]) => k === naam)];
  assert.equal(kol('Referentie opdrachtgever'), 'MLD-1');
  assert.equal(kol('Status'), 'Definitief hersteld');
  assert.equal(kol('Hersteltijd functioneel (uur)'), 1.5); // 08:00 → 09:30
  assert.equal(kol('Doorlooptijd definitief (uur)'), 6); // 08:00 → 14:00
  assert.deepEqual([kol('Manuren'), kol('Materieeluren'), kol('Totaal uren')], [2, 1.5, 3.5]);
  assert.equal(r.regRijen.length, 2);
  assert.equal(r.inzetRijen.length, 2);
  assert.equal(r.inzetRijen[0].waarden[SX.INZET_KOLOMMEN.findIndex(([k]) => k === 'Totaal uren')], 2);
  assert.equal(r.regRijen[0].waarden.length, SX.REG_KOLOMMEN.length);
  assert.equal(SX.doorlooptijdUren('2026-11-18T08:00', '2026-11-18T07:00'), '');
  assert.equal(zr.length, SX.ZAAK_KOLOMMEN.length);
});

test('registernummer: opbouw, volgnummer per project en jaar, bijwerken en ontdubbelen', () => {
  assert.equal(S.projectAfkorting({ naam: 'Onderhoud Park Zuid 2026' }), 'OPZ');
  assert.equal(S.projectAfkorting({ naam: 'X', code: 'pz-01' }), 'PZ01');
  assert.equal(S.projectAfkorting({ naam: 'Gemeente', registerAfkorting: 'gem' }), 'GEM');
  assert.equal(S.projectAfkorting({ naam: 'Brug' }), 'BRU');
  // Streepjes mogen in de eigen afkorting (niet aan begin of eind, niet dubbel); de projectcode blijft zonder.
  assert.equal(S.projectAfkorting({ naam: 'X', registerAfkorting: 'teb-ff' }), 'TEB-FF');
  assert.equal(S.schoonAfkorting('-TEB--FF-'), 'TEB-FF');
  assert.equal(S.schoonAfkorting(' teb ff '), 'TEB-FF');
  assert.equal(S.schoonAfkorting('---'), '');
  assert.equal(S.schoonAfkorting('TEB-FF-ABCDEFGHI'), 'TEB-FF-ABCDE');
  assert.equal(S.nieuwNummer({ afkorting: 'TEB-FF', type: 'Storing', datum: '2026-12-15', formaat: '{AFK}-{NNN}', bestaande: ['TEB-FF-009', 'TEB-FX-050'] }), 'TEB-FF-010');
  assert.equal(S.soortLetter('Gebrek'), 'G');
  assert.equal(S.soortLetter('Melding (burger of klant)'), 'M');
  assert.equal(S.nieuwNummer({ afkorting: 'OPZ', type: 'Storing', datum: '2026-11-27', bestaande: [] }), 'OPZ-S26-0001');
  assert.equal(S.nieuwNummer({ afkorting: 'OPZ', type: 'Gebrek', datum: '2026-11-27', bestaande: ['OPZ-S26-0007', 'OPZ-G25-0099', 'ANDER-S26-0050'] }), 'OPZ-G26-0008');
  assert.deepEqual(S.ontleed('OPZ-G26-0008'), { afk: 'OPZ', letter: 'G', jj: '26', nr: 8 });
  const zaken = [
    { id: 'a', type: 'Storing', gemeldOp: '2026-11-01T08:00', nummer: 'OPZ-S26-0001' },
    { id: 'b', type: 'Gebrek', gemeldOp: '2026-11-02T08:00', nummer: 'OPZ-S26-0001' },
    { id: 'c', type: 'Gebrek', gemeldOp: '2026-11-03T08:00', nummer: '' },
  ];
  assert.deepEqual(S.nummersBijwerken(zaken, 'OPZ'), [{ id: 'b', nummer: 'OPZ-G26-0002' }, { id: 'c', nummer: 'OPZ-G26-0003' }]);
});

test('registernummer: eigen opbouw (sjabloon), beginnummer en per soort', () => {
  // Zoals bij een bedrijf: TEB-FF-xxx, xxx = volgnummer.
  assert.equal(S.normaliseerFormaat('TEB-FF-xxx'), 'TEB-FF-{NNN}');
  assert.equal(S.normaliseerFormaat('{afk}-{s}{jj}-XXXX'), '{AFK}-{S}{JJ}-{NNNN}');
  assert.equal(S.normaliseerFormaat('BOX-xx-{NN}'), 'BOX-xx-{NN}', 'met volgnummer blijven x-en vaste tekst');
  const f = 'TEB-FF-{NNN}';
  assert.equal(S.formaatFout(f), '');
  assert.match(S.formaatFout('TEB-FF-xxx'), /precies één keer/);
  assert.match(S.formaatFout('{AFK}-{N}-{NN}'), /precies één keer/);
  assert.match(S.formaatFout('{FOO}-{NNN}'), /Onbekend onderdeel/);
  assert.match(S.formaatFout('A*{NNN}'), /alleen letters/);
  assert.match(S.formaatFout(''), /Vul/);
  const nieuw = (extra) => S.nieuwNummer({ afkorting: 'TEB', type: 'Gebrek', datum: '2026-12-15', formaat: f, ...extra });
  assert.equal(nieuw({}), 'TEB-FF-001');
  // Telt door vanaf het hoogste nummer met deze opbouw (ook met meer cijfers dan het sjabloon); andere opbouw telt niet mee.
  assert.equal(nieuw({ bestaande: ['TEB-FF-007', 'TEB-FF-0012', 'TEB-S26-0099', 'XTEB-FF-500'] }), 'TEB-FF-013');
  assert.equal(nieuw({ bestaande: ['TEB-FF-999'] }), 'TEB-FF-1000', 'meer cijfers als het niet past');
  // Zonder jaar in de opbouw loopt het nummer over de jaren door.
  assert.equal(nieuw({ datum: '2027-01-02', bestaande: ['TEB-FF-041'] }), 'TEB-FF-042');
  // Beginnen bij: laagste volgnummer.
  assert.equal(nieuw({ begin: 154 }), 'TEB-FF-154');
  assert.equal(nieuw({ begin: 154, bestaande: ['TEB-FF-160'] }), 'TEB-FF-161');
  // Met jaar en per soort.
  const g = '{AFK}/{JJJJ}/{S}{NN}';
  const bestaande = ['TEB/2026/S05', 'TEB/2026/G02', 'TEB/2025/G09'];
  assert.equal(S.nieuwNummer({ afkorting: 'TEB', type: 'Gebrek', datum: '2026-03-01', formaat: g, bestaande }), 'TEB/2026/G06');
  assert.equal(S.nieuwNummer({ afkorting: 'TEB', type: 'Gebrek', datum: '2026-03-01', formaat: g, bestaande, perSoort: true }), 'TEB/2026/G03');
  assert.equal(S.nieuwNummer({ afkorting: 'TEB', type: 'Storing', datum: '2027-03-01', formaat: g, bestaande, perSoort: true }), 'TEB/2027/S01');
  // Instelling uit het project; een fout sjabloon valt terug op de standaard.
  assert.deepEqual(S.nummerInstelling({ naam: 'Onderhoud Park Zuid', registerNummering: { formaat: f, begin: '20', perSoort: 1 } }), { formaat: f, begin: 20, perSoort: true, afkorting: 'OPZ' });
  assert.equal(S.nummerInstelling({ naam: 'Onderhoud Park Zuid', registerNummering: { formaat: 'kapot' } }).formaat, S.STANDAARD_FORMAAT);
  assert.equal(S.nummerInstelling({ naam: 'Onderhoud Park Zuid' }).begin, 1);
  assert.deepEqual(S.voorbeeldNummers(S.nummerInstelling({ naam: 'x', registerNummering: { formaat: f } }), '2026-12-15'), ['TEB-FF-001', 'TEB-FF-002']);
  // Bijwerken en ontdubbelen met de eigen opbouw; oude nummers blijven staan.
  const zaken = [
    { id: 'a', type: 'Storing', gemeldOp: '2026-11-01T08:00', nummer: 'OPZ-S26-0001' },
    { id: 'b', type: 'Gebrek', gemeldOp: '2026-11-02T08:00', nummer: 'TEB-FF-004' },
    { id: 'c', type: 'Gebrek', gemeldOp: '2026-11-03T08:00', nummer: 'TEB-FF-004' },
    { id: 'd', type: 'Gebrek', gemeldOp: '2026-11-04T08:00', nummer: '' },
  ];
  assert.deepEqual(S.nummersBijwerken(zaken, { afkorting: 'OPZ', formaat: f }), [{ id: 'c', nummer: 'TEB-FF-005' }, { id: 'd', nummer: 'TEB-FF-006' }]);
});

test('zaken: nummer en werkpakket uit melding of registratie', () => {
  const z = S.zaken({ meldingen: [{ id: 'm', objectId: 'o', nummer: 'X-S26-0001', pakketId: 'P1', melding: 'x' }], werk: [{ id: 'w', objectId: 'o', werkpakketId: 'P2', storing: { type: 'Storing', nummer: 'X-S26-0002' } }] });
  assert.deepEqual(z.map((x) => [x.nummer, x.pakketId]).sort(), [['X-S26-0001', 'P1'], ['X-S26-0002', 'P2']]);
});

test('storingen-export: registraties van het verhelpen (alle, alleen opgeloste, geen) en eigen formuliervelden', async () => {
  const SX = await import('../js/storingenexcel.js');
  const z = S.zaken({
    meldingen: [{ id: 'm1', objectId: 'o1', type: 'Storing', melding: 'Slagboom', nummer: 'P-S26-0001', pakketId: 'WP1' }, { id: 'm2', objectId: 'o1', type: 'Gebrek', melding: 'Tegel', nummer: 'P-G26-0002' }],
    werk: [
      { id: 'w1', objectId: 'o1', datum: '2026-11-18', uitvoerder: 'Jan', omschrijving: 'Motor vervangen', materiaal: 'Motor 24V', fotoIds: ['f1', 'f2'], extra: { q: 'ja' }, storing: { meldingId: 'm1', resultaat: 'opgelost', opgelostOp: '2026-11-18T14:00' } },
      { id: 'w2', objectId: 'o1', datum: '2026-11-19', uitvoerder: 'Piet', omschrijving: 'Afgezet', storing: { meldingId: 'm2', resultaat: 'tijdelijk', opgelostOp: '2026-11-19T10:00' } },
    ],
  });
  const fmt = { object: () => ({ code: 'KW-1', naam: 'Brug' }), naam: (e) => e ?? '', resultaat: (k) => k, beoordeling: () => '', pakket: (id) => (id ? 'WP1 Onderhoud' : ''),
    extra: (a) => (a.extra ? [['Monteur gebeld?', a.extra.q]] : []), maatregelen: () => '', fotos: (a) => (a.fotoIds ?? []).length || '' };
  const alle = SX.rijen(z, fmt);
  assert.equal(alle.regRijen.length, 2);
  assert.deepEqual(alle.extraLabels, ['Monteur gebeld?']);
  const kol = (rij, naam) => rij.waarden[[...SX.REG_KOLOMMEN, ['Monteur gebeld?']].findIndex(([k]) => k === naam)];
  const r1 = alle.regRijen.find((r) => r.waarden.includes('w1'));
  assert.equal(kol(r1, 'Gemeld vanuit werkpakket'), 'WP1 Onderhoud');
  assert.equal(kol(r1, 'Materiaal'), 'Motor 24V');
  assert.equal(kol(r1, "Foto's"), 2);
  assert.equal(kol(r1, 'Monteur gebeld?'), 'ja');
  assert.equal(SX.rijen(z, fmt, { registraties: 'opgelost' }).regRijen.length, 1);
  assert.equal(SX.rijen(z, fmt, { registraties: 'geen' }).regRijen.length, 0);
  const zr = alle.zaakRijen.find((r) => r.waarden[0] === 'P-S26-0001').waarden;
  assert.deepEqual(zr.slice(-2), ['Jan', 'Motor vervangen']);
});

test('urgenties per contract: eigen lijst, naam, rang, kleur en omzetten', () => {
  assert.deepEqual(S.urgentiesVan(null).map((u) => u.id), ['direct', '24u', 'week', 'normaal']);
  assert.deepEqual(S.urgentiesVan({ urgenties: [] }).map((u) => u.id), ['direct', '24u', 'week', 'normaal']);
  const eigen = [{ id: 'spoed', label: 'Spoed', termijn: '2 uur' }, { id: 'hoog', label: 'Hoog', termijn: '' }, { id: 'laag', label: 'Laag', termijn: '' }];
  const lijst = S.urgentiesVan({ urgenties: eigen });
  assert.deepEqual(lijst, eigen);
  assert.equal(S.urgentieNaam('hoog', lijst), 'Hoog');
  assert.equal(S.urgentieNaam('24u', lijst), 'Binnen 24 uur', 'oude waarde houdt zijn naam');
  assert.equal(S.urgentieNaam('', lijst), '');
  assert.equal(S.urgentieRang('spoed', lijst), 0);
  assert.equal(S.urgentieRang('', lijst), 3);
  assert.deepEqual(lijst.map((u) => S.urgentieNiveau(u.id, lijst)), [1, 3, 0]);
  assert.deepEqual(S.STANDAARD_URGENTIES.map((u) => S.urgentieNiveau(u.id)), [1, 2, 3, 0]);
  assert.equal(S.passendeUrgentie('direct', lijst), 'spoed');
  assert.equal(S.passendeUrgentie('normaal', lijst), 'laag');
  assert.equal(S.passendeUrgentie('hoog', lijst), 'hoog');
  assert.equal(S.passendeUrgentie('week', S.STANDAARD_URGENTIES), 'week');
});

test('urgenties uit een tabel of geplakte tekst uit het contract', () => {
  const bestaand = [{ id: 'direct', label: 'Spoed', termijn: '' }];
  const r = S.urgentiesUitTabel([['Urgentie', 'Termijn'], ['Spoed', 'binnen 2 uur'], ['Hoog', '24 uur'], ['', 'x'], ['hoog', 'dubbel'], ['Normaal (laag)', '']], bestaand);
  assert.deepEqual(r, [{ id: 'direct', label: 'Spoed', termijn: 'binnen 2 uur' }, { id: 'hoog', label: 'Hoog', termijn: '24 uur' }, { id: 'normaal-laag', label: 'Normaal (laag)', termijn: '' }]);
  assert.deepEqual(S.regelsUitTekst('Spoed; 2 uur\nHoog\t1 dag\nLaag - 4 weken'), [['Spoed', '2 uur'], ['Hoog', '1 dag'], ['Laag', '4 weken']]);
  assert.equal(S.nieuweUrgentieId('Hoog', [{ id: 'hoog' }]), 'hoog-2');
});

test('zaken sorteren op de urgentie van het contract en nemen locatie en foto\'s mee', () => {
  const lijst = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
  const z = S.zaken({ meldingen: [
    { id: 'm1', objectId: 'o', urgentie: 'b', gemeldOp: '2026-01-02' },
    { id: 'm2', objectId: 'o', urgentie: 'a', gemeldOp: '2026-01-01', locatie: { lat: 52, lng: 5, bron: 'kaart' }, fotoIds: ['f1'] },
  ], werk: [], urgenties: lijst });
  assert.deepEqual(z.map((x) => x.id), ['m2', 'm1']);
  assert.deepEqual(z[0].locatie, { lat: 52, lng: 5, bron: 'kaart' });
  assert.deepEqual(z[0].fotoIds, ['f1']);
  assert.deepEqual(z[1].fotoIds, []);
});

test('twee smaken herstel: functioneel (zaak blijft open) en definitief', () => {
  const m = [{ id: 'm1', objectId: 'o', gemeldOp: '2026-11-18T08:00' }];
  const func = { id: 'w1', objectId: 'o', datum: '2026-11-18', storing: { meldingId: 'm1', resultaat: 'tijdelijk', opgelostOp: '2026-11-18T09:00' } };
  let [z] = S.zaken({ meldingen: m, werk: [func] });
  assert.equal(z.status, 'bezig');
  assert.equal(z.herstel, 'functioneel');
  assert.equal(z.functioneelOp, '2026-11-18T09:00');
  assert.equal(z.opgelostOp, '');
  assert.equal(S.statusLabel(z), 'Functioneel hersteld');
  assert.equal(S.statusKlasse(z), 'functioneel');
  assert.equal(S.voorBuiten([z]).length, 1, 'staat nog klaar voor het definitieve herstel');
  [z] = S.zaken({ meldingen: m, werk: [func, { id: 'w2', objectId: 'o', datum: '2026-11-20', storing: { meldingId: 'm1', resultaat: 'opgelost', opgelostOp: '2026-11-20T10:00' } }] });
  assert.equal(z.status, 'opgelost');
  assert.equal(z.herstel, 'definitief');
  assert.equal(z.functioneelOp, '2026-11-18T09:00');
  assert.equal(z.opgelostOp, '2026-11-20T10:00');
  assert.equal(S.statusLabel(z), 'Definitief hersteld');
  // Meteen definitief: functioneel en definitief hersteld op hetzelfde moment.
  [z] = S.zaken({ meldingen: m, werk: [{ id: 'w3', objectId: 'o', datum: '2026-11-18', storing: { meldingId: 'm1', resultaat: 'opgelost', opgelostOp: '2026-11-18T11:00' } }] });
  assert.equal(z.functioneelOp, '2026-11-18T11:00');
  // Niet hersteld: in behandeling, niet functioneel.
  [z] = S.zaken({ meldingen: m, werk: [{ id: 'w4', objectId: 'o', datum: '2026-11-18', storing: { meldingId: 'm1', resultaat: 'niet', opgelostOp: '2026-11-18T11:00' } }] });
  assert.equal(z.herstel, '');
  assert.equal(S.statusLabel(z), 'In behandeling');
  assert.equal(z.functioneelOp, '');
});

test('register: kolomvolgorde opschonen en kolommen verplaatsen', () => {
  const alle = ['a', 'b', 'c', 'd'];
  assert.deepEqual(S.kolomVolgorde(null, alle), alle);
  assert.deepEqual(S.kolomVolgorde(['c', 'x', 'a', 'c'], alle), ['c', 'a', 'b', 'd'], 'onbekend weg, dubbel weg, nieuw achteraan');
  assert.deepEqual(S.verplaatsKolom(alle, 'a', 'c'), ['b', 'c', 'a', 'd'], 'naar rechts: achter het doel');
  assert.deepEqual(S.verplaatsKolom(alle, 'd', 'b'), ['a', 'd', 'b', 'c'], 'naar links: voor het doel');
  assert.deepEqual(S.verplaatsKolom(alle, 'a', 'a'), alle);
  assert.deepEqual(S.verplaatsKolom(alle, 'a', 'zz'), alle);
});

test('melding met meer objecten: hoofdobject eerst, geen dubbele', () => {
  const [z] = S.zaken({ meldingen: [{ id: 'm', objectId: 'o1', extraObjectIds: ['o2', 'o1', 'o3'] }], werk: [] });
  assert.deepEqual(z.objectIds, ['o1', 'o2', 'o3']);
  const [z2] = S.zaken({ meldingen: [{ id: 'm', objectId: 'o1' }], werk: [] });
  assert.deepEqual(z2.objectIds, ['o1']);
});

test('storingenregister: vrij voor buiten – kantoor houdt een melding van de telefoons', () => {
  const meldingen = [
    { id: 'm1', objectId: 'o', type: 'Storing', melding: 'Vrij', gemeldOp: '2026-12-01T09:00' },
    { id: 'm2', objectId: 'o', type: 'Gebrek', melding: 'Nog voorbereiden', gemeldOp: '2026-12-01T10:00', buiten: false },
  ];
  const werk = [{ id: 'w1', objectId: 'o', datum: '2026-12-02', storing: { type: 'Storing', melding: 'Buiten gemeld', resultaat: 'tijdelijk', opgelostOp: '2026-12-02T08:00' } }];
  const z = S.zaken({ meldingen, werk });
  assert.equal(z.find((x) => x.id === 'm1').buiten, true, 'standaard vrij voor buiten');
  assert.equal(z.find((x) => x.id === 'm2').buiten, false);
  assert.equal(z.find((x) => x.id === 'w1').buiten, true, 'buiten gemeld staat altijd buiten');
  assert.deepEqual(S.voorBuiten(z).map((x) => x.id).sort(), ['m1', 'w1']);
});

test('storingenregister: geschiedenis met bezoeken, reden van niet hersteld en aantekeningen', () => {
  const meldingen = [{ id: 'm1', objectId: 'o', type: 'Storing', melding: 'Slagboom blijft dicht', bron: 'kantoor', door: 'Kantoor', gemeldOp: '2026-12-01T08:00',
    opmerking: 'Sleutel bij de portier', aantekeningen: [{ id: 'a1', op: '2026-12-01T12:00:00.000Z', door: 'Piet', tekst: 'Klant belde: nog steeds dicht' }] }];
  const werk = [
    { id: 'w1', objectId: 'o', datum: '2026-12-01', uitvoerder: 'Jan', omschrijving: 'Kast zat op slot', vervolg: 'Sleutel regelen',
      storing: { meldingId: 'm1', resultaat: 'niet', reden: 'toegang', opgelostOp: '2026-12-01T10:00' } },
    { id: 'w2', objectId: 'o', datum: '2026-12-02', uitvoerder: 'Kees', omschrijving: 'Motor vervangen',
      storing: { meldingId: 'm1', resultaat: 'opgelost', opgelostOp: '2026-12-02T09:00' }, aantekeningen: [{ id: 'a2', op: '2026-12-02T10:00:00.000Z', door: 'Kees', tekst: 'Getest, werkt' }] },
  ];
  const [z] = S.zaken({ meldingen, werk });
  assert.deepEqual(z.aantekeningen.map((a) => a.id), ['a1', 'a2']);
  const g = S.geschiedenis(z);
  assert.deepEqual(g.map((x) => x.soort), ['gemeld', 'bezoek', 'aantekening', 'bezoek', 'aantekening']);
  assert.equal(g[0].titel, 'Klaargezet');
  assert.match(g[0].tekst, /Sleutel bij de portier/);
  assert.equal(g[1].titel, 'Geweest, niet hersteld');
  assert.equal(g[1].reden, 'Geen toegang');
  assert.equal(g[1].vervolg, 'Sleutel regelen');
  assert.equal(g[3].titel, 'Definitief hersteld');
  assert.equal(g[3].vervolg, '');
  // Waar komt een nieuwe aantekening: op de melding; bij een buiten gemelde zaak op de eerste registratie.
  assert.deepEqual(S.aantekeningPlek(z), { store: 'meldingen', id: 'm1' });
  const [v] = S.zaken({ werk: [{ id: 'w9', objectId: 'o', datum: '2026-12-03', storing: { type: 'Gebrek', resultaat: 'niet', opgelostOp: '2026-12-03T08:00' } }] });
  assert.deepEqual(S.aantekeningPlek(v), { store: 'werkzaamheden', id: 'w9' });
  const n = S.nieuweAantekening('  Hek kapot  ', { door: 'Jan', nu: '2026-12-03T09:00:00.000Z' });
  assert.equal(n.tekst, 'Hek kapot');
  assert.ok(n.id);
});
