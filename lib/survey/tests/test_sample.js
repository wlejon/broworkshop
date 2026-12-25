// How many are needed, who is drawn, weights, and those who did not answer.

import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { Random } from '/lib/frame/random.js';
import { draw, effective, forChoices, forDifference, howMany, marginOf, nonresponse, rake, survey } from '/lib/survey/index.js';

test('how many', () => {
    eq(howMany({ margin: 0.05, rate: 1 }).answers, 385, 'the well-known number');
    eq(howMany({ margin: 0.03, rate: 1 }).answers, 1068);
    eq(howMany({ margin: 0.05, rate: 1, population: 1000 }).answers, 278);
    const few = howMany({ margin: 0.05, rate: 0.3, population: 300 });
    eq([few.enough, few.invite], [false, 300]); check(/ask all 300/.test(few.sentence), few.sentence);
    eq(howMany({ rate: 0.5, groups: 3 }).invite, 2310);
    near(marginOf(385).margin, 0.05, 1e-4); near(marginOf(100, { population: 100 }).margin, 0, 1e-12); near(marginOf(400, { design: 4 }).margin, marginOf(100).margin, 1e-12);
    eq(forDifference(0.5, 0.6).each, 385);
    throws(() => howMany({ margin: 5 }), /0.05/);
    check(forChoices(survey('# T\na. Which?\ncards: 2 at a time, 8 times\n- P: 1 | 2 | 3 | 4\n- Q: x | y').questions[0]).people === 125);
});

test('the margin holds: of many samples, about 95 in 100 come so near', () => {
    const dice = new Random(4), n = 250, { margin } = marginOf(n, { share: 0.3 });
    let near2 = 0;
    for (let i = 0; i < 2000; i++) { let k = 0; for (let j = 0; j < n; j++) if (dice.uniform() < 0.3) k++; if (Math.abs(k / n - 0.3) <= margin) near2++; }
    near(near2 / 2000, 0.95, 0.02);
});

test('a drawing is by chance, and by groups when told', () => {
    const people = Array.from({ length: 100 }, (_, i) => ({ i, kind: i < 70 ? 'a' : i < 95 ? 'b' : 'c' })), some = draw(people, 20, { by: (p) => p.kind }), n = (k) => some.filter((p) => p.kind === k).length;
    eq([n('a'), n('b'), n('c'), new Set(some.map((p) => p.i)).size], [14, 5, 1, 20]);
    eq(draw(50, 10, { seed: 3 }), draw(50, 10, { seed: 3 })); check(draw(50, 10, { seed: 3 }).join() !== draw(50, 10, { seed: 4 }).join());
    throws(() => draw(5, 6), /6 of 5/);
});

test('raking brings every grouping to its shares, and the truth back', () => {
    // The young answer three times as often, and like it more.
    const dice = new Random(9), rows = [];
    while (rows.length < 3000) {
        const young = dice.uniform() < 0.4, woman = dice.uniform() < 0.5, likes = dice.uniform() < (young ? 0.8 : 0.4);
        if (dice.uniform() < (young ? 0.9 : 0.3) * (woman ? 1 : 0.7)) rows.push({ answers: { age: young ? 'young' : 'old', sex: woman ? 'f' : 'm', likes } });
    }
    const share = (w) => rows.reduce((s, r, i) => s + (r.answers.likes ? w[i] : 0), 0) / w.reduce((a, b) => a + b, 0), r = rake(rows, { age: { young: 40, old: 60 }, sex: { f: 0.5, m: 0.5 } });
    near(share(rows.map(() => 1)), 0.67, 0.04, 'before'); near(share(r.weights), 0.56, 0.03, 'after');
    check(r.settled && r.off < 1e-5 && r.design > 1.1 && r.effective < 3000, JSON.stringify([r.off, r.design, r.rounds]));
    near(r.weights.reduce((a, b) => a + b, 0) / 3000, 1, 1e-9); near(effective([1, 1, 1, 1]), 4, 1e-12);
    throws(() => rake(rows, { age: { young: 0.4, old: 0.5, oldest: 0.1 } }), /nobody of "age" oldest/);
    throws(() => rake(rows, { age: { young: 1 } }), /no share is given/);
});

test('weights are kept within bounds, and that is said', () => {
    const rows = Array.from({ length: 200 }, (_, i) => ({ answers: i ? { g: i < 6 ? 'few' : 'many' } : {} })), r = rake(rows, { g: { few: 0.5, many: 0.5 } }, { most: 4 });
    check(!r.settled && r.off > 0.2 && r.cautions.some((c) => /still miss/.test(c)) && r.cautions.some((c) => /Only 5 people/.test(c)), r.cautions.join(' '));
});

test('those who did not answer', () => {
    const r = nonresponse({ day: 200, night: 100 }, { day: 120, night: 20 }, { share: 0.6 });
    near(r.rate, 140 / 300, 1e-12); check(r.uneven && /20% of night, but 60% of day/.test(r.sentence), r.sentence);
    near(r.low, 0.28, 1e-9); near(r.high, 0.28 + 160 / 300, 1e-9);
    check(!nonresponse({ a: 100, b: 100 }, { a: 50, b: 52 }).uneven);
    check(nonresponse(1000, 100).cautions.some((c) => /Under a fifth/.test(c)));
});

done('lib/survey sample');
