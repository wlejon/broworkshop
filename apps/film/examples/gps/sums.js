// sums.js — the numbers of "How GPS knows where you are": distances from times, a place from distances, and what relativity does to
// a clock in orbit. Metres and seconds, where nothing else is said.

export const LIGHT = 299792458;
/** The earth's pull (GM), its mean radius, and half the length of a GPS satellite's orbit. */
export const PULL = 3.986004418e14, EARTH = 6371000, ORBIT = 26561750;
/** The potential at sea level, with what the earth's turning adds: all clocks there tick alike. */
const SEA = 62636853.4, DAY = 86400;

/** How fast a satellite goes. */
export const speed = Math.sqrt(PULL / ORBIT);
/** Microseconds a day that its clock loses by its speed, that it gains by being high up, and both together. */
export const slower = speed ** 2 / 2 / LIGHT ** 2 * DAY * 1e6;
export const faster = (SEA - PULL / ORBIT) / LIGHT ** 2 * DAY * 1e6;
export const together = faster - slower;
/** Metres that light goes in what a clock gains in a day. */
export const astray = together * 1e-6 * LIGHT;
/** The rate its clock is given on the ground, for it to be seen at 10.23 MHz from there once it is up: in hertz. */
export const NOMINAL = 10.23e6, given = NOMINAL * (1 - together * 1e-6 / DAY);

/** From you to a satellite that stands `degrees` away from over your head, seen from the middle of the earth. */
export const distanceTo = (degrees) => Math.sqrt(EARTH ** 2 + ORBIT ** 2 - 2 * EARTH * ORBIT * Math.cos(degrees * Math.PI / 180));

// a x = b, by elimination.
function solve(a, b) {
    const n = b.length, m = a.map((row, i) => [...row, b[i]]);
    for (let i = 0; i < n; i++) {
        let best = i;
        for (let j = i + 1; j < n; j++) if (Math.abs(m[j][i]) > Math.abs(m[best][i])) best = j;
        [m[i], m[best]] = [m[best], m[i]];
        for (let j = 0; j < n; j++) if (j !== i) { const f = m[j][i] / m[i][i]; for (let k = i; k <= n; k++) m[j][k] -= f * m[i][k]; }
    }
    return m.map((row, i) => row[n] / row[i]);
}

/**
 * What a receiver does: from the places of satellites and the distances it believes, where it is and how wrong its clock is:
 * { at, clock }. In a plane it takes three satellites, in space four; with more it finds the best place for all.
 * Newton's way, from the middle of the earth at [0, 0, ...].
 */
export function placeFrom(satellites, distances) {
    const n = satellites[0].length;
    let at = Array(n).fill(0), late = 0;
    for (let i = 0; i < 20; i++) {
        const rows = satellites.map((s) => { const d = at.map((x, k) => x - s[k]), l = Math.hypot(...d); return { l, row: [...d.map((x) => x / l), 1] }; }), miss = distances.map((d, k) => d - rows[k].l - late);
        const square = Array.from({ length: n + 1 }, (_, a) => Array.from({ length: n + 1 }, (_q, b) => rows.reduce((s, r) => s + r.row[a] * r.row[b], 0))), step = solve(square, Array.from({ length: n + 1 }, (_, a) => rows.reduce((s, r, k) => s + r.row[a] * miss[k], 0)));
        at = at.map((x, k) => x + step[k]);
        late += step[n];
        if (Math.hypot(...step) < 1e-5) break;
    }
    return { at, clock: late / LIGHT };
}
