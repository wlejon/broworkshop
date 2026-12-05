// What a building struck costs the frame: a striker thrown from the eye at a building
// (wreck_sites.js), the building woken by the pipeline the app wakes by (nothing made ready
// first), and each frame's time split into the physics' step (afterStep), the GPU's passes,
// each subsystem's update and the rest. Not a test: numbers to work the physics against.
//
//   bro-headless --width 1920 --height 1080 demos/metropolis demos/metropolis/tests/probe_wreck.js \
//       -- [--site midrise] [--shot G|F] [--frames 360] [--every 10] [--profile] [--slow-profile]
//
// A frame over 8 ms is always printed. --profile: bronze's sampler over the whole strike;
// --slow-profile: over each frame, reported for the ones over 8 ms. (Headless runs its
// collections where the heap asks, not between frames as a window does: a frame with
// little physics and a large "rest" is often one; BRASS_GC_LOG=1 shows them.)

import { waitFor, frames } from "/lib/kit/test.js";
import { wreckSites, frontPoint } from "/app/tests/wreck_sites.js";

waitFor(() => Boolean(globalThis.__metropolis), "mounted", 60000);
const m = globalThis.__metropolis;
let ready = false; m.whenReady().then(() => { ready = true; });
waitFor(() => ready, "ready", 600000);
document.getElementById('hud').hidden = true;
document.getElementById('hudHint').hidden = true;
const argv = bro.app.argv;
const arg = (f, d) => argv.includes(f) ? argv[argv.indexOf(f) + 1] : d;
const d = m.destruction;
// (Pipelines built off the frame, as a window builds them.)
perf.asyncShaders(true);

// The physics' part of each step.
let simMs = 0;
const after = d.afterStep;
d.afterStep = () => { const t = perf.now(); after(); simMs += perf.now() - t; };

const g = wreckSites(m.city, m.site.centers[0])[arg('--site', 'midrise')];
const { p, n } = frontPoint(m.city, g, 0.5);
const side = [n[2], 0, -n[0]];
const eye = [p[0] + n[0] * 60 + side[0] * 30, p[1] + 48, p[2] + n[2] * 60 + side[2] * 30];
m.lookAt(eye, p);
frames(60);
perf.gpuPasses();

const parts = {};
for (const [o, k] of [[m.terrain, 'terrain'], [m.cars, 'cars'], [m.sky, 'sky'], [m.interiors, 'interiors'], [m.buildings, 'buildings'], [d, 'destruction']]) {
    const f = o.update.bind(o);
    o.update = (...a) => { const t = perf.now(); const r = f(...a); parts[k] = (parts[k] ?? 0) + perf.now() - t; return r; };
}
const frame = () => {
    simMs = 0;
    for (const k in parts) parts[k] = 0;
    const t = perf.now();
    advanceTime(1000 / 60);
    flush();
    const ms = perf.now() - t;
    let gpu = 0;
    for (const v of Object.values(perf.gpuPasses())) if (typeof v === 'number') gpu += v;
    const js = Object.entries(parts).filter(([, v]) => v > 0.5).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ');
    const jsSum = Object.values(parts).reduce((a, b) => a + b, 0);
    return { ms, sim: simMs, gpu, js, rest: ms - jsSum - simMs };
};
let base = 0;
for (let i = 0; i < 60; i++) base += frame().ms;
console.log(`before: ${(base / 60).toFixed(2)} ms a frame`);

// F: a shell; G: a mech's weight thrown.
const shots = { F: [2000, 0.6, 150], G: [400000, 2.5, 90] };
const [mass, radius, speed] = shots[arg('--shot', 'G')];
const prof = argv.includes('--profile'), slowProf = argv.includes('--slow-profile');
if (prof) bro.profiler.start({ hz: 2000 });
const dir = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]], l = Math.hypot(...dir);
d.fire({ shape: 'sphere', radius, mass, position: eye.map((e, i) => e + dir[i] / l * (radius + 2)), velocity: dir.map((x) => x / l * speed) });

const N = +arg('--frames', 360), every = +arg('--every', 10);
let worst = 0, sum = 0, simSum = 0, gpuSum = 0, over = 0;
for (let i = 0; i < N; i++) {
    if (slowProf) bro.profiler.start({ hz: 4000 });
    const f = frame();
    if (slowProf) {
        const r = bro.profiler.stop({ report: true, top: 25 });
        if (f.ms > 8) console.log(`profile of frame ${i} (${f.ms.toFixed(1)} ms):\n` + r.report.split('\n').slice(0, 22).join('\n'));
    }
    sum += f.ms; simSum += f.sim; gpuSum += f.gpu;
    if (f.ms > 8) over++;
    worst = Math.max(worst, f.ms);
    if (i % every === 0 || f.ms > 8) {
        const s = d.stats;
        console.log(`f ${String(i).padStart(3)}: ${f.ms.toFixed(2).padStart(6)} ms, sim ${f.sim.toFixed(2).padStart(6)}, gpu ${f.gpu.toFixed(2)}; ` +
            `bodies ${s.bodies} awake ${s.awake} cells ${s.cells} loose ${s.loose} groups ${s.groups} wanted ${s.wanted} describing ${s.describing}; ` +
            `updates [${f.js}], rest ${f.rest.toFixed(1)}`);
    }
}
console.log(`strike: mean ${(sum / N).toFixed(2)} ms (sim ${(simSum / N).toFixed(2)}, gpu ${(gpuSum / N).toFixed(2)}), worst ${worst.toFixed(1)}, ${over} over 8 ms`);
if (prof) {
    const r = bro.profiler.stop({ report: true, callers: true });
    console.log(r.report.split('\n').slice(0, 30).join('\n'));
    // What the sim's and the drawing's own functions call.
    const F = r.functions, from = /^(adopt|adoptReady|aroundNext|along|ahead|want|pump|near|dist|onSnapshot|applyWoken|applyRestored|send|afterStep|collect|step|layTiles|requestTiles|enforceGlobalBudget|checkRestore|setDents|setPanes) /;
    const rows = r.callers.filter((e) => from.test(F[e.caller].name)).sort((a, b) => b.count - a.count).slice(0, 40);
    for (const e of rows) console.log(`${String(e.count).padStart(5)} ${F[e.caller].name.split(' ')[0]} -> ${F[e.callee].name.slice(0, 90)}`);
}
