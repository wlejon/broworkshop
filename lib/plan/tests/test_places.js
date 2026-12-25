// Rounds against every way to share stops out, a tour of TSPLIB, and boxes whose best packing is known.
//
// Run: bash scripts/validate.sh --tests lib/plan
import { check, done, eq, near, test, tier } from '/lib/kit/test.js';
import { repair, solve } from '/lib/plan/index.js';
import { dice, upTo } from '/lib/plan/common.js';

/** A matrix of seconds between points on a plane, a minute for each unit. */
const matrixOf = (pts) => pts.map((a) => pts.map((b) => 60 * Math.hypot(a[0] - b[0], a[1] - b[1])));

/** The shortest rounds of two vehicles that carry `room` stops each, all shares and orders tried. */
function brute(m, room) {
    const n = m.length - 1, best = new Array(1 << n).fill(Infinity);
    const go = (at, set, long) => { best[set] = Math.min(best[set], long + m[at][0]); for (let i = 0; i < n; i++) if (!(set & (1 << i))) go(i + 1, set | (1 << i), long + m[at][i + 1]); };
    go(0, 0, 0); best[0] = 0;
    const size = (s) => { let k = 0; for (; s; s &= s - 1) k++; return k; }, all = (1 << n) - 1;
    let least = Infinity;
    for (let s = 0; s <= all; s++) if (size(s) <= room && size(all ^ s) <= room) least = Math.min(least, best[s] + best[all ^ s]);
    return least / 60;
}

test('rounds of two vehicles are the shortest there are', () => {
    for (let seed = 1; seed <= tier(4, 15); seed++) {
        const roll = dice(seed), m = matrixOf(upTo(7).map(() => [roll() * 30, roll() * 30])), p = { kind: 'routes', matrix: m, vehicleCost: 0, vehicles: ['a', 'b'].map((id) => ({ id, capacity: 4 })), stops: upTo(6).map((i) => ({ id: `s${i}`, load: 1 })) };
        const best = brute(m, 4), a = solve(p, { time: 1, seed });
        near(a.travel, best, 1e-6, `seed ${seed}`); eq(a.faults, []); check(a.quality.bound <= best + 1e-6, `seed ${seed}: a bound of ${a.quality.bound} over ${best}`);
    }
});

test('windows, shifts, skills and two depots', () => {
    const pts = [[0, 0], [100, 0], [10, 0], [90, 0], [20, 0], [80, 0]];
    const p = { kind: 'routes', depots: [{ id: 'west' }, { id: 'east' }], matrix: matrixOf(pts), vehicles: [{ id: 'w', depot: 'west', from: '8:00', to: '12:00' }, { id: 'e', depot: 'east', from: '8:00', to: '12:00', skills: 'lift' }], stops: [{ id: 'a', window: ['9:00', '9:30'], service: 5 }, { id: 'b', skills: 'lift' }, { id: 'c' }, { id: 'd' }] };
    const a = solve(p, { time: 1 }), by = Object.fromEntries(a.routes.map((r) => [r.vehicle, r.visits.map((v) => v.stop).sort()]));
    eq(by, { w: ['a', 'c'], e: ['b', 'd'] }); near(a.travel, 80, 1e-6); eq(a.faults, []);
    p.stops.push({ id: 'heavy', skills: 'lift', window: ['7:00', '7:30'] }); p.matrix = matrixOf([...pts, [50, 0]]);
    const b = solve(p, { time: 0.5 });
    eq(b.status, 'partly'); eq(b.left.map((l) => l.stop), ['heavy']);
});

test('rounds given out stay where they can', () => {
    const roll = dice(5), pts = upTo(13).map(() => [roll() * 30, roll() * 30]), p = { kind: 'routes', matrix: matrixOf(pts), vehicles: ['a', 'b', 'c'].map((id) => ({ id, capacity: 5 })), stops: upTo(12).map((i) => ({ id: `s${i}`, load: 1 })) }, a = solve(p, { time: 1 });
    p.stops.push({ id: 'new', load: 1 }); p.matrix = matrixOf([...pts, [15, 15]]);
    const r = repair(p, a, { time: 1, stay: 1000 });
    eq(r.left, []); eq(r.faults, []); eq(r.changed.moved, []); eq(r.changed.added, ['new']);
});

test('burma14 of TSPLIB, whose shortest tour is 3323', () => {
    const at = [[16.47, 96.1], [16.47, 94.44], [20.09, 92.54], [22.39, 93.37], [25.23, 97.24], [22, 96.05], [20.47, 97.02], [17.2, 96.29], [16.3, 97.38], [14.05, 98.12], [16.53, 97.38], [21.52, 95.59], [19.41, 97.13], [20.09, 94.55]];
    const rad = (v) => { const d = Math.trunc(v); return (3.141592 * (d + (5 * (v - d)) / 3)) / 180; }, far = ([a, b], [c, d]) => { const q1 = Math.cos(rad(b) - rad(d)), q2 = Math.cos(rad(a) - rad(c)), q3 = Math.cos(rad(a) + rad(c)); return Math.trunc(6378.388 * Math.acos(0.5 * ((1 + q1) * q2 - (1 - q1) * q3)) + 1); };
    const a = solve({ kind: 'tour', stops: at.map((_, i) => ({ id: `c${i + 1}` })), matrix: at.map((x, i) => at.map((y, j) => (i === j ? 0 : 60 * far(x, y)))) }, { time: 2 });
    near(a.travel, 3323, 1e-6); check(a.quality.bound <= 3323 + 1e-6, 'its bound'); eq(a.visits.length >= 14, true);
});

const sheets = (size, items) => ({ kind: 'packing', bins: [{ id: 'sheet', size }], items });

test('sheets whose fewest are known', () => {
    for (const [what, size, items, fewest] of [
        ['four quarters', [10, 10], [{ id: 'q', size: [5, 5], count: 4 }], 1], ['more than half', [10, 10], [{ id: 'q', size: [6, 6], count: 7 }], 7],
        ['a pinwheel', [3, 3], [{ id: 'long', size: [2, 1], count: 4 }, { id: 'eye', size: [1, 1] }], 1], ['half and half', [10, 10], [{ id: 'a', size: [10, 6], count: 3, turn: 'none' }, { id: 'b', size: [10, 4], count: 3, turn: 'none' }], 3],
    ]) { const a = solve(sheets(size, items), { time: 2 }); eq(a.bins.length, fewest, what); eq(a.faults, [], what); check(a.quality.proven, `${what}: ${a.quality.sentence}`); }
});

test('boxes stand on something, bear what they may, and come out in turn', () => {
    const cube = solve({ kind: 'packing', bins: [{ id: 'box', size: [2, 2, 2] }], items: [{ id: 'c', size: [1, 1, 1], count: 8 }] }, { time: 1 });
    eq(cube.bins.length, 1); near(cube.bins[0].full, 1, 1e-9); check(cube.quality.proven, 'proven');
    const soft = solve({ kind: 'packing', bins: [{ id: 'box', size: [1, 1, 2] }], items: [{ id: 'glass', size: [1, 1, 1], fragile: true, count: 2 }, { id: 'brick', size: [1, 1, 1], count: 2 }] }, { time: 1 });
    eq(soft.bins.length, 2); eq(soft.faults, []);
    const van = solve({ kind: 'packing', bins: [{ id: 'van', size: [2, 4, 2], weight: 100 }], items: [1, 2, 3].map((stop) => ({ id: `s${stop}`, size: [1, 1, 1], count: 4, stop, weight: 5 })) }, { time: 1 });
    eq(van.bins.length, 1); eq(van.faults, []);
    const list = van.bins[0].items, over = (a, b, k) => a.at[k] < b.at[k] + b.size[k] && b.at[k] < a.at[k] + a.size[k];
    for (const a of list) for (const b of list) if (a.stop < b.stop) check(!(over(a, b, 0) && over(a, b, 2) && b.at[1] >= a.at[1] + a.size[1]) && !(over(a, b, 0) && over(a, b, 1) && b.at[2] >= a.at[2] + a.size[2]), `${b.id} is in the way of ${a.id}`);
});

test('weight, too large an item, and a packing kept', () => {
    const p = { kind: 'packing', bins: [{ id: 'box', size: [10, 10, 10], weight: 10 }], items: [{ id: 'lead', size: [1, 1, 1], weight: 6, count: 3 }] }, a = solve(p, { time: 1 });
    eq(a.bins.length, 3); check(a.quality.proven, 'by weight');
    p.items.push({ id: 'pole', size: [11, 1, 1] }, { id: 'feather', size: [1, 1, 1], weight: 1 });
    const r = repair(p, a, { time: 1 });
    eq(r.left.map((l) => l.id), ['pole']); eq(r.changed.added, ['feather']); eq(r.faults, []); eq(r.changed.stayed, 3);
});

done('lib/plan places');
