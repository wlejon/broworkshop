// Projects: the critical path by hand, plans against every order tried, chance, slips and progress.
//
// Run: bash scripts/validate.sh --tests lib/plan
import { check, done, eq, near, test, throws, tier } from '/lib/kit/test.js';
import { chances, check as look, progress, repair, slip, solve } from '/lib/plan/index.js';
import { dice, upTo } from '/lib/plan/common.js';

// 2026-03-02 is a Monday; the plain calendar works 8 to 12 and 13 to 17, Monday to Friday.
const four = () => ({ kind: 'project', start: '2026-03-02', tasks: [{ id: 'a', duration: '2d' }, { id: 'b', duration: '3d', after: 'a' }, { id: 'c', duration: '1d', after: 'a' }, { id: 'd', duration: '1d', after: ['b', 'c'] }] });
const taskOf = (a, id) => a.tasks.find((t) => t.id === id);

test('the critical path and its floats', () => {
    const a = solve(four(), { time: 1 });
    eq(a.finish, '2026-03-09T17:00'); near(a.days, 6, 1e-9); eq(a.path.tasks, ['a', 'b', 'd']); eq(a.faults, []); check(a.quality.proven, 'proven');
    near(taskOf(a, 'c').float, 2, 1e-9); near(taskOf(a, 'b').float, 0, 1e-9); eq(a.status, 'best');
});

test('kinds of dependency, lags and holidays', () => {
    const p = { kind: 'project', start: '2026-03-02', calendar: { holidays: ['2026-03-06'] }, tasks: [{ id: 'a', duration: '1d' }, { id: 'dry', duration: '1d', after: 'a+2ed' }, { id: 'ss', duration: '1d', after: 'a:SS+1d' }, { id: 'ff', duration: '1d', after: 'dry:FF' }, { id: 'last', duration: '1d', after: 'dry' }] };
    const a = solve(p, { time: 1 });
    eq(taskOf(a, 'dry').start, '2026-03-05T08:00', 'two days by the clock'); eq(taskOf(a, 'ss').start, '2026-03-03T08:00');
    check(taskOf(a, 'ff').finish >= taskOf(a, 'dry').finish, 'FF'); eq(taskOf(a, 'last').start, '2026-03-09T08:00', 'over the holiday and the weekend'); eq(a.faults, []);
});

// Every order of the tasks, each task as soon as it can: one of them is the best there is.
function brute(days, after, uses, caps) {
    const n = days.length, S = new Array(n).fill(-1), most = days.reduce((s, d) => s + d, 0), left = caps.map((c) => new Array(most + 1).fill(c));
    let best = Infinity;
    const go = (k, end) => {
        if (end >= best) return;
        if (k === n) { best = end; return; }
        for (let i = 0; i < n; i++) {
            if (S[i] >= 0 || after[i].some((j) => S[j] < 0)) continue;
            let s = Math.max(0, ...after[i].map((j) => S[j] + days[j]));
            while (!caps.every((_, r) => upTo(days[i]).every((t) => left[r][s + t] >= uses[i][r]))) s++;
            for (let r = 0; r < caps.length; r++) for (let t = 0; t < days[i]; t++) left[r][s + t] -= uses[i][r];
            S[i] = s; go(k + 1, Math.max(end, s + days[i])); S[i] = -1;
            for (let r = 0; r < caps.length; r++) for (let t = 0; t < days[i]; t++) left[r][s + t] += uses[i][r];
        }
    };
    go(0, 0);
    return best;
}

test('plans with few hands are as short as any order gives', () => {
    for (let seed = 1; seed <= tier(6, 20); seed++) {
        const roll = dice(seed), n = 6, days = upTo(n).map(() => 1 + Math.floor(roll() * 4)), after = upTo(n).map((i) => upTo(i).filter(() => roll() < 0.25)), caps = [2, 3], uses = upTo(n).map(() => caps.map((c) => Math.floor(roll() * (c + 1))));
        const p = { kind: 'project', start: '2026-03-02', resources: caps.map((c, r) => ({ id: `r${r}`, capacity: c })), tasks: days.map((d, i) => ({ id: `t${i}`, duration: d, after: after[i].map((j) => `t${j}`), needs: Object.fromEntries(caps.map((_, r) => [`r${r}`, uses[i][r]])) })) };
        const best = brute(days, after, uses, caps), a = solve(p, { time: 2, seed });
        near(a.days, best, 1e-6, `seed ${seed}`); eq(a.faults, [], `seed ${seed}`);
        check(a.quality.bound === null || a.quality.bound <= best + 1e-6, `seed ${seed}: a bound of ${a.quality.bound} over ${best}`);
    }
});

test('one of several people does it, and not on a day off', () => {
    const p = { kind: 'project', start: '2026-03-02', resources: [{ id: 'ann', skills: 'tiling', off: '2026-03-02' }, { id: 'bob', skills: ['tiling', 'paint'] }], tasks: [{ id: 'x', duration: 1, needs: 'tiling' }, { id: 'y', duration: 1, needs: 'paint' }] };
    const a = solve(p, { time: 1 });
    near(a.days, 2, 1e-9); eq(a.faults, []);
});

test('chance: the mean of the curve, and what drives the end', () => {
    const p = { kind: 'project', start: '2026-03-02', tasks: [{ id: 'a', guess: ['1d', '3d', '5d'] }, { id: 'b', duration: 1, after: 'a' }] }, a = solve(p, { time: 1 }), c = chances(p, a, { runs: 2000, together: 0 });
    near(c.meanDays, 4, 0.08); check(c.p10 < c.p50 && c.p50 < c.p95, 'in order'); eq(c.drives[0].task, 'a');
    const never = solve(four(), { time: 1 }), s = chances(four(), never, { runs: 50 });
    eq(s.p10, never.finish); eq(s.p95, never.finish);
});

test('what if one slips', () => {
    const p = four(), a = solve(p, { time: 1 });
    near(slip(p, a, 'b', '1d').later, 1, 1e-9); near(slip(p, a, 'c', '1d').later, 0, 1e-9); near(slip(p, a, 'c', '3d').later, 1, 1e-9);
    throws(() => slip(p, a, 'z', '1d'), /no task 'z'/);
});

test('progress against the plan', () => {
    const p = four(), a = solve(p, { time: 1 }), on = progress(p, a, { now: '2026-03-04', done: { a: { started: '2026-03-02T08:00', finished: '2026-03-03T17:00' } } }, { time: 1 });
    near(on.planned, 2, 1e-9); near(on.earned, 2, 1e-9); near(on.later, 0, 1e-9);
    const late = progress(p, a, { now: '2026-03-04', done: { a: { started: '2026-03-02T08:00', left: '1d' } } }, { time: 1 });
    near(late.earned, 1, 1e-9); near(late.later, 1, 1e-9); near(late.SPI, 0.5, 1e-9);
});

test('a plan given out stays where it can', () => {
    const p = four(), a = solve(p, { time: 1 });
    p.tasks[2].duration = '2d';
    eq(repair(p, a, { time: 1 }).changed.moved, []);
    p.tasks[1].duration = '4d';
    const r = repair(p, a, { time: 1 });
    eq(r.changed.moved.map((m) => m.task), ['d']); eq(r.finish, '2026-03-10T17:00');
});

test('what is wrong is said in sentences', () => {
    const p = four();
    p.tasks[0].after = 'd';
    check(look(p).problems.some((s) => /circle/.test(s)), 'a circle'); throws(() => solve(p), /circle/);
    check(/not among the tasks/.test(look({ kind: 'project', start: '2026-03-02', tasks: [{ id: 'a', duration: 1, after: 'q' }] }).problems[0]), 'a task that is not there');
    check(!look({ kind: 'puzzle' }).ok, 'an unknown kind');
});

done('lib/plan projects');
