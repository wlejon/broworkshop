// solid.js — a thing thought of in the round before it is painted: balls and limbs grown together, turned
// any way, and what a painter needs of them on the page: each part's outline as it is seen, which way its
// surface faces at a place, and what stands in the light of what.
//
//   const parts = [limb([[0, 0, 0, 0.3], [0, 1, 0.2, 0.2]], { name: 'sleeve' }), ball([0, 1.2, 0.2], [0.2, 0.25, 0.1], { name: 'skin hand' })];
//   const s = solid(posed(parts, { turn: [0.6, 0, 0] }), { at: [400, 300], scale: 200 });
//   paintParts(p, s, { sleeve: tonesOf('#405070'), skin: tonesOf('#c08a68') }, { light: [-0.6, -0.5, 0.6] });
//
// Places are [right, down, toward us], as lights are, in whatever unit `scale` says the px of. A turn is
// [yaw, pitch, roll] in radians: yaw turns what faces us to the page's right, pitch looks down, roll leans
// clockwise. Parts of one `name` grow into one another by their `blend`; parts of two names only stand
// before or behind each other. A `cut` part is taken away from those of its name that came before it.
import { sizeOf, within, zeroLines } from '/lib/paint/form.js';
import { chance } from '/lib/draw/line.js';
import { lose, model } from '/lib/paint/passage.js';

/** One turn after another, as matrices: `b` first. */
export const times = (a, b) => a.map((r) => [0, 1, 2].map((j) => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]));
const turn3 = (m, [x, y, z]) => m.map((r) => r[0] * x + r[1] * y + r[2] * z);
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** A turn as a matrix. */
export function turning([yaw = 0, pitch = 0, roll = 0] = []) {
    const [cy, sy, cp, sp, cr, sr] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
    return times([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], times([[1, 0, 0], [0, cp, sp], [0, -sp, cp]], [[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]]));
}
/** The turn that takes down (0, 1, 0) to `along` and what faces us to `front`, as nearly as it can: how a hand or a foot is aimed. */
export function aimed(along, front = [0, 0, 1]) {
    const y = unit(along), d = y[0] * front[0] + y[1] * front[1] + y[2] * front[2], z = unit(front.map((v, i) => v - d * y[i])), x = cross(y, z);
    return [0, 1, 2].map((i) => [x[i], y[i], z[i]]);
}

/** A limb through [x, y, z, radius]. */
export const limb = (points, { name = 'form', blend = 0.04, cut = false } = {}) => ({ name, blend, cut, at: points.map((p) => [...p]) });
/** A ball, or an egg of three radii, turned. */
export const ball = (at, r, { name = 'form', blend = 0.04, cut = false, turn = [0, 0, 0] } = {}) => ({ name, blend, cut, at: [[...at]], r: typeof r === 'number' ? [r, r, r] : [...r], way: turning(turn) });

/** A smooth line through places, whatever numbers each has: for a limb that bends without corners. */
export function curved(points, each = 5) {
    const n = points.length, at = (i) => points[Math.min(n - 1, Math.max(0, i))], out = [];
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < each; k++) { const t = k / each, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; out.push(b.map((v, e) => v + 0.5 * t * (c[e] - a[e] + t * (2 * a[e] - 5 * v + 4 * c[e] - d[e] + t * (3 * (v - c[e]) + d[e] - a[e]))))); }
    return [...out, [...points[n - 1]]];
}
/**
 * A crease in the parts of its name that came before it, through [x, y, z, how wide]: the surface goes in along the line by
 * `deep` of its width there and stands up a little on either side (`lip` of that). Under 0, `deep` is a soft ridge.
 */
export const crease = (points, { name = 'form', deep = 0.6, lip = 0.3 } = {}) => ({ name, blend: 0, cut: true, crease: deep, lip, at: points.map((p) => [...p]) });

/** A block [wide, high, deep] about its middle, turned; it is kept by its eight corners, which may be moved apart from each other (space.js does). `round` its edges. */
export function block(at, [w, h, d], { name = 'form', blend = 0.01, cut = false, turn = [0, 0, 0], round = 0.01 } = {}) {
    const way = turning(turn);
    return { name, blend, cut, block: round, at: Array.from({ length: 8 }, (_, i) => turn3(way, [(i & 1 ? 0.5 : -0.5) * w, (i & 2 ? 0.5 : -0.5) * h, (i & 4 ? 0.5 : -0.5) * d]).map((v, e) => v + at[e])) };
}

/** Where a place goes to: turned by `turn` (or the matrix `way`) and grown about `about`, then moved by `to`. */
export function pose({ turn = [0, 0, 0], way = turning(turn), to = [0, 0, 0], scale = 1, about = [0, 0, 0] } = {}) {
    return (p) => turn3(way, p.slice(0, 3).map((v, i) => (v - about[i]) * scale)).map((v, i) => v + about[i] + to[i]);
}
/** Parts so moved. */
export function posed(parts, o = {}) {
    const go = pose(o), way = o.way ?? turning(o.turn), k = o.scale ?? 1;
    return parts.map((q) => ({ ...q, blend: q.blend * k, at: q.at.map((p) => (p.length > 3 ? [...go(p), p[3] * k] : go(p))), ...(q.block !== undefined ? { block: q.block * k } : {}), ...(q.r ? { r: q.r.map((v) => v * k), way: times(way, q.way) } : {}) }));
}
/** A thing with `parts`, a `to` that takes its own places to where they are, and its `size`, moved as a whole. */
export const carried = (thing, o = {}) => { const go = pose(o); return { ...thing, parts: posed(thing.parts, o), to: (p) => go(thing.to(p)), size: thing.size * (o.scale ?? 1) }; };

/** The joint between two places, for an arm or a leg of two lengths, bending `toward` a way. */
export function reach(a, b, [first, second], toward = [0, 1, 0]) {
    const v = b.map((c, i) => c - a[i]), far = Math.hypot(...v) || 1e-6, d = Math.min(far, (first + second) * 0.999), dir = v.map((c) => c / far), along = (first * first - second * second + d * d) / (2 * d), out = Math.sqrt(Math.max(0, first * first - along * along));
    const dot = toward[0] * dir[0] + toward[1] * dir[1] + toward[2] * dir[2], side = unit(toward.map((c, i) => c - dot * dir[i]));
    return a.map((c, i) => c + dir[i] * along + side[i] * out);
}

// ── how far a place is from it all ──
const smin = (a, b, k) => { const h = k - Math.abs(a - b); return (a < b ? a : b) - (h > 0 ? h * h / (4 * k) : 0); };
const FACES = [[0, 2, 6, 4], [1, 3, 7, 5], [0, 1, 5, 4], [2, 3, 7, 6], [0, 1, 3, 2], [4, 5, 7, 6]];
/** A block's six sides as planes [x, y, z, how far out], from its corners. */
function planesOf(pts) {
    const mid = [0, 1, 2].map((e) => pts.reduce((s, p) => s + p[e], 0) / 8);
    return FACES.map((f) => {
        const [a, b, c, d] = f.map((i) => pts[i]), n = unit(cross(c.slice(0, 3).map((v, e) => v - a[e]), d.slice(0, 3).map((v, e) => v - b[e]))), on = [0, 1, 2].map((e) => (a[e] + b[e] + c[e] + d[e]) / 4);
        const out = n[0] * (on[0] - mid[0]) + n[1] * (on[1] - mid[1]) + n[2] * (on[2] - mid[2]) < 0 ? n.map((v) => -v) : n;
        return [...out, out[0] * on[0] + out[1] * on[1] + out[2] * on[2]];
    });
}
/** Parts made ready to be asked, in the order of their names' first coming. */
function ready(parts, scale = 1, at = [0, 0]) {
    const names = [...new Set(parts.map((q) => q.name))];
    const items = parts.map((q) => {
        const pts = q.at.map((p) => [at[0] + p[0] * scale, at[1] + p[1] * scale, p[2] * scale, (p[3] ?? 0) * scale]), r = q.r?.map((v) => v * scale), far = r ? Math.max(...r) : 0, over = pts.map((p) => p[3] * (q.crease === undefined ? 1 : 3.4) + far + q.blend * scale);
        const lo = [0, 1, 2].map((e) => Math.min(...pts.map((p, i) => p[e] - over[i]))), hi = [0, 1, 2].map((e) => Math.max(...pts.map((p, i) => p[e] + over[i])));
        const w = q.way && [0, 1, 2].flatMap((j) => q.way.map((row) => row[j]));       // (its columns: from the page back to its own axes)
        return { crease: q.crease, lip: q.lip, g: names.indexOf(q.name), k: Math.max(1e-4, q.blend * scale), cut: q.cut, pts, r, w, lo, hi, planes: q.block === undefined ? null : planesOf(pts), round: Math.max(1e-4, (q.block ?? 0) * scale) };
    });
    return { names, items: items.map((it, i) => [it, i]).sort((a, b) => a[0].g - b[0].g || a[1] - b[1]).map(([it]) => it) };
}
function one(it, x, y, z) {
    if (it.r) {
        const c = it.pts[0], w = it.w, [rx, ry, rz] = it.r, u = x - c[0], v = y - c[1], t = z - c[2];
        const a = (w[0] * u + w[1] * v + w[2] * t) / rx, b = (w[3] * u + w[4] * v + w[5] * t) / ry, e = (w[6] * u + w[7] * v + w[8] * t) / rz, k0 = Math.sqrt(a * a + b * b + e * e), a1 = a / rx, b1 = b / ry, e1 = e / rz, k1 = Math.sqrt(a1 * a1 + b1 * b1 + e1 * e1);
        return k1 < 1e-9 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
    }
    if (it.planes) {
        let d = -1e9;
        for (const n of it.planes) { const v = n[0] * x + n[1] * y + n[2] * z - n[3]; d = d < -1e8 ? v : -smin(-d, -v, it.round); }
        return d;
    }
    let near = Infinity;
    const p = it.pts;
    for (let i = 0; i < Math.max(1, p.length - 1); i++) {
        const a = p[i], b = p[i + 1] ?? a, dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], u = x - a[0], v = y - a[1], w = z - a[2], t = Math.min(1, Math.max(0, (u * dx + v * dy + w * dz) / Math.max(1e-9, dx * dx + dy * dy + dz * dz)));
        const e = u - dx * t, f = v - dy * t, g = w - dz * t, d = Math.sqrt(e * e + f * f + g * g) - a[3] - (b[3] - a[3]) * t;
        if (d < near) near = d;
    }
    return near;
}
/** How far a crease takes the surface in at a place. */
function pressed(it, x, y, z) {
    let near = Infinity, wide = 0;
    if (x < it.lo[0] || x > it.hi[0] || y < it.lo[1] || y > it.hi[1] || z < it.lo[2] || z > it.hi[2]) return 0;
    const p = it.pts;
    for (let i = 0; i < p.length - 1; i++) {
        const a = p[i], b = p[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], u = x - a[0], v = y - a[1], w = z - a[2], t = Math.min(1, Math.max(0, (u * dx + v * dy + w * dz) / Math.max(1e-9, dx * dx + dy * dy + dz * dz)));
        const e = u - dx * t, f = v - dy * t, g = w - dz * t, r = Math.max(1e-6, a[3] + (b[3] - a[3]) * t), q = (e * e + f * f + g * g) / (r * r);
        if (q < near) { near = q; wide = r; }
    }
    if (near > 11.5) return 0;
    const far = Math.sqrt(near) - 1.75;
    return it.crease * wide * (Math.exp(-near * 1.4) - it.lip * Math.exp(-far * far * 1.8));
}
let whose = -1;
/** The distance to the nearest surface, with the number of its name left in `whose`. */
function distance(items, x, y, z) {
    let best = 1e9, g = -1, d = 1e9;
    whose = -1;
    for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.g !== g) { if (d < best) { best = d; whose = g; } g = it.g; d = 1e9; }
        if (it.crease !== undefined) { if (d < 1e8) d += pressed(it, x, y, z); continue; }
        const v = one(it, x, y, z);
        if (it.cut) { if (d < 1e8) d = -smin(-d, v, it.k); } else d = d > 1e8 ? v : smin(d, v, it.k);
    }
    if (d < best) { best = d; whose = g; }
    return best;
}
/** Down a line from the front to where it is met: its z, or null. */
function meet(items, x, y, top, foot, fine) {
    for (let z = top, n = 0; n < 90 && z > foot; n++) { const d = distance(items, x, y, z); if (d < fine) return z; z -= Math.max(d * 0.85, fine); }
    return null;
}
/** How far toward us the front of these parts is at x, y, in their own unit: (x, y) => z, or null where there is nothing. For marking places on a face. */
export function front(parts) {
    const { items } = ready(parts), top = Math.max(...items.map((it) => it.hi[2])), foot = Math.min(...items.map((it) => it.lo[2]));
    return (x, y) => meet(items, x, y, top, foot, (top - foot) * 0.0008);
}
/** Where a line from one place to another first meets these parts (those of one `name`, or all), or null: (from, to) => [x, y, z]. */
export function meeting(parts, name = null) {
    const { items } = ready(name === null ? parts : parts.filter((q) => q.name === name));
    return (from, to) => {
        const far = Math.hypot(...to.map((v, i) => v - from[i])), d = to.map((v, i) => (v - from[i]) / far);
        for (let t = 0, n = 0; n < 160 && t < far; n++) { const p = from.map((v, i) => v + d[i] * t), near = distance(items, ...p); if (near < far * 0.0004) return p; t += Math.max(near * 0.85, far * 0.0004); }
        return null;
    };
}

/**
 * The parts seen from straight in front, with [0, 0, 0] at the page's `at` and a unit `scale` px. `cells` is how
 * many places it is looked at along its longer side; `within` [x, y, w, h] looks only at that part of the page.
 */
export function solid(parts, { at = [0, 0], scale = 1, cells = 190, within = null } = {}) {
    const { names, items } = ready(parts, scale, at), solids = items.filter((it) => !it.cut), lo = [0, 1, 2].map((e) => Math.min(...solids.map((it) => it.lo[e]))), hi = [0, 1, 2].map((e) => Math.max(...solids.map((it) => it.hi[e])));
    if (within) { lo[0] = Math.max(lo[0], within[0]); lo[1] = Math.max(lo[1], within[1]); hi[0] = Math.min(hi[0], within[0] + within[2]); hi[1] = Math.min(hi[1], within[1] + within[3]); }
    const step = Math.max(hi[0] - lo[0], hi[1] - lo[1], 1) / cells, x0 = lo[0] - 3 * step, y0 = lo[1] - 3 * step, wide = Math.ceil((hi[0] - lo[0]) / step) + 7, tall = Math.ceil((hi[1] - lo[1]) / step) + 7;
    const who = new Int16Array(wide * tall).fill(-1), deep = new Float32Array(wide * tall), nx = new Float32Array(wide * tall), ny = new Float32Array(wide * tall), nz = new Float32Array(wide * tall), e = step * 0.35;
    for (let j = 3; j < tall - 3; j++) {
        const y = y0 + j * step, row = items.filter((it) => y >= it.lo[1] && y <= it.hi[1]);
        if (row.length) for (let i = 3; i < wide - 3; i++) {
            const x = x0 + i * step, here = row.filter((it) => x >= it.lo[0] && x <= it.hi[0]);
            if (!here.length) continue;
            const z = meet(here, x, y, hi[2], lo[2], step * 0.08);
            if (z === null) continue;
            const c = j * wide + i;
            distance(here, x, y, z); who[c] = whose; deep[c] = z;
            // The way it faces: how the distance grows, four ways about.
            const a = distance(items, x + e, y - e, z - e), b = distance(items, x - e, y - e, z + e), f = distance(items, x - e, y + e, z - e), g = distance(items, x + e, y + e, z + e), u = a - b - f + g, v = f + g - a - b, w = b + g - a - f, l = Math.hypot(u, v, w) || 1;
            nx[c] = u / l; ny[c] = v / l; nz[c] = w / l;
        }
    }
    const number = (name) => { const g = names.indexOf(name); if (g < 0) throw new Error(`the solid has no '${name}'; it has ${names.join(', ')}`); return g; };
    const cell = (x, y) => { const i = Math.round((x - x0) / step), j = Math.round((y - y0) / step); return i < 0 || j < 0 || i >= wide || j >= tall ? -1 : j * wide + i; };
    /** The nearest cell of a name (or of any) to a place, no more than two away. */
    const about = (x, y, g) => {
        const c = cell(x, y), ok = (k) => k >= 0 && who[k] >= 0 && (g < 0 || who[k] === g);
        if (c < 0 || ok(c)) return c;
        for (const r of [1, 2]) for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, r], [r, -r], [-r, -r]]) if (ok(c + a + b * wide)) return c + a + b * wide;
        return -1;
    };
    const lines = new Map(), shades = new Map();

    const me = {
        names, scale, at, step,
        /** A place in the parts' own unit, on the page: [x, y, z]. */
        place: ([x, y, z = 0]) => [at[0] + x * scale, at[1] + y * scale, z * scale],
        /** Whether such a place can be seen, or is no more than `slack` (its unit) behind what is. */
        sees(p, slack = 0.04) { const [x, y, z] = me.place(p), c = cell(x, y); return c >= 0 && (who[c] < 0 || deep[c] <= z + slack * scale); },
        /** The name of what is seen at a place on the page, or null. */
        on: (x, y) => { const c = cell(x, y); return c < 0 || who[c] < 0 ? null : names[who[c]]; },
        /** How near it is there, px toward us, or null. */
        depth: (x, y) => { const c = about(x, y, -1); return c < 0 || who[c] < 0 ? null : deep[c]; },
        /** (x, y) => the way the surface faces there, or null: for the whole of it or for one name. */
        facing(name = null) {
            const g = name === null ? -1 : number(name);
            return (x, y) => {
                const c = about(x, y, g);
                if (c < 0 || who[c] < 0 || (g >= 0 && who[c] !== g)) return null;
                // (Eased with its neighbours of the same name, so that no cell shows.)
                let a = 0, b = 0, d = 0;
                for (const k of [c, c - 1, c + 1, c - wide, c + wide]) if (who[k] === who[c]) { a += nx[k]; b += ny[k]; d += nz[k]; }
                const l = Math.hypot(a, b, d) || 1;
                return [a / l, b / l, d / l];
            };
        },
        /** The outlines of what is seen of a name (or, with none, of everything together), the largest first; `holes` with those that go round nothing. */
        outlines(name = null, { holes = false } = {}) {
            if (!lines.has(name)) {
                const g = name === null ? -1 : number(name), is = new Float32Array(wide * tall), soft = new Float32Array(wide * tall).fill(0.5);
                for (let c = 0; c < is.length; c++) is[c] = who[c] >= 0 && (g < 0 || who[c] === g) ? 1 : 0;
                for (let j = 1; j < tall - 1; j++) for (let i = 1; i < wide - 1; i++) { const c = j * wide + i; soft[c] = 0.46 - (is[c] * 4 + 2 * (is[c - 1] + is[c + 1] + is[c - wide] + is[c + wide]) + is[c - wide - 1] + is[c - wide + 1] + is[c + wide - 1] + is[c + wide + 1]) / 16; }
                lines.set(name, zeroLines(soft, wide - 1, tall - 1, x0, y0, step));
            }
            const all = lines.get(name), way = Math.sign(sizeOf(all[0] ?? [[0, 0]]));
            return holes ? all : all.filter((o) => Math.sign(sizeOf(o)) === way);
        },
        /** The outlines of all the names `which` says yes to, as one shape. */
        outlineOf(which) {
            const yes = names.map((n) => which(n)), key = `:${names.filter((_, i) => yes[i]).join(':')}`;
            if (!lines.has(key)) {
                const is = Float32Array.from(who, (g) => (g >= 0 && yes[g] ? 1 : 0)), soft = new Float32Array(wide * tall).fill(0.5);
                for (let j = 1; j < tall - 1; j++) for (let i = 1; i < wide - 1; i++) { const c = j * wide + i; soft[c] = 0.46 - (is[c] * 4 + 2 * (is[c - 1] + is[c + 1] + is[c - wide] + is[c + wide]) + is[c - wide - 1] + is[c - wide + 1] + is[c + wide - 1] + is[c + wide + 1]) / 16; }
                lines.set(key, zeroLines(soft, wide - 1, tall - 1, x0, y0, step));
            }
            return lines.get(key);
        },
        /** (x, y) => 0 to 1, how much of the light at `light` something in front of it keeps from a place. `soft` how wide its edge is. */
        shadow(light, { soft = 7, reach: far = Math.max(wide, tall) * step } = {}) {
            const key = `${light}:${soft}:${far}`;
            if (!shades.has(key)) {
                const L = unit(light), w = Math.ceil(wide / 2), h = Math.ceil(tall / 2), out = new Float32Array(w * h);
                for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
                    const c = 2 * j * wide + 2 * i;
                    if (who[c] < 0 || nx[c] * L[0] + ny[c] * L[1] + nz[c] * L[2] < 0.02) continue;
                    const x = x0 + 2 * i * step + nx[c] * step * 2, y = y0 + 2 * j * step + ny[c] * step * 2, z = deep[c] + nz[c] * step * 2;
                    let left = 1;
                    for (let t = step * 2, n = 0; n < 22 && t < far && left > 0.03; n++) { const d = distance(items, x + L[0] * t, y + L[1] * t, z + L[2] * t); left = Math.min(left, soft * d / t); t += Math.max(d, step * 1.2); }
                    out[j * w + i] = 1 - Math.max(0, left);
                }
                shades.set(key, (x, y) => {
                    const u = Math.min(w - 1.001, Math.max(0, (x - x0) / step / 2)), v = Math.min(h - 1.001, Math.max(0, (y - y0) / step / 2)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
                    return (out[j * w + i] * (1 - f) + out[j * w + i + 1] * f) * (1 - g) + (out[(j + 1) * w + i] * (1 - f) + out[(j + 1) * w + i + 1] * f) * g;
                });
            }
            return shades.get(key);
        },
        /**
         * The way something combed lies: hair `from` a crown or a parting, or drawn `to` a knot (places in the
         * parts' unit), kept to the surface. (x, y) => radians on the page.
         */
        combed({ from = null, to = null }) {
            const [cx, cy, cz] = me.place(from ?? to), sign = from ? 1 : -1, face = me.facing();
            return (x, y) => {
                const n = face(x, y) ?? [0, 0, 1], v = [x - cx, y - cy, (me.depth(x, y) ?? cz) - cz].map((q) => q * sign), d = v[0] * n[0] + v[1] * n[1] + v[2] * n[2], u = v[0] - d * n[0], w = v[1] - d * n[1];
                return Math.hypot(u, w) < 1e-3 ? 1.57 : Math.atan2(w, u);
            };
        },
    };
    return me;
}

/**
 * The parts of a solid painted, each name with its own tones from dark to light (or { tones, size, `fine` (how
 * many times its usual brush) and whatever else model() takes }), in the order given. 'skin' is for every name that begins with that word.
 * What stands in another's light is dark: `shadow` 0 to 1 how much. And what is under something that stands out over
 * it is darker whatever the light (a neck under its jaw, a brow under hair, a leg under a hem): `under` how much. `lost` stretches
 * of the edge, on the side away from the light, are taken into what is behind.
 */
export function paintParts(p, s, looks, { light = [-0.55, -0.6, 0.6], shadow = 1, under = 0.65, lost = 0, seed = 1, name: called = 'forms', ...o } = {}) {
    const cast = shadow ? s.shadow(light) : () => 0, above = under ? s.shadow([light[0] * 0.5, -0.62, 0.78]) : () => 0, kept = (x, y) => Math.max(cast(x, y) * shadow, above(x, y) * under);
    const here = (x, y) => s.depth(x, y) !== null, round = (l) => l.reduce((d, q, i) => d + Math.hypot(q[0] - l[(i + 1) % l.length][0], q[1] - l[(i + 1) % l.length][1]), 0);
    return p.passage(called, () => {
        for (const [key, look] of Object.entries(looks)) {
            const { tones, size = null, fine = 1, ...own } = Array.isArray(look) ? { tones: look } : look, those = s.names.filter((n) => n === key || n.startsWith(`${key} `));
            if (!those.length) throw new Error(`the solid has nothing called '${key}'; it has ${s.names.join(', ')}`);
            for (const n of those) for (const [i, outline] of s.outlines(n).entries()) {
                const across = Math.sqrt(Math.abs(sizeOf(outline)));
                // (An eye too small to be modelled is one touch, and not left out.)
                if (across < 5) { if (across > 1.2 && key.split(' ')[0] === 'eye') p.brush([[0, 1].map((e) => outline.reduce((a, q) => a + q[e], 0) / outline.length)], tones[0], { ...o, brush: 'round', manner: 'dab', size: Math.max(2, across * 1.15) }); continue; }
                // (A gate is as broad as its bars, not as its whole: the brush is for the thickness, and what is seen through it is left alone.)
                const holes = s.outlines(n, { holes: true }).filter((q) => Math.sign(sizeOf(q)) !== Math.sign(sizeOf(outline)) && within(outline, ...q[0])), thick = 2 * (Math.abs(sizeOf(outline)) - holes.reduce((a, q) => a + Math.abs(sizeOf(q)), 0)) / (round(outline) + holes.reduce((a, q) => a + round(q), 0));
                const wide = Math.max(2.5, Math.min(size ?? Math.min(34, across / 8), across / 3, Math.max(3, thick * 0.8)) * fine);
                model(p, outline, tones, {
                    here, holes, light, cover: 2.1, length: 2.4, bounce: 0.2, ...(key.split(' ')[0] === 'skin' ? { most: 0.92 } : {}), ...o, ...own, size: wide, facing: s.facing(n), shadow: kept, seed: seed + i + Math.floor(chance(n.length, i) * 90), name: n });
            }
        }
        const line = lost ? s.outlines()[0] ?? [] : [], n = line.length, way = sizeOf(line.length ? line : [[0, 0]]) > 0 ? 1 : -1;
        // (Chosen from the edges in shade, no two near each other.)
        const dim = line.map((q, i) => { const a = line[(i + n - 3) % n], b = line[(i + 3) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [i, ((b[1] - a[1]) * light[0] - (b[0] - a[0]) * light[1]) / l * way + 0.4 * chance(seed, i >> 4)]; }).sort((a, b) => a[1] - b[1]), at = [];
        for (const [i] of dim) { if (at.length >= lost) break; if (at.every((k) => Math.min(Math.abs(k - i), n - Math.abs(k - i)) > n / 7)) at.push(i); }
        for (const i of at) { const half = Math.round(n * (0.02 + 0.025 * chance(seed, i))); lose(p, Array.from({ length: 2 * half + 1 }, (_, k) => line[(i + k - half + n) % n]).filter((_, k) => k % 3 === 0), { much: Math.min(7, Math.max(3, Math.sqrt(Math.abs(sizeOf(line))) / 60)) }); }
    });
}
