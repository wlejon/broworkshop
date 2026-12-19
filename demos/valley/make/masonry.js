// masonry.js — what masons make: walls of coursed rubble to any outline, rings
// of wedge stones over an opening, and setts laid along a way. Every stone is
// its own, cut to the outline where it meets it, standing a little proud of a
// bed of mortar. Shapes are lib/nature/made.js's: { p, n, q, i }.
import { random } from "/lib/nature/noise.js";
import { triangles } from "/lib/nature/made.js";

const empty = () => ({ p: [], n: [], q: [], i: [] });
const area = (poly) => poly.reduce((s, [x, y], k) => { const [a, b] = poly[(k + 1) % poly.length]; return s + x * b - a * y; }, 0) / 2;

/** `poly` with what lies past the line a x + b y = c cut off it. */
function clipped(poly, a, b, c) {
    const out = [];
    for (let k = 0; k < poly.length; k++) {
        const p = poly[k], r = poly[(k + 1) % poly.length], dp = a * p[0] + b * p[1] - c, dr = a * r[0] + b * r[1] - c;
        if (dp <= 0) out.push(p);
        if ((dp < 0 && dr > 0) || (dp > 0 && dr < 0)) { const t = dp / (dp - dr); out.push([p[0] + t * (r[0] - p[0]), p[1] + t * (r[1] - p[1])]); }
    }
    return out;
}

/**
 * `poly` without the spikes that cutting an outline with a hollow in it
 * leaves: where it goes out along a line and comes back on the same.
 */
function trimmed(poly) {
    const out = [...poly];
    for (let k = 0, since = 0; out.length >= 3 && since <= out.length; since++) {
        k %= out.length;
        const n = out.length, a = out[(k + n - 1) % n], p = out[k], b = out[(k + 1) % n];
        const ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1], l = Math.hypot(ux, uy) * Math.hypot(vx, vy);
        if (l < 1e-12 || (Math.abs(ux * vy - uy * vx) < 1e-6 * l && ux * vx + uy * vy < 0)) { out.splice(k, 1); k = (k + n - 2) % (n - 1 || 1); since = -1; } else k++;
    }
    return out;
}

/** The outline's points, none farther apart than `far` and none closer than a quarter of it. */
function evened(poly, far) {
    const out = [];
    // (Of many short ways one after another, as a curve's are, as many are kept as make up that much.)
    let passed = 0;
    for (let k = 0; k < poly.length; k++) {
        const p = poly[k], r = poly[(k + 1) % poly.length], l = Math.hypot(r[0] - p[0], r[1] - p[1]);
        passed += l;
        if (passed < far * 0.25) continue;
        passed = 0;
        const n = Math.ceil(l / far);
        for (let j = 0; j < n; j++) out.push([p[0] + (r[0] - p[0]) * j / n, p[1] + (r[1] - p[1]) * j / n]);
    }
    return out;
}

/** `poly` (anticlockwise) drawn in by `d`, its corners rounded off as it is. */
function inset(poly, d) {
    const n = poly.length;
    return poly.map((p, k) => {
        const a = poly[(k + n - 1) % n], b = poly[(k + 1) % n];
        const e1 = [p[0] - a[0], p[1] - a[1]], e2 = [b[0] - p[0], b[1] - p[1]], l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1;
        // (Inward is to the left of the way round.)
        let x = -e1[1] / l1 - e2[1] / l2, y = e1[0] / l1 + e2[0] / l2;
        const l = Math.hypot(x, y) || 1, turn = Math.max(0.5, l / 2);
        return [p[0] + x / l * d / turn, p[1] + y / l * d / turn];
    });
}

/**
 * One stone: `poly` (anticlockwise, in x and y) `deep` thick about z = 0, its
 * edges rounded by about `ease`, its two faces and its sides uneven.
 */
export function stone(poly, deep, rnd, { ease = 0.02, gap = 0.006, rough = 1, plain = false } = {}) {
    const s = empty();
    let ring = evened(poly, Math.max(0.11, (plain ? 0.6 : 0.27) * Math.sqrt(Math.abs(area(poly)))));
    if (ring.length < 3 || Math.abs(area(ring)) < 4e-4) return s;
    if (area(ring) < 0) ring.reverse();
    ring = inset(ring, gap).map(([x, y]) => [x + 0.006 * rough * (rnd() - 0.5), y + 0.006 * rough * (rnd() - 0.5)]);
    const n = ring.length, mid = ring.reduce((m, p) => [m[0] + p[0] / n, m[1] + p[1] / n], [0, 0]);
    const wide = Math.sqrt(Math.abs(area(ring))), e = Math.min(ease * (0.7 + 0.6 * rnd()), wide * 0.2, deep * 0.3);
    // (Each face leans its own way and swells a little.)
    const face = () => ({ lean: [(rnd() - 0.5) * 0.09 * rough, (rnd() - 0.5) * 0.09 * rough], out: 0.018 * rough * rnd(), swell: (0.006 + 0.014 * rnd()) * rough });
    const faces = [face(), face()], half = deep / 2;
    const zOf = (side, x, y, inward) => { const f = faces[side]; return half + f.out + f.lean[0] * (x - mid[0]) + f.lean[1] * (y - mid[1]) - e * (1 - inward) ** 2 + f.swell * inward; };
    const put = (x, y, z, nx, ny, nz) => { const l = Math.hypot(nx, ny, nz) || 1; s.p.push(x, y, z); s.n.push(nx / l, ny / l, nz / l); s.q.push(x, y, z); return s.p.length / 3 - 1; };
    const outward = ring.map((p, k) => { const a = ring[(k + n - 1) % n], b = ring[(k + 1) % n], x = b[1] - a[1], y = a[0] - b[0], l = Math.hypot(x, y) || 1; return [x / l, y / l]; });
    const loops = [];
    for (const side of [0, 1]) {
        const sign = side ? -1 : 1, f = faces[side];
        for (const [inward, slope] of plain ? [[0, 0.3], [1, 3.5]] : [[0, 0.12], [0.35, 0.8], [1, 3.5]]) {
            const at = inset(ring, e * (1 - Math.cos(inward * Math.PI / 2)) * 1.6);
            loops.push(at.map(([x, y], k) => put(x, y, sign * zOf(side, x, y, inward), outward[k][0] - sign * 0 - f.lean[0] * (slope > 1 ? slope : 0), outward[k][1] - f.lean[1] * (slope > 1 ? slope : 0), sign * slope)));
        }
        // The face itself, from its edge in to its middle.
        const edge = loops.at(-1).map((v) => [s.p[3 * v], s.p[3 * v + 1]]), flat = triangles([edge]);
        const rim = edge.map(([x, y]) => put(x, y, sign * zOf(side, x, y, 1), -f.lean[0] * sign + 0.12 * (x - mid[0]) / wide, -f.lean[1] * sign + 0.12 * (y - mid[1]) / wide, sign));
        for (const v of flat) s.i.push(rim[v]);
    }
    // (Round the sides: from the front's edge to the back's, and over each edge.)
    const join = (a, b) => { for (let k = 0; k < n; k++) { const l = (k + 1) % n; s.i.push(a[k], b[k], a[l], b[k], b[l], a[l]); } };
    const half2 = loops.length / 2;
    for (let k = 0; k + 1 < half2; k++) { join(loops[k], loops[k + 1]); join(loops[half2 + k], loops[half2 + k + 1]); }
    join(loops[0], loops[half2]);
    return s;
}

const bounds = (poly) => poly.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [1e9, 1e9, -1e9, -1e9]);
/** Where along y = h the outline is crossed. */
const crossings = (poly, h) => poly.flatMap(([x, y], k) => { const [a, b] = poly[(k + 1) % poly.length]; return (y > h) !== (b > h) ? [x + (h - y) / (b - y) * (a - x)] : []; }).sort((a, b) => a - b);

/**
 * A wall to `outline` ([x, y] points, in order round it), `thick` about z = 0:
 * { stones: [shape], mortar: shape or null }. `course` is about how high a
 * course is; `long` how long a stone, for its height. Dry: no mortar, wider
 * joints. `holes` are outlines of what is left open in it. Great blocks, in
 * courses of 0.34 and up, are cut with fewer corners than rubble is: there are
 * many of them in a castle, and they are seen from farther.
 */
export function wall(outline, thick, { course = 0.22, long = [1.2, 2.6], seed = 1, dry = false, ease = 0.022, holes = [] } = {}) {
    const rnd = random(seed * 7919 + 11), whole = area(outline) < 0 ? [...outline].reverse() : outline, [x0, y0, x1, y1] = bounds(whole), stones = [];
    const gaps = holes.map((h) => (area(h) > 0 ? [...h].reverse() : h)), poly = [...gaps].sort((a, b) => bounds(a)[1] - bounds(b)[1]).reduce(opened, whole);
    const gap = dry ? 0.008 : 0.005, levels = gaps.flatMap((h) => { const b = bounds(h); return [b[1], b[3]]; }).sort((a, b) => a - b);
    for (let y = y0; y < y1 - 1e-3;) {
        let high = course * (0.72 + 0.56 * rnd());
        // (No sliver left at the top.)
        if (y1 - y - high < course * 0.45) high = y1 - y;
        // (A course ends where a hole begins or ends.)
        for (const e of levels) if (e - y > course * 0.3 && e - y - high < course * 0.35) { high = e - y; break; }
        const row = clipped(clipped(poly, 0, -1, -y), 0, 1, y + high);
        if (row.length >= 3) {
            const at = crossings(poly, y + high / 2), runs = [];
            // (A cut down from a hole parts nothing.)
            for (let k = 0; k + 1 < at.length; k += 2) if (runs.length && at[k] - runs.at(-1)[1] < 1e-6) runs.at(-1)[1] = at[k + 1]; else runs.push([at[k], at[k + 1]]);
            if (!runs.length) runs.push([x0, x1]);
            runs[0][0] = x0 - 1;
            runs.at(-1)[1] = x1 + 1;
            for (let r = 0; r + 1 < runs.length; r++) { const m = (runs[r][1] + runs[r + 1][0]) / 2; runs[r][1] = m; runs[r + 1][0] = m; }
            for (const [from, to] of runs) {
                let a = from;
                const part = trimmed(clipped(clipped(row, -1, 0, -from), 1, 0, to));
                if (part.length < 3) continue;
                const [lx, , rx] = bounds(part);
                a = Math.max(a, lx);
                const end = Math.min(to, rx);
                while (a < end - 1e-3) {
                    let wide = high * (long[0] + (long[1] - long[0]) * rnd());
                    if (end - a - wide < high * 0.8) wide = end - a < high * (long[1] + 0.6) ? end - a : (end - a) / 2;
                    const lean = (rnd() - 0.5) * 0.12 * high, b = a + wide;
                    const cut = trimmed(clipped(clipped(part, -1, lean / high, -a + lean * (y + high / 2) / high), 1, -lean / high, b - lean * (y + high / 2) / high));
                    if (cut.length >= 3) { const one = stone(cut, thick, rnd, { ease, gap, plain: course >= 0.34 }); if (one.i.length) stones.push(one); }
                    a = b;
                }
            }
        }
        y += high;
    }
    return { stones, mortar: dry ? null : bed([whole, ...gaps], thick - 0.035) };
}

/** `poly` (anticlockwise) with `hole` (clockwise) let into it by a cut straight down from its lowest point. */
function opened(poly, hole) {
    const low = hole.reduce((m, p, k) => (p[1] < hole[m][1] ? k : m), 0), [hx, hy] = hole[low];
    let at = -1, y = -1e9;
    for (const [k, a] of poly.entries()) {
        const b = poly[(k + 1) % poly.length];
        if ((a[0] > hx) === (b[0] > hx)) continue;
        const there = a[1] + (hx - a[0]) / (b[0] - a[0]) * (b[1] - a[1]);
        if (there <= hy + 1e-9 && there > y) { y = there; at = k; }
    }
    // (One that is not in it opens nothing.)
    return at < 0 ? poly : [...poly.slice(0, at + 1), [hx, y], ...hole.slice(low), ...hole.slice(0, low + 1), [hx, y], ...poly.slice(at + 1)];
}

/** The mortar a wall's stones are set in: its outline and those of its holes, a little thinner than it. */
function bed(loops, thick) {
    const s = empty(), flats = loops.map((l) => inset(evened(l, 0.5), 0.02));
    for (const sign of [1, -1]) {
        const from = s.p.length / 3;
        for (const [x, y] of flats.flat()) { s.p.push(x, y, sign * thick / 2); s.n.push(0, 0, sign); s.q.push(x, y, 0); }
        for (const v of triangles(flats)) s.i.push(v + from);
    }
    for (const flat of flats) for (let k = 0, n = flat.length; k < n; k++) {
        const a = flat[k], b = flat[(k + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, from = s.p.length / 3;
        for (const [x, y] of [a, b]) for (const z of [thick / 2, -thick / 2]) { s.p.push(x, y, z); s.n.push((b[1] - a[1]) / l, (a[0] - b[0]) / l, 0); s.q.push(x, z, y); }
        s.i.push(from, from + 1, from + 2, from + 1, from + 3, from + 2);
    }
    return s;
}

/** `shape`, made about z = 0, bent round the upright axis: x = 0 to the front (+z), `r` m from it, and x going round it. */
export function bent(shape, r) {
    const { p, n } = shape;
    for (let v = 0; v < p.length; v += 3) {
        const a = p[v] / r, s = Math.sin(a), c = Math.cos(a), out = r + p[v + 2], x = n[v], z = n[v + 2];
        p[v] = out * s; p[v + 2] = out * c;
        n[v] = x * c + z * s; n[v + 2] = z * c - x * s;
    }
    return shape;
}

/** A wall to `outline` (see wall()), its x measured round a tower whose walls' middle is `r` from its axis: { stones, mortar }. */
export function roundWall(outline, thick, r, { holes = [], dry = false, ...how } = {}) {
    const stones = wall(outline, thick, { holes, dry: true, ...how }).stones.map((s) => bent(s, r));
    if (dry) return { stones, mortar: null };
    // Its mortar, upright strip by strip, each strip where it lies between the outline and the holes.
    const [x0, , x1] = bounds(outline), each = 0.1 * r, loops = [outline, ...holes].map((l) => l.map(([x, y]) => [y, x])), half = (thick - 0.05) / 2, s = empty();
    const cuts = [...new Set([...Array.from({ length: Math.ceil((x1 - x0) / each) + 1 }, (_, k) => Math.min(x1, x0 + k * each)), ...holes.flatMap((h) => { const b = bounds(h); return [b[0] - 0.02, b[2] + 0.02]; })])].sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k++) {
        const a = cuts[k], b = cuts[k + 1], ys = loops.flatMap((l) => crossings(l, (a + b) / 2)).sort((p, q) => p - q);
        if (b - a < 1e-4) continue;
        for (let j = 0; j + 1 < ys.length; j += 2) {
            const lo = ys[j] + 0.02, hi = ys[j + 1] - 0.03;
            if (hi - lo < 0.02) continue;
            const face = (corners, n) => { const from = s.p.length / 3; for (const c of corners) { s.p.push(...c); s.n.push(...n); s.q.push(c[0], c[1], c[2]); } s.i.push(from, from + 1, from + 2, from, from + 2, from + 3); };
            for (const z of [half, -half]) face([[a, lo, z], [b, lo, z], [b, hi, z], [a, hi, z]], [0, 0, Math.sign(z)]);
            for (const [y, up] of [[lo, -1], [hi, 1]]) face([[a, y, half], [b, y, half], [b, y, -half], [a, y, -half]], [0, up, 0]);
            for (const [x, out] of [[a, -1], [b, 1]]) face([[x, lo, half], [x, hi, half], [x, hi, -half], [x, lo, -half]], [out, 0, 0]);
        }
    }
    return { stones, mortar: bent(s, r) };
}

/** The under side of an arch `span` wide that rises `rise`: points from its left springing to its right, [x, y]. */
export function curve(span, rise, n = 40) {
    if (rise >= span / 2) {
        // (Higher than half round: a half ellipse.)
        return Array.from({ length: n + 1 }, (_, k) => { const a = Math.PI * (1 - k / n); return [span / 2 * Math.cos(a), rise * Math.sin(a)]; });
    }
    const r = (span * span / 4 + rise * rise) / (2 * rise), half = Math.asin(span / 2 / r);
    return Array.from({ length: n + 1 }, (_, k) => { const a = half * (2 * k / n - 1); return [r * Math.sin(a), r * Math.cos(a) - r + rise]; });
}

/**
 * The ring of wedge stones over such an opening, `ring` thick and `deep` from
 * front to back, in pieces no deeper than about `each`: [shape].
 */
export function arch(span, rise, ring, deep, { seed = 1, wide = 0.26, each = 0.55 } = {}) {
    const rnd = random(seed * 104729 + 7), line = curve(span, rise, 200), run = [0], stones = [];
    for (let k = 1; k < line.length; k++) run.push(run[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]));
    const long = run.at(-1), n = Math.max(5, 2 * Math.round(long / wide / 2) + 1);
    const at = (d) => {
        let k = 1;
        while (k < line.length - 1 && run[k] < d) k++;
        const t = (d - run[k - 1]) / (run[k] - run[k - 1]), a = line[k - 1], b = line[k], l = run[k] - run[k - 1];
        return { p: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], out: [-(b[1] - a[1]) / l, (b[0] - a[0]) / l] };
    };
    const rows = Math.max(1, Math.round(deep / each));
    for (let k = 0; k < n; k++) {
        const a = at(long * k / n), m = at(long * (k + 0.5) / n), b = at(long * (k + 1) / n), key = k === (n - 1) / 2, up = (o, r) => [o.p[0] + o.out[0] * r, o.p[1] + o.out[1] * r];
        // (The keystone stands proud; the rest vary a little.)
        const r = ring * (key ? 1.16 : 0.96 + 0.1 * rnd());
        const poly = [a.p, m.p, b.p, up(b, r), up(m, r), up(a, r)];
        let z = -deep / 2;
        for (let j = 0; j < rows; j++) {
            const last = j === rows - 1, d = last ? deep / 2 - z : deep / rows * (0.75 + 0.5 * rnd()), s = stone(poly, d - 0.008, rnd, { ease: 0.016, gap: 0.005, rough: 0.7 });
            for (let v = 2; v < s.p.length; v += 3) s.p[v] += z + d / 2;
            stones.push(s);
            z += d;
        }
    }
    return stones;
}

/**
 * Setts laid on a way: `line`, [x, y] from one end to the other as it rises and
 * falls, `wide` about z = 0: [shape]. Each lies square to the way under it.
 * With `plank`, they are planks from side to side of it.
 */
export function paving(line, wide, { size = 0.2, thick = 0.12, seed = 1, plank = false } = {}) {
    const rnd = random(seed * 15485863 + 3), run = [0], stones = [];
    for (let k = 1; k < line.length; k++) run.push(run[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]));
    const at = (d) => { let k = 1; while (k < line.length - 1 && run[k] < d) k++; const t = (d - run[k - 1]) / (run[k] - run[k - 1] || 1); return [line[k - 1][0] + t * (line[k][0] - line[k - 1][0]), line[k - 1][1] + t * (line[k][1] - line[k - 1][1])]; };
    for (let d = 0; d < run.at(-1) - 1e-3;) {
        let long = size * (0.8 + 0.4 * rnd());
        if (run.at(-1) - d - long < size * 0.5) long = run.at(-1) - d;
        const a = at(d), b = at(d + long), c = Math.atan2(b[1] - a[1], b[0] - a[0]), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let z = -wide / 2; z < wide / 2 - 1e-3;) {
            let w = plank ? wide : size * (0.9 + 1.1 * rnd());
            if (wide / 2 - z - w < size * 0.6) w = wide / 2 - z;
            // Cut in the plane of the way, its top up.
            const s = stone([[-l / 2, -w / 2], [l / 2, -w / 2], [l / 2, w / 2], [-l / 2, w / 2]], thick, rnd, plank ? { ease: 0.006, gap: 0.005, rough: 0.12 } : { ease: 0.03, gap: 0.007, rough: 0.8 }), sink = -thick / 2 - (plank ? 0.004 : 0.012) * rnd();
            // (A plank's grain runs along it.)
            if (plank) for (let v = 0; v < s.q.length; v += 3) [s.q[v], s.q[v + 1]] = [s.q[v + 1], s.q[v]];
            for (let v = 0; v < s.p.length; v += 3) {
                for (const [k, lift, dx, dz] of [['p', sink, mid[0], z + w / 2], ['n', 0, 0, 0]]) {
                    const [x, y, h] = [s[k][v], s[k][v + 1], s[k][v + 2] + lift];
                    s[k][v] = x * Math.cos(c) - h * Math.sin(c) + dx;
                    s[k][v + 1] = x * Math.sin(c) + h * Math.cos(c) + (k === 'p' ? mid[1] : 0);
                    s[k][v + 2] = y + dz;
                }
            }
            stones.push(s);
            z += w;
        }
        d += long;
    }
    return stones;
}
