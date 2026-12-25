// lib/chem/groups.js: the functional groups of a molecule, named.
//
// Each atom that makes a group what it is belongs to one group only: the OH of an acid is no alcohol. The larger groups
// take their atoms first.

const HALIDE = { F: 'fluoride', Cl: 'chloride', Br: 'bromide', I: 'iodide' };

/** [{ name, atoms }] over a Molecule, in the order they were looked for: rings last. */
export function functionalGroups(m) {
    const { atoms, near } = m, out = [], used = new Set();
    const el = (i) => atoms[i].el, free = (i) => !used.has(i), h = (i) => atoms[i].h, q = (i) => atoms[i].charge;
    const single = (i) => near[i].filter((n) => n.bond.order === 1).map((n) => n.to), double = (i, e) => near[i].filter((n) => n.bond.order === 2 && el(n.to) === e).map((n) => n.to), triple = (i, e) => near[i].filter((n) => n.bond.order === 3 && el(n.to) === e).map((n) => n.to);
    const others = (i, but) => near[i].map((n) => n.to).filter((x) => x !== but), ring = (a, b) => { const x = m.bond(a, b); return !!x && m.inRing(x); };
    const aromatic = (i) => atoms[i].aromatic, name = (what, ...list) => { list.forEach((i) => used.add(i)); out.push({ name: what, atoms: list }); };
    const ofEl = (e) => atoms.filter((a) => a.el === e).map((a) => a.i);
    const isAcyl = (i, but = -1) => el(i) === 'C' && i !== but && double(i, 'O').length > 0;

    // Sulfur and phosphorus with their oxygens.
    for (const s of ofEl('S')) {
        const o = double(s, 'O');
        if (o.length === 2) {
            const oh = single(s).filter((x) => el(x) === 'O'), n = single(s).filter((x) => el(x) === 'N');
            if (oh.length >= 2) name(oh.some((x) => others(x, s).length) ? 'sulfate ester' : 'sulfate', s, ...o, ...oh); else if (oh.length) name(q(oh[0]) < 0 ? 'sulfonate' : h(oh[0]) ? 'sulfonic acid' : 'sulfonate ester', s, ...o, oh[0]);
            else if (n.length) name('sulfonamide', s, ...o, ...n.filter(free)); else name('sulfone', s, ...o);
        } else if (o.length === 1 && single(s).length === 2) name('sulfoxide', s, ...o);
    }
    for (const p of ofEl('P')) { const o = double(p, 'O'), so = single(p).filter((x) => el(x) === 'O'); if (o.length && so.length === 3) name(so.some((x) => others(x, p).length) ? 'phosphate ester' : 'phosphate', p, ...o, ...so.filter(free)); else if (o.length && so.length) name('phosphonate', p, ...o, ...so.filter(free)); else if (!o.length) name('phosphine', p); }
    // Nitrogen with oxygen or itself.
    for (const n of ofEl('N')) {
        if (!free(n) || aromatic(n)) continue;
        const o = double(n, 'O'), so = single(n).filter((x) => el(x) === 'O');
        if (o.length === 2 || (o.length === 1 && so.some((x) => q(x) < 0))) { const list = [...o, ...so.filter((x) => q(x) < 0)]; name(single(n).some((x) => el(x) === 'O' && q(x) === 0) ? 'nitrate ester' : 'nitro group', n, ...list); continue; }
        if (o.length) { name('nitroso group', n, ...o); continue; }
        const nn = double(n, 'N').filter(free);
        if (nn.length === 2 || (nn.length && nn.some((x) => double(x, 'N').length === 2))) { const mid = nn.length === 2 ? n : nn.find((x) => double(x, 'N').length === 2); name('azide', mid, ...double(mid, 'N')); continue; }
        if (nn.length && single(n).some((x) => el(x) === 'C') && single(nn[0]).some((x) => el(x) === 'C')) name('azo group', n, nn[0]);
    }
    for (const c of ofEl('C')) {
        const n = triple(c, 'N');
        if (n.length) { name('nitrile', c, n[0]); continue; }
        const o = double(c, 'O'), dn = double(c, 'N'), ds = double(c, 'S');
        if (o.length === 1 && dn.length === 1) name('isocyanate', c, o[0], dn[0]); else if (ds.length === 1 && dn.length === 1) name('isothiocyanate', c, ds[0], dn[0]);
    }
    // Carbonyls: first those that share an atom between two of them.
    for (const x of [...ofEl('O'), ...ofEl('N')]) {
        if (!free(x) || aromatic(x)) continue;
        const acyl = single(x).filter((c) => isAcyl(c) && free(c) && !single(c).some((y) => y !== x && (el(y) === 'O' || el(y) === 'N')));
        if (acyl.length === 2) name(el(x) === 'O' ? 'anhydride' : 'imide', x, ...acyl.flatMap((c) => [c, ...double(c, 'O')]));
    }
    for (const c of ofEl('C')) {
        const o = double(c, 'O');
        if (o.length !== 1 || !free(c) || !free(o[0])) continue;
        const so = single(c).filter((x) => el(x) === 'O' && free(x)), n = single(c).filter((x) => el(x) === 'N' && free(x)), s = single(c).filter((x) => el(x) === 'S'), hal = single(c).filter((x) => HALIDE[el(x)]);
        if (aromatic(c)) continue;   // part of a ring such as pyridone's
        if (so.length === 2) name('carbonate', c, o[0], ...so); else if (so.length && n.length) name(h(so[0]) || q(so[0]) < 0 ? 'carbamic acid' : 'carbamate', c, o[0], so[0], n[0]);
        else if (n.length === 2) name('urea', c, o[0], ...n); else if (so.length) {
            const x = so[0];
            name(q(x) < 0 ? 'carboxylate' : h(x) ? 'carboxylic acid' : ring(c, x) ? 'lactone' : 'ester', c, o[0], x);
        } else if (n.length) name(ring(c, n[0]) ? 'lactam' : 'amide', c, o[0], n[0]); else if (hal.length) name(`acyl ${HALIDE[el(hal[0])]}`, c, o[0], hal[0]);
        else if (s.length) name('thioester', c, o[0], s[0]); else if (h(c)) name('aldehyde', c, o[0]); else name('ketone', c, o[0]);
    }
    // Two oxygens on one carbon, neither of them a carbonyl's.
    for (const c of ofEl('C')) {
        const o = single(c).filter((x) => el(x) === 'O' && free(x) && !aromatic(x));
        if (o.length !== 2 || near[c].some((n) => n.bond.order > 1)) continue;
        const oh = o.filter((x) => h(x)).length;
        name(oh === 2 ? 'geminal diol' : oh ? 'hemiacetal' : 'acetal', c, ...o);
    }
    for (const o of ofEl('O')) {
        if (!free(o) || aromatic(o)) continue;
        const n = single(o), oo = n.find((x) => el(x) === 'O' && free(x));
        if (oo !== undefined) { name(h(o) || h(oo) ? 'hydroperoxide' : 'peroxide', o, oo); continue; }
        if (n.length === 1 && el(n[0]) === 'N' && double(n[0], 'C').length) { name('oxime', o, n[0], double(n[0], 'C')[0]); continue; }
        if (n.length === 1 && el(n[0]) === 'C') {
            const c = n[0];
            if (q(o) < 0) name(aromatic(c) ? 'phenolate' : 'alkoxide', o); else if (aromatic(c)) name('phenol', o); else if (double(c, 'C').length) name('enol', o);
            else name(`${['primary', 'primary', 'secondary', 'tertiary'][others(c, o).filter((x) => el(x) === 'C').length]} alcohol`, o);
        } else if (n.length === 2 && n.every((x) => el(x) === 'C')) name(m.rings.some((r) => r.length === 3 && r.includes(o)) ? 'epoxide' : 'ether', o);
    }
    for (const n of ofEl('N')) {
        if (!free(n) || aromatic(n)) continue;
        const c = double(n, 'C');
        if (c.length) { const more = single(c[0]).filter((x) => el(x) === 'N' && free(x) && !aromatic(x)); name(more.length === 2 ? 'guanidine' : more.length ? 'amidine' : 'imine', n, c[0], ...more); }
    }
    for (const n of ofEl('N')) {
        if (!free(n) || aromatic(n)) continue;
        const c = single(n).filter((x) => el(x) === 'C');
        if (single(n).some((x) => el(x) === 'N' && free(x))) { name('hydrazine', n, single(n).find((x) => el(x) === 'N' && free(x))); continue; }
        if (!c.length || c.length !== near[n].length) continue;
        const kind = c.length === 4 ? 'quaternary ammonium' : `${['', 'primary', 'secondary', 'tertiary'][c.length]} ${c.some(aromatic) ? 'aromatic amine' : 'amine'}`;
        name(q(n) > 0 && c.length < 4 ? `${kind} (protonated)` : kind, n);
    }
    for (const s of ofEl('S')) {
        if (!free(s) || aromatic(s)) continue;
        const n = single(s), ss = n.find((x) => el(x) === 'S' && free(x));
        if (ss !== undefined) name('disulfide', s, ss); else if (n.length === 1 && el(n[0]) === 'C') name(q(s) < 0 ? 'thiolate' : 'thiol', s); else if (n.length === 2) name('sulfide', s); else if (double(s, 'C').length) name('thioketone', s, double(s, 'C')[0]);
    }
    for (const a of atoms) if (HALIDE[a.el] && free(a.i) && near[a.i].length) name(`${aromatic(near[a.i][0].to) ? 'aryl' : 'alkyl'} ${HALIDE[a.el]}`, a.i);
    for (const b of m.bonds) if (el(b.a) === 'C' && el(b.b) === 'C' && !b.aromatic && !(aromatic(b.a) && aromatic(b.b)) && b.order > 1) name(b.order === 2 ? 'alkene' : 'alkyne', b.a, b.b);
    for (const r of m.rings) if (r.every(aromatic)) out.push({ name: ringName(r.map((i) => atoms[i])), atoms: r });
    return out;
}

/** The name of an aromatic ring by what stands in it, wherever one begins to count. */
function ringName(ring) {
    const word = ring.map((a) => a.el).join(' '), names = {
        6: [['C C C C C C', 'benzene ring'], ['N C C C C C', 'pyridine ring'], ['N C N C C C', 'pyrimidine ring'], ['N C C N C C', 'pyrazine ring'], ['N N C C C C', 'pyridazine ring'], ['N C N C N C', 'triazine ring']],
        5: [['N C C C C', 'pyrrole ring'], ['O C C C C', 'furan ring'], ['S C C C C', 'thiophene ring'], ['N C N C C', 'imidazole ring'], ['N N C C C', 'pyrazole ring'], ['O C N C C', 'oxazole ring'], ['S C N C C', 'thiazole ring'], ['O N C C C', 'isoxazole ring'], ['N N N C C', '1,2,3-triazole ring'], ['N N C N C', '1,2,4-triazole ring'], ['N N N N C', 'tetrazole ring']],
    }[ring.length] || [];
    const turns = (w) => { const l = w.split(' '); return l.flatMap((_, i) => { const t = [...l.slice(i), ...l.slice(0, i)]; return [t.join(' '), t.slice().reverse().join(' ')]; }); };
    const hit = names.find(([w]) => turns(w).includes(word));
    return hit ? hit[1] : ring.every((a) => a.el === 'C') ? 'aromatic ring' : 'heteroaromatic ring';
}

/** 'ester, carboxylic acid, benzene ring', with a number before what is there more than once. */
export function groupNames(m) {
    const n = new Map();
    for (const g of functionalGroups(m)) n.set(g.name, (n.get(g.name) || 0) + 1);
    return [...n].map(([name, k]) => (k > 1 ? `${k} x ${name}` : name)).join(', ');
}
