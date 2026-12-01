// make_video.js: a film of a city forming, then a flight through it. Not a test.
//
// A seed with no cached city is grown live in the app's worker while the
// camera circles high over the site: the streets traced on the land as the
// worker sends them, the roads laid into the ground, the buildings rising
// from downtown out. Then one flight: a swoop from the height down into the
// suburbs, low across to downtown, down onto a sidewalk and along it while
// day turns to dusk and night, and back up to the height.
//
// Run from the broworkshop root (--grant files: it writes tests/out):
//   ../bro/build/Release/bro-headless.exe --grant files --width 1280 --height 720 \
//       demos/metropolis demos/metropolis/make_video.js -- --seed 424242
// Output: tests/out/metropolis.webm. Flags after `--`:
//   --seed N     the city (a seed not grown before is watched growing; a
//                cached one plays its streets back)
//   --stills     no video: a PNG at each shot's start, tests/out/metropolis_*.png
//   --fps N      frames a second (default 30)

import { terrainHeight } from "/app/world/terrain_field.js";
import { massRecord } from "/lib/city/interior.js";
import { MASS_FLOATS } from "/lib/city/buildings.js";

const argv = bro.app.argv;
const flag = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? Number(argv[i + 1]) : def; };
const STILLS = argv.includes('--stills');
const FPS = flag('--fps', 30);
const DT = 1 / FPS;
const OUT_DIR = String(bro.appDir).replace(/\\/g, '/') + '/../../tests/out';

// ── The app ───────────────────────────────────────────────────────────────

function pump(ms) { advanceTime(ms); flush(); }
for (let i = 0; i < 600 && !globalThis.__metropolis; i++) { wallSleep(16); pump(16); }
const m = globalThis.__metropolis;
if (!m) throw new Error('metropolis did not mount');
let ready = false;
m.whenReady().then(() => { ready = true; });

// The HUD off; a caption in its place: the stage being built, then the shot.
document.getElementById('hud').hidden = true;
document.getElementById('hudHint').hidden = true;
const caption = document.createElement('div');
caption.style.cssText = 'position:fixed;left:28px;bottom:24px;z-index:20;color:#f8fafc;'
    + 'font:600 20px/1.3 system-ui,sans-serif;letter-spacing:0.04em;text-shadow:0 1px 6px rgba(0,0,0,0.85)';
document.body.appendChild(caption);
const statusEl = document.getElementById('status');
const say = (s) => { if (caption.textContent !== s) caption.textContent = s; };

// ── Camera ────────────────────────────────────────────────────────────────

const g = (x, z) => terrainHeight(x, z);
function look(eye, target) {
    const dx = target[0] - eye[0], dy = target[1] - eye[1], dz = target[2] - eye[2];
    m.setPose(eye, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
}

// A path through timed keys { t, pos, at }: cubic Hermite, each key's tangent
// from its neighbours over their time apart (velocity carries through a key),
// still at the ends.
function path(keys) {
    const tan = (i, f) => {
        if (i === 0 || i === keys.length - 1) return [0, 0, 0];
        const a = keys[i - 1], b = keys[i + 1], d = b.t - a.t;
        return [0, 1, 2].map((c) => (b[f][c] - a[f][c]) / d);
    };
    const T = keys.map((_, i) => ({ pos: tan(i, 'pos'), at: tan(i, 'at') }));
    const end = keys[keys.length - 1].t;
    return {
        end,
        at(t) {
            t = Math.max(keys[0].t, Math.min(end, t));
            let i = 0;
            while (i < keys.length - 2 && t > keys[i + 1].t) i++;
            const a = keys[i], b = keys[i + 1], h = b.t - a.t, s = (t - a.t) / h;
            const s2 = s * s, s3 = s2 * s;
            const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
            const f = (k) => [0, 1, 2].map((c) => h00 * a[k][c] + h10 * h * T[i][k][c] + h01 * b[k][c] + h11 * h * T[i + 1][k][c]);
            return { pos: f('pos'), at: f('at') };
        },
    };
}

// ── Output ────────────────────────────────────────────────────────────────

let enc = null, frameCount = 0;
if (!STILLS) {
    enc = new VideoEncoder({
        path: OUT_DIR + '/metropolis.webm', width: window.innerWidth, height: window.innerHeight, fps: FPS,
        quality: 'good', bitrateKbps: 12000,
    });
}
let stillShot = null;
function frame(name) {
    pump(1000 * DT);
    if (enc) enc.addViewportFrame();
    else if (name && name !== stillShot) { stillShot = name; screenshot(`${OUT_DIR}/metropolis_${String(frameCount).padStart(5, '0')}_${name}.png`); }
    frameCount++;
}

// ── 1. The city forms, watched from high above ────────────────────────────

const D = m.site.centers[0];
const Dg = [D.x, g(D.x, D.z), D.z];
const HIGH = { r: 3600, h: 3400 };
let orbit = 0.4;
const highPose = (a, h = HIGH.h) => [D.x + Math.sin(a) * HIGH.r, Dg[1] + h, D.z + Math.cos(a) * HIGH.r];
const t0 = performance.now();
let built = false;
for (let i = 0; i < FPS * 240; i++) {
    look(highPose(orbit), Dg);
    orbit += 0.035 * DT;
    const st = statusEl?.textContent ?? '';
    say(ready ? 'the city' : st.replace(/…$/, ''));
    frame('forming');
    // The streets drawn faster than the encoder takes frames: real time for the worker.
    if (!ready && !m.city) wallSleep(10);
    if (ready && !built) { built = true; i = Math.max(i, FPS * 240 - FPS * 2); }
}
if (!ready) throw new Error('the city never got ready');
console.log(`make_video: formed in ${frameCount} frames (${((performance.now() - t0) / 1000).toFixed(1)} s virtual)`);

// ── The places: a suburb, downtown's canyon street ────────────────────────

const city = m.city;
// The suburb: a house lot 1.4-3 km from downtown with the most house lots near it.
const houses = city.lots.filter((l) => l.zone === 'house');
let S = null, bestN = -1;
for (let k = 0; k < 400 && houses.length; k++) {
    const l = houses[(k * 7919) % houses.length];
    const d = Math.hypot(l.x - D.x, l.z - D.z);
    if (d < 1400 || d > 3000) continue;
    let n = 0;
    for (const o of houses) if (Math.abs(o.x - l.x) < 160 && Math.abs(o.z - l.z) < 160) n++;
    if (n > bestN) { bestN = n; S = l; }
}
if (!S) throw new Error('no suburb found');

// The canyon: a street over 160 m near downtown with the most towers (h > 40 m) along it.
const MD = city.masses.data, towers = [];
for (let i = 0; i < MD.length / MASS_FLOATS; i++) {
    const M = massRecord(MD, i);
    if (M.h > 40) towers.push([M.cx, M.cz]);
}
const len = (p) => { let s = 0; for (let i = 1; i < p.length / 2; i++) s += Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]); return s; };
let road = null, bestScore = -1;
for (const e of city.graph.edges) {
    if (e.kind === 'bridge') continue;
    const p = e.pts, n = p.length / 2, mx = p[(n >> 1) * 2], mz = p[(n >> 1) * 2 + 1];
    if (Math.hypot(mx - D.x, mz - D.z) > 900 || len(p) < 160) continue;
    let score = 0;
    for (const [x, z] of towers) if (Math.hypot(x - mx, z - mz) < 70) score++;
    if (score > bestScore) { bestScore = score; road = e; }
}
if (!road) throw new Error('no downtown street found');
console.log(`make_video: suburb at ${S.x.toFixed(0)},${S.z.toFixed(0)} (${bestN} houses near), street ${len(road.pts).toFixed(0)} m with ${bestScore} towers`);

// Along the street's sidewalk (the right-hand one): its point s metres along,
// its heading, at eye height on the walk.
const roadLen = len(road.pts);
function sidewalk(s) {
    const p = road.pts, n = p.length / 2, ys = road.ys;
    let acc = 0;
    for (let i = 1; i < n; i++) {
        const dx = p[2 * i] - p[2 * i - 2], dz = p[2 * i + 1] - p[2 * i - 1], l = Math.hypot(dx, dz);
        if (acc + l >= s || i === n - 1) {
            const t = Math.max(0, Math.min(1, (s - acc) / l)), ux = dx / l, uz = dz / l;
            const off = road.halfW + road.walkW * 0.5;
            const x = p[2 * i - 2] + dx * t + uz * off, z = p[2 * i - 1] + dz * t - ux * off;
            const y = ys ? ys[i - 1] + (ys[i] - ys[i - 1]) * t : g(x, z);
            return { pos: [x, y + 0.15 + 1.7, z], dir: [ux, 0, uz] };
        }
        acc += l;
    }
}

// ── 2. The flight ─────────────────────────────────────────────────────────

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (v) => { const l = Math.hypot(v[0], v[2]) || 1; return [v[0] / l, 0, v[2] / l]; };
const Sg = [S.x, g(S.x, S.z), S.z];
const toD = unit([D.x - S.x, 0, D.z - S.z]);
const WALK_FROM = Math.min(40, roadLen * 0.15), WALK = Math.min(90, roadLen - WALK_FROM - 10);
const w0 = sidewalk(WALK_FROM);
const lift = (p, h) => [p[0], g(p[0], p[2]) + h, p[2]];
const mid = [(S.x + D.x) / 2, 0, (S.z + D.z) / 2];

const down = path([
    { t: 0, pos: highPose(orbit), at: Dg },
    { t: 5, pos: lift(add(Sg, toD, -900), 900), at: add(Sg, toD, 200) },
    { t: 10, pos: lift(add(Sg, toD, -160), 28), at: add(lift(add(Sg, toD, 120), 6), [0, 0, 0]) },
    { t: 14, pos: lift(add(Sg, toD, 260), 34), at: lift(add(Sg, toD, 700), 30) },
    { t: 19, pos: lift(mid, 110), at: [Dg[0], Dg[1] + 90, Dg[2]] },
    { t: 24, pos: add(w0.pos, w0.dir, -320).map((v, c) => (c === 1 ? w0.pos[1] + 140 : v)), at: add(w0.pos, w0.dir, 60) },
    { t: 30, pos: w0.pos, at: add(add(w0.pos, w0.dir, 40), [0, 4, 0]) },
]);
for (let t = 0; t <= down.end; t += DT) {
    const k = down.at(t);
    k.pos[1] = Math.max(k.pos[1], g(k.pos[0], k.pos[2]) + 1.6);
    look(k.pos, k.at);
    const shot = t < 10 ? 'into the suburbs' : t < 24 ? 'across to downtown' : 'down to the street';
    say(shot);
    frame(shot.replace(/ /g, '_'));
}

// The walk: along the sidewalk, day to dusk to night, the eye drifting up to the towers.
const WALK_S = 16;
for (let t = 0; t <= WALK_S; t += DT) {
    const u = t / WALK_S, e = u * u * (3 - 2 * u) * 0.25 + u * 0.75;
    const p = sidewalk(WALK_FROM + WALK * e);
    const up = 4 + 10 * Math.sin(Math.PI * u);
    look(p.pos, add(add(p.pos, p.dir, 40), [0, up, 0]));
    if (t >= 5 && t - DT < 5) m.setTimeMode('dusk');
    if (t >= 10 && t - DT < 10) m.setTimeMode('night');
    const shot = t < 5 ? 'on the sidewalk' : t < 10 ? 'dusk' : 'night';
    say(shot);
    frame(shot.replace(/ /g, '_'));
}

// Back up to the height, over downtown's lights.
const wEnd = sidewalk(WALK_FROM + WALK);
const up = path([
    { t: 0, pos: wEnd.pos, at: add(add(wEnd.pos, wEnd.dir, 40), [0, 4, 0]) },
    { t: 4, pos: add(wEnd.pos, [0, 60, 0]), at: add(add(wEnd.pos, wEnd.dir, 200), [0, 80, 0]) },
    { t: 9, pos: lift(add(wEnd.pos, wEnd.dir, 300), 700), at: Dg },
    { t: 15, pos: highPose(orbit + 0.6), at: Dg },
]);
for (let t = 0; t <= up.end + 3; t += DT) {
    const k = up.at(t);
    look(k.pos, k.at);
    say('the city at night');
    frame('night_rise');
}

if (enc) enc.finish();
console.log(`make_video: ${frameCount} frames${enc ? ` to ${OUT_DIR}/metropolis.webm` : ''}`);
