// lib/tailor/picture.js — the garment as it hangs, seen from the front, the side and the back: drawn on
// the CPU into plain pixels, the same everywhere; and put into a bro scene. Its cloth carries the
// pattern it was cut with, so that it can be seen whether the stripes meet.

import { normal } from './drape.js';

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), linear = (c) => c.map((v) => v ** 2.2);
const PAPER = [0.955, 0.95, 0.94], DUMMY = linear([0.8, 0.77, 0.71]);
export const VIEWS = { front: 0, side: 90, back: 180, 'three quarters': 38 };

// The colour of the cloth at a place of a flat piece, by its repeat.
function weave(fabric, base) {
    const [rx, ry] = fabric.repeat || [0, 0], pale = base.map((v) => v + (0.86 - v) * 0.85), half = base.map((v, i) => (v + pale[i]) / 2);
    return (u, v) => { if (!rx && !ry) return base; const on = (x, r) => (r ? (((x / r + 0.25) % 1) + 1) % 1 < 0.5 : false), a = on(u, rx), b = on(v, ry); return a && b ? base : a || b ? (rx && ry ? half : base) : pale; };
}
// Blue where it is pressed together, grey, yellow and red where it is pulled.
const heat = (s, limit) => { const t = Math.max(-1, Math.min(1.5, s / limit)); return linear(t < 0 ? [0.62 + 0.32 * t, 0.68 + 0.14 * t, 0.72] : t < 1 ? [0.62 + 0.33 * t, 0.68 + 0.08 * t, 0.72 - 0.5 * t] : [0.95 - 0.1 * (t - 1), 0.76 - 1.2 * (t - 1), 0.22]); };

// Normals at the points of one half. Points of the same `key` share theirs; in the `middle`, where the other half goes on, they look straight ahead, but for the crest of a fold pressed flat against its mirror image, which looks as the fold does.
function normalsOf(P, I, { side = () => 1, key = (i) => i, middle = (i) => Math.abs(P[3 * i]) < 1e-3 } = {}) {
    const N = new Float32Array(P.length), sum = new Map();
    for (let t = 0; t < I.length; t += 3) { const v = [I[t], I[t + 1], I[t + 2]], n = normal(...v.map((i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]])), s = side(t / 3); for (const i of v) { const g = sum.get(key(i)) || sum.set(key(i), [0, 0, 0]).get(key(i)); for (let c = 0; c < 3; c++) g[c] += n[c] * s; } }
    for (let i = 0; i < P.length / 3; i++) { const g = sum.get(key(i)); if (!g) continue; const x = middle(i) && Math.hypot(g[1], g[2]) > 0.3 * Math.abs(g[0]) ? 0 : g[0], l = Math.hypot(x, g[1], g[2]) || 1; N[3 * i] = x / l; N[3 * i + 1] = g[1] / l; N[3 * i + 2] = g[2] / l; }
    return N;
}
// How the cloth of a drape is lit: each piece by its outer side, and as one across its seams. A fold that only leans on the middle is not of it.
const lit = (drape, m) => ({ side: (t) => drape.ways[m.piece[m.indices[3 * t]]], key: (i) => drape.map[i], middle: (i) => !!drape.sim.flat[drape.map[i]] });
const axes = (turn) => { const a = turn * Math.PI / 180, tilt = 0.06; return { right: [Math.cos(a), 0, -Math.sin(a)], front: [Math.sin(a) * Math.cos(tilt), Math.sin(tilt), Math.cos(a) * Math.cos(tilt)], up: [-Math.sin(a) * Math.sin(tilt), Math.cos(tilt), -Math.cos(a) * Math.sin(tilt)] }; }, dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const degrees = (view) => { const turn = typeof view === 'number' ? view : VIEWS[view]; if (turn === undefined) throw new RangeError(`tailor: a view is ${Object.keys(VIEWS).join(', ')} or degrees, not '${view}'`); return turn; };
/** Where the garment lies in a view, with some room about it, and how many pixels a cm can have: { mid, scale }. */
export function frame(drape, { view = 'front', width = 420, height = 760 } = {}) {
    const { right, up } = axes(degrees(view)), P = drape.mesh.positions, lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) for (const s of [1, -1]) { const p = [P[i] * s, P[i + 1], P[i + 2]], q = [dot(p, right), dot(p, up)]; for (const j of [0, 1]) { lo[j] = Math.min(lo[j], q[j]); hi[j] = Math.max(hi[j], q[j]); } }
    const room = 2 * Math.max(6, (hi[1] - lo[1]) * 0.12);
    return { mid: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2], scale: Math.min(width / (hi[0] - lo[0] + room), height / (hi[1] - lo[1] + room)) };
}

/**
 * One view as { width, height, data }, RGBA. `view` is a name of VIEWS or degrees round it. `strain`: coloured
 * by how the cloth is stretched across. `figure: false` leaves the dummy out. `pixels`: how many a cm has, else as many as there is room for.
 */
export function render(drape, { view = 'front', width = 420, height = 760, strain = false, color = null, figure = true, pixels = 0 } = {}) {
    const { right, front, up } = axes(degrees(view)), m = drape.mesh, dummy = figure && drape.figure ? drape.figure.mesh : null, k = 2, W = width * k, H = height * k, both = drape.pattern.hang !== 'rail';
    // What is in the picture: the garment, and of the dummy as much as is about it.
    const own = frame(drape, { view, width, height }), mid = own.mid, scale = (pixels || own.scale) * k, depth = new Float32Array(W * H).fill(-1e9), ink = new Float32Array(3 * W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = 1 - 0.1 * y / H; for (let c = 0; c < 3; c++) ink[3 * (y * W + x) + c] = PAPER[c] ** 2.2 * v; }
    const lamp = (() => { const l = [right[0] * -0.5 + up[0] * 0.65 + front[0] * 0.75, right[1] * -0.5 + up[1] * 0.65 + front[1] * 0.75, right[2] * -0.5 + up[2] * 0.65 + front[2] * 0.75], n = Math.hypot(...l); return l.map((v) => v / n); })();
    const put = (p) => [W / 2 + (dot(p, right) - mid[0]) * scale, H / 2 - (dot(p, up) - mid[1]) * scale, dot(p, front)];

    // `back`: so many cm further off than it is.
    const draw = (P, I, paint, how = {}, back = 0) => {
        const N = normalsOf(P, I, how), side = how.side || (() => 1);
        for (const s of both || P !== m.positions ? [1, -1] : [1]) for (let t = 0; t < I.length; t += 3) {
            const v = [I[t], I[t + 1], I[t + 2]], q = v.map((i) => put([P[3 * i] * s, P[3 * i + 1], P[3 * i + 2]])), [A, B, C] = q, d = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
            if (Math.abs(d) < 1e-6) continue;
            // Which side one sees is the triangle's own matter: near an outline the smooth normals of its corners already look away.
            const g = normal(...v.map((i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]])), turned = (g[0] * s * front[0] + g[1] * front[1] + g[2] * front[2]) * side(t / 3) < 0 ? -1 : 1;
            const x0 = Math.max(0, Math.ceil(Math.min(A[0], B[0], C[0]) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(A[0], B[0], C[0]) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(A[1], B[1], C[1]) - 0.5));
            for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
                const px = x + 0.5, py = y + 0.5, b = ((px - A[0]) * (C[1] - A[1]) - (py - A[1]) * (C[0] - A[0])) / d, c = ((B[0] - A[0]) * (py - A[1]) - (B[1] - A[1]) * (px - A[0])) / d, e = 1 - b - c;
                if (b < -1e-6 || c < -1e-6 || e < -1e-6) continue;
                const z = A[2] * e + B[2] * b + C[2] * c - back, o = y * W + x;
                if (z <= depth[o]) continue;
                const n = [0, 1, 2].map((j) => (N[3 * v[0] + j] * e + N[3 * v[1] + j] * b + N[3 * v[2] + j] * c) * (j ? 1 : s) * turned), away = Math.min(0, dot(n, front));
                for (let j = 0; j < 3; j++) n[j] -= front[j] * away;
                const l = Math.hypot(...n) || 1, facing = dot(n, front) / l, light = dot(n, lamp) / l, shade = (0.3 + 0.12 * n[1] / l + 0.78 * Math.max(0, light) + 0.1 * (1 - facing) ** 3) * (how.side && turned < 0 ? 0.62 : 1), base = paint.at(t / 3, v, e, b, c);
                depth[o] = z;
                for (let j = 0; j < 3; j++) ink[3 * o + j] = base[j] * shade;
            }
        }
    };
    // Cloth touches the dummy at its points, and between them a round shoulder would come through.
    if (dummy) draw(dummy.positions, dummy.indices, { at: () => DUMMY }, {}, 1.2);
    const p = drape.pattern, cloths = drape.pieces.map((q) => weave(p.fabric, linear(rgb(q.color || color || p.fabric.color)))), limit = p.fabric.knit ? 0.45 * p.fabric.stretch / 100 : 0.03;
    // Neighbours are lit alike across a seam. The right side is the one that looks outwards.
    draw(m.positions, m.indices, {
        at: (t, v, e, b, c) => { if (strain) return heat(drape.strain[t][0], limit); const u = m.uvs, i = v[0], j = v[1], l = v[2]; return cloths[m.piece[i]](u[2 * i] * e + u[2 * j] * b + u[2 * l] * c, u[2 * i + 1] * e + u[2 * j + 1] * b + u[2 * l + 1] * c); },
    }, lit(drape, m));
    // Seams, hems and pockets: a darker line where it is not behind something.
    for (const l of drape.lines) for (const s of both ? [1, -1] : [1]) {
        const q = l.points.map((v) => put([v[0] * s, v[1], v[2]])), wide = l.kind === 'button' ? 1.1 * scale / 2 : Math.max(1, 0.22 * scale / 2);
        const spot = ([x, y, z]) => { for (let j = Math.floor(y - wide); j <= y + wide; j++) for (let i = Math.floor(x - wide); i <= x + wide; i++) { if (i < 0 || j < 0 || i >= W || j >= H || (i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2 > wide * wide) continue; const o = j * W + i; if (z < depth[o] - 0.9 || depth[o] < -1e8) continue; if (l.kind === 'button') { for (let c = 0; c < 3; c++) ink[3 * o + c] = 0.8; } else if (!marks[o]) { marks[o] = 1; for (let c = 0; c < 3; c++) ink[3 * o + c] *= l.kind === 'seam' ? 0.72 : 0.8; } } };
        const marks = new Uint8Array(W * H);
        if (q.length === 1) { spot(q[0]); continue; }
        for (let i = 1; i < q.length; i++) { const n = Math.max(1, Math.ceil(Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]) / 1.2)); if (n > 400) continue; for (let j = 0; j <= n; j++) if (l.kind !== 'hem' || Math.floor((i * 7 + j) / 4) % 2) spot([0, 1, 2].map((c) => q[i - 1][c] + (q[i][c] - q[i - 1][c]) * j / n)); }
    }
    const data = new Uint8ClampedArray(4 * width * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const o = 4 * (y * width + x);
        for (let c = 0; c < 3; c++) { let v = 0; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) v += Math.min(1, ink[3 * ((y * k + j) * W + x * k + i) + c]); data[o + c] = Math.round(255 * (v / (k * k)) ** (1 / 2.2)); }
        data[o + 3] = 255;
    }
    return { width, height, data };
}

/** Several views side by side, as one picture. */
export function beside(pictures) {
    const width = pictures.reduce((n, p) => n + p.width, 0), height = Math.max(...pictures.map((p) => p.height)), data = new Uint8ClampedArray(4 * width * height).fill(255);
    let at = 0;
    for (const p of pictures) { for (let y = 0; y < p.height; y++) data.set(p.data.subarray(4 * y * p.width, 4 * (y + 1) * p.width), 4 * (y * width + at)); at += p.width; }
    return { width, height, data };
}
export function writePng(path, p) { bro.image.encodePngFile(path, new Uint8Array(p.data.buffer, p.data.byteOffset, p.data.length), p.width, p.height, 4); return path; }

/** A point of a piece on its cloth, in cm from where the cloth's pattern begins, so that a `match` point lies on it. `other`: of the piece cut the other way round. */
export const onCloth = (q, other = false) => {
    const a = -(q.grain + (q.bias ? 45 : 0)) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), [mx, my] = q.match || [0, 0];
    return ([x, y]) => { const u = (x - mx) * (other ? -1 : 1), v = y - my; return [u * c - v * s, u * s + v * c]; };
};
// Both halves of a mesh, in metres.
function whole({ positions: P, indices: I }, how) {
    const c = P.length / 3, N = normalsOf(P, I, how), normals = new Float32Array(6 * c), positions = new Float32Array(6 * c), indices = new Uint32Array(2 * I.length);
    // Where a fold is pressed against its mirror image the two lie a cloth's thickness apart, not in one plane.
    const x = (i) => (how && !how.middle(i) ? Math.max(0.1, P[3 * i]) : P[3 * i]);
    for (let i = 0; i < c; i++) for (const s of [0, 1]) { const o = 3 * (i + s * c); normals[o] = N[3 * i] * (s ? -1 : 1); normals[o + 1] = N[3 * i + 1]; normals[o + 2] = N[3 * i + 2]; positions[o] = x(i) * (s ? -0.01 : 0.01); positions[o + 1] = P[3 * i + 1] * 0.01; positions[o + 2] = P[3 * i + 2] * 0.01; }
    // Each triangle goes round as its outer side is seen: a piece may have been cut the other way round.
    for (let t = 0; t < I.length; t += 3) { const [a, b, d] = how && how.side(t / 3) < 0 ? [I[t], I[t + 2], I[t + 1]] : [I[t], I[t + 1], I[t + 2]]; indices.set([a, b, d], t); indices.set([a + c, d + c, b + c], I.length + t); }
    return { positions, normals, indices };
}
/**
 * All of a drape as plain arrays, in metres, both halves of it: { cloth: { positions, normals, indices, uvs, strain }, dummy, lines, buttons }.
 * `uvs` are cm on the cloth (see onCloth); `strain` is a colour (r, g, b, 1, linear) a point; `lines` pairs of points along
 * seams, hems and pockets, a little off the cloth.
 */
export function solid(drape, { figure = true } = {}) {
    const m = drape.mesh, n = drape.count, both = drape.pattern.hang !== 'rail', cloth = whole(m, lit(drape, m)), uvs = cloth.uvs = new Float32Array(4 * n), strain = cloth.strain = new Float32Array(8 * n), f = drape.pattern.fabric, limit = f.knit ? 0.45 * f.stretch / 100 : 0.03;
    const ways = drape.pieces.map((q) => [onCloth(q), onCloth(q, true)]), sum = new Float32Array(2 * n), o = [0, 0, 0, 0], out = { cloth, dummy: null, lines: null, buttons: [] };
    drape.tris.forEach((t, i) => { for (const v of t) { sum[2 * v] += drape.strain[i][0]; sum[2 * v + 1]++; } });
    for (let i = 0; i < n; i++) { const c = heat(sum[2 * i] / (sum[2 * i + 1] || 1), limit); for (const s of [0, 1]) { uvs.set(ways[drape.of[i]][s](drape.uv[i]), 2 * (i + s * n)); strain.set([...c, 1], 4 * (i + s * n)); } }
    if (!both) cloth.indices = cloth.indices.slice(0, cloth.indices.length / 2);
    const put = [], away = (p) => { if (!drape.figure) return p; drape.figure.sample(...p, o); return p.map((v, k) => v + 0.25 * o[k + 1]); };
    for (const l of drape.lines) {
        const P = l.points.map(away);
        for (const s of both ? [1, -1] : [1]) {
            if (l.kind === 'button') { if (s > 0 || P[0][0] > 0.6) out.buttons.push([P[0][0] * s * 0.01, P[0][1] * 0.01, P[0][2] * 0.01]); continue; }
            // A hem and a pocket are stitches, a seam is a line. What is left out where a point was not found is no line.
            for (let i = 1; i < P.length; i++) if ((l.kind === 'seam' || i % 2) && Math.hypot(...P[i].map((v, k) => v - P[i - 1][k])) < 3 * drape.cell) for (const v of [P[i - 1], P[i]]) put.push(v[0] * s * 0.01, v[1] * 0.01, v[2] * 0.01);
        }
    }
    out.lines = Float32Array.from(put);
    if (figure && drape.figure) {
        // A little slimmer than it is, or it would come through between the points of the cloth.
        const g = drape.figure.mesh, P = g.positions = Float32Array.from(g.positions);
        for (let i = 0; i < P.length; i += 3) { drape.figure.sample(P[i], P[i + 1], P[i + 2], o); for (const k of [0, 1, 2]) if (k || Math.abs(P[i]) > 1e-3) P[i + k] -= 0.8 * o[k + 1]; }
        out.dummy = whole(g);
    }
    return out;
}
export const DUMMY_COLOUR = DUMMY;
/** Into a bro scene, in metres, both halves: the nodes, the garment's first. In one colour; its uvs are cm on the cloth, for a texture. */
export function show(drape, scene, { color = null, figure = true, position = [0, 0, 0] } = {}) {
    const { cloth: { positions, normals, indices, uvs }, dummy } = solid(drape, { figure }), mesh = (g, more) => scene.createMesh({ mesh: new Mesh(g), position, twoSided: true, ...more }), out = [mesh({ positions, normals, indices, uvs }, { roughness: 0.92, castsShadow: true, color: color || drape.pattern.fabric.color })];
    if (dummy) out.push(mesh(dummy, { color: DUMMY, roughness: 0.75 }));
    return out;
}
