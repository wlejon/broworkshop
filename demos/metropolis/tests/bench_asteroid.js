// An asteroid's strike on downtown, and what the frame costs while the city comes down: the
// wreck (lib/wreck) stepped at 120 Hz in each measured frame, perf.measure's GPU total (scene
// + the wreck's kernels) and wall, a line a half second with how many of the city's bodies are
// awake and moving.
//
//   bro-headless --width 1920 --height 1080 demos/metropolis demos/metropolis/tests/bench_asteroid.js \
//       -- [--seconds 6] [--sub 8] [--shot path.png]
import { waitFor } from "/lib/kit/test.js";
import { createWreck } from "/lib/wreck/solver.js";

waitFor(() => Boolean(globalThis.__metropolis), "mounted", 60000);
const m = globalThis.__metropolis;
let ready = false; m.whenReady().then(() => { ready = true; });
waitFor(() => ready, "ready", 600000);
document.getElementById('hud').hidden = true;
document.getElementById('hudHint').hidden = true;
perf.asyncShaders(true);
const argv = bro.app.argv;
const arg = (f, d) => argv.includes(f) ? argv[argv.indexOf(f) + 1] : d;

let wreck = null, err = null;
createWreck(m.scene, m.city, m.buildings, { substeps: +arg('--sub', 4), every: +arg('--every', 2), amp: +arg('--amp', 1.5) }).then((w) => { wreck = w; }, (e) => { err = e; });
waitFor(() => wreck || err, "wreck", 120000);
if (err) throw err;
const c = m.site.centers[0], ground = m.city.graded(c.x, c.z);
const eye = [c.x - 1600, ground + 700, c.z - 1300], look = [c.x, ground + 60, c.z];
m.lookAt(eye, look);
for (let i = 0; i < 200; i++) flush();
const f = (s) => `${s.mean.toFixed(2)}/${s.p99.toFixed(2)}/${s.max.toFixed(2)}`;
const base = perf.measure({ frames: 120, budget: 1000 / 120, step: () => m.lookAt(eye, look) });
console.log(`ASTEROID before: total ${f(base.total)} wall ${f(base.wall)} (mean/p99/max ms)`);

wreck.impact({ position: [c.x, ground, c.z] });
const seconds = +arg('--seconds', 6);
let worst = 0, peakAwake = 0, peakMoving = 0;
const shots = arg('--shot', null);
for (let k = 0; k < seconds * 2; k++) {
    const r = perf.measure({ frames: 60, budget: 1000 / 120, step: () => { m.lookAt(eye, look); wreck.update(1 / 120); } });
    const s = wreck.stats;
    const vf = s.volume ? s.movingVolume / s.volume : 0;
    peakAwake = Math.max(peakAwake, s.awake / s.bodies); peakMoving = Math.max(peakMoving, vf); worst = Math.max(worst, r.total.p99);
    const ks = Object.entries(r.kernelsBy).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, v]) => `${n} ${v.toFixed(2)}`).join(', ');
    console.log(`ASTEROID t=${((k + 1) / 2).toFixed(1)} s: total ${f(r.total)} gpu ${r.gpu.mean.toFixed(2)} kernels ${r.kernels.mean.toFixed(2)} wall ${f(r.wall)}; ` +
                `bodies ${s.bodies} (chunks ${s.chunks}) awake ${s.awake} moving ${s.moving} (${(100 * vf).toFixed(1)}% of the volume) gone ${s.gone}; contacts ${(s.contacts / Math.max(1, s.awake)).toFixed(1)} near ${(s.near / Math.max(1, s.awake)).toFixed(1)} a body; ${ks}`);
    if (shots && k % 2 === 1) screenshot(shots.replace('.png', `_${(k + 1) / 2}.png`));
}
console.log(`ASTEROID RESULT peak awake ${(100 * peakAwake).toFixed(1)}% of bodies, peak moving ${(100 * peakMoving).toFixed(1)}% of the city's volume, worst p99 total ${worst.toFixed(2)} ms`);
