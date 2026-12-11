// land.js — the cove's shape: a beach between two headlands of bedded rock,
// its dunes, the turf behind them and the hills behind that. Metres, +Y up,
// the sea's still surface at y = 0, the sea toward -Z.
import { carve } from "/lib/nature/carve.js";
import { noise, random, smooth } from "/lib/nature/noise.js";

export { noise, random, smooth };

const mix = (a, b, t) => a + (b - a) * t;

/** How far from the cove's middle u is, the nearer headland the closer. */
const out = (u) => (u > 0 ? u * 1.18 : -u);
/** The x the shore at (x, z) is drawn by: its heads are bitten into along their flanks. */
const drawn = (x, z) => x + 9 * noise(z / 23, 2.2, 0.5) + 3.5 * noise(z / 7.1, 8.8, 0.5);
const rocky = (u) => smooth(44, 62, out(u));
/** How far out its rock goes under the sea, `s` m inland: some tens of metres, in reefs, and sand past it. */
const reef = (s, x, z) => smooth(46, 16, 13 * noise(x / 17, 4.7, z / 17) + 5 * noise(x / 5.1, 9.7, z / 5.1) - s);
const rockyFrom = (s, x, z) => rocky(drawn(x, z)) * (s < 2 ? reef(s, x, z) : 1);
/** How much of the shore at (x, z) is headland (1) and not beach (0). */
export const rockyAt = (x, z) => rockyFrom(inland(x, z), x, z);

/** The z of the still sea's edge at u. */
function coast(u) {
    const a = out(u), r = rocky(u);
    return -78 * smooth(46, 88, a) + 30 * smooth(100, 190, a) * noise(u / 90, 0.7, 0.5)
        + r * (7 * noise(u / 17, 1.3, 0.5) + 2.8 * noise(u / 5.3, 7.7, 0.5)) + (1 - r) * 1.6 * noise(u / 21, 3.1, 0.5);
}

/** How far inland (x, z) is of the sea's edge, m: below 0 out at sea. */
export function inland(x, z) {
    // (The farther out, the more of the edge it is told by: near by a head is near, far out all the shore is.)
    const u = drawn(x, z), d = z - coast(u), e = Math.max(0.7, -0.6 * d), bend = (coast(u + e) - coast(u - e)) / (2 * e);
    return d / Math.sqrt(1 + bend * bend);
}

/** Rocks that stand in the sea: where, how broad, how high their tops are. */
export const STACKS = [[-40, -66, 4.6, 12.5], [-33.5, -72, 2.6, 4.2], [31, -34, 5.5, 0.35], [36.5, -41, 4, 1.0], [-47, -50, 3.5, 0.7]];

function beach(s, x, z) {
    if (s < 0) {
        const bar = Math.exp(-(((s + 31) / 9) ** 2)) * (0.22 + 0.3 * noise(x / 23, 5.2, 0.5));
        return -Math.min(4.5, 0.17 * (Math.pow(1.5 - s, 2 / 3) - 1.3104)) + bar - 6 * smooth(-48, -125, s);
    }
    const berm = 1.15 * (1 - Math.exp(-s * 0.085)), back = smooth(21, 37, s);
    const dunes = back * (2.5 + 1.5 * noise(x / 15, 2.6, z / 15) + 0.9 * noise(x / 6.1, 8.2, z / 6.1)) + 0.35 * smooth(18, 24, s) * noise(x / 4.3, 6.4, z / 4.3);
    return berm + dunes + smooth(40, 70, s) * 2.5 + 0.03 * Math.max(0, s - 40);
}

function headland(s0, x, z, r) {
    const s = s0 + 1.7 * noise(x / 6.5, 4.4, z / 6.5) + 0.6 * noise(x / 2.1, 9.4, z / 2.1);
    const tall = 15 + 5 * noise(x / 37, 0.4, z / 60), up = smooth(4.5, 11.5, s);
    const shelf = (0.8 * noise(x / 3.7, 3.3, z / 3.7) + 0.4 * noise(x / 1.4, 5.3, z / 1.4)) * smooth(-45, -8, s) * (1 - up);
    const y = -0.5 - 4 * smooth(-3, -42, s) - 6 * smooth(-35, -85, s) + 1.5 * smooth(-2, 4.5, s) + tall * up + 0.07 * Math.min(120, Math.max(0, s - 11));
    // Its beds weather back by turns, and leave ledges where no sand lies on them.
    return y + shelf + 0.15 * smooth(0.75, 1, r) * up * (1 - smooth(11, 15, s)) * Math.sin(6.2832 * y / 1.15 + 2.5 * noise(x / 11, 7.1, z / 11));
}

/** The shore as the sea has made it, `s` m inland. */
function shoreAt(s, x, z) {
    const r = rockyFrom(s, x, z);
    let y = r <= 0 ? beach(s, x, z) : r >= 1 ? headland(s, x, z, r) : mix(beach(s, x, z), headland(s, x, z, r), r);
    // (Past the heads the bed goes down out of sight.)
    y -= 14 * smooth(-85, -185, z);
    for (const [cx, cz, wide, top] of STACKS) {
        const d = Math.hypot(x - cx, z - cz);
        if (d > 2.2 * wide) continue;
        const e = d / wide + 0.22 * noise(x / 2.7, 1.9, z / 2.7) + 0.1 * noise(x / 0.9, 4.1, z / 0.9), high = top + 4.5;
        const rise = -4.5 + high * (1 - smooth(0.55, 1.25, e)) + 0.12 * Math.sin(6.2832 * (top > 3 ? high * (1 - smooth(0.55, 1.25, e)) : 0) / 1.15);
        y = Math.max(y, rise + 0.3 * noise(x / 1.3, 6.1, z / 1.3));
    }
    return y;
}

/** How far out the land is carved (m, each way). */
export const REACH = 1200;
const FROM = [70, 150];     // from the shore's own shape to the worn land, m inland
const hills = await carve(REACH, (x, z) => {
    const s = inland(x, z);
    if (s < FROM[0]) return [shoreAt(Math.max(-60, s), x, z), -1];
    const back = mix(6, 22, rockyAt(x, z));
    // (Old hills, low and round: what they rise by in all is little over what their streams take.)
    return [back + smooth(60, 800, s) * (62 + 26 * noise(x / 310, 3.3, z / 310) + 8 * noise(x / 95, 5.3, z / 95)), smooth(110, 520, s) * (0.07 + 0.05 * noise(x / 260, 2.9, z / 260))];
});

/** What the worn land is like, place by place: carve.bk's k_tell; and its heights as land.bk reads them. */
export const { told, worn } = hills;

/** The land's height, without the scans' relief. */
export function landAt(x, z) {
    const s = inland(x, z), k = smooth(FROM[0], FROM[1], s);
    let y = k < 1 ? (1 - k) * shoreAt(s, x, z) : 0;
    if (k > 0) y += k * hills.at(x, z);
    return y + smooth(16, 30, s) * (0.12 * noise(x * 0.6, 3.1, z * 0.6) + 0.04 * noise(x * 1.9, 9.2, z * 1.9));
}

/** How much of the ground is held by soil (1) and not bare sand or rock (0). */
export function soilAt(x, z) {
    const s = inland(x, z), r = rockyAt(x, z), ragged = 5 * noise(x / 7.3, 1.4, z / 7.3) + 1.5 * noise(x / 1.9, 2.4, z / 1.9);
    return mix(smooth(34, 48, s + ragged), smooth(10.5, 13.5, s + 0.35 * ragged), r);
}

/** The land's slope: its rise over its run. */
export function slopeAt(x, z, d = 0.12) {
    return Math.hypot(landAt(x + d, z) - landAt(x - d, z), landAt(x, z + d) - landAt(x, z - d)) / (2 * d);
}

/** How thick the grass stands, 0..1: marram in clumps on the dunes, then turf. */
export function grassAt(x, z, soil = soilAt(x, z), slope = slopeAt(x, z)) {
    const s = inland(x, z), clump = noise(x / 2.3, 2.7, z / 2.3) + 0.6 * noise(x / 0.9, 6.1, z / 0.9);
    const marram = (1 - rockyAt(x, z)) * smooth(19, 30, s) * smooth(-0.05, 0.5, clump + 0.5 * smooth(24, 40, s));
    return Math.max(marram * (1 - soil), soil * (1 - smooth(0.7, 1.1, slope)));
}
