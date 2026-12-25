// passage.js — what a painter does with many strokes at a time: tone the ground, block in a shape,
// turn a form in the light, shade, scumble, glaze, dab leaves, lose an edge and find one.
//
//   underpaint(p, { burntSienna: 0.25 });
//   blockIn(p, plan.get('hill').outline, '#8a9a78', { size: 60, angle: 0.2 });
//   model(p, pear, ['#5a5a20', '#a8a030', '#e0d070'], { size: 18, light: [-0.6, -0.5, 0.6] });
//   lose(p, [[400, 300], [420, 380]]);
//
// Each takes a painting (painting.js) and is one passage of it: p.undo('passage') takes it back.
// Options that are not its own go to every stroke (medium, brush, manner, load, layer ...).
import { chance, waver } from '/lib/draw/line.js';
import { disc, rounded, sizeOf, within } from '/lib/paint/form.js';
import { hatch } from '/lib/paint/hand.js';
import { colorOf, labOf, mixed, thinned } from '/lib/paint/palette.js';
import { boxOf } from '/lib/paint/painting.js';
import { evenly } from '/lib/paint/paper.js';
import { strokesOf } from '/lib/paint/plan.js';

const paintFor = (p, c, o) => (typeof c === 'string' || Array.isArray(c) ? p.mix(c, { body: !['watercolour', 'ink'].includes(o.medium ?? p.inHand.medium) }).paint : c);
const sizeIn = (p, o, other) => o.size ?? p.inHand.size ?? other;

/** An outline drawn in by `d` px, for a brush to run round inside it; points where there is no room are left out. */
export function inset(outline, d) {
    const n = outline.length, way = sizeOf(outline) > 0 ? 1 : -1, far = (x, y) => {
        let near = Infinity;
        for (let i = 0; i < n; i++) { const [ax, ay] = outline[i], [bx, by] = outline[(i + 1) % n], dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / Math.max(dx * dx + dy * dy, 1e-9))); near = Math.min(near, Math.hypot(x - ax - dx * t, y - ay - dy * t)); }
        return near;
    };
    return outline.map(([x, y], i) => {
        const a = outline[(i + n - 1) % n], b = outline[(i + 1) % n], u = [x - a[0], y - a[1]], v = [b[0] - x, b[1] - y], lu = Math.hypot(...u) || 1, lv = Math.hypot(...v) || 1;
        const tx = u[0] / lu + v[0] / lv, ty = u[1] / lu + v[1] / lv, l = Math.hypot(tx, ty) || 1, out = Math.min(2, 2 / l);
        return [x - ty / l * way * d * out, y + tx / l * way * d * out];
    }).filter(([x, y]) => within(outline, x, y) && far(x, y) > d * 0.8);
}

/** A straight stroke drawn back at both ends until the corners of a brush `half` px to each side are inside; null when there is no room. */
function drawnIn(outline, a, b, half) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, step = Math.max(1, half * 0.3);
    const ok = (t, out) => [half, -half].every((e) => within(outline, a[0] + ux * (t + out * half * 0.2) - uy * e, a[1] + uy * (t + out * half * 0.2) + ux * e));
    let from = 0, to = l;
    while (from < to && !ok(from, -1)) from += step;
    while (to > from && !ok(to, 1)) to -= step;
    return to - from < half * 0.5 ? null : [[a[0] + ux * from, a[1] + uy * from], [a[0] + ux * to, a[1] + uy * to]];
}

/**
 * The whole page toned before anything else, so that no white shows between strokes. `how` 'wash' is thin
 * and wet and left to dry; 'rubbed' is body paint scrubbed on; 'flat' is laid evenly.
 */
export function underpaint(p, paint, { how = 'wash', water = 0.7, layer = 'ground', size = Math.max(p.width, p.height) / 9, medium = 'oil', ...o } = {}) {
    const [w, h] = [p.width, p.height], over = [[-20, -20], [w + 20, -20], [w + 20, h + 20], [-20, h + 20]];
    return p.passage('underpainting', () => {
        if (how === 'wash') { p.area(over, paintFor(p, paint, { medium: 'watercolour' }), { water, uneven: 0.5, ragged: 0, layer, ...o }); p.dry(); return; }
        const mix = paintFor(p, paint, { medium }), rubbed = how === 'rubbed';
        // (Nearly straight: strokes as long as the page that each bow their own way part, and the bare board shows between.)
        for (const line of hatch(over, { every: size * 0.55, angle: rubbed ? 0.5 : 0.02, loose: rubbed ? 0.5 : 0.1, seed: 5 })) p.brush(line, rubbed ? thinned(mix, 0.6) : mix, { medium, brush: 'flat', size, layer, manner: rubbed ? 'scrub' : { like: 'sweep', bow: 0.004 }, thick: 0.15, load: rubbed ? 0.7 : 1, reach: 6000, ...o });
        p.dry();
    });
}

/**
 * A shape filled with strokes that keep inside it: round its edge first (`edge` false to leave it
 * ragged), then across it at `angle`. `paints` more than one are taken turn about, for a broken
 * colour. `bleed` lets strokes run over the edge by so many px.
 */
export function blockIn(p, outline, paints, { size = null, angle = 0.5, every = null, edge = true, bleed = 0, loose = 0.35, seed = 1, name = 'block-in', ...o } = {}) {
    const [, , w, h] = boxOf(outline), wide = size ?? p.inHand.size ?? Math.min(90, Math.max(6, Math.min(w, h) / 4)), list = (Array.isArray(paints) && typeof paints[0] !== 'number' ? paints : [paints]).map((c) => paintFor(p, c, o));
    const pick = (i) => list[Math.floor(chance(seed, i, 31) * list.length)];
    return p.passage(name, () => {
        const manner = o.manner ?? { like: 'sweep', bow: 0.008 };
        if (edge) {
            // A smaller brush for the edge, so that corners are reached.
            const r = Math.min(wide, Math.max(5, Math.min(w, h) / 3)) * 0.6, run = inset(outline, r / 2 - bleed);
            if (run.length > 3) strokesOf(run, r * 14).forEach((s, i) => { if (s.slice(1).every((q, k) => within(outline, (q[0] + s[k][0]) / 2, (q[1] + s[k][1]) / 2))) p.brush(s, pick(i), { follow: true, ...o, size: r, manner: 'draw evenly' }); });
        }
        hatch(outline, { every: every ?? wide * 0.6, angle, loose, inset: wide * 0.45 - bleed, margin: wide * 0.5 - bleed, shortest: wide * 0.15, seed }).forEach((line, i) => {
            // Where the edge is kept, a stroke that comes to it at a slant stops short of it, or takes a smaller brush: else the edge has teeth.
            if (!edge || bleed) { p.brush(line, pick(100 + i), { ...o, size: wide, manner }); return; }
            for (const k of [1, 0.7, 0.45]) { const run = drawnIn(outline, ...line, wide * k * 0.46); if (run || k < 0.5) { p.brush(run ?? line, pick(100 + i), { ...o, size: wide * k, manner }); return; } }
        });
    });
}

/**
 * An area whose colour goes from one thing to another over it: a sky, a wall by a lamp, water. `hue`
 * (x, y) gives the colour wanted at a place; it is covered in strokes `long` brush widths long that lap,
 * lying at `angle` and each up to `stray` from it, their lightness uneven by `broken`. Its edge is laid with
 * strokes that go along it (`edge` false to leave it ragged, as `bleed` does).
 */
export function grade(p, outline, hue, { size = null, angle = 0.04, long = 5, stray = 0.08, broken = 0.018, bleed = 0, edge = !bleed, seed = 1, name = 'graded', ...o } = {}) {
    const wide = sizeIn(p, { size }, 40), step = 0.015;
    return p.passage(name, () => {
      if (edge) {
        const [, , w, h] = boxOf(outline), r = Math.min(wide * 0.7, Math.max(4, Math.min(w, h) / 4)), run = inset(outline, r / 2);
        if (run.length > 3) for (const s of strokesOf(evenly([...run, run[0]], wide).slice(0, -1), wide * long * 0.7)) if (s.slice(1).every((q, k) => within(outline, (q[0] + s[k][0]) / 2, (q[1] + s[k][1]) / 2))) { const [x, y] = s[s.length >> 1]; p.brush(s, hue(x, y), { ...o, follow: true, size: r, manner: 'draw evenly' }); }
      }
      hatch(outline, { every: wide * 0.55, angle, loose: 0.3, inset: wide * 0.4 - bleed, margin: wide * 0.45 - bleed, shortest: 1, seed }).forEach(([a, b], r) => {
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
        for (let at = 0, k = 0; at < l; k++) {
            // (The first of each row is of any length, so that the joins do not stand under one another.)
            const e = Math.min(l, at + wide * long * (k ? 0.7 + 0.6 * chance(seed, r, k) : 0.2 + chance(seed, r))), m = (at + e) / 2, h = (e - at) / 2 + (e < l ? wide * 0.35 : 0), t = (chance(seed, r, k, 2) - 0.5) * 2 * stray, c = (ux * Math.cos(t) - uy * Math.sin(t)) * h, s = (uy * Math.cos(t) + ux * Math.sin(t)) * h, x = a[0] + ux * m, y = a[1] + uy * m;
            const lab = labOf(hue(x, y)), off = (chance(seed, r, k, 3) - 0.5) * 2 * broken;
            const ends = [[x - c, y - s], [x + c, y + s]], line = edge ? drawnIn(outline, ...ends, wide * 0.46) : ends;
            if (line) p.brush(line, colorOf(lab.map((v, i) => Math.round((i ? v : v + off) / step) * step)), { manner: 'draw evenly', ...o, size: wide });
            at = e;
        }
      });
    });
}

/** Every shape of a plan blocked in, back to front, each in its own colour and with a brush to its size. */
export function blockPlan(p, plan, { only = null, skip = [], angle = {}, size = {}, ...o } = {}) {
    for (const s of plan.shapes) {
        if ((only && !only.includes(s.name)) || skip.includes(s.name)) continue;
        const [, , w, h] = boxOf(s.outline);
        blockIn(p, s.outline, s.color, { ...o, name: s.name, size: size[s.name] ?? Math.min(80, Math.max(5, Math.min(w, h) / 4)), angle: angle[s.name] ?? (w > h * 1.6 ? 0.06 : 0.9), edge: s.edges !== 'lost' });
    }
    return p;
}

/**
 * A form turned in the light with strokes that go round it. `tones` are its colours from its darkest to
 * its lightest; `light` the way to it, [right, down, toward us]. `along` (x, y, facing) gives the way
 * strokes go, in radians; `cover` how many times over; `length` in brush widths; `shadow` (x, y) 0 to 1
 * how much light is kept from a place; `bounce` how much comes back into the dark side's edge. A middle
 * tone goes on first, so that no ground shows between (`fill` false leaves it out), and a smaller brush
 * goes round just inside the outline (`edge` false for a form with no clear edge, as a cloud). `most` is
 * how far up the tones it goes (1 the lightest): skin stops short of them. A form told how it is `facing`
 * is seen by planes as wide as the brush, so that no single dab stands out from those about it. `steps` keeps it to so many
 * values in broad planes, as cloth has them; `here` (x, y) says where there is anything at all, and `holes` are outlines seen through.
 */
export function model(p, outline, tones, { steps = 0, here = null, holes = [], size = null, light = [-0.55, -0.6, 0.6], along = null, cover = 1.6, length = 2.6, shadow = () => 0, bounce = 0.12, seed = 1, name = 'form', facing = null, fill = true, edge = true, most = 1, ...o } = {}) {
    const wide = sizeIn(p, { size }, 20), list = tones.map((c) => paintFor(p, c, o)), face = facing ?? rounded(outline), L = Math.hypot(...light), to = light.map((v) => v / L), [x0, y0, w, h] = boxOf(outline);
    const every = wide * Math.sqrt(length * 0.75 / cover), marks = [];
    for (let j = 0; j < Math.ceil(h / every); j++) for (let i = 0; i < Math.ceil(w / every); i++) {
        const x = x0 + (i + chance(seed, i, j, 1)) * every, y = y0 + (j + chance(seed, i, j, 2)) * every, n = face(x, y);
        if (n && within(outline, x, y)) marks.push([x, y, n, chance(seed, i, j, 3)]);
    }
    const way = (x, y) => { const n = face(x, y); if (!n) return null; if (along) return along(x, y, n); return Math.atan2(n[1], n[0]) + Math.PI / 2; };
    const step = wide * length / 4;
    // Darks first and lights over them, a little out of order as a hand is.
    const plane = (x, y, n) => { const s = [...n]; for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const far = wide * (steps ? 1.1 : 0.6), m = face(x + u * far, y + v * far); if (m) for (let i = 0; i < 3; i++) s[i] += m[i]; } const l = Math.hypot(...s) || 1; return s.map((v) => v / l); };
    const toneAt = (x, y, own, q) => {
        const n = facing ? plane(x, y, own) : own, d = n[0] * to[0] + n[1] * to[1] + n[2] * to[2], back = bounce * Math.max(0, -d) * (1 - n[2]) * 2;
        const t = Math.min(1, Math.max(0, (Math.max(0, d * 0.62 + 0.38) + back) * (1 - 0.75 * shadow(x, y)) + (q - 0.5) * (facing ? 0.045 : 0.08))) * most;
        return steps ? Math.round(t * steps) / steps : t;
    };
    const paintOf = (t) => { const e = t * (list.length - 1), i = Math.min(list.length - 2, Math.floor(e)); return list.length < 2 ? list[0] : mixed(list[i], list[i + 1], Math.round((e - i) * 6) / 6); };
    const lit = marks.map(([x, y, n, q]) => [x, y, toneAt(x, y, n, q), q]).sort((a, b) => a[2] + a[3] * 0.25 - b[2] - b[3] * 0.25);
    /** Whether the brush, going this way here, keeps its sides inside. */
    const tight = !!facing && edge, side = tight ? 0.5 : 0.36, inside = (x, y) => within(outline, x, y) && (!here || here(x, y)), clear = (x, y, a) => !edge || [1, -1].every((k) => inside(x - Math.sin(a) * wide * side * k, y + Math.cos(a) * wide * side * k));
    // (Where one paint is dragged over by the next, strokes that all go one way leave no seams across it.)
    const fall = steps && along ? along(x0 + w / 2, y0 + h / 2, [0, 0, 1]) : 0.7;
    return p.passage(name, () => {
        if (fill) hatch(outline, { every: wide * 0.75, angle: fall, loose: 0.2, inset: wide * 0.5, margin: wide * 0.5, shortest: wide * 0.2, seed }).forEach(([a, b]) => {
            const put = (q, r) => { const x = (q[0] + r[0]) / 2, y = (q[1] + r[1]) / 2, n = face(x, y); p.brush([q, r], paintOf(n ? toneAt(x, y, n, 0.5) * (facing ? 0.95 : 0.8) : 0.4), { ...o, size: wide * 1.15, manner: 'draw evenly' }); };
            if (!facing) { put(a, b); return; }
            // (A form that is told how it faces may have others standing before it: those are gone round. And the whole
            // width of the brush is kept inside, corners too, or its edge is all small spikes.)
            const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (wide * 0.4))), on = (k) => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], lies = Math.atan2(b[1] - a[1], b[0] - a[0]);
            const holds = ([x, y]) => face(x, y) !== null && (!tight || [1, -1].every((e) => inside(x - Math.sin(lies) * wide * 0.58 * e, y + Math.cos(lies) * wide * 0.58 * e)));
            for (let k = 0, from = -1; k <= n + 1; k++) { const is = k <= n && holds(on(k)); if (is && from < 0) from = k; if (from >= 0 && (!is || k - from > 11)) { if (k - 1 > from) put(on(from), on(k - 1)); from = is ? k - 1 : -1; } }
        });
        // Round the inside of the edge, for a form in the round twice, and with a round brush, which has no corners to stick out.
        if (edge) for (const [r, deep] of tight ? [[wide * 0.9, 0.95], [Math.max(2, wide * 0.6), 0.52]] : [[Math.max(2, wide * 0.6), 0.5]]) {
            const run = inset(outline, r * deep);
            if (run.length > 5) for (const s of strokesOf(run, wide * length * 1.3)) {
                if (!s.slice(1).every((q, k) => within(outline, (q[0] + s[k][0]) / 2, (q[1] + s[k][1]) / 2))) continue;
                const [x, y] = s[s.length >> 1], n = face(x, y);
                if (n) p.brush(s, paintOf(toneAt(x, y, n, 0.5)), { follow: true, ...o, ...(tight && !['pastel', 'charcoal', 'pencil'].includes(o.medium ?? p.inHand.medium) ? { brush: 'round' } : {}), size: r, manner: 'draw evenly' });
            }
        }
        // And round what is seen through it, on the side where there is something.
        if (tight) for (const hole of holes) {
            const n = hole.length, turn = sizeOf(hole) > 0 ? 1 : -1, r = Math.max(2, wide * 0.6), off = (d) => hole.map(([x, y], i) => { const a = hole[(i + n - 2) % n], b = hole[(i + 2) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [x + (b[1] - a[1]) / l * turn * d, y - (b[0] - a[0]) / l * turn * d]; });
            if (n < 6 || off(-4).filter(([x, y]) => here?.(x, y) ?? true).length > n * 0.5) continue;
            for (const s of strokesOf(off(r * 0.5), wide * length * 1.3)) { const [x, y] = s[s.length >> 1], f = face(x, y); if (f && s.every((q) => inside(...q))) p.brush(s, paintOf(toneAt(x, y, f, 0.5)), { follow: true, ...o, size: r, manner: 'draw evenly' }); }
        }
        const past = wide * (tight ? 0.45 : 0.2);
        for (const [x, y, t, q] of lit) {
            const line = [[x, y]];
            if (!clear(x, y, way(x, y))) continue;
            for (const sign of [1, -1]) {
                let [u, v] = [x, y], prev = null;
                for (let k = 0; k < 2; k++) {
                    let a = way(u, v);
                    if (a === null) break;
                    if (sign < 0) a += Math.PI;
                    if (prev !== null && Math.cos(a - prev) < 0) a += Math.PI;
                    prev = a;
                    const nu = u + Math.cos(a) * step, nv = v + Math.sin(a) * step;
                    if (!within(outline, nu + Math.cos(a) * past, nv + Math.sin(a) * past) || !clear(nu, nv, a)) break;
                    [u, v] = [nu, nv];
                    if (sign > 0) line.push([u, v]); else line.unshift([u, v]);
                }
            }
            if (tight && line.length < 2) continue;
            p.brush(line, paintOf(t), { ...o, size: wide * (0.85 + 0.3 * q), manner: line.length > 1 ? o.manner ?? 'stroke' : 'dab' });
        }
    });
}

/**
 * Tone by lines, as a pencil or a pen makes it: `tone` 0 to 1, or a function of x, y. Darker places are
 * pressed harder, and gone over again the other way (`layers`).
 */
export function shade(p, outline, paint, { tone = 0.5, every = null, angle = 0.8, layers = 3, press = 1, seed = 1, name = 'shading', ...o } = {}) {
    const wide = sizeIn(p, o, 3), gap = every ?? Math.max(3, wide * 1.7), much = typeof tone === 'function' ? tone : () => tone, mix = paintFor(p, paint, o);
    return p.passage(name, () => {
        for (let l = 0; l < layers; l++) for (const [a, b] of hatch(outline, { every: gap, angle: angle + l * 0.62, loose: 0.3, seed: seed + l })) {
            // A line is lifted where there is no more to do on this going over.
            const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 14));
            let run = [];
            const put = () => { if (run.length > 1) p.brush(run, mix, { ...o, manner: 'draw evenly' }); run = []; };
            for (let k = 0; k <= n; k++) {
                const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n, t = Math.min(1, Math.max(0, much(x, y))) * layers - l;
                if (t > 0.06) run.push([x, y, Math.min(1.5, 0.35 + 1.1 * Math.min(1, t)) * press]); else put();
            }
            put();
        }
    });
}

/** Thin dry body paint dragged over what is there, so that it shows between. */
export function scumble(p, outline, paint, { size = null, angle = 0.3, seed = 1, name = 'scumble', ...o } = {}) {
    const wide = sizeIn(p, { size }, 40), mix = paintFor(p, paint, o);
    return p.passage(name, () => { for (const line of hatch(outline, { every: wide * 0.8, angle, loose: 0.7, inset: wide * 0.3, seed })) p.brush(line, mix, { brush: 'bristle', load: 0.45, tooth: 0.75, pick: 0.05, manner: 'drag lightly', press: 1.6, ...o, size: wide }); });
}

/**
 * A clear layer over what is there, once it is dry: colour changed and nothing hidden. It dries where it
 * is laid, with no rim. `around` are outlines it goes round and not over, as a shadow behind things does;
 * any masking there was is taken off with theirs.
 */
export function glaze(p, outline, paint, { much = 0.2, water = 0.3, around = [], ...o } = {}) {
    const mix = paintFor(p, paint, { medium: 'watercolour' }), on = o.layer ? { layer: o.layer } : {};
    return p.passage('glaze', () => {
        p.dry();
        for (const a of around) p.mask(a, on);
        p.area(outline, thinned(mix, much), { water, uneven: 0.25, ragged: 1, soft: 14, ...o });
        p.flow(30, { drying: 30 });
        p.dry();
        if (around.length) p.unmask(undefined, on);
    });
}

/**
 * A thin veil of body colour over what is there, which lightens as a glaze cannot: mist, or lamplight lying on the ground. `much` 0 to 1 is how
 * far it hides what is under it, and `tone` (x, y) 0 to 1 how much of it there is at a place. No brush is seen in it.
 */
export function veil(p, outline, color, { much = 0.4, tone = null, soft = 2, name = 'veil', ...o } = {}) {
    // (White thrown so thin covers by s / (1 + s), s some 4.3 for a unit of it; the colours with it are weaker in water than ground thick.)
    const hides = Math.min(0.9, much), k = hides / (1 - hides) / 4.3, paint = Object.fromEntries(Object.entries(p.mix(color).paint).map(([n, v]) => [n, +(v * k * (n === 'white' ? 1 : 3)).toFixed(4)]));
    return p.passage(name, () => {
        p.dry();
        p.area(outline, paint, { water: 0.3, uneven: 0.1, ragged: 0, soft, ...o, ...(tone ? { tone } : {}) });
        p.flow(30, { drying: 30 });
        p.dry();
    });
}

/**
 * Dabs over a shape: leaves, petals, stones, light on water. `every` px apart (uneven, as `loose` says, so
 * that they do not fall in rows); `lie` (x, y) the way they point, or a number; `where` (x, y) 0 to 1 how
 * many; `gather` 0 to 1 draws them into clumps; `long` in brush widths, 0 for a touch; `vary` how far their
 * sizes differ (0 none, 0.3 a little, 1 from a third to three times); `stray` how far from `lie` each may
 * point (radians: 0.55 for leaves, 0.06 for light on still water, which is level); `clear` (x, y) says
 * whether a place may be painted, and is asked all along each dab and at its sides.
 */
export function dabs(p, outline, paints, { size = null, every = null, long = 1, lie = 0.6, where = () => 1, gather = 0.5, loose = 1, vary = 0.3, stray = 0.55, clear = null, seed = 1, name = 'dabs', manner = 'dab', ...o } = {}) {
    const wide = sizeIn(p, { size }, 12), gap = every ?? wide * 1.4, list = (Array.isArray(paints) && typeof paints[0] !== 'number' ? paints : [paints]).map((c) => paintFor(p, c, o)), [x0, y0, w, h] = boxOf(outline);
    return p.passage(name, () => {
        let k = 0;
        for (let v = 0; v < h; v += gap) for (let u = 0; u < w; u += gap) {
            k++;
            const x = x0 + u + chance(seed, k, 1) * gap * loose, y = y0 + v + chance(seed, k, 2) * gap * loose, heap = Math.min(1, Math.max(0, 0.5 + 0.55 * waver(x / (gap * 4.3), seed + 3 + Math.floor(y / (gap * 4.7))) + 0.55 * waver((x + y) / (gap * 6.1), seed + 5))), clump = heap * heap * (3 - 2 * heap);
            if (chance(seed, k, 3) > where(x, y) * (1 - gather + 2 * gather * clump) || !within(outline, x, y)) continue;
            const bend = Math.min(0.15, stray * 0.3), of = wide * Math.exp((chance(seed, k, 7) - 0.5) * 2.2 * vary), a = (typeof lie === 'function' ? lie(x, y) : lie) + (chance(seed, k, 4) - 0.5) * 2 * stray, r = of * long * (0.6 + 0.8 * chance(seed, k, 5)) / 2, c = Math.cos(a) * r, s = Math.sin(a) * r;
            if (clear && ![-1, -0.5, 0, 0.5, 1].every((t) => [-0.5, 0.5].every((e) => clear(x + c * t * (1 + of * 0.5 / Math.max(r, 1)) - Math.sin(a) * of * e, y + s * t * (1 + of * 0.5 / Math.max(r, 1)) + Math.cos(a) * of * e)))) continue;
            p.brush(long ? [[x - c, y - s], [x + c * 0.2 - s * bend, y + s * 0.2 + c * bend], [x + c, y + s]] : [[x, y]], list[Math.floor(chance(seed, k, 6) * list.length)], { ...o, size: of, manner });
        }
    });
}

/**
 * Where texture is and where it is not: (x, y) => 0 to 1, in patches about `size` px across with nothing
 * between them. `much` is the share of the page that has any. For bricks, stones, grass, windows: what
 * is drawn all over evenly is wallpaper, and the eye fills in what a few groups only begin.
 */
export function grouped({ size = 140, much = 0.4, seed = 1 } = {}) {
    const at = (x, y) => { const i = Math.floor(x), j = Math.floor(y), e = (t) => t * t * (3 - 2 * t), f = e(x - i), g = e(y - j), v = (a, b) => chance(a, b, seed, 77); return (v(i, j) * (1 - f) + v(i + 1, j) * f) * (1 - g) + (v(i, j + 1) * (1 - f) + v(i + 1, j + 1) * f) * g; };
    // (Smooth noise of this kind lies about a half with a spread of some 0.2: that is how a share becomes a level.)
    const level = 0.5 + 0.55 * (0.5 - much);
    return (x, y) => Math.min(1, Math.max(0, (0.72 * at(x / size, y / size) + 0.28 * at(x / size * 2.6 + 9, y / size * 2.6) - level) / 0.12 + 0.5));
}

/**
 * The few strongest lights on a form: `n` strokes where it turns most toward the light, gathered in one or
 * two places, each bent along the form and no two of a length. `facing` as model() has it.
 */
export function glints(p, outline, paints, { light = [-0.55, -0.6, 0.6], n = 7, size = null, length = 3.5, least = 0.8, facing = null, seed = 1, name = 'glints', ...o } = {}) {
    const wide = sizeIn(p, { size }, 12), face = facing ?? rounded(outline), L = Math.hypot(...light), list = (Array.isArray(paints) && typeof paints[0] !== 'number' ? paints : [paints]).map((c) => paintFor(p, c, o)), [x0, y0, w, h] = boxOf(outline), spots = [];
    const lit = (x, y) => { const f = within(outline, x, y) ? face(x, y) : null; return f ? (f[0] * light[0] + f[1] * light[1] + f[2] * light[2]) / L : -1; };
    for (let i = 0; i < 700; i++) { const x = x0 + w * chance(seed, i, 1), y = y0 + h * chance(seed, i, 2), d = lit(x, y); if (d > least) spots.push([x, y, d]); }
    if (!spots.length) return null;
    // Two places to gather about, the first stronger; what is far from both is left out.
    spots.sort((a, b) => b[2] - a[2]);
    const across = Math.sqrt(w * h), first = spots[Math.floor(chance(seed, 5) * spots.length * 0.3)], second = spots.find((s) => Math.hypot(s[0] - first[0], s[1] - first[1]) > across * 0.3) ?? first;
    const near = spots.filter((s) => Math.min(Math.hypot(s[0] - first[0], s[1] - first[1]), Math.hypot(s[0] - second[0], s[1] - second[1]) * 1.6) < across * 0.24), done = [];
    return p.passage(name, () => {
        for (const [x, y] of near) {
            if (done.length >= n) break;
            if (done.some((q) => Math.hypot(q[0] - x, q[1] - y) < wide * 0.9)) continue;
            const k = done.length, long = wide * length * (0.35 + 1.3 * chance(seed, k, 6) ** 1.5) / 2, line = [[x, y]];
            for (const sign of [1, -1]) {
                let [u, v] = [x, y];
                for (let e = 0; e < 3; e++) { const f = face(u, v); if (!f) break; const a = Math.atan2(f[1], f[0]) + Math.PI / 2, m = Math.hypot(f[0], f[1]) < 0.12 ? -0.4 : a; u += Math.cos(m) * long / 3 * sign; v += Math.sin(m) * long / 3 * sign; if (lit(u, v) < least - 0.15) break; if (sign > 0) line.push([u, v]); else line.unshift([u, v]); }
            }
            done.push([x, y]);
            p.brush(line, list[k % list.length], { manner: line.length > 1 ? 'press and lift' : 'dab', ...o, size: wide * (0.45 + 0.75 * chance(seed, k, 7)) });
        }
    });
}

/** The line round a shape or along one, in as many strokes as a hand takes; `closed` for an outline. */
export function contour(p, line, paint, { closed = true, ...o } = {}) {
    const mix = paintFor(p, paint, o), wide = sizeIn(p, o, 3);
    return p.passage('line', () => { for (const s of closed ? strokesOf(line, Math.max(120, wide * 40)) : [line]) p.brush(s, mix, { manner: 'stroke', ...o }); });
}

/**
 * An edge lost: a clean soft brush taken to and fro over it while the paint can still be moved (for a
 * wash, a damp one that lifts and spreads it). `much` how far to each side, px.
 */
export function lose(p, line, { much = 14, wet = false, ...o } = {}) {
    return p.passage('edge lost', () => {
        if (wet) { p.lift(line.map(([x, y]) => [x, y, much * 0.6]), 0.4, { area: false, soft: much }); p.stroke(line.map(([x, y]) => [x, y, much]), {}, { water: 0.35, soft: much }); p.flow(40); return; }
        const zig = [];
        for (let i = 0; i + 1 < line.length; i++) {
            const [ax, ay] = line[i], [bx, by] = line[i + 1], l = Math.hypot(bx - ax, by - ay) || 1, n = Math.max(1, Math.round(l / (much * 0.8))), nx = -(by - ay) / l, ny = (bx - ax) / l;
            for (let k = 0; k <= n; k++) { const s = (k + i) % 2 ? 1 : -1; zig.push([ax + (bx - ax) * k / n + nx * much * 0.5 * s, ay + (by - ay) * k / n + ny * much * 0.5 * s]); }
        }
        if (zig.length > 1) p.brush(zig, {}, { medium: 'blend', size: much * 1.6, manner: 'drag lightly', press: 2, ...o });
        p.brush(line, {}, { medium: 'blend', size: much * 1.6, manner: 'drag lightly', press: 2, ...o });
    });
}

/** An edge found: a firm stroke of paint just on one side of it (`side` 1 is to the right of the way it goes). */
export function find(p, line, paint, { side = 1, size = 7, ...o } = {}) {
    const mix = paintFor(p, paint, o), n = line.length;
    const run = line.map(([x, y], i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [x - (b[1] - a[1]) / l * side * size * 0.5, y + (b[0] - a[0]) / l * side * size * 0.5]; });
    return p.passage('edge found', () => p.brush(run, mix, { brush: 'flat', follow: true, manner: 'draw evenly', ...o, size }));
}

/**
 * Light caught along the edge of a thing by what is behind it or beside it: strokes just inside the
 * outline where it faces `light` ([right, down]) by more than `least`, heavier the more it does.
 * `where` (x, y) says whether a place has any.
 */
export function rim(p, outline, paint, { light = [0.8, -0.5], least = 0.45, size = 8, where = () => true, seed = 1, name = 'rim light', ...o } = {}) {
    const mix = paintFor(p, paint, o), n = outline.length, way = sizeOf(outline) > 0 ? 1 : -1, L = Math.hypot(...light);
    const lit = outline.map(([x, y], i) => {
        const a = outline[(i + n - 1) % n], b = outline[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l * way, ny = -(b[0] - a[0]) / l * way, d = (nx * light[0] + ny * light[1]) / L;
        return d > least && where(x, y) ? [x - nx * size * 0.5, y - ny * size * 0.5, 0.6 + 0.6 * (d - least) / (1 - least)] : null;
    });
    const first = Math.max(0, lit.indexOf(null));
    return p.passage(name, () => {
        let run = [], long = 0, most = size * (6 + 12 * chance(seed, 0));
        // (What is no longer than it is broad is a bead, not an edge.)
        const put = () => { if (run.length > 1 && long > size * 2.5) p.brush(run, mix, { brush: 'round', manner: 'press and lift', ...o, size }); run = []; long = 0; };
        for (let k = 0; k <= n; k++) {
            const q = lit[(first + k) % n];
            if (!q) { put(); continue; }
            if (run.length) long += Math.hypot(q[0] - run[run.length - 1][0], q[1] - run[run.length - 1][1]);
            run.push(q);
            if (long > most) { put(); most = size * (6 + 12 * chance(seed, k)); }
        }
        put();
    });
}

/** Tape laid along straight pieces between points: what is under it stays as it is until `untape`. */
export function tape(p, points, { width = 16 } = {}) {
    p.mask(points.map(([x, y]) => [x, y, width / 2]), { area: false, ragged: 0, soft: 1 });
    return () => untape(p, points, { width });
}
export const untape = (p, points, { width = 16 } = {}) => p.unmask(points.map(([x, y]) => [x, y, width / 2 + 3]), { area: false, ragged: 0, soft: 1 });

/** A bloom: clean water let into a wash that has begun to dry pushes its colour out to a crinkled rim. */
export function backrun(p, [x, y], r, { after = 150, seed = 3 } = {}) {
    return p.passage('backrun', () => { p.flow(after); p.area(disc(x, y, r, { wobble: 0.4, seed }), {}, { water: 1.3, ragged: 4, soft: 3 }); p.flow(160); });
}

/** Drops flicked off a loaded brush, thickest at `at`. */
export function spatter(p, at, paint, { spread = 120, drops = 30, size = 4, seed = 1, ...o } = {}) {
    const mix = paintFor(p, paint, o);
    return p.passage('spatter', () => {
        for (let i = 0; i < drops; i++) {
            const a = chance(seed, i, 1) * Math.PI * 2, r = spread * chance(seed, i, 2) ** 1.6;
            p.brush([[at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r]], mix, { brush: 'round', manner: 'dab', ...o, size: size * (0.4 + 1.4 * chance(seed, i, 3) ** 2) });
        }
    });
}
