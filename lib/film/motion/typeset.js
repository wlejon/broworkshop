// typeset.js — an equation as things to paint: TeX by lib/algebra's reader, laid out here, for a
// canvas has no mathematics of its own.
//
//   const e = typesetTex('\\frac{a}{b} = c', { size: 96 });
//   // { width, above, below, items: [{ kind: 'glyph', text, x, y, size, ... } | { kind: 'rule' ... } | { kind: 'stroke' ... }] }
//
// y goes down from the baseline. Known are rows, fractions, scripts, roots, limits, accents,
// tables, fences, colours, strikes and boxes; letters are the text font's own, slanted for unknowns.

import { texToMathML } from '../../algebra/tex/index.js';
import { SERIF, fontAt, measurer, once } from './common.js';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"' };
const plain = (s) => s.replace(/&(amp|lt|gt|quot);/g, (_, n) => ENTITIES[n]);

/** MathML text as a tree: { tag, attrs, kids, text }. */
export function treeOf(mathml) {
    const root = { tag: 'top', attrs: {}, kids: [], text: '' }, open = [root];
    for (const [, close, tag, attrs, text] of mathml.matchAll(/<(\/?)([\w-]+)([^>]*)>|([^<]+)/g)) {
        const now = open[open.length - 1];
        if (text !== undefined) now.text += plain(text);
        else if (close) open.pop();
        else {
            const node = { tag, attrs: {}, kids: [], text: '' };
            for (const [, k, v] of attrs.matchAll(/([\w-]+)="([^"]*)"/g)) node.attrs[k] = plain(v);
            now.kids.push(node);
            open.push(node);
        }
    }
    return root.kids[0];
}

const AXIS = 0.25, RULE = 0.05, SMALL = 0.72, LEAST = 0.55;
const BIG = /^[∑∏∐⋃⋂⨁⨂∫∬∭∮]$/;
const ems = (v, otherwise = 0) => { const m = /^([+-]?[\d.]+)em$/.exec(v || ''); return m ? Number(m[1]) : otherwise; };
const NOTHING = { w: 0, up: 0, down: 0, items: [] };

const moved = (items, dx, dy) => items.map((i) => (i.kind === 'stroke' ? { ...i, points: i.points.map(([x, y]) => [x + dx, y + dy]) } : { ...i, x: i.x + dx, y: i.y + dy }));
const joined = (...parts) => parts.flatMap(([box, dx, dy]) => moved(box.items, dx, dy));

class Setter {
    constructor({ size, font, weight }) {
        this.font = font;
        this.weight = weight;
        this.start = { size, full: size, display: true, level: 0, colour: null };
        this.ctx = measurer();
    }

    glyph(text, s, { italic = false, sx = 1, sy = 1 } = {}) {
        if (!text) return NOTHING;
        const { ctx } = this;
        ctx.font = fontAt(s.size, { font: this.font, weight: this.weight, italic });
        const m = ctx.measureText(text), over = italic ? Math.max(0, m.actualBoundingBoxRight - m.width) : 0, w = (m.width + over) * sx;
        return { w, up: m.actualBoundingBoxAscent * sy, down: m.actualBoundingBoxDescent * sy, items: [{ kind: 'glyph', text, x: 0, y: 0, w, size: s.size, italic, sx, sy, colour: s.colour }] };
    }

    script(s, by = 1) {
        const level = s.level + by;
        return { ...s, display: false, level, size: s.full * Math.max(LEAST, SMALL ** Math.min(2, level)) };
    }

    row(kids, s) {
        // Fences are as high as what stands beside them, so they come last.
        const tall = (k) => k.tag === 'mo' && k.attrs.stretchy === 'true' && k.attrs.symmetric === 'true', boxes = kids.map((k) => (tall(k) ? null : this.set(k, s)));
        let up = 0, down = 0, w = 0;
        for (const b of boxes) if (b) { up = Math.max(up, b.up); down = Math.max(down, b.down); }
        const axis = AXIS * s.size, reach = Math.max(up - axis, down + axis, 0.35 * s.size), items = [];
        boxes.forEach((b, i) => {
            const k = kids[i], box = b || this.fence(k, s, reach), before = k.tag === 'mo' ? ems(k.attrs.lspace, 0) * s.size : 0, after = k.tag === 'mo' ? ems(k.attrs.rspace, 0) * s.size : 0;
            items.push(...moved(box.items, w + before, 0));
            w += before + box.w + after;
            up = Math.max(up, box.up);
            down = Math.max(down, box.down);
        });
        return { w, up, down, items };
    }

    // A bracket drawn higher, and a little wider with it, about the axis.
    fence(k, s, reach) {
        const own = this.glyph(k.text, s), high = own.up + own.down, want = ems(k.attrs.minsize, 0) * s.size || reach * 2.06, sy = Math.max(1, want / (high || 1)), sx = 1 + (Math.min(sy, 4) - 1) * 0.16;
        const box = this.glyph(k.text, s, { sx, sy }), dy = (box.up - box.down) / 2 - AXIS * s.size;
        return { w: box.w, up: box.up - dy, down: box.down + dy, items: moved(box.items, 0, dy) };
    }

    rule(x, y, w, h, s) { return { kind: 'rule', x, y, w, h, colour: s.colour }; }

    set(node, s) {
        const { tag, attrs, kids, text } = node, em = s.size;
        switch (tag) {
        case 'mi': return this.glyph(text, s, { italic: [...text].length === 1 && attrs.mathvariant !== 'normal' && /\p{L}/u.test(text) });
        case 'mn': case 'mtext': case 'ms': return this.glyph(text, s);
        case 'mo': {
            if (BIG.test(text) && s.display) {
                const b = this.glyph(text, { ...s, size: em * 1.5 }), dy = (b.up - b.down) / 2 - AXIS * em;
                return { ...b, up: b.up - dy, down: b.down + dy, items: moved(b.items, 0, dy) };
            }
            return this.glyph(text, s);
        }
        case 'mspace': return { ...NOTHING, w: ems(attrs.width) * em };
        case 'mphantom': return { ...this.row(kids, s), items: [] };
        case 'mstyle': {
            const now = { ...s };
            if (attrs.mathcolor && attrs.mathcolor !== 'currentcolor') now.colour = attrs.mathcolor;
            if (attrs.displaystyle) now.display = attrs.displaystyle === 'true';
            if (attrs.scriptlevel) { now.level = Number(attrs.scriptlevel); now.size = now.full * Math.max(LEAST, SMALL ** Math.min(2, now.level)); }
            if (attrs.mathsize) { const k = parseFloat(attrs.mathsize) / 100; now.size *= k; now.full *= k; }
            return this.row(kids, now);
        }
        case 'mfrac': return this.fraction(kids, attrs, s);
        case 'msup': return this.scripts(kids[0], null, kids[1], s);
        case 'msub': return this.scripts(kids[0], kids[1], null, s);
        case 'msubsup': return this.scripts(kids[0], kids[1], kids[2], s);
        case 'munder': return this.limits(kids[0], kids[1], null, s, attrs);
        case 'mover': return this.limits(kids[0], null, kids[1], s, attrs);
        case 'munderover': return this.limits(kids[0], kids[1], kids[2], s, attrs);
        case 'msqrt': return this.radical(this.row(kids, s), null, s);
        case 'mroot': return this.radical(this.set(kids[0], s), this.set(kids[1], this.script(s, 2)), s);
        case 'mtable': return this.table(kids, attrs, s);
        case 'menclose': return this.enclose(kids, attrs, s);
        case 'mpadded': {
            const b = this.row(kids, s), wide = /^\+/.test(attrs.width || '') ? b.w + ems(attrs.width) * em : attrs.width === '0' ? 0 : b.w;
            return { ...b, w: wide, up: attrs.height === '0' ? 0 : b.up, down: attrs.depth === '0' ? 0 : b.down, items: moved(b.items, ems(attrs.lspace) * em, -ems(attrs.voffset) * em) };
        }
        case 'annotation': return NOTHING;
        default: return kids.length ? this.row(kids, s) : this.glyph(text, s);
        }
    }

    fraction([a, b], attrs, s) {
        const inner = s.display ? { ...s, display: false } : this.script(s), top = this.set(a, inner), low = this.set(b, inner), em = s.size, thick = attrs.linethickness === '0' ? 0 : RULE * em;
        const w = Math.max(top.w, low.w) + (thick ? 0.24 : 0.04) * em, axis = AXIS * em, gap = (s.display ? 0.2 : 0.13) * em;
        const up = -axis - thick / 2 - gap - top.down, down = -axis + thick / 2 + gap + low.up;
        const items = joined([top, (w - top.w) / 2, up], [low, (w - low.w) / 2, down]);
        if (thick) items.push(this.rule(0.04 * em, -axis - thick / 2, w - 0.08 * em, thick, s));
        const side = 0.06 * em;
        return { w: w + 2 * side, up: top.up - up, down: low.down + down, items: moved(items, side, 0) };
    }

    scripts(base, sub, sup, s) {
        const b = this.set(base, s), small = this.script(s), em = s.size, big = base.tag === 'mo' && BIG.test(base.text);
        const p = sup ? this.set(sup, small) : NOTHING, q = sub ? this.set(sub, small) : NOTHING;
        let rise = Math.max(0.4 * em, b.up - 0.34 * small.size + (big ? 0 : 0.02 * em)), drop = Math.max(0.17 * em, b.down + 0.14 * small.size);
        // Over one another they keep apart.
        if (sup && sub) { const over = (p.down - rise) - (drop - q.up) + 0.12 * em; if (over > 0) { rise += over / 2; drop += over / 2; } }
        const x = b.w + 0.04 * em;
        return {
            w: x + Math.max(p.w, q.w) + 0.03 * em, up: Math.max(b.up, sup ? p.up + rise : 0), down: Math.max(b.down, sub ? q.down + drop : 0),
            items: joined([b, 0, 0], [p, x, -rise], [q, x, drop]),
        };
    }

    limits(base, below, above, s, attrs) {
        const b = this.set(base, s), em = s.size, accent = attrs.accent === 'true' || attrs.accentunder === 'true', small = accent ? s : this.script(s);
        const wide = (node) => (node && node.tag === 'mo' && node.attrs.stretchy === 'true' ? this.bar(node, b.w, small) : node ? this.set(node, small) : NOTHING);
        const p = wide(above), q = wide(below), w = Math.max(b.w, p.w, q.w), gap = accent ? 0.06 * em : 0.16 * em;
        // An accent brings its own height over the letters, which is left out.
        const lift = above ? b.up + gap + p.down : 0, drop = below ? b.down + gap + q.up : 0;
        return { w, up: above ? lift + p.up : b.up, down: below ? drop + q.down : b.down, items: joined([b, (w - b.w) / 2, 0], [p, (w - p.w) / 2, -lift], [q, (w - q.w) / 2, drop]) };
    }

    // A brace or a line as wide as what it goes over.
    bar(node, w, s) {
        if (/^[‾¯_―—]$/.test(node.text)) return { w, up: RULE * s.size, down: 0, items: [this.rule(0, -RULE * s.size, w, RULE * s.size, s)] };
        const g = this.glyph(node.text, s), sx = Math.max(1, w / (g.w || 1));
        return this.glyph(node.text, s, { sx });
    }

    radical(inner, index, s) {
        const em = s.size, thick = RULE * em, gap = 0.1 * em, up = Math.max(inner.up, 0.55 * em) + gap + thick, down = Math.max(inner.down, 0.04 * em), high = up + down, lead = 0.46 * em + 0.06 * Math.min(high, 3 * em);
        const shift = index ? Math.max(0, index.w - 0.28 * lead) : 0, x = shift + lead;
        // The tick, the way down, up, and along the top.
        const points = [[shift, down - high * 0.42], [shift + 0.16 * lead, down - high * 0.48], [shift + 0.45 * lead, down], [x, -up + thick / 2], [x + inner.w + 0.12 * em, -up + thick / 2]];
        const items = joined([inner, x + 0.04 * em, 0]);
        items.push({ kind: 'stroke', points, width: thick, colour: s.colour, name: 'root' });
        if (index) items.push(...moved(index.items, 0, down - high * 0.6));
        return { w: x + inner.w + 0.18 * em, up: Math.max(up, index ? index.up + high * 0.6 - down : 0), down, items };
    }

    table(rows, attrs, s) {
        const cells = rows.map((r) => r.kids.map((c) => this.row(c.kids, { ...s, display: attrs.displaystyle === 'true' }))), count = Math.max(...cells.map((r) => r.length)), em = s.size;
        const align = (attrs.columnalign || 'center').split(/\s+/), gaps = (attrs.columnspacing || '0.8em').split(/\s+/), wide = [], items = [];
        for (let i = 0; i < count; i++) wide.push(Math.max(0, ...cells.map((r) => (r[i] ? r[i].w : 0))));
        const ups = cells.map((r) => Math.max(0.7 * em, ...r.map((c) => c.up))), downs = cells.map((r) => Math.max(0.24 * em, ...r.map((c) => c.down))), gap = 0.35 * em;
        const high = ups.reduce((n, u, i) => n + u + downs[i], gap * (cells.length - 1));
        let y = -high / 2 - AXIS * em, w = 0;
        cells.forEach((r, k) => {
            y += ups[k];
            let x = 0;
            for (let i = 0; i < count; i++) {
                const a = align[Math.min(i, align.length - 1)], c = r[i];
                if (c) items.push(...moved(c.items, x + (a === 'left' ? 0 : a === 'right' ? wide[i] - c.w : (wide[i] - c.w) / 2), y));
                x += wide[i] + (i < count - 1 ? ems(gaps[Math.min(i, gaps.length - 1)], 0.8) * em : 0);
            }
            w = Math.max(w, x);
            y += downs[k] + gap;
        });
        return { w, up: high / 2 + AXIS * em, down: high / 2 - AXIS * em, items };
    }

    enclose(kids, attrs, s) {
        const box = attrs.notation === 'box', pad = box ? 0.22 * s.size : 0, b = this.row(kids, s), w = b.w + 2 * pad, up = b.up + pad, down = b.down + pad, items = moved(b.items, pad, 0), line = (points) => items.push({ kind: 'stroke', points, width: RULE * s.size, colour: attrs.mathcolor || s.colour, name: attrs.notation });
        for (const n of (attrs.notation || '').split(/\s+/)) {
            if (n === 'box') line([[0, -up], [w, -up], [w, down], [0, down], [0, -up], [w, -up]]);
            else if (n === 'updiagonalstrike') line([[0, down], [w, -up]]);
            else if (n === 'downdiagonalstrike') line([[0, -up], [w, down]]);
            else if (n === 'horizontalstrike') line([[0, (down - up) / 2], [w, (down - up) / 2]]);
        }
        return { w, up, down, items };
    }
}

const setOnce = once(({ tex, size, font, weight }) => {
    const { mathml } = texToMathML(tex, { display: true }), setter = new Setter({ size, font, weight }), b = setter.set(treeOf(mathml), setter.start);
    return { width: b.w, above: b.up, below: b.down, items: b.items };
}, 80);

/** TeX laid out at a size in pixels. The same call gives the same object. */
export const typesetTex = (tex, { size = 96, font = SERIF, weight = 400 } = {}) => setOnce({ tex, size, font, weight });

/** Paint one item at an offset. */
export function paintItem(ctx, item, dx, dy, colour, { font = SERIF, weight = 400 } = {}) {
    ctx.fillStyle = ctx.strokeStyle = item.colour || colour;
    if (item.kind === 'rule') ctx.fillRect(item.x + dx, item.y + dy, item.w, item.h);
    else if (item.kind === 'stroke') {
        ctx.lineWidth = item.width;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        item.points.forEach(([x, y]) => ctx.lineTo(x + dx, y + dy));
        ctx.stroke();
    } else {
        ctx.font = fontAt(item.size, { font, weight, italic: item.italic });
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        if (item.sx === 1 && item.sy === 1) { ctx.fillText(item.text, item.x + dx, item.y + dy); return; }
        ctx.save();
        ctx.translate(item.x + dx, item.y + dy);
        ctx.scale(item.sx, item.sy);
        ctx.fillText(item.text, 0, 0);
        ctx.restore();
    }
}
