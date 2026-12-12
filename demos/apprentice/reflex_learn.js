// reflex_learn.js — Standalone 60 Hz SMT-verified Reflex LM + GPU .bk rollout
// scoring + online zero-disk DAgger micro-training for Apprentice.
//
// Uses zero external weight downloads: initializes a compact byte-level BPE
// micro-reflex checkpoint inside bro.app.cacheDir via bro.lm.initReflexCheckpoint,
// compiles a multi-statement JS safety invariant into Brass bitvector-SMT via
// bro.lm.createVerifiedValidator, scores 9 discrete arena moves with GPU rollout
// fusion via LMReflexModel.scoreCandidates, and updates weights directly on GPU
// (zero disk I/O) via LMReflexTrainer.syncToModel.

const DIRS = [
    [0, 0],
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
];

export const CANDIDATES = DIRS.map(([dx, dz]) => {
    const len = Math.hypot(dx, dz) || 1;
    return { dx, dz, ux: dx / len, uz: dz / len };
});

export const CAND_STRINGS = CANDIDATES.map((c) => ` act dx=${c.dx} dz=${c.dz} ->`);

/**
 * Multi-statement JS safety invariant lowered via bronze::check into Brass SMT:
 *   1. Never step past the inner arena wall safety margin [-13, 13].
 *   2. When low HP (<= 30%) and a foe is within 2.2 m (distDm <= 22), never step
 *      directly toward the foe (closing > 0).
 */
export function safetyInvariant(cfg) {
    let nx = cfg.x + cfg.dx;
    let nz = cfg.z + cfg.dz;
    if (nx < -13 || nx > 13 || nz < -13 || nz > 13) {
        return false;
    }
    let closing = cfg.dx * cfg.foeDx + cfg.dz * cfg.foeDz;
    if (cfg.hpPct <= 30 && cfg.distDm <= 22 && closing > 0) {
        return false;
    }
    return true;
}

export function reflexAvailable() {
    return Boolean(
        typeof bro !== 'undefined' &&
        bro?.lm?.initReflexCheckpoint &&
        bro?.lm?.loadReflex &&
        bro?.lm?.loadReflexTrainer &&
        bro?.lm?.createVerifiedValidator &&
        bro?.tensor?.createSharedBuffer &&
        bro?.kernel?.compile
    );
}

const ROLLOUT_BK = `
@kernel @grid(1)
pub fn score_arena_rollouts(
    g: grid<1>,
    actions: read_store<f32, 1>,
    scores_out: write_store<f32, 1>,
    n: i32,
    hx: f32,
    hz: f32,
    fx: f32,
    fz: f32,
    pref_dist: f32
) {
    let i: i32 = g.x();
    if i >= n { return; }
    let ux: f32 = actions[i * 2 + 0];
    let uz: f32 = actions[i * 2 + 1];
    let nx: f32 = hx + ux * 0.85;
    let nz: f32 = hz + uz * 0.85;
    let ex: f32 = fx - nx;
    let ez: f32 = fz - nz;
    let dist: f32 = sqrt(ex * ex + ez * ez + 1.0e-4);
    let dist_err: f32 = abs(dist - pref_dist);
    let wall_x: f32 = max(0.0, abs(nx) - 11.5);
    let wall_z: f32 = max(0.0, abs(nz) - 11.5);
    scores_out[i] = -0.35 * dist_err - 1.2 * (wall_x + wall_z);
}
`;

function clampInt(v, lo, hi) {
    const r = Math.round(v);
    return r < lo ? lo : (r > hi ? hi : r);
}

function quantizePrompt(hp, dist, crowd, dx, dz) {
    const h = hp < 0.35 ? 'low' : hp < 0.7 ? 'mid' : 'hi';
    const d = dist < 2.5 ? 'near' : dist < 6.0 ? 'mid' : 'far';
    const c = crowd >= 3 ? 'mob' : 'few';
    const qx = dx > 0.35 ? 1 : dx < -0.35 ? -1 : 0;
    const qz = dz > 0.35 ? 1 : dz < -0.35 ? -1 : 0;
    return `skirmish hp=${h} dist=${d} crowd=${c} foe=${qx},${qz}`;
}

function nearestCandidateIndex(mx, mz) {
    const len = Math.hypot(mx, mz);
    if (len < 0.15) return 0;
    const ux = mx / len, uz = mz / len;
    let best = 0, bestDot = -2;
    for (let i = 1; i < CANDIDATES.length; i++) {
        const dot = CANDIDATES[i].ux * ux + CANDIDATES[i].uz * uz;
        if (dot > bestDot) { bestDot = dot; best = i; }
    }
    return best;
}

export function createReflexApprentice() {
    if (!reflexAvailable()) {
        throw new Error('Verified Reflex LM / SMT / SharedBuffer APIs unavailable');
    }
    bro.tensor.init?.();
    const baseDir = (bro.app && bro.app.cacheDir) ? bro.app.cacheDir : '/tmp';
    const ckptDir = `${baseDir}/apprentice_reflex_ckpt`;
    bro.lm.initReflexCheckpoint(ckptDir, {
        hidden: 64,
        intermediate: 128,
        layers: 2,
        heads: 4,
        pleBuckets: 128,
        seed: 1337,
    });
    const { model, tokenizer } = bro.lm.loadReflex(ckptDir);
    if (model.setCacheSlots) model.setCacheSlots(8);
    const { trainer } = bro.lm.loadReflexTrainer(ckptDir, { lr: 4e-3, labelSmoothing: 0.0 });

    const validator = bro.lm.createVerifiedValidator(safetyInvariant, {
        fields: {
            x: { type: 'int', min: -14, max: 14 },
            z: { type: 'int', min: -14, max: 14 },
            hpPct: { type: 'int', min: 0, max: 100 },
            foeDx: { type: 'int', min: -1, max: 1 },
            foeDz: { type: 'int', min: -1, max: 1 },
            distDm: { type: 'int', min: 0, max: 999 },
            dx: { type: 'int', min: -1, max: 1 },
            dz: { type: 'int', min: -1, max: 1 },
        },
    });

    const rolloutMod = bro.kernel.compile(ROLLOUT_BK, { file: 'apprentice_rollout.bk' });
    const rolloutKernel = rolloutMod.kernel('score_arena_rollouts');
    const actBuf = bro.kernel.createBuffer(CANDIDATES.length * 2 * 4);
    const actF32 = new Float32Array(CANDIDATES.length * 2);
    for (let i = 0; i < CANDIDATES.length; i++) {
        actF32[i * 2 + 0] = CANDIDATES[i].ux;
        actF32[i * 2 + 1] = CANDIDATES[i].uz;
    }
    actBuf.write(actF32);
    const rolloutShared = bro.tensor.createSharedBuffer(CANDIDATES.length, 1, 'f32');

    return {
        ckptDir,
        model,
        tokenizer,
        trainer,
        validator,
        rolloutKernel,
        actBuf,
        rolloutShared,
        stats: { ticks: 0, smtBlocked: 0, violations: 0, lastPrefixHit: 0 },
    };
}

/**
 * Online GPU DAgger micro-training over recorded teacher moments + in-place
 * zero-disk GPU D2D syncToModel(model).
 */
export function fitReflexDagger(reflex, packed, { steps = 28 } = {}) {
    const { trainer, model } = reflex;
    const n = packed.n;
    const rows = packed.rows;

    let distSum = 0;
    for (let i = 0; i < n; i++) distSum += rows[i * 9 + 1];
    const preferredDist = Math.max(1.2, Math.min(9.0, distSum / Math.max(1, n)));

    // Deduplicate quantized teacher states into a clean, balanced DAgger batch
    const seen = new Map();
    const stride = Math.max(1, Math.floor(n / 48));
    for (let i = 0; i < n && seen.size < 12; i += stride) {
        const o = i * 9;
        const prompt = quantizePrompt(rows[o + 0], rows[o + 1], rows[o + 2], rows[o + 3], rows[o + 4]);
        const bestIdx = nearestCandidateIndex(rows[o + 7], rows[o + 8]);
        if (!seen.has(prompt)) seen.set(prompt, bestIdx);
    }

    const examples = [];
    for (const [prompt, bestIdx] of seen.entries()) {
        examples.push({ prompt: prompt + CAND_STRINGS[bestIdx], target: ' yes' });
        const opp = bestIdx === 0 ? 1 : (bestIdx % 2 === 1 ? bestIdx + 1 : bestIdx - 1);
        const alt = (bestIdx + 3) % CANDIDATES.length;
        examples.push({ prompt: prompt + CAND_STRINGS[opp], target: ' no' });
        if (alt !== bestIdx && alt !== opp) {
            examples.push({ prompt: prompt + CAND_STRINGS[alt], target: ' no' });
        }
    }

    const t0 = Date.now();
    let initialLoss = 0;
    let finalLoss = 0;
    for (let s = 0; s < steps; s++) {
        const m = trainer.trainStep(examples);
        if (s === 0) initialLoss = m.loss;
        finalLoss = m.loss;
    }
    const synced = trainer.syncToModel(model);
    const ms = Date.now() - t0;
    return { initialLoss, finalLoss, preferredDist, synced, examples: examples.length, steps, ms };
}

/** Live SMT-masked + GPU-rollout-fused Reflex policy for arena.step(arena, policy). */
export function reflexPolicy(reflex, fitInfo) {
    const { model, validator, rolloutKernel, actBuf, rolloutShared } = reflex;
    const prefDist = fitInfo?.preferredDist ?? 4.0;
    reflex.stats = { ticks: 0, smtBlocked: 0, violations: 0, lastPrefixHit: 0 };

    return () => (obs, arena) => {
        if (!obs.foe) return [0, 0];
        const hx = arena?.hero ? arena.hero.x : 0;
        const hz = arena?.hero ? arena.hero.z : 0;
        const fx = obs.foe ? obs.foe.x : (hx + obs.dx * obs.dist);
        const fz = obs.foe ? obs.foe.z : (hz + obs.dz * obs.dist);

        const st = {
            x: clampInt(hx, -14, 14),
            z: clampInt(hz, -14, 14),
            hpPct: clampInt(obs.hp * 100, 0, 100),
            foeDx: clampInt(obs.dx, -1, 1),
            foeDz: clampInt(obs.dz, -1, 1),
            distDm: clampInt(obs.dist * 10, 0, 999),
        };

        const validMask = validator.filterCandidates(st, CANDIDATES);
        let blocked = 0;
        for (let i = 0; i < validMask.length; i++) if (!validMask[i]) blocked++;
        reflex.stats.smtBlocked += blocked;

        rolloutKernel.dispatch([CANDIDATES.length], actBuf, rolloutShared.buffer, CANDIDATES.length, hx, hz, fx, fz, prefDist);
        rolloutShared.syncToTensor?.();

        const prompt = quantizePrompt(obs.hp, obs.dist, obs.crowd, obs.dx, obs.dz);
        const scored = model.scoreCandidates(prompt, CAND_STRINGS, {
            validMask,
            rolloutScores: rolloutShared.tensor,
            rolloutWeight: 0.4,
        });
        reflex.stats.ticks++;
        reflex.stats.lastPrefixHit = model.lastPrefixHit || 0;

        if (scored.bestIndex < 0) return [0, 0];
        const chosen = CANDIDATES[scored.bestIndex];
        if (!safetyInvariant({ ...st, dx: chosen.dx, dz: chosen.dz })) {
            reflex.stats.violations++;
        }
        return [chosen.ux, chosen.uz];
    };
}
