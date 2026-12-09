// Heavy shots (G: 400 t at 90 m/s) fired into downtown one after another, as a player does, and
// where the frame goes while the buildings they wake break: the world's step (its structures'
// work before and after the solve, and Box3D's solve), the steps a frame, the tick's parts. A
// frame must hold, however many are fired.
//
//   bro-headless demos/metropolis tests/test_shots_perf.js [-- shots=30] [-- profile=1]

import { waitFor } from "/lib/kit/test.js";

let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) failed++; };
const arg = (k, d) => Number(bro.app.argv.find((a) => a.startsWith(k + '='))?.slice(k.length + 1) ?? d);
const SHOTS = arg('shots', 30), PROFILE = bro.app.argv.includes('profile=1');

waitFor(() => Boolean(globalThis.__metropolis), 'mounted', 60000);
const m = globalThis.__metropolis;
let ready = false;
m.whenReady().then(() => { ready = true; });
waitFor(() => ready, 'ready', 600000);
waitFor(() => document.getElementById('loading')?.hidden, 'loading screen gone', 400000);
const frame = () => { advanceTime(16); flush(); };

// Over downtown, 100 m up, as the screenshot was: looking at the towers across it.
const c = m.site.centers[0];
const gy = m.world.sampleField(m.groundBody, c.x, c.z);
const eye = [c.x - 250, gy + 100, c.z - 250];
const W = m.world;
let shot = 0, worstFrame = 0, worstStep = null;
if (PROFILE) bro.profiler.start({ hz: 2000, threads: bro.app.argv.includes('threads=all') ? 'all' : 'main' });
for (let s = 0; s < 20; s++) {
    // (A shot every third of a second for the first ten, aimed about the towers ahead.)
    let cpu = 0, worst = 0, tickMs = 0, worldMs = 0, worstWorld = 0;
    for (let f = 0; f < 60; f++) {
        if (shot < SHOTS && f % 20 === 0) {
            const a = (shot * 0.61) % 1 - 0.5, b = (shot * 0.37) % 1 - 0.5;
            m.lookAt(eye, [c.x + 120 * a, gy + 40 + 60 * b, c.z + 120 * (0.5 - a)]);
            m.fireFromEye(400000, 2.5, 90);
            shot++;
        }
        // (The frame's wall time: the step runs on the world's thread, and what the page
        // waits for it is in the frame but not in its thread's CPU.)
        const a = perf.now();
        m.resetWorstTick();
        frame();
        const ms = perf.now() - a;
        cpu += ms; worst = Math.max(worst, ms);
        tickMs += m.worstTick.ms; worldMs += m.worstTick.parts.world ?? 0;
        worstWorld = Math.max(worstWorld, m.worstTick.parts.world ?? 0);
        const k = W.snapshotStats;
        if (ms > worstFrame) {
            worstFrame = ms;
            worstStep = { ...k, tick: m.worstTick, at: s + f / 60, gpu: perf.gpuFrameMs({ wait: false }) };
        }
    }
    const k = W.counts, b = m.breakage.stats;
    console.log(`  ${s + 1} s: ${shot} shots, ${m.balls.length} balls; frame ${(cpu / 60).toFixed(1)} ms (worst ${worst.toFixed(1)}), its tick ${(tickMs / 60).toFixed(1)}, ` +
                `the world in it ${(worldMs / 60).toFixed(1)} (worst ${worstWorld.toFixed(1)}); ` +
                `step ${k.stepMs.toFixed(1)} ms (before ${k.beforeMs.toFixed(1)}, solve ${k.solveMs.toFixed(1)}, after ${k.afterMs.toFixed(1)}), its snapshot ${(k.publishMs ?? 0).toFixed(1)}; ` +
                `bodies ${k.bodies}, awake ${k.awake}, joints ${k.joints}, workers ${k.workers}; ` +
                `woken ${b.groups}, cells ${b.cells}, loose ${b.loose}, shots ${b.shots}`);
}
if (PROFILE) {
    const r = bro.profiler.stop({});
    for (const t of r.threads) console.log(`  thread ${t.kind} ${t.name || t.id}: ${t.samples} samples`);
    for (const x of r.functions.slice(0, 50)) console.log(`    self ${x.self} total ${x.total} ${x.tier} ${x.name} ${x.file ? x.file.split('/').slice(-2).join('/') + ':' + x.line : x.module}`);
    console.log('  the structures\' parts, by total:');
    for (const x of [...r.functions].filter((x) => /Structure|StructurePlan/.test(x.name)).sort((a, b) => b.total - a.total).slice(0, 20)) console.log(`    total ${x.total} self ${x.self} ${x.name}`);
}
// Why what lies about stays awake: how fast the bodies the last step moved are going.
{
    const mv = W.moved(), speeds = [];
    for (let i = 0; i < mv.length; i += 9) {
        if (mv[i + 8]) continue;
        const v = W.velocity(mv[i]);
        speeds.push(Math.hypot(v[0], v[1], v[2]) + Math.hypot(v[3], v[4], v[5]) * 0.5);
    }
    speeds.sort((a, b) => a - b);
    const q = (f) => (speeds[Math.floor(f * (speeds.length - 1))] ?? 0).toFixed(3);
    console.log(`  awake: ${speeds.length} moved; speed (m/s, + half rad/s) at 10% ${q(0.1)}, 50% ${q(0.5)}, 90% ${q(0.9)}, 99% ${q(0.99)}; ` +
                `under 0.05: ${speeds.filter((s) => s < 0.05).length}`);
}
const w = worstStep;
console.log(`  the worst frame ${worstFrame.toFixed(1)} ms at ${w.at.toFixed(2)} s (its tick ${w.tick.ms.toFixed(1)}, the GPU ${JSON.stringify(w.gpu)}): step ${w.stepMs.toFixed(1)} (before ${w.beforeMs.toFixed(1)}, solve ${w.solveMs.toFixed(1)}, after ${w.afterMs.toFixed(1)}), ` +
            `tick ${JSON.stringify(Object.fromEntries(Object.entries(w.tick.parts).map(([k, v]) => [k, +v.toFixed(1)])))}`);
check(worstFrame < 1000 / 60, `a frame holds 60 fps while ${SHOTS} heavy shots break downtown (worst ${worstFrame.toFixed(1)} ms)`);
console.log(failed ? `metropolis test_shots_perf: ${failed} FAILED` : 'metropolis test_shots_perf: ALL PASSED');
