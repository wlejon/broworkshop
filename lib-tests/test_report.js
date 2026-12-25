// lib/report: findings against numbers known beforehand, claims that hold and
// claims that must be refused, and the report as a document and as files.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_report.js
import { check, done, eq, near, test, throws } from "/lib/kit/test.js";
import { Random, tTest } from "/lib/frame/index.js";
import { checkClaim, compare, relate, report, share, spread, trend } from "/lib/report/index.js";
import { numbersIn } from "/lib/report/claims.js";
import { decimals, low, num, withUnit } from "/lib/report/words.js";

const DAY = 86400000;
/** `n` values of exactly this mean and standard deviation. */
function exact(n, mean, sd, seed) {
    const r = new Random(seed), v = Array.from({ length: n }, () => r.normal()), m = v.reduce((a, b) => a + b, 0) / n, s = Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / (n - 1));
    return v.map((x) => mean + ((x - m) / s) * sd);
}
const groups = (spec) => Object.entries(spec).flatMap(([g, v]) => v.map((x) => ({ g, x })));
const two = groups({ Ash: exact(60, 20, 4, 1), Birch: exact(60, 30, 4, 2) }), alike = groups({ Ash: exact(40, 20, 6, 3), Birch: exact(40, 20.5, 6, 4) });
const four = groups({ Ash: exact(50, 20, 4, 1), Birch: exact(50, 30, 4, 2), Cedar: exact(50, 30.3, 4, 3), Elm: exact(50, 12, 4, 4) });
const columns = { x: { label: 'Height', unit: 'm' }, g: { label: 'Tree' } };
const one = (rows, question, more = {}) => report(rows, { columns, questions: [question], about: 'Made up.', ...more });
const faults = (r, claim) => checkClaim(claim, r.findings, r.context.chance).faults.map((f) => f.fault);

// --- words ---
test('numbers are written as they deserve', () => {
    eq(num(-1234.56, 1), '\u22121,234.6'); eq(num(-0.04, 1), '0.0'); eq(decimals(3.2), 1); eq(decimals(32), 0); eq(decimals(0.032), 3);
    eq(withUnit('5', '$'), '$5'); eq(withUnit('5', 'min'), '5 min'); eq(low('Waiting time'), 'waiting time'); eq(low('CO2 level'), 'CO2 level');
});
test('numbers are read from a sentence, dates and names left out', () => {
    eq(numbersIn('In 12 of 1,204 cases, 3.5% more, by 4 percentage points, since 3 May 2021, for B12').map((q) => [q.v, q.kind]), [[12, 'plain'], [1204, 'plain'], [3.5, 'percent'], [4, 'points']]);
    eq(numbersIn('p < 0.001 (95% interval 2 to 3)').map((q) => q.v), [2, 3]);
});

// --- findings ---
test('two means: the difference, its interval and its words', () => {
    const f = one(two, compare('x', 'g')).findings[0], t = tTest(two.filter((r) => r.g === 'Birch').map((r) => r.x), two.filter((r) => r.g === 'Ash').map((r) => r.x));
    near(f.estimate, 10, 1e-9); near(f.low, t.low, 1e-9); near(f.high, t.high, 1e-9); check(f.clear, 'it is clear');
    check(/10\.0 m higher for Birch than for Ash/.test(f.headline), f.headline); check(/95% interval 8\.\d to 11\.\d m/.test(f.sentence), f.sentence);
    eq(f.table.rows.map((r) => r[0]), ['Ash', 'Birch']);
});
test('what the data do not settle is said to be unsettled', () => {
    const f = one(alike, compare('x', 'g')).findings[0];
    eq(f.clear, false); check(/^No clear difference in height between Birch and Ash/.test(f.headline), f.headline); check(/do not settle it/.test(f.sentence), f.sentence);
});
test('several groups: pairs adjusted together, only some of them apart', () => {
    const f = one(four, compare('x', 'g')).findings[0];
    eq(f.pairs.length, 6); check(f.between('Birch', 'Ash').clear && !f.between('Birch', 'Cedar').clear, 'Birch is above Ash and not clearly under Cedar');
    check(/5 of the 6 pairs are clearly apart/.test(f.sentence), f.sentence); near(f.between('Ash', 'Elm').value, 8, 1e-9);
});
test('medians lean on no shape', () => {
    const f = one(two, compare('x', 'g', { of: 'median' })).findings[0];
    check(f.clear && f.low > 5 && f.high < 15 && Math.abs(f.estimate - 10) < 3, [f.low, f.estimate, f.high].join());
});
test('rows of one subject count once', () => {
    const rows = two.flatMap((r, i) => [1, 2, 3].map(() => ({ ...r, who: 'w' + i }))), f = one(rows, compare('x', 'g'), { subject: 'who' }).findings[0], plain = one(two, compare('x', 'g')).findings[0];
    eq(f.n, 120); near(f.low, plain.low, 1e-9);
});
test('shares, their difference in points', () => {
    const rows = ['yes', 'no'].flatMap((arm) => Array.from({ length: 200 }, (_, i) => ({ arm, came: i < (arm === 'yes' ? 160 : 120) }))), r = report(rows, { columns: { came: { label: 'Came' } }, questions: [share('came', { by: 'arm', said: 'came' })], design: { randomised: 'arm' } }), f = r.findings[0];
    near(f.estimate, 0.2, 1e-12); check(f.low > 0.1 && f.high < 0.3 && f.clear, `${f.low} ${f.high}`); check(/20 percentage points higher for yes than for no/.test(f.headline), f.headline);
    eq(faults(r, { text: 'The message raised the share that came by 20 percentage points.', from: f.id, says: { more: 'yes', than: 'no' } }), []);
    eq(faults(r, { text: 'The share that came was 20% higher.', from: f.id, says: { more: 'yes', than: 'no' } }), ['points']);
    const single = report(rows, { questions: [share('came', { said: 'came' })] }).findings[0];
    near(single.estimate, 0.7, 1e-12); eq(single.clear, null); check(/^280 of 400 rows came: 70%/.test(single.sentence), single.sentence);
});
test('a trend is found through the season, and a level series has none', () => {
    const r = new Random(5), rows = Array.from({ length: 1096 }, (_, d) => { const s = 10 * Math.cos((d / 365.25) * 2 * Math.PI); return { day: new Date(Date.UTC(2021, 0, 1) + d * DAY), up: 50 + 0.02 * d + s + r.normal(), flat: 50 + s + r.normal() }; });
    const q = report(rows, { questions: [trend('up', 'day', { every: '1mo', season: 'month' }), trend('flat', 'day', { every: '1mo', season: 'month' })] }), [f, g] = q.findings;
    near(f.estimate, 0.02 * 365.25, 0.4, 'by the year'); check(f.clear && f.low < f.estimate && f.high > f.estimate, 'and clear'); check(/^Up rose by 7\.\d+ a year/.test(f.headline), f.headline);
    check(Math.abs(g.estimate) < 0.5, g.estimate);
    eq(faults(q, { text: 'Up fell from 2021 to 2023.', from: f.id }), ['contradicted']); eq(faults(q, { text: 'Up rose from 2021 to 2023.', from: f.id }), []);
});
test('rows are counted by the month, incomplete ones left out', () => {
    const rows = Array.from({ length: 200 }, (_, i) => ({ day: new Date(Date.UTC(2024, 0, 1) + i * DAY) })), f = report(rows, { questions: [trend(null, 'day', { every: '1mo', reduce: 'count', label: 'Orders' })] }).findings[0];
    eq(f.n, 6); eq(f.table.rows[0], ['First', 'Jan 2024', '31']); check(f.method.some((m) => /incomplete/.test(m)), f.method.join(' '));
});
test('a relation is told with and without what else goes with it', () => {
    const r = new Random(6), rows = Array.from({ length: 300 }, () => { const old = r.uniform() < 0.5, size = 50 + (old ? 40 : 0) + 10 * r.normal(); return { size, old, price: 100 - 2 * size + (old ? 200 : 0) + 5 * r.normal() }; });
    const f = report(rows, { questions: [relate('price', 'size', { given: ['old'], step: 10 })] }).findings[0];
    near(f.estimate, -20, 1); check(f.clear && f.high < 0, f.sentence); check(f.cautions.some((c) => c.fault === 'confounded'), 'it warns that the answer changed'); check(/Without old taken into account it would be/.test(f.sentence), f.sentence);
});
test('a spread gives the middle and its interval', () => {
    const f = report({ v: Float64Array.from({ length: 101 }, (_, i) => i) }, { questions: [spread('v')] }).findings[0];
    eq(f.estimate, 50); check(f.low >= 39 && f.low <= 41 && f.high >= 59 && f.high <= 61, `${f.low} ${f.high}`);
});
test('many questions make each harder to pass', () => {
    const rows = alike.map((r, i) => ({ ...r, y: r.x + (r.g === 'Birch' ? 2.4 : 0), z: i % 7, w: i % 5 })), alone = report(rows, { questions: [compare('y', 'g')] }).findings[0], among = report(rows, { questions: ['y', 'z', 'w', 'x'].map((k) => compare(k, 'g')) }).findings[0];
    check(alone.clear && !among.clear && among.alone, `${alone.p} ${among.adjusted}`); check(/By itself this would pass/.test(among.sentence), among.sentence);
});

// --- claims ---
test('claims the numbers carry are let stand', () => {
    const r = one(two, compare('x', 'g')), q = one(four, compare('x', 'g'));
    for (const c of ['Birch trees are taller than Ash trees.', 'Ash trees are shorter than Birch.', 'Height is 10 m greater for Birch than for Ash.', 'Birch is 50% higher than Ash.', 'Ash is 33% lower than Birch.', 'Birch is 1.5 times taller than Ash.', 'The mean height of Birch was 30 m.']) eq(faults(r, c), [], c);
    for (const c of ['Elm is the shortest tree.', 'Birch is taller than Ash.', 'No clear difference in height between Birch and Cedar.']) eq(faults(q, c), [], c);
    eq(faults(one(alike, compare('x', 'g')), 'There was no clear difference in height.'), []);
    eq(faults(one(alike, compare('x', 'g')), { text: 'The two differ by less than 6 m.', says: { same: true, within: 6 }, from: 'x-g' }), [], 'a margin the interval keeps to');
});
test('claims they do not carry are refused, each for its fault', () => {
    const r = one(two, compare('x', 'g')), q = one(four, compare('x', 'g')), u = one(alike, compare('x', 'g'));
    const cases = [[r, 'Ash is taller than Birch.', 'contradicted'], [u, 'Birch is taller than Ash.', 'unsettled'], [u, 'There is no difference in height.', 'no-difference'], [r, 'There is no difference in height.', 'contradicted'], [q, 'Cedar is the tallest tree.', 'unsettled'], [q, 'No clear difference in height between Birch and Ash.', 'contradicted'], [q, 'Cedar has the greatest height.', 'unsettled'],
        [r, 'Birch is taller than Ash because of the soil.', 'cause'], [r, 'This proves that Birch is taller than Ash.', 'certainty'], [r, 'Every Birch is taller than every Ash.', 'every'], [r, 'Birch is 14 m taller than Ash.', 'number'], [r, 'The mean height of Birch was 20 m.', 'number'], [r, 'Birch is not taller than Ash.', 'unread'], [r, 'The weather was fine.', 'unread'], [r, 'Birch is twice as tall, or higher, than Ash.', 'number']];
    for (const [rep, c, want] of cases) check(faults(rep, c).includes(want), `"${c}": ${faults(rep, c).join() || 'let stand'}, not ${want}`);
    throws(() => checkClaim({ text: 'Oak is taller.', from: 'x-g', says: { more: 'Oak', than: 'Ash' } }, r.findings), /no group "Oak"/);
});
test('to say that something is not shown is no claim of it', () => {
    eq(faults(one(two, compare('x', 'g')), { text: 'Birch is taller than Ash, which does not show that the soil causes it.', says: { more: 'Birch', than: 'Ash' } }), []);
});
test('what the report itself says would pass its own review', () => {
    const r = new Random(8), rows = Array.from({ length: 240 }, (_, i) => ({ day: new Date(Date.UTC(2020, i % 60, 1)), g: ['Ash', 'Birch', 'Cedar'][i % 3], x: 20 + (i % 3) * 5 + (i % 60) * 0.2 + r.normal(), s: 5 + i * 0.01 + r.normal(), yes: r.uniform() < 0.3 + 0.2 * (i % 3) }));
    const q = report(rows, { columns, questions: [compare('x', 'g'), compare('s', 'g'), share('yes', { by: 'g', said: 'bore fruit' }), trend('x', 'day'), relate('x', 's'), relate('x', 's', { given: ['g'], id: 'given' }), spread('x')] });
    for (const f of q.findings) {
        eq(faults(q, { text: f.sentence, from: f.id }).filter((k) => k !== 'unread'), [], f.sentence);
        if (f.clear !== null && !/no two groups/.test(f.headline)) eq(faults(q, { text: f.headline, from: f.id }), [], f.headline);
    }
});

// --- the report ---
test('a report is refused as a file while a claim is, and says why', () => {
    const r = one(two, compare('x', 'g'), { title: 'Trees', claims: ['Ash is taller than Birch.'] });
    check(!r.review().ok && /other way round/.test(r.review().text), r.review().text);
    throws(() => r.html(), /not written/);
    const html = r.html({ anyway: true });
    check(/<s>Ash is taller than Birch\.<\/s>/.test(html) && /Not carried by the numbers/.test(html), 'struck through, with why'); check(/src="data:image\/png/.test(html), 'its picture is in the file');
    r.setClaims(['Birch is taller than Ash.']);
    check(r.review().ok, r.review().text); check(!/<s>/.test(r.html()), 'nothing is struck through');
});
test('a title is held to the same', () => {
    check(!one(two, compare('x', 'g'), { title: 'Soil makes Birch taller than Ash' }).review().ok, 'a cause');
    check(one(two, compare('x', 'g'), { title: 'How tall are trees?' }).review().ok, 'a question claims nothing');
});
test('it is a lib/prose document, and all of it can be read', () => {
    const r = one(four, compare('x', 'g'), { title: 'Trees', intro: 'Two kinds and more.' }), d = r.document();
    eq(d.children.filter((n) => n.type === 'figure').length, 1); eq(d.children.filter((n) => n.type === 'table').length, 1);
    check(/Trees[\s\S]*Two kinds[\s\S]*clearly apart[\s\S]*Birch \| 50[\s\S]*Made up/.test(r.text), r.text); check(!/undefined|NaN/.test(r.text + JSON.stringify(r)), 'every number is one');
});
test('what cannot be answered says so', () => {
    throws(() => one(two, compare('y', 'g')), /y/); throws(() => one(two, compare('g', 'g')), /needs numbers/); throws(() => one(two.slice(0, 60), compare('x', 'g')), /one group/);
    throws(() => one(two, compare('x', 'g', { off: 1 })), /no option "off"/); throws(() => report(two, {}), /questions/); throws(() => one(two, share('g')), /which value/); throws(() => one(two, trend('x', 'g')), /no times/);
});

done('report');
