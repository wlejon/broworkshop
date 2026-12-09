// An asteroid's strike on downtown, met as its energy lets each building be (lib/impact/blast.js):
// the crater's buildings thrown out of it, what the blast overwhelms broken into chunks that fly
// and come down (lib/impact/flow.js), the rest standing. The chunks all land, on the ground and
// not under it, and the frames stay quick.
//
//   bro-headless demos/metropolis tests/test_strike.js [-- save=<dir>]

import { waitFor } from "/lib/kit/test.js";
import { MASS_FLOATS } from "/lib/city/buildings.js";

let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) failed++; };
const SAVE = bro.app.argv.find((a) => a.startsWith('save='))?.slice(5);

waitFor(() => Boolean(globalThis.__metropolis), 'mounted', 60000);
const m = globalThis.__metropolis;
let ready = false;
m.whenReady().then(() => { ready = true; });
waitFor(() => ready, 'ready', 600000);
{
    // (What keeps the loading screen up, every 20 s it is.)
    let last = 0;
    const t0 = performance.now();
    waitFor(() => {
        if (performance.now() - last > 20000) {
            last = performance.now();
            console.log(`  loading ${((last - t0) / 1000).toFixed(0)} s: ${[...(bro.building?.() ?? []), ...m.scene.pendingWork()].join('; ')}`);
        }
        return document.getElementById('loading')?.hidden;
    }, 'loading screen gone', 400000);
}
for (const id of ['hud', 'hudHint']) document.getElementById(id).hidden = true;
const frame = () => { advanceTime(16); flush(); };

const c = m.site.centers[0];
const gy = m.world.sampleField(m.groundBody, c.x, c.z);
const at = [c.x, gy, c.z];
// Seen from 700 m off and 250 m up: the buildings pushed on its side are near enough to be
// met as structures.
const eye = [c.x + 600, gy + 250, c.z + 350];
m.lookAt(eye, at);
for (let i = 0; i < 30; i++) frame();
const masses0 = m.flow.count;
m.resetWorstTick();
m.strike(at);
let struck = false, tiers = null;
const shots = SAVE ? [0.3, 1.5, 4, 10] : [];
// (The main thread's own CPU a frame, and the scene's GPU a frame, the worst of each.)
let t = 0, worstCpu = 0, worstGpu = 0;
// (PROFILE=1: the main thread sampled over the strike's first 5 s, the functions it spent
// itself in printed: where a slow tick went.)
const PROFILE = bro.app.argv.includes('profile=1');
if (PROFILE) bro.profiler.start({ hz: 4000, threads: 'main' });
for (let f = 0; f < 60 * 16; f++) {
    if (PROFILE && f === 300) {
        const r = bro.profiler.stop({ callers: true });
        const fn = r.functions;
        console.log(`  profile: ${r.samples} samples over ${r.durationMs.toFixed(0)} ms`);
        for (const x of fn.slice(0, 25)) console.log(`    self ${x.self} total ${x.total} ${x.tier} ${x.name} ${x.file ? x.file.split('/').slice(-2).join('/') + ':' + x.line : x.module}`);
        console.log('  by total:');
        for (const x of [...fn].sort((a, b) => b.total - a.total).filter((x) => x.file).slice(0, 25)) console.log(`    total ${x.total} self ${x.self} ${x.tier} ${x.name} ${x.file.split('/').slice(-2).join('/')}:${x.line}`);
    }
    const a = perf.threadCpuMs();
    frame();
    worstCpu = Math.max(worstCpu, perf.threadCpuMs() - a);
    worstGpu = Math.max(worstGpu, perf.gpuFrameMs({ wait: false }));
    if (!struck && m.asteroid?.done !== undefined && m.flow.count > masses0) { struck = true; t = 0; }
    if (struck) {
        t += 0.016;
        if (shots.length && t >= shots[0]) { screenshot(`${SAVE}/strike_${shots.shift()}s.png`); }
    }
}
check(struck, 'the strike threw chunks');
{
    const w = m.worstTick, parts = Object.entries(w.parts).filter(([, v]) => v >= 0.5).map(([k, v]) => `${k} ${v.toFixed(1)}`);
    console.log(`  the slowest tick: ${w.ms.toFixed(1)} ms at ${w.at.toFixed(2)} s (${parts.join(', ')})`);
}
const n = m.flow.count;
let under = 0, far = 0;
const underAt = [];
for (let i = 0; i < n; i++) {
    const p = m.flow.restOf(i);
    const g = m.world.sampleField(m.groundBody, p[0], p[2]);
    if (p[1] < g - 1) { under++; if (underAt.length < 5) underAt.push(`${Math.hypot(p[0] - at[0], p[2] - at[2]).toFixed(0)} m out, ${(g - p[1]).toFixed(1)} m under`); }
    far = Math.max(far, Math.hypot(p[0] - at[0], p[2] - at[2]));
}
if (under) console.log(`  under the ground: ${underAt.join('; ')}`);
{
    // When the chunks went (after the first) and how long each flew, at the median and the 95th.
    const R = m.flow.rows;
    if (R) {
        const go = [], fly = [];
        let first = Infinity;
        for (let i = 0; i < n; i++) {
            go.push(R[i * 20 + 3]); fly.push(R[i * 20 + 11]);
            first = Math.min(first, R[i * 20 + 3]);
        }
        const q = (a, f) => a[Math.floor(a.length * f)], s = m.flow.stats;
        go.sort((a, b) => a - b); fly.sort((a, b) => a - b);
        console.log(`  timing: gone ${(q(go, 0.5) - first).toFixed(1)} s after the first at the median, ${(q(go, 0.95) - first).toFixed(1)} s at the 95th; ` +
                    `behind when due by ${(s.behind / Math.max(1, s.thrown)).toFixed(2)} s on average, ${s.worstBehind.toFixed(2)} s at worst; ` +
                    `in the air ${q(fly, 0.5).toFixed(1)} s at the median, ${q(fly, 0.95).toFixed(1)} s at the 95th`);
    }
}
const dists = [];
for (let i = 0; i < n; i++) { const p = m.flow.restOf(i); dists.push(Math.hypot(p[0] - at[0], p[2] - at[2])); }
dists.sort((a, b) => a - b);
console.log(`  ${n} chunks; they lie ${dists[n >> 1]?.toFixed(0)} m out at the median, ${dists[Math.floor(n * 0.95)]?.toFixed(0)} m at the 95th, the farthest ${far.toFixed(0)} m; ${m.blast.pending} masses still waiting for the front`);
if (SAVE) {
    m.lookAt([c.x + 300, gy + 900, c.z + 400], at);
    for (let i = 0; i < 20; i++) frame();
    screenshot(`${SAVE}/strike_after_above.png`);
    // The rubble, the dust taken away to see it: from above, and from a street at its edge.
    for (const P of m.palls) P.pall.node.visible = false;
    m.palls.length = 0;
    m.setTimeMode('day');   // (the sun as it was, undimmed)
    for (let i = 0; i < 10; i++) frame();
    screenshot(`${SAVE}/strike_rubble_above.png`);
    // (From 25 m up, 90 m off the rubble's edge, at the first bearing with a clear line to it.)
    let from = null, to = null;
    for (let a = 0; a < 2 * Math.PI && !from; a += Math.PI / 18) {
        const ux = Math.cos(a), uz = Math.sin(a);
        to = [c.x + ux * 220, gy + 2, c.z + uz * 220];
        const e = [c.x + ux * 310, gy + 25, c.z + uz * 310];
        const d = [to[0] - e[0], to[1] - e[1], to[2] - e[2]], l = Math.hypot(...d);
        const h = m.rayCity(e, d.map((q) => q / l), l);
        if (!h || h.t > l - 3) from = e;
    }
    m.lookAt(from ?? [c.x + 380, gy + 60, c.z], to);
    for (let i = 0; i < 20; i++) frame();
    screenshot(`${SAVE}/strike_rubble_street.png`);
    // The buildings the blast pushed and did not overwhelm, the face it struck seen from 70 m
    // off along its way, and from the side.
    for (const [n, e] of m.yielding.met.slice(0, 2).entries()) {
        const D = m.city.masses.data, k = e.mass * MASS_FLOATS, h = D[k + 5];
        const mid = [D[k], D[k + 1] + 0.45 * h, D[k + 2]];
        m.lookAt([mid[0] - e.dir[0] * 90, mid[1] + 10, mid[2] - e.dir[2] * 90], mid);
        for (let i = 0; i < 20; i++) frame();
        screenshot(`${SAVE}/strike_pushed_${n}.png`);
        console.log(`  pushed ${n}: building ${e.g} at ${e.v.toFixed(0)} m/s, ${h.toFixed(0)} m high`);
    }
}
check(n > 1000, `a downtown strike throws thousands of chunks (${n})`);
check(under < n * 0.01, `they come down on the ground, not under it (${under} under)`);
check(m.blast.pending === 0, 'the front has reached every mass it will break');
{
    const s = m.breakage.stats;
    console.log(`  yielding: ${m.yielding.struck} buildings near the eye met as structures, ${m.yielding.pending} waiting, rays ${m.yielding.ms.rays.toFixed(0)} ms, blows ${m.yielding.ms.blows.toFixed(0)} ms, panes ${m.yielding.ms.panes.toFixed(0)} ms in all (the slowest patch ${m.yielding.ms.worstPatch.toFixed(1)} ms), waking asked in ${m.yielding.ms.wake.toFixed(1)} ms (the slowest ${m.yielding.ms.worstWake.toFixed(1)}); ${JSON.stringify(s)}`);
    check(m.yielding.struck > 0, 'the blast meets buildings near the eye as structures');
}
// The rubble is something to stand on: a ray down onto a landed chunk meets it, not the ground.
{
    let hits = 0, tried = 0, buildMs = 0;
    for (let i = 0; i < n && tried < 200; i += 97) {
        const { p } = m.flow.restPose(i);
        tried++;
        const h = m.world.raycast([p[0], p[1] + 30, p[2]], [0, -1, 0], 60);
        if (h && m.flow.tables.includes(h.body)) hits++;
    }
    const s = m.flow.stats;
    console.log(`  rubble: ${hits}/${tried} rays down onto chunks meet the rubble; ${s.boxes} boxes, built ${s.builds} times, ${(s.buildMs / Math.max(1, s.builds)).toFixed(1)} ms a build, the worst ${s.worstBuildMs.toFixed(1)} ms`);
    console.log(`  throwing: ${s.thrown} chunks in ${s.throwMs.toFixed(0)} ms (${(1000 * s.throwMs / Math.max(1, s.thrown)).toFixed(1)} us a chunk), the worst throw ${s.worstThrowMs.toFixed(1)} ms (${s.worstThrowN} chunks); the worst frame ${worstCpu.toFixed(1)} ms of CPU, ${worstGpu.toFixed(1)} ms of GPU`);
    check(m.flow.tables.length > 0 && hits > tried * 0.6, 'the landed rubble stands in the world');
}
console.log(failed ? `metropolis test_strike: ${failed} FAILED` : 'metropolis test_strike: ALL PASSED');
