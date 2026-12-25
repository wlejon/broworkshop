// lib/journey/order.js: several stops in the best order, with the hours each is open.
// Up to 12 stops every order is counted, by dynamic programming; for more the order is
// searched for, and told beside a bound that no order can beat.

import { clock, costsOf, dice, span, timeOf } from './common.js';
import { tourBound } from './bounds.js';

const EXACT = 12, NOWAY = 1e9;

/**
 * The order that is done soonest. The first of the stops is the start.
 * @param {Array} stops - [lon, lat] places, or { at, name, window: ['9:00', '12:00'], service: seconds }; null with a `matrix`
 * @param {Object} [options]
 *   network, matrix, speed, reach - where the times are from (common.js)
 *   end = 'first' - back at the start, at the 'last' of the stops, or 'any'
 *   depart = the start's opening, or 0 - when to leave
 *   effort = 3e7 - stops looked at while searching; seed = 1
 * @returns {{ order, visits: [{ stop, arrive, begin, leave, late }], depart, finish, seconds, travel, waits,
 *   exact, bound, gap, possible, left, assumed }}
 *   `order` has the stops' numbers, the start first and not again at the end. `bound` is seconds that no order does it in less than
 *   and `gap` how much longer this one is, as a share. `possible` is false when windows are missed;
 *   `left` are stops with no way to or from them.
 */
export function bestOrder(stops, options = {}) {
    const { end = 'first', effort = 3e7, seed = 1 } = options;
    if (!['first', 'last', 'any'].includes(end)) throw new RangeError(`journey: end is 'first', 'last' or 'any', not '${end}'`);
    const list = (stops || []).map((s) => (Array.isArray(s) ? { at: s } : s));
    const { n: all, cost: every, said } = costsOf(options.matrix ? null : list.map((s) => s.at), options);
    if (all < 1) throw new RangeError('journey: there are no stops');
    if (stops && list.length !== all) throw new RangeError('journey: the matrix must have a row for each stop');
    const about = Array.from({ length: all }, (_, i) => list[i] || {});

    // Stops that cannot be come to or left stay out.
    const left = [], keep = [0], out = quickest(all, every, 0, false), home = end === 'any' ? null : quickest(all, every, end === 'last' ? all - 1 : 0, true);
    for (let i = 1; i < all; i++) (out[i] < Infinity && (!home || home[i] < Infinity) ? keep : left).push(i);
    if (end === 'last' && left.includes(all - 1)) throw new Error('journey: there is no way to the last stop');
    const n = keep.length, c = new Float64Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[i * n + j] = every[keep[i] * all + keep[j]];
    const opens = new Float64Array(n), closes = new Float64Array(n), stay = new Float64Array(n);
    keep.forEach((s, i) => {
        const w = about[s].window || [];
        opens[i] = timeOf(w[0], -Infinity);
        closes[i] = timeOf(w[1], Infinity);
        stay[i] = timeOf(about[s].service, 0);
    });
    const depart = timeOf(options.depart, opens[0] > -Infinity ? opens[0] : 0), leave0 = Math.max(depart, opens[0]) + stay[0];
    const last = end === 'last' ? n - 1 : -1, inner = [];
    for (let i = 1; i < n; i++) if (i !== last) inner.push(i);

    // An order walked through: when it is done, and how late it is in all.
    const walk = (order, visits) => {
        let t = leave0, at = 0, late = 0, travel = 0;
        const go = (to, home) => {
            const leg = Math.min(NOWAY, c[at * n + to]), arrive = t + leg, over = Math.max(0, arrive - closes[to]), begin = home ? arrive : Math.max(arrive, opens[to]);
            travel += leg;
            late += over;
            t = home ? arrive : begin + stay[to];
            if (visits && !home) visits.push({ stop: keep[to], arrive, begin, leave: t, late: over });
            at = to;
        };
        for (const s of order) go(s, false);
        if (last > 0) go(last, false);
        if (end === 'first' && order.length) go(0, true);
        return { finish: t, late, travel, score: late * 1e4 + t };
    };

    const windows = keep.some((_, i) => closes[i] < Infinity || opens[i] > -Infinity && i > 0);
    let order = null, exact = false;
    const small = inner.length <= EXACT;
    if (small) {
        order = everyOrder(inner, { n, c, opens, closes, stay, leave0, last, end });
        exact = order !== null;
    }
    if (!order) order = search(inner, { n, c, closes, walk, effort, roll: dice(seed) });
    const visits = [{ stop: 0, arrive: depart, begin: Math.max(depart, opens[0]), leave: leave0, late: 0 }], done = walk(order, visits);

    // No order is done before all travel and stays are over, nor before the latest opening.
    let bound = done.finish - depart;
    if (!exact) {
        const stays = stay.reduce((a, b) => a + b, 0) - stay[0], there = quickest(n, c, 0, false), back = end === 'any' ? null : quickest(n, c, end === 'first' ? 0 : last, true);
        const after = (i) => (i === last || !back ? 0 : back[i] + (last > 0 ? stay[last] : 0));
        let soonest = leave0 + tourBound(n, c, end, done.travel) + stays;
        for (let i = 1; i < n; i++) soonest = Math.max(soonest, Math.max(leave0 + there[i], opens[i]) + stay[i] + after(i));
        bound = Math.min(bound, soonest - depart);
    }
    const seconds = done.finish - depart, possible = done.late < 1e-6 && done.travel < NOWAY, assumed = [said];
    if (end === 'first') assumed.push('It ends back at the start.');
    if (exact) assumed.push(`Every order of the ${inner.length} stops between was counted: none is done sooner.`);
    else if (possible) assumed.push(`The order was searched for, not proven the best. No order is done in less than ${span(bound)}.`);
    if (windows) assumed.push('Who comes early waits; to be in time is to arrive before a stop closes.');
    if (!possible) assumed.push(small ? 'No order comes to every stop in time. This one was searched for as the least late.' : 'No order in time was found. That there is none is not proven.');
    if (left.length) assumed.push(`${left.length} of the stops have no way to or from them and are left out.`);
    return {
        order: visits.map((v) => v.stop), visits, depart, finish: done.finish, seconds, travel: done.travel,
        waits: visits.reduce((sum, v) => sum + v.begin - v.arrive, 0),
        exact, bound, gap: bound > 0 ? seconds / bound - 1 : 0, possible, left, assumed,
    };
}

// The quickest from a stop to each, or to it from each, by way of any others: in a
// matrix that was given a detour may be quicker.
function quickest(n, c, stop, to) {
    const t = new Float64Array(n).fill(Infinity), done = new Uint8Array(n);
    t[stop] = 0;
    for (let k = 0; k < n; k++) {
        let at = -1;
        for (let i = 0; i < n; i++) if (!done[i] && (at < 0 || t[i] < t[at])) at = i;
        done[at] = 1;
        for (let i = 0; i < n; i++) t[i] = Math.min(t[i], t[at] + (to ? c[i * n + at] : c[at * n + i]));
    }
    return t;
}

// For each set of stops and the last of them, the soonest it can be done with. To be
// somewhere sooner is never worse, as one may wait.
function everyOrder(inner, { n, c, opens, closes, stay, leave0, last, end }) {
    const m = inner.length;
    if (!m) return last < 0 || leave0 + c[last] <= closes[last] ? [] : null;
    const size = 1 << m, best = new Float64Array(size * m).fill(Infinity), from = new Int8Array(size * m).fill(-1);
    const arrive = (t, to) => (t > closes[to] ? Infinity : Math.max(t, opens[to]) + stay[to]);
    for (let j = 0; j < m; j++) best[(1 << j) * m + j] = arrive(leave0 + c[inner[j]], inner[j]);
    for (let set = 1; set < size; set++) {
        for (let j = 0; j < m; j++) {
            const t = best[set * m + j];
            if (t === Infinity) continue;
            for (let k = 0; k < m; k++) {
                if (set >> k & 1) continue;
                const next = arrive(t + c[inner[j] * n + inner[k]], inner[k]), at = (set | 1 << k) * m + k;
                if (next < best[at]) {
                    best[at] = next;
                    from[at] = j;
                }
            }
        }
    }
    let least = Infinity, j = -1;
    for (let k = 0; k < m; k++) {
        const t = best[(size - 1) * m + k];
        let done = t;
        if (end === 'first') {
            done = t + c[inner[k] * n];
            if (done > closes[0]) done = Infinity;
        } else if (last > 0) done = arrive(t + c[inner[k] * n + last], last);
        if (done < least) {
            least = done;
            j = k;
        }
    }
    if (j < 0) return null;
    const order = [];
    for (let set = size - 1; j >= 0;) {
        order.unshift(inner[j]);
        const before = from[set * m + j];
        set &= ~(1 << j);
        j = before;
    }
    return order;
}

// Some first orders, each bettered by moving short runs and turning long ones round;
// then the best one shaken and bettered again while there is effort left.
function search(inner, { n, c, closes, walk, effort, roll }) {
    if (inner.length < 2) return inner.slice();
    let left = effort;
    const m = inner.length, score = (o) => {
        left -= m;
        return walk(o).score;
    };
    const better = (start) => {
        let order = start, now = score(order);
        const take = (next) => {
            const s = score(next);
            if (!(s < now - 1e-7)) return false;
            order = next;
            now = s;
            return true;
        };
        for (let again = true; again && left > 0;) {
            again = false;
            for (let size = 1; size <= 3 && size < m; size++) {
                for (let i = 0; i + size <= m; i++) {
                    for (let to = 0; to <= m - size && left > 0; to++) {
                        const run = order.slice(i, i + size), rest = [...order.slice(0, i), ...order.slice(i + size)];
                        if (to !== i && take([...rest.slice(0, to), ...run, ...rest.slice(to)])) again = true;
                        else if (size > 1 && take([...rest.slice(0, to), ...run.reverse(), ...rest.slice(to)])) again = true;
                    }
                }
            }
            for (let i = 0; i + 1 < m; i++) {
                for (let j = i + 1; j < m && left > 0; j++) {
                    if (take([...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)])) again = true;
                }
            }
        }
        return [order, now];
    };
    const nearest = [], rest = new Set(inner);
    for (let at = 0; rest.size;) {
        let next = -1;
        for (const s of rest) if (next < 0 || c[at * n + s] < c[at * n + next]) next = s;
        nearest.push(next);
        rest.delete(next);
        at = next;
    }
    let [best, least] = better(nearest);
    if (inner.some((s) => closes[s] < Infinity)) {
        const [o, s] = better(inner.slice().sort((a, b) => closes[a] - closes[b]));
        if (s < least) [best, least] = [o, s];
    }
    while (left > 0 && m > 3) {
        const cuts = [0, 0, 0].map(() => Math.floor(roll() * (m + 1))).sort((a, b) => a - b);
        const [o, s] = better([...best.slice(0, cuts[0]), ...best.slice(cuts[1], cuts[2]), ...best.slice(cuts[0], cuts[1]), ...best.slice(cuts[2])]);
        if (s < least - 1e-7) [best, least] = [o, s];
    }
    return best;
}

/** What an answer of `bestOrder` says, a line for each stop. */
export function sayOrder(answer, names = []) {
    return answer.visits.map((v) => `${clock(v.arrive)} ${names[v.stop] || `stop ${v.stop}`}${v.begin > v.arrive ? `, waits ${span(v.begin - v.arrive)}` : ''}${v.late ? `, ${span(v.late)} late` : ''}`);
}
