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
    // The zero line, a piece a cell, each joined to the piece its end is shared with.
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
    soft.sort((a, b) => Math.abs(sizeOf(b)) - Math.abs(sizeOf(a)));
    return all ? soft : soft[0] ?? [];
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
