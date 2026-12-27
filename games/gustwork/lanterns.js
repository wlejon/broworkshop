// lanterns.js — the pieces as things: a frame of dark wood with a lifted roof and
// four panes of paper, and the pictures cut into them: a number, and one of four
// landscapes that says the kind even without its colour.
import { board, Gathered, turned } from "/lib/nature/made.js";
import { hook } from "/lib/nature/build.js";

export const PIECES = 72, WIDE = 0.76, HIGH = 1.0;
const SIZE = 288;

/** Each kind's landscape, black on nothing, in a cell of 1 by 1: waves, reeds, a moon over hills, a flight of birds. */
const LANDS = [
    (c) => {
        for (let k = 0; k < 3; k++) {
            c.beginPath(); c.moveTo(0, 1);
            const y = 0.80 + 0.06 * k;
            for (let x = 0; x <= 1.001; x += 0.01) { const t = (x * 3 + k * 0.4) % 1; c.lineTo(x, y - 0.085 * Math.sin(Math.PI * t) ** 0.7 * (0.6 + 0.4 * t)); }
            c.lineTo(1, 1); c.globalAlpha = [0.35, 0.6, 1][k]; c.fill();
        }
    },
    (c) => {
        const r = (i) => { const v = Math.sin(i * 127.1) * 43758.5; return v - Math.floor(v); };
        for (let i = 0; i < 26; i++) {
            const x = i / 25, h = 0.10 + 0.24 * r(i) + 0.20 * Math.abs(x - 0.5), lean = 0.07 + 0.05 * r(i + 40);
            c.globalAlpha = i % 3 ? 1 : 0.5; c.lineWidth = 0.011;
            c.beginPath(); c.moveTo(x, 1); c.quadraticCurveTo(x, 1 - h * 0.6, x + lean, 1 - h); c.stroke();
            if (i % 2) { c.beginPath(); c.ellipse(x + lean * 0.8, 1 - h * 0.92, 0.011, 0.038, 0.45, 0, 7); c.fill(); }
        }
    },
    (c) => {
        c.globalAlpha = 0.45; c.beginPath(); c.arc(0.79, 0.24, 0.115, 0, 7); c.fill();
        for (let k = 0; k < 2; k++) {
            c.globalAlpha = k ? 1 : 0.5; c.beginPath(); c.moveTo(0, 1);
            for (let x = 0; x <= 1.001; x += 0.01) c.lineTo(x, (k ? 0.92 : 0.83) - 0.10 * Math.abs(Math.sin(x * (k ? 4.1 : 5.3) + k * 2 + 0.6)) - 0.02 * Math.sin(x * 31));
            c.lineTo(1, 1); c.fill();
        }
    },
    (c) => {
        const bird = (x, y, s) => { c.beginPath(); c.moveTo(x - s, y - s * 0.38); c.quadraticCurveTo(x - s * 0.4, y - s * 0.55, x, y); c.quadraticCurveTo(x + s * 0.4, y - s * 0.55, x + s, y - s * 0.38); c.quadraticCurveTo(x + s * 0.4, y - s * 0.22, x, y + s * 0.22); c.quadraticCurveTo(x - s * 0.4, y - s * 0.22, x - s, y - s * 0.38); c.fill(); };
        bird(0.17, 0.86, 0.10); bird(0.40, 0.93, 0.075); bird(0.62, 0.87, 0.085); bird(0.84, 0.92, 0.10); bird(0.86, 0.16, 0.07); bird(0.14, 0.20, 0.055);
    },
];

/** All 36 pictures as one texture: red where the board is whole, so that no light comes through. */
export function pictures() {
    const canvas = document.createElement('canvas'), W = SIZE * 9, H = SIZE * 4;
    canvas.width = W; canvas.height = H;
    const c = canvas.getContext('2d');
    c.clearRect(0, 0, W, H);
    for (let kind = 0; kind < 4; kind++) for (let n = 0; n < 9; n++) {
        c.save(); c.translate(n * SIZE, kind * SIZE); c.beginPath(); c.rect(0, 0, SIZE, SIZE); c.clip();
        c.save(); c.scale(SIZE, SIZE); c.fillStyle = c.strokeStyle = '#fff'; LANDS[kind](c); c.restore();
        c.globalAlpha = 1; c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = `600 ${SIZE * 0.80}px Georgia, "Times New Roman", serif`;
        c.fillText(String(n + 1), SIZE * 0.5, SIZE * 0.43);
        c.restore();
    }
    const { data } = c.getImageData(0, 0, W, H), out = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) { out[4 * i] = data[4 * i + 3]; out[4 * i + 3] = 255; }
    return { data: out, width: W, height: H, channels: 4, format: 'unorm8', mipmap: true };
}

/** A roof of four sides that sweep down and out and lift at the corners, from a square `top` wide to one `eave` wide, `y0` to `y1` high. */
function roof(top, eave, y0, y1) {
    const s = { p: [], n: [], q: [], i: [] }, U = 14, V = 8, thick = 0.022;
    const at = (side, u, v, under) => {
        const t = u * 2 - 1, r = (top + (eave - top) * v) / 2, x = t * r * (1 + 0.05 * v * v * t * t), out = r * (1 + 0.05 * v * v * t * t);
        const y = y1 - (y1 - y0) * (1 - (1 - v) ** 2.1) + 0.085 * v ** 3 * Math.abs(t) ** 3.2 - (under ? thick * (0.4 + 0.6 * v) : 0), c = [1, 0, -1, 0][side], d = [0, 1, 0, -1][side];
        return [x * c + out * d, y, out * c - x * d];
    };
    for (let side = 0; side < 4; side++) for (const under of [false, true]) {
        const first = s.p.length / 3;
        for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) {
            const u = i / U, v = j / V, e = 1e-3, p = at(side, u, v, under), a = at(side, u + e, v, under), b = at(side, u, v + e, under);
            const g = a.map((k, m) => k - p[m]), h = b.map((k, m) => k - p[m]); let n = [g[1] * h[2] - g[2] * h[1], g[2] * h[0] - g[0] * h[2], g[0] * h[1] - g[1] * h[0]];
            const l = Math.hypot(...n) || 1, up = (n[1] > 0) === !under ? 1 / l : -1 / l; n = n.map((k) => k * up);
            s.p.push(...p); s.n.push(...n); s.q.push(p[0], p[2], v);
        }
        for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const k = first + j * (U + 1) + i; s.i.push(k, k + 1, k + U + 1, k + 1, k + U + 2, k + U + 1); }
    }
    // The edge between its two skins.
    for (let side = 0; side < 4; side++) for (let i = 0; i < U; i++) {
        const k = s.p.length / 3, c = [1, 0, -1, 0][side], d = [0, 1, 0, -1][side];
        for (const [u, under] of [[i / U, 0], [(i + 1) / U, 0], [(i + 1) / U, 1], [i / U, 1]]) { const p = at(side, u, 1, under); s.p.push(...p); s.n.push(d, 0, c); s.q.push(p[0], p[1], 1); }
        s.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    return s;
}

/** The mesh of a lantern about its middle: colour x is 1 on paper, 0 on wood, 2 on the roof. */
function lantern() {
    const g = new Gathered(), w = WIDE, h = HIGH, post = 0.045, lo = -h / 2 + 0.05, hi = h / 2 - 0.24, b = (sx, sy, sz, x, y, z, of = 0) => g.add(board(sx, sy, sz, { ease: 0.008 }), of, { at: [x, y, z] });
    b(w * 0.86, 0.05, w * 0.86, 0, -h / 2 + 0.025, 0); b(w + 0.05, 0.035, w + 0.05, 0, lo + 0.018, 0);
    for (const x of [-1, 1]) for (const z of [-1, 1]) b(post, hi - lo, post, x * (w - post) / 2, (hi + lo) / 2, z * (w - post) / 2);
    for (const s of [-1, 1]) { b(w, 0.05, post, 0, hi - 0.012, s * (w - post) / 2); b(post, 0.05, w, s * (w - post) / 2, hi - 0.012, 0); }
    g.add(roof(w * 0.62, 1.05, hi - 0.03, h / 2 - 0.02), 2); b(w * 0.64, 0.04, w * 0.64, 0, h / 2 - 0.02, 0);
    // Under each corner of the roof hangs a small bell.
    for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(turned([[0, 0], [0.020, 0.0], [0.016, 0.022], [0.007, 0.040], [0, 0.044]], 10), 3, { at: [x * 0.505, hi - 0.052, z * 0.505] });
    const wood = g.mesh(), P = [], N = [], T = [], C = [], I = [], half = w / 2 - post, r = w / 2 - post * 0.6, y0 = lo + 0.035, y1 = hi - 0.036;
    for (let k = 0; k < 4; k++) {
        const c = [1, 0, -1, 0][k], s = [0, 1, 0, -1][k], at = P.length / 3;
        for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const x = (u * 2 - 1) * half, y = y1 + (y0 - y1) * v; P.push(x * c + r * s, y, r * c - x * s); N.push(s, 0, c); T.push(u, v); C.push(1, 0, 0, 1); }
        I.push(at, at + 2, at + 1, at, at + 3, at + 2);
    }
    const paper = new Mesh({ positions: new Float32Array(P), normals: new Float32Array(N), uvs: new Float32Array(T), colors: new Float32Array(C), indices: new Uint32Array(I) });
    return { wood, paper };
}

/** All 72 in the scene: `rows` is 16 floats each, as an instanced mesh takes them. */
export async function createLanterns(scene, field) {
    const { wood, paper } = lantern(), rows = new Float32Array(PIECES * 16), cut = pictures(), nodes = [];
    for (const [name, mesh, castsShadow] of [['frames', wood, true], ['paper', paper, false]]) {
        const node = scene.createInstancedMesh({ name, mesh, capacity: PIECES, instances: rows, castsShadow, doubleSided: false });
        await hook(node, 'lantern', {}, { pictures: cut, field: field.texture });
        nodes.push(node);
    }
    return {
        nodes, rows,
        /** Piece `id` (table.js's) stands at x, y, z, turned about z by `roll` and y by `yaw`, and burns as high as `burns`. */
        put(id, x, y, z, burns = 1, { yaw = 0, roll = 0, size = 1 } = {}) {
            const o = id * 16, cy = Math.cos(yaw), sy = Math.sin(yaw), c = Math.cos(roll), s = Math.sin(roll);
            rows.set([size * cy * c, -size * cy * s, size * sy, x, size * s, size * c, 0, y, -size * sy * c, size * sy * s, size * cy, z, id % 36, Math.floor(id % 36 / 9), burns, (id * 0.618034) % 1], o);
        },
        away(id) { rows.fill(0, id * 16, id * 16 + 16); },
        show() { for (const n of nodes) n.setInstances(rows); },
    };
}
