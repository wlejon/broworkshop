// What the city's shaders cost to bring up, from a cold or a warm cache:
// the wall time to ready and the pipelines and brokernel stages built by
// then (perf.shaderWork), then a drive down the longest arterial near
// downtown and a building struck, each logging the pipelines and stages
// built and the draws skipped while they built (cullStats.pipelineSkips),
// frames drawn as a window draws them (perf.asyncShaders(true)). Not a test:
// numbers to compare before and after a change to the scene's shaders.
//
// Cold (empty caches):
//   BRO_KERNEL_CACHE_DIR=<empty dir> BRO_PIPELINE_CACHE_DIR=<empty dir> \
//   bro-headless --width 1920 --height 1080 demos/metropolis demos/metropolis/tests/shader_load.js
// Warm: the same again without the variables (or with the same dirs).
//   --drive n (frames, 60 a second at --speed m/s)  --wreck n (frames after the strike)

import { waitFor, pumpUntil, frames } from "/lib/kit/test.js";
import { wreckSites, STRIKERS, frontPoint } from "/app/tests/wreck_sites.js";

const t0 = Date.now();
const work = () => perf.shaderWork();
waitFor(() => Boolean(globalThis.__metropolis), "mounted", 60000);
const m = globalThis.__metropolis;
let ready = false; m.whenReady().then(() => { ready = true; });
waitFor(() => ready, "ready", 600000);
const readyMs = Date.now() - t0;
const w0 = work();
console.log(`ready ${readyMs} ms: ${w0.pipelines} pipelines (${w0.pipelineMs.toFixed(0)} ms), ` +
    `${w0.stages} stages (${w0.stageMs.toFixed(0)} ms)`);
document.getElementById('hud').hidden = true;
document.getElementById('hudHint').hidden = true;
perf.asyncShaders(true);

const argv = bro.app.argv;
const arg = (f, d) => argv.includes(f) ? argv[argv.indexOf(f) + 1] : d;

// A phase: n frames of `pose(i)`, the work built and the draws skipped.
const phase = (name, n, pose) => {
    const a = work(), s0 = Date.now();
    let skips = 0, skipFrames = 0, worst = 0;
    for (let i = 0; i < n; i++) {
        const ft = Date.now();
        pose(i);
        advanceTime(1000 / 60); flush();
        worst = Math.max(worst, Date.now() - ft);
        const k = m.scene.cullStats().pipelineSkips;
        skips += k; if (k > 0) skipFrames++;
    }
    const b = work();
    console.log(`${name}: ${n} frames in ${Date.now() - s0} ms (worst ${worst} ms); ` +
        `${b.pipelines - a.pipelines} pipelines (${(b.pipelineMs - a.pipelineMs).toFixed(0)} ms), ` +
        `${b.stages - a.stages} stages (${(b.stageMs - a.stageMs).toFixed(0)} ms); ` +
        `${skips} draws skipped over ${skipFrames} frames`);
};

// The drive: the longest arterial within 1.5 km of downtown, 2 m up.
const c = m.site.centers[0];
let best = null;
for (const e of m.city.graph.edges) {
    if (e.kind !== 'arterial') continue;
    const p = e.pts, k = (p.length / 4 | 0) * 2;
    if (Math.hypot(p[k] - c.x, p[k + 1] - c.z) > 1500) continue;
    let len = 0;
    for (let i = 2; i < p.length; i += 2) len += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    if (!best || len > best.len) best = { e, len };
}
const P = best.e.pts, Y = best.e.ys;
const cum = [0];
for (let i = 2; i < P.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]));
const at = (s) => {
    s = Math.max(0, Math.min(cum[cum.length - 1] - 1e-3, s));
    let i = 1; while (cum[i] < s) i++;
    const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1]);
    const a = i - 1;
    return [P[2 * a] + (P[2 * i] - P[2 * a]) * t, Y[a] + (Y[i] - Y[a]) * t, P[2 * a + 1] + (P[2 * i + 1] - P[2 * a + 1]) * t];
};
const speed = +arg('--speed', 20);
phase('drive', +arg('--drive', 600), (i) => {
    const s = i / 60 * speed, p = at(s), q = at(s + 30);
    m.lookAt([p[0], p[1] + 2, p[2]], [q[0], q[1] + 1.2, q[2]]);
});

// The strike: a midrise hit as look_wreck.js hits it, watched from across the street.
const g = wreckSites(m.city, m.site.centers[0]).midrise;
const { p, n } = frontPoint(m.city, g, 0.5);
const S = STRIKERS.G;
const side = [n[2], 0, -n[0]];
const eye = [p[0] + n[0] * 60 + side[0] * 30, p[1] + 48, p[2] + n[2] * 60 + side[2] * 30];
m.lookAt(eye, p);
frames(30);
const d = m.destruction;
// Woken before it is struck (the steps here run faster than the clock it is planned by).
d.wake([g]);
pumpUntil(() => d.settled, 20000, 1);
d.fire({ shape: S.shape, ...(S.half ? { halfExtents: S.half } : { radius: S.radius }), mass: S.mass,
    position: [p[0] + n[0] * 14, p[1], p[2] + n[2] * 14], velocity: [-n[0] * S.speed, 0, -n[2] * S.speed] });
phase('wreck', +arg('--wreck', 240), () => {
    m.lookAt(eye, p);
    let done = false;
    d.stepToAsync(d.tick + 1).then(() => { done = true; });
    pumpUntil(() => done, 5000, 1);
});
const w = work();
console.log(`total: ${w.pipelines} pipelines (${w.pipelineMs.toFixed(0)} ms), ${w.stages} stages (${w.stageMs.toFixed(0)} ms)`);
