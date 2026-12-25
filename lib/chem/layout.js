// lib/chem/layout.js: where the atoms of a molecule stand on paper, with bonds of length 1 (y upward).
//
// Rings that share atoms are laid out together: polygons side by side where they share a bond, opposite each other where they
// share one atom, known cages in perspective (cages.js), and other bridged rings as their distances fit best. Everything else is a tree about these: chains
// go in a zigzag, branches share the widest gap about their atom. Then parts are turned over about single bonds while that takes
// atoms further apart, double bonds are given the side their SMILES asks for, and the whole is turned to lie flat.

import { cageOf } from './cages.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], len = (v) => Math.hypot(v[0], v[1]), dist = (a, b) => len(sub(a, b)), angle = (v) => Math.atan2(v[1], v[0]), TAU = 2 * Math.PI;
const turn = (p, t, o = [0, 0]) => { const c = Math.cos(t), s = Math.sin(t), x = p[0] - o[0], y = p[1] - o[1]; return [o[0] + c * x - s * y, o[1] + s * x + c * y]; };
/** p on the other side of the line through a and b. */
const mirror = (p, a, b) => { const d = sub(b, a), v = sub(p, a), k = 2 * (v[0] * d[0] + v[1] * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1); return [a[0] + k * d[0] - v[0], a[1] + k * d[1] - v[1]]; };
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const crosses = (a, b, c, d) => cross(a, b, c) * cross(a, b, d) < -1e-9 && cross(c, d, a) * cross(c, d, b) < -1e-9;

/** The gaps between directions: the widest as { from, wide }. */
function widest(angles) {
    if (!angles.length) return { from: 0, wide: TAU };
    const l = angles.map((a) => ((a % TAU) + TAU) % TAU).sort((a, b) => a - b);
    let best = { from: 0, wide: -1 };
    l.forEach((a, i) => { const wide = i + 1 < l.length ? l[i + 1] - a : l[0] + TAU - a; if (wide > best.wide + 1e-6) best = { from: a, wide }; });
    return best;
}

/** n directions that share the widest gap. */
const spread = (angles, n) => { const g = widest(angles); return Array.from({ length: n }, (_, i) => g.from + g.wide * (i + 1) / (n + 1)); };

/**
 * Positions [x, y] by atom. Where cages are drawn in perspective the list has `depth` (by atom, greater toward the eye; what hangs
 * on a cage is as deep as the corner it hangs on) and `told`, the atoms whose hand the perspective shows.
 */
export function place(m) {
    const pos = new Array(m.atoms.length).fill(null), systems = ringSystems(m), cages = systems.filter((s) => s.cage);
    pos.depth = []; pos.told = new Set(cages.flatMap((s) => [...s.cage.told]));
    for (const { cage } of cages) for (const [a, z] of cage.depth) for (const { to } of m.near[a]) if (!cage.depth.has(to)) pos.depth[to] = z;
    for (const { cage } of cages) for (const [a, z] of cage.depth) pos.depth[a] = z;
    let right = 0;
    for (const piece of m.pieces) {
        const own = placePiece(m, piece, systems.filter((s) => piece.includes(s.atoms[0])));
        const list = piece.map((i) => own.get(i)), x0 = Math.min(...list.map((p) => p[0])), x1 = Math.max(...list.map((p) => p[0])), y = (Math.min(...list.map((p) => p[1])) + Math.max(...list.map((p) => p[1]))) / 2;
        for (const i of piece) pos[i] = [own.get(i)[0] - x0 + right, own.get(i)[1] - y];
        right += x1 - x0 + 1.6;
    }
    return pos;
}

// ---- Rings ----

/** Rings that share atoms, together: [{ atoms, rings, pos: Map }]. */
function ringSystems(m) {
    const left = m.rings.slice(), out = [];
    while (left.length) {
        const rings = [left.shift()], atoms = new Set(rings[0]);
        for (let more = true; more;) { more = false; for (let i = 0; i < left.length; i++) if (left[i].some((a) => atoms.has(a))) { for (const a of left[i]) atoms.add(a); rings.push(...left.splice(i, 1)); more = true; break; } }
        const list = [...atoms];
        const cage = cageOf(m, list, spread);
        out.push({ atoms: list, rings, cage, pos: cage ? cage.pos : polygons(rings) || fitted(m, list, rings) });
    }
    return out;
}
/** A regular polygon on the bond a-b, going round to its left: the places from a on. */
function polygonOn(a, b, n) {
    const out = [a, b], step = TAU / n;
    for (let i = 2; i < n; i++) { const d = turn(sub(out[i - 1], out[i - 2]), step); out.push([out[i - 1][0] + d[0], out[i - 1][1] + d[1]]); }
    return out;
}
/** Each ring as a regular polygon, one after another; null when they do not fit together so. */
function polygons(rings) {
    const pos = new Map(), left = rings.slice().sort((a, b) => sharedWith(b, rings) - sharedWith(a, rings) || a.length - b.length), first = left.shift();
    const flat = (n) => (n % 2 ? [[-0.5, 0], [0.5, 0]] : [[0, 0.5], [0, -0.5]]);
    polygonOn(...flat(first.length), first.length).forEach((p, i) => pos.set(first[i], p));
    while (left.length) {
        const held = left.map((r) => r.filter((a) => pos.has(a)).length), most = Math.max(...held), at = held.findIndex((k) => k === most), [ring] = left.splice(at, 1), n = ring.length;
        if (most === 1) {   // two rings on one atom: opposite each other
            const k = ring.findIndex((a) => pos.has(a)), o = pos.get(ring[k]), r = 0.5 / Math.sin(Math.PI / n), nearby = rings.flatMap((q) => { const i = q.indexOf(ring[k]); return i < 0 || q === ring ? [] : [q[(i + 1) % q.length], q[(i + q.length - 1) % q.length]]; }).filter((a) => pos.has(a));
            const g = widest(nearby.map((a) => angle(sub(pos.get(a), o)))), t = g.from + g.wide / 2, c = [o[0] + r * Math.cos(t), o[1] + r * Math.sin(t)];
            for (let i = 1; i < n; i++) pos.set(ring[(k + i) % n], turn(o, i * TAU / n, c));
            continue;
        }
        const k = ring.findIndex((a, i) => pos.has(a) && pos.has(ring[(i + 1) % n]));
        if (k < 0) return null;
        const a = pos.get(ring[k]), b = pos.get(ring[(k + 1) % n]), inside = [...pos.values()];
        if (Math.abs(dist(a, b) - 1) > 0.05) return null;
        // On the side where the known ones among its own atoms are, or else away from the rings that hold this bond.
        const tries = [polygonOn(a, b, n), polygonOn(b, a, n).map((_, i, l) => l[(n + 1 - i) % n])];
        const fits = tries.filter((t) => t.every((p, i) => { const own = pos.get(ring[(k + i) % n]); return own ? dist(own, p) < 0.12 : inside.every((q) => dist(p, q) > 0.45); }));
        if (!fits.length) return null;
        fits[0].forEach((p, i) => { const x = ring[(k + i) % n]; if (!pos.has(x)) pos.set(x, p); });
    }
    return pos;
}
const sharedWith = (r, rings) => rings.reduce((s, q) => s + (q === r ? 0 : q.filter((a) => r.includes(a)).length), 0);

/** For bridged rings: the best of several starts, each moved until the distances are as near as they can be to what they should be. */
function fitted(m, atoms, rings) {
    const n = atoms.length, id = new Map(atoms.map((a, i) => [a, i])), D = atoms.map((a) => { const far = new Array(n).fill(Infinity), line = [a]; far[id.get(a)] = 0; for (const v of line) for (const { to } of m.near[v]) if (id.has(to) && far[id.get(to)] === Infinity) { far[id.get(to)] = far[id.get(v)] + 1; line.push(to); } return far; });
    const want = D.map((r) => r.map((d) => (d <= 1 ? d : 0.25 + 0.8 * d)));
    for (const r of rings) r.forEach((a, i) => r.forEach((b, j) => { const k = Math.min(Math.abs(i - j), r.length - Math.abs(i - j)); if (k > 1) want[id.get(a)][id.get(b)] = Math.min(want[id.get(a)][id.get(b)], Math.sin(Math.PI * k / r.length) / Math.sin(Math.PI / r.length)); }));
    const bonds = m.bonds.filter((b) => id.has(b.a) && id.has(b.b) && m.inRing(b)).map((b) => [id.get(b.a), id.get(b.b)]);
    // The longest way round goes outside: rings joined over what they share, as far as that stays one ring.
    const outer = rings.slice().sort((a, b) => b.length - a.length)[0], big = rings.reduce((edge, r) => { const next = around(edge, r); return next && next.length > edge.length ? next : edge; }, outer);
    let best = null;
    for (let seed = 0; seed < 14; seed++) {
        let s = 7919 * (seed + 1);
        const random = () => { s = (s * 48271) % 2147483647; return s / 2147483647; }, ring = seed % 2 ? outer : big, R = 0.5 / Math.sin(Math.PI / ring.length);
        const p = atoms.map(() => [(random() - 0.5) * R, (random() - 0.5) * R]);
        ring.forEach((a, i) => { const t = i * TAU / ring.length; p[id.get(a)] = [R * Math.cos(t), R * Math.sin(t)]; });
        for (let round = 0; round < 400; round++) for (let i = 0; i < n; i++) {
            let x = 0, y = 0, w = 0;
            for (let j = 0; j < n; j++) { if (i === j) continue; const d = dist(p[i], p[j]) || 1e-3, t = want[i][j], k = t === 1 ? 6 : 1 / (t * t); x += k * (p[j][0] + t * (p[i][0] - p[j][0]) / d); y += k * (p[j][1] + t * (p[i][1] - p[j][1]) / d); w += k; }
            p[i] = [x / w, y / w];
        }
        let cost = 0;
        for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) { const d = dist(p[i], p[j]); cost += (want[i][j] === 1 ? 6 : 0.5) * (d - want[i][j]) ** 2 + (d < 0.6 ? 6 * (0.6 - d) : 0); }
        bonds.forEach(([a, b], i) => { for (const [c, d] of bonds.slice(0, i)) if (a !== c && a !== d && b !== c && b !== d && crosses(p[a], p[b], p[c], p[d])) cost += 1.5; });
        if (!best || cost < best.cost - 1e-9) best = { cost, p };
    }
    return new Map(atoms.map((a, i) => [a, best.p[i]]));
}
/** Two rings that share one run of atoms, as the ring about both; null when they share something else. */
function around(p, q) {
    const both = new Set(p.filter((a) => q.includes(a)));
    if (both.size < 2 || both.size === p.length || both.size === q.length) return null;
    const run = (r) => { const at = r.findIndex((a, i) => both.has(a) && !both.has(r[(i + r.length - 1) % r.length])), t = [...r.slice(at), ...r.slice(0, at)]; return t.slice(both.size).some((a) => both.has(a)) ? null : t; };
    const a = run(p), b = run(q);
    if (!a || !b) return null;
    const outA = a.slice(both.size), outB = b.slice(both.size);
    // From the end of the shared run round a to its beginning, then round b back to the end.
    return [a[both.size - 1], ...outA, a[0], ...(b[0] === a[0] ? outB.reverse() : outB)];
}

// ---- The rest ----

function placePiece(m, piece, systems) {
    const pos = new Map(), systemOf = new Map(systems.flatMap((s) => s.atoms.map((a) => [a, s])));
    const settle = (s, at, move) => { for (const [a, p] of s.pos) pos.set(a, move(p)); return [...s.pos.keys()]; };
    const crowd = (p) => { let c = 0; for (const q of pos.values()) c += 1 / (0.05 + dist(p, q) ** 2); return c; };
    let line, root = null;
    if (systems.length) { root = systems.slice().sort((a, b) => !!b.cage - !!a.cage || b.atoms.length - a.atoms.length)[0]; line = settle(root, null, (p) => p); } else {
        const end = (from) => { const seen = new Set([from]), l = [from]; for (const v of l) for (const { to } of m.near[v]) if (!seen.has(to)) { seen.add(to); l.push(to); } return l[l.length - 1]; };
        line = [end(piece[0])];
        pos.set(line[0], [0, 0]);
    }
    for (const v of line) {
        const here = pos.get(v), known = m.near[v].filter((n) => pos.has(n.to)).map((n) => angle(sub(pos.get(n.to), here))), kids = m.near[v].filter((n) => !pos.has(n.to)).map((n) => n.to);
        if (!kids.length) continue;
        // The bulky ones go to the middle of the gap.
        const size = new Map(kids.map((k) => [k, beyond(m, v, k).length])), order = kids.slice().sort((a, b) => size.get(b) - size.get(a)), seats = [];
        const straight = m.near[v].some((n) => n.bond.order === 3) || m.near[v].filter((n) => n.bond.order === 2).length === 2;
        if (root && root.cage && root.cage.seats.has(v)) seats.push(...root.cage.seats.get(v)); else if (!known.length && kids.length === 1) seats.push(-Math.PI / 6); else if (!known.length && kids.length === 2 && !straight) seats.push(Math.PI / 6, Math.PI / 6 + 2 * TAU / 6);
        else if (known.length === 1 && kids.length === 1 && !straight) {
            const spots = [known[0] + TAU / 3, known[0] - TAU / 3], cost = spots.map((t) => crowd([here[0] + 1.6 * Math.cos(t), here[1] + 1.6 * Math.sin(t)]));
            seats.push(spots[cost[1] < cost[0] - 1e-9 ? 1 : 0]);
        } else {
            const g = widest(known), all = known.length ? kids.map((_, i) => g.from + g.wide * (i + 1) / (kids.length + 1)) : kids.map((_, i) => i * TAU / kids.length), mid = g.from + g.wide / 2;
            seats.push(...all.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid)));
        }
        order.forEach((k, i) => {
            const t = seats[i], p = [here[0] + Math.cos(t), here[1] + Math.sin(t)], s = systemOf.get(k);
            line.push(k);
            if (!s) { pos.set(k, p); return; }
            // A ring comes with the gap at its atom turned to where the bond comes from.
            const o = s.pos.get(k), inner = m.near[k].filter((n) => s.pos.has(n.to)).map((n) => angle(sub(s.pos.get(n.to), o))), g = widest(inner), more = m.near[k].length - inner.length, by = t + Math.PI - (g.from + g.wide / (more + 1));
            line.push(...settle(s, k, (q) => { const r = turn(q, by, o); return [r[0] - o[0] + p[0], r[1] - o[1] + p[1]]; }).filter((a) => a !== k));
        });
    }
    // A cage is not turned over, which would make its mirror image, and it keeps the stance it is known by.
    const fixed = new Set(systems.filter((s) => s.cage).flatMap((s) => s.atoms));
    loosen(m, piece, pos, fixed);
    sides(m, pos, fixed);
    return fixed.size ? pos : flat(m, piece, pos);
}
/** The atoms on the far side of the bond v-k, seen from v. */
function beyond(m, v, k) { const seen = new Set([v, k]), l = [k]; for (const x of l) for (const { to } of m.near[x]) if (!seen.has(to)) { seen.add(to); l.push(to); } return l; }

/** Parts turned over, or turned by a sixth, about bonds outside of rings while that takes atoms apart. */
function loosen(m, piece, pos, fixed) {
    const inner = m.bonds.filter((b) => pos.has(b.a)), hinges = inner.filter((b) => !m.inRing(b) && m.near[b.a].length > 1 && m.near[b.b].length > 1), joined = new Set(inner.flatMap((b) => [`${b.a},${b.b}`, `${b.b},${b.a}`]));
    const cost = () => {
        let c = 0;
        for (let i = 0; i < piece.length; i++) for (let j = 0; j < i; j++) { const d = dist(pos.get(piece[i]), pos.get(piece[j])); if (d < 0.95 && !joined.has(`${piece[i]},${piece[j]}`)) c += (0.95 - d) * 4; }
        for (let i = 0; i < inner.length; i++) for (let j = 0; j < i; j++) { const p = inner[i], q = inner[j]; if (p.a !== q.a && p.a !== q.b && p.b !== q.a && p.b !== q.b && crosses(pos.get(p.a), pos.get(p.b), pos.get(q.a), pos.get(q.b))) c += 3; }
        return c;
    };
    let now = cost();
    for (let round = 0; round < 6 && now > 1e-6; round++) {
        const before = now;
        for (const b of hinges) {
            if (now <= 1e-6) break;
            const far = beyond(m, b.a, b.b), near = beyond(m, b.b, b.a), held = [near, far].map((l) => l.some((i) => fixed.has(i)));
            if (held[0] && held[1]) continue;
            const [root, tip, side] = held[0] || (!held[1] && far.length * 2 <= piece.length) ? [b.a, b.b, far] : [b.b, b.a, near], old = side.map((i) => pos.get(i));
            for (const move of [(p) => mirror(p, pos.get(root), pos.get(tip)), ...(round ? [TAU / 6, -TAU / 6, TAU / 12, -TAU / 12].map((t) => { const o = pos.get(root); return (p) => turn(p, t, o); }) : [])]) {
                const next = old.map(move);
                side.forEach((i, k) => pos.set(i, next[k]));
                const c = cost();
                if (c < now - 1e-6) { now = c; break; }
                side.forEach((i, k) => pos.set(i, old[k]));
            }
        }
        if (now > before - 1e-6 && round) break;
    }
}

/** What the marks / and \, or `sides` { x, y, same } of the bond, ask of a double bond: { a, b, x, y, same }: x on a and y on b are on the same side or not. */
export function sideMarks(m) {
    const out = [];
    for (const b of m.bonds) {
        if (b.order !== 2 || b.aromatic) continue;
        const above = (i, but) => { for (const { to, bond } of m.near[i]) if (to !== but && bond.mark) return { to, up: (bond.mark === '/') === (bond.a === i) }; return null; };
        if (b.sides) { out.push({ a: b.a, b: b.b, x: b.sides.x, y: b.sides.y, same: b.sides.same, bond: b }); continue; }
        const x = above(b.a, b.b), y = above(b.b, b.a);
        if (x && y) out.push({ a: b.a, b: b.b, x: x.to, y: y.to, same: x.up === y.up, bond: b });
    }
    return out;
}
function sides(m, pos, fixed) {
    for (const s of sideMarks(m)) {
        if (!pos.has(s.a) || m.inRing(s.bond)) continue;
        const [a, b, x, y] = [s.a, s.b, s.x, s.y].map((i) => pos.get(i));
        if (cross(a, b, x) * cross(a, b, y) > 0 !== s.same) { const far = beyond(m, s.a, s.b); for (const i of far.some((k) => fixed.has(k)) ? beyond(m, s.b, s.a) : far) pos.set(i, mirror(pos.get(i), a, b)); }
    }
}

/** Turned so that it is wide rather than high and its bonds run at the usual angles. */
function flat(m, piece, pos) {
    const bonds = m.bonds.filter((b) => pos.has(b.a)), long = piece.reduce((s, a) => { for (const b of piece) { const d = dist(pos.get(a), pos.get(b)); if (d > s.d + 1e-6) return piece.reduce((t, c) => { const e = dist(pos.get(a), pos.get(c)); return e > t.d ? { d: e, t: angle(sub(pos.get(c), pos.get(a))) } : t; }, s); } return s; }, { d: 0, t: 0 });
    const usual = (t) => { const k = ((t * 180 / Math.PI) % 60 + 60) % 60; return Math.abs(k - 30); };   // 0 at 30, 90 and 150 degrees
    let best = null;
    for (const t of [...Array.from({ length: 12 }, (_, i) => i * TAU / 24), -long.t]) {
        const p = piece.map((i) => turn(pos.get(i), t)), w = Math.max(...p.map((q) => q[0])) - Math.min(...p.map((q) => q[0])), h = Math.max(...p.map((q) => q[1])) - Math.min(...p.map((q) => q[1]));
        const off = bonds.reduce((s, b) => s + Math.min(10, usual(angle(sub(pos.get(b.b), pos.get(b.a))) + t)), 0) / (bonds.length || 1), cost = h / (w + 1) + off / 12 + 1e-6 * t;
        if (!best || cost < best.cost - 1e-9) best = { cost, p };
    }
    return new Map(piece.map((i, k) => [i, best.p[k]]));
}

/** What is wrong with a layout: { close: pairs of atoms not joined that nearly touch, crossed: pairs of bonds, uneven: the worst bond's miss }. For tests. */
export function layoutFaults(m, pos) {
    let close = 0, crossed = 0, uneven = 0;
    m.atoms.forEach((a) => m.atoms.slice(0, a.i).forEach((b) => { if (!m.bond(a.i, b.i) && dist(pos[a.i], pos[b.i]) < 0.5) close++; }));
    m.bonds.forEach((p, i) => { uneven = Math.max(uneven, Math.abs(dist(pos[p.a], pos[p.b]) - 1)); for (const q of m.bonds.slice(0, i)) if (![q.a, q.b].includes(p.a) && ![q.a, q.b].includes(p.b) && crosses(pos[p.a], pos[p.b], pos[q.a], pos[q.b])) crossed++; });
    return { close, crossed, uneven };
}
