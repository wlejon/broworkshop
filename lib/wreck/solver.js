// lib/wreck/solver.js — a city's masses as rigid bodies on the GPU (solver.bk), broken where
// they are struck into convex pieces (fracture.bk, shape.bk), drawn where they are (draw.bk)
// once they have moved, the city's renderer drawing them until then.
//
// createWreck(scene, city, buildings, opts) -> {
//   impact({position, crater, blast, speed, shock})   an asteroid's strike (below)
//   shot({position, dir, reach, speed})               something thrown striking (below)
//   ray(origin, dir, far) -> { ready, t }             what a ray meets first, as the bodies are drawn (below)
//   update(dt) stepped at `hz` (60), on the GPU beside the frames, drawn between steps (below)
//   stats          { awake, moving, gone, moved, pieces, bodies, steps, breaks, queued (asked, not yet made), physT, held } as of a frame or two ago
//   setNight(n), node, pieceNode, destroy()
// }
//
// Every mass is a body, asleep where it stands (no work: the broadphase lists it, nothing
// else). An impact takes what is within its crater away, throws what is within its blast out
// and up (breaking what it throws hard), digs the crater into the ground's heights, and sends a
// shock out across the ground that lifts it in swells, bringing down what it racks past what it
// stands and waking what it lifts over `wake` m. What is struck (a shot, a falling
// piece coming down on what stands, a piece landing hard) breaks where it is struck: fine pieces
// there, larger ones farther off, what is beyond the break left whole.
//
// A break is asked for on the GPU (shape.bk's `ask`, into one of two lists: a frame's asks are
// read back while the next frame's go to the other), cut on the CPU (fracture.bk's k_cut, over
// the pieces' shapes kept here as well as on the GPU; a frame cuts for at most `cutMs`, the
// rest wait), and the pieces uploaded and placed where their body is by then (k_spawn): a
// break lands a frame or two after the blow. A body that has moved is taken down from the
// city's renderer on the GPU (its mass's flag 4) and drawn here; the masses taken are read back
// and marked in the city's own copy as well (buildings.taken), so nothing writing a record
// back from there stands one up again.

import { facadeSource, pieceSource } from "../city/building_render.js";
import { MASS_FLOATS } from "../city/buildings.js";

const MAXN = 128, MAXC = 64, CTS = 10, DS = 20, NT = 8;
// shape.bk's and fracture.bk's sizes: a piece's corners, faces, loop ints, triangles; an ask's
// floats; pieces a break makes at most; shared faces a piece keeps; a break's floats to cut, a
// piece's cut, a shared face's, shared faces a break at most, a break's placed.
const SV = 24, SF = 16, ST = 24, FQS = 16, PMAX = 40, NADJ = 16, EVS = 20, PRS = 16, BDS = 6, BDMAX = 160, EVG = 16;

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
// A piece's mesh: ST triangles, each vertex's position its triangle and its corner (draw.bk
// takes the corner from the piece's own).
function pieceTemplate() {
    const P = new Float32Array(ST * 9), Nn = new Float32Array(ST * 9), I = new Uint32Array(ST * 3);
    for (let t = 0; t < ST; t++) for (let c = 0; c < 3; c++) {
        const k = 3 * t + c;
        P[3 * k] = t; P[3 * k + 1] = c; Nn[3 * k + 1] = 1; I[k] = k;
    }
    return new bro.mesh.Mesh({ positions: P, normals: Nn, indices: I });
}

// (The loops over every body are functions of their own: written inline in createWreck, its
// size kept them from compiling, and the two took 4 s of the page's frame.)

// The masses as bodies (X 16 floats, E and R 8), the pieces' pool after them gone; the masses'
// extent [minx, minz, maxx, maxz].
function massBodies(D, M, N, X, E, R) {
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
    return [minx, minz, maxx, maxz];
}

// Each mass's seat: how far its foot is set into the ground where it stands (a building on a
// slope is set into the hill, 4 m and more), which the ground lets it, or a piece of it, keep
// while it is on its own plot (else, woken, the ground pushes it out sideways of the hill at
// PUSH m/s, and it slides and rocks for good). 4 floats: plot centre x, z, its radius squared,
// the seat.
function seats(D, M, { ox, oz, cell, n, h: H }) {
    const hAt = (x, z) => {
        const u = Math.min(Math.max((x - ox) / cell, 0), n - 1.001), v = Math.min(Math.max((z - oz) / cell, 0), n - 1.001);
        const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv;
        const a = H[iv * n + iu], b = H[iv * n + iu + 1], c = H[(iv + 1) * n + iu], d = H[(iv + 1) * n + iu + 1];
        return (a + (b - a) * fu) * (1 - fv) + (c + (d - c) * fu) * fv;
    };
    const S = new Float32Array(M * 4), G = new Int32Array(M);
    for (let i = 0; i < M; i++) {
        const o = i * MASS_FLOATS, cx = D[o], y0 = D[o + 1], cz = D[o + 2], yaw = D[o + 3];
        const hw = Math.max(0.3, D[o + 4]), hd = Math.max(0.3, D[o + 6]), c = Math.cos(yaw), s = Math.sin(yaw);
        let seat = 0, gap = y0 - hAt(cx, cz);
        for (let k = 0; k < 4; k++) {
            const lx = k & 1 ? hw : -hw, lz = k & 2 ? hd : -hd;
            const h = hAt(cx + lx * c + lz * s, cz - lx * s + lz * c);
            seat = Math.max(seat, h - y0);
            gap = Math.min(gap, y0 - h);
        }
        const r = Math.hypot(hw, hd) + 1;
        S[4 * i] = cx; S[4 * i + 1] = cz; S[4 * i + 2] = r * r; S[4 * i + 3] = seat > 0 ? seat + 0.02 : 0;
        G[i] = gap < FOOT_H ? 1 : 0;
    }
    return { S, G };
}
// (m a building's foot is over the ground's heights somewhere under it, at most, for it to stand
// on the ground, not on another of its building's masses (a crown on its shaft): the heights are
// coarser than its pad.)
const FOOT_H = 3;

export async function createWreck(scene, city, buildings, opts = {}) {
    const fs = require('fs');
    const read = (p) => fs.readFileSync(bro.resolvePath(p), 'utf8');
    const D = city.masses.data, M = city.masses.count;
    // (One substep a step holds a heap: a push out of an overlap moves a body without giving it
    // speed, and what touches is held to a collapse's speeds. At 60 Hz a struck tower's top comes
    // down through what is under it and the towers beside it, where at 120 it stood on with a
    // hole in it; at 30, pieces sank so far into each other the corrections shot them out.)
    const HZ = opts.hz ?? 60, SUB = opts.substeps ?? 1, STEP = 1 / HZ, EVERY = opts.every ?? 3;
    // (The broadphase's cells: 28 m, as a woken tower crosses fewer and the debris of a pile
    // fills each no worse than the pairs it has; 12 and 40 m both cost more a frame.)
    const CELL = opts.cell ?? 28, TBL = 1 << 21, MASK = TBL - 1;

    // --- the bodies: the masses, then the pieces' pool (gone until a break makes them) ---------
    const NC = opts.pieces ?? 1 << 17, N = M + NC;
    const X = new Float32Array(N * 16), E = new Float32Array(N * 8), R = new Float32Array(N * 8);
    const [minx, minz, maxx, maxz] = massBodies(D, M, N, X, E, R);

    // --- the ground's heights, over the city and a margin (made with the city: lib/city/ground.js
    // groundGrid), and where each mass is seated in it -------------------------------------------
    const { ox: hox, oz: hoz, cell: HC, n: HN, h: HFa } = city.groundGrid;
    // (Where each building is sunk into the ground's heights; whether it stands on the ground.)
    const { S: SEATa, G: GRNDa } = seats(D, M, city.groundGrid);

    const buf = (a) => bro.kernel.createBuffer(a);
    const mk = (bytes) => bro.kernel.createBuffer(bytes);
    const Xb = buf(X), X0b = mk(N * 32), Eb = buf(E), Rb = buf(R), HF = buf(HFa), SEAT = buf(SEATa), GRND = buf(GRNDa);
    const Cb = mk(TBL * 4), STb = mk(TBL * 4), FILLb = mk(TBL * 4);
    const CAP = opts.slots ?? 1 << 22;
    const SLb = mk(CAP * 4), TOT = mk(16), OV = mk(16);
    // The pairs k_near lists (an awake body and a neighbour, PC of them), each body's count (NN).
    // (Room for the pairs of all of them: a body may keep MAXN, as a slab over a pile does, while
    // most keep a few.)
    const PAIRS = N * 32, NB = mk(PAIRS * 8), NN = mk(N * 4), PC = mk(16), GP = mk(16);
    const CT = mk(N * MAXC * CTS * 4), CC = mk(N * 4);
    const Db = mk(N * DS * 4), MOVED = mk(N * 4);
    const sph = new Float32Array(M * 4); for (let i = 0; i < M; i++) sph[4 * i + 1] = -1e5;
    const sphp = new Float32Array(NC * 4); for (let i = 0; i < NC; i++) sphp[4 * i + 1] = -1e5;
    const SPH = buf(sph), SPHP = buf(sphp), TAL = mk(96);
    // The masses taken down, in the order they were (a count, then each; a mass at most twice,
    // when its body and a piece of it are first tallied together), read back TKW at a time (a
    // frame's worth: at the strike, before its loop is compiled, 8192 at once took 10 ms).
    const TKCAP = 2 * M, TKW = 2048, TK = mk(4 * (1 + TKCAP)), tkN = new Int32Array(1), tkIds = new Int32Array(TKW);
    let tkSeen = 0, tkRead = null;
    // (Rays' answers, a few in flight at once.)
    const rays = Array.from({ length: 8 }, () => mk(16));
    let rayAt = 0;
    const AW = mk(N * 4), AC = mk(16);
    const G1 = mk(16), GT = mk(16);
    // Where each awake body came still, if it is held there (x, y, z, held).
    const AN = mk(N * 16);    const BB = mk(N * 24), CNT = mk(16);

    // --- the pieces: their shapes (shape.bk), on the GPU and here; their shared faces and what
    // holds up what (fracture.bk) -----------------------------------------------------------------
    // (Here, past the pieces' slots, each break of a frame's cutting has PMAX of its own.)
    // (A frame cuts for up to `cutMs` (a break is a seventh of a millisecond), at most EVC.)
    const EVC = 64, CUT_MS = opts.cutMs ?? 2, NS = NC + EVC * PMAX;
    // (The pieces made as boxes on the GPU, by slot (a blast's foundations and chunks): each its
    // half extents, for cutting it here later.)
    const founds = new Map();
    // (m/s a blast throws a building at, at least, for it to leave its foundation.)
    const FOUND_V = 2;
    // A blast's chunks (fracture.bk's k_shatter, CLF floats each) of the buildings of `hit`
    // (each its body, then the speed the blast throws it at), into the slots from `used`, at
    // most `room`: a building thrown with energy enough to break (shape.bk's reach_of past
    // RBREAK, as k_impact asks) cut on a grid of about twice its reach in chunks (4 to 24), its
    // lines moved off even by up to a third of a cell. (Its foundation already off: E here is
    // what is over it.)
    const CLF = 12, EF = 2.7e6, FR = 0.5, RBREAK = 1.5;
    function shatterList(hit, room) {
        const out = [];
        let n = 0;
        const hash = (a, b) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2f); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
        for (let h = 0; h < hit.length; h += 2) {
            const i = hit[h], v = hit[h + 1];
            const e = [E[8 * i], E[8 * i + 1], E[8 * i + 2]];
            const mass = DENSITY * 8 * e[0] * e[1] * e[2];
            const reach = Math.cbrt(FR * 0.5 * v * v * mass / EF);
            if (reach < RBREAK) continue;
            const want = Math.min(24, Math.max(4, Math.round(2 * reach)));
            const s = Math.cbrt(8 * e[0] * e[1] * e[2] / want);
            const cells = e.map((x) => Math.max(1, Math.min(6, Math.round(2 * x / s))));
            const count = cells[0] * cells[1] * cells[2];
            if (count < 2 || n + count > room) continue;
            const lines = cells.map((k, a) => {
                const at = [-e[a]];
                for (let j = 1; j < k; j++) at.push(-e[a] + 2 * e[a] / k * (j + (hash(i * 3 + a, j) - 0.5) * 0.66));
                at.push(e[a]);
                return at;
            });
            for (let z = 0; z < cells[2]; z++) for (let y = 0; y < cells[1]; y++) for (let x = 0; x < cells[0]; x++) {
                const c = used + n;
                const lo = [lines[0][x], lines[1][y], lines[2][z]], hi = [lines[0][x + 1], lines[1][y + 1], lines[2][z + 1]];
                const inner = (x < cells[0] - 1 ? 1 : 0) | (x > 0 ? 2 : 0) | (y < cells[1] - 1 ? 4 : 0) | (y > 0 ? 8 : 0) |
                              (z < cells[2] - 1 ? 16 : 0) | (z > 0 ? 32 : 0);
                out.push(i, c, ...lo, ...hi, inner, x + y + z === 0 ? 1 : 0, 0, 0);
                founds.set(c, [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2]);
                n++;
            }
        }
        return new Float32Array(out);
    }
    const PVh = new Float32Array(NS * SV * 3), PPh = new Float32Array(NS * SF * 4), PLh = new Int32Array(NS * SF * 3);
    const PFCh = new Int32Array(NS * SF), PNh = new Int32Array(NS * 4), PTh = new Int32Array(NS * ST);
    const PV = mk(NC * SV * 12), PP = mk(NC * SF * 16), PL = mk(NC * SF * 12), PFC = mk(NC * SF * 4);
    const PN = mk(NC * 16), PT = mk(NC * ST * 4);
    const AJN = buf(new Int32Array(NC * NADJ).fill(-1)), AJF = mk(NC * NADJ * 16);
    const GA = mk(NC * 4), PF = mk(NC * 4), PAR = mk(NC * 4), CHF = mk(N * 8);
    const DIST = mk(NC * 4), LD = mk(NC * 12);
    // The standing pieces whose shared faces a frame's breaks touched (k_ev_done, k_adj_fix).
    const FXM = mk(NC * 4), FXL = mk(NC * 4), FXN = mk(16), GF = mk(16);
    // A frame's breaks to cut (EVI), and what the cutting made: its pieces in the pool's slots
    // (here), how many a break (NPC), each one's solid (PRgh, to go up), and the faces they share
    // (BD, NBD).
    const EVI = new Float32Array(EVC * EVS), NPC = new Int32Array(EVC);
    const BD = new Float32Array(EVC * BDMAX * BDS), NBD = new Int32Array(EVC);
    // What is placed on the GPU: the breaks (EV), the pieces (PRg), and each break's body there
    // still (EVV); the new pieces' shared faces with their fellows.
    const EVh = new Float32Array(EVC * EVG), PRgh = new Float32Array(EVC * PMAX * PRS);
    const EV = mk(EVC * EVG * 4), PRg = mk(EVC * PMAX * PRS * 4), EVV = mk(EVC * 4);
    const AJNh = new Int32Array(EVC * PMAX * NADJ), AJFh = new Float32Array(EVC * PMAX * NADJ * 4);
    // The breaks asked for (FRQ: one a body), in two lists of ASKS records.
    const ASKS = opts.asks ?? 4096;
    const FRQ = mk(N * 4), FQ = [mk(ASKS * FQS * 4), mk(ASKS * FQS * 4)], FQN = [mk(16), mk(16)];
    let cur = 0, taking = null, used = 0;
    // The asks read back and not yet cut: a ring of QCAP (13 floats each, an ask's), from qhead
    // to qtail (counted on, taken modulo QCAP). Past QCAP waiting, an ask is dropped (its body
    // asked again when struck again).
    const QCAP = 1 << 16, QF = 13, ring = new Float32Array(QCAP * QF);
    let qhead = 0, qtail = 0;
    // (A falling body breaks where it lands on a blow that stops CRUSH m/s of it: its contacts
    // move it CRUSH a second's worth in a step. A speed, so a step of any length breaks alike:
    // as a step's share of its weight it broke four times as much at 30 Hz as at 120.)
    const CRUSH = opts.crush ?? 13, BRK_M = CRUSH * STEP;
    const zero4 = new Int32Array(4), zero1 = new Int32Array(1);

    const shapeSrc = read('/lib/wreck/shape.bk');
    const mod = await bro.kernel.compileAsync(read('/lib/wreck/solver.bk'),
                                              { file: 'lib/wreck/solver.bk', modules: { crater: craterSource(), shape: shapeSrc } });
    const fmod = await bro.kernel.compileAsync(read('/lib/wreck/fracture.bk'), { file: 'lib/wreck/fracture.bk', modules: { shape: shapeSrc } });
    // (k_cut is built for the CPU on a thread of its own, the wreck going on meanwhile: the breaks
    // asked wait in the ring till it is. A cold build is seconds; awaited, the page had no wreck
    // through it, and a window closed in it waited on the build.)
    let cuts = false;
    fmod.cpuReady().then(() => { cuts = true; });
    const K = {};
    for (const k of ['k_clear', 'k_count', 'k_ranges', 'k_fill', 'k_near_reset', 'k_near', 'k_narrow', 'k_contact', 'k_integrate', 'k_predict',
                     'k_support', 'k_impact', 'k_shock_wake', 'k_crater', 'k_tally', 'k_list', 'k_groups', 'k_snap']) K[k] = mod.kernel(k);
    for (const k of ['k_cut', 'k_ev_check', 'k_spawn', 'k_ev_done', 'k_adj_fix', 'k_dist_reset', 'k_dist_pass', 'k_load_pass',
                     'k_bonds', 'k_dist_judge', 'k_shot', 'k_blow', 'k_ray', 'k_found', 'k_shatter']) K[k] = fmod.kernel(k);
    const LS = K.k_contact.localSize;

    // --- drawn ---------------------------------------------------------------------------------
    async function drawn(name, mesh, count, mode, spheres) {
        const n = scene.createInstancedMesh({
            name, mesh, capacity: count, instances: new Float32Array(0),
            color: [1, 1, 1], castsShadow: true, receivesShadow: true,
        });
        await n.setShaderAsync({ module: read('/lib/wreck/draw.bk'), file: 'lib/wreck/draw.bk',
                                 modules: { facade: facadeSource(), piece: pieceSource() },
                                 uniforms: { night: 0, room_day: 60, room_night: 5, debug: 0, first: M, mode, alpha: 1 } });
        n.setShaderBuffer('masses', buildings.masses);
        n.setShaderBuffer('rest', Rb);
        n.setShaderBuffer('open_state', bro.kernel.createBuffer(16));
        n.setShaderBuffer('pv', PV);
        n.setShaderBuffer('pp', PP);
        n.setShaderBuffer('pfc', PFC);
        n.setShaderBuffer('pn', PN);
        n.setShaderBuffer('pt', PT);
        n.setInstanceCullSpheres(spheres);
        n.setInstanceCount(count);
        n.setCullBounds([minx, -1000, minz], [maxx, 2000, maxz]);
        return n;
    }
    const node = await drawn('wreck', unitBox(), M, 0, SPH);
    const pieceNode = await drawn('wreck-pieces', pieceTemplate(), NC, 1, SPHP);

    // --- stepping ------------------------------------------------------------------------------
    // What holds (k_bonds): under a piece, `sv` times the load it was built for; beside one that
    // hangs, `sh` (its own column's weight 10 m tall over the face); racked past `rack` g. The
    // shock's swing that brings a tower down (`frac` g: solver.bk's k_shock_wake), and the lift
    // that wakes what stands (`wake` m: past what it stands or not, a building near enough rides
    // the swell; farther off, one that stands is still, as 5 cm woke the whole city, 200k bodies).
    const shock = { x: 0, z: 0, speed: 1, amp: 0, per: 1, t: -1, wake: 1.0, frac: 1.0, sv: 2.5, sh: 3, rack: 1.0 };
    const stats = { awake: 0, moving: 0, gone: 0, moved: 0, pieces: 0, bodies: M, steps: 0, breaks: 0, queued: 0, foundations: 0, cutMs: 0, held: 0, physT: 0 };
    let live = false, pending = null, phase = 0;
    const tal = new Int32Array(24), talZero = new Int32Array(24);
    const PASSES = opts.passes ?? 12, ROUNDS = opts.rounds ?? 6;

    // The broadphase, over two steps when the contacts are found every three or more: the
    // bodies' bounds (grown by as far as they go until the contacts after next) into the
    // grid's cells, then each awake body's neighbours from them.
    const span = 2 * (EVERY + 1) * STEP;
    function cells() {
        K.k_clear.dispatch(TBL, Cb, TBL);
        K.k_clear.dispatch(TBL, FILLb, TBL);
        TOT.write(zero4);
        K.k_count.dispatch(N * NT, Xb, Eb, BB, Cb, N, CELL, MASK, 0.1, span);
        K.k_ranges.dispatch(TBL, Cb, STb, TOT, TBL);
        K.k_fill.dispatch(N * NT, Xb, BB, STb, FILLb, SLb, N, CELL, MASK, CAP);
    }
    // What sleeps with nothing under it woken, the grid just made (k_support).
    function under() {
        K.k_support.dispatch(N, Xb, Eb, Rb, BB, Cb, STb, SLb, PF, GA, MOVED, GRND, HF, hox, hoz, HC, HN, N, M, CELL, MASK, CAP);
    }
    function near() {
        K.k_near_reset.dispatchCounted(G1, 0, N, NN, AW, AC);
        K.k_groups.dispatch(1, AC, GT, LS, NT, 0);
        PC.write(zero4);
        K.k_near.dispatchCounted(GT, 0, N * NT, Xb, Eb, BB, Cb, STb, SLb, NB, NN, PC, OV, AW, AC, CELL, MASK, CAP, PAIRS, 0.1, span);
    }
    // The asks of the frames so far handed to the CPU: the list asked into read back, the other
    // asked into meanwhile.
    function take() {
        if (taking) return;
        taking = { n: FQN[cur].readLater(0, 16), q: FQ[cur].readLater(0, ASKS * FQS * 4) };
        cur = 1 - cur;
        FQN[cur].write(zero4);
    }
    const cnt4 = new Int32Array(4), asks = new Float32Array(ASKS * FQS);
    // The breaks read back cut (at most EVC a frame) and placed.
    function place() {
        if (taking?.n.ready && taking.q.ready) {
            taking.n.read(cnt4);
            taking.q.read(asks);
            const n = Math.min(cnt4[0], ASKS);
            for (let k = 0; k < n; k++) {
                if (qtail - qhead >= QCAP) { FRQ.write(zero1, 4 * Math.round(asks[FQS * k])); continue; }
                const r = (qtail++ % QCAP) * QF;
                for (let j = 0; j < QF; j++) ring[r + j] = asks[FQS * k + j];
            }
            taking.n.release(); taking.q.release();
            taking = null;
        }
        if (qhead === qtail || !cuts) return;
        // Each break cut straight into the next free slots (k_cut puts them there, here, and
        // their solids in PRgh's next rows), its shared faces with its fellows listed after it;
        // then all of it up, one write an array.
        const t0 = perf.now(), base = used;
        let ne = 0;
        cutNp = 0;
        while (ne < EVC && qhead < qtail && (ne === 0 || perf.now() - t0 < CUT_MS)) cutOne(ne++);
        const np = cutNp;
        if (np > 0) {
            const up = (b, h, per) => b.write(h.subarray(base * per, used * per), base * per * 4);
            up(PV, PVh, SV * 3); up(PP, PPh, SF * 4); up(PL, PLh, SF * 3); up(PFC, PFCh, SF); up(PN, PNh, 4); up(PT, PTh, ST);
            AJN.write(AJNh.subarray(0, np * NADJ), base * NADJ * 4);
            AJF.write(AJFh.subarray(0, np * NADJ * 4), base * NADJ * 16);
            PRg.write(PRgh.subarray(0, np * PRS));
        }
        EV.write(EVh.subarray(0, ne * EVG));
        cnt4[0] = used; cnt4[1] = cnt4[2] = cnt4[3] = 0;
        CNT.write(cnt4);
        K.k_ev_check.dispatch(ne, EV, Xb, PF, FRQ, EVV, ne, M);
        if (np > 0) {
            K.k_spawn.dispatch(np, PRg, EV, EVV, Xb, Eb, Rb, GA, PF, PAR, CHF, MOVED, FRQ, AJN, AJF, buildings.masses, np, base, M, DENSITY);
            // (The pieces into every snapshot as they are made: the frames drawing older ones
            // took the body they broke from away this frame and drew nothing in its place
            // till a step had snapped them, the building blinking out and back.)
            for (const s of SNAP) K.k_snap.dispatch(np, Xb, s, M + base, M + used);
        }
        FXN.write(zero4);
        K.k_ev_done.dispatch(ne, EV, EVV, Xb, CHF, FRQ, AJN, FXM, FXL, FXN, ne, M);
        K.k_groups.dispatch(1, FXN, GF, LS, 1, 0);
        K.k_adj_fix.dispatchCounted(GF, 0, NC, Xb, Rb, AJN, AJF, PF, PAR, CHF, FXM, FXL, FXN, M);
        stats.breaks += ne;
        stats.queued = qtail - qhead;
        stats.cutMs = perf.now() - t0;
    }
    // The next break asked for, as the frame's e-th: cut into the next free slots, its record
    // (EVh) and its pieces' shared faces with each other (cutNp of them so far this frame).
    // (A function of its own: written as the body of place's loop, that loop cost 50 ms a frame
    // through the strike's first half second, whatever the 2 ms budget said.)
    let cutNp = 0;
    function cutOne(e) {
        const r = (qhead++ % QCAP) * QF, b = Math.round(ring[r]), o = EVS * e, g = EVG * e, np = cutNp;
        for (let j = 0; j < QF; j++) EVI[o + j] = ring[r + j];
        // (A mass, or a foundation the GPU made, is cut from its box; any other piece from its
        // shape here.)
        const box = b < M ? [E[8 * b], E[8 * b + 1], E[8 * b + 2]] : founds.get(b - M);
        EVI[o + 13] = box ? -1 : b - M;
        if (box) { EVI[o + 14] = box[0]; EVI[o + 15] = box[1]; EVI[o + 16] = box[2]; }
        K.k_cut.run(1, EVI, PVh, PPh, PLh, PFCh, PNh, PTh, NPC, PRgh, BD, NBD, e + 1, NC, e, used, NC - used, np);
        const cnt = NPC[e];
        AJNh.fill(-1, np * NADJ, (np + cnt) * NADJ);
        EVh[g] = EVI[o]; EVh[g + 1] = used; EVh[g + 2] = cnt; EVh[g + 3] = EVI[o + 11]; EVh[g + 4] = EVI[o + 12];
        EVh[g + 5] = EVI[o + 4]; EVh[g + 6] = EVI[o + 5]; EVh[g + 7] = EVI[o + 6];
        EVh[g + 8] = EVI[o + 1]; EVh[g + 9] = EVI[o + 2]; EVh[g + 10] = EVI[o + 3]; EVh[g + 11] = EVI[o + 10];
        const nb = cnt ? NBD[e] : 0;
        for (let k = 0; k < nb; k++) {
            const bo = BDS * (BDMAX * e + k), qa = BD[bo], qb = BD[bo + 1];
            const ar = BD[bo + 2], nx = BD[bo + 3], ny = BD[bo + 4], nz = BD[bo + 5];
            share(np + qa, M + used + qb, ar, nx, ny, nz);
            share(np + qb, M + used + qa, ar, -nx, -ny, -nz);
        }
        used += cnt;
        cutNp = np + cnt;
    }
    // A shared face onto new piece k's list (here, before it goes up).
    function share(k, nb, ar, nx, ny, nz) {
        for (let j = 0; j < NADJ; j++) {
            const o = NADJ * k + j;
            if (AJNh[o] >= 0) continue;
            AJNh[o] = nb; AJFh[4 * o] = ar; AJFh[4 * o + 1] = nx; AJFh[4 * o + 2] = ny; AJFh[4 * o + 3] = nz;
            return;
        }
    }
    // The standing pieces' faces strained by what they carry and the shock, and what nothing
    // holds up let fall: the steps to the ground found over ROUNDS frames of PASSES passes,
    // then judged.
    function support() {
        if (used === 0) return;
        K.k_bonds.dispatch(used, Xb, Eb, Rb, PF, GA, AJN, AJF, CNT, LD, M, DENSITY, shock.sv, shock.sh, shock.rack,
                           shock.x, shock.z, shock.speed, shock.amp, shock.per, shock.t);
        if (phase === 0) K.k_dist_reset.dispatch(used, Xb, PF, GA, CNT, DIST, M);
        for (let k = 0; k < PASSES; k++) {
            K.k_dist_pass.dispatch(used, Xb, PF, AJN, CNT, DIST, M);
            K.k_load_pass.dispatch(used, Xb, PF, GA, AJN, AJF, CNT, LD, M);
        }
        if (++phase === ROUNDS) { K.k_dist_judge.dispatch(used, Xb, PF, CNT, DIST, M); phase = 0; }
    }
    function step() {
        // (The load path's passes kept off the step that finds contacts, the heaviest.)
        const ph = stats.steps % EVERY;
        if (ph !== 0 || EVERY === 1) support();
        AC.write(zero4);
        K.k_list.dispatch(N, Xb, AW, AC, N);
        K.k_groups.dispatch(1, AC, G1, LS, 1, 0);
        // (Contacts found for EVERY steps at once, each kept as near as the pair can close in
        // them; the neighbours they are found among listed the step before, so the two never
        // fall in one frame.)
        if (EVERY >= 3) {
            if (ph === EVERY - 2) { cells(); under(); }
            if (ph === EVERY - 1) near();
        } else if (ph === EVERY - 1) { cells(); under(); near(); }
        if (ph === 0) {
            K.k_clear.dispatch(N, CC, N);
            K.k_groups.dispatch(1, PC, GP, LS, 1, 0);
            K.k_narrow.dispatchCounted(GP, 0, PAIRS, Xb, Eb, NB, PC, CT, CC, OV, PV, PP, PL, PFC, PN, PF, PAR,
                                       FRQ, FQ[cur], FQN[cur], ASKS, M, EVERY * STEP, PAIRS);
        }
        const h = STEP / SUB;
        K.k_predict.dispatchCounted(G1, 0, N, Xb, X0b, AW, AC, h);
        for (let s = 0; s < SUB; s++) {
            K.k_contact.dispatchCounted(G1, 0, N, Xb, X0b, Eb, CT, CC, Db, HF, hox, hoz, HC, HN,
                                        shock.x, shock.z, shock.speed, shock.amp, shock.per, AW, AC, h, shock.t + s * h, PV, PN, SEAT, M);
            K.k_integrate.dispatchCounted(G1, 0, N, Xb, X0b, Eb, Db, AW, AC, AN, h, s === SUB - 1 ? 1 : 0, STEP);
        }
        // (What landed hard broken where it struck.)
        K.k_blow.dispatchCounted(G1, 0, N, Xb, Eb, Db, AW, AC, FRQ, FQ[cur], FQN[cur], ASKS, DS, BRK_M, STEP, NC - used);
        if (shock.t >= 0) {
            shock.t += STEP;
            K.k_shock_wake.dispatch(M, Xb, Eb, FRQ, FQ[cur], FQN[cur], ASKS, M, shock.x, shock.z, shock.speed, shock.amp, shock.per,
                                    shock.t, shock.wake, shock.frac);
        }
        stats.steps++;
    }
    function tally() {
        TAL.write(talZero);
        K.k_tally.dispatch(N, Xb, Rb, MOVED, SPH, SPHP, TAL, buildings.masses, CC, NN, TK, TKCAP, N, M);
        // The masses taken down since the last read (TK: a count, then each), marked in the
        // CPU's copy of the masses too: the city writes a record back from there (an opened
        // building), which would put a taken one back up.
        if (tkRead?.n.ready && tkRead.ids.ready) {
            tkRead.n.read(tkN);
            const got = Math.min(tkN[0], TKCAP) - tkSeen;
            if (got > 0) {
                tkRead.ids.read(tkIds);
                buildings.taken(tkIds.subarray(0, Math.min(got, TKW)));
                tkSeen += Math.min(got, TKW);
            }
            tkRead.n.release(); tkRead.ids.release(); tkRead = null;
        }
        if (!tkRead && tkSeen < TKCAP) tkRead = { n: TK.readLater(0, 4), ids: TK.readLater(4 * (1 + tkSeen), 4 * Math.min(TKW, TKCAP - tkSeen)) };
        if (pending?.ready) {
            pending.read(tal);
            stats.awake = tal[0]; stats.moving = tal[1]; stats.gone = tal[2]; stats.moved = tal[3]; stats.pieces = tal[4];
            stats.bodies = tal[5]; stats.volume = tal[6]; stats.movingVolume = tal[7];
            stats.contacts = tal[8]; stats.near = tal[9]; stats.standing = tal[10]; stats.maxSpeed = tal[11] / 100; stats.fast = tal[12]; stats.spinning = tal[13]; stats.over2 = tal[14]; stats.free = tal[15];
            pending.release(); pending = null;
        }
        if (!pending) pending = TAL.readLater(0, 96);
    }

    // Every kernel run once now with nothing to do (nothing is awake, and the counts are 0), so
    // its pipeline is made at load: else they are all made in the frame of the first strike,
    // 50-100 ms when the pipeline cache misses.
    function warm() {
        for (let k = 0; k < EVERY; k++) step();
        stats.steps = 0;
        K.k_impact.dispatch(1, Xb, Eb, FRQ, FQ[0], FQN[0], ASKS, 0, M, 0, 0, 0, 1, 2, 0, 0, 0, 0);
        K.k_shatter.dispatch(1, TAL, Xb, Eb, Rb, GA, PF, PAR, CHF, MOVED, FRQ, PV, PP, PL, PFC, PN, PT, 0, M, DENSITY, 0);
        K.k_found.dispatch(1, TAL, Xb, Eb, Rb, GA, PF, PAR, CHF, MOVED, FRQ, PV, PP, PL, PFC, PN, PT, 0, M, DENSITY);
        K.k_crater.dispatch([1, 1], HF, hox, hoz, HC, 0, 0, 0, 1, 1);
        K.k_shot.dispatch(1, Xb, Eb, PP, PN, FRQ, FQ[0], FQN[0], 0, M, ASKS, 0, 0, 0, 1, 0, 0, 1, 0);
        K.k_shock_wake.dispatch(1, Xb, Eb, FRQ, FQ[0], FQN[0], ASKS, 0, 0, 0, 1, 0, 1, 0, 1, 1);
        K.k_tally.dispatch(1, Xb, Rb, MOVED, SPH, SPHP, TAL, buildings.masses, CC, NN, TK, TKCAP, 0, M);
        K.k_bonds.dispatch(1, Xb, Eb, Rb, PF, GA, AJN, AJF, CNT, LD, M, DENSITY, 1, 1, 1, 0, 0, 1, 0, 1, -1);
        K.k_dist_reset.dispatch(1, Xb, PF, GA, CNT, DIST, M);
        K.k_dist_pass.dispatch(1, Xb, PF, AJN, CNT, DIST, M);
        K.k_load_pass.dispatch(1, Xb, PF, GA, AJN, AJF, CNT, LD, M);
        K.k_dist_judge.dispatch(1, Xb, PF, CNT, DIST, M);
        K.k_ev_check.dispatch(1, EV, Xb, PF, FRQ, EVV, 0, M);
        K.k_spawn.dispatch(1, PRg, EV, EVV, Xb, Eb, Rb, GA, PF, PAR, CHF, MOVED, FRQ, AJN, AJF, buildings.masses, 0, 0, M, DENSITY);
        K.k_ev_done.dispatch(1, EV, EVV, Xb, CHF, FRQ, AJN, FXM, FXL, FXN, 0, M);
        K.k_adj_fix.dispatch(1, Xb, Rb, AJN, AJF, PF, PAR, CHF, FXM, FXL, FXN, M);
    }
    warm();

    // --- the steps beside the frames -------------------------------------------------------------
    // The steps run as a background job (bro.kernel.background: on the GPU's async compute queue,
    // beside the frames, which wait for it nowhere), each job ending with every body's pose in a
    // snapshot (SNAP, four: two drawn, one ready, one being written). The frames draw between the
    // two newest they have reached, a step behind the clock; what a frame asks of the wreck (the
    // breaks placed, a shot, an impact, a ray, the tally) runs between jobs, in the frame's own
    // stream. A GPU behind holds the drawing at the newest poses: the fall slows, the frames do
    // not.
    const SNAP = [mk(N * 32), mk(N * 32), mk(N * 32), mk(N * 32)];
    for (const s of SNAP) K.k_snap.dispatch(N, Xb, s, 0, N);
    // (`real`: the time the steps are to reach, never held back as the drawing is: held, a job
    // was asked a step or two at once, a job every other frame, and the fall ran at half speed.
    // A GPU behind by more than LAG gives up the rest: the fall slows.)
    const LAG = 0.25;
    let job = null, jobSnap = -1, clock = 0, physT = 0, real = 0;
    let sa = 0, sb = 1, ta = 0, tb = 0;
    const readyQ = [], asked = [];
    const between = (fn) => { if (job) asked.push(fn); else fn(); };
    const show = () => {
        for (const n of [node, pieceNode]) { n.setShaderBuffer('prev', SNAP[sa]); n.setShaderBuffer('bodies', SNAP[sb]); }
    };
    show();
    function advance(dt) {
        clock += dt;
        real = Math.min(real + dt, physT + LAG);
        if (job && job.done) { readyQ.push({ s: jobSnap, t: physT }); job = null; }
        if (!job) {
            for (const fn of asked.splice(0)) fn();
            place();
            take();
            tally();
        }
        // The frame's poses: a step behind the clock, between the two snapshots either side.
        let tr = clock - STEP, moved = false;
        while (readyQ.length && tr >= tb) { sa = sb; ta = tb; ({ s: sb, t: tb } = readyQ.shift()); moved = true; }
        if (tr > tb && !readyQ.length && job) { stats.held += tr - tb; clock = tb + STEP; tr = tb; }
        stats.physT = physT;
        if (moved) show();
        const a = tb > ta ? Math.min(1, Math.max(0, (tr - ta) / (tb - ta))) : 1;
        node.setShaderUniform('alpha', a); pieceNode.setShaderUniform('alpha', a);
        // The next steps, up to a step past the clock, into a snapshot nothing draws or waits in.
        if (!job && physT < real + STEP) {
            const used4 = new Set([sa, sb, ...readyQ.map((r) => r.s)]);
            const free = [0, 1, 2, 3].find((i) => !used4.has(i));
            if (free !== undefined) {
                // (At most maxSteps a job: a GPU far behind is caught up on no faster.)
                const k = Math.min(opts.maxSteps ?? 4, Math.max(1, Math.ceil((real + STEP - physT) / STEP - 1e-6)));
                job = bro.kernel.background(() => {
                    for (let i = 0; i < k; i++) step();
                    K.k_snap.dispatch(N, Xb, SNAP[free], 0, N);
                });
                jobSnap = free;
                physT += k * STEP;
            }
        }
    }

    return {
        node, pieceNode, stats, X: Xb, R: Rb, E: Eb, PF, NC, M,
        shock,   // (what holds and what the ground's shaking breaks: for tuning)
        OV,   // (neighbours, contacts, pairs dropped for want of room, ever: for measuring)
        CC, CT, D: Db, NN, PV, PP, PN,   // (each body's contacts, last correction and shape: for measuring)
        /** An asteroid's strike at `position` ([x, y, z], on the ground): `crater` m across the
         *  hole it leaves (what is in it is gone), `blast` m out to which it throws what stands,
         *  at up to `speed` m/s, and a `shock` ({speed: m/s, amp: m of lift at 1 km, per: s a
         *  swell, wake: m of lift that wakes}) out across the ground. */
        impact({ position: p, crater = 300, blast = 1200, speed = 120, shock: sk = {} }) {
            // Each building on the ground that has never moved, out in the blast where it throws at FOUND_V or
            // more: its foundation left standing in a slot of the pool (fracture.bk's k_found),
            // what was over it thrown (k_impact). Its shape here, for its cutting, is a box.
            const r0 = crater / 2, list = [], hit = [];
            for (let i = 0; i < M && used + list.length / 2 < NC; i++) {
                if ((Math.round(D[i * MASS_FLOATS + 14]) & 4) !== 0) continue;
                const o = 16 * i, r = Math.hypot(X[o] - p[0], X[o + 2] - p[2]);
                if (r < r0 || r > blast) continue;
                const f = (blast - r) / (blast - r0);
                if (speed * f * f < FOUND_V) continue;
                hit.push(i, speed * f * f);
                if (!GRNDa[i]) continue;
                const c = used + list.length / 2, ey = E[8 * i + 1], fy = 0.5 * Math.min(4, 0.6 * ey);
                list.push(i, c);
                founds.set(c, [E[8 * i], fy, E[8 * i + 2]]);
                E[8 * i + 1] = ey - fy;
            }
            const nf = list.length / 2;
            used += nf;
            stats.foundations += nf;
            // Each building it throws with a break's worth or more (as k_impact would ask its
            // break) cut here into chunks, more the harder it is thrown, made at once on the GPU
            // (fracture.bk's k_shatter); each chunk's box kept for its own breaks later.
            const f1 = used, cl = shatterList(hit, Math.floor((NC - used) * 0.6));
            const nc = cl.length / CLF;
            used += nc;
            stats.shattered = (stats.shattered ?? 0) + nc;
            between(() => {
                // (The foundations cut off and the chunks made before the blast throws, which
                // passes over the foundations' slots and does not ask the chunks' breaks.)
                if (nf > 0) {
                    const LIST = bro.kernel.createBuffer(new Int32Array(list));
                    K.k_found.dispatch(nf, LIST, Xb, Eb, Rb, GA, PF, PAR, CHF, MOVED, FRQ, PV, PP, PL, PFC, PN, PT, nf, M, DENSITY);
                }
                if (nc > 0) {
                    const CL = bro.kernel.createBuffer(cl);
                    K.k_shatter.dispatch(nc, CL, Xb, Eb, Rb, GA, PF, PAR, CHF, MOVED, FRQ, PV, PP, PL, PFC, PN, PT, nc, M, DENSITY, 2);
                }
                K.k_impact.dispatch(N, Xb, Eb, FRQ, FQ[cur], FQN[cur], ASKS, N, M, p[0], p[1], p[2], crater / 2, blast, speed,
                                    f1 - nf, f1, used);
                if (nf + nc > 0) {
                    cnt4[0] = used; cnt4[1] = cnt4[2] = cnt4[3] = 0;
                    CNT.write(cnt4);
                    // (Drawn as they now are: the foundations, the buildings over them, the chunks.)
                    for (const s of SNAP) K.k_snap.dispatch(M + used, Xb, s, 0, M + used);
                }
                K.k_crater.dispatch([HN, HN], HF, hox, hoz, HC, HN, p[0], p[2], crater / 2, crater * 0.2);
                Object.assign(shock, { x: p[0], z: p[2], speed: 1000, amp: 1.5, per: 1.2 }, sk, { t: 0 });
            });
            live = true;
            // (The crater as the ground's shader takes it: crater.bk's x, z, radius, depth; and
            // `wrecked`, out to where k_impact throws what stands at 15 m/s: nothing on the
            // ground within it, a car or a road, is left as it was.)
            const wrecked = blast - Math.sqrt(Math.min(1, 15 / speed)) * (blast - r0);
            return { x: p[0], z: p[2], radius: r0, depth: crater * 0.2, wrecked };
        },
        /** A shot striking at `position` along `dir` (a unit vector): what stands within
         *  `reach` m of it broken there, what is next to where it goes in thrown on along `dir`
         *  at up to `speed` m/s, and what that held up let fall. */
        shot({ position: p, dir, reach = 12, speed = 40 }) {
            between(() => K.k_shot.dispatch(N, Xb, Eb, PP, PN, FRQ, FQ[cur], FQN[cur], N, M, ASKS,
                                            p[0], p[1], p[2], dir[0], dir[1], dir[2], reach, speed));
            live = true;
        },
        /** The nearest body a ray from `o` along unit `d` meets within `far` m, as the bodies are
         *  drawn (standing, fallen, pieces; each by its box): read back a frame or two on,
         *  `{ ready, t }` with `t` its distance (`far` if it meets none) once `ready`. */
        ray(o, d, far) {
            const out = new Int32Array(1);
            // (Against the newest pose the frames draw, which no step writes: run now, not after
            // the step running beside the frames, which kept a shot flying frames past the wall.)
            const b = rays[rayAt++ % rays.length];
            b.write(new Int32Array([Math.round(far * 100)]));
            K.k_ray.dispatch(N, SNAP[sb], Eb, PP, PN, b, N, M, o[0], o[1], o[2], d[0], d[1], d[2]);
            const rb = b.readLater(0, 4);
            let t = null;
            return {
                get ready() {
                    if (t === null && rb?.ready) { rb.read(out); rb.release(); t = out[0] / 100; }
                    return t !== null;
                },
                get t() { return t; },
            };
        },
        update(dt) {
            if (!live) {
                // (What was asked before anything moved runs now.)
                for (const fn of asked.splice(0)) fn();
                return;
            }
            advance(dt);
            // (The city's still walls cache their shadows: told their masses changed.)
            if (stats.awake > 0 || stats.steps < 4) buildings.rebind?.();
        },
        setNight(n) { node.setShaderUniform('night', n); pieceNode.setShaderUniform('night', n); },
        destroy() { node.destroy?.(); pieceNode.destroy?.(); },
    };
}
