// views/versus.js — a second measure beside the first (spec.versus): two bars
// per category on one axis, aggregated the same way, and for each the ratio
// between them. "Is A slower than B, and where most?" is two answers, the pair
// and the ratio, and the biggest A is often not the biggest ratio.
//
// versus: 'the rest' sets the rows `where` keeps beside those it leaves out,
// by the same measure: the vulkan files against all others, module by module,
// or with no x as two bars, one for each side.

import { measureName, aggOf, AGGS } from './agg.js';
import { describeWhere } from '../filter.js';

const COLORS = { mark: '#f2a93b', quiet: '#54412a', other: '#8d7f6a' };

export const REST = 'the rest';

/** The second measure a spec really draws: bars of a measure, beside another number field, or the rows left out. */
export function versusOf(spec, prof) {
    if (spec.versus === REST) return spec.view === 'bar' && (spec.where || []).length && aggOf(spec) !== 'share' ? REST : null;
    const f = spec.versus && prof.byName[spec.versus];
    return spec.view === 'bar' && f && (f.kind === 'number' || f.kind === 'id') && !['count', 'share'].includes(aggOf(spec)) &&spec.versus !== spec.y ? spec.versus : null;
}

/** Two bars and no more: the rows kept beside the rest, not split by any x. */
export function sidesOnly(spec, prof) {
    return !spec.x && versusOf(spec, prof) === REST;
}

/** What the kept side is called under its bar: its condition. */
export function sideName(spec, prof) {
    return describeWhere(spec.where, prof).replace(/^where /, '');
}

/**
 * The bars one category draws, first to last across its slot: [{ id, v, color }].
 * `colors` are the first measure's (mark, quiet, other).
 */
export function barsOf(b, versus, spec, lit, colors) {
    const pick = (c) => (b.other ? c.other : lit ? c.mark : c.quiet);
    const key = String(b.key);
    if (!versus) return [{ id: key, v: b.v, color: pick(colors) }];
    return [{ id: versus === REST ? `${key} (filtered)` : `${key} ${spec.y}`, v: b.v, color: pick(colors) }, { id: `${key} ${versus}`, v: b.v2, color: pick(COLORS) }];
}

const ratio = (a, b) => (a > 0 && b > 0 ? +(a / b).toPrecision(3) : null);

/** The manifest's account of the pair: every category's two values and how many times the first is the second. */
export function versusFacts(bars, versus, spec, sides) {
    const rows = bars.map((b) => [String(b.key), +b.v.toPrecision(6), +b.v2.toPrecision(6), ratio(b.v, b.v2)]);
    const named = rows.filter((r, i) => !bars[i].other);
    const ranked = named.filter((r) => r[3] != null).sort((a, b) => b[3] - a[3]);
    return {
        field: versus,
        measure: versus === REST ? `${measureName(spec)} of the rest` : `${AGGS[aggOf(spec)].word} ${versus}`,
        // Against the rest: each side over all its rows, whatever the category,
        // and the categories with rows on one side only, which have no pair.
        overall: sides ? [+sides.a.toPrecision(5), +sides.b.toPrecision(5), ratio(sides.a, sides.b)] : null,
        others: sides ? sides.others.map(([f, a, b]) => [f, +a.toPrecision(4), +b.toPrecision(4)]) : [],
        oneSided: sides ? sides.oneSided : 0,
        rows: rows.slice(0, 40),
        higher: named.filter((r) => r[1] > r[2]).length, lower: named.filter((r) => r[1] < r[2]).length, of: named.length,
        most: ranked.slice(0, 3).map((r) => [r[0], r[3]]), least: ranked.slice(-2).reverse().map((r) => [r[0], r[3]]),
    };
}

/** The pair in words, for the companion. */
export function versusText(m) {
    const v = m.versus, times = (l) => l.map(([k, r]) => `${k} ${r}x`).join(', ');
    const side = v.field === REST ? ` of the ${m.rowsMatched} rows ${m.where}` : '';
    const others = v.others && v.others.length ? `\n  the average row of each side, by the other measures: ${v.others.map(([f, a, b]) => `${f} ${a} against ${b}`).join('; ')}` : '';
    if (m.sides) {
        const [, a, b, r] = v.rows[0];
        return `drawn, two bars: ${m.measure}${side}: ${a}; of the other ${m.rowsAll - m.rowsMatched} rows: ${b}` + (r != null ? ` (the first is ${r}x the second)` : '') + others;
    }
    return `drawn (label: ${m.measure}${side} against ${v.measure}${side ? `, the other ${m.rowsAll - m.rowsMatched} rows` : ''}, and the first as a multiple of the second): ` +
        v.rows.map(([k, a, b, r]) => `${k}: ${a} against ${b}` + (r != null ? ` (${r}x)` : '')).join('; ') +
        (v.overall ? `\n  over all rows, whatever the label: ${v.overall[0]} against ${v.overall[1]}` + (v.overall[2] != null ? ` (${v.overall[2]}x)` : '') : '') +
        others +
        (v.oneSided ? `\n  ${v.oneSided} more labels have rows on one side only, and are not drawn` : '') +
        `\n  the first is the higher in ${v.higher} and the lower in ${v.lower} of the ${v.of} shown` +
        (v.most.length ? `\n  the highest multiples: ${times(v.most)}; the lowest: ${times(v.least)}` : '');
}

/** What the line under the chart adds: which colour is which, and where the ratio is greatest. */
export function versusLegend(m, spec, firstColor, prof) {
    // Widest either way: 0.4x is further from even than 1.3x.
    const v = m.versus, far = (r) => Math.abs(Math.log(r[1]));
    const top = v.most.concat(v.least).sort((a, b) => far(b) - far(a))[0];
    const notes = !top ? [] : m.sides ? [`the first is ${top[1]}x the second`] : [`widest ratio: ${top[0]}, ${top[1]}x`];
    if (v.overall && !m.sides) notes.push(`over all rows: ${v.overall[0].toLocaleString('en-US')} against ${v.overall[1].toLocaleString('en-US')}`);
    if (v.others && v.others.length) notes.push(`on average: ${v.others.map(([f, a, b]) => `${f} ${a.toLocaleString('en-US')} against ${b.toLocaleString('en-US')}`).join(', ')}`);
    if (v.oneSided) notes.push(`${v.oneSided} with rows on one side only not drawn`);
    return {
        // Two bars alone are named where they stand.
        keys: m.sides ? [] : [[measureName(spec) + (v.field === REST ? ` ${describeWhere(spec.where, prof)}` : ''), firstColor], [v.measure, COLORS.mark]],
        note: notes.join(' · '),
    };
}
