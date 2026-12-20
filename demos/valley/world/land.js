// land.js — the valley's shape: its stream, the bar and the cut bank along it,
// the flat and the hills' feet. Metres, +Y up, the water's surface at y = 0,
// flowing toward +Z. The stream's course is the valley's own (`bed`) moved
// aside and made broader where it has been (`course`); the valley's hills stay
// where they are, and others can be raised among them (`course` has them too).
// shaders/land.bk is the same on the GPU, line for line.
import { noise, smooth } from "/lib/nature/noise.js";
import { hills, hillsAt } from "/app/world/hills.js";
import { createRange, isRange } from "/app/world/range.js";

/** How far the stream may be moved from its bed (m), all its moves together. */
export const FARTHEST = 12;
/** How many moves a course may be made of. */
export const MOST = 24;
/** How far out the land goes, each way (m). */
export const REACH = 900;

const mix = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Where the stream ran before anyone moved it: its middle at z. */
export const bed = (z) => 1.1 * Math.sin(z * 0.23) + 0.5 * Math.sin(z * 0.61 + 1) + 9 * noise(z * 0.021, 0.5, 3.3) + 45 * noise(z * 0.0045, 6.5, 1.3);

/** The broadest the stream can be made (m, bank to bank), and the highest a hill can be raised. */
export const BROADEST = 18, HIGHEST = 150;

/**
 * What is wrong with a course, or null: [{ z, wide, by, broad }], by so many
 * metres at z and so much broader to each side (0 if not given), easing off
 * over `wide` each way; and, among them, hills: { x, z, wide, high }, so high
 * in their middle and gone `wide` m from it.
 */
export function wrongWith(course) {
    if (isRange(course)) return course.length > 1 ? 'the ground of the chamber stays as it is' : null;
    if (!Array.isArray(course) || course.length > MOST) return `a course is a list of at most ${MOST} moves and hills`;
    const moves = course.filter((m) => m?.high === undefined);
    for (const { x, z, wide, high } of course.filter((m) => m?.high !== undefined)) {
        if (![x, z, wide, high].every(Number.isFinite)) return 'a hill is { x, z, wide, high }, all numbers';
        if (high < 0.5 || high > HIGHEST) return `a hill is 0.5 to ${HIGHEST} m high, not ${high.toFixed(1)}`;
        if (wide < Math.max(4, 0.8 * high) || wide > 300) return `a hill ${high.toFixed(0)} m high reaches from ${Math.max(4, 0.8 * high).toFixed(0)} to 300 m from its middle, not ${wide.toFixed(0)}`;
        if (Math.abs(x) > 560 || Math.abs(z) > 560) return 'a hill is raised only within 560 m';
    }
    for (const m of moves) {
        const { broad = 0 } = m ?? {};
        if (![m?.z, m?.wide, m?.by, broad].every(Number.isFinite)) return 'a move is { z, wide, by, broad }, all numbers';
        // (Steeper across than this and the stream would fold back on itself; what is only made broader can be so from end to end.)
        const most = m.by ? 200 : 4000;
        if (m.wide < 1.8 * Math.abs(m.by) || m.wide < 8 || m.wide > most) return `a move of ${m.by.toFixed(1)} m needs from ${Math.max(8, 1.8 * Math.abs(m.by)).toFixed(0)} to ${most} m to ease off over`;
        if (Math.abs(m.z) > 400) return 'the stream is moved only within 400 m';
    }
    for (const { z, wide } of moves) for (let i = -8; i <= 8; i++) {
        const at = z + wide * i / 8, off = shiftOf(course, at), broad = broadOf(course, at);
        if (Math.abs(off) > FARTHEST) return `that puts the stream ${Math.abs(off).toFixed(1)} m from its bed, and ${FARTHEST} is the farthest`;
        if (broad < -1 || broad > BROADEST / 2 - 1.5) return `that makes the stream ${(3 + 2 * broad).toFixed(1)} m wide; it goes from 1 to ${BROADEST}`;
    }
    return null;
}

const eased = (m, z) => { const t = (z - m.z) / m.wide; return t > -1 && t < 1 ? (1 - t * t) * (1 - t * t) : 0; };
/** How far aside of its bed the course has the stream at z (m, +x). */
export function shiftOf(course, z) {
    let by = 0;
    for (const m of course) if (m.by) by += m.by * eased(m, z);
    return by;
}
/** How much broader it has it there, to each side (m). */
export function broadOf(course, z) {
    let by = 0;
    for (const m of course) if (m.broad) by += m.broad * eased(m, z);
    return by;
}
/** How much higher the land is at (x, z) for the hills that were raised: each comes to a top, with spurs and gullies down its sides. */
export function raisedAt(course, x, z) {
    let y = 0;
    for (const m of course) {
        if (m.high === undefined) continue;
        const t = Math.hypot(x - m.x, z - m.z) / m.wide;
        if (t >= 1) continue;
        let gully = 0, amp = 1, k = 2.2 / m.wide;
        for (let o = 0; o < 5; o++) {
            gully += amp * (1 - 2 * Math.abs(noise(x * k + 5.7 * o, 2.2 + o, z * k - 3.1 * o)));
            amp *= 0.5;
            k *= 2.07;
        }
        y += m.high * (1 - t) * (1 - t) * (1 + t) * (0.76 + 0.2 * gully);
    }
    return y;
}

const f = (v) => v.toFixed(4);
/** The course as land.bk's module `course`. */
export const courseModule = (course) => `// The stream's course and the hills raised by hand (land.js).
module course;

import landform;

fn eased(z: f32, at: f32, wide: f32) -> f32 {
    let t = clamp((z - at) / wide, -1.0, 1.0);
    return (1.0 - t * t) * (1.0 - t * t);
}

fn hill(x: f32, z: f32, at: vec2<f32>, wide: f32, high: f32) -> f32 {
    let t = length(vec2<f32>(x, z) - at) / wide;
    if (t >= 1.0) { return 0.0; }
    var gully: f32 = 0.0;
    var amp: f32 = 1.0;
    var k: f32 = 2.2 / wide;
    for (var o: i32 = 0; o < 5; o += 1) {
        gully += amp * (1.0 - 2.0 * abs(landform::noise(x * k + 5.7 * (o as f32), 2.2 + (o as f32), z * k - 3.1 * (o as f32))));
        amp *= 0.5;
        k *= 2.07;
    }
    return high * (1.0 - t) * (1.0 - t) * (1.0 + t) * (0.76 + 0.2 * gully);
}

pub fn shift(z: f32) -> f32 {
    return 0.0 * z${course.filter((m) => m.by).map((m) => `\n        + (${f(m.by)}) * eased(z, ${f(m.z)}, ${f(m.wide)})`).join('')};
}

pub fn broader(z: f32) -> f32 {
    return 0.0 * z${course.filter((m) => m.broad).map((m) => `\n        + (${f(m.broad)}) * eased(z, ${f(m.z)}, ${f(m.wide)})`).join('')};
}

pub fn raised(x: f32, z: f32) -> f32 {
    return 0.0 * (x + z)${course.filter((m) => m.high !== undefined).map((m) => `\n        + hill(x, z, vec2<f32>(${f(m.x)}, ${f(m.z)}), ${f(m.wide)}, ${f(m.high)})`).join('')};
}
`;

// The hills' feet, f metres out from the flat: low spurs on a broad slope.
export function foot(x, z, f, octaves = 6) {
    let gully = 0, amp = 1, k = 1 / 190;
    for (let o = 0; o < octaves; o++) {
        gully += amp * (1 - 2 * Math.abs(noise(x * k + 11.3 * o, 4.4 + o, z * k - 7.1 * o)));
        amp *= 0.46;
        k *= 2.13;
    }
    return (smooth(0, 420, f) * 210 + smooth(0, 70, f) * 5) * (0.85 + 0.2 * gully) + smooth(2, 90, f) * 7 * gully;
}

/** m out from the flat: from the hills' feet to the worn land past them. */
export const FOOT = [22, 75];

/**
 * The land the stream makes by `course`, or the chamber's ground (range.js).
 * `sides(x, z)` is the height of the worn hills (hills.js's, once they are
 * there); null, the feet go on up.
 */
export function createLand(course = [], sides = hills() && hillsAt) {
    if (isRange(course)) return createRange();
    const halfWidth = (z) => Math.max(0.5, 1.5 + 0.35 * noise(z * 0.4, 7.7, 0.3) + broadOf(land.course, z));
    // Which side the stream cuts, the outside of its bends: 1 the +x one, -1 the other.
    const cutting = (z) => clamp(2.2 * Math.sin(z * 0.23), -1, 1);
    const cutAt = (side, z) => smooth(-0.9, 0.9, clamp(side, -1, 1) * cutting(z));
    const slumpAt = (z) => smooth(-0.15, 0.4, noise(z * 0.19, 5.1, 2.2));
    const high = (x, z, f) => {
        const k = sides ? smooth(FOOT[0], FOOT[1], f) : 0;
        return (k < 1 ? (1 - k) * foot(x, z, f) : 0) + (k > 0 ? k * sides(x, z) : 0);
    };
    const land = {
        course,
        halfWidth,
        /** The stream's middle at z. */
        middle: (z) => bed(z) + shiftOf(land.course, z),
        /** Signed distance (m) past the water's edge, by x: negative in the stream. */
        pastEdge: (x, z) => Math.abs(x - land.middle(z)) - halfWidth(z),
        /** Which way the cut bank lies from the middle (+1, -1), and the x of its crest. */
        outward: (z) => (cutting(z) >= 0 ? 1 : -1),
        lip: (z) => land.middle(z) + land.outward(z) * (halfWidth(z) + 0.7),
        landAt(x, z) {
            const side = x - land.middle(z), w = halfWidth(z), e = Math.abs(side) - w;
            if (e < 0) {
                const t = 1 + e / w;
                return -(0.26 + 0.12 * Math.max(0, broadOf(land.course, z))) * (1 - t * t) - 0.05 * (1 - t) * noise(x * 1.1, 2.2, z * 1.1) + 0.02 * noise(x * 2.3, 5.5, z * 2.3);
            }
            const bar = 0.07 * e + 0.25 * smooth(2.5, 5, e), k = cutAt(side, z) * smooth(22, 10, e);
            let y = bar;
            if (k > 0) {
                const low = slumpAt(z), lumps = noise(z * 0.7, 3, 9);
                const e2 = e + smooth(0, 0.35, e) * (0.24 * noise(x * 0.8, 3.7, z * 1.1) + 0.055 * noise(x * 2.9, 8.1, z * 3.3));
                y += ((0.66 - 0.3 * low) * (1 + 0.2 * lumps) * smooth(0.05, 0.75 + 1.85 * low + 0.3 * lumps, e2) + 0.05 * e - bar) * k;
                const face = k * smooth(0, 0.25, e) * smooth(1.5, 0.9, e);
                if (face > 0) y += face * (0.05 * noise(x * 2.7, 7.7, z * 2.7) + 0.05 * noise(x * 6.5, 1.7, z * 6.5));
            }
            if (e > 5) y += high(x, z, e - 5);
            // (The stream keeps its way between the hills that are raised.)
            y += raisedAt(land.course, x, z) * smooth(0.5, 9, e);
            return y + smooth(-0.2, 2, e) * (0.11 * noise(x * 0.6, 3.1, z * 0.6) + 0.045 * noise(x * 1.9, 9.2, z * 1.9)) + 0.02 * noise(x * 2.3, 5.5, z * 2.3);
        },
        /** How much of the ground is soil (1) rather than gravel (0). */
        soilAt(x, z) {
            const k = cutAt(x - land.middle(z), z), low = slumpAt(z), from = mix(2.7, 0.12 + 0.55 * low, k);
            return smooth(from, from + mix(1.3, 0.5, k), land.pastEdge(x, z) + 0.7 * noise(x * 0.9, 1.4, z * 0.9) * mix(1, 0.25 + 0.3 * low, k));
        },
        /** The land's slope: its rise over its run. */
        slopeAt: (x, z, d = 0.12) => Math.hypot(land.landAt(x + d, z) - land.landAt(x - d, z), land.landAt(x, z + d) - land.landAt(x, z - d)) / (2 * d),
        /** How thick grass would stand there if left alone, 0..1: on soil, thin where it is steep or worn. */
        grassAt(x, z, soil = land.soilAt(x, z), slope = land.slopeAt(x, z)) {
            const patch = 0.72 + 0.6 * noise(x * 0.45, 2.7, z * 0.45) + 0.3 * noise(x * 1.7, 6.1, z * 1.7);
            return smooth(0.55, 0.95, soil) * (1 - smooth(0.55, 0.85, slope)) * clamp(patch, 0.15, 1);
        },
    };
    return land;
}

/**
 * The meadow as the world keeps it: cells along the stream's bed, whose grass
 * is a number each. (They lie by the bed, not the stream: the ground under
 * them does not go with the water.)
 */
export const MEADOW = { across: 64, along: 224, cell: 1.25 };
const { across: ACROSS, along: ALONG, cell: CELL } = MEADOW;

/** The x and z of cell (i, j)'s middle, and where (x, z) is among the cells. */
export const cellAt = (i, j) => { const z = (j + 0.5 - ALONG / 2) * CELL; return [bed(z) + (i + 0.5 - ACROSS / 2) * CELL, z]; };
export const cellOf = (x, z) => [(x - bed(z)) / CELL + ACROSS / 2 - 0.5, z / CELL + ALONG / 2 - 0.5];

/** The index of the cell (x, z) is in, -1 off the meadow. */
export function cellUnder(x, z) {
    const [u, v] = cellOf(x, z), i = Math.round(u), j = Math.round(v);
    return i < 0 || j < 0 || i >= ACROSS || j >= ALONG ? -1 : j * ACROSS + i;
}
