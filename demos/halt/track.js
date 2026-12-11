// track.js — the line through the halt and what belongs to it: rails on their
// sleepers, the poles and the wires beside them, fences, the signal at
// either end of the platform, and the lane's crossing with its lamps and booms.
import { board, moulding, plate, ring, rod, turned, wire } from "/lib/nature/made.js";
import { SHINES } from "/app/matters.js";
import { LANE, fromLane, landAt, laneAt, lineAt, smooth, turnAt } from "/app/land.js";
import { CROSSING, SIGNALS } from "/app/where.js";

/** Half the gauge, to the middle of a rail's head (m), and how far the rails go either way. */
const HALF = 0.7525, ENDS = 720;

/** The way of the line at z: [x, z] unit, toward +z. */
export const wayAt = (z) => { const t = turnAt(z), l = Math.hypot(1, t); return [t / l, 1 / l]; };
/** What is `u` m east of the line at z: [x, z]. */
export const beside = (z, u) => { const [a, b] = wayAt(z); return [lineAt(z) + u * b, z - u * a]; };

function rails(stuff, rnd) {
    const here = stuff.place([0, 0, 0]);
    // (From its foot on one side up over its head and down to the other.)
    const half = [[0.070, -0.159], [0.070, -0.149], [0.012, -0.136], [0.009, -0.060], [0.012, -0.045], [0.036, -0.036], [0.036, -0.009], [0.030, -0.002], [0.018, 0]];
    const outline = [...half, ...[...half].reverse().map(([o, y]) => [-o, y])];
    const zs = [];
    for (let z = -ENDS; z <= ENDS; z += Math.abs(z) < 165 ? 11 : 6) zs.push(z);
    for (const s of [-1, 1]) here.add(moulding(outline.map(([o, y]) => [o - s * HALF, y]), zs.map((z) => [lineAt(z), z])), 'rail', { own: 0.5 });
    for (let z = -ENDS, k = 0; z < ENDS; z += 0.65, k++) {
        const [x] = beside(z, 0), yaw = Math.atan2(turnAt(z), 1), off = fromLane(x, z);
        if (off < LANE + 0.1) continue;
        here.add(board(2.5, 0.13, 0.245, { ease: 0.012, grain: 'x' }), 'sleeper', { at: [x, -0.226 - 0.008 * rnd(), z], yaw: yaw + 0.01 * (rnd() - 0.5) });
        if (Math.abs(z) > 62) continue;
        // Chairs, and the keys that hold the rail in them.
        for (const s of [-1, 1]) {
            here.add(board(0.36, 0.022, 0.16, { ease: 0.006 }), 'iron', { at: [x + s * HALF, -0.154, z], yaw });
            for (const t of [-1, 1]) here.add(board(0.05, 0.09, 0.13, { ease: 0.012 }), 'iron', { at: [x + s * HALF + t * 0.062, -0.105, z], yaw });
            here.add(board(0.042, 0.055, 0.20, { ease: 0.008, grain: 'z' }), 'oak', { at: [x + s * HALF + s * 0.032, -0.085, z + 0.01], yaw });
            for (const t of [-1, 1]) here.add(turned([[0.016, 0], [0.016, 0.02], [0.010, 0.03], [0, 0.031]], 8), 'iron', { at: [x + s * HALF + t * 0.14, -0.145, z + 0.03 * t] });
        }
    }
    // Timber let in between the rails where the lane goes over.
    for (const [a, b] of [[-0.63, 0.63], [-2.3, -0.85], [0.85, 2.3]]) {
        const n = Math.round((b - a) / 0.21);
        for (let k = 0; k < n; k++) here.add(board((b - a) / n - 0.008, 0.1, 2 * LANE + 0.1, { ease: 0.008, grain: 'z' }), 'sleeper', { at: [a + (b - a) * (k + 0.5) / n, -0.052 - 0.004 * rnd(), laneAt(0)] });
    }
}

/** The poles along the line and the wires they carry. */
function wires(stuff, rnd) {
    const here = stuff.place([0, 0, 0.001]), poles = [], arms = [[0, 0.75], [-0.42, 0.75]], tops = [];
    for (let z = -504; z <= 504; z += 42) {
        const [x, zz] = beside(z, -6.3), y = landAt(x, zz), yaw = Math.atan2(turnAt(z), 1), lean = 0.02 * (rnd() - 0.5);
        poles.push([x, y, zz]);
        here.add(turned([[0.135, -0.3], [0.13, 0.4], [0.105, 4], [0.085, 7.4], [0.06, 7.5], [0, 7.52]], 14), 'sleeper', { at: [x, y, zz], roll: lean });
        const ends = [];
        for (const [drop, reach] of arms) {
            const ay = y + 7.1 + drop;
            here.add(board(2 * reach + 0.16, 0.085, 0.07, { ease: 0.006, grain: 'x' }), 'sleeper', { at: [x - lean * 7, ay, zz + 0.10], yaw });
            for (const s of [-1, -0.45, 0.45, 1]) {
                const c = Math.cos(yaw), sn = Math.sin(yaw), px = x - lean * 7 + s * reach * c, pz = zz + 0.10 - s * reach * sn;
                here.add(turned([[0.010, 0.02], [0.010, 0.10], [0.036, 0.10], [0.038, 0.13], [0.024, 0.15], [0.034, 0.17], [0.030, 0.20], [0, 0.21]], 10), 'coping', { at: [px, ay + 0.02, pz] });
                ends.push([px, ay + 0.175, pz]);
            }
        }
        tops.push(ends);
    }
    for (let k = 0; k + 1 < tops.length; k++) for (const [i, a] of tops[k].entries()) {
        const b = tops[k + 1][i], sag = 0.42 + 0.12 * rnd();
        here.add(wire(Array.from({ length: 13 }, (_, j) => { const t = j / 12; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t]; }), 0.0045, 4), 'line');
    }
    return poles;
}

/** Posts and strands along both sides of the line, and the gates at the lane. */
function fences(stuff, rnd) {
    const here = stuff.place([0, 0, 0.002]);
    for (const [u, from, to] of [[-8.6, -330, 330], [8.6, -330, -71], [8.6, 46, 330]]) {
        let last = null;
        for (let z = from; z <= to; z += 3.1) {
            const [x, zz] = beside(z, u);
            if (fromLane(x, zz) < LANE + 1.1) { last = null; continue; }
            const y = landAt(x, zz), lean = 0.07 * (rnd() - 0.5), top = [x + 1.1 * lean, y + 1.12, zz];
            here.add(board(0.085, 1.55, 0.085, { ease: 0.012, grain: 'y' }), 'wood', { at: [x, y + 0.42, zz], roll: -lean, yaw: 0.2 * (rnd() - 0.5) });
            if (last) for (const h of [0.30, 0.56, 0.82, 1.06]) here.add(wire([0, 0.5, 1].map((t) => [last[0] + (top[0] - last[0]) * t, last[1] + (top[1] - last[1]) * t - 1.12 + h - 0.03 * 4 * t * (1 - t), last[2] + (top[2] - last[2]) * t]), 0.003, 4), 'strand');
            last = top;
        }
    }
}

/** A lamp in a black hood, facing +z: `own` is what it shines (SHINES). */
const lens = (r, own) => [turned([[0, -0.012], [r * 0.6, -0.010], [r, 0]], 24), 'lit', { tilt: -Math.PI / 2, own }];
const hood = (r) => turned([[r * 1.12, 0], [r * 1.16, 0.16], [r * 1.10, 0.16], [r * 1.06, 0.0]], 24, { part: 1 });

/** A signal at z, for what comes the way `dir` (+1 toward +z): show('red' | 'green'). */
function signal(stuff, lights, z, u, dir) {
    const [x, zz] = beside(z, u), y = landAt(x, zz), here = stuff.place([x, y, zz], Math.atan2(turnAt(z), 1) + (dir > 0 ? Math.PI : 0)), T = 3.9;
    here.add(board(0.5, 0.4, 0.5, { ease: 0.02 }), 'concrete', { at: [0, 0.02, 0] });
    here.add(rod(0.07, T, 18), 'zinc', { at: [0, 0.1, 0] });
    here.add(plate([oblong2(0.46, 0.98, 0.2), ring(0.115, 24, [0, 0.2]), ring(0.115, 24, [0, -0.2])], 0.02), 'black', { at: [0, T + 0.1, 0.13] });
    here.add(board(0.34, 0.86, 0.2, { ease: 0.02 }), 'black', { at: [0, T + 0.1, 0.02] });
    for (const yy of [0.2, -0.2]) here.add(hood(0.105), 'black', { at: [0, T + 0.1 + yy, 0.13], tilt: Math.PI / 2 });
    // (A ladder up the back of it.)
    for (const s of [-1, 1]) here.add(rod(0.012, T - 0.2, 6), 'zinc', { at: [s * 0.16, 0.1, -0.26] });
    for (let k = 0; k < 13; k++) here.add(rod(0.009, 0.32, 6), 'zinc', { at: [0.16, 0.35 + 0.28 * k, -0.26], roll: Math.PI / 2 });
    const of = { green: here.moving([0, T + 0.3, 0.13], [lens(0.105, SHINES.green)], { shadow: false }), red: here.moving([0, T - 0.1, 0.13], [lens(0.105, SHINES.red)], { shadow: false }) };
    const light = { at: here.world([0, T + 0.1, 0.34]), full: 160, cone: 0, shadow: false, range: 16, color: [1, 0.04, 0.015], own: true, lit: 1 };
    lights.push(light);
    let shown = null;
    return {
        light,
        show(which) {
            if (which === shown) return;
            shown = which;
            for (const [k, node] of Object.entries(of)) node.setShaderUniform('glow', k === which ? 1 : 0);
            light.color = which === 'red' ? [1, 0.04, 0.015] : [0.06, 1, 0.45];
            if (light.node) light.node.color = light.color;
        },
        get shown() { return shown; },
    };
}
const oblong2 = (w, h, r) => [[1, -1, -90], [1, 1, 0], [-1, 1, 90], [-1, -1, 180]].flatMap(([a, b, t]) => ring(r, 6, [a * (w / 2 - r), b * (h / 2 - r)], t * Math.PI / 180, (t + 90) * Math.PI / 180));

/** The lane's crossing: lamps that flash by turns and booms that come down. */
function crossing(stuff, lights) {
    const { z } = CROSSING, sides = [], long = 5.0;
    for (const s of [-1, 1]) {
        // (Each stands on the left of those who drive up to it.)
        const x = s * 3.5, zz = z + s * 3.35, y = landAt(x, zz), here = stuff.place([x, y, zz], s * Math.PI / 2);
        here.add(board(0.6, 0.3, 0.6, { ease: 0.02 }), 'concrete', { at: [0, 0.02, 0] });
        here.add(rod(0.055, 2.9, 18), 'zinc', { at: [0, 0.1, 0] });
        here.add(board(0.36, 0.85, 0.42, { ease: 0.03 }), 'zinc', { at: [0.02, 0.6, -0.28] });
        here.add(board(0.96, 0.42, 0.03, { ease: 0.004 }), 'black', { at: [0, 2.62, 0.07] });
        for (const t of [-1, 1]) here.add(hood(0.11), 'black', { at: [t * 0.28, 2.62, 0.086], tilt: Math.PI / 2 });
        for (const t of [-1, 1]) here.add(board(1.15, 0.13, 0.02, { ease: 0.003, grain: 'x' }), 'white', { at: [0, 3.1, 0.06 + 0.012 * t], roll: t * 0.42 });
        for (const t of [-1, 1]) here.add(board(1.15, 0.028, 0.024, { ease: 0.003, grain: 'x' }), 'red', { at: [0, 3.1, 0.062 + 0.012 * t], roll: t * 0.42 });
        const lamps = [-1, 1].map((t) => here.moving([t * 0.28, 2.62, 0.09], [lens(0.11, SHINES.red)], { shadow: false }));
        // The boom, its weight behind it, its lamps on it.
        const stripes = [];
        for (let k = 0; k < 10; k++) stripes.push([board(long / 10, 0.10 - 0.004 * k, 0.035, { ease: 0.004, grain: 'x' }), k % 2 ? 'white' : 'red', { at: [-(0.22 + long * (k + 0.5) / 10), 0, 0] }]);
        const boom = here.moving([0, 1.02, -0.28], [...stripes, [board(0.7, 0.14, 0.08, { ease: 0.01 }), 'iron', { at: [0.25, 0, 0] }], [board(0.2, 0.34, 0.12, { ease: 0.01 }), 'iron', { at: [0.62, 0, 0] }], [rod(0.05, 0.3, 12), 'iron', { at: [0, 0, -0.12], tilt: Math.PI / 2 }]]);
        const tip = here.moving([0, 1.02, -0.28], [0.35, 0.65, 0.97].flatMap((t) => [-1, 1].map((f) => [turned([[0.04, 0], [0.03, 0.022], [0, 0.03]], 14), 'lit', { at: [-(0.22 + long * t), 0.08, f * 0.02], tilt: f > 0 ? Math.PI / 2 : -Math.PI / 2, own: SHINES.red }])), { shadow: false });
        const glow = [-1, 1].map((t) => { const l = { at: here.world([t * 0.28, 2.60, 0.36]), full: 230, cone: 0, shadow: false, range: 16, color: [1, 0.035, 0.012], own: true, lit: 0 }; lights.push(l); return l; });
        sides.push({ lamps, boom, tip, glow });
    }
    let down = 0, t = 0, told = '';
    return {
        at: [0, 2.6, z],
        /** Whether it warns of a car, and how far its booms are down, 0 to 1. */
        warning: false, get down() { return down; },
        /** Told each time a pair of lamps changes over. */
        onBeat: null,
        update(dt) {
            const { warning } = this;
            t = warning ? t + dt : 0;
            // (The lamps go for some seconds before the booms begin to fall.)
            const to = warning && t > 5 ? 1 : 0, was = down;
            down = to ? Math.min(1, down + dt / 5.5) : Math.max(0, down - dt / 4.5);
            const a = Math.PI / 2 * (1 - smooth(0, 1, down)) * 0.96;
            if (was !== down || told === '') for (const s of sides) for (const n of [s.boom, s.tip]) n.setRotation(0, 0, Math.sin(-a / 2), Math.cos(-a / 2));
            const beat = warning || down > 0 ? Math.floor(t / 0.46) % 2 : -1, key = `${beat}`;
            if (key === told) return;
            told = key;
            for (const s of sides) {
                for (const i of [0, 1]) { s.lamps[i].setShaderUniform('glow', beat === i ? 1.3 : 0); s.glow[i].lit = beat === i ? 1 : 0; }
                s.tip.setShaderUniform('glow', beat >= 0 ? 0.35 : 0);
            }
            if (beat >= 0 && warning) this.onBeat?.(beat);
        },
    };
}

/** A lamp on a post in the lane. */
function laneLamp(stuff, lights, x) {
    const z = laneAt(x) + LANE + 1.2, y = landAt(x, z), here = stuff.place([x, y, z], Math.PI), T = 5.2;
    here.add(turned([[0.14, 0], [0.12, 0.1], [0.09, 0.9], [0.055, 1.0], [0.045, T], [0, T + 0.02]], 16), 'concrete');
    here.add(wire([[0, T - 0.15, 0], [0, T + 0.12, 0.2], [0, T + 0.18, 0.8], [0, T + 0.16, 1.1]], 0.025, 10), 'concrete');
    here.add(turned([[0.02, 0.1], [0.10, 0.06], [0.17, 0.0], [0.165, -0.002], [0.09, 0.04]], 20), 'iron', { at: [0, T + 0.07, 1.2] });
    here.add(turned([[0, -0.06], [0.06, -0.04], [0.08, 0.0], [0.03, 0.03]], 16), 'light', { at: [0, T + 0.07, 1.2] });
    lights.push({ at: here.world([0, T + 0.02, 1.2]), full: 3600, cone: 1.25, shadow: true, range: 24, inside: false, color: [1, 0.62, 0.28] });
}

/** The line: { crossing, signals: { north, south }, poles }. Its lamps are added to `lights`. */
export function createTrack(stuff, rnd, lights) {
    rails(stuff, rnd);
    const poles = wires(stuff, rnd);
    fences(stuff, rnd);
    laneLamp(stuff, lights, 15.5);
    laneLamp(stuff, lights, -34);
    return { poles, crossing: crossing(stuff, lights), signals: { north: signal(stuff, lights, SIGNALS.north, -3.1, 1), south: signal(stuff, lights, SIGNALS.south, 3.1, -1) } };
}
