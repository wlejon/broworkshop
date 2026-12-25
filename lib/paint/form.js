// form.js — outlines to paint, made from what a figure is made of.
//
//   import { form, fringe, disc } from '/lib/paint/form.js';
//   const bear = form([[0, -60, 130], [-6, -190, 110],              // body: circles [x, y, radius]
//                      [[-60, -330, 34]], [[60, -330, 34]],
//                      [[-100, -170, 40], [-150, -80, 36]]],        // an arm: a limb through circles
//                     { round: 40 });                               // how far joints fill in
//   page.area(bear, { umber: 0.8 });
//   for (const hair of fringe(bear, { length: 14, lean: [0, 1] })) page.stroke(hair, { umber: 0.8 }, { water: 0.3 });
//
// Every function takes and gives plain lists of points, in the page's px, so what
// one makes another can move, bend or cut.
import { chance } from '/lib/draw/line.js';

const smoothMin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

/** How far outside a limb through circles [x, y, r] a point is; inside, below zero. */
function outside(limb, x, y) {
    let near = Infinity;
    for (let i = 0; i < Math.max(limb.length - 1, 1); i++) {
        const [ax, ay, ar] = limb[i], [bx, by, br] = limb[i + 1] ?? limb[i];
        const dx = bx - ax, dy = by - ay, t = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / Math.max(dx * dx + dy * dy, 1e-9), 0), 1);
        near = Math.min(near, Math.hypot(x - ax - dx * t, y - ay - dy * t) - (ar + (br - ar) * t));
    }
    return near;
}

/**
 * The outline about circles and limbs grown together. `parts` are circles
 * [x, y, r] or limbs [[x, y, r], ...], tapering from one circle to the next;
 * `round` is how softly they join; `less` parts are cut away. The largest piece
 * is given (`all`: every piece, a list of outlines). `step` is its points' spacing.
 */
export function form(parts, { round = 24, less = [], step = 7, all = false } = {}) {
    const limbs = parts.map((p) => (Array.isArray(p[0]) ? p : [p])), cuts = less.map((p) => (Array.isArray(p[0]) ? p : [p]));
    const flat = limbs.flat(), m = round + 2 * step;
    const x0 = Math.min(...flat.map((c) => c[0] - c[2])) - m, y0 = Math.min(...flat.map((c) => c[1] - c[2])) - m;
    const nx = Math.ceil((Math.max(...flat.map((c) => c[0] + c[2])) + m - x0) / step), ny = Math.ceil((Math.max(...flat.map((c) => c[1] + c[2])) + m - y0) / step);
    const d = new Float32Array((nx + 1) * (ny + 1));
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        const x = x0 + i * step, y = y0 + j * step;
        let v = Infinity;
        for (const l of limbs) v = v === Infinity ? outside(l, x, y) : smoothMin(v, outside(l, x, y), Math.max(round, 1e-3));
        for (const c of cuts) v = Math.max(v, -outside(c, x, y));
        d[j * (nx + 1) + i] = v;
    }
    const pieces = zeroLines(d, nx, ny, x0, y0, step);
    return all ? pieces : pieces[0] ?? [];
}

/**
 * The outlines where a grid of numbers goes through nothing, below it inside: (nx + 1) by (ny + 1) of them,
 * `step` apart from [x0, y0], none below it at the rim. The largest first; a hole goes round the other way.
 */
export function zeroLines(d, nx, ny, x0, y0, step) {
    // A piece a cell, each joined to the piece its end is shared with.
    const next = new Map(), place = new Map();
    const cross = (i, j, e) => {   // edge 0: to the right of a corner; 1: below it
        const key = (j * (nx + 1) + i) * 2 + e;
        if (!place.has(key)) {
            const a = d[j * (nx + 1) + i], b = e ? d[(j + 1) * (nx + 1) + i] : d[j * (nx + 1) + i + 1], t = a / (a - b);
            place.set(key, [x0 + (i + (e ? 0 : t)) * step, y0 + (j + (e ? t : 0)) * step]);
        }
        return key;
    };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const q = [d[j * (nx + 1) + i] < 0, d[j * (nx + 1) + i + 1] < 0, d[(j + 1) * (nx + 1) + i + 1] < 0, d[(j + 1) * (nx + 1) + i] < 0];
        if (q[0] === q[1] && q[1] === q[2] && q[2] === q[3]) continue;
        const sides = [() => cross(i, j, 0), () => cross(i + 1, j, 1), () => cross(i, j + 1, 0), () => cross(i, j, 1)];
        // Going round the cell: where the form is left, and where it is come into again.
        const out = [], into = [];
        for (let k = 0; k < 4; k++) if (q[k] !== q[(k + 1) % 4]) (q[k] ? out : into).push(k);
        out.forEach((k) => { const back = into.reduce((a, b) => ((b - k + 4) % 4 < (a - k + 4) % 4 ? b : a)); next.set(sides[k](), sides[back]()); });
    }
    const pieces = [];
    while (next.size) {
        const line = [];
        for (let key = next.keys().next().value; next.has(key);) { const to = next.get(key); next.delete(key); line.push(place.get(key)); key = to; }
        if (line.length > 3) pieces.push(line);
    }
    // (The grid's own corners smoothed off.)
    const soft = pieces.map((l) => l.map((p, i) => [0, 1].map((e) => (l[(i + l.length - 1) % l.length][e] + 2 * p[e] + l[(i + 1) % l.length][e]) / 4)));
    return soft.sort((a, b) => Math.abs(sizeOf(b)) - Math.abs(sizeOf(a)));
}

/**
 * What is inside an outline as if it were round and full: a function giving, at x, y, the
 * way its surface there faces, [right, down, toward us], length 1; null outside. A disc is a
 * ball, a long shape a sausage, and any other what a soft skin stretched up from its edge would be.
 * A list of outlines is taken as one shape, all of them together.
 */
export function rounded(outline, { cells = 56 } = {}) {
    const all = Array.isArray(outline[0]?.[0]) ? outline : [outline], xs = all.flat().map((p) => p[0]), ys = all.flat().map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
    const step = Math.max(w, h, 1e-3) / cells, nx = Math.ceil(w / step) + 3, ny = Math.ceil(h / step) + 3, u = new Float32Array(nx * ny), here = [];
    for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) if (all.some((o) => within(o, x0 + (i - 1) * step, y0 + (j - 1) * step))) here.push(j * nx + i);
    for (let n = 0; n < cells * 2.2; n++) for (const i of here) u[i] += 1.88 * ((u[i - 1] + u[i + 1] + u[i - nx] + u[i + nx]) / 4 + 1 - u[i]);
    // (The edge is a stair of cells: eased, or it shows in what is shaded by this.)
    for (let n = 0; n < 2; n++) { const v = u.slice(); for (let i = nx + 1; i < u.length - nx - 1; i++) u[i] = v[i] / 4 + (v[i - 1] + v[i + 1] + v[i - nx] + v[i + nx]) / 8 + (v[i - nx - 1] + v[i - nx + 1] + v[i + nx - 1] + v[i + nx + 1]) / 16; }
    return (x, y) => {
        const a = (x - x0) / step + 1, b = (y - y0) / step + 1, i = Math.floor(a), j = Math.floor(b);
        if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return null;
        const f = a - i, g = b - j, [p, q, r, s] = [u[j * nx + i], u[j * nx + i + 1], u[(j + 1) * nx + i], u[(j + 1) * nx + i + 1]], v = (p * (1 - f) + q * f) * (1 - g) + (r * (1 - f) + s * f) * g;
        if (!(v > 0)) return null;
        const n = [-((q - p) * (1 - g) + (s - r) * g) / 2, -((r - p) * (1 - f) + (s - q) * f) / 2, Math.sqrt(v)], l = Math.hypot(...n);
        return n.map((c) => c / l);
    };
}

/** The area an outline shuts in; its sign is the way round it goes. */
export function sizeOf(outline) {
    return outline.reduce((s, [x, y], i) => { const [u, v] = outline[(i + 1) % outline.length]; return s + x * v - u * y; }, 0) / 2;
}

/** A round outline, `wobble` (0 to 1) out of true. */
export function disc(x, y, r, { wobble = 0, seed = 1, points = Math.max(12, Math.round(r / 2)) } = {}) {
    const waves = [2, 3, 5].map((n) => [n, Math.sin(seed * 12.9 + n * 78.2) * Math.PI * 3, wobble / n * (0.6 + 0.4 * Math.sin(seed * 5.1 + n))]);
    return Array.from({ length: points }, (_, i) => {
        const a = i / points * 2 * Math.PI, q = r * (1 + waves.reduce((s, [n, p, w]) => s + w * Math.sin(n * a + p), 0));
        return [x + q * Math.cos(a), y + q * Math.sin(a)];
    });
}

/** Points moved to [x, y], grown by `scale` (or [across, down]), turned by `turn` about their own 0, 0. */
export function placed(points, [x, y], { scale = 1, turn = 0 } = {}) {
    const [kx, ky] = Array.isArray(scale) ? scale : [scale, scale], c = Math.cos(turn), s = Math.sin(turn), k = Math.sqrt(Math.abs(kx * ky));
    const one = ([a, b, r, ...rest]) => [x + a * kx * c - b * ky * s, y + a * kx * s + b * ky * c, ...(r === undefined ? [] : [r * k]), ...rest];
    return points.map((p) => (Array.isArray(p[0]) ? p.map(one) : one(p)));
}

/**
 * Tufts along an outline, as strokes: fur, grass, a feathered edge. Each leaves
 * it at a slant, bends the way of `lean` (as [x, y], 0 to 1 strong) and ends in a
 * point. `every` px one, `length` long, `thick` at the root; `where(x, y)` says how
 * much there is at a place (0 none, 1 all).
 */
export function fringe(outline, { length = 12, thick = 2.2, every = 5, lean = [0, 0.5], slant = 0.7, uneven = 0.5, seed = 1, where = () => 1 } = {}) {
    let s = (seed * 48271) % 2147483647 || 1;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const way = sizeOf(outline) > 0 ? 1 : -1, hairs = [];
    let owed = 0;
    outline.forEach(([x, y], i) => {
        const [u, v] = outline[(i + 1) % outline.length], l = Math.hypot(u - x, v - y) || 1e-6, t = [(u - x) / l, (v - y) / l], n = [t[1] * way, -t[0] * way];
        // Along the outline whichever way `lean` points: fur lies down one way.
        const lie = Math.sign(t[0] * lean[0] + t[1] * lean[1]) || 1;
        for (owed += l / every; owed >= 1; owed--) {
            const e = rnd(), px = x + (u - x) * e, py = y + (v - y) * e, much = where(px, py);
            if (rnd() > much) continue;
            const long = length * (1 - uneven + 2 * uneven * rnd()) * (0.5 + 0.5 * much), q = slant * (0.6 + 0.8 * rnd());
            const dx = n[0] + t[0] * lie * q, dy = n[1] + t[1] * lie * q, k = long / Math.hypot(dx, dy);
            hairs.push([
                [px - dx * k * 0.45, py - dy * k * 0.45, thick],
                [px + dx * k * 0.35, py + dy * k * 0.35, thick * 0.7],
                [px + dx * k * 0.85 + lean[0] * long * 0.5, py + dy * k * 0.85 + lean[1] * long * 0.5, thick * 0.15],
            ]);
        }
    });
    return hairs;
}

/**
 * A bare tree from its foot, as limbs of [x, y, half width], thickest first. Where a limb parts, one goes on nearly
 * straight and keeps most of the thickness, and the other leaves it wider, thinner and shorter; twigs leave
 * between partings too. So no two forks are alike. `rise` above 0 turns limbs up as they go, below it they
 * hang; `spread` how wide they part; `deep` how many times over; `fine` the half width of the last twigs.
 */
export function branches([x, y], { tall = 300, thick = 10, lean = 0, deep = 6, spread = 1, rise = 0.3, fine = 0.6, seed = 1 } = {}) {
    const out = [];
    const grow = (px, py, a, long, r, left, side) => {
        const id = out.length, q = (k) => chance(seed, id, k), end = left > 0 ? Math.max(fine, r * 0.7) : fine * 0.6, line = [[px, py, r]], bend = (q(1) - 0.5) * 0.6;
        for (let i = 1; i <= 4; i++) {
            a += bend / 4 + (q(10 + i) - 0.5) * 0.24 + rise / 4 * Math.sin(-Math.PI / 2 - a);
            px += Math.cos(a) * long / 4; py += Math.sin(a) * long / 4;
            line.push([px, py, r + (end - r) * i / 4]);
        }
        out.push(line);
        if (left <= 0) return;
        if (left > 1 && q(2) > 0.35) { const [u, v, w] = line[1 + Math.floor(q(3) * 3)]; grow(u, v, a - side * spread * (0.5 + 0.8 * q(4)), long * (0.22 + 0.45 * q(5)), Math.max(fine, w * 0.4), left - 2, side); }
        grow(px, py, a + side * spread * (0.4 + 0.75 * q(6)), long * (0.35 + 0.55 * q(7)), Math.max(fine, end * (0.45 + 0.35 * q(8))), left - 1, q(9) > 0.4 ? -side : side);
        grow(px, py, a - side * spread * (0.06 + 0.3 * q(15)), long * (0.62 + 0.34 * q(16)), end, left - 1, q(17) > 0.25 ? -side : side);
    };
    grow(x, y, -Math.PI / 2 + lean, tall * 0.28, thick, deep, chance(seed, 99) > 0.5 ? 1 : -1);
    return out.sort((a, b) => b[0][2] - a[0][2]);
}

/**
 * A line as a trace is left, and not as a rail is laid: pieces of unlike length with unlike gaps, each a little to one
 * side of the line, thick and thin along it. For ruts in snow, a path in grass, a worn edge, a crack. Points are
 * [x, y, half width], and `long`, `gap` and `wander` are in those half widths, so that what goes away from us closes up as it goes.
 */
export function broken(line, { long = 10, gap = 4, wander = 0.4, uneven = 0.5, seed = 1 } = {}) {
    const far = [0], out = [];
    for (let i = 1; i < line.length; i++) far.push(far[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    const all = far[far.length - 1], on = (d) => { let i = 1; while (i < far.length - 1 && far[i] < d) i++; const a = line[i - 1], b = line[i], t = Math.min(1, Math.max(0, (d - far[i - 1]) / (far[i] - far[i - 1] || 1))); return [0, 1, 2].map((e) => (a[e] ?? 1) + ((b[e] ?? 1) - (a[e] ?? 1)) * t); };
    for (let d = 0, k = 0; d < all; k++) {
        const r = Math.max(0.5, on(d)[2]), e = Math.min(all, d + Math.max(5, r * long * (0.25 + 1.5 * chance(seed, k, 1) ** 1.5))), n = 5, off = (chance(seed, k, 2) - 0.5) * 2 * wander;
        out.push(Array.from({ length: n + 1 }, (_, i) => {
            const m = d + (e - d) * i / n, [x, y, w] = on(m), a = on(Math.max(0, m - 2)), b = on(Math.min(all, m + 2)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, by = w * (off + (chance(seed, k, i, 4) - 0.5) * wander * 0.7);
            return [x - (b[1] - a[1]) / l * by, y + (b[0] - a[0]) / l * by, w * (0.3 + 0.7 * Math.sin((i + 0.6) / (n + 1.2) * Math.PI)) * (1 - uneven * chance(seed, k, i, 5))];
        }));
        d = e + r * gap * (0.2 + 1.7 * chance(seed, k, 3));
    }
    return out;
}

/** Whether a point is inside an outline. */
export function within(outline, x, y) {
    let is = false;
    outline.forEach(([ax, ay], i) => {
        const [bx, by] = outline[(i + 1) % outline.length];
        if ((ay > y) !== (by > y) && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) is = !is;
    });
    return is;
}

/**
 * Hair all over an outline, as strokes, about one in each `every` px square. It lies
 * the way `lie(x, y)` points ([x, y]); `where`, `length`, `thick`, `uneven` as for fringe().
 */
export function coat(outline, { length = 16, thick = 2, every = 14, lie = () => [0, 1], uneven = 0.5, seed = 1, where = () => 1 } = {}) {
    let s = (seed * 69621) % 2147483647 || 1;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]), hairs = [];
    for (let v = Math.min(...ys); v < Math.max(...ys); v += every) for (let u = Math.min(...xs); u < Math.max(...xs); u += every) {
        const x = u + rnd() * every, y = v + rnd() * every, keep = rnd(), long = length * (1 - uneven + 2 * uneven * rnd()), bend = (rnd() - 0.5) * 0.5;
        if (keep > where(x, y) || !within(outline, x, y)) continue;
        const [a, b] = lie(x, y), l = Math.hypot(a, b) || 1, dx = a / l, dy = b / l;
        if (!within(outline, x + dx * long, y + dy * long)) continue;
        hairs.push([[x, y, thick * 0.5], [x + (dx - dy * bend * 0.5) * long * 0.45, y + (dy + dx * bend * 0.5) * long * 0.45, thick], [x + dx * long, y + dy * long, thick * 0.15]]);
    }
    return hairs;
}
