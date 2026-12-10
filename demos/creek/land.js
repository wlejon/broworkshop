// land.js — the creek's shape: the channel it has cut, the gravel bar on its
// inner side, the bank on its outer, the glen it runs in. Metres, +Y up,
// the water's surface at y = 0, flowing toward +Z.
import { carve } from "/app/carve.js";

const hash = (x, y, z) => {
    let a = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 873293251);
    a = Math.imul(a ^ (a >>> 13), 1274126177);
    return ((a ^ (a >>> 16)) >>> 0) / 4294967296;
};

/** Value noise, -1..1. */
export function noise(x, y, z) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    let u = x - i, v = y - j, w = z - k;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
    const a = hash(i, j, k), b = hash(i + 1, j, k), c = hash(i, j + 1, k), d = hash(i + 1, j + 1, k);
    const e = hash(i, j, k + 1), f = hash(i + 1, j, k + 1), g = hash(i, j + 1, k + 1), h = hash(i + 1, j + 1, k + 1);
    const p = (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
    const q = (e + (f - e) * u) * (1 - v) + (g + (h - g) * u) * v;
    return (p + (q - p) * w) * 2 - 1;
}

export function random(seed) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 2246822519);
        return ((t ^ (t >>> 13)) >>> 0) / 4294967296;
    };
}

export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The channel's middle at z, and its half width. */
export const middle = (z) => 1.1 * Math.sin(z * 0.23) + 0.5 * Math.sin(z * 0.61 + 1) + 9 * noise(z * 0.021, 0.5, 3.3) + 45 * noise(z * 0.0045, 6.5, 1.3);
export const halfWidth = (z) => 1.5 + 0.35 * noise(z * 0.4, 7.7, 0.3);

/** Signed distance (m) past the water's edge, by x: negative in the channel. */
export const pastEdge = (x, z) => Math.abs(x - middle(z)) - halfWidth(z);

// The stream cuts the outside of its bends: +x about the log, and by turns
// beyond. cutAt: how much the bank `side` m from the middle is the cut one
// (1) and not the bar (0); where they change sides it takes a few metres of
// the stream's length, however far out.
const cutting = (z) => 1 + (Math.min(1, Math.max(-1, 2.2 * Math.sin(z * 0.23))) - 1) * smooth(10, 17, Math.abs(z));
export const cutAt = (side, z) => smooth(-0.9, 0.9, Math.min(1, Math.max(-1, side)) * cutting(z));
/** How far the cut bank at z has slumped to a low shore, 0..1. */
export const slumpAt = (z) => smooth(-0.15, 0.4, noise(z * 0.19, 5.1, 2.2));

/** Where the fire is laid, on the bar, and how far about it is swept clear of stones. */
export const HEARTH = { x: middle(-1.1) - 2.55, z: -1.1, clear: 0.45 };

/** Where one first stands, and whether (x, z) is far enough from it for insects: they keep to the glen beyond. */
export const START = { x: middle(5.2) - 2.6, z: 5.2 }, INSECTS_FROM = 15;
export const insectsAt = (x, z) => Math.hypot(x - START.x, z - START.z) > INSECTS_FROM;

// The foot of the glen's sides, f metres out from the stream's flat: low
// spurs on a broad slope.
function foot(x, z, f, octaves = 6) {
    let gully = 0, amp = 1, k = 1 / 190;
    for (let o = 0; o < octaves; o++) {
        const n = noise(x * k + 11.3 * o, 4.4 + o, z * k - 7.1 * o);
        gully += amp * (1 - 2 * Math.abs(n));   // ridges: creased, not rolling
        amp *= 0.46;
        k *= 2.13;
    }
    return (smooth(0, 420, f) * 210 + smooth(0, 70, f) * 5) * (0.85 + 0.2 * gully) + smooth(2, 90, f) * 7 * gully;
}

/** How far out the land is carved (m, each way), and the glen's sides over it. */
export const REACH = 900;
const FOOT = [22, 75];      // from the foot's own shape to the worn land, m out
const sides = await carve(REACH, (x, z) => {
    const f = Math.abs(x - middle(z)) - halfWidth(z) - 5;
    if (f < FOOT[0]) return [foot(x, z, Math.max(0, f)), -1];
    // Past the crest it falls away to another glen.
    if (Math.abs(x) > REACH - 3) return [70 + 40 * noise(z / 160, 8.8, 1.1), -1];
    return [foot(x, z, f, 3), smooth(10, 150, f) * (1 - 0.8 * smooth(380, 560, f)) * (0.85 + 0.5 * noise(x / 210, 2.9, z / 210))];
});

/** What the worn land is like, place by place: carve.bk's k_tell; and its heights as land.bk reads them. */
export const { told, worn } = sides;

function hills(x, z, f) {
    const k = smooth(FOOT[0], FOOT[1], f);
    return (k < 1 ? (1 - k) * foot(x, z, f) : 0) + (k > 0 ? k * sides.at(x, z) : 0);
}

/** The land's height, without the scans' relief. */
export function landAt(x, z) {
    const side = x - middle(z), w = halfWidth(z), e = Math.abs(side) - w;
    if (e < 0) {
        const t = 1 + e / w;
        return -0.26 * (1 - t * t) - 0.05 * (1 - t) * noise(x * 1.1, 2.2, z * 1.1) + 0.02 * noise(x * 2.3, 5.5, z * 2.3);
    }
    // One bank is a bar of gravel, the other cut steep: sheer in places, and
    // in others slumped to a low shore (slumpAt), its line wandering. The
    // flat behind them is the same on both.
    const bar = 0.07 * e + 0.25 * smooth(2.5, 5, e), k = cutAt(side, z) * smooth(22, 10, e);
    let y = bar;
    if (k > 0) {
        const low = slumpAt(z), lumps = noise(z * 0.7, 3, 9);
        const e2 = e + smooth(0, 0.35, e) * (0.24 * noise(x * 0.8, 3.7, z * 1.1) + 0.055 * noise(x * 2.9, 8.1, z * 3.3));
        const bank = (0.66 - 0.3 * low) * (1 + 0.2 * lumps) * smooth(0.05, 0.75 + 1.85 * low + 0.3 * lumps, e2) + 0.05 * e;
        y += (bank - bar) * k;
        // The cut face is lumpy.
        const face = k * smooth(0, 0.25, e) * smooth(1.5, 0.9, e);
        if (face > 0) y += face * (0.05 * noise(x * 2.7, 7.7, z * 2.7) + 0.05 * noise(x * 6.5, 1.7, z * 6.5) + 0.025 * noise(x * 14, 2.9, z * 14));
    }
    if (e > 5) y += hills(x, z, e - 5);
    const rough = smooth(-0.2, 2, e);
    return y + rough * (0.11 * noise(x * 0.6, 3.1, z * 0.6) + 0.045 * noise(x * 1.9, 9.2, z * 1.9)) + 0.02 * noise(x * 2.3, 5.5, z * 2.3);
}

/** How much of the ground is soil (1) rather than gravel (0). */
export function soilAt(x, z) {
    const e = pastEdge(x, z), k = cutAt(x - middle(z), z), low = slumpAt(z);
    const from = 2.7 + (0.12 + 0.55 * low - 2.7) * k;
    return smooth(from, from + 1.3 - 0.8 * k, e + 0.7 * noise(x * 0.9, 1.4, z * 0.9) * (1 + (0.3 * low - 0.75) * k));
}

/** The land's slope: its rise over its run. */
export function slopeAt(x, z, d = 0.12) {
    return Math.hypot(landAt(x + d, z) - landAt(x - d, z), landAt(x, z + d) - landAt(x, z - d)) / (2 * d);
}

/** How thick the grass stands, 0..1: on soil, thin where it is steep or worn. */
export function grassAt(x, z, soil = soilAt(x, z), slope = slopeAt(x, z)) {
    const patch = 0.62 + 0.75 * noise(x * 0.45, 2.7, z * 0.45) + 0.3 * noise(x * 1.7, 6.1, z * 1.7);
    return smooth(0.55, 0.95, soil) * (1 - smooth(0.55, 0.85, slope)) * Math.min(1, Math.max(0.15, patch));
}
