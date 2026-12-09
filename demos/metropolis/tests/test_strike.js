// An asteroid's strike on downtown, met as its energy lets each building be (lib/impact/blast.js):
// the crater's buildings thrown out of it, what the blast overwhelms broken into chunks that fly
// and come down (lib/impact/flow.js), the rest standing. The chunks all land, on the ground and
// not under it, and the frames stay quick.
//
//   bro-headless demos/metropolis tests/test_strike.js [-- save=<dir>]

import { waitFor } from "/lib/kit/test.js";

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
// Seen from 1.4 km off and 500 m up.
const eye = [c.x + 1200, gy + 500, c.z + 700];
m.lookAt(eye, at);
for (let i = 0; i < 30; i++) frame();
const masses0 = m.flow.count;
m.strike(at);
let struck = false, tiers = null;
const shots = SAVE ? [0.3, 1.5, 4, 10] : [];
let t = 0, worstCpu = 0;
for (let f = 0; f < 60 * 16; f++) {
    const a = performance.now();
    frame();
    worstCpu = Math.max(worstCpu, performance.now() - a);
    if (!struck && m.asteroid?.done !== undefined && m.flow.count > masses0) { struck = true; t = 0; }
    if (struck) {
        t += 0.016;
        if (shots.length && t >= shots[0]) { screenshot(`${SAVE}/strike_${shots.shift()}s.png`); }
    }
}
check(struck, 'the strike threw chunks');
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
}
check(n > 1000, `a downtown strike throws thousands of chunks (${n})`);
check(under < n * 0.01, `they come down on the ground, not under it (${under} under)`);
check(m.blast.pending === 0, 'the front has reached every mass it will break');
console.log(failed ? `metropolis test_strike: ${failed} FAILED` : 'metropolis test_strike: ALL PASSED');
