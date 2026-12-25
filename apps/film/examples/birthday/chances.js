// chances.js — the numbers of "The birthday problem", all worked out: how likely it is that nobody in
// a room shares a birthday, and a room of 23 in which two do.

export const DAYS = 365, ROOM = 23;

/** The chance that no two of n people share a birthday. */
export function nobody(n) {
    let p = 1;
    for (let i = 1; i < n; i++) p *= Math.max(0, DAYS - i) / DAYS;
    return p;
}
export const somebody = (n) => 1 - nobody(n);
export const pairsOf = (n) => n * (n - 1) / 2;

/** Numbers that look thrown, and are the same each time. */
export function thrown(seed) {
    let a = seed;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** A room of birthdays, 0 to 364, thrown until exactly two of them are the same: { days, pair: [i, j] }. */
export const BIRTHDAYS = (() => {
    for (let seed = 1; ; seed++) {
        const some = thrown(seed), days = Array.from({ length: ROOM }, () => Math.floor(some() * DAYS)), pairs = [];
        days.forEach((d, i) => { for (let j = 0; j < i; j++) if (days[j] === d) pairs.push([j, i]); });
        // Late enough in the room for the wait to be felt.
        if (pairs.length === 1 && pairs[0][1] > 17) return { days, pair: pairs[0] };
    }
})();

const MONTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** A day of the year as [month, day], both from 0. */
export function dateOf(day) {
    let m = 0;
    while (day >= MONTHS[m]) day -= MONTHS[m++];
    return [m, day];
}
export { MONTHS };
