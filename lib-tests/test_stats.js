// lib/stats against published numbers: R's documented output for sleep,
// PlantGrowth, mtcars and iris, lme4's for sleepstudy, R's own examples of
// power, and what one method must give where it is another. The data and values
// were set down from memory: where one fails, look it up before changing the code.
//
// Run: bro-headless lib-tests lib-tests/test_stats.js
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { frame, median, normal, studentT, tTest, fDistribution, linear, spearman } from '/lib/frame/index.js';
import { compare, levene, mixed, noncentralChi2, noncentralF, noncentralT, power, regress, related, resample, studentizedRange } from '/lib/stats/index.js';

const rep = (names, n) => names.flatMap((k) => new Array(n).fill(k)), stack = (o) => ({ g: Object.entries(o).flatMap(([k, v]) => v.map(() => k)), y: Object.values(o).flat() });
const sleep = { extra: [0.7, -1.6, -0.2, -1.2, -0.1, 3.4, 3.7, 0.8, 0, 2, 1.9, 0.8, 1.1, 0.1, -0.1, 4.4, 5.5, 1.6, 4.6, 3.4], drug: rep(['one', 'two'], 10), id: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] };
const plants = stack({ ctrl: [4.17, 5.58, 5.18, 6.11, 4.5, 4.61, 5.17, 4.53, 5.33, 5.14], trt1: [4.81, 4.17, 4.41, 3.59, 5.87, 3.83, 6.03, 4.89, 4.32, 4.69], trt2: [6.31, 5.12, 5.54, 5.5, 5.37, 5.29, 4.92, 6.15, 5.8, 5.26] });
const cars = {
    mpg: [21, 21, 22.8, 21.4, 18.7, 18.1, 14.3, 24.4, 22.8, 19.2, 17.8, 16.4, 17.3, 15.2, 10.4, 10.4, 14.7, 32.4, 30.4, 33.9, 21.5, 15.5, 15.2, 13.3, 19.2, 27.3, 26, 30.4, 15.8, 19.7, 15, 21.4],
    cyl: ['6', '6', '4', '6', '8', '6', '8', '4', '4', '6', '6', '8', '8', '8', '8', '8', '8', '4', '4', '4', '4', '8', '8', '8', '8', '4', '4', '4', '8', '6', '8', '4'],
    hp: [110, 110, 93, 110, 175, 105, 245, 62, 95, 123, 123, 180, 180, 180, 205, 215, 230, 66, 52, 65, 97, 150, 150, 245, 175, 66, 91, 113, 264, 175, 335, 109],
    wt: [2.62, 2.875, 2.32, 3.215, 3.44, 3.46, 3.57, 3.19, 3.15, 3.44, 3.44, 4.07, 3.73, 3.78, 5.25, 5.424, 5.345, 2.2, 1.615, 1.835, 2.465, 3.52, 3.435, 3.84, 3.845, 1.935, 2.14, 1.513, 3.17, 2.77, 3.57, 2.78],
    am: [1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1],
};
// iris, Sepal.Length.
const iris = stack({
    setosa: [5.1, 4.9, 4.7, 4.6, 5, 5.4, 4.6, 5, 4.4, 4.9, 5.4, 4.8, 4.8, 4.3, 5.8, 5.7, 5.4, 5.1, 5.7, 5.1, 5.4, 5.1, 4.6, 5.1, 4.8, 5, 5, 5.2, 5.2, 4.7, 4.8, 5.4, 5.2, 5.5, 4.9, 5, 5.5, 4.9, 4.4, 5.1, 5, 4.5, 4.4, 5, 5.1, 4.8, 5.1, 4.6, 5.3, 5],
    versicolor: [7, 6.4, 6.9, 5.5, 6.5, 5.7, 6.3, 4.9, 6.6, 5.2, 5, 5.9, 6, 6.1, 5.6, 6.7, 5.6, 5.8, 6.2, 5.6, 5.9, 6.1, 6.3, 6.1, 6.4, 6.6, 6.8, 6.7, 6, 5.7, 5.5, 5.5, 5.8, 6, 5.4, 6, 6.7, 6.3, 5.6, 5.5, 5.5, 6.1, 5.8, 5, 5.6, 5.7, 5.7, 6.2, 5.1, 5.7],
    virginica: [6.3, 5.8, 7.1, 6.3, 6.5, 7.6, 4.9, 7.3, 6.7, 7.2, 6.5, 6.4, 6.8, 5.7, 5.8, 6.4, 6.5, 7.7, 7.7, 6, 6.9, 5.6, 7.7, 6.3, 6.7, 7.2, 6.2, 6.1, 6.4, 7.2, 7.4, 7.9, 6.4, 6.3, 6.1, 7.7, 6.3, 6.4, 6, 6.9, 6.7, 6.9, 5.8, 6.8, 6.7, 6.7, 6.3, 6.5, 6.2, 5.9],
});
// lme4's sleepstudy: 18 people, their reaction in ms on days 0 to 9.
const study = `308 249.5600 258.7047 250.8006 321.4398 356.8519 414.6901 382.2038 290.1486 430.5853 466.3535
309 222.7339 205.2658 202.9778 204.7070 207.7161 215.9618 213.6303 217.7272 224.2957 237.3142
310 199.0539 194.3322 234.3200 232.8416 229.3074 220.4579 235.4208 255.7511 261.0125 247.5153
330 321.5426 300.4002 283.8565 285.1330 285.7973 297.5855 280.2396 318.2613 305.3495 354.0487
331 287.6079 285.0000 301.8206 320.1153 316.2773 293.3187 290.0750 334.8177 293.7469 371.5811
332 234.8606 242.8118 272.9613 309.7688 317.4629 309.9976 454.1619 346.8311 330.3003 253.8644
333 283.8424 289.5550 276.7693 299.8097 297.1710 338.1665 332.0265 348.8399 333.3600 362.0428
334 265.4731 276.2012 243.3647 254.6723 279.0244 284.1912 305.5248 331.5229 335.7469 377.2990
335 241.6083 273.9472 254.4907 270.8021 251.4519 254.6362 245.4523 235.3110 235.7541 237.2466
337 312.3666 313.8058 291.6112 346.1222 365.7324 391.8385 404.2601 416.6923 455.8643 458.9167
349 236.1032 230.3167 238.9256 254.9220 250.7103 269.7744 281.5648 308.1020 336.2806 351.6451
350 256.2968 243.4543 256.2046 255.5271 268.9165 329.7247 379.4445 362.9184 394.4872 389.0527
351 250.5265 300.0576 269.8939 280.5891 271.8274 304.6336 287.7466 266.5955 321.5418 347.5655
352 221.6771 298.1939 326.8785 346.8555 348.7402 352.8287 354.4266 360.4326 375.6406 388.5417
369 271.9235 268.4369 257.2424 277.6566 314.8222 317.2135 298.1353 348.1229 340.2800 366.5131
370 225.2640 234.5235 238.9008 240.4730 267.5373 344.1937 281.1481 347.5855 365.1630 372.2288
371 269.8804 272.4428 277.8989 281.7895 279.1705 284.5120 259.2658 304.6306 350.7807 369.4692
372 269.4117 273.4740 297.5968 310.6316 287.1726 329.6076 334.4818 343.2199 369.1417 364.1236`.split('\n').flatMap((l) => { const [id, ...v] = l.split(' '); return v.map((x, day) => ({ id, day, reaction: Number(x) })); });
const pairOf = (a, x, y) => { const q = a.pairs.find((p) => (p.a === x && p.b === y) || (p.a === y && p.b === x)); return q.a === x ? q : { ...q, difference: -q.difference, low: -q.high, high: -q.low }; };

// --- distributions ---
test('the studentized range: tables, two groups are t, and any number without degrees of freedom', () => {
    near(studentizedRange(3, 10).beyond(0.05), 3.877676, 2e-6); near(studentizedRange(3, 27).beyond(0.05), 3.506426, 2e-6);
    for (const [q, df] of [[2.5, 7], [6, 3], [12, 40]]) { const a = studentizedRange(2, df).above(q), b = 2 * studentT(df).above(q / Math.SQRT2); near(a / b, 1, 1e-7, `q ${q}, df ${df}`); }
    near(studentizedRange(2, Infinity).above(3), 2 * normal().above(3 / Math.SQRT2), 1e-13);
});
test('t, F and chi-square away from nothing', () => {
    near(noncentralT(12, 0).above(1.7), studentT(12).above(1.7), 1e-13); near(noncentralF(3, 20, 0).above(2), fDistribution(3, 20).above(2), 1e-14);
    // F of one group more is t squared, away from nothing too; chi-square of one is a normal squared.
    const T = noncentralT(9, 1.3); near(noncentralF(1, 9, 1.69).above(4), T.above(2) + T.below(-2), 1e-12); near(noncentralChi2(1, 1.69).above(4), normal().above(0.7) + normal().above(3.3), 1e-13);
});

// --- groups ---
test('sleep: Welch, pairs and ranks', () => {
    const w = compare(sleep, 'extra ~ drug', { test: 'welch' }); near(w.p, 0.07939, 5e-6); near(w.low, -0.2054832, 1e-6); near(w.high, 3.3654832, 1e-6); check(!w.clear && /do not settle whether extra differs between two and one/.test(w.sentence), w.sentence);
    const p = compare(sleep, 'extra ~ drug', { pair: 'id', test: 'welch' }); near(p.p, 0.002833, 5e-7); near(p.estimate, 1.58, 1e-12); check(/For the same id, extra is 1\.\d+ higher on average with two than with one/.test(p.sentence), p.sentence);
    near(compare(sleep, 'extra ~ drug', { test: 'ranks' }).p, 0.06933, 5e-6);
    // The shift of t that the interval's ends stand for gives back the tails they were made from.
    near(p.effect.value, (1 - 3 / 35) * 1.284558, 1e-5); check(p.effect.low > 0 && p.effect.low < p.effect.value && p.effect.value < p.effect.high, JSON.stringify(p.effect));
});
test('plants: analysis of variance with Tukey, and Games-Howell', () => {
    const a = compare(plants, 'y ~ g', { test: 'anova' }); near(a.p, 0.01591, 5e-6); near(a.effect.value, 0.2641, 5e-5);
    const [x, y, z] = [pairOf(a, 'trt1', 'ctrl'), pairOf(a, 'trt2', 'ctrl'), pairOf(a, 'trt2', 'trt1')]; near(x.p, 0.3908711, 1e-6); near(y.p, 0.197996, 1e-6); near(z.p, 0.0120064, 1e-6); near(z.difference, 0.865, 1e-12); near(z.low, 0.1737839, 1e-5); near(z.high, 1.5562161, 1e-5);
    check(/clearly apart is trt1 from trt2/.test(a.sentence), a.sentence);
    const w = compare(plants, 'y ~ g'); eq(w.kind, 'means'); check(/Games/.test(w.method), w.method); near(levene([[1, 2, 3], [2, 3, 4]]).F, 0, 1e-12);
});
test('iris: the groups, their spread', () => {
    const a = compare(iris, 'y ~ g', { test: 'anova' }); near(a.statistic.F, 119.2645, 5e-4); near(pairOf(a, 'virginica', 'versicolor').low, 0.4082273, 1e-5); near(pairOf(a, 'versicolor', 'setosa').high, 1.1737727, 1e-5);
    const of = (k) => iris.y.filter((_, i) => iris.g[i] === k), L = levene([of('setosa'), of('versicolor'), of('virginica')]); near(L.F, 6.3527, 5e-5); near(L.p, 0.002259, 5e-7);
    eq(a.assumptions.find((q) => /alike/.test(q.what)).holds, false);
});
test('mtcars: two groups, three, and a refusal', () => {
    const t = compare(cars, 'mpg ~ am', { test: 'welch' }); near(t.p, 0.001374, 5e-7); near(t.low, 3.209684, 1e-6); near(t.high, 11.280194, 1e-6); eq(t.between, ['1', '0']); check(/^mpg is 7\.2 higher for 1 than for 0/.test(t.sentence), t.sentence);
    throws(() => compare(cars, 'mpg ~ cyl', { test: 'anova' }), /variances are .* apart/);
    const a = compare(cars, 'mpg ~ cyl', { test: 'anova', anyway: true }); near(pairOf(a, '6', '4').p, 0.0003424, 2e-7); near(pairOf(a, '8', '6').p, 0.0112287, 2e-7); near(pairOf(a, '6', '4').low, -10.769350, 1e-5);
    near(compare(cars, 'mpg ~ am', { test: 'ranks' }).p, 0.001871, 5e-7);
});
test('two groups are the same by every road', () => {
    const d = { y: [3, 5, 4, 8, 6, 9, 12, 7, 11], g: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'b'] }, a = compare(d, 'y ~ g', { test: 'student' }), m = regress(d, 'y ~ g'); near(m.p, a.p, 1e-12); near(m.estimate, a.estimate, 1e-12);
    // Few values that lean far go by ranks, and it says why.
    const r = compare({ y: [1, 2, 3, 2, 1, 2, 3, 90, 5, 6, 7, 6, 8, 7, 6, 5], g: rep(['a', 'b'], 8) }, 'y ~ g'); eq(r.kind, 'ranks'); check(/lean far/.test(r.method), r.method);
    eq(compare({ y: [1, 2, 3, 7, 8, 9], g: rep(['a', 'b'], 3) }, 'y ~ g', { test: 'ks' }).p.toFixed(6), '0.100000');
});

// --- counts ---
test('kinds: chi-square, Fisher, dealt anew, and a refusal', () => {
    throws(() => compare(cars, 'cyl ~ am', { test: 'chi2' }), /fewer than 5/); const c = compare(cars, 'cyl ~ am', { test: 'chi2', anyway: true }); near(c.statistic.chi2, 8.7407, 5e-5); near(c.p, 0.01265, 5e-6);
    const d = compare(cars, 'cyl ~ am'); near(d.p, 0.0095, 0.004); check(/dealt out anew/.test(d.method), d.method); check(/makes up/.test(d.sentence), d.sentence);
    const tea = { said: ['milk', 'milk', 'milk', 'tea', 'milk', 'tea', 'tea', 'tea'], first: rep(['milk', 'tea'], 4) }, f = compare(tea, 'said ~ first'); near(f.p, 0.4857, 5e-5); check(/do not settle/.test(f.sentence), f.sentence);
    const big = { came: [...rep([true], 60), ...rep([false], 40), ...rep([true], 30), ...rep([false], 70)], arm: rep(['new', 'old'], 100) }, b = compare(big, 'came ~ arm'); near(b.estimate, 0.3, 1e-12); near(b.odds.value, 3.5, 1e-12); check(/^came is true for 60% of new \(60 of 100\), against 30% of old/.test(b.sentence), b.sentence);
});

// --- models ---
test('mtcars: least squares and what it takes for granted', () => {
    const m = regress(cars, 'mpg ~ wt + hp', { errors: 'usual' }), c = m.coefficients; near(c[0].estimate, 37.22727, 5e-6); near(c[1].estimate, -3.87783, 5e-6); near(c[2].estimate, -0.03177, 5e-6); near(m.r2, 0.8268, 5e-5);
    near(m.tests.spread.chi2, 0.88072, 5e-5); near(m.tests.spread.p, 0.6438, 5e-5); near(m.vif[0].vif, 1.766625, 1e-6);
    check(/^With the other columns held the same, mpg is 3\.9 lower for each 1 more of wt/.test(m.sentence), m.sentence);
    throws(() => regress(cars, 'mpg ~ wt + (2 * wt)'), /made from the other columns/); throws(() => regress(cars, 'cyl ~ wt'), /text/); throws(() => regress(cars, '(mpg * 2) ~ mpg'), /made from these columns/);
});
test('a bent relation and an uneven spread are told of', () => {
    const x = Array.from({ length: 80 }, (_, i) => i / 8), b = regress({ x, y: x.map((v, i) => v * v + Math.sin(i * 7)) }, 'y ~ x'); eq(b.assumptions.find((q) => /straight/.test(q.what)).holds, false);
    const u = regress({ x, y: x.map((v, i) => 3 * v + v * Math.sin(i * 7) * 2) }, 'y ~ x'); eq(u.assumptions.find((q) => /evenly/.test(q.what)).holds, false); check(/HC3/.test(u.method), u.method); near(u.coefficients[1].se, linear({ x, y: x.map((v, i) => 3 * v + v * Math.sin(i * 7) * 2) }, 'y ~ x', { errors: 'HC3' }).coefficients[1].se, 1e-12);
});
test('mtcars: the odds; a clean split is refused', () => {
    const m = regress(cars, 'am ~ wt'); eq(m.kind, 'logistic'); near(m.coefficients[1].estimate, -4.024, 5e-4); near(m.statistic.chi2, 43.23 - 19.176, 6e-3); check(/^The chance of am is \d+% at wt 2\.\d+ and \d+% at 3\.\d+/.test(m.sentence), m.sentence);
    throws(() => regress({ y: [0, 0, 0, 0, 1, 1, 1, 1], x: [1, 2, 3, 4, 5, 6, 7, 8] }, 'y ~ x'), /no bound/);
});
test('sleepstudy: a level for each person', () => {
    const m = mixed(study, 'reaction ~ day + (1 | id)'), [a, b] = m.coefficients; near(a.estimate, 251.4051, 5e-5); near(a.se, 9.7467, 1e-3); near(b.estimate, 10.4673, 5e-5); near(b.se, 0.8042, 5e-5); near(m.between, 37.12, 6e-3); near(m.within, 30.99, 6e-3); near(m.reml, 1786.5, 0.05); near(b.df, 161, 0.5); near(a.df, 22.8, 0.2);
    check(/^For the same id, reaction is 10\.\d higher for each 1 more of day/.test(m.sentence), m.sentence); check(m.icc.low < m.icc.value && m.icc.value < m.icc.high, JSON.stringify(m.icc)); eq(m.count, 18);
    // Of pairs it is the paired t test.
    const p = mixed(sleep, 'extra ~ drug + (1 | id)').coefficients[1]; near(p.t, 4.0621, 5e-5); near(p.df, 9, 0.01); near(p.p, 0.002833, 1e-6);
    throws(() => mixed(study, 'reaction ~ day + (day | id)'), /no slope/); throws(() => mixed(study, 'reaction ~ day'), /names its subjects/); throws(() => mixed({ y: [1, 2, 3, 4], id: ['a', 'b', 'c', 'd'] }, 'y ~ (1 | id)'), /one row only/);
});
test('subjects that differ no more than chance', () => { const y = [], id = []; for (let g = 0; g < 8; g++) for (const v of [-1, 0, 1, 0.5, -0.5]) { y.push(v); id.push('s' + g); } const m = mixed({ y, id }, 'y ~ (1 | id)'); eq([m.between, m.own.p, m.icc.low], [0, 1, 0]); check(m.icc.high > 0 && m.icc.high < 0.3, String(m.icc.high)); });

// --- power, drawing again ---
test("power: R's examples", () => {
    near(power('means', { n: 20, effect: 1 }).power, 0.8689528, 2e-6); near(power('means', { effect: 1, power: 0.9 }).n, 22.0211, 2e-4); eq(power('means', { difference: 1, sd: 1, power: 0.9 }).needed, 23);
    near(power('groups', { groups: 4, n: 5, effect: 0.5 }).power, 0.3535594, 1e-6); near(power('groups', { groups: 4, effect: 0.5, power: 0.8 }).n, 11.92626, 1e-4);
    near(power('shares', { n: 50, from: 0.5, to: 0.75 }).power, 0.7401659, 1e-6); near(power('shares', { from: 0.5, to: 0.75, power: 0.9 }).n, 76.7, 0.06); eq(power('correlation', { r: 0.3, power: 0.8 }).needed, 85);
    near(power('means', { n: 20, power: 0.8689528 }).value, 1, 1e-5); check(/^23 in each of two groups are needed to see .* with a chance of 90%/.test(power('means', { effect: 1, power: 0.9 }).sentence), 'in words'); throws(() => power('means', { n: 20 }), /give two of/);
});
test('any statistic, by drawing again', () => {
    const one = resample(cars, 'mpg', median); eq(one.estimate, 19.2); check(one.low < 19.2 && one.high > 19.2 && /^The median of mpg is 19/.test(one.sentence), one.sentence);
    const two = resample(cars, 'mpg ~ am'), t = tTest(cars.mpg.filter((_, i) => cars.am[i]), cars.mpg.filter((_, i) => !cars.am[i])); near(two.estimate, t.difference, 1e-12); near(two.low, t.low, 0.8); check(two.p < 0.01, String(two.p));
});

// --- what goes with what ---
test('what goes with mpg', () => {
    const t = { ...cars, id: Array.from({ length: 32 }, (_, i) => i + 1), same: new Array(32).fill(1), name: Array.from({ length: 32 }, (_, i) => 'car ' + i) }, r = related(t, { target: 'mpg' }), wt = r.pairs.find((q) => q.b === 'wt'); near(wt.strength, Math.abs(spearman(cars.mpg, cars.wt)), 1e-12); check(/^mpg falls as wt rises/.test(wt.text), wt.text);
    eq(r.left.map((q) => q.name), ['id', 'same', 'name']); eq(r.pairs.length, 4); check(/^With mpg goes most of all/.test(r.sentence), r.sentence); check(/highest for cyl 4/.test(r.pairs.find((q) => q.b === 'cyl').text), 'which group');
    const x = Array.from({ length: 200 }, (_, i) => i / 100 - 1), u = related({ x, y: x.map((v) => v * v), z: x.map((_, i) => Math.sin(i * 77)) }); eq([u.pairs[0].a, u.pairs[0].b, u.pairs[0].how], ['x', 'y', 'turns']);
});

// --- answers ---
test('refusals say why', () => {
    throws(() => compare({ y: [1, 1, 2, 2], g: ['a', 'a', 'b', 'b'] }, 'y ~ g'), /same all through/); throws(() => compare({ y: [1, 2, 3], g: ['a', 'a', 'a'] }, 'y ~ g'), /1 group/); throws(() => compare(cars, 'mpg'), /value ~ group/); throws(() => compare({ y: [1, 2, 3, 4, 5, 6], g: rep(['a', 'b'], 3), k: [1, 1, 2, 1, 2, 3] }, 'y ~ g', { pair: 'k' }), /twice/);
});
test('each has a figure, drawn without a fault, and a text', () => {
    const all = { means: compare(plants, 'y ~ g'), ranks: compare(cars, 'mpg ~ am', { test: 'ranks' }), pairs: compare(sleep, 'extra ~ drug', { pair: 'id' }), shapes: compare(cars, 'mpg ~ am', { test: 'ks' }), counts: compare(cars, 'cyl ~ am'), line: regress(cars, 'mpg ~ wt'), many: regress(cars, 'mpg ~ wt + hp + cyl'), odds: regress(cars, 'am ~ wt'), mixed: mixed(study, 'reaction ~ day + (1 | id)'), again: resample(cars, 'mpg'), power: power('means', { effect: 0.5, power: 0.8 }), related: related(cars, { target: 'mpg' }), every: related(cars) };
    for (const [k, a] of Object.entries(all)) {
        const f = a.figure(), bad = f.check().filter((q) => q.severity === 'error'); check(!bad.length, `${k}: ${bad.map((q) => q.what).join('; ')}`); check(f.png().length > 1000, k); check(a.text.startsWith(a.sentence) && !/NaN|undefined|null|none/.test(a.sentence), `${k}: ${a.sentence}`);
        if (['line', 'many', 'odds', 'mixed'].includes(k)) check(a.diagnostics().png().length > 1000, `${k}, its errors`);
        console.log(`  ${k}: ${a.sentence}`);
    }
    eq(frame(plants).table().rowCount, 30);
});
done('lib/stats');
