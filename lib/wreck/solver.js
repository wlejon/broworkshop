// lib/wreck/solver.js — a city's masses as rigid boxes on the GPU (solver.bk), drawn where
// they are (draw.bk) once they have moved, the city's renderer drawing them until then.
//
// createWreck(scene, city, buildings, opts) -> {
//   impact({position, crater, blast, speed, shock})   an asteroid's strike (below)
//   shot({position, dir, reach, speed})               something thrown striking (below)
//   update(dt, eye) stepped at `hz` (one step a frame, at most `maxSteps`), all on the GPU;
//                  what breaks smaller breaks only within `splitRange` of `eye`
//   stats          { awake, moving, gone, moved, bodies, steps } as of a frame or two ago
//   setNight(n), node, destroy()
// }
//
// Every mass is a body, asleep where it stands (no work: the broadphase lists it, nothing
// else). An impact takes what is within its crater away, throws what is within its blast out
// and up, digs the crater into the ground's heights, and sends a shock out across the ground
// that lifts it in swells, waking what it reaches while its lift is over `wake` m. A body that
// has moved is taken down from the city's renderer on the GPU (its mass's flag 4) and drawn
// here; none of it is read back but the tally, a frame late.

import { facadeSource, pieceSource } from "../city/building_render.js";
import { MASS_FLOATS } from "../city/buildings.js";

const MAXN = 24, MAXC = 64, CTS = 10;

/** crater.bk's source: the crater's shape, for a ground's shader to import as `crater`. */
export function craterSource() { return require('fs').readFileSync(bro.resolvePath('/lib/wreck/crater.bk'), 'utf8'); }
const DENSITY = 250;          // kg/m^3: a building's mass over its box

function unitBox() {
    const P = [], Nn = [], I = [];
    const faces = [
        [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
        [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
        [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
    ];
    for (const [n, a, b] of faces) {
        const base = P.length / 3;
        for (const [sa, sb] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            P.push(0.5 * (n[0] + sa * a[0] + sb * b[0]), 0.5 * (n[1] + sa * a[1] + sb * b[1]), 0.5 * (n[2] + sa * a[2] + sb * b[2]));
            Nn.push(...n);
        }
        I.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    return new bro.mesh.Mesh({ positions: new Float32Array(P), normals: new Float32Array(Nn), indices: new Uint32Array(I) });
}

export async function createWreck(scene, city, buildings, opts = {}) {
    const fs = require('fs');
    const read = (p) => fs.readFileSync(bro.resolvePath(p), 'utf8');
    const D = city.masses.data, M = city.masses.count;
    // (One substep a 120 Hz step holds a heap: a push out of an overlap moves a body without
    // giving it speed, and what touches is held to a collapse's speeds.)
    const HZ = opts.hz ?? 120, SUB = opts.substeps ?? 1, STEP = 1 / HZ, EVERY = opts.every ?? 3;
    const CELL = opts.cell ?? 12, TBL = 1 << 21, MASK = TBL - 1;

    // --- the bodies: the masses, then the chunks' pool (gone until a mass is cut) --------------
    const NC = opts.chunks ?? 1 << 19, N = M + NC;
    const X = new Float32Array(N * 16), E = new Float32Array(N * 8), R = new Float32Array(N * 8);
    for (let i = M; i < N; i++) { X[16 * i + 3] = -1; X[16 * i + 7] = 1; E[8 * i] = E[8 * i + 1] = E[8 * i + 2] = 0.5; X[16 * i + 1] = -1e5; }
    let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
    for (let i = 0; i < M; i++) {
        const o = i * MASS_FLOATS;
        const cx = D[o], y0 = D[o + 1], cz = D[o + 2], yaw = D[o + 3];
        const hw = Math.max(0.3, D[o + 4]), h = Math.max(0.6, D[o + 5]), hd = Math.max(0.3, D[o + 6]);
        const ey = h / 2;
        X[16 * i] = cx; X[16 * i + 1] = y0 + ey; X[16 * i + 2] = cz; X[16 * i + 3] = 0;
        X[16 * i + 4] = 0; X[16 * i + 5] = Math.sin(yaw / 2); X[16 * i + 6] = 0; X[16 * i + 7] = Math.cos(yaw / 2);
        X[16 * i + 11] = 1 / (DENSITY * 8 * hw * ey * hd);
        X[16 * i + 15] = Math.hypot(hw, ey, hd);
        E[8 * i] = hw; E[8 * i + 1] = ey; E[8 * i + 2] = hd;
        E[8 * i + 4] = 3 / (ey * ey + hd * hd); E[8 * i + 5] = 3 / (hw * hw + hd * hd); E[8 * i + 6] = 3 / (hw * hw + ey * ey);
        E[8 * i + 7] = i;
        R[8 * i] = 0; R[8 * i + 1] = ey; R[8 * i + 2] = 0; R[8 * i + 3] = i;
        R[8 * i + 4] = hw; R[8 * i + 5] = ey; R[8 * i + 6] = hd; R[8 * i + 7] = 3;
        minx = Math.min(minx, cx - hw - hd); maxx = Math.max(maxx, cx + hw + hd);
        minz = Math.min(minz, cz - hw - hd); maxz = Math.max(maxz, cz + hw + hd);
    }

    // --- the ground's heights, over the city and a margin -------------------------------------
    const HC = opts.groundCell ?? 8;
    const hox = Math.floor(minx - 200), hoz = Math.floor(minz - 200);
    const HN = Math.ceil(Math.max(maxx - hox, maxz - hoz) / HC) + 200 / HC + 2;
    const HFa = new Float32Array(HN * HN);
    const groundAt = city.graded;
    for (let v = 0; v < HN; v++) for (let u = 0; u < HN; u++) HFa[v * HN + u] = groundAt(hox + u * HC, hoz + v * HC);

    const buf = (a) => bro.kernel.createBuffer(a);
    const Xb = buf(X), X0b = bro.kernel.createBuffer(N * 32), Eb = buf(E), Rb = buf(R), HF = buf(HFa);
    const Cb = bro.kernel.createBuffer(TBL * 4), STb = bro.kernel.createBuffer(TBL * 4), FILLb = bro.kernel.createBuffer(TBL * 4);
    const CAP = opts.slots ?? 1 << 22;
    const SLb = bro.kernel.createBuffer(CAP * 4), TOT = bro.kernel.createBuffer(16), OV = bro.kernel.createBuffer(16);
    const NB = bro.kernel.createBuffer(N * MAXN * 4), NN = bro.kernel.createBuffer(N * 4);
    const CT = bro.kernel.createBuffer(N * MAXC * CTS * 4), CC = bro.kernel.createBuffer(N * 4);
    const Db = bro.kernel.createBuffer(N * 52), MOVED = bro.kernel.createBuffer(N * 4);
    const sph = new Float32Array(N * 4); for (let i = 0; i < N; i++) sph[4 * i + 1] = -1e5;
    const SPH = buf(sph), TAL = bro.kernel.createBuffer(96);
    const AW = bro.kernel.createBuffer(N * 4), AC = bro.kernel.createBuffer(16);
    const G1 = bro.kernel.createBuffer(16), GN = bro.kernel.createBuffer(16);
    const CI = bro.kernel.createBuffer(NC * 32), FRQ = bro.kernel.createBuffer(N * 4), CNT = bro.kernel.createBuffer(16);
    const DIST = bro.kernel.createBuffer(NC * 4), BB = bro.kernel.createBuffer(N * 24);
    const LOAD = bro.kernel.createBuffer(NC * 4), BRK = bro.kernel.createBuffer(NC * 4);
    // The pieces fallen chunks come down as (k_cluster): each chunk's piece, each cut mass's first
    // chunk (CNT[2] of them), and the workgroups over those.
    const LB = buf(new Int32Array(NC).fill(-1)), CUT = bro.kernel.createBuffer(M * 4), GC = bro.kernel.createBuffer(16);
    // (A chunk breaks from its piece on a blow that moves it more than CRUSH times what its own
    // weight would in a step: landing at about CRUSH g h m/s.)
    const CRUSH = opts.crush ?? 40, BRK_M = CRUSH * 9.81 * STEP * STEP;
    // (A loose piece breaks smaller on a blow SPLIT_K times that, within SPLIT_RANGE m of the eye
    // (half that for a small piece, more for a big one); at most SPLIT_STEP new pieces a step, and
    // none once the pool holds SPLIT_CAP.)
    const SPLIT_K = opts.splitBlow ?? 4, SPLIT_STEP = opts.splitPerStep ?? 3000;
    const SPLIT_RANGE = opts.splitRange ?? 700, SPLIT_CAP = Math.min(NC, opts.splitCap ?? 200000);
    const eye = [0, -1e9, 0];
    const zero4 = new Int32Array(4);

    const mod = await bro.kernel.compileAsync(read('/lib/wreck/solver.bk'), { file: 'lib/wreck/solver.bk', modules: { crater: craterSource() } });
    const K = {};
    for (const k of ['k_clear', 'k_count', 'k_ranges', 'k_fill', 'k_near', 'k_narrow', 'k_contact', 'k_integrate', 'k_predict',
                     'k_impact', 'k_shock_wake', 'k_crater', 'k_tally', 'k_list', 'k_groups', 'k_budget', 'k_fracture', 'k_bonds',
                     'k_dist_reset', 'k_dist_pass', 'k_dist_judge', 'k_load_pass', 'k_bonds_apply', 'k_shot_cut', 'k_punch', 'k_cluster', 'k_split']) K[k] = mod.kernel(k);
    const LS = K.k_contact.localSize;

    // --- drawn ---------------------------------------------------------------------------------
    const node = scene.createInstancedMesh({
        name: 'wreck', mesh: unitBox(), capacity: N, instances: new Float32Array(0),
        color: [1, 1, 1], castsShadow: true, receivesShadow: true,
    });
    await node.setShaderAsync({ module: read('/lib/wreck/draw.bk'), file: 'lib/wreck/draw.bk',
                                modules: { facade: facadeSource(), piece: pieceSource() },
                                uniforms: { night: 0, room_day: 60, room_night: 5, debug: 0, first: M } });
    node.setShaderBuffer('masses', buildings.masses);
    node.setShaderBuffer('bodies', Xb);
    node.setShaderBuffer('rest', Rb);
    node.setShaderBuffer('open_state', bro.kernel.createBuffer(16));
    node.setShaderBuffer('chunks', CI);
    node.setInstanceCullSpheres(SPH);
    node.setInstanceCount(N);
    node.setCullBounds([minx, -1000, minz], [maxx, 2000, maxz]);

    // --- stepping ------------------------------------------------------------------------------
    // The cut: chunks about CW m across and CH tall. The bonds' strength (k_bonds): below, `sv`
    // times the load each was built for; across, `sh` chunk weights handed over, or racked past
    // `rack` g. The shock's lift that cuts a mass (`frac` m), and that wakes one (`wake`).
    // (Chunks 10 m across and two and a half storeys tall: a struck downtown's 140k of them
    // fit a 120 Hz frame with their piles; at 8 x 7 m, 300k, the draw and the contacts do not.)
    const CW = opts.chunkWidth ?? 10, CH = opts.chunkHeight ?? 8.75, CUT_STEP = opts.cutPerStep ?? 12000;
    const shock = { x: 0, z: 0, speed: 1, amp: 0, per: 1, t: -1, wake: 0.05, frac: 0.5, sv: 2.5, sh: 3, rack: 1.0 };
    const stats = { awake: 0, moving: 0, gone: 0, moved: 0, chunks: 0, bodies: M, steps: 0 };
    let acc = 0, live = false, pending = null, phase = 0;
    const shots = [];
    const tal = new Int32Array(24), talZero = new Int32Array(24);
    const PASSES = opts.passes ?? 12, ROUNDS = opts.rounds ?? 6;

    // The broadphase, over two steps when the contacts are found every three or more: the
    // bodies' bounds (grown by as far as they go until the contacts after next) into the
    // grid's cells, then each awake body's neighbours from them.
    function cells() {
        const span = 2 * (EVERY + 1) * STEP;
        K.k_clear.dispatch(TBL, Cb, TBL);
        K.k_clear.dispatch(TBL, FILLb, TBL);
        TOT.write(zero4);
        K.k_count.dispatch(N, Xb, Eb, BB, Cb, N, CELL, MASK, 0.1, span);
        K.k_ranges.dispatch(TBL, Cb, STb, TOT, TBL);
        K.k_fill.dispatch(N, Xb, BB, STb, FILLb, SLb, N, CELL, MASK, CAP);
    }
    function near() {
        K.k_near.dispatchCounted(G1, 0, N, Xb, BB, Cb, STb, SLb, NB, NN, OV, AW, AC, CELL, MASK, CAP);
    }
    // The chunks' bonds strained by the shock, and what nothing holds up let fall: the steps to
    // the ground found over ROUNDS frames of PASSES passes, then judged.
    function support() {
        K.k_bonds.dispatch(NC, Xb, CI, BRK, CNT, LOAD, M, shock.x, shock.z, shock.speed, shock.amp, shock.per, shock.t, shock.sv, shock.sh, shock.rack);
        K.k_bonds_apply.dispatch(NC, CI, BRK, CNT);
        if (phase === 0) K.k_dist_reset.dispatch(NC, Xb, CI, CNT, DIST, M);
        for (let k = 0; k < PASSES; k++) {
            K.k_dist_pass.dispatch(NC, Xb, CI, CNT, DIST, M);
            K.k_load_pass.dispatch(NC, Xb, CI, CNT, LOAD, M);
        }
        if (++phase === ROUNDS) { K.k_dist_judge.dispatch(NC, Xb, CI, CNT, DIST, M); phase = 0; }
    }
    function step() {
        // (The cutting and the bonds' passes kept off the step that finds contacts, the heaviest.)
        const ph = stats.steps % EVERY;
        K.k_budget.dispatch(1, CNT);
        if (ph !== 0 || EVERY === 1) {
            K.k_fracture.dispatch(M, Xb, Eb, Rb, CI, FRQ, CNT, MOVED, CUT, M, NC, CW, CH, CUT_STEP);
            support();
        }
        AC.write(zero4);
        K.k_list.dispatch(N, Xb, AW, AC, N);
        K.k_groups.dispatch(1, AC, G1, LS, 1, 0);
        K.k_groups.dispatch(1, AC, GN, LS, MAXN, 0);
        // (Contacts found for EVERY steps at once, each kept as near as the pair can close in
        // them; the neighbours they are found among listed the step before, so the two never
        // fall in one frame.)
        if (EVERY >= 3) {
            if (ph === EVERY - 2) cells();
            if (ph === EVERY - 1) near();
        } else if (ph === EVERY - 1) { cells(); near(); }
        if (ph === 0) {
            K.k_clear.dispatch(N, CC, N);
            K.k_narrow.dispatchCounted(GN, 0, N * MAXN, Xb, Eb, NB, NN, CT, CC, OV, AW, AC, CI, FRQ, LB, M, EVERY * STEP);
        }
        const h = STEP / SUB;
        K.k_predict.dispatchCounted(G1, 0, N, Xb, X0b, AW, AC, h);
        for (let s = 0; s < SUB; s++) {
            K.k_contact.dispatchCounted(G1, 0, N, Xb, X0b, Eb, CT, CC, Db, HF, hox, hoz, HC, HN,
                                        shock.x, shock.z, shock.speed, shock.amp, shock.per, AW, AC, h, shock.t + s * h);
            K.k_integrate.dispatchCounted(G1, 0, N, Xb, X0b, Eb, Db, AW, AC, h, s === SUB - 1 ? 1 : 0, STEP);
        }
        // (What fell bonded held as its pieces, and what a blow broke away from them let go.)
        K.k_groups.dispatch(1, CNT, GC, K.k_cluster.localSize, 128, 2);
        K.k_cluster.dispatchCounted(GC, 0, M * 128, Xb, Eb, Rb, CI, Db, LB, CUT, CNT, M, BRK_M);
        // (What a hard blow or a shot struck broken smaller.)
        K.k_split.dispatchCounted(G1, 0, N, Xb, Eb, Rb, CI, Db, CNT, MOVED, AW, AC, M, SPLIT_CAP, BRK_M * SPLIT_K, SPLIT_STEP,
                                  eye[0], eye[1], eye[2], SPLIT_RANGE);
        if (shock.t >= 0) {
            shock.t += STEP;
            K.k_shock_wake.dispatch(M, Xb, FRQ, M, shock.x, shock.z, shock.speed, shock.amp, shock.per, shock.t, shock.wake, shock.frac);
        }
        stats.steps++;
    }
    function tally() {
        TAL.write(talZero);
        K.k_tally.dispatch(N, Xb, Rb, MOVED, SPH, TAL, buildings.masses, CC, NN, N, M);
        if (pending?.ready) {
            pending.read(tal);
            stats.awake = tal[0]; stats.moving = tal[1]; stats.gone = tal[2]; stats.moved = tal[3]; stats.chunks = tal[4];
            stats.bodies = tal[5]; stats.volume = tal[6]; stats.movingVolume = tal[7];
            stats.contacts = tal[8]; stats.near = tal[9]; stats.standing = tal[10]; stats.maxSpeed = tal[11] / 100; stats.fast = tal[12]; stats.spinning = tal[13]; stats.over2 = tal[14]; stats.free = tal[15];
            pending.release(); pending = null;
        }
        if (!pending) pending = TAL.readLater(0, 96);
    }

    return {
        node, stats, X: Xb, R: Rb, CI, LB, NC, M,
        /** An asteroid's strike at `position` ([x, y, z], on the ground): `crater` m across the
         *  hole it leaves (what is in it is gone), `blast` m out to which it throws what stands,
         *  at up to `speed` m/s, and a `shock` ({speed: m/s, amp: m of lift at 1 km, per: s a
         *  swell, wake: m of lift that wakes}) out across the ground. */
        impact({ position: p, crater = 300, blast = 1200, speed = 120, shock: sk = {} }) {
            K.k_impact.dispatch(N, Xb, FRQ, N, M, p[0], p[1], p[2], crater / 2, blast, speed);
            K.k_crater.dispatch([HN, HN], HF, hox, hoz, HC, HN, p[0], p[2], crater / 2, crater * 0.2);
            Object.assign(shock, { x: p[0], z: p[2], speed: 1000, amp: 1.5, per: 1.2 }, sk, { t: 0 });
            live = true;
            // (The crater as the ground's shader takes it: crater.bk's x, z, radius, depth.)
            return { x: p[0], z: p[2], radius: crater / 2, depth: crater * 0.2 };
        },
        /** A shot striking at `position` along `dir` (a unit vector): the masses within `reach`
         *  m of it cut into chunks standing bonded, and once they are (a few steps on), the
         *  chunks within `reach` of where it goes in thrown on along `dir` at up to `speed` m/s
         *  and loosed from what they held up. */
        shot({ position: p, dir, reach = 12, speed = 40 }) {
            K.k_shot_cut.dispatch(M, Xb, Eb, FRQ, M, p[0], p[1], p[2], reach);
            const at = [p[0] + dir[0] * CW * 0.5, p[1] + dir[1] * CW * 0.5, p[2] + dir[2] * CW * 0.5];
            shots.push({ at, dir, reach, speed, step: stats.steps + EVERY + 1 });
            live = true;
        },
        update(dt, at) {
            if (!live) return;
            if (at) { eye[0] = at[0]; eye[1] = at[1]; eye[2] = at[2]; }
            acc = Math.min(acc + dt, STEP * (opts.maxSteps ?? 2));
            while (acc >= STEP - 1e-6) { acc -= STEP; step(); }
            // (A shot's chunks struck once its masses are cut.)
            for (let s = shots.length - 1; s >= 0; s--) {
                const o = shots[s];
                if (stats.steps < o.step) continue;
                K.k_punch.dispatch(NC, Xb, CI, CNT, M, o.at[0], o.at[1], o.at[2], o.dir[0], o.dir[1], o.dir[2], o.reach, o.speed);
                shots.splice(s, 1);
            }
            tally();
            // (The city's still walls cache their shadows: told their masses changed.)
            if (stats.awake > 0 || stats.steps < 4) buildings.rebind?.();
        },
        setNight(n) { node.setShaderUniform('night', n); },
        destroy() { node.destroy?.(); },
    };
}
