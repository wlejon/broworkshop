// sun.js: where the sun is, how light it is, and what the time of year does to the land.

const RAD = Math.PI / 180, DAY = 86400000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/**
 * The sun over a place at a moment (a Date or its milliseconds): `azimuth` in degrees
 * clockwise from north and `altitude` above the horizon, bent by the air near it. By
 * the low-precision formulas of the Astronomical Almanac: a hundredth of a degree from
 * 1950 to 2050.
 */
export function sunAt(when, [lon, lat]) {
    const n = Number(when) / DAY + 2440587.5 - 2451545;
    const g = (357.528 + 0.9856003 * n) * RAD, l = 280.46 + 0.9856474 * n;
    const along = (l + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, tilt = (23.439 - 4e-7 * n) * RAD;
    const rise = Math.atan2(Math.cos(tilt) * Math.sin(along), Math.cos(along)), decl = Math.asin(Math.sin(tilt) * Math.sin(along));
    const hour = (((18.697374558 + 24.06570982441908 * n) % 24) * 15 + lon) * RAD - rise, phi = lat * RAD;
    let altitude = Math.asin(Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(hour)) / RAD;
    const azimuth = Math.atan2(-Math.sin(hour) * Math.cos(decl), Math.cos(phi) * Math.sin(decl) - Math.sin(phi) * Math.cos(decl) * Math.cos(hour)) / RAD;
    if (altitude > -0.6) altitude += 1.02 / Math.tan((altitude + 10.3 / (altitude + 5.11)) * RAD) / 60;
    return { azimuth: (azimuth + 360) % 360, altitude };
}

/** The moment at which clocks by the sun's mean time at a longitude show a day ('2026-06-21') and hour (13.5). */
export const localTime = (day, hour, lon) => new Date(Date.parse(`${day}T00:00:00Z`) + (hour - lon / 15) * 3600000);

/** The direction light travels from there, in the scene's axes (x east, y up, z south). */
export function lightFrom({ azimuth, altitude }) {
    const a = azimuth * RAD, h = altitude * RAD;
    return [-Math.sin(a) * Math.cos(h), -Math.sin(h), Math.cos(a) * Math.cos(h)];
}

// Lux on level ground under a clear sky, by the sun's altitude.
const LUX = [[-18, 0.002], [-12, 0.02], [-9, 0.15], [-6, 3], [-3, 60], [0, 600], [3, 3000], [8, 11000], [15, 24000], [30, 57000], [50, 92000], [90, 125000]];
export function luxAt(altitude) {
    if (altitude <= LUX[0][0]) return LUX[0][1];
    const k = LUX.findIndex(([a]) => a >= altitude), [a, p] = LUX[k - 1], [b, q] = LUX[k];
    return Math.exp(Math.log(p) + (Math.log(q) - Math.log(p)) * (altitude - a) / (b - a));
}

/** The exposure (EV) for so much light on the ground, `stops` brighter than a hand-held meter has it. */
export const exposureFor = (lux, stops = 0) => Math.log2(lux / (1.2 * Math.PI)) - stops;

// How much brighter: grass and woods are dark, so by day the ground is lifted; night stays dark.
const STOPS = [[-90, -0.75], [-8, -0.75], [-3, 0], [3, 0.35], [12, 0.9], [25, 1.3], [90, 1.3]];
const SUN = 128000, MOON = 60;     // lux above the air: a moon of 0.25 would be lost in the frame's half floats
const GAIN = 36, HANDOVER = -10;   // twilight is brought up to meet it, and there it takes over (degrees)

/**
 * The light at a sun's altitude: whether a moon gives it, `power` (lux above the air), `ev`,
 * and the air it goes through. A low sun has the whole haze to redden it, by day it is clear.
 */
export function lightAt(altitude) {
    const moon = altitude < HANDOVER, gain = GAIN ** (1 - ease(HANDOVER, -3, altitude)), low = 1 - ease(3, 16, altitude);
    const power = moon ? MOON * (0.15 + 0.85 * ease(0, 5, HANDOVER - altitude)) : SUN * gain;
    const k = STOPS.findIndex(([a]) => a >= Math.max(altitude, -89)), [a, p] = STOPS[k - 1], [b, q] = STOPS[k];
    return { moon, power, ev: exposureFor(moon ? power * 0.5 : luxAt(altitude) * gain, p + (q - p) * (altitude - a) / (b - a)), rayleigh: moon ? 0.8 : 0.65 + 0.35 * low, turbidity: moon ? 1.6 : 2 + 5 * low };
}

/** The mean temperature by the sea on a day of the year, in degrees Celsius, for a middling climate at that latitude. */
export function warmth(when, lat) {
    const d = new Date(when), day = (Number(d) - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY, far = Math.abs(lat);
    const phase = 2 * Math.PI * ((day - 201) / 365.25 + (lat < 0 ? 0.5 : 0));
    return { now: 28 - 0.007 * far * far + 0.2 * far * Math.cos(phase), mean: 28 - 0.007 * far * far, swing: 0.2 * far, rising: Math.sin(phase) < 0 };
}

/**
 * What the year does there: `leaf` (0 bare to 1), `turn` (how far the leaves have
 * changed colour), `fresh` (spring's green), `dry` (how straw-coloured the grass is),
 * and `snow`, the metres above the sea from which it lies.
 */
export function yearAt(when, lat) {
    const { now, mean, swing, rising } = warmth(when, lat), seasons = swing > 3.5;
    return {
        leaf: !seasons ? 1 : rising ? ease(6, 11, now) : ease(4, 9, now),
        turn: seasons && !rising ? 1 - ease(8, 14, now) : 0,
        fresh: seasons && rising ? ease(5, 9, now) * (1 - ease(12, 17, now)) : 0,
        dry: seasons ? Math.max(1 - ease(3, 10, now), 0.35 * ease(17, 24, now)) : 0.3 * ease(20, 27, now),
        snow: Math.max(-200, (now + 1) / 0.0065),
        mean,
    };
}
