// styles.js — one picture in one material or another.
//
//   const how = STYLES['pastel'];                      // { surface, says, wear(p) } or { surface, says, after(p, study, ...) }
//   paint(how.wear(p));                                 // the same marks, in that material
//
// Oil, gouache and pastel cover, so the same strokes are made in each. Ink and wash and a lino print do not: paper is their
// light, and nothing can be painted over. For them a study is painted first, looked at for its values, taken off the
// sheet, and the picture made anew from what was seen, as a painter does it.
import { samples } from '/lib/paint/look.js';
import { contour, glaze } from '/lib/paint/passage.js';
import { chance, waver } from '/lib/draw/line.js';

const clamp = (v) => Math.min(1, Math.max(0, v)), ease = (t) => { const u = clamp(t); return u * u * (3 - 2 * u); };

/** A painting whose gouache is another medium: `more` that medium's numbers, `brush` (name, size) another brush for one asked for. `dries` between layers. */
export function wearing(p, medium, { more = {}, brush = (name) => name, dries = false } = {}) {
    const q = Object.create(p), into = (o) => {
        const own = (o.medium ?? p.inHand.medium) === 'gouache' || (!o.medium && p.inHand.medium === medium) || o.medium === medium;
        return own ? { ...more, ...o, ...(o.medium ? { medium } : {}), ...(o.brush ? { brush: brush(o.brush, o.size ?? 20) } : {}) } : o;
    };
    q.use = (o) => { if (dries && o.layer && o.layer !== p.inHand.layer && p.ops.length) p.dry(); p.use(into(o)); return q; };
    q.brush = (points, paint, o = {}) => { p.brush(points, paint, into(o)); return q; };
    q.passage = (name, make) => p.passage(name, () => make(q));
    return q;
}

/** What a study looks like from a step back, as grids of one lightness each: `fine`, `soft` and `broad`, `step` px of the page apart. */
function seenFrom(p, im) {
    const g = samples(im, Math.max(1, 2.2 * p.page.scale)), { wide, tall } = g, step = g.cell / p.page.scale;
    // (A mean over a square, by running sums, twice for a round one.)
    const blur = (src, r) => {
        let a = src;
        for (let pass = 0; pass < 2; pass++) for (const [n, m, one, other] of [[wide, tall, 1, wide], [tall, wide, wide, 1]]) {
            const out = new Float32Array(a.length);
            for (let j = 0; j < m; j++) { let sum = 0; const at = (i) => a[j * other + Math.min(n - 1, Math.max(0, i)) * one]; for (let i = -r; i <= r; i++) sum += at(i); for (let i = 0; i < n; i++) { out[j * other + i * one] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); } }
            a = out;
        }
        return a;
    };
    const fine = blur(g.L, 1), sorted = Float32Array.from(fine).sort();
    return { wide, tall, step, fine, soft: blur(g.L, 2), broad: blur(g.L, Math.max(4, Math.round(16 / step))), share: (t) => sorted[Math.floor(clamp(t) * (sorted.length - 1))] };
}
/** An even film over the whole sheet, as much of it at each place as `much` (x, y, cell) says, dried where it is laid. */
function film(p, v, paint, much, o = {}) {
    const values = new Array(v.wide * v.tall), W = p.width, H = p.height;
    for (let j = 0; j < v.tall; j++) for (let i = 0; i < v.wide; i++) { const c = j * v.wide + i; values[c] = Math.round(clamp(much((i + 0.5) * v.step, (j + 0.5) * v.step, c)) * 50) / 50; }
    p.area([[-9, -9], [W + 9, -9], [W + 9, H + 9], [-9, H + 9]], paint, { water: 0.35, uneven: 0.25, ragged: 0, soft: 1, ...o, tone: { at: [0, 0], step: v.step, wide: v.wide, values } });
    p.flow(20, { drying: 30 });
    p.dry();
}

/** Ink and wash over a study: three washes from pale to dark, the drawing in pen, and one clear colour where it is looked at first. */
function inkAndWash(p, im, { people, focus }) {
    const v = seenFrom(p, im), ink = (k) => ({ ultramarine: 0.9 * k, burntSienna: 0.85 * k }), [pale, mid, dark] = [0.7, 0.42, 0.16].map(v.share);
    // Each wash stops short here and there, as a brush that goes quickly does: paper left between is the light.
    p.passage('the pale wash', () => film(p, v, ink(0.2), (x, y, c) => ease((pale - v.soft[c]) / 0.05 + 0.5) * (waver(x / 70 + y / 210, 3) + 0.25 * waver(y / 11, 8) > 0.86 ? 0 : 1), { layer: 'washes', uneven: 0.5 }));
    if (focus) p.passage('one colour', () => glaze(p, focus.outline, focus.paint, { much: 0.4, soft: 3, layer: 'washes' }));
    p.passage('the middle wash', () => film(p, v, ink(0.45), (x, y, c) => ease((mid - v.soft[c]) / 0.04 + 0.5), { layer: 'washes', uneven: 0.45 }));
    p.passage('the dark', () => film(p, v, ink(1), (x, y, c) => ease((dark - v.fine[c]) / 0.03 + 0.5), { layer: 'washes' }));
    // What is darker than all about it is a line: masts, bars, the joints of things.
    p.passage('lines', () => film(p, v, ink(1.1), (x, y, c) => ease((v.broad[c] - v.fine[c] - 0.075) / 0.05), { layer: 'lines' }));
    p.use({ medium: 'pen', brush: 'nib', layer: 'lines' });
    for (const { outline, hidden } of people.filter((q) => !q.whole)) for (const run of shown(outline, hidden)) contour(p, run, { ultramarine: 1, umber: 1.1 }, { closed: false, size: 2.1, press: 0.9, tremor: 0.35 });
}
/** A line in the runs of it that nothing hides, lifted now and then where it can be understood without. */
function shown(outline, hidden) {
    const out = []; let run = [];
    const put = () => { if (run.length > 4) out.push(run); run = []; };
    outline.forEach((q, i) => { if (hidden(...q) || chance(Math.floor(i / 14), outline.length) < 0.12) put(); else run.push(q); });
    put();
    return out;
}

/** A print from two blocks of lino over a study: a colour wherever it is not light, and the dark over it, with the gouge's tracks where the one goes over to the other. */
function lino(p, im, { people, colour }) {
    const v = seenFrom(p, im), light = v.share(0.66), dark = v.share(0.3), key = { ultramarine: 1.7, burntSienna: 1.3, umber: 0.7 }, rim = new Uint8Array(v.wide * v.tall);
    // Whoever is dark on dark is cut free of it by a light line.
    for (const { outline, hidden } of people.filter((q) => q.whole)) outline.forEach(([ax, ay], i) => { const [bx, by] = outline[(i + 1) % outline.length], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / v.step)); for (let k = 0; k < n; k++) { const x = ax + (bx - ax) * k / n, y = ay + (by - ay) * k / n, a = Math.floor(x / v.step), b = Math.floor(y / v.step); if (!hidden(x, y)) for (const [u, w] of [[0, 0], [1, 0], [0, 1]]) if (a + u >= 0 && b + w >= 0 && a + u < v.wide && b + w < v.tall) rim[(b + w) * v.wide + a + u] = 1; } });
    // Tracks lie nearly level, bend a little, and are as wide as the place is light.
    const track = (x, y, every) => Math.abs((((y + 7 * waver(x / 80, 5) + 3 * waver(x / 23, 9)) / every) % 1 + 1) % 1 * 2 - 1), print = (c, level, x, y, every, band) => { const over = (v.fine[c] - level) / band; return over < 0 ? 1 : over > 1 ? 0 : track(x, y, every) > over ? 1 : 0; };
    // (Where the roller had less ink there are specks of paper.)
    const worn = (x, y) => (chance(Math.floor(x / v.step), Math.floor(y / v.step), 4) > 0.985 + 0.012 * waver(x / 90 + y / 60, 2) ? 0.35 : 1);
    p.passage('the colour block', () => film(p, v, colour, (x, y, c) => print(c, light, x, y, 15, 0.07) * worn(x, y), { layer: 'colour', water: 0.3, uneven: 0.1 }));
    p.passage('the dark block', () => film(p, v, key, (x, y, c) => (rim[c] ? 0 : print(c, dark, x + 40, y, 10, 0.09) * worn(y, x)), { layer: 'dark', water: 0.45, uneven: 0.08 }));
}

/**
 * The materials a picture may be asked for in: `surface` what it is on, `says` why one would. Those that cover have `wear(p)`, the painting to
 * paint on; the others `after(p, study, { people, focus, colour })`, which makes the picture from an ImageData of its study. `people` are
 * outlines { outline, hidden(x, y), whole }: of whole figures, and of each thing they wear; `focus` { outline, paint }; `colour` the first block's.
 */
export const STYLES = {
    gouache: { surface: 'board', says: 'gouache, which covers and keeps its shapes', wear: (p) => p },
    oil: { surface: 'canvas', says: 'oil, for its body and the light on it', wear: (p) => wearing(p, 'oil', { more: { thick: 0.65, gloss: 0.35, pick: 0.14 }, dries: true }) },
    pastel: { surface: 'paper', says: 'pastel, dry and soft over the tooth of the paper', wear: (p) => wearing(p, 'pastel', { more: { tooth: 0.5, lay: 0.85 }, brush: (name, size) => (size < 5 ? 'lead' : 'stick') }) },
    'ink and wash': { surface: 'paper', says: 'ink and wash: the paper is the light, three washes and a pen', after: inkAndWash },
    'lino print in two colours': { surface: 'board', says: 'a print from two blocks: one colour, one dark, and the paper', after: lino },
};
/** A style by its name; an unknown one is refused with those there are. */
export function styleOf(name) {
    if (!STYLES[name]) throw new TypeError(`no style '${name}'; there are ${Object.keys(STYLES).join(', ')}`);
    return STYLES[name];
}
