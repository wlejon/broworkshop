// lib/stats/related.js — what goes with what in a table: every column against
// one, or against each other, all on one scale from 0 (nothing) to 1.
//
//   related(t, { target: 'mpg' }).sentence
//
// Two numbers go by their ranks (Spearman), or by tenths of one where the
// relation turns; a number and a kind by how far the kind parts the ranks; two
// kinds by Cramér's V, less what chance gives.

import { bar, cell, figure } from '/lib/figure/index.js';
import { adjust, chiSquare, chiSquared, fDistribution, frame, median, ranked, studentT } from '/lib/frame/index.js';
import { Answer, SURE, granted, inWords, list, num, pText, plural, refuse } from './answer.js';
import { crossed, outstanding } from './counts.js';

const MOST = 20000, KINDS = 20, WORDS = [[0.1, 'barely'], [0.3, 'weakly'], [0.5, 'moderately'], [Infinity, 'strongly']];
export const strengthIn = (x) => WORDS.find(([e]) => x < e)[1];

/** How far groups part the ranks: `{ strength, p }`; codes below 0 are missing. */
function parted(ranks, codes, k) {
    const sum = new Float64Array(k), count = new Float64Array(k);
    let n = 0, all = 0, squares = 0;
    for (let i = 0; i < ranks.length; i++) { const c = codes[i], r = ranks[i]; if (c < 0 || r !== r) continue; sum[c] += r; count[c]++; n++; all += r; squares += r * r; }
    const mid = all / n, total = squares - n * mid * mid, groups = count.reduce((s, c) => s + (c > 0), 0);
    let between = 0;
    for (let c = 0; c < k; c++) if (count[c]) between += count[c] * (sum[c] / count[c] - mid) ** 2;
    if (groups < 2 || n - groups < 1 || !(total > 0)) return null;
    const inside = Math.max(0, total - between), F = between / (groups - 1) / (inside / (n - groups)), adjusted = 1 - ((inside / total) * (n - 1)) / (n - groups);
    return { strength: Math.sqrt(Math.max(0, adjusted)), p: inside > 0 ? fDistribution(groups - 1, n - groups).above(F) : 0, n };
}

/** A column as it is compared, or `{ why }` it is left out. */
function read(name, c, n) {
    const there = n - c.nullCount;
    if (there < 5) return { name, why: 'nearly empty' };
    if (c.type === 'string' || c.type === 'bool') {
        const m = new Map(), codes = new Int32Array(n);
        for (let i = 0; i < n; i++) { if (c.isNull(i)) { codes[i] = -1; continue; } const v = c.data[i]; if (!m.has(v)) m.set(v, m.size); codes[i] = m.get(v); if (m.size > KINDS) return { name, why: m.size > 0.9 * i ? 'a text of its own in nearly every row' : `more than ${KINDS} kinds` }; }
        if (m.size < 2) return { name, why: 'the same in every row' };
        if (m.size > there / 3) return { name, why: 'hardly any kind comes twice' };
        return { name, kind: true, column: c, codes, size: m.size, names: [...m.keys()].map((v) => (c.type === 'string' ? c.dict[v] : v === 1 ? 'true' : 'false')) };
    }
    const v = c.toFloat64(), at = [];
    let whole = true;
    for (let i = 0; i < n; i++) if (Number.isFinite(v[i])) { at.push(i); if (v[i] !== Math.trunc(v[i])) whole = false; }
    const x = Float64Array.from(at, (i) => v[i]), { ranks: r } = ranked(x), ranks = new Float64Array(n).fill(NaN), distinct = new Set(x).size;
    if (distinct < 2) return { name, why: 'the same in every row' };
    if (whole && distinct === x.length && /(^|[_\s])(id|no|nr|key|code|index|row)$|Id$/i.test(name)) return { name, why: 'a key' };
    at.forEach((i, k) => { ranks[i] = r[k]; });
    // Tenths by rank, to see a relation that turns.
    const tenths = new Int32Array(n).fill(-1); at.forEach((i, k) => { tenths[i] = Math.min(9, Math.floor((10 * (r[k] - 1)) / x.length)); });
    return { name, kind: false, column: c, v, ranks, tenths };
}

function between(a, b, n) {
    if (a.kind && b.kind) {
        const x = crossed(a.column, b.column, n);
        if (!x.counts || x.rows.length < 2 || x.columns.length < 2) return null;
        const r = chiSquare(x.counts), N = x.codes[0].length, R = x.rows.length, C = x.columns.length, phi2 = Math.max(0, r.chi2 / N - ((R - 1) * (C - 1)) / (N - 1)), rr = R - (R - 1) ** 2 / (N - 1), cc = C - (C - 1) ** 2 / (N - 1), top = outstanding(x, r)[0];
        return { strength: Math.min(1, Math.sqrt(phi2 / Math.max(1e-9, Math.min(rr, cc) - 1))), p: chiSquared(r.df).above(r.chi2), n: N, how: 'kinds', text: top ? `${b.name} ${top.column} makes up ${num(100 * top.share)}% of ${a.name} ${top.row}, where ${num(100 * top.expected)}% would be chance` : `${a.name} and ${b.name} go their own ways` };
    }
    if (a.kind !== b.kind) {
        const [x, k] = a.kind ? [b, a] : [a, b], r = parted(x.ranks, k.codes, k.size);
        if (!r) return null;
        const lists = k.names.map(() => []);
        for (let i = 0; i < n; i++) if (k.codes[i] >= 0 && x.v[i] === x.v[i]) lists[k.codes[i]].push(x.v[i]);
        const mids = lists.map((l, i) => ({ name: k.names[i], m: l.length ? median(l) : NaN })).filter((q) => q.m === q.m).sort((p, q) => q.m - p.m), d = (v) => (x.column.type === 'date' ? inWords(new Date(v)) : String(Number(v.toPrecision(3))));
        return { ...r, how: 'groups', text: `${x.name} is highest for ${k.name} ${mids[0].name} (median ${d(mids[0].m)}) and lowest for ${mids[mids.length - 1].name} (${d(mids[mids.length - 1].m)})` };
    }
    let m = 0, sa = 0, sb = 0;
    for (let i = 0; i < n; i++) if (a.ranks[i] === a.ranks[i] && b.ranks[i] === b.ranks[i]) { m++; sa += a.ranks[i]; sb += b.ranks[i]; }
    if (m < 5) return null;
    sa /= m; sb /= m;
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < n; i++) { const p = a.ranks[i] - sa, q = b.ranks[i] - sb; if (p === p && q === q) { ab += p * q; aa += p * p; bb += q * q; } }
    if (!(aa > 0 && bb > 0)) return null;
    const r = Math.max(-1, Math.min(1, ab / Math.sqrt(aa * bb))), p = Math.abs(r) === 1 ? 0 : Math.min(1, 2 * studentT(m - 2).above(Math.abs(r) * Math.sqrt((m - 2) / (1 - r * r)))), one = m >= 50 ? parted(a.ranks, b.tenths, 10) : null, two = m >= 50 ? parted(b.ranks, a.tenths, 10) : null, turns = one && two ? (one.strength >= two.strength ? one : two) : one || two;
    // What turns over the tenths of one may stand still over those of the other, so both are looked at, and p pays for both.
    if (turns && turns.strength > Math.abs(r) + 0.2) return { strength: turns.strength, p: Math.min(1, 2 * turns.p), n: m, r, how: 'turns', text: `${turns === one ? a.name : b.name} changes with ${turns === one ? b.name : a.name}, but not one way: it turns` };
    return { strength: Math.abs(r), p, n: m, r, how: 'ranks', text: `${a.name} ${r < 0 ? 'falls' : 'rises'} as ${b.name} rises` };
}

/**
 * Options: `target` a column, else every two; `columns` those to look at. The
 * answer has `pairs` `[{ a, b, strength, r, how, p, n, clear, text }]`, the strongest
 * first, p adjusted for all of them together, and `left` `[{ name, why }]`.
 */
export function related(data, { target = null, columns = null, seed = 1 } = {}) {
    let t = frame(data).table();
    const all = t.rowCount, cautions = [];
    if (target !== null) t.column(target);
    if (all < 10) refuse(`${plural(all, 'row')} are too few to see what goes with what; ten are the least`);
    if (all > MOST) { t = t.sample({ n: MOST, seed }).table(); cautions.push(`looked at in ${num(MOST)} rows drawn from ${num(all)}`); }
    const n = t.rowCount, names = (columns || t.names).filter((k) => k !== target), looked = [target, ...names].filter((k) => k !== null).map((k) => read(k, t.column(k), n)), first = target === null ? null : looked[0];
    if (first && first.why) refuse(`${target} cannot be looked at: ${first.why}`);
    const left = looked.filter((c) => c.why), good = looked.filter((c) => !c.why);
    if (good.length < 2) refuse(`there is nothing to look at beside ${good.length ? good[0].name : 'nothing'}: ${left.map((c) => `${c.name} is left out (${c.why})`).join('; ')}`);
    if (!first && good.length > 40) refuse(`${good.length} columns make ${num((good.length * (good.length - 1)) / 2)} pairs; name a target, or the columns to look at`);
    const pairs = [];
    for (let i = 0; i < good.length; i++) for (let j = i + 1; j < good.length; j++) { if (first && i) break; const r = between(good[i], good[j], n); if (r) pairs.push({ a: good[i].name, b: good[j].name, ...r }); }
    if (!pairs.length) refuse('no two columns have enough rows in common');
    adjust(pairs.map((q) => q.p)).forEach((p, i) => { pairs[i].p = p; pairs[i].clear = p < SURE; });
    pairs.sort((x, y) => y.strength - x.strength);
    const clear = pairs.filter((q) => q.clear), told = clear.slice(0, 3).map((q) => `${first ? q.b : `${q.a} and ${q.b}`} (${strengthIn(q.strength)}, ${num(q.strength, 2)}: ${q.text})`), one = pairs.filter((q) => q.strength > 0.97);
    if (one.length) cautions.push(`${list(one.slice(0, 3).map((q) => `${q.a} and ${q.b}`))} say nearly the same thing; one may be made from the other`);
    if (n > 2000 && clear.some((q) => q.strength < 0.1)) cautions.push('with this many rows even what hardly matters is more than chance; go by the strength');
    if (left.length) cautions.push(`left out: ${left.slice(0, 8).map((c) => `${c.name} (${c.why})`).join(', ')}${left.length > 8 ? `, and ${num(left.length - 8)} more` : ''}`);
    return new Answer({
        kind: 'related', target, n, pairs, left, cautions, p: Math.min(...pairs.map((q) => q.p)),
        sentence: !clear.length ? `Nothing here goes with ${target ?? 'anything else'} more than chance would have it (${plural(pairs.length, 'pair')} looked at, ${num(n)} rows).` : first ? `With ${target} goes most of all ${told[0]}${told.length > 1 ? `; then ${told.slice(1).join('; ')}` : ''}. ${num(clear.length)} of ${plural(pairs.length, 'column')} ${clear.length === 1 ? 'goes' : 'go'} with it more than chance.` : `Most of all go together ${told.join('; ')}. ${num(clear.length)} of ${plural(pairs.length, 'pair')} ${clear.length === 1 ? 'goes' : 'go'} together more than chance.`,
        table: pairs.slice(0, 25).map((q) => `  ${num(q.strength, 2)}  ${(first ? q.b : `${q.a}, ${q.b}`).padEnd(28)} ${pText(q.p).padEnd(10)}  ${q.text}`).join('\n'),
        method: `ranks, shares of the ranks' variance, and Cramér's V, each from 0 to 1; p adjusted for all ${plural(pairs.length, 'pair')} by Holm's method. That two things go together does not say that one makes the other`,
        assumptions: [granted('each row is another subject', null, '')],
        draw(o) {
            if (first) { const top = pairs.slice(0, 25); return figure(top.map((q) => ({ column: q.b, strength: q.strength, sure: q.clear ? 'more than chance' : 'not settled' })), { x: { value: 'strength', label: `how strongly it goes with ${target}`, domain: [0, 1] }, y: { value: 'column', label: '', domain: top.map((q) => q.b) }, color: { value: 'sure', label: '' }, marks: [bar()], height: Math.min(640, 130 + 24 * top.length), ...o }); }
            const seen = [...new Set(pairs.flatMap((q) => [q.a, q.b]))], rows = pairs.flatMap((q) => [{ x: q.a, y: q.b, strength: q.strength }, { x: q.b, y: q.a, strength: q.strength }]);
            return figure(rows, { x: { value: 'x', label: '', domain: seen }, y: { value: 'y', label: '', domain: seen }, color: { value: 'strength', label: 'strength', domain: [0, 1], scheme: 'blues' }, marks: [cell({ labels: seen.length <= 10 ? '.2f' : false })], ...o });
        },
    });
}
