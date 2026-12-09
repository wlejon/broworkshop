// CEGIS Forge — Neuro-Symbolic Function Synthesizer & SMT Config Validator
// Showcases bro.lm.synthesizeVerifiedFunction, bro.lm.solveWithProver, and
// bro.lm.createVerifiedValidator running in-process on the shared heap.

import { boot, ids, h, clear, stats, tabs } from '/lib/kit/index.js';
import { CHALLENGES, formatArrow, compilePlotEvaluator } from './challenges.js';
import { findQwenWeights, loadQwenProposer } from './qwen_proposer.js';
import { drawProofMap } from './proof_map.js';
import { createValidatorTab } from './validator_tab.js';

const app = boot();
const el = ids(
    'solver-badge', 'llm-badge', 'challenge-list', 'btn-custom-spec',
    'mode-guided', 'mode-qwen', 'proposer-note',
    'spec-params', 'spec-domain', 'spec-reference', 'spec-draft',
    'btn-synthesize', 'btn-reset-synth',
    'map-title', 'map-sub', 'proof-map', 'timeline-list',
    'bit-title', 'round-pills', 'bit-rows', 'bit-explain',
    'cert-banner', 'cert-title', 'cert-meta', 'cert-hash',
    'pg-expr-label', 'pg-inputs', 'pg-fn-out', 'pg-buggy-out', 'pg-ref-out', 'pg-match-badge',
    'draft-presets', 'btn-val-repair', 'btn-val-optimize', 'btn-val-generate',
    'invariants-list', 'val-sliders', 'starship-viz', 'violation-badges', 'repair-deltas',
    'val-json', 'repair-summary', 'grammar-prefix', 'grammar-probes'
);

const readouts = stats('#stats', {
    mode: 'mode',
    rounds: 'rounds',
    queries: 'SMT queries',
    elapsed: 'solve',
});

// Rounds Qwen proposes before the guided drafts take over.
const QWEN_ROUNDS = 3;

const state = {
    activeTab: 'synth',
    challengeId: CHALLENGES[0].id,
    customMode: false,
    proposerMode: 'guided', // 'guided' | 'qwen'
    qwenPath: findQwenWeights(),
    qwen: null, // the loaded proposer
    qwenLoading: false,
    qwenError: '',
    params: ['a', 'b'],
    domain: [0, 2000000000],
    reference: CHALLENGES[0].reference,
    initialDraft: CHALLENGES[0].drafts[0].expr,
    evalRef: CHALLENGES[0].evalRef,
    evalBuggy: CHALLENGES[0].evalBuggy,
    probe: Object.assign({}, CHALLENGES[0].defaults),
    lastResult: null,
    roundLog: [],
    selectedRoundIdx: 0,
    lastElapsedMs: 0,
};

let validatorCtrl = null;

function setStatus(kind, msg) {
    if (kind === 'ok') app.status.ok(msg);
    else if (kind === 'warn') app.status.warn(msg);
    else if (kind === 'err') app.status.error(msg);
    else app.status.set(msg);
}

function updateProposerUI() {
    el.modeGuided.classList.toggle('active', state.proposerMode === 'guided');
    el.modeQwen.classList.toggle('active', state.proposerMode === 'qwen');

    if (state.proposerMode === 'qwen') {
        if (state.qwen) {
            el.llmBadge.textContent = 'Proposer: Qwen3-0.6B + CEGIS';
            el.llmBadge.className = 'k-badge ok';
            el.proposerNote.textContent =
                'Qwen3-0.6B proposes the first ' + QWEN_ROUNDS + ' rounds from the counterexamples so far, ' +
                'its output held to the verifier\'s expression grammar; the guided drafts take over if it has not converged.';
        } else if (state.qwenLoading) {
            el.llmBadge.textContent = 'Proposer: loading Qwen3-0.6B…';
            el.llmBadge.className = 'k-badge';
            el.proposerNote.textContent = 'Loading ' + state.qwenPath + ' on a worker thread.';
        } else {
            el.llmBadge.textContent = 'Proposer: Guided Fallback';
            el.llmBadge.className = 'k-badge warn';
            el.proposerNote.textContent = state.qwenError
                ? 'Qwen3-0.6B failed to load (' + state.qwenError + '); using the guided drafts.'
                : 'No Qwen3-0.6B GGUF found (brolm/weights/Qwen3-0.6B-GGUF, or set BRO_WEIGHTS); using the guided drafts.';
        }
    } else {
        el.llmBadge.textContent = 'Proposer: Guided CEGIS';
        el.llmBadge.className = 'k-badge';
        el.proposerNote.textContent =
            'Starts from buggy int32 drafts; BVSolver refutes each draft until formally proven.';
    }
}

function renderChallengeList() {
    clear(el.challengeList);
    for (const c of CHALLENGES) {
        const active = !state.customMode && state.challengeId === c.id;
        const btn = h('button.challenge-card' + (active ? '.active' : ''), {
            id: 'chal-' + c.id,
            dataset: { challenge: c.id },
        },
            h('div.challenge-card-top', null,
                h('span.challenge-card-title', null, c.title),
                h('span.challenge-card-tag', null, c.tag)
            ),
            h('span.challenge-card-expr', null, c.drafts[0].expr + '  →  ' + c.reference)
        );
        btn.addEventListener('click', () => {
            selectChallenge(c.id, true);
        });
        el.challengeList.appendChild(btn);
    }
    el.btnCustomSpec.classList.toggle('active', state.customMode);
}

function parseSpecInputs() {
    const rawParams = el.specParams.value
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^[A-Za-z_]\w*$/.test(s));
    const params = rawParams.length > 0 ? rawParams.slice(0, 3) : ['x'];

    const domParts = el.specDomain.value.split(',').map((s) => parseInt(s.trim(), 10));
    let lo = Number.isFinite(domParts[0]) ? domParts[0] : -1000;
    let hi = Number.isFinite(domParts[1]) ? domParts[1] : 1000;
    if (lo > hi) { const t = lo; lo = hi; hi = t; }
    if (lo === hi) hi = lo + 10;

    const reference = el.specReference.value.trim() || params[0];
    const initialDraft = el.specDraft.value.trim() || params[0];
    return { params, domain: [lo, hi], reference, initialDraft };
}

function getActiveChallenge() {
    if (state.customMode) return null;
    return CHALLENGES.find((c) => c.id === state.challengeId) || CHALLENGES[0];
}

function selectChallenge(id, autoRun) {
    const c = CHALLENGES.find((ch) => ch.id === id) || CHALLENGES[0];
    state.customMode = false;
    state.challengeId = c.id;
    state.params = c.params.slice();
    state.domain = c.domain.slice();
    state.reference = c.reference;
    state.initialDraft = c.drafts[0].expr;
    state.evalRef = c.evalRef;
    state.evalBuggy = c.evalBuggy;
    state.probe = Object.assign({}, c.defaults);

    el.specParams.value = c.params.join(', ');
    el.specDomain.value = `${c.domain[0]}, ${c.domain[1]}`;
    el.specReference.value = c.reference;
    el.specDraft.value = c.drafts[0].expr;
    el.mapTitle.textContent = `${c.title} — Proof Map`;
    el.mapSub.textContent = c.summary;

    renderChallengeList();
    buildPlayground();
    if (autoRun) runSynthesis();
    else renderProofState();
}

function enableCustomSpec() {
    state.customMode = true;
    renderChallengeList();
    el.mapTitle.textContent = 'Custom Bitvector Spec — Proof Map';
    el.mapSub.textContent = 'Edit params, domain, reference, and initial buggy draft, then Synthesize & Prove.';
    setStatus('ok', 'Custom Spec mode active — edit fields and click Synthesize & Prove');
}

function runSynthesis() {
    if (!bro.lm || typeof bro.lm.synthesizeVerifiedFunction !== 'function') {
        setStatus('err', 'bro.lm.synthesizeVerifiedFunction unavailable in this build');
        return null;
    }

    const parsed = parseSpecInputs();
    state.params = parsed.params;
    state.domain = parsed.domain;
    state.reference = parsed.reference;
    state.initialDraft = parsed.initialDraft;

    const activeChal = getActiveChallenge();
    const isPresetUnedited = !!(
        activeChal &&
        parsed.reference === activeChal.reference &&
        parsed.initialDraft === activeChal.drafts[0].expr &&
        parsed.params.join(',') === activeChal.params.join(',')
    );

    state.evalRef = isPresetUnedited
        ? activeChal.evalRef
        : compilePlotEvaluator(state.params, state.reference);
    state.evalBuggy = isPresetUnedited
        ? activeChal.evalBuggy
        : compilePlotEvaluator(state.params, state.initialDraft);

    // Ensure probe keys exist within domain
    for (const p of state.params) {
        if (typeof state.probe[p] !== 'number' || state.probe[p] < state.domain[0] || state.probe[p] > state.domain[1]) {
            state.probe[p] = Math.round((state.domain[0] + state.domain[1]) / 2);
        }
    }

    // Build guided draft progression
    const draftQueue = isPresetUnedited
        ? activeChal.drafts.map((d) => ({ expr: d.expr, rationale: d.rationale }))
        : [
              { expr: state.initialDraft, rationale: 'User-supplied initial draft' },
              { expr: state.reference, rationale: 'CEGIS-repaired expression matching reference spec' },
          ];

    const roundLog = [];
    const useQwen = state.proposerMode === 'qwen' && !!state.qwen;
    const task = {
        params: state.params,
        domain: state.domain,
        summary: isPresetUnedited ? activeChal.summary : '',
        reference: state.reference,
    };
    let qwenRounds = 0;
    let guidedIdx = 0;
    const t0 = performance.now();
    const wall0 = Date.now();

    const result = bro.lm.synthesizeVerifiedFunction({
        name: activeChal ? activeChal.id : 'custom_bv_fn',
        params: state.params,
        domain: state.domain,
        bitWidth: 32,
        reference: state.reference,
        maxIterations: Math.max(6, draftQueue.length + 2) + (useQwen ? QWEN_ROUNDS : 0),
        synthesizer: (counterexamples, iter) => {
            let item = null;
            if (useQwen && qwenRounds < QWEN_ROUNDS) {
                qwenRounds++;
                const tried = roundLog.map((r) => r.expr);
                const expr = state.qwen.propose(task, counterexamples, tried);
                if (expr && !tried.includes(expr)) {
                    item = {
                        expr,
                        rationale: 'Qwen3-0.6B, from ' + counterexamples.length + ' counterexample(s)',
                        proposer: 'Qwen3-0.6B',
                    };
                }
            }
            if (!item) {
                // Skip a draft a Qwen round already tried (the verifier would refute it again).
                while (guidedIdx < draftQueue.length - 1 && roundLog.some((r) => r.expr === draftQueue[guidedIdx].expr)) guidedIdx++;
                const d = draftQueue[Math.min(guidedIdx++, draftQueue.length - 1)];
                item = { expr: d.expr, rationale: d.rationale, proposer: 'Guided CEGIS' };
            }
            const arrow = formatArrow(state.params, item.expr);
            roundLog.push({
                iter: iter + 1,
                expr: item.expr,
                arrow,
                rationale: item.rationale,
                proposer: item.proposer,
                prevCexCount: counterexamples.length,
            });
            return arrow;
        },
    });

    const perfMs = performance.now() - t0;
    const elapsedMs = perfMs > 0 ? perfMs : Math.max(0.1, Date.now() - wall0);
    state.lastResult = result;
    state.roundLog = roundLog;
    state.selectedRoundIdx = 0;
    state.lastElapsedMs = elapsedMs;

    buildPlayground();
    renderProofState();

    readouts.set({
        mode: useQwen ? 'qwen/cegis' : 'guided',
        rounds: String(result.iterations),
        queries: String(result.smtQueries),
        elapsed: elapsedMs.toFixed(1) + ' ms',
    });

    if (result.verified) {
        setStatus(
            'ok',
            `PROVEN in ${result.iterations} rounds (${result.counterexamplesResolved.length} counterexample(s), ` +
            `${result.smtQueries} SMT queries, ${elapsedMs.toFixed(1)} ms)`
        );
    } else {
        setStatus('warn', 'Unverified: ' + (result.error || 'SMT solver could not prove candidate'));
    }
    return result;
}

function resetSynthesis() {
    state.lastResult = null;
    state.roundLog = [];
    state.lastElapsedMs = 0;
    renderProofState();
    setStatus('ok', 'Synthesis state cleared — click Synthesize & Prove to run BVSolver');
}

function fmtHex32(n) {
    return '0x' + ((n >>> 0).toString(16).toUpperCase().padStart(8, '0'));
}

function buildBinNode(n, highlightSign) {
    const bits = (n >>> 0).toString(2).padStart(32, '0');
    const signBit = bits[0];
    const rest = bits.slice(1, 8) + ' ' + bits.slice(8, 16) + ' ' + bits.slice(16, 24) + ' ' + bits.slice(24);
    if (!highlightSign) {
        return h('span.bit-bin', null, bits.slice(0, 8) + ' ' + bits.slice(8, 16) + ' ' + bits.slice(16, 24) + ' ' + bits.slice(24));
    }
    const cls = highlightSign === 'bad' ? 'span.bit-sign-bad' : 'span.bit-sign-ok';
    return h('span.bit-bin', null, h(cls, null, signBit), rest);
}

function selectRound(idx) {
    if (!state.roundLog.length) return;
    state.selectedRoundIdx = Math.max(0, Math.min(state.roundLog.length - 1, idx));
    renderProofState();
}

function renderBitInspector(res, cexs) {
    clear(el.roundPills);
    clear(el.bitRows);
    if (!res || !state.roundLog.length) {
        el.bitTitle.textContent = '32-Bit Counterexample Inspector';
        el.bitExplain.textContent = 'Run Synthesize & Prove to inspect exact 32-bit hex/binary counterexample bit patterns.';
        return;
    }

    const sel = Math.max(0, Math.min(state.roundLog.length - 1, state.selectedRoundIdx));
    state.selectedRoundIdx = sel;

    state.roundLog.forEach((_, idx) => {
        const isFinalProven = res.verified && idx === state.roundLog.length - 1;
        const label = isFinalProven ? `R${idx + 1} ✓` : `R${idx + 1}`;
        const pill = h('button' + (idx === sel ? '.active' : ''), { id: `round-pill-${idx}` }, label);
        pill.addEventListener('click', () => selectRound(idx));
        el.roundPills.appendChild(pill);
    });

    const entry = state.roundLog[sel];
    const cex = cexs[sel];
    const isFinalProven = res.verified && sel === state.roundLog.length - 1;

    if (cex) {
        el.bitTitle.textContent = `32-Bit Inspector · Round ${sel + 1} Counterexample`;
        const pEntries = Object.entries(cex.params || {});
        for (const [k, v] of pEntries) {
            el.bitRows.appendChild(
                h('div.bit-row', null,
                    h('span.bit-label', null, `${k} = ${v}`),
                    h('span.bit-hex', null, fmtHex32(v)),
                    buildBinNode(v, null)
                )
            );
        }
        // Highlight signed int32 sum overflow when relevant (2-arg midpoint overflow)
        if (pEntries.length === 2 && entry.expr.includes('+')) {
            const sum32 = ((pEntries[0][1] | 0) + (pEntries[1][1] | 0)) | 0;
            const overflowed = (pEntries[0][1] > 0 && pEntries[1][1] > 0 && sum32 < 0);
            if (overflowed) {
                el.bitRows.appendChild(
                    h('div.bit-row.bad', null,
                        h('span.bit-label', null, 'int32(a+b)'),
                        h('span.bit-hex', null, fmtHex32(sum32)),
                        buildBinNode(sum32, 'bad')
                    )
                );
            }
        }
        const candOut = cex.candidateOutput | 0;
        const signBad = typeof cex.expectedOutput === 'number' && ((candOut < 0) !== ((cex.expectedOutput | 0) < 0));
        el.bitRows.appendChild(
            h('div.bit-row.bad', null,
                h('span.bit-label', null, `got ${candOut}`),
                h('span.bit-hex', null, fmtHex32(candOut)),
                buildBinNode(candOut, signBad ? 'bad' : null)
            )
        );
        if (typeof cex.expectedOutput === 'number') {
            const expOut = cex.expectedOutput | 0;
            el.bitRows.appendChild(
                h('div.bit-row.good', null,
                    h('span.bit-label', null, `exp ${expOut}`),
                    h('span.bit-hex', null, fmtHex32(expOut)),
                    buildBinNode(expOut, signBad ? 'ok' : null)
                )
            );
        }
        el.bitExplain.textContent = signBad
            ? `Bit 31 (sign bit) flipped on Round ${sel + 1}: "${entry.expr}" produced ${candOut} instead of ${cex.expectedOutput}.`
            : `Round ${sel + 1} candidate "${entry.expr}" diverged from spec (${candOut} vs ${cex.expectedOutput}); SMT blocks it and guides repair.`;
    } else if (isFinalProven) {
        el.bitTitle.textContent = `32-Bit Inspector · Round ${sel + 1} Proven`;
        const refArgs = state.params.map((p) => state.probe[p] | 0);
        const fnOut = typeof res.fn === 'function' ? (res.fn(...refArgs) | 0) : 0;
        for (let i = 0; i < state.params.length; i++) {
            el.bitRows.appendChild(
                h('div.bit-row', null,
                    h('span.bit-label', null, `${state.params[i]} = ${refArgs[i]}`),
                    h('span.bit-hex', null, fmtHex32(refArgs[i])),
                    buildBinNode(refArgs[i], null)
                )
            );
        }
        el.bitRows.appendChild(
            h('div.bit-row.good', null,
                h('span.bit-label', null, `out = ${fnOut}`),
                h('span.bit-hex', null, fmtHex32(fnOut)),
                buildBinNode(fnOut, 'ok')
            )
        );
        el.bitExplain.textContent =
            `Proven UNSAT(¬spec): "${entry.expr}" matches the reference bit-for-bit across every int32 input in [${state.domain[0]}..${state.domain[1]}].`;
    }
}

function renderProofState() {
    const res = state.lastResult;
    const cexs = (res && res.counterexamplesResolved) || [];

    // 1. Timeline (clickable rounds for interactive replay)
    clear(el.timelineList);
    if (!res || state.roundLog.length === 0) {
        el.timelineList.appendChild(
            h('p.k-note', null, 'No CEGIS rounds yet. Click Synthesize & Prove to invoke BVSolver.')
        );
    } else {
        state.roundLog.forEach((entry, idx) => {
            const cex = cexs[idx];
            const isFinalProven = res.verified && idx === state.roundLog.length - 1;
            const isSelected = idx === state.selectedRoundIdx;
            const badge = isFinalProven
                ? h('span.k-badge.ok', null, 'PROVEN')
                : h('span.k-badge.err', null, 'REFUTED');

            const children = [
                h('div.round-head', null,
                    h('span.round-num', null, `Round ${entry.iter} · ${entry.proposer}`),
                    badge
                ),
                h('div.round-code', null, entry.arrow),
                h('div.round-detail', null, entry.rationale),
            ];

            if (cex) {
                const paramStr = Object.entries(cex.params || {})
                    .map(([k, v]) => `${k}=${v}`)
                    .join(', ');
                children.push(
                    h('div.round-cex', null,
                        `Counterexample: (${paramStr}) → got ${cex.candidateOutput}` +
                        (typeof cex.expectedOutput === 'number' ? `, expected ${cex.expectedOutput}` : '')
                    )
                );
            } else if (isFinalProven) {
                children.push(
                    h('div.round-detail', null,
                        h('b', { class: 'ok' }, 'UNSAT(¬spec): '),
                        'Zero counterexamples exist across the entire bitvector domain.'
                    )
                );
            }

            const card = h('div.round-item' + (isFinalProven ? '.proven' : '') + (isSelected ? '.selected' : ''), {
                id: `round-card-${idx}`,
            }, ...children);
            card.addEventListener('click', () => selectRound(idx));
            el.timelineList.appendChild(card);
        });
    }

    // 2. 32-Bit Counterexample & Bit-Pattern Inspector
    renderBitInspector(res, cexs);

    // 3. Certificate banner
    if (res && res.verified) {
        el.certBanner.classList.remove('unverified');
        el.certTitle.textContent = 'FORMALLY PROVEN';
        el.certMeta.textContent = `${res.iterations} rounds · ${res.smtQueries} SMT queries · ${state.lastElapsedMs.toFixed(1)} ms`;
        el.certMeta.className = 'k-badge ok';
        el.certHash.textContent = 'certificateHash: ' + res.certificateHash;
    } else if (res) {
        el.certBanner.classList.add('unverified');
        el.certTitle.textContent = 'NOT VERIFIED';
        el.certMeta.textContent = `${res.iterations} rounds`;
        el.certMeta.className = 'k-badge err';
        el.certHash.textContent = res.error || 'No proof certificate issued';
    } else {
        el.certBanner.classList.remove('unverified');
        el.certTitle.textContent = 'Awaiting Synthesis';
        el.certMeta.textContent = '0 rounds';
        el.certMeta.className = 'k-badge';
        el.certHash.textContent = 'certificateHash: —';
    }

    // 4. Proof Map Canvas (overlay uses the selected round's candidate expression!)
    const selEntry = state.roundLog[state.selectedRoundIdx];
    const selEval = selEntry ? (compilePlotEvaluator(state.params, selEntry.expr) || state.evalBuggy) : state.evalBuggy;
    drawProofMap(el.proofMap, {
        params: state.params,
        domain: state.domain,
        verified: !!(res && res.verified),
        counterexamples: cexs,
        selectedRoundIdx: state.selectedRoundIdx,
        probe: state.probe,
        evalRef: state.evalRef,
        evalBuggy: selEval,
    });

    // 5. Playground readout
    updatePlaygroundOutput();
}

function buildPlayground() {
    clear(el.pgInputs);
    const [lo, hi] = state.domain;
    const step = Math.max(1, Math.round((hi - lo) / 500));

    for (const p of state.params) {
        const cur = typeof state.probe[p] === 'number' ? state.probe[p] : Math.round((lo + hi) / 2);
        state.probe[p] = cur;

        const range = h('input', {
            type: 'range',
            id: 'pg-range-' + p,
            min: String(lo),
            max: String(hi),
            step: String(step),
            value: String(cur),
        });
        const num = h('input', {
            type: 'number',
            id: 'pg-num-' + p,
            min: String(lo),
            max: String(hi),
            value: String(cur),
        });

        const sync = (val) => {
            const clamped = Math.max(lo, Math.min(hi, Math.round(val)));
            state.probe[p] = clamped;
            range.value = String(clamped);
            num.value = String(clamped);
            updatePlaygroundOutput();
            drawProofMap(el.proofMap, {
                params: state.params,
                domain: state.domain,
                verified: !!(state.lastResult && state.lastResult.verified),
                counterexamples: (state.lastResult && state.lastResult.counterexamplesResolved) || [],
                probe: state.probe,
                evalRef: state.evalRef,
                evalBuggy: state.evalBuggy,
            });
        };

        range.addEventListener('input', () => sync(Number(range.value)));
        num.addEventListener('input', () => {
            const v = Number(num.value);
            if (Number.isFinite(v)) sync(v);
        });

        el.pgInputs.appendChild(
            h('div.pg-input-group', null, h('label', null, p), range, num)
        );
    }

    updatePlaygroundOutput();
}

function updatePlaygroundOutput() {
    const args = state.params.map((p) => state.probe[p] | 0);
    const res = state.lastResult;
    const fnOut = res && typeof res.fn === 'function' ? res.fn(...args) : null;
    const refOut = state.evalRef ? state.evalRef(...args) : null;
    const bugOut = state.evalBuggy ? state.evalBuggy(...args) : null;

    el.pgExprLabel.textContent = res && res.verified
        ? `Proven: (${state.params.join(', ')}) => ${res.expression}`
        : 'Synthesize to compile verified native fn(...)';
    el.pgFnOut.textContent = fnOut !== null ? String(fnOut) : '—';
    el.pgBuggyOut.textContent = bugOut !== null ? String(bugOut) : '—';
    el.pgRefOut.textContent = refOut !== null ? String(refOut) : '—';

    if (fnOut === null) {
        el.pgMatchBadge.textContent = 'IDLE';
        el.pgMatchBadge.className = 'k-badge';
    } else if (refOut !== null && fnOut === refOut) {
        const buggyBroken = bugOut !== null && bugOut !== refOut;
        el.pgMatchBadge.textContent = buggyBroken ? 'MATCH (BUG CAUGHT)' : 'MATCH';
        el.pgMatchBadge.className = 'k-badge ok';
    } else {
        el.pgMatchBadge.textContent = 'MISMATCH';
        el.pgMatchBadge.className = 'k-badge err';
    }
}

// --- Wire tabs & controls ---------------------------------------------------
const tabCtrl = tabs('#mode-tabs', {
    onChange: (name) => {
        state.activeTab = name;
        requestAnimationFrame(() => {
            if (name === 'synth') renderProofState();
            else if (validatorCtrl) validatorCtrl.refresh();
        });
    },
});

el.btnCustomSpec.addEventListener('click', enableCustomSpec);
el.btnSynthesize.addEventListener('click', () => runSynthesis());
el.btnResetSynth.addEventListener('click', resetSynthesis);
el.modeGuided.addEventListener('click', () => {
    state.proposerMode = 'guided';
    updateProposerUI();
});
el.modeQwen.addEventListener('click', () => {
    state.proposerMode = 'qwen';
    if (state.qwenPath && !state.qwen && !state.qwenLoading) {
        state.qwenLoading = true;
        state.qwenError = '';
        try {
            loadQwenProposer(state.qwenPath, (proposer) => {
                state.qwen = proposer;
                state.qwenLoading = false;
                updateProposerUI();
                setStatus('ok', 'Qwen3-0.6B loaded: Synthesize & Prove now asks it for candidates');
            }, (msg) => {
                state.qwenLoading = false;
                state.qwenError = String(msg);
                updateProposerUI();
            });
        } catch (e) {
            state.qwenLoading = false;
            state.qwenError = e.message;
        }
    }
    updateProposerUI();
});

window.addEventListener('resize', () => {
    if (state.activeTab === 'synth') renderProofState();
    else if (validatorCtrl) validatorCtrl.refresh();
});

// Boot both tabs
updateProposerUI();
if (bro.lm && typeof bro.lm.createVerifiedValidator === 'function') {
    validatorCtrl = createValidatorTab({
        slidersContainer: el.valSliders,
        draftPresets: el.draftPresets,
        invariantsList: el.invariantsList,
        jsonView: el.valJson,
        violationBadges: el.violationBadges,
        repairDeltas: el.repairDeltas,
        repairSummary: el.repairSummary,
        grammarPrefix: el.grammarPrefix,
        grammarProbes: el.grammarProbes,
        starshipCanvas: el.starshipViz,
        btnRepair: el.btnValRepair,
        btnOptimize: el.btnValOptimize,
        btnGenerate: el.btnValGenerate,
    }, setStatus);
}

selectChallenge(CHALLENGES[0].id, true);

// Test & UX inspection hook
window.__CEGIS = {
    challenges: CHALLENGES,
    selectChallenge: (id, autoRun = true) => selectChallenge(id, autoRun),
    selectRound: (idx) => selectRound(idx),
    runSynthesis: () => runSynthesis(),
    resetSynthesis: () => resetSynthesis(),
    setCustomSpec: ({ params, domain, reference, draft }) => {
        enableCustomSpec();
        if (params) el.specParams.value = Array.isArray(params) ? params.join(', ') : String(params);
        if (domain) el.specDomain.value = Array.isArray(domain) ? domain.join(', ') : String(domain);
        if (reference != null) el.specReference.value = String(reference);
        if (draft != null) el.specDraft.value = String(draft);
        return runSynthesis();
    },
    setPlaygroundValue: (param, value) => {
        state.probe[param] = value;
        buildPlayground();
        renderProofState();
    },
    switchTab: (name) => {
        tabCtrl.select(name);
    },
    validator: validatorCtrl,
    getState: () => ({
        activeTab: state.activeTab,
        challengeId: state.challengeId,
        customMode: state.customMode,
        proposerMode: state.proposerMode,
        qwenPath: state.qwenPath,
        qwenReady: !!state.qwen,
        qwenLoading: state.qwenLoading,
        qwenError: state.qwenError,
        roundLog: state.roundLog.slice(),
        lastResult: state.lastResult,
        probe: Object.assign({}, state.probe),
        validatorConfig: validatorCtrl ? Object.assign({}, validatorCtrl.state.config) : null,
        validatorDomains: validatorCtrl ? validatorCtrl.state.domains : null,
    }),
};
