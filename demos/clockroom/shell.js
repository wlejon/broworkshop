// shell.js — the room itself: its boards, walls and beams, the window over
// the bench and the door, and what is seen across the lane.
import { board, moulding, plate, put, rod, turned, wire } from "/lib/nature/made.js";
import { random } from "/lib/nature/noise.js";

/** Its inside (m): the window is in the far wall, at -z. */
export const ROOM = { x: 2.4, back: 2.2, front: -2.0, high: 2.62 };
/** The window's opening. */
export const WINDOW = { x0: -1.4, x1: 0.7, y0: 1.02, y1: 2.28, deep: 0.3, panes: [6, 3] };

export function createShell(stuff) {
    const here = stuff.place([0, 0, 0]), rnd = random(411), { x: X, back: B, front: F, high: H } = ROOM;

    // Boards, the way one looks in from the door, no two of a width, each in two or three lengths.
    for (let x = -X - 0.05; x < X + 0.05;) {
        const w = 0.135 + 0.06 * rnd();
        let z = F - 0.1 - 1.5 * rnd();
        while (z < B + 0.1) {
            const l = 1.5 + 1.3 * rnd();
            here.add(board(w - 0.0025, 0.03, l - 0.002, { ease: 0.0025, grain: 'z' }), 'floor', { at: [x + w / 2, -0.015 - 0.0015 * rnd(), z + l / 2], roll: 0.004 * (rnd() - 0.5) });
            // (Nailed down at their ends.)
            for (const dx of [-0.3, 0.3]) for (const end of [0.03, l - 0.03]) here.add(turned([[0.0042, 0], [0.0036, 0.0008], [0, 0.0011]], 8), 'iron', { at: [x + w / 2 + dx * w, -0.0006, z + end] });
            z += l;
        }
        x += w;
    }
    here.add(board(2 * X + 0.6, 0.1, B - F + 0.6), 'iron', { at: [0, -0.09, (B + F) / 2] });

    // Walls, thick, and the ceiling between its beams.
    const { x0, x1, y0, y1, deep } = WINDOW, T = 0.3, wall = (a, b) => { const size = a.map((v, i) => Math.abs(b[i] - v)); here.add(board(...size, { ease: 0, grain: 'x' }), 'plaster', { at: a.map((v, i) => (v + b[i]) / 2), own: 0.5 }); };
    // (Each goes on into the next, and there are a loft and the neighbours behind them, so no light comes in at a corner.)
    const up = H + 0.6, side = X + 0.6;
    wall([-X - 0.8, -0.1, F - T], [-X, up, B + 0.8]);
    wall([X, -0.1, F - T], [X + 0.8, up, B + 0.8]);
    wall([-side, -0.1, B], [side, up, B + 0.8]);
    wall([-side, -0.1, F - T], [x0, up, F]);
    wall([x1, -0.1, F - T], [side, up, F]);
    wall([x0, -0.1, F - T], [x1, y0, F]);
    wall([x0, y1, F - T], [x1, up, F]);
    wall([-X - 0.8, H, F - T], [X + 0.8, H + 1.2, B + 0.8]);
    // (A shadow is kept by the far side of what casts it, and a hair of light
    // gets by where that is the very corner looked at: behind each of these
    // stands another.)
    wall([-X - 0.7, H + 0.14, F - T + 0.02], [X + 0.7, H + 1.1, B + 0.7]);
    for (const [a, b] of [[-side, x0 - 0.1], [x1 + 0.1, side]]) wall([a, 0, F - T + 0.02], [b, up, F - 0.14]);
    for (const s of [-1, 1]) wall([s < 0 ? -X - 0.7 : X + 0.14, 0, F - T + 0.02], [s < 0 ? -X - 0.14 : X + 0.7, up, B + 0.7]);
    for (const z of [-1.15, 0.1, 1.35]) here.add(board(2 * X + 0.2, 0.25, 0.15, { ease: 0.008 }), 'walnut', { at: [0, H - 0.03, z], roll: 0.002 });

    // Skirting, a rail at the height of a chair's back, and boarding under it.
    const run = (profile, line) => here.add(moulding(profile, line), 'paint');
    const skirt = [[0, 0], [0.022, 0], [0.022, 0.1], [0.016, 0.112], [0.012, 0.128], [0, 0.132]], rail = [[0, 0.86], [0.012, 0.868], [0.026, 0.878], [0.03, 0.89], [0.026, 0.9], [0.014, 0.906], [0, 0.908]];
    // (Run with the room to the right of the way: right along -x, down the sides.)
    for (const line of [[[X, F], [X, B], [-0.48, B]], [[-1.52, B], [-X, B], [-X, F]]]) { run(skirt, line); run(rail, line); }
    for (const [from, to, at] of [[F, B, (u) => [-X + 0.006, 0, u, Math.PI / 2]], [F, B, (u) => [X - 0.006, 0, u, -Math.PI / 2]], [-X, X, (u) => [u, 0, B - 0.006, Math.PI]]]) {
        for (let u = from; u < to - 0.01; u += 0.1) { const [x, , z, yaw] = at(u + 0.05); here.add(board(0.0985, 0.74, 0.012, { ease: 0.003, grain: 'y' }), 'paint', { at: [x, 0.495, z], yaw, own: 0.5 }); }
    }

    // The window: a frame let into the wall, a board to its sill, two lights of small panes.
    const W = x1 - x0, M = (x0 + x1) / 2, Z = F - 0.2;
    here.add(board(W + 0.16, 0.035, 0.36, { ease: 0.008 }), 'paint', { at: [M, y0 - 0.004, F - 0.12] });
    for (const [w, h, x, y] of [[0.055, y1 - y0, x0 + 0.027, (y0 + y1) / 2], [0.055, y1 - y0, x1 - 0.027, (y0 + y1) / 2], [0.06, y1 - y0, M, (y0 + y1) / 2], [W, 0.055, M, y1 - 0.027], [W, 0.05, M, y0 + 0.035]]) here.add(board(w, h, 0.075, { ease: 0.004 }), 'paint', { at: [x, y, Z] });
    const [nx, ny] = WINDOW.panes, half = nx / 2, light = (W - 0.055 * 2 - 0.06) / 2, low = y0 + 0.06, tall = y1 - 0.054 - low;
    for (const side of [0, 1]) {
        const left = side ? M + 0.03 : x0 + 0.055;
        for (let i = 1; i < half; i++) here.add(board(0.018, tall, 0.034, { ease: 0.005 }), 'paint', { at: [left + light * i / half, low + tall / 2, Z] });
        for (let j = 1; j < ny; j++) here.add(board(light, 0.018, 0.034, { ease: 0.005 }), 'paint', { at: [left + light / 2, low + tall * j / ny, Z] });
        // (A stay to hold it, and its pin.)
        here.add(board(0.16, 0.008, 0.005, { ease: 0.001 }), 'iron', { at: [left + light / 2, y0 + 0.052, Z + 0.045] });
        here.add(rod(0.004, 0.02, 10), 'iron', { at: [left + light / 2 + 0.06, y0 + 0.046, Z + 0.045] });
    }

    // A lining round it, on the room's side.
    for (const [a, b, c, d] of [[0.085, y1 - y0 + 0.17, x0 - 0.042, (y0 + y1) / 2 + 0.02], [0.085, y1 - y0 + 0.17, x1 + 0.042, (y0 + y1) / 2 + 0.02], [W + 0.17, 0.085, M, y1 + 0.062]]) here.add(board(a, b, 0.02, { ease: 0.006 }), 'paint', { at: [c, d, F + 0.009] });

    createDoor(stuff.place([-1.0, 0, B], Math.PI));
    const lamp = createLane(stuff, rnd);
    return { here, lamp,panes: { left: x0 + 0.055, right: x1 - 0.055, light, low, tall, z: Z, middle: M } };
}

/** A door of four panels, shut. */
function createDoor(here) {
    const w = 0.82, h = 1.98;
    for (const x of [-w / 2 - 0.05, w / 2 + 0.05]) here.add(board(0.1, h + 0.08, 0.035, { ease: 0.006 }), 'paint', { at: [x, (h + 0.08) / 2, 0.016] });
    here.add(board(w + 0.2, 0.1, 0.035, { ease: 0.006 }), 'paint', { at: [0, h + 0.06, 0.016] });
    here.add(board(w, h, 0.02), 'paint', { at: [0, h / 2, 0.008], own: 0.2 });
    const stile = 0.11, tops = [[0.2, 0.92], [1.05, 1.86]];
    for (const x of [-w / 2 + stile / 2, 0, w / 2 - stile / 2]) here.add(board(stile, h, 0.014, { ease: 0.003 }), 'paint', { at: [x, h / 2, 0.022], own: 0.3 });
    for (const [y, t] of [[0.1, 0.2], [0.985, 0.13], [h - 0.06, 0.12]]) here.add(board(w, t, 0.0145, { ease: 0.003 }), 'paint', { at: [0, y, 0.022], own: 0.4 });
    for (const x of [-0.178, 0.178]) for (const [a, b] of tops) here.add(board(0.19, b - a - 0.06, 0.012, { ease: 0.012 }), 'paint', { at: [x, (a + b) / 2, 0.018], own: 0.6 });
    // Its lock, and a brass knob.
    here.add(board(0.15, 0.1, 0.02, { ease: 0.002 }), 'iron', { at: [w / 2 - 0.1, 1.0, 0.035] });
    here.add(turned([[0, 0], [0.011, 0], [0.011, 0.018], [0.009, 0.024], [0.014, 0.03], [0.024, 0.038], [0.028, 0.05], [0.024, 0.062], [0.012, 0.069], [0, 0.07]], 24), 'brass', { at: [w / 2 - 0.06, 1.0, 0.04], tilt: Math.PI / 2 });
}

/** Across the lane: a row of old houses, their roofs and chimneys, and a tower beyond them. Returns the lane's lamp. */
function createLane(stuff, rnd) {
    const far = stuff.place([0, -2.9, 0]), front = -9.5;
    far.add(board(60, 0.1, 14), 'stone', { at: [0, -0.05, -8.5] });
    let x = -22;
    while (x < 20) {
        const w = 4.6 + 2.2 * rnd(), eaves = 4.6 + 1.5 * rnd(), deep = 7, rise = 2.4 + 0.8 * rnd(), mid = x + w / 2, set = 0.3 * rnd();
        const of = rnd() < 0.45 ? 'stucco' : 'brick', wash = rnd();
        far.add(plate([[[-w / 2, 0], [w / 2, 0], [w / 2, eaves], [-w / 2, eaves]]], 0.3, { ease: 0.01 }), of, { at: [mid, 0, front - set], own: wash });
        for (const s of [-1, 1]) far.add(plate([[[-deep / 2, 0], [deep / 2, 0], [deep / 2, eaves], [0, eaves + rise], [-deep / 2, eaves]]], 0.2, { ease: 0.01 }), of, { at: [mid + s * (w / 2 - 0.1), 0, front - set - deep / 2], yaw: Math.PI / 2, own: wash });
        // (A course under the eaves, and the gutter along them.)
        far.add(board(w, 0.16, 0.10, { ease: 0.01 }), 'stone', { at: [mid, eaves - 0.12, front - set + 0.18] });
        far.add(board(w, 0.09, 0.11, { ease: 0.03 }), 'iron', { at: [mid, eaves + 0.02, front - set + 0.40] });
        far.add(board(0.08, eaves, 0.08, { ease: 0.03 }), 'iron', { at: [x + 0.14, eaves / 2, front - set + 0.2] });
        const slope = Math.atan2(rise, deep / 2), run = Math.hypot(rise, deep / 2) + 0.35;
        for (const s of [-1, 1]) far.add(board(w + 0.1, 0.08, run, { ease: 0.01, grain: 'x' }), 'tile', { at: [mid, eaves + rise / 2 - 0.08, front - set - deep / 2 + s * (deep / 4 + 0.1)], tilt: s * slope });
        // (Its tiles lie on the board's upper face, drawn by its x and z.)
        const cx = mid + (rnd() - 0.5) * w * 0.6;
        far.add(board(0.75, 2.4, 0.6, { ease: 0.02, grain: 'x' }), 'brick', { at: [cx, eaves + rise + 0.2, front - set - deep / 2 - 0.3] });
        for (const dx of [-0.17, 0.17]) far.add(turned([[0.1, 0], [0.085, 0.36], [0.1, 0.4], [0.075, 0.4], [0.07, 0.1]], 12), 'tile', { at: [cx + dx, eaves + rise + 1.4, front - set - deep / 2 - 0.3] });
        const n = Math.round(w / 1.7);
        for (let i = 0; i < n; i++) for (const y of [1.5, 3.9]) {
            const wx = x + w * (i + 0.5) / n, own = rnd();
            if (y + 0.75 > eaves) continue;
            far.add(board(0.82, 1.28, 0.02, { grain: 'x' }), 'pane', { at: [wx, y, front - set + 0.155], own });
            for (const [a, b, c, d] of [[0.07, 1.36, -0.42, 0], [0.07, 1.36, 0.42, 0], [0.9, 0.07, 0, 0.66], [0.04, 1.28, 0, 0], [0.82, 0.04, 0, 0.05], [0.82, 0.025, 0, 0.35], [0.82, 0.025, 0, -0.3]]) far.add(board(a, b, 0.06, { ease: 0.006 }), 'paint', { at: [wx + c, y + d, front - set + 0.17] });
            far.add(board(1.02, 0.07, 0.2, { ease: 0.01 }), 'stone', { at: [wx, y - 0.69, front - set + 0.2] });
        }
        x += w;
    }
    // The church: a tower with a short spire. (It is kept under the midday sun,
    // which would have its shadow in the room, and soft as it is from so far.)
    const t = [-5.2, 0, -52], up = 19;
    far.add(board(6, up, 6, { ease: 0.05, grain: 'x' }), 'stone', { at: [t[0], up / 2, t[2]] });
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) far.add(turned([[0.5, 0], [0.5, 2], [0.36, 2.2], [0, 4.6]], 4), 'stone', { at: [t[0] + 2.7 * dx, up - 0.5, t[2] + 2.7 * dz], yaw: Math.PI / 4 });
    far.add(turned([[3.6, 0], [0, 7.5]], 8), 'tile', { at: [t[0], up, t[2]] });
    far.add(wire([[0, up + 7.5, 0], [0, up + 8.7, 0]], 0.05, 6), 'iron', { at: [t[0], 0, t[2]] });
    far.add(board(1.5, 3.2, 0.1), 'black', { at: [t[0], up - 4.5, t[2] + 3.0] });

    // A lamp in the lane: a post of cast iron and a lantern of four panes.
    const at = [-2.7, 0, -8.35], head = 3.55;
    far.add(turned([[0.17, 0], [0.17, 0.12], [0.12, 0.2], [0.10, 0.75], [0.13, 0.82], [0.07, 0.95], [0.05, 2.9], [0.085, 2.95], [0.05, 3.02], [0.036, 3.3], [0.06, 3.36], [0.03, head - 0.06], [0.13, head]], 16), 'iron', { at });
    far.add(put(rod(0.014, 0.7, 8), [0, 0, 0], { roll: Math.PI / 2 }), 'iron', { at: [at[0] + 0.35, 3.1, at[2]] });
    far.add(turned([[0.13, 0], [0.20, 0.40]], 4), 'gas', { at: [at[0], head, at[2]], yaw: Math.PI / 4 });
    far.add(turned([[0.20, 0.40], [0.235, 0.405], [0.235, 0.425], [0.10, 0.56], [0.10, 0.60], [0.04, 0.66], [0.04, 0.72], [0, 0.78]], 4), 'iron', { at: [at[0], head, at[2]], yaw: Math.PI / 4 });
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) far.add(wire([[0.093 * a, 0, 0.093 * b], [0.143 * a, 0.40, 0.143 * b]], 0.011, 6), 'iron', { at: [at[0], head, at[2]] });
    const lit = [at[0], head + 0.18 - 2.9, at[2]];
    return { at: lit, full: 110, node: stuff.scene.createLight({ type: 'point', color: [1, 0.66, 0.34], intensity: 0, range: 5.8, castsShadow: false, position: lit }) };
}
