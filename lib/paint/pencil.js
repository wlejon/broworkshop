// pencil.js — a drawing's shading, line by line along the form: the page is looked at, and gone over where it is still too light.
//
//   const page = await createPaper({ width: 1400, height: 1800, surface: 'drawing' }); page.load('graphite', 'black');
//   const s = solid(parts, { at, scale, cells: 800 });
//   const dark = lit(s, { light, own: { skin: 0.06, cap: 0.45 } });                  // how dark each place should be
//   shadeIn(page, dark, { way: hoops(s, [0.3, 1, 0.1]) });
//   contour(page, s.outlines('skin')[0], { light });
//   locks(page, s, 'beard', { way: s.combed({ from: [0, 0.3, 0.4] }), light });
//
// Darkness is 0 (the bare paper) to 1. The lines stay lines: each going over has its own lead, its own distance between
// lines, and its own turn from the way the form goes, and no line comes nearer to another of the same going over than that.
import { chance, waver } from '/lib/draw/line.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** What is on the point of a lead of a grade, -1 hard to 1 soft: the hard ones shine and stay grey, the soft are nearly carbon. */
export const lead = (grade) => { const g = clamp((grade + 0.2) / 1.2); return { graphite: 0.8 - 0.7 * g, black: 0.45 + 1.1 * g }; };

/**
 * Goings over, first to last: `grade` of the lead, `every` px between lines, `long` px, `turn` radians from the way of the form,
 * `share` of what is still wanted that this one gives, `from` how dark a place must be meant to be to get any, `size` of the point.
 * Another `medium` than the pencil may be given to a going, with its `paint`, any of brush.js's numbers in `with`, and `much`, how dark its lines are at full strength.
 */
export const GOINGS = [
    { grade: -0.6, every: 5, long: 120, turn: 0, share: 0.75, from: 0.03 },
    { grade: -0.2, every: 4.5, long: 90, turn: 0.5, share: 0.6, from: 0.14 },
    { grade: 0.1, every: 4, long: 70, turn: -0.12, share: 0.7, from: 0.2 },
    { grade: 0.4, every: 3.8, long: 46, turn: 0.32, share: 0.8, from: 0.32 },
    { grade: 0.8, every: 3.2, long: 30, turn: -0.3, share: 1, from: 0.5 },
];

/**
 * How dark the page is, 0 to 1, on a grid of `step` px, eased over `soft` px, so that lines count as a tone. With `only` (x, y) => true or false,
 * what is outside it does not count: the edge of a dark thing is not paler for the bare paper beside it.
 */
export function seenDark(page, { step = 3, soft = 5, bare = 249, only = null } = {}) {
    const im = page.image(), k = page.scale, [cx, cy] = page.corner, wide = Math.ceil(im.width / k / step), tall = Math.ceil(im.height / k / step), out = new Float32Array(wide * tall), px = Math.max(1, Math.floor(step * k));
    for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) {
        const x = Math.floor(i * step * k), y = Math.floor(j * step * k); let s = 0, n = 0;
        for (let v = y; v < Math.min(im.height, y + px); v++) for (let u = x; u < Math.min(im.width, x + px); u++) { s += im.data[(v * im.width + u) * 4 + 1]; n++; }
        out[j * wide + i] = 1 - s / Math.max(1, n) / bare;
    }
    const r = Math.round(soft / step), kept = only && r > 0 ? new Float32Array(wide * tall) : null;
    if (kept) for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) { const k = j * wide + i; kept[k] = only(cx + (i + 0.5) * step, cy + (j + 0.5) * step) ? 1 : 0; out[k] *= kept[k]; }
    blur(out, wide, tall, r);
    if (kept) { blur(kept, wide, tall, r); for (let k = 0; k < out.length; k++) out[k] /= Math.max(0.02, kept[k]); }
    return (x, y) => out[clamp(Math.floor((y - cy) / step), 0, tall - 1) * wide + clamp(Math.floor((x - cx) / step), 0, wide - 1)];
}
function blur(a, wide, tall, r) {
    if (r < 1) return;
    const was = new Float32Array(Math.max(wide, tall));
    const run = (n, at) => { for (let i = 0; i < n; i++) was[i] = a[at(i)]; let s = 0; const get = (i) => was[clamp(i, 0, n - 1)]; for (let i = -r; i <= r; i++) s += get(i); for (let i = 0; i < n; i++) { a[at(i)] = s / (2 * r + 1); s += get(i + r + 1) - get(i - r); } };
    for (let j = 0; j < tall; j++) run(wide, (i) => j * wide + i);
    for (let i = 0; i < wide; i++) run(tall, (j) => j * wide + i);
}

/** A field of ways (x, y) => radians or null, eased over `soft` px so that a hand can follow it. A way and its opposite are one. */
export function eased(way, [x0, y0, w, h], { step = 7, soft = 28 } = {}) {
    const wide = Math.ceil(w / step) + 2, tall = Math.ceil(h / step) + 2, c = new Float32Array(wide * tall), s = new Float32Array(wide * tall);
    for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) { const a = way(x0 + i * step, y0 + j * step); if (a !== null) { const m = Array.isArray(a) ? a[1] : 1, t = Array.isArray(a) ? a[0] : a; c[j * wide + i] = Math.cos(2 * t) * m; s[j * wide + i] = Math.sin(2 * t) * m; } }
    for (let n = 0; n < 2; n++) for (const f of [c, s]) blur(f, wide, tall, Math.max(1, Math.round(soft / step / 2)));
    return (x, y) => {
        const u = clamp((x - x0) / step, 0, wide - 1.001), v = clamp((y - y0) / step, 0, tall - 1.001), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, at = j * wide + i;
        const mix = (a) => (a[at] * (1 - f) + a[at + 1] * f) * (1 - g) + (a[at + wide] * (1 - f) + a[at + wide + 1] * f) * g;
        return Math.atan2(mix(s), mix(c)) / 2;
    };
}

/** Round a solid's forms as hoops about `axis` go; where a form faces us and has no round to follow, the slope of a right hand (`slope`). */
export function hoops(s, axis = [0.25, 1, 0.2], { slope = -0.85, soft = 30 } = {}) {
    const f = s.facing(), o = s.outlines().flat(), xs = o.map((q) => q[0]), ys = o.map((q) => q[1]), box = [Math.min(...xs), Math.min(...ys)], L = Math.hypot(...axis), [ax, ay, az] = axis.map((v) => v / L);
    return eased((x, y) => {
        const n = f(x, y);
        if (!n) return null;
        let u = n[1] * az - n[2] * ay, v = n[2] * ax - n[0] * az; const turned = ease(0.15, 0.75, Math.hypot(n[0], n[1]));
        if (u * Math.cos(slope) + v * Math.sin(slope) < 0) { u = -u; v = -v; }
        return Math.atan2(v * turned + Math.sin(slope) * (1.05 - turned), u * turned + Math.cos(slope) * (1.05 - turned));
    }, [...box, Math.max(...xs) - box[0], Math.max(...ys) - box[1]], { soft });
}

/**
 * How dark a solid should be drawn at each place: (x, y) => 0 to 1, or null off it. `own` is each name's own darkness, by its
 * first word, a number or (x, y) => number; `deep` the darkest its shade makes white, `under` how much what stands over
 * a place darkens it, `back` how much light comes back into shade from the far side, `fill` how much a weak light from the
 * other side does there (without it a shade is one flat dark, and the form stops at its edge), `line` how much is drawn into
 * grooves and behind edges that stand before something, whatever the light (not at the names in `hair`, which has no edge), `shades` how much of all this a name gets ({ eye: 0.4 }: what is wet
 * and pale stays so in a socket); under `paper` it is left bare.
 */
export function lit(s, { light = [-0.6, -0.55, 0.55], own = {}, deep = 0.62, under = 0.3, back = 0.2, fill = 0.5, line = 0.6, paper = 0.06, soft = 5, shades = {}, hair = ['hair', 'beard', 'moustache'] } = {}) {
    const drawn = (x, y) => { const n = s.on(x, y); return n && !hair.includes(n.split(' ')[0]); }, r = s.step * 2.6, groove = (x, y) => {
        const z = s.depth(x, y); let sum = 0, n = 0;
        for (const [u, v] of [[r, 0], [0, r], [r * 0.7, r * 0.7], [r * 0.7, -r * 0.7]]) { const a = drawn(x + u, y + v) ? s.depth(x + u, y + v) : null, b = drawn(x - u, y - v) ? s.depth(x - u, y - v) : null; if (a === null || b === null) continue; sum += Math.max(0, Math.min((a + b) / 2 - z, r * 3)); n++; }
        return n ? ease(0.05, 0.75, sum / n / r) : 0;
    };
    const f = s.facing(), F = [-light[0] * 0.55, -0.45, 0.8], Fl = Math.hypot(...F), other = F.map((v) => v / Fl), cast = s.shadow(light, { soft }), over = s.shadow([light[0] * 0.3, -0.7, 0.7], { soft: 3 }), L = Math.hypot(...light), l = light.map((v) => v / L), h = Math.hypot(l[0], l[1]) || 1;
    return (x, y) => {
        const name = s.on(x, y), n = name && f(x, y);
        if (!n) return null;
        const word = name.split(' ')[0], much = shades[word] ?? 1, self = own[word] ?? 0.05, mine = typeof self === 'function' ? self(x, y) : self;
        const d = Math.max(0, n[0] * l[0] + n[1] * l[1] + n[2] * l[2]) * (1 - cast(x, y)), away = clamp(-(n[0] * l[0] + n[1] * l[1]) / h), weak = ease(0.1, 1, Math.max(0, n[0] * other[0] + n[1] * other[1] + n[2] * other[2])), shade = (1 - ease(0, 0.78, d)) * deep * (1 - back * away ** 3) * (1 - fill * weak) + over(x, y) * under * (1 - 0.6 * d);
        const v = 1 - (1 - mine) * (1 - clamp(shade * much)) * (1 - (line ? line * groove(x, y) : 0));
        return v < paper ? 0 : v;
    };
}

/**
 * Shades `dark` (x, y) => 0 to 1 or null into the page, in `goings`, along `way` (x, y) => radians. `within` [x, y, w, h] is the
 * part of the page and `where` (x, y) => 0 to 1 how likely a line is to begin at a place, so that finer work (`fine` under 1: a
 * sharper point, closer to) goes over into the rest without a seam; `loose`
 * how far one line's way is from the next's (radians). `least` px is the shortest line worth putting down. Returns how many lines it took.
 */
export function shadeIn(page, dark, { way, within = [...page.corner, page.width / page.scale, page.height / page.scale], goings = GOINGS, paint = null, loose = 0.09, seed = 1, least = 7, soft = 5, fine = 1, where = null, each = null } = {}) {
    const [bx, by, bw, bh] = within; let count = 0;
    goings.forEach((go, pass) => {
        const seen = seenDark(page, { soft: soft * fine, step: Math.max(1.5, 3 * fine), only: (x, y) => dark(x, y) !== null }), every = go.every * fine, grade = go.grade, size = go.size ?? 2.2 * 1.3 ** grade * fine ** 0.6, much = go.much ?? 0.42 * 1.75 ** grade * 4 / go.every, turn = go.turn ?? 0, step = Math.max(2, 5 * fine);
        /** How hard to press here, or 0 to lift: a share of what is wanting, and all of it where no later going will come. */
        const later = Math.min(Infinity, ...goings.slice(pass + 1).map((g) => g.from));
        const press = (x, y) => { const d = dark(x, y); if (d === null || d < go.from) return 0; const need = (d - seen(x, y)) * (d < later ? 1 : go.share); return need < 0.02 ? 0 : Math.min(1.05, (go.medium && go.medium !== 'pencil' ? 0.04 : 0.2) + need / much); };
        const cols = Math.ceil(bw / every) + 3, near = new Map(), key = (x, y) => Math.floor((y - by) / every + 1) * cols + Math.floor((x - bx) / every + 1);
        const clear = (x, y, d, me) => { const k = key(x, y); for (const r of [-cols, 0, cols]) for (let i = -1; i < 2; i++) for (const q of near.get(k + r + i) ?? []) if (q[2] !== me && Math.hypot(q[0] - x, q[1] - y) < d) return false; return true; };
        const inside = (x, y) => x >= bx && y >= by && x <= bx + bw && y <= by + bh;
        let id = 0;
        const trace = (x, y, a, far, off) => {
            const out = [];
            for (let gone = 0; gone < far; gone += step) {
                let t = way(x, y) + turn + off; while (t - a > Math.PI / 2) t -= Math.PI; while (a - t > Math.PI / 2) t += Math.PI;
                a = t; x += Math.cos(a) * step; y += Math.sin(a) * step;
                const p = inside(x, y) ? press(x, y) : 0;
                if (!p) {
                    // Up to the edge, and not a step short of it.
                    for (const k of [0.3, 0.6]) { const u = x - Math.cos(a) * step * k, v = y - Math.sin(a) * step * k, q = inside(u, v) ? press(u, v) : 0; if (q) { out.push([u, v, q]); break; } }
                    break;
                }
                if (!clear(x, y, every * 0.62, id)) break;
                out.push([x, y, p]);
            }
            return out;
        };
        const rows = Math.ceil(bh / every), across = Math.ceil(bw / every);
        for (let j = 0; j < rows; j++) for (let i = 0; i < across; i++) {
            const c = (k) => chance(seed + pass * 31, j * across + i, k), x = bx + (i + 0.5 + 0.7 * (c(1) - 0.5)) * every, y = by + (j + 0.5 + 0.7 * (c(2) - 0.5)) * every, p = press(x, y);
            if (!p || (where && c(6) >= where(x, y)) || !clear(x, y, every * 0.92, -1)) continue;
            id++;
            const long = go.long * fine * (0.45 + 0.9 * c(3)), off = (c(5) - 0.5) * 2 * loose, a = way(x, y) + turn + off, line = [...trace(x, y, a + Math.PI, long / 2, off).reverse(), [x, y, p], ...trace(x, y, a, long / 2, off)];
            if ((line.length - 1) * step < least * fine) continue;
            for (const [u, v] of line) { const k = key(u, v); if (!near.has(k)) near.set(k, []); near.get(k).push([u, v, id]); }
            // It lands softly, goes, and is lifted; every other one is drawn back the other way.
            const n = line.length - 1, points = line.map(([u, v, q], e) => { const t = e / n, w = waver(e * 0.35, id + seed) * 0.35 * fine; return [u + w, v - w, q * Math.min(1, 0.55 + t * 3) * Math.min(1, 0.3 + (1 - t) * 2.6), 1, 0, 0]; });
            // (A pencil is darker by being pressed. A brush only broader: its paint is thinned to what is wanted there.)
            const wet = go.medium && go.medium !== 'pencil', full = wet ? line.reduce((s, q) => s + q[2], 0) / line.length : 1, mix = go.paint ?? paint ?? lead(grade);
            if (wet) for (const q of points) q[2] = clamp(0.35 + 0.4 * q[2] / full * (q[2] / full > 0.9 ? 1 : 0.8));
            page.draw(c(4) < 0.5 ? points : points.reverse(), wet ? Object.fromEntries(Object.entries(mix).map(([k, v]) => [k, v * full])) : mix, { ...go.with, medium: go.medium ?? 'pencil', grade, size, seed: count });
            count++; each?.(count);
        }
        if (go.medium && go.medium !== 'pencil') page.dry();
    });
    return count;
}

/**
 * A line round something, as it is felt for: harder on the side away from the light, all but gone toward it, lifted here and
 * there. `line` is an outline (or, with `open`, a line), `much` how hard, `where` (x, y) => 0 to 1.
 */
export function contour(page, line, { light = [-0.6, -0.55, 0.55], much = 0.5, least = 0.12, lift = 0.35, grade = 0.2, size = 2.2, open = false, where = () => 1, paint = lead(grade), seed = 1, twice = 0.3 } = {}) {
    const n = line.length, area = line.reduce((s, p, i) => { const q = line[(i + 1) % n]; return s + p[0] * q[1] - q[0] * p[1]; }, 0), side = Math.sign(area) || 1, L = Math.hypot(light[0], light[1]) || 1, all = open ? line : [...line, line[0]]; let gone = 0, run = [], count = 0;
    const put = () => {
        if (run.length > 3) for (let k = 0; k < (chance(seed, count, 5) < twice ? 2 : 1); k++) { const off = k * 1.6, m = run.length - 1; page.draw(run.map(([x, y, p], i) => [x + off * waver(i / 9, seed + k), y + off * waver(i / 9, seed + 9 + k), p * (k ? 0.55 : 1) * Math.min(1, 0.4 + i / 5, 0.25 + (m - i) / 6), 1, 0, 0]), paint, { medium: 'pencil', grade, size, seed: seed + count }); count++; }
        run = [];
    };
    for (let i = 0; i < all.length; i++) {
        const [x, y] = all[i], a = all[Math.max(0, i - 2)], b = all[Math.min(all.length - 1, i + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        if (i) gone += Math.hypot(x - all[i - 1][0], y - all[i - 1][1]);
        // (How far the edge looks from the light, 0 to 1.)
        const away = clamp(0.5 - 0.5 * side * ((b[1] - a[1]) * light[0] - (b[0] - a[0]) * light[1]) / l / L), hard = (least + (much - least) * away ** 1.4) * where(x, y), w = waver(gone / 60, seed) * 0.5 + 0.5;
        if (hard < 0.05 || w < lift * (1 - away)) { put(); continue; }
        run.push([x, y, clamp(0.17 + hard * (0.7 + 0.5 * w), 0, 1.1)]);
    }
    put();
    return count;
}

/**
 * Hair by its locks: each a few lines that part at the root and come together at the tip, close and dark at the root and in
 * shade, open where the light is, so that white hair is the paper left between them. `way` (x, y) => radians toward the tips;
 * `n` locks of `long` px and `wide` px, `curl` how much they turn, `dark` 0 to 1 the hair's own.
 */
export function locks(page, s, name, { way, light = [-0.6, -0.55, 0.55], n = 160, long = 80, wide = 16, curl = 0.5, dark = 0.1, lines = 6, over = 0.35, grade = 0.2, size = 2, paint = lead(grade), seed = 1, where = () => 1, each = null } = {}) {
    const pieces = s.outlines(name), all = pieces.flat(), xs = all.map((q) => q[0]), ys = all.map((q) => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, f = s.facing(name), cast = s.shadow(light), L = Math.hypot(...light), roots = [];
    const near = Math.sqrt(w * h / n) * 0.55;
    for (let i = 0; i < n * 40 && roots.length < n; i++) { const x = x0 + w * chance(seed, i, 1), y = y0 + h * chance(seed, i, 2); if (s.on(x, y) === name && chance(seed, i, 3) < where(x, y) && roots.every((r) => Math.hypot(r[0] - x, r[1] - y) > near)) roots.push([x, y]); }
    let count = 0;
    for (const [i, [x, y]] of roots.entries()) {
        const c = (k) => chance(seed + 7, i, k), far = long * (0.55 + 0.9 * c(1)), broad = wide * (0.5 + c(2)), bend = (c(3) - 0.5) * 2 * curl, step = Math.max(3, far / 14);
        // The lock's own middle first, past the edge of the mass by a little.
        const mid = [[x, y]]; let a = way(x, y), px = x, py = y, out = 0;
        for (let gone = 0; gone < far; gone += step) { const t = gone / far; if (s.on(px, py) === name) { let b = way(px, py); a += Math.atan2(Math.sin(b - a), Math.cos(b - a)) * 0.35; } else if ((out += step) > far * over) break; a += bend * step / far * (0.3 + 1.6 * t); px += Math.cos(a) * step; py += Math.sin(a) * step; mid.push([px, py]); }
        const m = mid.length - 1; if (m < 4) continue;
        const face = f(x, y) ?? [0, 0, 1], shade = clamp(1 - Math.max(0, (face[0] * light[0] + face[1] * light[1] + face[2] * light[2]) / L) * (1 - cast(x, y)) * 1.15), hard = clamp(dark + shade * 0.75), many = Math.max(2, Math.round(lines * (0.45 + 0.9 * hard)));
        for (let k = 0; k < many; k++) {
            // Lines crowd to the lock's lower side: what is under it is in its shade.
            const u = many < 2 ? 0 : (k / (many - 1)) ** 0.8 * 2 - 1, low = (u + 1) / 2, start = Math.floor(m * 0.25 * chance(seed, i, k + 20)), end = Math.round(m * (0.5 + 0.5 * chance(seed, i, k + 40) + 0.15 * low));
            const line = mid.slice(start, Math.min(m, end) + 1).map(([qx, qy], e) => { const t = (e + start) / m, p = mid[Math.min(m, e + start + 1)], q = mid[Math.max(0, e + start - 1)], l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, side = u * broad * 0.5 * Math.sin(Math.PI * (0.22 + 0.78 * t)) ** 0.8, flip = Math.cos(a) < 0 ? -1 : 1; return [qx - (p[1] - q[1]) / l * side * flip, qy + (p[0] - q[0]) / l * side * flip, (0.24 + 0.55 * hard * (0.35 + 0.65 * low)) * (1 - 0.75 * t)]; });
            if (line.length < 4) continue;
            page.draw(line.map(([qx, qy, p], e) => [qx, qy, clamp(p * Math.min(1, 0.5 + e / 3), 0.12, 1.05), 1.2, 0, 0]), paint, { medium: 'pencil', grade: grade + 0.5 * hard * low, size, seed: seed + count }); count++; each?.(count);
        }
    }
    return count;
}
