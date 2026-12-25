// lib/journey/rounds.js: jobs shared out among vehicles, with loads, hours and the
// length of a shift. bro.geo.plan searches; here its answer is walked through again,
// held against every rule, and told beside a bound.

import { costsOf, span, timeOf } from './common.js';
import { roundsBound } from './bounds.js';

/**
 * Rounds from one depot and back.
 * @param {Array} jobs - [lon, lat] places, or { at, name, load, service: seconds, window: ['9:00', '12:00'] }
 * @param {Object} options
 *   depot - [lon, lat]
 *   vehicles - [{ name, capacity, from, to, most }]: hours it may be out, and `most` seconds for a round
 *   network, matrix, speed, reach - as for bestOrder; a matrix has the depot first
 *   steps, seed - how long bro.geo.plan searches
 * @returns {{ rounds: [{ vehicle, visits: [{ job, arrive, begin, leave }], load, leave, back, travel }], left: [{ job, why }],
 *   travel, bound, gap, faults, assumed }} `bound` is travel that no plan does with less than; null when jobs are left
 */
export function rounds(jobs, options) {
    const { depot, vehicles = [{}], steps, seed } = options;
    if (!depot && !options.matrix) throw new TypeError('journey: rounds need a depot');
    const list = jobs.map((j) => (Array.isArray(j) ? { at: j } : j));
    const { n, cost, said, given } = costsOf(options.matrix ? null : [depot, ...list.map((j) => j.at)], options);
    if (n !== list.length + 1) throw new RangeError('journey: the matrix must have a row for the depot and one for each job');
    const load = list.map((j) => j.load || 0), service = list.map((j) => timeOf(j.service, 0)), opens = list.map((j) => timeOf((j.window || [])[0], 0)), closes = list.map((j) => timeOf((j.window || [])[1], Infinity));
    const fleet = vehicles.map((v) => ({ capacity: v.capacity === undefined ? Infinity : v.capacity, from: timeOf(v.from, 0), to: timeOf(v.to, Infinity), most: timeOf(v.most, Infinity) }));

    // What no vehicle can do is told with its reason, and not asked for.
    const why = list.map((_, i) => {
        const out = cost[i + 1], home = cost[(i + 1) * n];
        if (!(out < Infinity && home < Infinity)) return 'there is no way to it, or none back';
        if (fleet.every((v) => load[i] > v.capacity)) return 'its load is more than any vehicle carries';
        const fits = (v) => {
            const begin = Math.max(v.from + out, opens[i]);
            return load[i] <= v.capacity && begin <= closes[i] && begin + service[i] + home <= v.to && out + service[i] + home <= v.most;
        };
        return fleet.some(fits) ? '' : 'no vehicle can be there in its hours and back in time';
    });
    const asked = list.map((_, i) => i).filter((i) => !why[i]), m = asked.length + 1, part = new Float64Array(m * m), row = [0, ...asked.map((i) => i + 1)];
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) part[i * m + j] = cost[row[i] * n + row[j]];
    const minutes = (s) => (s === Infinity ? undefined : s / 60), left = [];
    why.forEach((w, i) => { if (w) left.push({ job: i, why: w }); });
    let found = { rounds: [], left: [] };
    if (asked.length) {
        found = bro.geo.plan(asked.map((i) => ({ at: [i + 1, 0], load: load[i], service: service[i] / 60, window: closes[i] < Infinity || opens[i] > 0 ? [opens[i] / 60, closes[i] === Infinity ? 1e7 : closes[i] / 60] : undefined })), {
            depot: [0, 0], matrix: part, steps, seed,
            vehicles: fleet.map((v) => ({ capacity: v.capacity === Infinity ? undefined : v.capacity, from: v.from / 60, to: minutes(v.to), most: minutes(v.most) })),
        });
    }
    for (const k of found.left) left.push({ job: asked[k], why: 'no room was found for it beside the others' });

    const out = found.rounds.map((r) => {
        const v = fleet[r.vehicle], order = r.visits.map((s) => asked[s.job]);
        // Out no earlier than the first job needs, where that saves waiting there.
        const start = Math.max(v.from, opens[order[0]] - cost[order[0] + 1]), visits = [];
        let t = start, at = 0, travel = 0;
        for (const i of order) {
            const leg = cost[at * n + i + 1], arrive = t + leg, begin = Math.max(arrive, opens[i]);
            travel += leg;
            t = begin + service[i];
            visits.push({ job: i, arrive, begin, leave: t });
            at = i + 1;
        }
        travel += cost[at * n];
        return { vehicle: r.vehicle, visits, load: order.reduce((s, i) => s + load[i], 0), leave: start, back: t + cost[at * n], travel };
    });

    const travel = out.reduce((s, r) => s + r.travel, 0), most = Math.max(...fleet.map((v) => v.capacity)), total = load.reduce((a, b) => a + b, 0);
    let bound = null;
    if (!left.length && list.length) {
        const fewest = most < Infinity ? Math.max(1, Math.ceil(total / most - 1e-9)) : 1;
        bound = Math.min(travel, roundsBound(n, cost, fewest, most < Infinity && !given ? [0, ...load.map((l) => l / most)] : null, travel));
    }
    const assumed = [said, 'Every round begins and ends at the depot, and the travel of all of them together is what was made short.', 'Who comes early waits; to be in time is to arrive before a job closes.'];
    if (bound !== null) assumed.push(`The rounds were searched for, not proven the best. No plan does with less than ${span(bound)} of travel; hours and shifts are not in that bound.`);
    else if (left.length) assumed.push(`${left.length} of the jobs ${left.length > 1 ? 'are' : 'is'} left out, so there is no bound.`);
    const answer = { rounds: out, left, travel, bound, gap: bound > 0 ? travel / bound - 1 : 0, assumed };
    return { ...answer, faults: checkRounds(answer, { count: list.length, load, opens, closes, fleet }) };
}

/** Rules that rounds break, as sentences; none when they are sound. */
function checkRounds({ rounds: list, left }, { count, load, opens, closes, fleet }) {
    const faults = [], seen = new Int32Array(count);
    for (const { job } of left) seen[job]++;
    for (const r of list) {
        const v = fleet[r.vehicle], who = `vehicle ${r.vehicle + 1}`;
        for (const s of r.visits) {
            seen[s.job]++;
            if (s.arrive > closes[s.job] + 1) faults.push(`${who} comes to job ${s.job + 1} after it closes`);
            if (s.begin < opens[s.job] - 1) faults.push(`${who} begins job ${s.job + 1} before it opens`);
        }
        if (r.visits.reduce((sum, s) => sum + load[s.job], 0) > v.capacity + 1e-9) faults.push(`${who} carries more than it can`);
        if (r.back > v.to + 1) faults.push(`${who} is back after its shift`);
        if (r.back - r.leave > v.most + 1) faults.push(`${who} is out for longer than it may be`);
    }
    if (new Set(list.map((r) => r.vehicle)).size !== list.length) faults.push('a vehicle has two rounds');
    seen.forEach((k, i) => { if (k !== 1) faults.push(`job ${i + 1} is done ${k} times`); });
    return faults;
}
