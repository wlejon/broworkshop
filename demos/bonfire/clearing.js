// clearing.js — nocturnal woodland clearing surrounding the bonfire:
//   • Real procedural silver birches and weathered dead spruce snags from
//     /lib/nature/birches.js framing the clearing perimeter, catching warm
//     dancing firelight on their white bark and delicate foliage against the
//     starry sky.
//   • Two rustic bark-textured sitting logs and a chopping stump beside the
//     woodpile using wood.bk + Box3D static colliders.
import { mulberry } from "/app/pile.js";
import { growBirches } from "/lib/nature/birches.js";
import { loadScan } from "/lib/nature/scans.js";
import { Piece } from "/lib/fire/wood.js";
import { createLog } from "/lib/fire/logs.js";

function horizQuat(yaw) {
    const cy = Math.cos(yaw * 0.5), sy = Math.sin(yaw * 0.5);
    const s = Math.SQRT1_2;
    return [sy * s, sy * s, cy * s, cy * s];
}

/**
 * Populate the woodland clearing around the fire pit with birches, snags,
 * sitting logs, and a chopping stump.
 */
export async function buildClearing(scene, world, { reach = 1, open = 1 } = {}) {
    const rand = mulberry(907);
    const birches = [];
    const snags = [];

    // Inner clearing treeline ring (r = 6.8..10.8 m) + deeper woodland backdrop
    // (r = 11.5..19 m), both `open` times as far out: a field's edge round a
    // farm's big bonfire, not a clearing's.
    const innerCount = 14;
    for (let i = 0; i < innerCount; i++) {
        const a = (i + 0.5 * (rand() - 0.5)) / innerCount * Math.PI * 2;
        // Leave a slightly wider sightline behind the default camera
        const camSide = Math.cos(a - 2.15);
        const r = (6.8 + 3.4 * rand() + (camSide > 0.35 ? 2.8 : 0)) * open;
        const h = 6.8 + 4.4 * rand();
        if (i % 5 === 3) snags.push([Math.cos(a) * r, 0, Math.sin(a) * r, h * 0.85]);
        else birches.push([Math.cos(a) * r, 0, Math.sin(a) * r, h]);
    }
    const outerCount = 16;
    for (let i = 0; i < outerCount; i++) {
        const a = (i + 0.65 * (rand() - 0.5)) / outerCount * Math.PI * 2 + 0.2;
        const r = (11.4 + 7.2 * rand()) * open;
        const h = 8.0 + 5.0 * rand();
        if (i % 6 === 2) snags.push([Math.cos(a) * r, 0, Math.sin(a) * r, h * 0.8]);
        else birches.push([Math.cos(a) * r, 0, Math.sin(a) * r, h]);
    }

    const bark = loadScan('bark');
    const treeNodes = await growBirches(scene, { birches, snags, bark, rnd: rand });
    for (const n of treeNodes) n.castsShadow = false;

    // Two weathered rustic sitting logs framing the clearing opposite the spare woodpile
    const props = [...treeNodes];
    const benches = [
        { x: -2.45, z: -1.35, yaw: 0.62, radius: 0.165, len: 1.85, seed: 31.4 },
        { x: -1.65, z: 2.85, yaw: -0.45, radius: 0.155, len: 1.65, seed: 67.2 },
    ];
    // (`reach` sets them back from a bigger fire.)
    for (const b of benches) { b.x *= reach; b.z *= reach; }
    for (const b of benches) {
        const q = horizQuat(b.yaw);
        const piece = new Piece({ length: b.len, radius: b.radius });
        const log = await createLog(scene, piece, b.seed);
        log.place([b.x, b.radius * 0.86, b.z, q[0], q[1], q[2], q[3]]);
        log.update(0, null);
        world.addCylinder({
            position: [b.x, b.radius * 0.86, b.z], rotation: q,
            radius: b.radius, halfHeight: b.len * 0.5, mass: 0, friction: 0.9,
        });
        props.push(log.node);
    }

    // Weathered chopping stump beside the woodpile (round trunk with bark sides & ringed cut top!)
    const stumpPiece = new Piece({ length: 0.48, radius: 0.21 });
    const stumpLog = await createLog(scene, stumpPiece, 11.0);
    const stumpAt = [2.65 * reach, 0.23, -0.35 * reach];
    stumpLog.place([...stumpAt, 0, 0, 0, 1]);
    stumpLog.update(0, null);
    world.addCylinder({ position: stumpAt, radius: 0.21, halfHeight: 0.24, mass: 0, friction: 0.9 });
    props.push(stumpLog.node);

    return props;
}
