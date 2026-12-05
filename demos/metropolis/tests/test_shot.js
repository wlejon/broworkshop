// Shots (the app's F and G) at downtown's tallest tower, struck through the wreck (lib/wreck):
// each half second's frame interval (frames in flight, as a window's) and what the wreck has
// cut, awake and moving, with a picture before and after.
//
//   bro-headless --width 1600 --height 960 demos/metropolis demos/metropolis/tests/test_shot.js \
//       -- [--g 4] [--f 6] [--seconds 6] [--shot out/shot.png]
import { waitFor } from "/lib/kit/test.js";
import { MASS_FLOATS } from "/lib/city/buildings.js";

waitFor(() => Boolean(globalThis.__metropolis), "mounted", 60000);
const m = globalThis.__metropolis;
let ready = false; m.whenReady().then(() => { ready = true; });
waitFor(() => ready, "ready", 600000);
waitFor(() => Boolean(m.wreck), "wreck", 120000);
perf.asyncShaders(true);
const argv = bro.app.argv;
const arg = (f, d) => argv.includes(f) ? argv[argv.indexOf(f) + 1] : d;

// The tallest mass within 600 m of downtown's centre, struck at half its height.
const c = m.site.centers[0], D = m.city.masses.data;
let best = -1, bh = 0;
for (let i = 0; i < m.city.masses.count; i++) {
    const k = i * MASS_FLOATS;
    if (Math.hypot(D[k] - c.x, D[k + 2] - c.z) > 600) continue;
    if (D[k + 5] > bh) { bh = D[k + 5]; best = i; }
}
const k = best * MASS_FLOATS, tx = D[k], tz = D[k + 2], ty = D[k + 1] + bh * 0.45;
const eye = [tx - 260, ty + 20, tz - 260], look = [tx, ty, tz];
console.log(`SHOT target mass ${best}: ${bh.toFixed(0)} m tall at (${tx.toFixed(0)}, ${tz.toFixed(0)})`);
m.lookAt(eye, look);
for (let i = 0; i < 120; i++) flush();
const out = arg('--shot', null);
if (out) screenshot(out.replace('.png', '_before.png'));

function runPipelined(n) {
    const ts = [];
    const tick = () => { ts.push(perf.now()); if (ts.length <= n) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const t0 = perf.now();
    runFrames(n, { stepMs: 1000 / 120 });
    const d = [];
    for (let i = 1; i < ts.length; i++) d.push(ts[i] - ts[i - 1]);
    d.sort((a, b) => a - b);
    return { mean: (perf.now() - t0) / n, p99: d[Math.min(d.length - 1, Math.floor(0.99 * d.length))], max: d[d.length - 1] };
}

// G shots spread across the tower's face, then F shots, one a few frames apart.
const ng = +arg('--g', 4), nf = +arg('--f', 6);
const aim = (dx, dy) => { m.lookAt(eye, [tx + dx, ty + dy, tz - dx]); flush(); };
for (let i = 0; i < ng; i++) { aim((i - (ng - 1) / 2) * 12, (i % 2) * 20 - 10); m.fireFromEye(400000, 2.5, 90); runFrames(4, { stepMs: 1000 / 120 }); }
for (let i = 0; i < nf; i++) { aim((i - (nf - 1) / 2) * 8, 40); m.fireFromEye(2000, 0.6, 150); runFrames(4, { stepMs: 1000 / 120 }); }
m.lookAt(eye, look);
let worst = 0;
const seconds = +arg('--seconds', 6);
for (let h = 0; h < seconds * 2; h++) {
    const p = runPipelined(60), s = m.wreck.stats;
    worst = Math.max(worst, p.p99);
    console.log(`SHOT t=${((h + 1) / 2).toFixed(1)} s: frame mean ${p.mean.toFixed(2)} p99 ${p.p99.toFixed(2)} max ${p.max.toFixed(2)} ms; ` +
                `chunks ${s.chunks}, awake ${s.awake}, moving ${s.moving}, gone ${s.gone}, standing ${s.standing}, fastest ${s.maxSpeed?.toFixed(1)} m/s`);
    if (out && h % 4 === 3) screenshot(out.replace('.png', `_${(h + 1) / 2}.png`));
}
console.log(`SHOT RESULT worst p99 frame interval ${worst.toFixed(2)} ms`);
