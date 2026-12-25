// lib/figure/plot.js — from a figure's spec to a drawing. `prepare` reads the
// data and builds every mark's layers, once; `compose` trains the scales,
// measures, lays out and draws, for a size and a view (index.js calls it again
// for each zoom, and for output).

import { channel, groupBy, isList, toTable } from "./data.js";
import { colorScale, natural, positionScale, sizeScale, symbolScale } from "./scales.js";
import { drawGrid, drawXAxis, drawYAxis, legend, xTicks, yTicks } from "./guides.js";
import { drawLayer, Panel, settleLabels } from "./draw.js";
import { sizeOf, themeOf } from "./theme.js";
import { clip, spread, textHeight, textWidth, wrap } from "./text.js";
import { timeText } from "./time.js";
import { fold } from "./transforms.js";
import { Env, bar, cell, dot, line } from "./marks.js";
import { box, histogram, strip } from "./stats.js";

const CHANNELS = ['x', 'y', 'color', 'r', 'symbol', 'z', 'x1', 'x2', 'y1', 'y2', 'text', 'title', 'tip', 'dash'];
const SCALED = ['x', 'y', 'color', 'r', 'symbol'];
const SPEC = [...CHANNELS, 'marks', 'mark', 'subtitle', 'caption', 'alt', 'size', 'width', 'height', 'text', 'theme', 'facet', 'legend', 'labels', 'equal', 'insets', 'panels', 'columns', 'letters', 'notes', 'grid', 'data'];

// `x: { value: 'mass', label: 'Mass (g)', type: 'log' }` is an encoding and its scale's options together.
function split(v) {
    if (v && typeof v === 'object' && !isList(v) && !(v instanceof Date) && !(v.values && v.kind)) {
        const { value, ...o } = v;
        return { ref: value, o };
    }
    return { ref: v, o: {} };
}

/** Reads the data and builds the layers. */
/** `y: ['Bakery', 'Café']`, or x: several columns on one axis, each a series of its own colour. Null for any other spec. */
function columnsNamed(t, spec) {
    for (const axis of ['y', 'x']) {
        const { ref, o } = split(spec[axis]);
        if (!Array.isArray(ref) || !ref.length || !ref.every((k) => typeof k === 'string' && t.has(k)) || new Set(ref).size < ref.length) continue;
        const free = (k) => { while (t.has(k) && !ref.includes(k)) k += ' '; return k; }, key = free('series'), value = free('value');
        const data = fold(t, ref, { key, value });
        return { axis, source: t, data, spec: { ...spec, [axis]: { label: '', ...o, value }, color: spec.color ?? { value: key, label: '' } } };
    }
    return null;
}

export function prepare(data, spec = {}) {
    for (const k in spec) if (!SPEC.includes(k)) throw new Error(`figure: no option "${k}"; there are ${SPEC.filter((s) => s !== 'data').join(', ')}`);
    const size = sizeOf(spec), theme = themeOf(spec.theme, size), P = { spec, size, theme, axes: {}, sugg: {}, encodings: {}, notes: [], cells: [], insets: [] };
    if (spec.panels) {
        P.parts = spec.panels.map((s) => prepare(s.data ?? data, { size: spec.size, theme: spec.theme, text: spec.text, ...s }));
        return P;
    }
    const several = columnsNamed(toTable(data), spec);
    if (several) {
        P.source = several.source; P.several = several.axis;
        P.spec = spec = several.spec; data = several.data;
    }
    const t = P.table = toTable(data);
    // On a figure `title` is its heading; marks take theirs for the tooltip.
    for (const k of CHANNELS) if (k !== 'title' && k !== 'text' && spec[k] !== undefined) {
        const { ref, o } = SCALED.includes(k) ? split(spec[k]) : { ref: spec[k], o: {} };
        if (ref !== undefined) P.encodings[k] = ref;
        P.axes[k] = o;
    }
    let marks = spec.marks ? [spec.marks].flat(Infinity).filter(Boolean) : null;
    if (!marks) marks = [spec.mark ? named(spec.mark) : choose(t, P)];
    P.marks = marks;
    const facet = facets(t, spec.facet);
    P.facet = facet;
    for (const c of facet.cells) {
        const own = { ...c, layers: [], made: [] };
        for (const m of marks) {
            const base = m.data ? toTable(m.data) : t;
            const tab = c.test ? within(base, facet, c) : base;
            const fig = { theme, whole: base, n: t.n, dims: { w: Math.max(80, (size.width - size.text * 6) / facet.cols), h: Math.max(60, (size.height - size.text * 7) / facet.rows) }, encodings: P.encodings, axes: P.axes, suggest: (a, o) => { P.sugg[a] = { ...o, ...P.sugg[a] }; } };
            const layers = m.build(new Env(fig, m, tab));
            own.layers.push(...layers); own.made.push({ m, fig, tab, layers });
        }
        P.cells.push(own);
    }
    P.layers = P.cells.flatMap((c) => c.layers);
    P.own = P.layers.length > 0 && P.layers.every((l) => l.kind === 'own');
    train(P);
    // An inset is a figure with `at: [x, y, w, h]`, in parts of the first panel's frame.
    for (const { at = [0.62, 0.04, 0.36, 0.38], data: d, ...rest } of spec.insets || []) P.insets.push({ at, P: prepare(d ?? data, { theme: spec.theme, text: size.text * 0.85, size: spec.size, ...rest }) });
    return P;
}

/**
 * The marks of a drawn panel that sum rows up, made again from some of its rows
 * (a Set) on the same scales, bins and places: `{ items, layers }`, the items
 * and the layers they stand for.
 */
export function partOf({ cell, p }, rows) {
    const layers = [], stood = new Set();
    for (const { m, fig, tab, layers: whole } of cell.made) {
        if (!whole.some((l) => l.members && l.kind !== 'own')) continue;
        for (const l of whole) stood.add(l);
        const idx = [];
        for (let i = 0; i < tab.n; i++) if (rows.has(tab.at(i))) idx.push(i);
        if (idx.length) layers.push(...m.build(new Env({ ...fig, suggest() {} }, m, tab.take(idx))).filter((l) => l.kind !== 'text' && l.kind !== 'barlabel'));
    }
    const q = new Panel(p.box, p.theme, p.scales);
    q.layers = layers;
    for (const l of layers) drawLayer(l, q);
    return { items: q.items, layers: stood };
}

const NAMED = {};
/** Lets `mark: 'line'` name a mark; index.js registers them all. */
export function register(marks) { Object.assign(NAMED, marks); }
function named(m) {
    if (typeof m !== 'string') return m;
    if (!NAMED[m]) throw new Error(`figure: no mark "${m}"; there are ${Object.keys(NAMED).join(', ')}`);
    return NAMED[m]();
}

/** The mark that suits the data when the spec names none; it also picks the columns when the spec has none. */
function choose(t, P) {
    const e = P.encodings;
    if (e.x == null && e.y == null) {
        if (!t.names.length) throw new Error('figure: there is no data to show');
        const kinds = t.names.map((n) => [n, channel(t, n, true)]).filter(([n]) => n !== 'index' || t.names.length > 2), get = (k) => kinds.filter(([, c]) => c.kind === k).map(([n]) => n);
        const times = get('time'), bands = get('band'), nums = get('number');
        if (t.names.includes('value') && t.names.includes('index') && t.names.length === 2) { if (kinds[0][1].kind === 'number') { e.x = 'index'; e.y = 'value'; return line(); } e.x = 'value'; }
        else if (times.length && nums.length) { e.x = times[0]; e.y = nums[0]; if (bands.length && e.color == null) e.color = bands[0]; }
        else if (bands.length && nums.length) { e.x = bands[0]; e.y = nums[0]; }
        else if (nums.length > 1) { e.x = nums[0]; e.y = nums[1]; }
        else e.x = nums[0] || bands[0] || times[0];
    }
    const x = channel(t, e.x, true), y = channel(t, e.y, true), typed = (a, c) => (c && (P.axes[a] || {}).type === 'band' ? 'band' : c && c.kind);
    const kx = typed('x', x), ky = typed('y', y);
    if (!y) return kx === 'band' ? bar() : histogram();
    if (!x) return ky === 'band' ? bar() : line();
    if (kx === 'band' && ky === 'band') return cell();
    if (kx === 'band' || ky === 'band') {
        const cat = kx === 'band' ? x : y, color = e.color != null && typeof e.color === 'string' && t.has(e.color) ? channel(t, e.color) : null;
        const per = t.n / groupBy(t.n, cat.values, color && color.kind === 'band' && color.values).size;
        return per <= 1.0001 ? bar() : per < 12 ? strip() : box();
    }
    if (kx === 'time') {
        // Rows one after another are a line; many at each time are dots.
        const c = typeof e.color === 'string' && t.has(e.color) ? channel(t, e.color) : null, groups = groupBy(t.n, c && c.kind === 'band' && c.values);
        let distinct = 0;
        for (const g of groups.values()) distinct += new Set(Array.from(g, (i) => x.values[i])).size;
        return distinct > t.n * 0.9 ? line() : dot();
    }
    return e.x === 'index' ? line() : dot();
}

// --- facets ------------------------------------------------------------------------------------

function facets(t, f) {
    if (f == null) return { cells: [{ col: 0, row: 0 }], cols: 1, rows: 1, kind: null, free: '' };
    const o = typeof f === 'object' && !isList(f) ? f : { wrap: f };
    const dom = (ref) => {
        const c = channel(t, ref), v = [...new Set(c.values)].filter((x) => x != null && x === x);
        if (o.order) v.sort((a, b) => (Array.isArray(o.order) ? o.order.indexOf(a) - o.order.indexOf(b) : natural(a, b))); else if (c.kind !== 'band') v.sort((a, b) => a - b);
        return { v, text: (x) => (c.kind === 'time' ? timeText(x, 86400000 * 28, 'UTC') : typeof x === 'number' ? `${c.label ? c.label + ' ' : ''}${x}` : String(x)) };
    };
    const out = { free: o.free === true ? 'xy' : o.free || '', x: null, y: null, cells: [] };
    if (o.wrap != null) {
        const d = dom(o.wrap), n = Math.max(1, d.v.length);
        out.kind = 'wrap'; out.x = o.wrap; out.cols = Math.min(n, o.columns || (n <= 3 ? n : n === 4 ? 2 : Math.ceil(Math.sqrt(n * 1.3)))); out.rows = Math.ceil(n / out.cols);
        d.v.forEach((v, i) => out.cells.push({ fx: v, name: d.text(v), col: i % out.cols, row: Math.floor(i / out.cols), test: true }));
    } else {
        const dx = o.x != null ? dom(o.x) : null, dy = o.y != null ? dom(o.y) : null;
        if (!dx && !dy) throw new Error('figure: facet needs a column, or { x, y }, or { wrap }');
        out.kind = 'grid'; out.x = o.x; out.y = o.y; out.cols = dx ? dx.v.length : 1; out.rows = dy ? dy.v.length : 1;
        for (let r = 0; r < out.rows; r++) for (let c = 0; c < out.cols; c++) out.cells.push({ fx: dx ? dx.v[c] : null, fy: dy ? dy.v[r] : null, col: c, row: r, test: true, colName: dx ? dx.text(dx.v[c]) : null, rowName: dy ? dy.text(dy.v[r]) : null, name: [dx && dx.text(dx.v[c]), dy && dy.text(dy.v[r])].filter(Boolean).join(', ') });
    }
    if (out.cells.length > 60) throw new Error(`figure: ${out.cells.length} facets are too many to read; facet by a column with fewer values`);
    return out;
}

// The rows of one facet. A table without the facet's column goes in every one.
function within(t, f, c) {
    const col = (ref) => { if (ref == null || (typeof ref === 'string' && !t.has(ref))) return null; return channel(t, ref).values; };
    const a = col(f.x), b = col(f.y), idx = [];
    if (!a && !b) return t;
    for (let i = 0; i < t.n; i++) if ((!a || a[i] === c.fx) && (!b || b[i] === c.fy)) idx.push(i);
    return t.take(idx);
}

// --- scales shared by the whole figure ------------------------------------------------------------

const PATTERNS = [null, [4, 2.2], [1, 1.6], [6, 1.8, 1, 1.8]];

function train(P) {
    const L = P.layers, th = P.theme, opt = P.axes.color || {}, chans = L.filter((l) => l.color).map((l) => l.color);
    const forced = opt.type === 'ordinal', bands = chans.filter((c) => c.kind === 'band' || forced), nums = forced ? [] : chans.filter((c) => c.kind !== 'band');
    const sc = P.scales = { color: null, heat: null, r: null, symbol: null, dash: null };
    // A column of categories and one of numbers in one figure have a scale each.
    const both = bands.length && nums.length, named = typeof opt.scheme === 'string' && opt.scheme !== 'categorical';
    if (bands.length) sc.color = colorScale(bands, { ...opt, ...(both && named ? { scheme: undefined } : {}), type: 'ordinal' }, th);
    if (nums.length) {
        const o = { ...opt, ...(both && !named ? { scheme: undefined, domain: undefined } : {}) };
        if (o.type === 'ordinal') delete o.type;
        if (nums.some((c) => c.kind === 'time') && !o.format) o.format = (v) => timeText(v, 86400000);
        sc.heat = colorScale(nums, o, th);
    }
    const rs = L.filter((l) => l.r).map((l) => l.r), ss = L.filter((l) => l.symbol).map((l) => l.symbol), ds = L.filter((l) => l.dashBy).map((l) => l.dashBy);
    if (rs.length) sc.r = sizeScale(rs, { max: th.size * 4.5, ...P.axes.r }, th);
    if (ss.length) sc.symbol = symbolScale(ss, P.axes.symbol || {});
    if (ds.length) { const dom = [...new Set(ds.flatMap((c) => Array.from(c.values)))]; sc.dash = { domain: dom, map: (v) => { const p = PATTERNS[Math.max(0, dom.indexOf(v)) % PATTERNS.length]; return p && p.map((k) => k * th.line); } }; }
}

/** One axis's options: what the marks suggest under what the spec says. */
export const axisOptions = (P, a) => ({ ...P.sugg[a], ...P.axes[a] });

const channelsOf = (layers, a) => layers.flatMap((l) => [l[a], l[a + '1'], l[a + '2']].filter(Boolean));

// A scale is trained on every panel and at every zoom, so what it needs of the data is kept: its ends, or its categories.
function summary(P, a, cell) {
    const key = a + (cell ? P.cells.indexOf(cell) : ''), kept = P.kept || (P.kept = new Map());
    if (kept.has(key)) return kept.get(key);
    const layers = (cell ? cell.layers : P.layers).filter((l) => l.kind !== 'own'), chans = channelsOf(layers, a), o = axisOptions(P, a), loud = layers.some((l) => !l.quiet) ? layers.filter((l) => !l.quiet) : layers;
    const get = (l) => l.hints[a] || {}, hints = { band: layers.some((l) => get(l).band), pad: Math.max(0, ...loud.map((l) => get(l).pad || 0)) };
    hints.tight = !hints.pad && loud.some((l) => get(l).tight);
    const band = o.type === 'band' || (!o.type && (hints.band || chans.some((c) => c.kind === 'band'))), out = [];
    let dropped = 0, none = 0;
    for (const c of chans) {
        if (band) { out.push({ ...c, values: [...new Set(c.values)] }); continue; }
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < c.values.length; i++) { const v = c.values[i]; if (v !== v || v == null) { none++; continue; } if (o.type === 'log' && v <= 0) { dropped++; continue; } if (v < lo && v > -Infinity) lo = v; if (v > hi && v < Infinity) hi = v; }
        out.push({ ...c, values: lo <= hi ? [lo, hi] : [] });
    }
    const s = { chans: out, hints, dropped, none, any: chans.length > 0, label: labelOf(P, loud, layers, a) };
    kept.set(key, s);
    return s;
}

function labelOf(P, loud, layers, a) {
    const own = P.axes[a] && P.axes[a].label;
    if (own !== undefined) return own;
    for (const l of [...loud, ...layers]) for (const c of [l[a + '2'], l[a], l[a + '1'], l.at && l.at.axis === a ? l.at : null]) if (c && c.label) return c.label;
    return null;
}

function scaleFor(P, a, cell, view) {
    const free = P.facet.free.includes(a), m = summary(P, a, free ? cell : null);
    if (!m.any) return null;
    const o = axisOptions(P, a), v = view && view[a];
    const s = positionScale(m.chans, v ? { ...o, domain: v } : o, m.hints);
    s.dropped = m.dropped; s.label = m.label;
    if (v) s.zoomed = true;
    return s;
}

// --- layout ------------------------------------------------------------------------------------------

/**
 * Draws a prepared figure into a box: `{ items, panels, notes, width, height }`.
 * `o.view` has the domains zoomed to, `{ x, y }`, and for 3D the camera's
 * `turn` and `tilt` in degrees and how `near` it is (1 shows all).
 */
export function compose(P, F = { x: 0, y: 0, w: P.size.width, h: P.size.height }, o = {}) {
    const th = P.theme, T = th.text, spec = P.spec, out = { P, items: [], panels: [], notes: [], width: F.w, height: F.h, box: F, direct: false }, add = (it) => { out.items.push(it); return it; };
    const pad = o.inset ? T * 0.5 : T, x0 = F.x + pad, W = F.w - 2 * pad;
    let top = F.y + pad * 0.8, bottom = F.y + F.h - pad * 0.7;
    const block = (text, size, weight, fill, role, lead = 0) => {
        const s = wrap(text, W - lead, size, weight);
        add({ k: 'text', role, x: x0 + lead, y: top, text: s, size, weight, fill, base: 'top' });
        top += textHeight(s, size) + size * 0.35;
    };
    let lead = 0;
    if (o.letter) { add({ k: 'text', role: 'title', x: x0, y: top, text: o.letter, size: T * 1.25, weight: 700, fill: th.ink, base: 'top' }); lead = T * 1.6; if (!spec.title) top += T * 1.5; }
    if (spec.title) block(spec.title, T * (o.inset ? 1 : o.letter ? 1.15 : 1.35), 600, th.ink, 'title', lead);
    if (spec.subtitle) block(spec.subtitle, T, 400, th.muted, 'title', lead);
    if (spec.title || spec.subtitle) top += T * 0.35;
    const said = [spec.caption, ...(spec.notes ? autoNotes(P) : [])].filter(Boolean).join(' ');
    if (said) {
        const s = wrap(said, W, T * 0.88);
        bottom -= textHeight(s, T * 0.88);
        add({ k: 'text', role: 'caption', x: x0, y: bottom, text: s, size: T * 0.88, fill: th.muted, base: 'top' });
        bottom -= T * 0.6;
    }
    if (P.parts) return tiled(P, out, { x: F.x, y: top - T * 0.4, w: F.w, h: bottom - top + T * 0.4 }, o.view);

    // Names at the lines' ends take the legend's place when they fit.
    const direct = o.direct !== false && spec.labels !== false && spec.legend !== true && wantsEnds(P), names = direct ? P.scales.color.domain.map(P.scales.color.text) : [], endsW = direct ? Math.max(...names.map((n) => textWidth(n, T * 0.95, 500))) + T * 0.7 : 0;
    if (direct && endsW > F.w * 0.28) return compose(P, F, { ...o, direct: false });
    const byAxis = namedByAxis(P), key = spec.legend === false ? null : legend(P.layers, P.scales, W, th, P.axes, direct || byAxis);
    if (key) { key.draw(add, x0, top); top += key.h; }

    const fc = P.facet, box = { x: x0, y: top, w: W, h: bottom - top };
    if (P.own) frames(P, out, box, o.view);
    else if (!axes(P, out, box, { ...o, endsW, direct, F })) return compose(P, F, { ...o, direct: false });
    insets(P, out);
    if (Math.min(...out.panels.map((p) => Math.min(p.box.w, p.box.h))) < T * 4) out.notes.push({ kind: 'cramped', where: fc.kind ? 'its panels' : 'its frame' });
    return out;
}

const autoNotes = (P) => [...new Set(P.parts ? [] : P.layers.flatMap((l) => l.note || []))];

function wantsEnds(P) {
    const s = P.scales.color;
    if (!s || P.cells.length > 1 || s.domain.length < 2 || s.domain.length > 20) return false;
    const colored = P.layers.filter((l) => l.color && l.color.kind === 'band');
    return colored.some((l) => l.kind === 'line' && !l.quiet || l.kind === 'area' && !l.quiet && l.layout && l.layout !== 'overlay') && colored.every((l) => l.kind === 'line' || l.kind === 'area' || l.quiet);
}

/** Whether every colour only repeats the categories of an axis. */
function namedByAxis(P) {
    const colored = P.layers.filter((l) => l.color && l.color.kind === 'band' && l.legend !== false);
    return colored.length > 0 && colored.every((l) => l.color.label && ['x', 'y'].some((a) => l[a] && l[a].kind === 'band' && l[a].label === l.color.label));
}

/** The panels of the facets, for marks without axes. */
function frames(P, out, box, view) {
    const fc = P.facet, th = P.theme, T = th.text, gap = T * 1.2, head = fc.kind ? T * 1.6 : 0, w = (box.w - gap * (fc.cols - 1)) / fc.cols, h = (box.h - gap * (fc.rows - 1)) / fc.rows;
    for (const c of P.cells) {
        const b = { x: box.x + c.col * (w + gap), y: box.y + c.row * (h + gap) + head, w, h: h - head };
        if (head) out.items.push({ k: 'text', role: 'title', x: b.x, y: b.y - T * 0.5, text: clip(c.name, w, T, 600), size: T, weight: 600, fill: th.ink, base: 'bottom' });
        const p = new Panel(b, th, P.scales);
        p.view = view || null;
        finish(P, out, c, p, !!view && view.near > 1);
    }
}

function finish(P, out, c, p, clipped) {
    p.layers = c.layers;
    for (const l of c.layers) drawLayer(l, p);
    const marks = p.drawn = p.items;
    out.items.push(...(clipped ? [{ k: 'group', items: marks, clip: [p.box.x, p.box.y, p.box.w, p.box.h] }] : marks));
    p.items = [];
    settleLabels(p);
    out.items.push(...p.items);
    out.notes.push(...p.notes);
    out.panels.push({ box: p.box, x: p.x || null, y: p.y || null, targets: p.targets, cell: c, P, clipped, cloud: c.layers.some((l) => l.asCloud), p });
}

/** The panels with their axes. False when names at the lines' ends do not fit after all. */
function axes(P, out, B, o) {
    const th = P.theme, T = th.text, fc = P.facet, add = (it) => out.items.push(it), ox = axisOptions(P, 'x'), oy = axisOptions(P, 'y'), sets = P.cells.map((c) => ({ c, x: scaleFor(P, 'x', c, o.view) || blank(), y: scaleFor(P, 'y', c, o.view) || blank() }));
    const freeX = fc.free.includes('x'), freeY = fc.free.includes('y'), shared = (a) => { const s = sets.find((q) => q[a].label); return s ? s[a].label : null; };
    const xl = ox.hide ? null : shared('x'), yl = oy.hide ? null : shared('y');
    // Ridges stand taller than their band: the first needs room above it.
    const ridge = Math.max(0, ...P.layers.filter((l) => l.mode === 'up').map((l) => (l.overlap - 1) / (l.n + l.overlap - 1))) * B.h * 0.85;
    const size = T * 0.95, yTitle = yl ? wrap(yl, B.w, size) : null, headY = (yTitle ? textHeight(yTitle, size) + T * 0.55 : T * 0.4) + ridge;
    const xTitle = xl ? wrap(xl, B.w * 0.9, size) : null, footX = xTitle ? textHeight(xTitle, size) + T * 0.45 : 0;
    const wrapHead = fc.kind === 'wrap' ? T * 1.55 : 0, colHead = fc.kind === 'grid' && fc.x != null ? T * 1.55 : 0, rowW = fc.kind === 'grid' && fc.y != null ? Math.min(B.w * 0.18, Math.max(...P.cells.map((c) => textWidth(c.rowName, T, 600))) + T * 0.6) : 0;
    const under = (c) => P.cells.some((d) => d.col === c.col && d.row === c.row + 1);
    let ml = T * 3, mr = o.endsW + rowW, mb = T * 1.6, out_ = 0, frame;
    // Between panels there is room for the last number under one and the first under the next.
    const gapX = () => Math.max(freeY ? ml + T * 0.6 : T * 1.1, out_), gapY = () => (freeX ? mb + T * 0.4 : T * 0.9) + wrapHead;
    // Ticks need the frame, and the frame the ticks' sizes: three rounds settle it.
    for (let round = 0; round < 3; round++) {
        frame = { x: B.x + ml, y: B.y + headY + colHead + wrapHead, w: Math.max(T * 2, B.w - ml - mr), h: Math.max(T * 2, B.h - headY - colHead - wrapHead - mb - footX) };
        let w = (frame.w - gapX() * (fc.cols - 1)) / fc.cols, h = (frame.h - gapY() * (fc.rows - 1)) / fc.rows, yw = 0, xh = 0, l = 0, r = 0, L = 0, R = 0;
        // The same pixels to a unit both ways: the frames give up what they do not need. A zoom keeps them as they are.
        if (P.spec.equal) {
            const need = sets.map(({ c }) => [scaleFor(P, 'x', c), scaleFor(P, 'y', c)]).filter(([a, b]) => a && b && a.type !== 'band' && b.type !== 'band').map((q) => q.map((s) => Math.abs(s.fwd(s.domain[1]) - s.fwd(s.domain[0]))));
            if (need.length) { const dx = Math.max(...need.map((q) => q[0])), dy = Math.max(...need.map((q) => q[1])), k = Math.min(w / dx, h / dy); if (k > 0 && k < Infinity) { w = dx * k; h = dy * k; } }
            frame.w = w * fc.cols + gapX() * (fc.cols - 1); frame.h = h * fc.rows + gapY() * (fc.rows - 1);
        }
        for (const s of sets) {
            s.box = { x: frame.x + s.c.col * (w + gapX()), y: frame.y + s.c.row * (h + gapY()), w: Math.max(4, w), h: Math.max(4, h) };
            s.x.setRange(s.box.x, s.box.x + s.box.w); s.y.setRange(s.box.y + s.box.h, s.box.y);
            if (s.y.type === 'band') { s.y.setRange(s.box.y, s.box.y + s.box.h); }
            if (P.spec.equal && s.x.k && s.y.k) level(s);
            s.tx = ox.hide ? { at: [], labels: [], h: 0, left: 0, right: 0, size: T } : xTicks(s.x, s.box.w, th, B.h);
            s.ty = oy.hide ? { at: [], labels: [], w: 0, size: T } : yTicks(s.y, s.box.h, B.w * 0.34, th);
            if (s.c.col === 0 || freeY) yw = Math.max(yw, s.ty.w);
            xh = Math.max(xh, s.tx.h);
            if (s.c.col === 0) l = Math.max(l, s.tx.left); else L = Math.max(L, s.tx.left);
            if (s.c.col === fc.cols - 1) r = Math.max(r, s.tx.right); else R = Math.max(R, s.tx.right);
        }
        out_ = fc.cols > 1 ? L + R + T * 0.7 : 0;
        ml = Math.max(yw ? yw + T * 0.6 : 0, l); mb = xh ? xh + T * 0.65 : T * 0.2; mr = Math.max(o.endsW + rowW, r);
    }
    if (yTitle) add({ k: 'text', role: 'axis', x: B.x, y: B.y, text: yTitle, size, weight: 500, fill: th.ink, base: 'top', title: 'y' });
    if (xTitle) add({ k: 'text', role: 'axis', x: frame.x + frame.w / 2, y: frame.y + frame.h + mb + T * 0.1, text: xTitle, size, weight: 500, fill: th.ink, anchor: 'middle', base: 'top', title: 'x' });
    for (const s of sets) {
        const { c, box: b } = s, zoomed = s.x.zoomed || s.y.zoomed, clipped = zoomed || s.x.user || s.y.user, cells = c.layers.some((l) => l.cell || l.kind === 'raster'), dots = c.layers.some((l) => ['dot', 'polys', 'errorbar', 'hex'].includes(l.kind) && !l.quiet);
        const vertical = c.layers.some((l) => l.bar === 'x' || l.V === 'x');
        s.tx.cell = s.ty.cell = c;
        const gx = ox.grid ?? P.spec.grid ?? (s.x.type !== 'band' && !cells && (dots || vertical)), gy = oy.grid ?? P.spec.grid ?? (s.y.type !== 'band' && !cells);
        drawGrid(add, b, s.tx, s.ty, th, { x: gx, y: gy });
        if (wrapHead) add({ k: 'text', role: 'title', x: b.x, y: b.y - T * 0.45, text: clip(c.name, b.w, T, 600), size: T, weight: 600, fill: th.ink, base: 'bottom' });
        if (colHead && c.row === 0) add({ k: 'text', role: 'title', x: b.x + b.w / 2, y: b.y - T * 0.45, text: clip(c.colName, b.w, T, 600), size: T, weight: 600, fill: th.ink, anchor: 'middle', base: 'bottom' });
        if (rowW && c.col === fc.cols - 1) add({ k: 'text', role: 'title', x: b.x + b.w + T * 0.6, y: b.y + b.h / 2, text: clip(c.rowName, rowW - T * 0.4, T, 600), size: T, weight: 600, fill: th.ink, base: 'middle' });
        const p = new Panel(b, th, { ...P.scales, x: s.x, y: s.y });
        finish(P, out, c, p, !!clipped);
        const last = out.panels[out.panels.length - 1];
        last.ends = p.ends;
        if (!ox.hide) drawXAxis(add, b, s.tx, th, { labels: freeX || !under(c), marks: s.x.type !== 'band' });
        if (!oy.hide && (c.col === 0 || freeY)) drawYAxis(add, b, s.ty, th, { line: !gy && s.y.type !== 'band' && !cells });
        // Bars stand on zero wherever it is.
        for (const [a, V] of [['x', 'x'], ['y', 'y']]) if (c.layers.some((l) => l.bar === V) && s[a].type !== 'band') { const z = s[a].map(0); if (V === 'y' ? z > b.y && z < b.y + b.h - 1 : z >= b.x && z < b.x + b.w) add({ k: 'line', role: 'axis', pts: V === 'y' ? Float64Array.of(b.x, z, b.x + b.w, z) : Float64Array.of(z, b.y, z, b.y + b.h), stroke: th.axis, width: Math.max(0.6, th.line * 0.5) }); }
        for (const [a, t] of [['x', s.tx], ['y', s.ty]]) { if (t.skipped) out.notes.push({ kind: 'ticks', axis: a, left: t.skipped, of: t.of }); if (t.cut) out.notes.push({ kind: 'cut', axis: a, n: t.cut }); }
        if (o.direct && !nameEnds(P, add, b, p.ends)) return false;
        out.direct = o.direct;
    }
    for (const a of ['x', 'y']) { const d = sets[0][a].dropped; if (d) out.notes.push({ kind: 'dropped', axis: a, n: d }); }
    return true;
}

const blank = () => { const s = positionScale([], { domain: [0, 1] }, { tight: true }); s.ticks = () => ({ ticks: [], labels: [] }); s.user = false; s.blank = true; return s; };

/** The same pixels to a unit on both axes, where the frame does not fit the domains (a zoom, facets with scales of their own): the one with room to spare shows more. */
function level(s) {
    const kx = Math.abs(s.x.k), ky = Math.abs(s.y.k), a = kx > ky ? s.x : s.y, k = Math.min(kx, ky);
    if (Math.abs(kx - ky) < 1e-9 * k) return;
    const [lo, hi] = a.domain, len = Math.abs(a.range[1] - a.range[0]) / k, m = (a.fwd(lo) + a.fwd(hi)) / 2, sign = hi < lo ? -1 : 1;
    a.domain = [a.inv(m - (sign * len) / 2), a.inv(m + (sign * len) / 2)];
    const [p, q] = a.options.reverse ? [a.range[1], a.range[0]] : a.range;
    a.setRange(p, q);
}

// Each line's name beside its end; a thin leader where it had to move.
function nameEnds(P, add, b, ends) {
    const th = P.theme, T = th.text, size = T * 0.95, s = P.scales.color, by = new Map();
    for (const e of ends) if (e.value != null && e.y === e.y && !by.has(e.value)) by.set(e.value, e);
    if (by.size < s.domain.length) return false;
    const list = [...by.values()];
    if (list.some((e) => e.x < b.x + b.w * 0.86 || e.y < b.y - T || e.y > b.y + b.h + T)) return false;
    const at = spread(list.map((e) => e.y), size * 1.22, b.y - T * 0.6, b.y + b.h + T * 0.6);
    if (!at) return false;
    list.forEach((e, i) => {
        const x = b.x + b.w + T * 0.5;
        if (Math.abs(at[i] - e.y) > size * 0.75 || b.x + b.w - e.x > T) add({ k: 'line', role: 'label', pts: Float64Array.of(e.x + 1, e.y, x - T * 0.1, at[i]), stroke: e.color, width: th.line * 0.35 });
        add({ k: 'text', role: 'label', x, y: at[i], text: s.text(e.value), size, weight: 500, fill: th.ink, base: 'middle' });
        add({ k: 'rect', role: 'label', x: x - T * 0.32, y: at[i] - size * 0.42, w: T * 0.16, h: size * 0.84, fill: e.color });
    });
    return true;
}

// --- figures in figures -------------------------------------------------------------------------------

function join(out, sub) { out.items.push(...sub.items); out.panels.push(...sub.panels); out.notes.push(...sub.notes); }

function tiled(P, out, B, view) {
    // Figures side by side have axes of their own; what turns, turns in all.
    const camera = view && (view.turn != null || view.near != null) ? { turn: view.turn, tilt: view.tilt, near: view.near } : null;
    const n = P.parts.length, cols = P.spec.columns || (n <= 3 ? n : Math.ceil(Math.sqrt(n))), rows = Math.ceil(n / cols), w = B.w / cols, h = B.h / rows;
    P.parts.forEach((q, i) => {
        const letter = P.spec.letters === false ? null : String.fromCharCode(97 + (i % 26));
        join(out, compose(q, { x: B.x + (i % cols) * w, y: B.y + Math.floor(i / cols) * h, w, h }, { letter, view: camera }));
    });
    return out;
}

function insets(P, out) {
    for (const s of P.insets) {
        const b = out.panels[0].box, [x, y, w, h] = s.at, f = { x: b.x + b.w * x, y: b.y + b.h * y, w: b.w * w, h: b.h * h };
        out.items.push({ k: 'rect', role: 'frame', ...f, fill: P.theme.bg, stroke: P.theme.frame, width: Math.max(0.6, P.theme.line * 0.5) });
        join(out, compose(s.P, f, { inset: true }));
    }
}
