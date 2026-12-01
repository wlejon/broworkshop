// make_video.js: films of cities forming, and a flight through one. Not a test.
//
// A part is one run, one file; the film is the parts joined (ffmpeg concat).
//   --part grow    a city from its first traced street to its last building
//                  risen, watched from high above as the camera circles it
//   --part flight  the same, then one flight: a swoop from the height down
//                  onto a suburban street, along the roads (the road graph's
//                  shortest way, smoothed; never through a building) to
//                  downtown, down onto a sidewalk and along it while day turns
//                  to dusk and night, and up out of the street to the height
//   --part cache   no film: the city grown into the app's cache and left
//
// A city already grown plays its streets back as they were traced; that
// needs the page opened as a seed picked in the app would open it (with a
// carry), so each run reloads it first with `-e`:
//   ../bro/build/Release/bro-headless.exe --grant files --width 3840 --height 2160 demos/metropolis \
//       -e "localStorage.setItem('metropolis.carry','{\"tod\":\"day\"}');location.reload()" \
//       demos/metropolis/make_video.js -- --seed 424242 --part flight --out city_flight
// Flags after `--`: --seed N, --part, --out NAME (tests/out/NAME.webm),
// --speed K (K times as fast while it grows), --fps N (60), --ss S (render
// scale, 2: four samples a pixel), --bitrate KBPS, --codec av1|vp9 (av1:
// the GPU's hardware encoder, the default; vp9: libvpx), --stills (a PNG a shot,
// and every Nth frame with --every N; no film), --check (the flight's path checked against the buildings, no film).

import { terrainHeight } from "/app/world/terrain_field.js";
import { MASS_FLOATS } from "/lib/city/buildings.js";

const argv = bro.app.argv;
const flag = (name, def) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : def; };
const PART = flag('--part', 'flight');
const OUT = flag('--out', `metropolis_${PART}`);
const STILLS = argv.includes('--stills');
const EVERY = Number(flag('--every', 0));
const CHECK = argv.includes('--check');
const FPS = Number(flag('--fps', 60));
const SPEED = Number(flag('--speed', 1));
const SS = Number(flag('--ss', 2));
const BITRATE = Number(flag('--bitrate', 80000));
const CODEC = flag('--codec', 'av1');
const DT = 1 / FPS;
const OUT_DIR = String(bro.appDir).replace(/\\/g, '/') + '/../../tests/out';

// ── The app ───────────────────────────────────────────────────────────────

// (advanceTime alone: a flush() after it would render the scene again, and
// the capture renders the frame it leaves pending.)
function pump(ms) { advanceTime(ms); }
for (let i = 0; i < 600 && !globalThis.__metropolis; i++) { wallSleep(16); pump(16); }
const m = globalThis.__metropolis;
if (!m) throw new Error('metropolis did not mount');
let ready = false;
m.whenReady().then(() => { ready = true; });
m.scene.setRenderScale(SS);
// A film's frame has all the time it takes: the world service (shadow pages,
// the atmosphere's tables) finishes its work each frame, not a floor's share
// of it as it would at 4K over a 60 fps target.
m.scene.setFrameTarget(1000);
// The sun's shadows: off while a city forms (seen from kilometres up they are
// under a pixel, and the pages under rising buildings are redrawn every
// frame), unless --growth-shadows.
const GROWTH_SHADOWS = argv.includes('--growth-shadows');

const H = window.innerHeight, px = (v) => `${Math.round(v * H / 720)}px`;
document.getElementById('hud').hidden = true;
document.getElementById('hudHint').hidden = true;
const caption = document.createElement('div');
caption.style.cssText = `position:fixed;left:${px(28)};bottom:${px(22)};z-index:20;color:#f8fafc;`
    + `font:600 ${px(20)}/1.3 system-ui,sans-serif;letter-spacing:0.04em;text-shadow:0 ${px(1)} ${px(6)} rgba(0,0,0,0.85)`;
const seedTag = document.createElement('div');
seedTag.style.cssText = `position:fixed;left:${px(28)};top:${px(22)};z-index:20;color:rgba(248,250,252,0.8);`
    + `font:500 ${px(14)}/1.3 ui-monospace,monospace;letter-spacing:0.08em;text-shadow:0 ${px(1)} ${px(5)} rgba(0,0,0,0.85)`;
seedTag.textContent = `METROPOLIS · seed ${m.seed}`;
document.body.append(caption, seedTag);
const statusEl = document.getElementById('status');
const say = (s) => { if (caption.textContent !== s) caption.textContent = s; };

// ── Camera helpers ────────────────────────────────────────────────────────

const g = (x, z) => terrainHeight(x, z);
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
function look(eye, target) {
    const dx = target[0] - eye[0], dy = target[1] - eye[1], dz = target[2] - eye[2];
    m.setPose(eye, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
}

const D = m.site.centers[0];
const Dg = [D.x, g(D.x, D.z), D.z];
const HIGH = { r: 3600, h: 3400 };
let orbit = 0.4;
const highPose = (a) => [D.x + Math.sin(a) * HIGH.r, Dg[1] + HIGH.h, D.z + Math.cos(a) * HIGH.r];
look(highPose(orbit), Dg);

// ── Output ────────────────────────────────────────────────────────────────

let enc = null, frameCount = 0, stillShot = null;
// Run after the page's callbacks and before the frame is drawn: what the
// script holds against the app (its own sky.apply turns shadows back on).
let beforeDraw = null;
function frame(name, ms = 1000 * DT) {
    pump(ms);
    beforeDraw?.();
    if (CHECK || PART === 'cache') return;
    if (STILLS) {
        if (name !== stillShot || (EVERY && frameCount % EVERY === 0)) { stillShot = name; screenshot(`${OUT_DIR}/${OUT}_${String(frameCount).padStart(5, '0')}_${name}.png`); }
    } else {
        if (!enc) {
            enc = new VideoEncoder({ path: `${OUT_DIR}/${OUT}.webm`, width: window.innerWidth, height: H, fps: FPS, codec: CODEC, quality: 'good', bitrateKbps: BITRATE });
            console.log(`make_video: encoding ${enc.codec} by ${enc.backend}`);
        }
        enc.addViewportFrame();
    }
    frameCount++;
}

// ── 1. The city forms, from high above ────────────────────────────────────

// Unwatched until its first street is traced (the land alone is no picture).
for (let i = 0; i < 3000 && !ready && !/tracing/.test(statusEl?.textContent ?? ''); i++) { look(highPose(orbit), Dg); wallSleep(5); pump(16); }
const t0 = performance.now();
if (!GROWTH_SHADOWS) beforeDraw = () => { m.sky.sun.castsShadow = false; };
let risen = 0, raising = 0;
for (let i = 0; i < FPS * 240; i++) {
    look(highPose(orbit), Dg);
    orbit += 0.035 * DT * SPEED;
    const b = m.buildings;
    const done = b && !b.rising;
    const st = statusEl?.textContent ?? '';
    say(done ? 'the city' : st.replace(/…$/, ''));
    // The rise goes from downtown out, the last seconds of it the far
    // houses alone, a few pixels each: from 3 s into it, up to three times
    // as fast (the camera's circling keeps its pace).
    if (/raising/.test(st)) raising += DT * SPEED;
    const fast = 1 + 2 * smooth((raising - 3) / 2);
    frame('forming', 1000 * DT * SPEED * fast);
    if (!m.city) wallSleep(5);             // (a city grown here: the worker's time)
    if (done) risen++;
    // Held a moment once the last building stands (and, to fly, once it is all made).
    if (risen > FPS * 0.6 && (PART === 'grow' || ready)) break;
}
beforeDraw = null;
m.sky.sun.castsShadow = true;
if (!m.buildings) throw new Error('the city never rose');
console.log(`make_video: seed ${m.seed} formed, ${frameCount} frames (${((performance.now() - t0) / 1000).toFixed(1)} s virtual)`);

if (PART === 'flight') flight();
enc?.finish();
console.log(`make_video: ${frameCount} frames${enc ? ` to ${OUT_DIR}/${OUT}.webm` : ''}`);

// ── 2. The flight ─────────────────────────────────────────────────────────

function flight() {
    const city = m.city, G = city.graph, MD = city.masses.data, nM = MD.length / MASS_FLOATS;

    // The buildings in 64 m cells, and how far a point is from the nearest
    // (destruction.js's massDist: the box about its yaw, its roof on top).
    const CELL = 64, cells = new Map(), key = (cx, cz) => cx * 100003 + cz;
    for (let i = 0; i < nM; i++) {
        const o = i * MASS_FLOATS, r = Math.hypot(MD[o + 4], MD[o + 6]);
        for (let cx = Math.floor((MD[o] - r) / CELL); cx <= Math.floor((MD[o] + r) / CELL); cx++)
            for (let cz = Math.floor((MD[o + 2] - r) / CELL); cz <= Math.floor((MD[o + 2] + r) / CELL); cz++) {
                const k = key(cx, cz);
                (cells.get(k) ?? cells.set(k, []).get(k)).push(i);
            }
    }
    function clearance(p) {
        let best = Infinity;
        for (const i of cells.get(key(Math.floor(p[0] / CELL), Math.floor(p[2] / CELL))) ?? []) {
            const o = i * MASS_FLOATS, c = Math.cos(MD[o + 3]), s = Math.sin(MD[o + 3]);
            const dx = p[0] - MD[o], dz = p[2] - MD[o + 2];
            const lx = c * dx - s * dz, lz = s * dx + c * dz, ly = p[1] - MD[o + 1];
            const top = MD[o + 5] + (MD[o + 12] > 0.5 ? MD[o + 13] : 0);
            const ex = Math.max(0, Math.abs(lx) - MD[o + 4]), ez = Math.max(0, Math.abs(lz) - MD[o + 6]);
            const ey = Math.max(0, -MD[o + 9] - ly, ly - top);
            best = Math.min(best, Math.hypot(ex, ey, ez));
        }
        return best;
    }
    const tallest = (p, r) => {
        let h = 0;
        for (let i = 0; i < nM; i++) {
            const o = i * MASS_FLOATS;
            if (Math.abs(MD[o] - p[0]) < r && Math.abs(MD[o + 2] - p[2]) < r) h = Math.max(h, MD[o + 1] + MD[o + 5] + MD[o + 13]);
        }
        return h;
    };

    // The street to walk: within 900 m of downtown's middle, over 160 m, the most towers along it.
    const towers = [];
    for (let i = 0; i < nM; i++) { const o = i * MASS_FLOATS; if (MD[o + 5] > 40) towers.push([MD[o], MD[o + 2]]); }
    let road = null, bestScore = -1;
    for (const e of G.edges) {
        if (e.kind === 'bridge') continue;
        const p = e.pts, n = p.length / 2, mx = p[(n >> 1) * 2], mz = p[(n >> 1) * 2 + 1];
        if (Math.hypot(mx - D.x, mz - D.z) > 900 || e.len < 160) continue;
        let score = 0;
        for (const [x, z] of towers) if (Math.hypot(x - mx, z - mz) < 70) score++;
        if (score > bestScore) { bestScore = score; road = e; }
    }
    if (!road) throw new Error('no downtown street found');

    // The road graph's shortest ways to the walk's street, from its start (node a).
    const nN = G.nodes.length, dist = new Float64Array(nN).fill(Infinity), via = new Int32Array(nN).fill(-1);
    dist[road.a] = 0;
    const heap = [[0, road.a]];
    while (heap.length) {
        let bi = 0; for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[bi][0]) bi = i;
        const [d, u] = heap[bi]; heap[bi] = heap[heap.length - 1]; heap.pop();
        if (d > dist[u]) continue;
        for (const ei of G.nodes[u].edges) {
            const e = G.edges[ei], v = e.a === u ? e.b : e.a;
            if (e === road) continue;
            const w = e.len * (e.level === 0 ? 0.8 : 1);         // the wider roads preferred
            if (d + w < dist[v]) { dist[v] = d + w; via[v] = ei; heap.push([d + w, v]); }
        }
    }
    // The suburb: the node nearest by road (the wider roads counted shorter)
    // with houses all about it (70 house lots in the 450 m square about it),
    // or failing that the one with the most.
    const houses = city.lots.filter((l) => l.zone === 'house');
    const HCELL = 150, hgrid = new Map();
    for (const l of houses) { const k = key(Math.floor(l.x / HCELL), Math.floor(l.z / HCELL)); hgrid.set(k, (hgrid.get(k) ?? 0) + 1); }
    const housesNear = (x, z) => {
        let n = 0;
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) n += hgrid.get(key(Math.floor(x / HCELL) + dx, Math.floor(z / HCELL) + dz)) ?? 0;
        return n;
    };
    let start = -1, bestN = -1;
    for (let u = 0; u < nN; u++) {
        if (!(dist[u] > 500 && dist[u] < Infinity)) continue;
        const n = housesNear(G.nodes[u].x, G.nodes[u].z);
        const better = n >= 70 ? (bestN < 70 || dist[u] < dist[start]) : (bestN < 70 && n > bestN);
        if (better) { bestN = n; start = u; }
    }
    if (start < 0) throw new Error('no suburb found');

    // The route's centre line: the edges from the suburb to the street, then along it.
    const line = [];                       // [x, groundY, z] every point
    const push = (x, y, z) => { const l = line[line.length - 1]; if (!l || Math.hypot(l[0] - x, l[2] - z) > 0.5) line.push([x, y, z]); };
    const edgePts = (e, fromA) => {
        const n = e.pts.length / 2;
        for (let k = 0; k < n; k++) {
            const j = fromA ? k : n - 1 - k;
            push(e.pts[2 * j], e.ys ? e.ys[j] : g(e.pts[2 * j], e.pts[2 * j + 1]), e.pts[2 * j + 1]);
        }
    };
    for (let u = start; u !== road.a;) { const e = G.edges[via[u]]; edgePts(e, e.a === u); u = e.a === u ? e.b : e.a; }
    edgePts(road, true);

    // Resampled every metre, smoothed (corners cut by a few metres, not into a block).
    const resample = (pts, step) => {
        const out = [pts[0]];
        let carry = 0;
        for (let i = 1; i < pts.length; i++) {
            const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[2] - a[2]);
            for (let s = step - carry; s <= l; s += step) out.push(lerp3(a, b, s / l));
            carry = (carry + l) % step;
        }
        return out;
    };
    let P = resample(line, 1);
    for (let pass = 0; pass < 4; pass++) {
        const R = 8, Q = P.map((p) => [...p]);
        for (let i = R; i < P.length - R; i++) {
            let sx = 0, sy = 0, sz = 0;
            for (let k = -R; k <= R; k++) { sx += P[i + k][0]; sy += P[i + k][1]; sz += P[i + k][2]; }
            Q[i] = [sx / (2 * R + 1), sy / (2 * R + 1), sz / (2 * R + 1)];
        }
        P = Q;
    }
    // The walk: from 30 m along the street (where it begins in P: the point
    // nearest its first), on its right sidewalk.
    let sStreet = 0;
    {
        let best = Infinity;
        for (let i = Math.max(0, P.length - Math.ceil(road.len) - 60); i < P.length; i++) {
            const d = Math.hypot(P[i][0] - road.pts[0], P[i][2] - road.pts[1]);
            if (d < best) { best = d; sStreet = i; }
        }
    }
    const WALK_AT = sStreet + 30, WALK_LEN = Math.min(80, P.length - WALK_AT - 15);
    const off = road.halfW + road.walkW * 0.35;            // (the walk's kerb half, off the shop glass)
    const CRUISE_H = 16, EYE = 1.85;
    // The flown line: CRUISE_H over the road; across over the sidewalk while
    // still over the traffic (170-100 m before the walk), then easing down to
    // eye height over the last 150 m.
    const F = P.map((p, i) => {
        const a = P[Math.max(0, i - 2)], b = P[Math.min(P.length - 1, i + 2)];
        let tx = b[0] - a[0], tz = b[2] - a[2]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
        const down = smooth((i - (WALK_AT - 150)) / 150);
        const side = smooth((i - (WALK_AT - 170)) / 70) * off;
        const h = CRUISE_H + (EYE + 0.15 - CRUISE_H) * down;
        return [p[0] + tz * side, p[1] + h, p[2] - tx * side];
    });

    // The swoop onto the route's start, from the height, down its own line.
    const s0 = F[0], s1 = F[30], t = [(s1[0] - s0[0]) / 30, 0, (s1[2] - s0[2]) / 30];
    const lift = (p, h) => [p[0], g(p[0], p[2]) + h, p[2]];
    // (keys[0] only steers the first segment: the swoop leaves the circle along it.)
    const keys = [highPose(orbit - 0.12), highPose(orbit), lift(add(s0, t, -900), 650), lift(add(s0, t, -260), 90), lift(add(s0, t, -80), CRUISE_H + 8), s0];
    const swoop = [];
    for (let k = 1; k < keys.length - 1; k++) {
        const a = keys[Math.max(0, k - 1)], b = keys[k], c = keys[k + 1], d = keys[Math.min(keys.length - 1, k + 2)];
        for (let j = 0; j < 400; j++) {                     // Catmull-Rom
            const u = j / 400, u2 = u * u, u3 = u2 * u;
            swoop.push([0, 1, 2].map((q) => 0.5 * (2 * b[q] + (-a[q] + c[q]) * u + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * u2 + (-a[q] + 3 * b[q] - 3 * c[q] + d[q]) * u3)));
        }
    }
    // Up out of the street: across to its middle and up to 30 m, then straight up past the towers, then out to the height.
    const end = F[WALK_AT + WALK_LEN], endDir = (() => { const a = P[WALK_AT + WALK_LEN - 5], b = P[WALK_AT + WALK_LEN + 5]; const l = Math.hypot(b[0] - a[0], b[2] - a[2]); return [(b[0] - a[0]) / l, 0, (b[2] - a[2]) / l]; })();
    const mid = P[Math.min(P.length - 1, WALK_AT + WALK_LEN + 40)];
    const top = Math.max(tallest(mid, 120), mid[1] + 60) + 60;
    const HELD = add([mid[0], Dg[1] + 2400, mid[2]], endDir, -1800);
    const riseKeys = [end, [mid[0], mid[1] + 30, mid[2]], [mid[0], top, mid[2]], add([mid[0], top + 400, mid[2]], endDir, -250), HELD];
    const rise = [];
    for (let k = 0; k < riseKeys.length - 1; k++) {
        const a = riseKeys[Math.max(0, k - 1)], b = riseKeys[k], c = riseKeys[k + 1], d = riseKeys[Math.min(riseKeys.length - 1, k + 2)];
        for (let j = 0; j < 400; j++) {
            const u = j / 400, u2 = u * u, u3 = u2 * u;
            rise.push([0, 1, 2].map((q) => 0.5 * (2 * b[q] + (-a[q] + c[q]) * u + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * u2 + (-a[q] + 3 * b[q] - 3 * c[q] + d[q]) * u3)));
        }
    }
    rise.push(riseKeys[riseKeys.length - 1]);

    // One path: the swoop, the road, the rise; arc length along it.
    const path = [...resample(swoop, 1), ...F.slice(1, WALK_AT + WALK_LEN), ...resample(rise, 1)];
    const iRoad = resample(swoop, 1).length, iWalk = iRoad + WALK_AT - 1, iRise = iWalk + WALK_LEN;
    const S = new Float64Array(path.length);
    for (let i = 1; i < path.length; i++) S[i] = S[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]);
    const at = (s) => {
        let lo = 0, hi = path.length - 1;
        while (hi - lo > 1) { const mI = (lo + hi) >> 1; if (S[mI] <= s) lo = mI; else hi = mI; }
        const u = S[hi] > S[lo] ? (s - S[lo]) / (S[hi] - S[lo]) : 0;
        return { p: lerp3(path[lo], path[hi], Math.max(0, Math.min(1, u))), i: lo };
    };
    const sWalk = S[iWalk], sRise = S[iRise], sEnd = S[path.length - 1];

    // The speed: with height in the air (to 900 m/s), along the roads what
    // takes them in about 30 s (30-55 m/s), braking (5 m/s²) to a walk,
    // 4.5 m/s on the walk, with height again rising, and braking to a stop
    // at the height.
    const CRUISE = Math.max(30, Math.min(55, (sWalk - S[iRoad]) / 30)), WALKV = 4.5, BRAKE = 5;
    const targetSpeed = (s, p) => {
        const agl = p[1] - g(p[0], p[2]);
        if (s < S[iRoad]) return Math.max(CRUISE, Math.min(900, agl * 1.2));
        if (s < sWalk) return Math.min(CRUISE, Math.sqrt(WALKV * WALKV + 2 * BRAKE * (sWalk - s)));
        if (s < sRise) return WALKV;
        return Math.min(900, Math.max(8 + (s - sRise) * 0.5, agl * 1.2), 4 + Math.sqrt(2 * 80 * Math.max(0, sEnd - s)));
    };

    // The view turned toward where it wants to look, never faster than 50°/s
    // across and 35°/s up or down.
    let yaw = m.cam.state().yaw, pitch = m.cam.state().pitch;
    const turn = (eye, target) => {
        const dx = target[0] - eye[0], dy = target[1] - eye[1], dz = target[2] - eye[2];
        let dYaw = Math.atan2(-dx, -dz) - yaw;
        dYaw = Math.atan2(Math.sin(dYaw), Math.cos(dYaw));
        const dPitch = Math.atan2(dy, Math.hypot(dx, dz)) - pitch;
        const k = 1 - Math.exp(-DT / 0.4), lim = (x, r) => Math.max(-r * DT, Math.min(r * DT, x));
        yaw += lim(dYaw * k, 50 * Math.PI / 180);
        pitch += lim(dPitch * k, 35 * Math.PI / 180);
        m.setPose(eye, yaw, pitch);
    };

    // Flown frame by frame: the eye on the path, looking ahead along it,
    // leaving the circle at the circle's speed.
    let s = 0, v = 0.035 * SPEED * HIGH.r, frames = 0, worst = Infinity, worstAt = null, hits = 0;
    const shots = [];
    let tod = 'day';
    while (s < sEnd && frames < FPS * 200) {
        const { p, i } = at(s);
        const ahead = at(s + Math.max(25, v * 1.6)).p;
        let want;
        if (s < sRise) {
            want = s >= sWalk ? add(ahead, [0, 3 + 8 * Math.sin(Math.PI * (s - sWalk) / (sRise - sWalk)), 0]) : ahead;
        } else {
            // Rising: from along the street to downtown's middle below.
            const u = smooth((s - sRise) / Math.max(1, sEnd - sRise) * 1.6);
            want = lerp3(add(add(p, endDir, 120), [0, 25, 0]), Dg, u);
        }
        const eye = [...p];
        eye[1] = Math.max(eye[1], g(eye[0], eye[2]) + 1.6);
        if (i >= iRoad) {                                      // (the swoop's high part is far from anything)
            const c = clearance(eye);
            if (c < worst) { worst = c; worstAt = { s: s.toFixed(0), eye: eye.map((q) => q.toFixed(1)) }; }
            if (c < 0.5) hits++;
        }
        const shot = i < iRoad ? 'into the suburbs' : s < sWalk - 400 ? 'along the streets'
            : s < sWalk ? 'into downtown' : s < sRise ? (tod === 'day' ? 'on the sidewalk' : tod) : 'the city at night';
        if (s >= sWalk + (sRise - sWalk) * 0.3 && tod === 'day') { tod = 'dusk'; m.setTimeMode('dusk'); }
        if (s >= sWalk + (sRise - sWalk) * 0.6 && tod === 'dusk') { tod = 'night'; m.setTimeMode('night'); }
        if (!CHECK) { turn(eye, want); say(shot); frame(shot.replace(/ /g, '_')); }
        if (shots[shots.length - 1]?.name !== shot) shots.push({ name: shot, at: frames });
        v += (targetSpeed(s, p) - v) * (1 - Math.exp(-DT / (s < S[iRoad] ? 1.2 : 0.8)));
        s += v * DT;
        frames++;
    }
    // Held at the height a moment.
    for (let k = 0; !CHECK && k < FPS * 2.5; k++) { turn(HELD, Dg); frame('held'); }
    console.log(`make_video: flight ${(frames / FPS).toFixed(1)} s: swoop ${S[iRoad].toFixed(0)} m, roads ${(sWalk - S[iRoad]).toFixed(0)} m from a suburb of ${bestN} houses, walk ${(sRise - sWalk).toFixed(0)} m by ${bestScore} towers, rise ${(sEnd - sRise).toFixed(0)} m (to ${top.toFixed(0)} m over the street)`);
    console.log(`make_video: nearest a building came ${worst.toFixed(2)} m at s=${worstAt?.s} ${worstAt?.eye}; ${hits} frames inside one; shots: ${shots.map((q, k) => `${q.name} ${(((shots[k + 1]?.at ?? frames) - q.at) / FPS).toFixed(1)} s`).join(" > ")}`);
}
