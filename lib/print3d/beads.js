// lib/print3d/beads.js — the way of the nozzle: how long it takes with starting, stopping
// and corners, and the beads it leaves as a mesh to look at.

/** What each kind of bead is drawn in. */
export const COLORS = { outer: [0.9, 0.5, 0.2], inner: [0.85, 0.7, 0.3], solid: [0.75, 0.35, 0.3], infill: [0.45, 0.6, 0.45], support: [0.4, 0.55, 0.75], skirt: [0.55, 0.55, 0.58], brim: [0.55, 0.55, 0.58], bridge: [0.7, 0.4, 0.7] };

/**
 * The time of a print in seconds, speeding up and slowing down along the way:
 * { seconds, layers: [seconds up to the end of each] }. `corner` is the speed that is kept
 * through a right angle. What it is set to is `o`, the options it was sliced with.
 */
export function timeOf(paths, o, { acceleration = 1000, corner = 5 } = {}) {
    const a = acceleration, turn = corner * corner * (Math.SQRT2 - 1) / a, out = [], pull = 2 * o.retract / o.retractSpeed;
    let L = [], V = [], J = [], seconds = 0, at = [0, 0], way = null;
    // A stretch from one stop to the next: how fast each corner can be taken, both ways.
    const stop = () => {
        const n = L.length, s = new Float64Array(n + 1);
        for (let i = 1; i < n; i++) s[i] = Math.min(J[i], V[i - 1], V[i]) ** 2;
        for (let i = 1; i <= n; i++) s[i] = Math.min(s[i], s[i - 1] + 2 * a * L[i - 1]);
        for (let i = n - 1; i >= 0; i--) s[i] = Math.min(s[i], s[i + 1] + 2 * a * L[i]);
        for (let i = 0; i < n; i++) {
            const v = V[i], v0 = Math.sqrt(s[i]), v1 = Math.sqrt(s[i + 1]), full = (2 * v * v - s[i] - s[i + 1]) / (2 * a);
            if (full <= L[i]) seconds += (2 * v - v0 - v1) / a + (L[i] - full) / v;
            else { const top = Math.sqrt((2 * a * L[i] + s[i] + s[i + 1]) / 2); seconds += (2 * top - v0 - v1) / a; }
        }
        L = []; V = []; J = []; way = null;
    };
    const go = (x, y, v) => {
        const d = [x - at[0], y - at[1]], l = Math.hypot(...d);
        if (l < 1e-4) return;
        d[0] /= l; d[1] /= l;
        // As a corner is rounded by a little, it is taken at the speed that its curve allows.
        const c = way ? -(d[0] * way[0] + d[1] * way[1]) : 1, half = Math.sqrt(Math.max(0, (1 - c) / 2));
        J.push(!way ? 0 : half > 0.999999 ? Infinity : Math.sqrt(a * turn * half / (1 - half)));
        L.push(l); V.push(v);
        at = [x, y]; way = d;
    };
    paths.forEach((list, layer) => {
        stop();
        seconds += 0.3;
        for (const { kind, points: p } of list) {
            const far = Math.hypot(p[0] - at[0], p[1] - at[1]), v = layer === 0 ? o.firstSpeed : kind === 'outer' ? o.wallSpeed : kind === 'bridge' ? o.bridgeSpeed || o.speed : o.speed;
            if (far > 2 && o.retract > 0) { stop(); go(p[0], p[1], o.travel); stop(); seconds += pull; } else go(p[0], p[1], o.travel);
            for (let i = 2; i < p.length; i += 2) go(p[i], p[i + 1], v);
        }
        out.push(0);
        stop();
        out[layer] = seconds;
    });
    return { seconds, layers: out };
}

const open = new WeakMap();
/**
 * For each stretch of each bead of a layer, whether something of it has no layer above it: 1 or 0. A place is
 * under the next layer where that one's outer walls go round it.
 */
function openAbove(paths, i) {
    if (!open.has(paths)) open.set(paths, []);
    return open.get(paths)[i] ||= paths[i].map(({ kind, points: p }) => {
        const out = new Uint8Array(Math.max(0, p.length / 2 - 1)), rings = (paths[i + 1] || []).filter((b) => b.kind === 'outer').map((b) => b.points);
        if (kind !== 'solid' && kind !== 'inner') return out;
        const under = (x, y) => {
            let inside = false;
            for (const q of rings) for (let a = 0, b = q.length - 2; a < q.length; b = a, a += 2) if (q[a + 1] > y !== q[b + 1] > y && x < ((q[b] - q[a]) * (y - q[a + 1])) / (q[b + 1] - q[a + 1]) + q[a]) inside = !inside;
            return inside;
        };
        for (let j = 0; j < out.length; j++) for (const s of [0.5, 0.05, 0.95, 0.25, 0.75]) if (!under(p[2 * j] + s * (p[2 * j + 2] - p[2 * j]), p[2 * j + 1] + s * (p[2 * j + 3] - p[2 * j + 1]))) { out[j] = 1; break; }
        return out;
    });
}

/**
 * The beads up to a layer (from 0) as a mesh: of the layers below what is seen from outside,
 * of the last one all: { positions, normals, colors, indices }. `shift` is added to each place.
 */
export function beadMesh(paths, layer, { height, width, shift = [0, 0, 0], all = false }) {
    let n = 0;
    const last = Math.min(layer, paths.length - 1), shown = (i, kind) => all || i === last || kind === 'outer' || kind === 'support' || kind === 'skirt' || kind === 'brim';
    // Of the rest, the flat tops that nothing is laid on.
    const tops = (i, k) => openAbove(paths, i)[k];
    for (let i = 0; i <= last; i++) paths[i].forEach((b, k) => { n += shown(i, b.kind) ? b.points.length / 2 - 1 : tops(i, k).reduce((s, v) => s + v, 0); });
    // Each stretch of a bead: its top, and a slanted side to the left and to the right.
    const pos = new Float32Array(n * 24), nor = new Float32Array(n * 24), col = new Float32Array(n * 32), idx = new Uint32Array(n * 18), half = 0.46 * width, flat = 0.3 * width;
    let v = 0, t = 0;
    for (let i = 0; i <= last; i++) {
        const z = (i + 1) * height + shift[2], low = z - height / 2;
        for (let at = 0; at < paths[i].length; at++) {
            const { kind, points: p } = paths[i][at], some = shown(i, kind) ? null : tops(i, at);
            const [r, g, b] = COLORS[kind], k = i === last ? 1 : 0.8;
            for (let j = 0; j + 3 < p.length; j += 2) {
                if (some && !some[j / 2]) continue;
                const x0 = p[j] + shift[0], y0 = p[j + 1] + shift[1], x1 = p[j + 2] + shift[0], y1 = p[j + 3] + shift[1], l = Math.hypot(x1 - x0, y1 - y0) || 1, sx = -(y1 - y0) / l, sy = (x1 - x0) / l;
                const put = (x, y, h, nx, ny, nz) => { const a = 3 * v, c = 4 * v; pos[a] = x; pos[a + 1] = y; pos[a + 2] = h; nor[a] = nx; nor[a + 1] = ny; nor[a + 2] = nz; col[c] = r * k; col[c + 1] = g * k; col[c + 2] = b * k; col[c + 3] = 1; return v++; };
                const quad = (q) => { idx[t++] = q[0]; idx[t++] = q[1]; idx[t++] = q[2]; idx[t++] = q[0]; idx[t++] = q[2]; idx[t++] = q[3]; };
                const a = [[x0, y0], [x1, y1]].flatMap(([x, y]) => [put(x + sx * half, y + sy * half, low, sx, sy, 0), put(x + sx * flat, y + sy * flat, z, sx * 0.5, sy * 0.5, 0.866), put(x - sx * flat, y - sy * flat, z, -sx * 0.5, -sy * 0.5, 0.866), put(x - sx * half, y - sy * half, low, -sx, -sy, 0)]);
                quad([a[0], a[1], a[5], a[4]]);
                quad([a[1], a[2], a[6], a[5]]);
                quad([a[2], a[3], a[7], a[6]]);
            }
        }
    }
    return { positions: pos, normals: nor, colors: col, indices: idx };
}
