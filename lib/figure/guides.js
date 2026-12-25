// lib/figure/guides.js — axes and legends, measured before they are drawn.

import { Path, symbol } from "./list.js";
import { clip, textHeight, textWidth, wrap } from "./text.js";

const TURN = 40;

/** Whether labels in a row have air between them. */
function clear(at, labels, size, air = 0.7) {
    const o = at.map((x, i) => [x, textWidth(labels[i], size) / 2]).filter(([x]) => x === x).sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < o.length; i++) if (o[i][0] - o[i][1] - (o[i - 1][0] + o[i - 1][1]) < size * air) return false;
    return true;
}

/**
 * The labels under a frame `w` wide: `{ at, labels, rotate, h, left, right }`
 * (places in px, how far they go down, and out past the frame's sides), with
 * `skipped` when some are left out. Categories are set plain, else broken into
 * lines, else turned, else thinned.
 */
export function xTicks(s, w, theme, room) {
    const size = theme.text * 0.92, done = (at, labels, values, more = {}) => {
        const h = Math.max(0, ...labels.map((l) => textHeight(l, size))), a = Math.min(...s.range), b = Math.max(...s.range);
        const out = { at, labels, values, rotate: 0, h, left: 0, right: 0, size, ...more };
        if (!out.rotate) at.forEach((x, i) => { const q = textWidth(labels[i], size) / 2; out.left = Math.max(out.left, a - (x - q)); out.right = Math.max(out.right, x + q - b); });
        else at.forEach((x, i) => { out.left = Math.max(out.left, a - (x - textWidth(labels[i], size) * Math.cos((TURN * Math.PI) / 180))); });
        return out;
    };
    if (s.type !== 'band') {
        let r, at;
        const lo = Math.min(...s.domain), hi = Math.max(...s.domain), given = typeof s.options.ticks === 'number' ? s.options.ticks : 0;
        for (let n = given || Math.max(2, Math.min(12, Math.floor(w / (size * 5.5)))); n >= 1; n--) {
            r = s.ticks(n);
            const keep = r.ticks.map((t, i) => i).filter((i) => r.ticks[i] >= lo - 1e-9 * Math.abs(lo) && r.ticks[i] <= hi + 1e-9 * Math.abs(hi));
            r = { ticks: keep.map((i) => r.ticks[i]), labels: keep.map((i) => r.labels[i]) };
            at = r.ticks.map(s.map);
            if (clear(at, r.labels, size) || Array.isArray(s.options.ticks)) break;
        }
        if (at.length > 1 && !clear(at, r.labels, size, 0.2) && !Array.isArray(s.options.ticks)) { r = { ticks: [r.ticks[0]], labels: [r.labels[0]] }; at = [at[0]]; }
        return done(at, r.labels, r.ticks);
    }
    const { ticks, labels } = s.ticks(), at = ticks.map(s.center), step = s.step, wide = Math.max(0, ...labels.map((l) => textWidth(l, size)));
    if (wide <= step - size * 0.5) return done(at, labels, ticks);
    const counted = ticks.every((t) => typeof t === 'number');
    if (!counted) {
        const lines = labels.map((l) => wrap(l, step - size * 0.5, size));
        if (lines.every((l) => l.split('\n').length <= 3 && textWidth(l, size) <= step - size * 0.3)) return done(at, lines, ticks);
        if (step >= size * 1.15) {
            const sin = Math.sin((TURN * Math.PI) / 180), cut = labels.map((l) => clip(l, (room * 0.34) / sin, size));
            return done(at, cut, ticks, { rotate: -TURN, h: Math.max(...cut.map((l) => textWidth(l, size))) * sin + size * 0.8, cut: cut.filter((l, i) => l !== labels[i]).length });
        }
    }
    const every = Math.ceil((wide + size * 0.8) / step), keep = ticks.map((_, i) => i).filter((i) => i % every === 0);
    return done(keep.map((i) => at[i]), keep.map((i) => labels[i]), keep.map((i) => ticks[i]), { skipped: counted ? 0 : ticks.length - keep.length, of: ticks.length });
}

/** The labels beside a frame `h` high, no wider than `most`: `{ at, labels, w, size }`. */
export function yTicks(s, h, most, theme) {
    const size = theme.text * 0.92;
    if (s.type !== 'band') {
        let r, at;
        const given = typeof s.options.ticks === 'number' ? s.options.ticks : 0;
        for (let n = given || Math.max(2, Math.min(10, Math.floor(h / (size * 3.6)))); n >= 1; n--) {
            r = s.ticks(n);
            if (s.type === 'time') r.labels = r.labels.map((l) => l.replace('\n', ' '));
            at = r.ticks.map(s.map);
            const o = at.slice().sort((a, b) => a - b);
            if (Array.isArray(s.options.ticks) || o.every((v, i) => !i || v - o[i - 1] >= size * 1.5)) break;
        }
        const lo = Math.min(...s.range) - 0.5, hi = Math.max(...s.range) + 0.5, keep = at.map((_, i) => i).filter((i) => at[i] >= lo && at[i] <= hi);
        const labels = keep.map((i) => r.labels[i]);
        return { at: keep.map((i) => at[i]), labels, values: keep.map((i) => r.ticks[i]), w: Math.max(0, ...labels.map((l) => textWidth(l, size))), size };
    }
    const { ticks, labels } = s.ticks(), at = ticks.map(s.center), every = Math.max(1, Math.ceil((size * 1.12) / s.step)), rows = Math.max(1, Math.floor(s.step / (size * 1.25)));
    let cut = 0;
    const set = labels.map((l) => {
        if (textWidth(l, size) <= most) return l;
        const lines = wrap(l, most, size).split('\n');
        if (rows > 1 && lines.length <= rows && lines.every((q) => textWidth(q, size) <= most)) return lines.join('\n');
        cut++;
        return clip(l, most, size);
    }), keep = ticks.map((_, i) => i).filter((i) => i % every === 0), shown = keep.map((i) => set[i]);
    return { at: keep.map((i) => at[i]), labels: shown, values: keep.map((i) => ticks[i]), w: Math.max(0, ...shown.map((l) => textWidth(l, size))), size, skipped: ticks.length - keep.length, of: ticks.length, cut };
}

/** What an axis's items are: `tick` has the axis and the value they stand at, by which a transition moves them. */
const ticked = (a, t, i) => ({ a, v: t.values[i], cell: t.cell });

/** Grid lines behind the marks. */
export function drawGrid(add, box, tx, ty, theme, { x, y }) {
    const line = (tick, a, b, c, d) => add({ k: 'line', role: 'grid', tick, pts: Float64Array.of(a, b, c, d), stroke: theme.grid, width: Math.max(0.5, theme.line * 0.4) });
    if (y && ty) ty.at.forEach((v, i) => line(ticked('y', ty, i), box.x, v, box.x + box.w, v));
    if (x && tx) tx.at.forEach((v, i) => line(ticked('x', tx, i), v, box.y, v, box.y + box.h));
}

export function drawXAxis(add, box, t, theme, { labels = true, marks = true } = {}) {
    const y = box.y + box.h, len = theme.text * 0.35, w = Math.max(0.6, theme.line * 0.5);
    add({ k: 'line', role: 'axis', pts: Float64Array.of(box.x, y, box.x + box.w, y), stroke: theme.axis, width: w });
    t.at.forEach((x, i) => {
        const tick = ticked('x', t, i);
        if (marks) add({ k: 'line', role: 'axis', tick, pts: Float64Array.of(x, y, x, y + len), stroke: theme.axis, width: w });
        if (!labels) return;
        if (t.rotate) add({ k: 'text', role: 'axis', tick, x: x + t.size * 0.3, y: y + len + t.size * 0.45, text: t.labels[i], size: t.size, fill: theme.muted, anchor: 'end', base: 'middle', rotate: t.rotate });
        else add({ k: 'text', role: 'axis', tick, x, y: y + len + t.size * 0.25, text: t.labels[i], size: t.size, fill: theme.muted, anchor: 'middle', base: 'top' });
    });
}

export function drawYAxis(add, box, t, theme, { line = false } = {}) {
    if (line) add({ k: 'line', role: 'axis', pts: Float64Array.of(box.x, box.y, box.x, box.y + box.h), stroke: theme.axis, width: Math.max(0.6, theme.line * 0.5) });
    t.at.forEach((y, i) => add({ k: 'text', role: 'axis', tick: ticked('y', t, i), x: box.x - t.size * 0.55, y, text: t.labels[i], size: t.size, fill: theme.muted, anchor: 'end', base: 'middle' }));
}

// --- legends ----------------------------------------------------------------------------------

/** How a layer shows its colour: as a line, a dot, or a filled square. */
const swatch = (l) => (l.kind === 'line' || l.kind === 'link' ? 'line' : l.kind === 'dot' || l.kind === 'errorbar' ? 'dot' : l.swatch || 'square');

/**
 * The legends a figure needs, laid out in rows no wider than `width`:
 * `{ h, draw(add, x, y) }`, or null. `skip` leaves the ordinal colours out
 * (they are named at the lines' ends, or by an axis).
 */
export function legend(layers, sc, width, theme, axes, skip) {
    const T = theme.text, size = T * 0.95, blocks = [], shown = layers.filter((l) => l.legend !== false);
    const title = (k, of = () => true) => { const own = axes[k] && axes[k].label; if (own !== undefined) return own; const has = shown.filter((q) => q[k] && q[k].label && of(q[k])), l = has.find((q) => !q.quiet) || has[0]; return l ? l[k].label : null; };
    const row = (name, entries) => {
        const lines = [];
        let line = [], x = 0;
        if (name) { x = textWidth(name, size, 600) + T * 0.9; line.push({ x: 0, text: name, weight: 600 }); }
        for (const e of entries) {
            const text = clip(e.text, width * 0.6, size), w = T * 1.35 + (e.wide || 0) + textWidth(text, size) + T * 1.1;
            if (x + w - T * 1.1 > width && line.length) { lines.push(line); line = []; x = 0; }
            line.push({ ...e, x, text }); x += w;
        }
        lines.push(line);
        const tall = Math.max(T * 1.5, ...entries.map((e) => (e.tall || 0) + T * 0.3));
        blocks.push({ h: lines.length * tall, draw(add, x0, y0) {
            lines.forEach((l, j) => l.forEach((e) => {
                const y = y0 + (j + 0.5) * tall, X = x0 + e.x;
                if (e.draw) e.draw(add, X + T * 0.5 + (e.wide || 0) / 2, y);
                add({ k: 'text', role: 'legend', x: X + (e.draw ? T * 1.35 + (e.wide || 0) : 0), y, text: e.text, size, weight: e.weight, fill: e.weight ? theme.muted : theme.ink, base: 'middle' });
            }));
        } });
    };
    const mark = (kind, color, sym, dash) => (add, x, y) => {
        if (kind === 'line') add({ k: 'line', role: 'legend', pts: Float64Array.of(x - T * 0.5, y, x + T * 0.55, y), stroke: color, width: theme.line * 1.3, dash });
        else if (kind === 'dot') add({ k: 'path', role: 'legend', d: symbol(new Path(), sym || 0, x, y, T * 0.36), fill: color });
        else add({ k: 'rect', role: 'legend', x: x - T * 0.4, y: y - T * 0.4, w: T * 0.8, h: T * 0.8, r: T * 0.12, fill: color });
    };
    const co = sc.color, sy = sc.symbol, colored = shown.filter((l) => l.color && l.color.kind === 'band' || (co && !sc.heat && l.color));
    const main = colored.find((l) => !l.quiet) || colored[0], symLayer = shown.find((l) => l.symbol), dashLayer = shown.find((l) => l.dashBy);
    const same = main && symLayer && symLayer.symbol.label === main.color.label, dashed = main && dashLayer && dashLayer.dashBy.label === main.color.label;
    if (co && main && !skip && !co.css && co.domain.length > 1) row(title('color', (c) => c.kind === 'band' || !sc.heat), co.domain.map((v, i) => ({ text: co.text(v), draw: mark(dashed ? 'line' : swatch(main), co.colors[i], same ? sy.map(v) : 0, dashed ? sc.dash.map(v) : null) })));
    if (sy && symLayer && !same && sy.domain.length > 1) row(title('symbol'), sy.domain.map((v) => ({ text: String(v), draw: mark('dot', theme.muted, sy.map(v)) })));
    if (sc.dash && dashLayer && !dashed) row(dashLayer.dashBy.label, sc.dash.domain.map((v) => ({ text: String(v), draw: mark('line', theme.muted, 0, sc.dash.map(v)) })));
    const heat = sc.heat && shown.find((l) => l.color && l.color.kind !== 'band');
    if (heat) blocks.push(ramp(sc.heat, title('color', (c) => c.kind !== 'band'), width, theme));
    if (sc.r && shown.some((l) => l.r)) row(title('r'), sc.r.ticks().map((v) => { const q = sc.r.map(v); return { text: sc.r.text(v), wide: Math.max(0, 2 * q - T), tall: 2 * q, draw: (add, x, y) => add({ k: 'path', role: 'legend', d: new Path().circle(x, y, q), fill: null, stroke: theme.muted, width: theme.line * 0.6 }) }; }));
    if (!blocks.length) return null;
    return { h: blocks.reduce((s, b) => s + b.h, 0) + T * 0.4, draw(add, x, y) { for (const b of blocks) { b.draw(add, x, y); y += b.h; } } };
}

/** A continuous colour scale as a bar with its ticks, or steps with their cuts. */
function ramp(s, name, width, theme) {
    const T = theme.text, size = T * 0.9, lead = name ? textWidth(name, size, 600) + T * 0.9 : 0, under = name && lead > width * 0.45;
    const x0 = under ? 0 : lead, w = Math.min(T * 17, width - x0 - T * 2), bar = T * 0.75, head = under ? T * 1.4 : 0;
    return { h: head + bar + T * 1.6, draw(add, X, Y) {
        if (name) add({ k: 'text', role: 'legend', x: X, y: Y + (under ? T * 0.5 : bar / 2 + T * 0.1), text: under ? clip(name, width, size, 600) : name, size, weight: 600, fill: theme.muted, base: 'middle' });
        const x = X + x0 + T * 0.5, y = Y + head + T * 0.1, put = (u, t) => add({ k: 'text', role: 'legend', x: x + u * w, y: y + bar + T * 0.3, text: t, size, fill: theme.muted, anchor: 'middle', base: 'top' });
        if (s.cuts) {
            const n = s.colors.length;
            s.colors.forEach((c, i) => add({ k: 'rect', role: 'legend', x: x + (i * w) / n, y, w: w / n + 0.3, h: bar, fill: c }));
            let end = -Infinity;
            s.cuts.forEach((c, i) => { const t = s.text(c), at = ((i + 1) * w) / n, q = textWidth(t, size) / 2; if (at - q < end + size * 0.5) return; end = at + q; put((i + 1) / n, t); });
            return;
        }
        const steps = 64;
        for (let i = 0; i < steps; i++) add({ k: 'rect', role: 'legend', x: x + (i * w) / steps, y, w: w / steps + (i < steps - 1 ? 0.4 : 0), h: bar, fill: s.lut[Math.min(255, Math.round((i / (steps - 1)) * 255))] });
        const at = (v) => Math.max(0, Math.min(1, s.pos(v)));
        for (let n = 6; n >= 1; n--) {
            const t = s.ticks(n), ps = t.ticks.map((v) => at(v) * w);
            if (!clear(ps, t.labels, size, 0.8) && n > 1) continue;
            const labels = clear(ps, t.labels, size, 0.2) ? t.labels : t.labels.slice(0, 1);
            labels.forEach((l, i) => put(ps[i] / w, l.replace('\n', ' ')));
            break;
        }
    } };
}
