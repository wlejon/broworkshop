// lib/impact/flow.js — what a blast overwhelms, carried as a flow: a building past bearing it
// is broken into chunks thrown out along paths worked out once, as they are thrown (gravity
// and the air's drag, in closed form), and a vertex shader draws each where its path has it at
// the time given, lying where it came down. Nothing of it is stepped, solved or read back, so
// a hundred thousand chunks cost their drawing alone; where they lie is the rubble.
//
// createFlow(scene, { max, world, layers, mask, minHalf })
//   -> { throwChunks(list), addRows(rows, count), update(t), restOf(i), restPose(i), tables,
//        stats, count, node, destroy() }
//   addRows(rows, count)  chunks already solved into rows (chunkRow(c, rows, o): FLOATS each,
//                      as blast_worker.js solves them off the page's thread)
//   world              a bro.dynamics world: what has come down (chunks minHalf m or more a
//                      side) stands in it as instance tables of boxes, one added each half
//                      second more has landed in (perBuild boxes a table at most: the rest
//                      the next frame)
//   throwChunks(list)  chunks, each { p: [x, y, z] (its middle as it stood), v: [vx, vy, vz],
//                      half: [hx, hy, hz], t0 (s: when it goes), seed (0..1), hot (0..1: aglow,
//                      thrown out of the strike's heart), ground(x, z) (the height it lands on),
//                      drag (1/s; else dragOf(half): a light panel's is far more than a lump's) }
//   update(t)          the time drawn (the clock t0 is on)
//
// A path: p(s) = p0 + v0 (1 - e^-ks) / k + g (s - (1 - e^-ks) / k) / k, s = t - t0; k the
// drag (1/s, the smaller the chunk the more). It comes down at the first s its foot meets the
// ground (found here, to a millimetre, against the ground asked where it comes down), and
// lies there, sunk a little, turned as it was.

const G = 9.81;
// 5 x vec4 a chunk: (p0, t0), (v0, k), (half, s_land), (seed, spin, hot, turn0), (axis, the
// time it was thrown at). t0 is when it goes: when it was due, or when it was thrown if that
// was later.
export const FLOATS = 20;

const HOOK = `
module hook;
import mesh;

struct Params {
    t: f32,
}
@binding(4, 0) var params: uniform<Params>;
@binding(4, 14) var chunks: read_buffer<vec4<f32>>;

fn h1(x: f32) -> f32 { return fract(sin(x * 91.7 + 3.1) * 43758.5453); }

fn qrot(q: vec4<f32>, v: vec3<f32>) -> vec3<f32> {
    let t = 2.0 * cross(q.xyz, v);
    return v + q.w * t + cross(q.xyz, t);
}

pub fn vertex(v_in: mesh::Vertex) -> mesh::Vertex {
    var v = v_in;
    let i = v.instance_index * 5;
    let a = chunks[i];
    let b = chunks[i + 1];
    let c = chunks[i + 2];
    let d = chunks[i + 3];
    let axis = chunks[i + 4].xyz;
    let s_all = params.t - a.w;
    if (s_all < 0.0 || c.x <= 0.0) {
        v.pos = vec3<f32>(0.0, -100000.0, 0.0);
        return v;
    }
    let s = min(s_all, c.w);
    let k = b.w;
    let e = (1.0 - exp(-k * s)) / k;
    let at = a.xyz + b.xyz * e + vec3<f32>(0.0, -9.81, 0.0) * (s - e) / k;
    let seed = d.x;
    let turn = d.w + d.y * s;
    let q = vec4<f32>(axis * sin(0.5 * turn), cos(0.5 * turn));
    // Down, it sinks a fifth of its height into what it fell on.
    let sink = select(s_all >= c.w, 0.2 * c.y, 0.0);
    v.pos = qrot(q, v.pos * 2.0 * c.xyz) + at - vec3<f32>(0.0, sink, 0.0);
    v.normal = qrot(q, v.normal);
    // (Its glow fades over its first 8 s, faster once down.)
    let glow = d.z * clamp(1.0 - s_all / 8.0, 0.0, 1.0) * select(s_all >= c.w, 0.5, 1.0);
    v.v0 = vec4<f32>(seed, glow, 0.0, 0.0);
    return v;
}

pub fn fragment(v: mesh::Vertex, s_in: mesh::Surface) -> mesh::Surface {
    var s = s_in;
    let seed = v.v0.x;
    // Broken concrete, each lump its own grey, dusted; the odd one steel-dark.
    let tone = 0.22 + 0.26 * h1(seed * 23.0);
    s.base_color = vec3<f32>(tone, tone * 0.97, tone * 0.92);
    if (h1(seed * 29.0) < 0.12) { s.base_color = vec3<f32>(0.10, 0.11, 0.12); }
    s.roughness = 0.93;
    s.metallic = 0.0;
    let glow = v.v0.y;
    s.emissive = vec3<f32>(1.0, 0.38, 0.08) * (glow * glow * 400.0);
    return s;
}
`;

function boxMesh() {
    const P = [], Nn = [], I = [];
    const faces = [
        [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
        [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
        [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
    ];
    for (const [n, a, b] of faces) {
        const k = P.length / 3;
        for (const [sa, sb] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            P.push(0.5 * (n[0] + sa * a[0] + sb * b[0]), 0.5 * (n[1] + sa * a[1] + sb * b[1]), 0.5 * (n[2] + sa * a[2] + sb * b[2]));
            Nn.push(...n);
        }
        I.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    return new bro.mesh.Mesh({ positions: new Float32Array(P), normals: new Float32Array(Nn), indices: new Uint32Array(I) });
}

/** The air's drag on a chunk of half extents `h` (1/s): a lump a metre across slows by a fifth a second at 100 m/s. */
export function dragOf(h) {
    const size = Math.cbrt(8 * h[0] * h[1] * h[2]);
    return 0.06 / Math.max(0.3, size);
}

/** Where a path is `s` s after it went: p0 + v0 e + g (s - e) / k, e = (1 - e^-ks) / k. */
export function pathAt(p, v, k, s, out = [0, 0, 0]) {
    const e = (1 - Math.exp(-k * s)) / k;
    out[0] = p[0] + v[0] * e;
    out[1] = p[1] + v[1] * e - G * (s - e) / k;
    out[2] = p[2] + v[2] * e;
    return out;
}

/**
 * The first s its foot (`hy` m under its middle) meets `ground` (a height, or (x, z) => the
 * height), to a millimetre; `max` s at most.
 */
export function landing(p, v, k, hy, ground, max = 60) {
    const q = [0, 0, 0];
    const flat = typeof ground === 'number';
    const above = flat ? (s) => pathAt(p, v, k, s, q)[1] - hy - ground
                       : (s) => { pathAt(p, v, k, s, q); return q[1] - hy - ground(q[0], q[2]); };
    // (Stepped out to the first time it is under, then halved down to it.)
    let lo = 0, hi = 0.05;
    if (above(0) <= 0) return 0;
    while (hi < max && above(hi) > 0) { lo = hi; hi = Math.min(max, hi * 1.6); }
    if (above(hi) > 0) return max;
    if (flat) {
        // (Over flat ground the height falls ever faster past the top of its arc, so Newton's
        // steps from under the ground come up to it from below, each short of it: a few do.)
        // (Rising still where it is under, it is no arc Newton can follow: halved instead.)
        let s = hi;
        for (let it = 0; it < 12; it++) {
            const f = above(s), x = Math.exp(-k * s), dy = v[1] * x - G * (1 - x) / k;
            if (dy >= 0) break;
            const s2 = Math.max(lo, s - f / dy);
            if (Math.abs(s2 - s) < 1e-4) return s2;
            s = s2;
        }
    }
    for (let it = 0; it < 30 && hi - lo > 1e-3; it++) {
        const m = 0.5 * (lo + hi);
        if (above(m) > 0) lo = m; else hi = m;
    }
    return hi;
}

/**
 * Chunk `c` (as throwChunks takes them) solved into its row, `out` from `o`: its path's drag,
 * where it comes down, its turning. Pure, for a worker as for the page.
 */
export function chunkRow(c, out, o) {
    const k = c.drag ?? dragOf(c.half);
    const q = [0, 0, 0];
    // (Against the ground flat at the height under it, then at the height where that lands,
    // till it lands where it was asked: the ground is asked a few times, not at every step of
    // the search.)
    let gy = c.ground(c.p[0], c.p[2]), sl = 0, settled = false;
    // (One that would start in the ground, a crater dug under where it stood, starts on it.)
    if (c.p[1] - c.half[1] < gy) c.p[1] = gy + c.half[1];
    for (let it = 0; it < 4 && !settled; it++) {
        sl = landing(c.p, c.v, k, c.half[1], gy);
        pathAt(c.p, c.v, k, sl, q);
        const g2 = c.ground(q[0], q[2]);
        settled = Math.abs(g2 - gy) < 0.05;
        gy = g2;
    }
    // (Over a crater's rim the flat guess swings between the floor and the rim: there the
    // ground is asked at every step of the search.)
    if (!settled) sl = landing(c.p, c.v, k, c.half[1], c.ground);
    const spin = (0.5 + 3 * Math.random()) * Math.min(1, Math.hypot(c.v[0], c.v[1], c.v[2]) / 20);
    let ax = Math.random() - 0.5, ay = Math.random() - 0.5, az = Math.random() - 0.5;
    const al = Math.hypot(ax, ay, az) || 1;
    out[o] = c.p[0]; out[o + 1] = c.p[1]; out[o + 2] = c.p[2]; out[o + 3] = c.t0;
    out[o + 4] = c.v[0]; out[o + 5] = c.v[1]; out[o + 6] = c.v[2]; out[o + 7] = k;
    out[o + 8] = c.half[0]; out[o + 9] = c.half[1]; out[o + 10] = c.half[2]; out[o + 11] = sl;
    out[o + 12] = c.seed; out[o + 13] = spin; out[o + 14] = c.hot ?? 0; out[o + 15] = c.seed * 40;
    out[o + 16] = ax / al; out[o + 17] = ay / al; out[o + 18] = az / al; out[o + 19] = c.t0;
    return sl;
}

export async function createFlow(scene, { max = 1 << 17, world = null, layers, mask, minHalf = 0.5, perBuild = 1000 } = {}) {
    const rows = new Float32Array(max * FLOATS);
    const buffer = bro.kernel.createBuffer(rows.byteLength);
    const node = scene.createInstancedMesh({
        name: 'impact_flow', mesh: boxMesh(), capacity: max, instances: new Float32Array(0),
        color: [1, 1, 1], castsShadow: false, receivesShadow: true,
    });
    node.setCullBounds([-30000, -2000, -30000], [30000, 6000, 30000]);
    await node.setShaderAsync({ module: HOOK, file: 'lib/impact/flow.js (chunks)', uniforms: { t: 0 } });
    node.setShaderBuffer('chunks', buffer);
    let n = 0, next = 0, lastT = 0;   // (lastT: the time last drawn, when a chunk thrown now is thrown)
    // (The rubble's colliders: the chunks thrown not yet in them, the soonest of those comes
    // down, the time they were last added to, a table for each time.)
    let waiting = new Int32Array(max), nWaiting = 0;
    let landNext = Infinity, built = -Infinity, boxes = null;
    const tables = [];
    // (On the wall's clock: a headless run's performance.now() rides its virtual one.)
    const now = () => (globalThis.perf?.now ? globalThis.perf.now() : performance.now());
    function restPose(i) {
        const o = i * FLOATS, p = [rows[o], rows[o + 1], rows[o + 2]], v = [rows[o + 4], rows[o + 5], rows[o + 6]];
        const sl = rows[o + 11], at = pathAt(p, v, rows[o + 7], sl);
        at[1] -= 0.2 * rows[o + 9];   // (sunk as the shader sinks it)
        const turn = rows[o + 15] + rows[o + 13] * sl, s = Math.sin(0.5 * turn);
        return { p: at, q: [rows[o + 16] * s, rows[o + 17] * s, rows[o + 18] * s, Math.cos(0.5 * turn)] };
    }
    const stats = { builds: 0, buildMs: 0, worstBuildMs: 0, boxes: 0, thrown: 0, throwMs: 0, worstThrowMs: 0, behind: 0, worstBehind: 0 };
    function buildRubble(t) {
        const t0 = now();
        try { addLanded(t); } finally {
            const ms = now() - t0;
            stats.builds++; stats.buildMs += ms; stats.worstBuildMs = Math.max(stats.worstBuildMs, ms);
        }
    }
    // What has come down since the last time is added as a table of its own: each time costs
    // what landed since, never all that lies there.
    function addLanded(t) {
        built = t;
        landNext = Infinity;
        boxes ??= new Float32Array(max * 10);
        let m = 0, keep = 0;
        for (let j = 0; j < nWaiting; j++) {
            const i = waiting[j], o = i * FLOATS, down = rows[o + 3] + rows[o + 11];
            // (At most `perBuild` a time: the rest the next frame.)
            if (down > t || m >= perBuild) {
                waiting[keep++] = i;
                landNext = Math.min(landNext, down);
                if (m >= perBuild) built = -Infinity;
                continue;
            }
            const { p, q } = restPose(i);
            boxes.set([p[0], p[1], p[2], q[0], q[1], q[2], q[3], rows[o + 8], rows[o + 9], rows[o + 10]], m * 10);
            m++;
        }
        nWaiting = keep;
        if (!m) return;
        stats.boxes += m;
        tables.push(world.addInstanceTable({ shape: 'box', data: boxes.subarray(0, m * 10), count: m, layers, mask }));
    }
    return {
        node,
        /** Chunks thrown (as many as there is room for: past `max`, the first thrown go). */
        throwChunks(list) {
            if (!list.length) return;
            const src = new Float32Array(list.length * FLOATS);
            for (let j = 0; j < list.length; j++) chunkRow(list[j], src, j * FLOATS);
            this.addRows(src, list.length);
        },
        /**
         * Chunks already solved (chunkRow: FLOATS each, as a worker solves them) thrown: copied
         * in, as many as there is room for.
         */
        addRows(src, count) {
            if (!count) return;
            const w0 = now();
            let lo = Infinity, hi = -1;
            for (let j = 0; j < count; j++) {
                const i = next, o = i * FLOATS;
                next = (next + 1) % max;
                n = Math.min(max, n + 1);
                rows.set(src.subarray(j * FLOATS, (j + 1) * FLOATS), o);
                // (Thrown later than it was due, the throwing behind: it goes from where it stood
                // now, not from part way along its path, which would put it there in one frame.)
                const due = rows[o + 3], t0 = Math.max(due, lastT);
                rows[o + 3] = t0;
                rows[o + 19] = lastT;
                stats.behind += t0 - due; stats.worstBehind = Math.max(stats.worstBehind, t0 - due);
                lo = Math.min(lo, i); hi = Math.max(hi, i + 1);
                // (Light pieces, cladding and glass, are not in the rubble: nothing stands on those.)
                if (world && Math.max(rows[o + 8], rows[o + 9], rows[o + 10]) >= minHalf && nWaiting < max) {
                    waiting[nWaiting++] = i;
                    landNext = Math.min(landNext, t0 + rows[o + 11]);
                }
            }
            // (Wrapped past the end: the whole of it sent.)
            if (hi - lo > count) { lo = 0; hi = max; }
            buffer.write(rows.subarray(lo * FLOATS, hi * FLOATS), lo * FLOATS * 4);
            node.setInstanceCount(n);
            const ms = now() - w0;
            stats.thrown += count; stats.throwMs += ms;
            if (ms > stats.worstThrowMs) { stats.worstThrowMs = ms; stats.worstThrowN = count; }
        },
        update(t) {
            lastT = t;
            node.setShaderUniform('t', t);
            // The rubble stands in the world as what has come down: rebuilt as more lands, at
            // most twice a second.
            if (world && t >= landNext && t - built >= 0.5) buildRubble(t);
        },
        /** Where chunk i lies (or will): its middle down. */
        restOf(i) { return restPose(i).p; },
        /** Where chunk i lies (or will), and how it is turned there: { p, q: [x, y, z, w] }. */
        restPose,
        /** The instance tables the landed rubble collides as, one for each time more came down. */
        tables,
        /**
         * The rubble's builds (how many, their wall ms in all and the worst, the boxes in it) and
         * the throwing (chunks thrown, wall ms in all and the worst throw; how far behind they
         * were due it was, s in all and the worst).
         */
        stats,
        get count() { return n; },
        /** The chunks' rows (20 floats each: p0, t0; v0, k; half, s_land; seed, spin, hot, turn0; axis). */
        rows,
        destroy() { node.destroy(); buffer.destroy?.(); for (const b of tables) world.removeBody?.(b); },
    };
}
