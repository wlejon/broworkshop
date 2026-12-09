// Verifies Metropolis's bro.dynamics <-> bro.kernel <-> bro.scene bridges:
//   - .bk terrain relief & graded ground parity with city.graded()
//   - O(log N) BVH + .bk field rayCity hits on towers, streets, and asteroid craters
//   - fly camera moveCapsule sliding along a downtown tower wall instead of clipping inside
//   - dynamic bro.dynamics spheres bouncing on .bk graded streets and synced via syncInstances
//   - a ball fired from the eye (F) stopped by a tower, not passing through it
//   - an impact taking the buildings in its crater out of the world, woken ones too (the
//     camera goes through)

import { waitFor } from "/lib/kit/test.js";
import { MASS_FLOATS } from "/lib/city/buildings.js";
import { terrainHeight } from "/app/world/terrain_field.js";

const check = (ok, msg) => { if (!ok) throw new Error('FAIL: ' + msg); console.log('PASS ' + msg); };

waitFor(() => Boolean(globalThis.__metropolis), 'mounted', 60000);
const m = globalThis.__metropolis;
let ready = false;
m.whenReady().then(() => { ready = true; });
waitFor(() => ready, 'ready', 600000);

const w = m.world;
check(w && m.groundBody >= 0 && m.massTable >= 0, 'world, groundBody, and massTable initialized');

// 1. Single-source .bk relief + graded height parity against city.graded()
const c = m.site.centers[0];
const samplePts = [[c.x, c.z], [c.x + 120, c.z - 80], [c.x - 240, c.z + 190], [0, 0]];
let maxDiff = 0;
for (const [x, z] of samplePts) {
    const bkH = w.sampleField(m.groundBody, x, z);
    const jsH = m.city.graded(x, z);
    maxDiff = Math.max(maxDiff, Math.abs(bkH - jsH));
    check(Number.isFinite(terrainHeight(x, z)), `terrainHeight finite at (${x.toFixed(0)}, ${z.toFixed(0)})`);
}
check(maxDiff < 0.05, `bro.dynamics .bk graded field matches city.graded within 5 cm (maxDiff=${maxDiff.toFixed(5)} m)`);

// 2. Raycast downtown's tallest mass via world.raycast (rayCity)
const D = m.city.masses.data;
let best = -1, bh = 0;
for (let i = 0; i < m.city.masses.count; i++) {
    const k = i * MASS_FLOATS;
    if (Math.hypot(D[k] - c.x, D[k + 2] - c.z) > 600) continue;
    if (D[k + 5] > bh) { bh = D[k + 5]; best = i; }
}
const k = best * MASS_FLOATS;
const tx = D[k], ty0 = D[k + 1], tz = D[k + 2], yaw = D[k + 3], hw = D[k + 4], hd = D[k + 6];
const midY = ty0 + bh * 0.5;
const nx = Math.cos(yaw), nz = -Math.sin(yaw); // local +X outward normal
const probeOrigin = [tx + nx * (hw + 12.0), midY, tz + nz * (hw + 12.0)];
const probeDir = [-nx, 0, -nz];
const hit = m.rayCity(probeOrigin, probeDir, 40.0);
check(hit && hit.mass === best && Math.abs(hit.t - 12.0) < 0.15,
    `rayCity hit tower mass ${best} via BVH InstanceTable (t=${hit?.t?.toFixed(3)} m, mass=${hit?.mass})`);

// 3. Fly camera capsule stops at the tower wall instead of clipping inside it
const camStart = [tx + nx * (hw + 3.0), midY, tz + nz * (hw + 3.0)];
m.cam.setPose(camStart, 0, 0);
m.cam.moveBy(-nx * 8.0, 0, -nz * 8.0);
const camAfter = m.cam.state().pos;
const distFromCenter = (camAfter[0] - tx) * nx + (camAfter[2] - tz) * nz;
check(distFromCenter >= hw + 0.65,
    `fly camera moveCapsule stopped outside tower wall (dist=${distFromCenter.toFixed(3)} >= ${(hw + 0.65).toFixed(3)})`);

// 4. Dynamic bro.dynamics spheres bounce on .bk graded ground + syncInstances -> InstancedMesh
const dropX = c.x + 15, dropZ = c.z + 15;
const gY = w.sampleField(m.groundBody, dropX, dropZ);
const dynBodies = [];
for (let i = 0; i < 4; i++) {
    dynBodies.push(w.addSphere({ position: [dropX + i * 2.0, gY + 6.0, dropZ], radius: 0.6, mass: 5.0, friction: 0.8 }));
}
for (let s = 0; s < 180; s++) w.step(1 / 60, 4);
const meshNode = m.scene.createInstancedMesh({
    mesh: bro.mesh.Mesh.sphere(0.6, 12, 8),
    capacity: 8,
    instances: new Float32Array(0),
});
const synced = w.syncInstances(dynBodies, meshNode);
check(synced === 4 && meshNode.instanceCount === 4, `syncInstances updated InstancedMesh (${synced} bodies)`);
const pose0 = w.pose(dynBodies[0]);
const groundAt0 = w.sampleField(m.groundBody, pose0[0], pose0[2]);
check(pose0[1] >= groundAt0 + 0.45 && pose0[1] <= groundAt0 + 1.2,
    `dynamic sphere settled on .bk street (y=${pose0[1].toFixed(3)}, ground=${groundAt0.toFixed(3)})`);

// 5. Batch raycast across tower + cratered ground
m.terrain.setCrater(dropX, dropZ, 25.0, 8.0);
w.updateKernelField(m.groundBody, { kernel: m.terrain.groundKernel(), center: [dropX, 0, dropZ], radius: 65.0 });
// (The second ray 4 m off the drop point, clear of the spheres resting there: about 6.6 m down
// the bowl.)
const bOrigins = new Float64Array([
    probeOrigin[0], probeOrigin[1], probeOrigin[2],
    dropX, gY + 50.0, dropZ - 4.0,
]);
const bDirs = new Float64Array([
    probeDir[0], probeDir[1], probeDir[2],
    0, -1, 0,
]);
const bHits = new Float64Array(2 * 9);
const bCount = w.raycastBatch(bOrigins, bDirs, 150.0, bHits, 3);
check(bCount === 2 && bHits[7] === m.massTable && bHits[8] === best && bHits[9 + 7] === m.groundBody && bHits[9 + 2] < gY - 5.0,
    `raycastBatch hit tower (${bHits[8]}) + lowered crater ground (y=${bHits[9 + 2].toFixed(2)} < ${(gY - 5).toFixed(2)})`);

// 6. A ball fired from the eye at the tower (the app's F, 2 t at 150 m/s; the world stepped by the
// app's frames): the tower, woken into its structure as the ball comes, stops it at its wall.
m.lookAt(probeOrigin, [tx, midY, tz]);
m.fireFromEye(2000, 0.6, 150);
const ball = m.balls[m.balls.length - 1];
let deepest = Infinity;
for (let f = 0; f < 60; f++) {
    advanceTime(16);
    flush();
    const p = w.pose(ball.body);
    deepest = Math.min(deepest, (p[0] - tx) * nx + (p[2] - tz) * nz);
}
check(deepest >= hw, `ball stopped at the tower's wall (nearest ${deepest.toFixed(2)} m from its middle >= ${hw.toFixed(2)})`);

// 7. An impact at the tower: the masses in its crater taken from the colliders as it is dug
// (blast.js: worked out off the page's thread, the crater dug over a second or so), so a ray
// and the fly camera pass where its wall was.
m.impact([tx, w.sampleField(m.groundBody, tx, tz), tz], { crater: 40 });
for (let f = 0; f < 180 && (f < 2 || m.blast.pending > 0); f++) { advanceTime(16); flush(); }
check(m.blast.pending === 0, 'the impact broke all it will');
const afterHit = m.rayCity(probeOrigin, probeDir, hw + 13.0);
check(!afterHit || afterHit.mass !== best, `impact took tower mass ${best} out of bro.dynamics`);
m.cam.setPose(camStart, 0, 0);
m.cam.moveBy(-nx * 6.0, 0, -nz * 6.0);
const camCleared = m.cam.state().pos;
const distAfterClear = (camCleared[0] - tx) * nx + (camCleared[2] - tz) * nz;
check(distAfterClear < hw - 0.5,
    `fly camera passed through destroyed tower breach (dist=${distAfterClear.toFixed(3)} < ${(hw - 0.5).toFixed(3)})`);

for (const b of dynBodies) w.removeBody(b);
meshNode.destroy();
console.log('metropolis test_physics_bridge: ALL PASSED');
