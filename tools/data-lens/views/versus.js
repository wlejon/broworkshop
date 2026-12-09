// views/versus.js — a second measure beside the first (spec.versus): two bars
// per category on one axis, aggregated the same way, and for each the ratio
// between them. "Is A slower than B, and where most?" is two answers, the pair
// and the ratio, and the biggest A is often not the biggest ratio.

import { measureName, aggOf, AGGS } from './agg.js';

const COLORS = { mark: '#f2a93b', quiet: '#54412a', other: '#8d7f6a' };

/** The second measure a spec really draws: bars of a measure, beside another number field. */
export function versusOf(spec, prof) {
    const f = spec.versus && prof.byName[spec.versus];
    return spec.view === 'bar' && f && (f.kind === 'number' || f.kind === 'id') && !['count', 'share'].includes(aggOf(spec)) &&spec.versus !== spec.y ? spec.versus : null;
}

/**
 * The bars one category draws, first to last across its slot: [{ id, v, color }].
 * `colors` are the first measure's (mark, quiet, other).
 */
export function barsOf(b, versus, spec, lit, colors) {
    const pick = (c) => (b.other ? c.other : lit ? c.mark : c.quiet);
    const key = String(b.key);
    if (!versus) return [{ id: key, v: b.v, color: pick(colors) }];
    return [{ id: `${key} ${spec.y}`, v: b.v, color: pick(colors) }, { id: `${key} ${versus}`, v: b.v2, color: pick(COLORS) }];
}

const ratio = (a, b) => (a > 0 && b > 0 ? +(a / b).toPrecision(3) : null);

/** The manifest's account of the pair: every category's two values and how many times the first is the second. */
export function versusFacts(bars, versus, spec) {
    const rows = bars.map((b) => [String(b.key), +b.v.toPrecision(6), +b.v2.toPrecision(6), ratio(b.v, b.v2)]);
    const named = rows.filter((r, i) => !bars[i].other);
    const ranked = named.filter((r) => r[3] != null).sort((a, b) => b[3] - a[3]);
    return {
        field: versus,
        measure: `${AGGS[aggOf(spec)].word} ${versus}`,
        rows: rows.slice(0, 40),
        higher: named.filter((r) => r[1] > r[2]).length, lower: named.filter((r) => r[1] < r[2]).length, of: named.length,
        most: ranked.slice(0, 3).map((r) => [r[0], r[3]]), least: ranked.slice(-2).reverse().map((r) => [r[0], r[3]]),
    };
}

/** The pair in words, for the companion. */
export function versusText(m) {
    const v = m.versus, times = (l) => l.map(([k, r]) => `${k} ${r}x`).join(', ');
    return `drawn (label: ${m.measure} against ${v.measure}, and the first as a multiple of the second): ` +
        v.rows.map(([k, a, b, r]) => `${k}: ${a} against ${b}` + (r != null ? ` (${r}x)` : '')).join('; ') +
        `\n  the first is the higher in ${v.higher} and the lower in ${v.lower} of the ${v.of} shown` +
        (v.most.length ? `\n  the highest multiples: ${times(v.most)}; the lowest: ${times(v.least)}` : '');
}

/** What the line under the chart adds: which colour is which, and where the ratio is greatest. */
export function versusLegend(m, spec, firstColor) {
    // Widest either way: 0.4x is further from even than 1.3x.
    const v = m.versus, far = (r) => Math.abs(Math.log(r[1]));
    const top = v.most.concat(v.least).sort((a, b) => far(b) - far(a))[0];
    return {
        keys: [[measureName(spec), firstColor], [v.measure, COLORS.mark]],
        note: top ? `widest ratio: ${top[0]}, ${top[1]}x` : '',
    };
}
