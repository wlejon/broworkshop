// figure.js — a drawn figure (lib/draw/figure.js) painted in watercolour, the
// same one on every page and from every side.
//
//   import { paintable } from '/lib/paint/figure.js';
//   const shapes = bear.shapes(pose, { x: 900, y: 1100, scale: 0.9 });
//   const she = paintable(page, shapes, { dyes: DYES, light: [-0.6, -0.7, 0.45] });
//   she.mask();                 // kept white, while what is behind is painted round it
//   ...sky, hills...
//   page.dry(); she.unmask();
//   she.paint();
//
// `dyes` says how each of the figure's fills is painted: { '#a5683f': { wash, shade, dark, fur } }.
//   wash    the paint of its light side, thinned where it catches the light
//   shade   a glaze over the side away from the light and what stands in a nearer part's shadow
//   dark    a little more, in the creases, and between the hairs
//   fur     how long its hair is, in the figure's px (0, cloth or skin); it lies the way of the part
//   body    how solid the paint is laid, 0 to 1 (white and black in an eye are 1: no light side)
// Every page has its own light: `light` is where from, [right, down, toward us]; `shine` how much
// paper is left where it strikes; `gloom` 0 to 1 how much is shade all over; `line` the pencil's paint.
// `front` are outlines that stand before it, blades of grass or a gate: it is not painted there.
import { chance, waver } from '/lib/draw/line.js';
import { edgeRuns } from '/lib/draw/figure.js';
import { fringe, rounded } from '/lib/paint/form.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };

/** Fills an outline into a grid: `put(i)` for each cell whose middle is inside. */
function scan(outline, { x0, y0, step, wide, tall }, put) {
    const ys = outline.map((p) => p[1]), top = Math.max(0, Math.floor((Math.min(...ys) - y0) / step)), end = Math.min(tall - 1, Math.ceil((Math.max(...ys) - y0) / step));
    for (let j = top; j <= end; j++) {
        const y = y0 + (j + 0.5) * step, cuts = [];
        for (let k = 0; k < outline.length; k++) { const [ax, ay] = outline[k], [bx, by] = outline[(k + 1) % outline.length]; if ((ay > y) !== (by > y)) cuts.push(ax + (y - ay) / (by - ay) * (bx - ax)); }
        cuts.sort((a, b) => a - b);
        for (let k = 0; k + 1 < cuts.length; k += 2) for (let i = Math.max(0, Math.ceil((cuts[k] - x0) / step - 0.5)); i < wide && x0 + (i + 0.5) * step < cuts[k + 1]; i++) put(j * wide + i);
    }
}
const fillsOf = (shapes) => [...new Set(shapes.map((s) => s.fill).filter(Boolean))];
/** A hair's outline, from its three points with their thickness. */
const blade = (h) => { const [a, b, c] = h, l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, n = [(c[1] - a[1]) / l, -(c[0] - a[0]) / l]; return [...h.map(([x, y, r]) => [x + n[0] * r, y + n[1] * r]), ...[c, b, a].map(([x, y, r]) => [x - n[0] * r, y - n[1] * r])]; };

export function paintable(page, shapes, { dyes, light = [-0.55, -0.7, 0.46], shine = 0.6, gloom = 0, line = { sepia: 0.55 }, lineWidth = 1.7, scale = 1, seed = 1, front = [] }) {
    for (const s of shapes) for (const f of [s.fill, ...s.marks.map((m) => m.mark.fill)]) if (f && !dyes[f]) throw new Error(`nothing says how to paint '${f}' (${s.name}); dyes has ${Object.keys(dyes).join(', ')}`);
    const L = light.map((v) => v / Math.hypot(...light)), every = shapes.flatMap((s) => s.outline), m = 30 * scale + 12, step = Math.max(1, 1 / page.scale);
    const x0 = Math.floor(Math.min(...every.map((p) => p[0])) - m), y0 = Math.floor(Math.min(...every.map((p) => p[1])) - m);
    const wide = Math.ceil((Math.max(...every.map((p) => p[0])) + m - x0) / step), tall = Math.ceil((Math.max(...every.map((p) => p[1])) + m - y0) / step), grid = { x0, y0, step, wide, tall }, cells = wide * tall;
    const box = [[x0, y0], [x0 + wide * step, y0], [x0 + wide * step, y0 + tall * step], [x0, y0 + tall * step]];
    const map = () => new Float32Array(cells), toned = (values) => ({ at: [x0, y0], step, wide, values });
    const at = (x, y) => { const i = Math.floor((x - x0) / step), j = Math.floor((y - y0) / step); return i < 0 || j < 0 || i >= wide || j >= tall ? -1 : j * wide + i; };

    // Which part is seen at each place, hair and all.
    const seen = new Int16Array(cells).fill(-1);
    shapes.forEach((s, n) => {
        const { fur = 0 } = dyes[s.fill] ?? {};
        if (!s.fill) return;
        const loose = s.outline.map(([x, y], i) => { const a = i / s.outline.length * Math.PI * 2; return [x + 0.9 * scale * waver(5 + 4 * Math.cos(a), s.seed), y + 0.9 * scale * waver(5 + 4 * Math.sin(a), s.seed + 3)]; });
        scan(loose, grid, (i) => { seen[i] = n; });
        if (!fur) return;
        const isOpen = (x, y) => s.open.some((o) => Math.hypot(x - o[0], y - o[1]) < o[2]);
        for (const h of fringe(s.outline, { length: fur * scale * 0.62, thick: fur * scale / 8, every: fur * scale / 6, lean: [0, 0.3], slant: 1.9, seed: s.seed % 9973 + 1, where: (x, y) => (isOpen(x, y) ? 0 : 0.25 + 0.75 * smooth(-0.3, 0.5, waver(x / 23 + y / 31, s.seed))) })) scan(blade(h), grid, (i) => { seen[i] = n; });
    });

    for (const o of front) scan(o, grid, (i) => { seen[i] = -1; });

    // How much each place is in shade: turned from the light, or behind something nearer it.
    const shade = map(), deep = map(), bright = map(), hair = map();
    const hairy = shapes.some((s) => dyes[s.fill]?.fur);
    const round = shapes.map((s) => (s.fill ? rounded(s.outline) : null));
    // The parts of a colour that run into one another, as one body.
    const joined = new Map(fillsOf(shapes).map((f) => { const of = shapes.filter((s) => s.fill === f && s.open.length); return [f, of.length > 1 ? rounded(of.map((s) => s.outline), { cells: 80 }) : null]; }));
    const away = Math.hypot(L[0], L[1]) || 1, toward = [L[0] / away, L[1] / away];
    for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) {
        const c = j * wide + i, n = seen[c];
        if (n < 0) continue;
        const x = x0 + (i + 0.5) * step, y = y0 + (j + 0.5) * step, s = shapes[n], near = s.open.length ? Math.min(1, Math.min(...s.open.map((o) => Math.hypot(x - o[0], y - o[1]) / o[2]))) : 1;
        // (Where one part runs into another it is round as the two together, or a seam would show.)
        const facing = (f) => (f ? f[0] * L[0] + f[1] * L[1] + f[2] * L[2] : -0.2), own = smooth(0.35, 1, near), whole = joined.get(s.fill);
        const lit = facing(round[n](x, y)) * (whole ? own : 1) + (whole && own < 1 ? facing(whole(x, y)) * (1 - own) : 0), turned = smooth(0.42, -0.12, lit);
        let hid = 0, close = 0;
        for (let k = 1; k <= 6; k++) {
            const d = k * 5 * scale, o = at(x + toward[0] * d, y + toward[1] * d);
            if (o >= 0 && seen[o] > n && !(near < 1 && shapes[seen[o]].fill === s.fill)) { hid = Math.max(hid, 1 - (k - 1) / 7); if (k <= 2) close = 1; }
        }
        shade[c] = clamp(Math.max(turned, hid * 0.9) * (1 - gloom) + gloom * (0.75 + 0.25 * turned));
        deep[c] = clamp(0.65 * close + 0.6 * smooth(0.0, -0.5, lit) * near);
        bright[c] = smooth(0.72, 0.97, lit) * (1 - hid);
    }

    // The hair: noise drawn out along the way it lies, 0 to 1.
    if (hairy) {
        const coarse = 8, cw = Math.ceil(wide / coarse) + 2, ways = new Map(), dx = map(), dy = map(), grit = map();
        const way = (n, a, b) => { const key = (n * 4096 + b) * 4096 + a; let w = ways.get(key); if (!w) ways.set(key, (w = shapes[n].lie(x0 + a * coarse * step, y0 + b * coarse * step))); return w; };
        for (let c = 0; c < cells; c++) {
            grit[c] = chance(c % wide, Math.floor(c / wide), seed);
            const n = seen[c];
            if (n < 0 || !dyes[shapes[n].fill].fur) continue;
            const a = (c % wide) / coarse, b = Math.floor(c / wide) / coarse, i = Math.floor(a), j = Math.floor(b), f = a - i, g = b - j, [p, q, r, s] = [way(n, i, j), way(n, i + 1, j), way(n, i, j + 1), way(n, i + 1, j + 1)];
            for (const [e, out] of [[0, dx], [1, dy]]) out[c] = (p[e] * (1 - f) + q[e] * f) * (1 - g) + (r[e] * (1 - f) + s[e] * f) * g;
        }
        // (Clumps as well as hairs: grit in blocks of some cells, and by itself.)
        const lump = Math.max(1, Math.round(3 * scale / step));
        for (let c = 0; c < cells; c++) {
            const n = seen[c];
            if (n < 0) continue;
            const { fur = 0 } = dyes[shapes[n].fill];
            if (!fur) continue;
            const reach = Math.max(3, Math.round(fur * scale * 0.55 / step));
            let sum = 0, all = 0;
            for (const s of [-1, 1]) {
                let x = c % wide + 0.5, y = Math.floor(c / wide) + 0.5;
                for (let k = 0; k < reach; k++) {
                    const i = Math.floor(y) * wide + Math.floor(x);
                    if (x < 0 || y < 0 || x >= wide || y >= tall || seen[i] < 0) break;
                    sum += 0.4 * grit[i] + 0.6 * chance(Math.floor(x / lump), Math.floor(y / lump), seed + 7); all++;
                    x += s * dx[i]; y += s * dy[i];
                }
            }
            hair[c] = clamp(0.5 + (sum / Math.max(all, 1) - 0.5) * Math.sqrt(all) * 0.75);
        }
    }

    const fills = fillsOf(shapes);
    /** A tone over all parts of one fill. */
    const over = (fill, of) => { const out = map(); let any = false; for (let c = 0; c < cells; c++) if (seen[c] >= 0 && shapes[seen[c]].fill === fill) { out[c] = of(c); any ||= out[c] > 0; } return any ? toned(out) : null; };
    const all = () => toned(map().map((_, c) => (seen[c] >= 0 ? 1 : 0)));
    /** The same and a px round it, so that no mask is left at the edge. */
    const grown = () => toned(map().map((_, c) => (seen[c] >= 0 || seen[c - 1] >= 0 || seen[c + 1] >= 0 || seen[c - wide] >= 0 || seen[c + wide] >= 0 || seen[c - 2] >= 0 || seen[c + 2] >= 0 || seen[c - 2 * wide] >= 0 || seen[c + 2 * wide] >= 0 ? 1 : 0)));
    const need = (paints) => { const names = [...new Set(paints.flatMap((p) => Object.keys(p ?? {})))]; page.load(...names); };

    return {
        /** Keeps the paper white where the figure is; and lets it take paint again. */
        mask() { page.mask(box, { ragged: 0, soft: 1, tone: all() }); },
        unmask() { page.unmask([[x0 - 4, y0 - 4], [x0 + wide * step + 4, y0 - 4], [x0 + wide * step + 4, y0 + tall * step + 4], [x0 - 4, y0 + tall * step + 4]], { tone: grown() }); },
        /** Whether a place on the page is behind the figure. */
        covers: (x, y) => { const c = at(x, y); return c >= 0 && seen[c] >= 0; },
        paint() {
            const flat = { ragged: 0, soft: 1 };
            for (const fill of fills) {
                const dye = dyes[fill], { wash, shade: glaze, dark, body = 0, fur = 0 } = dye;
                need([wash, glaze, dark]);
                page.area(box, wash, { ...flat, water: 0.55, uneven: body ? 0.1 : 0.55, seed: seed + 11, tone: over(fill, (c) => (body ? 1 : 1 - shine * bright[c] * (fur ? 0.6 + 0.4 * hair[c] : 1))) });
                if (glaze) {
                    page.flow(26);   // some of the shade goes in while it is wet, and has no edge
                    page.area(box, glaze, { ...flat, water: 0.12, uneven: 0.5, seed: seed + 23, tone: over(fill, (c) => 0.5 * shade[c]) });
                }
                page.dry();
                if (glaze) {
                    // And the rest as a glaze with one: hairs across it in fur, a clean one in cloth.
                    const tone = over(fill, (c) => (fur ? smooth(0.32, 0.6, shade[c] * 0.9 + (hair[c] - 0.5) * 0.42) * (0.65 + 0.35 * hair[c]) : smooth(0.4, 0.56, shade[c])));
                    if (tone) page.area(box, glaze, { ...flat, water: 0.4, uneven: 0.4, seed: seed + 31, tone });
                    page.dry();
                }
                if (dark) {
                    const tone = over(fill, (c) => (fur ? clamp(smooth(0.74, 0.95, hair[c]) * (0.25 + 0.75 * shade[c]) + 0.75 * deep[c] * smooth(0.25, 0.6, hair[c])) : 0.85 * smooth(0.4, 0.75, deep[c])));
                    if (tone) page.area(box, dark, { ...flat, water: 0.3, uneven: 0.4, seed: seed + 41, tone });
                    page.dry();
                }
            }
            // What is on the parts, and the pencil.
            const only = (n) => { const out = map(); for (let c = 0; c < cells; c++) out[c] = seen[c] === n ? 1 : 0; return toned(out); };
            const pencil = (run, tone, { width = lineWidth, paint = line, own = 1, press = () => 1 } = {}) => {
                const every = Math.max(1, Math.ceil(run.length / 300)), pts = run.filter((_, i) => i % every === 0 || i === run.length - 1);
                if (pts.length < 2) return;
                page.stroke(pts.map(([x, y], i) => { const t = i / (pts.length - 1), end = Math.min(1, t * pts.length / 5, (1 - t) * pts.length / 5); return [x + 0.7 * scale * waver(x / 19 + y / 23, own), y + 0.7 * scale * waver(x / 21 - y / 17, own + 5), Math.max(0.35, width * scale * (0.35 + 0.65 * Math.sqrt(end)) * (0.8 + 0.35 * waver((x + y) / 27, own + 9)) * press(x, y, t))]; }), paint, { water: 0.22, ragged: 0.4, soft: 1.1, uneven: 0.3, tone, dry: 0.12 });
            };
            const marks = shapes.flatMap((s, n) => s.marks.map((q) => ({ ...q, n })));
            // (Fills under, in the order they lie; a wash of each before what is drawn over it.)
            for (const { mark, area, n } of marks) if (area && mark.fill) {
                const { wash, body = 0 } = dyes[mark.fill];
                need([wash]);
                page.area(area, wash, { ragged: body ? 0.3 : 1.2 * scale, soft: body ? 1 : 2 + (mark.edgeLine === false ? 9 * scale : 0), water: 0.4, uneven: body ? 0 : 0.4, tone: only(n) });
                page.dry();
            }
            need([line, ...marks.filter((q) => q.mark.color).map((q) => dyes[q.mark.color]?.wash)]);
            for (const { mark, area, rim, runs, n, seed: own } of marks) {
                const tone = only(n), dyed = mark.color && dyes[mark.color]?.wash;
                for (const run of runs ?? []) pencil(run, tone, { width: (mark.width ?? 3) * 0.5, paint: dyed ?? line, own });
                if (area && (mark.edgeLine ?? !!mark.edge)) for (const run of edgeRuns(area, rim, mark.rim)) pencil(run, tone, { own });
            }
            shapes.forEach((s, n) => {
                if (!s.fill || s.part.edgeLine === false) return;
                const { fur = 0 } = dyes[s.fill], len = s.outline.length, mid = s.outline.reduce((a, p) => [a[0] + p[0] / len, a[1] + p[1] / len], [0, 0]);
                // Where its edge is the edge seen, and not where it runs into its neighbour; fur's is drawn here and there.
                const drawn = s.outline.map(([x, y]) => {
                    const l = Math.hypot(mid[0] - x, mid[1] - y) || 1, i = at(x + (mid[0] - x) / l * 4 * scale, y + (mid[1] - y) / l * 4 * scale);
                    return i >= 0 && seen[i] === n && !s.open.some((o) => Math.hypot(x - o[0], y - o[1]) < o[2]) && (!fur || waver(x / 34 + y / 29, s.seed) > -0.25);
                });
                for (const run of edgeRuns(s.outline, drawn.map((d) => !d))) pencil(run, null, { own: s.seed % 9973, width: lineWidth * (fur ? 0.8 : 1), press: (x, y) => { const c = at(x + (mid[0] - x) * 0.04, y + (mid[1] - y) * 0.04); return 0.65 + 0.7 * (c >= 0 ? shade[c] : 0.5); } });
            });
            page.dry();
        },
    };
}
