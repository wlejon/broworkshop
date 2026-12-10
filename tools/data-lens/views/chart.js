// views/chart.js — bars (a category against a measure), lines (a measure
// over time or an ordered number) and scatter (two measures), on a canvas.
//
// spec: { view, x, y, versus (a second measure, see versus.js),
//         agg (see agg.js), scale: 'linear'|'log',
//         yDomain: 'zero'|'data'|[lo, hi], topN, other, labelAngle: 0|45|90,
//         horizontal (bars left to right, see sideways.js), opacity, pointSize }
// The manifest says what was drawn and how: the data's range against the
// axis's, how many marks crowd one place, which labels collide, how many
// categories were left off. heal.js turns those into findings.

import { clear, h } from '/lib/kit/index.js';
import { fitCanvas } from '/lib/kit/gauges.js';
import { fmtNum, tickText } from './format.js';
import { sidewaysBars, rowsThatFit, countText } from './sideways.js';
import { AGGS, aggOf, measureName, rowsBefore, sharesOf, addsUp } from './agg.js';
import { ownOrder } from './order.js';
import { versusOf, barsOf, versusFacts, versusLegend, sidesOnly, sideName, REST } from './versus.js';
import { describeWhere, applyRest } from '../filter.js';
import { partMonths, timed } from '../derive.js';

const INK = '#d7dde6', MUTED = '#97a1b2', GRID = '#1d2330', MARK = '#5c9dff', OTHER = '#6b7686', QUIET = '#2a3a55', ON_MARK = '#0b1220';
const FONT = '11px system-ui, "Segoe UI", sans-serif';
const LEGEND_PX = 28;   // one line of legend under the chart
// Split lines: distinct in hue and lightness on the dark ground.
const SERIES = ['#5c9dff', '#f2a93b', '#4fc28a', '#e0607e', '#b48cf2', '#d9d26a'];
const SPLIT_MAX = SERIES.length;

/** A line's facts: ends, extremes, and where its data stops (gaps wider than 1.5 steps). */
function lineFacts(pts) {
    const steps = pts.slice(1).map((p, i) => p.x - pts[i].x).sort((a, b) => a - b);
    const typical = steps.length ? steps[Math.floor(steps.length / 2)] : 0;
    const gaps = [];
    pts.forEach((p, i) => { if (i > 0 && typical > 0 && p.x - pts[i - 1].x > typical * 1.5) gaps.push(i); });
    const at = (p) => [String(p.label), +p.y.toPrecision(5)];
    const byY = pts.slice().sort((a, b) => b.y - a.y);
    // What is usual: the middle value, and the band four in five fall in.
    // "Highest" and "lowest" alone say nothing about a typical point.
    const quant = (p) => +byY[Math.round((1 - p) * (byY.length - 1))].y.toPrecision(5);
    const median = quant(0.5);
    return {
        median, p10: quant(0.1), p90: quant(0.9),
        peakRatio: median > 0 ? +(byY[0].y / median).toPrecision(2) : null,
        // The last value before each gap and the first after it.
        gapEdges: gaps.map((i) => [at(pts[i - 1]), at(pts[i])]),
        gapStarts: new Set(gaps),
        gaps: gaps.map((i) => [String(pts[i - 1].label), String(pts[i].label)]),
        first: at(pts[0]), last: at(pts[pts.length - 1]),
        highest: byY.slice(0, 3).map(at), lowest: byY.slice(-3).reverse().map(at),
        none: pts.none, thirds: pts.thirds,
    };
}

const DAY = 86400000;

/**
 * A count along dates or months is 0 where there are no rows, and not
 * unknown: `groups` with those days put in, between the first and the last
 * of `ends`. Returns { groups, none: { n, unit, longest: [from, to, n] } }.
 */
function withZeros(groups, ends, xf) {
    const monthly = xf.derivedFrom && xf.derivedFrom.unit === 'month';
    if (!groups.length || !ends.length || (!monthly && ends.some((k) => String(k).length !== 10))) return { groups };
    const sorted = ends.map(String).sort(), hi = Date.parse(sorted[sorted.length - 1]);
    const have = new Map(groups.map((g) => [String(g.key), g]));
    // Weekly or yearly dates are not days with holes.
    if (!monthly && (hi - Date.parse(sorted[0])) / DAY + 1 > 3 * sorted.length) return { groups };
    const out = [];
    let run = [], longest = [];
    for (let d = new Date(sorted[0]); +d <= hi; monthly ? d.setUTCMonth(d.getUTCMonth() + 1) : d.setUTCDate(d.getUTCDate() + 1)) {
        const key = d.toISOString().slice(0, monthly ? 7 : 10);
        if (have.has(key)) { run = []; out.push(have.get(key)); continue; }
        run.push(key);
        if (run.length > longest.length) longest = run;
        out.push({ key, v: 0, n: 0 });
    }
    const n = out.length - groups.length;
    return { groups: out, none: n ? { n, unit: monthly ? 'month' : 'day', longest: [longest[0], longest[longest.length - 1], longest.length] } : undefined };
}

/** The average over each third of a line's length, [[from, to, average]]: its two ends are two points, and no trend. */
function thirdsOf(pts) {
    if (pts.length < 12) return undefined;
    const lo = pts[0].x, third = (pts[pts.length - 1].x - lo) / 3;
    return [0, 1, 2].map((k) => pts.filter((p) => Math.min(2, Math.floor((p.x - lo) / third)) === k)).filter((ps) => ps.length)
        .map((ps) => [String(ps[0].label), String(ps[ps.length - 1].label), +(ps.reduce((s, p) => s + p.y, 0) / ps.length).toPrecision(3)]);
}

function rowsFor(data, spec) {
    const q = bro.table;
    const { table, prof } = data;
    const only = sidesOnly(spec, prof);
    if (!spec.x && !only) throw new Error(`a ${spec.view} view needs an x field` + (spec.view === 'bar' ? `; without one, bars are the two sides of a filter: one for the rows where keeps, one for the others (versus "${REST}"), so where must say which rows` : ''));
    const xf = prof.byName[spec.x], yf = spec.y ? prof.byName[spec.y] : null;
    if (spec.view === 'scatter') {
        // Each point named by the row's own name, when a text field is one
        // (unique to nearly every row), so the edges can be told as pairs.
        const nameF = prof.fields.find((f) => (f.kind === 'text' || f.kind === 'category') && f.distinct >= prof.rows * 0.9 && f.name !== spec.x && f.name !== spec.y);
        const sel = { x: spec.x, y: spec.y };
        if (nameF) sel.n = nameF.name;
        const rows = table.query().where(q.and(q.isNotNull(q.col(spec.x)), q.isNotNull(q.col(spec.y))))
            .select(sel).limit(spec.maxPoints || 50000).toArray();
        return { points: rows.map((r) => ({ x: Number(r.x), y: Number(r.y), label: nameF ? String(r.n) : undefined })), total: prof.rows - Math.max(xf.nulls, yf.nulls), nameField: nameF ? nameF.name : null };
    }
    const how = AGGS[aggOf(spec)];
    // n: the values behind each group, which an average of the rest weighs by.
    const valuesOf = (qy) => qy.agg({ v: how.of(q, spec.y), n: yf ? q.count(q.col(spec.y)) : q.count() }).toArray();
    const groupsOf = (qy) => only ? valuesOf(qy).map((g) => ({ key: sideName(spec, prof), v: Number(g.v), n: Number(g.n) })) : valuesOf(qy.groupBy(spec.x))
        .filter((g) => g[spec.x] != null).map((g) => ({ key: g[spec.x], v: Number(g.v), n: Number(g.n) }));
    if (spec.view === 'line') {
        if (!timed(xf) && !['number', 'id'].includes(xf.kind)) throw new Error(`a line needs a time or a number for x, and ${spec.x} is ${xf.kind === 'bool' ? 'true or false' : 'a set of labels'}: use bars`);
        const num = (k) => (timed(xf) ? Date.parse(k) : Number(k));
        const counts = aggOf(spec) === 'count' && timed(xf);
        const ends = counts ? groupsOf(table.query()).map((g) => g.key) : [];
        const lineOf = (found) => {
            const { groups, none } = counts ? withZeros(found, ends, xf) : { groups: found };
            groups.sort((a, b) => num(a.key) - num(b.key));
            let pts = groups.map((g) => ({ x: num(g.key), y: g.v, label: g.key }));
            const thirds = timed(xf) ? thirdsOf(pts) : undefined;
            // A trailing average over `smooth` steps: the rhythm underneath the
            // noise. By distance, not by count: the first day after a closure
            // is not averaged with the days before it.
            const w = Math.max(1, Math.floor(spec.smooth || 1));
            if (w > 1 && pts.length > 1) {
                const raw = pts, steps = raw.slice(1).map((p, i) => p.x - raw[i].x).sort((a, b) => a - b);
                const reach = (w - 0.5) * steps[Math.floor(steps.length / 2)];
                let sum = 0, from = 0;
                pts = raw.map((p, i) => {
                    sum += p.y;
                    while (p.x - raw[from].x > reach) sum -= raw[from++].y;
                    return { x: p.x, y: sum / (i - from + 1), label: p.label };
                });
                // The first few have too little behind them to be an average.
                const full = pts.filter((p) => p.x - raw[0].x > reach * (w - 1.5) / (w - 0.5));
                pts = full.length ? full : pts.slice(-1);
            }
            return Object.assign(pts, { none, thirds });
        };
        // One line per value of a category: the stores, the products.
        const sf = spec.split && prof.byName[spec.split];
        if (sf) {
            const vals = sf.top.slice(0, SPLIT_MAX).map((t) => t.value);
            const series = vals.map((v) => ({ name: String(v), points: lineOf(groupsOf(table.query().where(q.eq(spec.split, v)))) })).filter((s) => s.points.length);
            for (const s of series) for (const p of s.points) p.s = s.name;
            return { points: series.flatMap((s) => s.points), series, total: series.reduce((n, s) => n + s.points.length, 0), splitTotal: sf.distinct };
        }
        const pts = lineOf(groupsOf(table.query()));
        return { points: pts, series: [{ name: '', points: pts }], total: pts.length };
    }
    const versus = versusOf(spec, prof);
    const shares = aggOf(spec) === 'share' ? sharesOf(data, spec) : null;
    let groups = shares ? shares.groups : groupsOf(table.query());
    let sides = null;
    if (versus) {
        const rest = versus === REST ? applyRest(data.all, spec.where, prof) : null;
        const second = new Map((rest ? groupsOf(rest.query())
            : table.query().groupBy(spec.x).agg({ v: how.of(q, versus), n: q.count(q.col(versus)) }).toArray().map((g) => ({ key: g[spec.x], v: Number(g.v), n: Number(g.n) })))
            .filter((g) => g.n > 0).map((g) => [g.key, g]));
        // A category without both has nothing to compare.
        const firsts = groups.filter((g) => g.n > 0);
        groups = firsts.filter((g) => second.has(g.key)).map((g) => Object.assign(g, { v2: second.get(g.key).v, n2: second.get(g.key).n }));
        if (rest) {
            const all = (t) => Number(t.query().agg({ v: how.of(q, spec.y) }).toArray()[0].v);
            // What else differs: a typical row of each side, by every measure.
            const avgOf = (t, f) => Number(t.query().agg({ v: q.avg(f) }).toArray()[0].v);
            const others = prof.fields.filter((f) => f.kind === 'number' && f.name !== spec.y && f.distinct > 1).slice(0, 4)
                .map((f) => [f.name, avgOf(table, f.name), avgOf(rest, f.name)]).filter(([, a, b]) => isFinite(a) && isFinite(b));
            sides = { a: all(table), b: all(rest), others, oneSided: firsts.length + second.size - 2 * groups.length };
        }
    }
    // A filtered count knows what it is out of, as a share does.
    const before = aggOf(spec) === 'count' && !versus ? rowsBefore(data, spec, spec.x) : null;
    // "82 of 82" on every bar says nothing: then the filter only picked groups.
    if (before && groups.some((g) => g.v < before.get(String(g.key)))) for (const g of groups) Object.assign(g, { kept: g.v, all: before.get(String(g.key)) });
    // Of equal shares the one of more rows says more: 12 of 12 before 1 of 1.
    groups.sort((a, b) => b.v - a.v || (shares ? b.n - a.n : 0));
    const total = groups.length;
    let bars = groups;
    let other = null;
    if (spec.topN && groups.length > spec.topN) {
        bars = groups.slice(0, spec.topN);
        if (spec.other) {
            const rest = groups.slice(spec.topN);
            // One growth rate per city is fine as a sum; twenty cities' added
            // up is not: the rest of a rate is its average.
            const restOf = aggOf(spec) === 'sum' && !addsUp(spec.y) ? (gs) => gs.reduce((s, g) => s + g.v, 0) / gs.reduce((s, g) => s + g.n, 0) : how.rest;
            const a = aggOf(spec);
            other = { key: `other (${rest.length})`, v: restOf(rest), other: true,
                is: a === 'share' ? 'share together' : a === 'avg' || (a === 'sum' && !addsUp(spec.y)) ? 'average' : a === 'max' ? 'highest' : a === 'min' ? 'lowest' : 'total' };
            if (rest[0].all != null) for (const k of ['kept', 'all']) other[k] = rest.reduce((s, g) => s + g[k], 0);
            if (versus) other.v2 = how.rest(rest.map((g) => ({ v: g.v2, n: g.n2 })));
        }
    }
    // Cut to the highest few it is a ranking, and stays one.
    const rank = !only && bars.length === groups.length ? ownOrder(bars.map((b) => b.key), prof.byName[spec.x].kind) : null;
    if (rank) bars = bars.slice().sort((a, b) => (rank(a.key) < rank(b.key) ? -1 : 1));
    return { inOrder: !!rank, bars: other ? bars.concat([other]) : bars, total, other: !!other, versus, sides, only, shareOf: shares && shares.of };
}

function domainOf(values, spec) {
    let lo = Math.min(...values), hi = Math.max(...values);
    if (Array.isArray(spec.yDomain)) {
        // A log axis can't start at zero or below: from the smallest positive value instead.
        const pos = values.filter((v) => v > 0);
        const plo = spec.scale === 'log' && !(spec.yDomain[0] > 0) ? Math.pow(10, Math.floor(Math.log10(pos.length ? Math.min(...pos) : 1))) : spec.yDomain[0];
        return { lo: plo, hi: spec.yDomain[1], pinned: true };
    }
    if (spec.scale === 'log') {
        const pos = values.filter((v) => v > 0);
        lo = pos.length ? Math.min(...pos) : 1;
        return { lo: Math.pow(10, Math.floor(Math.log10(lo))), hi: Math.pow(10, Math.ceil(Math.log10(Math.max(hi, lo * 10)))) };
    }
    if (spec.yDomain !== 'data' || spec.view === 'bar') lo = Math.min(0, lo);
    if (hi === lo) hi = lo + 1;
    const pad = (hi - lo) * 0.04;
    return { lo: spec.yDomain === 'data' && lo !== 0 ? lo - pad : lo, hi: hi + pad };
}

function scaler(d, scale, px0, px1) {
    if (scale === 'log') {
        const a = Math.log10(d.lo), b = Math.log10(d.hi);
        return (v) => px0 + (Math.log10(Math.max(v, d.lo * 1e-3)) - a) / (b - a) * (px1 - px0);
    }
    return (v) => px0 + (v - d.lo) / (d.hi - d.lo) * (px1 - px0);
}

function ticks(d, scale, n) {
    if (scale === 'log') {
        const out = [];
        if (!(d.lo > 0) || !(d.hi > d.lo)) return out;
        for (let e = Math.ceil(Math.log10(d.lo) - 1e-9); e <= Math.log10(d.hi) + 1e-9; e++) out.push(Math.pow(10, e));
        return out;
    }
    const raw = (d.hi - d.lo) / n;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
    const out = [];
    for (let v = Math.ceil(d.lo / step) * step; v <= d.hi + step * 1e-9; v += step) out.push(+v.toPrecision(12));
    return out;
}

// Ticks on calendar boundaries: years, months (every 1, 2, 3 or 6), or days,
// whichever gives at most `max` labels across the domain (ms since epoch).
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function timeTicks(d, max) {
    const days = (d.hi - d.lo) / 86400000;
    const out = [];
    const lo = new Date(d.lo);
    if (days > 365 * 3) {
        for (let y = lo.getUTCFullYear() + 1; Date.UTC(y, 0, 1) <= d.hi; y++) out.push({ t: Date.UTC(y, 0, 1), label: String(y) });
    } else if (days > 45) {
        const step = [1, 2, 3, 6].find((s) => days / 30.4 / s <= max) || 12;
        let y = lo.getUTCFullYear(), m = lo.getUTCMonth() + 1;
        for (; Date.UTC(y, m, 1) <= d.hi; m += 1) {
            if (m % step) continue;
            const t = Date.UTC(y, m, 1), dt = new Date(t);
            out.push({ t, label: dt.getUTCMonth() === 0 ? String(dt.getUTCFullYear()) : MONTHS[dt.getUTCMonth()] });
        }
    } else {
        const step = Math.max(1, Math.ceil(days / max));
        const first = Date.UTC(lo.getUTCFullYear(), lo.getUTCMonth(), lo.getUTCDate() + 1);
        for (let t = first; t <= d.hi; t += step * 86400000) {
            const dt = new Date(t);
            out.push({ t, label: `${MONTHS[dt.getUTCMonth()]} ${dt.getUTCDate()}` });
        }
    }
    return out;
}

/** `s`, or as much of it as fits in `maxW` px followed by an ellipsis. */
function fitText(ctx, s, maxW) {
    if (!(maxW < Infinity) || ctx.measureText(s).width <= maxW) return s;
    let lo = 0, hi = s.length;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (ctx.measureText(s.slice(0, mid) + '…').width <= maxW) lo = mid; else hi = mid - 1;
    }
    return s.slice(0, lo) + '…';
}

function sample(p, n) {
    const step = Math.max(1, Math.ceil(p.length / n));
    return p.filter((_, i) => i % step === 0 || i === p.length - 1).map((pt) => [String(pt.label), +pt.y.toPrecision(5)]);
}

function shortNum(v) {
    const a = Math.abs(v);
    if (a >= 1e9) return fmtNum(v / 1e9, a >= 1e10 ? 0 : 1) + 'B';
    if (a >= 1e6) return fmtNum(v / 1e6, a >= 1e7 ? 0 : 1) + 'M';
    if (a >= 1e4) return fmtNum(v / 1e3, 0) + 'k';
    return fmtNum(v, Number.isInteger(v) ? 0 : 2);
}

// How far each of two bars alone stands from the middle of a plot `w` wide:
// near enough to compare, however wide the page.
const apart = (w) => Math.min(w / 4, 160);

export const chartView = {
    name: 'chart',
    render(host, data, spec, legendPx = LEGEND_PX) {
        clear(host);
        const canvas = h('canvas.lens-canvas');
        const legend = h('div.lens-notice');
        host.appendChild(canvas);
        host.appendChild(legend);
        // The content box: clientWidth/Height include the host's padding.
        const cs = getComputedStyle(host);
        const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
        const W = Math.max(200, (host.clientWidth || 800) - padX), H = Math.max(160, (host.clientHeight || 480) - padY - legendPx);
        fitCanvas(canvas, { width: W, height: H });
        const ctx = canvas.getContext('2d');
        const dpr = window.devicePixelRatio || 1;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        ctx.font = FONT;

        const prepared = rowsFor(data, spec);
        const marks = [];
        const ys = prepared.bars ? prepared.bars.flatMap((b) => (prepared.versus ? [b.v, b.v2] : [b.v])) : prepared.points.map((p) => p.y);
        const m = { view: spec.view, marks: ys.length, notes: [] };
        if (!ys.length) {
            ctx.fillStyle = MUTED;
            ctx.fillText(prepared.only ? 'nothing to compare: one side has no rows' : 'nothing to draw: no rows have both fields', 16, 24);
            return Object.assign(m, { empty: true });
        }
        const yd = domainOf(ys, spec);
        const yTicks = ticks(yd, spec.scale, 5);
        const tick = (t) => tickText(t) + (prepared.shareOf ? '%' : '');
        m.axisLabels = yTicks.map(tick);
        const c = { ctx, W, H, prepared, spec, data, yd, ys, yTicks, tick, m, marks, plotted: [] };
        if (prepared.only) m.sides = [String(prepared.bars[0].key), REST];
        if (prepared.bars && spec.horizontal && !m.sides) {
            sidewaysBars(c, { scaler, fitText, yTicks, colors: { ink: INK, muted: MUTED, grid: GRID, mark: MARK, other: OTHER, quiet: QUIET } });
        } else chartView.upright(c);
        // How many rows this chart would hold turned sideways, for heal.
        if (prepared.bars) m.rowsFit = rowsThatFit(H);
        chartView.describe(c, canvas, legend);
        // The line under the chart wraps in a narrow card: drawn again with
        // the room it takes, or its end ("log scale") would be cut off.
        const took = Math.ceil(legend.getBoundingClientRect().height);
        return took > legendPx && legendPx === LEGEND_PX ? chartView.render(host, data, spec, took + 4) : m;
    },

    /** Values up the page: bars, lines and points. Fills c.marks, c.plotted, c.plotLen, c.Y and c.m. */
    upright(c) {
        const { ctx, W, H, prepared, spec, data, yd, yTicks, tick, m, marks, plotted } = c;
        const left = 14 + Math.max(...yTicks.map((t) => ctx.measureText(tick(t)).width));
        const angle = m.sides ? 0 : spec.labelAngle || 0;
        const rad = angle * Math.PI / 180;
        // Rotated labels get at most 140 px of height: longer ones end in an ellipsis.
        // Two sides alone have half the width each, for names that are conditions.
        const maxLabelW = angle ? 140 / Math.sin(rad) : m.sides ? 2 * apart(W - left - 14) - 12 : Infinity;
        const labels = prepared.bars ? (m.sides || prepared.bars.map((b) => String(b.key))).map((l) => fitText(ctx, l, maxLabelW)) : [];
        const widths = labels.map((l) => ctx.measureText(l).width);
        const longest = widths.length ? Math.max(...widths) : 0;
        const bottom = 22 + (angle ? Math.min(140, longest * Math.sin(rad)) : 0);
        const P = { l: left, r: W - 14, t: 12, b: H - bottom };
        // A rotated label runs left of its bar by w·cos(angle): leave room for the first ones.
        if (angle && angle < 90 && labels.length) {
            for (let k = 0; k < 3; k++) {
                const slot = (P.r - P.l) / labels.length;
                const need = Math.max(...widths.map((w, i) => w * Math.cos(rad) - (i + 0.5) * slot)) + 4;
                if (need <= P.l) break;
                P.l = Math.min(need, W * 0.4);
            }
        }
        const Y = scaler(yd, spec.scale, P.b, P.t);
        const sideX = (k) => (P.l + P.r) / 2 + (k ? 1 : -1) * apart(P.r - P.l);
        if (angle && angle < 90 && labels.length) {
            const slot = (P.r - P.l) / labels.length;
            m.labelsCut = widths.filter((w, i) => P.l + (i + 0.5) * slot - w * Math.cos(rad) < 0).length;
        }
        m.labelsShortened = labels.filter((l) => l.endsWith('…')).length;

        ctx.strokeStyle = GRID;
        ctx.fillStyle = MUTED;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (const t of yTicks) {
            const y = Y(t);
            if (y < P.t - 1 || y > P.b + 1) continue;
            ctx.beginPath(); ctx.moveTo(P.l, y + 0.5); ctx.lineTo(P.r, y + 0.5); ctx.stroke();
            ctx.fillText(tick(t), P.l - 6, y);
        }

        const zeroBars = [];  // bars whose value is 0, drawn as an empty slot
        ctx.save();
        ctx.beginPath(); ctx.rect(P.l, P.t, P.r - P.l, P.b - P.t); ctx.clip();
        if (prepared.bars) {
            const n = prepared.bars.length, slot = (P.r - P.l) / n, bw = Math.max(1, slot * 0.78);
            prepared.bars.forEach((b, i) => {
                const lit = m.sides || !spec.highlight || !spec.highlight.length || spec.highlight.includes(String(b.key));
                const parts = barsOf(b, prepared.versus, spec, lit, { mark: MARK, quiet: QUIET, other: OTHER }), w = m.sides ? 1.4 * apart(slot) : bw / parts.length;
                parts.forEach((part, k) => {
                    const x = m.sides ? sideX(k) - w / 2 : P.l + i * slot + (slot - bw) / 2 + k * w, y = Y(part.v), y0 = Y(spec.scale === 'log' ? yd.lo : Math.max(yd.lo, 0));
                    ctx.fillStyle = part.color;
                    plotted.push(Math.abs(y0 - y));
                    // A zero draws nothing: an empty slot reads as zero, and isn't
                    // a bar the eye should fail to find.
                    if (part.v === 0 && spec.scale !== 'log') { zeroBars.push(part.id); return; }
                    // Edges on whole pixels, so a thin bar is solid rather than
                    // smeared over half-lit rows. Drawn at least 1 px; declared at
                    // the height the data gives it, so a sliver is a finding.
                    const base = Math.round(y0), hpx = Math.round(Math.abs(y0 - y));
                    const top = y <= y0 ? base - hpx : base;
                    ctx.fillRect(x, y <= y0 ? base - Math.max(1, hpx) : base, w, Math.max(1, hpx));
                    marks.push({ id: part.id, x, y: top, w, h: hpx, color: ctx.fillStyle });
                });
            });
            // "12 of 16" in the bar's head, or over a bar too short for it: on
            // every bar or, where the bars are too narrow, on none.
            const counts = prepared.bars.map(countText);
            m.countsOnBars = counts.some(Boolean) && counts.every((t) => ctx.measureText(t).width + 4 <= bw);
            if (m.countsOnBars) prepared.bars.forEach((b, i) => {
                const y = Y(b.v), inside = P.b - y >= 20, lit = !(spec.highlight || []).length || spec.highlight.includes(String(b.key));
                ctx.fillStyle = inside && lit ? ON_MARK : INK;
                ctx.textAlign = 'center';
                ctx.textBaseline = inside ? 'top' : 'bottom';
                ctx.fillText(counts[i], P.l + (i + 0.5) * slot, inside ? y + 5 : y - 3);
            });
            // Two bars have room to say their values.
            if (m.sides) [prepared.bars[0].v, prepared.bars[0].v2].forEach((v, k) => {
                const y = Y(v), inside = P.b - y >= 24;
                ctx.fillStyle = inside ? ON_MARK : INK;
                ctx.textAlign = 'center';
                ctx.textBaseline = inside ? 'top' : 'bottom';
                ctx.fillText((+v.toPrecision(4)).toLocaleString('en-US'), sideX(k), inside ? y + 6 : y - 4);
            });
            m.slotPx = slot;
            m.zeroBars = zeroBars;
        } else {
            const xs = prepared.points.map((p) => p.x);
            const xd = { lo: Math.min(...xs), hi: Math.max(...xs) };
            if (xd.hi === xd.lo) xd.hi = xd.lo + 1;
            // A scatter's outermost points sit inside the plot, not on its
            // clipped edge: 2% of room each side.
            if (spec.view === 'scatter') { const pad = (xd.hi - xd.lo) * 0.02; xd.lo -= pad; xd.hi += pad; }
            const X = scaler(xd, 'linear', P.l, P.r);
            ctx.globalAlpha = spec.opacity != null ? spec.opacity : 1;
            ctx.fillStyle = MARK;
            ctx.strokeStyle = MARK;
            if (spec.view === 'line') {
                // Break each line where its data stops: a segment drawn across
                // missing dates would say there were values there.
                // Highlighted lines (by name) are drawn bright and on top; the
                // rest stay for comparison, dimmed. A stretch with no data is
                // a shaded band, so a missing fortnight reads as missing.
                const multi = prepared.series.length > 1;
                const names = prepared.series.map((s) => s.name);
                let hl = multi ? (spec.highlight || []).filter((k) => names.includes(k)) : [];
                if (hl.length === names.length) hl = [];   // every line picked out is none picked out
                const lit = (s) => !hl.length || hl.includes(s.name);
                const drawn = prepared.series.map((s, si) => ({ s, f: lineFacts(s.points), color: multi ? SERIES[si] : MARK }));
                m.lines = [];
                m.gapBands = [];
                for (const { s, f, color } of drawn) {
                    if (!lit(s)) continue;
                    for (const i of f.gapStarts) {
                        const x0 = X(s.points[i - 1].x), x1 = X(s.points[i].x);
                        ctx.globalAlpha = 0.14;
                        ctx.fillStyle = color;
                        ctx.fillRect(x0, P.t, x1 - x0, P.b - P.t);
                        ctx.globalAlpha = 1;
                        if (x1 - x0 > 44) {
                            ctx.fillStyle = MUTED;
                            ctx.textAlign = 'center';
                            ctx.textBaseline = 'top';
                            ctx.fillText('no data', (x0 + x1) / 2, P.t + 4);
                        }
                        m.gapBands.push({ series: s.name, from: String(s.points[i - 1].label), to: String(s.points[i].label), px: Math.round(x1 - x0) });
                    }
                }
                const order = drawn.filter((d) => !lit(d.s)).concat(drawn.filter((d) => lit(d.s)));
                for (const { s, f, color } of order) {
                    const on = lit(s);
                    ctx.globalAlpha = on ? 1 : 0.28;
                    ctx.lineWidth = on && hl.length ? 2 : multi ? 1.25 : 1.5;
                    ctx.strokeStyle = color;
                    ctx.beginPath();
                    s.points.forEach((p, i) => {
                        if (i === 0 || f.gapStarts.has(i)) ctx.moveTo(X(p.x), Y(p.y)); else ctx.lineTo(X(p.x), Y(p.y));
                    });
                    ctx.stroke();
                }
                ctx.globalAlpha = spec.opacity != null ? spec.opacity : 1;
                for (const { s, f, color } of drawn) {
                    delete f.gapStarts;
                    m.lines.push(Object.assign({ name: s.name, color, highlighted: hl.includes(s.name) }, f));
                }
                m.gaps = m.lines.flatMap((l) => l.gaps);
                if (multi) m.highlightMissingLines = (spec.highlight || []).filter((k) => !names.includes(k));
                else if ((spec.highlight || []).length) {
                    // One line: highlighted x values are marked points, labelled with their value.
                    const pts = prepared.series[0].points;
                    const at = new Map(pts.map((p) => [String(p.label), p]));
                    const key = (k) => (at.has(k) ? k : Array.from(at.keys()).find((l) => l.startsWith(k)));
                    m.highlightMissingLines = [];
                    m.pointsMarked = [];
                    ctx.font = FONT;
                    const found = [];
                    for (const k of spec.highlight) {
                        const p = at.get(key(k));
                        if (p) found.push(p); else m.highlightMissingLines.push(k);
                    }
                    // Where words may not go: every marked point, and the labels placed so far.
                    const taken = found.map((p) => ({ x: X(p.x) - 8, y: Y(p.y) - 8, w: 16, h: 16 }));
                    for (const p of found) {
                        const px = X(p.x), py = Y(p.y);
                        ctx.fillStyle = INK;
                        ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fill();
                        ctx.strokeStyle = MARK; ctx.lineWidth = 2;
                        ctx.beginPath(); ctx.arc(px, py, 7, 0, Math.PI * 2); ctx.stroke();
                        const label = `${String(p.label)}: ${shortNum(p.y)}`;
                        const w = ctx.measureText(label).width;
                        // Above the point, or beside or below it where that is
                        // off the plot or on another label or point.
                        const mid = Math.min(Math.max(px - w / 2, P.l), P.r - w);
                        const free = ([x, y]) => x >= P.l && x + w <= P.r && y >= P.t + 2 && y + 13 <= P.b &&
                            !taken.some((q) => x < q.x + q.w && x + w > q.x && y < q.y + q.h && y + 13 > q.y);
                        const spots = [[mid, py - 24], [px + 11, py - 6], [px - 11 - w, py - 6], [px + 11, py + 4], [px - 11 - w, py + 4], [mid, py + 11], [mid, py - 40], [mid, py + 27]];
                        const [lx, ly] = spots.find(free) || [mid, Math.max(P.t + 2, py - 24)];
                        ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
                        ctx.fillText(label, lx, ly);
                        taken.push({ x: lx, y: ly, w, h: 13 });
                        marks.push({ id: 'label:' + label, kind: 'label', x: lx, y: ly, w, h: 13 });
                        // The point too, as what no label may cover.
                        marks.push({ id: 'label:the point at ' + p.label, kind: 'label', x: px - 7, y: py - 7, w: 14, h: 14 });
                        m.pointsMarked.push([String(p.label), +p.y.toPrecision(5)]);
                    }
                }
                ctx.strokeStyle = MARK;
                ctx.fillStyle = MARK;
            }
            const r = spec.pointSize || (spec.view === 'line' ? 2 : 2.5);
            const cells = new Map();
            for (const p of prepared.points) {
                const px = X(p.x), py = Y(p.y);
                if (spec.view === 'scatter' || (prepared.points.length <= 200 && prepared.series.length === 1)) ctx.fillRect(px - r, py - r, r * 2, r * 2);
                plotted.push(P.b - py);
                const key = Math.floor(px / 3) + ',' + Math.floor(py / 3);
                cells.set(key, (cells.get(key) || 0) + 1);
            }
            ctx.globalAlpha = 1;
            // Named points: the highlighted ones, or else the edges (the
            // highest of each measure), ringed and labelled with their name.
            if (spec.view === 'scatter' && prepared.nameField && prepared.points.length) {
                const pts = prepared.points;
                const find = (k) => {
                    const lk = String(k).toLowerCase();
                    return pts.find((p) => p.label.toLowerCase() === lk) || pts.find((p) => p.label.toLowerCase().startsWith(lk));
                };
                let named;
                if ((spec.highlight || []).length) {
                    named = spec.highlight.map((k) => [k, find(k)]);
                    m.highlightMissingLines = named.filter(([, p]) => !p).map(([k]) => k);
                    named = named.filter(([, p]) => p).map(([, p]) => p);
                } else {
                    const top = (f) => pts.reduce((a, b) => (f(b) > f(a) ? b : a));
                    named = [top((p) => p.y), top((p) => p.x)];
                }
                named = named.filter((p, i) => named.indexOf(p) === i).slice(0, 6);
                const placed = [];
                ctx.font = FONT;
                m.pointsMarked = [];
                for (const p of named) {
                    const px = X(p.x), py = Y(p.y);
                    ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
                    ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.stroke();
                    const label = p.label;
                    const w = ctx.measureText(label).width;
                    // Right of the point, or left when that runs off the plot;
                    // below instead when it would sit on a label already placed.
                    let lx = px + 9 + w > P.r ? px - 9 - w : px + 9, ly = Math.max(P.t, py - 7);
                    const hits = (x, y) => placed.some((q) => x < q.x + q.w && x + w > q.x && y < q.y + 13 && y + 13 > q.y);
                    if (hits(lx, ly)) ly = Math.min(P.b - 13, py + 8);
                    if (hits(lx, ly)) continue;
                    ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
                    ctx.fillText(label, lx, ly);
                    placed.push({ x: lx, y: ly, w });
                    marks.push({ id: 'label:' + label, kind: 'label', x: lx, y: ly, w, h: 13 });
                    m.pointsMarked.push([label, p.x, p.y]);
                }
            }
            let crowded = 0;
            for (const c of cells.values()) if (c > 1) crowded += c;
            m.overplot = prepared.points.length ? crowded / prepared.points.length : 0;
            m.xDomain = [xd.lo, xd.hi];
            ctx.restore();
            ctx.save();
            ctx.fillStyle = MUTED;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            const xf = data.prof.byName[spec.x];
            const xt = timed(xf) ? timeTicks(xd, Math.max(3, Math.floor((P.r - P.l) / 90))) : ticks(xd, 'linear', 6).map((t) => ({ t, label: xf.year ? String(t) : tickText(t) }));
            for (const { t, label } of xt) ctx.fillText(label, X(t), P.b + 6);
        }
        ctx.restore();

        // Category labels, declared with the box each was drawn in (rotated
        // about its anchor) so bro.eye judges clashes against the pixels.
        if (prepared.bars) {
            const slot = (P.r - P.l) / labels.length;
            ctx.fillStyle = INK;
            labels.forEach((l, i) => {
                const cx = m.sides ? sideX(i) : P.l + i * slot + slot / 2, w = ctx.measureText(l).width, ay = P.b + 6;
                ctx.save();
                ctx.translate(cx, ay);
                if (angle) {
                    ctx.rotate(-angle * Math.PI / 180);
                    ctx.textAlign = 'right';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(l, 0, 0);
                    marks.push({ id: 'label:' + l, kind: 'label', x: cx - w, y: ay - 6.5, w, h: 13, angle, originX: cx, originY: ay });
                } else {
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'top';
                    ctx.fillText(l, 0, 0);
                    marks.push({ id: 'label:' + l, kind: 'label', x: cx - w / 2, y: ay, w, h: 13 });
                }
                ctx.restore();
            });
        }

        c.plotLen = P.b - P.t;
        c.Y = Y;
        // The share of the chart's height the names left for the bars.
        if (prepared.bars) m.plotShare = c.plotLen / H;
    },

    /** The manifest's judgments and numbers, and the line under the chart. */
    describe(c, canvas, legend) {
        const { prepared, spec, data, yd, ys, m, marks, plotted, Y } = c;
        const clipped = ys.filter((v) => v < yd.lo - 1e-9 || v > yd.hi + 1e-9 || (spec.scale === 'log' && v <= 0)).length;
        // plotted: each mark's length along the value axis, to judge crowding.
        const sorted = plotted.slice().sort((a, b) => a - b);
        const plotH = c.plotLen;
        m.squashed = sorted.length >= 4 ? sorted[Math.floor(sorted.length * 0.75)] / plotH : 1;
        // Lines and points: how much of the height the bulk of the values
        // (2nd to 98th percentile) spans, and which few values set the scale.
        if (prepared.points && prepared.points.length >= 20 && spec.scale !== 'log') {
            const byY = prepared.points.slice().sort((a, b) => a.y - b.y);
            const lo = byY[Math.floor(byY.length * 0.02)].y, hi = byY[Math.floor(byY.length * 0.98)].y;
            m.spread = Math.abs(Y(lo) - Y(hi)) / plotH;
            const far = hi + 3 * Math.max(hi - lo, Math.abs(hi) * 0.05);
            m.outliers = byY.filter((p) => p.y > far).reverse().slice(0, 4)
                .map((p) => ({ label: String(p.label), value: +p.y.toPrecision(5), x: spec.view === 'scatter' ? p.x : undefined, series: p.s }));
        }
        m.yDomain = [yd.lo, yd.hi];
        m.yPinned = !!yd.pinned;
        m.dataY = [Math.min(...ys), Math.max(...ys)];
        m.clipped = clipped;
        m.scale = spec.scale || 'linear';
        m.categoriesShown = prepared.bars ? prepared.bars.length - (prepared.other ? 1 : 0) : null;
        m.categoriesTotal = prepared.bars ? prepared.total : null;
        m.otherBucket = !!prepared.other;
        if (prepared.other) m.otherIs = prepared.bars[prepared.bars.length - 1].is;
        m.pointsTotal = prepared.points ? prepared.total : null;
        m.allPositive = ys.every((v) => v > 0);

        const parts = [];
        const a = aggOf(spec), yLabel = a === 'count' ? 'count' : `${a} of ${spec.y}`;
        if (spec.view !== 'scatter') m.measure = measureName(spec, data.prof);
        if (prepared.shareOf) { m.shareOf = prepared.shareOf.length; m.shareWhere = describeWhere(prepared.shareOf, data.prof); }
        parts.push(prepared.shareOf ? `percent of each ${spec.x}'s rows ${m.shareWhere}`
            : spec.view === 'scatter' ? `${spec.y} against ${spec.x}` : `${yLabel} by ${spec.x}` + (m.lines && m.lines.length > 1 ? `, one line per ${spec.split}` : ''));
        if (prepared.splitTotal > SPLIT_MAX) parts.push(`the ${SPLIT_MAX} most common of ${prepared.splitTotal} ${spec.split}`);
        if (m.categoriesShown != null && m.categoriesShown < m.categoriesTotal) {
            parts.push(`top ${m.categoriesShown} of ${m.categoriesTotal} ${spec.x}` + (m.otherBucket ? `, the rest as other (their ${m.otherIs})` : ''));
        }
        if (prepared.versus) m.versus = versusFacts(prepared.bars, prepared.versus, spec, prepared.sides);
        const pair = m.versus ? versusLegend(m, spec, MARK, data.prof) : null;
        if (pair) parts[0] = m.sides ? m.measure : `each ${spec.x}, two bars`;
        // An average of part of a month is still an average; its total is not its total.
        if (spec.x && spec.view !== 'scatter' && ['sum', 'count'].includes(a)) {
            const drawn = new Set((prepared.bars || prepared.points).map((b) => String(prepared.bars ? b.key : b.label)));
            m.partMonths = partMonths(data.prof, data.prof.byName[spec.x]).filter(([k]) => drawn.has(k));
            for (const [k, has, of] of m.partMonths) parts.push(`${k} has only ${has} of its ${of} days`);
        }
        if (pair && pair.note) parts.push(pair.note);
        if (m.scale === 'log') parts.push('log scale');
        if (m.gaps && m.gaps.length) parts.push(`${m.gaps.length} gap${m.gaps.length > 1 ? 's' : ''} with no data`);
        const none = (m.lines || []).filter((l) => l.none);
        if (none.length === 1 || (none.length && m.lines.length === 1)) parts.push(`${none[0].name ? none[0].name + ': ' : ''}${none[0].none.n} ${none[0].none.unit}${none[0].none.n > 1 ? 's' : ''} with no rows counted as 0`);
        else if (none.length) parts.push(`${none[0].none.unit}s with no rows counted as 0`);
        if (spec.view === 'line' && spec.smooth > 1) {
            const xf = data.prof.byName[spec.x];
            m.smoothed = `the last ${Math.floor(spec.smooth)} ${xf.kind === 'time' ? 'days' : timed(xf) ? xf.derivedFrom.unit + 's' : 'points'}`;
            parts.push(`each point the average of ${m.smoothed}`);
        }
        const shownHl = m.lines && m.lines.length > 1 ? m.lines.filter((l) => l.highlighted && m.lines.some((o) => !o.highlighted)).map((l) => l.name)
            : m.pointsMarked ? m.pointsMarked.map(([k]) => k)
            : prepared.bars ? (spec.highlight || []).filter((k) => prepared.bars.some((b) => String(b.key) === k)) : [];
        if (spec.view === 'scatter' && m.pointsMarked && m.pointsMarked.length && !(spec.highlight || []).length) {
            parts.push(`named: the highest ${spec.y} and the highest ${spec.x}`);
        } else if (shownHl.length) parts.push('highlighted: ' + shownHl.join(', '));
        legend.textContent = parts.join(' · ');
        for (const [name, color] of pair ? pair.keys : []) legend.appendChild(h('span.lens-key', null, h('i', { style: `background:${color}` }), name));
        if (m.lines && m.lines.length > 1) {
            const anyLit = m.lines.some((l) => l.highlighted);
            for (const l of m.lines) {
                legend.appendChild(h('span.lens-key' + (anyLit && !l.highlighted ? '.dim' : ''), null, h('i', { style: `background:${l.color}` }), l.name));
            }
        }
        // What was drawn, as numbers: the companion reads its answer off these.
        if (prepared.bars) {
            m.series = prepared.bars.slice(0, 40).map((b) => [String(b.key), +b.v.toPrecision(6)]);
            m.inOrder = prepared.inOrder;
            const counted = prepared.bars.slice(0, 40).filter((b) => b.all != null && !b.other);
            if (counted.length && m.shareOf !== 0) m.outOf = counted.map((b) => [String(b.key), b.kept, b.all]);
            const rest = prepared.bars.find((b) => b.other && b.all != null);
            if (rest && m.shareOf !== 0) m.otherOutOf = [rest.kept, rest.all];
        } else if (spec.view === 'line') {
            // Sampled evenly, fewer per line when there are several; lineFacts
            // names the extremes and gaps sampling could step over.
            const per = m.lines.length > 1 ? 12 : 40;
            m.series = prepared.series.length > 1 ? null : sample(prepared.points, per);
            if (m.lines.length > 1) m.lineSamples = prepared.series.map((s) => sample(s.points, per));
        } else {
            const p = prepared.points, n = p.length;
            const mx = p.reduce((s, a) => s + a.x, 0) / n, my = p.reduce((s, a) => s + a.y, 0) / n;
            let sxy = 0, sxx = 0, syy = 0;
            for (const a of p) { sxy += (a.x - mx) * (a.y - my); sxx += (a.x - mx) ** 2; syy += (a.y - my) ** 2; }
            m.series = { points: n, pearson: +(sxy / Math.sqrt(sxx * syy || 1)).toFixed(3), x: [Math.min(...p.map((a) => a.x)), Math.max(...p.map((a) => a.x))], y: m.dataY };
            // Two fields measuring the same thing ("bro.durationMs" against
            // "chromium.durationMs"): which one is higher, point by point.
            const unit = (f) => String(f).split(/[._\s]/).pop().toLowerCase();
            if (unit(spec.x) === unit(spec.y)) {
                const xOver = p.filter((a) => a.x > a.y).length, yOver = p.filter((a) => a.y > a.x).length;
                m.series.higher = [[spec.x, xOver], [spec.y, yOver]];
            }
            // The points at the edges, each as one row's own pair: the highest
            // x and the highest y are rarely the same row.
            if (prepared.nameField) {
                const pick = (cmp) => p.slice().sort(cmp).slice(0, 2);
                const edge = new Map();
                for (const [why, pts] of [['highest ' + spec.x, pick((a, b) => b.x - a.x)], ['highest ' + spec.y, pick((a, b) => b.y - a.y)],
                    ['lowest ' + spec.x, pick((a, b) => a.x - b.x)], ['lowest ' + spec.y, pick((a, b) => a.y - b.y)]]) {
                    for (const pt of pts) if (!edge.has(pt.label)) edge.set(pt.label, { why, pt });
                }
                const keep = (v) => (Number.isInteger(v) ? v : +v.toPrecision(6));
                m.series.edges = Array.from(edge.values()).map(({ why, pt }) => [why, pt.label, keep(pt.x), keep(pt.y)]);
                m.series.nameField = prepared.nameField;
            }
        }
        m.highlightMissing = m.highlightMissingLines || (spec.highlight || []).filter((k) => prepared.bars && !prepared.bars.some((b) => String(b.key) === k));
        m.notice = true;
        // Into page coordinates, once the legend below is filled and the
        // layout final: what bro.eye.marks measures the frame in.
        const cr = canvas.getBoundingClientRect();
        m.drawn = marks.map((k) => Object.assign(k, { x: k.x + cr.left, y: k.y + cr.top },
            k.originX != null ? { originX: k.originX + cr.left, originY: k.originY + cr.top } : {}));
        return m;
    },
};
