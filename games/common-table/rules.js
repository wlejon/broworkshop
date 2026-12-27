// rules.js — a round at the common table, without a screen or a clock: the same
// seed and the same commands at the same ticks give the same round everywhere.
//
// Everybody plays at once. Pieces keep coming, one to each hand, faster and
// faster. Alone, the first hand to be empty ends the round and the others are
// left with the numbers they hold; together, all hands have to be empty before
// the bell. What does the hurrying is the bag, never another player.
import { PIECES, numberOf, kindOf, sorted, land, find } from '/lib/together/table.js';

export const TICKS = 60;                         // a second
export const HAND = 8, FULL = 10, BEGUN = 4;     // no more pieces come to a hand that is FULL
const FIRST = 0.115, LAST = 0.07;                // between two pieces, at the start and at the bell, as a share of the round

/** How computer players play: seconds between two looks, how many sets they take apart, how long they show a plan. */
export const LEVELS = {
    easy: { look: 16, deep: 1, show: 4 },
    even: { look: 9, deep: 2, show: 3 },
    sharp: { look: 4, deep: 3, show: 2 },
};

/** @param {Object} s with `rng`; gives 0..n-1 */
function chance(s, n) {
    s.rng = (s.rng + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s.rng ^ (s.rng >>> 15), s.rng | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) % n;
}

/**
 * @param {number} seed
 * @param {{ name: string, level?: 'easy'|'even'|'sharp' }[]} seats those with a level are played by the computer
 * @param {'race'|'together'} mode
 * @param {number} seconds how long it goes at the most
 */
export function begin(seed, seats, mode = 'race', seconds = 180) {
    const s = { rng: (seed * 2654435761 + 1) >>> 0, tick: 0, round: seconds * TICKS, mode, over: '', table: [], bag: Array.from({ length: PIECES }, (_, i) => i), next: Math.round(FIRST * seconds * TICKS),
        seats: seats.map((o, i) => ({ name: o.name, level: o.level || '', hand: [], plan: null, landAt: 0, lookAt: Math.round((2 + i * 0.8) * TICKS),
            laid: 0, landings: 0, best: 0, bestAt: 0, points: 0 })), news: [] };
    for (let i = s.bag.length - 1; i > 0; i--) { const j = chance(s, i + 1); [s.bag[i], s.bag[j]] = [s.bag[j], s.bag[i]]; }
    while (s.table.length < BEGUN) {
        const ids = [chance(s, s.bag.length), chance(s, s.bag.length), chance(s, s.bag.length)].map((i) => s.bag[i]);
        if (new Set(ids).size === 3 && kindOf(ids)) { s.table.push(sorted(ids)); s.bag = s.bag.filter((id) => !ids.includes(id)); }
    }
    for (const p of s.seats) p.hand = s.bag.splice(0, HAND);
    return s;
}

/** Between two pieces now, in ticks. */
export const pace = (s) => Math.round(s.round * (FIRST + (LAST - FIRST) * Math.min(1, s.tick / s.round)));
export const held = (p) => p.hand.reduce((n, id) => n + numberOf(id), 0);

/** Lays a player's plan. The answer is land()'s. */
export function lay(s, who, plan) {
    const p = s.seats[who];
    if (s.over) return { ok: false, why: 'over' };
    const r = land(s.table, p.hand, plan);
    if (!r.ok) return r;
    s.table = r.table;
    p.hand = r.hand;
    p.laid += r.laid.length;
    p.landings++;
    if (r.moved > p.best) { p.best = r.moved; p.bestAt = s.tick; }
    s.news.push({ who, laid: r.laid, moved: r.moved });
    if (s.mode === 'race' ? !p.hand.length : s.seats.every((o) => !o.hand.length)) finish(s, 'out');
    return r;
}

function finish(s, why) {
    s.over = why;
    for (const p of s.seats) { p.points = held(p); p.plan = null; }
}

/** One tick. `s.news` holds what landed in it; the caller empties it. */
export function step(s) {
    if (s.over) return;
    s.tick++;
    if (--s.next <= 0) {
        s.next = pace(s);
        // (Together, a hand that is empty stays empty: its player helps the others by remaking.)
        for (const p of s.seats) if (s.bag.length && p.hand.length < FULL && (s.mode === 'race' || p.hand.length)) p.hand.push(s.bag.pop());
    }
    for (let i = 0; i < s.seats.length && !s.over; i++) if (s.seats[i].level) think(s, i);
    if (!s.over && s.tick >= s.round) finish(s, 'bell');
}

function think(s, i) {
    const p = s.seats[i], how = LEVELS[p.level];
    if (p.plan && s.tick >= p.landAt) {
        lay(s, i, p.plan);           // it may have been overtaken: then it looks again
        p.plan = null;
        p.lookAt = s.tick + Math.round(how.look * TICKS * (0.6 + chance(s, 80) / 100));
    } else if (!p.plan && s.tick >= p.lookAt && p.hand.length) {
        const got = find(s.table, p.hand, { deep: how.deep, tries: 300 });
        if (got) { p.plan = got.plan; p.landAt = s.tick + Math.round((how.show + got.deep * 0.7) * TICKS); } else p.lookAt = s.tick + TICKS;
    }
}
