// Rosters against every roster there is, clashes that are smallest, timetables, and meetings over zones.
//
// Run: bash scripts/validate.sh --tests lib/plan
import { check, done, eq, near, test, tier } from '/lib/kit/test.js';
import { repair, solve } from '/lib/plan/index.js';
import { dice, upTo } from '/lib/plan/common.js';
import { clashOf } from '/lib/plan/clash.js';
import { Roster } from '/lib/plan/roster/model.js';

const SHIFTS = [{ id: 'early', from: '7:00', to: '15:00' }, { id: 'late', from: '15:00', to: '23:00' }];

/** The least that any roster costs, all of them tried. */
function brute(problem) {
    const R = new Roster(problem), cells = R.P * R.D, rows = R.people.map(() => new Int8Array(R.D).fill(-1));
    let best = Infinity;
    const go = (k) => {
        if (k === cells) {
            let c = 0;
            rows.forEach((r, p) => { c += R.costOf(p, r); });
            R.needs.forEach((n, i) => { let g = 0; for (const [d, s] of n.by) for (let p = 0; p < R.P; p++) if (R.suits[i][p] && rows[p][d] === s) g++; c += R.needCost(i, g); });
            best = Math.min(best, c);
            return;
        }
        const p = Math.floor(k / R.D), d = k % R.D;
        for (let s = -1; s < R.S; s++) if (s < 0 || R.can(p, d, s)) { rows[p][d] = s; go(k + 1); }
        rows[p][d] = -1;
    };
    go(0);
    return best;
}

test('small rosters are as good as the best of all', () => {
    for (let seed = 1; seed <= tier(3, 10); seed++) {
        const roll = dice(seed), date = () => `2026-03-0${2 + Math.floor(roll() * 4)}`, want = () => ['off', 'early', 'late'][Math.floor(roll() * 3)];
        const p = { kind: 'roster', start: '2026-03-02', days: 4, shifts: SHIFTS, needs: [{ shift: 'early', count: 1 }, { shift: 'late', count: roll() < 0.5 ? 0 : 1, days: 'tue,wed' }], people: upTo(2).map((k) => ({ id: `p${k}`, hours: 28, wishes: [{ on: date(), want: want() }, { on: date(), want: want() }] })) };
        const a = solve(p, { time: 1.5, seed }), best = brute(p);
        near(a.quality.value, best, 1e-6, `seed ${seed}`); eq(a.faults, []);
        check(a.quality.bound === null || a.quality.bound <= best + 1e-6, `seed ${seed}: a bound of ${a.quality.bound} over ${best}`);
    }
});

test('rest between shifts is kept', () => {
    const p = { kind: 'roster', start: '2026-03-02', days: 6, shifts: SHIFTS, needs: [{ shift: 'early', count: 1 }, { shift: 'late', count: 1 }], people: ['a', 'b', 'c'].map((id) => ({ id })) }, a = solve(p, { time: 2 });
    eq(a.gaps, []); eq(a.broken, []);
    for (const q of a.people) q.days.forEach((s, d) => check(!(s === 'late' && q.days[d + 1] === 'early'), `${q.id} rests`));
});

test('needs by the hour', () => {
    const p = { kind: 'roster', start: '2026-03-02', days: 1, shifts: [{ id: 'a', from: '8:00', to: '14:00' }, { id: 'b', from: '12:00', to: '18:00' }], needs: [{ from: '8:00', to: '18:00', count: 1 }, { from: '12:00', to: '14:00', count: 2 }], people: ['x', 'y'].map((id) => ({ id })) }, a = solve(p, { time: 1 });
    eq(a.gaps, []); eq(a.people.map((q) => q.days[0]).sort(), ['a', 'b']);
});

test('a smallest set of rules that clash', () => {
    const rows = { x: [{ a: 1 }, '<=', 1], y: [{ b: 1 }, '<=', 1], both: [{ a: 1, b: 1 }, '>=', 3], idle: [{ a: 1, c: 1 }, '<=', 9] };
    eq(clashOf(rows).sort(), ['both', 'x', 'y']); eq(clashOf({ x: rows.x, idle: rows.idle }), null);
    const p = { kind: 'roster', start: '2026-03-02', days: 3, shifts: SHIFTS.slice(0, 1), needs: [{ shift: 'early', count: 1 }, { shift: 'early', dates: '2026-03-03', count: 2 }], people: [{ id: 'ann', off: '2026-03-03' }, { id: 'bob' }] }, a = solve(p, { time: 1 });
    eq(a.status, 'impossible'); check(a.clash.proven, 'proven'); eq(a.clash.rules.map((r) => r.rule).sort(), ['need', 'off', 'one']); check(a.clash.options.length >= 2, 'something to give up');
    // Without the day off there is a roster.
    delete p.people[0].off;
    eq(solve(p, { time: 1 }).broken.length + solve(p, { time: 1 }).gaps.length, 0);
});

test('a roster given out stays where it can', () => {
    const p = { kind: 'roster', start: '2026-03-02', days: 7, shifts: SHIFTS.slice(0, 1), needs: [{ shift: 'early', count: 1 }], people: ['a', 'b', 'c'].map((id) => ({ id, hours: 18 })) }, a = solve(p, { time: 2 }), i = a.people[0].days.indexOf('early');
    p.people[0].off = [a.dates[i]];
    const r = repair(p, a, { time: 2 });
    eq(r.gaps, []); eq(r.people[0].days[i], null); check(r.changed.days.length <= 4, `${r.changed.days.length} days changed`);
});

const school = () => ({
    kind: 'timetable', periods: 4, days: ['mon', 'tue', 'wed'], classes: ['1a', '1b'], teachers: ['Ada', 'Bo'], rooms: [{ id: 'R1', kind: 'plain' }, { id: 'R2', kind: 'plain' }, { id: 'Gym', kind: 'gym' }],
    lessons: ['1a', '1b'].flatMap((c) => [{ subject: 'Maths', class: c, teacher: 'Ada', count: 3, room: 'plain' }, { subject: 'Sport', class: c, teacher: 'Bo', count: 1, length: 2, room: 'gym' }]),
});
const named = (p) => ({ ...p, classes: p.classes.map((id) => ({ id })), teachers: p.teachers.map((t) => (typeof t === 'string' ? { id: t } : t)) });

test('a timetable has nobody in two places', () => {
    const a = solve(named(school()), { time: 2 });
    eq(a.faults, []); eq(a.lessons.length, 8); eq(a.twice, []);
    const seen = new Set();
    for (const l of a.lessons) for (let k = 0; k < l.length; k++) for (const who of [...l.classes, ...l.teachers, l.room]) { const key = `${who} ${l.day} ${l.period + k}`; check(!seen.has(key), key); seen.add(key); }
});

test('a timetable that cannot be, and why', () => {
    const p = school();
    p.teachers = [{ id: 'Ada', off: ['mon', 'tue', 'wed:4'] }, 'Bo'];
    const a = solve(named(p), { time: 1 });
    eq(a.status, 'impossible'); check(/Ada/.test(a.clash.say), a.clash.say);
});

const meet = (from, zones) => ({ kind: 'meetings', from, days: 5, zone: 'Europe/Oslo', people: zones.map((zone, i) => ({ id: `p${i}`, zone })), meetings: [{ id: 'm', minutes: 60, people: zones.map((_, i) => `p${i}`) }] });

test('meetings over zones, in the weeks when only one has put its clocks forward', () => {
    eq(solve(meet('2026-03-02', ['Europe/Oslo', 'America/New_York']), { time: 1 }).meetings[0].start, '2026-03-02T15:00');
    eq(solve(meet('2026-03-09', ['Europe/Oslo', 'America/New_York']), { time: 1 }).meetings[0].start, '2026-03-09T14:00');
    const a = solve(meet('2026-03-02', ['Europe/Oslo', 'Pacific/Auckland']), { time: 1 });
    eq(a.status, 'impossible'); check(a.why.some((s) => /in common/.test(s)), 'who has no time in common');
});

test('two meetings of the same people are not at once', () => {
    const p = meet('2026-03-02', ['Europe/Oslo']);
    p.people[0].busy = [['2026-03-02T09:00', '2026-03-02T12:00']];
    p.meetings.push({ id: 'n', minutes: 30, people: ['p0'], after: 'm' });
    const a = solve(p, { time: 1 }), [m, n] = a.meetings;
    eq(m.start, '2026-03-02T12:00'); eq(n.start, '2026-03-02T13:00'); check(a.quality.proven, 'proven');
});

test('without contracts the hours are shared evenly', () => {
    const two = [{ id: 'e', name: 'Early', from: '7:00', to: '15:00' }, { id: 'l', name: 'Late', from: '15:00', to: '23:00' }];
    const answer = solve({ kind: 'roster', start: '2026-12-25', days: 14, shifts: two, needs: two.map((x) => ({ shift: x.id, count: 1 })), people: ['Ann', 'Ben', 'Cem', 'Dora'].map((name) => ({ name })) }, { time: 2, seed: 1 });
    eq(answer.people.map((p) => p.hours), [56, 56, 56, 56]);
});

done('lib/plan people');
