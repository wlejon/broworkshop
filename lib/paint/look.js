// look.js — stepping back from a painting: what the last strokes changed, how it stands against the
// plan, what is going wrong, and pictures to look at made so that they can be read.
//
//   const look = looker(painting, { plan });           // or { reference: ImageData }
//   look.mark();  p.brush(...);
//   look.changed().said                                // '3% of the page about [420, 300]: darker by 0.12, warmer'
//   look.write(look.sheet(), 'tests/out/after.png');   // before, after and what changed, side by side and enlarged
//   look.compare().said                                // where it is off the plan, the worst first
//   look.faults()                                      // [{ kind: 'tangent', at, said }, ...]
//   look.write(look.views(['painting', 'values', 'squint', 'flipped']), 'views.png');
//
// Lightness is Oklab's, 0 to 1, which goes in steps that look even: 0.02 is hardly seen, 0.1 is plain.
// Places and lengths are the painting's px, whatever scale it is painted at.
import { labOf } from '/lib/paint/palette.js';
import { sizeOf, within } from '/lib/paint/form.js';
import { boxOf } from '/lib/paint/painting.js';

const PATCHES = 4784, PATCH = 28;       // what one picture may hold for an agent's eye (docs/acuity.md in bro)
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000, mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
const median = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const drawn = (im) => { const c = canvasOf(im.width, im.height); c.getContext('2d').putImageData(im, 0, 0); return c; };
const taken = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height);

/** A picture as a grid of colours, each the mean of a `cell` px square: { wide, tall, cell, L, a, b }. */
export function samples(im, cell = 8) {
    const wide = Math.ceil(im.width / cell), tall = Math.ceil(im.height / cell), L = new Float32Array(wide * tall), a = new Float32Array(wide * tall), b = new Float32Array(wide * tall), d = im.data;
    for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) {
        let n = 0, r = 0, g = 0, u = 0;
        for (let y = Math.floor(j * cell); y < Math.min(im.height, (j + 1) * cell); y++) for (let x = Math.floor(i * cell); x < Math.min(im.width, (i + 1) * cell); x++) { const k = (y * im.width + x) * 4; r += d[k]; g += d[k + 1]; u += d[k + 2]; n++; }
        const c = labOf([r / n, g / n, u / n]), k = j * wide + i;
        L[k] = c[0]; a[k] = c[1]; b[k] = c[2];
    }
    return { wide, tall, cell, L, a, b };
}

/** How one colour differs from another, in words: 'darker by 0.12, warmer, greyer'. */
export function inWords([L0, a0, b0], [L1, a1, b1]) {
    const out = [], dl = L1 - L0, c0 = Math.hypot(a0, b0), c1 = Math.hypot(a1, b1), warm = (a1 - a0) * 0.6 + (b1 - b0) * 0.8;
    if (Math.abs(dl) > 0.015) out.push(`${dl > 0 ? 'lighter' : 'darker'} by ${r2(Math.abs(dl))}`);
    if (Math.abs(warm) > 0.012) out.push(warm > 0 ? 'warmer' : 'cooler');
    if (Math.abs(c1 - c0) > 0.015) out.push(c1 > c0 ? 'richer' : 'greyer');
    return out.join(', ') || 'much the same';
}

/** The picture as greys, in `steps` of value if given. */
export function greyed(im, steps = 0) {
    const lin = Float32Array.from({ length: 256 }, (_, v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }), red = lin.map((v) => 0.2126 * v), green = lin.map((v) => 0.7152 * v), blue = lin.map((v) => 0.0722 * v);
    // Lightness is the cube root of the light. Rather than a root for every pixel: the light from which on each grey is the
    // nearest, and for each of FINE amounts of light the darkest grey it may be.
    const FINE = 4096, n = steps || 256, from = Float64Array.from({ length: n + 1 }, (_, k) => (k === n ? Infinity : k ? ((k - 0.5) / (n - 1)) ** 3 : 0)), least = new Uint8Array(FINE + 2), grey = new Uint32Array(n);
    for (let i = 0, k = 0; i < least.length; i++) { while (i / FINE >= from[k + 1]) k++; least[i] = k; }
    for (let k = 0; k < n; k++) { const v = Math.round(k / (n - 1) * 255); grey[k] = (0xff000000 | v << 16 | v << 8 | v) >>> 0; }
    const { data } = im, out = new Uint32Array(im.width * im.height);
    for (let i = 0, j = 0; j < out.length; i += 4, j++) {
        const y = red[data[i]] + green[data[i + 1]] + blue[data[i + 2]];
        let k = least[(y * FINE) | 0];
        while (y >= from[k + 1]) k++;
        out[j] = grey[k];
    }
    return new ImageData(new Uint8ClampedArray(out.buffer), im.width, im.height);
}

/** The picture as half shut eyes see it: only the big shapes. `blur` is a share of its width. */
export function squinted(im, blur = 0.02) {
    const cell = Math.max(2, im.width * blur), wide = Math.ceil(im.width / cell), tall = Math.ceil(im.height / cell), small = canvasOf(wide, tall), out = canvasOf(im.width, im.height), px = new Uint8ClampedArray(wide * tall * 4), { data, width } = im;
    for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) {
        const x0 = Math.floor(i * cell), x1 = Math.min(width, (i + 1) * cell), y1 = Math.min(im.height, (j + 1) * cell), at = (j * wide + i) * 4;
        let r = 0, g = 0, b = 0, n = 0;
        for (let y = Math.floor(j * cell); y < y1; y += 2) for (let x = x0, k = (y * width + x0) * 4; x < x1; x += 2, k += 8) { r += data[k]; g += data[k + 1]; b += data[k + 2]; n++; }
        n ||= 1; px[at] = r / n; px[at + 1] = g / n; px[at + 2] = b / n; px[at + 3] = 255;
    }
    small.getContext('2d').putImageData(new ImageData(px, wide, tall), 0, 0);
    const ctx = out.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(small, 0, 0, wide, tall, 0, 0, wide * cell, tall * cell);
    return taken(out);
}

/** Left for right: a painting's lean shows at once. */
export function mirrored(im) {
    const out = new Uint32Array(im.width * im.height), src = new Uint32Array(im.data.buffer.slice(im.data.byteOffset, im.data.byteOffset + im.data.byteLength));
    for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) out[y * im.width + x] = src[y * im.width + im.width - 1 - x];
    return new ImageData(new Uint8ClampedArray(out.buffer), im.width, im.height);
}

/** Pictures in one, each named: side by side at one scale, in rows of `across`, as large as an agent's eye takes whole. */
export function together(list, { across = list.length > 3 ? 2 : list.length, most = 1, gap = 10 } = {}) {
    const w = Math.max(...list.map((p) => p.image.width)), h = Math.max(...list.map((p) => p.image.height)), rows = Math.ceil(list.length / across), band = 24;
    const fits = (s) => Math.ceil(((w * s + gap) * across + gap) / PATCH) * Math.ceil(((h * s + gap + band) * rows + gap) / PATCH) <= PATCHES;
    let s = most;
    while (s > 0.05 && !fits(s)) s *= 0.97;
    const c = canvasOf((w * s + gap) * across + gap, (h * s + gap + band) * rows + gap), ctx = c.getContext('2d');
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.font = '600 16px sans-serif'; ctx.imageSmoothingEnabled = true;
    list.forEach(({ name, image }, i) => {
        const x = gap + (i % across) * (w * s + gap), y = gap + Math.floor(i / across) * (h * s + gap + band);
        ctx.fillStyle = '#ffffff'; ctx.fillText(name, x, y + 17);
        ctx.drawImage(drawn(image), 0, 0, image.width, image.height, x, y + band, image.width * s, image.height * s);
    });
    return taken(c);
}

/** A part of a picture, [x, y, w, h] in its own px, `scale` times as large; `ruled` with a line and its number every so many px of `units`. */
export function cropped(im, [x, y, w, h], { scale = 3, ruled = 0, units = 1, origin = [0, 0] } = {}) {
    x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y)); w = Math.max(4, Math.min(im.width - x, Math.ceil(w))); h = Math.max(4, Math.min(im.height - y, Math.ceil(h)));
    const c = canvasOf(w * scale, h * scale), ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = scale < 4;
    ctx.drawImage(drawn(im), x, y, w, h, 0, 0, c.width, c.height);
    if (ruled) {
        ctx.font = '600 13px sans-serif'; ctx.lineWidth = 1;
        for (const e of [0, 1]) {
            const from = [x, y][e] / units + origin[e], to = from + [w, h][e] / units;
            for (let v = Math.ceil(from / ruled) * ruled; v < to; v += ruled) {
                const at = Math.round((v - from) * units * scale) + 0.5;
                ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath();
                if (e) { ctx.moveTo(0, at); ctx.lineTo(c.width, at); } else { ctx.moveTo(at, 0); ctx.lineTo(at, c.height); }
                ctx.stroke();
                const [tx, ty] = e ? [3, at - 3] : [at + 3, 13];
                ctx.fillStyle = '#ffffff'; ctx.fillRect(tx - 1, ty - 11, String(v).length * 8 + 2, 13); ctx.fillStyle = '#101010'; ctx.fillText(String(v), tx, ty);
            }
        }
    }
    return taken(c);
}

/** The least distance between two outlines, where, how much of the first is that near, and how deep they cross. */
function meeting(p, q, near) {
    const pts = (o) => o.flatMap((a, i) => { const b = o[(i + 1) % o.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6)); return Array.from({ length: n }, (_, k) => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); });
    const off = (o, x, y) => { let m = Infinity; for (let i = 0; i < o.length; i++) { const [ax, ay] = o[i], [bx, by] = o[(i + 1) % o.length], dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / Math.max(dx * dx + dy * dy, 1e-9))); m = Math.min(m, Math.hypot(x - ax - dx * t, y - ay - dy * t)); } return m; };
    let least = Infinity, at = null, close = 0, deep = 0, inside = 0;
    const list = pts(p);
    for (const [x, y] of list) {
        const d = off(q, x, y), into = within(q, x, y);
        if (d < least) { least = d; at = [x, y]; }
        if (d < near) close++;
        if (into) { inside++; deep = Math.max(deep, d); }
    }
    return { least, at, close: close / list.length, deep, inside: inside / list.length };
}

/** Whether places fall at even steps, in a row or over the page: { even, gaps }. `even` is how alike the gaps to the nearest are, 0 to 1. */
export function spacing(places) {
    if (places.length < 3) return { even: 0, gaps: [] };
    const spread = (e) => Math.max(...places.map((p) => p[e])) - Math.min(...places.map((p) => p[e])), e = spread(0) >= spread(1) ? 0 : 1, row = [...places].sort((a, b) => a[e] - b[e]);
    const gaps = row.slice(1).map((p, i) => Math.hypot(p[0] - row[i][0], p[1] - row[i][1])), m = mean(gaps), off = Math.sqrt(mean(gaps.map((g) => (g - m) ** 2))) / Math.max(m, 1e-6);
    return { even: r2(Math.max(0, 1 - off / 0.5)), gaps: gaps.map(Math.round) };
}

export function looker(p, { plan = null, reference = null } = {}) {
    let before = null, now = null, seen = '';
    const units = () => p.page.scale, corner = p.page.corner;
    /** The picture as it is, read from the page once for each thing done to it. */
    const image = () => { const key = `${p.at}:${p.ops.length}:${p.ops[p.ops.length - 1]?.id}:${p.layers().filter((l) => l.hidden).map((l) => l.name)}`; if (!now || key !== seen) { now = p.image(); seen = key; } return now; };
    const inPx = ([x, y, w, h]) => { const s = units(); return [(x - corner[0]) * s, (y - corner[1]) * s, w * s, h * s]; };
    const planned = () => {
        const im = reference ?? plan?.picture();
        if (!im) throw new Error('there is nothing to compare with: looker(painting, { plan }) or { reference }');
        const now = image();
        // (A plan is of the whole page; a study looks at its own part of it. A reference is of what is painted.)
        const [x, y, w, h] = reference ? [0, 0, im.width, im.height] : [corner[0], corner[1], p.width, p.height];
        if (!x && !y && im.width === now.width && im.height === now.height) return im;
        const c = canvasOf(now.width, now.height), ctx = c.getContext('2d');
        ctx.drawImage(drawn(im), x, y, w, h, 0, 0, now.width, now.height);
        return taken(c);
    };
    /** Which of the plan's shapes is seen in each cell of a grid of samples. */
    const owners = (g) => {
        const s = units(), out = new Array(g.wide * g.tall);
        for (let j = 0; j < g.tall; j++) for (let i = 0; i < g.wide; i++) out[j * g.wide + i] = plan.at((i + 0.5) * g.cell / s + corner[0], (j + 0.5) * g.cell / s + corner[1]);
        return out;
    };

    /** The painting's own edge about a place on an outline: how far off it is (px, outward above zero), how strong, how wide it is spread. */
    function edgeAt(im, [x, y], [nx, ny], reach) {
        const s = units(), row = [];
        for (let d = -reach; d <= reach; d += 1.5) {
            let c = [0, 0, 0], n = 0;
            // (A little way along the edge at each step, so that grain is not taken for it.)
            for (let e = -4; e <= 4; e += 2) {
                const u = Math.round((x + nx * d - ny * e - corner[0]) * s), v = Math.round((y + ny * d + nx * e - corner[1]) * s);
                if (u < 0 || v < 0 || u >= im.width || v >= im.height) continue;
                const k = (v * im.width + u) * 4; c = c.map((q, i) => q + im.data[k + i]); n++;
            }
            row.push(n ? labOf(c.map((q) => q / n)) : null);
        }
        let best = 0, at = 0;
        const gap = 3, far = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * 1.6, (a[2] - b[2]) * 1.6);
        for (let i = gap; i + gap < row.length; i++) {
            if (!row[i - gap] || !row[i + gap]) continue;
            // Of two edges as strong, the nearer is the one meant.
            const d = (i * 1.5) - reach, v = far(row[i - gap], row[i + gap]) * (1 - 0.35 * Math.abs(d) / reach);
            if (v > best) { best = v; at = i; }
        }
        const inner = row[Math.max(0, at - 9)], outer = row[Math.min(row.length - 1, at + 9)], whole = inner && outer ? far(inner, outer) : 0;
        const steep = Math.max(...[-2, -1, 0, 1, 2].map((e) => (row[at + e - 1] && row[at + e + 1] ? far(row[at + e - 1], row[at + e + 1]) / 3 : 0)));
        return { off: at * 1.5 - reach, strong: best, wide: steep > 1e-4 ? whole / steep : reach };
    }

    const look = {
        image,
        /** The painting as it is now is what changes are told from. */
        mark() { before = { image: image(), at: p.ops.length }; return look; },

        /**
         * What is different since mark(): the box, how much of the page, how the colour there moved, and in words.
         * Asked before any mark(), it marks and says so.
         */
        changed() {
            if (!before) { look.mark(); return { box: null, share: 0, strokes: 0, said: 'nothing was marked before now' }; }
            const a = before.image, b = image(), s = units();
            let [x0, y0, x1, y1] = [Infinity, Infinity, -1, -1], n = 0;
            const was = [0, 0, 0], is = [0, 0, 0];
            for (let y = 0, i = 0; y < b.height; y++) for (let x = 0; x < b.width; x++, i += 4) {
                const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
                if (d < 6) continue;
                n++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
                for (let c = 0; c < 3; c++) { was[c] += a.data[i + c]; is[c] += b.data[i + c]; }
            }
            const strokes = p.ops.length - before.at;
            if (!n) return { box: null, share: 0, strokes, said: `nothing that can be seen, of ${strokes} things done` };
            const box = [x0 / s + corner[0], y0 / s + corner[1], (x1 - x0 + 1) / s, (y1 - y0 + 1) / s].map(Math.round), from = labOf(was.map((v) => v / n)), to = labOf(is.map((v) => v / n)), share = n / (b.width * b.height);
            const on = plan ? plan.at(box[0] + box[2] / 2, box[1] + box[3] / 2) : null;
            return { box, share: +share.toFixed(4), strokes, was: from.map(r3), now: to.map(r3), on: on?.name ?? null, said: `${share < 0.01 ? 'under 1' : Math.round(share * 100)}% of the page about [${Math.round(box[0] + box[2] / 2)}, ${Math.round(box[1] + box[3] / 2)}]${on ? ` (${on.name})` : ''}: ${inWords(from, to)}` };
        },
        /** Before, after and what changed, of the part that did, enlarged alike and side by side. */
        sheet({ box = null, scale = null } = {}) {
            const part = box ?? look.changed().box;
            if (!part) return image();
            const [x, y, w, h] = inPx([part[0] - 24, part[1] - 24, part[2] + 48, part[3] + 48]), a = before?.image ?? image(), b = image();
            const by = scale ?? Math.max(1, Math.min(6, Math.floor(800 / Math.max(w, h) * 2) / 2)), cut = (im) => cropped(im, [x, y, w, h], { scale: by });
            const diff = new Uint8ClampedArray(b.data.length);
            for (let i = 0; i < diff.length; i += 4) { const d = (b.data[i] - a.data[i]) * 0.3 + (b.data[i + 1] - a.data[i + 1]) * 0.59 + (b.data[i + 2] - a.data[i + 2]) * 0.11, any = Math.max(Math.abs(b.data[i] - a.data[i]), Math.abs(b.data[i + 1] - a.data[i + 1]), Math.abs(b.data[i + 2] - a.data[i + 2])); diff.set([128 + d * 2.2, 128 + d * 2.2 - (any - Math.abs(d)), 128 + d * 2.2, 255], i); }
            return together([{ name: 'before', image: cut(a) }, { name: 'after', image: cut(b) }, { name: 'lighter white, darker black', image: cut(new ImageData(diff, b.width, b.height)) }]);
        },
        /** A part of the painting enlarged, with its own coordinates ruled on it. */
        crop(box, { scale = null, ruled = null } = {}) {
            const px = inPx(box), long = Math.max(px[2], px[3]), by = scale ?? Math.max(1, Math.min(8, Math.floor(1300 / long * 2) / 2)), nice = [5, 10, 20, 25, 50, 100, 200, 250, 500].find((v) => v * units() * by >= 90) ?? 500;
            return cropped(image(), px, { scale: by, ruled: ruled ?? nice, units: units(), origin: corner });
        },
        /** Several ways of seeing it, named, in one picture: painting, values, squint, flipped, plan, lines, plan values, reference. */
        views(names = ['painting', 'values', 'squint', 'flipped']) {
            const ways = {
                painting: () => image(), values: () => greyed(image(), 5), squint: () => squinted(image()), flipped: () => mirrored(image()), grey: () => greyed(image()),
                plan: () => planned(), 'plan values': () => greyed(planned(), 5), reference: () => planned(),
                lines: () => { const c = drawn(image()), ctx = c.getContext('2d'); ctx.scale(units(), units()); ctx.translate(-corner[0], -corner[1]); if (!plan) throw new Error('lines are the plan\'s, and there is none'); plan.overlay(ctx); return taken(c); },
            };
            return together(names.map((n) => { if (!ways[n]) throw new TypeError(`no view '${n}'; there are ${Object.keys(ways).join(', ')}`); return { name: n, image: ways[n]() }; }));
        },
        /** How light and dark it is: the darkest and lightest tenths, the range between, the share of the page in each of five values, dark to light. */
        values() {
            const g = samples(image(), Math.max(4, image().width / 160)), s = [...g.L].sort((a, b) => a - b), at = (t) => r3(s[Math.floor(t * (s.length - 1))]), shares = [0, 0, 0, 0, 0];
            for (const v of g.L) shares[Math.min(4, Math.max(0, Math.floor((v - 0.15) / 0.82 * 5)))]++;
            return { dark: at(0.1), middle: at(0.5), light: at(0.9), range: r3(at(0.95) - at(0.05)), shares: shares.map((n) => r2(n / g.L.length)) };
        },

        /**
         * The painting against the plan, or a reference. { shapes: [{ name, value, wanted, off, color, edge: { off,
         * wide, lost }, sides, said }], order: values the wrong way about, places: where it is furthest off, said }.
         * `masses` is how alike the planned shapes' own lightnesses go up and down, each by the room it takes,
         * and `ordered` the share of pairs with the right one lighter, those within 0.02 the wrong way counted half: what a plan is for. `alike` asks the same of
         * every small square of the page, so texture and detail that no plan has bring it down: it is for
         * a `reference`.
         */
        compare() {
            const im = image(), want = planned(), s = units(), out = { shapes: [], order: [], places: [], alike: 0, said: '' }, notes = [];
            const cell = Math.max(4, im.width / 120), g = samples(im, cell), q = samples(want, cell), dl = g.L.map((v, i) => v - q.L[i]);
            out.alike = r2(alike(g.L, q.L));
            // The worst places, no two near one another.
            const worst = [...dl.keys()].sort((i, j) => Math.abs(dl[j]) - Math.abs(dl[i]));
            for (const i of worst) {
                if (out.places.length > 4 || Math.abs(dl[i]) < 0.08) break;
                const at = [((i % g.wide) + 0.5) * cell / s + corner[0], (Math.floor(i / g.wide) + 0.5) * cell / s + corner[1]].map(Math.round);
                if (out.places.every((o) => Math.hypot(o.at[0] - at[0], o.at[1] - at[1]) > im.width / s / 8)) out.places.push({ at, off: r3(dl[i]), said: inWords([q.L[i], q.a[i], q.b[i]], [g.L[i], g.a[i], g.b[i]]) });
            }
            if (!plan) {
                const slid = moved(g, q);
                out.slid = slid.map((v) => ({ at: v.at.map((c, e) => Math.round(c * cell / s + corner[e])), by: v.by.map((c) => Math.round(c * cell / s)) }));
                out.said = [`values alike by ${out.alike} of 1`, ...out.places.slice(0, 3).map((o) => `at [${o.at}] ${o.said} than wanted`), ...out.slid.slice(0, 3).map((o) => `about [${o.at}] things are ${o.by[0]} px across and ${o.by[1]} px down from where they were drawn`)].join('; ');
                return out;
            }
            const sums = new Map();
            owners(g).forEach((shape, k) => {
                if (!shape) return;
                const t = sums.get(shape.name) ?? { n: 0, c: [0, 0, 0] };
                t.n++; t.c[0] += g.L[k]; t.c[1] += g.a[k]; t.c[2] += g.b[k];
                sums.set(shape.name, t);
            });
            for (const shape of plan.shapes) {
                const t = sums.get(shape.name);
                if (!t) continue;
                const c = t.c.map((v) => v / t.n), wanted = labOf(shape.color), edge = edges(im, shape), said = [], off = c[0] - wanted[0];
                const words = inWords(wanted, c);
                if (Math.hypot(off, (c[1] - wanted[1]) * 1.6, (c[2] - wanted[2]) * 1.6) > 0.05) said.push(`${words} than planned`);
                if (edge.found > 4) {
                    for (const [side, d] of Object.entries(edge.sides)) if (Math.abs(d) >= 5) said.push(`its ${side} side is ${Math.abs(d)} px too far ${d > 0 ? 'out' : 'in'}`);
                    if (shape.edges === 'hard' && edge.lost > 0.35) said.push(`${Math.round(edge.lost * 100)}% of its edge is lost and was to be hard`);
                    else if (shape.edges === 'hard' && edge.wide > 14) said.push(`its edge is soft (${edge.wide} px) and was to be hard`);
                    else if (shape.edges === 'soft' && edge.wide < 5 && edge.lost < 0.3) said.push('its edge is hard and was to be soft');
                    else if (shape.edges === 'lost' && edge.lost < 0.3) said.push('its edge shows all round and was to be lost');
                }
                const box = boxOf(shape.outline), grown = [edge.sides.left + edge.sides.right, edge.sides.top + edge.sides.bottom], ratio = [box[2] / box[3], (box[2] + grown[0]) / Math.max(1, box[3] + grown[1])];
                if (edge.found > 8 && Math.abs(ratio[1] / ratio[0] - 1) > 0.06) said.push(`it is ${ratio[1] > ratio[0] ? 'wider' : 'taller'} for its size than drawn (${r2(ratio[1])} to 1, not ${r2(ratio[0])})`);
                out.shapes.push({ name: shape.name, share: r3(t.n / g.L.length), value: r3(c[0]), wanted: r3(wanted[0]), off: r3(off), color: words, edge: { off: edge.off, wide: edge.wide, lost: edge.lost }, sides: edge.sides, said: said.join('; ') });
            }
            // Which is the lighter of two matters more than how light either is.
            // (Two that came out as light as each other are half a fault: the eye does not see one the wrong way about.)
            let pairs = 0, wrong = 0;
            for (let i = 0; i < out.shapes.length; i++) for (let j = i + 1; j < out.shapes.length; j++) {
                const [a, b] = [out.shapes[i], out.shapes[j]];
                if (Math.abs(a.wanted - b.wanted) <= 0.06) continue;
                pairs++;
                const by = (a.value - b.value) * Math.sign(a.wanted - b.wanted);
                wrong += by < -0.02 ? 1 : by < 0 ? 0.5 : 0;
                if (by < -0.02) out.order.push(`${a.name} should be ${a.wanted > b.wanted ? 'lighter' : 'darker'} than ${b.name}`);
            }
            out.ordered = pairs ? r2(1 - wrong / pairs) : 1;
            out.masses = r2(alike(out.shapes.map((o) => o.value), out.shapes.map((o) => o.wanted), out.shapes.map((o) => o.share)));
            notes.push(`the big shapes' values alike by ${out.masses} of 1, ${Math.round(out.ordered * 100)}% of pairs the right way about`, ...out.order.slice(0, 3));
            for (const o of [...out.shapes].sort((a, b) => Math.abs(b.off) - Math.abs(a.off)).filter((o) => o.said).slice(0, 5)) notes.push(`${o.name}: ${o.said}`);
            out.said = notes.join('\n');
            return out;
        },

        /**
         * What often goes wrong, each { kind, at, said }: muddy colour, tangents (shapes that just touch, or just
         * miss), a page that is the same on both sides, even spacing, values too close, a thing dead centre.
         * They are places to look at, not laws. `groups` are lists of shape names to try for even spacing
         * (or none: every three or more of about one size).
         */
        faults({ groups = null, near = 7 } = {}) {
            const im = image(), s = units(), cell = Math.max(4, im.width / 110), g = samples(im, cell), out = [], put = (kind, at, said) => out.push({ kind, at: at?.map(Math.round) ?? null, said });
            const w = p.width, h = p.height, place = (i, j) => [(i + 0.5) * cell / s + corner[0], (j + 0.5) * cell / s + corner[1]];
            for (const m of muddy(g)) put('mud', place(...m.at), `about ${m.cells} places of ${r2(cell / s)} px are a dull brown grey with cleaner colour round them: ${m.said}`);
            const own = plan ? owners(g) : [];
            if (plan) for (const o of plan.shapes) {
                const wanted = labOf(o.color), rich = Math.hypot(wanted[1], wanted[2]);
                if (rich < 0.045) continue;
                let n = 0; const c = [0, 0];
                own.forEach((who, k) => { if (who === o) { n++; c[0] += g.a[k]; c[1] += g.b[k]; } });
                const is = n ? Math.hypot(c[0] / n, c[1] / n) : rich;
                if (is < rich * 0.5) put('mud', middle(o.outline), `${o.name} is less than half as rich in colour as planned (${r3(is)}, not ${r3(rich)})`);
            }
            if (plan) {
                const list = plan.shapes.filter((o) => Math.abs(sizeOf(o.outline)) > 300);
                for (let i = 0; i < list.length; i++) {
                    const a = list[i], [x, y, bw, bh] = boxOf(a.outline);
                    for (const [side, d, at] of [['left', x, [x, y + bh / 2]], ['top', y, [x + bw / 2, y]], ['right', w - x - bw, [x + bw, y + bh / 2]], ['bottom', h - y - bh, [x + bw / 2, y + bh]]]) if (d > 0.5 && d < near * 1.6) put('tangent', at, `${a.name} all but touches the ${side} of the page (${Math.round(d)} px): cut it off or bring it in`);
                    if (bw < w * 0.7 && bh < h * 0.7 && bw * bh > w * h * 0.02 && Math.abs(x + bw / 2 - w / 2) < w * 0.02 && Math.abs(y + bh / 2 - h / 2) < h * 0.03) put('centre', [w / 2, h / 2], `${a.name} is dead in the middle`);
                    for (let j = i + 1; j < list.length; j++) {
                        const b = list[j], q = boxOf(b.outline, near);
                        if (x > q[0] + q[2] || y > q[1] + q[3] || q[0] > x + bw || q[1] > y + bh) continue;
                        const m = meeting(a.outline, b.outline, near), back = meeting(b.outline, a.outline, near);
                        // Shapes that share a long edge are neighbours, and one that is well over another is in front of it.
                        if (m.close > 0.16 || back.close > 0.16) continue;
                        const deep = Math.max(m.deep, back.deep), whole = Math.min(m.inside, back.inside) === 0 && Math.max(m.inside, back.inside) > 0.99;
                        if (deep === 0 && m.least < near) put('tangent', m.at, `${a.name} and ${b.name} only just touch: overlap them or part them`);
                        else if (whole && Math.min(m.least, back.least) < near) put('tangent', m.least < back.least ? m.at : back.at, `the edges of ${a.name} and ${b.name} graze one another`);
                        else if (!whole && deep > 0 && deep < near) put('tangent', m.at, `${a.name} and ${b.name} overlap by a hair (${Math.round(deep)} px)`);
                    }
                }
                const size = (o) => Math.sqrt(Math.abs(sizeOf(o.outline))), tries = groups ? groups.map((names) => names.map((n) => plan.get(n))) : alikeInSize(list, size);
                for (const group of tries) { const m = spacing(group.map((o) => middle(o.outline))); if (m.even > 0.75) put('spacing', middle(group[1].outline), `${group.map((o) => o.name).join(', ')} are evenly spaced (${m.gaps.join(', ')} px)`); }
            }
            const flip = new Float32Array(g.L.length);
            for (let j = 0; j < g.tall; j++) for (let i = 0; i < g.wide; i++) flip[j * g.wide + i] = g.L[j * g.wide + g.wide - 1 - i];
            // What is the same all along each row (a sky over a field) is no symmetry: it is taken out first.
            const c = alike(rowless(g.L, g), rowless(flip, g));
            if (c > 0.6) put('symmetry', [w / 2, h / 2], `one side mirrors the other (${r2(c)} of 1)`);
            const v = look.values();
            if (v.range < 0.3) put('values', null, `it is all of much one value (${v.range} from dark to light)`);
            return out;
        },
        /** An ImageData as a PNG file. A headless script's folders are made for it; in an app the folder has to be there, and be one it may write to. */
        write(im, path) {
            const px = new Uint8Array(im.data.buffer, im.data.byteOffset, im.data.byteLength);
            if (typeof writeFile === 'function') writeFile(path, bro.image.encodePng(px, im.width, im.height, 4));
            else bro.image.encodePngFile(path, px, im.width, im.height, 4);
            return path;
        },
    };

    /** An outline's own edge as painted, all round: medians, and by the side it faces. */
    function edges(im, shape) {
        const o = shape.outline, way = sizeOf(o) > 0 ? 1 : -1, sides = { left: [], right: [], top: [], bottom: [] }, offs = [], wides = [];
        let lost = 0, all = 0;
        let owed = 0;
        o.forEach(([ax, ay], i) => {
            const [bx, by] = o[(i + 1) % o.length], l = Math.hypot(bx - ax, by - ay) || 1e-6, n = [(by - ay) / l * way, -(bx - ax) / l * way];
            for (owed += l; owed > 18; owed -= 18) {
                const t = Math.min(1, Math.max(0, 1 - (owed - 18) / l)), x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
                // Only where the edge is seen: this shape just inside, and something else just outside, on the page.
                if (x < 14 || y < 14 || x > plan.width - 14 || y > plan.height - 14 || plan.at(x - n[0] * 5, y - n[1] * 5) !== shape || plan.at(x + n[0] * 5, y + n[1] * 5) === shape) continue;
                all++;
                const e = edgeAt(im, [x, y], n, 20);
                if (e.strong < 0.045) { lost++; continue; }
                offs.push(e.off); wides.push(e.wide);
                sides[Math.abs(n[0]) > Math.abs(n[1]) ? (n[0] > 0 ? 'right' : 'left') : n[1] > 0 ? 'bottom' : 'top'].push(e.off);
            }
        });
        return { found: offs.length, off: Math.round(median(offs)), wide: Math.round(median(wides)), lost: all ? r2(lost / all) : 0, sides: Object.fromEntries(Object.entries(sides).map(([k, v]) => [k, v.length > 1 ? Math.round(median(v)) : 0])) };
    }
    return look;
}

const middle = (o) => [mean(o.map((p) => p[0])), mean(o.map((p) => p[1]))];

/** How alike two lists of numbers go up and down, -1 to 1, each counting for its `share`. */
function alike(a, b, share = null) {
    let all = 0, ma = 0, mb = 0;
    for (let i = 0; i < a.length; i++) { const s = share ? share[i] : 1; all += s; ma += a[i] * s; mb += b[i] * s; }
    ma /= Math.max(all, 1e-9); mb /= Math.max(all, 1e-9);
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < a.length; i++) { const s = share ? share[i] : 1, u = a[i] - ma, v = b[i] - mb; ab += s * u * v; aa += s * u * u; bb += s * v * v; }
    return ab / Math.max(1e-9, Math.sqrt(aa * bb));
}
function rowless(v, { wide, tall }) {
    const out = new Float32Array(v.length);
    for (let j = 0; j < tall; j++) { let m = 0; for (let i = 0; i < wide; i++) m += v[j * wide + i] / wide; for (let i = 0; i < wide; i++) out[j * wide + i] = v[j * wide + i] - m; }
    return out;
}

/** Shapes of about one size, three or more together. */
function alikeInSize(list, size) {
    const left = [...list].sort((a, b) => size(a) - size(b)), out = [];
    while (left.length) { const first = left.shift(), group = [first]; while (left.length && size(left[0]) < size(first) * 1.35) group.push(left.shift()); if (group.length > 2) out.push(group); }
    return out;
}

/** Patches of dull brown grey among cleaner colour. */
function muddy(g) {
    const n = g.L.length, rich = new Float32Array(n), dull = new Uint8Array(n), out = [];
    for (let i = 0; i < n; i++) rich[i] = Math.hypot(g.a[i], g.b[i]);
    for (let i = 0; i < n; i++) dull[i] = g.L[i] > 0.28 && g.L[i] < 0.62 && rich[i] > 0.008 && rich[i] < 0.04 && g.b[i] > 0 ? 1 : 0;
    for (let i = 0; i < n; i++) {
        if (!dull[i]) continue;
        const queue = [i], cells = []; dull[i] = 0;
        let round = 0, seen = 0;
        while (queue.length) {
            const k = queue.pop(), x = k % g.wide, y = Math.floor(k / g.wide); cells.push(k);
            for (const [u, v] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
                if (u < 0 || v < 0 || u >= g.wide || v >= g.tall) continue;
                const m = v * g.wide + u;
                if (dull[m]) { dull[m] = 0; queue.push(m); } else { round += rich[m]; seen++; }
            }
        }
        if (cells.length < 8 || cells.length > n * 0.3 || round / Math.max(1, seen) < 0.055) continue;
        const c = [mean(cells.map((k) => k % g.wide)), mean(cells.map((k) => Math.floor(k / g.wide)))], L = mean(cells.map((k) => g.L[k]));
        out.push({ at: c, cells: cells.length, said: `value ${r2(L)}, richness ${r3(mean(cells.map((k) => rich[k])))} against ${r3(round / seen)} beside it` });
    }
    return out.sort((a, b) => b.cells - a.cells).slice(0, 5);
}

/** Where a picture's edges have slid from another's, tile by tile, in cells. */
function moved(g, q) {
    const out = [], T = 14, R = 3;
    for (let y = R; y + T + R <= g.tall; y += T) for (let x = R; x + T + R <= g.wide; x += T) {
        const cost = (u, v) => { let s = 0; for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) s += Math.abs(g.L[(y + j + v) * g.wide + x + i + u] - q.L[(y + j) * q.wide + x + i]); return s / (T * T); };
        const still = cost(0, 0);
        let best = still, by = [0, 0];
        for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const c = cost(u, v); if (c < best) { best = c; by = [u, v]; } }
        if (still > 0.03 && best < still * 0.6) out.push({ at: [x + T / 2, y + T / 2], by, gain: still - best });
    }
    return out.sort((a, b) => b.gain - a.gain);
}
