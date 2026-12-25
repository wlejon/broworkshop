// Distributions, tests and models against published values: R's documented
// output for its own data sets, NIST's certified regression (Longley), printed
// tables of critical values, and textbook examples. The data and values were
// set down from memory, not copied from their sources: where one fails, look it
// up before changing the code.
import { check, eq, near, throws, test, done } from '/lib/kit/test.js';
import * as F from '/lib/frame/index.js';
import { kolmogorovAbove, kolmogorovLimit } from '/lib/frame/distributions.js';

const rel = (a, b, eps, msg) => near(a, b, Math.abs(b) * eps, msg);
// Student's sleep data, R's `sleep`.
const s1 = [0.7, -1.6, -0.2, -1.2, -0.1, 3.4, 3.7, 0.8, 0, 2], s2 = [1.9, 0.8, 1.1, 0.1, -0.1, 4.4, 5.5, 1.6, 4.6, 3.4];
// R's `PlantGrowth`.
const ctrl = [4.17, 5.58, 5.18, 6.11, 4.5, 4.61, 5.17, 4.53, 5.33, 5.14], trt1 = [4.81, 4.17, 4.41, 3.59, 5.87, 3.83, 6.03, 4.89, 4.32, 4.69], trt2 = [6.31, 5.12, 5.54, 5.5, 5.37, 5.29, 4.92, 6.15, 5.8, 5.26];
// R's `mtcars`.
const cars = {
    mpg: [21, 21, 22.8, 21.4, 18.7, 18.1, 14.3, 24.4, 22.8, 19.2, 17.8, 16.4, 17.3, 15.2, 10.4, 10.4, 14.7, 32.4, 30.4, 33.9, 21.5, 15.5, 15.2, 13.3, 19.2, 27.3, 26, 30.4, 15.8, 19.7, 15, 21.4],
    wt: [2.62, 2.875, 2.32, 3.215, 3.44, 3.46, 3.57, 3.19, 3.15, 3.44, 3.44, 4.07, 3.73, 3.78, 5.25, 5.424, 5.345, 2.2, 1.615, 1.835, 2.465, 3.52, 3.435, 3.84, 3.845, 1.935, 2.14, 1.513, 3.17, 2.77, 3.57, 2.78],
    am: [1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1],
};

test('distributions', () => {
    near(F.normal().at(0.975), 1.959963984540054, 1e-12); 
    // For an even number of degrees of freedom Student's share between -t and t is a polynomial in
    // s = t / sqrt(df + t^2). (Tables made with older libraries end in ...851965 for 10, wrong in the 11th place.)
    const t = F.studentT(10).at(0.975), s = t / Math.sqrt(10 + t * t), v = s * s;
    near((315 / 128) * s * (1 - (4 / 3) * v + (6 / 5) * v ** 2 - (4 / 7) * v ** 3 + v ** 4 / 9), 0.95, 1e-14); near(t, 2.22813885198627, 1e-13);
    near(F.chiSquared(3).at(0.95), 7.814727903251179, 1e-10); near(F.fDistribution(3, 20).at(0.95), 3.098391, 1e-5);
    near(F.lgamma(0.5), 0.5723649429247001, 1e-13); near(F.erf(0.5), 0.5204998778130465, 1e-13);
    // Far out, where 1 - p would be 0: erfc(10) = 2.088487583762545e-45.
    rel(F.erfc(10), 2.088487583762545e-45, 1e-11);
    near(F.binomial(10, 0.5).below(3), 176 / 1024, 1e-13); near(F.poisson(2).below(1), 3 * Math.exp(-2), 1e-13);
    // Marsaglia, Tsang and Wang's own example, and the usual critical values.
    near(1 - kolmogorovAbove(10, 0.274), 0.6284796154565, 1e-9); near(kolmogorovAbove(10, 0.40925), 0.05, 1e-4); near(kolmogorovLimit(1.358099), 0.05, 1e-6);
});
test('t tests', () => {
    const w = F.tTest(s1, s2);
    near(w.t, -1.8608, 5e-5); near(w.df, 17.776, 5e-4); near(w.p, 0.07939, 5e-6); near(w.low, -3.3654832, 1e-6); near(w.high, 0.2054832, 1e-6);
    const p = F.tTest(s1, s2, { paired: true });
    near(p.t, -4.0621, 5e-5); near(p.p, 0.002833, 5e-7); eq(p.df, 9);
    const t = F.frame({ y: [...s1, ...s2], g: [...s1.map(() => 'a'), ...s2.map(() => 'b')] });
    eq(F.tTest(t, 'y ~ g').p, w.p);
});
test('ranks', () => {
    const m = F.mannWhitney(s1, s2); eq(m.u, 25.5); near(m.p, 0.06933, 5e-6);
    const v = F.signedRank(s1, s2); eq(v.v, 0); near(v.p, 0.009091, 5e-7);
    // Every order of 3 and 3 is one of 20: all the first below all the second is 2 of them, both sides.
    near(F.mannWhitney([1, 2, 3], [4, 5, 6]).p, 0.1, 1e-12);
    near(F.signedRank([1, 2, 3, 4, 5]).p, 2 / 32, 1e-12);
    const k = F.kruskal(ctrl, trt1, trt2); near(k.h, 7.9882, 5e-5); near(k.p, 0.01842, 5e-6);
});
test('ANOVA', () => {
    const a = F.anova(ctrl, trt1, trt2);
    near(a.F, 4.846, 5e-4); near(a.p, 0.01591, 5e-6); eq(a.df, [2, 27]);
    // Of two groups F is t squared, Welch's kind too.
    const w = F.anova(s1, s2, { equal: false }), t = F.tTest(s1, s2);
    near(w.F, t.t ** 2, 1e-10); near(w.p, t.p, 1e-10);
});
test('counts', () => {
    const c = F.chiSquare([[762, 327, 468], [484, 239, 477]]);
    near(c.chi2, 30.07, 5e-3); eq(c.df, 2); rel(c.p, 2.954e-7, 2e-4);
    near(F.fisher([[3, 1], [1, 3]]).p, 0.4857, 5e-5);
    const w = F.proportion(0, 10); near(w.low, 0, 1e-12); near(w.high, 0.27753, 1e-4);
});
test('shapes', () => {
    const s = F.shapiro(cars.mpg); near(s.W, 0.94756, 5e-5); near(s.p, 0.1229, 5e-4);
    // Wholly apart, 3 and 3: 2 of the 20 orders.
    near(F.ksTest([1, 2, 3], [4, 5, 6]).p, 0.1, 1e-9);
    check(F.ksTest(Float64Array.from({ length: 200 }, (_, i) => F.normal().at((i + 0.5) / 200)), F.normal()).p > 0.99, 'its own quantiles fit');
});
test('correlation', () => {
    const c = F.correlation(cars.mpg, cars.wt); near(c.r, -0.8676594, 5e-8); rel(c.p, 1.294e-10, 1e-3);
    near(F.spearman(cars.mpg, cars.wt), -0.886422, 5e-7); near(F.kendall(cars.mpg, cars.wt).tau, -0.7278321, 5e-8);
});
test('p-values adjusted', () => {
    const near3 = (a, b) => a.forEach((x, i) => near(x, b[i], 1e-12));
    near3(F.adjust([0.01, 0.04, 0.03], 'holm'), [0.03, 0.06, 0.06]); near3(F.adjust([0.01, 0.04, 0.03], 'bh'), [0.03, 0.04, 0.04]); near3(F.adjust([0.01, 0.4, 0.03], 'bonferroni'), [0.03, 1, 0.09]);
});

test('least squares: mtcars, and NIST Longley to eight digits', () => {
    const m = F.linear(cars, 'mpg ~ wt'), [a, b] = m.coefficients;
    near(a.estimate, 37.2851, 5e-5); near(b.estimate, -5.3445, 5e-5); near(a.se, 1.8776, 5e-5); near(b.se, 0.5591, 5e-5); near(m.r2, 0.7528, 5e-5); near(m.F, 91.38, 5e-3); rel(m.p, 1.294e-10, 1e-3);
    // Of one column F is its t squared, and both give the same p.
    rel(m.F, (b.estimate / b.se) ** 2, 1e-10);
    near(m.predict([{ wt: 3 }])[0], 37.2851 - 3 * 5.3445, 2e-4);
    const rows = `60323 83.0 234289 2356 1590 107608 1947
61122 88.5 259426 2325 1456 108632 1948
60171 88.2 258054 3682 1616 109773 1949
61187 89.5 284599 3351 1650 110929 1950
63221 96.2 328975 2099 3099 112075 1951
63639 98.1 346999 1932 3594 113270 1952
64989 99.0 365385 1870 3547 115094 1953
63761 100.0 363112 3578 3350 116219 1954
66019 101.2 397469 2904 3048 117388 1955
67857 104.6 419180 2822 2857 118734 1956
68169 108.4 442769 2936 2798 120445 1957
66513 110.8 444546 4681 2637 121950 1958
68655 112.6 482704 3813 2552 123366 1959
69564 114.2 502601 3931 2514 125368 1960
69331 115.7 518173 4806 2572 127852 1961
70551 116.9 554894 4007 2827 130081 1962`.split('\n').map((l) => { const [y, x1, x2, x3, x4, x5, x6] = l.split(' ').map(Number); return { y, x1, x2, x3, x4, x5, x6 }; });
    const l = F.linear(rows, 'y ~ x1 + x2 + x3 + x4 + x5 + x6');
    [-3482258.63459582, 15.0618722713733, -0.035819179292591, -2.02022980381683, -1.03322686717359, -0.0511041056535807, 1829.15146461355].forEach((v, i) => rel(l.coefficients[i].estimate, v, 1e-8, l.coefficients[i].name));
    rel(l.sigma, 304.854073561965, 1e-9); rel(l.r2, 0.995479004577296, 1e-10);
});
test('formulas: texts, interactions, no intercept, columns that repeat others', () => {
    const t = F.frame({ y: [1, 2, 3, 5, 6, 9], g: ['a', 'a', 'b', 'b', 'c', 'c'], x: [1, 2, 1, 2, 1, 2] });
    const m = F.linear(t, 'y ~ g'); eq(m.coefficients.map((c) => c.name), ['(intercept)', 'g[b]', 'g[c]']); near(m.coefficient('g[c]').estimate, 6, 1e-12);
    eq(F.linear(t, 'y ~ x + 0').coefficients.length, 1);
    eq(F.linear(t, 'y ~ x + g + x:x').coefficients.length, 5);
    const d = F.linear(t, 'y ~ x + (2 * x)'); check(Number.isNaN(d.coefficients[2].estimate), 'no coefficient'); check(d.notes.length === 1, 'and a note');
    check(Number.isNaN(m.predict([{ g: 'z' }])[0]), 'an unknown text has no answer');
    throws(() => F.linear(t, 'y = x'), /formula/);
});
test('logistic: mtcars', () => {
    // R's errors come from the weights of the round before its last, so they agree to about 1e-3 only.
    const m = F.logistic(cars, 'am ~ wt'), [a, b] = m.coefficients;
    near(a.estimate, 12.04, 5e-3); near(b.estimate, -4.024, 5e-4); near(a.se, 4.51, 5e-3); near(b.se, 1.436, 1e-3); near(m.nullDeviance, 43.23, 5e-3); near(m.deviance, 19.176, 5e-4); near(m.aic, 23.176, 5e-4);
    check(m.auc > 0.9 && m.auc <= 1, 'auc ' + m.auc);
    check(F.logistic({ y: [0, 0, 0, 1, 1, 1], x: [1, 2, 3, 4, 5, 6] }, 'y ~ x').notes.length > 0, 'a clean split is told of');
});
test("Poisson: Dobson's randomized trial", () => {
    const m = F.glm({ n: [18, 17, 15, 20, 10, 20, 25, 13, 12], o: ['1', '2', '3', '1', '2', '3', '1', '2', '3'], t: ['1', '1', '1', '2', '2', '2', '3', '3', '3'] }, 'n ~ o + t', { family: 'poisson' });
    [3.045, -0.4543, -0.293, 0, 0].forEach((v, i) => near(m.coefficients[i].estimate, v, 6e-4)); [0.1709, 0.2022, 0.1927, 0.2, 0.2].forEach((v, i) => near(m.coefficients[i].se, v, 6e-5));
    near(m.deviance, 5.1291, 5e-5); near(m.nullDeviance, 10.5814, 5e-5); near(m.aic, 56.76, 5e-3);
});
test('robust: stack loss', () => {
    const t = { air: [80, 80, 75, 62, 62, 62, 62, 62, 58, 58, 58, 58, 58, 58, 50, 50, 50, 50, 50, 56, 70], water: [27, 27, 25, 24, 22, 23, 24, 24, 23, 18, 18, 17, 18, 19, 18, 18, 19, 19, 20, 20, 20], acid: [89, 88, 90, 87, 87, 87, 93, 93, 87, 80, 89, 88, 82, 93, 89, 86, 72, 79, 80, 82, 91], loss: [42, 37, 37, 28, 18, 18, 19, 20, 15, 14, 14, 13, 11, 12, 8, 7, 8, 8, 9, 15, 15] };
    F.linear(t, 'loss ~ air + water + acid').coefficients.forEach((c, i) => near(c.estimate, [-39.9197, 0.7156, 1.2953, -0.1521][i], 5e-5));
    const h = F.robust(t, 'loss ~ air + water + acid'); h.coefficients.forEach((c, i) => near(c.estimate, [-41.0265, 0.8294, 0.9261, -0.1278][i], 1e-3)); near(h.scale, 2.44, 5e-3);
});
test('lasso and ridge: one column, worked by hand', () => {
    const x = [-2, -1, 0, 1, 2], y = [-3, -2, 0.5, 2, 2.5], s = Math.sqrt(2), g = (6 + 2 + 2 + 5) / 5 / s;
    near(F.lasso({ x, y }, 'y ~ x', { lambda: 0.3 }).coefficients[1].estimate, (g - 0.3) / s, 1e-8);
    near(F.ridge({ x, y }, 'y ~ x', { lambda: 0.5 }).coefficients[1].estimate, g / 1.5 / s, 1e-8);
    const r = new F.Random(1), n = 200, d = { a: [], b: [], c: [], y: [] };
    for (let i = 0; i < n; i++) { const a = r.normal(), b = r.normal(), c = r.normal(); d.a.push(a); d.b.push(b); d.c.push(c); d.y.push(3 * a - 2 * b + r.normal() * 0.5); }
    const m = F.lasso(d, 'y ~ a + b + c', { rule: '1se' }); near(m.coefficient('a').estimate, 3, 0.25); near(m.coefficient('b').estimate, -2, 0.25); near(m.coefficient('c').estimate, 0, 0.05);
});

test('bootstrap and permutation', () => {
    const r = new F.Random(6), x = Array.from({ length: 200 }, () => r.normal() * 2 + 10), b = F.bootstrap(x), t = F.meanInterval(x);
    near(b.low, t.low, 0.06); near(b.high, t.high, 0.06); near(b.se, t.se, 0.02);
    eq(F.bootstrap(x, F.median).low, F.bootstrap(x, F.median).low);
    const p = F.permutationTest(s1, s2, F.mean); near(p.p, 0.08, 0.02);
});
test('density', () => {
    const d = F.density(s1), step = d.x[1] - d.x[0];
    near(d.y.reduce((a, b) => a + b, 0) * step, 1, 5e-3);
    const r = new F.Random(2), many = Float64Array.from({ length: 50000 }, () => r.normal()), at = [0, 1];
    F.density(many, { at, bandwidth: 0.1 }).y.forEach((v, i) => near(v, F.normal().density(at[i]), 0.02));
    // A wall at 0 loses nothing: the whole is still 1.
    const w = F.density([0.1, 0.2, 0.5], { low: 0, points: 2000, cut: 8 }); near((w.y.reduce((a, b) => a + b, 0) - w.y[0] / 2) * (w.x[1] - w.x[0]), 1, 1e-4);
});
test('loess keeps what is straight, and what is a parabola', () => {
    const x = Array.from({ length: 40 }, (_, i) => i / 4);
    F.loess(x, x.map((v) => 2 * v + 1), { degree: 1, span: 0.4 }).fitted.forEach((v, i) => near(v, 2 * x[i] + 1, 1e-9));
    F.loess(x, x.map((v) => v * v), { degree: 2, span: 0.4 }).fitted.forEach((v, i) => near(v, x[i] ** 2, 1e-8));
});
test('a series taken apart and carried on', () => {
    const n = 120, y = Array.from({ length: n }, (_, i) => 100 + 0.5 * i + 10 * Math.sin((2 * Math.PI * i) / 12));
    eq(F.findPeriod(y), 12);
    const d = F.decompose(y, { period: 12 });
    for (let i = 12; i < n - 12; i++) { near(d.trend[i], 100 + 0.5 * i, 0.3, 'trend'); near(d.seasonal[i], 10 * Math.sin((2 * Math.PI * i) / 12), 0.3, 'season'); }
    check(d.strength.seasonal > 0.99, 'a strong season');
    const f = F.smooth(y, { trend: true, season: 'add', period: 12 }).forecast(12); f.mean.forEach((v, h) => near(v, 100 + 0.5 * (n + h) + 10 * Math.sin((2 * Math.PI * (n + h)) / 12), 0.5, 'forecast'));
    // The level alone, its share given: worked by hand.
    const s = F.smooth([1, 2, 3], { alpha: 0.5 }); near(s.level, 2.25, 1e-12);
    near(F.movingAverage([1, 2, 3, 4, 5], 4)[2], (0.5 + 2 + 3 + 4 + 2.5) / 4, 1e-12);
});
test('principal components: the tutorial by Lindsay Smith', () => {
    const p = F.pca({ x: [2.5, 0.5, 2.2, 1.9, 3.1, 2.3, 2, 1, 1.5, 1.1], y: [2.4, 0.7, 2.9, 2.2, 3, 2.7, 1.6, 1.1, 1.6, 0.9] }, { scale: false });
    near(p.components[0].variance, 1.28402771, 1e-8); near(p.components[1].variance, 0.0490833989, 1e-9); near(p.components[0].loadings.x, 0.677873399, 1e-8); near(p.components[0].loadings.y, 0.735178656, 1e-8);
});
test('clusters', () => {
    const r = new F.Random(9), x = [], y = [], truth = [];
    for (let i = 0; i < 300; i++) { const k = i % 3 === 0 ? 0 : i % 6 === 1 ? 2 : 1; truth.push(k); x.push([0, 10, 0][k] + r.normal()); y.push([0, 0, 10][k] + r.normal()); }
    const agree = (labels) => { const seen = new Map(); return truth.every((k, i) => { if (!seen.has(k)) seen.set(k, labels[i]); return seen.get(k) === labels[i]; }) && new Set(seen.values()).size === 3; };
    const k = F.kmeans({ x, y }, 3); check(agree(k.labels), 'k-means'); check(k.silhouette > 0.7, 'silhouette ' + k.silhouette); check(k.sizes[0] >= k.sizes[1], 'greatest first');
    for (const linkage of ['ward', 'average', 'complete']) check(agree(F.hierarchy({ x, y }, { linkage }).cut(3)), linkage);
    eq(F.dbscan({ x: [...x, 5], y: [...y, 50] }, { radius: 2, scale: false }).labels[300], -1);
    // Single linkage of points on a line: the gaps between them, least first.
    eq(F.hierarchy([[0, 1, 3, 7]], { linkage: 'single', scale: false }).merges.map((m) => m.height), [1, 2, 4]);
});
done('frame/stats');
