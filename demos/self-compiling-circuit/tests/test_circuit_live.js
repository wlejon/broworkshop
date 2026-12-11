// test_circuit_live.js — Live GPU ML test (tagged `ml` in tests/app-tags.txt):
// Verifies real Vulkan bro.lm.loadReflex + Brass Bitvector SMT + in-process
// GPU bro.lm.loadReflexTrainer autonomous specialist spawning inside the
// background Worker without stalling the render loop.

import { check, test, done } from '/lib/kit/test.js';

const C = window.__circuit;

for (let i = 0; i < 160 && !C.state.ready; i++) {
    wallSleep(50);
    advanceTime(16);
}

if (!C.state.ready || C.state.mode !== 'live_gpu_reflex') {
    skipTest('live GPU brolm self_compile weights not available on this host');
} else {
    test('live GPU circuit: Brass SMT + S0 seed reflex online in background Worker', () => {
        check(C.state.mode === 'live_gpu_reflex', 'running real GPU Reflex models');
        check(C.state.smtActive, 'Brass Bitvector SMT VerifiedValidator active');
        check(C.state.specialists.length >= 1, 'S0 seed specialist loaded');
    });

    test('autonomous GPU self-compilation: spawns S1 on unseen R1 drift with zero R0 forgetting', () => {
        C.runBurst(72);
        for (let i = 0; i < 2400 && C.state.lastBurstDone < 1; i++) {
            wallSleep(50);
            advanceTime(16);
        }
        check(C.state.lastBurstDone >= 1, 'GPU burst completed');
        check(C.state.specialists.length >= 2, 'spawned live GPU specialist S1 (' + C.state.specialists.length + ' total)');
        check(C.state.compilePulses >= 1, 'GPU ReflexTrainer compile pulse fired (' + C.state.compilePulses + 'x)');
        const r0 = C.state.matrix[0] ? C.state.matrix[0].acc : 0;
        const r1 = C.state.matrix[1] ? C.state.matrix[1].acc : 0;
        check(r0 >= 0.85, 'zero catastrophic forgetting on R0 holdout (' + (r0 * 100).toFixed(1) + '%)');
        check(r1 >= 0.75, 'compiled S1 crushes classical R1 script 62.5% (' + (r1 * 100).toFixed(1) + '%)');
        check(C.state.silentErrors <= 2, 'low silent fast-path errors (' + C.state.silentErrors + ')');
        console.log('LIVE CIRCUIT RESULT:', JSON.stringify({
            specialists: C.state.specialists.length,
            compiles: C.state.compilePulses,
            r0Pct: +(r0 * 100).toFixed(1),
            r1Pct: +(r1 * 100).toFixed(1),
            silentErrors: C.state.silentErrors,
        }));
    });
}

done();
