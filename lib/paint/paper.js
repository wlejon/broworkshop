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
import { eyeTable, paperBands, pigmentTable } from '/lib/paint/pigments.js';

const MAX_POINTS = 1024, LAY_BYTES = 9 * 16;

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
 */
export async function createPaper({ width, height, grain = 5.5, tooth = 1, warmth = 0.5, relief = 0.16, seed = 1, scale = 1 }) {
    if (!bro.kernel.gpu) throw new Error('paper.js paints on the GPU, and this page has none');
    const [flowing, laying] = await Promise.all([kernels('water.bk'), kernels('lay.bk')]);
    const k = {};
    for (const m of [flowing, laying]) for (const n of m.kernels) k[n.slice(2)] = m.kernel(n);
    [width, height] = [width, height].map((n) => Math.round(n * scale));
    grain = Math.max(grain * scale, 3);
    const cells = width * height, size = [width, height];
    const thin = () => bro.kernel.createBuffer(cells * 4), wide = () => bro.kernel.createBuffer(cells * 16);
    const paper = wide(), da = wide(), db = wide(), under = bro.kernel.createBuffer(cells * 48), pixels = thin();
    let water = [thin(), thin()], a = [wide(), wide()], b = [wide(), wide()], inside = [thin(), thin()];
    const lays = bro.kernel.createBuffer(LAY_BYTES), points = bro.kernel.createBuffer(MAX_POINTS * 16);
    let tones = bro.kernel.createBuffer(4), roomy = 1;
    const light = bro.kernel.createBuffer(8 * 12 * 8), eye = bro.kernel.createBuffer(eyeTable());
    const white = bro.kernel.createBuffer(paperBands(warmth)), left = bro.kernel.createBuffer(4), sum = new Int32Array(1);
    let names = [], ways = pigmentTable([]).ways, wet = null, count = 0;

    k.paper.dispatch(size, paper, width, seed, grain, tooth);
    k.blank.dispatch(size, under, white, width);

    /** The box of the page that is wet, grown by what is laid and by the water's reach. */
    const grow = (x0, y0, x1, y1) => {
        const box = [Math.max(0, Math.floor(x0)), Math.max(0, Math.floor(y0)), Math.min(width, Math.ceil(x1)), Math.min(height, Math.ceil(y1))];
        wet = wet ? [Math.min(wet[0], box[0]), Math.min(wet[1], box[1]), Math.max(wet[2], box[2]), Math.max(wet[3], box[3])] : box;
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

    function lay(outline, area, paint, o, mode) {
        if (outline.length > MAX_POINTS) throw new RangeError(`a mark of ${outline.length} points; ${MAX_POINTS} are the most`);
        const { water: depth = 0.7, to = null, toWater = depth, from = [0, 0], till = from, dry = 0, ragged = area ? 2 : 1, soft = 2, uneven = 0.45, tone = null } = o;
        outline = outline.map(([x, y, r = 6, load = 1]) => [x * scale, y * scale, r * scale, load]);
        const first = amounts(paint), last = to ? amounts(to) : first;
        const row = new Float32Array(LAY_BYTES / 4);
        row.set([...from.map((v) => v * scale), ...till.map((v) => v * scale), ...first, ...last, depth, toWater, dry, ragged * scale,
            outline.length, area ? 1 : 0, Math.max(soft * scale, 1), o.seed ?? ++count, mode, uneven, 0, 0, 0, 0, 0, 0]);
        const at = new Float32Array(outline.length * 4);
        let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
        outline.forEach(([x, y, r, load], i) => {
            at.set([x, y, r, load], i * 4);
            const m = (area ? 0 : r) + (ragged * 1.6 + soft) * scale + 2;
            x0 = Math.min(x0, x - m); y0 = Math.min(y0, y - m); x1 = Math.max(x1, x + m); y1 = Math.max(y1, y + m);
        });
        if (x1 <= 0 || y1 <= 0 || x0 >= width || y0 >= height) return;
        const box = grow(x0, y0, x1, y1);
        if (tone) {
            const { at: [u, v], step, wide, values } = typeof tone === 'function' ? sampled(tone, box) : tone, tall = values.length / wide;
            if (!Number.isInteger(tall) || !(step > 0)) throw new TypeError(`a tone is a function of x, y or { at: [x, y], step, wide, values }; ${values.length} values are not rows of ${wide}, or step is ${step}`);
            if (values.length > roomy) { tones.destroy(); tones = bro.kernel.createBuffer((roomy = values.length) * 4); }
            tones.write(values instanceof Float32Array ? values : Float32Array.from(values));
            row.set([tall, 0, u * scale, v * scale, 1 / (step * scale), wide], 30);
        }
        lays.write(row);
        points.write(at);
        k.lay.dispatch([box[2] - box[0], box[3] - box[1]], lays, points, tones, paper, water[0], a[0], b[0], box.slice(0, 2), size);
    }

    /** A tone given as a function, looked up over a box of the picture: every px of a small one, every third of a page. */
    const sampled = (tone, [x0, y0, x1, y1]) => {
        const cell = Math.min(3, Math.max(1, Math.sqrt((x1 - x0) * (y1 - y0) / 4e5))), step = cell / scale, wide = Math.ceil((x1 - x0) / cell) + 1, tall = Math.ceil((y1 - y0) / cell) + 1, values = new Float32Array(wide * tall), at = [x0 / scale, y0 / scale];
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

    const page = {
        /** The picture's own px: the page's, times `scale`. */
        width, height, scale,
        /** The pigments of the washes to come. What is on the page and wet dries first. */
        load(...list) {
            page.dry();
            const table = pigmentTable(list);
            names = list;
            ways = table.ways;
            light.write(table.light);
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
            const cut = (v) => [v.slice(0, 4), v.slice(4)];
            const roll = cut(ways.roll), fixed = [...cut(ways.weight), ...cut(ways.stain), ...cut(ways.grain)];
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
        /** Until nothing is wet. What is painted next lies over it and does not stir it. */
        dry() {
            if (!wet) return;
            // The longest a puddle takes; a stroke is dry long before.
            for (let n = 0; n < 800 && isWet(); n += 80) page.flow(80, { drying: n < 560 ? 1 : 8 });
            k.bake.dispatch(size, da, db, under, light, width);
            wet = null;
        },
        /** The page's colours as they are now, a KernelBuffer of rgba8. */
        pixels() {
            k.see.dispatch(size, paper, water[0], a[0], b[0], da, db, under, light, eye, pixels, size, relief);
            return pixels;
        },
        show(canvas) { canvas.getContext('kernel').present(page.pixels()); },
        image() {
            const data = new Uint8ClampedArray(cells * 4);
            page.pixels().read(new Uint32Array(data.buffer));
            return new ImageData(data, width, height);
        },
        destroy() { for (const x of [paper, da, db, under, pixels, lays, points, tones, light, eye, white, left, ...water, ...a, ...b, ...inside]) x.destroy(); },
    };
    return page;
}
