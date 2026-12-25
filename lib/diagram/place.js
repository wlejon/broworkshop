// lib/diagram/place.js — where the nodes of ordered layers stand across them:
// Brandes and Koepf's four alignments and their balance, with ports, then bends
// taken out where there is room; or, for lanes, the exact answer by simplex.
//
// The graph is order.js's with layers in order; a node has `w`, a segment `pu` and `pv`,
// the px its ends stand right of their nodes' middles, and `pull`, how much it
// wants to be straight. `room(a, b)` is the least distance of two middles.

import { simplex } from "./rank.js";

const thin = (n) => n.kind === 'bend' || n.kind === 'label';

/** The middle of each node, by Brandes and Koepf. */
export function place(g, layers, room) {
    const n = g.nodes.length, up = Array.from({ length: n }, () => []), down = Array.from({ length: n }, () => []), pos = new Float64Array(n);
    layers.forEach((l) => l.forEach((v, i) => { pos[v] = i; }));
    g.segs.forEach((s, i) => { up[s.v].push([s.u, s.pu, s.pv, i]); down[s.u].push([s.v, s.pv, s.pu, i]); });
    const clash = conflicts(g, layers, pos), four = [];
    for (const below of [false, true]) for (const mirror of [false, true]) {
        const ls = (below ? layers.slice().reverse() : layers).map((l) => (mirror ? l.slice().reverse() : l));
        four.push(run(n, ls, below ? down : up, clash, mirror ? -1 : 1, mirror ? (a, b) => room(b, a) : room));
    }
    // All four beside the narrowest, then for each node the mean of the middle two.
    const wide = four.map((x) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < n; i++) { lo = Math.min(lo, x[i] - g.nodes[i].w / 2); hi = Math.max(hi, x[i] + g.nodes[i].w / 2); } return [lo, hi]; });
    const slim = wide.reduce((b, [lo, hi], i) => (hi - lo < wide[b][1] - wide[b][0] ? i : b), 0);
    four.forEach((x, k) => { const by = k % 2 ? wide[slim][1] - wide[k][1] : wide[slim][0] - wide[k][0]; for (let i = 0; i < n; i++) x[i] += by; });
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) { const q = four.map((f) => f[i]).sort((a, b) => a - b); x[i] = (q[1] + q[2]) / 2; }
    part(layers, x, room);
    straighten(g, layers, x, room);
    return x;
}

/** Segments that would cross a long edge's inner ones, which stay straight before them. */
function conflicts(g, layers, pos) {
    const clash = new Uint8Array(g.segs.length), gaps = layers.map(() => []);
    g.segs.forEach((s, i) => gaps[g.nodes[s.u].layer].push(i));
    for (const gap of gaps) {
        const isInner = (i) => thin(g.nodes[g.segs[i].u]) && thin(g.nodes[g.segs[i].v]);
        for (const i of gap) {
            if (!isInner(i) || clash[i]) continue;
            for (const k of gap) {
                const a = g.segs[i], b = g.segs[k];
                if (i !== k && (pos[a.u] - pos[b.u]) * (pos[a.v] - pos[b.v]) < 0 && (!isInner(k) || k > i)) clash[k] = 1;
            }
        }
    }
    return clash;
}

function run(n, layers, near, clash, sign, room) {
    const root = Int32Array.from({ length: n }, (_, i) => i), align = root.slice(), shift = new Float64Array(n), pos = new Float64Array(n);
    layers.forEach((l) => l.forEach((v, i) => { pos[v] = i; }));
    for (const l of layers) {
        let r = -1;
        for (const v of l) {
            const q = near[v];
            if (!q.length) continue;
            const by = q.slice().sort((a, b) => pos[a[0]] - pos[b[0]] || sign * (a[1] - b[1])), m = (by.length - 1) / 2;
            for (let i = Math.floor(m); i <= Math.ceil(m); i++) {
                const [o, po, pv, seg] = by[i];
                if (align[v] !== v || clash[seg] || pos[o] <= r || align[o] !== root[o]) continue;
                align[o] = v; root[v] = root[o]; align[v] = root[v]; shift[v] = shift[o] + sign * (po - pv); r = pos[o];
            }
        }
    }
    // Blocks and the least distance between those that stand side by side.
    const next = new Map(), into = new Int32Array(n), blocks = [];
    for (let v = 0; v < n; v++) if (root[v] === v) { blocks.push(v); next.set(v, new Map()); }
    for (const l of layers) for (let i = 1; i < l.length; i++) {
        const u = l[i - 1], v = l[i], a = next.get(root[u]), d = room(u, v) + shift[u] - shift[v], had = a.get(root[v]);
        if (had === undefined) into[root[v]]++;
        if (had === undefined || d > had) a.set(root[v], d);
    }
    const queue = blocks.filter((b) => !into[b]), x = new Float64Array(n);
    for (let h = 0; h < queue.length; h++) for (const [t, d] of next.get(queue[h])) { x[t] = Math.max(x[t], x[queue[h]] + d); if (!--into[t]) queue.push(t); }
    for (let h = queue.length - 1; h >= 0; h--) { let least = Infinity; for (const [t, d] of next.get(queue[h])) least = Math.min(least, x[t] - d); if (least < Infinity) x[queue[h]] = Math.max(x[queue[h]], least); }
    const out = new Float64Array(n);
    for (let v = 0; v < n; v++) out[v] = sign * (x[root[v]] + shift[v]);
    return out;
}

/** Keeps every pair in a layer its distance apart, whatever came before. */
function part(layers, x, room) {
    for (const l of layers) for (let i = 1; i < l.length; i++) { const least = x[l[i - 1]] + room(l[i - 1], l[i]); if (x[l[i]] < least) x[l[i]] = least; }
}

/**
 * Moves runs of nodes on one straight line, while that makes the edges' bends
 * less: long edges, and nodes that hang on a single one.
 */
function straighten(g, layers, x, room) {
    const n = g.nodes.length, left = new Int32Array(n).fill(-1), right = new Int32Array(n).fill(-1), segs = g.segs;
    for (const l of layers) for (let i = 1; i < l.length; i++) { left[l[i]] = l[i - 1]; right[l[i - 1]] = l[i]; }
    const pull = segs.map((s) => { const k = thin(g.nodes[s.u]) + thin(g.nodes[s.v]); return (s.pull || 1) * [1, 2, 8][k]; }), at = Array.from({ length: n }, () => []);
    segs.forEach((s, i) => { at[s.u].push(i); at[s.v].push(i); });
    const jog = (s) => x[s.v] + s.pv - x[s.u] - s.pu;
    for (let round = 0; round < 14; round++) {
        let moved = false;
        const run = new Int32Array(n).fill(-1);
        for (let r = 0; r < n; r++) {
            if (run[r] >= 0) continue;
            const who = [r], out = [];
            run[r] = r;
            for (let h = 0; h < who.length; h++) for (const i of at[who[h]]) {
                const s = segs[i], o = s.u === who[h] ? s.v : s.u;
                if (run[o] === r) continue;
                if (Math.abs(jog(s)) < 0.5 && run[o] < 0) { run[o] = r; who.push(o); }
            }
            for (const v of who) for (const i of at[v]) { const s = segs[i], o = s.u === v ? s.v : s.u; if (run[o] !== r) out.push([s.u === v ? jog(s) : -jog(s), pull[i], thin(g.nodes[o])]); }
            if (!out.length || !(out.length === 1 || who.some((v) => thin(g.nodes[v])) || out.some((o) => o[2]))) continue;
            let lo = -Infinity, hi = Infinity;
            for (const v of who) {
                if (left[v] >= 0 && run[left[v]] !== r) lo = Math.max(lo, x[left[v]] + room(left[v], v) - x[v]);
                if (right[v] >= 0 && run[right[v]] !== r) hi = Math.min(hi, x[right[v]] - room(v, right[v]) - x[v]);
            }
            if (lo > hi) continue;
            const cost = (d) => out.reduce((a, [j, w]) => a + w * Math.abs(j - d), 0), now = cost(0);
            let best = 0, least = now - 0.5;
            for (const [j] of out) { const d = Math.max(lo, Math.min(hi, j)), c = cost(d); if (c < least) { least = c; best = d; } }
            if (best) { for (const v of who) x[v] += best; moved = true; }
        }
        if (!moved) break;
    }
}

/**
 * The places in lanes: least total bend with each band's nodes between its own
 * two lines. Gives `{ x, lines }`, a line more than there are bands.
 */
export function placeInLanes(g, layers, room, bands, margin, least) {
    const n = g.nodes.length, edges = [], line = (k) => n + k, bend = (i) => n + bands + 1 + i;
    for (const l of layers) for (let i = 0; i < l.length; i++) {
        const v = l[i], b = g.nodes[v].band, a = i ? l[i - 1] : -1, c = i + 1 < l.length ? l[i + 1] : -1;
        if (a < 0 || g.nodes[a].band !== b) edges.push([line(b), v, g.nodes[v].w / 2 + margin, 0]); else edges.push([a, v, room(a, v), 0]);
        if (c < 0 || g.nodes[c].band !== b) edges.push([v, line(b + 1), g.nodes[v].w / 2 + margin, 0]);
    }
    for (let k = 0; k < bands; k++) edges.push([line(k), line(k + 1), least[k], 1]);
    g.segs.forEach((s, i) => { const k = thin(g.nodes[s.u]) + thin(g.nodes[s.v]), w = Math.round((s.pull || 1) * [2, 4, 12][k]); edges.push([bend(i), s.u, -s.pu, w], [bend(i), s.v, -s.pv, w]); });
    const x = simplex(n + bands + 1 + g.segs.length, edges), lines = [];
    for (let k = 0; k <= bands; k++) lines.push(x[line(k)]);
    return { x: x.slice(0, n), lines };
}
