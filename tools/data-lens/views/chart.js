// views/chart.js — bars (a category against a measure), lines (a measure
// over time or an ordered number) and scatter (two measures), on a canvas.
//
// spec: { view, x, y, agg: 'sum'|'avg'|'count', scale: 'linear'|'log',
//         yDomain: 'zero'|'data'|[lo, hi], topN, other, labelAngle: 0|45|90,
//         opacity, pointSize }
// The manifest says what was drawn and how: the data's range against the
// axis's, how many marks crowd one place, which labels collide, how many
// categories were left off. heal.js turns those into findings.

import { clear, h } from '/lib/kit/index.js';
import { fitCanvas } from '/lib/kit/gauges.js';
import { fmtNum } from './format.js';

const INK = '#d7dde6', MUTED = '#97a1b2', GRID = '#1d2330', MARK = '#5c9dff', OTHER = '#6b7686';
const FONT = '11px system-ui, "Segoe UI", sans-serif';

function rowsFor(data, spec) {
    const q = bro.table;
    const { table, prof } = data;
    const xf = prof.byName[spec.x], yf = spec.y ? prof.byName[spec.y] : null;
    if (spec.view === 'scatter') {
        const rows = table.query().where(q.and(q.isNotNull(q.col(spec.x)), q.isNotNull(q.col(spec.y))))
            .select({ x: spec.x, y: spec.y }).limit(spec.maxPoints || 50000).toArray();
        return { points: rows.map((r) => ({ x: Number(r.x), y: Number(r.y) })), total: prof.rows - Math.max(xf.nulls, yf.nulls) };
    }
    const agg = spec.agg === 'count' || !yf ? { v: q.count() }
        : spec.agg === 'avg' ? { v: q.avg(spec.y) } : { v: q.sum(spec.y) };
    const groups = table.query().groupBy(spec.x).agg(agg).toArray()
        .filter((g) => g[spec.x] != null).map((g) => ({ key: g[spec.x], v: Number(g.v) }));
    if (spec.view === 'line') {
        const num = (k) => (xf.kind === 'time' ? Date.parse(k) : Number(k));
        groups.sort((a, b) => num(a.key) - num(b.key));
        return { points: groups.map((g) => ({ x: num(g.key), y: g.v, label: g.key })), total: groups.length };
    }
    groups.sort((a, b) => b.v - a.v);
    const total = groups.length;
    let bars = groups;
    let other = null;
    if (spec.topN && groups.length > spec.topN) {
        bars = groups.slice(0, spec.topN);
        if (spec.other) {
            const rest = groups.slice(spec.topN);
            const v = spec.agg === 'avg' ? rest.reduce((s, g) => s + g.v, 0) / rest.length : rest.reduce((s, g) => s + g.v, 0);
            other = { key: `other (${rest.length})`, v, other: true };
        }
    }
    return { bars: other ? bars.concat([other]) : bars, total, other: !!other };
}

function domainOf(values, spec) {
    let lo = Math.min(...values), hi = Math.max(...values);
    if (Array.isArray(spec.yDomain)) return { lo: spec.yDomain[0], hi: spec.yDomain[1], pinned: true };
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
        for (let e = Math.log10(d.lo); e <= Math.log10(d.hi) + 1e-9; e++) out.push(Math.pow(10, e));
        return out;
    }
    const raw = (d.hi - d.lo) / n;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
    const out = [];
    for (let v = Math.ceil(d.lo / step) * step; v <= d.hi + step * 1e-9; v += step) out.push(+v.toPrecision(12));
    return out;
}

function shortNum(v) {
    const a = Math.abs(v);
    if (a >= 1e9) return fmtNum(v / 1e9, a >= 1e10 ? 0 : 1) + 'B';
    if (a >= 1e6) return fmtNum(v / 1e6, a >= 1e7 ? 0 : 1) + 'M';
    if (a >= 1e4) return fmtNum(v / 1e3, 0) + 'k';
    return fmtNum(v, Number.isInteger(v) ? 0 : 2);
}

export const chartView = {
    name: 'chart',
    render(host, data, spec) {
        clear(host);
        const canvas = h('canvas.lens-canvas', { id: 'lens-canvas' });
        const legend = h('div.lens-notice', { id: 'lens-notice' });
        host.appendChild(canvas);
        host.appendChild(legend);
        // The content box: clientWidth/Height include the host's padding.
        const cs = getComputedStyle(host);
        const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
        const W = Math.max(200, (host.clientWidth || 800) - padX), H = Math.max(160, (host.clientHeight || 480) - padY - 28);
        fitCanvas(canvas, { width: W, height: H });
        const ctx = canvas.getContext('2d');
        const dpr = window.devicePixelRatio || 1;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);
        ctx.font = FONT;

        const prepared = rowsFor(data, spec);
        const ys = prepared.bars ? prepared.bars.map((b) => b.v) : prepared.points.map((p) => p.y);
        const m = { view: spec.view, marks: ys.length, notes: [] };
        if (!ys.length) {
            ctx.fillStyle = MUTED;
            ctx.fillText('nothing to draw: no rows have both fields', 16, 24);
            return Object.assign(m, { empty: true });
        }
        const yd = domainOf(ys, spec);
        const yTicks = ticks(yd, spec.scale, 5);
        const left = 14 + Math.max(...yTicks.map((t) => ctx.measureText(shortNum(t)).width));
        const angle = spec.labelAngle || 0;
        const labels = prepared.bars ? prepared.bars.map((b) => String(b.key)) : [];
        const longest = labels.length ? Math.max(...labels.map((l) => ctx.measureText(l).width)) : 0;
        const bottom = 22 + (angle ? Math.min(140, longest * Math.sin(angle * Math.PI / 180)) : 0);
        const P = { l: left, r: W - 14, t: 12, b: H - bottom };
        const Y = scaler(yd, spec.scale, P.b, P.t);

        ctx.strokeStyle = GRID;
        ctx.fillStyle = MUTED;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (const t of yTicks) {
            const y = Y(t);
            if (y < P.t - 1 || y > P.b + 1) continue;
            ctx.beginPath(); ctx.moveTo(P.l, y + 0.5); ctx.lineTo(P.r, y + 0.5); ctx.stroke();
            ctx.fillText(shortNum(t), P.l - 6, y);
        }

        const clipped = ys.filter((v) => v < yd.lo - 1e-9 || v > yd.hi + 1e-9 || (spec.scale === 'log' && v <= 0)).length;
        const plotted = [];   // screen y of every mark, to judge crowding
        ctx.save();
        ctx.beginPath(); ctx.rect(P.l, P.t, P.r - P.l, P.b - P.t); ctx.clip();
        if (prepared.bars) {
            const n = prepared.bars.length, slot = (P.r - P.l) / n, bw = Math.max(1, slot * 0.78);
            prepared.bars.forEach((b, i) => {
                const x = P.l + i * slot + (slot - bw) / 2, y = Y(b.v), y0 = Y(spec.scale === 'log' ? yd.lo : Math.max(yd.lo, 0));
                ctx.fillStyle = b.other ? OTHER : MARK;
                ctx.fillRect(x, Math.min(y, y0), bw, Math.max(1, Math.abs(y0 - y)));
                plotted.push(Math.abs(y0 - y));
            });
            m.slotPx = slot;
        } else {
            const xs = prepared.points.map((p) => p.x);
            const xd = { lo: Math.min(...xs), hi: Math.max(...xs) };
            if (xd.hi === xd.lo) xd.hi = xd.lo + 1;
            const X = scaler(xd, 'linear', P.l, P.r);
            ctx.globalAlpha = spec.opacity != null ? spec.opacity : 1;
            ctx.fillStyle = MARK;
            ctx.strokeStyle = MARK;
            if (spec.view === 'line') {
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                prepared.points.forEach((p, i) => (i ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y))));
                ctx.stroke();
            }
            const r = spec.pointSize || (spec.view === 'line' ? 2 : 2.5);
            const cells = new Map();
            for (const p of prepared.points) {
                const px = X(p.x), py = Y(p.y);
                if (spec.view === 'scatter' || prepared.points.length <= 200) ctx.fillRect(px - r, py - r, r * 2, r * 2);
                plotted.push(P.b - py);
                const key = Math.floor(px / 3) + ',' + Math.floor(py / 3);
                cells.set(key, (cells.get(key) || 0) + 1);
            }
            ctx.globalAlpha = 1;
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
            for (const t of ticks(xd, 'linear', 6)) {
                const label = xf.kind === 'time' ? new Date(t).toISOString().slice(0, 10) : shortNum(t);
                ctx.fillText(label, X(t), P.b + 6);
            }
        }
        ctx.restore();

        // Category labels: measured, so collisions are counted, not guessed.
        m.labelCollisions = 0;
        if (prepared.bars) {
            const n = prepared.bars.length, slot = (P.r - P.l) / n;
            ctx.fillStyle = INK;
            let lastEnd = -Infinity;
            labels.forEach((l, i) => {
                const cx = P.l + i * slot + slot / 2, w = ctx.measureText(l).width;
                ctx.save();
                ctx.translate(cx, P.b + 6);
                if (angle) {
                    ctx.rotate(-angle * Math.PI / 180);
                    ctx.textAlign = 'right';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(l, 0, 0);
                    // Rotated labels collide when their line height exceeds the slot.
                    if (13 / Math.sin(angle * Math.PI / 180) > slot) m.labelCollisions++;
                } else {
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'top';
                    ctx.fillText(l, 0, 0);
                    if (cx - w / 2 < lastEnd + 2) m.labelCollisions++;
                    lastEnd = cx + w / 2;
                }
                ctx.restore();
            });
        }

        const sorted = plotted.slice().sort((a, b) => a - b);
        const plotH = P.b - P.t;
        m.squashed = sorted.length >= 4 ? sorted[Math.floor(sorted.length * 0.75)] / plotH : 1;
        // Bars under 1.5 px tall read as no bar: their category looks empty.
        m.invisible = prepared.bars
            ? prepared.bars.filter((b, i) => b.v !== 0 && plotted[i] < 1.5).map((b) => String(b.key))
            : [];
        m.yDomain = [yd.lo, yd.hi];
        m.yPinned = !!yd.pinned;
        m.dataY = [Math.min(...ys), Math.max(...ys)];
        m.clipped = clipped;
        m.scale = spec.scale || 'linear';
        m.categoriesShown = prepared.bars ? prepared.bars.length - (prepared.other ? 1 : 0) : null;
        m.categoriesTotal = prepared.bars ? prepared.total : null;
        m.otherBucket = !!prepared.other;
        m.pointsTotal = prepared.points ? prepared.total : null;
        m.allPositive = ys.every((v) => v > 0);

        const parts = [];
        const yLabel = spec.agg === 'count' || !spec.y ? 'count' : `${spec.agg || 'sum'} of ${spec.y}`;
        parts.push(spec.view === 'scatter' ? `${spec.y} against ${spec.x}` : `${yLabel} by ${spec.x}`);
        if (m.categoriesShown != null && m.categoriesShown < m.categoriesTotal) {
            parts.push(`top ${m.categoriesShown} of ${m.categoriesTotal} ${spec.x}` + (m.otherBucket ? ', the rest as other' : ''));
        }
        if (m.scale === 'log') parts.push('log scale');
        legend.textContent = parts.join(' · ');
        m.notice = true;
        return m;
    },
};
