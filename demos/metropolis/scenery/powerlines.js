// Overhead power lines along the residential streets: on one side of each
// street the houses or rowhouses front, wooden poles at the back of the
// sidewalk every POLE_SP m (none near a junction), a crossarm across each
// with three conductors on it, a neutral under it, a telephone cable lower
// down, and a transformer can on one pole in four; the wires sag from pole to
// pole along the run (shaders/wires.bk). The poles are drawn as the gardens'
// panels are (yards.js standPanels, shaders/yards.bk: they lean and fall in
// a strike and are lit by the street lamps); a span's wires snap and are
// gone when either pole it hangs from goes over or is taken.
import { standPanels } from "./yards.js";

const fs = require('fs');
const POLE_SP = 38;                   // between poles (m)
const POLE_H = 10.8;                  // a pole's height above the ground (m)
const JR = 16;                        // none nearer a junction's middle than this (m)
const NEVER = 1e9;
const WREC = 12;                      // floats a wire (wires.bk recs: three vec4)
const KINDS = {
    pole:  { fade: 600, fall: 2.2 },
    poleT: { fade: 600, fall: 2.2 },
};
// Where each wire hangs on a pole: across the street from its middle (m, + toward the road),
// and its height (m), its radius (m).
const WIRES = [[-0.95, POLE_H - 0.3, 0.009], [0.0, POLE_H - 0.3, 0.009], [0.95, POLE_H - 0.3, 0.009],
    [0.18, POLE_H - 1.7, 0.008], [0.2, 5.6, 0.016]];

function hash(a, b) {
    let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca77);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/**
 * The poles ({ x, z, yaw, nx, nz, trans, seed }) and the spans between them ([pole a, pole b]);
 * `avoid(x, z, r)` true where a pole may not stand (a drive's mouth).
 */
export function placePowerlines(city, avoid = () => false) {
    const G = city.graph, poles = [], spans = [];
    const deg = G.nodes.map((n) => n.edges.length);
    const arcs = G.edges.map((e) => {
        const p = e.pts, m = p.length / 2, cum = new Float64Array(m);
        for (let k = 1; k < m; k++) cum[k] = cum[k - 1] + Math.hypot(p[2 * k] - p[2 * k - 2], p[2 * k + 1] - p[2 * k - 1]);
        return { cum, L: cum[m - 1] };
    });
    const at = (ei, s) => {
        const p = G.edges[ei].pts, { cum } = arcs[ei], m = cum.length;
        let k = 1;
        while (k < m - 1 && cum[k] < s) k++;
        const l = cum[k] - cum[k - 1] || 1e-9, t = Math.max(0, Math.min(1, (s - cum[k - 1]) / l));
        const tx = (p[2 * k] - p[2 * k - 2]) / l, tz = (p[2 * k + 1] - p[2 * k - 1]) / l;
        return [p[2 * k - 2] + tx * l * t, p[2 * k - 1] + tz * l * t, tx, tz];
    };
    // The stretches of each road's two sides that houses front ([s0, s1] along it).
    const fronts = G.edges.map(() => [[], []]);
    for (const L of city.lots) {
        if (L.zone !== 'house' && L.zone !== 'rowhouse') continue;
        const ei = L.edge;
        if (ei == null || ei < 0 || !G.edges[ei]) continue;
        const p = G.edges[ei].pts, { cum } = arcs[ei];
        let bd = 1e18, bs = 0, bu = 0;
        for (let k = 1; k < cum.length; k++) {
            const ax = p[2 * k - 2], az = p[2 * k - 1], dx = p[2 * k] - ax, dz = p[2 * k + 1] - az, l2 = dx * dx + dz * dz || 1e-9;
            const t = Math.max(0, Math.min(1, ((L.x - ax) * dx + (L.z - az) * dz) / l2));
            const ex = L.x - ax - dx * t, ez = L.z - az - dz * t, d = ex * ex + ez * ez;
            if (d < bd) { bd = d; bs = cum[k - 1] + t * Math.sqrt(l2); bu = dx * ez - dz * ex; }
        }
        fronts[ei][bu > 0 ? 0 : 1].push([bs - L.w / 2 - 3, bs + L.w / 2 + 3]);
    }
    G.edges.forEach((e, ei) => {
        if (e.kind === 'bridge' || e.level === 0) return;
        const L = arcs[ei].L;
        // The side with the more houses along it carries the line.
        const len = (k) => fronts[ei][k].reduce((a, [s0, s1]) => a + s1 - s0, 0);
        const k = len(0) >= len(1) ? 0 : 1, side = k ? -1 : 1;
        if (len(k) < POLE_SP * 1.5) return;
        const housed = (s) => fronts[ei][k].some(([s0, s1]) => s >= s0 && s <= s1);
        const s0 = deg[e.a] > 2 ? JR : 4, s1 = L - (deg[e.b] > 2 ? JR : 4);
        const n = Math.floor((s1 - s0) / POLE_SP);
        if (n < 1) return;
        const step = (s1 - s0) / n, u = e.halfW + e.walkW - 0.35;
        let last = -1;
        for (let i = 0; i <= n; i++) {
            let s = s0 + i * step;
            if (!housed(s)) { last = -1; continue; }
            // (Out of a drive's mouth: a few metres along, or none here.)
            const clear = (sx) => { const [x, z, tx, tz] = at(ei, sx); return !avoid(x - tz * side * u, z + tx * side * u, 1.0); };
            const ds = [0, 3, -3, 5.5, -5.5].find((d) => s + d > 2 && s + d < L - 2 && clear(s + d));
            if (ds === undefined) { last = -1; continue; }
            s += ds;
            const [x, z, tx, tz] = at(ei, s), nx = -tz * side, nz = tx * side;
            const id = poles.length;
            // (Its local x along the street, z across it toward the road.)
            poles.push({ x: x + nx * u, z: z + nz * u, yaw: Math.atan2(nz, -nx) + Math.PI / 2, nx: -nx, nz: -nz,
                trans: hash(ei, i) < 0.25, seed: hash(ei * 7 + 3, i) });
            if (last >= 0) spans.push([last, id]);
            last = id;
        }
    });
    return { poles, spans };
}

/** A pole (and one with its transformer): in metres across, its height a share of POLE_H; uv.x a material. */
function poleMeshes() {
    const build = (trans) => {
        const P = [], N = [], U = [], I = [];
        const vert = (p, n, m) => { P.push(p[0], p[1] / POLE_H, p[2]); N.push(...n); U.push(m, 0); return P.length / 3 - 1; };
        const box = (x0, x1, y0, y1, z0, z1, m) => {
            const F = [
                [[1, 0, 0], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]],
                [[-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]],
                [[0, 1, 0], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]],
                [[0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]],
                [[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]],
                [[0, 0, -1], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]],
            ];
            for (const [n, q] of F) { const a = q.map((p) => vert(p, n, m)); I.push(a[0], a[1], a[2], a[0], a[2], a[3]); }
        };
        const ring = (r0, y0, r1, y1, seg, m, cx = 0, cz = 0) => {
            const base = P.length / 3;
            for (let k = 0; k <= seg; k++) {
                const a = (k / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
                vert([cx + r0 * ca, y0, cz + r0 * sa], [ca, 0, sa], m);
                vert([cx + r1 * ca, y1, cz + r1 * sa], [ca, 0, sa], m);
            }
            for (let k = 0; k < seg; k++) { const a = base + 2 * k; I.push(a, a + 1, a + 3, a, a + 3, a + 2); }
        };
        const top = POLE_H;
        // The pole: tapered, its foot sunk; its crossarm across the street, insulators on it.
        ring(0.16, -1.0, 0.12, top, 8, 8);
        box(-0.06, 0.06, top - 0.42, top - 0.3, -1.15, 1.15, 9);
        for (const [z, y] of [[-0.95, top - 0.3], [0, top - 0.3], [0.95, top - 0.3]]) box(-0.05, 0.05, y, y + 0.16, z - 0.05, z + 0.05, 11);
        // (The crossarm's braces, the neutral's bracket, the phone cable's clamp.)
        box(-0.03, 0.03, top - 1.05, top - 0.42, -0.5, -0.44, 10);
        box(-0.03, 0.03, top - 1.05, top - 0.42, 0.44, 0.5, 10);
        box(-0.05, 0.05, top - 1.78, top - 1.62, 0.1, 0.24, 10);
        box(-0.05, 0.05, 5.5, 5.7, 0.1, 0.26, 10);
        if (trans) {
            // A transformer can bolted to the pole's back, its bushings over it.
            ring(0.3, top - 3.9, 0.3, top - 2.9, 12, 10, 0, -0.42);
            box(-0.3, 0.3, top - 2.9, top - 2.84, -0.72, -0.12, 10);
            box(-0.04, 0.04, top - 2.84, top - 2.6, -0.46, -0.38, 11);
        }
        // (Its height its record's: the mesh's y over POLE_H, put back by the record's h.)
        return new bro.mesh.Mesh({ positions: new Float32Array(P), normals: new Float32Array(N), uvs: new Float32Array(U), indices: new Uint32Array(I) });
    };
    return { pole: build(false), poleT: build(true) };
}

/** A wire's strip: x the share along its span, y which edge (-1, 1). */
function wireMesh(seg = 16) {
    const P = [], N = [], I = [];
    for (let k = 0; k <= seg; k++) for (const e of [-1, 1]) { P.push(k / seg, e, 0); N.push(0, 1, 0); }
    for (let k = 0; k < seg; k++) { const a = 2 * k; I.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    return new bro.mesh.Mesh({ positions: new Float32Array(P), normals: new Float32Array(N), indices: new Uint32Array(I) });
}

/**
 * Stand the power lines in `scene`. `groundBatch(coords, out)` is the ground's height at each
 * (x, z). Returns { setNight(n), strike({ x, z, radius, wrecked, t0, front }), update(now), counts, nodes }.
 */
export async function createPowerlines(scene, city, { groundBatch, avoid }) {
    const t0 = perf.now();
    const { poles, spans } = placePowerlines(city, avoid);
    const placed = { pole: [], poleT: [] }, where = [];
    for (const p of poles) {
        const list = p.trans ? placed.poleT : placed.pole;
        where.push([p.trans ? 'poleT' : 'pole', list.length]);
        list.push({ x: p.x, z: p.z, yaw: p.yaw, len: 1, h: POLE_H * (1 + 0.06 * (p.seed - 0.5)), d: 1, seed: p.seed });
    }
    // (A pole's height in its record scales its mesh's, which is in shares of POLE_H.)
    const panels = await standPanels(scene, city, groundBatch, placed, poleMeshes(), KINDS, 'power');
    const recsOf = Object.fromEntries(panels.kinds.map((k) => [k.name, k.recs]));
    const poleRec = (i) => { const [k, j] = where[i]; return [recsOf[k], j * 16]; };

    // The wires: every span's five, end to end at the poles' fittings, sagging.
    const wrecs = new Float32Array(spans.length * WIRES.length * WREC);
    let n = 0;
    for (const [a, b] of spans) {
        const [Ra, oa] = poleRec(a), [Rb, ob] = poleRec(b);
        const pa = poles[a], pb = poles[b];
        const span = Math.hypot(pb.x - pa.x, pb.z - pa.z);
        for (const [off, y, r] of WIRES) {
            const ya = Ra[oa + 1] + y * Ra[oa + 5] / POLE_H, yb = Rb[ob + 1] + y * Rb[ob + 5] / POLE_H;
            // (Sag: a little over 2% of the span, the phone cable's more.)
            const sag = span * (r > 0.012 ? 0.03 : 0.022);
            wrecs.set([pa.x + pa.nx * off, ya, pa.z + pa.nz * off, sag, pb.x + pb.nx * off, yb, pb.z + pb.nz * off, NEVER,
                r, 0, 0, 0], n * WREC);
            n++;
        }
    }
    const spheres = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
        const o = i * WREC;
        spheres.set([(wrecs[o] + wrecs[o + 4]) / 2, (wrecs[o + 1] + wrecs[o + 5]) / 2, (wrecs[o + 2] + wrecs[o + 6]) / 2,
            Math.hypot(wrecs[o + 4] - wrecs[o], wrecs[o + 6] - wrecs[o + 2]) * 0.5 + 2], i * 4);
    }
    const wires = scene.createInstancedMesh({
        name: 'power_wires', mesh: wireMesh(), capacity: Math.max(1, n), instances: new Float32Array(0),
        color: [1, 1, 1], castsShadow: false, receivesShadow: true,
    });
    wires.setCullBounds([-20000, -1000, -20000], [20000, 2000, 20000]);
    await wires.setShaderAsync({ module: fs.readFileSync(bro.resolvePath('/app/shaders/wires.bk'), 'utf8'),
        file: 'demos/metropolis/shaders/wires.bk', uniforms: { now: 0, pad0: 0, pad1: 0, pad2: 0 } });
    const wbuf = bro.kernel.createBuffer(wrecs.byteLength ? wrecs : new Float32Array(WREC));
    wires.setShaderBuffer('recs', wbuf);
    wires.setInstanceCount(n);
    wires.setInstanceCullSpheres(bro.kernel.createBuffer(spheres), { maxDistance: 420 });
    wires.fadeOutDist = 320;
    wires.hookStill = true;
    console.log(`metropolis: power lines strung in ${(perf.now() - t0).toFixed(0)} ms: ${poles.length} poles, ${n} wires`);

    let snapsTill = -1;
    return {
        nodes: [...panels.nodes, wires], counts: { ...panels.counts, wires: n }, poles,
        setNight(v) { panels.setNight(v); },
        /** A strike: the poles fall as the gardens' panels do; a span's wires go with the first of its poles to. */
        strike(opts) {
            panels.strike(opts);
            let changed = false, k = 0;
            for (const [a, b] of spans) {
                const [Ra, oa] = poleRec(a), [Rb, ob] = poleRec(b);
                const down = (R, o) => (R[o + 8] < NEVER && (R[o + 11] < 0 || R[o + 9] > 0.25)) ? R[o + 8] + 0.15 : NEVER;
                const t = Math.min(down(Ra, oa), down(Rb, ob));
                for (let w = 0; w < WIRES.length; w++, k++) {
                    const o = k * WREC + 7;
                    if (t < wrecs[o]) { wrecs[o] = t; changed = true; }
                }
            }
            if (changed) { wbuf.write(wrecs); wires.setShaderBuffer('recs', wbuf); }
            snapsTill = Math.max(snapsTill, opts.t0 + 3 * opts.wrecked / (opts.front ?? 500) + 3);
            wires.hookStill = false;
        },
        update(now) {
            panels.update(now);
            if (now <= snapsTill) wires.setShaderUniform('now', now);
            else if (snapsTill > 0) { wires.setShaderUniform('now', now); wires.hookStill = true; snapsTill = -1; }
        },
    };
}
