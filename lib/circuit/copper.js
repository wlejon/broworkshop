// lib/circuit/copper.js — pieces of copper, how far they are from each other, and which hang together.
//
// A piece is { layers: [0 top, 1 bottom], net, a, b, r } for a stroke with round ends (a dot where a is b), or
// { layers, net, box: [x0, y0, x1, y1] } for a rectangle. `net` is a name or null.

const near = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function pointSegment(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? near(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l, 0, 1) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function segments(a, b, c, d) {
    const p = turn(a, b, c), q = turn(a, b, d), r = turn(c, d, a), s = turn(c, d, b);
    if (((p > 0 && q < 0) || (p < 0 && q > 0)) && ((r > 0 && s < 0) || (r < 0 && s > 0))) return 0;
    return Math.min(pointSegment(a, c, d), pointSegment(b, c, d), pointSegment(c, a, b), pointSegment(d, a, b));
}
function segmentBox(a, b, [x0, y0, x1, y1]) {
    const inside = (p) => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
    if (inside(a) || inside(b)) return 0;
    const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    return Math.min(...c.map((p, i) => segments(a, b, p, c[(i + 1) % 4])));
}

/** The gap between two pieces; nothing or less where they touch. */
export function gap(p, q) {
    if (p.box && q.box) { const dx = Math.max(p.box[0] - q.box[2], q.box[0] - p.box[2]), dy = Math.max(p.box[1] - q.box[3], q.box[1] - p.box[3]); return dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy); }
    if (p.box) return gap(q, p);
    if (q.box) return segmentBox(p.a, p.b, q.box) - p.r;
    return segments(p.a, p.b, q.a, q.b) - p.r - q.r;
}
/** The box about a piece. */
export const bounds = (p) => p.box || [Math.min(p.a[0], p.b[0]) - p.r, Math.min(p.a[1], p.b[1]) - p.r, Math.max(p.a[0], p.b[0]) + p.r, Math.max(p.a[1], p.b[1]) + p.r];

/** A pad as a piece: { x, y, w, h, shape, layers, net }. */
export function padPiece(p, more = {}) {
    const base = { layers: p.layers, net: p.net, pad: p, ...more };
    if (p.shape === 'rect') return { ...base, box: [p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2] };
    const r = Math.min(p.w, p.h) / 2, dx = p.w / 2 - r, dy = p.h / 2 - r;
    return { ...base, a: [p.x - dx, p.y - dy], b: [p.x + dx, p.y + dy], r };
}

/** Calls f(i, j) for all pieces that may be nearer than `reach` to each other and share a layer. */
export function pairs(pieces, reach, f) {
    const size = 2, cells = new Map(), seen = new Int32Array(pieces.length).fill(-1);
    pieces.forEach((p, i) => {
        const b = bounds(p), x0 = Math.floor((b[0] - reach) / size), x1 = Math.floor((b[2] + reach) / size), y0 = Math.floor((b[1] - reach) / size), y1 = Math.floor((b[3] + reach) / size);
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
            const key = x * 100003 + y, list = cells.get(key);
            if (!list) { cells.set(key, [i]); continue; }
            for (const j of list) {
                if (seen[j] === i) continue;
                seen[j] = i;
                const q = pieces[j], c = bounds(q);
                if (b[0] - reach > c[2] || c[0] - reach > b[2] || b[1] - reach > c[3] || c[1] - reach > b[3] || !p.layers.some((l) => q.layers.includes(l))) continue;
                f(j, i);
            }
            list.push(i);
        }
    });
}

/** Which pieces hang together by touching: the number of its group for each, whatever nets they are said to be. */
export function groups(pieces) {
    const up = pieces.map((_, i) => i), top = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    pairs(pieces, 0.001, (i, j) => { const a = top(i), b = top(j); if (a !== b && gap(pieces[i], pieces[j]) <= 1e-6) up[a] = b; });
    return pieces.map((_, i) => top(i));
}

/**
 * Whether copper joins what a netlist joins and nothing else. `pads` are pieces with a `net` and a `name`, `pieces` all
 * copper, the pads among them: { ok, open: [{ net, parts: [[names], ...] }], shorts: [{ nets, by }] }.
 */
export function prove(pads, pieces) {
    const group = groups(pieces), at = new Map(pieces.map((p, i) => [p, group[i]])), nets = new Map(), of = new Map();
    for (const p of pads) {
        const g = at.get(p), who = p.net === null ? `${p.name} (joined to nothing)` : p.net;
        if (p.net !== null) { if (!nets.has(p.net)) nets.set(p.net, new Map()); const m = nets.get(p.net); if (!m.has(g)) m.set(g, []); m.get(g).push(p.name); }
        if (!of.has(g)) of.set(g, new Set());
        of.get(g).add(who);
    }
    const open = [...nets].filter(([, m]) => m.size > 1).map(([net, m]) => ({ net, parts: [...m.values()] })), shorts = [...of.values()].filter((s) => s.size > 1).map((s) => ({ nets: [...s] }));
    return { ok: !open.length && !shorts.length, nets: nets.size, pads: pads.length, open, shorts };
}
