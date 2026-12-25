// tree.js — a bare tree, grown and then drawn: it sways, gives under what sits in it, and springs when that goes.
//
//   import { createTree } from '/lib/draw/tree.js';
//   const tree = createTree({ crown: [[0, -480, 300], [-170, -400, 190]], fork: -170, seed: 4 });
//   tree.draw(ctx, 2.5, { color: '#2c2438', lit: '#8a4b4a', from: [-1, -0.2] });      // at 2.5 s
//   tree.perches;                                  // where something might sit: { node, x, y, z, lean }
//   createFlock({ perches: tree, ... })            // lib/draw/flock.js sits birds on them
//
// `crown` are the circles [x, y, r] its twigs fill: the shape it has from far off. The trunk stands at 0, 0 (y down) and
// first forks at `fork`. It is grown to where there is room and light: each twig goes towards the empty places nearest
// it, till none is left; and a branch is as thick as all it carries asks for. z is toward the viewer.
// Perches are `apart` from one another at the least, and on nothing steeper than `steep` radians but a tip.
//
// What it bears: step(dt, loads, t) moves it on, `loads` a weight for each perch, and keep() writes that moment down, `rate`
// a second. draw(ctx, t) and at(t) show what was written down; a tree never stepped sways by itself, by the time alone.
import { chance, even, ink, waver } from '/lib/draw/line.js';

export function createTree({ crown, fork = -160, thick = 1.15, step = 15, spread = 0.6, places = 900, apart = 17, steep = 0.95, wind = 0.35, rate = 24, seed = 1 }) {
    let die = 0; const rnd = () => chance(seed, die++, 77), nodes = [], add = (p, up) => (nodes.push({ p, up, kids: [], r: 0, tips: 0, way: null }), up >= 0 && nodes[up].kids.push(nodes.length - 1), nodes.length - 1);
    // The empty places.
    const area = crown.reduce((s, [, , r]) => s + r * r, 0), want = [];
    for (const [x, y, r] of crown) for (let i = Math.round(places * r * r / area); i > 0; i--) { const a = rnd() * 6.283, d = r * Math.sqrt(rnd()), h = Math.sqrt(Math.max(0, r * r - d * d)); want.push([x + d * Math.cos(a), y + d * Math.sin(a), (rnd() * 2 - 1) * h * spread]); }
    // The trunk, not quite straight.
    let tip = add([0, 0, 0], -1); for (let y = -step, x = 0; y > fork; y -= step) { x += 2.6 * waver(y / 60, seed); tip = add([x, y, 0], tip); }
    const near = 9 * step, done = 2.1 * step; let open = want;
    for (let round = 0, first = tip; round < 400 && open.length; round++) {
        const pull = new Map();
        for (const w of open) { let best = -1, d = round < 45 ? 1e9 : near; for (let i = first; i < nodes.length; i++) { const q = nodes[i].p, e = Math.hypot(q[0] - w[0], q[1] - w[1], q[2] - w[2]); if (e < d) { d = e; best = i; } } if (best < 0) continue; const v = pull.get(best) ?? [0, 0, 0]; for (let k = 0; k < 3; k++) v[k] += (w[k] - nodes[best].p[k]) / d; pull.set(best, v); }
        if (!pull.size) break; let grew = 0;
        for (const [i, v] of pull) {
            const n = nodes[i], l = Math.hypot(...v); if (l < 0.02 || n.kids.length > 2) continue; const was = n.up < 0 ? [0, -1, 0] : n.p.map((c, k) => (c - nodes[n.up].p[k]) / step);
            // It keeps something of the way it went, and is a little crooked.
            const to = v.map((c, k) => c / l + 0.75 * was[k] + 0.34 * (rnd() * 2 - 1)), m = Math.hypot(...to) / step, p = n.p.map((c, k) => c + to[k] / m); if (n.kids.some((k) => Math.hypot(...nodes[k].p.map((c, e) => c - p[e])) < step * 0.55)) continue; add(p, i); grew++;
        }
        open = open.filter((w) => !nodes.some((n, i) => i >= first && Math.hypot(n.p[0] - w[0], n.p[1] - w[1], n.p[2] - w[2]) < done)); if (!grew) break;
    }
    // As thick as what it carries.
    const N = nodes.length; for (let i = N - 1; i >= 0; i--) { const n = nodes[i]; n.tips = n.kids.length ? n.kids.reduce((s, k) => s + nodes[k].tips, 0) + 0.12 : 1; n.r = thick * n.tips ** 0.47; }
    const rest = nodes.map((n) => (n.up < 0 ? n.p.slice(0, 2) : [n.p[0] - nodes[n.up].p[0], n.p[1] - nodes[n.up].p[1]]));
    // Branches: from each fork on along the thickest, to its end.
    const lines = []; { const from = [[0, -1]]; while (from.length) { let [i, before] = from.pop(); const line = before >= 0 ? [before] : []; for (;;) { line.push(i); const k = [...nodes[i].kids].sort((a, b) => nodes[b].tips - nodes[a].tips); for (const o of k.slice(1)) from.push([o, i]); if (!k.length) break; i = k[0]; } lines.push(line); } }
    lines.sort((a, b) => nodes[a[1] ?? 0].p[2] - nodes[b[1] ?? 0].p[2]);
    // Where a thing may sit: on what is thin and not too steep, and not on one another.
    const perches = []; for (const i of [...Array(N).keys()].sort((a, b) => chance(seed, a, 3) - chance(seed, b, 3))) { const n = nodes[i]; if (n.up < 0 || n.r > 7 || n.p[1] > fork - 2 * step) continue; const [a, b] = rest[i], lean = Math.atan2(b, Math.abs(a)); if (Math.abs(lean) > steep && n.kids.length) continue; if (perches.some((q) => Math.hypot(q.x - n.p[0], q.y - n.p[1]) < apart)) continue; perches.push({ node: i, x: n.p[0], y: n.p[1], z: n.p[2], lean }); }

    // How it moves: each node is a spring its own thickness stiff, turned by the weight beyond it.
    const angle = new Float64Array(N), speed = new Float64Array(N), W = new Float64Array(N), M = new Float64Array(N), X = new Float64Array(N), Y = new Float64Array(N), sum = new Float64Array(N), frames = [];
    const place = (angles, x, y) => { for (let i = 0; i < N; i++) { const u = nodes[i].up; if (u < 0) { sum[i] = 0; x[i] = rest[i][0]; y[i] = rest[i][1]; continue; } const a = sum[i] = sum[u] + angles[i], c = Math.cos(a), s = Math.sin(a); x[i] = x[u] + rest[i][0] * c - rest[i][1] * s; y[i] = y[u] + rest[i][0] * s + rest[i][1] * c; } };
    const blown = (i, t) => { const n = nodes[i]; return n.up < 0 ? 0 : wind * 0.014 / Math.max(1, n.r) ** 0.8 * (0.5 + waver(t * 0.45 - n.p[0] / 900, seed + 3) + 0.55 * waver(t * (0.9 + 0.5 * chance(seed, lineOf[i])) + 40 * chance(seed, lineOf[i], 2), seed + 9)); };
    const lineOf = new Int32Array(N); lines.forEach((l, k) => l.forEach((i, j) => { if (j || !k) lineOf[i] = k; })); place(angle, X, Y);
    const perchLoad = new Float64Array(N); let broken = null;
    function move(dt, loads, t) {
        perchLoad.fill(0); perches.forEach((q, k) => { perchLoad[q.node] += loads[k] ?? 0; }); W.fill(0); M.fill(0);
        for (let i = N - 1; i > 0; i--) { W[i] += perchLoad[i]; const u = nodes[i].up; M[u] += M[i] + W[i] * (X[i] - X[u]); W[u] += W[i]; }
        for (let i = 1; i < N; i++) { const u = nodes[i].up, r = nodes[i].r, m = M[i] + W[i] * (X[i] - X[u]), to = blown(i, t) + Math.max(-0.1, Math.min(0.1, 0.0016 * m / r ** 3.8)), f = 6.283 * (1.1 + 0.5 * Math.min(r, 6)); speed[i] += (f * f * (to - angle[i]) - 2 * 0.17 * f * speed[i]) * dt; angle[i] += speed[i] * dt; }
        place(angle, X, Y);
    }
    const free = [new Float32Array(N), new Float32Array(N)], own = new Float64Array(N);
    /** Where all its nodes are at `t`: [xs, ys]. */
    function at(t) { if (frames.length) return frames[Math.max(0, Math.min(frames.length - 1, Math.round(t * rate)))]; for (let i = 0; i < N; i++) own[i] = blown(i, t); place(own, free[0], free[1]); return free; }

    /** Drawn: `color` its own, `lit` the edge toward the light, which comes `from`; `least` how wide a twig is at the least. */
    function draw(ctx, t, { color = '#2c2438', lit = null, from = [-1, -0.2], least = 1.1, seed: hand = 1 } = {}) {
        const [x, y] = at(t), since = broken ? t - broken.t : -1, fall = since < 1.3 ? [40 * since, 700 * since * since, 1.1 * since] : null, root = broken?.node, drop = (i) => { const c = Math.cos(fall[2]), s = Math.sin(fall[2]), a = x[i] - x[root], b = y[i] - y[root]; return [x[root] + a * c - b * s + fall[0], y[root] + a * s + b * c + fall[1], nodes[i].r]; };
        const whole = since < 0 ? lines : lines.flatMap((l) => { const k = l.findIndex((i, j) => broken.gone.has(i) && (j || l.length < 2 || broken.gone.has(l[1]))); return k < 0 ? [l] : k === 0 ? (fall ? [l] : []) : [l.slice(0, k), ...(fall ? [l.slice(k)] : [])]; });
        const shape = (line) => {
            const p = line.map((i) => (since >= 0 && broken.gone.has(i) ? drop(i) : [x[i], y[i], nodes[i].r])); if (p.length < 2) return null; if (line.length > 1 && nodes[line[0]].up >= 0) p[0][2] = Math.min(p[0][2], p[1][2] * 1.5);
            const L = [], R = []; for (let i = 0; i < p.length; i++) { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, ny = (a[0] - b[0]) / l; let w = Math.max(least, p[i][2] * (1 + 0.12 * waver(i * 0.7, line[0]))); if (line[0] === 0 && i < 5) w *= 1 + 0.75 * (1 - i / 5) ** 2; if (i === p.length - 1) w *= 0.35; L.push([p[i][0] + nx * w, p[i][1] + ny * w]); R.push([p[i][0] - nx * w, p[i][1] - ny * w]); }
            return [L, R, p];
        };
        const curve = (q, on) => { if (on) ctx.lineTo(q[0][0], q[0][1]); else ctx.moveTo(q[0][0], q[0][1]); for (let i = 1; i < q.length - 1; i++) ctx.quadraticCurveTo(q[i][0], q[i][1], (q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2); ctx.lineTo(q.at(-1)[0], q.at(-1)[1]); };
        const all = whole.map(shape); ctx.fillStyle = color; ctx.beginPath(); for (const s of all) if (s) { ctx.fill(); ctx.beginPath(); curve(s[0], false); curve([...s[1]].reverse(), true); ctx.closePath(); } ctx.fill();
        if (lit) for (const [k, s] of all.entries()) {
            if (!s || s[2][0][2] < 2.4) continue; let run = []; const flush = () => { if (run.length > 2) ink(ctx, even(run.map(([a, b]) => [a, b]), { step: 6 }), { width: Math.min(7, run.reduce((m, q) => m + q[2], 0) / run.length * 0.55), color: lit, taper: 0.3, wander: 0.5, seed: hand * 31 + k }); run = []; };
            for (let i = 0; i < s[2].length; i++) { const [a, b, r] = s[2][i], l = [s[0][i][0] - a, s[0][i][1] - b], side = l[0] * from[0] + l[1] * from[1] > 0 ? 1 : -1, d = Math.abs(l[0] * from[0] + l[1] * from[1]) / Math.hypot(...l); if (r > 1.9 && d > 0.35) run.push([a + side * l[0] * 0.66, b + side * l[1] * 0.66, r]); else flush(); } flush();
        }
    }
    return {
        /** The branch breaks at a node, at `t`: from then on what was beyond it falls, and is not there. */
        snap(node, t) { broken = { node, t, gone: new Set([node]) }; for (let i = node + 1; i < N; i++) if (broken.gone.has(nodes[i].up)) broken.gone.add(i); perches.forEach((q) => { if (broken.gone.has(q.node)) q.gone = t; }); },
        nodes, perches, lines, draw, at, step: move, keep() { frames.push([Float32Array.from(X), Float32Array.from(Y)]); }, rate,
        /** Where perch `k` is now, as it is being stepped; or at `t`, as it was written down. */
        perch(k, t = null) { const q = perches[k]; if (t === null) return [X[q.node], Y[q.node] - nodes[q.node].r, q.z]; const [x, y] = at(t); return [x[q.node], y[q.node] - nodes[q.node].r, q.z]; },
    };
}
