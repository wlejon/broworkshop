// lib/stats/models.js — one column by others, with what the model takes for
// granted looked at.
//
//   regress(t, 'mpg ~ wt + hp')      a number: least squares
//   regress(t, 'am ~ wt')            true and false, or 0 and 1: the odds
//
// Formulas are lib/frame's (its README), which fits them.

import { dot, figure, line, qq, regression, rule } from '/lib/figure/index.js';
import { chiSquared, describe, fDistribution, frame, linear, logistic, shapiro } from '/lib/frame/index.js';
import { leastSquares, times } from '/lib/frame/linalg.js';
import { Answer, SURE, columnOf, decimals, granted, intervals, list, num, pText, percentOf, plural, refuse, span } from './answer.js';

/** Fits by lib/frame, whose own complaints about the data become refusals. */
export function fitted(fit) { try { return fit(); } catch (e) { return refuse(String(e.message).replace(/^frame: /, '')); } }
/** The columns of a fit that got a coefficient, without the intercept: `{ name, x, c }`; refuses where some repeat others. */
export function terms(model) {
    const { names, X } = model.fit_, gone = model.coefficients.filter((c) => !Number.isFinite(c.estimate)).map((c) => c.name);
    if (gone.length) refuse(`${list(gone)} can be made from the other columns, so that no model can tell them apart; leave ${gone.length === 1 ? 'it' : 'them'} out`);
    return names.map((name, j) => ({ name, x: X[j], c: model.coefficients[j] })).filter((q) => q.name !== '(intercept)');
}
/** How a term is spoken of: `{ of, level, other }` for a kind's value held against the first one, else the name alone. */
export function spoken(model, name) {
    const { levels } = model.fit_;
    if (!/:/.test(name)) for (const [text, all] of levels) { const own = text.replace(/^`|`$/g, ''); if (all && name.startsWith(`${own}[`)) return { name: own, level: name.slice(own.length + 1, -1), other: String(all[0]) }; }
    return { name };
}
/** "falls by 3.88 for each 1 more of wt" */
export function change(model, y, q, [low, high] = [q.c.low, q.c.high]) {
    const s = spoken(model, q.name), b = q.c.estimate, d = decimals((high - low) / 2), size = num(Math.abs(b), d), within = b < 0 ? span(-high, -low, d) : span(low, high, d);
    if (s.level !== undefined) return `${size} ${b < 0 ? 'lower' : 'higher'} for ${s.name} ${s.level} than for ${s.other} (${within})`;
    return `${size} ${b < 0 ? 'lower' : 'higher'} for each 1 more of ${s.name} (${within})`;
}
/** How much wider each column's error is made by the others: 1 / (1 - R2) of it on them, from the inverse of their correlations. */
export function inflation(cols) {
    if (cols.length < 2) return cols.map(() => 1);
    const Z = cols.map(({ x }) => { const d = describe(x), s = d.sd * Math.sqrt(x.length - 1); return s > 0 ? x.map((v) => (v - d.mean) / s) : null; });
    if (Z.some((z) => !z)) return cols.map(() => NaN);
    const R = Z.map((a) => Z.map((b) => a.reduce((s, v, i) => s + v * b[i], 0)));
    try { const { x } = bro.linalg.inverse(R); return cols.map((_, i) => x.at(i, i)); } catch { return cols.map(() => Infinity); }
}
const crowded = (cols, vif) => { const at = cols.filter((_, i) => vif[i] > 10).map((q) => q.name); return granted('columns that say different things', !at.length, cols.length < 2 ? 'there is one' : at.length ? `${list(at)} follow${at.length === 1 ? 's' : ''} from the others almost wholly (inflation ${num(Math.max(...vif), 0)}), so their parts cannot be told apart` : `inflation at most ${num(Math.max(...vif), 1)}`); };

/** A model of a number or of yes and no; options `level`, `errors` ('auto', 'usual', 'HC3'), `anyway`. */
export function regress(data, formula, options = {}) {
    if (!/^[^~]+~[^~]+$/.test(formula || '')) refuse(`a model is 'y ~ a + b', not "${formula}"`);
    const t = frame(data).table(), value = columnOf(t, formula.split('~')[0]), y = value.column;
    if (/\|/.test(formula.split('~')[1].replace(/\|\|/g, ''))) refuse('a term such as (1 | subject) needs mixed()');
    if (y.type === 'string') { const seen = [...new Set(y.dict)]; refuse(`${value.name} is text; model one of its values, as in '${value.name} == "${seen[0]}" ~ ...'`); }
    if (y.type === 'date') refuse(`${value.name} holds dates; model a number, such as the days since one of them`);
    const v = y.toFloat64();
    let two = y.type === 'bool';
    if (!two) { two = true; let a = false, b = false; for (let i = 0; i < v.length && two; i++) { if (v[i] === 0) a = true; else if (v[i] === 1) b = true; else if (v[i] === v[i]) two = false; } two = two && a && b; }
    return two ? chance(t, formula, value.name, options) : straight(t, formula, value.name, options);
}
const lost = (m) => { const gone = m.fit_.all - m.n; return gone ? [`${plural(gone, 'row')} with something missing ${gone === 1 ? 'is' : 'are'} left out`] : []; };

// --- a number --------------------------------------------------------------------------------------------------------

function straight(t, formula, y, { level = 0.95, errors = 'auto' } = {}) {
    let m = fitted(() => linear(t, formula, { level, ...(errors === 'auto' ? {} : { errors }) }));
    const { X, y: Y } = m.fit_, n = m.n, cautions = lost(m), sd = describe(Y).sd;
    if (!(sd > 0)) refuse(`${y} is the same in every row, so there is nothing to explain`);
    if (!terms(m).length) refuse('there is nothing in the formula to explain it by');
    if (!(m.sigma > 1e-10 * sd)) refuse(`${y} is made from these columns exactly, so there is no spread to judge by; is it computed from them?`);
    const df = m.df[1], e = m.residuals, s = describe(e), r = m.residuals.map((v, i) => v / (m.sigma * Math.sqrt(Math.max(1e-12, 1 - m.leverage[i]))));
    // Breusch and Pagan's test as Koenker has it: whether the squares of the errors go with the columns.
    const e2 = e.map((v) => v * v), aux = leastSquares(X, e2), fit2 = times(X, aux.beta, n), d2 = describe(e2), left = e2.reduce((a, v, i) => a + (v - fit2[i]) ** 2, 0), bp = n * (1 - left / (d2.sd ** 2 * (n - 1))), spread = { chi2: bp, df: aux.rank - 1, p: chiSquared(aux.rank - 1).above(bp) }, uneven = spread.p < SURE;
    // A row that settles a coefficient all by itself has no error of its own for HC3 to go by.
    const alone = Array.from(m.leverage.keys()).filter((i) => m.leverage[i] > 1 - 1e-9);
    if (alone.length) cautions.push(`${plural(alone.length, 'row')} (${list(alone.slice(0, 5).map((i) => String(m.rows[i])))}, counted from 0) settle${alone.length === 1 ? 's' : ''} a coefficient alone: a value of a column that comes once says nothing sure`);
    if (uneven && errors === 'auto') m = linear(t, formula, { level, errors: alone.length ? 'HC1' : 'HC3' });
    // Ramsey's test: whether the square and cube of what is foretold say more, which they do where the relation is bent.
    const f = describe(m.fitted), u = m.fitted.map((v) => (v - f.mean) / (f.sd || 1)), more = leastSquares([...X, u.map((v) => v * v), u.map((v) => v ** 3)], Y), k = more.rank - (n - df), rss = m.sigma ** 2 * df, after = (() => { const g = times([...X, u.map((v) => v * v), u.map((v) => v ** 3)], more.beta, n); return Y.reduce((a, v, i) => a + (v - g[i]) ** 2, 0); })(), F = (rss - after) / k / (after / (n - more.rank)), bent = k > 0 && n - more.rank > 0 ? { F, df: [k, n - more.rank], p: fDistribution(k, n - more.rank).above(F) } : null;
    const shape = n >= 3 && n <= 5000 ? shapiro(e) : null, normal = n >= 50 ? Math.abs(s.skewness) < 2 : !shape || shape.p >= SURE, cols = terms(m), vif = inflation(cols), far = Array.from(m.cooks.keys()).filter((i) => m.cooks[i] > 0.5).sort((a, b) => m.cooks[b] - m.cooks[a]);
    if (n < 10 * cols.length) cautions.push(`${plural(n, 'row')} for ${num(cols.length)} columns are few: ten for each is the usual least`);
    const clear = cols.filter((q) => q.c.p < SURE), open = cols.filter((q) => !(q.c.p < SURE)), held = cols.length > 1 ? 'With the other columns held the same, ' : '', part = `${cols.length > 1 ? 'the columns together account' : `${spoken(m, cols[0].name).name} accounts`} for ${num(100 * m.r2)}% of its variance`;
    const told = clear.slice(0, 5).map((q) => change(m, y, q)), rest = clear.length > 5 ? `, and ${num(clear.length - 5)} more` : '';
    const sentence = clear.length ? `${held}${y} is ${list(told)}${rest}${open.length ? `; ${list(open.slice(0, 6).map((q) => q.name))} ${open.length === 1 ? 'is' : 'are'} not settled` : ''}. ${part[0].toUpperCase()}${part.slice(1)} (${percentOf(level)} intervals, ${pText(m.p)} for the whole).`
        : m.p < SURE ? `The columns together go with ${y} (${pText(m.p)}), but these data do not settle which: no one of ${list(cols.slice(0, 6).map((q) => q.name))} is clear by itself. ${part[0].toUpperCase()}${part.slice(1)}.`
            : `These data do not settle whether ${y} goes with ${list(cols.slice(0, 6).map((q) => q.name), 'or')}: ${part} (${pText(m.p)}).`;
    const [one] = cols, plain = cols.length === 1 && spoken(m, one.name).level === undefined;
    return new Answer({
        kind: 'regression', y, n, level, model: m, coefficients: m.coefficients, p: m.p, r2: m.r2, adjusted: m.adjusted, sigma: m.sigma, vif: cols.map((q, i) => ({ name: q.name, vif: vif[i] })), tests: { spread, bent, shape: shape && { W: shape.W, p: shape.p } }, cooks: m.cooks, cautions,
        ...(cols.length === 1 ? { estimate: one.c.estimate, low: one.c.low, high: one.c.high } : {}),
        effect: { name: 'R squared', value: m.r2, text: `Effect: R squared ${num(m.r2, 2)} (${num(m.adjusted, 2)} once the number of columns is allowed for); a foretold value is off by ${num(m.sigma, decimals(m.sigma / 5))} as a rule.` },
        sentence, table: m.text.split('\n').slice(1, 2 + m.coefficients.length).map((l) => `  ${l}`).join('\n'),
        method: `least squares${errors !== 'usual' && (errors !== 'auto' || uneven) ? `, its errors made to hold when the spread is uneven (${errors !== 'auto' ? errors : alone.length ? 'HC1' : 'HC3'})` : ''}; it says what goes together, not what causes what`,
        assumptions: [
            granted('each row is another subject', null, 'use mixed() when several rows are of one'),
            granted('straight relations', !(bent && bent.p < SURE), bent ? `Ramsey's test ${pText(bent.p)}${bent.p < SURE ? '; try log(...) or a square of a column' : ''}` : k ? 'too few rows to look' : 'kinds have none to be bent'),
            granted('errors spread evenly', !uneven, `Breusch-Pagan ${pText(spread.p)}${uneven && errors !== 'usual' ? '; allowed for in the errors' : ''}`),
            granted('errors near normal, or many rows', normal, `skewness ${num(s.skewness, 1)}${shape ? `, Shapiro-Wilk ${pText(shape.p)}` : ''}`),
            granted('no row that carries the fit', !far.length, far.length ? `row ${list(far.slice(0, 5).map((i) => String(m.rows[i])))} (counted from 0) move${far.length === 1 ? 's' : ''} it far` : `the greatest Cook's distance is ${num(m.cooks.reduce((a, b) => (b > a ? b : a), 0), 2)}`),
            crowded(cols, vif),
        ],
        draw(o) {
            if (plain) return figure({ x: one.x, y: Y }, { x: { value: 'x', label: one.name }, y: { value: 'y', label: y }, marks: [dot({ opacity: 0.7 }), regression()], ...o });
            // Columns are in units of their own; a standard deviation of each makes them alike.
            return intervals(cols.map((q) => { const w = spoken(m, q.name).level === undefined && !/:/.test(q.name) ? describe(q.x).sd : 1; return { name: q.name, value: q.c.estimate * w, low: q.c.low * w, high: q.c.high * w }; }), { label: `change of ${y} for a standard deviation more, or for a value over the first` }, o);
        },
        check: (o) => figure({ title: `Errors of ${formula}`, columns: 2, width: 760, height: 600, ...o, panels: [
            { data: { x: m.fitted, y: e }, x: { value: 'x', label: `${y}, foretold` }, y: { value: 'y', label: 'error' }, marks: [dot({ opacity: 0.6 }), rule({ y: 0 })], title: 'Bent?' },
            { data: { r }, y: { value: 'r', label: 'error, in standard deviations' }, marks: [qq()], title: 'Normal?' },
            { data: { x: m.fitted, y: r.map((v) => Math.sqrt(Math.abs(v))) }, x: { value: 'x', label: `${y}, foretold` }, y: { value: 'y', label: 'root of the size of the error' }, marks: [dot({ opacity: 0.6 }), ...(n > 5 ? [regression()] : [])], title: 'Spread evenly?' },
            { data: { x: m.leverage, y: m.cooks }, x: { value: 'x', label: 'leverage' }, y: { value: 'y', label: "Cook's distance" }, marks: [dot({ opacity: 0.6 }), rule({ y: 0.5 })], title: 'Carried by one row?' },
        ] }),
    });
}

// --- yes and no ---------------------------------------------------------------------------------------------------------

const back = (e) => (e >= 0 ? 1 / (1 + Math.exp(-e)) : Math.exp(e) / (1 + Math.exp(e)));

/** Hosmer and Lemeshow's test: whether as many say yes as foretold, in ten parts by what is foretold. */
function calibrated(p, y) {
    const order = Array.from(p.keys()).sort((a, b) => p[a] - p[b]), n = order.length, g = Math.min(10, Math.floor(n / 5)), rows = [];
    for (let k = 0; k < g; k++) { let o = 0, e = 0, m = 0; for (let i = Math.floor((k * n) / g); i < Math.floor(((k + 1) * n) / g); i++) { o += y[order[i]]; e += p[order[i]]; m++; } rows.push({ foretold: e / m, seen: o / m, n: m, o, e }); }
    const chi2 = rows.reduce((s, r) => s + (r.e > 0 && r.e < r.n ? (r.o - r.e) ** 2 / (r.e * (1 - r.e / r.n)) : 0), 0);
    return { chi2, df: g - 2, p: g > 2 ? chiSquared(g - 2).above(chi2) : NaN, rows };
}

function chance(t, formula, y, { level = 0.95, anyway = false } = {}) {
    const m = fitted(() => logistic(t, formula, { level })), { y: Y, X, names } = m.fit_, n = m.n, yes = Y.reduce((a, b) => a + b, 0), few = Math.min(yes, n - yes), cautions = lost(m);
    if (!few) refuse(`${y} is the same in every row that has everything, so there is nothing to explain`);
    // Where yes and no part completely the fit runs off, and its last steps may lose a coefficient though no column repeats another.
    if (m.coefficients.some((c) => c.estimate !== c.estimate) && leastSquares(X, Y).rank === X.length) refuse(`${list(names.filter((k) => k !== '(intercept)'))} part${X.length === 2 ? 's' : ''} yes from no completely, so that the odds have no bound; join groups, leave a column out, or tell the parting itself`);
    const cols = terms(m), wild = cols.filter((q) => q.c.se * (describe(q.x).sd || 1) > 50);
    if (!cols.length) refuse('there is nothing in the formula to explain it by');
    if ((wild.length || m.deviance < 1e-6 * m.nullDeviance) && !anyway) refuse(`${list((wild.length ? wild : cols).map((q) => q.name))} part${wild.length === 1 || cols.length === 1 ? 's' : ''} yes from no completely, so that the odds have no bound; join groups, leave the column out, or tell the parting itself`);
    if (few < 10 * cols.length) cautions.push(`only ${num(few)} rows are ${yes <= n - yes ? 'with' : 'without'} ${y}, for ${plural(cols.length, 'column')}: under ten for each, the odds come out too great`);
    const chi2 = m.nullDeviance - m.deviance, p = chiSquared(cols.length).above(chi2), fit = calibrated(m.fitted, Y), vif = inflation(cols), beta = m.coefficients.map((c) => c.estimate), eta = times(X, beta, n);
    // The mean chance when a column is put to one value in every row, the rest as they are.
    const chanceAt = (q, v) => { const j = names.indexOf(q.name), s = spoken(m, q.name), kin = s.level === undefined ? [] : names.map((k, i) => [k, i]).filter(([k, i]) => i !== j && spoken(m, k).name === s.name && spoken(m, k).level !== undefined).map(([, i]) => i); let sum = 0; for (let i = 0; i < n; i++) { let e = eta[i] + beta[j] * (v - X[j][i]); for (const o of kin) e -= beta[o] * X[o][i]; sum += back(e); } return sum / n; };
    const tell = (q) => {
        const s = spoken(m, q.name), odds = Math.exp(q.c.estimate), [a, b] = [Math.exp(q.c.low), Math.exp(q.c.high)], o = (v) => (v >= 1000 ? 'over 1,000' : v < 0.001 ? 'under 0.001' : num(v, v < 0.1 ? 3 : v < 10 ? 2 : 0)), times = `the odds times ${o(odds)}, ${o(a)} to ${o(b)}`;
        if (s.level !== undefined) return `${num(100 * chanceAt(q, 1))}% for ${s.name} ${s.level} against ${num(100 * chanceAt(q, 0))}% for ${s.other} (${times})`;
        if (/:/.test(q.name)) return `other for more of ${q.name} together (${times})`;
        const d = describe(q.x), two = q.x.every((v) => v === 0 || v === 1), [x0, x1] = two ? [0, 1] : d.q1 < d.q3 ? [d.q1, d.q3] : [d.min, d.max], w = decimals((x1 - x0) / 10);
        return `${num(100 * chanceAt(q, x0))}% at ${s.name} ${num(x0, two ? 0 : w)} and ${num(100 * chanceAt(q, x1))}% at ${num(x1, two ? 0 : w)} (for each 1 more ${times})`;
    };
    const clear = cols.filter((q) => q.c.p < SURE), open = cols.filter((q) => !(q.c.p < SURE)), names6 = (l, and) => list(l.slice(0, 6).map((q) => q.name), and);
    const sentence = clear.length ? `The chance of ${y} is ${list(clear.slice(0, 4).map(tell))}${cols.length > 1 ? ', the other columns left as they are' : ''}${open.length ? `; ${names6(open)} ${open.length === 1 ? 'is' : 'are'} not settled` : ''} (${percentOf(level)} intervals, ${pText(p)} for the whole).`
        : p < SURE ? `The columns together go with ${y} (${pText(p)}), but these data do not settle which of ${names6(cols)}.` : `These data do not settle whether ${y} goes with ${names6(cols, 'or')} (${pText(p)}, ${num(n)} rows).`;
    return new Answer({
        kind: 'logistic', y, n, level, model: m, coefficients: m.coefficients, odds: m.odds, p, statistic: { chi2, df: cols.length }, auc: m.auc, vif: cols.map((q, i) => ({ name: q.name, vif: vif[i] })), tests: { fit: { chi2: fit.chi2, df: fit.df, p: fit.p } }, cautions,
        effect: { name: 'area under the curve', value: m.auc, text: `Effect: a row with ${y} is given a greater chance than one without in ${num(100 * m.auc)}% of pairs (50% is guessing).` },
        sentence, table: m.text.split('\n').slice(1, 2 + m.coefficients.length).map((l) => `  ${l}`).join('\n'),
        method: "logistic regression, by likelihood; coefficients are logs of odds, their intervals Wald's; it says what goes together, not what causes what",
        assumptions: [
            granted('each row is another subject', null, ''),
            granted('chances that come true as foretold', !(fit.p < SURE), fit.p >= 0 ? `Hosmer-Lemeshow ${pText(fit.p)}` : 'too few rows to look'),
            granted('ten rows of the rarer kind for each column', few >= 10 * cols.length, `${num(few)} for ${num(cols.length)}`),
            crowded(cols, vif),
        ],
        draw(o) {
            const [one] = cols, d = describe(one.x);
            if (cols.length > 1 || spoken(m, one.name).level !== undefined || d.min === d.max) return intervals(cols.map((q) => { const w = spoken(m, q.name).level === undefined ? describe(q.x).sd : 1; return { name: q.name, value: Math.exp(q.c.estimate * w), low: Math.exp(q.c.low * w), high: Math.exp(q.c.high * w) }; }), { label: `odds of ${y}, times, for a standard deviation more or for a value over the first`, at: 1, scale: 'log' }, o);
            const x = Float64Array.from({ length: 101 }, (_, i) => d.min + ((d.max - d.min) * i) / 100), a = m.coefficients.find((c) => c.name === '(intercept)'), curve = { x, y: x.map((v) => back((a ? a.estimate : 0) + one.c.estimate * v)) };
            return figure({ x: one.x, y: Y }, { x: { value: 'x', label: one.name }, y: { value: 'y', label: `chance of ${y}`, format: '%' }, marks: [dot({ opacity: 0.4 }), line(frame(curve).table(), { x: 'x', y: 'y' })], ...o });
        },
        check: (o) => figure(fit.rows, { title: `Foretold and seen, ${formula}`, x: { value: 'foretold', label: 'chance foretold', format: '%', domain: [0, 1] }, y: { value: 'seen', label: `share with ${y}`, format: '%', domain: [0, 1] }, marks: [line(frame({ x: [0, 1], y: [0, 1] }).table(), { x: 'x', y: 'y', dash: [4, 3] }), dot()], ...o }),
    });
}
