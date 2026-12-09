// lib/impact/flow.js — what a blast overwhelms, carried as a flow: a building past bearing it
// is broken into chunks thrown out along paths worked out once, as they are thrown (gravity
// and the air's drag, in closed form), and a vertex shader draws each where its path has it at
// the time given, lying where it came down. Nothing of it is stepped, solved or read back, so
// a hundred thousand chunks cost their drawing alone; where they lie is the rubble.
//
// createFlow(scene, { max }) -> { throwChunks(list), update(t), count, node, destroy() }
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
const FLOATS = 16;   // 4 x vec4 a chunk: (p0, t0), (v0, k), (half, s_land), (seed, spin, hot, 0)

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
    let i = v.instance_index * 4;
    let a = chunks[i];
    let b = chunks[i + 1];
    let c = chunks[i + 2];
    let d = chunks[i + 3];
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
    let axis = normalize(vec3<f32>(h1(seed * 11.0) - 0.5, h1(seed * 13.0) - 0.5, h1(seed * 17.0) - 0.5) + vec3<f32>(0.001, 0.0, 0.0));
    let turn = seed * 40.0 + d.y * s;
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

/** The first s its foot (`hy` m under its middle) meets `ground`, to a centimetre; `max` s at most. */
export function landing(p, v, k, hy, ground, max = 60) {
    const q = [0, 0, 0];
    const above = (s) => { pathAt(p, v, k, s, q); return q[1] - hy - ground(q[0], q[2]); };
    // (Stepped out to the first time it is under, then halved down to it.)
    let lo = 0, hi = 0.05;
    if (above(0) <= 0) return 0;
    while (hi < max && above(hi) > 0) { lo = hi; hi = Math.min(max, hi * 1.6); }
    if (above(hi) > 0) return max;
    for (let it = 0; it < 30 && hi - lo > 1e-3; it++) {
        const m = 0.5 * (lo + hi);
        if (above(m) > 0) lo = m; else hi = m;
    }
    return hi;
}

export async function createFlow(scene, { max = 1 << 17 } = {}) {
    const rows = new Float32Array(max * FLOATS);
    const buffer = bro.kernel.createBuffer(rows.byteLength);
    const node = scene.createInstancedMesh({
        name: 'impact_flow', mesh: boxMesh(), capacity: max, instances: new Float32Array(0),
        color: [1, 1, 1], castsShadow: false, receivesShadow: true,
    });
    node.setCullBounds([-30000, -2000, -30000], [30000, 6000, 30000]);
    await node.setShaderAsync({ module: HOOK, file: 'lib/impact/flow.js (chunks)', uniforms: { t: 0 } });
    node.setShaderBuffer('chunks', buffer);
    let n = 0, next = 0;
    return {
        node,
        /** Chunks thrown (as many as there is room for: past `max`, the first thrown go). */
        throwChunks(list) {
            if (!list.length) return;
            let lo = Infinity, hi = -1;
            const q = [0, 0, 0];
            for (const c of list) {
                const k = c.drag ?? dragOf(c.half);
                // (Against the ground flat at the height under it, then at the height where that
                // lands, till it lands where it was asked: the ground is asked a few times, not
                // at every step of the search.)
                let gy = c.ground(c.p[0], c.p[2]), sl = 0, settled = false;
                // (One that would start in the ground, a crater dug under where it stood, starts on it.)
                if (c.p[1] - c.half[1] < gy) c.p[1] = gy + c.half[1];
                for (let it = 0; it < 4 && !settled; it++) {
                    sl = landing(c.p, c.v, k, c.half[1], () => gy);
                    pathAt(c.p, c.v, k, sl, q);
                    const g2 = c.ground(q[0], q[2]);
                    settled = Math.abs(g2 - gy) < 0.05;
                    gy = g2;
                }
                // (Over a crater's rim the flat guess swings between the floor and the rim: there
                // the ground is asked at every step of the search.)
                if (!settled) sl = landing(c.p, c.v, k, c.half[1], c.ground);
                const spin = (0.5 + 3 * Math.random()) * Math.min(1, Math.hypot(...c.v) / 20);
                const i = next;
                next = (next + 1) % max;
                n = Math.min(max, n + 1);
                rows.set([c.p[0], c.p[1], c.p[2], c.t0, c.v[0], c.v[1], c.v[2], k,
                          c.half[0], c.half[1], c.half[2], sl, c.seed, spin, c.hot ?? 0, 0], i * FLOATS);
                lo = Math.min(lo, i); hi = Math.max(hi, i + 1);
            }
            // (Wrapped past the end: the whole of it sent.)
            if (hi - lo > list.length) { lo = 0; hi = max; }
            buffer.write(rows.subarray(lo * FLOATS, hi * FLOATS), lo * FLOATS * 4);
            node.setInstanceCount(n);
        },
        update(t) { node.setShaderUniform('t', t); },
        /** Where chunk i lies (or will): its middle down. */
        restOf(i) {
            const o = i * FLOATS, p = [rows[o], rows[o + 1], rows[o + 2]], v = [rows[o + 4], rows[o + 5], rows[o + 6]];
            return pathAt(p, v, rows[o + 7], rows[o + 11]);
        },
        get count() { return n; },
        destroy() { node.destroy(); buffer.destroy?.(); },
    };
}
