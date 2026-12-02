// Keuzelijsten voor civieltechnische objecten, bouwdelen en gebreken.

export const OBJECTTYPEN = [
  'Brug (vast)', 'Brug (beweegbaar)', 'Viaduct', 'Fietsbrug / voetgangersbrug', 'Tunnel / onderdoorgang',
  'Duiker', 'Sluis', 'Gemaal', 'Stuw', 'Kademuur / damwand', 'Steiger', 'Geluidsscherm',
  'Keermuur', 'Wegvak', 'Fietspad', 'Riolering', 'Dijk / kering', 'Portaal / bewegwijzering',
  'Groenvak', 'Verhardingsvak', 'Watergang / oever', 'Speelplek', 'Boom', 'Gesloten beplanting', 'Overig',
];

export const MATERIALEN = [
  'Gewapend beton', 'Voorgespannen beton', 'Staal', 'Hout', 'Metselwerk', 'Kunststof',
  'Asfalt', 'Elementenverharding', 'Composiet', 'Gemengd', 'Overig',
];

export const INSPECTIESOORTEN = [
  'Visuele inspectie', 'Conditiemeting NEN 2767', 'Schouw', 'Nadere / specialistische inspectie',
  'Inspectie na incident / calamiteit', 'Oplevering', 'Duikinspectie', 'Boomveiligheidscontrole',
  'Inspectie waterkering (STOWA)',
];

export const BOUWDELEN = [
  'Landhoofd', 'Tussensteunpunt / pijler', 'Fundering', 'Oplegging', 'Hoofdligger', 'Dwarsdrager',
  'Rijvloer / brugdek', 'Voegovergang', 'Leuning / balustrade', 'Geleiderail / barrier', 'Schampkant',
  'Slijtlaag / wegdek', 'Afwatering / goten', 'Conservering / coating', 'Damwand', 'Deksloof',
  'Remmingwerk', 'Bewegingswerk', 'Wand / vleugelwand', 'Taludbekleding', 'Verlichting', 'Overig',
];

export const GEBREKEN = [
  'Scheurvorming', 'Afgespatten beton', 'Betonrot / wapeningscorrosie', 'Kale wapening', 'Uitloging / kalkuitbloei',
  'Corrosie staal', 'Coatingschade', 'Houtrot', 'Aantasting door schimmels / insecten', 'Vervorming / doorbuiging',
  'Zetting', 'Ontgronding / uitspoeling', 'Lekkage', 'Vervuiling / begroeiing', 'Loszittende onderdelen',
  'Ontbrekende onderdelen', 'Aanrijschade', 'Graffiti / vandalisme', 'Rafeling / spoorvorming', 'Voegschade',
  'Verstopping afwatering', 'Overig',
];

export const WEER = ['Droog', 'Bewolkt', 'Lichte regen', 'Regen', 'Vorst', 'Sneeuw', 'Harde wind', 'Mist'];

/** Standaardlijst werksoorten; per project aan te passen bij het inrichten (zie werksoorten.js). */
export const WERKSOORTEN = [
  'Klein onderhoud', 'Reparatie', 'Reiniging', 'Groenonderhoud', 'Conserveren / schilderen', 'Vervangen onderdeel',
  'Voegen / kitwerk', 'Afwatering vrijmaken', 'Graffiti verwijderen', 'Storing verholpen', 'Calamiteit / noodmaatregel',
  'Overig',
];
