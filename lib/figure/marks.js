// lib/figure/marks.js — the plain marks: dot, line, area, bar, rect, cell,
// rule, tick, text, arrow, error bars, ribbon.
//
// A mark is `{ type, data, opts, build }`. `build(env)` turns its options into
// layers: what plot.js can scale and draw.js can draw. A layer:
//
//   { kind, n, x, y, x1, x2, y1, y2, r, color, symbol, text   channels (data.js), what it has
//     z            groups for lines and areas: Map(value -> places)
//     style        { fill, stroke, width, opacity, dash, ... }
//     tip          [{ label, values, axis }] for the tooltip
//     hints        { x: { band, tight, pad }, y: ... } for the scales
//     name, note, quiet
//     rows, members  the data's rows behind the marks (rows.js) }
//
// Statistical and other marks (stats.js, shapes.js, ...) give the same layers.

import { band, channel, groupBy, isData, like, number, pick, reducer, tValue, toTable } from "./data.js";
import { isColor } from "./color.js";
import { stackValues } from "./transforms.js";
import { transformOf } from "./scales.js";
import { Members, fromCodes, fromGroups } from "./rows.js";

/** Makes the public function of a mark: `dot(opts)`, or `dot(data, opts)` with data of its own. */
export function def(type, build, defaults = {}) {
    return (a, b) => {
        const own = b !== undefined || isData(a);
        return { type, data: own ? a : null, opts: { ...defaults, ...((own ? b : a) || {}) }, given: (own ? b : a) || {}, build };
    };
}

const PLACES = ['x', 'y', 'x1', 'x2', 'y1', 'y2'], NOTES = ['text', 'arrow', 'segment', 'rect'];

/** What a mark builds with: its table, its options over the figure's, and the figure's axes and theme. */
export class Env {
    constructor(fig, mark, t) {
        this.fig = fig; this.t = t; this.theme = fig.theme; this.dims = fig.dims; this.type = mark.type; this.mark = mark;
        const o = this.o = { ...mark.opts };
        // A note at a place given in numbers is one note, however many rows the figure has.
        const said = PLACES.filter((k) => mark.given[k] !== undefined);
        this.fixed = NOTES.includes(mark.type) && !mark.data && said.length > 0 && said.every((k) => typeof o[k] === 'number' || o[k] instanceof Date || (typeof o[k] === 'string' && !t.has(o[k])));
        if (this.fixed) { this.t = toTable([0]); for (const k of said) o[k] = [o[k]]; }
        // The figure's encodings are for marks that say nothing else; a mark with data of its own takes the columns that has.
        else for (const k in fig.encodings) {
            const ref = fig.encodings[k];
            if (o[k] === undefined && (!mark.data || typeof ref === 'number' || (typeof ref === 'string' && t.has(ref)))) o[k] = ref;
        }
        const c = this._color(o.color);
        this.color = c.ch; this.paint = c.css;
        this.ordinal = !!c.ch && (c.ch.kind === 'band' || (fig.axes.color || {}).type === 'ordinal');
    }
    ch(name, ref = this.o[name]) { return channel(this.t, ref, (name[0] === 'x' || name[0] === 'y') && (this.axis(name[0]).type || 'time') === 'time'); }
    /** A channel over the rows of every facet: bins are made from it, so that panels have the same. */
    whole(name) { return this.entire ? this.ch(name) : channel(this.fig.whole, this.o[name], (this.axis(name[0]).type || 'time') === 'time'); }
    /** Whether these are all the rows there are, and not one facet's, or those chosen. */
    get entire() { return this.fixed || this.fig.whole.n === this.t.n; }
    /** The categories of the colour, in the order every panel has them. */
    names() { return this._names || (this._names = [...new Set(this.entire ? this.color.values : channel(this.fig.whole, this.o.color).values)]); }
    /** Whether the colour parts the categories of an axis; `cats` are those of the `n` marks here. */
    parted(name, cats, n) {
        if (!this.color || !this.ordinal) return false;
        if (this.entire) return new Set(cats).size < n;
        if (this.o[name] == null) return this.names().length > 1;
        const c = this.whole(name).values;
        return groupBy(c.length, c, channel(this.fig.whole, this.o.color).values).size > new Set(c).size;
    }
    /** A dodge by the colour for marks with these colours. */
    dodge(colors) { const names = this.names(); return { n: names.length, i: Int32Array.from(colors, (c) => names.indexOf(c)) }; }
    need(name) {
        const c = this.ch(name);
        if (!c) throw new Error(`figure: ${this.type}() needs "${name}"`);
        return c;
    }
    axis(name) { return this.fig.axes[name] || {}; }
    transform(name) { const a = this.axis(name); return transformOf(a.type || 'linear', a); }
    _color(ref) {
        if (ref == null) return { ch: null, css: null };
        if (typeof ref === 'string' && !this.t.has(ref)) {
            if (isColor(ref)) return { ch: null, css: ref };
            throw new Error(`figure: "${ref}" is neither a column nor a colour; there are the columns ${this.t.names.join(', ') || '(none)'}`);
        }
        return { ch: channel(this.t, ref), css: null };
    }
    /** The groups a line or an area is drawn for: `z`, else a colour of categories, else all. */
    groups() {
        const z = this.o.z != null ? this.ch('z') : this.ordinal ? this.color : null;
        const dash = typeof this.o.dash === 'string' ? channel(this.t, this.o.dash) : null;
        return groupBy(this.t.n, z && z.values, dash && dash.values);
    }
    layer(kind, n, fields) {
        const o = this.o, l = { kind, n, type: this.type, color: null, tip: [], hints: {}, name: o.name || null, note: [], ...fields };
        l.style = { fill: o.fill, stroke: o.stroke, width: o.width, opacity: o.opacity, dash: Array.isArray(o.dash) ? o.dash : null, paint: this.paint, ...fields.style };
        // Dashes that go by a column, as colours do.
        if (kind === 'line' && typeof o.dash === 'string' && n === this.t.n) l.dashBy = channel(this.t, o.dash);
        l.quiet = !!(fields.quiet || o.quiet || this.fixed);
        return l;
    }
    /** The tooltip's lines for a layer that has a mark for each row. */
    tips(...names) {
        const out = [], o = this.o;
        if (o.title != null) out.push({ label: null, values: this.ch('title').values });
        for (const k of names) { const c = k === 'color' ? this.color : this.ch(k); if (c) out.push({ label: c.label || k, values: c.values, axis: k === 'color' ? 'color' : k[0] === 'x' || k[0] === 'y' ? k[0] : null }); }
        for (const k of o.tip || []) out.push({ label: k, values: this.t.column(k) });
        return out;
    }
    // Rows are the figure's: a mark with other data than the figure's has none to give.
    get linked() { return !this.fixed && !(this.mark.data && this.fig.n > 0); }
    /** The data's own row for each of a layer's marks: 'all' when they are the same. A layer without `rows` stands for no single ones. */
    source() { return this.linked ? this.t.source || 'all' : null; }
    /** The rows behind marks that sum them up: from lists of places, one for each mark, */
    behind(groups) { return this.linked ? fromGroups(this.t, groups) : null; }
    /** or from the mark of each place in the table, of `n`. */
    behindCodes(n, code) { return this.linked ? fromCodes(this.t, n, code) : null; }
    /** or as `fill(put)` says with `put(mark, place)`. */
    behindEach(n, fill) { return this.linked ? new Members(n, (add) => fill((mark, k) => add(mark, this.t.at(k)))) : null; }
}

const labelled = (ch, label) => (label ? { ...ch, label } : ch);

// --- dots -----------------------------------------------------------------------------------

/**
 * dot({ x, y, color, r, symbol, title, tip, jitter, fill, stroke, opacity })
 * `r` is a column (areas go as its values) or a radius in px. Past
 * `raster` dots (20,000) their density is drawn instead.
 */
export const dot = def('dot', (env) => {
    const { o, t } = env, x = env.ch('x'), y = env.ch('y');
    if (!x && !y) throw new Error('figure: dot() needs "x" or "y"');
    const r = o.r != null && typeof o.r !== 'number' ? env.ch('r') : null, symbol = o.symbol != null ? channel(t, o.symbol) : null;
    return [env.layer('dot', t.n, {
        x: x || band(new Array(t.n).fill('')), y: y || band(new Array(t.n).fill('')), r, color: env.color, symbol, rows: env.source(),
        style: { r: typeof o.r === 'number' ? o.r : null, jitter: o.jitter ? (o.jitter === true ? 0.6 : o.jitter) : 0, hollow: o.hollow, raster: o.raster ?? 20000 },
        tip: env.tips('x', 'y', 'color', 'r', 'symbol'), hints: { x: { pad: 0.03 }, y: { pad: 0.03 } },
    })];
});

// --- lines and areas -------------------------------------------------------------------------

/** Places in the order of x, unless told to keep the data's own. */
export function inOrder(x, idx, keep) {
    const v = x.values;
    if (keep || x.kind === 'band') return idx;
    let ok = true;
    for (let i = 1; i < idx.length && ok; i++) ok = !(v[idx[i]] < v[idx[i - 1]]);
    return ok ? idx : idx.slice().sort((a, b) => v[a] - v[b] || a - b);
}

/**
 * line({ x, y, color, z, width, dash, curve, points, reduce, sort: false })
 * `curve`: 'linear', 'smooth' (never overshoots), 'step', 'step-before',
 * 'step-after'. Rows go in the order of x; `sort: false` keeps them as given.
 */
export const line = def('line', (env) => {
    const { o, t } = env, x = env.ch('x') || number(Float64Array.from({ length: t.n }, (_, i) => i)), y = env.need('y');
    const g = env.groups();
    if (o.reduce) return summed(env, x, y, g);
    for (const [k, idx] of g) g.set(k, inOrder(x, idx, o.sort === false));
    const out = [env.layer('line', t.n, { x, y, color: env.color, z: g, rows: env.source(), style: { curve: o.curve }, tip: env.tips('x', 'y', 'color'), hints: { x: { tight: true } } })];
    if (o.points) out.push(env.layer('dot', t.n, { x, y, color: env.color, quiet: true, style: { r: typeof o.points === 'number' ? o.points : null } }));
    return out;
});

// One line through a summary of the rows at each x, with their spread.
function summed(env, x, y, groups) {
    const { o } = env, f = reducer(o.reduce), xs = [], ys = [], lo = [], hi = [], cs = [], z = new Map(), all = [];
    for (const [k, idx] of groups) {
        const at = groupBy(idx.length, pick(x.values, idx)), places = [];
        for (const v of [...at.keys()].sort((a, b) => (typeof a === 'number' ? a - b : 0))) {
            const mine = Array.from(at.get(v), (j) => idx[j]), vals = pick(y.values, mine), e = spreadOf(vals, o.band === true ? 'ci' : o.band);
            all.push(mine); places.push(xs.length); xs.push(v); ys.push(f(vals)); lo.push(e[0]); hi.push(e[1]); cs.push(env.color ? env.color.values[idx[0]] : null);
        }
        z.set(k, Int32Array.from(places));
    }
    const cx = like(x, x.kind === 'band' ? xs : Float64Array.from(xs)), cy = { ...number(ys), label: y.label && `${y.label} (${o.reduce})` }, color = env.color && like(env.color, cs);
    const tip = [{ label: x.label || 'x', values: xs, axis: 'x' }, { label: cy.label || 'y', values: ys, axis: 'y' }, ...(color ? [{ label: color.label, values: cs, axis: 'color' }] : [])];
    const out = [];
    if (o.band) out.push(env.layer('area', xs.length, { x: cx, y1: number(lo), y2: number(hi), color, z, quiet: true, style: { opacity: 0.2, curve: o.curve, dash: null }, hints: { x: { tight: true } } }));
    out.push(env.layer('line', xs.length, { x: cx, y: cy, color, z, members: env.behind(all), style: { curve: o.curve }, tip, hints: { x: { tight: true } } }));
    return out;
}

/** The ends of a spread: 'ci' (95% of the mean), 'se', 'sd', 'iqr', 'range'. */
export function spreadOf(vals, kind = 'ci') {
    const m = reducer('mean')(vals), s = reducer('deviation')(vals), n = vals.length;
    if (kind === 'range') return [reducer('min')(vals), reducer('max')(vals)];
    if (kind === 'iqr') return [reducer('p25')(vals), reducer('p75')(vals)];
    const d = kind === 'sd' ? s : (kind === 'ci' ? tFor(n) : 1) * (s / Math.sqrt(n));
    if (!['ci', 'se', 'sd'].includes(kind)) throw new Error(`figure: no spread "${kind}"; there are ci, se, sd, iqr, range`);
    return [m - d, m + d];
}
const tFor = (n) => (n < 2 ? 0 : tValue(n - 1));

/**
 * area({ x, y, color, layout, order, curve }), or a band between `y1` and `y2`.
 * Several areas are stacked: `layout` 'stack', 'normalize', 'overlay', 'wiggle', 'center'.
 */
export const area = def('area', (env) => {
    const { o, t } = env, x = env.need('x'), g = env.groups();
    for (const [k, idx] of g) g.set(k, inOrder(x, idx, false));
    const hints = { x: { tight: true } }, base = { x, color: env.color, z: g, rows: env.source() };
    if (o.y1 != null) {
        const y1 = env.ch('y1'), y2 = env.need('y2');
        return [env.layer('area', t.n, { ...base, y1, y2, style: { opacity: o.opacity ?? (o.color || o.fill ? 0.35 : 0.25), curve: o.curve, dash: null }, tip: env.tips('x', 'y1', 'y2', 'color'), hints })];
    }
    const y = env.need('y'), layout = o.layout || (g.size > 1 ? 'stack' : 'overlay');
    let y1, y2;
    if (layout === 'overlay') { y1 = new Float64Array(t.n); y2 = y.values; } else {
        const series = new Array(t.n);
        for (const [k, idx] of g) for (const i of idx) series[i] = k;
        const st = layout === 'wiggle' || layout === 'center';
        [y1, y2] = stackValues(x.values, series, y.values, { offset: layout === 'stack' ? 'zero' : layout, order: o.order || (st ? 'inside-out' : 'given') });
    }
    const say = layout === 'normalize' ? 'share' : y.label;
    if (layout === 'normalize') env.fig.suggest('y', { format: '%', domain: [0, 1] });
    if (layout === 'wiggle' || layout === 'center') env.fig.suggest('y', { hide: true });
    return [env.layer('area', t.n, {
        ...base, y1: number(y1, say), y2: number(y2, say), base: y, layout,
        style: { opacity: o.opacity ?? (layout === 'overlay' && g.size > 1 ? 0.35 : layout === 'overlay' ? 0.3 : 0.92), curve: o.curve, dash: null, top: layout === 'overlay' && o.line !== false, seam: layout !== 'overlay' },
        tip: env.tips('x', 'y', 'color'), hints: layout === 'normalize' ? { ...hints, y: { tight: true } } : hints,
    })];
});

/** ribbon({ x, y1, y2, color }): a band between two lines, as of an interval. */
export const ribbon = def('ribbon', (env) => area({}).build(env));

// --- bars ------------------------------------------------------------------------------------

/** Half the least distance between different numbers: how wide a bar at each may be. */
export function halfGap(values) {
    const s = Float64Array.from(new Set(values)).filter((v) => v === v).sort();
    let g = Infinity;
    for (let i = 1; i < s.length; i++) g = Math.min(g, s[i] - s[i - 1]);
    return g === Infinity ? 0.5 : g / 2;
}

/**
 * bar({ x, y, color, reduce: 'sum', layout, labels, inset, radius })
 * The categories may be on either axis; without a value it counts rows. Rows
 * that fall on one bar are reduced to one value. `layout` 'stack', 'dodge',
 * 'normalize' or 'overlay'. `labels` writes the values.
 */
export const bar = def('bar', (env) => {
    const { o, t } = env, cx = env.ch('x'), cy = env.ch('y');
    if (!cx && !cy) throw new Error('figure: bar() needs "x" or "y"');
    const side = o.horizontal ?? (cx && cy ? cx.kind === 'number' && cy.kind === 'band' : !cx), cat = side ? cy : cx, val = side ? cx : cy;
    const [A, V] = side ? ['y', 'x'] : ['x', 'y'];
    if (val && val.kind === 'band') throw new Error(`figure: bar() needs numbers on "${V}", and "${val.label || V}" has text`);
    const reduce = o.reduce || (val ? 'sum' : 'count'), f = reducer(reduce), color = env.color;
    const groups = [...groupBy(t.n, cat.values, color && color.values).values()], n = groups.length, firsts = groups.map((g) => g[0]);
    const v = Float64Array.from(groups, (g) => (val ? (g.length === 1 && reduce !== 'count' ? val.values[g[0]] : f(pick(val.values, g))) : g.length));
    const cats = pick(cat.values, firsts), cols = color && like(color, pick(color.values, firsts));
    const reduced = n < t.n, name = val ? (reduced ? `${val.label || V} (${reduce})` : val.label) : 'count';
    // Colours that only repeat the category stand alone: nothing to stack.
    const same = !env.parted(A, cats, n);
    const layout = same && o.layout !== 'normalize' ? 'overlay' : o.layout || 'stack';
    let a = new Float64Array(n), b = v, dodge = null;
    if (layout === 'stack' || layout === 'normalize') [a, b] = stackValues(cats, cols.values, v, { offset: layout === 'normalize' ? 'normalize' : 'zero', order: o.order, names: env.ordinal ? env.names() : [] });
    else if (layout === 'dodge') dodge = env.dodge(cols.values);
    if (layout === 'normalize') env.fig.suggest(V, { format: '%', domain: [0, 1] });
    const isBand = cat.kind === 'band' || env.axis(A).type === 'band', l = { color: cols, dodge, values: v, reduced: reduced ? reduce : null };
    l[V + '1'] = number(a, layout === 'normalize' ? 'share' : name); l[V + '2'] = number(b, layout === 'normalize' ? 'share' : name);
    if (isBand) l[A] = like(cat, cats);
    else { const h = halfGap(cats) * (1 - (env.axis(A).padding ?? 0.2)); l[A + '1'] = like(cat, Float64Array.from(cats, (c) => c - h)); l[A + '2'] = like(cat, Float64Array.from(cats, (c) => c + h)); l.at = { axis: A, ...like(cat, cats) }; }
    if (env.axis(A).order === 'value' || o.sort === 'value') env.fig.suggest(A, { domain: byTotal(cats, v, env.axis(A).domain) });
    const tip = [{ label: cat.label || A, values: cats, axis: A }, { label: name || V, values: v, axis: V }];
    if (cols && !same) tip.push({ label: cols.label, values: cols.values, axis: 'color' });
    const out = [env.layer('rect', n, { ...l, tip, bar: V, layout, style: { inset: o.inset ?? 0, radius: o.radius ?? 1.5, seam: layout === 'stack' || layout === 'normalize' }, hints: { [A]: { band: isBand, tight: !isBand }, [V]: layout === 'normalize' ? { tight: true } : {} }, rows: n === t.n ? env.source() : null, members: n === t.n ? null : env.behind(groups) })];
    if (o.labels) out.push(env.layer('barlabel', n, { ...l, tip: [], bar: V, layout, quiet: true, style: { format: typeof o.labels === 'boolean' ? null : o.labels, inset: o.inset ?? 0 } }));
    return out;
});

function byTotal(cats, v, given) {
    if (given) return given;
    const sum = new Map();
    cats.forEach((c, i) => sum.set(c, (sum.get(c) || 0) + (v[i] || 0)));
    return [...sum.keys()].sort((a, b) => sum.get(b) - sum.get(a));
}

/** rect({ x1, x2, y1, y2, color }), or bands of `x` and `y`. A side left out goes to the frame's edge. */
export const rect = def('rect', (env) => {
    const l = {};
    for (const k of ['x', 'x1', 'x2', 'y', 'y1', 'y2']) { const c = env.ch(k); if (c) l[k] = c; }
    return [env.layer('rect', env.t.n, { ...l, color: env.color, rows: env.source(), style: { inset: env.o.inset ?? 0, radius: env.o.radius ?? 0 }, tip: env.tips('x', 'x1', 'x2', 'y', 'y1', 'y2', 'color'), hints: { x: { tight: true, band: !!l.x && !l.x1 }, y: { tight: true, band: !!l.y && !l.y1 } } })];
});

/**
 * cell({ x, y, color, reduce: 'mean', labels }): a heatmap of categories. Rows
 * that share a cell are reduced; without `color` they are counted.
 */
export const cell = def('cell', (env) => {
    const { o, t, color } = env, x = env.need('x'), y = env.need('y');
    const groups = [...groupBy(t.n, x.values, y.values).values()], n = groups.length, firsts = groups.map((g) => g[0]);
    const f = reducer(o.reduce || (color ? 'mean' : 'count'));
    const v = color && color.kind === 'band' ? pick(color.values, firsts) : Float64Array.from(groups, (g) => (color ? (g.length === 1 ? color.values[g[0]] : f(pick(color.values, g))) : g.length));
    const c = color ? like(color, v) : number(v, 'count');
    const l = { x: like(x, pick(x.values, firsts)), y: like(y, pick(y.values, firsts)), color: c };
    const tip = [{ label: x.label || 'x', values: l.x.values, axis: 'x' }, { label: y.label || 'y', values: l.y.values, axis: 'y' }, { label: c.label || 'value', values: v, axis: 'color' }];
    const hints = { x: { band: true }, y: { band: true } }, out = [env.layer('rect', n, { ...l, tip, cell: true, members: env.behind(groups), style: { inset: o.inset ?? 0.5, radius: o.radius ?? 0 }, hints })];
    env.fig.suggest('x', { padding: 0 }); env.fig.suggest('y', { padding: 0 });
    if (o.labels) out.push(env.layer('text', n, { x: l.x, y: l.y, text: { values: v }, over: c, quiet: true, style: { format: o.labels === true ? null : o.labels, paint: null, fill: null }, hints }));
    return out;
});

// --- rules, ticks, segments --------------------------------------------------------------------

/**
 * rule({ x }) or rule({ y }): a line across the frame, a number or one for
 * each row, with `label`; with `y1` and `y2` (or `x1`, `x2`) only between those.
 */
export const rule = def('rule', (env) => {
    const { o } = env;
    let { t } = env;
    const own = ['x', 'y', 'x1', 'x2', 'y1', 'y2'].filter((k) => env.mark.given[k] !== undefined);
    if (!own.length) throw new Error('figure: rule() needs "x" or "y"');
    // A rule at a number is one rule, however many rows the figure has.
    const fixed = own.every((k) => typeof o[k] === 'number' || o[k] instanceof Date || (typeof o[k] === 'string' && !t.has(o[k])) || Array.isArray(o[k]));
    if (fixed) t = toTable(Array.from({ length: Math.max(1, ...own.map((k) => (Array.isArray(o[k]) ? o[k].length : 1))) }, () => 0));
    const l = {};
    for (const k of own) l[k] = fixed ? channel(t, Array.isArray(o[k]) ? o[k] : new Array(t.n).fill(o[k]), true) : env.ch(k);
    for (const k in l) if (fixed) l[k].label = null;
    const color = fixed ? null : env.color;
    const out = [env.layer('rule', t.n, { ...l, color, quiet: o.quiet ?? fixed, reference: fixed, style: { width: o.width, dash: Array.isArray(o.dash) ? o.dash : fixed ? [4, 3] : null }, tip: fixed ? [] : env.tips(...own, 'color') })];
    if (o.label) out[0].label = o.label;
    return out;
});

/** tick({ x, y }): a short stroke for each row, as in a strip plot. */
export const tick = def('tick', (env) => {
    const x = env.need('x'), y = env.ch('y');
    return [env.layer('tick', env.t.n, { x, y: y || band(new Array(env.t.n).fill('')), color: env.color, rows: env.source(), style: { length: env.o.length || 0.6 }, tip: env.tips('x', 'y', 'color'), hints: { x: { pad: 0.02 } } })];
});

/** segment({ x1, y1, x2, y2, color, width }): a straight stroke from place to place; `curve` bends it. */
export const segment = def('segment', (env) => [env.layer('link', env.t.n, { x1: env.need('x1'), y1: env.need('y1'), x2: env.need('x2'), y2: env.need('y2'), color: env.color, rows: env.source(), style: { bend: env.o.curve === true ? 0.2 : env.o.curve || 0 }, tip: env.tips('x1', 'y1', 'x2', 'y2', 'color') })]);

/** arrow({ x1, y1, x2, y2, text }): a segment with a head at its second end, and a note at its first. */
export const arrow = def('arrow', (env) => {
    const l = segment({}).build(env)[0];
    l.style.head = env.o.head || 1; l.style.gap = env.o.gap ?? 4;
    const out = [l];
    if (env.o.text != null) out.push(env.layer('text', env.t.n, { x: l.x1, y: l.y1, text: textOf(env), quiet: true, style: { away: [l.x2, l.y2], halo: true, free: true } }));
    return out;
});

/** errorbar({ x, y1, y2 }) (or y, x1, x2), or from the rows themselves: { x, y, spread: 'ci' | 'se' | 'sd' | 'iqr' | 'range' }, with a dot at the mean. */
export const errorbar = def('errorbar', (env) => {
    const { o, t, color } = env, side = o.x1 != null || (o.x != null && o.y != null && env.ch('x').kind === 'number' && env.ch('y').kind === 'band'), [A, V] = side ? ['y', 'x'] : ['x', 'y'];
    const cat = env.need(A), hints = { [V]: { pad: 0.03 } };
    if (o[V + '1'] != null) {
        const out = [env.layer('errorbar', t.n, { [A]: cat, [V + '1']: env.need(V + '1'), [V + '2']: env.need(V + '2'), color, style: { cap: o.cap ?? 1 }, tip: env.tips(A, V, V + '1', V + '2', 'color'), hints })];
        if (o[V] != null) out.push(env.layer('dot', t.n, { [A]: cat, [V]: env.ch(V), color, quiet: true, style: {}, hints }));
        return out;
    }
    const val = env.need(V), kind = o.spread || 'ci', groups = [...groupBy(t.n, cat.values, color && color.values).values()], first = groups.map((g) => g[0]);
    const vals = groups.map((g) => pick(val.values, g)), ends = vals.map((v) => spreadOf(v, kind)), mid = Float64Array.from(vals, reducer('mean'));
    const c = like(cat, pick(cat.values, first)), cs = color && like(color, pick(color.values, first)), n = groups.length;
    const dodge = c.kind === 'band' && env.parted(A, c.values, n) ? env.dodge(cs.values) : null;
    const lo = number(ends.map((e) => e[0]), val.label), hi = number(ends.map((e) => e[1]), val.label);
    const says = { ci: '95% interval', se: 'standard error', sd: 'standard deviation', iqr: 'middle half', range: 'range' }[kind];
    const tip = [{ label: cat.label || A, values: c.values, axis: A }, { label: `mean ${val.label || V}`, values: mid, axis: V }, { label: `${says}, from`, values: lo.values, axis: V }, { label: 'to', values: hi.values, axis: V }, { label: 'rows', values: groups.map((g) => g.length) }];
    return [env.layer('errorbar', n, { [A]: c, [V + '1']: lo, [V + '2']: hi, color: cs, dodge, quiet: true, style: { cap: o.cap ?? 1 }, hints }),
        env.layer('dot', n, { [A]: c, [V]: labelled(number(mid), val.label), color: cs, dodge, members: env.behind(groups), tip, style: {}, hints, note: [`Bars show the ${says}${kind === 'ci' ? ' of the mean' : ''}.`] })];
});

// --- text ----------------------------------------------------------------------------------------

function textOf(env) {
    const r = env.o.text;
    return typeof r === 'string' && !env.t.has(r) ? { values: new Array(env.t.n).fill(r) } : { values: channel(env.t, r).values };
}

/**
 * text({ x, y, text, color, priority }): labels beside their points, moved so
 * that none lies on another; what finds no room is left out, the lowest
 * `priority` first, and check() says how many. `free: true` puts each just
 * where it is said to be, with `anchor` and `dy`.
 */
export const text = def('text', (env) => {
    const { o, t } = env, x = env.need('x'), y = env.need('y'), p = o.priority != null ? channel(t, o.priority) : null;
    return [env.layer('text', t.n, { x, y, text: textOf(env), color: env.color, priority: p, quiet: true, style: { free: o.free, anchor: o.anchor, dx: o.dx || 0, dy: o.dy || 0, size: o.size, weight: o.weight, format: o.format, halo: o.halo ?? true, rotate: o.rotate }, hints: { x: { pad: 0.03 }, y: { pad: 0.03 } } })];
});
