// lib/robot/reach.js — where an arm's tool can be, and how freely it moves there.
//
//   const r = reach(arm);
//   r.text;  r.figure().save('reach.png');          // a cut through the first joint's axis
//   r.holds(0.6, 0.2);                              // whether the tool was seen 0.6 m out, 0.2 m up
//   turns(arm, [0.5, 0, 0.2]).share;                // of all ways to hold the tool there, how many it can

import { dot as dots, figure, line } from '/lib/figure/index.js';
import { Random } from '/lib/frame/random.js';
import { about, add, cross, dot, len, only, placeOf, point, pose, say, sub, times, turn } from './common.js';

/**
 * The places of the tool over joints chosen at random, as distance from the first joint's axis and height along it: a grid of
 * `cell` metres with the best `ease` seen (Arm.singular's) in each. { cells, most, least, high, low, holds(r, z), figure(), text }.
 */
export function reach(arm, options = {}) {
    only('reach', options, ['count', 'cell', 'seed']);
    const { count = 8000, seed = 1 } = options, random = new Random(seed), span = arm.span, cell = options.cell || span / 24, first = arm.axes(arm.home)[0], cells = new Map();
    const across = (p) => { const d = sub(p, first.at), h = dot(d, first.along); return [Math.sqrt(Math.max(0, dot(d, d) - h * h)), h + dot(first.at, first.along)]; };
    let most = 0, least = Infinity, high = -Infinity, low = Infinity;
    for (let k = 0; k < count; k++) {
        const q = arm.random(random), [r, z] = across(placeOf(arm.fk(q))), key = `${Math.floor(r / cell)},${Math.floor(z / cell)}`, was = cells.get(key), { ease } = arm.singular(q);
        most = Math.max(most, r); least = Math.min(least, r); high = Math.max(high, z); low = Math.min(low, z);
        if (!was) cells.set(key, { r: (Math.floor(r / cell) + 0.5) * cell, z: (Math.floor(z / cell) + 0.5) * cell, ease, n: 1 }); else { was.n++; was.ease = Math.max(was.ease, ease); }
    }
    const rows = [...cells.values()], stand = [first.at, ...arm.frames(arm.home).map(placeOf)].map(across).map(([r, z]) => ({ r, z }));
    const best = rows.reduce((a, b) => (b.ease > a.ease ? b : a));
    return {
        cells: rows, cell, most, least, high, low, best,
        holds: (r, z) => cells.has(`${Math.floor(r / cell)},${Math.floor(z / cell)}`),
        figure: (more = {}) => figure(rows, {
            title: `Where ${arm.name} reaches`, equal: true, width: 620, height: 560, x: { value: 'r', label: 'Distance from the first axis (m)' }, y: { value: 'z', label: 'Height (m)' }, color: { value: 'ease', label: 'Ease of moving', scheme: 'viridis' },
            marks: [dots({ r: 5 }), line(stand, { x: 'r', y: 'z', sort: false, width: 3, color: '#d1495b', points: 4 })], ...more,
        }),
        text: `The tool of ${arm.name} was seen up to ${say(most)} m from its first axis and from ${say(low)} to ${say(high)} m of height (${count} stands tried); it moves most freely about ${say(best.r)} m out and ${say(best.z)} m up.`,
    };
}

/** Directions spread evenly over a sphere. */
export function directions(n) {
    const out = [];
    for (let i = 0; i < n; i++) { const z = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - z * z), a = i * Math.PI * (3 - Math.sqrt(5)); out.push([r * Math.cos(a), r * Math.sin(a), z]); }
    return out;
}
/**
 * At one place, which directions the tool can point in: `count` directions over the sphere, each with `spins` turns about it.
 * { share, each: [{ along, spins }], text }.
 */
export function turns(arm, place, options = {}) {
    only('turns', options, ['count', 'spins', 'near']);
    const { count = 60, spins = 4, near = arm.home } = options, p = point(place, 'the place');
    const each = directions(count).map((z) => {
        // The turn that brings z over this direction.
        const n = cross([0, 0, 1], z), s = len(n), R = s < 1e-9 ? about([1, 0, 0], z[2] > 0 ? 0 : Math.PI) : about(times(n, 1 / s), Math.atan2(s, z[2]));
        let can = 0;
        for (let k = 0; k < spins; k++) if (arm.ik(pose(p, spinned(R, (2 * Math.PI * k) / spins)), { near, ...(arm.wrist ? {} : { starts: 8 }) }).solutions.length) can++;
        return { along: z, spins: can };
    });
    const share = each.reduce((s, e) => s + e.spins, 0) / (count * spins), mean = each.reduce((s, e) => add(s, e.along, e.spins), [0, 0, 0]);
    return { share, each, text: share === 0 ? `The tool cannot be at this place at all.` : `Of all ways to hold the tool there, it can ${Math.round(share * 100)} in a hundred${share < 0.95 && len(mean) > 1e-6 ? `, best pointing towards (${times(mean, 1 / len(mean)).map((v) => v.toFixed(1)).join(', ')})` : ''}.` };
}
function spinned(R, a) { const x = turn(R, [Math.cos(a), Math.sin(a), 0]), z = turn(R, [0, 0, 1]), y = cross(z, x); return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]; }
