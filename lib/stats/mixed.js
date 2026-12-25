// lib/stats/mixed.js — rows of the same subject belong together: a model whose
// subjects each have a level of their own, by restricted likelihood.
//
//   mixed(t, 'reaction ~ days + (1 | subject)')
//
// With the share of the subjects' variance to the rows' known, the rest is
// least squares; that one number is searched for. A subject's rows are summed
// up once, so each try costs the same however many rows there are. Degrees of
// freedom are Satterthwaite's.

import { errorbar, figure, histogram, qq, dot, rule } from '/lib/figure/index.js';
import { chiSquared, frame, linear, studentT } from '/lib/frame/index.js';
import { Answer, SURE, columnOf, decimals, granted, inWords, list, num, pText, percentOf, plural, refuse, span } from './answer.js';
import { root } from './distributions.js';
import { change, fitted, terms } from './models.js';

/** What a try needs of the rows: products over all of them, and each group's sums. */
function summed(X, y, group, size) {
    const p = X.length, n = y.length, XX = X.map(() => new Float64Array(p)), Xy = new Float64Array(p), sx = X.map(() => new Float64Array(size)), sy = new Float64Array(size), count = new Float64Array(size);
    let yy = 0;
    for (let i = 0; i < n; i++) { const g = group[i]; count[g]++; sy[g] += y[i]; yy += y[i] * y[i]; }
    for (let a = 0; a < p; a++) { const x = X[a], s = sx[a]; let t = 0; for (let i = 0; i < n; i++) { s[group[i]] += x[i]; t += x[i] * y[i]; } Xy[a] = t; for (let b = 0; b <= a; b++) { let q = 0; for (let i = 0; i < n; i++) q += x[i] * X[b][i]; XX[a][b] = XX[b][a] = q; } }
    return { p, n, size, XX, Xy, yy, sx, sy, count };
}

/** The best coefficients when the subjects' variance is `ratio` times the rows': `{ beta, F, q, logs }`, q the squares left over, F the factor of X'V⁻¹X. */
function at(S, ratio) {
    const { p, size, sx, sy, count } = S, A = S.XX.map((r) => Array.from(r)), b = Float64Array.from(S.Xy);
    let yy = S.yy, logs = 0;
    for (let g = 0; g < size; g++) {
        const w = ratio / (1 + ratio * count[g]);
        logs += Math.log1p(ratio * count[g]); yy -= w * sy[g] * sy[g];
        for (let i = 0; i < p; i++) { b[i] -= w * sx[i][g] * sy[g]; for (let j = 0; j <= i; j++) A[i][j] -= w * sx[i][g] * sx[j][g]; }
    }
    for (let i = 0; i < p; i++) for (let j = 0; j < i; j++) A[j][i] = A[i][j];
    const F = bro.linalg.factor(A, { method: 'cholesky' }), beta = F.solve(b).x;
    let q = yy;
    for (let i = 0; i < p; i++) q -= beta[i] * b[i];
    return { beta, F, q: Math.max(q, 0), logs: logs + F.logDeterminant };
}
/** -2 log of the restricted likelihood, the rows' variance at its best or given. */
function minus2(S, ratio, s2 = null) {
    const { q, logs } = at(S, ratio), m = S.n - S.p, v = s2 ?? q / m;
    return m * Math.log(2 * Math.PI * v) + q / v + logs;
}

/** Options `level`. The formula is regress()'s with one `(1 | column)`. */
export function mixed(data, formula, { level = 0.95 } = {}) {
    const found = [...String(formula).matchAll(/\+?\s*\(([^()|]*)\|([^()|]*)\)/g)];
    if (found.length !== 1) refuse(found.length ? 'there is more than one term such as (1 | subject), and this model takes one' : `a mixed model names its subjects: 'y ~ x + (1 | subject)', not "${formula}"`);
    const [whole, what, who] = found[0], name = who.trim();
    if (what.trim() !== '1') refuse(`each ${name} has a level of its own here, (1 | ${name}), and no slope of its own; for that, fit each ${name} alone and compare the slopes`);
    let t = frame(data).table(), rest = formula.replace(whole, '').trim();
    if (/~\s*$/.test(rest)) rest += '1';
    rest = rest.replace(/~\s*\+/, '~');
    const y = rest.split('~')[0].trim(), yes = columnOf(t, y).column;
    if (yes.type === 'string' || yes.type === 'bool') refuse(`${y} is no number; this model is of numbers`);
    const id0 = columnOf(t, name).column;
    let gone = 0;
    if (id0.nullCount) { gone = id0.nullCount; t = t.filter((_, i) => !id0.isNull(i)).table(); }
    const id = columnOf(t, name).column, m = fitted(() => linear(t, rest, { level })), { X, y: Y, names, rows } = m.fit_, n = m.n, places = new Map(), group = new Int32Array(n);
    terms(m);
    rows.forEach((r, i) => { const k = inWords(id.get(r)); if (!places.has(k)) places.set(k, places.size); group[i] = places.get(k); });
    const k = places.size, cautions = [];
    if (k < 3) refuse(`${name} has ${plural(k, 'value')}; how much ${name}s differ cannot be told from fewer than three. Use regress() with ${name} as a column`);
    if (k === n) refuse(`each ${name} has one row only, so its own level cannot be told from chance; use regress()`);
    gone += m.fit_.all - n;
    if (gone) cautions.push(`${plural(gone, 'row')} with something missing ${gone === 1 ? 'is' : 'are'} left out`);
    if (k < 6) cautions.push(`${num(k)} of ${name} are few to tell how much they differ`);

    // Columns are brought to one size and y about its mean, so that no digits are lost.
    const size = X.map((x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / n)), has1 = names[0] === '(intercept)', mid = has1 ? Y.reduce((s, v) => s + v, 0) / n : 0, S = summed(X.map((x, j) => x.map((v) => v / size[j])), Y.map((v) => v - mid), group, k), unscale = 2 * size.reduce((s, v) => s + Math.log(v), 0), p = S.p;
    if (!(m.sigma > 1e-10 * Math.sqrt(S.yy / n))) refuse(`${y} is made from these columns exactly, so there is no spread to judge by`);
    // The likelihood falls and rises once along the log of the ratio: a coarse look, then closer.
    const f = (l) => minus2(S, Math.exp(l)), grid = Array.from({ length: 37 }, (_, i) => -14 + (i * 28) / 36), seen = grid.map(f), i0 = seen.indexOf(Math.min(...seen)), none = minus2(S, 0);
    let a = grid[Math.max(0, i0 - 1)], b = grid[Math.min(36, i0 + 1)];
    if (i0 === 36) refuse(`rows of one ${name} are all alike, so there is no spread within them to judge by; take one row of each`);
    const G = (Math.sqrt(5) - 1) / 2;
    let c = b - G * (b - a), d = a + G * (b - a), fc = f(c), fd = f(d);
    while (b - a > 1e-9) { if (fc < fd) { b = d; d = c; fd = fc; c = b - G * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + G * (b - a); fd = f(d); } }
    const zero = none <= fc + 1e-6, l = (a + b) / 2, ratio = zero ? 0 : Math.exp(l), best = at(S, ratio), least = zero ? none : f(l), s2 = best.q / (n - p), sb2 = ratio * s2;
    const unit = (j) => { const e = new Float64Array(p); e[j] = 1; return e; }, covOf = (r, j) => at(S, r).F.solve(unit(j)).x[j];

    // Satterthwaite: how sure each error is, by how sharply the likelihood holds the two variances.
    let H = null;
    if (!zero) {
        const h = 0.01, u = (x, z) => minus2(S, Math.exp(z - x), Math.exp(x)), x0 = Math.log(s2), z0 = Math.log(sb2), u0 = u(x0, z0), xx = (u(x0 + h, z0) - 2 * u0 + u(x0 - h, z0)) / (h * h), zz = (u(x0, z0 + h) - 2 * u0 + u(x0, z0 - h)) / (h * h), xz = (u(x0 + h, z0 + h) - u(x0 + h, z0 - h) - u(x0 - h, z0 + h) + u(x0 - h, z0 - h)) / (4 * h * h), det = xx * zz - xz * xz;
        if (det > 0 && xx > 0) H = { xx: (2 * zz) / det, zz: (2 * xx) / det, xz: (-2 * xz) / det, x0, z0 };
    }
    const cs = names.map((nm, j) => {
        const v = s2 * covOf(ratio, j);
        let df = n - p;
        if (H) { const h = 0.01, w = (x, z) => Math.exp(x) * covOf(Math.exp(z - x), j), gx = (w(H.x0 + h, H.z0) - w(H.x0 - h, H.z0)) / (2 * h), gz = (w(H.x0, H.z0 + h) - w(H.x0, H.z0 - h)) / (2 * h); df = Math.min(n - p, Math.max(1, (2 * v * v) / (gx * gx * H.xx + 2 * gx * gz * H.xz + gz * gz * H.zz))); }
        const est = best.beta[j] / size[j] + (has1 && j === 0 ? mid : 0), se = Math.sqrt(v) / size[j], T = studentT(df), q = T.beyond((1 - level) / 2);
        return { name: nm, estimate: est, se, t: est / se, df, p: Math.min(1, 2 * T.above(Math.abs(est / se))), low: est - q * se, high: est + q * se };
    });
    // Whether subjects differ at all: at the edge of what is possible, half the chi-square's share.
    const chi2 = Math.max(0, none - least), own = { chi2, p: zero ? 1 : chiSquared(1).above(chi2) / 2 }, drop = chiSquared(1).beyond(1 - level), over = (z) => f(z) - least - drop, part = (r) => r / (1 + r);
    const icc = part(ratio), iccLow = zero || none - least < drop ? 0 : part(Math.exp(root(over, -30, l))), top = root(over, zero ? -14 : l, 16), iccHigh = Number.isFinite(top) ? part(Math.exp(top)) : 1;
    // Each subject's own level, drawn toward the middle as far as its rows leave it unsure.
    const line = X.map((x, j) => [x, cs[j].estimate]), base = Y.map((_, i) => line.reduce((s, [x, q]) => s + q * x[i], 0)), sums = new Float64Array(k), T = studentT(n - k);
    for (let i = 0; i < n; i++) sums[group[i]] += Y[i] - base[i];
    const subjects = [...places].map(([key, g]) => { const w = ratio / (1 + ratio * S.count[g]), value = w * sums[g], half = T.beyond((1 - level) / 2) * Math.sqrt(s2 * w); return { name: key, n: S.count[g], value, low: value - half, high: value + half }; });
    const errors = Y.map((v, i) => v - base[i] - subjects[group[i]].value), mb = base.reduce((s, v) => s + v, 0) / n, vf = base.reduce((s, v) => s + (v - mb) ** 2, 0) / (n - 1), total = vf + sb2 + s2;
    const asModel = { fit_: m.fit_, coefficients: cs }, cols = terms(asModel), clear = cols.filter((q) => q.c.p < SURE), open = cols.filter((q) => !(q.c.p < SURE)), share = `${num(100 * icc)}% of the variance that is left lies between one ${name} and another`;
    const sentence = !cols.length ? `${y} is ${num(cs[0].estimate, decimals((cs[0].high - cs[0].low) / 2))} on average (${span(cs[0].low, cs[0].high)}); ${share} (${span(100 * iccLow, 100 * iccHigh, 0)}%).`
        : clear.length ? `For the same ${name}, ${y} is ${list(clear.slice(0, 5).map((q) => `${change(asModel, y, q)}, ${pText(q.c.p)}`))}${open.length ? `; ${list(open.slice(0, 6).map((q) => q.name))} ${open.length === 1 ? 'is' : 'are'} not settled` : ''}. ${share[0].toUpperCase()}${share.slice(1)}.`
            : `These data do not settle whether ${y} goes with ${list(cols.slice(0, 6).map((q) => q.name), 'or')} for the same ${name} (${cols.length === 1 ? `${change(asModel, y, cols[0])}, ${pText(cols[0].c.p)}` : `the least p is ${num(Math.min(...cols.map((q) => q.c.p)), 2)}`}). ${share[0].toUpperCase()}${share.slice(1)}.`;
    if (zero) cautions.push(`the ${name}s differ no more than chance would have them: regress() says the same more simply`);
    const values = subjects.map((s) => s.value), sdOf = (v) => { const c0 = v.reduce((s, x) => s + x, 0) / v.length; return Math.sqrt(v.reduce((s, x) => s + (x - c0) ** 2, 0) / v.length) || 1; }, sr = sdOf(errors), far = errors.filter((e) => Math.abs(e) > 4 * sr).length, spreadB = sdOf(values), wide = values.filter((x) => Math.abs(x) > 3 * spreadB).length, first = cols[0] || { c: cs[0] };
    return new Answer({
        kind: 'mixed', y, n, level, coefficients: cs, p: cols.length ? Math.min(1, Math.min(...cols.map((q) => q.c.p)) * cols.length) : own.p, ...(cols.length === 1 ? { estimate: first.c.estimate, low: first.c.low, high: first.c.high } : {}), subject: name, subjects, count: k, between: Math.sqrt(sb2), within: Math.sqrt(s2), icc: { value: icc, low: iccLow, high: iccHigh }, own, reml: least + unscale, r2: { columns: vf / total, whole: (vf + sb2) / total }, errors, cautions,
        effect: { name: 'share between subjects', value: icc, low: iccLow, high: iccHigh, text: `Effect: the columns account for ${num((100 * vf) / total)}% of the variance, with the ${name}s ${num((100 * (vf + sb2)) / total)}%. One ${name} lies ${num(Math.sqrt(sb2), decimals(Math.sqrt(sb2) / 5))} from another's level as a rule, one row ${num(Math.sqrt(s2), decimals(Math.sqrt(s2) / 5))} from its own (${pText(own.p)} for ${name}s differing at all).` },
        sentence, table: cs.map((q) => `  ${q.name.padEnd(18)} ${num(q.estimate, decimals(q.se))} (${span(q.low, q.high)}), t = ${num(q.t, 2)}, df = ${num(q.df, 1)}, ${pText(q.p)}`).join('\n'),
        method: `a linear mixed model with a level of its own for each of ${num(k)} ${name}, by restricted likelihood; Satterthwaite's degrees of freedom`,
        assumptions: [
            granted(`every ${name} answers alike to the columns`, null, 'only their levels differ in this model; a picture of each shows whether slopes do'),
            granted('errors without far-off rows', !far, far ? `${plural(far, 'row')} more than 4 standard deviations off` : 'none more than 4 standard deviations off'),
            granted(`levels of ${name} near normal`, !wide, wide ? `${num(wide)} more than 3 standard deviations off` : `none of ${num(k)} more than 3 standard deviations off`),
            granted('subjects enough to know their spread', k >= 6, `${num(k)}`),
        ],
        draw(o) {
            const label = `${y}, from the middle one`;
            if (k > 40) return figure(subjects, { x: { value: 'value', label }, marks: [histogram(), rule({ x: 0 })], ...o });
            const rows2 = [...subjects].sort((p1, p2) => p2.value - p1.value);
            return figure(rows2, { x: { value: 'value', label }, y: { value: 'name', label: name, domain: rows2.map((s) => s.name) }, marks: [rule({ x: 0 }), errorbar({ x1: 'low', x2: 'high' })], height: Math.min(900, 120 + 22 * k), ...o });
        },
        check: (o) => figure({ title: `Errors of ${formula}`, columns: 2, width: 760, height: 330, ...o, panels: [
            { data: { x: base.map((v, i) => v + subjects[group[i]].value), y: errors }, x: { value: 'x', label: `${y}, foretold` }, y: { value: 'y', label: 'error' }, marks: [dot({ opacity: 0.6 }), rule({ y: 0 })], title: 'Bent or uneven?' },
            { data: { r: errors }, y: { value: 'r', label: 'error' }, marks: [qq()], title: 'Normal?' },
        ] }),
    });
}
