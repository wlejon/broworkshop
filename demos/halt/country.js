// country.js — what lies round the halt: hedges along the lane and between
// the fields, with trees grown up in them, and the few houses whose windows
// are seen over them at night.
import { board, oblong, plate, put, turned } from "/lib/nature/made.js";
import { growHedges, hedgeAlong } from "/lib/nature/hedges.js";
import { LANE, across, fromLane, landAt, laneAt, lineAt, noise, random } from "/app/land.js";

/** The houses: the x and z of each one's middle, which way it faces, its walls, whether it is a broad one. */
const HOUSES = [
    { x: -47, z: laneAt(-47) - 11, yaw: 0.10, walls: 'wash', wide: 9.4 },
    { x: 64, z: laneAt(64) + 13, yaw: Math.PI - 0.25, walls: 'brick', wide: 8.2 },
    { x: -178, z: laneAt(-178) - 16, yaw: 0.3, walls: 'wash', wide: 11 },
    { x: 205, z: 70, yaw: -2.0, walls: 'wash', wide: 10.5 },
    { x: -150, z: 148, yaw: 1.9, walls: 'brick', wide: 9 },
];
/** Whether (x, z) is within r m of a house. */
export const byHouse =(x, z, r) => HOUSES.some((h) => Math.hypot(h.x - x, h.z - z) < r);

/** Where the fields' hedges run: lines of [x, z]. */
function lines() {
    const out = [], wander = (u, v) => 2.6 * noise(u / 31, 5.5, v / 31);
    // Along the lane on either side of it, from past the line's own fences.
    for (const s of [-1, 1]) for (const d of [-1, 1]) {
        const line = [];
        for (let a = 12.5; a <= 430; a += 4) line.push([s * a, laneAt(s * a) + d * (LANE + 2.3 + 0.35 * noise(a / 9, d, s))]);
        out.push(line);
    }
    // Away from the line across the fields, and along them at a distance from it.
    for (const [z, from, to] of [[62, 12, 330], [168, 12, 380], [-182, 12, 360], [-300, 12, 380], [300, 12, 380], [40, -12, -340], [142, -12, -380], [-168, -12, -360], [-290, -12, -380], [262, -12, -380]]) {
        const line = [], s = Math.sign(to);
        for (let u = Math.abs(from); u <= Math.abs(to); u += 5) line.push([lineAt(z) + s * u, z + wander(u, z) + 0.06 * s * u]);
        out.push(line);
    }
    for (const [u, from, to] of [[112, -60, 62], [146, 66, 172], [128, -186, -72], [232, -60, 176], [250, -310, -186], [-98, -62, 42], [-126, 44, 146], [-118, -172, -74], [-224, -60, 146], [-236, -296, -170]]) {
        const line = [];
        for (let z = from; z <= to; z += 5) line.push([lineAt(z) + u + wander(z, u), z + 0.06 * u]);
        out.push(line);
    }
    return out;
}

/** Hedges and trees: { nodes, trees }. */
export async function createHedges(scene, scans) {
    const rnd = random(3021), hedges = [], trees = [];
    for (const [k, line] of lines().entries()) {
        const lane = k < 4, tall = (x, z) => (lane ? 1.45 : 1.75) * (1 + 0.28 * noise(x / 14, 2.2 + k, z / 14));
        const gate = line[Math.floor((0.2 + 0.5 * rnd()) * line.length)];
        // (Open at a gate, at the line's own fences, the lane and the houses; and a gap here and there where it has died.)
        const open = (x, z) => Math.hypot(x - gate[0], z - gate[1]) < 2.2 || Math.abs(across(x, z)) < 10.5 || (!lane && fromLane(x, z) < LANE + 3.4) || byHouse(x, z, lane ? 5.5 : 12) || noise(x / 6, 7.7, z / 6) > 0.62;
        hedges.push(...hedgeAlong(line, tall, landAt, open));
        let last = -20;
        for (const [i, [x, z]] of line.entries()) {
            const far = i * 5;
            if (far - last < 22 || rnd() > 0.16 || Math.abs(across(x, z)) < 17 || byHouse(x, z, 11) || (lane && Math.abs(x) < 24)) continue;
            last = far;
            trees.push([x, landAt(x, z), z, 10 + 7 * rnd()]);
        }
    }
    // Some by the halt itself, and by the houses.
    for (const [x, z, h] of [[21, -47, 13], [-21, -47.5, 14.5], [24, 33, 15], [-24, 24, 13.5], [-57, -92, 14], [-37, -93, 11], [74, -22, 13], [-190, -112, 15], [214, 80, 14], [-160, 154, 13]]) trees.push([x, landAt(x, z), z, h]);
    return { nodes: await growHedges(scene, { hedges, trees, bark: scans.bark, rnd }), trees, hedges };
}

/** A house by the lane: walls, a roof of slates, a chimney at either end, its windows lit or not. */
function house(stuff, lights, { x, z, yaw, walls, wide: W }, n) {
    const y = landAt(x, z), here = stuff.place([x, y, z], yaw), D = 5.6, T = 4.3, R = 6.9, half = W / 2, rnd = random(88 + n);
    const gable = [[-D / 2, -0.6], [D / 2, -0.6], [D / 2, T], [0, R], [-D / 2, T]];
    const ups = [-0.32, 0.32].map((f) => [f * W, 3.35, 0.95, 1.05]), downs = [-0.30, 0.30].map((f) => [f * W, 1.45, 1.25, 1.25]), holes = [...ups, [0, 3.35, 0.7, 1.05], ...downs];
    const face = [[-half, -0.6], [-0.5, -0.6], [-0.5, 2.1], [0.5, 2.1], [0.5, -0.6], [half, -0.6], [half, T], [-half, T]];
    const lit = (dark) => (rnd() < dark ? 'night' : 'pane');
    const window = (wx, wy, w, h, at, turn, of) => {
        const put1 = (shape, what, [a, b, c]) => here.add(put(shape, [a, b, c]), what, { at, yaw: turn, own: rnd() });
        put1(plate([oblong(w, h), ...[-1, 1].flatMap((s) => [-1, 1].map((t) => oblong(w / 2 - 0.09, h / 2 - 0.08, 0, 1, [s * (w / 4 - 0.012), t * (h / 4 - 0.01)])))], 0.07, { ease: 0.004 }), 'cream', [wx, wy, -0.10]);
        put1(board(w - 0.04, h - 0.04, 0.01), of, [wx, wy, -0.15]);
        put1(board(w + 0.2, 0.09, 0.2, { ease: 0.01 }), 'concrete', [wx, wy - h / 2 - 0.03, 0.02]);
    };
    for (const s of [1, -1]) {
        const at = [0, 0, s * D / 2], turn = s > 0 ? 0 : Math.PI;
        here.add(plate([s > 0 ? face : [[-half, -0.6], [half, -0.6], [half, T], [-half, T]], ...holes.map(([a, b, w, h]) => oblong(w, h, 0, 1, [a, b]))], 0.3, { ease: 0.01, grain: 'x' }), walls, { at: [0, 0, s * (D / 2 - 0.15)], yaw: turn });
        for (const [a, b, w, h] of holes) window(a, b, w, h, at, turn, lit(b > 2 ? 0.6 : s > 0 ? 0.1 : 0.5));
    }
    for (const s of [-1, 1]) {
        here.add(plate([gable], 0.3, { ease: 0.01 }), walls, { at: [s * (half - 0.15), 0, 0], yaw: s * Math.PI / 2 });
        here.add(board(0.62, 1.6, 1.1, { ease: 0.012, grain: 'x' }), 'brick', { at: [s * (half - 0.36), R + 0.25, 0] });
        here.add(board(0.74, 0.12, 1.22, { ease: 0.02 }), 'concrete', { at: [s * (half - 0.36), R + 1.08, 0] });
        for (const t of [-0.26, 0.26]) here.add(turned([[0.12, 0], [0.10, 0.4], [0.13, 0.42], [0.13, 0.47], [0.08, 0.47], [0.08, 0]], 14), 'brick', { at: [s * (half - 0.36), R + 1.1, t] });
    }
    const pitch = Math.atan2(R - T, D / 2), run = (D / 2 + 0.3) / Math.cos(pitch);
    for (const s of [1, -1]) here.add(put(plate([oblong(W + 0.3, run, 0, 1, [0, run / 2])], 0.05, { ease: 0.004 }), [0, 0, 0], { tilt: pitch - Math.PI / 2 }), 'slate', { at: [0, R + 0.06 - run * Math.sin(pitch), s * run * Math.cos(pitch)], yaw: s > 0 ? 0 : Math.PI, own: 0.2 + 0.1 * n });
    here.add(put(turned([[0.09, -half - 0.15], [0.09, half + 0.15]], 12), [0, 0, 0], { roll: Math.PI / 2 }), 'brick', { at: [0, R + 0.05, 0] });
    // Its door, in a porch, with a lamp in it.
    here.add(board(0.98, 2.08, 0.06, { ease: 0.006, grain: 'y' }), n % 2 ? 'red' : 'green', { at: [0, 1.05, D / 2 - 0.16] });
    here.add(board(1.5, 0.12, 0.7, { ease: 0.02 }), 'concrete', { at: [0, 0.0, D / 2 + 0.35] });
    for (const s of [-1, 1]) {
        here.add(put(plate([oblong(1.12, 0.92, 0, 1, [0.45 * s * 0 + 0, 0.46])], 0.04), [0, 0, 0], { tilt: -Math.PI / 2 }), 'slate', { at: [s * 0.40, 2.62, D / 2 + 0.95], roll: -s * 0.62 });
        here.add(board(0.09, 2.3, 0.09, { ease: 0.006, grain: 'y' }), 'cream', { at: [s * 0.68, 1.15, D / 2 + 0.82] });
    }
    here.add(turned([[0, -0.05], [0.04, -0.03], [0.05, 0.02], [0.02, 0.06]], 14), 'light', { at: [0, 2.3, D / 2 + 0.35] });
    lights.push({ at: here.world([0, 2.2, D / 2 + 0.45]), full: 520, cone: 0, shadow: false, range: 13, inside: false });
    // (The pot over its kitchen fire.)
    return here.world([half - 0.36, R + 1.57, -0.26]);
}

/** Adds the houses' lamps to `lights`; gives the top of each one's kitchen chimney. */
export function createHouses(stuff, lights) {
    return HOUSES.map((h, n) => house(stuff, lights, h, n));
}
