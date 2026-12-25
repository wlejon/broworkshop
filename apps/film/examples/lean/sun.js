// sun.js — where the sun is, and how long it is up. The orbit is taken as a circle and the
// sun as a point, without the air's bending: right to a few minutes in the length of a day.

const RAD = Math.PI / 180;

/** How far the Earth's axis leans, in degrees. */
export const LEAN = 23.44;

export const JUNE = 172, DECEMBER = 355, YEAR = 365;

/** The sun's angle north of the equator on a day of the year, 1 being the first of January. In radians. */
export const declination = (day) => Math.asin(-Math.sin(LEAN * RAD) * Math.cos(2 * Math.PI * (day + 10) / YEAR));

/** Hours from sunrise to sunset at a latitude in degrees. */
export function daylight(latitude, decl) {
    const x = -Math.tan(latitude * RAD) * Math.tan(decl);
    return x >= 1 ? 0 : x <= -1 ? 24 : 24 / Math.PI * Math.acos(x);
}

/** Towards the sun at an hour of a day: [east, up, south], of length 1. */
export function sunAt(latitude, decl, hour) {
    const h = (hour - 12) * 15 * RAD, l = latitude * RAD;
    return [
        -Math.cos(decl) * Math.sin(h),
        Math.sin(l) * Math.sin(decl) + Math.cos(l) * Math.cos(decl) * Math.cos(h),
        Math.sin(l) * Math.cos(decl) * Math.cos(h) - Math.cos(l) * Math.sin(decl),
    ];
}

/** The same as degrees along the horizon from south, west being more, and degrees over it. */
export function skyAt(latitude, decl, hour) {
    const [e, u, s] = sunAt(latitude, decl, hour);
    return [Math.atan2(-e, s) / RAD, Math.asin(u) / RAD];
}

// A short day is blue, a long one gold, one of twelve hours neither.
const STOPS = [[4, [45, 92, 190]], [12, [138, 143, 156]], [20, [255, 186, 66]]];

/** The colour of a day of so many hours: [r, g, b], 0..255. */
export function colourOf(hours) {
    const h = Math.max(4, Math.min(20, hours)), [a, b] = h < 12 ? STOPS : STOPS.slice(1), u = (h - a[0]) / 8;
    return a[1].map((v, i) => v + (b[1][i] - v) * u);
}

export const css = ([r, g, b], alpha = 1) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${alpha})`;

/** 16.49 as '16 h 29 min'. */
export function inWords(hours) {
    const m = Math.round(hours * 60);
    return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}

export const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** From 0 to 1 while `t` goes from `a` to `b`, gently at both ends. */
export function smooth(t, a, b) {
    const u = clamp01((t - a) / (b - a));
    return u * u * u * (u * (6 * u - 15) + 10);
}
