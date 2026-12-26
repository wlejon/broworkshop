// paper.js — a sheet of watercolour paper, and washes that behave as washes do:
// they pool, dry with a dark rim, run into one another while wet, leave their
// grit in the paper's grain, and lie over what is dry as clear glazes.
//
//   import { createPaper, path } from '/lib/paint/paper.js';
//   const page = await createPaper({ width: 1600, height: 1200 });
//   page.load('ultramarine', 'burntSienna', 'gamboge');      // up to eight, for the washes until the next load
//   page.area(path([[100, 700], [800, 620], [1500, 700], [1500, 1100], [100, 1100]]), { ultramarine: 0.5 }, { water: 0.8 });
//   page.flow(60);                                           // while it is wet
//   page.stroke([[300, 800, 14], [700, 860, 4]], { burntSienna: 1 });
//   page.dry();                                              // all the way; what comes next is a glaze over it
//   page.show(canvas);                                       // a canvas of the page's size
//   const image = page.image();                              // ImageData
//
// Paint is { pigment: how much } (0.1 a tint, 0.5 a wash, 1.5 nearly straight from
// the tube; pigments.js lists them); {} is clean water. Lengths are the page's px.
// Time is steps: about sixty to the moment a colour touched into a wash has
// opened, some hundreds to dry.
//
// The same page takes a brush of hairs with any medium on it (brush.js):
//   page.draw([[300, 700, 0.3], [600, 640, 0.9], [900, 700, 0.2]], { ochre: 0.6, white: 0.7 }, { medium: 'oil', brush: 'flat', size: 40 });
// Water dries before body paint goes over it, and body paint sets before a wash does.
import { eyeTable, paperBands, pigmentTable } from '/lib/paint/pigments.js';
import { createBody } from '/lib/paint/body.js';
import { outfit } from '/lib/paint/brush.js';
import { linear } from '/lib/paint/palette.js';

const MAX_POINTS = 1024, LAY_BYTES = 10 * 16;

/**
 * A smooth outline through points [x, y] (a third number is a stroke's radius
 * there, a fourth how laden the brush is), `closed` for an area.
 */
export function path(points, { closed = true, step = 9 } = {}) {
    const n = points.length, out = [], at = (i) => points[closed ? (i + n) % n : Math.min(Math.max(i, 0), n - 1)];
    const width = Math.max(...points.map((p) => p.length));
    for (let i = 0; i < (closed ? n : n - 1); i++) {
        const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        const pieces = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
        for (let k = 0; k < pieces; k++) {
            const t = k / pieces, p = [];
            for (let e = 0; e < width; e++) {
                const [pa, pb, pc, pd] = [a, b, c, d].map((q) => q[e] ?? 1);
                p.push(0.5 * (2 * pb + (pc - pa) * t + (2 * pa - 5 * pb + 4 * pc - pd) * t * t + (3 * pb - pa - 3 * pc + pd) * t * t * t));
            }
            out.push(p);
        }
    }
    if (!closed) out.push([...points[n - 1]]);
    return out;
}

/** Points at even steps along the straight pieces between points, whatever numbers each has. */
export function evenly(points, step) {
    const out = [];
    for (let i = 0; i + 1 < points.length; i++) {
        const p = points[i], q = points[i + 1], n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
        for (let k = 0; k < n; k++) out.push(p.map((v, e) => v + ((q[e] ?? v) - v) * k / n));
    }
    out.push([...points[points.length - 1]]);
    return out;
}

const compiled = {};
function kernels(file) {
    compiled[file] ??= (async () => bro.kernel.compileAsync(await (await fetch(`/lib/paint/${file}`)).text(), { file }))();
    return compiled[file];
}

/**
 * A blank sheet. `grain` is the size of its bumps (px) and `tooth` how high they
 * stand (hot pressed 0.4, cold pressed 1, rough 1.6); `warmth` how far from white.
 * `scale` 0.4 paints the same page small, a quicker draft: marks
 * are laid in the page's px either way, only the picture has fewer.
 * `surface` is 'paper', 'canvas' (woven), 'board' (nearly smooth) or 'rice' (paper without size, which drinks a wash:
 * its edges feather and stand, nothing pools, and strokes laid over each other all stay to be seen) or 'drawing' (cartridge
 * paper, whose tooth is as fine as a pencil's line), or for pastel and charcoal 'laid' (the ribs of the wires show) or 'velvet' (fine,
 * even and deep). `color` '#rrggbb' is a sheet dyed that colour, to work up from and down from; `impasto` how strongly
 * thick paint is lit. `corner` is where on a larger page this one begins, in its px:
 * createPaper({ width: 200, height: 150, corner: [600, 300], scale: 3 }) is that part, three times as large.
 */
export async function createPaper({ width, height, grain = null, tooth = null, warmth = 0.5, relief = null, impasto = 0.28, seed = 1, scale = 1, surface = 'paper', color = null, corner = [0, 0] }) {
    if (!bro.kernel.gpu) throw new Error('paper.js paints on the GPU, and this page has none');
    if (!['paper', 'canvas', 'board', 'rice', 'drawing', 'laid', 'velvet'].includes(surface)) throw new TypeError(`no surface '${surface}': paper, canvas, board, rice, drawing, laid or velvet`);
    const drinks = surface === 'rice', fine = ['drawing', 'laid', 'velvet'].includes(surface);
    grain ??= surface === 'canvas' ? 4.5 : drinks ? 5 : surface === 'drawing' ? 1.9 : surface === 'laid' ? 2.6 : surface === 'velvet' ? 2.2 : 5.5;
    tooth ??= surface === 'board' ? 0.25 : surface === 'canvas' ? 0.7 : 1;
    relief ??= drinks || fine ? 0.045 : 0.16;
    const k = {};
    for (const m of await Promise.all(['water.bk', 'soak.bk', 'lay.bk', 'bristle.bk', 'powder.bk'].map(kernels))) for (const n of m.kernels) k[n.slice(2)] = m.kernel(n);
    [width, height] = [width, height].map((n) => Math.round(n * scale));
    grain = Math.max(grain * scale, fine ? 1.4 : 3);
    const cells = width * height, size = [width, height];
    const thin = () => bro.kernel.createBuffer(cells * 4), wide = () => bro.kernel.createBuffer(cells * 16);
    const paper = wide(), da = wide(), db = wide(), under = bro.kernel.createBuffer(cells * 48), pixels = thin();
    let water = [thin(), thin()], a = [wide(), wide()], b = [wide(), wide()], inside = [thin(), thin()];
    const lays = bro.kernel.createBuffer(LAY_BYTES), flats = bro.kernel.createBuffer(LAY_BYTES), points = bro.kernel.createBuffer(MAX_POINTS * 16);
    let tones = bro.kernel.createBuffer(4), roomy = 1;
    const light = bro.kernel.createBuffer(8 * 12 * 8), eye = bro.kernel.createBuffer(eyeTable());
    const white = bro.kernel.createBuffer(paperBands(warmth, color && linear(color))), left = bro.kernel.createBuffer(4), sum = new Int32Array(1);
    let names = [], ways = pigmentTable([]).ways, wet = null, count = 0, masked = false;
    const body = createBody(k, { size, scale, corner, paper, under, wash: () => ({ water: water[0], a: a[0], b: b[0], da, db }) });

    const felt = () => { k.paper.dispatch(size, paper, width, seed * scale, grain, tooth, corner.map((v) => v * scale), { canvas: 1, rice: 2, laid: 3, velvet: 4 }[surface] ?? 0); masked = false; };
    felt();
    k.blank.dispatch(size, under, white, width);
    /** The colours on the palette, in the kernels' hands. */
    /** The box of the picture that looks otherwise than when `pixels` was last made, or null. Only that is looked at again. */
    let changed = [0, 0, width, height];
    const mark = (x0 = 0, y0 = 0, x1 = width, y1 = height) => {
        // (A px and its neighbours: light rakes across the grain and the ridges.)
        const [a, b, c, d] = changed ?? [width, height, 0, 0];
        changed = [Math.max(0, Math.min(a, Math.floor(x0) - 1)), Math.max(0, Math.min(b, Math.floor(y0) - 1)), Math.min(width, Math.max(c, Math.ceil(x1) + 1)), Math.min(height, Math.max(d, Math.ceil(y1) + 1))];
    };
    const mixing = (list) => { mark(); const table = pigmentTable(list); names = [...list]; ways = table.ways; light.write(table.light); body.light.write(table.body); };

    /** The box of the page that is wet, grown by what is laid and by the water's reach. */
    const grow = (x0, y0, x1, y1) => {
        const box = [Math.max(0, Math.floor(x0)), Math.max(0, Math.floor(y0)), Math.min(width, Math.ceil(x1)), Math.min(height, Math.ceil(y1))];
        wet = wet ? [Math.min(wet[0], box[0]), Math.min(wet[1], box[1]), Math.max(wet[2], box[2]), Math.max(wet[3], box[3])] : box;
        mark(...box);
        return box;
    };
    const amounts = (paint) => {
        const out = new Array(8).fill(0);
        for (const [name, much] of Object.entries(paint)) {
            const i = names.indexOf(name);
            if (i < 0) throw new Error(`'${name}' is not on the palette (${names.join(', ') || 'nothing is'}): load() it`);
            out[i] = much;
        }
        return out;
    };

    /** A tone handed to the kernels: its rows, where it begins in the picture's px, its cells to a px, how many across. */
    const toneRow = (tone, box) => {
        const { at: [u, v], step, wide, values } = typeof tone === 'function' ? sampled(tone, box) : tone, tall = values.length / wide;
        if (!Number.isInteger(tall) || !(step > 0)) throw new TypeError(`a tone is a function of x, y or { at: [x, y], step, wide, values }; ${values.length} values are not rows of ${wide}, or step is ${step}`);
        if (values.length > roomy) { tones.destroy(); tones = bro.kernel.createBuffer((roomy = values.length) * 4); }
        tones.write(values instanceof Float32Array ? values : Float32Array.from(values));
        return [tall, (u - corner[0]) * scale, (v - corner[1]) * scale, 1 / (step * scale), wide];
    };

    function lay(outline, area, paint, o, mode) {
        if (outline.length > MAX_POINTS) throw new RangeError(`a mark of ${outline.length} points; ${MAX_POINTS} are the most`);
        const { water: depth = 0.7, to = null, toWater = depth, from = [0, 0], till = from, dry = 0, ragged = area ? 2 : 1, soft = 2, uneven = 0.45, tone = null } = o;
        if (mode < 2) body.set();
        if (mode === 2) masked = true;
        const [cx, cy] = corner;
        outline = outline.map(([x, y, r = 6, load = 1]) => [(x - cx) * scale, (y - cy) * scale, r * scale, load]);
        const first = amounts(paint), last = to ? amounts(to) : first;
        const row = new Float32Array(LAY_BYTES / 4);
        row.set([...[...from, ...till].map((v, i) => (v - corner[i % 2]) * scale), ...first, ...last, depth, toWater, dry, ragged * scale,
            outline.length, area ? 1 : 0, Math.max(soft * scale, 1), o.seed ?? ++count, mode, uneven, 0, 0, 0, 0, 0, 0, cx, cy, 1 / scale, 0]);
        const at = new Float32Array(outline.length * 4);
        let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
        outline.forEach(([x, y, r, load], i) => {
            at.set([x, y, r, load], i * 4);
            const m = (area ? 0 : r) + (ragged * 1.6 + soft) * scale + 2;
            x0 = Math.min(x0, x - m); y0 = Math.min(y0, y - m); x1 = Math.max(x1, x + m); y1 = Math.max(y1, y + m);
        });
        if (x1 <= 0 || y1 <= 0 || x0 >= width || y0 >= height) return;
        const box = grow(x0, y0, x1, y1);
        if (tone) { const [tall, ...at] = toneRow(tone, box); row.set([tall, 0, ...at], 30); }
        lays.write(row);
        points.write(at);
        k.lay.dispatch([box[2] - box[0], box[3] - box[1]], lays, points, tones, paper, water[0], a[0], b[0], box.slice(0, 2), size);
    }

    /** A tone given as a function, looked up over a box of the picture: every px of a small one, every third of a page. */
    const sampled = (tone, [x0, y0, x1, y1]) => {
        const cell = Math.min(3, Math.max(1, Math.sqrt((x1 - x0) * (y1 - y0) / 4e5))), step = cell / scale, wide = Math.ceil((x1 - x0) / cell) + 1, tall = Math.ceil((y1 - y0) / cell) + 1, values = new Float32Array(wide * tall), at = [x0 / scale + corner[0], y0 / scale + corner[1]];
        for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) values[j * wide + i] = tone(at[0] + (i + 0.5) * step, at[1] + (j + 0.5) * step);
        return { at, step, wide, values };
    };

    /** Whether any of the page is still wet. */
    const isWet = () => {
        left.write(new Int32Array(1));
        k.left.dispatch([wet[2] - wet[0], wet[3] - wet[1]], water[0], left, wet.slice(0, 2), size);
        left.read(sum);
        return sum[0] > 0;
    };

    /** The other half of each pair, which the next step writes only where it is wet, emptied of what it held. */
    const still = () => { for (const s of [water[1], inside[1]]) k.clear1.dispatch(size, s, width); for (const s of [a[1], b[1]]) k.clear.dispatch(size, s, width); };
    const dryWater = () => {
        if (!wet) return;
        // The longest a puddle takes; a stroke is dry long before.
        for (let n = 0; n < 800 && isWet(); n += 80) page.flow(80, { drying: n < 560 ? 1 : 8 });
        k.bake.dispatch(size, da, db, under, light, width);
        // (Nothing of where this water was is left for the next: a wash dries as if it were the first there.)
        k.clear1.dispatch(size, inside[0], width); still();
        wet = null;
    };

    const page = {
        /** The picture's own px: the page's, times `scale`. */
        width, height, scale, corner,
        /** What is on the palette now. */
        get names() { return [...names]; },
        /** The pigments of the marks to come. What is on the page and wet dries first. */
        load(...list) {
            pigmentTable(list);         // (says what is wrong with the list before anything is done)
            page.dry();
            mixing(list);
        },
        /** More pigments beside those on the palette; nothing need dry for it. */
        add(...list) {
            const more = list.filter((n) => !names.includes(n));
            if (more.length) mixing([...names, ...more]);
        },
        /** A new sheet: everything on this one is gone, the palette too. */
        blank() {
            k.blank.dispatch(size, under, white, width);
            if (masked) felt();
            if (wet) { [water[0], inside[0], a[0], b[0], da, db].forEach((dst, i) => (i < 2 ? k.clear1 : k.clear).dispatch(size, dst, width)); still(); }
            body.blank();
            wet = null; count = 0;
            mixing([]);
        },
        /**
         * A wash over an outline. `water` is how deep (0.2 damp, 0.7 a wash, 1.5 a puddle);
         * graded `to` another paint (and `toWater`) from the point `from` to the point `till`;
         * `dry` 0 to 1 a dry brush, `ragged` how uneven its edge (px), `soft` how blurred
         * (px), `uneven` how much the water and the paint vary across it (0 to 1).
         * `wetOnly`: only where the page is wet already.
         * `tone` says how much of it there is at each place, 0 to 1: a function of x, y for what
         * changes over a hand's width (a side in shadow), or for finer things a grid
         * { at: [x, y], step, wide, values }, rows of `step` px cells beginning at `at`. A mask takes one too.
         */
        area(outline, paint, o = {}) { lay(outline, true, paint, o, o.wetOnly ? 1 : 0); },
        /**
         * A shape of gouache laid whole, once, in one mixture: it hides what is under it and takes up none of it. `soft` is how blurred its edge is
         * (px) and `ragged` how far that wanders; `angle` the way it was brushed and `streak` how much that is seen; `dry` 0 to 1 a brush that is
         * running out; `thick` how much paint. `tone` as for a wash, how much there is at each place; with `crisp` it is a shape instead: paint where it
         * is above a half, with an edge there.
         */
        flat(outline, paint, { soft = 1.2, ragged = 1, angle = 0.1, streak = 0.18, dry = 0, thick = 1.5, gloss = 0.04, tone = null, crisp = false, seed = ++count } = {}) {
            if (outline.length > MAX_POINTS) throw new RangeError(`a shape of ${outline.length} points; ${MAX_POINTS} are the most`);
            dryWater();
            const line = outline.map(([x, y]) => [(x - corner[0]) * scale, (y - corner[1]) * scale]), xs = line.map((p) => p[0]), ys = line.map((p) => p[1]), m = (ragged * 1.5 + soft) * scale + 2;
            const box = [Math.max(0, Math.floor(Math.min(...xs) - m)), Math.max(0, Math.floor(Math.min(...ys) - m)), Math.min(width, Math.ceil(Math.max(...xs) + m)), Math.min(height, Math.ceil(Math.max(...ys) + m))];
            if (line.length < 3 || box[2] <= box[0] || box[3] <= box[1]) return;
            const row = new Float32Array(LAY_BYTES / 4), at = new Float32Array(line.length * 4);
            row.set([...amounts(paint).map((v) => v * thick), line.length, Math.max(soft * scale, 1), ragged * scale, seed, Math.cos(angle), Math.sin(angle), streak, dry, 0.2, 0, gloss, 0, 0, 0, 0, 0, ...corner, 1 / scale, crisp ? 1 : 0]);
            if (tone) row.set(toneRow(tone, box), 19);
            line.forEach((p, i) => at.set(p, i * 4));
            flats.write(row); points.write(at);
            mark(...box);
            body.flat(flats, points, tones, box);
        },
        /** A stroke through [x, y, radius, load]; the brush skips on the grain as its load runs out. */
        stroke(line, paint, o = {}) { lay(line, false, paint, { water: 0.5, ...o }, o.wetOnly ? 1 : 0); },
        /** Water and wet paint taken up again with a clean damp brush, `much` of it. */
        lift(outline, much = 0.8, o = {}) { lay(outline, o.area ?? true, {}, { ...o, water: much }, 3); },
        /** Masking fluid: paper that takes no paint until `unmask`. */
        mask(outline, o = {}) { lay(outline, o.area ?? true, {}, { ragged: 0.6, soft: 1.5, ...o }, 2); },
        /** The mask off again: all of it, or from an outline (`area: false`, along a stroke). */
        unmask(outline = [[-9, -9], [1e5, -9], [1e5, 1e5], [-9, 1e5]], o = {}) { lay(outline, o.area ?? true, {}, { ragged: 0, soft: 1.5, ...o }, 4); },
        /** So many steps of the water. `drying` is how fast it goes, 1 a still room. */
        flow(steps = 60, { drying = 1 } = {}) {
            if (!wet) return;
            mark(...wet);
            const cut = (v) => [v.slice(0, 4), v.slice(4)];
            const roll = cut(ways.roll), fixed = [...cut(ways.weight), ...cut(ways.stain), ...cut(ways.grain)];
            if (drinks) {
                const far = [[1, 0], [4, 3], [1, -1], [6, -4], [0, 1], [2, 3]].map((p) => { const [x, y] = p.map((n) => Math.round(n * scale)); return x || y ? [x, y] : [1, 0]; }), much = far.reduce((s, [x, y]) => s + Math.max(Math.abs(x), Math.abs(y)), 0) * 2;
                for (let left = steps; left > 0; left -= 12) {
                    grow(wet[0] - much, wet[1] - much, wet[2] + much, wet[3] + much);
                    const box = wet.slice(0, 2), over = [wet[2] - wet[0], wet[3] - wet[1]];
                    bro.kernel.batch(() => {
                        for (let n = 0; n < Math.min(12, left); n++) {
                            k.soak.dispatch(over, paper, water[0], a[0], b[0], da, db, water[1], a[1], b[1], far[n % far.length], box, size);
                            water.reverse(); a.reverse(); b.reverse();
                            k.drink.dispatch(over, paper, water[0], a[0], b[0], da, db, ...cut(ways.weight), 0.0011 * drying, box, size);
                        }
                    });
                }
                return;
            }
            for (let left = steps; left > 0; left -= 16) {
                grow(wet[0] - 16, wet[1] - 16, wet[2] + 16, wet[3] + 16);
                const box = wet.slice(0, 2), over = [wet[2] - wet[0], wet[3] - wet[1]];
                bro.kernel.batch(() => {
                    for (let n = Math.min(16, left); n > 0; n--) {
                        k.flow.dispatch(over, paper, water[0], a[0], b[0], water[1], a[1], b[1], ...roll, box, size);
                        water.reverse(); a.reverse(); b.reverse();
                        k.inside.dispatch(over, water[0], inside[0], da, db, inside[1], box, size);
                        inside.reverse();
                        k.settle.dispatch(over, paper, inside[0], water[0], a[0], b[0], da, db, ...fixed, 0.0011 * drying, box, size);
                    }
                });
            }
        },
        /** Until nothing is wet, water or oil. What is painted next lies over it and does not stir it. */
        dry() { dryWater(); if (body.open) mark(); body.set(); },
        /** Body paint left to stand: `much` (0 to 1) of its ease of being moved goes. */
        tack(much = 0.5) { mark(); body.tack(much); },
        /** Fixative blown over pastel or charcoal: no finger moves it any more, and there is tooth again for the next stick, `left` (0 to 1) of what was filled staying so. */
        fix(left = 0.35) { dryWater(); mark(); body.fix(left); },
        /**
         * A stroke of a brush of hairs through [x, y, pressure 0 to 1, speed (1 an easy pace), tilt x, tilt y
         * (degrees)], as much as is given; one point is a touch. `o`: medium, brush, size and any of
         * brush.js's numbers; `load` how full it is (1); `two` a second paint on its other side; `turn` a flat
         * brush held at an angle (radians) rather than square to the way it goes; `straight` goes from point
         * to point with corners; `again` with what the last stroke left on it. Gives the box it changed,
         * [x, y, width, height] in the page's px, or null.
         */
        draw(line, paint, o = {}) {
            const fit = outfit(o), step = Math.min(9, Math.max(2.5, fit.size * 0.17)), whole = line.map(([x, y, press = 0.6, speed = 1, tx = 0, ty = 0]) => [x, y, press, speed, tx, ty]);
            const hand = page.begin(paint, o);
            const run = whole.length < 2 ? whole : o.straight ? evenly(whole, step) : path(whole, { closed: false, step });
            const boxes = [hand.to(run), hand.end()].filter(Boolean);
            if (!boxes.length) return null;
            const x0 = Math.min(...boxes.map((q) => q[0])), y0 = Math.min(...boxes.map((q) => q[1]));
            return [x0, y0, Math.max(...boxes.map((q) => q[0] + q[2])) - x0, Math.max(...boxes.map((q) => q[1] + q[3])) - y0];
        },
        /** The same as it is made: `to(points)` goes on, `end()` lifts the brush. Both give the box changed. */
        begin(paint, o = {}) {
            const wash = outfit(o).m.wet, one = amounts(paint), two = o.two ? amounts(o.two) : null;
            if (!wash) dryWater(); else if (body.open) { mark(); body.set(); }
            const hand = body.begin(one, two, o, o.seed ?? ++count);
            const told = (box) => {
                if (!box) return null;
                if (wash) grow(...box); else mark(...box);
                return [box[0] / scale + corner[0], box[1] / scale + corner[1], (box[2] - box[0]) / scale, (box[3] - box[1]) / scale];
            };
            return { to: (points) => told(hand.to(points)), end: () => told(hand.end()) };
        },
        /** The page as it is, to come back to: { restore(), destroy() }. It holds about 100 bytes for each px, on the GPU. */
        keep() {
            const held = [], hold = (src, one = false) => {
                const copy = one ? thin() : wide();
                (one ? k.copy1 : k.copy4).dispatch(size, src, copy, width);
                held.push(copy);
                return (dst) => (one ? k.copy1 : k.copy4).dispatch(size, copy, dst, width);
            };
            const was = { names: [...names], wet: wet && [...wet], count, masked }, base = bro.kernel.createBuffer(cells * 48), thick = body.keep();
            k.copy4.dispatch([width * 3, height], under, base, width * 3);
            const sheet = masked ? hold(paper) : null;
            const washes = wet ? [hold(water[0], true), hold(inside[0], true), hold(a[0]), hold(b[0]), hold(da), hold(db)] : null;
            return {
                restore() {
                    k.copy4.dispatch([width * 3, height], base, under, width * 3);
                    if (sheet) sheet(paper); else if (masked) felt();
                    const into = [water[0], inside[0], a[0], b[0], da, db];
                    if (washes) washes.forEach((back, i) => back(into[i]));
                    else if (wet) into.forEach((dst, i) => (i < 2 ? k.clear1 : k.clear).dispatch(size, dst, width));
                    if (wet || washes) still();
                    thick.restore();
                    mixing(was.names);
                    ({ count, masked } = was);
                    wet = was.wet && [...was.wet];
                },
                destroy() { for (const x of [...held, base]) x.destroy(); thick.destroy(); },
            };
        },
        /** The page's colours as they are now, a KernelBuffer of rgba8. */
        pixels() {
            if (changed) {
                const [x0, y0, x1, y1] = changed;
                k.see.dispatch([x1 - x0, y1 - y0], paper, water[0], a[0], b[0], da, db, under, light, body.oa, body.ob, body.film, body.light, eye, pixels, [x0, y0], size, relief, impasto);
                changed = null;
            }
            return pixels;
        },
        show(canvas) { canvas.getContext('kernel').present(page.pixels()); },
        image() {
            const data = new Uint8ClampedArray(cells * 4);
            page.pixels().read(new Uint32Array(data.buffer));
            return new ImageData(data, width, height);
        },
        destroy() { body.destroy(); for (const x of [paper, da, db, under, pixels, lays, flats, points, tones, light, eye, white, left, ...water, ...a, ...b, ...inside]) x.destroy(); },
    };
    return page;
}
