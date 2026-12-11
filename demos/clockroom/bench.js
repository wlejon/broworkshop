// bench.js — the clockmaker's bench under the window and what lies on it: a
// movement taken down, the tools it was done with, the lamp; and the lamp
// that hangs in the middle of the room.
import { board, oblong, plate, put, ring, rod, spiral, turned, wheel, wire } from "/lib/nature/made.js";
import { picture } from "/app/dials.js";
import { screw } from "/app/skeleton.js";

const FLAT = { tilt: -Math.PI / 2 }, TAU = 2 * Math.PI;
/** The bench (m): where its top is, how high, how wide, how deep. */
export const BENCH = { x: -0.35, z: -1.64, y: 0.80, w: 3.0, d: 0.68 };

export function createBench(stuff, rnd) {
    const { x, z, y, w, d } = BENCH, here = stuff.place([x, 0, z]), lights = [];
    // Three planks, with a lip at the back; a carcass of drawers at each end, and a rail between.
    for (let k = 0; k < 3; k++) here.add(board(w, 0.045, d / 3 - 0.0015, { ease: 0.004, grain: 'x' }), 'bench', { at: [0, y - 0.0225 - 0.0006 * k, -d / 2 + d / 6 + k * d / 3] });
    here.add(board(w, 0.075, 0.018, { ease: 0.004 }), 'bench', { at: [0, y + 0.03, -d / 2 + 0.005] });
    here.add(board(w - 0.16, 0.09, 0.028, { ease: 0.004 }), 'bench', { at: [0, y - 0.09, d / 2 - 0.05] });
    for (const s of [-1, 1]) {
        const cx = s * (w / 2 - 0.32), cw = 0.5;
        for (const t of [-1, 1]) here.add(board(0.024, y - 0.05, d - 0.08, { ease: 0.003, grain: 'y' }), 'bench', { at: [cx + t * (cw / 2 - 0.012), (y - 0.05) / 2, 0] });
        here.add(board(cw, y - 0.06, 0.012, { grain: 'y' }), 'bench', { at: [cx, (y - 0.05) / 2, -d / 2 + 0.05] });
        let yy = 0.07;
        for (const h of [0.2, 0.165, 0.135, 0.11]) {
            const out = rnd() < 0.25 ? 0.05 + 0.05 * rnd() : 0.002 * rnd();
            here.add(board(cw - 0.052, h - 0.006, 0.02, { ease: 0.003, grain: 'x' }), 'bench', { at: [cx, yy + h / 2, d / 2 - 0.05 + out] });
            if (out > 0.01) for (const t of [-1, 1]) here.add(board(0.01, h - 0.03, 0.2, { grain: 'z' }), 'bench', { at: [cx + t * (cw / 2 - 0.034), yy + h / 2 - 0.006, d / 2 - 0.16 + out] });
            for (const t of [-0.13, 0.13]) here.add(turned([[0.007, 0], [0.006, 0.007], [0.0075, 0.012], [0.0125, 0.017], [0.013, 0.023], [0.009, 0.028], [0, 0.029]], 18), 'brass', { at: [cx + t, yy + h / 2, d / 2 - 0.04 + out], tilt: Math.PI / 2 });
            yy += h;
        }
        here.add(board(cw, 0.024, 0.02, { grain: 'x' }), 'bench', { at: [cx, yy + 0.016, d / 2 - 0.05] });
        here.add(board(cw, 0.06, 0.02, { grain: 'x' }), 'bench', { at: [cx, 0.035, d / 2 - 0.06] });
    }
    const on = stuff.place([x, y, z]);
    mat(on, rnd);
    tools(on, rnd);
    vice(stuff.place([x + 1.12, y, z + 0.26], 0.12));
    jars(stuff, [x - 1.25, y, z - 0.2], rnd);
    stool(stuff.place([x + 0.28, 0, z + 0.78], 0.5));
    lights.push(deskLamp(stuff, [x + 0.62, y, z - 0.14], -0.35));
    lights.push(hanging(stuff, [0.35, 2.45, 0.55]));
    return { here: on, lights };
}

/** The movement being seen to: its plates and wheels laid out on a cloth, in the order they came. */
function mat(on, rnd) {
    const cx = -0.05, cz = 0.10;
    on.add(board(0.46, 0.003, 0.31, { ease: 0.0012 }), 'wool', { at: [cx, 0.0016, cz], yaw: 0.06, own: 0.1 });
    const at = (u, v, h = 0.0032) => [cx + u, h, cz + v];
    const flat = (shape, of, u, v, h, roll = rnd() * TAU, o = {}) => on.add(shape, of, { at: at(u, v, h), tilt: -Math.PI / 2, yaw: roll, ...o });
    // Its back plate, with the holes its pivots ran in and the pillars standing on it.
    const holes = [[0, 0.028, 0.0022], [0.012, -0.004, 0.0016], [-0.017, -0.012, 0.0019], [0.02, 0.024, 0.0013], [-0.02, 0.026, 0.0013], [0, -0.034, 0.0052]].map(([a, b, r]) => ring(r, 14, [a, b]));
    flat(plate([oblong(0.085, 0.108, 0.005, 4), ...holes], 0.0022), 'brass', -0.15, -0.045, 0.0043, 0.22, { own: 0.4 });
    for (const [a, b] of [[-0.034, -0.045], [0.034, -0.045], [-0.034, 0.045], [0.034, 0.045]]) {
        const c = Math.cos(0.22), s = Math.sin(0.22), px = a * c - b * s * -1, pz = -b * c - a * s;
        on.add(turned([[0.0038, 0], [0.0038, 0.002], [0.0026, 0.004], [0.0034, 0.013], [0.0026, 0.022], [0.0038, 0.024], [0.0038, 0.026], [0.0016, 0.026], [0.0016, 0.029], [0, 0.029]], 16), 'brass', { at: [cx - 0.15 + a * c + (-b) * s, 0.0054, cz - 0.045 + (-b) * c - a * s], own: 0.4 });
        void px; void pz;
    }
    flat(plate([oblong(0.085, 0.108, 0.005, 4), ...holes], 0.0022), 'brass', 0.165, 0.07, 0.0043, -0.5, { own: 0.45 });
    // Wheels, each on its arbor, leaning as they were put down.
    for (const [u, v, n, m, lean] of [[-0.045, -0.085, 78, 0.00062, 0.20], [0.02, -0.02, 84, 0.0007, 0.16], [0.075, -0.09, 60, 0.0006, 0.23], [-0.065, 0.02, 72, 0.00052, 0.25], [0.115, -0.015, 54, 0.00056, 0.2], [-0.01, 0.095, 64, 0.00058, 0.22]]) {
        const R = n * m / 2, roll = rnd() * TAU, o = { at: at(u, v, 0.0032 + R * Math.sin(lean) + 0.0006), tilt: -Math.PI / 2 + lean, yaw: roll };
        on.add(plate(wheel(n, m, { spokes: 5, bore: 0.0009 }), 0.0013, { ease: 0.0001, crease: 24 }), 'brass', { ...o, own: rnd() });
        on.add(put(rod(0.00095, 0.034, 10), [0, 0, -0.012], { tilt: Math.PI / 2 }), 'steel', o);
        on.add(put(plate(wheel(8, m * 1.05, { spokes: 0, bore: 0.0006, tip: 0.8, root: 1.2, broad: 0.42 }), 0.007), [0, 0, 0.0105]), 'steel', o);
    }
    // The mainspring, let out of its barrel.
    flat(wire(spiral(0.007, 0.028, 6.5, 24).map(([a, b]) => [a, b, 0]), 0.00045, 4), 'blue', 0.06, 0.085, 0.0068, 0.4);
    flat(turned([[0.020, 0], [0.021, 0.0008], [0.021, 0.013], [0.020, 0.0135], [0.019, 0.0135], [0.019, 0.0012], [0, 0.0012]], 36), 'brass', -0.12, 0.085, 0.0032, 0, { tilt: 0 });
    // Screws in a dish; some beside it.
    on.add(turned([[0, 0.0012], [0.024, 0.0012], [0.0275, 0.0042], [0.029, 0.0082], [0.030, 0.0082], [0.0285, 0.0036], [0.024, 0]], 36), 'enamel', { at: at(0.195, -0.11, 0.0032) });
    for (let k = 0; k < 26; k++) {
        const a = rnd() * TAU, r = 0.021 * Math.sqrt(rnd()), far = k > 20, u = far ? 0.14 + 0.03 * rnd() : 0.195 + r * Math.cos(a), v = far ? -0.06 + 0.05 * rnd() : -0.11 + r * Math.sin(a);
        on.add(turned([[0.0016, 0], [0.0016, 0.0009], [0.0008, 0.001], [0.0008, 0.0050], [0, 0.0054]], 10), rnd() < 0.6 ? 'blue' : 'steel', { at: at(u, v, (far ? 0.0040 : 0.0056) + 0.0022 * rnd() * (far ? 0 : 1)), tilt: Math.PI / 2 + 0.3 * (rnd() - 0.5), yaw: rnd() * TAU });
    }
}

/** A turned handle, `l` long, along y. */
const handle = (l, r) => turned([[0, 0], [r * 0.7, 0], [r, l * 0.06], [r * 0.95, l * 0.35], [r * 0.8, l * 0.7], [r * 0.55, l * 0.86], [r * 0.6, l * 0.95], [r * 0.45, l], [0, l]], 18);

function tools(on, rnd) {
    /** One that lies flat, its length along the bench at `yaw`. */
    const lie = (parts, u, v, yaw) => { for (const [shape, of, lift = 0, o = {}] of parts) on.add(put(shape, [0, 0, 0], { roll: -Math.PI / 2, ...o }), of, { at: [u, lift, v], yaw }); };
    // Screwdrivers, by size; a file or two; tweezers.
    for (let k = 0; k < 5; k++) { const r = 0.0036 + 0.0011 * k, l = 0.052 + 0.008 * k; lie([[handle(l, r), k % 2 ? 'black' : 'brass', r], [put(rod(r * 0.28, 0.05 + 0.012 * k, 10), [0, l, 0]), 'steel', r], [put(board(r * 0.62, 0.006, 0.0007), [0, l + 0.053 + 0.012 * k, 0]), 'steel', r]], 0.255 + 0.012 * rnd(), -0.085 + 0.036 * k, 0.12 * (rnd() - 0.5) + 0.08); }
    for (const [u, v, yaw, l] of [[0.46, 0.17, 0.35, 0.16], [0.50, 0.21, 0.28, 0.13]]) lie([[handle(0.085, 0.0095), 'bench', 0.0095], [put(board(0.011, l, 0.0035, { ease: 0.0008 }), [0, 0.085 + l / 2, 0]), 'iron', 0.0095]], u, v, yaw);
    const arm = (s) => wire(Array.from({ length: 12 }, (_, k) => { const t = k / 11; return [s * (0.0062 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.02)) ** 0.8 + 0.0003), 0.118 * t, 0]; }), (t) => 0.0017 * (1 - 0.75 * t), 6);
    lie([[arm(1), 'steel', 0.002], [arm(-1), 'steel', 0.002]], -0.385, 0.17, 0.5);
    // An eyeglass on its side, an oil cup under its glass, a small hammer.
    on.add(put(turned([[0.0125, 0], [0.0165, 0.004], [0.0150, 0.016], [0.0115, 0.027], [0.0115, 0.031], [0.0095, 0.031], [0.0095, 0.026], [0.0105, 0.004], [0.0115, 0]], 32), [0, 0, 0], { tilt: Math.PI / 2 - 0.12 }), 'black', { at: [0.23, 0.0155, 0.175], yaw: 0.9 });
    on.glass(put(turned([[0.0100, 0.0], [0.006, 0.0022], [0, 0.003]], 24), [0.23, 0.0155, 0.175], { tilt: Math.PI / 2 - 0.12, yaw: 0.9 }));
    on.add(turned([[0, 0], [0.018, 0], [0.019, 0.003], [0.014, 0.008], [0.0125, 0.016], [0.0165, 0.020], [0.0165, 0.022], [0.013, 0.0215], [0.010, 0.018], [0, 0.0175]], 32), 'slate', { at: [-0.36, 0, -0.10] });
    on.glass(put(turned([[0.0185, 0.021], [0.0165, 0.029], [0.009, 0.034], [0, 0.035]], 32), [-0.36, 0, -0.10]));
    lie([[rod(0.0045, 0.19, 14), 'bench', 0.0048], [put(turned([[0.0055, -0.028], [0.0065, -0.026], [0.0050, -0.012], [0.0050, 0.010], [0.0035, 0.026], [0, 0.027]].map(([r, h]) => [r, h]), 18), [0, 0.186, 0], { roll: Math.PI / 2 }), 'steel', 0.0065]], -0.60, 0.22, -0.45);
    // The book the work goes in, open, and a pencil; a few papers.
    const book = stuffBook(on, [-0.78, 0, 0.12], 0.22, rnd);
    void book;
    lie([[turned([[0, 0], [0.0012, 0.002], [0.0036, 0.016], [0.0036, 0.15], [0, 0.15]], 6), 'gilt', 0.0036]], -0.66, 0.245, 0.25);
    // Glass domes over small works waiting, and a row of little bottles.
    for (const [u, v, r, h] of [[0.36, -0.215, 0.045, 0.075], [0.26, -0.235, 0.034, 0.055]]) {
        on.add(turned([[0, 0], [r + 0.008, 0], [r + 0.010, 0.003], [r + 0.008, 0.010], [0, 0.010]], 40), 'black', { at: [u, 0, v] });
        const line = [[r, 0.010], [r, h - r * 0.6]];
        for (let k = 1; k <= 8; k++) line.push([r * Math.cos(k / 8 * Math.PI / 2), h - r * 0.6 + r * 0.6 * Math.sin(k / 8 * Math.PI / 2)]);
        on.glass(put(turned([...line, [0.004, h + 0.002], [0.0065, h + 0.007], [0, h + 0.0135]], 40), [u, 0, v]));
        on.add(plate(wheel(60, r * 0.021, { spokes: 4 }), 0.002), 'brass', { at: [u, 0.0125, v], ...FLAT });
        on.add(turned([[0.006, 0], [0.004, 0.006], [0.003, 0.02], [0.008, 0.022], [0.008, 0.026], [0, 0.028]], 18), 'brass', { at: [u, 0.013, v] });
    }
    for (let k = 0; k < 5; k++) bottle(on, [-0.28 + 0.055 * k + 0.012 * rnd(), 0, -0.265 + 0.02 * rnd()], 0.0135 + 0.004 * rnd(), 0.048 + 0.03 * rnd(), rnd);
    // A calliper and a rule.
    on.add(board(0.30, 0.0016, 0.024, { ease: 0.0004 }), 'steel', { at: [-0.42, 0.0009, 0.275], yaw: -0.04 });
    const leg = (s) => wire([[0, 0, 0], [s * 0.018, 0.035, 0], [s * 0.026, 0.075, 0], [s * 0.016, 0.11, 0], [s * 0.004, 0.128, 0]], (t) => 0.0028 - 0.0016 * t, 8);
    lie([[leg(1), 'steel', 0.003], [leg(-1), 'steel', 0.003], [put(turned([[0.006, 0], [0.006, 0.002], [0.004, 0.0032], [0, 0.0035]], 18), [0, 0, 0.002], { tilt: Math.PI / 2 }), 'brass', 0.003]], 0.72, 0.16, 2.5);
}

function bottle(on, [x, y, z], r, h, rnd) {
    on.add(turned([[0, 0], [r * 0.95, 0], [r, 0.002], [r, h * (0.25 + 0.4 * rnd())], [0, h * 0.45]], 24), 'oil', { at: [x, y + 0.0012, z] });
    on.glass(put(turned([[r * 1.05, 0], [r * 1.08, h * 0.02], [r * 1.08, h * 0.66], [r * 0.95, h * 0.75], [r * 0.46, h * 0.82], [r * 0.46, h * 0.93], [r * 0.62, h * 0.95], [r * 0.62, h]], 28), [x, y, z]), {}, { color: [0.8, 0.92, 0.86, 0.10] });
    on.add(turned([[r * 0.40, 0], [r * 0.48, h * 0.14], [0, h * 0.14]], 14), 'cork', { at: [x, y + h * 0.90, z] });
}

/** An open book, its leaves curling up from the gutter. */
function stuffBook(on, at, yaw, rnd) {
    const W = 0.15, H = 0.21, lines = picture(512, (g, S, T) => {
        g.fillStyle = '#e4dac0'; g.fillRect(0, 0, S, T);
        g.strokeStyle = 'rgba(90, 110, 140, 0.35)'; g.lineWidth = 1;
        for (let y = 50; y < T - 30; y += 22) { g.beginPath(); g.moveTo(24, y); g.lineTo(S - 24, y); g.stroke(); }
        g.strokeStyle = 'rgba(150, 50, 40, 0.5)';
        for (const x of [92, S - 86]) { g.beginPath(); g.moveTo(x, 20); g.lineTo(x, T - 20); g.stroke(); }
        g.fillStyle = 'rgba(28, 26, 60, 0.85)';
        g.font = 'italic 17px "Segoe Script", "Comic Sans MS", cursive';
        const says = ['Haas regulator', 'cleaned & oiled', 'new suspension', 'Mrs Pettifer, dial', 'cuckoo, bellows', 're-leathered', 'Drocourt, balance', 'staff turned', 'longcase, gut line', 'bushed 3rd wheel', 'Marti, strike', 'mainspring 19 mm', 'watch, crystal'];
        for (let y = 66, k = Math.floor(rnd() * 6); y < T - 60; y += 22, k++) {
            if (rnd() < 0.2) continue;
            g.fillText(String(1 + Math.floor(rnd() * 28)), 40, y); g.fillText(says[k % says.length], 104, y); g.fillText(`${Math.floor(rnd() * 9)}/${Math.floor(rnd() * 12)}`, S - 72, y);
        }
    }, 720);
    const leafOf = (s) => {
        const p = [], n = [], uv = [], i = [], N = 14;
        for (let k = 0; k <= N; k++) { const t = k / N, h = 0.010 + 0.011 * Math.sin(Math.PI * Math.min(1, t * 1.15) ** 0.6) * (1 - 0.6 * t), dh = k < N ? 0.02 * (0.5 - t) : -0.06; for (const v of [0, 1]) { p.push(s * t * W, h, (v - 0.5) * H); const l = Math.hypot(dh, 1); n.push(-s * dh / l, 1 / l, 0); uv.push(s > 0 ? t : 1 - t, v); } if (k) { const a = 2 * (k - 1); i.push(...(s > 0 ? [a, a + 1, a + 2, a + 2, a + 1, a + 3] : [a, a + 2, a + 1, a + 2, a + 3, a + 1])); } }
        return new Mesh({ positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(uv), indices: new Uint32Array(i) });
    };
    for (const s of [-1, 1]) {
        const node = on.picture(leafOf(s), lines, { position: at, roughness: 0.85, twoSided: true });
        node.setRotation(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2));
        on.add(board(W - 0.002, 0.010, H - 0.002, { ease: 0.001 }), 'paper', { at: [at[0] + s * (W / 2) * Math.cos(yaw), 0.0068, at[2] - s * (W / 2) * Math.sin(yaw)], yaw, own: 0.95 });
        on.add(board(W + 0.004, 0.003, H + 0.010, { ease: 0.001 }), 'leather', { at: [at[0] + s * (W / 2 + 0.001) * Math.cos(yaw), 0.0015, at[2] - s * (W / 2 + 0.001) * Math.sin(yaw)], yaw });
    }
    return lines;
}

/** A small iron vice, screwed to the edge. */
function vice(on) {
    for (const [s, y] of [[-1, 0.075], [1, 0.075]]) {
        on.add(board(0.085, 0.055, 0.022, { ease: 0.003 }), 'iron', { at: [0, y, s * 0.015] });
        on.add(board(0.082, 0.012, 0.010, { ease: 0.001 }), 'steel', { at: [0, y + 0.0235, s * 0.0075] });
    }
    on.add(board(0.045, 0.06, 0.05, { ease: 0.006 }), 'iron', { at: [0, 0.028, -0.028] });
    on.add(board(0.11, 0.010, 0.10, { ease: 0.003 }), 'iron', { at: [0, 0.005, -0.035] });
    on.add(put(rod(0.0075, 0.12, 16), [0, 0, 0], { tilt: Math.PI / 2 }), 'steel', { at: [0, 0.062, 0.0] });
    on.add(turned([[0, 0], [0.011, 0], [0.012, 0.002], [0.012, 0.016], [0.011, 0.018], [0, 0.018]], 20), 'iron', { at: [0, 0.062, 0.108], tilt: Math.PI / 2 });
    on.add(put(rod(0.0032, 0.10, 12), [0, 0, 0], { roll: 1.1 }), 'steel', { at: [0.044, 0.042, 0.118] });
    for (const s of [-1, 1]) on.add(turned([[0, -0.006], [0.0042, -0.004], [0.006, 0], [0.0042, 0.004], [0, 0.006]], 14), 'steel', { at: [0.044 - 0.0, 0.042, 0.118].map((v, i) => v + [-s * 0.05 * Math.sin(1.1) - (s < 0 ? 0 : 0) - 0.044, s * 0.05 * Math.cos(1.1) + 0.021, 0][i]), roll: 1.1 });
}

/** Jars of files, brushes and pegwood at the end of the bench. */
function jars(stuff, [x, y, z], rnd) {
    const on = stuff.place([x, y, z]);
    for (const [u, v, r, h, of] of [[0, 0, 0.042, 0.105, 'enamel'], [0.115, 0.03, 0.036, 0.088, 'oldBrass'], [0.02, 0.12, 0.030, 0.075, 'tile']]) {
        on.add(turned([[0, 0.004], [0, 0], [r * 0.9, 0], [r, 0.005], [r, h - 0.003], [r * 1.04, h], [r * 0.94, h], [r * 0.92, 0.008], [0, 0.008]], 36), of, { at: [u, 0, v] });
        const n = 6 + Math.floor(5 * rnd());
        for (let k = 0; k < n; k++) {
            const a = rnd() * TAU, lean = 0.12 + 0.16 * rnd(), l = h * (1.35 + 0.75 * rnd()), foot = [u - r * 0.5 * Math.cos(a), 0.010, v - r * 0.5 * Math.sin(a)], o = { at: foot, tilt: lean * Math.sin(a), roll: -lean * Math.cos(a) }, kind = rnd();
            if (kind < 0.4) { on.add(rod(0.0022 + 0.0016 * rnd(), l, 10), 'bench', o); }
            else if (kind < 0.7) { on.add(rod(0.0034, l * 0.8, 10), kind < 0.55 ? 'black' : 'bench', o); on.add(put(turned([[0.0042, 0], [0.0046, 0.012], [0.004, 0.013], [0.0052, 0.030], [0.002, 0.038], [0, 0.038]], 14), [0, l * 0.8, 0]), kind < 0.6 ? 'gilt' : 'leather', o); }
            else { on.add(board(0.008, l, 0.0028, { grain: 'y' }), 'iron', o); on.add(put(handle(0.06, 0.007), [0, l + 0.056, 0], { roll: Math.PI }), 'bench', o); }
        }
    }
}

/** A round stool on three legs. */
function stool(on) {
    on.add(turned([[0, 0], [0.12, 0], [0.155, 0.008], [0.165, 0.020], [0.160, 0.032], [0.13, 0.036], [0, 0.030]], 48), 'bench', { at: [0, 0.50, 0], own: 0.83 });
    for (let k = 0; k < 3; k++) {
        const a = k / 3 * TAU + 0.4, top = [0.085 * Math.cos(a), 0.505, 0.085 * Math.sin(a)], foot = [0.19 * Math.cos(a), 0, 0.19 * Math.sin(a)];
        on.add(wire(Array.from({ length: 14 }, (_, i) => foot.map((v, j) => v + (top[j] - v) * i / 13)), (t) => 0.011 + 0.0055 * Math.sin(Math.PI * t) + 0.003 * Math.sin(t * 22) * Math.sin(Math.PI * t), 14), 'bench', { own: 0.2 + 0.2 * k });
        const b = (k + 1) / 3 * TAU + 0.4, m = (q) => [0.152 * Math.cos(q), 0.19, 0.152 * Math.sin(q)];
        on.add(wire([m(a), m(b)], 0.0075, 10), 'bench');
    }
}

/** The bench lamp: a brass stem and arm, a green glass shade; its light falls on the work. */
function deskLamp(stuff, at, yaw) {
    const on = stuff.place(at, yaw);
    on.add(turned([[0, 0], [0.078, 0], [0.080, 0.004], [0.076, 0.011], [0.050, 0.017], [0.022, 0.025], [0.013, 0.038], [0.009, 0.05]], 48), 'brass', { own: 0.15 });
    on.add(turned([[0.009, 0.05], [0.007, 0.056], [0.0065, 0.35], [0.010, 0.356], [0.011, 0.366], [0.007, 0.374], [0.004, 0.39], [0, 0.394]], 24), 'brass', { own: 0.15 });
    const tip = [0, 0.335, 0.20];
    on.add(wire([[0, 0.36, 0], [0, 0.385, 0.035], [0, 0.398, 0.09], [0, 0.392, 0.15], [0, 0.375, 0.185], [0, 0.35, 0.2]], 0.0052, 12), 'brass');
    // (Its shade is one sheet seen from both sides: green without, white within.)
    const out = [[0.112, -0.078], [0.110, -0.070], [0.100, -0.040], [0.074, -0.012], [0.036, 0.004], [0.020, 0.008]], inn = out.map(([r, y]) => [r - 0.0028, y - 0.0020]).reverse();
    on.add(turned(out, 56, { crease: 50 }), 'shade', { at: tip, own: 0.2 });
    on.add(turned(inn, 56, { crease: 50 }), 'shade', { at: tip, own: 0.8 });
    on.add(turned([[0.1092, -0.080], [0.112, -0.078]], 56), 'shade', { at: tip, own: 0.8 });
    on.add(turned([[0.022, 0.004], [0.022, 0.014], [0.014, 0.022], [0.009, 0.030], [0, 0.030]], 28), 'brass', { at: tip });
    on.add(turned([[0, -0.062], [0.013, -0.056], [0.0185, -0.042], [0.015, -0.024], [0.009, -0.010], [0.009, 0]], 24), 'light', { at: tip });
    // A pull chain.
    for (let k = 0; k < 16; k++) on.add(turned([[0, -0.0016], [0.0016, 0], [0, 0.0016]], 8), 'brass', { at: [tip[0] + 0.03, tip[1] - 0.012 - 0.0042 * k, tip[2]] });
    const p = on.world([tip[0], tip[1] - 0.05, tip[2]]);
    const node = stuff.scene.createLight({ type: 'spot', color: [1, 0.66, 0.34], intensity: 0, range: 5, radius: 0.028, innerAngle: 0.75, outerAngle: 1.02, castsShadow: true, direction: [0, -1, 0], position: p });
    return { node, full: 420 };
}

/** The lamp over the room: white glass on a brass rod, that lights all of it a little. */
function hanging(stuff, at) {
    const on = stuff.place(at), tip = -0.50;
    on.add(turned([[0.045, 0.17], [0.045, 0.155], [0.03, 0.135], [0.008, 0.12]].reverse(), 32), 'brass', { at: [0, 0, 0] });
    on.add(put(rod(0.0045, 0.62, 12), [0, tip, 0]), 'brass');
    on.add(turned([[0.020, 0.0], [0.030, 0.006], [0.034, 0.022], [0.022, 0.036], [0.010, 0.046], [0, 0.046]], 32), 'brass', { at: [0, tip, 0] });
    const line = [[0, -0.155]];
    for (let k = 1; k <= 14; k++) { const t = k / 14 * 2.75; line.push([0.088 * Math.sin(t), -0.067 - 0.088 * Math.cos(t)]); }
    on.add(turned([...line, [0.030, 0.012]], 40, { crease: 60 }), 'light', { at: [0, tip, 0], own: 0.3 });
    const node = stuff.scene.createLight({ type: 'point', color: [1, 0.64, 0.33], intensity: 0, range: 9, radius: 0.085, castsShadow: true, position: [at[0], at[1] + tip - 0.067, at[2]] });
    return { node, full: 95, glass: 0.1 };
}

/** Screws at the corners of something, `w` x `h`, at [x, y, z] of a place. */
export const corners = (here, [x, y, z], w, h, r, rnd) => { for (const a of [-1, 1]) for (const b of [-1, 1]) screw(here, [x + a * w / 2, y + b * h / 2, z], r, rnd() * 3.1, 'brass'); };
