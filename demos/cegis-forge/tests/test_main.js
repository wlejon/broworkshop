// CEGIS Forge — end-to-end test covering all 6 bitvector synthesis challenges,
// 32-bit counterexample inspector + round replay, custom specs, VerifiedValidator
// live feasible brackets, Before -> After SMT repair deltas, solveWithProver,
// constrained decoding Grammar, and zero-truncation bro.eye.audit() on both tabs.

import { check, eq, frames, clickOn, setValue, text, q, test, done, shot, waitFor } from '/lib/kit/test.js';

frames(10);

test('boot: initial Overflow-Safe Midpoint proven with counterexamples and certificate', () => {
    check(window.__CEGIS != null, '__CEGIS hook exposed');
    const st = window.__CEGIS.getState();
    eq(st.challengeId, 'midpoint', 'starts on midpoint challenge');
    check(st.lastResult && st.lastResult.verified === true, 'midpoint formally verified');
    check(st.lastResult.counterexamplesResolved.length >= 2, 'caught overflow + odd-carry counterexamples');
    check(typeof st.lastResult.certificateHash === 'string' && st.lastResult.certificateHash.length === 64, '64-hex certificateHash');
    check(typeof st.lastResult.fn === 'function', 'callable fn returned');
    eq(st.lastResult.fn(1500000000, 1800000000), 1650000000, 'verified midpoint avoids int32 overflow');
    check(/FORMALLY PROVEN/.test(text('#cert-title')), 'certificate banner shows PROVEN');
});

test('32-bit counterexample inspector and interactive round replay work', () => {
    check(q('#bit-rows').childElementCount >= 3, '32-bit rows rendered for Round 1 overflow counterexample');
    check(/0x[0-9A-F]{8}/.test(text('#bit-rows')), '32-bit hex breakdown shown');
    clickOn('#round-pill-1');
    frames(2);
    check(/Round 2/.test(text('#bit-title')), 'switched inspector to Round 2');
    clickOn('#round-pill-2');
    frames(2);
    check(/Round 3 Proven/.test(text('#bit-title')), 'switched inspector to Round 3 Proven');
    clickOn('#round-card-0');
    frames(2);
    check(/Round 1/.test(text('#bit-title')), 'clicking Round 1 timeline card selects Round 1');
});

test('all 6 curated bitvector challenges refute buggy drafts and converge to PROVEN', () => {
    const cases = [
        { id: 'abs', args: [-42175], expected: 42175 },
        { id: 'max', args: [-12000, 28500], expected: 28500 },
        { id: 'clamp255', args: [312], expected: 255 },
        { id: 'lowestBit', args: [40], expected: 8 },
        { id: 'armor', args: [120, 185], expected: 1 },
        { id: 'midpoint', args: [1999999999, 1999999999], expected: 1999999999 },
    ];
    for (const c of cases) {
        clickOn('#chal-' + c.id);
        frames(2);
        const st = window.__CEGIS.getState();
        check(st.lastResult && st.lastResult.verified === true, c.id + ' verified');
        check(st.lastResult.counterexamplesResolved.length >= 1, c.id + ' resolved >= 1 counterexample');
        eq(st.lastResult.fn(...c.args), c.expected, c.id + ' fn output matches');
    }
});

test('custom spec synthesizes and verifies user-supplied expression', () => {
    const res = window.__CEGIS.setCustomSpec({
        params: ['x', 'y'],
        domain: [0, 500],
        reference: 'x < y ? x : y',
        draft: 'x',
    });
    check(res && res.verified === true, 'custom min(x,y) verified');
    check(res.counterexamplesResolved.length >= 1, 'custom buggy draft produced counterexample');
    eq(res.fn(300, 42), 42, 'custom fn(300, 42) === 42');
    clickOn('#chal-midpoint');
    frames(2);
});

test('playground interactive inputs update verified fn output', () => {
    setValue('#pg-num-a', 1900000000);
    setValue('#pg-num-b', 1700000000);
    frames(2);
    eq(text('#pg-fn-out'), '1800000000', 'playground fn output updated');
    eq(text('#pg-ref-out'), '1800000000', 'playground reference matches');
    check(/MATCH/.test(text('#pg-match-badge')), 'match badge active');
});

shot('synth');

test('Tab 2: baseline emerald feasible brackets, fault injection, SMT Repair deltas, solveWithProver, grammar', () => {
    clickOn('[data-tab=validator]');
    frames(4);
    check(q('[data-pane=validator]').hidden === false, 'validator pane visible');

    // Baseline opens valid with ALL 5 fields displaying live emerald feasible brackets
    const domsBefore = window.__CEGIS.getState().validatorDomains;
    for (const f of ['reactor', 'shields', 'weapons', 'engines', 'coolant']) {
        check(domsBefore && domsBefore[f] && domsBefore[f].feasible === true, f + ' feasible bracket active on open');
    }

    // Inject invalid draft and confirm fault highlighting + violations
    clickOn('#draft-overloaded');
    frames(2);
    const val = window.__CEGIS.validator.state.lastValidation;
    check(val && val.valid === false && val.violations.length >= 2, 'overloaded draft has >= 2 violations');
    check(document.querySelectorAll('.domain-slider.fault').length >= 3, 'fault slider cards highlighted');

    // SMT Repair produces Before -> After deltas and restores all 5 emerald feasible brackets
    clickOn('#btn-val-repair');
    frames(2);
    const afterRepair = window.__CEGIS.validator.state.lastValidation;
    check(afterRepair && afterRepair.valid === true, 'SMT repair satisfied all 5 invariants');
    check(window.__CEGIS.validator.state.repairDeltas.length >= 1, 'repair deltas computed');
    check(q('#repair-deltas').hidden === false && q('#repair-deltas').childElementCount >= 1, 'delta pills rendered');
    const domsAfter = window.__CEGIS.getState().validatorDomains;
    for (const f of ['reactor', 'shields', 'weapons', 'engines', 'coolant']) {
        check(domsAfter && domsAfter[f] && domsAfter[f].feasible === true, f + ' feasible bracket restored after repair');
    }

    // Optimize via solveWithProver
    clickOn('#btn-val-optimize');
    frames(2);
    const prov = window.__CEGIS.validator.state.lastProver;
    check(prov && prov.solved === true && prov.valid === true, 'solveWithProver succeeded');
    check(prov.objectiveValue === 120, 'maximized reactor output === 120, got ' + prov.objectiveValue);
    check(prov.certificateHash.length === 64, 'prover certificateHash present');

    // Grammar probes rendered
    check(q('#grammar-probes').childElementCount >= 3, 'grammar probe rows rendered');
});

shot('validator');

test('Qwen3-0.6B proposes candidates the verifier proves (or the app says the GGUF is missing)', () => {
    clickOn('[data-tab=synth]');
    frames(2);
    clickOn('#mode-qwen');
    frames(2);
    const st0 = window.__CEGIS.getState();
    if (!st0.qwenPath) {
        check(/Guided Fallback/.test(text('#llm-badge')), 'badge says the guided drafts are used');
        clickOn('#mode-guided');
        return;
    }
    waitFor(() => { const s = window.__CEGIS.getState(); return s.qwenReady || s.qwenError; }, 'Qwen3 loaded', 120000);
    eq(window.__CEGIS.getState().qwenError, '', 'Qwen3 loaded without error');
    let qwenProved = 0;
    for (const id of ['max', 'abs', 'clamp255', 'lowestBit']) {
        clickOn('#chal-' + id);
        frames(2);
        const st = window.__CEGIS.getState();
        check(st.lastResult && st.lastResult.verified === true, id + ' verified with Qwen proposing');
        check(st.roundLog[0].proposer === 'Qwen3-0.6B', id + ' round 1 came from Qwen: ' + st.roundLog[0].expr);
        const last = st.roundLog[st.roundLog.length - 1];
        if (last.proposer === 'Qwen3-0.6B') qwenProved++;
        console.log('[cegis-forge] ' + id + ': ' + st.roundLog.map((r) => r.proposer + ' ' + r.expr).join(' | '));
    }
    check(qwenProved >= 1, 'Qwen wrote the proven expression for at least one challenge (' + qwenProved + '/4)');
    clickOn('#mode-guided');
    frames(2);
});

test('eye audit: zero blocking defects AND zero text-truncated warnings on both tabs', () => {
    flush();
    const repVal = bro.eye.audit();
    check(repVal && repVal.ok === true, 'validator tab eye audit ok');
    const valTrunc = (repVal.issues || []).filter((i) => i.kind === 'text-truncated');
    eq(valTrunc.length, 0, 'zero text-truncated on validator tab: ' + JSON.stringify(valTrunc));

    clickOn('[data-tab=synth]');
    frames(4);
    flush();
    const repSynth = bro.eye.audit();
    check(repSynth && repSynth.ok === true, 'synth tab eye audit ok');
    const synthTrunc = (repSynth.issues || []).filter((i) => i.kind === 'text-truncated');
    eq(synthTrunc.length, 0, 'zero text-truncated on synth tab: ' + JSON.stringify(synthTrunc));
});

done('cegis-forge');
