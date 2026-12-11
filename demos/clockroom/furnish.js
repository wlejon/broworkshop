// furnish.js — what stands about the room and hangs on its walls: the clocks
// in their places, a cabinet of small drawers, shelves, a rug, papers.
import { board, moulding, oblong, plate, put, ring, rod, turned, wire } from "/lib/nature/made.js";
import { carriage, cuckoo, dialClock, longcase, mantel, regulator, watch } from "/app/clocks.js";
import { disc, picture } from "/app/dials.js";
import { createSkeleton } from "/app/skeleton.js";
import { BENCH } from "/app/bench.js";
import { ROOM } from "/app/shell.js";

const { x: X, back: B, front: F } = ROOM, LEFT = Math.PI / 2, RIGHT = -Math.PI / 2, TAU = 2 * Math.PI;

export function furnish(stuff, works, rnd) {
    const clocks = {
        skeleton: createSkeleton(stuff.place([-0.93, BENCH.y, -1.79], 0.16), works, rnd),
        longcase: longcase(stuff.place([-X + 0.035, 0, 0.42], LEFT), works, rnd),
        cuckoo: cuckoo(stuff.place([-X, 1.78, -0.62], LEFT), works, rnd),
        regulator: regulator(stuff.place([X, 1.74, -0.86], RIGHT), works, rnd, { phase: 0.13 }),
        dial: dialClock(stuff.place([X, 1.98, -0.12], RIGHT), works, rnd),
        small: regulator(stuff.place([X, 1.70, 0.66], RIGHT), works, rnd, { h: 0.88, wood: 'mahogany', name: 'A. Willmann', town: 'Freiburg', off: 33, phase: 0.62, top: 'flat' }),
        mantel: mantel(stuff.place([X - 0.22, 0.882, 0.10], RIGHT + 0.06), works, rnd),
        carriage: carriage(stuff.place([X - 0.24, 0.882, 0.52], RIGHT - 0.25), works, rnd),
        school: dialClock(stuff.place([0.95, 2.02, B], Math.PI), works, rnd, { r: 0.128, name: 'Seth Thomas', town: 'Conn.', off: -140, wood: 'walnut' }),
    };
    watches(stuff, works, rnd);
    cabinet(stuff.place([X - 0.215, 0, 0.36], RIGHT), rnd);
    shelves(stuff.place([0.95, 0, B], Math.PI), rnd);
    rug(stuff.place([0.1, 0, 0.55], 0.05));
    papers(stuff, rnd);
    return clocks;
}

/** Watches that wait for their owners, on hooks in a board by the window, each with its ticket. */
function watches(stuff, works, rnd) {
    const at = [1.32, 1.62, F], here = stuff.place(at);
    here.add(plate([oblong(0.62, 0.44, 0.01)], 0.018, { ease: 0.003 }), 'walnut', { at: [0, 0, 0.010] });
    here.add(board(0.58, 0.40, 0.003), 'wool', { at: [0, 0, 0.0200], own: 0.5 });
    const names = ['Omega', 'Longines', 'Waltham', 'Elgin', 'Zenith', 'Hamilton', 'Tissot', 'Ulysse'];
    for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) {
        const x = -0.21 + 0.14 * i, y = 0.10 - 0.19 * j, r = 0.0215 + 0.004 * rnd();
        here.add(wire([[x, y + 0.062, 0.020], [x, y + 0.062, 0.032], [x, y + 0.058, 0.038], [x, y + 0.064, 0.043]], 0.0012, 8), 'brass');
        here.add(turned([[0.005, 0], [0.005, 0.001], [0, 0.0022]], 14), 'brass', { at: [x, y + 0.062, 0.021], tilt: Math.PI / 2 });
        if (j * 4 + i === 5) continue;   // (One is gone home.)
        const hung = r * 1.05 + 0.0085 + 0.0062, w = stuff.place([at[0] + x, at[1] + y + 0.058 - hung + 0.001, at[2] + 0.030 + r * 0.2]);
        watch(w, works, rnd, { r, of: rnd() < 0.55 ? 'gilt' : 'steel', off: Math.round((rnd() - 0.5) * 900), name: names[j * 4 + i] });
        // (Its ticket on a thread.)
        here.add(plate([oblong(0.030, 0.018, 0.002, 3), ring(0.0016, 8, [-0.011, 0])], 0.0004), 'paper', { at: [x + 0.026, y + 0.030, 0.027], roll: -1.25 + 0.3 * rnd(), own: 0.95 });
        here.add(wire([[x + 0.0035, y + 0.056, 0.036], [x + 0.014, y + 0.050, 0.032], [x + 0.0225, y + 0.0405, 0.028]], 0.0004, 5), 'cord');
    }
}

/** A low cabinet of many small drawers, each with a label and a knob. */
function cabinet(here, rnd) {
    const w = 1.15, h = 0.86, d = 0.41, nx = 8, ny = 7;
    here.add(board(w + 0.03, 0.022, d + 0.02, { ease: 0.005 }), 'walnut', { at: [0, h + 0.011, 0.005] });
    for (const s of [-1, 1]) here.add(board(0.024, h, d, { ease: 0.002, grain: 'y' }), 'walnut', { at: [s * (w / 2 - 0.012), h / 2, 0] });
    here.add(board(w - 0.04, h, 0.01), 'black', { at: [0, h / 2, d / 2 - 0.05] });
    here.add(moulding([[0, 0], [0.012, 0], [0.012, 0.055], [0.004, 0.068], [0, 0.07]], [[-w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2]]), 'walnut');
    const cw = (w - 0.048) / nx, y0 = 0.075, ch = (h - y0 - 0.012) / ny, label = picture(128, (g, S, T) => { g.fillStyle = '#d9cfb4'; g.fillRect(0, 0, S, T); g.strokeStyle = '#4a3a28'; g.lineWidth = 2; g.strokeRect(4, 4, S - 8, T - 8); g.fillStyle = '#2a2118'; g.font = '22px Georgia, serif'; g.textAlign = 'center'; g.fillText('Nº 14', S / 2, 34); }, 52);
    for (let j = 0; j <= ny; j++) here.add(board(w - 0.048, 0.009, d - 0.03, { grain: 'x' }), 'walnut', { at: [0, y0 + ch * j, 0.012] });
    for (let i = 1; i < nx; i++) here.add(board(0.009, h - y0 - 0.01, d - 0.03, { grain: 'y' }), 'walnut', { at: [-w / 2 + 0.024 + cw * i, (h + y0) / 2, 0.010] });
    const tag = disc(0.5, { square: true, sides: 4 });
    void tag;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const x = -w / 2 + 0.024 + cw * (i + 0.5), y = y0 + ch * (j + 0.5), out = rnd() < 0.07 ? 0.02 + 0.05 * rnd() : 0.0015 * rnd(), z = d / 2 - 0.012 + out;
        here.add(board(cw - 0.012, ch - 0.012, 0.014, { ease: 0.0022, grain: 'x' }), 'walnut', { at: [x, y, z] });
        if (out > 0.01) for (const s of [-1, 1]) here.add(board(0.006, ch - 0.03, 0.1, { grain: 'z' }), 'bench', { at: [x + s * (cw / 2 - 0.010), y - 0.005, z - 0.055] });
        here.add(turned([[0.0042, 0], [0.0036, 0.004], [0.0050, 0.0065], [0.0078, 0.010], [0.0076, 0.014], [0, 0.0165]], 16), 'brass', { at: [x, y - 0.014, z + 0.007], tilt: Math.PI / 2 });
        here.add(plate([oblong(0.048, 0.021, 0.002, 3), oblong(0.042, 0.015)], 0.0014), 'brass', { at: [x, y + 0.022, z + 0.0077] });
        here.add(board(0.044, 0.017, 0.0006), 'paper', { at: [x, y + 0.022, z + 0.0075], own: 0.9 + 0.1 * rnd() });
    }
    void label;
    // On it: a stack of two books and a bowl of keys.
    here.add(board(0.145, 0.026, 0.205, { ease: 0.002, grain: 'z' }), 'leather', { at: [0.42, h + 0.036, 0.02], yaw: 0.25 });
    here.add(board(0.135, 0.019, 0.19, { ease: 0.002, grain: 'z' }), 'leather', { at: [0.415, h + 0.0585, 0.025], yaw: 0.05 });
    here.add(turned([[0, 0.004], [0.032, 0.006], [0.052, 0.020], [0.060, 0.036], [0.062, 0.036], [0.054, 0.016], [0.034, 0.001], [0, 0]], 40), 'oldBrass', { at: [0.17, h + 0.022, 0.085] });
    for (let k = 0; k < 9; k++) key(here, [0.17 + 0.05 * (rnd() - 0.5), h + 0.034 + 0.004 * (k % 3), 0.085 + 0.05 * (rnd() - 0.5)], rnd);
}

/** A clock's winding key. */
function key(here, at, rnd) {
    const o = { at, yaw: rnd() * TAU, tilt: 0.25 * (rnd() - 0.5) };
    here.add(put(put(rod(0.0026, 0.026, 12), [0, 0, 0]), [0, 0, 0], { roll: Math.PI / 2 }), 'steel', o);
    for (const s of [-1, 1]) here.add(put(wire(ring(0.0068, 14).map(([a, b]) => [a, b, 0]), 0.0013, 7, true), [0.007, 0, s * 0.0075], { tilt: Math.PI / 2 }), 'steel', o);
}

/** Shelves on the far wall, beside the door: books, boxes, and what may come in useful. */
function shelves(here, rnd) {
    const w = 1.35, d = 0.24, ys = [0.98, 1.31, 1.64];
    for (const [k, y] of ys.entries()) {
        here.add(board(w, 0.024, d, { ease: 0.003 }), 'walnut', { at: [0, y, d / 2] });
        for (const s of [-1, 1]) here.add(plate([[[0, 0], [0.18, 0], [0.18, -0.018], [0.05, -0.06], [0.022, -0.15], [0, -0.15]]], 0.018, { ease: 0.002, crease: 35 }), 'walnut', { at: [s * 0.5, y - 0.012, 0], yaw: -Math.PI / 2 });
        let x = -w / 2 + 0.03;
        while (x < w / 2 - 0.08) {
            const kind = rnd(), top = y + 0.012;
            if (kind < 0.5) {
                // A run of books, some leaning.
                const n = 3 + Math.floor(6 * rnd());
                for (let i = 0; i < n && x < w / 2 - 0.05; i++) { const t = 0.016 + 0.026 * rnd(), h = 0.17 + 0.08 * rnd(), dd = 0.12 + 0.04 * rnd(), of = rnd() < 0.75 ? 'leather' : 'wool'; here.add(board(t, h, dd, { ease: 0.003, grain: 'y' }), of, { at: [x + t / 2, top + h / 2, d - 0.035 - dd / 2], roll: i === n - 1 && rnd() < 0.5 ? -0.12 : 0 }); if (rnd() < 0.6) for (const q of [0.2, 0.75]) here.add(board(t + 0.0006, 0.0022, 0.002), 'gilt', { at: [x + t / 2, top + h * q, d - 0.0355] }); x += t + 0.001; }
                x += 0.03;
            } else if (kind < 0.72) {
                const s = 0.11 + 0.08 * rnd(), h = 0.08 + 0.09 * rnd();
                here.add(board(s, h, 0.15, { ease: 0.002, grain: 'x' }), rnd() < 0.5 ? 'bench' : 'paper', { at: [x + s / 2, top + h / 2, d / 2 + 0.01], yaw: 0.1 * (rnd() - 0.5) });
                here.add(board(s + 0.005, 0.02, 0.155, { ease: 0.002, grain: 'x' }), 'bench', { at: [x + s / 2, top + h + 0.005, d / 2 + 0.01] });
                x += s + 0.03;
            } else {
                // A jar, with wheels or screws in it.
                const r = 0.032 + 0.018 * rnd(), h = r * (2.2 + rnd());
                here.add(turned([[0, 0], [r * 0.93, 0], [r * 0.93, h * (0.3 + 0.4 * rnd())], [0, h * 0.5]], 24), rnd() < 0.5 ? 'oldBrass' : 'steel', { at: [x + r, top + 0.002, d / 2 + 0.02] });
                here.glass(put(turned([[r, 0], [r, h * 0.86], [r * 0.8, h * 0.95], [r * 0.8, h]], 28), [x + r, top, d / 2 + 0.02]), {}, { color: [0.85, 0.95, 0.9, 0.10] });
                here.add(turned([[r * 0.86, 0], [r * 0.86, h * 0.14], [r * 0.8, h * 0.16], [0, h * 0.16]], 28), 'iron', { at: [x + r, top + h * 0.97, d / 2 + 0.02] });
                x += 2 * r + 0.025;
            }
        }
        void k;
    }
    // Under them, a chest with a blanket over it.
    here.add(board(1.1, 0.40, 0.42, { ease: 0.005 }), 'bench', { at: [0.02, 0.24, 0.23] });
    here.add(board(1.14, 0.03, 0.45, { ease: 0.006 }), 'bench', { at: [0.02, 0.455, 0.235] });
    here.add(board(0.07, 0.055, 0.008, { ease: 0.001 }), 'iron', { at: [0.02, 0.40, 0.443] });
    for (const s of [-1, 1]) here.add(board(0.035, 0.42, 0.006, { ease: 0.001 }), 'iron', { at: [0.02 + s * 0.42, 0.245, 0.442] });
    for (let k = 0; k < 3; k++) here.add(board(0.50 - 0.012 * k, 0.026, 0.36 - 0.01 * k, { ease: 0.012, grain: 'x' }), 'wool', { at: [0.22, 0.484 + 0.026 * k, 0.235], own: [0.8, 0.5, 0.1][k], yaw: 0.03 * (k - 1) });
}

/** A rug, worn, drawn as it was knotted. */
function rug(here) {
    const W = 1.9, D = 1.25, skin = picture(1024, (g, S, T) => {
        const red = '#5b1c17', blue = '#18243a', cream = '#b39b74', gold = '#8a5f2a';
        g.fillStyle = red; g.fillRect(0, 0, S, T);
        const band = (m, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.strokeRect(m, m, S - 2 * m, T - 2 * m); };
        band(16, 22, blue); band(34, 5, cream); band(66, 48, blue); band(98, 5, cream); band(112, 9, gold);
        const star = (x, y, r, a, b) => { for (const [k, c] of [[1, a], [0.62, b], [0.3, cream]]) { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 16; i++) { const q = i / 16 * TAU, f = r * k * (i % 2 ? 0.62 : 1); g.lineTo(x + f * Math.cos(q), y + f * Math.sin(q)); } g.fill(); } };
        for (let x = 66; x < S - 40; x += 74.3) { star(x, 66, 18, gold, red); star(x, T - 66, 18, gold, red); }
        for (let y = 66 + 74; y < T - 80; y += 67) { star(66, y, 18, gold, red); star(S - 66, y, 18, gold, red); }
        for (const [x, r] of [[S / 2, 150], [S / 2 - 250, 92], [S / 2 + 250, 92]]) { g.fillStyle = blue; g.beginPath(); for (let i = 0; i < 8; i++) { const q = (i + 0.5) / 8 * TAU; g.lineTo(x + 1.08 * r * Math.cos(q), T / 2 + 1.08 * r * Math.sin(q)); } g.fill(); star(x, T / 2, r, gold, blue); star(x, T / 2, r * 0.6, red, cream); }
        for (const [x, y] of [[190, 190], [S - 190, 190], [190, T - 190], [S - 190, T - 190], [390, 170], [S - 390, 170], [390, T - 170], [S - 390, T - 170]]) star(x, y, 34, blue, gold);
        // (Knots, and where feet have gone over it.)
        const px = g.getImageData(0, 0, S, T), a = px.data;
        for (let y = 0; y < T; y++) for (let x = 0; x < S; x++) {
            const i = 4 * (y * S + x), knot = 0.82 + 0.3 * ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 + 1) % 1 * 0.6, row = 0.93 + 0.07 * Math.sin(y * 2.1), worn = Math.exp(-(((x / S - 0.46) / 0.26) ** 2 + ((y / T - 0.35) / 0.3) ** 2)) * 0.5;
            for (let c = 0; c < 3; c++) a[i + c] = Math.min(255, (a[i + c] * (1 - worn * 0.55) + [118, 98, 76][c] * worn * 0.55) * knot * row * 1.0);
        }
        g.putImageData(px, 0, 0);
    }, 674), p = [], n = [], uv = [], i = [], N = 40;
    for (let b = 0; b <= N; b++) for (let a = 0; a <= N; a++) {
        const u = a / N, v = b / N, edge = Math.min(u, 1 - u, v, 1 - v);
        p.push((u - 0.5) * W, 0.0025 + 0.0055 * Math.min(1, edge * 60) + 0.0022 * Math.sin(u * 9 + 2 * v) * Math.sin(v * 7), (v - 0.5) * D); n.push(0, 1, 0); uv.push(u, v);
        if (a < N && b < N) { const k = b * (N + 1) + a; i.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2); }
    }
    const mesh = new Mesh({ positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(uv), indices: new Uint32Array(i) });
    mesh.computeNormals();
    here.picture(mesh, skin, { roughness: 0.97 });
    for (const s of [-1, 1]) for (let k = 0; k < 120; k++) here.add(wire([[s * W / 2, 0.003, (k / 119 - 0.5) * (D - 0.01)], [s * (W / 2 + 0.025), 0.0022, (k / 119 - 0.5) * (D - 0.01) + 0.004 * Math.sin(k * 2.4)], [s * (W / 2 + 0.048), 0.0016, (k / 119 - 0.5) * (D - 0.01) + 0.008 * Math.sin(k * 5.1)]], 0.0013, 4), 'cord');
}

/** Drawings pinned beside the window. */
function papers(stuff, rnd) {
    const draw = (kind) => picture(512, (g, S, T) => {
        g.fillStyle = ['#d8ceb0', '#cfd3cf', '#ddd3b8'][kind]; g.fillRect(0, 0, S, T);
        g.strokeStyle = g.fillStyle = kind === 1 ? '#24406b' : '#33291f'; g.lineWidth = 1.6;
        const ringAt = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); };
        if (kind === 0) {
            // An escapement: the wheel, its anchor, the lines of its action.
            const x = S / 2, y = T * 0.64, R = 150;
            ringAt(x, y, R * 0.84); ringAt(x, y, 26); ringAt(x, y, 8);
            g.beginPath(); for (let k = 0; k <= 30; k++) { const a = k / 30 * TAU, w = TAU / 30; g.lineTo(x + R * 0.84 * Math.cos(a), y + R * 0.84 * Math.sin(a)); g.lineTo(x + R * Math.cos(a + w * 0.75), y + R * Math.sin(a + w * 0.75)); g.lineTo(x + R * 0.84 * Math.cos(a + w * 0.9), y + R * 0.84 * Math.sin(a + w * 0.9)); } g.stroke();
            for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; g.beginPath(); g.moveTo(x + 26 * Math.cos(a), y + 26 * Math.sin(a)); g.lineTo(x + R * 0.8 * Math.cos(a), y + R * 0.8 * Math.sin(a)); g.stroke(); }
            g.beginPath(); g.moveTo(x - R * 0.74, y - R * 0.68); g.quadraticCurveTo(x - 70, y - R * 1.55, x, y - R * 1.42); g.quadraticCurveTo(x + 70, y - R * 1.55, x + R * 0.74, y - R * 0.68); g.stroke(); ringAt(x, y - R * 1.42, 10);
            g.setLineDash([7, 5]); g.beginPath(); g.moveTo(x, y); g.lineTo(x - R * 0.74, y - R * 0.68); g.lineTo(x, y - R * 1.42); g.lineTo(x + R * 0.74, y - R * 0.68); g.closePath(); g.stroke(); g.setLineDash([]);
            g.font = 'italic 24px Georgia, serif'; g.fillText('Échappement à ancre', 60, 60); g.font = 'italic 16px Georgia, serif'; g.fillText('30 dents · levée 1½°', 60, 88);
        } else if (kind === 1) {
            for (const [x, y, r] of [[170, 480, 120], [300, 330, 92], [215, 200, 70], [300, 110, 42]]) { ringAt(x, y, r); ringAt(x, y, r * 0.9); ringAt(x, y, r * 0.14); }
            g.font = '16px Georgia, serif'; for (const [t, x, y] of [['96', 160, 350], ['80', 380, 300], ['72', 120, 190], ['30', 352, 92]]) g.fillText(t, x, y);
            g.beginPath(); g.moveTo(170, 480); g.lineTo(300, 330); g.lineTo(215, 200); g.lineTo(300, 110); g.stroke();
            g.font = 'italic 22px Georgia, serif'; g.fillText('Train, half seconds', 40, 46);
        } else {
            g.font = '18px Georgia, serif';
            for (let y = 60; y < T - 40; y += 26) { let x = 46; while (x < S - 90) { const w = 24 + 60 * rnd(); g.fillRect(x, y, w, 2.4); x += w + 10; } }
        }
        for (let k = 0; k < 30; k++) { const x = S * rnd(), y = T * rnd(), r = 20 + 60 * rnd(), f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, 'rgba(110, 80, 40, 0.06)'); f.addColorStop(1, 'rgba(110, 80, 40, 0)'); g.fillStyle = f; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    }, 660);
    const sheet = (w, h, curl) => {
        const p = [], uv = [], i = [], N = 10;
        for (let b = 0; b <= N; b++) for (let a = 0; a <= N; a++) { const u = a / N, v = b / N, low = Math.max(0, v - 0.35); p.push((u - 0.5) * w, (0.5 - v) * h, 0.002 + curl * low * low * (0.4 + (u - 0.3) ** 2 * 1.4)); uv.push(u, v); if (a < N && b < N) { const k = b * (N + 1) + a; i.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2); } }
        const m = new Mesh({ positions: new Float32Array(p), uvs: new Float32Array(uv), indices: new Uint32Array(i) });
        m.computeNormals();
        return m;
    };
    for (const [x, y, z, yaw, w, kind, roll] of [[-1.93, 1.72, F, 0, 0.27, 0, 0.02], [-2.18, 1.50, F, 0, 0.21, 2, -0.04], [-1.78, 1.36, F, 0, 0.20, 1, 0.035]]) {
        const h = w * 660 / 512, here = stuff.place([x, y, z], yaw), node = here.picture(sheet(w, h, 0.05), draw(kind), { roughness: 0.9, twoSided: true, castsShadow: true });
        node.setRotation(0, 0, Math.sin(roll / 2), Math.cos(roll / 2));
        here.add(turned([[0.0045, 0], [0.005, 0.0015], [0.0035, 0.004], [0, 0.005]], 14), 'brass', { at: [0, h / 2 - 0.012, 0.003], tilt: Math.PI / 2 });
    }
}
