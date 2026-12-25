// lib/figure/tween.js — from one figure to another, mark by mark.
//
//   const change = transition(before, after, { key: 'country' });
//   change.at(0.3).items;          // a display list (list.js), for any time 0..1
//   change.png(0.3, { dpi: 192 }); // a frame of a film
//   fig.set({ y: 'life' }, { over: 600, key: 'country' });   // the same on the page
//
// A frame depends on its time alone. At 0 it is the first figure's own drawing
// and at 1 the second's; between them every mark of one is matched with its
// counterpart in the other: a row by `key` (else by its place in the data), a
// bar or box by its category and colour, a bin by where it starts, a line by its
// series, a tick by its value. What has none comes from, or goes to, where the
// other figure's axes would have it, and fades.

import { fade, fromLab, parse, toHex, toLab } from "./color.js";
import { capped } from "./draw.js";
import { Path, toSVG } from "./list.js";
import { toCanvas, toPNG } from "./output.js";
import { valueByRow } from "./rows.js";

const lerp = (a, b, t) => a + (b - a) * t;
const of = (v, i) => (typeof v === 'object' && v ? v[i] : v);

export const EASES = {
    linear: (t) => t,
    in: (t) => t * t * t,
    out: (t) => 1 - (1 - t) ** 3,
    'in-out': (t) => (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2),
};

/**
 * From `a` to `b`, two figures or drawings of them (`fig.drawn`). `key` is the
 * column that says which rows are the same, `views` the zoom of each (`[from,
 * to]`), `ease` a name of EASES or a function of 0..1.
 */
export function transition(a, b, { key = null, views = [], ease = 'in-out' } = {}) {
    const drawn = (f, view) => (f.compose ? (view ? f.compose(f.prepared.size.width, f.prepared.size.height, view) : f.drawn) : f);
    return new Change(drawn(a, views[0]), drawn(b, views[1]), key, ease);
}

export class Change {
    constructor(a, b, key, ease) {
        this.a = a; this.b = b;
        this.ease = typeof ease === 'function' ? ease : EASES[ease];
        if (!this.ease) throw new Error(`figure: no ease "${ease}"; there are ${Object.keys(EASES).join(', ')}, or a function`);
        this.width = Math.max(a.width, b.width); this.height = Math.max(a.height, b.height);
        this.ground = paintBetween(a.P.theme.bg, b.P.theme.bg);
        this.steps = plan(a, b, key);
    }
    /** The drawing at time `t`, 0 to 1: `{ items, width, height, background }`. */
    at(t) {
        const { a, b, width, height } = this, out = (items, background) => ({ items, width, height, background });
        if (t <= 0) return out(a.items, a.P.theme.bg);
        if (t >= 1) return out(b.items, b.P.theme.bg);
        const u = this.ease(t), items = [];
        let group = null, last = null;
        for (const s of this.steps) {
            const it = s.draw(u);
            if (!it) continue;
            if (!s.clip) { items.push(it); last = null; continue; }
            if (s.clip !== last) { items.push(group = { k: 'group', items: [], clip: s.clip(u) }); last = s.clip; }
            group.items.push(it);
        }
        return out(items, this.ground(u));
    }
    canvas(t, scale = 1) { const f = this.at(t); return toCanvas(f, scale, f.background); }
    png(t, { dpi } = {}) { const f = this.at(t); return toPNG(f, { dpi, background: f.background }); }
    svg(t) { const f = this.at(t); return toSVG(f.items, f.width, f.height, { background: f.background }); }
}

// --- which is which -----------------------------------------------------------------------

/** The panels of a drawing, each with a name that its counterpart in another has too. */
function rooms(out) {
    const parts = [...new Set(out.panels.map((p) => p.P))];
    return out.panels.map((panel) => ({ panel, part: parts.indexOf(panel.P), name: `${parts.indexOf(panel.P)}:${panel.cell.name ?? ''}` }));
}

/** The items as entries `{ it, id, room, clip }`; those that are many dots have `ids`. */
function read(out, all, scoped, key) {
    const list = [], count = new Map(), home = new Map(), slots = new Map(), cells = new Map(), kept = new Map();
    const once = (id) => { const n = count.get(id) || 0; count.set(id, n + 1); return n ? `${id}#${n}` : id; };
    for (const r of all) {
        const seen = new Map();
        cells.set(r.panel.cell, r);
        for (const it of r.panel.p.drawn) home.set(it, r);
        for (const l of r.panel.cell.layers) {
            // Dots are dots, whichever mark they came from.
            const s = l.kind === 'dot' && !l.quiet ? 'dot' : `${l.type}:${l.kind}`, n = seen.get(s) || 0;
            seen.set(s, n + 1); slots.set(l, `${scoped ? r.name : r.part}|${s}:${n}`);
        }
    }
    const byKey = (r) => { if (!kept.has(r.panel.P)) { const t = r.panel.P.table; kept.set(r.panel.P, key && t && t.has(key) ? valueByRow(t, key) : null); } return kept.get(r.panel.P); };
    const within = (x, y) => all.find(({ panel: { box: b } }) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) || null;
    let loose = 0;
    const visit = (items, clip) => {
        for (const it of items) {
            // A figure's groups only clip; they do not move what they hold.
            if (it.k === 'group') { visit(it.items, it.clip || clip); continue; }
            const e = { it, clip, room: home.get(it) || null, id: null, ids: null }, l = it.layer, slot = l && slots.get(l);
            list.push(e);
            if (slot && e.room) {
                if (it.k === 'dots' && it.i == null && !('key' in it)) {
                    const get = markOf(l, byKey(e.room));
                    e.slot = slot;
                    e.ids = Array.from(it.x, (x, j) => (x === x && it.y[j] === it.y[j] ? once(`${slot}|${get(it.idx ? it.idx[j] : j)}`) : null));
                } else e.id = once(`${slot}|${sort(it)}|${'key' in it ? `s${it.key}` : it.i != null ? markOf(l, byKey(e.room))(it.i) : ''}`);
            } else if (it.tick) {
                const r = e.room = cells.get(it.tick.cell) || null, s = r && r.panel[it.tick.a];
                e.id = once(`tick|${scoped && r ? r.name : ''}|${it.tick.a}|${(s && s.label) || ''}|${it.role}|${it.k}|${typeof it.tick.v}${it.tick.v}`);
            } else if (it.role === 'label') {
                e.room = it.k === 'text' ? within(it.x, it.y) : null;
                // A leader belongs to where its label found room, in this drawing only.
                e.id = it.k === 'line' ? `lead${loose++}` : once(`label|${it.k}|${it.k === 'text' ? it.text : it.fill}`);
                if (it.k === 'line') e.alone = true;
            } else e.id = once(`${it.role}|${it.title || ''}|${it.k}|${it.role === 'legend' && it.k === 'text' ? it.text : ''}`);
        }
    };
    visit(out.items, null);
    return list;
}

const sort = (it) => (it.k === 'text' ? 't' : it.k === 'image' ? 'p' : it.k === 'line' || ('key' in it && !it.fill && it.k === 'path') ? 'l' : 's');

/** What mark `i` of a layer is, as text: its row, or its categories and colour, or where it stands. */
function markOf(l, byKey) {
    const row = l.rows == null ? null : l.rows === 'all' ? (i) => i : (i) => l.rows[i];
    if (row && byKey) return (i) => { const v = byKey(row(i)); return `k${typeof v}${v}`; };
    const by = [], use = (c) => { if (c && c.values) by.push(c.values); }, band = (c) => c && c.kind === 'band';
    if (l.kind === 'polys') use(l.color);
    else if (l.kind === 'own') { for (const t of l.tip) if (t.values && typeof t.values[0] === 'string') by.push(t.values); }
    else {
        for (const a of ['x', 'y']) if (band(l[a])) use(l[a]);
        if (l.at) use(l.at);
        if (l.bins) use(l[(l.bar === 'y' ? 'x' : 'y') + '1']);
        else if (l.cell && l.x1) { use(l.x1); use(l.y1); }
        else if (l.kind === 'hex') { use(l.x); use(l.y); }
        if (band(l.color)) use(l.color);
    }
    // Single rows go by their place, but for bars and cells, which are their category's.
    if (row && (l.kind !== 'rect' || !by.length)) return (i) => `r${row(i)}`;
    return by.length ? (i) => by.map((v) => (typeof v[i] === 'number' ? Number(v[i].toPrecision(9)) : v[i])).join('\u0001') : (i) => `i${i}`;
}

// --- the plan ------------------------------------------------------------------------------

function plan(a, b, key) {
    const ra = rooms(a), rb = rooms(b), names = new Set(ra.map((r) => r.name)), scoped = ra.length === rb.length && rb.every((r) => names.has(r.name));
    const A = read(a, ra, scoped, key), B = read(b, rb, scoped, key), whole = new Map(), single = new Map(), taken = new Set();
    for (const e of A) if (e.ids) e.ids.forEach((id, j) => { if (id) single.set(id, { e, j }); }); else if (!e.alone) whole.set(e.id, e);
    // Where a panel's marks are to be found, or would be, in the other drawing.
    const twin = (r, others) => { if (!r) return null; const same = others.filter((q) => q.part === r.part); return others.find((q) => q.name === r.name) || (same.length === 1 ? same[0] : null); };
    const clips = new Map(), ctx = {
        // One function for each pair of panels, so that what has the same clip is clipped once.
        clip(ea, eb, pa, pb) {
            const p = pa || pb, q = pb || pa, ka = ea && ea.clip, kb = eb && eb.clip;
            if (!p || (!ka && !kb && !(ea || eb).room) || (ea || eb).it.role !== 'mark') return null;
            const id = `${ra.indexOf(p)} ${rb.indexOf(p)} ${ra.indexOf(q)} ${rb.indexOf(q)} ${ka} ${kb}`;
            if (!clips.has(id)) {
                const T = q.panel.p.theme.text, about = ({ panel: { box: z } }) => [z.x - T, z.y - T, z.w + 2 * T, z.h + 2 * T], c0 = ka || about(p), c1 = kb || about(q);
                clips.set(id, (t) => c0.map((v, i) => lerp(v, c1[i], t)));
            }
            return clips.get(id);
        },
    };
    // A tick goes along its own axis; across it, it stays as long as the frame.
    const way = (e, p) => { const m = mover(e.room, p); return !e.it.tick ? m : e.it.tick.a === 'x' ? { x: m.x, y: m.flat.y } : { x: m.flat.x, y: m.y }; };
    const leave = (e) => { const p = twin(e.room, rb), to = gone(e, way(e, p), e.room); return { draw: shown(e.it.tick, e.room, p, blend(e.it, to, null, true) || (() => null)), clip: ctx.clip(e, null, e.room, p) }; };
    const enter = (e) => { const p = twin(e.room, ra), from = gone(e, way(e, p), e.room); return { draw: shown(e.it.tick, p, e.room, blend(from, e.it, null, true) || (() => null)), clip: ctx.clip(null, e, p, e.room) }; };
    // First what the second figure has, in its order, each with what it was.
    const after = new Map(), head = [], made = B.map((eb) => {
        if (eb.ids) {
            const pairs = eb.ids.map((id, j) => { const h = id && single.get(id); if (h) { taken.add(id); if (!after.has(h.e)) after.set(h.e, eb); } return h || null; });
            const first = pairs.find(Boolean), p = first ? first.e.room : twin(eb.room, ra);
            return [{ draw: dotsIn(eb, pairs, mover(eb.room, p), first), clip: ctx.clip(first ? first.e : null, eb, p, eb.room) }];
        }
        const ea = eb.alone ? null : whole.get(eb.id);
        if (!ea) return [enter(eb)];
        taken.add(ea); after.set(ea, eb);
        const f = blend(ea.it, eb.it, mover(ea.room, eb.room), false);
        return f ? [{ draw: shown(eb.it.tick, ea.room, eb.room, f), clip: ctx.clip(ea, eb, ea.room, eb.room) }] : [leave(ea), enter(eb)];
    });
    // Then what only the first has, each over what it lay over.
    const extra = new Map();
    let under = null;
    for (const e of A) {
        const put = (s) => { if (!under) head.push(s); else { if (!extra.has(under)) extra.set(under, []); extra.get(under).push(s); } };
        if (e.ids) {
            const left = e.ids.map((id, j) => j).filter((j) => e.ids[j] && !taken.has(e.ids[j]));
            if (after.has(e)) under = after.get(e);
            if (left.length) { const p = twin(e.room, rb); put({ draw: dotsOut(e, left, mover(e.room, p)), clip: ctx.clip(e, null, e.room, p) }); }
        } else if (taken.has(e)) under = after.get(e); else put(leave(e));
    }
    return [...head, ...B.flatMap((e, i) => [...made[i], ...(extra.get(e) || [])])];
}

/** Ticks are shown only while they are beside their panel's frame. */
function shown(tick, pa, pb, f) {
    if (!tick || !(pa || pb)) return f;
    const p = (pa || pb).panel.box, q = (pb || pa).panel.box, a = tick.a, s = a === 'x' ? 'w' : 'h';
    return (t) => {
        const it = f(t), lo = lerp(p[a], q[a], t), hi = lo + lerp(p[s], q[s], t), v = it && (it.pts ? it.pts[a === 'x' ? 0 : 1] : it[a]), room = it && it.k === 'text' ? it.size * 0.6 : 1;
        return it && v >= lo - room && v <= hi + room ? it : null;
    };
}

// --- from one panel's axes to another's -----------------------------------------------------------

const still = { x: (v) => v, y: (v) => v };
still.flat = still;

/** Where a place in one panel is in another: at the same value when their axes show the same, else (and always with `flat`) at the same part of the frame. */
function mover(from, to) {
    if (!from || !to) return still;
    const p = from.panel, q = to.panel, x = (a, b) => along(a, b, p.box.x, p.box.w, q.box.x, q.box.w), y = (a, b) => along(a, b, p.box.y, p.box.h, q.box.y, q.box.h);
    return { x: x(p.x, q.x), y: y(p.y, q.y), flat: { x: x(null, null), y: y(null, null) } };
}

function along(s, u, x0, w0, x1, w1) {
    const plain = (v) => x1 + ((v - x0) / (w0 || 1)) * w1, near = (v, px) => (Number.isFinite(v) ? Math.max(x1 - 2 * w1, Math.min(x1 + 3 * w1, v)) : plain(px));
    if (!s || !u || s.label !== u.label || (s.type === 'band') !== (u.type === 'band') || (s.type === 'time') !== (u.type === 'time')) return plain;
    if (s.type !== 'band') return (px) => (px === px ? near(u.map(s.invert(px)), px) : NaN);
    return (px) => { if (px !== px) return NaN; const v = s.invert(px), c = u.center(v); return c === c ? c + ((px - s.center(v)) * u.step) / s.step : plain(px); };
}

/** An item moved as `m` says. */
function carry(it, m) {
    const box = ({ x, y, w, h }) => { const a = m.x(x), b = m.x(x + w), c = m.y(y), d = m.y(y + h); return { x: Math.min(a, b), y: Math.min(c, d), w: Math.abs(b - a), h: Math.abs(d - c) }; };
    const points = (p) => { const out = new Float64Array(p.length); for (let i = 0; i < p.length; i += 2) { out[i] = m.x(p[i]); out[i + 1] = m.y(p[i + 1]); } return out; };
    if (it.k === 'text') return { ...it, x: m.x(it.x), y: m.y(it.y) };
    if (it.k === 'line') return { ...it, pts: points(it.pts) };
    if (it.k === 'dots') return { ...it, x: Float64Array.from(it.x, m.x), y: Float64Array.from(it.y, m.y) };
    if (it.k === 'rect' || it.k === 'image') return { ...it, ...box(it) };
    if (it.bar) return { ...it, bar: { ...it.bar, ...box(it.bar) } };
    const d = new Path(), s = it.d.d;
    for (let i = 0; i < s.length;) {
        const op = s[i++], n = [2, 2, 6, 0][op];
        d.d.push(op);
        for (let k = 0; k < n; k += 2) d.d.push(m.x(s[i + k]), m.y(s[i + k + 1]));
        i += n;
    }
    return { ...it, d };
}

/** What an item without a counterpart comes from or goes to: a bar has no length, all else no strength. */
function gone({ it }, m, room) {
    const c = carry(it, m), V = it.bar ? it.bar.V : it.k === 'rect' && it.layer ? it.layer.bar : null;
    if (!V || !room) return { ...c, alpha: 0 };
    const s = room.panel[V], from = it.bar || it, to = c.bar || c, L = V === 'y' ? 'h' : 'w', zero = s ? s.map(0) : NaN;
    // It shrinks to the end that is nearer to zero.
    const foot = Math.abs(from[V] - zero) < Math.abs(from[V] + from[L] - zero) ? to[V] : to[V] + to[L], flat = { ...to, [V]: foot, [L]: 0 };
    return it.bar ? { ...c, bar: { ...flat, r: 0 } } : { ...c, [V]: foot, [L]: 0 };
}

// --- from one look to another ----------------------------------------------------------------------

/** From one colour to another, or to none, as a function of 0..1. */
function paintBetween(p, q) {
    if (p === q) return () => q;
    if (!p) return (t) => (q ? fade(q, t) : null);
    if (!q) return (t) => fade(p, 1 - t);
    const a = parse(p), b = parse(q);
    if (!a || !b) return (t) => (t < 0.5 ? p : q);
    const u = toLab(p), v = toLab(q);
    return (t) => { const c = fromLab(u.map((x, i) => lerp(x, v[i], t))); return toHex([c[0], c[1], c[2], lerp(a[3], b[3], t)]); };
}

function look(a, b) {
    const fill = paintBetween(a.fill, b.fill), stroke = paintBetween(a.stroke, b.stroke), w0 = (a.stroke ? a : b).width ?? 1, w1 = (b.stroke ? b : a).width ?? 1, a0 = a.alpha ?? 1, a1 = b.alpha ?? 1;
    const base = { role: b.role, cap: b.cap, join: b.join, layer: b.layer, i: b.i };
    return (t) => ({ ...base, fill: fill(t), stroke: stroke(t), width: lerp(w0, w1, t), dash: t < 0.5 ? a.dash : b.dash, alpha: lerp(a0, a1, t) });
}

/**
 * From item `a` to item `b`, as a function of 0..1; null when nothing lies
 * between them, and one has to fade into the other. `move` goes from a's panel
 * to b's; `direct` says that `a` and `b` are the same item in two places.
 */
function blend(a, b, move, direct) {
    if (a.k === 'text' && b.k === 'text') return words(a, b);
    if (a.k === 'image' || b.k === 'image') {
        if (!direct) return null;
        const a0 = a.alpha ?? 1, a1 = b.alpha ?? 1;
        return (t) => ({ ...b, x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t), alpha: lerp(a0, a1, t) });
    }
    if (a.k === 'text' || b.k === 'text' || (a.k === 'dots') !== (b.k === 'dots')) return null;
    if (a.k === 'dots') return a.x.length === b.x.length ? dotted(a.x.length, a, b, a.alpha ?? 1, b.alpha ?? 1, b) : null;
    const style = look(a, b), p = a.bar || (a.k === 'rect' ? a : null), q = b.bar || (b.k === 'rect' ? b : null);
    if (p && q) {
        const V = q.V || p.V, up = q.V ? q.up : p.up, r0 = p.r || 0, r1 = q.r || 0;
        return (t) => {
            const x = lerp(p.x, q.x, t), y = lerp(p.y, q.y, t), w = lerp(p.w, q.w, t), h = lerp(p.h, q.h, t), r = Math.min(lerp(r0, r1, t), w / 2, h / 2);
            return V && r > 0.3 ? { k: 'path', d: capped(x, y, w, h, r, V, up), ...style(t) } : { k: 'rect', x, y, w, h, r: V ? 0 : r, ...style(t) };
        };
    }
    const series = 'key' in a && 'key' in b && !direct;
    if (series && a.edges && b.edges) return between(a.edges(), b.edges(), move, style);
    if (a.k === 'path' && b.k === 'path' && !series) { const f = sameShape(a.d.d, b.d.d); if (f) return (t) => ({ k: 'path', d: f(t), ...style(t) }); }
    const open = (it) => it.k === 'line' || (it.k === 'path' && !it.fill);
    if (open(a) && open(b)) {
        if (a.k === 'line' && b.k === 'line' && a.pts.length === b.pts.length && (!series || a.pts.length <= 4)) return (t) => ({ k: 'line', pts: Float64Array.from(a.pts, (v, i) => lerp(v, b.pts[i], t)), ...style(t) });
        const m = pieces(a), n = pieces(b);
        if (!m.length || m.length !== n.length) return null;
        const pairs = m.map((s, i) => curves(s, n[i], move || still));
        return (t) => ({ k: 'line', pts: joined(pairs, t), ...style(t) });
    }
    if (open(a) || open(b)) return null;
    const m = outline(a), n = outline(b);
    if (!m.length || m.length !== n.length) return null;
    const pairs = m.map((r, i) => round(r, n[i]));
    return (t) => { const d = new Path(); for (const [u, v] of pairs) d.poly(u.map((x, i) => lerp(x, v[i], t))); return { k: 'path', d, ...style(t) }; };
}

function words(a, b) {
    const fill = paintBetween(a.fill, b.fill), halo = paintBetween(a.halo, b.halo), a0 = a.alpha ?? 1, a1 = b.alpha ?? 1, same = a.text === b.text && (a.anchor || 'start') === (b.anchor || 'start') && a.base === b.base && a.weight === b.weight;
    return (t) => {
        const place = { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), size: lerp(a.size, b.size, t), rotate: lerp(a.rotate || 0, b.rotate || 0, t), fill: fill(t), halo: halo(t) };
        // Other words: the first fade away, then the second come.
        return same ? { ...b, ...place, alpha: lerp(a0, a1, t) } : t < 0.5 ? { ...a, ...place, alpha: a0 * (1 - 2 * t) } : { ...b, ...place, alpha: a1 * (2 * t - 1) };
    };
}

/** Two paths with the same strokes, or null. */
function sameShape(p, q) {
    if (p.length !== q.length) return null;
    const op = new Uint8Array(p.length);
    for (let i = 0; i < p.length;) { if (p[i] !== q[i]) return null; op[i] = 1; i += 1 + [2, 2, 6, 0][p[i]]; }
    return (t) => { const d = new Path(); d.d = p.map((v, i) => (op[i] ? v : lerp(v, q[i], t))); return d; };
}

// --- lines and outlines ---------------------------------------------------------------------------------

/** The parts of a line between its gaps, each a list of x, y. */
function pieces(it) {
    if (it.k === 'path') return it.d.rings().filter((r) => r.length > 1);
    const out = [];
    let run = null;
    for (let i = 0; i < it.pts.length; i += 2) { const x = it.pts[i], y = it.pts[i + 1]; if (x !== x || y !== y) { run = null; continue; } if (!run) out.push(run = []); run.push(x, y); }
    return out;
}

function joined(pairs, t) {
    const out = [];
    for (const [u, v] of pairs) { if (out.length) out.push(NaN, NaN); for (let i = 0; i < u.length; i++) out.push(lerp(u[i], v[i], t)); }
    return Float64Array.from(out);
}

/** Two lines as lists of as many points: at the same values of x where both go one way along it, else at the same parts of their lengths. */
function curves(p, q, move) {
    const xs = (s, f) => Float64Array.from({ length: s.length / 2 }, (_, i) => f(s[2 * i])), u = xs(p, move.x), v = xs(q, (x) => x), a = trend(u), b = trend(v);
    if (!a || !b || a * b < 0) { const n = Math.max(48, Math.min(1000, Math.max(u.length, v.length))); return [spaced(p, n), spaced(q, n)]; }
    const s = Math.sign(a + b) || 1;
    if (s < 0) for (const w of [u, v]) for (let i = 0; i < w.length; i++) w[i] = -w[i];
    const all = new Float64Array(u.length + v.length), A = [], B = [];
    all.set(u); all.set(v, u.length); all.sort();
    let last = -Infinity;
    for (const x of all) {
        if (x - last < 1e-6) continue;
        last = x;
        const a0 = valueAt(p, u, x, false), a1 = valueAt(p, u, x, true), b0 = valueAt(q, v, x, false), b1 = valueAt(q, v, x, true);
        A.push(a0[0], a0[1]); B.push(b0[0], b0[1]);
        // A step has two values where it stands.
        if (Math.abs(a1[1] - a0[1]) > 1e-6 || Math.abs(b1[1] - b0[1]) > 1e-6) { A.push(a1[0], a1[1]); B.push(b1[0], b1[1]); }
    }
    return [A, B];
}

/** 1 when numbers never fall, -1 when they never rise, 0 when they do both. */
function trend(u) {
    let up = true, down = true;
    for (let i = 1; i < u.length; i++) { if (u[i] < u[i - 1] - 1e-9) up = false; if (u[i] > u[i - 1] + 1e-9) down = false; }
    return up ? 1 : down ? -1 : 0;
}

/** The point of a line where its `u` is `x`, its end when it does not go so far; of a step, the side after it or the one before. */
function valueAt(p, u, x, after) {
    const n = u.length, tol = 5e-7;
    let lo = 0, hi = n;
    while (lo < hi) { const m = (lo + hi) >> 1; if (after ? u[m] <= x + tol : u[m] < x - tol) lo = m + 1; else hi = m; }
    // `k` is the first point not before x, or the last not after it.
    const k = after ? lo - 1 : lo, pt = (i) => [p[2 * i], p[2 * i + 1]];
    if (k < 0) return pt(0);
    if (k >= n) return pt(n - 1);
    if (Math.abs(u[k] - x) <= tol) return pt(k);
    const i = after ? k : k - 1;
    if (i < 0) return pt(0);
    if (i + 1 >= n) return pt(n - 1);
    const f = (x - u[i]) / (u[i + 1] - u[i] || 1), a = pt(i), b = pt(i + 1);
    return [lerp(a[0], b[0], f), lerp(a[1], b[1], f)];
}

/** `n` points evenly along a line. */
function spaced(p, n, closed = false) {
    const q = closed ? [...p, p[0], p[1]] : p, m = q.length / 2, len = new Float64Array(m), out = [];
    for (let i = 1; i < m; i++) len[i] = len[i - 1] + Math.hypot(q[2 * i] - q[2 * i - 2], q[2 * i + 1] - q[2 * i - 1]);
    for (let k = 0, i = 1; k < n; k++) {
        const s = (len[m - 1] * k) / (closed ? n : Math.max(1, n - 1));
        while (i < m - 1 && len[i] < s) i++;
        if (m < 2) { out.push(q[0], q[1]); continue; }
        const f = Math.min(1, (s - len[i - 1]) / (len[i] - len[i - 1] || 1));
        out.push(lerp(q[2 * i - 2], q[2 * i], f), lerp(q[2 * i - 1], q[2 * i + 1], f));
    }
    return out;
}

const outline = (it) => { const r = it.bar || it; return it.k === 'rect' || it.bar ? [[r.x, r.y, r.x + r.w, r.y, r.x + r.w, r.y + r.h, r.x, r.y + r.h]] : it.d.rings().filter((q) => q.length > 5); };
const area = (r) => { let s = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) s += r[j] * r[i + 1] - r[i] * r[j + 1]; return s; };

/** Two outlines as lists of as many points, turned so that they lie on each other as well as they can. */
function round(p, q) {
    const n = Math.max(64, Math.min(400, Math.max(p.length, q.length) / 2)), N = Math.round(n), v = spaced(q, N, true);
    let u = spaced(p, N, true);
    if (area(u) * area(v) < 0) { const r = []; for (let i = N - 1; i >= 0; i--) r.push(u[2 * i], u[2 * i + 1]); u = r; }
    // Compared about their middles: it is the turn that matters, not the way between.
    const mid = (r) => { let x = 0, y = 0; for (let i = 0; i < N; i++) { x += r[2 * i]; y += r[2 * i + 1]; } return [x / N, y / N]; }, [ax, ay] = mid(u), [bx, by] = mid(v);
    let best = 0, least = Infinity;
    for (let k = 0; k < N; k++) {
        let s = 0;
        for (let i = 0; i < N; i += 4) { const j = (i + k) % N; s += (u[2 * j] - ax - v[2 * i] + bx) ** 2 + (u[2 * j + 1] - ay - v[2 * i + 1] + by) ** 2; }
        if (s < least - 1e-9) { least = s; best = k; }
    }
    return [[...u.slice(2 * best), ...u.slice(0, 2 * best)], v];
}

/** From one area to another by their upper and lower edges, or null when they have other gaps. */
function between(m, n, move, style) {
    if (!m.length || m.length !== n.length) return null;
    const runs = m.map(([top, low], i) => [curves(top, n[i][0], move || still), curves(low, n[i][1], move || still)]);
    return (t) => {
        const d = new Path();
        for (const [top, low] of runs) {
            const p = top[0].map((v, i) => lerp(v, top[1][i], t));
            for (let i = low[0].length - 2; i >= 0; i -= 2) p.push(lerp(low[0][i], low[1][i], t), lerp(low[0][i + 1], low[1][i + 1], t));
            d.poly(p);
        }
        return { k: 'path', d, ...style(t) };
    };
}

// --- dots ---------------------------------------------------------------------------------------------------

/** `n` dots from one set of columns to another; each of x, y, r, fill, stroke and symbol is a list or one for all. */
function dotted(n, a, b, a0, a1, like) {
    const paints = (k) => {
        // Few pairs of colours for many dots: each pair is mixed once a frame.
        const of_ = new Map(), mixes = [], code = new Int32Array(n);
        for (let i = 0; i < n; i++) { const p = of(a[k], i) || null, q = of(b[k], i) || null, id = `${p} ${q}`; let c = of_.get(id); if (c === undefined) { of_.set(id, c = mixes.length); mixes.push(paintBetween(p, q)); } code[i] = c; }
        return (t) => { const now = mixes.map((f) => f(t)); return now.length > 1 ? Array.from(code, (c) => now[c]) : now[0] ?? null; };
    };
    const fill = paints('fill'), stroke = paints('stroke'), w0 = a.width ?? 1, w1 = b.width ?? 1, sym = a.symbol != null || b.symbol != null, base = { k: 'dots', role: like.role, layer: like.layer, i: like.i };
    const mixed = (p, q, t) => { const out = new Float64Array(n); for (let i = 0; i < n; i++) out[i] = lerp(of(p, i), of(q, i), t); return out; };
    return (t) => ({ ...base, x: mixed(a.x, b.x, t), y: mixed(a.y, b.y, t), r: mixed(a.r, b.r, t), symbol: sym ? Array.from({ length: n }, (_, i) => of(t < 0.5 ? a.symbol : b.symbol, i) || 0) : null, fill: fill(t), stroke: stroke(t), width: lerp(w0, w1, t), alpha: lerp(a0, a1, t) });
}

const columns = () => ({ x: [], y: [], r: [], fill: [], stroke: [], symbol: [] });
const put = (c, it, j, x = it.x[j], y = it.y[j], r = of(it.r, j)) => { c.x.push(x); c.y.push(y); c.r.push(r); c.fill.push(of(it.fill, j)); c.stroke.push(of(it.stroke, j)); c.symbol.push(of(it.symbol, j) || 0); };

/** The second figure's dots, from where the same rows were; new ones grow. */
function dotsIn({ it, ids }, pairs, move, first) {
    const from = columns(), to = columns();
    ids.forEach((id, j) => {
        if (!id) return;
        const h = pairs[j];
        put(to, it, j);
        if (h) put(from, h.e.it, h.j); else put(from, it, j, move.x(it.x[j]), move.y(it.y[j]), 0);
    });
    from.width = first ? first.e.it.width : it.width; to.width = it.width;
    return dotted(to.x.length, from, to, (first ? first.e.it.alpha : it.alpha) ?? 1, it.alpha ?? 1, it);
}

/** Dots that the second figure has not, on their way out. */
function dotsOut({ it }, left, move) {
    const from = columns(), to = columns();
    for (const j of left) { put(from, it, j); put(to, it, j, move.x(it.x[j]), move.y(it.y[j]), 0); }
    from.width = to.width = it.width;
    return dotted(left.length, from, to, it.alpha ?? 1, it.alpha ?? 1, it);
}
