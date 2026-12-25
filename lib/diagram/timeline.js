// lib/diagram/timeline.js — what happened when: events as flags on an axis and
// spans as bars under it; periods without a scale as columns; and tasks a row
// each, with what waits for what (a Gantt chart).

import { measure } from "./shapes.js";
import { Model } from "./model.js";
import { TURN } from "./theme.js";
import { block, widthOf } from "./text.js";

const DAY = 864e5;

/** A moment as a number, with whether it is a date: 1969, '1969', '2024-03', '2024-03-05T10:00', a Date. */
export function moment(v) {
    if (v instanceof Date) return { v: +v, date: true };
    if (typeof v === 'number') return { v, date: false };
    const s = String(v).trim();
    if (/^-?\d+(\.\d+)?$/.test(s)) return { v: +s, date: false };
    const m = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
    if (m) return { v: Date.UTC(+m[1], m[2] - 1, +(m[3] || 1), +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)), date: true };
    const t = Date.parse(s);
    return { v: t, date: true };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n) => String(n).padStart(2, '0');

/** About `count` round values from lo to hi, each with its text. */
export function ticks(lo, hi, date, count) {
    const out = [], span = hi - lo || 1;
    if (!date) {
        const raw = span / count, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw * 0.999), digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
        for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + 1e-9; k++) out.push({ v: k * step, text: (k * step).toFixed(digits) });
        return out;
    }
    const days = span / DAY / count;
    if (days > 20) {
        const months = [1, 2, 3, 6, 12, 24, 60, 120, 240, 600, 1200].find((m) => m * 30.4 >= days) || 2400, a = new Date(lo);
        for (let k = Math.ceil((a.getUTCFullYear() * 12 + a.getUTCMonth()) / months) * months; ; k += months) {
            const t = Date.UTC(Math.floor(k / 12), k % 12);
            if (t > hi) break;
            if (t >= lo) out.push({ v: t, text: k % 12 === 0 ? String(Math.floor(k / 12)) : MONTHS[k % 12] });
        }
        return out;
    }
    const step = [1 / 1440, 5 / 1440, 15 / 1440, 1 / 24, 3 / 24, 6 / 24, 12 / 24, 1, 2, 7, 14].find((d) => d >= days * 0.999) || 28;
    // Weeks begin on Mondays; the first of 1970 was a Thursday.
    const from = step >= 7 ? 4 * DAY : 0;
    for (let k = Math.ceil((lo - from) / (step * DAY)); from + k * step * DAY <= hi; k++) { const t = from + k * step * DAY, d = new Date(t); out.push({ v: t, text: step < 1 && t % DAY ? `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}` : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}` }); }
    return out;
}

const said = (v, date) => { if (!date) return String(v); const d = new Date(v); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

export function timelineModel(spec) {
    const m = new Model(spec.type);
    m.title = spec.title || ''; m.spec = spec;
    return m;
}

const nodeOf = (scene, n, x, y) => { const s = { id: n.id, n, x, y, w: n.w, h: n.h, shape: n.shape }; scene.nodes.push(s); return s; };
const axisText = (scene, b, x, y, o, align = 'middle') => scene.marks.push({ k: 'text', block: b, x: align === 'middle' ? x - b.w / 2 : x, y, align, ink: o.theme.muted, role: 'text' });

export function timeline(m, o) {
    const { spec } = m, events = (spec.events || []).map((e, i) => ({ ...(typeof e === 'string' ? { at: e.split(/:\s/)[0], label: e.split(/:\s/).slice(1).join(': ') } : e), i })), spans = spec.spans || [];
    for (const e of events) { const t = moment(e.at ?? e.when ?? ''); e.t = t.v; e.date = t.date && t.v === t.v; }
    if (spec.periods || events.some((e) => e.t !== e.t)) return periods(m, o, spec.periods || grouped(events));
    return scaled(m, o, events, spans);
}

const grouped = (events) => { const by = new Map(); for (const e of events) { const k = String(e.at ?? e.when ?? ''); if (!by.has(k)) by.set(k, { label: k, section: e.section, events: [] }); if (e.label) by.get(k).events.push(e); } return [...by.values()]; };

function scaled(m, o, events, spans) {
    const { theme, size } = o, scene = { nodes: [], edges: [], groups: [], marks: [] }, bars = spans.map((s, i) => ({ ...s, i, a: moment(s.from ?? s.start), b: moment(s.to ?? s.end) }));
    for (const b of bars) if (!(b.b.v >= b.a.v)) { m.odd(`The span "${b.label}" ends before it begins, or has no readable dates.`, 'Give `from` and `to` as numbers or dates like 2024-03-05.'); b.b = b.a; }
    const all = [...events.map((e) => e.t), ...bars.flatMap((b) => [b.a.v, b.b.v])].filter((v) => v === v), date = events.some((e) => e.date) || bars.some((b) => b.a.date);
    if (!all.length) return scene;
    let lo = Math.min(...all), hi = Math.max(...all);
    const pad = (hi - lo || (date ? DAY * 30 : 1)) * 0.03;
    lo -= pad; hi += pad;
    const W = m.spec.width || Math.max(640, Math.min(1100, 260 + 74 * (events.length + bars.length))), X = (v) => ((v - lo) / (hi - lo)) * W;
    // --- events: flags whose pole is their left edge, from the last to the first, so that no pole runs through a flag ---
    const sides = bars.length ? [-1] : [-1, 1], put = [];
    let turn = 0;
    for (const e of events.slice().sort((a, b) => b.t - a.t || b.i - a.i)) {
        const when = e.when ?? (e.date || date ? said(e.t, true) : String(e.at)), n = { id: e.id || `${e.label}`, label: String(e.label ?? ''), detail: [when, e.detail].filter(Boolean).join('\n'), shape: 'box', tone: e.tone || TURN[e.i % TURN.length], max: 170, data: e };
        measure(n, size);
        const x = X(e.t) - 1;
        let best = null;
        for (const s of turn++ % 2 ? sides : sides.slice().reverse()) {
            let d = 24;
            for (let again = true; again;) {
                again = false;
                // Beyond it, not nearer than it: nearer, this flag would lie on its pole.
                for (const p of put) if (p.s === s && x < p.x + p.w + 10 && p.x < x + n.w + 10 && d < p.d + p.h + 8) { d = p.d + p.h + 8; again = true; }
            }
            if (!best || d < best.d) best = { s, d };
        }
        const { s, d } = best;
        put.push({ s, d, x, w: n.w, h: n.h });
        nodeOf(scene, n, x, s < 0 ? -d - n.h : d + (s > 0 ? 18 : 0));
        const paint = theme.tones[n.tone] || theme.tones.plain;
        scene.marks.push({ k: 'line', pts: [[x + 1, 0], [x + 1, s < 0 ? -d - 4 : d + 22]], stroke: paint[1], width: 1.5, role: 'pole' }, { k: 'dot', x: x + 1, y: 0, r: 4.5, fill: paint[1], stroke: theme.bg, width: 1.5, role: 'pole' });
    }
    unique(scene.nodes);
    const right = Math.max(W, ...bars.map((b) => X(b.b.v)));
    scene.marks.unshift({ k: 'line', pts: [[0, 0], [right, 0]], stroke: theme.line, width: 2, role: 'axis' });
    for (const t of ticks(lo, hi, date, Math.max(3, Math.floor(W / 90)))) {
        scene.marks.push({ k: 'line', pts: [[X(t.v), 0], [X(t.v), 5]], stroke: theme.line, width: 1, role: 'axis' });
        axisText(scene, block(t.text, { size: size - 2 }), X(t.v), 7, o);
    }
    // --- spans: bars in as few rows as hold them ---
    const rows = [], named = new Map(), top = 36, high = 24;
    for (const b of bars.sort((p, q) => p.a.v - q.a.v || p.i - q.i)) {
        const x0 = X(b.a.v), w = Math.max(4, X(b.b.v) - x0), t = block(String(b.label ?? ''), { size: size - 1 }), fits = t.w + 14 <= w, end = x0 + (fits ? w : w + 6 + t.w) + 10;
        let r = b.row != null ? named.get(b.row) : rows.findIndex((v) => v <= x0);
        if (r === undefined || r < 0) { r = rows.length; if (b.row != null) named.set(b.row, r); }
        rows[r] = Math.max(rows[r] || 0, end);
        bar(scene, { ...b, id: b.id || String(b.label ?? `span ${b.i + 1}`), tone: b.tone || TURN[b.i % TURN.length] }, x0, top + r * (high + 8), w, high, t, fits, o);
    }
    unique(scene.nodes);
    return scene;
}

function bar(scene, b, x, y, w, h, t, fits, o) {
    const n = { ...b, shape: 'rect', w, h, text: fits ? t : null, sub: null, label: String(b.label ?? ''), data: b };
    nodeOf(scene, n, x, y);
    if (!fits && t) scene.nodes.push({ id: n.id + ' name', n: { id: n.id + ' name', label: n.label, shape: 'text', text: t, sub: null, w: t.w + 2, h: t.h }, x: x + w + 6, y: y + h / 2 - t.h / 2, w: t.w + 2, h: t.h, shape: 'text' });
}

/** Two of one name are told apart by a number. */
function unique(nodes) { const seen = new Map(); for (const n of nodes) { const base = n.base ?? (n.base = n.id), k = (seen.get(base) || 0) + 1; seen.set(base, k); if (k > 1) n.id = `${base}#${k}`; } }

/** Periods in a row, what belongs to each under it, sections over them. */
function periods(m, o, list) {
    const { theme, size } = o, scene = { nodes: [], edges: [], groups: [], marks: [] };
    let x = 0, high = 0, sec = null, tone = -1;
    const cols = list.map((p) => {
        if (p.section !== sec || !p.section) { sec = p.section; tone++; }
        const t = p.tone || TURN[tone % TURN.length], head = { id: `period ${p.label}`, label: String(p.label), shape: 'pill', tone: t, weight: 600 }, cards = (p.events || []).map((e) => ({ shape: 'box', max: 170, tone: t, ...(typeof e === 'string' ? { label: e } : e) })).map((e) => ({ ...e, id: String(e.id ?? e.label), label: String(e.label ?? '') }));
        measure(head, size); for (const c of cards) measure(c, size - 1);
        high = Math.max(high, head.h);
        return { p, t, head, cards, w: Math.max(head.w, 110, ...cards.map((c) => c.w)) };
    });
    const top = cols.some((c) => c.p.section) ? 34 : 0;
    cols.forEach((c) => {
        c.x = x;
        c.head.w = c.w; c.head.h = high; nodeOf(scene, c.head, x, top);
        let y = top + high + 26;
        const x0 = x + c.w / 2;
        for (const k of c.cards) { k.w = c.w; nodeOf(scene, k, x, y); y += k.h + 10; }
        if (c.cards.length) scene.marks.push({ k: 'line', pts: [[x0, top + high], [x0, top + high + 26]], stroke: theme.tones[c.t][1], width: 1.5, dash: [3, 3], role: 'pole' });
        x += c.w + 18;
    });
    for (let i = 1; i < cols.length; i++) scene.marks.push({ k: 'line', pts: [[cols[i].x - 18, top + high / 2], [cols[i].x, top + high / 2]], stroke: theme.line, width: 2, role: 'axis' });
    for (let i = 0; i < cols.length;) {
        let j = i;
        while (j + 1 < cols.length && cols[j + 1].p.section === cols[i].p.section) j++;
        if (cols[i].p.section) { const b = block(cols[i].p.section, { size, weight: 600 }), x0 = cols[i].x, x1 = cols[j].x + cols[j].w; scene.marks.push({ k: 'rect', x: x0, y: 0, w: x1 - x0, h: 24, r: 4, fill: theme.tones[cols[i].t][0], stroke: 'none', width: 0, role: 'section' }, { k: 'text', block: b, x: (x0 + x1) / 2 - b.w / 2, y: 12 - b.h / 2, align: 'middle', ink: theme.tones[cols[i].t][2], over: theme.tones[cols[i].t][0], role: 'text' }); }
        i = j + 1;
    }
    unique(scene.nodes);
    return scene;
}

// --- tasks ---------------------------------------------------------------------------------------

const UNIT = { ms: 1, s: 1e3, m: 6e4, min: 6e4, h: 36e5, d: DAY, w: 7 * DAY, M: 30 * DAY, y: 365 * DAY };
function lasting(v, date) {
    if (typeof v === 'number') return date ? v * DAY : v;
    const m = /^([\d.]+)\s*(ms|min|s|m|h|d|w|M|y)?$/.exec(String(v).trim());
    // Without dates the scale is in days, or in whatever plain numbers are.
    return m ? m[1] * (m[2] ? UNIT[m[2]] / (date ? 1 : DAY) : date ? DAY : 1) : NaN;
}

/** Tasks a row each: `{ id, label, start, end | duration, after, section, done, critical, milestone, progress }`. */
export function gantt(m, o) {
    const { theme, size } = o, { spec } = m, scene = { nodes: [], edges: [], groups: [], marks: [] }, small = size - 1, by = new Map();
    const tasks = (spec.tasks || []).map((t, i) => ({ ...t, i, id: String(t.id ?? t.label ?? `task ${i + 1}`), label: String(t.label ?? t.id ?? ''), after: [t.after ?? []].flat().map(String) }));
    for (const t of tasks) { if (by.has(t.id)) { m.odd(`Two tasks are called "${t.id}".`, 'Give each its own id.'); t.id += `#${t.i + 1}`; } by.set(t.id, t); }
    if (!tasks.length) return scene;
    const date = tasks.some((t) => [t.start ?? t.from, t.end ?? t.to].some((v) => v != null && moment(v).date));
    const settle = (t, prev, chain) => {
        if (t.a !== undefined) return;
        if (chain.includes(t)) { m.odd(`Task "${t.id}" waits for itself.`, 'Break the circle in `after`.'); t.a = t.b = 0; return; }
        const waits = t.after.map((id) => by.get(id) || (m.odd(`Task "${t.id}" waits for "${id}", which is not among the tasks.`, 'Correct `after`.'), null)).filter(Boolean);
        for (const w of waits) settle(w, tasks[w.i - 1], [...chain, t]);
        const s = t.start ?? t.from, e = t.end ?? t.to;
        let a = s != null ? moment(s).v : waits.length ? Math.max(...waits.map((w) => w.b)) : NaN;
        if (a !== a && prev) { settle(prev, tasks[prev.i - 1], [...chain, t]); a = prev.b; }
        if (a !== a) a = 0;
        const long = t.duration ?? t.days;
        let b = e != null ? moment(e).v : long != null ? a + lasting(long, date) : a + (t.milestone ? 0 : date ? DAY : 1);
        if (!(b >= a)) { m.odd(`Task "${t.id}" ends before it begins, or its times cannot be read.`, 'Give `start` and `end`, or `duration` such as "3d".'); b = a; }
        t.a = a; t.b = b;
    };
    tasks.forEach((t, i) => settle(t, tasks[i - 1], []));
    let lo = Math.min(...tasks.map((t) => t.a)), hi = Math.max(...tasks.map((t) => t.b));
    if (hi === lo) hi = lo + (date ? DAY : 1);
    const names = tasks.map((t) => block(t.label, { size: small, max: 220 })), sections = [...new Set(tasks.map((t) => t.section).filter((s) => s != null))], side = Math.max(...names.map((b) => b.w), ...sections.map((s) => widthOf(String(s), small, 600))) + 22;
    const W = spec.width || Math.max(520, Math.min(980, tasks.length * 60 + 240)), X = (v) => side + ((v - lo) / (hi - lo)) * W, rowsAt = [], head = 28;
    let y = head, was = null;
    const bands = [];
    tasks.forEach((t, i) => {
        if (t.section !== was && t.section != null) { bands.push({ y, label: String(t.section), k: sections.indexOf(t.section) }); y += 24; }
        was = t.section;
        const h = Math.max(26, names[i].h + 8);
        rowsAt.push([y, h]); y += h;
    });
    const count = Math.max(3, Math.floor(W / 80));
    for (const t of ticks(lo, hi, date, count)) { scene.marks.push({ k: 'line', pts: [[X(t.v), head - 5], [X(t.v), y]], stroke: theme.grid, width: 1, role: 'grid' }); axisText(scene, block(t.text, { size: size - 2 }), X(t.v), 2, o); }
    bands.forEach((b) => { const t = theme.tones[TURN[b.k % TURN.length]]; scene.marks.push({ k: 'rect', x: 0, y: b.y + 2, w: side + W, h: 20, r: 3, fill: t[0], stroke: 'none', width: 0, role: 'section' }, { k: 'text', block: block(b.label, { size: small, weight: 600 }), x: 6, y: b.y + 4, align: 'start', ink: t[2], over: t[0], role: 'text' }); });
    const spot = new Map();
    tasks.forEach((t, i) => {
        const [ry, rh] = rowsAt[i], cy = ry + rh / 2, tone = t.tone || (t.critical ? 'red' : t.done ? 'grey' : t.section != null ? TURN[sections.indexOf(t.section) % TURN.length] : 'blue');
        scene.marks.push({ k: 'text', block: names[i], x: 6, y: cy - names[i].h / 2, align: 'start', ink: theme.ink, role: 'text' });
        const mile = t.milestone || t.b === t.a, x = X(t.a), w = mile ? 16 : Math.max(3, X(t.b) - x), n = { ...t, shape: mile ? 'diamond' : 'box', tone, w, h: 16, text: null, sub: null, data: t };
        const s = nodeOf(scene, n, mile ? x - 8 : x, cy - 8);
        if (t.progress && !mile) scene.marks.push({ k: 'rect', x: x + 1, y: cy + 3, w: Math.max(0, (w - 2) * Math.min(1, t.progress > 1 ? t.progress / 100 : t.progress)), h: 4, r: 2, fill: theme.tones[tone][1], stroke: 'none', width: 0, role: 'progress', top: true });
        spot.set(t.id, s);
    });
    // What waits for what: out at the end, down beside the bar, in at the beginning.
    for (const t of tasks) for (const id of t.after) {
        const p = spot.get(id), q = spot.get(t.id);
        if (!p || !q || spec.arrows === false) continue;
        const x0 = p.x + p.w, y0 = p.y + p.h / 2, x1 = q.x, y1 = q.y + q.h / 2, gap = y1 > y0 ? q.y - 5 : q.y + q.h + 5;
        const pts = x1 - x0 >= 14 ? [[x0, y0], [x1 - 10, y0], [x1 - 10, y1], [x1, y1]] : [[x0, y0], [x0 + 7, y0], [x0 + 7, gap], [x1 - 11, gap], [x1 - 11, y1], [x1, y1]];
        scene.edges.push({ id: `${id}->${t.id}`, e: { from: id, to: t.id, line: 'solid', head: 'arrow', tail: 'none', quiet: true }, from: id, to: t.id, pts, curve: false, round: 4, labels: [], shared: true });
    }
    if (spec.now != null) { const v = moment(spec.now).v; if (v >= lo && v <= hi) scene.marks.push({ k: 'line', pts: [[X(v), head - 8], [X(v), y]], stroke: theme.tones.red[1], width: 1.5, role: 'now' }); }
    return scene;
}
