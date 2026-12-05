// Shots (the app's F and G) at downtown's tallest tower, struck through the wreck (lib/wreck):
// each half second's frame interval (frames in flight, as a window's) and what the wreck has
// cut, awake and moving, with a picture before and after.
//
//   bro-headless --width 1600 --height 960 demos/metropolis demos/metropolis/tests/test_shot.js \
//       -- [--g 4] [--f 6] [--seconds 6] [--shot out/shot.png] [--every 4]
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

// The tallest mass from `--ring a,b` m of downtown's centre (0 to 600), struck at half its height.
const c = m.site.centers[0], D = m.city.masses.data;
const [r0, r1] = arg('--ring', '0,600').split(',').map(Number);
// (--below h: the tallest under h m, for a mid-rise or a house.)
const below = +arg('--below', 1e9);
let best = -1, bh = 0;
for (let i = 0; i < m.city.masses.count; i++) {
    const k = i * MASS_FLOATS;
    const r = Math.hypot(D[k] - c.x, D[k + 2] - c.z);
    if (r < r0 || r > r1 || D[k + 5] >= below) continue;
    if (D[k + 5] > bh) { bh = D[k + 5]; best = i; }
}
const k = best * MASS_FLOATS, tx = D[k], tz = D[k + 2], ty = D[k + 1] + bh * 0.45;
// (--back m: how far off along each of x and z it is watched from.)
const back = +arg('--back', 260);
// (--up m: how far over the struck point. Of eight ways round it, the first it is seen from
// with nothing in between.)
const up = +arg('--up', 20);
let eye = [tx - back, ty + up, tz - back];
const look = [tx, ty, tz];
for (let a = 0; a < 8; a++) {
    const e = [tx + Math.cos(a * Math.PI / 4 + 3.93) * back * 1.41, ty + up, tz + Math.sin(a * Math.PI / 4 + 3.93) * back * 1.41];
    const d = [tx - e[0], ty - e[1], tz - e[2]], l = Math.hypot(...d);
    const hit = m.rayCity(e, d.map((v) => v / l), l + 50);
    if (hit?.mass === best) { eye = e; break; }
}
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
// (--every n: a picture each n half seconds, named by the half second.)
const every = +arg('--every', 4);
for (let h = 0; h < seconds * 2; h++) {
    const p = runPipelined(60), s = m.wreck.stats;
    worst = Math.max(worst, p.p99);
    console.log(`SHOT t=${((h + 1) / 2).toFixed(1)} s: frame mean ${p.mean.toFixed(2)} p99 ${p.p99.toFixed(2)} max ${p.max.toFixed(2)} ms; ` +
                `chunks ${s.chunks}, awake ${s.awake}, moving ${s.moving}, gone ${s.gone}, standing ${s.standing}, fastest ${s.maxSpeed?.toFixed(1)} m/s`);
    if (argv.includes('--pieces')) {
        // (The chunks cut so far: loose, fallen, and in a falling piece of two or more.)
        const w = m.wreck, n = s.chunks, ci = new Int32Array(n * 8), lb = new Int32Array(n);
        w.CI.read(ci); w.LB.read(lb);
        const size = new Map();
        let loose = 0, fell = 0;
        for (let c = 0; c < n; c++) {
            if (ci[8 * c + 7] & 16) loose++; else if (ci[8 * c + 7] & 32) fell++;
            if (lb[c] >= 0) size.set(lb[c], (size.get(lb[c]) ?? 0) + 1);
        }
        const big = [...size.values()].filter((v) => v > 1).sort((a, b) => b - a);
        // (What flies up: thrown out of something it was pushed into, not fallen.)
        const x = new Float32Array((w.M + n) * 16);
        w.X.read(x);
        let up = 0, upMax = 0, halfMin = 1e9;
        for (let c = 0; c < n; c++) {
            const o = 16 * (w.M + c);
            if (x[o + 3] < 0.5) continue;
            if (x[o + 9] > 5) up++;
            if (x[o + 9] > upMax && argv.includes('--risers')) {
                console.log(`    riser chunk ${c}: up ${x[o + 9].toFixed(1)} v (${x[o + 8].toFixed(1)}, ${x[o + 10].toFixed(1)}) radius ${x[o + 15].toFixed(2)} ` +
                            `spin ${(Math.hypot(x[o + 12], x[o + 13], x[o + 14]) * x[o + 15]).toFixed(1)} m/s at the edge, y ${x[o + 1].toFixed(0)}, bits ${ci[8 * c + 7]}, piece ${lb[c]}`);
            }
            upMax = Math.max(upMax, x[o + 9]);
        }
        console.log(`  pieces: loose ${loose}, fallen ${fell}, pieces of 2+: ${big.length} (${big.slice(0, 8).join(' ')}); ` +
                    `${up} rising over 5 m/s, fastest up ${upMax.toFixed(1)} m/s`);
    }
    if (out && h % every === every - 1) screenshot(out.replace('.png', `_${String(h + 1).padStart(2, '0')}.png`));
}
console.log(`SHOT RESULT worst p99 frame interval ${worst.toFixed(2)} ms`);
