// lib/figure/three.js — surface and scatter in three dimensions. The axes are
// drawn as the rest of the figure is; what stands in them is a picture from
// bro's scene, seen by the same flat (orthographic) camera. Without 3D
// (`--no-gpu`) it is drawn as polygons, far to near. On the page it is turned by
// dragging and brought near by the wheel (view.js); `{ view: { turn, tilt, near } }`
// says the same to the outputs.
//
//   figure([], { marks: [surface({ f: (x, y) => Math.sin(x) * y, x: [-3, 3], y: [-3, 3] })] })
//   figure(rows, { marks: [scatter3({ x: 'a', y: 'b', z: 'c', color: 'kind' })] })

import { extent, number } from "./data.js";
import { def } from "./marks.js";
import { Path } from "./list.js";
import { mix, parse } from "./color.js";
import { positionScale } from "./scales.js";
import { picture } from "./raster.js";
import { dotSize } from "./draw.js";
import { textWidth } from "./text.js";

const HIGH = 0.72;

/** The space the panel's 3D layers share: scales onto a box 2 by 2 by 1.44, and the camera onto the page. */
function spaceOf(p) {
    if (p.space) return p.space;
    const T = p.theme.text, on = p.layers.filter((l) => l.space), own = on.find((l) => l.space.turn != null || l.space.tilt != null) || on[0], v = p.view || {};
    const turn = v.turn ?? own.space.turn ?? 35, tilt = Math.max(5, Math.min(85, v.tilt ?? own.space.tilt ?? 28)), near = v.near ?? 1, a = (turn * Math.PI) / 180, e = (tilt * Math.PI) / 180;
    const axis = (k, lo, hi) => { const s = positionScale(on.map((l) => l.space[k]), { nice: k === 'z' }, k === 'z' ? {} : { pad: on.some((l) => l.space.solid) ? 0 : 0.04 }).setRange(lo, hi); s.label = (on.find((l) => l.space[k].label) || { space: { [k]: {} } }).space[k].label || k; return s; };
    const sx = axis('x', -1, 1), sy = axis('y', 1, -1), sz = axis('z', -HIGH, HIGH);
    const right = [Math.cos(a), 0, -Math.sin(a)], up = [-Math.sin(e) * Math.sin(a), Math.cos(e), -Math.sin(e) * Math.cos(a)], back = [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)], dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    const b = p.box, ticks = [sx, sy, sz].map((s) => s.ticks(5)), side = Math.max(T * 3, ...ticks[2].labels.map((q) => textWidth(q, T))) + T * 1.8;
    // The box is as wide and as high as this seen from turn `a` and tilt `e`, about its middle.
    const fits = (a, e) => Math.min((b.w - 2 * side) / (2 * (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a)))), (b.h - T * 5) / (2 * (HIGH * Math.cos(e) + Math.sin(e) * (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a))))));
    // Turned, it keeps the size it had, and is made smaller only where it would not fit.
    const S = near * Math.min(fits(a, e), fits(((own.space.turn ?? 35) * Math.PI) / 180, (Math.max(5, Math.min(85, own.space.tilt ?? 28)) * Math.PI) / 180)), mx = 0, my = -(T * 1.6) / S;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    return (p.space = {
        sx, sy, sz, S, right, up, back, ticks, turn, tilt, near, first: on[0], last: on[on.length - 1],
        world: (x, y, z) => [sx.map(x), sz.map(z), sy.map(y)],
        at: (w) => [cx + (dot(w, right) - mx) * S, cy - (dot(w, up) - my) * S], depth: (w) => dot(w, back),
        target: [0, 1, 2].map((k) => right[k] * mx + up[k] * my),
    });
}

/** The floor and the two far walls, ruled at the ticks, and the axes' names and numbers. */
function room(p, s) {
    const th = p.theme, T = th.text, size = T * 0.88, fx = s.back[0] >= 0 ? -1 : 1, fz = s.back[2] >= 0 ? -1 : 1, path = (pts) => { const d = new Path(); for (const [u, v] of pts) { d.M(...s.at(u)).L(...s.at(v)); } return d; };
    const rules = [], [tx, ty, tz] = s.ticks;
    for (const v of tx.ticks) { const X = s.sx.map(v); rules.push([[X, -HIGH, -1], [X, -HIGH, 1]], [[X, -HIGH, fz], [X, HIGH, fz]]); }
    for (const v of ty.ticks) { const Z = s.sy.map(v); rules.push([[-1, -HIGH, Z], [1, -HIGH, Z]], [[fx, -HIGH, Z], [fx, HIGH, Z]]); }
    for (const v of tz.ticks) { const Y = s.sz.map(v); rules.push([[-1, Y, fz], [1, Y, fz]], [[fx, Y, -1], [fx, Y, 1]]); }
    p.add({ k: 'path', d: path(rules), stroke: th.grid, width: th.line * 0.4 }, 'grid');
    const edges = [[[-1, -HIGH, -fz], [1, -HIGH, -fz]], [[-fx, -HIGH, -1], [-fx, -HIGH, 1]]], corners = [[fx, -fz], [-fx, fz]].map(([X, Z]) => ({ X, Z, u: s.at([X, 0, Z])[0] })), post = corners[0].u < corners[1].u ? corners[0] : corners[1];
    edges.push([[post.X, -HIGH, post.Z], [post.X, HIGH, post.Z]]);
    p.add({ k: 'path', d: path(edges), stroke: th.axis, width: th.line * 0.5 }, 'axis');
    const say = (w, out, text, far, o) => { const [x, y] = s.at(w), [x2, y2] = s.at(out), n = Math.hypot(x2 - x, y2 - y) || 1, ux = (x2 - x) / n, uy = (y2 - y) / n; p.text(x + ux * far, y + uy * far + (Math.abs(ux) < 0.35 ? T * 0.3 : 0), text, { role: 'axis', anchor: ux > 0.35 ? 'start' : ux < -0.35 ? 'end' : 'middle', ...o }); };
    const wide = (t) => Math.max(...t.labels.map((q) => textWidth(q, size))), few = { size, fill: th.muted }, name = { weight: 500 };
    tx.ticks.forEach((v, i) => say([s.sx.map(v), -HIGH, -fz], [s.sx.map(v), -HIGH, -fz * 2], tx.labels[i], T * 0.7, few));
    ty.ticks.forEach((v, i) => say([-fx, -HIGH, s.sy.map(v)], [-fx * 2, -HIGH, s.sy.map(v)], ty.labels[i], T * 0.7, few));
    tz.ticks.forEach((v, i) => { const [x, y] = s.at([post.X, s.sz.map(v), post.Z]); p.text(x - T * 0.5, y, tz.labels[i], { role: 'axis', ...few, anchor: 'end' }); });
    say([0, -HIGH, -fz], [0, -HIGH, -fz * 2], s.sx.label, T * 1.5 + wide(tx), name); say([-fx, -HIGH, 0], [-fx * 2, -HIGH, 0], s.sy.label, T * 1.5 + wide(ty), name);
    const top = s.at([post.X, HIGH, post.Z]); p.text(top[0], top[1] - T * 1.1, s.sz.label, { role: 'axis', ...name, anchor: 'middle' });
}

// The light is from over the reader's left shoulder, and only shades: the hue stays the scale's.
const shade = (s, n) => { const L = [s.back[0] * 0.55 - s.right[0] * 0.45, 0.72, s.back[2] * 0.55 - s.right[2] * 0.45], q = Math.hypot(...L), d = Math.abs(n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / q; return 0.62 + 0.42 * d; };
const linear = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };

let studio = null;
function photograph(streams, s, box, W, H) {
    if (!studio) {
        const canvas = document.createElement('canvas');
        canvas.style.display = 'none'; document.body.append(canvas);
        const scene = canvas.getContext('scene');
        scene.keepAlive = true;
        studio = { canvas, scene };
    }
    const { canvas, scene } = studio, t = s.target, mesh = scene.createMesh({ mesh: new Mesh(streams), unlit: true, twoSided: true, castsShadow: false });
    canvas.width = W; canvas.height = H;
    const rs = 1 / (globalThis.devicePixelRatio || 1);
    if (Math.abs(scene.renderScale - rs) > 1e-6) scene.renderScale = rs;
    scene.setCamera({ mode: 'orthographic', size: box.h / s.S, near: 0.1, far: 40, aspect: W / H, position: t.map((v, k) => v + s.back[k] * 12), target: t, up: [0, 1, 0] });
    if (!scene.attached) scene.attachTo(canvas);
    try { return scene.captureFrame(W, H); } finally { scene.detach(); mesh.destroy(); }
}

/** Draws every 3D layer of the panel at once, so that they hide each other as they should. */
function stand(p, l) {
    const s = spaceOf(p);
    if (l === s.first) room(p, s);
    if (l !== s.last) return;
    const on = p.layers.filter((q) => q.space), item = globalThis.bro && bro.kernel && bro.kernel.gpu ? picture(p.box, true, (c, scale) => {
        // Taken at twice the size and shrunk: its edges are as smooth as the text's. While it is being turned, taken once.
        const up = !(p.view && p.view.draft) && Math.max(p.box.w, p.box.h) * scale * 2 <= 4096 ? 2 : 1, W = Math.round(p.box.w * scale * up), H = Math.round(p.box.h * scale * up), img = photograph(meshOf(p, on, s), s, p.box, W, H), whole = document.createElement('canvas');
        whole.width = W; whole.height = H; whole.getContext('2d').putImageData(img, 0, 0);
        c.width = Math.round(W / up); c.height = Math.round(H / up);
        const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(whole, 0, 0, c.width, c.height);
    }) : null;
    if (item) p.add(item); else painted(p, on, s);
}

function meshOf(p, layers, s) {
    const balls = (l) => { const seg = l.n > 4000 ? 5 : l.n > 800 ? 8 : 14; return [seg, Math.max(3, seg >> 1)]; };
    let nv = 0, ni = 0, v = 0, t = 0;
    for (const l of layers) if (l.grid3) { nv += l.grid3.w * l.grid3.h; ni += 6 * (l.grid3.w - 1) * (l.grid3.h - 1); } else { const [seg, rings] = balls(l); nv += l.n * (seg + 1) * (rings + 1); ni += 6 * l.n * seg * rings; }
    const P = new Float32Array(3 * nv), N = new Float32Array(3 * nv), C = new Float32Array(4 * nv), I = new Uint32Array(ni), known = new Map();
    const lin = (css) => { let q = known.get(css); if (!q) known.set(css, q = parse(css).slice(0, 3).map(linear)); return q; };
    const push = (x, y, z, n, rgb, k) => { P[3 * v] = x; P[3 * v + 1] = y; P[3 * v + 2] = z; N[3 * v] = n[0]; N[3 * v + 1] = n[1]; N[3 * v + 2] = n[2]; C[4 * v] = rgb[0] * k; C[4 * v + 1] = rgb[1] * k; C[4 * v + 2] = rgb[2] * k; C[4 * v + 3] = 1; return v++; };
    const tri = (a, b, c) => { I[t++] = a; I[t++] = b; I[t++] = c; };
    for (const l of layers) {
        if (l.grid3) {
            const { w, h } = l.grid3, at = (i, j) => l.grid3.point(s, i, j), ids = new Int32Array(w * h).fill(-1);
            for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
                const q = at(i, j);
                if (q[1] !== q[1]) continue;
                const n = normal(at, i, j, w, h);
                ids[j * w + i] = push(q[0], q[1], q[2], n, lin(l.grid3.color(p, l, i, j)), shade(s, n));
            }
            for (let j = 0; j + 1 < h; j++) for (let i = 0; i + 1 < w; i++) { const a = ids[j * w + i], b = ids[j * w + i + 1], c = ids[(j + 1) * w + i], d = ids[(j + 1) * w + i + 1]; if (a >= 0 && b >= 0 && c >= 0) tri(a, c, b); if (b >= 0 && c >= 0 && d >= 0) tri(b, c, d); }
            continue;
        }
        // One ball, shaded once, stands at every row's place.
        const cols = p.colors(l), r = l.radius(p) / s.S, [seg, rings] = balls(l), ball = [];
        for (let j = 0; j <= rings; j++) for (let i = 0; i <= seg; i++) { const u = (i / seg) * 2 * Math.PI, q = (j / rings) * Math.PI, n = [Math.sin(q) * Math.cos(u), Math.cos(q), Math.sin(q) * Math.sin(u)]; ball.push([n, shade(s, n)]); }
        for (let k = 0; k < l.n; k++) {
            const c = s.world(l.space.x.values[k], l.space.y.values[k], l.space.z.values[k]);
            if (c.some((q) => q !== q)) continue;
            const rgb = lin(typeof cols === 'string' ? cols : cols[k]), first = v;
            for (const [n, light] of ball) push(c[0] + r * n[0], c[1] + r * n[1], c[2] + r * n[2], n, rgb, light);
            for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = first + j * (seg + 1) + i, b = a + seg + 1; tri(a, a + 1, b); tri(b, a + 1, b + 1); }
        }
    }
    return { positions: P.subarray(0, 3 * v).slice(), normals: N.subarray(0, 3 * v).slice(), colors: C.subarray(0, 4 * v).slice(), indices: I.subarray(0, t).slice() };
}

function normal(at, i, j, w, h) {
    const a = at(Math.max(0, i - 1), j), b = at(Math.min(w - 1, i + 1), j), c = at(i, Math.max(0, j - 1)), d = at(i, Math.min(h - 1, j + 1)), u = b.map((v, k) => v - a[k]), v = d.map((q, k) => q - c[k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], q = Math.hypot(...n);
    return q > 0 ? n.map((x) => x / q) : [0, 1, 0];
}

function painted(p, layers, s) {
    const parts = [];
    for (const l of layers) {
        if (l.grid3) {
            const { w, h } = l.grid3, di = Math.max(1, Math.ceil(w / 60)), dj = Math.max(1, Math.ceil(h / 60)), at = (i, j) => l.grid3.point(s, Math.min(w - 1, i), Math.min(h - 1, j));
            for (let j = 0; j < h - 1; j += dj) for (let i = 0; i < w - 1; i += di) {
                const q = [at(i, j), at(i + di, j), at(i + di, j + dj), at(i, j + dj)];
                if (q.some((c) => c[1] !== c[1])) continue;
                const fill = mix(l.grid3.color(p, l, i, j), '#000000', Math.max(0, 1 - shade(s, normal(at, i, j, w, h))) * 0.6);
                parts.push([q.reduce((m, c) => m + s.depth(c), 0) / 4, { k: 'path', d: new Path().poly(q.flatMap((c) => s.at(c))), fill, stroke: fill, width: 0.4, layer: l }]);
            }
            continue;
        }
        const cols = p.colors(l), r = l.radius(p);
        for (let k = 0; k < l.n; k++) { const c = s.world(l.space.x.values[k], l.space.y.values[k], l.space.z.values[k]); if (c.some((v) => v !== v)) continue; const [x, y] = s.at(c); parts.push([s.depth(c), { k: 'dots', x: [x], y: [y], r, fill: typeof cols === 'string' ? cols : cols[k], stroke: p.theme.bg, width: 0.5, layer: l }]); }
    }
    parts.sort((a, b) => a[0] - b[0]).forEach((q) => p.add(q[1]));
}

/** surface({ f, x: [x0, x1], y: [y0, y1], steps }) or ({ values, width, height, x, y }), its first row at the largest y; coloured by height. `turn` and `tilt` are the camera's degrees. */
export const surface = def('surface', (env) => {
    const { o } = env, [x0, x1] = o.x || [0, (o.width || 2) - 1], [y0, y1] = o.y || [0, (o.height || 2) - 1], w = o.f ? o.steps || 90 : o.width, h = o.f ? o.steps || 90 : o.height, X = (i) => x0 + ((x1 - x0) * i) / (w - 1), Y = (j) => y1 - ((y1 - y0) * j) / (h - 1);
    if (!o.f && (!o.values || o.values.length !== w * h)) throw new Error('figure: surface() needs a function "f", or "values" with "width" and "height"');
    const z = Float64Array.from({ length: w * h }, (_, k) => (o.f ? o.f(X(k % w), Y(Math.floor(k / w))) : o.values[k])), name = o.zLabel || 'z';
    return [env.layer('own', w * h, {
        color: env.paint ? null : number(z, name), values: z, space: { x: number([x0, x1], o.xLabel || 'x'), y: number([y0, y1], o.yLabel || 'y'), z: number(extent(z) || [0, 1], name), solid: true, turn: o.turn, tilt: o.tilt },
        grid3: { w, h, point: (s, i, j) => s.world(X(i), Y(j), z[j * w + i]), color: (p, l, i, j) => p.colorAt(l, j * w + i) }, draw: stand,
    })];
});

/** scatter3({ x, y, z, color, r }): a ball for each row. */
export const scatter3 = def('scatter3', (env) => {
    const { o, t } = env, x = env.need('x'), y = env.need('y'), z = env.ch('z');
    if (!z || [x, y, z].some((c) => c.kind === 'band')) throw new Error('figure: scatter3() needs numbers on "x", "y" and "z"');
    return [env.layer('own', t.n, {
        color: env.color, swatch: 'dot', rows: env.source(), values: z.values, space: { x, y, z, turn: o.turn, tilt: o.tilt }, radius: (p) => (typeof o.r === 'number' ? o.r : dotSize(p.theme, t.n) * 1.2), tip: env.tips('x', 'y', 'z', 'color'),
        draw(p, l) {
            stand(p, l);
            const s = spaceOf(p), X = new Float64Array(t.n), Y = new Float64Array(t.n);
            for (let i = 0; i < t.n; i++) [X[i], Y[i]] = s.at(s.world(x.values[i], y.values[i], z.values[i]));
            p.targets.push({ k: 'points', layer: l, x: X, y: Y });
        },
    })];
});
