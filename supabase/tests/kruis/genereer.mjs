// Willekeurige werkpakketten + registraties; verwachte status per ronde × object volgens de app (pakketten.js).
import { writeFileSync } from 'node:fs';
import { rondesVan, rondeView, voortgang, objectStatus, voortgangRegel } from '../../../js/pakketten.js';

let zaad = Number(process.argv[2] ?? 1);
const rnd = () => { zaad = (zaad * 1103515245 + 12345) % 2147483648; return zaad / 2147483648; };
const kies = (a) => a[Math.floor(rnd() * a.length)];
const kans = (p) => rnd() < p;
const sub = (a) => a.filter(() => kans(0.5));
const datum = () => `2026-0${1 + Math.floor(rnd() * 9)}-${String(1 + Math.floor(rnd() * 28)).padStart(2, '0')}`;

const projecten = [];
const objecten = [];
const pakketten = [];
const werk = [];
const insp = [];
const over = [];
const verwacht = {};
const MAP = { gedaan: 'uitgevoerd', nietnodig: 'niet_nodig' };

for (let pi = 0; pi < 6; pi++) {
  const prid = `kx${pi}`;
  const regel = { afgekeurd: kies(['telt', 'teDoen']), ingediend: kies(['telt', 'wacht']), afgekeurdKleur: kans(0.5) };
  projecten.push({ id: prid, data: { naam: `Kruis ${pi}`, voortgangRegel: regel } });
  const objs = Array.from({ length: 8 }, (_, i) => `${prid}-o${i}`);
  for (const [i, o] of objs.entries()) objecten.push({ id: o, project_id: prid, verwijderd: i === 7, data: { code: `C${i}`, naam: `Obj ${i}`, type: 'Duiker' } });
  for (let k = 0; k < 6; k++) {
    const id = `${prid}-wp${k}`;
    const soort = kans(0.35) ? 'inspectie' : 'werk';
    const afroep = kans(0.15);
    const pobj = sub(objs).concat(kans(0.2) ? ['bestaat-niet'] : []);
    const posten = soort === 'werk' && kans(0.35) ? [{ id: 'p1', omschrijving: 'm2', hoeveelheid: kies([5, 10, 20]), eenheid: 'm2' }, ...(kans(0.4) ? [{ id: 'p2', hoeveelheid: 3 }] : [])] : [];
    const aantal = afroep ? Math.floor(rnd() * 3) : kies([0, 1, 2, 3]);
    const rondes = Array.from({ length: aantal }, (_, n) => {
      const r = { id: `${id}-r${n}`, nummer: n + 1, naam: `Ronde ${n + 1}`, soort: kans(0.85) ? soort : (soort === 'werk' ? 'inspectie' : 'werk'), status: kies(['gepland', 'actief', 'afgerond']), start: datum(), eind: datum() };
      if (kans(0.3)) r.objectIds = sub(objs);
      if (kans(0.1)) r.herstel = { koppelingId: 'k1', items: pobj.slice(0, 2).map((o, j) => ({ werkpuntId: `wp${j}`, objectId: o })) };
      else if (kans(0.1)) r.herstel = { bronPakketId: 'x', items: [{ objectId: objs[0] }] };
      return r;
    });
    const uitScope = {};
    for (const o of pobj) if (kans(0.15)) uitScope[o] = { per: datum(), blijft: rondes.filter(() => kans(0.4)).map((r) => r.id), wacht: [] };
    const p = { id, projectId: prid, code: `WP-${pi}-${k}`, naam: `Pakket ${k}`, soort, planning: afroep ? 'afroep' : 'gepland', objecten: pobj, rondes, uitScope,
      ...(posten.length ? { posten, voortgangOp: kans(0.7) ? 'hoeveelheid' : 'objecten' } : {}) };
    pakketten.push(p);
    for (const r of rondesVan(p)) {
      for (const o of new Set([...pobj, ...objs.slice(0, 2)])) {
        const n = kies([0, 0, 1, 1, 2, 3]);
        for (let j = 0; j < n; j++) {
          const b = kans(0.6) ? undefined : { status: kies(['goedgekeurd', 'ingediend', 'afgekeurd']), ingediendOp: `${datum()}T10:00:00Z` };
          const basis = { id: `${prid}-reg${werk.length + insp.length}`, projectId: prid, werkpakketId: id, rondeId: r.id === 'standaard' ? (kans(0.5) ? '' : 'standaard') : r.id, objectId: o, datum: datum(), ...(b ? { beoordeling: b } : {}) };
          if (kans(0.5)) werk.push({ ...basis, verwijderd: kans(0.1), uitvoerder: kies(['Ploeg A', 'Ploeg B']), uren: kies(['2', '1,5', '']), ...(kans(0.3) ? { gereed: false } : {}), ...(posten.length ? { hoeveelheden: { p1: kies([0, 2, 5, 10]), p2: kies([0, 3]) } } : {}) });
          else insp.push({ ...basis, verwijderd: kans(0.1), status: kies(['afgerond', 'afgerond', 'concept']), inspecteur: 'Jan', gebreken: [] });
        }
        if (kans(0.2)) over.push({ id: `${id}:${r.id}:${o}`, projectId: prid, pakketId: id, rondeId: r.id === 'standaard' ? '' : r.id, objectId: o, reden: 'Niet bereikbaar', op: datum(), verwijderd: kans(0.15) });
      }
    }
  }
}

// Verwacht (zoals de app): per ronde de view, voortgang met bestaande objecten, status per object.
const bestaand = objecten.filter((o) => !o.verwijderd).map((o) => o.id);
const levend = (x) => x.filter((r) => !r.verwijderd);
for (const p of pakketten) {
  const regel = voortgangRegel(projecten.find((x) => x.id === p.projectId).data);
  for (const r of rondesVan(p)) {
    const v = rondeView(p, r);
    const vg = voortgang(v, { werkzaamheden: levend(werk), inspecties: levend(insp), overgeslagen: levend(over), objectIds: bestaand, regel });
    for (const oid of new Set(v.objecten)) {
      if (!bestaand.includes(oid)) continue;
      const st = objectStatus(vg, oid);
      verwacht[`${p.id}|${r.id}|${oid}`] = MAP[st] ?? st;
    }
  }
}

const rijen = (tabel, lijst, pid = (x) => x.projectId) => lijst.map(({ verwijderd = false, ...x }) => ({ tabel, id: x.id, project_id: tabel === 'objecten' || tabel === 'projecten' ? x.project_id : pid(x), verwijderd, data: x.data ?? x }));
const uit = [
  ...projecten.map((p) => ({ tabel: 'projecten', id: p.id, data: p.data })),
  ...objecten.map((o) => ({ tabel: 'objecten', id: o.id, project_id: o.project_id, verwijderd: o.verwijderd, data: o.data })),
  ...rijen('werkpakketten', pakketten), ...rijen('werkzaamheden', werk), ...rijen('inspecties', insp), ...rijen('overgeslagen', over),
];
writeFileSync(process.argv[3], JSON.stringify({ rijen: uit, verwacht }));
console.log(`${pakketten.length} pakketten, ${werk.length} werk, ${insp.length} inspecties, ${over.length} overgeslagen, ${Object.keys(verwacht).length} verwachte regels`);
