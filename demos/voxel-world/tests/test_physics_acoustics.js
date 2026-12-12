// Voxel World: per-region VoxelDAG Box3D collider sync (generation-tracked),
// live voxel carve fracture acoustics (bro.audio.bindVoxelWorld), and stone
// boulder collision against the synced karst canyon.
//
//   scripts/validate.sh demos/voxel-world
import { check, eq, test, done, frames, skip } from "/lib/kit/test.js";
import {
    available, selectPreset, sculptAtCenter, resetEdits,
    syncPhysics, dropBoulder, stepPhysics, getTelemetry,
} from "/app/lab.js";

if (!available) skip('no GPU / bro.voxeldag / Mesh.surfaceNets runtime');

frames(10);

test('initial VoxelDAG sync builds static Box3D colliders and is generation-tracked', () => {
    const t0 = getTelemetry();
    check(t0.physics.colliderTris > 1000, 'synced SVDAG collider triangles: ' + t0.physics.colliderTris);
    check(t0.physics.syncedRegions >= 1, 'synced SVDAG regions: ' + t0.physics.syncedRegions);

    syncPhysics();
    const noop = syncPhysics();
    check(noop.unchangedRegions >= 2, 'solid SVDAG regions stay cached across unchanged syncs: ' + noop.unchangedRegions);
});

test('live sculpting triggers incremental collider rebuild and bindVoxelWorld acoustics', () => {
    selectPreset('bridge');
    frames(4);
    const beforeSounds = getTelemetry().physics.carveSounds;
    const hit = sculptAtCenter('carveTunnel');
    check(hit !== null, 'sculpt ray hit karst bridge');
    const t1 = getTelemetry();
    check(t1.physics.carveSounds > beforeSounds,
        'bindVoxelWorld emitted carve sound: ' + beforeSounds + ' -> ' + t1.physics.carveSounds);
    check(t1.physics.updatedRegions >= 1,
        'incremental syncVoxelWorld updated mutated region: ' + t1.physics.updatedRegions);
    resetEdits();
});

test('dropped boulder collides with synced VoxelDAG terrain instead of falling through', () => {
    const startPos = [0, 48, 0];
    const b = dropBoulder(startPos, [0, -2, 0]);
    check(b && b.body >= 0, 'spawned dynamic stone boulder');
    for (let i = 0; i < 180; i++) stepPhysics(1 / 60);
    const pose = window.__voxelWorld.physWorld.pose(b.body);
    check(pose && Number.isFinite(pose[1]), 'boulder pose finite');
    // Free fall from y=48 for 3s with v0=-2 would reach y = -2.15 m at vy = -31.4 m/s.
    const vel = window.__voxelWorld.physWorld.velocity(b.body);
    const vy = vel?.linear ? vel.linear[1] : 0;
    check(pose[1] > 2.0, 'boulder landed on karst SVDAG collider (y=' + pose[1].toFixed(2) + ' vs free-fall -2.15)');
    check(Math.abs(vy) < 12.0, 'boulder arrested by terrain collision (vy=' + vy.toFixed(2) + ' vs free-fall -31.4)');
});

done('voxel-world physics + acoustics');
