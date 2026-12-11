// platform.js — the halt itself: its platform, faced in brick and edged with
// slabs, the waiting room on it with its canopy, the lamps along it, and what
// stands about there.
import { board, join, oblong, plate, put, ring, rod, turned, wire } from "/lib/nature/made.js";
import { disc, panel, picture } from "/lib/nature/pictures.js";
import { PLATFORM } from "/app/land.js";
import { clockFace, nameboard, poster, timetable } from "/app/signs.js";

const P = PLATFORM, HIGH = P.high, BACK = P.edge + P.wide;
/** The waiting room: the z of its middle, the x of its front, and its own sizes (m). */
export const ROOM = { z: -2, x: 4.2, long: 8, deep: 2.5, tall: 2.55, ridge: 3.5, canopy: 1.95 };
/** The name on the boards. */
export const NAME = 'ELDERMERE';
/** Where the tubs stand (x, z), and what is set in them: heather, each [x, y, z, size]. */
const TUBS = [[6.2, 12.6], [6.2, -14.2], [6.2, 22.4]];
export const PLANTED = TUBS.flatMap(([x, z]) => [[0, 0, 1.15], ...[0.4, 1.66, 2.91, 4.17, 5.43].map((a, i) => [0.155 * Math.cos(a), 0.155 * Math.sin(a), 0.85 + 0.12 * (i % 3)])].map(([u, w, size]) => [x + u, HIGH + 0.33, z + w, size]));

/** What is under a roof here (roofs.js). */
export const ROOFS = [{ box: [ROOM.x - ROOM.canopy, ROOM.z - ROOM.long / 2 - 0.3, ROOM.x + ROOM.deep + 0.3, ROOM.z + ROOM.long / 2 + 0.3], y: HIGH + ROOM.tall }];

/** A dagger-boarded valance `w` long, hung from y = 0. */
function valance(w, pitch = 0.105) {
    const out = [[-w / 2, 0]], n = Math.round(w / pitch), s = w / n;
    for (let k = 0; k < n; k++) { const x = -w / 2 + k * s; out.push([x, -0.17], [x + s * 0.5, -0.245], [x + s, -0.17]); }
    out.push([w / 2, 0]);
    return plate([out.filter((p, i) => i === 0 || Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]) > 1e-6)], 0.018, { ease: 0.002, crease: 20, grain: 'y' });
}

/** A window of `nx` by `ny` panes, w x h, about the origin: its frame. */
function sash(w, h, nx, ny, bar = 0.028) {
    const holes = [], cw = (w - 0.1) / nx, ch = (h - 0.1) / ny;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) holes.push(oblong(cw - bar, ch - bar, 0, 1, [-w / 2 + 0.05 + cw * (i + 0.5), -h / 2 + 0.05 + ch * (j + 0.5)]));
    return plate([oblong(w, h), ...holes], 0.055, { ease: 0.004 });
}

function waitingRoom(stuff, lights) {
    const { long: W, deep: D, tall: T, ridge: R } = ROOM, here = stuff.place([ROOM.x, HIGH, ROOM.z], -Math.PI / 2), half = W / 2;
    const windows = [[-2.3, 1.62], [2.3, 1.62]], WW = 1.7, WH = 1.12;
    // The front: a brick plinth, and boards over it with the door and the windows let in.
    for (const s of [-1, 1]) here.add(board(half - 0.58, 0.9, 0.16, { ease: 0.004 }), 'brick', { at: [s * (half + 0.58) / 2, 0.45, -0.08] });
    const front = [[-half, 0.9], [-0.58, 0.9], [-0.58, 2.14], [0.58, 2.14], [0.58, 0.9], [half, 0.9], [half, T], [-half, T]];
    here.add(plate([front, ...windows.map(([x, y]) => oblong(WW, WH, 0, 1, [x, y]))], 0.07, { ease: 0.003, grain: 'y' }), 'cream', { at: [0, 0, -0.06] });
    const batten = (x, y0, y1, z = -0.015) => here.add(board(0.045, y1 - y0, 0.022, { ease: 0.004, grain: 'y' }), 'cream', { at: [x, (y0 + y1) / 2, z] });
    for (let x = -half + 0.2; x < half - 0.1; x += 0.3) {
        if (Math.abs(x) < 0.66) { batten(x, 2.24, T); continue; }
        const by = windows.find(([wx]) => Math.abs(x - wx) < WW / 2 + 0.08);
        if (by) { batten(x, 0.94, by[1] - WH / 2 - 0.05); batten(x, by[1] + WH / 2 + 0.07, T); } else batten(x, 0.94, T);
    }
    for (const s of [-1, 1]) here.add(board(half + 0.02 - 0.57, 0.06, 0.22, { ease: 0.008 }), 'green', { at: [s * (half + 0.02 + 0.57) / 2, 0.915, -0.07] });
    const framed = (at, w, h, nx, ny, yaw = 0) => {
        here.add(sash(w, h, nx, ny), 'green', { at, yaw });
        here.add(board(w + 0.12, 0.05, 0.14, { ease: 0.008 }), 'green', { at: [at[0] + 0.04 * Math.sin(yaw), at[1] - h / 2 - 0.02, at[2] + 0.04 * Math.cos(yaw)], yaw });
        here.glass(put(plate([oblong(w - 0.06, h - 0.06)], 0.004), at, { yaw }), {}, { color: [0.75, 0.85, 0.8, 0.10], roughness: 0.05 });
    };
    for (const [x, y] of windows) framed([x, y, -0.055], WW, WH, 4, 2);
    // Its door, the upper half of it glass, and the step worn under it.
    const leaf = plate([oblong(0.96, 2.02, 0, 1, [0, 1.03]), oblong(0.32, 0.86, 0, 1, [-0.2, 1.46]), oblong(0.32, 0.86, 0, 1, [0.2, 1.46])], 0.045, { ease: 0.004, grain: 'y' });
    // (It stands open, back against the room's end of the wall.)
    const hung = { at: [-0.48, 0, -0.10], yaw: 1.42 }, swung = (shape, of, at, turn) => here.add(put(shape, [at[0] + 0.48, at[1], at[2]], turn), of, hung);
    swung(leaf, 'green', [0, 0, 0]);
    here.glass(put(plate([oblong(0.8, 0.9, 0, 1, [0.48, 1.46])], 0.004), hung.at, hung), {}, { color: [0.75, 0.85, 0.8, 0.10], roughness: 0.05 });
    for (const s of [-1, 1]) here.add(board(0.1, 2.14, 0.14, { ease: 0.006, grain: 'y' }), 'green', { at: [s * 0.53, 1.07, -0.06] });
    here.add(board(1.16, 0.1, 0.14, { ease: 0.006 }), 'green', { at: [0, 2.12, -0.06] });
    for (const s of [-1, 1]) swung(turned([[0.010, 0], [0.010, 0.02], [0.026, 0.032], [0.030, 0.05], [0.018, 0.068], [0, 0.07]], 20), 'chrome', [0.40, 1.0, s * 0.02], { tilt: s * Math.PI / 2 });
    swung(board(0.22, 0.10, 0.012), 'chrome', [0, 0.82, 0.026]);
    // The ends, with their gables, and the back.
    const gable = [[-D / 2, 0.9], [D / 2, 0.9], [D / 2, T], [0, R], [-D / 2, T]];
    for (const s of [-1, 1]) {
        const at = [s * (half - 0.06), 0, -D / 2], yaw = s * Math.PI / 2;
        here.add(plate([gable, oblong(1.1, WH, 0, 1, [0, 1.62])], 0.07, { ease: 0.003, grain: 'y' }), 'cream', { at, yaw });
        here.add(board(D, 0.9, 0.16, { ease: 0.004 }), 'brick', { at: [s * (half - 0.08), 0.45, -D / 2], yaw });
        here.add(board(D + 0.04, 0.06, 0.22, { ease: 0.008 }), 'green', { at: [s * (half - 0.07), 0.915, -D / 2], yaw });
        framed([s * (half - 0.055), 1.62, -D / 2], 1.1, WH, 3, 2, yaw);
        // Barge boards.
        for (const t of [-1, 1]) here.add(board(D / 2 / Math.cos(0.64) + 0.36, 0.16, 0.03, { ease: 0.004 }), 'green', { at: [s * (half + 0.27), (T + R) / 2 - 0.02, -D / 2 + t * (D / 4 + 0.06)], yaw, roll: t * s * 0.64 });
    }
    here.add(board(W, T, 0.12, { ease: 0.004 }), 'brick', { at: [0, T / 2, -D + 0.06] });
    // The roof: slates on either side of the ridge, the front one running on down over the canopy's back.
    const pitch = Math.atan2(R - T, D / 2), run = (D / 2 + 0.28) / Math.cos(pitch);
    for (const s of [1, -1]) {
        const slab = put(plate([oblong(W + 0.62, run, 0, 1, [0, run / 2])], 0.035, { ease: 0.003 }), [0, 0, 0], { tilt: pitch - Math.PI / 2 });
        here.add(slab, 'slate', { at: [0, R + 0.04 - run * Math.sin(pitch), -D / 2 + s * run * Math.cos(pitch)], yaw: s > 0 ? 0 : Math.PI, own: 0.3 });
    }
    here.add(put(turned([[0.07, -W / 2 - 0.31], [0.07, W / 2 + 0.31]], 12, { part: 0.5 }), [0, 0, 0], { roll: Math.PI / 2 }), 'slate', { at: [0, R + 0.03, -D / 2], own: 0.7 });
    // A chimney.
    here.add(board(0.5, 1.2, 0.42, { ease: 0.004, grain: 'x' }), 'brick', { at: [2.7, R + 0.25, -D / 2 - 0.35] });
    here.add(board(0.58, 0.09, 0.5, { ease: 0.008 }), 'concrete', { at: [2.7, R + 0.87, -D / 2 - 0.35] });
    here.add(turned([[0.10, 0], [0.085, 0.3], [0.105, 0.31], [0.105, 0.35], [0.07, 0.35], [0.07, 0.0]], 18), 'brick', { at: [2.7, R + 0.9, -D / 2 - 0.35] });

    // The canopy, its valance, the irons that bear it.
    const C = ROOM.canopy;
    here.add(board(W + 0.6, 0.05, C + 0.02, { ease: 0.006 }), 'zinc', { at: [0, T + 0.005, C / 2] });
    for (let x = -half - 0.1; x <= half + 0.11; x += (W + 0.2) / 16) here.add(board(0.05, 0.09, C - 0.04, { ease: 0.004 }), 'cream', { at: [x, T - 0.06, C / 2] });
    here.add(board(W + 0.56, 0.022, C - 0.03, { ease: 0.002, grain: 'x' }), 'cream', { at: [0, T - 0.028, C / 2] });
    here.add(valance(W + 0.6), 'cream', { at: [0, T + 0.01, C - 0.005] });
    for (const s of [-1, 1]) here.add(valance(C), 'cream', { at: [s * (half + 0.295), T + 0.01, C / 2], yaw: Math.PI / 2 });
    here.add(board(W + 0.64, 0.07, 0.10, { ease: 0.012 }), 'zinc', { at: [0, T + 0.03, C + 0.03] });
    for (const x of [-half + 0.15, -half / 3, half / 3, half - 0.15]) {
        const z = C - 0.28;
        here.add(turned([[0.085, 0], [0.085, 0.05], [0.062, 0.09], [0.058, 0.5], [0.072, 0.53], [0.058, 0.57], [0.044, 0.62], [0.037, 2.05], [0.058, 2.08], [0.058, 2.13], [0.046, 2.16], [0.046, T - 0.1]], 20), 'green', { at: [x, 0, z] });
        for (const s of [-1, 1]) {
            const arc = Array.from({ length: 12 }, (_, i) => { const t = i / 11 * Math.PI / 2; return [s * 0.55 * (1 - Math.cos(t)), 0, 0].map((v, j) => (j === 0 ? x + s * 0.04 + v : j === 1 ? T - 0.66 + 0.55 * Math.sin(t) : z)); });
            here.add(wire(arc, 0.013, 8), 'green');
            here.add(wire(ring(0.085, 20).map(([a, b]) => [x + s * 0.24 + a * 1, T - 0.24 + b, z]), 0.009, 6, true), 'green');
        }
        here.add(board(0.07, 0.11, C - 0.1, { ease: 0.004, grain: 'z' }), 'green', { at: [x, T - 0.1, C / 2] });
    }
    // A pipe down from the gutter.
    here.add(wire([[half + 0.1, T - 0.02, C - 0.02], [half + 0.1, T - 0.2, C - 0.25], [half + 0.1, T - 0.3, 0.12], [half + 0.1, 0.2, 0.06], [half + 0.1, 0.06, 0.2]], 0.034, 10), 'green');

    // Inside: the boards halfway up its walls, a bench round it, the stove, and a lamp.
    here.add(board(W - 0.2, 0.02, D - 0.2), 'lino', { at: [0, 0.012, -D / 2] });
    here.add(board(W - 0.1, 0.02, D - 0.1), 'ceiling', { at: [0, T - 0.015, -D / 2] });
    const boarded = (w, h, at, yaw = 0) => {
        here.add(board(w, h, 0.016, { grain: 'y' }), 'green', { at: [at[0], h / 2 + 0.02, at[1]], yaw });
        for (let x = -w / 2 + 0.05; x < w / 2; x += 0.1) here.add(turned([[0.007, 0.15], [0.007, h]], 6, { part: 0.5 }), 'green', { at: [at[0] + x * Math.cos(yaw) + 0.008 * Math.sin(yaw), 0.02, at[1] - x * Math.sin(yaw) + 0.008 * Math.cos(yaw)], yaw });
        here.add(board(w, 0.14, 0.03, { ease: 0.008 }), 'green', { at: [at[0] + 0.006 * Math.sin(yaw), 0.09, at[1] + 0.006 * Math.cos(yaw)], yaw });
    };
    for (const s of [-1, 1]) {
        boarded(half - 0.60, 0.88, [s * (half + 0.60) / 2, -0.172], Math.PI);
        boarded(D - 0.2, 0.88, [s * (half - 0.172), -D / 2], -s * Math.PI / 2);
    }
    // (And a strip where its walls meet the ceiling.)
    for (const [w, x, z, yaw] of [[W, 0, -0.115, 0], [W, 0, -D + 0.14, 0], [D, half - 0.115, -D / 2, Math.PI / 2], [D, -half + 0.115, -D / 2, Math.PI / 2]]) here.add(board(w - 0.1, 0.09, 0.04, { ease: 0.012 }), 'ceiling', { at: [x, T - 0.06, z], yaw });
    here.add(board(W - 0.2, 1.2, 0.02, { grain: 'y' }), 'green', { at: [0, 0.62, -D + 0.14] });
    here.add(board(W - 0.2, T - 1.2, 0.02), 'ceiling', { at: [0, (T + 1.2) / 2, -D + 0.135] });
    here.add(board(W - 0.2, 0.06, 0.04, { ease: 0.008 }), 'oak', { at: [0, 1.23, -D + 0.15] });
    for (let k = 0; k < 4; k++) here.add(board(5.2, 0.028, 0.085, { ease: 0.008 }), 'oak', { at: [-0.7, 0.46, -D + 0.22 + 0.1 * k] });
    for (const x of [-3.2, -1.5, 0.2, 1.8]) here.add(board(0.05, 0.45, 0.4, { ease: 0.006 }), 'oak', { at: [x, 0.225, -D + 0.36] });
    here.add(turned([[0.19, 0.12], [0.22, 0.14], [0.235, 0.32], [0.21, 0.62], [0.17, 0.72], [0.18, 0.74], [0.13, 0.8], [0.06, 0.83], [0.055, 2.5]], 24), 'iron', { at: [2.75, 0, -D + 0.42] });
    for (const [a, b] of [[0.14, 0.14], [-0.14, 0.14], [0.14, -0.14], [-0.14, -0.14]]) here.add(rod(0.018, 0.14, 8), 'iron', { at: [2.75 + a, 0, -D + 0.42 + b] });
    here.add(board(0.7, 0.03, 0.7), 'slate', { at: [2.75, 0.03, -D + 0.42] });
    // (Its door, and the fire seen through the slots of it.)
    here.add(plate([oblong(0.20, 0.17), ...[-0.045, 0, 0.045].map((y) => oblong(0.13, 0.016, 0, 1, [0, y]))], 0.02, { ease: 0.003 }), 'iron', { at: [2.75, 0.33, -D + 0.665] });
    here.add(board(0.15, 0.13, 0.004), 'ember', { at: [2.75, 0.33, -D + 0.656] });
    lights.push({ at: here.world([2.75, 0.36, -D + 0.80]), full: 70, cone: 0, shadow: false, range: 5, inside: true, color: [1, 0.36, 0.08] });
    here.picture(panel(0.62, 0.86), poster('sea'), { position: [-2.2, 1.74, -D + 0.165], roughness: 0.6 });
    here.picture(panel(0.62, 0.86), poster('hills'), { position: [-0.9, 1.74, -D + 0.165], roughness: 0.6 });
    here.add(turned([[0, 0], [0.095, 0.02], [0.125, 0.09], [0.095, 0.17], [0.04, 0.2], [0.04, 0.24]], 24), 'light', { at: [0, T - 0.26, -D / 2] });

    // Out under the canopy: two lamps, a bench, the buckets, the bills.
    for (const x of [-2.15, 2.15]) {
        here.add(rod(0.008, 0.28, 8), 'iron', { at: [x, T - 0.34, C / 2] });
        here.add(turned([[0.035, 0.21], [0.04, 0.19], [0.17, 0.135], [0.175, 0.125], [0.165, 0.127], [0.04, 0.175]], 28), 'green', { at: [x, T - 0.52, C / 2] });
        here.add(turned([[0, 0.02], [0.045, 0.035], [0.062, 0.075], [0.05, 0.125], [0.03, 0.17]], 20), 'light', { at: [x, T - 0.52, C / 2] });
        lights.push({ at: here.world([x, T - 0.47, C / 2]), full: 900, cone: 0, shadow: true, range: 14, inside: false });
    }
    lights.push({ at: here.world([0, T - 0.4, -D / 2]), full: 900, cone: 0, shadow: true, range: 10, inside: true });
    const bench = (x, z, y = 0, yaw = 0) => {
        const on = (shape, of, at, turn = {}) => here.add(put(shape, at, turn), of, { at: [x, y, z], yaw });
        for (const [k, h, d] of [[0, 0.435, 0.40], [1, 0.440, 0.31], [2, 0.437, 0.22], [3, 0.430, 0.13]]) on(board(1.6, 0.026, 0.078, { ease: 0.008 }), 'oak', [0, h, d], { tilt: 0.03 * k });
        for (const [h, d] of [[0.56, 0.065], [0.67, 0.045], [0.78, 0.025]]) on(board(1.6, 0.08, 0.022, { ease: 0.008 }), 'oak', [0, h, d], { tilt: -0.18 });
        for (const a of [-0.68, 0.68]) {
            on(wire([[a, 0.01, 0.47], [a, 0.2, 0.42], [a, 0.41, 0.44], [a, 0.42, 0.1], [a, 0.82, 0.0]], 0.014, 8), 'iron', [0, 0, 0]);
            on(wire([[a, 0.41, 0.12], [a, 0.2, 0.1], [a, 0.01, 0.02]], 0.014, 8), 'iron', [0, 0, 0]);
            on(wire([[a, 0.42, 0.42], [a, 0.6, 0.46], [a, 0.66, 0.40], [a, 0.66, 0.06]], 0.012, 8), 'iron', [0, 0, 0]);
        }
    };
    bench(2.3, 0.04);
    bench(-2.3, 0.04);
    // (Red fire buckets, on their hooks.)
    for (const k of [0, 1]) {
        here.add(turned([[0, -0.26], [0.085, -0.26], [0.125, 0], [0.13, 0.004], [0.12, 0.002], [0.082, -0.25]], 24), 'red', { at: [0.93, 1.42 + 0.42 * k, 0.14] });
        here.add(wire(Array.from({ length: 11 }, (_, i) => { const t = i / 10 * Math.PI; return [0.93 + 0.125 * Math.cos(t), 1.42 + 0.42 * k + 0.12 * Math.sin(t), 0.14 - 0.10 * Math.sin(t)]; }), 0.004, 6), 'iron');
    }
    const bill = (x, y, w, h, art) => {
        here.add(plate([oblong(w + 0.09, h + 0.09), oblong(w, h)], 0.03, { ease: 0.004 }), 'green', { at: [x, y, 0.02] });
        here.add(board(w + 0.02, h + 0.02, 0.006), 'black', { at: [x, y, 0.004] });
        here.picture(panel(w, h), art, { position: [x, y, 0.0085], roughness: 0.5 });
    };
    bill(-0.97, 1.5, 0.56, 0.80, timetable(NAME));
    // The clock over the door, hung out from the wall, with a face each way.
    const dial = clockFace(), hands = [], cx = 0.0, cy = 2.28, cz = 0.62;
    here.add(wire([[0, 2.36, -0.02], [0, 2.42, 0.2], [0, 2.46, cz]], 0.014, 8), 'iron');
    here.add(put(turned([[0.215, -0.055], [0.23, -0.05], [0.23, 0.05], [0.215, 0.055]], 40), [cx, cy - 0.04, cz], { roll: Math.PI / 2 }), 'black');
    for (const s of [-1, 1]) {
        const at = [cx + s * 0.052, cy - 0.04, cz], node = here.picture(disc(0.215, { sides: 48 }), dial, { position: at, roughness: 0.3, emissiveTexture: dial, emissiveColor: [1, 0.86, 0.6], emissive: 0 });
        node.setRotation(0, Math.sin(s * Math.PI / 4), 0, Math.cos(s * Math.PI / 4));
        const face = stuff.place([0, 0, 0], s * Math.PI / 2, here.group);
        face.group.position = at;
        const hour = face.moving([0, 0, 0.006], [[plate([[[-0.011, -0.03], [0.011, -0.03], [0.007, 0.11], [0, 0.125], [-0.007, 0.11]]], 0.003), 'black', {}]], { shadow: false });
        const minute = face.moving([0, 0, 0.010], [[plate([[[-0.008, -0.04], [0.008, -0.04], [0.004, 0.17], [0, 0.18], [-0.004, 0.17]]], 0.003), 'black', {}]], { shadow: false });
        hands.push({ hour, minute, face: node });
    }
    return { here, hands };
}

/** One of the platform's lamps: an iron post with a swan's neck. Its foot at [x, z], the neck toward the line. */
function lampPost(stuff, lights, x, z) {
    const here = stuff.place([x, HIGH, z], -Math.PI / 2), T = 3.5;
    here.add(turned([[0.12, 0], [0.12, 0.06], [0.085, 0.12], [0.078, 0.62], [0.095, 0.66], [0.07, 0.72], [0.047, 0.8], [0.034, T - 0.3], [0.05, T - 0.28], [0.05, T - 0.22], [0.03, T - 0.2], [0.022, T]], 20), 'green');
    const neck = Array.from({ length: 22 }, (_, i) => { const t = i / 21 * Math.PI * 1.02; return [0, T - 0.05 + 0.42 * Math.sin(t), 0.42 - 0.42 * Math.cos(t)]; });
    here.add(wire(neck, 0.016, 10), 'green');
    here.add(wire(Array.from({ length: 24 }, (_, i) => { const t = i / 23 * 4.2, r = 0.12 * (1 - t / 6); return [0, T - 0.24 + r * Math.sin(t + 2.6), 0.15 + r * Math.cos(t + 2.6)]; }), 0.007, 8), 'green');
    const at = [0, T - 0.2, 0.84];
    here.add(turned([[0.03, 0.11], [0.05, 0.08], [0.07, 0.03], [0.20, -0.035], [0.215, -0.06], [0.205, -0.058], [0.07, 0.015], [0.0, 0.03]], 32), 'green', { at });
    here.add(turned([[0.195, -0.052], [0.068, 0.010], [0.0, 0.022]], 32), 'ceiling', { at });
    here.add(turned([[0, -0.085], [0.04, -0.07], [0.052, -0.035], [0.04, 0.0], [0.025, 0.03]], 18), 'light', { at });
    lights.push({ at: here.world([at[0], at[1] - 0.05, at[2]]), full: 3600, cone: 1.28, shadow: true, range: 22, inside: false });
    return here;
}

/** The halt: { room, lights (each { at, full, cone, shadow, range, inside }), hands, lamps }. */
export function createPlatform(stuff, rnd) {
    const lights = [], here = stuff.place([0, 0, 0]), { z0, z1, edge, wide, ramp } = P, mid = (z0 + z1) / 2, long = z1 - z0;
    // Its brick face, the slabs along its edge, the tar behind them.
    here.add(board(0.24, HIGH + 0.6, long, { ease: 0.002, grain: 'z' }), 'brick', { at: [edge + 0.30, (HIGH - 0.6) / 2 - 0.06, mid] });
    for (let z = z0; z < z1 - 0.01; z += 0.8) {
        here.add(board(0.6, 0.11, 0.792, { ease: 0.010, grain: 'x' }), 'coping', { at: [edge + 0.3, HIGH - 0.055 - 0.004 * rnd(), z + 0.4], roll: 0.004 * (rnd() - 0.5) });
        here.add(board(0.1, 0.004, 0.785, { ease: 0.001 }), 'white', { at: [edge + 0.075, HIGH - 0.0005, z + 0.4] });
    }
    here.add(board(wide - 0.6, 0.3, long, { ease: 0.004 }), 'tar', { at: [edge + 0.6 + (wide - 0.6) / 2, HIGH - 0.155, mid] });
    here.add(board(0.08, 0.004, long - 0.3, { ease: 0.001 }), 'white', { at: [edge + 1.05, HIGH - 0.004, mid] });
    here.add(board(0.10, 0.5, long + 0.1, { ease: 0.006, grain: 'z' }), 'concrete', { at: [BACK, HIGH - 0.24, mid] });
    // Down at either end.
    for (const [z, s] of [[z0, -1], [z1, 1]]) {
        const wedge = plate([[[0, -0.7], [ramp, -0.7], [ramp, -0.52], [0, HIGH - 0.003]].map(([a, b]) => [a, b])], wide - 0.1, { ease: 0.004 });
        here.add(put(wedge, [edge + wide / 2 + 0.02, 0, z], { yaw: s > 0 ? -Math.PI / 2 : Math.PI / 2 }), 'tar');
        here.add(put(plate([[[0, -0.7], [ramp, -0.7], [ramp, -0.50], [0, HIGH + 0.0]]], 0.16, { ease: 0.004 }), [edge + 0.1, 0, z], { yaw: s > 0 ? -Math.PI / 2 : Math.PI / 2 }), 'coping');
    }

    const room = waitingRoom(stuff, lights);
    const lamps = [-29, -17.5, 8.5, 17.5, 26.5].map((z) => lampPost(stuff, lights, BACK - 0.55, z));

    // A fence of pales along its back, open where the path comes up.
    const fence = (from, to) => {
        const n = Math.round((to - from) / 0.155), mid2 = (from + to) / 2;
        for (const y of [0.32, 0.86]) here.add(board(0.035, 0.075, to - from, { ease: 0.004, grain: 'z' }), 'wood', { at: [BACK - 0.06, HIGH + y, mid2] });
        for (let k = 0; k <= n; k++) {
            const z = from + (to - from) * k / n, h = 1.08 + 0.02 * rnd();
            here.add(plate([[[-0.035, 0.06], [0.035, 0.06], [0.035, h - 0.04], [0, h], [-0.035, h - 0.04]]], 0.018, { ease: 0.002, grain: 'y' }), 'wood', { at: [BACK - 0.088, HIGH, z], yaw: -Math.PI / 2, roll: 0.03 * (rnd() - 0.5) });
        }
        for (let z = from; z <= to + 0.01; z += (to - from) / Math.max(1, Math.round((to - from) / 2.1))) here.add(board(0.09, 1.2, 0.09, { ease: 0.008, grain: 'y' }), 'wood', { at: [BACK - 0.01, HIGH + 0.5, z] });
    };
    fence(z0 + 0.1, -10.4);
    fence(ROOM.z + ROOM.long / 2 + 0.2, z1 - 0.1);
    for (const z of [-10.35, -7.6]) here.add(board(0.14, 1.45, 0.14, { ease: 0.012, grain: 'y' }), 'wood', { at: [BACK - 0.02, HIGH + 0.62, z] });

    // The name of the place, on boards at either end of it.
    for (const [z, yaw] of [[21.5, -Math.PI / 2 - 0.0], [-23, -Math.PI / 2 + 0.0]]) {
        const board_ = stuff.place([BACK - 0.62, HIGH, z], yaw), w = 2.5, h = 0.46, y = 2.02;
        board_.add(board(w + 0.1, h + 0.1, 0.05, { ease: 0.008 }), 'black', { at: [0, y, 0] });
        board_.picture(panel(w, h), nameboard(NAME), { position: [0, y, 0.0265], roughness: 0.35 });
        for (const x of [-1.05, 1.05]) board_.add(board(0.09, 2.35, 0.09, { ease: 0.01, grain: 'y' }), 'white', { at: [x, 1.17, -0.07] });
        for (const x of [-1.05, 1.05]) board_.add(turned([[0.05, 0], [0.065, 0.02], [0.04, 0.05], [0.052, 0.09], [0.03, 0.13], [0, 0.145]], 14), 'white', { at: [x, 2.34, -0.07] });
    }

    // What has been left about: churns, a barrow, tubs (of heather: `PLANTED`).
    const churn = (x, z) => here.add(turned([[0, 0.01], [0.17, 0.01], [0.175, 0.03], [0.17, 0.05], [0.17, 0.42], [0.178, 0.44], [0.165, 0.46], [0.10, 0.58], [0.095, 0.66], [0.125, 0.68], [0.125, 0.71], [0.04, 0.74], [0.03, 0.76], [0, 0.765]], 32), 'zinc', { at: [x, HIGH, z] });
    churn(5.9, 4.2); churn(5.62, 4.62); churn(6.03, 4.75);
    const tub = (x, z) => {
        here.add(turned([[0, 0.02], [0.24, 0.02], [0.31, 0.38], [0.29, 0.385], [0.26, 0.31], [0, 0.31]], 28), 'wood', { at: [x, HIGH, z] });
        here.add(turned([[0.262, 0.08], [0.270, 0.085], [0.277, 0.125], [0.268, 0.125]], 28), 'iron', { at: [x, HIGH, z] });
        here.add(turned([[0.292, 0.26], [0.299, 0.265], [0.306, 0.305], [0.296, 0.305]], 28), 'iron', { at: [x, HIGH, z] });
        here.add(turned([[0.27, 0.30], [0.14, 0.335], [0, 0.345]], 20), 'earth', { at: [x, HIGH, z] });
    };
    for (const at of TUBS) tub(...at);
    // (The barrow: a deck of slats on two wheels, its handles on the ground.)
    const cart = stuff.place([5.75, HIGH, 6.9], 0.35);
    for (let k = 0; k < 6; k++) cart.add(board(0.09, 0.028, 1.35, { ease: 0.005, grain: 'z' }), 'wood', { at: [-0.275 + 0.11 * k, 0.47 - 0.0, 0], tilt: 0.16 });
    for (const s of [-1, 1]) {
        cart.add(board(0.055, 0.06, 1.95, { ease: 0.008, grain: 'z' }), 'red', { at: [s * 0.26, 0.42, 0.2], tilt: 0.16 });
        cart.add(join(put(wire(ring(0.235, 36).map(([a, b]) => [0, a, b]), 0.018, 8, true), [0, 0, 0]), ...Array.from({ length: 8 }, (_, i) => put(rod(0.010, 0.23, 6), [0, 0, 0], { tilt: i * Math.PI / 4 }))), 'iron', { at: [s * 0.37, 0.25, -0.33] });
        cart.add(board(0.04, 0.5, 0.05, { ease: 0.005, grain: 'y' }), 'red', { at: [s * 0.26, 0.22, 0.45] });
    }
    cart.add(put(rod(0.016, 0.80, 8), [0.4, 0, 0], { roll: Math.PI / 2 }), 'iron', { at: [0, 0.25, -0.33] });
    cart.add(board(0.46, 0.30, 0.34, { ease: 0.012, grain: 'x' }), 'oak', { at: [0.02, 0.66, -0.16], tilt: 0.16, yaw: 0.12 });
    cart.add(board(0.40, 0.17, 0.30, { ease: 0.02, grain: 'x' }), 'under', { at: [-0.02, 0.89, -0.20], tilt: 0.16, yaw: -0.2 });
    return { room: room.here, hands: room.hands, lights, lamps };
}
