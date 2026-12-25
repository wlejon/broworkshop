// The four examples solved for a moment, all that is written of them, and a Worker that solves.
//
// Run: bash scripts/validate.sh --tests lib/plan
import { check, done, eq, test, tier, waitFor } from '/lib/kit/test.js';
import { PlanError, check as look, draw, events, report, save, solve, solveAsync, tables, workbook } from '/lib/plan/index.js';
import { PROBLEMS } from '/lib/plan/examples/run.js';

const fs = require('fs'), out = 'tests/out/plan', answers = {};
fs.mkdirSync(out, { recursive: true });

for (const [name, problem] of Object.entries(PROBLEMS)) test(`the example ${name}`, () => {
    eq(look(problem).problems, []);
    const a = answers[name] = solve(problem, { time: tier(4, 10), seed: 1 });
    eq(a.faults, [], a.why.join(' ')); check(a.quality.sentence.length > 20 && a.why.length, 'says how good it is');
    // What goes through a Worker or a file is plain data.
    eq(JSON.parse(JSON.stringify(a)).status, a.status); structuredClone(a);
});

test('pictures, reports, workbooks and calendars', () => {
    for (const [name, problem] of Object.entries(PROBLEMS)) {
        const a = answers[name], svg = draw(problem, a).svg();
        check(svg.startsWith('<svg') && !/NaN|undefined|Infinity/.test(svg), `${name}: numbers in the picture`);
        const html = report(problem, a);
        check(html.includes('Why this plan') && !/NaN|undefined/.test(html), `${name}: the report`);
        check(Object.keys(tables(problem, a)).length > 1, `${name}: tables`);
        const book = workbook(problem, a, { picture: false }), first = Object.keys(tables(problem, a))[0];
        check(book.has('About') && book.sheet(first).rowCount > 1, `${name}: the workbook`);
        check(events(problem, a, { zone: 'Europe/Amsterdam' }).length > 0, `${name}: events`);
        for (const kind of ['png', 'pdf', 'html', 'xlsx', 'ics', 'json']) { const path = save(`${out}/${name}.${kind}`, problem, a); check(fs.statSync(path).size > 500, path); }
    }
    const { clinic, deliveries } = PROBLEMS, worked = answers.clinic.people.find((p) => p.id === 'ben').days.filter(Boolean).length;
    eq(events(clinic, answers.clinic, { who: 'ben' }).length, worked); eq(bro.calendar.open(`${out}/deliveries.ics`).events.length, answers.deliveries.routes.length); check(deliveries.date, 'a date');
});

test('a Worker solves, tells how far it is, and refuses in sentences', () => {
    const problem = { kind: 'packing', bins: [{ id: 'b', size: [10, 10] }], items: [{ id: 'i', size: [3, 4], count: 20 }, { id: 'k', size: [2, 5], count: 13 }] };
    let answer = null, refused = null, told = 0;
    solveAsync(problem, { time: 1, onProgress: () => { told++; } }).then((a) => { answer = a; }, (e) => { answer = e; });
    solveAsync({ kind: 'packing', bins: [], items: [] }).then(() => { refused = 'solved'; }, (e) => { refused = e; });
    waitFor(() => answer && refused, 'the Workers answer', 30000);
    eq(answer.kind, 'packing', String(answer)); eq(answer.faults, []); check(told > 0, 'progress is told'); check(refused instanceof PlanError && refused.problems.length === 1, String(refused));
});

done('lib/plan output');
