// lib/frame/regression.js — models of one column by others.
//
//   linear(t, 'price ~ area + rooms + city + log(age)')
//
// Terms are parted by +; each is an expression of the row (expr.js), so a sum
// inside a term goes in brackets: 'y ~ (a + b)'. `a:b` is the product of two
// terms, columns made of texts included; `+ 0` leaves the intercept out. Texts
// and booleans become a column for each value but the first. Rows with anything
// missing are left out, and `notes` say how many.

import { evaluate } from './compile.js';
import { chiSquared, fDistribution, lgamma, normal, studentT } from './distributions.js';
import { expr, show } from './expr.js';
import { leastSquares, times } from './linalg.js';
import { Random } from './random.js';
import { mean, median, pearson, sd, sum } from './summary.js';
import { frame } from './table.js';

/** Text cut at a mark that is in no bracket or quote. */
function cut(text, mark) {
    const out = [];
    let depth = 0, quote = '', from = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'" || c === '`') quote = c; else if (c === '(') depth++; else if (c === ')') depth--;
        else if (c === mark && !depth) { out.push(text.slice(from, i)); from = i + 1; }
    }
    out.push(text.slice(from));
    return out.map((s) => s.trim());
}

/** A formula as `{ y, terms, intercept }`, each term a list of the expressions multiplied in it. */
function readFormula(text) {
    const [left, right, more] = cut(text, '~');
    if (!left || !right || more !== undefined) throw new Error(`frame: a formula is 'y ~ a + b', not "${text}"`);
    let intercept = true;
    const terms = [];
    for (const s of cut(right, '+')) { if (s === '0') intercept = false; else if (s === '1') intercept = true; else if (!s) throw new Error(`frame: an empty term in "${text}"`); else terms.push(cut(s, ':').map((x) => ({ text: x, e: expr(x) }))); }
    return { y: expr(left), yText: left, terms, intercept };
}

/** The columns a factor gives: numbers as they are, or a 0/1 column for each level but the first. `levels` are those met when fitting. */
function factorColumns(f, columns, n, levels) {
    const c = evaluate(f.e, columns, n);
    if (c.type !== 'string' && c.type !== 'bool') return { parts: [{ name: '', v: c.toFloat64() }], levels: null };
    if (!levels) { const seen = new Set(); for (let i = 0; i < n; i++) if (!c.isNull(i)) seen.add(c.get(i)); levels = [...seen].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)); }
    if (levels.length > 1000) throw new Error(`frame: "${f.text}" has ${levels.length} different texts, too many for a model`);
    const place = new Map(levels.map((l, i) => [l, i])), code = new Int32Array(n);
    for (let i = 0; i < n; i++) code[i] = c.isNull(i) ? -1 : place.get(c.get(i)) ?? -2;
    return { levels, parts: levels.slice(1).map((l, k) => ({ name: `[${l}]`, v: Float64Array.from(code, (x) => (x < 0 ? NaN : +(x === k + 1))) })) };
}

/** X and its names for a table; `kept` holds each factor's levels from the fit. */
function design(f, columns, n, kept = null) {
    const names = [], X = [], levels = kept || new Map();
    if (f.intercept) { names.push('(intercept)'); X.push(new Float64Array(n).fill(1)); }
    for (const term of f.terms) {
        let made = [{ name: '', v: null }];
        for (const factor of term) {
            const r = factorColumns(factor, columns, n, kept && kept.get(factor.text));
            if (r.levels && !kept) levels.set(factor.text, r.levels);
            const label = factor.text.replace(/^`|`$/g, '');
            made = made.flatMap((m) => r.parts.map((p) => ({ name: (m.name ? m.name + ':' : '') + label + p.name, v: m.v ? m.v.map((x, i) => x * p.v[i]) : p.v })));
        }
        for (const m of made) { names.push(m.name); X.push(m.v); }
    }
    return { names, X, levels };
}

/** The data of a fit: only the rows that have everything. */
function prepare(data, formula, { weights, positive, wide = false } = {}) {
    const t = frame(data).table(), n = t.rowCount, f = readFormula(formula), d = design(f, t.columns, n), y = evaluate(f.y, t.columns, n), notes = [];
    if (y.type === 'string') throw new Error(`frame: "${f.yText}" is text; give what is to be modelled as a condition, such as '${f.yText} == "${y.dict[0]}" ~ …'`);
    const all = [y.toFloat64(), ...d.X], w = weights === undefined ? null : typeof weights === 'string' ? evaluate(expr(weights), t.columns, n).toFloat64() : Float64Array.from(weights);
    if (w) all.push(w);
    const rows = [];
    for (let i = 0; i < n; i++) { let ok = true; for (const v of all) if (!Number.isFinite(v[i])) { ok = false; break; } if (ok) rows.push(i); }
    if (rows.length < n) notes.push(`${n - rows.length} of ${n} rows have something missing and are left out`);
    const at = (v) => (rows.length === n ? v : Float64Array.from(rows, (i) => v[i])), out = { f, formula, names: d.names, X: d.X.map(at), y: at(all[0]), w: w && at(w), rows, n: rows.length, all: n, levels: d.levels, notes };
    if (out.n < 2 || (!wide && out.n <= out.X.length)) throw new Error(`frame: ${out.n} rows cannot settle ${out.X.length} coefficients`);
    if (positive && out.y.some((v) => v < 0)) throw new Error(`frame: this family needs a "${f.yText}" that is never below 0`);
    return out;
}

const num = (x) => (x !== x ? '–' : Math.abs(x) >= 1e6 || (x && Math.abs(x) < 1e-4) ? x.toExponential(3) : String(Number(x.toPrecision(5))));

/** A fitted model. `coefficients` are `{ name, estimate, se, t (or z), p, low, high }`. */
export class Model {
    constructor(kind, d, fields) { this.kind = kind; this.formula = d.formula; this.n = d.n; this.rows = d.rows; this.notes = d.notes; Object.assign(this, fields); Object.defineProperty(this, 'fit_', { value: d, enumerable: false }); }
    /** One coefficient by its name. */
    coefficient(name) { const c = this.coefficients.find((x) => x.name === name); if (!c) throw new Error(`frame: no coefficient "${name}"; there are ${this.coefficients.map((x) => x.name).join(', ')}`); return c; }
    /** The model's answers for other rows (NaN where something is missing, or a text is new). `scale: 'link'` leaves them before the link is undone. */
    predict(data, { scale = 'response' } = {}) {
        const t = frame(data).table(), { X } = design(this.fit_.f, t.columns, t.rowCount, this.fit_.levels), eta = times(X, this.coefficients.map((c) => c.estimate), t.rowCount);
        return this.undo_ && scale === 'response' ? eta.map((x) => this.undo_(x)) : eta;
    }
    get text() {
        const head = ['', 'estimate', 'se', this.z ? 'z' : 't', 'p', 'low', 'high'], cs = this.coefficients, has = head.filter((h, i) => !i || h === 'estimate' || cs.some((c) => c[h] !== undefined)), rows = [has, ...cs.map((c) => has.map((h) => (h ? (h === 'p' && c.p < 1e-15 ? '<1e-15' : num(c[h])) : c.name)))], w = has.map((_, j) => Math.max(...rows.map((r) => r[j].length)));
        return [`${this.kind}: ${this.formula}  (${this.n} rows)`, ...rows.map((r) => r.map((s, j) => (j ? s.padStart(w[j]) : s.padEnd(w[j]))).join('  ')), this.summary, ...this.notes.map((s) => `! ${s}`)].filter(Boolean).join('\n');
    }
    toString() { return this.text; }
}

/** Coefficients with their errors; one that other columns already make is NaN and named in the notes. */
function coefficients(d, beta, se, dist, level, letter) {
    const q = dist.beyond((1 - level) / 2), gone = [];
    const out = d.names.map((name, j) => { const b = beta[j], s = se(j); if (b !== b) gone.push(name); return { name, estimate: b, se: s, [letter]: b / s, p: Math.min(1, 2 * dist.above(Math.abs(b / s))), low: b - q * s, high: b + q * s }; });
    if (gone.length) d.notes.push(`${gone.join(', ')} can be made from the other columns, and got no coefficient`);
    return out;
}

/**
 * Least squares. `errors: 'HC3'` (or HC0, HC1) gives standard errors that hold
 * when the spread is uneven. Beside the coefficients: `r2`, `adjusted`,
 * `sigma`, `F`, `p`, `aic`, `fitted`, `residuals`, `leverage`, `cooks`.
 */
export function linear(data, formula, { weights, level = 0.95, errors = 'usual' } = {}) {
    const d = prepare(data, formula, { weights }), { X, y, w, n } = d, fit = leastSquares(X, y, w), fitted = times(X, fit.beta, n), residuals = y.map((v, i) => v - fitted[i]), df = n - fit.rank, W = (i) => (w ? w[i] : 1);
    let rss = 0, total = 0, sw = 0, swy = 0;
    for (let i = 0; i < n; i++) { rss += W(i) * residuals[i] ** 2; sw += W(i); swy += W(i) * y[i]; }
    const mid = d.f.intercept ? swy / sw : 0;
    for (let i = 0; i < n; i++) total += W(i) * (y[i] - mid) ** 2;
    const s2 = rss / df, V = fit.kept.map((a) => fit.kept.map((b) => fit.cov(a, b))), leverage = new Float64Array(n);
    for (let i = 0; i < n; i++) { let h = 0; for (let a = 0; a < V.length; a++) { const x = X[fit.kept[a]][i]; for (let b = 0; b < V.length; b++) h += x * V[a][b] * X[fit.kept[b]][i]; } leverage[i] = W(i) * h; }
    let se = (j) => Math.sqrt(s2 * fit.cov(j, j));
    if (errors !== 'usual') {
        const f = { HC0: () => 1, HC1: () => n / df, HC3: (i) => 1 / (1 - leverage[i]) ** 2 }[errors];
        if (!f) throw new Error(`frame: errors are 'usual', 'HC0', 'HC1' or 'HC3', not "${errors}"`);
        const own = fit.kept.map((_, a) => { let s = 0; for (let i = 0; i < n; i++) { let u = 0; for (let b = 0; b < V.length; b++) u += V[a][b] * X[fit.kept[b]][i]; s += (u * W(i) * residuals[i]) ** 2 * f(i); } return Math.sqrt(s); });
        se = (j) => { const a = fit.kept.indexOf(j); return a < 0 ? NaN : own[a]; };
    }
    const k = fit.rank - (d.f.intercept ? 1 : 0), r2 = 1 - rss / total, F = (total - rss) / k / s2, p = k ? fDistribution(k, df).above(F) : NaN, sigma = Math.sqrt(s2), cooks = leverage.map((h, i) => (W(i) * residuals[i] ** 2 * h) / (fit.rank * s2 * (1 - h) ** 2));
    const cs = coefficients(d, fit.beta, se, studentT(df), level, 't'), far = Array.from(cooks.keys()).filter((i) => cooks[i] > 1);
    if (far.length) d.notes.push(`${far.length === 1 ? 'row' : 'rows'} ${far.slice(0, 5).map((i) => d.rows[i]).join(', ')} alone move${far.length === 1 ? 's' : ''} the fit far (Cook's distance over 1)`);
    const logs = w ? w.reduce((s, x) => s + (x > 0 ? Math.log(x) : 0), 0) : 0, aic = n * Math.log((2 * Math.PI * rss) / n) + n - logs + 2 * (fit.rank + 1);
    return new Model('linear', d, { coefficients: cs, r2, adjusted: 1 - ((1 - r2) * (n - (d.f.intercept ? 1 : 0))) / df, sigma, F, df: [k, df], p, aic, fitted, residuals, leverage, cooks, summary: `R² ${num(r2)}, residual sd ${num(sigma)} on ${df} df${k ? `, F = ${num(F)}, p = ${num(p)}` : ''}` });
}

/** Whether a greater model says more than a smaller one inside it: `{ F or chi2, df, p }`. */
export function compare(small, great) {
    if (small.n !== great.n) throw new Error(`frame: the models were fitted to ${small.n} and ${great.n} rows; leave the rows with something missing out of both first`);
    if (small.r2 !== undefined && small.kind === 'linear') { const rss = (m) => m.sigma ** 2 * m.df[1], k = small.df[1] - great.df[1], F = (rss(small) - rss(great)) / k / great.sigma ** 2; return { F, df: [k, great.df[1]], p: fDistribution(k, great.df[1]).above(F) }; }
    const k = small.df - great.df, chi2 = (small.deviance - great.deviance) / (great.dispersion || 1);
    return { chi2, df: k, p: chiSquared(k).above(chi2) };
}

/**
 * A line that a few far-off rows do not pull: iterated least squares by
 * Huber's weights, or `method: 'bisquare'`, which leaves the farthest out
 * altogether. `weights` of the answer show how much each row counted.
 */
export function robust(data, formula, { method = 'huber', tune, level = 0.95, most = 200 } = {}) {
    const d = prepare(data, formula), { X, y, n } = d, k = tune || (method === 'huber' ? 1.345 : 4.685), huber = (u) => (Math.abs(u) <= k ? 1 : k / Math.abs(u)), square = (u) => (Math.abs(u) < k ? (1 - (u / k) ** 2) ** 2 : 0);
    if (method !== 'huber' && method !== 'bisquare') throw new Error(`frame: a robust fit is by 'huber' or 'bisquare', not "${method}"`);
    let fit = leastSquares(X, y), res, s = 0, w = null, settled = false;
    const go = (weigh) => {
        settled = false;
        for (let it = 0; it < most; it++) {
            const f = times(X, fit.beta, n);
            res = y.map((v, i) => v - f[i]);
            s = median(res.map(Math.abs)) / 0.6745;
            if (!(s > 1e-12 * (sd(y) || 1))) { s = 0; w = res.map((r) => +(Math.abs(r) < 1e-9 * (sd(y) || 1))); settled = true; return; }
            w = res.map((r) => weigh(r / s));
            const next = leastSquares(X, y, w), move = Math.sqrt(sum(next.beta.map((b, j) => (b - fit.beta[j]) ** 2 || 0)) / Math.max(1e-20, sum(fit.beta.map((b) => b * b || 0))));
            fit = next;
            if (move < 1e-9) { settled = true; return; }
        }
    };
    go(huber);
    // Bisquare may settle in a wrong place, and so sets out from Huber's.
    if (method === 'bisquare' && s) go(square);
    if (!settled) d.notes.push(`not settled after ${most} rounds`);
    if (!s) d.notes.push('more than half the rows lie on the line exactly, so there is no spread to judge by');
    const fitted = times(X, fit.beta, n), residuals = y.map((v, i) => v - fitted[i]), df = n - fit.rank, plain = leastSquares(X, y), u = residuals.map((r) => (s ? r / s : 0));
    // Errors as Huber's asymptotics have them.
    const slope = u.map((x) => (method === 'huber' ? +(Math.abs(x) <= k) : Math.abs(x) < k ? (1 - (x / k) ** 2) * (1 - 5 * (x / k) ** 2) : 0)), m = mean(slope), kappa = 1 + (fit.rank * (sd(slope) || 0) ** 2) / (n * m * m), S = Math.sqrt(sum(residuals.map((r, i) => (r * w[i]) ** 2)) / df);
    const low = w.reduce((c, x) => c + (x < 0.5), 0);
    return new Model(`robust (${method})`, d, { coefficients: coefficients(d, fit.beta, (j) => ((S * kappa) / m) * Math.sqrt(plain.cov(j, j)), normal(), level, 'z'), z: true, scale: s, df, weights: w, fitted, residuals, summary: `scale ${num(s)} on ${df} df; ${low} rows count less than half` });
}

const xlog = (a, b) => (a > 0 ? a * Math.log(a / b) : 0), LINKS = {
    identity: { of: (m) => m, undo: (e) => e, slope: () => 1 },
    log: { of: Math.log, undo: (e) => Math.exp(Math.min(700, e)), slope: (e) => Math.exp(Math.min(700, e)) },
    logit: { of: (m) => Math.log(m / (1 - m)), undo: (e) => (e >= 0 ? 1 / (1 + Math.exp(-e)) : Math.exp(e) / (1 + Math.exp(e))), slope: (e) => { const q = Math.exp(-Math.abs(e)); return Math.max(1e-300, q / (1 + q) ** 2); } },
    probit: { of: (m) => normal().at(m), undo: (e) => normal().below(e), slope: (e) => Math.max(1e-300, normal().density(e)) },
    inverse: { of: (m) => 1 / m, undo: (e) => 1 / e, slope: (e) => -1 / (e * e) },
};
/** Each family: how its variance goes with its mean, what a row adds to the deviance, where to begin, and -2 log of the likelihood. */
const FAMILIES = {
    gaussian: { link: 'identity', variance: () => 1, deviance: (y, m) => (y - m) ** 2, start: (y) => y, free: true, minus2: (y, m, w, dev) => { const n = y.length; return n * Math.log((2 * Math.PI * dev) / n) + n - w.reduce((s, x) => s + Math.log(x), 0) + 2; } },
    binomial: { link: 'logit', variance: (m) => Math.max(1e-300, m * (1 - m)), deviance: (y, m) => 2 * (xlog(y, m) + xlog(1 - y, 1 - m)), start: (y, w) => (w * y + 0.5) / (w + 1), minus2: (y, m, w) => { let s = 0; for (let i = 0; i < y.length; i++) { const n = w[i], k = n * y[i]; s += lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1) + (k > 0 ? k * Math.log(m[i]) : 0) + (n - k > 0 ? (n - k) * Math.log(1 - m[i]) : 0); } return -2 * s; } },
    poisson: { link: 'log', variance: (m) => m, deviance: (y, m) => 2 * (xlog(y, m) - (y - m)), start: (y) => y + 0.1, positive: true, minus2: (y, m, w) => { let s = 0; for (let i = 0; i < y.length; i++) s += w[i] * (y[i] * Math.log(m[i]) - m[i] - lgamma(y[i] + 1)); return -2 * s; } },
    gamma: { link: 'log', variance: (m) => m * m, deviance: (y, m) => 2 * ((y - m) / m - Math.log(y / m)), start: (y) => y, free: true, positive: true, minus2: (y, m, w, dev) => { const a = y.length / dev; let s = 0; for (let i = 0; i < y.length; i++) s += w[i] * (a * Math.log((a * y[i]) / m[i]) - (a * y[i]) / m[i] - Math.log(y[i]) - lgamma(a)); return -2 * s + 2; } },
};

/**
 * A generalized linear model: glm(t, 'visits ~ age + city', { family:
 * 'poisson' }), family 'gaussian', 'binomial', 'poisson' or 'gamma', link its
 * usual one or 'identity', 'log', 'logit', 'probit', 'inverse'. `offset` is a
 * column added as it is; for shares, `weights` are how many each was out of.
 */
export function glm(data, formula, { family = 'gaussian', link, weights, offset, level = 0.95, most = 50 } = {}) {
    const fam = FAMILIES[family];
    if (!fam) throw new Error(`frame: no family "${family}"; there are ${Object.keys(FAMILIES).join(', ')}`);
    const L = LINKS[link || fam.link];
    if (!L) throw new Error(`frame: no link "${link}"; there are ${Object.keys(LINKS).join(', ')}`);
    const d = prepare(data, formula, { weights, positive: fam.positive }), { X, y, n } = d, w = d.w || new Float64Array(n).fill(1), off = new Float64Array(n);
    if (offset !== undefined) { const t = frame(data).table(), o = evaluate(expr(offset), t.columns, t.rowCount).toFloat64(); d.rows.forEach((r, i) => { off[i] = o[r]; }); if (off.some((x) => !Number.isFinite(x))) throw new Error('frame: the offset is missing in some rows'); }
    if (family === 'binomial' && y.some((v) => v < 0 || v > 1)) throw new Error(`frame: "${d.f.yText}" must be true or false, 0 or 1, or a share`);
    if (family === 'gamma' && y.some((v) => v <= 0)) throw new Error(`frame: "${d.f.yText}" must be above 0 for the gamma family`);
    const deviance = (m) => { let s = 0; for (let i = 0; i < n; i++) s += w[i] * fam.deviance(y[i], m[i]); return s; };
    const run = (X) => {
        let eta = y.map((v, i) => L.of(fam.start(v, w[i]))), mu = eta.map((e) => L.undo(e)), dev = Infinity, fit = null, settled = false, rounds = 0;
        for (; rounds < most; rounds++) {
            const g = eta.map((e) => L.slope(e)), z = eta.map((e, i) => e - off[i] + (y[i] - mu[i]) / g[i]), ww = mu.map((m, i) => (w[i] * g[i] * g[i]) / fam.variance(m));
            let next = leastSquares(X, z, ww), e2, m2, dv;
            const see = () => { e2 = times(X, next.beta, n); for (let i = 0; i < n; i++) e2[i] += off[i]; m2 = e2.map((e) => L.undo(e)); dv = deviance(m2); };
            see();
            // A step too far is halved toward the last.
            for (let h = 0; h < 30 && fit && !(dv <= dev * (1 + 1e-9) + 1e-9); h++) { next = { ...next, beta: next.beta.map((b, j) => (b + fit.beta[j]) / 2) }; see(); }
            const still = Math.abs(dv - dev) <= 1e-10 * (Math.abs(dv) + 0.1);
            fit = next; eta = e2; mu = m2; dev = dv;
            if (still) { settled = true; break; }
        }
        return { fit, eta, mu, dev, settled, rounds };
    };
    const r = run(X), { fit, mu, dev } = r, df = n - fit.rank;
    let pearson2 = 0;
    for (let i = 0; i < n; i++) pearson2 += (w[i] * (y[i] - mu[i]) ** 2) / fam.variance(mu[i]);
    const dispersion = fam.free ? pearson2 / df : 1;
    // The model with nothing but its intercept; with an offset it must be fitted like the other.
    let base;
    if (!d.f.intercept) base = deviance(off.map((e) => L.undo(e)));
    else if (offset !== undefined) base = run([X[0]]).dev;
    else { const m = sum(y.map((v, i) => v * w[i])) / sum(w); base = deviance(new Float64Array(n).fill(m)); }
    if (!r.settled) d.notes.push(`not settled after ${most} rounds`);
    if (family === 'binomial') { const ends = mu.reduce((c, m) => c + (m < 1e-8 || m > 1 - 1e-8), 0); if (ends) d.notes.push(`${ends} rows are foretold with certainty: some column parts yes from no completely, and its coefficient and error mean nothing`); }
    if (family === 'poisson' && pearson2 / df > 1.5) d.notes.push(`the counts spread ${num(pearson2 / df)} times wider than a Poisson's: the errors are too small by about ${num(Math.sqrt(pearson2 / df))}`);
    const letter = fam.free ? 't' : 'z', cs = coefficients(d, fit.beta, (j) => Math.sqrt(dispersion * fit.cov(j, j)), fam.free ? studentT(df) : normal(), level, letter), aic = fam.minus2(y, mu, w, dev) + 2 * fit.rank;
    const m = new Model(family === 'binomial' && (link || 'logit') === 'logit' ? 'logistic' : `${family} (${link || fam.link})`, d, { coefficients: cs, z: letter === 'z', deviance: dev, nullDeviance: base, df, dispersion, aic, fitted: mu, residuals: y.map((v, i) => Math.sign(v - mu[i]) * Math.sqrt(Math.max(0, w[i] * fam.deviance(v, mu[i])))), rounds: r.rounds, summary: `deviance ${num(dev)} on ${df} df (${num(base)} with the intercept alone), AIC ${num(aic)}` });
    Object.defineProperty(m, 'undo_', { value: L.undo, enumerable: false });
    return m;
}
/** The chance of a yes: logistic(t, 'survived ~ age + sex'). `odds` are what each step of a column multiplies the odds by; `auc` how well yes and no are parted. */
export function logistic(data, formula, options = {}) {
    const m = glm(data, formula, { ...options, family: 'binomial', link: 'logit' }), { y } = m.fit_;
    m.odds = m.coefficients.filter((c) => c.name !== '(intercept)').map((c) => ({ name: c.name, odds: Math.exp(c.estimate), low: Math.exp(c.low), high: Math.exp(c.high) }));
    if (y.every((v) => v === 0 || v === 1)) m.auc = auc(m.fitted, y);
    return m;
}
/** How often a yes got a higher score than a no. */
export function auc(scores, truth) {
    const order = Array.from(scores.keys()).sort((a, b) => scores[a] - scores[b]);
    let yes = 0, no = 0, win = 0;
    for (let i = 0; i < order.length;) { let j = i, a = 0, b = 0; while (j < order.length && scores[order[j]] === scores[order[i]]) { if (truth[order[j]]) a++; else b++; j++; } win += a * (no + b / 2); yes += a; no += b; i = j; }
    return win / (yes * no);
}

/**
 * Linear regression with its coefficients held small: `mix` 1 is the lasso,
 * which leaves columns out, 0 is ridge, between them the elastic net. Columns
 * are brought to one scale first, and the answer is given in their own. The
 * penalty `lambda` (as glmnet counts it) is found by cross-validation unless
 * given; `rule` 'min' takes the best, '1se' the plainest within its error.
 */
export function penalized(data, formula, { mix = 1, lambda, folds = 10, count = 60, rule = 'min', seed = 1 } = {}) {
    // More columns than rows are no matter here.
    const d = prepare(data, formula, { wide: true }), { y, n } = d, from = d.f.intercept ? 1 : 0, X = d.X.slice(from), p = X.length;
    const fitOn = (rows, lambdas) => {
        const m = rows.length, my = from ? rows.reduce((s, i) => s + y[i], 0) / m : 0, r = Float64Array.from(rows, (i) => y[i] - my), mid = [], size = [], Z = X.map((x) => { let a = 0, v = 0; if (from) { for (const i of rows) a += x[i]; a /= m; } for (const i of rows) v += (x[i] - a) ** 2; v = Math.sqrt(v / m); mid.push(a); size.push(v); return Float64Array.from(rows, (i) => (v > 0 ? (x[i] - a) / v : 0)); });
        const b = new Float64Array(p), step = (j, L) => { const z = Z[j]; if (!(size[j] > 0)) return 0; let g = 0; for (let i = 0; i < m; i++) g += z[i] * r[i]; g = g / m + b[j]; const next = (Math.sign(g) * Math.max(0, Math.abs(g) - L * mix)) / (1 + L * (1 - mix)), by = next - b[j]; if (by) { for (let i = 0; i < m; i++) r[i] -= by * z[i]; b[j] = next; } return Math.abs(by); };
        const sy = Math.sqrt(r.reduce((s, v) => s + v * v, 0) / m) || 1;
        return lambdas.map((L) => {
            for (let it = 0; it < 10000; it++) {
                let most = 0;
                for (let j = 0; j < p; j++) most = Math.max(most, step(j, L));
                if (most < 1e-9 * sy) break;
                // Those not at 0 settle among themselves before all are looked at again.
                for (let q = 0; q < 1000; q++) { let now = 0; for (let j = 0; j < p; j++) if (b[j]) now = Math.max(now, step(j, L)); if (now < 1e-9 * sy) break; }
            }
            const beta = Float64Array.from(b, (v, j) => (size[j] > 0 ? v / size[j] : 0));
            return { beta, intercept: my - beta.reduce((s, v, j) => s + v * mid[j], 0), size };
        });
    };
    const all = Array.from({ length: n }, (_, i) => i), my = from ? mean(y) : 0;
    let path = null, chosen = lambda, cv = null;
    if (lambda === undefined) {
        // From where every coefficient is 0 down to nearly none held back.
        const top = Math.max(...X.map((x) => { const a = from ? mean(x) : 0, v = Math.sqrt(x.reduce((s, q) => s + (q - a) ** 2, 0) / n); return v > 0 ? Math.abs(x.reduce((s, q, i) => s + (q - a) * (y[i] - my), 0)) / n / v : 0; })) / Math.max(mix, 1e-3), low = n > p ? 1e-4 : 1e-2;
        const lambdas = Array.from({ length: count }, (_, i) => top * low ** (i / (count - 1))), order = new Random(seed).shuffle([...all]), k = Math.min(folds, n), errors = lambdas.map(() => []);
        for (let f = 0; f < k; f++) {
            const out = order.filter((_, i) => i % k === f), fits = fitOn(order.filter((_, i) => i % k !== f), lambdas);
            fits.forEach((m, l) => { let s = 0; for (const i of out) { let e = m.intercept; for (let j = 0; j < p; j++) e += m.beta[j] * X[j][i]; s += (y[i] - e) ** 2; } errors[l].push(s / out.length); });
        }
        cv = lambdas.map((L, l) => ({ lambda: L, error: mean(errors[l]), se: sd(errors[l]) / Math.sqrt(k) }));
        let best = 0;
        cv.forEach((c, i) => { if (c.error < cv[best].error) best = i; });
        if (best === count - 1) d.notes.push('the least penalty tried did best: plain least squares may do as well');
        if (rule === '1se') { const edge = cv[best].error + cv[best].se; best = cv.findIndex((c) => c.error <= edge); }
        chosen = cv[best].lambda;
        path = fitOn(all, lambdas).map((m, l) => ({ lambda: lambdas[l], beta: m.beta }));
    }
    const m = fitOn(all, [chosen])[0], beta = from ? [m.intercept, ...m.beta] : [...m.beta], fitted = times(d.X, beta, n), residuals = y.map((v, i) => v - fitted[i]), total = y.reduce((s, v) => s + (v - my) ** 2, 0), rss = residuals.reduce((s, v) => s + v * v, 0), used = m.beta.filter((b) => b !== 0).length;
    return new Model(mix === 1 ? 'lasso' : mix === 0 ? 'ridge' : 'elastic net', d, { coefficients: d.names.map((name, j) => ({ name, estimate: beta[j] })), lambda: chosen, mix, used, cv, path, r2: 1 - rss / total, fitted, residuals, summary: `lambda ${num(chosen)}, ${used} of ${p} columns used, R² ${num(1 - rss / total)} on the rows it was fitted to${cv ? `, cross-validated error ${num(Math.sqrt(cv.find((c) => c.lambda === chosen).error))}` : ''}` });
}
export const lasso = (data, formula, options) => penalized(data, formula, { ...options, mix: 1 });
export const ridge = (data, formula, options) => penalized(data, formula, { ...options, mix: 0 });

/** How well answers fit the truth: `{ rmse, mae, r2, r, bias, n }`. */
export function score(truth, predicted) {
    let n = 0, a = 0, b = 0, c = 0;
    const t = [], q = [];
    for (let i = 0; i < truth.length; i++) { const e = predicted[i] - truth[i]; if (truth[i] === null || e !== e) continue; n++; a += e * e; b += Math.abs(e); c += e; t.push(truth[i]); q.push(predicted[i]); }
    const m = mean(t), all = t.reduce((s, v) => s + (v - m) ** 2, 0);
    return { rmse: Math.sqrt(a / n), mae: b / n, r2: 1 - a / all, r: pearson(t, q), bias: c / n, n };
}
/** The formula's terms as they were read, for a look at what a text came to. */
export const readTerms = (formula) => { const f = readFormula(formula); return { y: show(f.y), terms: f.terms.map((t) => t.map((x) => show(x.e)).join(' : ')), intercept: f.intercept }; };
