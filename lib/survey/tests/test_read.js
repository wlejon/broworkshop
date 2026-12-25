// The two examples read, and held against the rules their answers were made by.

import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { Answers, figureOf, judge, offers, rake, ranking, read, reliability, report, saveReport, survey, table, themes } from '/lib/survey/index.js';
import { LIBRARY, library } from '/lib/survey/examples/library.js';
import { BOX, box } from '/lib/survey/examples/box.js';
import { stem } from '/lib/survey/read/open.js';

const fs = require('fs'), os = require('os'), path = require('path');
const L = library(), B = box(), w = rake(L.answers, { age: { ...L.truth.ages, 'Prefer not to say': 0.03 } });

test('the examples ask well', () => {
    for (const text of [LIBRARY, BOX]) { const j = judge(text); check(j.ready, j.findings.filter((f) => f.severity === 'fault').map((f) => f.sentence).join(' ')); }
});

test('weights bring the truth back that uneven answering hid', () => {
    const plain = table(L.answers, 'hours'), even = table(L.answers, 'hours', { weights: w }), so = L.truth.contentOfAll;
    check(plain.upper.share > so + 0.04, `unweighted too high: ${plain.upper.share} against ${so}`);
    check(even.upper.low < so && even.upper.high > so && Math.abs(even.upper.share - so) < 0.05, `weighted: ${even.upper.share}`);
    check(even.asked === L.answers.count && plain.rows.length === 5, 'everybody was asked');
    near(plain.rows.reduce((s, r) => s + r.share, 0), 1, 1e-9);
});

test('a difference that is there is found, and one that is not is not claimed', () => {
    const r = read(L.answers, { weights: w, by: 'age' }), part = (id) => r.parts.find((p) => p.id === id);
    check(part('hours').test.sure && part('hours').groups.find((g) => g.name === '60 or older').mean.mean > part('hours').groups.find((g) => g.name === 'Under 30').mean.mean, 'hours');
    check(!part('friend').test.sure, `friend: ${JSON.stringify(part('friend').test)}`);
    check(r.may.some((t) => /drawn by chance/.test(t)) && r.may.some((t) => /groups differ/.test(t)) && r.mayNot.some((t) => /in a group is why/.test(t)), r.text);
    eq(part('uses').left, 0); check(part('uses').asked < L.answers.count, 'only visitors were asked what they did');
});

test('small groups stay unseen', () => {
    const s = survey('# T\nanonymous: 5\na. Yes?\n( ) Yes\n( ) No\nb. Where?\n( ) Here\n( ) There\n( ) Away'), a = new Answers(s), put = (n, b) => { for (let i = 0; i < n; i++) a.add({ a: i % 3 ? 'Yes' : 'No', b }); };
    put(3, 'Away');
    throws(() => table(a, 'a'), /fewer than 5/);
    put(30, 'Here'); put(12, 'There');
    const t = table(a, 'a', { by: 'b' });
    eq(t.groups.map((g) => [g.name, g.hidden, g.n]), [['Here', false, 30], ['There', true, null], ['Away', true, null]]);
    check(!JSON.stringify(t.groups[2]).includes('share') && t.cautions.some((c) => /not shown/.test(c)), 'nothing of them is in the answer');
});

test('the row that does not fit is found', () => {
    const r = reliability(L.answers, 'staff');
    eq(r.items.filter((t) => !t.fits).map((t) => t.text), [L.truth.odd]);
    check(r.alpha > 0.7 && r.low < r.alpha && r.alpha < r.high && r.items.find((t) => !t.fits).without > r.alpha, JSON.stringify([r.low, r.alpha, r.high]));
    check(/Without/.test(r.remedy), r.remedy);
});

test('own words are grouped, with examples', () => {
    const t = themes(L.answers, 'wish', { themes: { Hours: ['open', 'evening', 'sunday'], Quiet: ['noise', 'noisy', 'quiet'], Books: ['book', 'novel'] } }), of = (name) => t.groups.find((g) => g.name === name);
    near(of('Hours').share, L.truth.wishes.hours, 0.1); near(of('Quiet').share, L.truth.wishes.noise, 0.1); near(of('Books').share, L.truth.wishes.books, 0.1);
    check(of('Quiet').examples.length === 3 && of('Quiet').examples.every((x) => /quiet|nois/i.test(x)), of('Quiet').examples.join(' | '));
    const free = themes(L.answers, 'wish');
    check(free.groups.some((g) => g.words.some((x) => /sunday|evening|open/i.test(x)) && g.n > 20) && free.groups.some((g) => g.words.some((x) => /quiet|room/i.test(x))), free.sentence);
    eq(['closing', 'closed', 'closes', 'books', 'libraries', 'stopped', 'class'].map(stem), ['clos', 'clos', 'clos', 'book', 'library', 'stop', 'class']);
});

test('what matters most: the worths come back', () => {
    const r = ranking(B.answers, 'matters'), e = B.truth.matters.map(Math.exp), all = e.reduce((a, b) => a + b, 0), names = B.survey.questions[0].items.map((t) => t.text);
    eq(r.items[0].item, names[0]); eq(r.items[7].item, names[7]);
    let within = 0;
    for (const t of r.items) { const i = names.indexOf(t.item); near(t.worth, B.truth.matters[i], 0.2, t.item); if (t.low <= e[i] / all && e[i] / all <= t.high) within++; }
    check(within >= 6, `${within} of 8 ranges hold the truth`);
    near(r.items.reduce((s, t) => s + t.share, 0), 1, 1e-9);
});

test('pairs: the order, and the pull of the first place', () => {
    const r = ranking(B.answers, 'name');
    for (const t of r.items) near(t.worth, B.truth.name[B.survey.questions[2].items.findIndex((x) => x.text === t.item)], 0.2, t.item);
    near(r.side.share, 1 / (1 + Math.exp(-B.truth.first)), 0.03); check(r.circles.p > 0.001, `no circles: ${r.circles.p}`);
    check(r.cautions.some((c) => /first shown/.test(c)), 'said so');
});

test('offers: worths, their price, and which would be taken', () => {
    const r = offers(B.answers, 'offer', { money: 'Price' }), at = (a, l) => r.attributes.find((x) => x.name === a).levels.find((x) => x.level === l), so = B.truth.pounds;
    near(at('Size', 'Medium').inMoney.value, so.Medium, 1); near(at('Size', 'Large').inMoney.value, so.Large, 1); near(at('Delivery', 'Pick up nearby').inMoney.value, so['Pick up nearby'], 1);
    near(at('Price', '£10').worth - at('Price', '£22').worth, 1.8, 0.25);
    eq([...r.attributes].sort((a, b) => b.importance - a.importance)[0].name, 'Price'); check(r.attributes.every((a) => a.p < 0.001));
    const a = { Price: '£14', Size: 'Medium', Delivery: 'To the door' }, b = { Price: '£10', Size: 'Small', Delivery: 'Pick up nearby' }, would = r.would([a, b]), u = [-0.15 * 14 + 0.6, -0.15 * 10 - 0.6, -2.6].map(Math.exp), sum = u[0] + u[1] + u[2];
    would.forEach((x, i) => near(x.share, u[i] / sum, 0.05, x.name));
    throws(() => r.would([{ Price: '£11' }]), /"Price" of an offer/);
});

test('what may be said depends on who was asked', () => {
    const r = read(B.answers, { money: 'Price' });
    check(!r.may.some((t) => /how many of/.test(t)) && r.mayNot.some((t) => /those who care most/.test(t)) && r.mayNot.some((t) => /forecast of sales/.test(t)), r.text);
    check(r.parts.every((p) => p.sentence && !p.refused), JSON.stringify(r.parts.map((p) => p.refused)));
});

test('figures and the report', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'survey-')), all = read(L.answers, { weights: w, by: 'age' }), other = read(B.answers, { money: 'Price' });
    try {
        for (const p of [...all.parts, ...other.parts]) { const f = figureOf(p); check(f && f.svg().includes('<svg'), p.id); check(!f.check().some((x) => x.severity === 'error'), `${p.id}: ${f.check().text}`); }
        const html = report(all, { figures: false });
        check(/What may not/.test(html) && /Hill Street|library/.test(html) && !/undefined|NaN/.test(html), (/.{40}(undefined|NaN).{40}/.exec(html) || [''])[0]);
        for (const name of ['r.pdf', 'r.xlsx', 'r.txt', 'r.json']) check(fs.statSync(saveReport(path.join(dir, name), name === 'r.pdf' ? other : all)).size > 500, name);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

done('lib/survey read');
