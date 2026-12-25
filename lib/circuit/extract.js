// lib/circuit/extract.js — the resistance of a board's own copper between the pads of each net, so that a design
// can be calculated as it was laid out and not only as it was drawn.
//
//   const cu = resistances(board);                      // or { poured: false }: as if the ground were tracks alone
//   cu.between('GND', 'J2.2', 'J3.2');                  // ohms
//   bench(d, { copper: cu, ... });                      // every pin at its own pad
//
// Tracks are their length by their width, vias their wall. A poured net is taken as one plane to which each pad has
// `SPREAD`, which is about what the current meets as it spreads out from it. Inductance is not in it.

import { gap, padPiece } from './copper.js';

const RHO = 1.72e-8, WALL = 25e-6, SPREAD = 3e-4;

/** { nets: Map of net to [{ a, b, ohms }], between(net, a, b) }: pads are called 'U1.3', and places where tracks part have names of their own. */
export function resistances(board, { poured = true, thick = 35e-6 } = {}) {
    const sheet = RHO / thick, via = RHO * board.thick * 1e-3 / (Math.PI * board.rules.drill * 1e-3 * WALL), nets = new Map();
    for (const net of new Set(board.pads.map((p) => p.net))) if (net !== null) nets.set(net, one(net));
    return { nets, between };

    function one(net) {
        const mine = (list) => list.filter((t) => t.net === net), pads = mine(board.pads).map((p) => ({ name: p.name, layers: p.layers, piece: padPiece(p), at: [p.x, p.y] })), tracks = mine(board.tracks), vias = mine(board.vias), spots = [new Map(), new Map()], up = new Map();
        const top = (k) => { while (up.has(k)) k = up.get(k); return k; }, join = (a, b) => { const p = top(a), q = top(b); if (p !== q) up.set(q, p); };
        const key = (l, [x, y]) => `${l}:${x.toFixed(3)},${y.toFixed(3)}`, spot = (l, at) => { const k = key(l, at); spots[l].set(k, at); return k; };
        for (const t of tracks) { spot(t.layer, t.a); spot(t.layer, t.b); }
        for (const v of vias) for (const l of [0, 1]) spot(l, [v.x, v.y]);
        // A track that runs over a pad is joined to it where it passes its middle.
        for (const t of tracks) for (const p of pads) if (p.layers.includes(t.layer)) { const at = foot(p.at, t.a, t.b); if (gap({ layers: [t.layer], a: at, b: at, r: 1e-6 }, p.piece) <= 0) spot(t.layer, at); }
        for (const p of pads) for (const l of p.layers) for (const [k, at] of spots[l]) if (gap({ layers: [l], a: at, b: at, r: 1e-6 }, p.piece) <= 0) join(p.name, k);
        const list = [];
        for (const t of tracks) {
            const long = Math.hypot(t.b[0] - t.a[0], t.b[1] - t.a[1]), on = [];
            for (const [k, at] of spots[t.layer]) { const f = foot(at, t.a, t.b); if (Math.hypot(f[0] - at[0], f[1] - at[1]) < 2e-3) on.push([Math.hypot(at[0] - t.a[0], at[1] - t.a[1]), k]); }
            on.sort((a, b) => a[0] - b[0]);
            for (let i = 1; i < on.length && long; i++) list.push([on[i - 1][1], on[i][1], Math.max(1e-7, sheet * (on[i][0] - on[i - 1][0]) / t.width)]);
        }
        for (const v of vias) list.push([key(0, [v.x, v.y]), key(1, [v.x, v.y]), via]);
        if (poured) for (const p of pads) if (board.pours.some((q) => q.strokes.some((s) => s.net === net && p.layers.includes(s.layer) && gap({ a: s.a, b: s.b, r: s.width / 2 }, p.piece) <= 0))) list.push([p.name, 'plane', SPREAD]);
        // Pads that touch each other have one place, and keep their names.
        const same = [...new Set(pads.map((p) => p.name))].filter((n) => top(n) !== n).map((n) => ({ a: top(n), b: n, ohms: 1e-6 }));
        return [...less(list.map(([a, b, r]) => [top(a), top(b), r]), new Set(pads.map((p) => top(p.name)))), ...same];
    }

    /** The resistance between two pads of a net; without a way between them, Infinity. */
    function between(net, a, b) {
        const list = nets.get(net);
        if (!list) throw new RangeError(`circuit: there is no net ${net} on the board`);
        const known = new Set(board.pads.filter((p) => p.net === net).map((p) => p.name));
        for (const n of [a, b]) if (!known.has(n)) throw new RangeError(`circuit: ${net} has no pad ${n}: ${[...known].join(', ')}`);
        if (a === b) return 0;
        const rest = less(list.map((r) => [r.a, r.b, r.ohms]), new Set([a, b]), Infinity);
        return rest.length ? rest[0].ohms : Infinity;
    }
}

function foot(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return [a[0] + t * dx, a[1] + t * dy]; }

/** Resistors [a, b, ohms] without the places in between that `keep` has not and that join no more than `most` others: [{ a, b, ohms }]. */
function less(list, keep, most = 2) {
    const on = new Map(), add = (a, b, g) => { if (a === b) return; for (const [p, q] of [[a, b], [b, a]]) { if (!on.has(p)) on.set(p, new Map()); on.get(p).set(q, (on.get(p).get(q) || 0) + g); } };
    for (const [a, b, r] of list) add(a, b, 1 / r);
    for (let again = true; again;) {
        again = false;
        for (const [k, to] of [...on].sort((p, q) => p[1].size - q[1].size)) {
            if (keep.has(k) || !on.has(k) || to.size > most) continue;
            // A star is as good as resistors between all its ends.
            const ends = [...to], sum = ends.reduce((s, [, g]) => s + g, 0);
            on.delete(k);
            for (const [q] of ends) on.get(q).delete(k);
            ends.forEach(([p, g], i) => { for (const [q, h] of ends.slice(0, i)) add(p, q, g * h / sum); });
            again = true;
        }
    }
    const out = [];
    for (const [a, to] of on) for (const [b, g] of to) if (a < b) out.push({ a, b, ohms: 1 / g });
    return out;
}
