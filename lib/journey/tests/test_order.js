// Orders and rounds, against every order tried one by one.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { bestOrder, clock, rounds, sayOrder, span, timeOf } from '/lib/journey/index.js';
import { dice } from '/lib/journey/common.js';
import { assignment } from '/lib/journey/bounds.js';

// Seconds from each to each, not the same both ways, and no detour quicker.
function town(n, seed) {
    const roll = dice(seed), at = Array.from({ length: n }, () => [roll() * 3000, roll() * 3000, roll() * 300]);
    return at.map((a) => at.map((b) => (a === b ? 0 : Math.hypot(a[0] - b[0], a[1] - b[1]) + Math.max(0, b[2] - a[2]))));
}
function* orders(list) {
    if (list.length < 2) yield list;
    else for (let i = 0; i < list.length; i++) for (const rest of orders([...list.slice(0, i), ...list.slice(i + 1)])) yield [list[i], ...rest];
}
// The soonest end of all orders, by trying them.
function byHand(m, end, stops = [], depart = 0) {
    const n = m.length, inner = [];
    for (let i = 1; i < (end === 'last' ? n - 1 : n); i++) inner.push(i);
    let best = Infinity;
    for (const o of orders(inner)) {
        const way = end === 'last' ? [...o, n - 1] : o;
        let t = depart, at = 0;
        for (const s of way) {
            t += m[at][s];
            const [opens, closes] = (stops[s] && stops[s].window) || [0, Infinity];
            if (t > closes) t = Infinity;
            t = Math.max(t, opens) + ((stops[s] && stops[s].service) || 0);
            at = s;
        }
        best = Math.min(best, end === 'first' ? t + m[at][0] : t);
    }
    return best;
}

test('times of day', () => {
    eq([timeOf('8:30'), timeOf('25:10:05'), timeOf(60), timeOf(undefined, 7)], [30600, 90605, 60, 7]);
    eq([clock(30600), clock(87600), span(2700), span(7500)], ['08:30', '00:20 (+1)', '45 min', '2 h 05']);
    throws(() => timeOf('half past'), /not a time/);
});

test('the best order is the best of all orders', () => {
    for (let seed = 1; seed <= 6; seed++) {
        const m = town(7, seed);
        for (const end of ['first', 'last', 'any']) {
            const a = bestOrder(null, { matrix: m, end });
            near(a.finish, byHand(m, end), 1e-6, `${end}, town ${seed}`);
            check(a.exact && a.possible && a.gap === 0, 'and said to be');
            eq([...a.order].sort(), [0, 1, 2, 3, 4, 5, 6]);
        }
    }
});

test('with opening hours and stays', () => {
    let some = 0;
    for (let seed = 1; seed <= 8; seed++) {
        const m = town(6, seed + 20), roll = dice(seed);
        const stops = m.map((_, i) => (i ? { service: 100 + 50 * i, window: roll() < 0.6 ? [roll() * 3000, 4500 + roll() * 6000] : undefined } : {}));
        const want = byHand(m, 'first', stops), a = bestOrder(stops, { matrix: m });
        eq(a.possible, want < Infinity, `town ${seed}`);
        if (want < Infinity) {
            some++;
            near(a.finish, want, 1e-6, `town ${seed}`);
        }
    }
    check(some > 2, `${some} could be done`);
});

test('one that waits', () => {
    const a = bestOrder([{}, { window: ['9:00', '10:00'], service: '0:10' }], { matrix: [[0, 600], [600, 0]], depart: '8:00' });
    eq([a.visits[1].arrive, a.visits[1].begin, a.waits, a.finish], [29400, 32400, 3000, 33600]);
    eq(sayOrder(a, ['home', 'shop']), ['08:00 home', '08:10 shop, waits 50 min']);
});

test('what cannot be done is said', () => {
    const m = [[0, 100, 100], [100, 0, 100], [100, 100, 0]];
    const a = bestOrder([{}, { window: [0, 120] }, { window: [0, 120] }], { matrix: m });
    check(!a.possible && !a.exact, 'not possible');
    near(a.visits.reduce((s, v) => s + v.late, 0), 80, 1e-6, 'as little late as can be');
    check(a.assumed.some((s) => /No order comes to every stop in time/.test(s)), 'in words');
    const far = bestOrder(null, { matrix: [[0, 5, Infinity], [5, 0, Infinity], [5, 5, 0]] });
    eq([far.left, far.order], [[2], [0, 1]]);
    eq(bestOrder(null, { matrix: [[0, 5, Infinity], [5, 0, 5], [5, 5, 0]] }).order, [0, 1, 2], 'by way of another');
    throws(() => bestOrder(null, { matrix: [[0, 1], [1, 0]], end: 'home' }), /end is/);
});

test('an assignment by hand', () => {
    const c = [[4, 1, 3], [2, 0, 5], [3, 2, 2]];
    eq(assignment(3, (i, j) => c[i][j]), 5);
});

test('a bound is never above the best', () => {
    // Searched for with little effort, so that its bound is told; the best is known by counting.
    for (let seed = 1; seed <= 5; seed++) {
        const m = town(16, seed + 60);
        for (const end of ['first', 'last', 'any']) {
            const quick = bestOrder(null, { matrix: m, end, effort: 2e4 }), long = bestOrder(null, { matrix: m, end, effort: 3e6 });
            check(!quick.exact && quick.bound <= long.finish + 1e-6, `${end}: ${quick.bound} is over ${long.finish}`);
            check(long.finish <= quick.finish + 1e-6, 'more effort is not worse');
            check(long.gap < 0.2, `${end}: ${(long.gap * 100).toFixed(1)}% above the bound`);
        }
    }
});

test('a ring of twenty, whose best round is known', () => {
    const at = Array.from({ length: 20 }, (_, i) => [Math.cos(i * 7 / 20 * 2 * Math.PI), Math.sin(i * 7 / 20 * 2 * Math.PI)]);
    const m = at.map((a) => at.map((b) => 1000 * Math.hypot(a[0] - b[0], a[1] - b[1]))), a = bestOrder(null, { matrix: m });
    near(a.travel, 20 * 2000 * Math.sin(Math.PI / 20), 1e-3, 'round the ring');
    check(a.gap < 0.01, `the bound is ${a.bound}`);
});

test('straight lines when there is no network', () => {
    const a = bestOrder([[0, 0], [0, 1], [0, 2]], { speed: 111.195, end: 'any' });
    near(a.finish, 7200, 5);
    check(/straight lines/.test(a.assumed[0]), a.assumed[0]);
});

test('rounds with loads', () => {
    // Two pairs on either side of the depot, two to a vehicle.
    const x = [0, 10, 11, -10, -11], m = x.map((a) => x.map((b) => 60 * Math.abs(a - b)));
    const a = rounds([1, 1, 1, 1].map((load) => ({ load })), { matrix: m, vehicles: [{ capacity: 2 }, { capacity: 2 }] });
    eq([a.faults, a.left, a.rounds.length], [[], [], 2]);
    near(a.travel, 44 * 60, 1e-6);
    check(a.bound > 0 && a.bound <= a.travel, `bound ${a.bound}`);
    eq(a.rounds.map((r) => r.visits.map((v) => v.job).sort().join()).sort(), ['0,1', '2,3']);
});

test('rounds with hours, and jobs that cannot be done', () => {
    const m = [[0, 600, 600, 9000], [600, 0, 600, 9000], [600, 600, 0, 9000], [9000, 9000, 9000, 0]];
    const a = rounds([{ load: 1, window: ['9:00', '9:30'], service: 300 }, { load: 9 }, { load: 1 }], { matrix: m, vehicles: [{ capacity: 5, from: '8:00', to: '12:00' }] });
    eq(a.faults, []);
    eq(a.left.map((l) => l.job).sort(), [1, 2]);
    check(/load/.test(a.left.find((l) => l.job === 1).why) && /back in time/.test(a.left.find((l) => l.job === 2).why), 'with reasons');
    const [r] = a.rounds;
    eq([r.leave, r.visits[0].arrive, r.back], [timeOf('8:50'), timeOf('9:00'), timeOf('9:15')]);
    eq(a.bound, null);
});

test('a bound of rounds is below what is found', () => {
    for (let seed = 1; seed <= 4; seed++) {
        const roll = dice(seed), at = () => [10 + roll() * 0.3, 50 + roll() * 0.2], jobs = Array.from({ length: 24 }, () => ({ at: at(), load: 1 + Math.floor(roll() * 4) }));
        const a = rounds(jobs, { depot: [10.15, 50.1], speed: 40, vehicles: Array.from({ length: 8 }, () => ({ capacity: 12 })) });
        eq([a.faults, a.left], [[], []]);
        check(a.bound > a.travel * 0.4 && a.bound <= a.travel, `${a.bound} of ${a.travel}`);
    }
});

done('lib/journey orders');
