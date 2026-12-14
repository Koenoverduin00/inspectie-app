// Functies per project: de basis staat altijd aan; de uitgebreide (gecompliceerdere) functies zet een beheerder
// aan of uit bij het maken van een project of later tijdens de uitvoering (Instellingen → Functies).
// Uitzetten verwijdert niets: de gegevens blijven bewaard en zijn er weer zodra de functie aan gaat.
// Een project zonder keuze (gemaakt vóór deze instelling) heeft alles aan.

/** Wat altijd beschikbaar is (ter informatie op de instellingenpagina). */
export const BASIS = [
  'Objecten, GIS-lagen en de kaart',
  'Werkpakketten met rondes, afmelden en overslaan',
  'Werkzaamheden registreren (met foto’s)',
  'Schouw en inspecties (ook NEN 2767) met gebreken en maatregelen',
  'Taken, dashboard, personen en rechten',
  'Rapporten (PDF) en Excel-exports',
];

/**
 * De uitgebreide functies.
 * routes: paden (zonder #) die bij de functie horen; staat de functie uit, dan tonen die een melding.
 */
export const FUNCTIES = [
  { id: 'planning', naam: 'Planning', groep: 'Plannen en sturen',
    uitleg: 'Planbord met rondes in de tijd, slepen en verlengen, planningversies en het planningsoverzicht.',
    routes: [/^\/planning(\/|$)/] },
  { id: 'afroep', naam: 'Werk op afroep', groep: 'Plannen en sturen',
    uitleg: 'Werkpakketten die paraat staan en per melding worden afgeroepen (correctief onderhoud, reactietijden).',
    routes: [/^\/werkpakketten\/[^/]+\/afroep$/] },
  { id: 'hoeveelheden', naam: 'Bestekposten en hoeveelheden', groep: 'Plannen en sturen',
    uitleg: 'Posten met hoeveelheden per werkpakket; voortgang op hoeveelheid in plaats van op aantal objecten.',
    routes: [] },
  { id: 'storingen', naam: 'Storingen- en gebrekenregister', groep: 'Uitvoering',
    uitleg: 'Meldingen klaarzetten, storingen en gebreken buiten oplossen (ook ’s nachts), met nummering, kaart en export.',
    routes: [/^\/storing(en)?(\/|$)/, /^\/m\/storing(en)?(\/|$)/, /^\/m\/melding(\/|$)/] },
  { id: 'koppelschema', naam: 'Koppelschema en doorzetbak', groep: 'Uitvoering',
    uitleg: 'Gebreken uit schouw en inspectie automatisch of na controle doorzetten naar werkpakketten of het register.',
    routes: [/^\/koppelschema$/, /^\/doorzetten$/] },
  { id: 'scope', naam: 'Scopebeheer', groep: 'Uitvoering',
    uitleg: 'Objecten uit de scope van het contract halen (ook met een datum in de toekomst) en weer terugzetten.',
    routes: [/^\/objecten\/scope$/] },
  { id: 'decompositie', naam: 'Decompositie', groep: 'Assets',
    uitleg: 'Beheerobject → element → bouwdeel; GIS-objecten koppelen en afmelden per element of beheerobject.',
    routes: [/^\/decompositie$/] },
  { id: 'areaal', naam: 'Areaalverschillen', groep: 'Assets',
    uitleg: 'Verschillen tussen buiten en de areaalgegevens (GIS en decompositie) melden, voorleggen aan de opdrachtgever en na akkoord verwerken.',
    routes: [/^\/objecten\/areaal$/] },
  { id: 'eisen', naam: 'Eisen en eisendossier', groep: 'Assets',
    uitleg: 'Prestatie-eisen per object of beheerobject en een eisendossier met de toetsing.',
    routes: [/^\/eisen(\/|$)/] },
  { id: 'ecologie', naam: 'Flora en fauna', groep: 'Specialistisch',
    uitleg: 'Ecologische vrijgaven per object, verplicht te stellen per werkpakket.',
    routes: [/^\/vrijgaven(\/|$)/, /^\/m\/vrijgave(n)?(\/|$)/] },
  { id: 'bvc', naam: 'Boomveiligheid (BVC)', groep: 'Specialistisch',
    uitleg: 'Boomveiligheidscontrole volgens de richtlijn, met maatregelen, termijnen en exacte locatie.',
    routes: [/^\/bvc\//, /^\/m\/bvc(\/|$)/] },
  { id: 'stowa', naam: 'Waterkeringen (STOWA)', groep: 'Specialistisch',
    uitleg: 'Inspectie van waterkeringen volgens de STOWA-inspectiewijzer en de Digigids.',
    routes: [/^\/stowa\//, /^\/m\/stowa(\/|$)/] },
];

export const PER_ID = new Map(FUNCTIES.map((f) => [f.id, f]));

/**
 * Wat er in de app verdwijnt als een functie uit staat: links naar de pagina's van de functie (overal: menu, tabbladen,
 * tegels, knoppen) en elementen met data-fn="<id>". Zo hoeft niet elke plek in de app zelf te controleren.
 */
export const VERBERG = {
  planning: ['a[href^="#/planning"]', '[data-nav="planning"]'],
  afroep: ['a[href*="/afroep"]'],
  hoeveelheden: [],
  storingen: ['a[href^="#/storing"]', 'a[href^="#/m/storing"]', 'a[href^="#/m/melding"]'],
  koppelschema: ['a[href^="#/koppelschema"]', 'a[href^="#/doorzetten"]'],
  scope: ['a[href^="#/objecten/scope"]', '#uitscope', '#sel-scope'],
  decompositie: ['a[href^="#/decompositie"]'],
  areaal: ['a[href^="#/objecten/areaal"]'],
  eisen: ['a[href^="#/eisen"]'],
  ecologie: ['a[href^="#/vrijgave"]', 'a[href^="#/m/vrijgave"]', '[data-nav="vrijgaven"]'],
  bvc: ['a[href^="#/bvc"]', 'a[href^="#/m/bvc"]'],
  stowa: ['a[href^="#/stowa"]', 'a[href^="#/m/stowa"]'],
};

/** CSS die de onderdelen van uitgeschakelde functies verbergt (leeg als alles aan staat). */
export function verbergCss(project) {
  const sel = uit(project).flatMap((f) => [...(VERBERG[f.id] ?? []), `[data-fn~="${f.id}"]`]);
  return sel.length ? `${sel.join(',\n')} { display: none !important; }` : '';
}

/** Staat een functie aan in dit project? Onbekende keuze = aan (oude projecten hebben alles aan). */
export function aan(project, id) {
  return project?.functies?.[id] !== false;
}

/** De keuze zoals hij wordt bewaard: elke functie expliciet aan (true) of uit (false). */
export function keuze(lijst) {
  const set = new Set(lijst);
  return Object.fromEntries(FUNCTIES.map((f) => [f.id, set.has(f.id)]));
}

/** Startkeuzes bij een nieuw project. */
export const VOORKEUZES = {
  basis: { naam: 'Basis', uitleg: 'Alleen de basis. Uitgebreide functies zet je later aan als je ze nodig hebt.', aan: [] },
  beheer: { naam: 'Beheer en onderhoud', uitleg: 'Basis plus planning, werk op afroep, storingenregister, koppelschema, scopebeheer en areaalverschillen.', aan: ['planning', 'storingen', 'koppelschema', 'scope', 'afroep', 'areaal'] },
  alles: { naam: 'Alles', uitleg: 'Alle functies aan.', aan: FUNCTIES.map((f) => f.id) },
};

/** Welke voorkeuze past precies bij deze keuze ('' als het een eigen samenstelling is). */
export function voorkeuzeVan(project) {
  const aanNu = FUNCTIES.filter((f) => aan(project, f.id)).map((f) => f.id).sort().join(',');
  return Object.entries(VOORKEUZES).find(([, v]) => [...v.aan].sort().join(',') === aanNu)?.[0] ?? '';
}

/** De functie waar een pad bij hoort (of null). */
export function voorPad(pad) {
  return FUNCTIES.find((f) => f.routes.some((re) => re.test(pad))) ?? null;
}

/** Functies die uit staan in dit project. */
export function uit(project) {
  return FUNCTIES.filter((f) => !aan(project, f.id));
}
