// Questionnaires: written as text and as code, their branches, their words, their length.

import { check, done, eq, near, test } from '/lib/kit/test.js';
import { Random } from '/lib/frame/random.js';
import { NONE, OTHER } from '/lib/survey/common.js';
import { judge, lengthOf, makeSurvey, pathOf, settleAnswers, survey, writeSurvey } from '/lib/survey/index.js';
import { meets, readCondition } from '/lib/survey/ask/condition.js';
import { joined, rangeOf } from '/lib/survey/ask/wording.js';
import { madeUp } from '/lib/survey/ask/length.js';

const TEXT = `# The library and you
about: Hill Street library asks its members what to do with its rooms and hours.
asker: Hill Street library
anonymous: 5

## Your visits
visits. How many times did you come to the library in the last 4 weeks?
must
( ) Not at all
( ) Once or twice
( ) 3 to 5 times
( ) 6 times or more

uses. What did you do there?
if: visits is not "Not at all"
[ ] Borrow books
[ ] Work or study
[ ] other: Something else
[ ] alone: None of these

rating. How satisfied or dissatisfied are you with the opening hours?
scale: satisfied
none: Don't know

why. What is wrong with them?
if: rating at most 2 or (uses has "Work or study" and rating is "Neither satisfied nor dissatisfied")
text: 2

staff. How far do you agree or disagree?
scale: agree 5
- The staff know their books.
- reversed: The rooms are too loud.
- The shelves are easy to find.
- I would send a friend here.

## You
age. How old are you?
background
number: 16 to 100 years

order. Put these in order.
rank: 2
- Longer hours
- More desks
- New books

offer. Which would you take?
cards: 2 at a time, 6 times
- Price: 5 | 10 | 15
- Hours: Mornings | Evenings
neither: Neither
`;

test('a text becomes a questionnaire, and the same text again', () => {
    const s = survey(TEXT);
    eq(s.questions.map((q) => `${q.id} ${q.kind}`), ['visits choice', 'uses many', 'rating scale', 'why text', 'staff grid', 'age number', 'order rank', 'offer cards']);
    eq([s.title, s.asker, s.anonymous.least, s.sections.length], ['The library and you', 'Hill Street library', 5, 2]);
    const uses = s.questions[1], rating = s.questions[2], age = s.questions[5];
    eq([uses.other, uses.alone, uses.options.length], ['Something else', ['None of these'], 3]);
    eq([rating.scale.labels.length, rating.scale.none, s.questions[4].items[1].reversed], [5, "Don't know", true]);
    eq([age.from, age.to, age.unit, age.whole], [16, 100, 'years', true]);
    eq(survey(writeSurvey(s)), s, 'written and read again');
});

test('code makes the same questionnaire as text', () => {
    const a = survey({ title: 'T', questions: [{ id: 'a', text: 'Which?', options: ['x', 'y'] }, { id: 'b', text: 'Why?', if: 'a is "x"', kind: 'text', lines: 3 }] });
    const b = survey('# T\na. Which?\n( ) x\n( ) y\nb. Why?\nif: a is "x"\ntext: 3');
    eq(a, b);
});

test('faults of a questionnaire come together, each in a sentence', () => {
    let e = null;
    try { makeSurvey({ title: 'T', questions: [{ id: 'a', text: 'Which?', options: ['x'] }, { id: 'a', text: '', scale: 'nonsense' }, { id: 'c', text: 'C', kind: 'text', if: 'z is 3' }, { id: 'd', text: 'D', kind: 'text', if: 'a is' }] }); } catch (x) { e = x; }
    check(e && e.faults.length >= 5, `five faults or more: ${JSON.stringify(e?.faults)}`);
    check(e.faults.some((f) => /"z", and no question of that name/.test(f)), 'the missing question is named');
    let t = null;
    try { survey('# T\n( ) lost\na. Q?\nnumbr: 3'); } catch (x) { t = x; }
    check(/line 2/.test(t.message) && /line 4/.test(t.message), t.message);
});

test('conditions are read and met', () => {
    const met = (text, a) => meets(readCondition(text), a);
    check(met('a is "x" or b over 3', { b: 4 }) && !met('a is "x" and b over 3', { b: 4 }));
    check(met('a is "x", "y" or "z"', { a: 'z' }) && met('a is "x" or b is "y"', { b: 'y' }));
    check(!met('a is not "x"', {}) && met('a is not "x"', { a: 'y' }) && met('a not answered', {}), 'what was not asked meets nothing');
    check(met('not (a at least 3)', { a: 2 }) && met('a has "p"', { a: ['q', 'p'] }) && met('a has not "p"', { a: ['q'] }));
    eq(meets({ op: 'is', q: 'a', values: [OTHER] }, { a: { other: 'mine' } }), true);
});

test('the way through follows the answers, and answers off the way do not count', () => {
    const s = survey(TEXT), ids = (a) => pathOf(s, a).asked.map((q) => q.id);
    check(!ids({ visits: 'Not at all' }).includes('uses') && ids({ visits: '3 to 5 times' }).includes('uses'));
    check(ids({ rating: 1 }).includes('why') && !ids({ rating: 3 }).includes('why') && !ids({ rating: NONE }).includes('why'));
    check(ids({ visits: '3 to 5 times', uses: ['Work or study'], rating: 3 }).includes('why'));
    check(!ids({ visits: 'Not at all', uses: ['Work or study'], rating: 3 }).includes('why'), 'an answer given before going back counts no more');
    const r = settleAnswers(s, { visits: 'Not at all', uses: ['Borrow books'], rating: 9, age: 12, staff: { 0: 5 } });
    eq(Object.keys(r.answers), ['visits', 'staff']);
    eq(r.faults.map((f) => f.id), ['rating', 'age']);
    check(/between 16 and 100/.test(r.faults[1].sentence));
    eq(settleAnswers(s, {}).faults.map((f) => f.id), ['visits'], 'only what must be answered');
    const stop = survey('# T\nof. Are you 18 or older?\nmust\n( ) Yes\n( ) No\nstop if: of is "No"\nb. Why?\ntext');
    eq([pathOf(stop, { of: 'No' }).stopped, pathOf(stop, { of: 'Yes' }).asked.length], ['of', 2]);
});

test('designs show everything equally often', () => {
    const s = survey('# T\na. Which matters most and least?\nbest: 4 at a time, 6 times\n- a\n- b\n- c\n- d\n- e\n- f\n- g\n- h\nb. Which?\npairs: 8\n- a\n- b\n- c\n- d\n- e\nc. Which?\ncards: 3 at a time, 8 times\n- P: 1 | 2 | 3\n- Q: x | y');
    const spread = (list) => Math.max(...list) - Math.min(...list), [best, pairs, cards] = s.questions.map((q) => q.design);
    const seen = new Array(8).fill(0), first = new Array(5).fill(0), level = [0, 0, 0], beside = new Map();
    for (const v of best) for (const set of v) { eq(new Set(set).size, 4); set.forEach((i) => { seen[i]++; for (const j of set) if (j > i) beside.set(`${i} ${j}`, (beside.get(`${i} ${j}`) || 0) + 1); }); }
    check(spread(seen) <= 1, `items: ${seen}`); check(beside.size === 28 && spread([...beside.values()]) <= 6, `every two together: ${[...beside.values()]}`);
    for (const v of pairs) { eq(new Set(v.map((p) => [...p].sort().join())).size, 8, 'no pair twice'); for (const [l] of v) first[l]++; }
    check(spread(first) <= 3, `on the left: ${first}`);
    for (const v of cards) for (const set of v) { check(new Set(set.map((c) => c.join())).size === 3, 'no offer twice in a set'); for (const c of set) level[c[0]]++; }
    check(spread(level) <= 2, `prices: ${level}`);
});

const found = (text, kind) => judge(`# T\nabout: For a trial.\n${text}`).findings.filter((f) => f.kind === kind);

test('the wording is judged', () => {
    check(found("a. Don't you agree that the park is nice?\n( ) Yes\n( ) No", 'leading').length, 'leading');
    check(found('a. How satisfied or dissatisfied are you with the price and the quality?\nscale: satisfied', 'double')[0]?.words.includes('quality'), 'double');
    check(!found('a. How satisfied or dissatisfied are you with the price?\nscale: satisfied', 'double').length, 'opposites are one thing');
    check(found('a. How often do you cook?\n( ) Often\n( ) Sometimes\n( ) Never', 'vague').length === 2, 'no time, and vague answers');
    check(!found('a. How many times did you cook in the last 7 days?\nnumber: 0 to 50', 'vague').length);
    const ages = found('a. How old are you?\n( ) 18 to 24\n( ) 24 to 40\n( ) 45 to 60', 'choices').map((f) => f.sentence).join(' ');
    check(/both take 24/.test(ages) && /Between "24 to 40" and "45 to 60"/.test(ages) && /above 60/.test(ages), ages);
    check(!found('a. How old are you?\n( ) Under 25\n( ) 25 to 40\n( ) 41 or older', 'choices').length);
    check(found('a. How good is the food?\nscale: Poor | Good | Very good | Excellent', 'scale').some((f) => f.severity === 'fault'), 'unbalanced');
    check(!found('a. How good or poor is the food?\nscale: good', 'scale').length, 'balanced');
    check(found('a. How far do you agree or disagree?\nscale: agree\n- The shop should not refuse cash.', 'negative').length, 'a no to a no');
    check(found('a. Why do you drive to work?\ntext', 'presumes').length);
    check(judge('# T\nanonymous: 5\na. What is your e-mail address?\ntext: 1').findings.some((f) => f.kind === 'anonymity' && f.severity === 'fault'));
    eq(joined('Are the staff friendly and quick?'), ['the staff friendly', 'quick']);
    eq([rangeOf('under 18'), rangeOf('65 or older'), rangeOf('2–4'), rangeOf('Blue')], [[-Infinity, 18, 'open'], [65, Infinity], [2, 4], null]);
});

test('the order is judged', () => {
    const f = judge('# T\na. How satisfied or dissatisfied are you with the staff?\nscale: satisfied\nb. How satisfied or dissatisfied are you overall?\nscale: satisfied\nc. How good is it?\nscale: Very good | Good | Neither | Poor | Very poor').findings;
    check(f.some((x) => x.question === 'b' && x.kind === 'order'), 'the whole after its parts');
    check(f.some((x) => x.question === 'c' && /other way/.test(x.sentence)), 'a scale turned round');
    const g = judge('# T\na. What is your income?\n( ) Low\n( ) High\nb. X?\ntext\nc. Y?\ntext').findings;
    check(g.some((x) => x.question === 'a' && x.kind === 'order'), 'income first');
});

test('the length is told, and what nobody is asked is found', () => {
    const s = survey(TEXT), l = lengthOf(s);
    check(l.seconds > 120 && l.seconds < 400, `${l.seconds} s`); check(/minute/.test(l.told) && l.shortest < l.longest, l.sentence);
    eq(l.never, []);
    const never = judge('# T\na. N?\nnumber: 0 to 5\nb. Why?\nif: a over 7\ntext');
    check(never.findings.some((f) => f.question === 'b' && f.kind === 'branch' && f.severity === 'fault'));
    const dice = new Random(3);
    for (let i = 0; i < 200; i++) { const a = madeUp(s, dice), r = settleAnswers(s, a); if (r.faults.length || Object.keys(r.answers).length !== Object.keys(a).length) { eq(r.faults, [], JSON.stringify(a)); break; } }
    near(judge(s).length.seconds, l.seconds, 1e-9);
});

done('lib/survey ask');
