// The metropolis acceptance list, rendered: what test_city.js cannot see.
//  - a still view renders the same twice, and a view left and returned to
//    renders the same (no state left behind: shadow pages, LOD, ground);
//  - LODs keep shape and colour: a building zoomed to the same size from
//    4, 8 and 25+ times its size away (2 km at least) draws alike, the
//    farthest allowed the air's haze (a per-channel blend toward its colour);
//    a facade of every style, seen through a narrow and the
//    normal view from one eye, has about the same mean in linear light (its far
//    shading is its near shading averaged);
//  - dollying out from the street to 3 km over a clear path, no step changes
//    the frame's brightness much more than the steps either side (no
//    whole-frame pop: lighting, exposure, the ground's shade at once);
//  - strafing (8 m, 250 m) and turning, fixed points of the ground keep
//    their brightness, and no less steadily with the sun's shadows than
//    without them (no shadow swim; what moves without shadows is occluders).
// Time is paused (sky, wind still), interiors off.
//
//   bro-headless --grant files demos/metropolis tests/test_visual.js

import { frames, waitFor } from "/lib/kit/test.js";
import { terrainHeight } from "/app/world/terrain_field.js";
import { siteView } from "/app/world/site.js";
import { massRecord, floorsOf } from "/lib/city/interior.js";
import { STYLE } from "/lib/city/buildings.js";
waitFor(() => Boolean(globalThis.__metropolis), "mounted", 60000);
const m = globalThis.__metropolis;
let ready = false; m.whenReady().then(() => { ready = true; });
waitFor(() => ready, "ready", 240000);
waitFor(() => document.getElementById('loading')?.hidden, "loading screen gone", 240000);
document.getElementById('hud').hidden = true;
function look(eye, target) {
  const dx = target[0]-eye[0], dy = target[1]-eye[1], dz = target[2]-eye[2];
  m.setPose(eye, Math.atan2(-dx,-dz), Math.atan2(dy, Math.hypot(dx,dz)));
}
const V = siteView(m.site), g = (x,z)=>terrainHeight(x,z);
// A downtown road from the graph (not a point inside a block).
const G = m.city.graph;
// The canyon: the edge over 150 m with the most towers (h > 40 m) within 40 m of its middle.
const MD = m.city.masses.data, nM = MD.length / 16, towers = [];
for (let i = 0; i < nM; i++) { const M = massRecord(MD, i); if (M.h > 40) towers.push(M); }
let road = null, best = 0, bestScore = -1;
for (const e of G.edges) {
  if (e.kind === 'bridge') continue;
  const p = e.pts, n = p.length / 2, mx = p[(n >> 1) * 2], mz = p[(n >> 1) * 2 + 1];
  let len = 0; for (let i = 1; i < n; i++) len += Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]);
  if (len < 150) continue;
  let score = 0; for (const M of towers) if (Math.abs(M.cx - mx) < 60 && Math.abs(M.cz - mz) < 60 && Math.hypot(M.cx - mx, M.cz - mz) < 40 + Math.max(M.hw, M.hd)) score++;
  if (score > bestScore) { bestScore = score; best = len; road = e; }
}
// A point s metres along the road and the point 60 m on, at height h.
const along = (s0) => {
  const p = road.pts, n = p.length / 2;
  let acc = 0;
  for (let i = 1; i < n; i++) {
    const l = Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]);
    if (acc + l >= s0 || i === n - 1) { const t = Math.min(1, (s0 - acc) / l); return [p[2 * i - 2] + (p[2 * i] - p[2 * i - 2]) * t, p[2 * i - 1] + (p[2 * i + 1] - p[2 * i - 1]) * t]; }
    acc += l;
  }
};
const roadView = (s0, h) => { const [x, z] = along(s0), [tx, tz] = along(s0 + 60); return [[x, g(x, z) + h, z], [tx, g(tx, tz) + h + 1, tz]]; };

let failed = 0;
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) failed++; };
m.interiors.enabled = false;
bro.time.paused = true;
const shot = () => { frames(2); return frameImage(); };
const ssim = (a, b) => bro.eye.compare(a, b).ssim;
// Hold a view until the ground's tiles are in. (The app streams them from
// its frame callback, which is skipped while time is paused; setPose
// streams them too, so the view is set again every frame.)
const hold = (v) => { for (let i = 0; i < 400; i++) { look(...v); frames(1); if (i >= 20 && m.terrain.stats().pending === 0) break; } };
const views = {
  street: roadView(best * 0.3, 1.7),
  flyover: [V.at(900, -300, 420), V.at(0, 400, 0)],
  high: [V.at(3500, 0, 1800), V.at(0, 400, 0)],
};

// Still and returned-to views.
look(...views.street); frames(10);
check(ssim(shot(), shot()) > 0.999, 'a still view renders the same twice');
for (const tm of ['day', 'night']) {
  m.setTimeMode(tm);
  for (const [name, v] of Object.entries(views)) {
    hold(v); const A = shot();
    for (let i = 0; i < 30; i++) { look([v[0][0] + 1500 + i * 40, 300, v[0][2] - 800], [0, 0, 0]); frames(1); }
    hold(v);
    const s = ssim(A, shot());
    check(s > 0.99, `${tm} ${name} the same after flying away and back (ssim ${s.toFixed(4)})`);
  }
}

// (helpers below need the masses)
const allM = []; for (let i = 0; i < nM; i++) allM.push(massRecord(MD, i));
// The building each mass belongs to: with `owner`, none of the skipped
// mass's own building counts as in the way (its crown and podium are the
// same at every distance it is seen from).
const ownerOf = new Int32Array(nM);
m.city.masses.buildings.forEach((b, bi) => { for (let k = 0; k < b.count; k++) ownerOf[b.first + k] = bi; });
// The masses a line from `a` to `b` may cross: those near a point of it every
// half cell, each mass being in every cell its circle (and that step) reaches.
const MASS_CELL = 40, massCells = new Map(), massSeen = new Uint32Array(nM);
let massLine = 0;
const massCell = (ci, cj) => (ci + 32768) * 65536 + (cj + 32768);
for (const M of allM) {
  const r = Math.hypot(M.hw, M.hd) + 3 + MASS_CELL / 2, at = (v) => Math.floor(v / MASS_CELL);
  for (let ci = at(M.cx - r); ci <= at(M.cx + r); ci++) for (let cj = at(M.cz - r); cj <= at(M.cz + r); cj++) {
    const k = massCell(ci, cj), L = massCells.get(k);
    if (L) L.push(M); else massCells.set(k, [M]);
  }
}
function massesAlong(a, b) {
  const dx = b[0] - a[0], dz = b[2] - a[2], n = Math.ceil(Math.sqrt(dx * dx + dz * dz) / (MASS_CELL / 2)) || 1, out = [];
  massLine++;
  for (let i = 0; i <= n; i++) {
    const L = massCells.get(massCell(Math.floor((a[0] + dx * i / n) / MASS_CELL), Math.floor((a[2] + dz * i / n) / MASS_CELL)));
    if (L) for (const M of L) if (massSeen[M.i] !== massLine) { massSeen[M.i] = massLine; out.push(M); }
  }
  return out;
}
function blocked(a, b, skip = null, owner = false) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  for (const M of massesAlong(a, b)) {
    if (M === skip || (owner && skip && ownerOf[M.i] === ownerOf[skip.i])) continue;
    const c = Math.cos(M.yaw), s = Math.sin(M.yaw);
    const ox = a[0] - M.cx, oz = a[2] - M.cz;
    const lx = c * ox - s * oz, lz = s * ox + c * oz, ldx = c * dx - s * dz, ldz = s * dx + c * dz;
    let t0 = 0, t1 = 1;
    const slab = (o, d, lo, hi) => { if (Math.abs(d) < 1e-9) return o >= lo && o <= hi; let p = (lo - o) / d, q = (hi - o) / d; if (p > q) [p, q] = [q, p]; t0 = Math.max(t0, p); t1 = Math.min(t1, q); return t0 <= t1; };
    if (slab(lx, ldx, -M.hw - 2, M.hw + 2) && slab(lz, ldz, -M.hd - 2, M.hd + 2) && slab(a[1], dy, M.y0 - 1, M.y0 + M.h + (M.roofH || 0) + 2)) return true;
  }
  return treeBlocked(a, b);
}
// The trees (scenery/trees.js) in the way of a sight line from eye `a` to `b`,
// where they are drawn (within ~840 m of the eye): each a cylinder of its
// crown's radius (+1 m) from its foot to its top. (They are near the eye's
// only: one in front of a building at 300 m is gone at 2 km, which is not the
// building's level of detail.)
const TREE_CELL = 16, treeCells = new Map(), treeChunks = new Set();
function treesIn(cx, cz) {
  const ci0 = Math.floor(cx * TREE_CELL / 320), cj0 = Math.floor(cz * TREE_CELL / 320);
  // (A crown reaches over its square's edge: the squares about it too.)
  for (let ci = ci0 - 1; ci <= ci0 + 1; ci++) for (let cj = cj0 - 1; cj <= cj0 + 1; cj++) {
    const ck = ci * 65536 + cj;
    if (treeChunks.has(ck)) continue;
    treeChunks.add(ck);
    const R = m.trees.sites.tile(ci, cj, ci * 320, cj * 320, 320);
    for (let o = 0; o < R.length; o += 13) {
      const r = R[o + 4] + 1;
      for (let z = Math.floor((R[o + 2] - r) / TREE_CELL); z <= Math.floor((R[o + 2] + r) / TREE_CELL); z++)
        for (let x = Math.floor((R[o] - r) / TREE_CELL); x <= Math.floor((R[o] + r) / TREE_CELL); x++) {
          const k = x * 65536 + z; let L = treeCells.get(k); if (!L) treeCells.set(k, L = []);
          L.push(R[o], R[o + 1], R[o + 2], R[o + 3], r);
        }
    }
  }
  return treeCells.get(cx * 65536 + cz);
}
function treeBlocked(a, b) {
  if (!m.trees) return false;
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
  const end = Math.min(len, 840);
  for (let s = 0; s <= end; s += 4) {
    const t = s / len, x = a[0] + dx * t, y = a[1] + dy * t, z = a[2] + dz * t;
    const L = treesIn(Math.floor(x / TREE_CELL), Math.floor(z / TREE_CELL));
    if (L) for (let i = 0; i < L.length; i += 5) if (y > L[i + 1] && y < L[i + 1] + L[i + 3] && Math.hypot(x - L[i], z - L[i + 2]) < L[i + 4]) return true;
  }
  return false;
}

// Levels of detail keep shape and colour.
const canvas = document.querySelector('canvas');
const cssW = canvas.getBoundingClientRect().width;
function crop(img, r) { const w = r[2] - r[0], h = r[3] - r[1], out = new ImageData(w, h); for (let y = 0; y < h; y++) out.data.set(img.data.subarray(((r[1] + y) * img.width + r[0]) * 4, ((r[1] + y) * img.width + r[2]) * 4), y * w * 4); return out; }
const meanC = (im) => { let a = [0, 0, 0]; for (let k = 0; k < im.data.length; k += 4) { a[0] += im.data[k]; a[1] += im.data[k + 1]; a[2] += im.data[k + 2]; } const n = im.data.length / 4; return a.map((v) => v / n); };
const dC = (a, b) => { const p = meanC(a), q = meanC(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
// rect (device px) of world points under the current camera, grown by `pad` px
function rectOf(pts, W, H, pad = 0) {
  const sc = W / cssW; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of pts) { const q = m.scene.projectLocal(p); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
  return [Math.max(0, Math.round(x0 * sc) - pad), Math.max(0, Math.round(y0 * sc) - pad), Math.min(W, Math.round(x1 * sc) + pad), Math.min(H, Math.round(y1 * sc) + pad)];
}
const FOV = 60;   // the fly camera's own
// `only=facades,lods,...` runs those sections alone (facades, lods,
// dolly, tiles, swim, rooms); none given runs them all.
// (Run with --grant files for save=.)
const ONLY = bro.app.argv.find((a) => a.startsWith('only='))?.slice(5).split(',');
const want = (k) => !ONLY || ONLY.includes(k);
// `path=<text>` runs only the shadow-swim paths whose names contain it.
const PATH = bro.app.argv.find((a) => a.startsWith('path='))?.slice(5);
// `save=<dir>` writes the frames the level-of-detail checks compare there.
const SAVE = bro.app.argv.find((a) => a.startsWith('save='))?.slice(5);
if (want('facades')) {
  // A facade's far shading is its near shading averaged. From one eye, a
  // 12 m patch of a front through a narrow view (~1.5 cm pixels, every
  // facade term resolved: bricks, mortar, ribs, the rooms behind the glass)
  // and the normal one (~0.2 m pixels, every term at its far mean), in
  // linear light: a linear tone curve at a fixed EV that puts the patch
  // mid-range (averaging after ACES reads its toe's convexity as darkening,
  // and an 8-bit mean near black is rounding). The tall styles also from
  // below, as a street sees them: the rooms' far mean follows the angle.
  // Old far means failed this: brick and rowhouse terms (x0.81-0.86), a
  // fixed room average (night glass x0.84-0.89, office from below x0.93),
  // four room samples (night office x1.08); the spread now is 0.96-1.06
  // (noise floor ~1 %). The EV is then lowered by half stops while more than
// 0.5 % of the narrow view clips (night glass: its lit windows). Old industrial ribs fail only by night (x0.934; by
  // day x0.940 passes): the bound is 6 % for night offices' x1.05.
  const lin = (q) => { q /= 255; return q <= 0.04045 ? q / 12.92 : ((q + 0.055) / 1.055) ** 2.4; };
  const meanLin = (im) => { const a = [0, 0, 0]; let clip = 0; for (let k = 0; k < im.data.length; k += 4) { for (let ch = 0; ch < 3; ch++) a[ch] += lin(im.data[k + ch]); if (im.data[k] > 252 || im.data[k + 1] > 252 || im.data[k + 2] > 252) clip++; } const n = im.data.length / 4; return { c: a.map((v) => v / n), clip: clip / n }; };
  const NAMES = Object.keys(STYLE).sort((a, b) => STYLE[a] - STYLE[b]);
  const D = 200;
  const pick = (st, els) => {
    for (const M of allM) {
      if (M.style !== st || M.h < 4.5 || M.hw < 4) continue;
      const c = Math.cos(M.yaw), sn = Math.sin(M.yaw);
      const W = (lx, ly, lz) => [M.cx + c * lx + sn * lz, M.y0 + ly, M.cz - sn * lx + c * lz];
      const pw = Math.min(M.hw - 1, 6), y0 = M.h < 12 ? 0.6 : Math.max(4.6, M.h * 0.5 - 6), y1 = Math.min(M.h - 1.2, y0 + 12);
      if (y1 - y0 < 2.5) continue;
      const mid = W(0, (y0 + y1) / 2, M.hd + 0.05), corners = [W(-pw, y0, M.hd), W(pw, y0, M.hd), W(-pw, y1, M.hd), W(pw, y1, M.hd)];
      for (const el of els) for (const a of [0.25, -0.25, 0.5, -0.5]) {
        const fx = sn, fz = c, h = Math.cos(el);
        const dir = [(fx * Math.cos(a) + fz * Math.sin(a)) * h, Math.sin(el), (fz * Math.cos(a) - fx * Math.sin(a)) * h];
        const eye = [mid[0] + dir[0] * D, mid[1] + dir[1] * D, mid[2] + dir[2] * D];
        if (eye[1] < terrainHeight(eye[0], eye[2]) + 3) continue;
        if (corners.every((t) => !blocked(eye, t, M)) && !blocked(eye, mid, M)) return { eye, mid, corners, span: Math.max(2 * pw, y1 - y0), i: M.i };
      }
    }
    return null;
  };
  const views = [];
  for (let st = 0; st < NAMES.length; st++) {
    if (st === STYLE.plant) continue;   // (no windows, no rooms: nothing averaged)
    views.push({ name: NAMES[st], P: pick(st, [0.12, 0.2]) });
    if (st === STYLE.glass || st === STYLE.office || st === STYLE.stone) views.push({ name: `${NAMES[st]} from below`, P: pick(st, [-0.1, -0.06]) });
  }
  for (const tm of ['day', 'night']) {
    for (const { name, P } of views) {
      m.setTimeMode(tm);
      if (!P) { check(false, `${tm} ${name}: a facade seen clear from ${D} m`); continue; }
      const narrow = 2 * Math.atan(P.span * 0.75 / D) * 180 / Math.PI;
      const grab = (fov, tag = '') => {
        m.cam.setFov(fov);
        for (let i = 0; i < 12; i++) { m.lookAt(P.eye, P.mid); frames(1); }
        const im = shot();
        if (SAVE) screenshot(`${SAVE}/facade_${tm}_${name.replace(/ /g, '_')}_${fov === FOV ? 'wide' : 'narrow'}${tag}.png`);
        let r = rectOf(P.corners, im.width, im.height); const w = r[2] - r[0], h = r[3] - r[1];
        r = [r[0] + Math.round(w * 0.12), r[1] + Math.round(h * 0.12), r[2] - Math.round(w * 0.12), r[3] - Math.round(h * 0.12)];
        return { im: crop(im, r), px: r[2] - r[0] };
      };
      const take = (fov) => { const g = grab(fov); return { ...meanLin(g.im), px: g.px }; };
      // The means compared, each through two exposures 6 stops apart: where the
      // first clips, the second's light, 64x. (A porch lamp's glass, 3000 cd/m^2,
      // is as much light as the whole wall by night in a few hundredths of a
      // square metre: past white in the narrow view, its light was lost to the
      // near mean alone, x1.15-1.2 on a rowhouse front with one.)
      const takeHdr = (fov) => {
        m.scene.setExposure({ mode: 'fixed', ev });
        const g = grab(fov);
        m.scene.setExposure({ mode: 'fixed', ev: ev + 6 });
        const dk = grab(fov, '_dark').im.data, d = g.im.data;
        m.scene.setExposure({ mode: 'fixed', ev });
        const hot = (q, k) => q[k] > 252 || q[k + 1] > 252 || q[k + 2] > 252;
        const s = [0, 0, 0]; let clip = 0;
        for (let k = 0; k < d.length; k += 4) {
          const h = hot(d, k);
          if (h && hot(dk, k)) clip++;
          for (let ch = 0; ch < 3; ch++) s[ch] += h ? lin(dk[k + ch]) * 64 : lin(d[k + ch]);
        }
        const n = d.length / 4;
        return { c: s.map((v) => v / n), clip: clip / n, px: g.px };
      };
      // The EV that brings the narrow view's mean to about 0.12 of white.
      let ev = tm === 'day' ? 14 : 2;
      m.scene.setToneMap({ mode: 'linear' });
      for (let it = 0; it < 2; it++) {
        m.scene.setExposure({ mode: 'fixed', ev });
        const n = take(narrow);
        ev += Math.log2(Math.max(1e-4, (n.c[0] + n.c[1] + n.c[2]) / 3) / 0.12);
      }
      // A facade whose light is a few bright windows (a glass tower by night,
      // a tenth of it lit) has them past white at that mean, and a clipped
      // pixel's light is lost to both means: half stops down until next to
      // none clip.
      for (let it = 0; it < 6; it++) {
        m.scene.setExposure({ mode: 'fixed', ev });
        if (take(narrow).clip < 0.005) break;
        ev += 0.5;
      }
      const a = takeHdr(narrow), b = takeHdr(FOV);
      const ratio = (b.c[0] + b.c[1] + b.c[2]) / (a.c[0] + a.c[1] + a.c[2]);
      // (Within 15 %: near, the march draws each window's frame, reveal and
      // sill and the shade they cast on the wall; far, the pixel averages the
      // opening as glass and the wall's dressed stone as coverage. Those
      // differ by up to some 12 % by day on a face with framed, recessed
      // windows (stucco), within 7 % on the rest. A far term gone wrong, a
      // whole face's light or albedo, is a step past that.)
      check(Math.abs(ratio - 1) < 0.15 && a.clip < 0.02, `${tm} ${name}: its far shading is its near shading averaged (mass ${P.i}, wide view ${b.px} px across, mean x${ratio.toFixed(3)} of the narrow's, ${(a.clip * 100).toFixed(1)} % clipped)`);
    }
  }
  m.cam.setFov(FOV);
  m.setTimeMode('day');
}
if (want('lods')) {
  // Per style a mass and a side from which 150 m, 500 m and 2 km all see
  // its centre and its top corners (no other building in between).
  const clearSide = (M) => {
    const fx = Math.sin(M.yaw), fz = Math.cos(M.yaw);
    for (const [a, el] of [[0.34, 0.2], [-0.34, 0.2], [0.34, 0.4], [-0.34, 0.4], [0.8, 0.3], [-0.8, 0.3]]) {
      const h = Math.cos(el), dir = [(fx * Math.cos(a) + fz * Math.sin(a)) * h, Math.sin(el), (fz * Math.cos(a) - fx * Math.sin(a)) * h];
      // (Its axis and its four edges low and high: a building in front
      // that hides a lower corner at one distance and not another reads as
      // a change of form.)
      const c = Math.cos(M.yaw), sn = Math.sin(M.yaw);
      const tops = [0.2, 0.5, 1].map((t) => [M.cx, M.y0 + M.h * t, M.cz]);
      for (const lx of [-M.hw, M.hw]) for (const lz of [-M.hd, M.hd]) for (const t of [0.15, 1]) tops.push([M.cx + c * lx + sn * lz, M.y0 + M.h * t, M.cz - sn * lx + c * lz]);
      // (A tree's crown is a few metres: between those points it can hide a
      // patch of the front, so the trees are tested against a finer grid.)
      const grid = [];
      for (const lx of [-M.hw, 0, M.hw]) for (const lz of [-M.hd, 0, M.hd]) for (const t of [0.05, 0.3, 0.6, 1]) grid.push([M.cx + c * lx + sn * lz, M.y0 + M.h * t, M.cz - sn * lx + c * lz]);
      if ([100, 300, 2000, 6000].every((d) => tops.every((t) => { const e = [t[0] + dir[0] * d, t[1] + dir[1] * d, t[2] + dir[2] * d]; return !blocked(e, t, M, true); }) &&
                                           grid.every((t) => !treeBlocked([t[0] + dir[0] * d, t[1] + dir[1] * d, t[2] + dir[2] * d], t)))) return dir;
    }
    return null;
  };
  // (A building of one mass first: another part of its own, at another
  // depth, moves against it with the eye's distance. Towers always have
  // more: their podium and crown, outside the shaft's box.)
  const single = (M) => masses1.has(ownerOf[M.i]);
  const masses1 = new Set(m.city.masses.buildings.map((b, bi) => b.count === 1 ? bi : -1));
  const pick = (f) => {
    for (const only1 of [true, false]) for (const M of allM) { if (!f(M) || (only1 && !single(M))) continue; const dir = clearSide(M); if (dir) return { M, dir }; }
    return null;
  };
  const cases = { tower: pick((M) => M.h > 80 && M.style === 0), office: pick((M) => M.style === 1 && M.h > 30), brick: pick((M) => M.style === 2 && M.h > 12), rowhouse: pick((M) => M.style === 5 && M.hw > 4), house: pick((M) => M.style === 6) };
  for (const tm of ['day', 'night']) {
    m.setTimeMode(tm);
    for (const [name, { M, dir }] of Object.entries(cases)) {
      const mid = [M.cx, M.y0 + M.h * 0.5, M.cz];
      const view = Math.max(M.h, 2 * M.hw, 2 * M.hd) * 1.3;
      const c = Math.cos(M.yaw), sn = Math.sin(M.yaw), corners = [];
      for (const lx of [-M.hw, M.hw]) for (const lz of [-M.hd, M.hd]) for (const ly of [0, M.h]) corners.push([M.cx + c * lx + sn * lz, M.y0 + ly, M.cz - sn * lx + c * lz]);
      const cs = []; let r = null;
      const dMid = Math.max(300, view * 8), dists = [dMid, Math.max(100, view * 4), Math.max(2000, dMid * 3)];
      for (const d of dists) {
        const eye = [mid[0] + dir[0] * d, mid[1] + dir[1] * d, mid[2] + dir[2] * d];
        m.cam.setFov(2 * Math.atan(view / 2 / d) * 180 / Math.PI);
        for (let i = 0; i < 20; i++) { m.lookAt(eye, mid); frames(1); }
        const im = shot();
        if (SAVE) screenshot(`${SAVE}/lod_${tm}_${name}_${d.toFixed(0)}.png`);
        if (!r) { r = rectOf(corners, im.width, im.height); const w = r[2] - r[0], h = r[3] - r[1]; r = [r[0] + Math.round(w * 0.1), r[1] + Math.round(h * 0.1), r[2] - Math.round(w * 0.1), r[3] - Math.round(h * 0.1)]; }
        cs.push(crop(im, r));
      }
      m.cam.setFov(FOV);
      // Compared at 12x12 (each cell the mean over twice its size, centred:
      // windows and brick average out, a change of form stays; cells only
      // their own size beat against a window grid near their pitch, which the
      // near view's perspective slides across their edges), each channel
      // fitted as a.x + b to the reference: the air's haze (and the view's
      // own) is such a blend toward its colour, so what must be small is the
      // fit's residual (the near one also carries the perspective's shift:
      // a tower's 8.5), and the mean colour may move only as far as the air
      // between explains.
      const small = (im) => { const N = 12, cw = im.width / N, ch = im.height / N, out = []; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const xa = Math.max(0, Math.floor((x - 0.5) * cw)), xb = Math.min(im.width, Math.max(xa + 1, Math.floor((x + 1.5) * cw))), ya = Math.max(0, Math.floor((y - 0.5) * ch)), yb = Math.min(im.height, Math.max(ya + 1, Math.floor((y + 1.5) * ch))); const acc = [0, 0, 0]; let n = 0; for (let v = ya; v < yb; v++) for (let u = xa; u < xb; u++) { const k = (v * im.width + u) * 4; acc[0] += im.data[k]; acc[1] += im.data[k + 1]; acc[2] += im.data[k + 2]; n++; } out.push(acc.map((c) => c / n)); } return out; };
      const fit = (ref, x) => {
        let worst = 0;
        for (let c = 0; c < 3; c++) {
          const X = ref.map((p) => p[c]), Y = x.map((p) => p[c]), n = X.length;
          const mx = X.reduce((s, v) => s + v, 0) / n, my = Y.reduce((s, v) => s + v, 0) / n;
          let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (X[i] - mx) * (Y[i] - my); sxx += (X[i] - mx) ** 2; }
          const ka = sxx > 1 ? sxy / sxx : 1, kb = my - ka * mx;
          let r = 0; for (let i = 0; i < n; i++) r += (Y[i] - ka * X[i] - kb) ** 2;
          worst = Math.max(worst, Math.sqrt(r / n));
        }
        return { resid: worst };
      };
      const sm = cs.map(small), fn = fit(sm[0], sm[1]), ff = fit(sm[0], sm[2]);
      const shiftN = dC(cs[0], cs[1]), shiftF = dC(cs[0], cs[2]);
      check(fn.resid < 11 && ff.resid < 8 && shiftN < 15 && shiftF < 35,
        `${tm} ${name}: the same at ${dists.map((d) => `${d.toFixed(0)} m`).join(', ')} (against the first, at 12x12 after each channel's blend: residual ${fn.resid.toFixed(1)} near, ${ff.resid.toFixed(1)} far /255; mean colour shift ${shiftN.toFixed(1)} near, ${shiftF.toFixed(1)} far, the air's haze)`);
    }
  }
}
m.setTimeMode('day');

// The dolly.
const [cx, cz] = along(best * 0.5);
const tgt = [cx, g(cx, cz) + 3, cz];
let dir = null;
for (const el of [0.3, 0.45, 0.6]) for (let az = 0; az < 360 && !dir; az += 7.5) {
  const a = az * Math.PI / 180, dd = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)];
  let ok = true;
  for (let d = 25; d < 3000 && ok; d *= 1.05) { const e = [tgt[0] + dd[0] * d, tgt[1] + dd[1] * d, tgt[2] + dd[2] * d]; if (e[1] < g(e[0], e[2]) + 2 || blocked(e, tgt)) ok = false; }
  if (ok) dir = dd;
}
m.setTimeMode('day'); frames(5);
if (want('dolly')) {
  // A whole-frame pop (lighting, exposure, the ground's or sky's shade all at
  // once): each step's change of the frame's mean brightness against the
  // steps either side (their median, but never under 1 %: moving past
  // downtown's towers alone changes it up to 9 % a step, as roofs come into
  // view). Measured: the worst step x4.6-6.4 its neighbours, at 299 m, where
  // sunlit roofs come into a view of shaded fronts; a 20 % sun drop at
  // 500 m x11.8. (Structure is not measured here: a step's own motion moves
  // SSIM by 0.5 at full scale and 0.1-0.7 at 1/8, burying even the ground
  // moved 3 m; the return-to-pose check above is the ground's: 0.3 m fails.)
  const lum = (im) => { let t = 0; for (let k = 0; k < im.data.length; k += 4) t += im.data[k] * 0.2126 + im.data[k + 1] * 0.7152 + im.data[k + 2] * 0.0722; return t / (im.data.length / 4); };
  let prevL = -1; const out = [];
  for (let d = 25; d < 3000; d *= 1.012) {
    look([tgt[0] + dir[0] * d, tgt[1] + dir[1] * d, tgt[2] + dir[2] * d], tgt);
    const L = lum(shot());
    if (prevL >= 0) out.push([d, Math.abs(L - prevL) / Math.max(1, prevL)]);
    prevL = L;
  }
  let worst = 0, at = 0;
  for (let i = 1; i < out.length; i++) {
    const w = out.slice(Math.max(1, i - 6), i + 7).map((x) => x[1]).sort((p, q) => p - q);
    const r = out[i][1] / Math.max(w[w.length >> 1], 0.01);
    if (r > worst) { worst = r; at = out[i][0]; }
  }
  check(worst < 9, `dollying out 25 m to 3 km, no step's brightness change stands out from its neighbours' (largest x${worst.toFixed(1)} their median, at ${at.toFixed(0)} m)`);
}
if (want('tiles')) {
  // The ground's tiles swap level by the eye's distance: at each step out
  // the same pose drawn with its own tiles and with the next step's (the
  // tiles chosen from an eye 5 % farther, terrain.update's eye wrapped), the
  // ground alone (buildings hidden). What differs is what a
  // swap at that step shows, without the step's own motion. Measured at 1/8
  // scale in luminance: the mean change and the largest 8x8-block change.
  // Measured: worst block 15.1/255 at 467 m (a corner's narrow ridge in the
  // height field, sampled a little differently a level coarser), mean 0.02;
  // the same tiles drawn twice differ by up to 6. Controls: a parent drawn on
  // a merge from its own parent's shape (bro's tile cache before 767ce53b)
  // jumps the river's bank at 1.3 km, block 21.8; tiles chosen from 4x as
  // far, block 49.5, mean 0.41.
  const TILE_MEAN = 0.1, TILE_BLOCK = 16;
  const hide = [...m.buildings.nodes];
  hide.forEach((n) => { n.visible = false; });
  // Exposed as the eye meters the scene: auto exposure adapts on the paused
  // clock, so it would hold whatever EV a section before left it at (the
  // facade check's fixed EV, 0.8 brighter, scales every change here by 1.5).
  for (let i = 0; i < 4; i++) frames(1);
  m.scene.setExposure({ mode: 'fixed', ev: m.scene.cullStats().meteredEv });
  const upd = m.terrain.update;
  let selScale = 1;
  m.terrain.update = (pos, ...rest) => upd(selScale === 1 ? pos : [tgt[0] + (pos[0] - tgt[0]) * selScale, tgt[1] + (pos[1] - tgt[1]) * selScale, tgt[2] + (pos[2] - tgt[2]) * selScale], ...rest);
  const L8 = (im) => { const w = im.width >> 3, h = im.height >> 3, o = new Float32Array(w * h); for (let y = 0; y < h * 8; y++) for (let x = 0; x < w * 8; x++) { const k = (y * im.width + x) * 4; o[(y >> 3) * w + (x >> 3)] += (0.2126 * im.data[k] + 0.7152 * im.data[k + 1] + 0.0722 * im.data[k + 2]) / 64; } return o; };
  // Settled: the tiles in and the shadow pages caught up (a tile change
  // redraws the pages over it, a ration a frame).
  const settled = (e) => { for (let i = 0; i < 240; i++) { look(e, tgt); frames(1); const cs = m.scene.cullStats(); if (i > 6 && m.terrain.stats().pending === 0 && !cs.shadowPagesWanted && !cs.shadowPagesDrawn && !cs.shadowPagesBuilding) break; } return L8(frameImage()); };
  const diff = (a, b) => { let sum = 0, mx = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); sum += d; if (d > mx) mx = d; } return [sum / a.length, mx]; };
  let worstMean = 0, worstBlock = 0, atM = 0, atB = 0;
  const SWAP = 1.05;
  for (let d = 25; d < 3000; d *= 1.05) {
    const e = [tgt[0] + dir[0] * d, tgt[1] + dir[1] * d, tgt[2] + dir[2] * d];
    selScale = 1; const A = settled(e);
    selScale = SWAP; const B = settled(e);
    const [mean, block] = diff(A, B);
    if (mean > worstMean) { worstMean = mean; atM = d; }
    if (block > worstBlock) { worstBlock = block; atB = d; }
  }
  m.terrain.update = upd; selScale = 1;
  m.setTimeMode('day');
  hide.forEach((n) => { n.visible = true; });
  check(worstMean < TILE_MEAN && worstBlock < TILE_BLOCK, `the ground's tiles swap level unseen: the same view with the next step's tiles (mean change ${worstMean.toFixed(2)}/255 at ${atM.toFixed(0)} m, largest 8x8 block ${worstBlock.toFixed(1)}/255 at ${atB.toFixed(0)} m)`);
}

// Shadow swim: ground points (not behind a building) followed while the eye moves; each path with the sun's
// shadows and without them. A point that jumps (over 20/255) without shadows
// has something passing before it (a post, a rail) and says nothing of them:
// it is left out. The rest must hold still in the shadows too: their p95 no
// worse than without plus 3/255, and at most 2 % of them jumping.
m.setTimeMode('day');
function groundHit(o, d) {
  let t = 0;
  for (let k = 0; k < 20000; k++) { t += 0.25 + t * 0.002; const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t; if (y <= g(x, z)) return [x, g(x, z), z]; if (t > 1500) return null; }
  return null;
}
function lum(img, x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, W = img.width;
  const L = (i, j) => { const k = (j * W + i) * 4; return 0.2126 * img.data[k] + 0.7152 * img.data[k + 1] + 0.0722 * img.data[k + 2]; };
  return (L(x0, y0) * (1 - fx) + L(x0 + 1, y0) * fx) * (1 - fy) + (L(x0, y0 + 1) * (1 - fx) + L(x0 + 1, y0 + 1) * fx) * fy;
}
// The largest change of each ground point over `poses` (re-sampled every
// `every` poses, as the view moves on); NaN for one that left the view.
function track(poses, every) {
  const all = [];
  for (let s0 = 0; s0 < poses.length - 1; s0 += every) {
    look(...poses[s0]); frames(10);
    const img0 = shot(), sc = img0.width / cssW, pts = [];
    for (let j = 0; j < 56; j++) for (let i = 0; i < 96; i++) {
      const r = m.scene.unprojectLocal((i + 0.5) / 96 * cssW, (j + 0.5) / 56 * (img0.height / sc));
      const p = r && groundHit(r.origin, r.dir);
      if (p) pts.push(p);
    }
    const L0 = [], dev = new Float64Array(pts.length), valid = new Uint8Array(pts.length).fill(1);
    for (let k = s0; k <= Math.min(poses.length - 1, s0 + every); k++) {
      const [e, t] = poses[k]; look(e, t); frames(2);
      const img = frameImage();
      pts.forEach((p, i) => {
        if (!valid[i]) return;
        const q = m.scene.projectLocal(p);
        if (!q || q.behind || q.x < 2 || q.y < 2 || q.x * sc > img.width - 3 || q.y * sc > img.height - 3 || blocked(e, p)) { valid[i] = 0; return; }
        const L = lum(img, q.x * sc, q.y * sc);
        if (k === s0) L0[i] = L; else dev[i] = Math.max(dev[i], Math.abs(L - L0[i]));
      });
    }
    dev.forEach((d, i) => all.push(valid[i] ? d : NaN));
  }
  return all;
}
if (want('swim')) {
  const [ax, az] = along(best * 0.5 + 1);
  const fx = ax - cx, fz = az - cz, ux = -fz, uz = fx, gy = g(cx, cz);
  const strafe = (h, back, side, len, n) => {
    const eye0 = [cx - fx * back + ux * 6, gy + h, cz - fz * back + uz * 6], tg0 = [cx + fx * 60, gy, cz + fz * 60];
    return Array.from({ length: n + 1 }, (_, k) => { const t = k / n * len, [sx, sz] = side ? [ux * t, uz * t] : [fx * t, fz * t]; return [[eye0[0] + sx, eye0[1], eye0[2] + sz], [tg0[0] + sx, tg0[1], tg0[2] + sz]]; });
  };
  // (Measured: p95 2-10/255 with shadows, at most 1 % over 20. Control: the
  // sun's shadow bias changed every other pose, 0.002 and 0.008, which redraws
  // its pages and shows them mid-rebuild: p95 34-87, 9-62 % over 20. A sun turned +-0.5 degrees a pose shows nothing: a turn's
  // clipmap is drawn behind the shown one and swapped in whole, so this
  // checks instability in the shown shadows, not a sub-texel swim.)
  const e2 = [cx - fx * 25 + ux * 6, gy + 35, cz - fz * 25 + uz * 6];
  const paths = {
    'street, 8 m along': [strafe(1.8, 0, false, 8, 100), 100],
    // (Across the street's middle, +6 m to -2 m: further out the eye is in
    // the towers that line it.)
    'canyon 35 m up, 8 m sideways': [strafe(35, 25, true, -8, 100), 100],
    'block 120 m up, 8 m sideways': [strafe(120, 90, true, 8, 100), 100],
    'block 120 m up, 250 m sideways': [strafe(120, 90, true, 250, 250), 25],
    'flyover 400 m up, 600 m along': [strafe(400, 300, false, 600, 120), 30],
    'rising from 35 m to 300 m': [Array.from({ length: 121 }, (_, k) => { const h = 35 + 265 * k / 120; return [[e2[0], gy + h, e2[2]], [cx + fx * 60, gy, cz + fz * 60]]; }), 30],
    'canyon 35 m up, turning 40 degrees': [Array.from({ length: 101 }, (_, k) => { const a = (k / 100 - 0.5) * 0.7, ca = Math.cos(a), sa = Math.sin(a); return [e2, [e2[0] + (fx * ca - fz * sa) * 85, gy, e2[2] + (fx * sa + fz * ca) * 85]]; }), 100],
  };
  for (const [tag, [poses, every]] of Object.entries(paths)) {
    if (PATH && !tag.includes(PATH)) continue;
    m.sky.sun.castsShadow = true; const on = track(poses, every);
    m.sky.sun.castsShadow = false; const off = track(poses, every);
    m.sky.sun.castsShadow = true;
    const still = on.map((d, i) => [d, off[i]]).filter(([a, b]) => a >= 0 && b <= 20), crossed = off.filter((d) => d > 20).length;
    const p95 = (k) => still.map((p) => p[k]).sort((a, b) => a - b)[Math.floor(still.length * 0.95)] ?? 0;
    const jumps = still.filter(([a]) => a > 20).length;
    check(on.length === off.length && still.length > 50 && p95(0) < p95(1) + 3 && jumps <= 0.02 * still.length, `${tag}: the ground's shadows stay put (${still.length} points, ${crossed} more crossed by something: p95 change ${p95(0).toFixed(1)}/255 with shadows, ${p95(1).toFixed(1)} without, ${jumps} over 20)`);
  }
}
if (want('rooms')) {
  // Inside by day the outdoors' light stops at the walls: from a corner of a
  // shop's and an office's floor, the lower half of the frame (floor, shelves,
  // desks) is not burnt white. (The interior volume's edge fade at 0.4 m lit
  // a band inside the walls with the sun under the room's exposure: shop
  // 2.2 %, office 10.5 % near-white; 1.5 % and 0.4 % at 5 cm. Only the
  // office tells them apart: the shop is lit bright by day either way.)
  m.setTimeMode('day');
  m.interiors.enabled = true;
  bro.time.paused = false;   // (the eye adapts to the room)
  const B = m.city.masses.buildings, D = m.city.masses.data, found = {};
  const want = {
    shop: (M) => (M.flags & 2) && M.hw > 6 && M.hd > 6,
    office: (M) => (M.style === STYLE.office || M.style === STYLE.glass) && M.hw > 10 && M.hd > 8,
  };
  for (let bi = 600; bi < B.length && Object.keys(found).length < 2; bi++) {
    const M = massRecord(D, B[bi].first);
    for (const [u, f] of Object.entries(want)) if (!found[u] && f(M)) found[u] = M;
  }
  for (const [u, M] of Object.entries(found)) {
    const F = floorsOf(M)[u === 'office' ? Math.min(2, floorsOf(M).length - 1) : 0];
    const c = Math.cos(M.yaw), sn = Math.sin(M.yaw);
    const W = (lx, ly, lz) => [M.cx + c * lx + sn * lz, M.y0 + ly, M.cz - sn * lx + c * lz];
    const e = W(-M.hw + 1.0, F.y0 + 1.65, -M.hd + 1.0), t = W(M.hw * 0.4, F.y0 + 0.9, M.hd * 0.4);
    for (let i = 0; i < 150; i++) { m.lookAt(e, t); frames(1); }
    m.interiors.finish(); for (let i = 0; i < 8; i++) { m.lookAt(e, t); frames(1); }
    const im = shot();
    let n = 0, white = 0;
    for (let y = im.height >> 1; y < im.height - 60; y += 2) for (let x = 0; x < im.width; x += 2) {
      const k = (y * im.width + x) * 4; n++;
      if (im.data[k] > 245 && im.data[k + 1] > 245 && im.data[k + 2] > 245) white++;
    }
    globalThis.WHITE = (globalThis.WHITE ?? '') + ` ${u} ${(white / n * 100).toFixed(1)}`;
    check(white / n < 0.04, `inside a ${u} by day the floor by the windows is not burnt white (${(white / n * 100).toFixed(1)} % of the lower half near-white)`);
  }
  m.interiors.enabled = false;
  bro.time.paused = true;
}
console.log(failed ? `${failed} FAILED` : 'ALL PASS');
