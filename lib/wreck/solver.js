// lib/wreck/solver.js — a city's masses as rigid bodies on the GPU (solver.bk), broken where
// they are struck into convex pieces (fracture.bk, shape.bk), drawn where they are (draw.bk)
// once they have moved, the city's renderer drawing them until then.
//
// createWreck(scene, city, buildings, opts) -> {
//   impact({position, crater, blast, speed, shock})   an asteroid's strike (below)
//   shot({position, dir, reach, speed})               something thrown striking (below)
//   ball({position, velocity, mass, radius}) -> id   a ball, a body of its own from then (ballPose(id))
//   ray(origin, dir, far) -> { ready, t }             what a ray meets first, as the bodies are drawn (below)
//   update(dt) stepped at `hz` (60), on the GPU beside the frames, drawn between steps (below)
//   stats          { awake, moving, gone, moved, pieces, bodies, steps, physT, held, jobs } as of a frame or two ago
//   setNight(n), node, pieceNodes, destroy()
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
// A break is asked for on the GPU (shape.bk's `ask`, into a list), and every break of the list
// is cut at once, a GPU thread each, beside a job of steps (fracture.bk's k_cut, `breaks` a
// job at most), its pieces taking the pool's next slots; the next job places them where their
// body is then (k_spawn) before its steps: a break lands a job or two after the blow, nothing
// of it on the CPU. A body that has moved is taken down from the
// city's renderer on the GPU (its mass's flag 4) and drawn here; the masses taken are read back
// and marked in the city's own copy as well (buildings.taken), so nothing writing a record
// back from there stands one up again.

import { facadeSource, pieceSource, glassUniforms } from "../city/building_render.js";
import { MASS_FLOATS } from "../city/buildings.js";

const MAXN = 128, MAXC = 32, CTS = 10, DS = 21, NT = 8;
// shape.bk's and fracture.bk's sizes: a piece's corners, faces, loop ints, triangles; an ask's
// floats; pieces a break makes at most; shared faces a piece keeps; a piece's cut, a break's
// placed.
const SV = 24, SF = 16, ST = 24, FQS = 16, PMAX = 40, NADJ = 16, PRS = 16, EVG = 16;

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
// A grain's mesh: a chip, four faces about the unit box's middle (a third of a box's triangles
// and half its corners: the grit is drawn by the hundred thousand, into every shadow too).
function unitChip() {
    const C = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map((v) => v.map((x) => 0.6 * x));
    const P = [], Nn = [], I = [];
    for (const [a, b, c, o] of [[0, 1, 2, 3], [0, 3, 1, 2], [0, 2, 3, 1], [1, 3, 2, 0]]) {
        const u = C[b].map((x, i) => x - C[a][i]), v = C[c].map((x, i) => x - C[a][i]);
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const l = Math.hypot(...n); n = n.map((x) => x / l);
        // (Facing away from the corner it is not.)
        const tri = n[0] * (C[o][0] - C[a][0]) + n[1] * (C[o][1] - C[a][1]) + n[2] * (C[o][2] - C[a][2]) > 0 ? [a, c, b] : [a, b, c];
        if (tri[1] === c) n = n.map((x) => -x);
        const base = P.length / 3;
        for (const k of tri) { P.push(...C[k]); Nn.push(...n); }
        I.push(base, base + 1, base + 2);
    }
    return new bro.mesh.Mesh({ positions: new Float32Array(P), normals: new Float32Array(Nn), indices: new Uint32Array(I) });
}
// A unit quad in x, y (-0.5..0.5), facing +z: a puff of dust (dust_draw.bk turns it to the eye).
function unitQuad() {
    const P = new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]);
    const Nn = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
    return new bro.mesh.Mesh({ positions: P, normals: Nn, indices: new Uint32Array([0, 1, 2, 0, 2, 3]) });
}
// A piece's mesh: `st` triangles, each vertex's position its triangle and its corner (draw.bk
// takes the corner from the piece's own). Three, for the pieces drawing up to each of
// PIECE_TRIS (tally.bk's k_sph_split deals them).
const PIECE_TRIS = [12, 16, ST];
function pieceTemplate(st) {
    const P = new Float32Array(st * 9), Nn = new Float32Array(st * 9), I = new Uint32Array(st * 3);
    for (let t = 0; t < st; t++) for (let c = 0; c < 3; c++) {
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
    // (Two substeps a step, the narrow phase once: a push out of an overlap moves a body without
    // giving it speed, and what touches is held to a collapse's speeds. At one, a pile carried
    // what was on it down one layer a step and its weight pressed the layers under into each
    // other (20 s into a meteor 10 500 bodies lay over 0.3 m into what they touched, to 4 800 at
    // two); at three, a little less sank in but more stayed awake and the GPU paid for it. At
    // 60 Hz a struck tower's top comes down through what is under it and the towers beside it,
    // where at 120 it stood on with a hole in it; at 30, pieces sank so far into each other the
    // corrections shot them out. The contacts are found every second step: each search looks
    // only that far ahead, so it lists fewer pairs, and with the searches half again as often
    // a meteor's narrow phase cost 2.4 ms a frame where every third step cost 2.7 and every
    // fourth 3.05, and 30 s after it 220 bodies lay over 1 m into what they touched, not
    // 240-400.)
    const HZ = opts.hz ?? 60, SUB = opts.substeps ?? 2, STEP = 1 / HZ, EVERY = opts.every ?? 2;
    // (The broadphase's cells: 28 m, as a woken tower crosses fewer and the debris of a pile
    // fills each no worse than the pairs it has; 12 and 40 m both cost more a frame.)
    const CELL = opts.cell ?? 28, TBL = 1 << 21, MASK = TBL - 1;

    // --- the bodies: the masses, then the pieces' pool (gone until a break makes them) ---------
    const NC = opts.pieces ?? 1 << 18, N = M + NC;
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
    // (Past a body's MAXC, its contacts in a pool of CPOOL after every body's, linked from CC:
    // solver.bk's emit_one.)
    const CPOOL = 1 << 21;
    const CT = mk((N * MAXC + CPOOL) * CTS * 4), CC = mk((2 * N + 1 + CPOOL) * 4);
    const Db = mk(N * DS * 4), MOVED = mk(N * 4);
    const sph = new Float32Array(M * 4); for (let i = 0; i < M; i++) sph[4 * i + 1] = -1e5;
    const sphp = new Float32Array(NC * 4); for (let i = 0; i < NC; i++) sphp[4 * i + 1] = -1e5;
    const SPH = buf(sph), SPHP = buf(sphp), TAL = mk(96);
    const SPHS = PIECE_TRIS.map(() => buf(sphp));
    // The masses taken down, in the order they were (a count, then each; a mass at most twice,
    // when its body and a piece of it are first tallied together), read back TKW at a time (a
    // frame's worth: at the strike, before its loop is compiled, 8192 at once took 10 ms).
    const TKCAP = 2 * M, TKW = 2048, TK = mk(4 * (1 + TKCAP)), tkN = new Int32Array(1), tkIds = new Int32Array(TKW);
    // (tkNew: masses were taken since the city's nodes were last told.)
    let tkSeen = 0, tkRead = null, tkNew = false, tkFrames = 4;
    // The ground's cells rubble lies on (tally.bk's k_rubble): a hash of them, and each listed,
    // read back RBW at a time.
    const RMASK = (1 << 18) - 1, RCAP = 1 << 16, RBW = 4096;
    const RH = mk(4 * (RMASK + 1)), RL = mk(8 * RCAP), RN = mk(16), rbN = new Int32Array(1);
    let rbSeen = 0, rbRead = null, rubTick = 0;
    // (Rays' answers, a few in flight at once.)
    const rays = Array.from({ length: 8 }, () => mk(16));
    let rayAt = 0;
    // Balls thrown (ball): up to NBALL at once, each a body of its own; BO their poses as drawn
    // (12 floats each: its pose, its state -1 till placed, and velocity), read back a frame or two on.
    const NBALL = 8, BO = buf(new Float32Array(NBALL * 12).fill(-1)), ballRaw = new Float32Array(NBALL * 12).fill(-1), ballOut = new Float32Array(8);
    // (The snapshot's time read back (ballT, ballRT as it was asked), and the frame's (drawT).)
    let ballT = 0, ballRT = 0, drawT = 0;
    let nBall = 0, ballRead = null;
    // (What each struck in the step, a shot into it: strike.bk's k_ball_hit.)
    const BH = mk(NBALL * 32), BA = mk(NBALL * 64);
    const AW = mk(N * 4), AC = mk(16);
    const G1 = mk(16), GT = mk(16);
    // Where each awake body came still, if it is held there (x, y, z, held).
    const AN = mk(N * 16);    const BB = mk(N * 24), CNT = mk(16);
    // Each awake body's seconds on end deep in what it touches (solver.bk's k_integrate:
    // trapped, past a second), and its window for going nowhere: the seconds into it and its
    // pose at its start (8 floats: trapped, window, position, turn's x y z (w from them)).
    const TRAP = mk(N * 32);

    // --- the pieces: their shapes (shape.bk); their shared faces and what holds up what
    // (fracture.bk) -------------------------------------------------------------------------------
    // (Past the pieces' slots, each break a frame cuts has PMAX of its own to cut in: EVC
    // breaks a frame at most, the rest dropped (asked again when struck again). At 1024 a
    // meteor's near field filled each generation for its first two seconds, and the buildings
    // its ground shock racked 1.1-1.6 km out, asked again each step, all broke at once at 1.9 s
    // when it eased: a ring, not a wave. At 2048 they break 0.2-0.3 s behind the front.)
    const EVC = opts.breaks ?? 2048;
    // (m/s a blast's front goes out at: a downtown's 1.2 km in two and a half seconds.)
    const FRONT = opts.front ?? 500;
    // (A blast's lists, made at its strike on the GPU (blast.bk's k_blast_found, k_blast_chunks):
    // its foundations (FLb: two ints each), its chunks (CLb: 12 floats each), how many of each
    // (BL), read back once for the stats.)
    const FLb = mk(M * 8), CLb = mk(NC * 48), BL = mk(16), blBuf = new Int32Array(4);
    // (k_shatter's scratch for cutting a chunk's corners off: 4096 a step, shape::CFW floats and
    // shape::CIW ints each; SHN how many a step took.)
    const SCF = mk(4096 * 120 * 4), SCI = mk(4096 * 392 * 4), SHN = mk(16);
    let blRead = null;
    const PV = mk(NC * SV * 12), PP = mk(NC * SF * 16), PL = mk(NC * SF * 12), PFC = mk(NC * SF * 4);
    const PN = mk(NC * 16), PT = mk(NC * ST * 4);
    const AJN = buf(new Int32Array(NC * NADJ).fill(-1)), AJF = mk(NC * NADJ * 16);
    const GA = mk(NC * 4), PF = mk(NC * 4), PAR = mk(NC * 4), CHF = mk(N * 8);
    const DIST = mk(NC * 4), LD = mk(NC * 12);
    // The standing pieces whose shared faces a frame's breaks touched (k_ev_done, k_adj_fix).
    const FXM = mk(NC * 4), FXL = mk(NC * 4), FXN = mk(16), GF = mk(16);
    // The pool made dense again (compact.bk): its counts (CMP), the gone slots under the live
    // count and the live ones over it, each slot's new one (MAP).
    const CMP = mk(16), HOLES = mk(NC * 4), TAIL = mk(NC * 4), MAP = mk(NC * 4), GCM = mk(16), GCE = mk(16), cmpBuf = new Int32Array(4);
    // (And for making room, the rubble's top over the ground's cells: TN of them, a key and a
    // height each.)
    const RHB = mk(4 * 68), rhZero = new Int32Array(68), TN = 1 << 19, TOPB = mk(TN * 8);
    let cmpRead = null, cmpT = 0, refresh = false;
    // What is heard (sound.bk): each job's breaks and hard landings, SNCAP at most, in one of two
    // lists by the job (sp), read back after it; `heard` what was read and not yet taken.
    const SNCAP = 1024, SNDS = [mk(SNCAP * 32), mk(SNCAP * 32)], SNN = [mk(16), mk(16)], snN = new Int32Array(4), snD = new Float32Array(SNCAP * 8);
    let sp = 0, sndDone = -1, sndRead = null, heard = [];
    // The breaks are cut a generation at a time, beside the steps, and placed by the next job
    // (fracture.bk's k_cut): two generations, one cut while the other is placed, each its own
    // scratch shapes (SC: EVC breaks' PMAX), breaks (EV) and counts (CG: its end, first piece,
    // pieces, breaks). Whether each break's body was there to break (EVV), each piece's solid as
    // it was cut (PR, a row its slot), and the groups for passes over them.
    const SC = [0, 1].map(() => {
        const S = EVC * PMAX;
        return { V: mk(S * SV * 12), P: mk(S * SF * 16), L: mk(S * SF * 12), FC: mk(S * SF * 4), N: mk(S * 16) };
    });
    const EV = [mk(EVC * EVG * 4), mk(EVC * EVG * 4)], CG = [mk(16), mk(16)];
    const PR = mk(NC * PRS * 4), EVV = mk(EVC * 4), IMP = mk(16);
    // (The breaks counted, ever: by mode (shape.bk's M_*), the pieces they made by mode, and by
    // their body's radius: fracture.bk's k_cut.)
    const BS = mk(32 * 4);
    const GQ = mk(16), GE = mk(16), GS = mk(16), GU = mk(16), GI = mk(16);
    // (Each break's working arrays for its cutting: shape.bk's clip_half, CFW floats and CIW ints.)
    const CF = mk(EVC * 120 * 4), CI = mk(EVC * 392 * 4);
    // The breaks asked for (FRQ: one a body), in two lists of ASKS records: a job's steps ask
    // into one (jq), the frames between jobs into the other, which is cut beside the next job.
    const ASKS = opts.asks ?? 4096;
    const FRQ = mk(N * 4), FQ = [mk(ASKS * FQS * 4), mk(ASKS * FQS * 4)], FQN = [mk(16), mk(16)];
    // (fl: the frames' list; sq: the steps', the other one as a job is recorded. pend: the
    // generation cut and not yet placed, -1 none; gen: the next to cut. PLC: the pool's pieces
    // placed, fracture.bk's k_placed.)
    let fl = 0, sq = 1, gen = 0, pend = -1;
    const PLC = mk(16);
    // (The pool's pieces as last read back (CNT[0]): for how much room is left, a frame or two
    // behind.)
    let used = 0, usedRead = null;
    const cntRead = new Int32Array(4);
    // (A falling body breaks where it lands on a blow that stops CRUSH m/s of it: its contacts
    // move it CRUSH a second's worth in a step. A speed, so a step of any length breaks alike:
    // as a step's share of its weight it broke four times as much at 30 Hz as at 120.)
    const CRUSH = opts.crush ?? 13, BRK_M = CRUSH * STEP;
    const zero4 = new Int32Array(4), zero1 = new Int32Array(1);

    const shapeSrc = read('/lib/wreck/shape.bk');
    const mod = await bro.kernel.compileAsync(read('/lib/wreck/solver.bk'),
                                              { file: 'lib/wreck/solver.bk', modules: { narrow: read('/lib/wreck/narrow.bk'), shape: shapeSrc } });
    const tmod = await bro.kernel.compileAsync(read('/lib/wreck/tally.bk'),
                                               { file: 'lib/wreck/tally.bk', modules: { narrow: read('/lib/wreck/narrow.bk'), shape: shapeSrc } });
    const fmod = await bro.kernel.compileAsync(read('/lib/wreck/fracture.bk'), { file: 'lib/wreck/fracture.bk', modules: { shape: shapeSrc } });
    const bmod = await bro.kernel.compileAsync(read('/lib/wreck/blast.bk'), { file: 'lib/wreck/blast.bk', modules: { crater: craterSource(), shape: shapeSrc } });
    const kmod = await bro.kernel.compileAsync(read('/lib/wreck/strike.bk'), { file: 'lib/wreck/strike.bk', modules: { shape: shapeSrc } });
    const cmod = await bro.kernel.compileAsync(read('/lib/wreck/compact.bk'), { file: 'lib/wreck/compact.bk' });
    const smod = await bro.kernel.compileAsync(read('/lib/wreck/sound.bk'), { file: 'lib/wreck/sound.bk', modules: { shape: shapeSrc } });
    const K = {};
    for (const k of ['k_clear', 'k_count', 'k_ranges', 'k_fill', 'k_near_reset', 'k_near', 'k_narrow', 'k_contact', 'k_integrate', 'k_predict',
                     'k_support', 'k_snap', 'k_snap_new']) K[k] = mod.kernel(k);
    for (const k of ['k_tally', 'k_sph_split', 'k_list', 'k_groups', 'k_rubble']) K[k] = tmod.kernel(k);
    for (const k of ['k_cut_begin', 'k_cut', 'k_cut_end', 'k_take', 'k_placed', 'k_ev_check', 'k_spawn', 'k_ev_done', 'k_adj_fix', 'k_dist_reset', 'k_dist_pass', 'k_load_pass',
                     'k_bonds', 'k_dist_judge']) K[k] = fmod.kernel(k);
    for (const k of ['k_blast_room', 'k_blast_found', 'k_blast_chunks', 'k_blast_clamp', 'k_take_blast', 'k_hold', 'k_found', 'k_shatter', 'k_impact', 'k_shock_wake', 'k_crater']) K[k] = bmod.kernel(k);
    for (const k of ['k_shot', 'k_blow', 'k_ray', 'k_ball', 'k_ball_drop', 'k_balls', 'k_ball_hit', 'k_ball_shot', 'k_ball_clear']) K[k] = kmod.kernel(k);
    for (const k of ['k_top_clear', 'k_top', 'k_ret_hist', 'k_ret_pick', 'k_retire', 'k_cmp_count', 'k_cmp_list', 'k_cmp_map', 'k_move', 'k_cmp_refs', 'k_cmp_tail', 'k_cmp_asks', 'k_cmp_end']) K[k] = cmod.kernel(k);
    for (const k of ['k_snd_breaks', 'k_snd_lands']) K[k] = smod.kernel(k);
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
        // (Nothing drawn till something is struck (shown()): a hook that moves its vertices, over
        // the whole city's bounds, is a moving caster there, and every page of a light that casts
        // (the meteor's flash coming in, at night 13-16 ms of a 1080p frame) was drawn again each frame.)
        n.setInstanceCount(count);
        n.visible = false;
        n.setCullBounds([minx, -1000, minz], [maxx, 2000, maxz]);
        return n;
    }
    const node = await drawn('wreck', unitBox(), M, 0, SPH);
    const pieceNodes = [];
    for (let k = 0; k < PIECE_TRIS.length; k++) pieceNodes.push(await drawn(`wreck-pieces-${PIECE_TRIS[k]}`, pieceTemplate(PIECE_TRIS[k]), NC, 1, SPHS[k]));
    const drawNodes = [node, ...pieceNodes];
    let drawing = false;
    const shown = () => { if (!drawing) { drawing = true; for (const n of drawNodes) n.visible = true; } };
    // (Drawn from load until the scene has made what they draw with (prepared(), from advance()),
    // then hidden till something is struck: else the frame a meteor came down first made their
    // stages, and the grit's and the dust's, and its draw state, 13-27 ms of a frame paced at 8.3.)
    let preparing = 0;
    for (const n of drawNodes) n.visible = true;
    function prepared() {
        if (preparing < 0 || (++preparing < 8 || scene.pendingWork().length) && preparing < 600) return;
        preparing = -1;
        if (!drawing) for (const n of drawNodes) n.visible = false;
        gritNode.setInstanceCount(gritCount); dustNode.setInstanceCount(dustCount);
    }
    // The grit (grit.bk): what each break crumbles to, too fine to be a piece, thrown from it
    // and come down; NG grains, a ring, each `GRIT` of them a break's reach squared.
    const NG = opts.grit ?? 1 << 17, GRIT = opts.gritAmount ?? 3;
    const GR = mk(NG * 12 * 4), GN = mk(16);
    // (The pieces a job's steps crushed (strike.bk's k_blow), ground to grit at its end.)
    // (GRT: how long each body has been pressed deep into what it touches.)
    const GCAP = 8192, GDL = mk(GCAP * 4), GDN = mk(16), GG = mk(16), GRT = mk(N * 4);
    const gmod = await bro.kernel.compileAsync(read('/lib/wreck/grit.bk'), { file: 'lib/wreck/grit.bk', modules: { shape: shapeSrc } });
    for (const k of ['k_grit_emit', 'k_grit_step', 'k_grit_grind', 'k_wear', 'k_grit_spheres', 'k_grit_remap']) K[k] = gmod.kernel(k);
    const gritNode = scene.createInstancedMesh({
        name: 'wreck-grit', mesh: unitChip(), capacity: NG, instances: new Float32Array(0),
        color: [1, 1, 1], castsShadow: true, receivesShadow: true,
    });
    await gritNode.setShaderAsync({ module: read('/lib/wreck/grit_draw.bk'), file: 'lib/wreck/grit_draw.bk',
                                    uniforms: { t: 0, hox, hoz, hc: HC, hn: HN } });
    gritNode.setShaderBuffer('grit', GR);
    gritNode.setShaderBuffer('ground', HF);
    // (Its grains culled as the pieces are, by the frame's depth (most lie in the heaps) and past
    // GRIT_FAR (a grain is at most a metre: under a pixel there), in every view: the grit is a
    // moving caster, drawn into the sun's moving cascades every frame. 131 000 grains 45 s after
    // a meteor cost 6 ms a frame, their shadows the most of it.)
    const GRIT_FAR = 600, GSP = mk(NG * 16);
    { const s = new Float32Array(NG * 4); for (let i = 0; i < NG; i++) s[4 * i + 1] = -1e5; GSP.write(s); }
    gritNode.setInstanceCullSpheres(GSP, { maxDistance: GRIT_FAR, fade: 0.3 });
    // (Drawn as many as have been thrown, as last read back, a slack of 4096 over: the ring's
    // empty rows drawn too cost the frame 2 ms, with the grit's shadows.)
    // The dust (grit.bk's puffs, dust_draw.bk): ND puffs, a ring, thrown by the breaks, the
    // pieces crushed and the pieces worn; drawn blended, lit as the scene is, no shadow.
    const ND = opts.dust ?? 1 << 14, DU = mk(ND * 8 * 4);
    const dustNode = scene.createInstancedMesh({
        name: 'wreck-dust', mesh: unitQuad(), capacity: ND, instances: new Float32Array(0),
        color: [1, 1, 1, 0.999], alphaCutoff: 0.03, castsShadow: false, receivesShadow: true,
    });
    await dustNode.setShaderAsync({ module: read('/lib/wreck/dust_draw.bk'), file: 'lib/wreck/dust_draw.bk',
                                    uniforms: { t: 0, hox, hoz, hc: HC, hn: HN } });
    dustNode.setShaderBuffer('dust', DU);
    dustNode.setShaderBuffer('ground', HF);
    // (Its rows held to the ring's size once, here: a count within them, changing as puffs are
    // thrown, sends nothing to the GPU.)
    dustNode.setInstanceCount(ND); dustNode.setInstanceCount(1);
    dustNode.setCullBounds([minx, -1000, minz], [maxx, 3000, maxz]);
    let dustCount = 0;
    let gritCount = 0, gnRead = null;
    // (When grit was last thrown, by the physics clock, and whether it is still since. A grain
    // falls from a 400 m tower's top in 9 s and bounces a little: GRIT_AIR s after the last, all
    // are down.)
    const GRIT_AIR = 15;
    let gritThrown = 0, gritAt = 0, gritStill = false;
    const gnBuf = new Int32Array(4);
    gritNode.setInstanceCount(NG); gritNode.setInstanceCount(1);
    gritNode.setCullBounds([minx, -1000, minz], [maxx, 2000, maxz]);

    // --- stepping ------------------------------------------------------------------------------
    // What holds (k_bonds): under a piece, `sv` times the load it was built for; beside one that
    // hangs, `sh` (its own column's weight 10 m tall over the face); racked past `rack` g. The
    // shock's swing that brings a tower down (`frac` g: blast.bk's k_shock_wake).
    const shock = { x: 0, z: 0, speed: 1, amp: 0, per: 1, t: -1, frac: 1.0, sv: 2.5, sh: 3, rack: 1.0 };
    const stats = { awake: 0, moving: 0, gone: 0, moved: 0, pieces: 0, bodies: M, steps: 0, foundations: 0, held: 0, physT: 0 };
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
        K.k_support.dispatch(N, Xb, Eb, Rb, BB, Cb, STb, SLb, PF, GA, MOVED, GRND, HF, hox, hoz, HC, HN, N, M, CELL, MASK, CAP, AN);
    }
    function near() {
        K.k_near_reset.dispatchCounted(G1, 0, N, NN, AW, AC);
        K.k_groups.dispatch(1, AC, GT, LS, NT, 0);
        PC.write(zero4);
        K.k_near.dispatchCounted(GT, 0, N * NT, Xb, Eb, BB, Cb, STb, SLb, NB, NN, PC, OV, AW, AC, CELL, MASK, CAP, PAIRS, 0.1, span);
    }
    // The breaks of the frames' ask list (FQ[fl]) cut, as generation g: each in its own scratch
    // slots (SC[g]), taking the pool's next slots (k_cut, a thread a break); the list emptied.
    function cut(g) {
        const S = SC[g];
        K.k_cut_begin.dispatch(1, CNT, CG[g]);
        K.k_groups.dispatch(1, FQN[fl], GQ, K.k_cut.localSize, 1, 0);
        K.k_cut.dispatchCounted(GQ, 0, ASKS, FQ[fl], FQN[fl], Xb, Eb, PV, PP, PL, PFC, PN, S.V, S.P, S.L, S.FC, S.N,
                                PR, EV[g], AJN, AJF, CNT, FRQ, CF, CI, BS, Rb, buildings.masses, ASKS, EVC, NC, M, 0.5);
        K.k_cut_end.dispatch(1, CNT, CG[g], FQN[fl], ASKS, EVC, NC);
    }
    // Generation g's breaks placed, in a job before its steps: each one's body checked still
    // there (k_ev_check), its pieces' shapes into their slots and their bodies where it is now
    // (k_spawn), and into every snapshot (the frames drawing older ones took the body they broke
    // from away and drew nothing in its place till a step had snapped them, the building blinking
    // out and back; the two they draw between too: nothing draws a piece until the tally after
    // the job shows it, and the body with it gone), the body gone and the faces shared with it
    // handed on (k_ev_done, k_adj_fix); its grit thrown at time t (grit.bk).
    function spawn(g, t) {
        const S = SC[g];
        K.k_groups.dispatch(1, CG[g], GE, LS, 1, 3);
        K.k_groups.dispatch(1, CG[g], GS, LS, 1, 2);
        K.k_ev_check.dispatchCounted(GE, 0, EVC, EV[g], Xb, PF, FRQ, EVV, CG[g], M);
        K.k_spawn.dispatchCounted(GS, 0, EVC * PMAX, PR, EV[g], EVV, Xb, Eb, Rb, GA, PF, PAR, CHF, MOVED, FRQ, AJN, AJF, buildings.masses,
                                  CG[g], S.V, S.P, S.L, S.FC, S.N, PV, PP, PL, PFC, PN, PT, M, DENSITY);
        for (const s of SNAP) K.k_snap_new.dispatchCounted(GS, 0, EVC * PMAX, Xb, s, CG[g], M);
        FXN.write(zero4);
        K.k_ev_done.dispatchCounted(GE, 0, EVC, EV[g], EVV, Xb, CHF, FRQ, AJN, FXM, FXL, FXN, CG[g], M);
        K.k_snd_breaks.dispatchCounted(GE, 0, EVC, EV[g], EVV, Xb, CG[g], SNDS[sp], SNN[sp], SNCAP);
        K.k_grit_emit.dispatchCounted(GE, 0, EVC, EV[g], EVV, CG[g], Xb, GR, GN, DU, NG, ND, t, GRIT);
        K.k_groups.dispatch(1, FXN, GF, LS, 1, 0);
        K.k_adj_fix.dispatchCounted(GF, 0, NC, Xb, Rb, AJN, AJF, PF, PAR, CHF, FXM, FXL, FXN, M);
        K.k_placed.dispatch(1, CG[g], PLC);
    }
    // The pool's count read back, for the room left.
    function count() {
        if (usedRead?.ready) { usedRead.read(cntRead); usedRead.release(); usedRead = null; used = stats.used = cntRead[0]; }
        if (!usedRead) usedRead = CNT.readLater(0, 16);
    }
    // The pool made dense (compact.bk), between jobs, a blast's front gone out: the generation
    // cut and not placed placed first, the live pieces over the count of them moved down into
    // the gone slots under it with all they are (each array's rows, `w` words; bodies' arrays by
    // body), what names them renamed, the pool's end the count. The next job finds its contacts
    // at once (`refresh`: those listed name the old slots) and its load paths from the start.
    function compact(keep = used > 0.75 * NC ? 0.6 : 0, maxb = 32) {
        if (pend >= 0) { spawn(pend, physT); pend = -1; }
        K.k_groups.dispatch(1, PLC, GCM, LS, 1, 0);
        // (Past 75% of the pool, the rubble buried deepest let go, down to 60%; an
        // impact asks for 40%, its chunks' room.)
        if (keep > 0) {
            K.k_top_clear.dispatch(TN, TOPB, TN);
            K.k_top.dispatchCounted(GCM, 0, NC, Xb, TOPB, PLC, TN - 1, M);
            RHB.write(rhZero);
            const [ex, , ez] = scene.cameraEye;
            K.k_ret_hist.dispatchCounted(GCM, 0, NC, Xb, PF, RHB, PLC, TOPB, TN - 1, M, ex, ez);
            K.k_ret_pick.dispatch(1, RHB, Math.floor(keep * NC), maxb);
            K.k_retire.dispatchCounted(GCM, 0, NC, Xb, PF, RHB, PLC, TOPB, TN - 1, M, ex, ez);
        }
        CMP.write(zero4);
        K.k_cmp_count.dispatchCounted(GCM, 0, NC, Xb, CMP, PLC, M);
        K.k_cmp_list.dispatchCounted(GCM, 0, NC, Xb, CMP, HOLES, TAIL, MAP, M);
        K.k_groups.dispatch(1, CMP, GCE, LS, 1, 1);
        K.k_cmp_map.dispatchCounted(GCE, 0, NC, CMP, HOLES, TAIL, MAP);
        for (const [b, w, off] of [[Xb, 16, M], [X0b, 8, M], [Eb, 8, M], [Rb, 8, M], [MOVED, 1, M], [FRQ, 1, M], [CHF, 2, M], [GRT, 1, M],
                                   [Db, DS, M], [AN, 4, M], [BB, 6, M], [TRAP, 8, M], ...SNAP.map((s) => [s, 8, M]),
                                   [PV, SV * 3, 0], [PP, SF * 4, 0], [PL, SF * 3, 0], [PFC, SF, 0], [PN, 4, 0], [PT, ST, 0],
                                   [AJN, NADJ, 0], [AJF, NADJ * 4, 0], [GA, 1, 0], [PF, 1, 0], [PAR, 1, 0], [DIST, 1, 0], [LD, 3, 0], [SPHP, 4, 0]]) {
            K.k_move.dispatchCounted(GCE, 0, NC, b, CMP, HOLES, TAIL, w, off);
        }
        K.k_groups.dispatch(1, CMP, GCE, LS, 1, 0);
        K.k_cmp_refs.dispatchCounted(GCE, 0, NC, AJN, PAR, MAP, CMP, NADJ, M); K.k_grit_remap.dispatch(NG, GR, MAP, NG, M);
        K.k_cmp_tail.dispatchCounted(GCM, 0, NC, Xb, AJN, SPHP, SNAP[0], SNAP[1], SNAP[2], SNAP[3], CMP, NADJ, M);
        K.k_sph_split.dispatch(NC, SPHP, PN, SPHS[0], SPHS[1], SPHS[2], NC);
        K.k_cmp_asks.dispatch(ASKS, FQ[fl], FQN[fl], MAP, CMP, ASKS, FQS, M);
        K.k_cmp_end.dispatch(1, CMP, CNT, PLC);
        refresh = true; phase = 0;
        if (!cmpRead) cmpRead = CMP.readLater(0, 16);
    }
    // The standing pieces' faces strained by what they carry and the shock, and what nothing
    // holds up let fall: the steps to the ground found over ROUNDS frames of PASSES passes,
    // then judged. (Over the pool's pieces as the GPU counts them.)
    function support() {
        if (used === 0) return;
        K.k_groups.dispatch(1, PLC, GU, LS, 1, 0);
        K.k_bonds.dispatchCounted(GU, 0, NC, Xb, Eb, Rb, PF, GA, AJN, AJF, PLC, LD, M, DENSITY, shock.sv, shock.sh, shock.rack,
                                  shock.x, shock.z, shock.speed, shock.amp, shock.per, shock.t);
        if (phase === 0) K.k_dist_reset.dispatchCounted(GU, 0, NC, Xb, PF, GA, PLC, DIST, M);
        for (let k = 0; k < PASSES; k++) {
            K.k_dist_pass.dispatchCounted(GU, 0, NC, Xb, PF, AJN, PLC, DIST, M);
            K.k_load_pass.dispatchCounted(GU, 0, NC, Xb, PF, GA, AJN, AJF, PLC, LD, M);
        }
        if (++phase === ROUNDS) { K.k_dist_judge.dispatchCounted(GU, 0, NC, Xb, PF, PLC, DIST, M); phase = 0; }
    }
    // An impact's blast front (impact()), moved out a step's worth each step: the chunks of the
    // buildings it reaches made (blast.bk's k_shatter), and what it reaches thrown (solver.bk's
    // k_impact); the first step's takes the crater's.
    let front = null;
    function blastFront() {
        const f = front, ra = f.at, rb = (f.at === 0 ? f.r0 : f.at) + FRONT * STEP;
        SHN.write(zero4);
        K.k_shatter.dispatch(NC, CLb, Xb, Eb, Rb, GA, PF, PAR, CHF, MOVED, FRQ, PV, PP, PL, PFC, PN, PT, IMP, BL, SCF, SCI, SHN, NC, M,
                                       DENSITY, 2, f.p[0], f.p[2], ra, rb);
        K.k_impact.dispatch(N, Xb, Eb, FRQ, FQ[sq], FQN[sq], IMP, BL, ASKS, N, M, f.p[0], f.p[1], f.p[2], f.r0, f.r1, f.speed, ra, rb);
        f.at = rb;
        if (rb > f.r1) front = null;
    }
    let fresh = false, since = 0;
    function step(t) {
        if (front) blastFront();
        // (Contacts found every EVERY steps, or at once when `fresh` (below); the load path's
        // passes kept off the step that finds them, the heaviest.)
        const look = since >= EVERY - 1 || fresh || EVERY === 1;
        since = look ? 0 : since + 1;
        if (!look || EVERY === 1) support();
        AC.write(zero4);
        K.k_list.dispatch(N, Xb, AW, AC, N);
        K.k_groups.dispatch(1, AC, G1, LS, 1, 0);
        // (Contacts found for EVERY steps at once, each kept as near as the pair can close in
        // them, among the neighbours listed then; and at once on a job's first step when pieces
        // were made before it or a blast throws (`fresh`): listed the step before, as they were,
        // a job's new pieces had none for up to four steps, and a heavy shot's, thrown at 25-90
        // m/s, went metres into the wall beside them before they had any.)
        if (look) {
            fresh = false;
            cells(); under(); near();
            K.k_clear.dispatch(2 * N + 1, CC, 2 * N + 1);
            K.k_groups.dispatch(1, PC, GP, LS, 1, 0);
            K.k_narrow.dispatchCounted(GP, 0, PAIRS, Xb, Eb, NB, PC, CT, CC, OV, PV, PP, PL, PFC, PN, PF, PAR,
                                       FRQ, FQ[sq], FQN[sq], ASKS, M, EVERY * STEP, PAIRS, N);
        }
        const h = STEP / SUB;
        K.k_predict.dispatchCounted(G1, 0, N, Xb, X0b, AW, AC, h);
        for (let s = 0; s < SUB; s++) {
            K.k_contact.dispatchCounted(G1, 0, N, Xb, X0b, Eb, CT, CC, Db, HF, hox, hoz, HC, HN,
                                        shock.x, shock.z, shock.speed, shock.amp, shock.per, AW, AC, h, shock.t + s * h, PV, PN, PP, SEAT, M, N, s === 0 ? 1 : 0);
            K.k_integrate.dispatchCounted(G1, 0, N, Xb, X0b, Eb, Db, AW, AC, AN, TRAP, h, s === SUB - 1 ? 1 : 0, STEP);
        }
        // (What landed hard broken where it struck.)
        K.k_blow.dispatchCounted(G1, 0, N, Xb, Eb, Db, AW, AC, FRQ, FQ[sq], FQN[sq], ASKS, DS, BRK_M, STEP, NC - used,
                                 GDL, GDN, PF, GRT, GCAP, M);
        if (nBall) {
            K.k_ball_hit.dispatch(NC, Xb, Eb, PF, PLC, BH, BA, M, NBALL, STEP);
            K.k_ball_shot.dispatch(N, Xb, Eb, PP, PN, FRQ, FQ[sq], FQN[sq], BH, BA, N, M, ASKS, NBALL);
            K.k_ball_clear.dispatch(NBALL, BH, NBALL);
        }
        K.k_wear.dispatchCounted(G1, 0, N, Xb, Eb, Db, AW, AC, PF, FRQ, PV, PP, PN, GR, GN, DU, DS, STEP, M, NG, ND, t);
        K.k_snd_lands.dispatchCounted(G1, 0, N, Xb, Db, AW, AC, SNDS[sp], SNN[sp], SNCAP, DS, STEP);
        if (shock.t >= 0) {
            shock.t += STEP;
            K.k_shock_wake.dispatch(M, Xb, Eb, FRQ, FQ[sq], FQN[sq], ASKS, M, shock.x, shock.z, shock.speed, shock.amp, shock.per,
                                    shock.t, shock.frac);
        }
        stats.steps++;
    }
    // The last job's sounds read back, and kept for takeSounds(): x, y, z, radius, kind, how
    // hard (sound.bk).
    function sounds() {
        if (sndRead?.n.ready && sndRead.d.ready) {
            sndRead.n.read(snN); sndRead.d.read(snD); sndRead.n.release(); sndRead.d.release();
            const n = Math.min(snN[0], SNCAP);
            // (Each kept stands for as many as were listed past the cap: its weight, the 7th.)
            const wt = n > 0 ? Math.max(1, snN[0] / n) : 1;
            for (let k = 0; k < n && heard.length < 4 * SNCAP; k++) { const s = snD.slice(8 * k, 8 * k + 7); s[6] = wt; heard.push(s); }
            sndRead = null;
        }
        if (!sndRead && sndDone >= 0) {
            sndRead = { n: SNN[sndDone].readLater(0, 16), d: SNDS[sndDone].readLater(0, SNCAP * 32) };
            sndDone = -1;
        }
    }
    function tally() {
        TAL.write(talZero);
        K.k_tally.dispatch(N, Xb, Rb, MOVED, SPH, SPHP, TAL, buildings.masses, CC, NN, TK, TKCAP, N, M, Db);
        K.k_sph_split.dispatch(NC, SPHP, PN, SPHS[0], SPHS[1], SPHS[2], NC);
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
                tkNew = true;
            }
            tkRead.n.release(); tkRead.ids.release(); tkRead = null;
        }
        if (!tkRead && tkSeen < TKCAP) tkRead = { n: TK.readLater(0, 4), ids: TK.readLater(4 * (1 + tkSeen), 4 * Math.min(TKW, TKCAP - tkSeen)) };
        if (pending?.ready) {
            pending.read(tal);
            stats.awake = tal[0]; stats.moving = tal[1]; stats.gone = tal[2]; stats.moved = tal[3]; stats.pieces = tal[4];
            stats.bodies = tal[5]; stats.volume = tal[6]; stats.movingVolume = tal[7];
            stats.contacts = tal[8]; stats.near = tal[9]; stats.standing = tal[10]; stats.maxSpeed = tal[11] / 100; stats.fast = tal[12]; stats.spinning = tal[13]; stats.over2 = tal[14]; stats.free = tal[15];
            stats.into30 = tal[16]; stats.into100 = tal[17]; stats.deepest = tal[18] / 100; stats.intoFast = tal[19];
            pending.release(); pending = null;
        }
        if (!pending) pending = TAL.readLater(0, 96);
        if (gnRead?.ready) {
            gnRead.read(gnBuf); gnRead.release(); gnRead = null;
            const n = Math.min(NG, Math.ceil((gnBuf[0] + 1) / 4096) * 4096);
            if (n !== gritCount) gritNode.setInstanceCount(gritCount = n);
            if (gnBuf[0] !== gritThrown) { gritThrown = gnBuf[0]; gritAt = physT; }
            const nd = Math.min(ND, gnBuf[1]);
            if (nd !== dustCount) dustNode.setInstanceCount(dustCount = nd);
        }
        if (!gnRead) gnRead = GN.readLater(0, 16);
        if (blRead?.ready) {
            blRead.read(blBuf); blRead.release(); blRead = null;
            stats.foundations += blBuf[0]; stats.shattered = (stats.shattered ?? 0) + blBuf[1];
        }
        // The ground's cells rubble has come to rest on since the last read (solver.bk's
        // k_rubble), handed to opts.onRubble(x, z pairs, 1.5 m: half a cell): every fourth
        // frame, and only once something has broken.
        if (!opts.onRubble || !live || (rubTick++ & 3) !== 0) return;
        K.k_rubble.dispatch(N, Xb, MOVED, HF, hox, hoz, HC, HN, RH, RL, RN, RMASK, RCAP, N);
        if (rbRead?.n.ready && rbRead.pts.ready) {
            rbRead.n.read(rbN);
            const got = Math.min(rbN[0], RCAP) - rbSeen;
            if (got > 0) {
                const pts = new Float32Array(2 * Math.min(got, RBW));
                rbRead.pts.read(pts);
                rbSeen += pts.length / 2;
                opts.onRubble(pts, 1.5);
            }
            rbRead.n.release(); rbRead.pts.release(); rbRead = null;
        }
        if (!rbRead && rbSeen < RCAP) rbRead = { n: RN.readLater(0, 4), pts: RL.readLater(8 * rbSeen, 8 * Math.min(RBW, RCAP - rbSeen)) };
    }

    // Every kernel run once now with nothing to do (nothing is awake, and the counts are 0), so
    // its pipeline is made at load: else they are all made in the frame of the first strike,
    // 50-100 ms when the pipeline cache misses.
    function warm() {
        for (let k = 0; k < EVERY; k++) step(0);
        stats.steps = 0;
        K.k_take.dispatch(1, CNT, IMP, 0, NC);
        K.k_placed.dispatch(1, IMP, PLC);
        K.k_impact.dispatch(1, Xb, Eb, FRQ, FQ[fl], FQN[fl], IMP, TAL, ASKS, 0, M, 0, 0, 0, 1, 2, 0, 0, 0);
        K.k_shatter.dispatch(1, TAL, Xb, Eb, Rb, GA, PF, PAR, CHF, MOVED, FRQ, PV, PP, PL, PFC, PN, PT, IMP, TAL, SCF, SCI, SHN, 0, M, DENSITY, 0, 0, 0, 0, 0);
        K.k_hold.dispatch(1, TAL, FRQ, TAL, 0);
        K.k_blast_room.dispatch(1, TAL, BL, 0, 0);
        K.k_blast_found.dispatch(1, Xb, MOVED, GRND, FLb, BL, 0, 0, 0, 1, 2, 0);
        K.k_blast_chunks.dispatch(1, Xb, Eb, MOVED, GRND, CLb, BL, Rb, buildings.masses, 0, DENSITY, 0, 0, 1, 2, 0);
        K.k_blast_clamp.dispatch(1, BL);
        K.k_take_blast.dispatch(1, CNT, IMP, BL, NC);
        K.k_found.dispatch(1, TAL, Xb, Eb, Rb, GA, PF, PAR, CHF, MOVED, FRQ, PV, PP, PL, PFC, PN, PT, IMP, TAL, 0, M, DENSITY);
        CMP.write(zero4);
        K.k_cmp_count.dispatch(1, Xb, CMP, PLC, M);
        K.k_cmp_list.dispatch(1, Xb, CMP, HOLES, TAIL, MAP, M);
        K.k_cmp_map.dispatch(1, CMP, HOLES, TAIL, MAP);
        K.k_move.dispatch(1, TAL, CMP, HOLES, TAIL, 1, 0);
        K.k_cmp_refs.dispatch(1, AJN, PAR, MAP, CMP, NADJ, M);
        K.k_cmp_tail.dispatch(1, Xb, AJN, SPHP, SNAP[0], SNAP[1], SNAP[2], SNAP[3], CMP, NADJ, M);
        K.k_cmp_asks.dispatch(1, FQ[0], FQN[0], MAP, CMP, 0, FQS, M);
        K.k_cmp_end.dispatch(1, CMP, TAL, TAL);
        K.k_snd_breaks.dispatch(1, EV[0], EVV, Xb, TAL, SNDS[0], SNN[0], 0);
        K.k_snd_lands.dispatch(1, Xb, Db, AW, TAL, SNDS[0], SNN[0], 0, DS, STEP);
        RHB.write(rhZero);
        K.k_top_clear.dispatch(1, TOPB, 0);
        K.k_top.dispatch(1, Xb, TOPB, TAL, TN - 1, M);
        K.k_ret_hist.dispatch(1, Xb, PF, RHB, TAL, TOPB, TN - 1, M, 0, 0);
        K.k_ret_pick.dispatch(1, RHB, NC, 0);
        K.k_retire.dispatch(1, Xb, PF, RHB, TAL, TOPB, TN - 1, M, 0, 0);
        K.k_crater.dispatch([1, 1], HF, hox, hoz, HC, 0, 0, 0, 1, 1);
        K.k_shot.dispatch(1, Xb, Eb, PP, PN, FRQ, FQ[fl], FQN[fl], 0, M, ASKS, 0, 0, 0, 1, 0, 0, 1, 0);
        K.k_shock_wake.dispatch(1, Xb, Eb, FRQ, FQ[fl], FQN[fl], ASKS, 0, 0, 0, 1, 0, 1, 0, 1);
        K.k_tally.dispatch(1, Xb, Rb, MOVED, SPH, SPHP, TAL, buildings.masses, CC, NN, TK, TKCAP, 0, M, Db);
        K.k_rubble.dispatch(1, Xb, MOVED, HF, hox, hoz, HC, HN, RH, RL, RN, RMASK, RCAP, 0);
        K.k_bonds.dispatch(1, Xb, Eb, Rb, PF, GA, AJN, AJF, PLC, LD, M, DENSITY, 1, 1, 1, 0, 0, 1, 0, 1, -1);
        K.k_dist_reset.dispatch(1, Xb, PF, GA, PLC, DIST, M);
        K.k_dist_pass.dispatch(1, Xb, PF, AJN, PLC, DIST, M);
        K.k_load_pass.dispatch(1, Xb, PF, GA, AJN, AJF, PLC, LD, M);
        K.k_dist_judge.dispatch(1, Xb, PF, PLC, DIST, M);
        cut(0);
        spawn(0, 0);
        K.k_grit_step.dispatch(1, GR, HF, hox, hoz, HC, HN, 0, 0, Xb, Eb, BB, Cb, STb, SLb, PP, PN, CELL, MASK, CAP, M); K.k_grit_remap.dispatch(1, GR, MAP, 0, M);
        K.k_grit_grind.dispatch(1, GDL, GDN, Xb, GR, GN, BS, DU, 0, NG, ND, 0, GRIT);
    }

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
    warm();
    // (`real`: the time the steps are to reach, never held back as the drawing is: held, a job
    // was asked a step or two at once, a job every other frame, and the fall ran at half speed.
    // A GPU behind by more than LAG gives up the rest: the fall slows.)
    const LAG = 0.25;
    let job = null, jobSnap = -1, clock = 0, physT = 0, real = 0, jobT0 = 0;
    // (jobs: done so far; jobMs: their wall ms from asked to seen done; recMs: the ms asking them took here.)
    Object.assign(stats, { jobs: 0, jobMs: 0, recMs: 0 });
    let sa = 0, sb = 1, ta = 0, tb = 0;
    const readyQ = [], asked = [];
    // (At rest (nothing awake or moving, nothing asked, QUIET jobs on end): the bodies' nodes are
    // still casters, their shadows cached, the snapshots (all four alike by then) no longer bound
    // again nor their blend set, either an edit that would redraw every page they touch. Drawn as
    // moving, the rubble of a meteor, 300 000 pieces, was drawn into the sun's moving cascades every
    // frame for good. Anything asked (a shot, a strike) or found awake makes them moving again.)
    const QUIET = 8;
    let still = false, quiet = 0;
    const setStill = (s) => {
        quiet = 0;
        if (s === still) return;
        still = s;
        for (const n of drawNodes) n.hookStill = s;
        if (!s) show();
    };
    const between = (fn) => { setStill(false); if (job) asked.push(fn); else fn(); };
    const show = () => {
        for (const n of drawNodes) { n.setShaderBuffer('prev', SNAP[sa]); n.setShaderBuffer('bodies', SNAP[sb]); }
    };
    show();
    function advance(dt) {
        prepared();
        clock += dt;
        real = Math.min(real + dt, physT + LAG);
        if (job && job.done) {
            readyQ.push({ s: jobSnap, t: physT }); job = null;
            sndDone = sp;
            stats.jobs++; stats.jobMs += perf.now() - jobT0;
            if (stats.awake > 0 || stats.moving > 0 || asked.length || front) setStill(false);
            else if (!still && ++quiet >= QUIET) setStill(true);
            // (What its steps asked is the frames' list now, cut beside the next job.)
            fl = sq;
        }
        if (!job) {
            for (const fn of asked.splice(0)) fn();
            // (Made dense every 2 s of the fall once the pool is half full.)
            if (!front && used > NC / 2 && physT - cmpT > 2) { cmpT = physT; compact(); }
            if (cmpRead?.ready) { cmpRead.read(cmpBuf); cmpRead.release(); cmpRead = null; stats.compacted = (stats.compacted ?? 0) + cmpBuf[1]; stats.live = cmpBuf[0]; }
            sounds();
            count();
            tally();
        }
        // The frame's poses: a step behind the clock, between the two snapshots either side.
        let tr = clock - STEP, moved = false;
        while (readyQ.length && tr >= tb) { sa = sb; ta = tb; ({ s: sb, t: tb } = readyQ.shift()); moved = true; }
        if (tr > tb && !readyQ.length && job) { stats.held += tr - tb; clock = tb + STEP; tr = tb; }
        stats.physT = physT;
        if (moved && !still) show();
        if (nBall && moved && !ballRead) { K.k_balls.dispatch(NC, SNAP[sb], SNAP[sa], Eb, PF, PLC, BO, NBALL, M, tb - ta); ballRead = BO.readLater(0, NBALL * 48); ballRT = tb; }
        drawT = tr;
        if (ballRead?.ready) { ballRead.read(ballRaw); ballRead.release(); ballRead = null; ballT = ballRT; }
        const a = tb > ta ? Math.min(1, Math.max(0, (tr - ta) / (tb - ta))) : 1;
        if (!still) for (const n of drawNodes) n.setShaderUniform("alpha", a);
        // (The grit still once the bodies are and none has been thrown for GRIT_AIR s, all it threw
        // come down by then: its clock no longer set, it is a still caster, its shadows cached.
        // Set each frame, the grit was drawn as moving for good, its grains' shadows (a meteor's
        // 130 000) drawn into the sun's moving cascades every frame long after the last landed.)
        const gs = still && physT - gritAt > GRIT_AIR;
        if (gs !== gritStill) gritNode.hookStill = gritStill = gs;
        if (!gritStill) gritNode.setShaderUniform('t', tr);
        dustNode.setShaderUniform('t', tr);
        // The next steps, up to a step past the clock, into a snapshot nothing draws or waits in.
        if (!job && physT < real + STEP) {
            const used4 = new Set([sa, sb, ...readyQ.map((r) => r.s)]);
            const free = [0, 1, 2, 3].find((i) => !used4.has(i));
            if (free !== undefined) {
                // (At most maxSteps a job: a GPU far behind is caught up on no faster.)
                const k = Math.min(opts.maxSteps ?? 4, Math.max(1, Math.ceil((real + STEP - physT) / STEP - 1e-6)));
                jobT0 = perf.now();
                // (The breaks the last job cut placed first, its steps asking into the list the
                // frames do not; then, after them, the frames' list cut, the next generation, for
                // the next job: the frames ask only between jobs, so the list holds still. (Cut
                // on the frames' stream, beside the job, a meteor's frames carried the cut: 155
                // with 4-10 ms of k_cut in them.))
                const p = pend, cg = gen, t0 = physT, t1 = physT + k * STEP;
                sq = 1 - fl;
                sp = 1 - sp;
                const jsp = sp;
                job = bro.kernel.background(() => {
                    GN.write(zero1, 8);
                    SNN[jsp].write(zero4);
                    if (p >= 0) spawn(p, t0);
                    fresh = p >= 0 || front !== null || refresh;
                    refresh = false;
                    GDN.write(zero4);
                    for (let i = 0; i < k; i++) step(t0 + (i + 1) * STEP);
                    K.k_groups.dispatch(1, GDN, GG, K.k_grit_grind.localSize, 1, 0);
                    K.k_grit_grind.dispatchCounted(GG, 0, GCAP, GDL, GDN, Xb, GR, GN, BS, DU, GCAP, NG, ND, t1, GRIT);
                    K.k_snap.dispatch(N, Xb, SNAP[free], 0, N);
                    K.k_grit_step.dispatch(NG, GR, HF, hox, hoz, HC, HN, NG, t1, Xb, Eb, BB, Cb, STb, SLb, PP, PN, CELL, MASK, CAP, M);
                    K.k_grit_spheres.dispatch(NG, GR, GSP, NG, t1, 0.5);
                    cut(cg);
                });
                pend = gen; gen = 1 - gen;
                stats.recMs += perf.now() - jobT0;
                jobSnap = free;
                physT += k * STEP;
            }
        }
    }

    return {
        node, pieceNodes, gritNode, dustNode, stats, X: Xb, R: Rb, E: Eb, PF, NC, M, GR, NG,
        GR, GN, DU,   // (the grit's grains, its dust's puffs, and how many of each were ever thrown: for measuring)
        shock,   // (what holds and what the ground's shaking breaks: for tuning)
        OV,   // (neighbours, contacts, pairs dropped for want of room, ever: for measuring)
        BS,   // (the breaks by mode, their pieces by mode, the breaks by size, ever: for measuring)
        DS,   // (D's floats a body: its last substep's push, the step's hardest blow, and at 20 how deep it was into what it touches)
        GA, AJN, LD, DIST,   // (each piece's area on the ground, the pieces it shares faces with, its load and steps to the ground: for measuring)
        CC, CT, D: Db, NN, PV, PP, PN,   // (each body's contacts, last correction, shape and wear: for measuring)
        /** An asteroid's strike at `position` ([x, y, z], on the ground): `crater` m across the
         *  hole it leaves (what is in it is gone), `blast` m out to which it throws what stands,
         *  at up to `speed` m/s, and a `shock` ({speed: m/s, amp: m of lift at 1 km, per: s a
         *  swell, wake: m of lift that wakes}) out across the ground. */
        impact({ position: p, crater = 300, blast = 1200, speed = 120, shock: sk = {} }) {
            shown();
            // (Heard: a blast as big as its crater, at the strike, sound.js.)
            heard.push(Float32Array.of(p[0], p[1], p[2], crater, 2, speed, 1));
            // Each building standing where it was built, out in the blast where it is thrown at
            // FOUND_V m/s or more: its foundation, if it stands on the ground, left standing in a
            // slot of the pool (blast.bk's k_found), what was over it thrown (k_impact); and,
            // thrown with a break's worth or more, what is over it cut into chunks, more the
            // harder it is thrown, made as the front reaches it (k_shatter). Picked and cut on the
            // GPU (k_blast_found, k_blast_chunks: their counts in BL), the slots the pool's next
            // (k_take_blast). Room made first: the pool made dense, and past 40% of it live, the
            // rubble buried deepest let go (compact()); the room what is past its count then, on the
            // GPU, less a margin for the breaks of the frames between (k_blast_room). (As last
            // read back, less twice that margin, a second meteor found none and threw its
            // buildings whole.)
            const r0 = crater / 2;
            between(() => {
                // (The generation cut and not yet placed, placed first: its slots are below
                // these.)
                if (!front) compact(0.4, 62);
                else if (pend >= 0) { spawn(pend, physT); pend = -1; }
                BL.write(zero4);
                K.k_blast_room.dispatch(1, CNT, BL, NC, EVC * PMAX);
                K.k_blast_found.dispatch(M, Xb, MOVED, GRND, FLb, BL, M, p[0], p[2], r0, blast, speed);
                K.k_blast_chunks.dispatch(M, Xb, Eb, MOVED, GRND, CLb, BL, Rb, buildings.masses, M, DENSITY, p[0], p[2], r0, blast, speed);
                K.k_blast_clamp.dispatch(1, BL);
                K.k_take_blast.dispatch(1, CNT, IMP, BL, NC);
                K.k_placed.dispatch(1, IMP, PLC);
                // (The foundations cut off and the chunks held before the blast throws, which
                // passes over the foundations' slots and does not ask the chunks' breaks.)
                K.k_found.dispatch(M, FLb, Xb, Eb, Rb, GA, PF, PAR, CHF, MOVED, FRQ, PV, PP, PL, PFC, PN, PT, IMP, BL, M, M, DENSITY);
                K.k_hold.dispatch(NC, CLb, FRQ, BL, NC);
                // (Drawn as they now are: the buildings over their foundations, and the
                // foundations.)
                K.k_groups.dispatch(1, IMP, GS, LS, 1, 2);
                for (const s of SNAP) {
                    K.k_snap.dispatch(M, Xb, s, 0, M);
                    K.k_snap_new.dispatchCounted(GS, 0, NC, Xb, s, IMP, M);
                }
                // (The blast's front, out from the strike at FRONT m/s: each step's steps throw
                // what it reaches, the buildings it throws hard cut into chunks as it does.)
                front = { p, r0, r1: blast, speed, at: 0 };
                K.k_crater.dispatch([HN, HN], HF, hox, hoz, HC, HN, p[0], p[2], crater / 2, crater * 0.2);
                Object.assign(shock, { x: p[0], z: p[2], speed: 1000, amp: 1.5, per: 1.2 }, sk, { t: 0 });
                blRead = BL.readLater(0, 16);
            });
            live = true;
            // (The crater as the ground's shader takes it: crater.bk's x, z, radius, depth; and
            // `wrecked`, out to where k_impact throws what stands at 15 m/s: nothing on the
            // ground within it, a car or a road, is left as it was.)
            const wrecked = blast - Math.sqrt(Math.min(1, 15 / speed)) * (blast - r0);
            return { x: p[0], z: p[2], radius: r0, depth: crater * 0.2, wrecked, blast, speed, front: FRONT };
        },
        /** A shot striking at `position` along `dir` (a unit vector): what stands within
         *  `reach` m of it broken there, what is next to where it goes in thrown on along `dir`
         *  at up to `speed` m/s, and what that held up let fall. */
        shot({ position: p, dir, reach = 12, speed = 40 }) {
            shown();
            between(() => K.k_shot.dispatch(N, Xb, Eb, PP, PN, FRQ, FQ[fl], FQN[fl], N, M, ASKS,
                                            p[0], p[1], p[2], dir[0], dir[1], dir[2], reach, speed));
            live = true;
        },
        /** A ball of `mass` kg and `radius` m at `position`, moving at `velocity`, a body of the
         *  wreck's own from now (a cube of the ball's volume: it strikes, rolls and comes to rest as
         *  the pieces do, and breaks what it strikes hard, itself never broken). Its number, for
         *  ballPose; NBALL at most live, the oldest's number taken again past that. */
        ball({ position: p, velocity: v, mass, radius }) {
            shown();
            const id = nBall++ % NBALL;

            between(() => K.k_ball_drop.dispatch(NC, Xb, Eb, PF, PLC, M, id));
            between(() => K.k_ball.dispatch(1, Xb, Eb, Rb, GA, PF, PAR, CHF, MOVED, FRQ, AJN, PV, PP, PL, PFC, PN, PT, CNT, PLC, BA, NC, M, id,
                                            p[0], p[1], p[2], v[0], v[1], v[2], mass, radius));
            refresh = true;
            live = true;
            return id;
        },
        /** Ball `id`'s pose as last drawn: [x, y, z, state (-1 gone or not yet placed), qx, qy, qz, qw]. */
        ballPose(id) {
            // (Carried on by its velocity to the frame's time: read back a frame or two late, at
            // the newer snapshot's, it ran up to a job ahead of or behind the pieces about it.)
            const r = ballRaw, o = 12 * id, dt = Math.min(Math.max(drawT - ballT, -0.1), 0.1);
            for (let k = 0; k < 8; k++) ballOut[k] = r[o + k];
            if (r[o + 3] >= 0) for (let k = 0; k < 3; k++) ballOut[k] += r[o + 8 + k] * dt;
            return ballOut;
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
            // (The city's still walls cache their shadows: told when their masses changed, which
            // is only when one is taken down (k_tally), a frame or two late. Told every frame
            // anything was awake, the whole city redrew its shadow pages for a far piece rocking.)
            // (Told every 5th frame at most: an edit on 4 frames running is a move, and as a
            // meteor's blast took buildings down every frame, the whole city's walls and roofs
            // were drawn into the sun's moving cascades a frame, 6-11 ms. A mass taken waits
            // frames in the walls, its body drawn standing where it stood.)
            if (tkNew && ++tkFrames >= 5) { buildings.rebind?.(); tkNew = false; tkFrames = 0; }
            else if (!tkNew) tkFrames = 4;
        },
        setNight(n) { for (const d of drawNodes) d.setShaderUniform("night", n); },
        /** The windows the last two impacts' air blasts broke, as the buildings' (building_render.js setGlass). */
        setGlass(g) { for (const d of drawNodes) glassUniforms(d, g); },
        /** What was heard since the last call (sound.js): [x, y, z, radius, kind, how hard, weight] each. */
        takeSounds() { const h = heard; heard = []; return h; },
        destroy() { for (const n of drawNodes) n.destroy?.(); gritNode.destroy?.(); dustNode.destroy?.(); },
    };
}
