// views/sideways.js — bars drawn left to right, one row per category, the
// name beside its bar (spec.horizontal). Upright names under many bars take
// height from the plot; here they take width, which a page has more of. Heal
// turns a bar chart sideways when its names would leave the plot a sliver.

import { barsOf } from './versus.js';

export const ROW_PX = 15;      // the least a row needs for an 11 px name
const AXIS_PX = 22;

/** How many rows fit in a chart `H` px high. */
export function rowsThatFit(H) {
    return Math.max(3, Math.floor((H - AXIS_PX - 4) / ROW_PX));
}

/** What a filtered bar is out of, "12 of 16", or '' when it isn't of anything. */
export function countText(b) { return b.all != null ? `${b.kept.toLocaleString('en-US')} of ${b.all.toLocaleString('en-US')}` : ''; }

/** Draws `c.prepared.bars`; fills c.marks, c.plotted, c.plotLen and the manifest `c.m`. */
export function sidewaysBars(c, { scaler, fitText, yTicks, colors }) {
    const { ctx, W, H, prepared, spec, yd, tick, m, marks, plotted } = c;
    const labels = prepared.bars.map((b) => fitText(ctx, String(b.key), W * 0.35));
    const longest = Math.max(...labels.map((l) => ctx.measureText(l).width));
    // Room past the longest bar for what each is out of.
    const slotOf = (H - AXIS_PX - 4) / prepared.bars.length;
    const counts = prepared.bars.map((b) => (slotOf * 0.74 >= 10 ? countText(b) : ''));
    const P = { l: longest + 14, r: W - Math.max(20, ...counts.map((t) => (t ? ctx.measureText(t).width + 12 : 0))), t: 4, b: H - AXIS_PX };
    const X = scaler(yd, spec.scale, P.l, P.r);

    ctx.strokeStyle = colors.grid;
    ctx.fillStyle = colors.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    let lastEnd = -Infinity;
    for (const t of yTicks) {
        const x = Math.round(X(t)), text = tick(t), w = ctx.measureText(text).width;
        if (x < P.l - 1 || x > P.r + 1) continue;
        ctx.beginPath(); ctx.moveTo(x + 0.5, P.t); ctx.lineTo(x + 0.5, P.b); ctx.stroke();
        // A narrow chart keeps every line but only the labels that fit.
        if (x - w / 2 < lastEnd + 6) continue;
        ctx.fillText(text, x, P.b + 6);
        lastEnd = x + w / 2;
    }

    const slot = (P.b - P.t) / prepared.bars.length, bh = Math.max(1, Math.round(slot * 0.74));
    const x0 = Math.round(X(spec.scale === 'log' ? yd.lo : Math.max(yd.lo, 0)));
    m.zeroBars = [];
    prepared.bars.forEach((b, i) => {
        const mid = P.t + (i + 0.5) * slot, top = Math.round(mid - bh / 2), key = String(b.key);
        ctx.fillStyle = colors.ink;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(labels[i], P.l - 6, mid);
        const w = ctx.measureText(labels[i]).width;
        marks.push({ id: 'label:' + labels[i], kind: 'label', x: P.l - 6 - w, y: mid - 6.5, w, h: 13 });

        const lit = !(spec.highlight || []).length || spec.highlight.includes(key);
        const parts = barsOf(b, prepared.versus, spec, lit, colors), ph = Math.max(1, Math.floor(bh / parts.length));
        parts.forEach((part, k) => {
            const x = Math.min(P.r, Math.max(P.l, X(part.v)));
            const len = Math.round(Math.abs(x - x0));
            plotted.push(len);
            // As upright: a zero is an empty row, and a sliver is drawn 1 px wide
            // but declared at the length the data gives it.
            if (part.v === 0 && spec.scale !== 'log') { m.zeroBars.push(part.id); return; }
            ctx.fillStyle = part.color;
            const from = x >= x0 ? x0 : x0 - len;
            ctx.fillRect(from, top + k * ph, Math.max(1, len), ph);
            marks.push({ id: part.id, x: from, y: top + k * ph, w: len, h: ph, color: ctx.fillStyle });
        });
        if (counts[i]) {
            ctx.fillStyle = colors.muted;
            ctx.textAlign = 'left';
            ctx.fillText(counts[i], Math.min(P.r, Math.max(P.l, X(b.v))) + 6, mid);
            m.countsOnBars = true;
        }
    });
    m.labelsShortened = labels.filter((l) => l.endsWith('…')).length;
    m.sideways = true;
    c.plotLen = P.r - P.l;
}
