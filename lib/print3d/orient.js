// lib/print3d/orient.js — which side of a part goes down: every flat side is tried, and
// what each asks for in supports, height and hold on the bed is weighed in seconds.

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.sqrt(dot(a, a)) || 1; return a.map((v) => v / l); };
const ACROSS = 96;     // columns that a part is looked at in
/** By how much a bridge may measure more than the widest, mm. */
export const BRIDGE_ROOM = 0.1;

// The part as triangles with the way out of each and its area.
function skinOf(solid) {
    const { positions: P, indices: I, faces } = solid.mesh({ chord: Math.hypot(...solid.bounds.size) / 1000 }), out = [];
    for (let i = 0; i < I.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => { const j = 3 * I[i + k]; return [P[j], P[j + 1], P[j + 2]]; });
        const n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]), l = Math.sqrt(dot(n, n));
        if (l > 1e-12) out.push({ p: [a, b, c], n: n.map((v) => v / l), area: l / 2, face: faces[i / 3] });
    }
    return out;
}

/**
 * What a part asks for with `down` toward the bed: { height, contact (mm2 on the bed), hanging
 * (mm2 further over than `angle`), support (mm3 of the room under that) }.
 */
export function stand(skin, down, angle = 50) {
    const up = down.map((v) => -v), x = unit(cross(Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], up)), y = cross(up, x), over = -Math.sin(angle * Math.PI / 180) - 1e-6;
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const all = skin.map((t) => t.p.map((p) => { const q = [dot(p, x), dot(p, y), dot(p, up)]; for (let k = 0; k < 3; k++) { if (q[k] < lo[k]) lo[k] = q[k]; if (q[k] > hi[k]) hi[k] = q[k]; } return q; }));
    const cell = Math.max(hi[0] - lo[0], hi[1] - lo[1]) / ACROSS, nx = Math.ceil((hi[0] - lo[0]) / cell) + 1, ny = Math.ceil((hi[1] - lo[1]) / cell) + 1;
    const head = new Int32Array(nx * ny).fill(-1), next = [], at = [], hangs = [], flat = 1e-4 * Math.max(hi[2] - lo[2], cell);
    let contact = 0, hanging = 0;
    const by = new Map();
    skin.forEach((t, i) => {
        const [a, b, c] = all[i], nz = dot(t.n, up), low = Math.max(a[2], b[2], c[2]) < lo[2] + flat, hang = nz < over && !low;
        if (low && nz < -0.99) contact += t.area;
        if (hang) { hanging += t.area; by.set(t.face, (by.get(t.face) || 0) + t.area); }
        const det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
        if (Math.abs(det) < 1e-12) return;
        const i0 = Math.ceil((Math.min(a[0], b[0], c[0]) - lo[0]) / cell - 0.5), i1 = Math.floor((Math.max(a[0], b[0], c[0]) - lo[0]) / cell - 0.5), j0 = Math.ceil((Math.min(a[1], b[1], c[1]) - lo[1]) / cell - 0.5), j1 = Math.floor((Math.max(a[1], b[1], c[1]) - lo[1]) / cell - 0.5);
        for (let j = Math.max(0, j0); j <= j1; j++) for (let k = Math.max(0, i0); k <= i1; k++) {
            const px = lo[0] + (k + 0.5) * cell - a[0], py = lo[1] + (j + 0.5) * cell - a[1];
            const u = (px * (c[1] - a[1]) - (c[0] - a[0]) * py) / det, v = ((b[0] - a[0]) * py - px * (b[1] - a[1])) / det;
            if (u < 0 || v < 0 || u + v > 1) continue;
            next.push(head[j * nx + k]);
            head[j * nx + k] = at.push(a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2])) - 1;
            hangs.push(hang);
        }
    });
    let support = 0;
    for (let k = 0; k < head.length; k++) {
        const hits = [];
        for (let i = head[k]; i >= 0; i = next[i]) hits.push(i);
        hits.sort((a, b) => at[a] - at[b]);
        // Down to whatever is under it: the part, or the bed.
        hits.forEach((i, m) => { if (hangs[i]) support += (at[i] - (m ? at[hits[m - 1]] : lo[2])) * cell * cell; });
    }
    return { height: hi[2] - lo[2], contact, hanging, support, faces: by };
}

/** Turned so that `down` looks at the bed, and put on z = 0 with its middle over the origin. */
export function put(solid, down) {
    const d = unit(down), axis = cross(d, [0, 0, -1]), s = Math.sqrt(dot(axis, axis)), turn = Math.atan2(s, -d[2]) * 180 / Math.PI;
    const t = turn < 1e-7 ? solid : solid.rotate(s > 1e-9 ? axis.map((v) => v / s) : [1, 0, 0], turn), { min, max } = t.bounds;
    return t.move(-(min[0] + max[0]) / 2, -(min[1] + max[1]) / 2, -min[2]);
}

/**
 * The ways a part can stand, the best first: [{ down, tags, height, contact, hanging, support,
 * seconds, solid }], `solid` turned that way. `strong` is a direction that the part is pulled
 * in, which is not to go across the layers; `clean` picks faces that supports are not to touch.
 */
export function orient(solid, { angle = 50, bridge = 20, layer = 0.2, width = 0.45, speed = 50, strong, clean, most = 24, refine = 4 } = {}) {
    if (solid.solid) solid = solid.solid;
    const skin = skinOf(solid), ways = [], spare = new Set(clean === undefined ? [] : solid.faces(clean).map((f) => f.id)), pull = strong === undefined ? null : bro.cad.direction(strong);
    const offer = (down, area, tags) => { const old = ways.find((w) => dot(w.down, down) > 1 - 1e-6); if (old) { old.area += area; if (!old.tags.length) old.tags = tags; } else ways.push({ down, area, tags }); };
    for (const f of solid.faces()) if (f.type === 'plane') offer(f.normal.slice(), f.area, f.tags);
    // The largest sides, and the six ways that it was drawn along.
    ways.sort((a, b) => b.area - a.area).splice(most);
    for (const d of [[0, 0, -1], [0, 0, 1], [0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0]]) offer(d, 0, []);
    const flow = layer * width * speed, own = Math.sqrt(solid.volume);
    const weigh = (w, share = 1) => {
        const base = Math.sqrt(w.contact), foul = [...w.faces].reduce((n, [f, a]) => n + (spare.has(f) ? a : 0), 0);
        // Supports are a fifth full, and each square millimetre held up is one to clean. A layer costs a moment
        // of its own, and what is tall on a small foot is likely to come loose.
        w.seconds = share * (w.support * 0.2 / flow + w.hanging * 0.5) + foul * 10 + w.height / layer * 0.6 + 3600 * Math.max(0, w.height / (5 * base + 0.1) - 1) + (w.contact < 20 ? 1800 : 0);
        if (pull) w.seconds += Math.abs(dot(pull, w.down)) * Math.max(600, own * 20);
        return w;
    };
    for (const w of ways) { Object.assign(w, stand(skin, w.down, angle)); weigh(w); }
    ways.sort((a, b) => a.seconds - b.seconds);
    // Of the first few, what a bridge spans by itself is taken off.
    for (const w of ways.slice(0, refine)) {
        if (!(w.hanging > 0)) continue;
        const list = solid.overhangs({ up: w.down.map((v) => -v), angle, bridge: bridge + BRIDGE_ROOM }), all = list.reduce((n, h) => n + h.area, 0), bad = list.reduce((n, h) => n + (h.ok ? 0 : h.area), 0);
        if (all > 0) weigh(w, bad / all);
    }
    ways.sort((a, b) => a.seconds - b.seconds);
    return ways.map(({ faces, area, ...w }) => { let made = null; return Object.defineProperty(w, 'solid', { enumerable: true, get: () => made || (made = put(solid, w.down)) }); });
}
