// lib/city/solid_city.js — a city's buildings breakable in one bro.dynamics Solid (boxes
// joined by joints that bend, stay bent and break; docs/dynamics-api.js createSolid).
//
// createSolidCity(scene, city, buildings, opts) -> {
//   fire({shape, radius | halfExtents, mass, position, velocity})  something thrown (a body)
//   build(g)        building g in the Solid now (else when something comes at it)
//   update(dt)      the Solid stepped on (at `hz`, at most two steps a frame), and drawn
//   setNight(n), stats, built (building -> its bodies), solid, node, destroy()
// }
//
// A building something comes near (a thrown body's way, or what has come loose) is built
// into the Solid, asleep, by solid_build.js, with the graded ground about it. Then the city's
// renderer stops drawing its masses (hide) and solid_city.bk draws its members, each box
// skinned to the members joined to it, so its facade bends as one surface and parts along
// the joints that broke. The Solid is stepped on this thread; what moved is written to the
// rows drawn after each step.

import { facadeSource, pieceSource } from "./building_render.js";
import { createMassIndex } from "./mass_index.js";
import { buildIntoSolid, layGround, SUBSTEPS } from "./solid_build.js";

const SKIN_SLOTS = 3;
const MAX_SHOTS = 32;
const LOOK_AHEAD = 0.3;     // s: a thrown body's way searched for buildings to build
const SLACK = 4096;

function boxMesh(N) {
    const P = [], Nn = [], I = [];
    const faces = [
        [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
        [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
        [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
    ];
    for (const [n, a, b] of faces) {
        const base = P.length / 3;
        for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
            const sa = i / N * 2 - 1, sb = j / N * 2 - 1;
            P.push(0.5 * (n[0] + sa * a[0] + sb * b[0]), 0.5 * (n[1] + sa * a[1] + sb * b[1]), 0.5 * (n[2] + sa * a[2] + sb * b[2]));
            Nn.push(...n);
        }
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            const k = base + j * (N + 1) + i;
            I.push(k, k + 1, k + N + 2, k, k + N + 2, k + N + 1);
        }
    }
    return new bro.mesh.Mesh({ positions: new Float32Array(P), normals: new Float32Array(Nn), indices: new Uint32Array(I) });
}

function hash(a, b = 0) {
    let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
    return (h >>> 0) / 4294967296;
}

export async function createSolidCity(scene, city, buildings, opts = {}) {
    const { data: D, buildings: blds } = city.masses;
    const groundAt = city.graded;
    const HZ = opts.hz ?? 120;
    const N = opts.capacity ?? 1 << 17, NJ = opts.jointCapacity ?? 1 << 19;
    const index = createMassIndex(D, blds);
    // (The plane far under the city: the ground is the heights laid about what is built.)
    const s = bro.dynamics.createSolid({ ground: -1000, substeps: opts.substeps ?? SUBSTEPS, workers: opts.workers ?? 0 });

    // What is drawn, a row a body (row 0 the ground, and the thrown bodies, draw nothing).
    const pieceRows = new Float32Array(N * 12), bodyRows = new Float32Array(N * 12), sphereRows = new Float32Array(N * 4);
    const skinRows = new Int32Array(N * 8 * SKIN_SLOTS * 2).fill(-1), brokenRows = new Int32Array(NJ);
    for (let i = 0; i < N; i++) { sphereRows[4 * i + 1] = -1e5; bodyRows[12 * i + 11] = 1; }
    const pieceBuf = bro.kernel.createBuffer(pieceRows), bodyBuf = bro.kernel.createBuffer(bodyRows);
    const sphereBuf = bro.kernel.createBuffer(sphereRows), skinBuf = bro.kernel.createBuffer(skinRows);
    const brokenBuf = bro.kernel.createBuffer(brokenRows);
    // Per body: its pose as built (to take its turn from), and, per joint, the faces of its
    // two bodies it is on (bits a | b << 8), which go rough when it breaks.
    const restQ = new Float32Array(N * 4), jointFace = new Int32Array(NJ);
    const jointA = new Int32Array(NJ), jointB = new Int32Array(NJ);
    const body = { lo: Infinity, hi: -1 }, joint = { lo: Infinity, hi: -1 }, piece = { lo: Infinity, hi: -1 };
    const mark = (r, a, b) => { if (a < r.lo) r.lo = a; if (b > r.hi) r.hi = b; };

    const src = opts.src ?? require('fs').readFileSync(bro.resolvePath('/lib/city/solid_city.bk'), 'utf8');
    const node = scene.createInstancedMesh({
        name: 'city_solid', mesh: boxMesh(2), capacity: N, instances: new Float32Array(0),
        color: [1, 1, 1], castsShadow: true, receivesShadow: true,
    });
    await node.setShaderAsync({ module: src, file: 'lib/city/solid_city.bk', modules: { facade: facadeSource(), piece: pieceSource() },
                                uniforms: { night: 0, room_day: 60, room_night: 5, debug: 0 } });
    node.setShaderBuffer('masses', buildings.masses);
    node.setShaderBuffer('open_state', bro.kernel.createBuffer(16));
    const bind = () => {
        node.setShaderBuffer('pieces', pieceBuf);
        node.setShaderBuffer('bodies', bodyBuf);
        node.setShaderBuffer('skin', skinBuf);
        node.setShaderBuffer('broken', brokenBuf);
        node.setInstanceCullSpheres(sphereBuf);
    };
    bind();
    node.setInstanceCount(0);
    node.setCullBounds([0, -10000, 0], [1, -9999, 1]);
    // (Its hook draws from the buffers alone: a still caster, its shadows drawn again when
    // the buffers are bound again, as they are after a step that moved anything.)
    node.hookStill = true;
    let drawn = 0;
    const cull = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];

    // --- building a building ---------------------------------------------------------------
    const built = new Map();   // building -> { first, count, bounds }
    let buildMs = 0;

    function build(g) {
        if (built.has(g)) return built.get(g);
        const t0 = performance.now();
        const B = buildIntoSolid(s, D, blds[g], groundAt, { room: N - s.counts.bodies });
        if (!B) { console.warn(`solid_city: no room for building ${g}: it stays whole`); return null; }
        const ids = B.ids, n = ids.length;
        B.members.forEach((m, i) => {
            const id = ids[i], p = s.pose(id);
            restQ.set(p.subarray(3, 7), 4 * id);
            const r = 12 * id;
            pieceRows[r] = m.c[0]; pieceRows[r + 1] = m.c[1]; pieceRows[r + 2] = m.c[2]; pieceRows[r + 3] = m.frame;
            pieceRows[r + 4] = m.h[0]; pieceRows[r + 5] = m.h[1]; pieceRows[r + 6] = m.h[2];
            pieceRows[r + 8] = m.kind; pieceRows[r + 9] = m.mat; pieceRows[r + 11] = hash(g * 8191 + i, 77);
            bodyRows[r] = p[0]; bodyRows[r + 1] = p[1]; bodyRows[r + 2] = p[2]; bodyRows[r + 3] = 0;
            bodyRows[r + 4] = p[0]; bodyRows[r + 5] = p[1]; bodyRows[r + 6] = p[2];
            bodyRows[r + 8] = 0; bodyRows[r + 9] = 0; bodyRows[r + 10] = 0; bodyRows[r + 11] = 1;
            sphereRows.set([p[0], p[1], p[2], Math.hypot(m.h[0], m.h[1], m.h[2])], 4 * id);
        });
        mark(body, ids[0], ids[n - 1] + 1);
        mark(piece, ids[0], ids[n - 1] + 1);
        B.joints.forEach((J, k) => {
            const j = B.jointIds[k];
            if (j >= NJ) throw new Error('solid_city: more joints than jointCapacity');
            jointFace[j] = B.jointFace[k];
            jointA[j] = ids[J.a]; jointB[j] = ids[J.b];
            mark(joint, j, j + 1);
        });
        // Skinned where they meet: a corner's slots, the bodies joined to it there.
        const K = B.skin;
        for (let i = 0; i < K.length; i += 4) {
            const base = (K[i] * 8 + K[i + 1]) * SKIN_SLOTS * 2;
            for (let k = 0; k < SKIN_SLOTS; k++) {
                if (skinRows[base + 2 * k] === K[i + 2]) break;
                if (skinRows[base + 2 * k] < 0) { skinRows[base + 2 * k] = K[i + 2]; skinRows[base + 2 * k + 1] = K[i + 3]; break; }
            }
        }
        layGround(s, B.bounds, groundAt, D, blds[g]);
        const bounds = B.bounds;
        buildMs = performance.now() - t0;

        const W = { first: ids[0], count: n, bounds };
        built.set(g, W);
        for (let a = 0; a < 3; a++) { cull[a] = Math.min(cull[a], bounds[a] - 12); cull[a + 3] = Math.max(cull[a + 3], bounds[a + 3] + 12); }
        node.setCullBounds(cull.slice(0, 3), cull.slice(3));
        const masses = [];
        for (let k = 0; k < blds[g].count; k++) masses.push(blds[g].first + k);
        buildings.hide(masses);
        opts.interiors?.forget?.(g);
        return W;
    }

    // --- what is thrown -----------------------------------------------------------------------
    const shots = [];
    function fire(o) {
        const box = o.shape === 'box';
        const half = box ? o.halfExtents.slice() : [o.radius * 0.8, o.radius * 0.8, o.radius * 0.8];
        const id = s.addBox({ position: o.position, half, mass: o.mass ?? 1000, velocity: o.velocity, friction: 0.5 });
        restQ[4 * id + 3] = 1;
        const meshNode = box
            ? scene.createMesh({ mesh: 'box', halfW: half[0], halfH: half[1], halfD: half[2], color: '#2e2e33', metallic: 0.8, roughness: 0.35 })
            : scene.createMesh({ mesh: 'sphere', radius: o.radius, segments: 22, rings: 15, color: '#2e2e33', metallic: 0.8, roughness: 0.35 });
        meshNode.x = o.position[0]; meshNode.y = o.position[1]; meshNode.z = o.position[2];
        if (shots.length >= MAX_SHOTS) shots.shift().node.destroy();
        shots.push({ id, node: meshNode, radius: Math.hypot(...half) });
        reach(o.position, o.velocity, Math.hypot(...half));
        return id;
    }
    // The buildings along a body's way for the next LOOK_AHEAD s, built.
    function reach(p, v, r) {
        const sp = Math.hypot(v[0], v[1], v[2]), ahead = sp * LOOK_AHEAD;
        const steps = Math.max(1, Math.ceil(ahead / 20));
        for (let k = 0; k <= steps; k++) {
            const t = (k / steps) * LOOK_AHEAD;
            for (const g of index.near(p[0] + v[0] * t, p[1] + v[1] * t, p[2] + v[2] * t, r + 6, (g) => built.has(g))) build(g);
        }
    }

    // --- stepping -----------------------------------------------------------------------------
    let acc = 0, lastAwake = new Int32Array(0), stepMs = 0, steps = 0;
    const scratch = { poses: new Float32Array(0) };
    function afterStep() {
        // What broke: its joint marked, the faces of its two bodies it was on gone rough.
        for (const j of s.broken()) {
            brokenRows[j] = 1;
            mark(joint, j, j + 1);
            const f = jointFace[j];
            for (const [b, face] of [[jointA[j], f & 255], [jointB[j], f >> 8]]) {
                bodyRows[12 * b + 3] = Math.round(bodyRows[12 * b + 3]) | (1 << face);
                mark(body, b, b + 1);
            }
        }
        // The bodies awake now, and those that were (their last pose), drawn where they are.
        const awake = s.awakeBodies();
        let lo = Infinity, hi = -1;
        for (const list of [awake, lastAwake]) for (let i = 0; i < list.length; i++) { const b = list[i]; if (b < lo) lo = b; if (b > hi) hi = b; }
        lastAwake = awake;
        if (hi < lo) return;
        const count = hi - lo + 1;
        if (scratch.poses.length < count * 7) scratch.poses = new Float32Array(Math.max(count * 7, scratch.poses.length * 2));
        const P = s.poses(scratch.poses, lo, count);
        const debris = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        for (let b = lo; b <= hi; b++) {
            const o = 7 * (b - lo), r = 12 * b;
            const x = P[o], y = P[o + 1], z = P[o + 2];
            bodyRows[r + 4] = x; bodyRows[r + 5] = y; bodyRows[r + 6] = z;
            // Its turn from how it stood: q * conj(q0).
            const qx = P[o + 3], qy = P[o + 4], qz = P[o + 5], qw = P[o + 6];
            const ax = -restQ[4 * b], ay = -restQ[4 * b + 1], az = -restQ[4 * b + 2], aw = restQ[4 * b + 3];
            bodyRows[r + 8] = qw * ax + qx * aw + qy * az - qz * ay;
            bodyRows[r + 9] = qw * ay - qx * az + qy * aw + qz * ax;
            bodyRows[r + 10] = qw * az + qx * ay - qy * ax + qz * aw;
            bodyRows[r + 11] = qw * aw - qx * ax - qy * ay - qz * az;
            sphereRows[4 * b] = x; sphereRows[4 * b + 1] = y; sphereRows[4 * b + 2] = z;
            if (pieceRows[12 * b + 4] > 0) {
                if (x < debris[0]) debris[0] = x; if (y < debris[1]) debris[1] = y; if (z < debris[2]) debris[2] = z;
                if (x > debris[3]) debris[3] = x; if (y > debris[4]) debris[4] = y; if (z > debris[5]) debris[5] = z;
            }
        }
        mark(body, lo, hi + 1);
        // What has come loose reaches the buildings about it: those it is near, built.
        if (debris[3] >= debris[0] && steps % 10 === 0) {
            const cx = (debris[0] + debris[3]) / 2, cy = (debris[1] + debris[4]) / 2, cz = (debris[2] + debris[5]) / 2;
            const r = Math.hypot(debris[3] - debris[0], debris[4] - debris[1], debris[5] - debris[2]) / 2 + 4;
            for (const g of index.near(cx, cy, cz, r, (g) => built.has(g))) build(g);
            for (let a = 0; a < 3; a++) {
                if (debris[a] - 8 < cull[a]) cull[a] = debris[a] - 8;
                if (debris[a + 3] + 8 > cull[a + 3]) cull[a + 3] = debris[a + 3] + 8;
            }
            node.setCullBounds(cull.slice(0, 3), cull.slice(3));
        }
    }
    function send() {
        let any = false;
        // (A building's pieces and skin are written once, as it is built.)
        if (piece.hi > piece.lo) {
            pieceBuf.write(pieceRows.subarray(12 * piece.lo, 12 * piece.hi), 48 * piece.lo);
            skinBuf.write(skinRows.subarray(48 * piece.lo, 48 * piece.hi), 192 * piece.lo);
            any = true;
        }
        if (body.hi > body.lo) {
            bodyBuf.write(bodyRows.subarray(12 * body.lo, 12 * body.hi), 48 * body.lo);
            sphereBuf.write(sphereRows.subarray(4 * body.lo, 4 * body.hi), 16 * body.lo);
            any = true;
        }
        if (joint.hi > joint.lo) { brokenBuf.write(brokenRows.subarray(joint.lo, joint.hi), 4 * joint.lo); any = true; }
        piece.lo = body.lo = joint.lo = Infinity; piece.hi = body.hi = joint.hi = -1;
        if (!any) return;
        bind();
        const c = Math.min(N, Math.ceil(s.counts.bodies / SLACK) * SLACK);
        if (c !== drawn) { drawn = c; node.setInstanceCount(c); }
    }

    function update(dt) {
        acc = Math.min(acc + dt, 2 / HZ);
        let ms = 0;
        while (acc >= 1 / HZ - 1e-6) {
            acc -= 1 / HZ;
            for (const sh of shots) {
                if (!s.awake(sh.id)) continue;
                const v = s.velocity(sh.id);
                if (Math.hypot(v[0], v[1], v[2]) > 2) reach(s.pose(sh.id), v, sh.radius);
            }
            s.step(1 / HZ);
            steps++;
            ms += s.counts.stepMs;
            afterStep();
        }
        if (ms) stepMs = ms;
        for (const sh of shots) {
            const p = s.pose(sh.id);
            sh.node.x = p[0]; sh.node.y = p[1]; sh.node.z = p[2];
            sh.node.quaternion = [p[3], p[4], p[5], p[6]];
            // Under the ground (past where it was laid): gone.
            sh.node.visible = p[1] > groundAt(p[0], p[2]) - 5;
        }
        send();
    }

    return {
        fire, build, update,
        setNight(n, dayK = 60, nightK = 5) { node.setShaderUniform('night', n); node.setShaderUniform('room_day', dayK); node.setShaderUniform('room_night', nightK); },
        get stats() {
            const c = s.counts;
            return { bodies: c.bodies, awake: c.awake, joints: c.joints, broken: c.broken, contacts: c.contacts, built: built.size, stepMs, solveMs: c.solveMs, buildMs };
        },
        get built() { return built; },
        solid: s, node,
        destroy() {
            for (const sh of shots) sh.node.destroy();
            node.destroy();
            s.destroy();
        },
    };
}
