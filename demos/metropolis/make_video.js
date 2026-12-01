// make_video.js: films of cities forming, and a flight through one. Not a test.
//
// A part is one run, one file; the film is the parts joined (ffmpeg concat).
//   --part grow    a city from its first traced street to its last building
//                  risen, watched from high above as the camera circles it
//   --part flight  the same, then one flight: a swoop from the height down
//                  onto the suburb below it, along the roads (the road graph's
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
// the GPU's hardware encoder, the default; vp9: libvpx), --hdr (HDR10: 10-bit
// BT.2020 PQ, av1 only), --stills (a PNG a shot,
// and every Nth frame with --every N, each logged with its camera pose; no film), --check (the flight's path checked against the buildings, no film).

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
const HDR = argv.includes('--hdr');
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
// The circle about downtown, its middle drawn toward the world's where
// downtown is far out, so the camera stays 800 m inside the world's edge
// (beyond it is nothing to see); it looks at downtown wherever it is.
const WORLD_HALF = m.site.half;
const OC = (() => {
    const d = Math.hypot(D.x, D.z), most = WORLD_HALF - 800 - HIGH.r;
    const k = d > most ? Math.max(0, most) / d : 1;
    return [D.x * k, D.z * k];
})();
const highPose = (a) => [OC[0] + Math.sin(a) * HIGH.r, Dg[1] + HIGH.h, OC[1] + Math.cos(a) * HIGH.r];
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
        if (name !== stillShot || (EVERY && frameCount % EVERY === 0)) {
            stillShot = name;
            const file = `${OUT}_${String(frameCount).padStart(5, '0')}_${name}.png`;
            screenshot(`${OUT_DIR}/${file}`);
            // Where it was taken from, to take it again (m.setPose, m.sky's time).
            const st = m.cam.state();
            console.log(`make_video: still ${file} pose ${JSON.stringify([st.pos.map((v) => +v.toFixed(3)), +st.yaw.toFixed(5), +st.pitch.toFixed(5)])}`);
        }
    } else {
        if (!enc) {
            enc = new VideoEncoder({ path: `${OUT_DIR}/${OUT}.webm`, width: window.innerWidth, height: H, fps: FPS, codec: CODEC, hdr: HDR, quality: 'good', bitrateKbps: BITRATE });
            console.log(`make_video: encoding ${enc.codec}${enc.hdr ? ' HDR10' : ''} by ${enc.backend}`);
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
    // The cars, as the traffic worker last sent them: each body type's
    // instance records (traffic_render.js: a type a node and tier, in
    // CAR_TYPES order, three tiers each; 16 floats, the heading in the first
    // column, the position in the fourth). Their boxes: length, width, roof.
    const CAR_DIMS = [[4.7, 1.82, 1.45], [4.05, 1.76, 1.46], [4.75, 1.92, 1.75], [5.3, 2.0, 2.08], [5.4, 2.0, 1.88], [30, 2.65, 3.3]];
    const carSets = (m.cars?.nodes ?? []).map((nd, k) => {
        const set = { dims: CAR_DIMS[Math.floor(k / 3)] ?? [6, 2.2, 2.2], inst: new Float32Array(0) };
        const own = nd.setInstances.bind(nd);
        nd.setInstances = (b) => { set.inst = b; return own(b); };
        return set;
    });
    // How far `p` is from the nearest car's box, and how far it must rise to
    // pass over every car within `margin` of it across.
    function carGap(p, margin) {
        let gap = Infinity, rise = 0;
        for (const { dims: [L, W, H], inst } of carSets) {
            for (let o = 0; o < inst.length; o += 16) {
                const dx = p[0] - inst[o + 3], dz = p[2] - inst[o + 11];
                if (dx * dx + dz * dz > 40 * 40) continue;
                const hx = inst[o], hz = inst[o + 8];
                const along = Math.max(0, Math.abs(dx * hx + dz * hz) - L / 2);
                const across = Math.max(0, Math.abs(dx * hz - dz * hx) - W / 2);
                const ly = p[1] - inst[o + 7];
                const up = Math.max(0, -ly, ly - H);
                gap = Math.min(gap, Math.hypot(along, across, up));
                if (along < margin && across < margin) rise = Math.max(rise, inst[o + 7] + H + 1.2 - p[1]);
            }
        }
        return { gap, rise };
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
    // The suburb: a node with houses all about it (70 house lots in the
    // 450 m square about it; failing any, the most), the one nearest the
    // ground 2.2 km ahead of the camera where the city formed (toward
    // downtown, where it looks), so the swoop dives forward onto the town in
    // front of it rather than crossing the map or dropping straight down. Its
    // road on away from the camera counts it nearer (up to 800 m): the swoop
    // then runs on into the street, not round to it.
    const houses = city.lots.filter((l) => l.zone === 'house');
    const HCELL = 150, hgrid = new Map();
    for (const l of houses) { const k = key(Math.floor(l.x / HCELL), Math.floor(l.z / HCELL)); hgrid.set(k, (hgrid.get(k) ?? 0) + 1); }
    const housesNear = (x, z) => {
        let n = 0;
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) n += hgrid.get(key(Math.floor(x / HCELL) + dx, Math.floor(z / HCELL) + dz)) ?? 0;
        return n;
    };
    const camAt = highPose(orbit);
    const aim = (() => {
        const dx = D.x - camAt[0], dz = D.z - camAt[2], l = Math.hypot(dx, dz) || 1, k = Math.min(2200, l) / l;
        return [camAt[0] + dx * k, camAt[2] + dz * k];
    })();
    const reach = (u) => {
        const nd = G.nodes[u], e = G.edges[via[u]], p = e.pts, n = p.length / 2;
        const [ax, az, bx, bz] = e.a === u ? [p[0], p[1], p[2], p[3]] : [p[2 * n - 2], p[2 * n - 1], p[2 * n - 4], p[2 * n - 3]];
        const fx = nd.x - camAt[0], fz = nd.z - camAt[2], f = Math.hypot(fx, fz) || 1;
        const run = Math.hypot(bx - ax, bz - az) || 1;
        const along = ((bx - ax) * fx + (bz - az) * fz) / (run * f);
        return Math.hypot(nd.x - aim[0], nd.z - aim[1]) + 400 * (1 - along);
    };
    let start = -1, bestN = -1, bestReach = Infinity;
    for (let u = 0; u < nN; u++) {
        if (!(dist[u] > 500 && dist[u] < Infinity)) continue;
        const n = housesNear(G.nodes[u].x, G.nodes[u].z);
        if (n < 70 && (bestN >= 70 || n <= bestN)) continue;
        const r = reach(u);
        if (n >= 70 && bestN >= 70 && r >= bestReach) continue;
        bestN = n; start = u; bestReach = r;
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
    const CRUISE_H = 16;                                    // the height flown over the roads
    // Smoothed: four passes of a box of ±R metres.
    const smoothed = (pts, R) => {
        let A = pts;
        for (let pass = 0; pass < 4; pass++) {
            const Q = A.map((p) => [...p]);
            for (let i = 0; i < A.length; i++) {
                const r = Math.min(R, i, A.length - 1 - i);
                if (r < 1) continue;
                let sx = 0, sy = 0, sz = 0;
                for (let k = -r; k <= r; k++) { sx += A[i + k][0]; sy += A[i + k][1]; sz += A[i + k][2]; }
                Q[i] = [sx / (2 * r + 1), sy / (2 * r + 1), sz / (2 * r + 1)];
            }
            A = Q;
        }
        return A;
    };
    // The corners cut wide (a wide corner is taken fast, and its turn seen
    // well) wherever that line, at the flying height, keeps 3 m from every
    // building for 40 m about it; elsewhere a few metres, in the street. The
    // two lines blended over 25 m either side, so the path stays smooth
    // where one gives way to the other. The street's last 250 m (the
    // descent to the walk) keep the narrow line.
    // (A middle width, ±14 m, where the wide line does not clear and that one does.)
    const raw = resample(line, 1), streetFrom = raw.length - Math.ceil(road.len) - 250;
    const weight = (cand) => {
        const ok = cand.map((p, i) => i < streetFrom && clearance([p[0], p[1] + CRUISE_H, p[2]]) > 3);
        const near = ok.map((_, i) => {
            for (let k = Math.max(0, i - 40); k <= Math.min(raw.length - 1, i + 40); k++) if (!ok[k]) return 0;
            return 1;
        });
        return near.map((_, i) => {
            let sum = 0, n = 0;
            for (let k = Math.max(0, i - 25); k <= Math.min(raw.length - 1, i + 25); k++) { sum += near[k]; n++; }
            return smooth(sum / n);
        });
    };
    const tight = smoothed(raw, 8), middle = smoothed(raw, 14), wide = smoothed(raw, 24);
    const midW = weight(middle), wideW = weight(wide);
    let P = tight.map((p, i) => lerp3(lerp3(p, middle[i], midW[i]), wide[i], wideW[i]));
    if (CHECK) console.log(`make_video: route ${raw.length} m, wide on ${wideW.filter((w) => w > 0.99).length} m, middle on ${midW.filter((w) => w > 0.99).length} m`);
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
    const EYE = 1.85;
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
    // (keys[0] only steers the first segment: set back from the height on
    // the line to the descent's first key, the swoop leaves straight down
    // toward it, not along the circle.)
    // The descent glides forward on the camera's own bearing to the suburb
    // (the view's yaw holds while it dives; 60% of the way there by 800 m
    // up) and turns onto the street's line low down, where the view looks
    // ahead rather than down.
    const hp = highPose(orbit);
    const toward = (() => { const dx = s0[0] - hp[0], dz = s0[2] - hp[2], l = Math.hypot(dx, dz) || 1; return [dx / l, 0, dz / l]; })();
    const tl = Math.hypot(t[0], t[2]) || 1, tu = [t[0] / tl, 0, t[2] / tl];
    const bend = (() => { const x = toward[0] + tu[0], z = toward[2] + tu[2], l = Math.hypot(x, z) || 1; return [x / l, 0, z / l]; })();
    const k2 = lift(lerp3(hp, s0, 0.6), 800);
    const keys = [add(hp, add(hp, k2, -1), 0.3), hp, k2, lift(add(s0, bend, -260), 90), lift(add(s0, tu, -80), CRUISE_H + 8), s0];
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

    // The corners: the view looks where it goes, so a corner is taken no
    // faster than it turns at TURN_RATE. The heading's change over ±4 m
    // gives the curvature, the curvature a speed, and each such speed is
    // braked down to from before the corner: 7 m/s² along the roads, 60 in
    // the swoop (which arrives at the first corner slowed for it, not after).
    const TURN_RATE = 40 * Math.PI / 180, CORNER_BRAKE = 7, SWOOP_BRAKE = 60, BRAKE = 5;
    const curveLimit = new Float64Array(path.length).fill(Infinity);
    for (let i = Math.max(4, iRoad - 400); i < iRise - 4; i++) {
        const a = path[i - 4], b = path[i], c = path[i + 4];
        const h0 = Math.atan2(b[2] - a[2], b[0] - a[0]), h1 = Math.atan2(c[2] - b[2], c[0] - b[0]);
        const k = Math.abs(Math.atan2(Math.sin(h1 - h0), Math.cos(h1 - h0))) / Math.max(1, (S[i + 4] - S[i - 4]) / 2);
        curveLimit[i] = k > 1e-4 ? TURN_RATE / k : Infinity;
    }
    if (CHECK) {
        const corners = [];
        for (let i = iRoad + 1; i < iWalk; i++) {
            if (curveLimit[i] < 30 && curveLimit[i] <= curveLimit[i - 1] && curveLimit[i] <= curveLimit[i + 1])
                corners.push(`${(S[i] - S[iRoad]).toFixed(0)}m:${curveLimit[i].toFixed(1)}m/s,w${wideW[Math.min(P.length - 1, i - iRoad + 1)].toFixed(1)}`);
        }
        console.log(`make_video: corners ${corners.length}: ${corners.join(' ')}`);
    }
    for (let i = iRise - 1; i >= 0; i--)
        curveLimit[i] = Math.min(curveLimit[i], Math.sqrt(curveLimit[i + 1] ** 2 + 2 * (i < iRoad ? SWOOP_BRAKE : CORNER_BRAKE) * (S[i + 1] - S[i])));

    // The speed: with height in the air (to 900 m/s), along the roads what
    // takes them in about 30 s (30-55 m/s) and the corners allow, braking
    // (5 m/s²) to a walk, 4.5 m/s on the walk, with height again rising,
    // and braking to a stop at the height.
    const CRUISE = Math.max(30, Math.min(55, (sWalk - S[iRoad]) / 30)), WALKV = 4.5;
    const targetSpeed = (s, p, i) => {
        const agl = p[1] - g(p[0], p[2]);
        if (s < S[iRoad]) return Math.min(curveLimit[i], Math.max(CRUISE, Math.min(900, agl * 1.2)));
        if (s < sWalk) return Math.min(CRUISE, curveLimit[i], Math.sqrt(WALKV * WALKV + 2 * BRAKE * (sWalk - s)));
        if (s < sRise) return WALKV;
        return Math.min(900, Math.max(8 + (s - sRise) * 0.5, agl * 1.2), 4 + Math.sqrt(2 * 80 * Math.max(0, sEnd - s)));
    };

    // The view turned toward where it wants to look (the corners already
    // slowed to TURN_RATE), never faster than 70°/s across and 35°/s up or
    // down. `fastest` and `offHeading`: the quickest turn, and the widest
    // angle between the view and the way the camera moves, along the roads.
    let yaw = m.cam.state().yaw, pitch = m.cam.state().pitch, fastest = 0, offHeading = 0, fastestAt = "", shotNow = "", sNow = 0;
    const turn = (eye, target, heading) => {
        const dx = target[0] - eye[0], dy = target[1] - eye[1], dz = target[2] - eye[2];
        let dYaw = Math.atan2(-dx, -dz) - yaw;
        dYaw = Math.atan2(Math.sin(dYaw), Math.cos(dYaw));
        const dPitch = Math.atan2(dy, Math.hypot(dx, dz)) - pitch;
        const k = 1 - Math.exp(-DT / 0.2), lim = (x, r) => Math.max(-r * DT, Math.min(r * DT, x));
        const step = lim(dYaw * k, 70 * Math.PI / 180);
        yaw += step;
        pitch += lim(dPitch * k, 35 * Math.PI / 180);
        if (heading !== undefined) {
            if (Math.abs(step) / DT > fastest) { fastest = Math.abs(step) / DT; fastestAt = `${shotNow} s=${sNow.toFixed(0)}`; }
            const off = Math.atan2(-heading[0], -heading[2]) - yaw;
            offHeading = Math.max(offHeading, Math.abs(Math.atan2(Math.sin(off), Math.cos(off))));
        }
        m.setPose(eye, yaw, pitch);
    };

    // Flown frame by frame: the eye on the path, looking ahead along it,
    // leaving the circle at the circle's speed.
    let s = 0, v = 0.035 * SPEED * HIGH.r, frames = 0, worst = Infinity, worstAt = null, hits = 0;
    let carLift = 0, maxLift = 0, carHits = 0, rawHits = 0;
    const carWorst = { gap: Infinity };
    const shots = [];
    let tod = 'day';
    while (s < sEnd && frames < FPS * 200) {
        const { p, i } = at(s);
        // Looking where it goes: the path a third of a second on (the heading
        // of its own motion, a corner seen as it is taken, not before).
        // (On the straight walk 25 m on, which the look's lift is sized for.)
        const ahead = at(s + (s >= sWalk ? 25 : Math.max(8, v * 0.35))).p;
        let want;
        if (s < S[iRoad]) {
            // The swoop: from downtown (where the circling looked) over to
            // the way it goes by two thirds of the way down.
            want = lerp3(Dg, ahead, smooth(s / S[iRoad] * 1.5));
        } else if (s < sRise) {
            want = s >= sWalk ? add(ahead, [0, 3 + 8 * Math.sin(Math.PI * (s - sWalk) / (sRise - sWalk)), 0]) : ahead;
        } else {
            // Rising: from along the street to downtown's middle below.
            const u = smooth((s - sRise) / Math.max(1, sEnd - sRise) * 1.6);
            want = lerp3(add(add(p, endDir, 120), [0, 25, 0]), Dg, u);
        }
        const eye = [...p];
        const low = (q) => { q[1] = Math.max(q[1], g(q[0], q[2]) + 1.6); return q; };
        low(eye);
        // Over the cars: the eye lifted over any car within 2 m across of
        // where it will be in the next 0.6 s, eased up ahead of it (0.15 s)
        // and down after (0.6 s). Only near the ground: nothing is that tall.
        let need = 0;
        if (eye[1] - g(eye[0], eye[2]) < 8) {
            for (let j = 0; j <= 4; j++) need = Math.max(need, carGap(j ? low([...at(s + v * 0.15 * j).p]) : eye, 2).rise);
        }
        carLift += (need - carLift) * (1 - Math.exp(-DT / (need > carLift ? 0.15 : 0.6)));
        eye[1] += carLift;
        if (i >= iRoad) {                                      // (the swoop's high part is far from anything)
            const c = clearance(eye);
            if (c < worst) { worst = c; worstAt = { s: s.toFixed(0), eye: eye.map((q) => q.toFixed(1)) }; }
            if (c < 0.5) hits++;
        }
        const shot = i < iRoad ? 'into the suburbs' : s < sWalk - 400 ? 'along the streets'
            : s < sWalk ? 'into downtown' : s < sRise ? (tod === 'day' ? 'on the sidewalk' : tod) : 'the city at night';
        if (!CHECK) {
            const { gap } = carGap(eye, 0);
            if (gap < carWorst.gap) Object.assign(carWorst, { gap, shot, s: s.toFixed(0) });
            if (gap < 0.3) carHits++;
            if (carLift > 0.05 && carGap([eye[0], eye[1] - carLift, eye[2]], 0).gap < 0.3) rawHits++;
            maxLift = Math.max(maxLift, carLift);
        }
        if (s >= sWalk + (sRise - sWalk) * 0.3 && tod === 'day') { tod = 'dusk'; m.setTimeMode('dusk'); }
        if (s >= sWalk + (sRise - sWalk) * 0.6 && tod === 'dusk') { tod = 'night'; m.setTimeMode('night'); }
        shotNow = shot; sNow = s;
        const heading = s < sRise ? add(at(s + 2).p, at(Math.max(0, s - 2)).p, -1) : undefined;
        turn(eye, want, i >= iRoad ? heading : undefined);
        if (!CHECK) { say(shot); frame(shot.replace(/ /g, '_')); }
        if (shots[shots.length - 1]?.name !== shot) shots.push({ name: shot, at: frames });
        // (Down to a slower target briskly: the target already brakes gradually.)
        const tv = targetSpeed(s, p, i);
        v += (tv - v) * (1 - Math.exp(-DT / (tv < v ? (s >= S[iRoad] || tv >= curveLimit[i] - 1e-6 ? 0.25 : 0.8) : s < S[iRoad] ? 1.2 : 0.8)));
        s += v * DT;
        frames++;
    }
    // Held at the height a moment.
    for (let k = 0; !CHECK && k < FPS * 2.5; k++) { turn(HELD, Dg); frame('held'); }
    console.log(`make_video: flight ${(frames / FPS).toFixed(1)} s: swoop ${S[iRoad].toFixed(0)} m, roads ${(sWalk - S[iRoad]).toFixed(0)} m from a suburb of ${bestN} houses, walk ${(sRise - sWalk).toFixed(0)} m by ${bestScore} towers, rise ${(sEnd - sRise).toFixed(0)} m (to ${top.toFixed(0)} m over the street)`);
    console.log(`make_video: view: fastest turn ${(fastest * 180 / Math.PI).toFixed(0)}°/s (${fastestAt}), at most ${(offHeading * 180 / Math.PI).toFixed(0)}° off the way it moves; cars: nearest ${carWorst.gap.toFixed(2)} m (${carWorst.shot}, s=${carWorst.s}), ${carHits} frames inside one (${rawHits} without the lift), lifted over them by up to ${maxLift.toFixed(1)} m`);
    console.log(`make_video: nearest a building came ${worst.toFixed(2)} m at s=${worstAt?.s} ${worstAt?.eye}; ${hits} frames inside one; shots: ${shots.map((q, k) => `${q.name} ${(((shots[k + 1]?.at ?? frames) - q.at) / FPS).toFixed(1)} s`).join(" > ")}`);
}
