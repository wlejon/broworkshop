// Where the GPU's time goes in metropolis's custom mesh shaders: each node's
// fragment stage timed by source function (scene.profileShaders), from a
// street in the towers, a flyover and a high view.
//
//   bro-headless --grant files demos/metropolis tests/profile_shaders.js
//
// `self` is the lane-cycles a function spent in its own body, `total` with
// the functions it called; shares are of its stage's whole.

import { frames, waitFor } from "/lib/kit/test.js";
import { terrainHeight } from "/app/world/terrain_field.js";
import { riverView } from "/app/world/site.js";
import { massRecord } from "/lib/city/interior.js";
waitFor(() => Boolean(globalThis.__metropolis), "mounted", 60000);
const m = globalThis.__metropolis;
let ready = false; m.whenReady().then(() => { ready = true; });
waitFor(() => ready, "ready", 240000);
document.getElementById('hud').hidden = true;
m.interiors.enabled = false;
bro.time.paused = true;

const g = (x, z) => terrainHeight(x, z), V = riverView(m.site);
// The street with the most towers (h > 40 m) beside its middle.
const MD = m.city.masses.data, towers = [];
for (let i = 0; i < MD.length / 16; i++) { const M = massRecord(MD, i); if (M.h > 40) towers.push(M); }
let road = null, bestScore = -1;
for (const e of m.city.graph.edges) {
  if (e.kind === 'bridge') continue;
  const p = e.pts, n = p.length / 2, mx = p[(n >> 1) * 2], mz = p[(n >> 1) * 2 + 1];
  let len = 0; for (let i = 1; i < n; i++) len += Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]);
  if (len < 150) continue;
  let score = 0; for (const M of towers) if (Math.hypot(M.cx - mx, M.cz - mz) < 40 + Math.max(M.hw, M.hd)) score++;
  if (score > bestScore) { bestScore = score; road = e; }
}
const p = road.pts, [x0, z0, x1, z1] = [p[0], p[1], p[2], p[3]];
const views = {
  street: [[x0, g(x0, z0) + 1.7, z0], [x1, g(x1, z1) + 2.7, z1]],
  flyover: [V.at(900, -300, 420), V.at(0, 400, 0)],
  high: [V.at(3500, 0, 1800), V.at(0, 400, 0)],
};

const pct = (v) => (100 * v).toFixed(1).padStart(5) + '%';
for (const [name, [eye, at]] of Object.entries(views)) {
  for (let i = 0; i < 30; i++) { m.lookAt(eye, at); frames(1); }
  const nodes = m.scene.profileShaders({ frames: 4 });
  const all = nodes.reduce((s, n) => s + n.cycles, 0);
  console.log(`== ${name}: ${nodes.length} profiled nodes, ${(all / 4 / 1e6).toFixed(1)} M lane-cycles a frame`);
  for (const n of nodes.slice(0, 6)) {
    console.log(`  ${n.name} (${n.stage}): ${pct(n.cycles / all)} of the shaded cycles, ` +
                `${(n.cycles / Math.max(1, n.invocations)).toFixed(0)} cycles a fragment, ${n.draws} draws`);
    for (const f of n.functions.slice(0, 10)) {
      console.log(`    self ${pct(f.selfShare)}  total ${pct(f.totalShare)}  ` +
                  `${(f.visits / Math.max(1, n.invocations)).toFixed(2).padStart(6)}/frag  ${f.name}`);
    }
  }
}
