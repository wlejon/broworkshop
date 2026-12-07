// An asteroid's strike on downtown, and what the frame costs while the city comes down: the
// wreck (lib/wreck) stepped at 120 Hz in each measured frame, perf.measure's GPU total (scene
// + the wreck's kernels) and wall, a line a half second with how many of the city's bodies are
// awake and moving.
//
//   bro-headless --width 1920 --height 1080 demos/metropolis demos/metropolis/tests/bench_asteroid.js \
//       -- [--seconds 6] [--sub 8] [--shot path.png]
import { waitFor } from "/lib/kit/test.js";

waitFor(() => Boolean(globalThis.__metropolis), "mounted", 60000);
const m = globalThis.__metropolis;
let ready = false; m.whenReady().then(() => { ready = true; });
waitFor(() => ready, "ready", 600000);
document.getElementById('hud').hidden = true;
document.getElementById('hudHint').hidden = true;
perf.asyncShaders(true);
const argv = bro.app.argv;
const arg = (f, d) => argv.includes(f) ? argv[argv.indexOf(f) + 1] : d;

waitFor(() => Boolean(m.wreck), "wreck", 120000);
const wreck = m.wreck;
const c = m.site.centers[0], ground = m.city.graded(c.x, c.z);
// (--eye dx,dy,dz: where it is watched from, off the strike.)
const off = arg('--eye', '-1600,700,-1300').split(',').map(Number);
const eye = [c.x + off[0], ground + off[1], c.z + off[2]], look = [c.x, ground + 60, c.z];
// (--night: struck at night, the fireball the city's light and its shadows.)
if (bro.app.argv.includes("--night")) m.setTimeMode("night");
m.lookAt(eye, look);
for (let i = 0; i < 200; i++) flush();
const f = (s) => `${s.mean.toFixed(2)}/${s.p99.toFixed(2)}/${s.max.toFixed(2)}`;
const base = perf.measure({ frames: 120, budget: 1000 / 120, step: () => m.lookAt(eye, look) });
console.log(`ASTEROID before: total ${f(base.total)} wall ${f(base.wall)} (mean/p99/max ms)`);

// (The app's own strike: the asteroid seen coming for 2 s, then the impact; the app's frame
// steps the wreck, at the 120 Hz perf.measure's frames are timed at.)
// (--amp m: the shock's lift at 1 km; --crater, --blast m: the strike's size.)
const so = {};
if (arg('--amp', null)) so.shock = { amp: +arg('--amp', 1.5) };
if (arg('--crater', null)) so.crater = +arg('--crater', 300);
if (arg('--blast', null)) so.blast = +arg('--blast', 1200);
if (arg('--throw', null)) so.speed = +arg('--throw', 120);
m.strike([c.x, ground, c.z], so);
const seconds = +arg('--seconds', 8);
let worst = 0, peakAwake = 0, peakMoving = 0;
const followed = [];
const shots = arg('--shot', null);
// (--pipelined: each half second run by the window's own frame loop instead, frames in flight
// as a window's are and the kernels untimed, each frame's real interval taken from a rAF; the
// main thread's CPU ms a frame beside it. What a 120 Hz window keeps up with.)
const pipelined = argv.includes('--pipelined'), paced = argv.includes('--paced');
let worstWall = 0, worstCpu = 0;
function runPipelined(n) {
    const ts = [], tc = [];
    const tick = () => { ts.push(perf.now()); tc.push(perf.threadCpuMs()); if (ts.length <= n) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const c0 = perf.threadCpuMs(), t0 = perf.now(), sw0 = perf.shaderWork();
    // (--paced: each frame held to a 120 Hz window's 8.33 ms of wall time, as vsync holds it, the
    // GPU idle between: what the wreck's steps beside the frames get in a window. Unpaced, the
    // frames come back to back and leave them none.)
    if (paced) {
        for (let i = 0; i < n; i++) {
            runFrames(1, { stepMs: 1000 / 120 });
            // (Spun, not slept: headless's sleep() is the virtual clock's.)
            const until = t0 + (i + 1) * 1000 / 120;
            while (perf.now() < until) { /* the GPU at the steps meanwhile */ }
        }
    } else runFrames(n, { stepMs: 1000 / 120 });
    const wallMs = perf.now() - t0, cpu = (perf.threadCpuMs() - c0) / n, sw1 = perf.shaderWork();
    const d = [];
    let slow = null;
    for (let i = 1; i < ts.length; i++) {
        d.push(ts[i] - ts[i - 1]);
        if (!slow || ts[i] - ts[i - 1] > slow.wall) slow = { wall: ts[i] - ts[i - 1], cpu: tc[i] - tc[i - 1] };
    }
    d.sort((a, b) => a - b);
    const q = (p) => d.length ? d[Math.min(d.length - 1, Math.floor(p * d.length))] : NaN;
    // (The slowest frame: its interval and the main thread's CPU in it, a wait where they differ;
    // and the shaders first built over the run.)
    const shaders = `${sw1.pipelines - sw0.pipelines} pipelines ${(sw1.pipelineMs - sw0.pipelineMs).toFixed(1)} ms, ` +
                    `${sw1.stages - sw0.stages} stages ${(sw1.stageMs - sw0.stageMs).toFixed(1)} ms`;
    return { mean: wallMs / n, p50: q(0.5), p99: q(0.99), max: d[d.length - 1], cpu, count: d.length, slow, shaders };
}
for (let k = 0; k < seconds * 2; k++) {
    if (pipelined) {
        // (--profile: the main thread sampled over the half second after the strike's, its report
        // printed; --profile-at T the half second ending at T s (0: the strike's).)
        const prof = argv.includes('--profile') && k === Math.round(2 * (+arg('--profile-at', 0.5) + 2)) - 1;
        if (prof) bro.profiler.start({ hz: 2000 });
        const p = runPipelined(60);
        if (prof) console.log(bro.profiler.stop({ report: true, callers: true, top: 25 }).report);
        const s = wreck.stats;
        const vf = s.volume ? s.movingVolume / s.volume : 0;
        peakAwake = Math.max(peakAwake, s.awake / s.bodies); peakMoving = Math.max(peakMoving, vf);
        worstWall = Math.max(worstWall, p.p99); worstCpu = Math.max(worstCpu, p.cpu);
        console.log(`ASTEROID t=${((k + 1) / 2 - 2).toFixed(1)} s: frame interval mean ${p.mean.toFixed(2)} p50 ${p.p50.toFixed(2)} p99 ${p.p99.toFixed(2)} max ${p.max.toFixed(2)} ms ` +
                    `(${p.count} frames), main thread cpu ${p.cpu.toFixed(2)} ms a frame; awake ${s.awake} of ${s.bodies}, moving ${(100 * vf).toFixed(1)}% of the volume`);
        // (The wreck's steps run beside the frames: how much of the half second's wall time they
        // kept up with, and how long the drawing was held for them.)
        console.log(`ASTEROID   physics at ${s.physT.toFixed(2)} s, held ${s.held.toFixed(2)} s so far`);
        if (p.slow && p.slow.wall > 12)
            console.log(`ASTEROID   slowest frame ${p.slow.wall.toFixed(1)} ms, main thread cpu ${p.slow.cpu.toFixed(1)} ms in it; shaders built: ${p.shaders}`);
        if (shots && k % 2 === 1) screenshot(shots.replace('.png', `_${(k + 1) / 2}.png`));
        continue;
    }
    const r = perf.measure({ frames: 60, budget: 1000 / 120, step: () => m.lookAt(eye, look) });
    const s = wreck.stats;
    const vf = s.volume ? s.movingVolume / s.volume : 0;
    peakAwake = Math.max(peakAwake, s.awake / s.bodies); peakMoving = Math.max(peakMoving, vf); worst = Math.max(worst, r.total.p99);
    const ks = Object.entries(r.kernelsBy).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n, v]) => `${n} ${v.toFixed(2)}`).join(', ') +
               ' | passes ' + Object.entries(r.passes ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([n, v]) => `${n} ${v.toFixed(2)}`).join(', ') +
               ` | refine ${r.refine?.mean?.toFixed(2)} ` + Object.entries(r.backgroundBy ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n, v]) => `${n} ${v.toFixed(2)}`).join(', ');
    console.log(`ASTEROID t=${((k + 1) / 2 - 2).toFixed(1)} s: total ${f(r.total)} gpu ${r.gpu.mean.toFixed(2)} kernels ${r.kernels.mean.toFixed(2)} wall ${f(r.wall)}; ` +
                `bodies ${s.bodies} (pieces ${s.pieces},${s.standing} standing) fastest ${s.maxSpeed?.toFixed(0)} m/s (${s.fast} over 30, ${s.over2} over 2, ${s.spinning} spinning over 30, ${s.free} touching nothing), awake ${s.awake} moving ${s.moving} (${(100 * vf).toFixed(1)}% of the volume) gone ${s.gone}; contacts ${(s.contacts / Math.max(1, s.awake)).toFixed(1)} near ${(s.near / Math.max(1, s.awake)).toFixed(1)} a body; ${ks}`);
    // (--awake: what is still awake, by speed and by height over the city's ground, and the
    // fastest few: what keeps the strike from settling.)
    if (argv.includes('--awake') && k % 2 === 1) {
        const x = new Float32Array(s.bodies * 16);
        wreck.X.read(x);
        const bySpeed = [0, 0, 0, 0, 0], byUp = [0, 0, 0, 0, 0], fast = [], mid = { n: 0, vy: 0, up: 0, mass: 0, r: 0, spin: 0, d: [0, 0, 0, 0] };
        for (let i = 0; i < s.bodies; i++) {
            const o = 16 * i;
            if (x[o + 3] < 0.5) continue;
            const sp = Math.hypot(x[o + 8], x[o + 9], x[o + 10]), up = x[o + 1] - m.city.graded(x[o], x[o + 2]);
            bySpeed[sp < 0.2 ? 0 : sp < 1 ? 1 : sp < 5 ? 2 : sp < 30 ? 3 : 4]++;
            byUp[up < -20 ? 0 : up < 5 ? 1 : up < 30 ? 2 : up < 100 ? 3 : 4]++;
            if (sp > 30) fast.push([sp, i, up, x[o + 9], x[o], x[o + 2], x[o + 15]]);
            if (sp >= 1 && sp < 5) { mid.n++; mid.vy += x[o + 9]; mid.up += Math.abs(x[o + 9]) / sp; mid.mass += i < wreck.M ? 1 : 0; mid.r += x[o + 15];
                                     mid.spin += Math.hypot(x[o + 12], x[o + 13], x[o + 14]) * x[o + 15];
                                     const dc = Math.hypot(x[o] - c.x, x[o + 2] - c.z); mid.d[dc < 150 ? 0 : dc < 300 ? 1 : dc < 800 ? 2 : 3]++; }
        }
        if (mid.n) console.log(`  1-5 m/s: ${mid.n}, mean vy ${(mid.vy / mid.n).toFixed(2)}, |vy|/speed ${(mid.up / mid.n).toFixed(2)}, ` +
                               `${mid.mass} masses, mean radius ${(mid.r / mid.n).toFixed(1)}, mean edge spin ${(mid.spin / mid.n).toFixed(1)} m/s; ` +
                               `from the strike <150 m ${mid.d[0]}, <300 ${mid.d[1]}, <800 ${mid.d[2]}, more ${mid.d[3]}`);
        fast.sort((a, b) => b[0] - a[0]);
        // (A few of them followed from the first look: how each moves, half second by half second.)
        if (!followed.length && k >= 19) {
            for (let i = wreck.M; i < s.bodies && followed.length < 6; i += 53) {
                const o = 16 * i, sp = Math.hypot(x[o + 8], x[o + 9], x[o + 10]);
                if (x[o + 3] > 0.5 && sp >= 1 && sp < 5 && Math.hypot(x[o] - c.x, x[o + 2] - c.z) > 800) followed.push(i);
            }
        }
        for (const i of followed) {
            const o = 16 * i;
            console.log(`    follow ${i < wreck.M ? 'mass' : 'piece'} ${i}: state ${x[o + 3]}, ${(x[o + 1] - m.city.graded(x[o], x[o + 2])).toFixed(1)} m up, ` +
                        `v (${x[o + 8].toFixed(2)}, ${x[o + 9].toFixed(2)}, ${x[o + 10].toFixed(2)}), edge spin ${(Math.hypot(x[o + 12], x[o + 13], x[o + 14]) * x[o + 15]).toFixed(2)}, ` +
                        `radius ${x[o + 15].toFixed(1)}, at (${x[o].toFixed(1)}, ${x[o + 2].toFixed(1)})`);
        }
        const ov = new Int32Array(4);
        wreck.OV.read(ov);
        console.log(`  dropped ever: neighbours ${ov[0]}, contacts ${ov[1]}`);
        console.log(`  pieces ${s.pieces}; awake by speed <0.2 ${bySpeed[0]}, <1 ${bySpeed[1]}, <5 ${bySpeed[2]}, <30 ${bySpeed[3]}, more ${bySpeed[4]}; ` +
                    `by height under -20 m ${byUp[0]}, <5 ${byUp[1]}, <30 ${byUp[2]}, <100 ${byUp[3]}, more ${byUp[4]}`);
        for (const [sp, i, up, vy, bx, bz, rad] of fast.slice(0, 4))
            console.log(`    body ${i}: ${sp.toFixed(0)} m/s (up ${vy.toFixed(0)}), ${up.toFixed(0)} m over the ground at (${bx.toFixed(0)}, ${bz.toFixed(0)}), radius ${rad.toFixed(1)}`);
    }
    for (const sp of r.spikes ?? []) {
        const top = Object.entries({ ...sp.passes, ...sp.kernelsBy }).sort((a, b) => b[1] - a[1]).slice(0, 16).map(([n, v]) => `${n} ${v.toFixed(2)}`).join(', ');
        console.log(`ASTEROID   spike frame ${sp.frame}: ${sp.total.toFixed(2)} ms (gpu ${sp.gpu.toFixed(2)}, kernels ${sp.kernels.toFixed(2)}): ${top}`);
    }
    if (shots && k % 2 === 1) screenshot(shots.replace('.png', `_${(k + 1) / 2}.png`));
}
if (pipelined) console.log(`ASTEROID RESULT (pipelined) worst p99 frame interval ${worstWall.toFixed(2)} ms, worst main thread cpu ${worstCpu.toFixed(2)} ms a frame`);
console.log(`ASTEROID RESULT peak awake ${(100 * peakAwake).toFixed(1)}% of bodies, peak moving ${(100 * peakMoving).toFixed(1)}% of the city's volume, worst p99 total ${worst.toFixed(2)} ms`);
