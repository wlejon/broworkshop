// officer_worker.js — Dedicated background Web Worker for all 6 Qwen4-distilled
// Vulkan micro-reflex officers + live GPU ReflexTrainer plasticity.
// Keeps the 3D render loop completely decoupled from neural inference and training!

import {
    formatGatePrompt,
    formatCommandPrompt,
    formatQuartermasterPrompt,
    formatVanguardOrderPrompt,
    formatCriticPrompt,
    buildGrammars,
    createQuartermasterValidator,
    scoreVanguardCandidates,
} from '/app/prompts.js';

const SLIVER_NAMES = ['d0_gate', 'd2_command', 'd1_quartermaster', 'd1_scorer', 'd1_vanguard', 'd3_critic'];

const REPLAY_NAMES = [
    { north: 'Bastion North', span: 'Span Alpha', quarry: 'Quarry Cinder', citadel: 'Citadel Core' },
    { north: 'Ridge Sentinel', span: 'Bridge Crossing', quarry: 'Pit Foundry', citadel: 'Keep Bastion' },
    { north: 'Fortress Anvil', span: 'Causeway Two', quarry: 'Mine Slag', citadel: 'Depot Prime' },
    { north: 'Gate Ironwood', span: 'Archway Delta', quarry: 'Crater Basalt', citadel: 'Hub Sovereign' },
];
const REPLAY_SQUADS = [
    { a: 'Squad Ironfang', b: 'Squad Windrunner', c: 'Squad Ashbringer' },
    { a: 'Squad Stormwatch', b: 'Squad Nighthawk', c: 'Squad Hellfire' },
    { a: 'Squad Grimward', b: 'Squad Outrider', c: 'Squad Starbreaker' },
    { a: 'Squad Frostpike', b: 'Squad Skirmisher', c: 'Squad Howitzer' },
];

const state = {
    ready: false,
    weightsDir: null,
    models: {},
    toks: {},
    grammars: null,
    grammarKey: '',
};

function nowMs() {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

function ensureGrammars(names, squads) {
    const key = JSON.stringify([names, squads]);
    if (key !== state.grammarKey || !state.grammars) {
        state.grammars = buildGrammars(bro.lm, { names, squads });
        state.grammarKey = key;
    }
}

function runSliver(name, prompt, grammar, maxTok, extra) {
    const m = state.models[name];
    const tok = state.toks[name];
    const opts = { maxNewTokens: maxTok || 64, grammar, sampling: { temperature: 0 }, ...(extra || {}) };
    const t0 = nowMs();
    const ids = m.generate(tok.encode(prompt), opts);
    const ms = nowMs() - t0;
    const text = tok.decode(ids);
    return { obj: JSON.parse(text), ms, prefixHit: m.lastPrefixHit || 0 };
}

function handleInit(msg) {
    if (typeof bro === 'undefined' || !bro.lm || bro.lm.available === false || typeof bro.lm.loadReflex !== 'function') {
        self.postMessage({ type: 'init_done', ok: false, reason: 'bro.lm unavailable in worker' });
        return;
    }
    try {
        const t0 = nowMs();
        state.weightsDir = msg.weightsDir;
        ensureGrammars(msg.names, msg.squads);
        for (const name of SLIVER_NAMES) {
            const pair = bro.lm.loadReflex(msg.weightsDir + '/' + name);
            pair.model.setCacheSlots(6);
            state.models[name] = pair.model;
            state.toks[name] = pair.tokenizer;
        }
        state.ready = true;
        self.postMessage({ type: 'init_done', ok: true, loadMs: nowMs() - t0 });
    } catch (e) {
        self.postMessage({ type: 'init_done', ok: false, reason: e && e.message ? e.message : String(e) });
    }
}

function handleTick(msg) {
    if (!state.ready) {
        self.postMessage({ type: 'tick_done', seq: msg.seq, woke: false, skipped: true });
        return;
    }
    const { digest, snap, cands } = msg;
    ensureGrammars(snap.names, snap.squads);

    const gRes = runSliver('d0_gate', formatGatePrompt(digest), state.grammars.gate, 36);
    const gate = gRes.obj;
    if (!gate.wake) {
        self.postMessage({
            type: 'tick_done',
            seq: msg.seq,
            woke: false,
            gate,
            timings: { d0_gate: gRes.ms },
        });
        return;
    }

    const cmdState = {
        doctrine: snap.doctrine,
        event: gate.event,
        sector: gate.sector,
        urgency: gate.urgency,
        names: snap.names,
        depot: snap.depot,
        spanPct: snap.spanPct,
        frontAmmo: snap.frontAmmo,
        freeConvoys: snap.freeConvoys,
        history: snap.history,
        criticFault: snap.criticFault,
    };
    const cRes = runSliver('d2_command', formatCommandPrompt(cmdState), state.grammars.command, 48);
    const cmd = cRes.obj;

    const maxSpend = Math.max(20, Math.min(80, Math.floor(Math.max(20, snap.depot - cmd.reserveMin) / 5) * 5));
    const needRepair = snap.spanPct < 55 && cmd.posture !== 'bridge_denial';
    const budget = {
        maxSpend,
        freeConvoys: snap.freeConvoys,
        minAmmo: gate.event === 'ammo_starve' ? 15 : 5,
        minSteel: needRepair && maxSpend >= 25 ? 15 : 0,
    };
    const smtVal = createQuartermasterValidator(bro.lm, budget);
    const qmPrompt = formatQuartermasterPrompt({
        posture: cmd.posture,
        priority: cmd.priority,
        focus: cmd.focus,
        names: snap.names,
        maxSpend,
        freeConvoys: snap.freeConvoys,
        spanPct: snap.spanPct,
        frontAmmo: snap.frontAmmo,
        criticFault: snap.criticFault,
    });
    const qRes = runSliver('d1_quartermaster', qmPrompt, state.grammars.quartermaster, 56, { validator: smtVal });
    const qm = qRes.obj;
    const vr = smtVal.validate(qm);

    const vgState = {
        doctrine: snap.doctrine,
        posture: cmd.posture,
        event: gate.event,
        sector: gate.sector,
        focus: cmd.focus,
        squads: snap.squads,
        names: snap.names,
        spanPct: snap.spanPct,
        frontAmmo: snap.frontAmmo,
        convoyHit: snap.convoyHit,
    };
    const tSc = nowMs();
    const scRes = scoreVanguardCandidates(state.models.d1_scorer, state.toks.d1_scorer, vgState, cands);
    const scMs = nowMs() - tSc;
    const scores = cands.map((c, idx) => ({
        ...c,
        prob: scRes.scores[idx],
        margin: scRes.margins[idx],
    })).sort((a, b) => b.margin - a.margin);

    const vRes = runSliver('d1_vanguard', formatVanguardOrderPrompt(vgState), state.grammars.vanguardOrder, 48);
    const ord = vRes.obj;

    self.postMessage({
        type: 'tick_done',
        seq: msg.seq,
        woke: true,
        gate,
        cmd,
        qm,
        ord,
        scores,
        budget,
        smtValid: vr.valid,
        smtViolations: vr.violations || [],
        timings: {
            d0_gate: gRes.ms,
            d2_command: cRes.ms,
            d1_quartermaster: qRes.ms,
            d1_scorer: scMs,
            d1_vanguard: vRes.ms,
        },
    });
}

function handleCritic(msg) {
    if (!state.ready) {
        self.postMessage({ type: 'critic_done', seq: msg.seq, skipped: true });
        return;
    }
    const crRes = runSliver('d3_critic', formatCriticPrompt(msg.delta), state.grammars.critic, 36);
    self.postMessage({
        type: 'critic_done',
        seq: msg.seq,
        crit: crRes.obj,
        ms: crRes.ms,
        delta: msg.delta,
    });
}

function handleTrain(msg) {
    if (!state.ready || typeof bro.lm.loadReflexTrainer !== 'function') {
        self.postMessage({ type: 'train_done', ok: false });
        return;
    }
    const { lesson, doctrine } = msg;
    const t0 = nowMs();
    const trPair = bro.lm.loadReflexTrainer(state.weightsDir + '/d1_vanguard', { lr: 4.5e-4, weightDecay: 0.0 });
    const tr = trPair.trainer;
    const steps = 28;
    const lossHistory = [];

    const replayScenarios = [
        { sector: 'citadel', event: 'breakthrough', posture: 'fortify', squadSlot: 'a', order: 'counter_push', anchorSlot: 'citadel' },
        { sector: 'iron_quarry', event: 'ammo_starve', posture: 'surge_resupply', squadSlot: 'b', order: 'screen_convoy', anchorSlot: 'quarry' },
        { sector: 'north_pass', event: 'flank_feint', posture: 'counter_flank', squadSlot: 'b', order: 'flank_raid', anchorSlot: 'north' },
        { sector: 'north_pass', event: 'ambush', posture: 'fortify', squadSlot: 'a', order: 'hold_choke', anchorSlot: 'north' },
    ];

    for (let s = 0; s < steps; s++) {
        const batch = [];
        for (let k = 0; k < 4; k++) {
            const nm = REPLAY_NAMES[(s + k) % REPLAY_NAMES.length];
            const sq = REPLAY_SQUADS[(s * 3 + k) % REPLAY_SQUADS.length];
            const focus = lesson.sector === 'river_span' ? nm.span : (lesson.sector === 'iron_quarry' ? nm.quarry : nm.north);
            const anchor = nm[lesson.anchorSlot] || nm.north;
            batch.push({
                prompt: formatVanguardOrderPrompt({
                    doctrine,
                    posture: lesson.posture || 'fortify',
                    event: lesson.event || 'ambush',
                    sector: lesson.sector || 'river_span',
                    focus,
                    squads: sq,
                    names: nm,
                    spanPct: 72 + k * 8,
                    frontAmmo: 56 + k * 10,
                    convoyHit: false,
                }),
                target: JSON.stringify({ order: lesson.order, anchor, squad: sq[lesson.squadSlot || 'a'] }),
            });

            if (k < 2) {
                const rep = replayScenarios[(s + k) % replayScenarios.length];
                const repFocus = rep.sector === 'citadel' ? nm.citadel : (rep.sector === 'iron_quarry' ? nm.quarry : nm.north);
                batch.push({
                    prompt: formatVanguardOrderPrompt({
                        doctrine,
                        posture: rep.posture,
                        event: rep.event,
                        sector: rep.sector,
                        focus: repFocus,
                        squads: sq,
                        names: nm,
                        spanPct: 86,
                        frontAmmo: 76,
                        convoyHit: false,
                    }),
                    target: JSON.stringify({ order: rep.order, anchor: nm[rep.anchorSlot], squad: sq[rep.squadSlot] }),
                });
            }
        }
        const m = tr.trainStep(batch);
        lossHistory.push(m.loss);
        if (s % 4 === 0 || s === steps - 1) {
            self.postMessage({ type: 'train_progress', step: s + 1, steps, loss: m.loss, lossHistory: lossHistory.slice() });
        }
    }

    const updatedModel = tr.loadModel();
    updatedModel.setCacheSlots(6);
    state.models.d1_vanguard = updatedModel;

    self.postMessage({
        type: 'train_done',
        ok: true,
        lessonTitle: lesson.title || (lesson.sector + ' -> ' + lesson.order),
        trainMs: nowMs() - t0,
        lossHistory,
    });
}

self.onmessage = (e) => {
    const msg = e.data;
    if (!msg || !msg.type) return;
    try {
        if (msg.type === 'init') handleInit(msg);
        else if (msg.type === 'tick') handleTick(msg);
        else if (msg.type === 'critic') handleCritic(msg);
        else if (msg.type === 'train') handleTrain(msg);
    } catch (err) {
        self.postMessage({ type: 'error', op: msg.type, message: err && err.message ? err.message : String(err) });
    }
};
