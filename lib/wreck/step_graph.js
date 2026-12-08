// Recorded bro.kernel.record() GPU command graphs for lib/wreck/solver.js.
// Pre-validates KernelBuffers, Vulkan hazard accesses, and push constants once
// at wreck init so each physics step replays in a few C++ graph calls with
// zero-allocation scalar updates (`graph.set(...)`).

export function createStepGraphs(ctx) {
    if (typeof bro?.kernel?.record !== 'function') return null;

    const {
        K, LS, N, M, NC, TBL, NT, CELL, MASK, CAP, PAIRS, SUB, STEP, EVERY,
        PASSES, ROUNDS, ASKS, EVC, PMAX, NG, ND, GCAP, GRIT, DENSITY, BRK_M,
        SEAT, GRND, HF, hox, hoz, HC, HN, span,
        Xb, X0b, Eb, Rb, Db, MOVED, FRQ, GRT, AN, TRAP, BB, Cb, STb, FILLb, SLb, TOT, OV,
        NB, NN, PC, GP, CT, CC, AW, AC, G1, GT,
        PV, PP, PL, PFC, PN, PT, AJN, AJF, GA, PF, PAR, CHF, DIST, LD,
        FXM, FXL, FXN, GF, GE, GS, GU, PLC,
        SC, EV, EVV, CG, PR, FQ, FQN,
        GR, GN, DU, GDL, GDN, GG, GSP, DS, BS,
        SNAP, SPH, SPHP, SPHS, TAL, TK, TKCAP,
        buildings, zero4, talZero,
    } = ctx;

    const h = STEP / SUB;

    // 1. Support solve graphs (3 phase variants: 0=reset, 1=mid, 2=judge).
    const makeSupport = (mode) => bro.kernel.record((rec) => {
        const sv = rec.scalar('sv', 2.5);
        const sh = rec.scalar('sh', 3.0);
        const rack = rec.scalar('rack', 1.0);
        const sx = rec.scalar('sx', 0.0);
        const sz = rec.scalar('sz', 0.0);
        const sspeed = rec.scalar('sspeed', 1.0);
        const samp = rec.scalar('samp', 0.0);
        const sper = rec.scalar('sper', 1.0);
        const st = rec.scalar('st', -1.0);

        K.k_groups.dispatch(1, PLC, GU, LS, 1, 0);
        K.k_bonds.dispatchCounted(GU, 0, NC, Xb, Eb, Rb, PF, GA, AJN, AJF, PLC, LD, M, DENSITY,
                                  sv, sh, rack, sx, sz, sspeed, samp, sper, st);
        if (mode === 0) K.k_dist_reset.dispatchCounted(GU, 0, NC, Xb, PF, GA, PLC, DIST, M);
        for (let k = 0; k < PASSES; k++) {
            K.k_dist_pass.dispatchCounted(GU, 0, NC, Xb, PF, AJN, PLC, DIST, M);
            K.k_load_pass.dispatchCounted(GU, 0, NC, Xb, PF, GA, AJN, AJF, PLC, LD, M);
        }
        if (mode === 2) K.k_dist_judge.dispatchCounted(GU, 0, NC, Xb, PF, PLC, DIST, M);
    });
    const supportGraphs = [makeSupport(0), makeSupport(1), makeSupport(2)];
    const supportSingle = ROUNDS === 1 ? bro.kernel.record((rec) => {
        const sv = rec.scalar('sv', 2.5);
        const sh = rec.scalar('sh', 3.0);
        const rack = rec.scalar('rack', 1.0);
        const sx = rec.scalar('sx', 0.0);
        const sz = rec.scalar('sz', 0.0);
        const sspeed = rec.scalar('sspeed', 1.0);
        const samp = rec.scalar('samp', 0.0);
        const sper = rec.scalar('sper', 1.0);
        const st = rec.scalar('st', -1.0);

        K.k_groups.dispatch(1, PLC, GU, LS, 1, 0);
        K.k_bonds.dispatchCounted(GU, 0, NC, Xb, Eb, Rb, PF, GA, AJN, AJF, PLC, LD, M, DENSITY,
                                  sv, sh, rack, sx, sz, sspeed, samp, sper, st);
        K.k_dist_reset.dispatchCounted(GU, 0, NC, Xb, PF, GA, PLC, DIST, M);
        for (let k = 0; k < PASSES; k++) {
            K.k_dist_pass.dispatchCounted(GU, 0, NC, Xb, PF, AJN, PLC, DIST, M);
            K.k_load_pass.dispatchCounted(GU, 0, NC, Xb, PF, GA, AJN, AJF, PLC, LD, M);
        }
        K.k_dist_judge.dispatchCounted(GU, 0, NC, Xb, PF, PLC, DIST, M);
    }) : null;

    // 2. Awake list graph (3 commands -> 1).
    const listGraph = bro.kernel.record(() => {
        AC.write(zero4);
        K.k_list.dispatch(N, Xb, AW, AC, N);
        K.k_groups.dispatch(1, AC, G1, LS, 1, 0);
    });

    // 3. Broadphase + narrowphase graph per ask-list slot sq in {0, 1} (14 commands -> 1).
    const broadGraphs = [0, 1].map((sqIdx) => bro.kernel.record(() => {
        K.k_clear.dispatch(TBL, Cb, TBL);
        K.k_clear.dispatch(TBL, FILLb, TBL);
        TOT.write(zero4);
        K.k_count.dispatch(N * NT, Xb, Eb, BB, Cb, N, CELL, MASK, 0.1, span);
        K.k_ranges.dispatch(TBL, Cb, STb, TOT, TBL);
        K.k_fill.dispatch(N * NT, Xb, BB, STb, FILLb, SLb, N, CELL, MASK, CAP);
        K.k_support.dispatch(N, Xb, Eb, Rb, BB, Cb, STb, SLb, PF, GA, MOVED, GRND, HF, hox, hoz, HC, HN, N, M, CELL, MASK, CAP, AN);
        K.k_near_reset.dispatchCounted(G1, 0, N, NN, AW, AC);
        K.k_groups.dispatch(1, AC, GT, LS, NT, 0);
        PC.write(zero4);
        K.k_near.dispatchCounted(GT, 0, N * NT, Xb, Eb, BB, Cb, STb, SLb, NB, NN, PC, OV, AW, AC, CELL, MASK, CAP, PAIRS, 0.1, span);
        K.k_clear.dispatch(2 * N + 1, CC, 2 * N + 1);
        K.k_groups.dispatch(1, PC, GP, LS, 1, 0);
        K.k_narrow.dispatchCounted(GP, 0, PAIRS, Xb, Eb, NB, PC, CT, CC, OV, PV, PP, PL, PFC, PN, PF, PAR,
                                   FRQ, FQ[sqIdx], FQN[sqIdx], ASKS, M, EVERY * STEP, PAIRS, N);
    }));

    // 4. Predict + SUB*(contact + integrate) + blow graph per sq in {0, 1}.
    const solveGraphs = [0, 1].map((sqIdx) => bro.kernel.record((rec) => {
        const sx = rec.scalar('sx', 0.0);
        const sz = rec.scalar('sz', 0.0);
        const sspeed = rec.scalar('sspeed', 1.0);
        const samp = rec.scalar('samp', 0.0);
        const sper = rec.scalar('sper', 1.0);
        const room = rec.scalar('room', NC);
        K.k_predict.dispatchCounted(G1, 0, N, Xb, X0b, AW, AC, h);
        for (let s = 0; s < SUB; s++) {
            const stS = rec.scalar('st' + s, -1.0);
            K.k_contact.dispatchCounted(G1, 0, N, Xb, X0b, Eb, CT, CC, Db, HF, hox, hoz, HC, HN,
                                        sx, sz, sspeed, samp, sper, AW, AC, h, stS, PV, PN, PP, SEAT, M, N, s === 0 ? 1 : 0);
            K.k_integrate.dispatchCounted(G1, 0, N, Xb, X0b, Eb, Db, AW, AC, AN, TRAP, h, s === SUB - 1 ? 1 : 0, STEP);
        }
        K.k_blow.dispatchCounted(G1, 0, N, Xb, Eb, Db, AW, AC, FRQ, FQ[sqIdx], FQN[sqIdx], ASKS, DS, BRK_M, STEP, room,
                                 GDL, GDN, PF, GRT, GCAP, M);
    }));

    // 5. Spawn graph per generation g in {0, 1} (13 commands -> 1).
    const spawnGraphs = [0, 1].map((g) => bro.kernel.record((rec) => {
        const S = SC[g];
        const t = rec.scalar('t', 0.0);
        K.k_groups.dispatch(1, CG[g], GE, LS, 1, 3);
        K.k_groups.dispatch(1, CG[g], GS, LS, 1, 2);
        K.k_ev_check.dispatchCounted(GE, 0, EVC, EV[g], Xb, PF, FRQ, EVV, CG[g], M);
        K.k_spawn.dispatchCounted(GS, 0, EVC * PMAX, PR, EV[g], EVV, Xb, Eb, Rb, GA, PF, PAR, CHF, MOVED, FRQ, AJN, AJF, buildings.masses,
                                  CG[g], S.V, S.P, S.L, S.FC, S.N, PV, PP, PL, PFC, PN, PT, M, DENSITY);
        for (const s of SNAP) K.k_snap_new.dispatchCounted(GS, 0, EVC * PMAX, Xb, s, CG[g], M);
        FXN.write(zero4);
        K.k_ev_done.dispatchCounted(GE, 0, EVC, EV[g], EVV, Xb, CHF, FRQ, AJN, FXM, FXL, FXN, CG[g], M);
        K.k_grit_emit.dispatchCounted(GE, 0, EVC, EV[g], EVV, CG[g], Xb, GR, GN, DU, NG, ND, t, GRIT);
        K.k_groups.dispatch(1, FXN, GF, LS, 1, 0);
        K.k_adj_fix.dispatchCounted(GF, 0, NC, Xb, Rb, AJN, AJF, PF, PAR, CHF, FXM, FXL, FXN, M);
        K.k_placed.dispatch(1, CG[g], PLC);
    }));

    // 6. Job tail graph per snapshot slot free in {0..3} (5 commands -> 1).
    const tailGraphs = SNAP.map((snapBuf) => bro.kernel.record((rec) => {
        const t1 = rec.scalar('t1', 0.0);
        K.k_groups.dispatch(1, GDN, GG, K.k_grit_grind.localSize, 1, 0);
        K.k_grit_grind.dispatchCounted(GG, 0, GCAP, GDL, GDN, Xb, GR, GN, BS, DU, GCAP, NG, ND, t1, GRIT);
        K.k_snap.dispatch(N, Xb, snapBuf, 0, N);
        K.k_grit_step.dispatch(NG, GR, HF, hox, hoz, HC, HN, NG, t1, Xb, Eb, BB, Cb, STb, SLb, PP, PN, CELL, MASK, CAP, M);
        K.k_grit_spheres.dispatch(NG, GR, GSP, NG, t1, 0.5);
    }));

    // 7. Tally graph (3 commands -> 1).
    const tallyGraph = bro.kernel.record(() => {
        TAL.write(talZero);
        K.k_tally.dispatch(N, Xb, Rb, MOVED, SPH, SPHP, TAL, buildings.masses, CC, NN, TK, TKCAP, N, M, Db);
        K.k_sph_split.dispatch(NC, SPHP, PN, SPHS[0], SPHS[1], SPHS[2], NC);
    });

    const all = [
        ...supportGraphs, ...(supportSingle ? [supportSingle] : []),
        listGraph, ...broadGraphs, ...solveGraphs, ...spawnGraphs, ...tailGraphs, tallyGraph,
    ];

    return {
        runSupport(phase, shock) {
            const g = supportSingle ?? supportGraphs[phase === 0 ? 0 : (phase === ROUNDS - 1 ? 2 : 1)];
            g.set('sv', shock.sv).set('sh', shock.sh).set('rack', shock.rack)
             .set('sx', shock.x).set('sz', shock.z).set('sspeed', shock.speed)
             .set('samp', shock.amp).set('sper', shock.per).set('st', shock.t).run();
        },
        runList() { listGraph.run(); },
        runBroad(sqIdx) { broadGraphs[sqIdx].run(); },
        runSolve(sqIdx, shock, room) {
            const g = solveGraphs[sqIdx];
            g.set('sx', shock.x).set('sz', shock.z).set('sspeed', shock.speed)
             .set('samp', shock.amp).set('sper', shock.per).set('room', room);
            for (let s = 0; s < SUB; s++) g.set('st' + s, shock.t + s * h);
            g.run();
        },
        runSpawn(gIdx, t) { spawnGraphs[gIdx].set('t', t).run(); },
        runTail(freeIdx, t1) { tailGraphs[freeIdx].set('t1', t1).run(); },
        runTally() { tallyGraph.run(); },
        destroy() { for (const g of all) g.destroy?.(); },
    };
}
