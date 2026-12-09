// Heavy shots (G: 400 t at 90 m/s) fired into downtown one after another, as a player does, and
// the frames a window would show while the buildings they wake break: the windowed frame loop
// itself (runFrames: the page's rAF, the world stepping on its own thread, the layout and
// raster threads, the present) in wall time, paced like a display of `hz` Hz (0: not paced,
// as with vsync off, so a frame's time is all its own cost). Each second: the frames' times,
// the world's step and what is awake in it.
//
//   bro-headless demos/metropolis tests/test_shots_perf.js [-- shots=30] [-- hz=0|60|144]
//                                                         [-- seconds=20] [-- profile=1]

import { waitFor } from "/lib/kit/test.js";

let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) failed++; };
const arg = (k, d) => Number(bro.app.argv.find((a) => a.startsWith(k + '='))?.slice(k.length + 1) ?? d);
const SHOTS = arg('shots', 30), HZ = arg('hz', 0), SECONDS = arg('seconds', 20);
const PROFILE = bro.app.argv.includes('profile=1');

waitFor(() => Boolean(globalThis.__metropolis), 'mounted', 60000);
const m = globalThis.__metropolis;
let ready = false;
m.whenReady().then(() => { ready = true; });
waitFor(() => ready, 'ready', 600000);
waitFor(() => document.getElementById('loading')?.hidden, 'loading screen gone', 400000);

// Over downtown, 100 m up, as the screenshot was: looking at the towers across it.
const c = m.site.centers[0];
const gy = m.world.sampleField(m.groundBody, c.x, c.z);
const eye = [c.x - 250, gy + 100, c.z - 250];
const W = m.world;
m.lookAt(eye, [c.x, gy + 40, c.z + 60]);
runFrames(120, { refreshHz: HZ });   // (warm: the pipeline up, the view drawn)

const stats = (t) => {
    const s = [...t].sort((a, b) => a - b), at = (f) => s[Math.floor(f * (s.length - 1))] ?? 0;
    return { n: s.length, mean: s.reduce((a, b) => a + b, 0) / Math.max(1, s.length), p99: at(0.99), max: s[s.length - 1] ?? 0 };
};
let shot = 0, lastMean = 1000 / 60;
const all = [];
if (PROFILE) bro.profiler.start({ hz: 2000, threads: bro.app.argv.includes('threads=all') ? 'all' : 'main' });
for (let s = 0; s < SECONDS; s++) {
    // (A shot each third of a second while there are shots, aimed about the towers ahead;
    // the frames between in real time.)
    const times = [];
    let worstTick = { ms: 0, parts: {} };
    for (let third = 0; third < 3; third++) {
        if (shot < SHOTS) {
            const a = (shot * 0.61) % 1 - 0.5, b = (shot * 0.37) % 1 - 0.5;
            m.lookAt(eye, [c.x + 120 * a, gy + 40 + 60 * b, c.z + 120 * (0.5 - a)]);
            m.fireFromEye(400000, 2.5, 90);
            shot++;
        }
        m.resetWorstTick();
        const n = Math.max(5, Math.min(400, Math.round(333 / Math.max(lastMean, HZ > 0 ? 1000 / HZ : 0.5))));
        const r = runFrames(n, { refreshHz: HZ, times: true });
        for (const t of r.times) { times.push(t); all.push(t); }
        lastMean = r.frameMs.mean;
        if (m.worstTick.ms > worstTick.ms) worstTick = m.worstTick;
    }
    const f = stats(times), k = W.snapshotStats, b = m.breakage.stats;
    const parts = Object.entries(worstTick.parts).filter(([, v]) => v >= 0.5).map(([p, v]) => `${p} ${v.toFixed(1)}`).join(', ');
    console.log(`  ${s + 1} s: ${shot} shots; ${f.n} frames (${(1000 / f.mean).toFixed(0)} fps), ${f.mean.toFixed(1)} ms ` +
                `(p99 ${f.p99.toFixed(1)}, worst ${f.max.toFixed(1)}; its tick ${worstTick.ms.toFixed(1)}: ${parts}); ` +
                `step ${k.stepMs.toFixed(1)} ms (before ${k.beforeMs.toFixed(1)}, solve ${k.solveMs.toFixed(1)}, after ${k.afterMs.toFixed(1)}, ` +
                `snapshot ${k.publishMs.toFixed(1)}); awake ${k.awake} of ${k.bodies}; woken ${b.groups}, loose ${b.loose}`);
}
if (PROFILE) {
    const r = bro.profiler.stop({});
    for (const t of r.threads) console.log(`  thread ${t.kind} ${t.name || t.id}: ${t.samples} samples`);
    for (const x of r.functions.slice(0, 50)) console.log(`    self ${x.self} total ${x.total} ${x.tier} ${x.name} ${x.file ? x.file.split('/').slice(-2).join('/') + ':' + x.line : x.module}`);
}
const f = stats(all);
const budget = HZ > 0 ? 1000 / HZ : 1000 / 60;
console.log(`  all: ${f.n} frames, ${f.mean.toFixed(1)} ms (p99 ${f.p99.toFixed(1)}, worst ${f.max.toFixed(1)})`);
check(f.p99 < 1.5 * budget, `frames hold ${HZ > 0 ? HZ : 60} fps while ${SHOTS} heavy shots break downtown (p99 ${f.p99.toFixed(1)} ms)`);
console.log(failed ? `metropolis test_shots_perf: ${failed} FAILED` : 'metropolis test_shots_perf: ALL PASSED');
