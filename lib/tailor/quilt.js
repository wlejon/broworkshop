// lib/tailor/quilt.js — a pieced quilt: blocks from squares, triangles and strips, set in rows with
// strips between them and borders round them; what to cut of each colour, how much to buy, and how it is sewn.

import { area, cm } from './curve.js';
import { line, svgOf, text } from './paper.js';

// A cell is one colour, or two: 'A/B' along the diagonal that goes up to the right, A above it; 'A\B' along the
// other, A above it; 'A|B' side by side; 'A-B' one above the other.
const GRIDS = {
    'nine patch': ['A B A', 'B A B', 'A B A'],
    shoofly: ['B/A B B\\A', 'B A B', 'A\\B B A/B'],
    'churn dash': ['B/A B-A B\\A', 'B|A B A|B', 'A\\B A-B A/B'],
    'friendship star': ['B B/A B', 'A\\B A B\\A', 'B A/B B'],
    pinwheel: ['A/B A\\B', 'B\\A B/A'],
    'sawtooth star': ['B B\\A B/A B', 'A\\B C C A/B', 'B/A C C B\\A', 'B A/B A\\B B'],
};
export const QUILTS = [...Object.keys(GRIDS), 'log cabin'];
export const BEDS = { cot: [100, 130], single: [150, 220], double: [210, 230] };
const COLOURS = { A: { name: 'blue', hex: '#3f6f93' }, B: { name: 'cream', hex: '#efe6d2' }, C: { name: 'rust', hex: '#b8573a' }, D: { name: 'dark green', hex: '#3c5a4a' } };

/** The patches of a block `size` cm wide when it is sewn: [{ colour, ring, kind, w, h }], y going down. */
export function blockOf(name, size, rounds = 3) {
    const out = [], rect = (colour, x, y, w, h, kind = 'patch') => out.push({ colour, kind, w, h, ring: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] });
    if (name === 'log cabin') {
        // Round a square in the middle: two strips of light, two of dark, each longer than the last.
        const w = size / (2 * rounds + 1);
        let at = rounds * w, s = w;
        rect('C', at, at, w, w);
        for (let i = 0; i < rounds; i++) { rect('B', at + s, at, w, s); rect('B', at, at + s, s + w, w); rect('A', at - w, at, w, s + w); rect('A', at - w, at - w, s + 2 * w, w); at -= w; s += 2 * w; }
        return { name, size, cell: w, patches: out };
    }
    const grid = GRIDS[name];
    if (!grid) throw new RangeError(`tailor: there is no block '${name}'; there are ${QUILTS.join(', ')}`);
    const rows = grid.map((r) => r.split(' ')), c = size / rows.length;
    rows.forEach((row, j) => row.forEach((cell, i) => {
        const x = i * c, y = j * c, [a, way, b] = [cell[0], cell[1], cell[2]], tri = (colour, ring) => out.push({ colour, kind: 'triangle', w: c, h: c, ring });
        if (!way) rect(a, x, y, c, c);
        else if (way === '|') { rect(a, x, y, c / 2, c); rect(b, x + c / 2, y, c / 2, c); } else if (way === '-') { rect(a, x, y, c, c / 2); rect(b, x, y + c / 2, c, c / 2); } else if (way === '/') { tri(a, [[x, y], [x + c, y], [x, y + c]]); tri(b, [[x + c, y], [x + c, y + c], [x, y + c]]); } else { tri(a, [[x, y], [x + c, y], [x + c, y + c]]); tri(b, [[x, y], [x + c, y + c], [x, y + c]]); }
    }));
    return { name, size, cell: c, patches: out };
}

export class Quilt {
    constructor({ block = 'nine patch', size = 30, across = 4, down = 5, bed = null, sashing = 0, sash = 'B', borders = [], binding = 'A', colours = {}, seam = 0.65, width = 110, rounds = 3, name = null } = {}) {
        const all = { ...COLOURS };
        for (const [k, v] of Object.entries(colours)) all[k] = typeof v === 'string' ? { name: v.startsWith('#') ? `colour ${k}` : v, hex: v.startsWith('#') ? v : (COLOURS[k] || COLOURS.A).hex } : v;
        const round = borders.reduce((n, b) => n + b.width, 0);
        if (bed) { const s = BEDS[bed]; if (!s) throw new RangeError(`tailor: a bed is ${Object.keys(BEDS).join(', ')}, not '${bed}'`); [across, down] = s.map((v) => Math.max(1, Math.round((v - 2 * round + sashing) / (size + sashing)))); }
        if (!(size > 4) || !(across >= 1 && down >= 1) || sashing < 0) throw new RangeError('tailor: a quilt takes a block of more than 4 cm, and one across and down at the least');
        for (const b of borders) if (!(b.width > 0) || !all[b.colour]) throw new RangeError(`tailor: a border is { width, colour }, its colour one of ${Object.keys(all).join(', ')}`);
        Object.assign(this, { name: name || `${block} quilt`, block: blockOf(block, size, rounds), size, across, down, sashing, sash, borders, binding, colours: all, seam, width, problems: [] });
        this.inner = [across * size + (across - 1) * sashing, down * size + (down - 1) * sashing];
        this.outer = this.inner.map((v) => v + 2 * round);
        const c = this.block.cell;
        if (c < 2.5) this.problems.push(`A patch of the block is ${cm(c)} cm when it is sewn, which is hardly more than its seams: make the block larger than ${cm(size * 2.5 / c)} cm`);
        this.patches = this.lay();
        const sum = this.patches.reduce((n, p) => n + Math.abs(area(p.ring)), 0), whole = this.outer[0] * this.outer[1];
        if (Math.abs(sum - whole) > 1e-6 * whole) this.problems.push(`The patches cover ${Math.round(sum)} cm² of ${Math.round(whole)}`);
    }
    // All patches in their places. A border's side strips go on first, then the ones above and below.
    lay() {
        const out = [], { size: s, sashing: g, across: n, down: m, inner: [W, H] } = this, round = this.borders.reduce((a, b) => a + b.width, 0), add = (colour, kind, x, y, w, h) => out.push({ colour, kind, w, h, ring: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] });
        for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
            const x = round + i * (s + g), y = round + j * (s + g);
            for (const p of this.block.patches) out.push({ ...p, ring: p.ring.map((v) => [v[0] + x, v[1] + y]) });
            if (g && i < n - 1) add(this.sash, 'sashing', x + s, y, g, s);
        }
        if (g) for (let j = 0; j < m - 1; j++) add(this.sash, 'sashing', round, round + j * (s + g) + s, W, g);
        let x = round, y = round, w = W, h = H;
        this.borders.forEach((b, i) => { const k = `border ${i + 1}`; add(b.colour, k, x - b.width, y, b.width, h); add(b.colour, k, x + w, y, b.width, h); x -= b.width; w += 2 * b.width; add(b.colour, k, x, y - b.width, w, b.width); add(b.colour, k, x, y + h, w, b.width); y -= b.width; h += 2 * b.width; });
        return out;
    }
    /** What to cut, with seams: { A: [{ count, w, h, what }], ... }, large pieces first. Triangles come two and two from squares. */
    get cuts() {
        const out = {}, s = this.seam;
        for (const p of this.patches) {
            const tri = p.kind === 'triangle', w = tri ? p.w + 3.42 * s + 0.4 : Math.max(p.w, p.h) + 2 * s, h = tri ? w : Math.min(p.w, p.h) + 2 * s, what = tri ? 'squares for triangles' : p.kind === 'patch' ? (Math.abs(w - h) < 1e-9 ? 'squares' : 'strips') : p.kind, list = out[p.colour] || (out[p.colour] = []);
            let c = list.find((q) => q.what === what && Math.abs(q.w - w) < 1e-6 && Math.abs(q.h - h) < 1e-6);
            if (!c) list.push(c = { count: 0, w, h, what });
            c.count += tri ? 0.5 : 1;
        }
        for (const l of Object.values(out)) { for (const c of l) c.count = Math.ceil(c.count); l.sort((a, b) => b.w * b.h - a.w * a.h); }
        return out;
    }
    /** Cloth to buy, cut in strips across its width: { A: cm, ..., backing, batting: [w, h], binding: { strips, length } }. */
    get cloth() {
        const use = this.width - 3, up = (v) => Math.ceil((v * 1.04 + 4) / 10) * 10, strips = (c) => (c.w <= use ? Math.ceil(c.count / Math.floor(use / c.w)) : Math.ceil(c.count * (c.w + 2 * this.seam) / use)), out = {}, edge = 2 * (this.outer[0] + this.outer[1]) + 25, bind = Math.ceil(edge / (use - 6));
        for (const [k, l] of Object.entries(this.cuts)) out[k] = l.reduce((n, c) => n + strips(c) * c.h, 0);
        out[this.binding] = (out[this.binding] || 0) + bind * 6.5;
        for (const k of Object.keys(out)) out[k] = up(out[k]);
        // The back is 10 cm larger all round, its widths joined whichever way takes less.
        const [w, h] = this.outer.map((v) => v + 20), back = Math.min(Math.ceil(w / use) * h, Math.ceil(h / use) * w);
        return { ...out, backing: Math.ceil(back / 10) * 10, batting: [w, h], binding: { strips: bind, length: edge } };
    }
    get steps() {
        const q = this.block.patches, tri = q.some((p) => p.kind === 'triangle'), halves = q.some((p) => p.kind === 'patch' && Math.abs(p.w - p.h) > 1e-9), n = this.across * this.down, c = this.block.cell, log = this.block.name === 'log cabin', trim = cm(c + 2 * this.seam);
        return [`Press the cloth with starch and cut it in strips across its width, the strips into the patches of the list. Every seam is ${cm(this.seam)} cm; sew two squares of 10 cm together first and measure: they are ${cm(20 - 2 * this.seam)} cm wide when the seam is right.`,
            ...(tri ? [`Triangles: lay two squares of different colours right sides together, draw a diagonal, sew ${cm(this.seam)} cm on both sides of it and cut along it: that makes two. Press to the darker side and trim each to ${trim} cm, the seam running through its corners.`] : []),
            ...(!log && halves ? [`Sew the strips of the two colours together along their long sides; each pair is ${trim} cm square.`] : []),
            log ? `For each of the ${n} blocks sew strips round the square in the middle: right, below, left, above, each as long as the edge it goes on, and go round again. Press outwards every time.` : `Lay out a block as it is drawn, sew each row, and press the seams of one row to the left and of the next to the right, so that they lock where they meet. Then sew the rows together. Make ${n} of them, and trim them to ${cm(this.size + 2 * this.seam)} cm.`,
            `${this.sashing ? `Sew the blocks into ${this.down} rows with the short strips between them, and the rows together with the long ones.` : `Sew the blocks into ${this.down} rows of ${this.across}, then the rows together, pinned at every seam.`}`,
            ...this.borders.map((b, i) => `Border ${i + 1} (${this.colours[b.colour].name}): measure through the middle, cut the two sides to that and sew them on, then the same above and below.`),
            `Lay the back with its wrong side up, the batting, and the top, smooth them from the middle outwards and pin them every 10 cm. Quilt from the middle outwards: in the seams, or lines no more than 20 cm apart, or what your batting asks for.`,
            `Trim the edges. Join the ${this.cloth.binding.strips} binding strips of 6.5 cm at a slant, press them double, sew them round on the front with folded corners, turn them over and sew them down at the back.`];
    }
    describe() {
        const c = this.cloth, say = (k) => this.colours[k]?.name || k;
        return [`${this.name}: ${this.across} × ${this.down} blocks of ${cm(this.size)} cm, ${cm(this.outer[0])} × ${cm(this.outer[1])} cm, ${this.patches.length} patches.`, `To buy, ${cm(this.width)} cm wide:`,
            ...Object.keys(this.colours).filter((k) => c[k]).map((k) => `  ${c[k]} cm of ${say(k)}${k === this.binding ? ' (with the binding)' : ''}`), `  ${c.backing} cm for the back`, `  batting of ${cm(c.batting[0])} × ${cm(c.batting[1])} cm`,
            'To cut, seams included:', ...Object.entries(this.cuts).flatMap(([k, l]) => l.map((q) => `  ${say(k)}: ${q.count} ${q.what} of ${cm(q.w)} × ${cm(q.h)} cm${q.w > this.width - 3 ? ', joined' : ''}`)), 'Steps:', ...this.steps.map((s, i) => `  ${i + 1}. ${s}`), ...(this.problems.length ? ['To be put right:', ...this.problems.map((s) => `  - ${s}`)] : [])].join('\n');
    }
    /** The quilt, or `block: true` one block with its patches told apart: an SVG. */
    svg({ block = false } = {}) {
        const list = block ? this.block.patches : this.patches, [w, h] = block ? [this.size, this.size] : this.outer, m = Math.max(w, h) * 0.02, fill = (p) => { const c = this.colours[p.colour]; if (!c) throw new RangeError(`tailor: the colour '${p.colour}' has no name and hex`); return c.hex; };
        const out = list.map((p) => line(p.ring, 'thin', { close: true, fill: fill(p), stroke: block ? '#444' : '#00000030' }));
        if (block) for (const p of list) { const c = p.ring.reduce((s, v) => [s[0] + v[0] / p.ring.length, s[1] + v[1] / p.ring.length], [0, 0]); out.push(text(p.colour, [c[0], c[1] + w * 0.012], w * 0.035, { middle: true, fill: '#777' })); } else out.push(line([[0, 0], [w, 0], [w, h], [0, h]], 'cut', { close: true, stroke: this.colours[this.binding].hex }));
        return svgOf(out, { from: [-m, -m], size: [w + 2 * m, h + 2 * m], title: this.name, scale: Math.min(1, 18 / w), thick: Math.max(1, w / 30) });
    }
}
/** `quilt({ block: 'sawtooth star', size: 30, bed: 'single', sashing: 5, borders: [{ width: 10, colour: 'D' }], colours: { A: { name, hex } } })`. */
export const quilt = (options) => new Quilt(options);
