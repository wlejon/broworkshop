// Metropolis's buildings break (world/breakage.js): a ball fired from the eye at a downtown
// tower wakes it into its structure before it arrives; a light, slow ball comes off it whole,
// and a heavy, fast one dents it (and tears it, past what the widest dent takes). The tower's
// boxes are out of the instance table while it is woken.
//
//   bro-headless demos/metropolis tests/test_breakage.js [-- save=<dir>]

import { waitFor } from "/lib/kit/test.js";
import { MASS_FLOATS } from "/lib/city/buildings.js";

const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) failed++; };
let failed = 0;
// `save=<dir>`: a picture from the eye of where each ball struck, after.
const SAVE = bro.app.argv.find((a) => a.startsWith('save='))?.slice(5);

waitFor(() => Boolean(globalThis.__metropolis), 'mounted', 60000);
const m = globalThis.__metropolis;
let ready = false;
m.whenReady().then(() => { ready = true; });
waitFor(() => ready, 'ready', 600000);
if (SAVE) {
    waitFor(() => document.getElementById('loading')?.hidden, 'loading screen gone', 240000);
    for (const id of ['hud', 'hudHint']) document.getElementById(id).hidden = true;
}
const w = m.world, D = m.city.masses.data, br = m.breakage;
check(Boolean(br), 'breakage made');
const buildingOf = (i) => br.destruction.buildingOf(i);
const frame = () => { advanceTime(16); flush(); };

// Downtown's masses over 40 m tall, nearest the first centre first.
const c = m.site.centers[0];
const towers = [];
for (let i = 0; i < m.city.masses.count; i++) {
    const k = i * MASS_FLOATS;
    if (D[k + 5] > 40 && D[k + 4] > 8 && D[k + 6] > 8) towers.push({ i, d: Math.hypot(D[k] - c.x, D[k + 2] - c.z) });
}
towers.sort((a, b) => a.d - b.d);

// A shot at a tower from `back` m off one of its faces, at 15 m up: the first of them (from
// tower `from` on) whose line meets that face first, from an eye in the open.
function aim(from, back) {
    for (let t = from; t < towers.length; t++) {
        const k = towers[t].i * MASS_FLOATS, yaw = D[k + 3];
        const X = [Math.cos(yaw), 0, -Math.sin(yaw)], Z = [Math.sin(yaw), 0, Math.cos(yaw)];
        for (const [n, half] of [[X, D[k + 4]], [Z, D[k + 6]], [X.map((q) => -q), D[k + 4]], [Z.map((q) => -q), D[k + 6]]]) {
            const y = D[k + 1] + 15, face = [D[k] + n[0] * half, y, D[k + 2] + n[2] * half];
            const eye = [face[0] + n[0] * back, y, face[2] + n[2] * back], dir = [-n[0], 0, -n[2]];
            const hit = m.rayCity(eye, dir, back + 5);
            const backHit = m.rayCity([face[0] + n[0] * 0.5, y, face[2] + n[2] * 0.5], n, back);
            if (hit?.mass === towers[t].i && Math.abs(hit.t - back) < 1 && !backHit) return { t, i: towers[t].i, eye, dir, face, n, half };
        }
    }
    throw new Error('no clear shot at a tower');
}

// The shot fired, 2.5 s of frames: how close the ball came to the tower's middle past its
// face (m; negative: through it), how fast it went on after it met the face.
function shoot(a, mass, radius, speed) {
    const g = buildingOf(a.i);
    m.lookAt(a.eye, a.face);
    const s0 = br.stats;
    m.fireFromEye(mass, radius, speed);
    const ball = m.balls[m.balls.length - 1];
    let worst = 0, sum = 0, n = 0, woke = false, inTable = true, deepest = Infinity, after = null;
    for (let f = 0; f < 150; f++) {
        frame();
        const ms = br.stats.stepMs;
        worst = Math.max(worst, ms); sum += ms; n++;
        if (br.destruction.groups().some((q) => q.building === g)) woke = true;
        if (woke && inTable) inTable = m.rayCity(a.eye, a.dir, 200)?.mass === a.i;
        const p = w.pose(ball.body), v = w.velocity(ball.body);
        const out = (p[0] - a.face[0]) * a.n[0] + (p[2] - a.face[2]) * a.n[2];
        deepest = Math.min(deepest, out);
        if (after == null && out < radius + 1.5) after = { f, v: (v[0] * -a.n[0] + v[2] * -a.n[2]) };
        if (after && after.f === f - 6) after.v6 = v[0] * -a.n[0] + v[2] * -a.n[2];
    }
    const s = br.stats;
    if (SAVE) {
        // (On the line it was fired along, which is clear: 25 m off the face, a little over it.)
        m.lookAt([a.face[0] + a.n[0] * 25, a.face[1] + 2, a.face[2] + a.n[2] * 25], a.face);
        for (let i = 0; i < 10; i++) frame();
        screenshot(`${SAVE}/breakage_${mass}kg_${speed}ms.png`);
    }
    console.log(`  ${mass} kg at ${speed} m/s at mass ${a.i} (building ${g}): woken ${woke}, loose ${s.loose - s0.loose}, dents ${s.dents - (s0.dents ?? 0)}, ` +
        `the ball ${deepest.toFixed(2)} m off the face at its deepest, going on into it at ${after?.v6?.toFixed(1)} m/s 0.1 s after it met it; ` +
        `step mean ${(sum / n).toFixed(2)} ms worst ${worst.toFixed(2)}; bodies ${s.bodies} awake ${s.awake}`);
    return { woke, inTable, loose: s.loose - s0.loose, dents: s.dents - (s0.dents ?? 0), deepest, v6: after?.v6 };
}

const A = aim(0, 14);
const soft = shoot(A, 300, 0.4, 15);
check(soft.woke, 'the tower a ball comes at is woken');
check(!soft.inTable, "the woken tower's boxes are out of the instance table");
check(soft.loose === 0 && soft.deepest > 0, `a 300 kg ball at 15 m/s breaks nothing loose and stays out (${soft.loose} loose, ${soft.deepest.toFixed(2)} m off)`);

// (The tower made ready first: a ball fired at it from 60 m at 120 m/s is there in half a second.)
const B = aim(A.t + 1, 60);
br.destruction.wake([buildingOf(B.i)]);
for (let f = 0; f < 600 && !br.destruction.groups().some((q) => q.building === buildingOf(B.i)); f++) frame();
{
    // (Woken, it has no bodies, yet the world's ray meets it where its boxes were.)
    const h = w.raycast(B.eye, B.dir, 80, 2);
    check(h && h.structure >= 0 && Math.abs(h.distance - 60) < 1, `the world's ray meets the woken tower's face (${h?.distance?.toFixed(2)} m, structure ${h?.structure})`);
}
const hard = shoot(B, 4000, 0.8, 120);
check(hard.dents > 0 || hard.loose > 0, `a 4 t ball at 120 m/s dents or breaks it (${hard.dents} dents, ${hard.loose} loose)`);
check(!(hard.v6 < -1), `and is not thrown back off it (${hard.v6?.toFixed(1)} m/s into it, 0.1 s on)`);

console.log(failed ? `metropolis test_breakage: ${failed} FAILED` : 'metropolis test_breakage: ALL PASSED');
