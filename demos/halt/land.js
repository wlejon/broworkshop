// land.js — the halt's country: a single line down a shallow valley, the lane
// that goes over it on the level, fields either side and low hills behind
// them. Metres, +Y up; the top of the rail is y = 0, and the line runs along
// z through the platform, bending away past either end.
import { carve } from "/lib/nature/carve.js";
import { noise, random, smooth } from "/lib/nature/noise.js";

export { noise, random, smooth };

const mix = (a, b, t) => a + (b - a) * t;

/** The x of the line's middle at z: straight through the halt, then bending east to the north of it and west to the south. */
export function lineAt(z) {
    const a = Math.max(0, -z - 170), b = Math.max(0, z - 190);
    return a * a / 1500 - b * b / 1700;
}
/** How fast that changes: the tangent of the line's way from z's. */
export const turnAt = (z) => (z < 0 ? -2 * Math.max(0, -z - 170) / 1500 : -2 * Math.max(0, z - 190) / 1700);

/** The lane's middle: its z at x. It comes to the line square. */
export function laneAt(x) {
    const e = Math.abs(x) - 9, a = Math.max(0, e);
    return -66 + (x > 0 ? 1 : -0.7) * 0.0052 * a * a / (1 + 0.012 * a) + 5 * smooth(20, 70, e) * noise(x / 47, 3.7, 0.5);
}
export const LANE = 2.6;            // half its width (m)
/** The platform: where it begins and ends along the line, how far from the line's middle its edge is, how high and how wide it is. */
export const PLATFORM = { z0: -34, z1: 30, edge: 1.52, high: 0.92, wide: 5.2, ramp: 6.5 };
/** The path from the lane up to the platform's back. */
const YARD = { x: 11.5, half: 2.1 };

/** How far (x, z) is across the line from its middle, and how far from the lane's, and the yard path's. */
export const across = (x, z) => x - lineAt(z);
export const fromLane = (x, z) => Math.abs(z - laneAt(x));
export function fromPath(x, z) {
    // (Down from the lane, then in to the platform's back by the shelter.)
    const z1 = -9, down = Math.hypot(x - YARD.x, Math.max(0, z - z1, laneAt(YARD.x) - z)), along = Math.hypot(Math.max(0, x - YARD.x, 6.4 - x), z - z1);
    return Math.min(down, along);
}

/** How high the fields stand without the line or the lane in them. */
function field(x, z) {
    return 0.55 * noise(x / 61, 1.3, z / 61) + 0.22 * noise(x / 17, 4.3, z / 17) + 0.012 * x + 1.4 * smooth(20, 120, -x) + 0.3;
}

/** The line's own ground at u from its middle: the ballast to the sleepers' tops, its shoulders, the cess beside it and a ditch on the far side. */
function bed(u) {
    const a = Math.abs(u);
    return mix(-0.19, -0.62, smooth(1.72, 2.5, a)) - (u < 0 ? 0.42 * smooth(3.3, 4.0, a) * smooth(5.2, 4.4, a) : 0);
}

/** How much of the ground at (x, z) is the line's (1) and not the fields' (0). */
const lined = (u) => smooth(u > 0 ? 6.6 : 8.2, u > 0 ? 3.0 : 4.4, Math.abs(u));

function near(x, z) {
    const u = across(x, z), k = lined(u);
    let y = field(x, z);
    // The ground behind the platform is made up to it.
    const yard = smooth(PLATFORM.z0 - 16, PLATFORM.z0 - 2, z) * smooth(PLATFORM.z1 + 14, PLATFORM.z1, z) * smooth(2.0, 5.0, u) * smooth(26, 15, u);
    y = mix(y, 0.62 + 0.25 * (y - 0.3), yard);
    const path = smooth(3.4, 1.9, fromPath(x, z));
    y = mix(y, mix(0.05, 0.66, smooth(-50, -20, z)), 0.85 * path);
    y = mix(y, bed(u), k * (1 - yard));
    if (yard > 0 && k > 0) y = mix(y, bed(u), smooth(3.4, 2.4, u));
    // The lane comes up level with the rails.
    const d = fromLane(x, z), road = smooth(LANE + 1.9, LANE + 0.3, d), level = mix(0.35 * noise(x / 80, 8.8, 0.5) + 0.010 * x + 1.2 * smooth(20, 120, -x), -0.012, smooth(16, 5, Math.abs(u)));
    y = mix(y, level - 0.03 * smooth(0.4, LANE, d) - 0.10 * smooth(LANE, LANE + 0.5, d) * smooth(LANE + 1.5, LANE + 0.8, d), road);
    return y;
}

/** How far out the land is carved (m, each way). */
export const REACH = 900;
const FROM = [90, 190];     // from the fields to the worn land, m from the line
const hills = await carve(REACH, (x, z) => {
    const a = Math.abs(across(x, z));
    if (a < FROM[0]) return [near(x, z), -1];
    return [2 + smooth(70, 620, a) * (64 + 26 * noise(x / 290, 3.3, z / 290) + 8 * noise(x / 95, 5.3, z / 95)), smooth(150, 520, a) * (0.06 + 0.04 * noise(x / 260, 2.9, z / 260))];
// (Old, soft country: its soil has crept level and rounded its hills between the cuts.)
}, { creep: 6 });

/** What the worn land is like, place by place: carve.bk's k_tell; and its heights as land.bk reads them. */
export const { told, worn } = hills;

/** The land's height, without the scans' relief. */
export function landAt(x, z) {
    const a = Math.abs(across(x, z)), k = smooth(FROM[0], FROM[1], a);
    let y = k < 1 ? (1 - k) * near(x, z) : 0;
    if (k > 0) y += k * hills.at(x, z);
    return y;
}

/** The ballast, the lane, the path: how much of the ground at (x, z) is each, 0 to 1. */
export function laid(x, z) {
    const u = across(x, z), lane = smooth(LANE + 0.12, LANE - 0.12, fromLane(x, z));
    const path = smooth(2.2, 1.7, fromPath(x, z) + 0.25 * noise(x / 0.9, 2.1, z / 0.9)) * (1 - lane);
    return { ballast: smooth(3.15, 2.5, Math.abs(u) + 0.25 * noise(x / 0.7, 3.1, z / 0.7)) * (1 - lane), lane, path };
}

/** How much of the ground is held by soil (1) and not laid with something (0). */
export function soilAt(x, z) {
    const { ballast, lane, path } = laid(x, z);
    return Math.max(0, 1 - ballast - lane - path);
}

/** The land's slope: its rise over its run. */
export function slopeAt(x, z, d = 0.12) {
    return Math.hypot(landAt(x + d, z) - landAt(x - d, z), landAt(x, z + d) - landAt(x, z - d)) / (2 * d);
}

/** How thick the grass stands, 0..1. */
export function grassAt(x, z, soil = soilAt(x, z), slope = slopeAt(x, z)) {
    const u = across(x, z), on = smooth(PLATFORM.edge + PLATFORM.wide + 0.4, PLATFORM.edge + PLATFORM.wide, u) * smooth(PLATFORM.edge - 0.1, PLATFORM.edge, u) * smooth(PLATFORM.z0 - 0.3, PLATFORM.z0, z) * smooth(PLATFORM.z1 + 0.3, PLATFORM.z1, z);
    return soil * soil * (1 - smooth(0.9, 1.4, slope)) * (1 - on);
}
