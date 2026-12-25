// lib/chem/space.js: a molecule in space, its hydrogens with it, in angstroms.
//
//     inSpace(smiles('CCO'))   // { atoms: [{ el, at, of }], bonds, fair, why }
//
// Lengths and angles are the usual ones of each kind of bond and atom. Atoms not joined keep off each other, flat groups are kept
// flat, and hands and sides are kept as they are given. The best of a few starts is taken. It is one shape the molecule can
// have, by rules of thumb: not the one of least energy, and nothing here is an energy in kJ/mol.

import { aromatized } from './same.js';
import { place, sideMarks } from './layout.js';
import { wedgesOf } from './skeletal.js';

const RADIUS = { H: 0.32, B: 0.84, C: 0.76, N: 0.71, O: 0.66, F: 0.6, Si: 1.11, P: 1.07, S: 1.04, Cl: 1.01, Se: 1.2, Br: 1.18, I: 1.38, Li: 1.28, Na: 1.66, K: 2.03, Mg: 1.41 };
const ROOM = { H: 1.1, B: 1.9, C: 1.7, N: 1.55, O: 1.52, F: 1.47, Si: 2.1, P: 1.8, S: 1.8, Cl: 1.75, Se: 1.9, Br: 1.85, I: 1.98 };
const RAD = Math.PI / 180, r3 = (v) => Math.round(v * 1e4) / 1e4;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** (a-p) . ((b-p) x (d-p)): below 0 where a, b, d go round against the clock seen from p. */
const volume = (p, a, b, d) => dot(sub(a, p), cross(sub(b, p), sub(d, p)));

export const bondLength = (a, b, order = 1, aromatic = false) => ((RADIUS[a] || 1.4) + (RADIUS[b] || 1.4)) * (aromatic ? 0.915 : { 2: 0.875, 3: 0.785 }[order] || 1);

/** The atoms with all hydrogens, and what holds them: lists of terms for the search. */
function build(m) {
    const atoms = m.atoms.map((a) => ({ el: a.el, of: a.i })), bonds = m.bonds.map((b) => ({ a: b.a, b: b.b, order: b.order, aromatic: !!b.aromatic })), hs = m.atoms.map(() => []);
    for (const a of m.atoms) for (let k = 0; k < a.h; k++) { hs[a.i].push(atoms.length); bonds.push({ a: a.i, b: atoms.length, order: 1, aromatic: false }); atoms.push({ el: 'H', of: a.i }); }
    const n = atoms.length, near = atoms.map(() => []);
    for (const b of bonds) { b.long = bondLength(atoms[b.a].el, atoms[b.b].el, b.order, b.aromatic); near[b.a].push({ to: b.b, b }); near[b.b].push({ to: b.a, b }); }
    const rings = m.rings, el = (i) => atoms[i].el, twice = (i) => near[i].filter((x) => x.b.order === 2 && !x.b.aromatic).length, arom = (i) => i < m.atoms.length && m.atoms[i].aromatic;
    const heavy = (i) => ['S', 'P', 'Si', 'Se', 'Cl', 'Br', 'I'].includes(el(i)) && !arom(i), plain = (i) => !heavy(i) && (arom(i) || twice(i) === 1);
    const flat = atoms.map((_, i) => near[i].length > 1 && (plain(i) || (near[i].length === 3 && (el(i) === 'B' || (el(i) === 'C' && m.atoms[i].charge > 0) || (el(i) === 'N' && !m.atoms[i].charge && near[i].some((x) => plain(x.to)))))));
    const angleOf = (i) => { const k = near[i].length; if (!heavy(i) && (twice(i) > 1 || near[i].some((x) => x.b.order === 3))) return 180; if (flat[i]) return 120; return k >= 4 ? 109.47 : heavy(i) ? (k === 3 ? 104 : 100) : el(i) === 'O' ? (near[i].some((x) => plain(x.to)) ? 117 : 109) : el(i) === 'N' ? 108.5 : k === 3 ? 112 : 109.47; };
    const spring = [], joined = new Set(), key = (a, b) => (a < b ? a * n + b : b * n + a);
    for (const b of bonds) { spring.push([b.a, b.b, b.long, 100]); joined.add(key(b.a, b.b)); }
    for (let i = 0; i < n; i++) {
        const l = near[i], base = angleOf(i), pairs = [];
        for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) { const small = rings.filter((r) => r.includes(i) && r.includes(l[a].to) && r.includes(l[b].to)).reduce((s, r) => Math.min(s, r.length), 99); pairs.push({ a: l[a], b: l[b], deg: small < 5 ? 180 - 360 / small : small === 5 ? (flat[i] ? 108 : 104) : small === 6 && flat[i] ? 120 : null }); }
        const said = pairs.filter((p) => p.deg !== null), tight = Math.min(...said.map((p) => p.deg));
        for (const p of pairs) {
            const deg = p.deg ?? (!said.length || base === 180 ? base : flat[i] ? (360 - said.reduce((s, q) => s + q.deg, 0)) / (pairs.length - said.length) : tight < 80 ? 118 : tight < 100 ? 114 : tight < 106 ? 111 : base);
            if (joined.has(key(p.a.to, p.b.to))) continue;
            joined.add(key(p.a.to, p.b.to));
            const x = p.a.b.long, y = p.b.b.long;
            spring.push([p.a.to, p.b.to, Math.sqrt(x * x + y * y - 2 * x * y * Math.cos(deg * RAD)), p.deg === null && said.length ? 14 : 25]);
        }
    }
    // Volumes that are to be nothing (flat), or on one side (hands): [p, a, b, d, sign, target, stiffness].
    const vol = [];
    for (let i = 0; i < n; i++) if (flat[i] && near[i].length === 3) vol.push([i, ...near[i].map((x) => x.to), 0, 0, 4]);
    const carbonyl = (i) => el(i) === 'C' && near[i].some((x) => x.b.order === 2 && el(x.to) === 'O');
    for (const b of bonds) {
        const stiff = (b.order === 2 || b.aromatic) && !heavy(b.a) && !heavy(b.b) ? 1.5 : [[b.a, b.b], [b.b, b.a]].some(([c, x]) => carbonyl(c) && (el(x) === 'O' || (el(x) === 'N' && flat[x]))) && !rings.some((r) => r.length < 6 && r.includes(b.a) && r.includes(b.b)) ? 0.6 : 0;
        if (stiff && twice(b.a) < 2 && twice(b.b) < 2) for (const x of near[b.a]) for (const y of near[b.b]) if (x.to !== b.b && y.to !== b.a && x.to !== y.to) vol.push([b.a, x.to, b.b, y.to, 0, 0, stiff]);
    }
    const hands = [];
    for (const c of m.atoms) if (c.turn && c.order.length === 4 && near[c.i].length === 4) {
        const l = c.order.map((x) => (x < 0 ? hs[c.i][0] : x)), size = l.reduce((s, x) => s * near[c.i].find((k) => k.to === x).b.long, 1) ** 0.75;
        hands.push(l); vol.push([...l, c.turn === '@' ? -1 : 1, 1.2 * size, 5]);
        hands[hands.length - 1].sign = c.turn === '@' ? -1 : 1;
    }
    const sides = sideMarks(m).filter((s) => !m.rings.some((r) => r.length < 8 && r.includes(s.a) && r.includes(s.b)));
    for (const s of sides) {
        const x = near[s.a].find((k) => k.to === s.x).b.long, y = near[s.b].find((k) => k.to === s.y).b.long, d = m.bond(s.a, s.b), l = bondLength(el(s.a), el(s.b), 2, d.aromatic), along = l + 0.5 * (x + y), up = Math.sqrt(3) / 2 * (s.same ? y - x : y + x);
        spring.push([s.x, s.y, Math.hypot(along, up), 12]); joined.add(key(s.x, s.y));
    }
    const apart = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (!joined.has(key(i, j))) apart.push([i, j, 0.9 * ((ROOM[el(i)] || 2) + (ROOM[el(j)] || 2))]);
    return { atoms, bonds, near, hs, spring, vol, apart, hands, sides, flat };
}

/** One way down from a start: positions x (flat list), and what is left amiss. */
function settle(t, x, rounds) {
    const n = x.length, f = new Float64Array(n), v = new Float64Array(n), one = Int32Array.from(t.apart, (p) => 3 * p[0]), two = Int32Array.from(t.apart, (p) => 3 * p[1]), room = Float64Array.from(t.apart, (p) => p[2] * p[2]);
    let dt = 0.02, mix = 0.1, good = 0, energy = 0;
    const at = (i) => [x[3 * i], x[3 * i + 1], x[3 * i + 2]], push = (i, g, k) => { f[3 * i] += k * g[0]; f[3 * i + 1] += k * g[1]; f[3 * i + 2] += k * g[2]; };
    for (let round = 0; round < rounds; round++) {
        f.fill(0); energy = 0;
        for (const [i, j, want, k] of t.spring) { const a = 3 * i, b = 3 * j, dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-3, e = d - want, g = -2 * k * e / d; energy += k * e * e; f[a] += g * dx; f[a + 1] += g * dy; f[a + 2] += g * dz; f[b] -= g * dx; f[b + 1] -= g * dy; f[b + 2] -= g * dz; }
        for (let k = 0; k < room.length; k++) {
            const a = one[k], b = two[k], r2 = room[k], dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2], d2 = Math.max(0.3 * r2, dx * dx + dy * dy + dz * dz);
            if (d2 > 6 * r2) continue;
            const q = r2 / d2, e = 0.5 * q * q * q, g = 6 * e / d2;
            energy += e; f[a] += g * dx; f[a + 1] += g * dy; f[a + 2] += g * dz; f[b] -= g * dx; f[b + 1] -= g * dy; f[b + 2] -= g * dz;
        }
        for (const [p, a, b, d, sign, target, k] of t.vol) {
            const P = at(p), A = sub(at(a), P), B = sub(at(b), P), D = sub(at(d), P), V = dot(A, cross(B, D)), off = sign ? Math.min(0, sign * V - target) * sign : V;
            if (!off) continue;
            energy += k * off * off;
            const ga = cross(B, D), gb = cross(D, A), gd = cross(A, B), g = -2 * k * off;
            push(a, ga, g); push(b, gb, g); push(d, gd, g); push(p, [ga[0] + gb[0] + gd[0], ga[1] + gb[1] + gd[1], ga[2] + gb[2] + gd[2]], -g);
        }
        // Fast inertial relaxation: on while it goes down, halted and slower where it goes up.
        let power = 0, ff = 0, vv = 0;
        for (let i = 0; i < n; i++) { if (f[i] > 200) f[i] = 200; else if (f[i] < -200) f[i] = -200; power += f[i] * v[i]; ff += f[i] * f[i]; vv += v[i] * v[i]; }
        if (ff < 1e-5 * n) break;
        if (power > 0) { const s = Math.sqrt(vv / ff); for (let i = 0; i < n; i++) v[i] = (1 - mix) * v[i] + mix * s * f[i]; if (++good > 5) { dt = Math.min(0.045, dt * 1.1); mix *= 0.99; } } else { v.fill(0); dt *= 0.5; if (dt < 0.002) dt = 0.002; mix = 0.1; good = 0; }
        for (let i = 0; i < n; i++) { v[i] += dt * f[i]; const s = dt * v[i]; x[i] += s > 0.12 ? 0.12 : s < -0.12 ? -0.12 : s; }
    }
    return energy;
}

/** What is wrong with a shape: { bond (the worst length's miss), hands (that came out the other way), near (pairs much too close) }. */
function faultsOf(t, x) {
    const at = (i) => [x[3 * i], x[3 * i + 1], x[3 * i + 2]], far = (i, j) => Math.hypot(...sub(at(i), at(j)));
    return { bond: Math.max(0, ...t.bonds.map((b) => Math.abs(far(b.a, b.b) - b.long))), hands: t.hands.filter((l) => volume(...l.map(at)) * l.sign <= 0).length, near: t.apart.filter(([i, j, room]) => far(i, j) < 0.62 * room).length };
}

/**
 * The molecule in space: { atoms: [{ el, at: [x, y, z], of }], bonds: [{ a, b, order, aromatic }], fair, why }. The first atoms are
 * the molecule's own, in their order; hydrogens follow, `of` the atom they hang on. Seen along z it lies as `place` draws it.
 * `fair` is false where lengths, hands or room could not all be had, and `why` says which.
 */
export function inSpace(given, { tries = 0 } = {}) {
    const m = aromatized(given), t = build(m), n = t.atoms.length;
    if (n > 400) throw new RangeError(`a molecule of ${n} atoms is too large for a model here`);
    if (!n) return { atoms: [], bonds: [], fair: true, why: '' };
    const pos = place(m), wedges = wedgesOf(m, pos), high = new Map();
    for (const [i, w] of wedges) { const b = m.bonds[i]; high.set(b.a === w.from ? b.b : b.a, w.up ? 0.7 : -0.7); }
    let best = null;
    for (let k = 0; k < (tries || (n < 90 ? 4 : 2)); k++) {
        let s = 9301 * (k + 1);
        const random = () => { s = (s * 48271) % 2147483647; return s / 2147483647 - 0.5; }, x = new Float64Array(3 * n);
        m.atoms.forEach((a, i) => { x[3 * i] = 1.4 * pos[i][0] + 0.1 * random(); x[3 * i + 1] = 1.4 * pos[i][1] + 0.1 * random(); x[3 * i + 2] = (pos.depth[i] !== undefined ? 1.2 * pos.depth[i] : high.get(i) || 0) + (t.flat[i] ? 0.05 : 0.9) * random(); });
        m.atoms.forEach((a, i) => t.hs[i].forEach((h) => { const out = m.near[i].reduce((o, q) => [o[0] + pos[i][0] - pos[q.to][0], o[1] + pos[i][1] - pos[q.to][1]], [0, 0]), l = Math.hypot(...out) || 1; x[3 * h] = x[3 * i] + 0.7 * out[0] / l + 0.9 * random(); x[3 * h + 1] = x[3 * i + 1] + 0.7 * out[1] / l + 0.9 * random(); x[3 * h + 2] = x[3 * i + 2] + (t.flat[i] ? 0.1 : 1.6) * random(); }));
        const energy = settle(t, x, 1100), faults = faultsOf(t, x), cost = energy + 1000 * faults.hands + 50 * faults.near + (faults.bond > 0.12 ? 100 : 0);
        if (!best || cost < best.cost) best = { cost, x, faults };
    }
    const { x, faults } = best, mid = [0, 1, 2].map((c) => t.atoms.reduce((s, _, i) => s + x[3 * i + c], 0) / n);
    const why = [faults.hands ? `${faults.hands === 1 ? 'one centre has' : `${faults.hands} centres have`} the wrong hand` : '', faults.bond > 0.12 ? `a bond is off by ${faults.bond.toFixed(2)} \u00c5` : '', faults.near ? 'atoms stand too close' : ''].filter(Boolean).join(', ');
    return { atoms: t.atoms.map((a, i) => ({ el: a.el, of: a.of, at: [0, 1, 2].map((c) => r3(x[3 * i + c] - mid[c])) })), bonds: t.bonds.map(({ a, b, order, aromatic }) => ({ a, b, order, aromatic })), fair: !why, why };
}
