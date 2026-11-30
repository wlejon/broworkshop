// raymarched.js — the second bro.voxeldag world: archetypes drawn by the
// raymarcher itself, placed by reference over the plateaus and mountains
// around the karst canyon (where the meshed hero volume ends).
//
//   meadow    8 m cells of 0.25 m voxels: animated windmills, swaying trees,
//             pulsing crystal beacons, boulders and ruins on the plateau ring
//   horizon   32 m cells of 1 m voxels, from 330 m out: dithered forest
//             clusters and spires on the outer mountains (minDist ring)
//   monument  a 32 m Sierpinski pyramid: 3,125 references to one 16³ unit
//
// Every archetype is interned once and placed by reference; animated ones are
// frame sets the GPU steps (setAnimFps), so a meadow of spinning windmills
// costs no CPU per frame. Archetypes are slotted vertically (4 or 8 sub-cell
// heights) so a fixed cell grid still sits on the sloping ground.

import { buildArchetypes } from "/app/archetypes.js";
import { outerHeightAt } from "/app/geology.js";

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
function hash2u(ix, iz) {
    let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** The hero volume is the meshed canyon (mesher.js); nothing raymarched goes inside it. */
const HERO = 100;
const inHero = (x, z) => Math.abs(x) < HERO && Math.abs(z) < HERO;

export const MEADOW_CENTER = [132, 34];       // the windmill meadow on the east plateau
export const MONUMENT_SITE = [-150, -40];     // the fractal on the west highland

export function createRaymarchedLayer(sceneGraph, settings) {
    const vd = bro.voxeldag.createWorld(sceneGraph);
    vd.setLodScale(settings.lodScale);
    vd.setMaxRaySteps(settings.maxRaySteps);
    vd.setAnimFps(settings.animFps);
    vd.setAutoAnimate(true);
    const arch = buildArchetypes(vd);

    const meadowOrigin = [-512, -448, -512];
    const meadowId = vd.addRegion({
        center: [0, 64, 0], voxelSize: 0.25, maxDepth: 10,
        minDist: 0, fadeStart: 380, maxDist: 480, enabled: true, castShadow: true,
    });
    const horizonOrigin = [-2048, -1920, -2048];
    const horizonId = vd.addRegion({
        center: [0, 128, 0], voxelSize: 1.0, maxDepth: 10,
        minDist: 330, fadeStart: 1200, maxDist: 1750, enabled: true, castShadow: false,
    });
    const [mx, mz] = MONUMENT_SITE;
    const monumentGround = outerHeightAt(mx, mz) - 0.5;
    const monumentId = vd.addRegion({
        center: [mx, monumentGround + 64, mz], voxelSize: 0.0625, maxDepth: 9,
        minDist: 0, fadeStart: 650, maxDist: 850, enabled: true, castShadow: true,
    });

    const counts = { instances: 0, virtualVoxels: 0, windmills: 0 };

    // Pack (ix, iy, iz, ref, isLeaf) quintuples for placeBatchTyped.
    function batcher(max, cells) {
        const array = new Uint32Array(max * 5);
        let used = 0;
        return {
            push(ix, iy, iz, r) {
                if (!r || iy < 0 || iy >= cells || used >= max) return;
                const o = used * 5;
                array[o] = ix; array[o + 1] = iy; array[o + 2] = iz;
                array[o + 3] = r.ref; array[o + 4] = r.isLeaf ? 1 : 0;
                used++;
            },
            array, get used() { return used; },
        };
    }

    // Place a slotted archetype at (wx, wz) on the ground: the cell it falls
    // in, plus the slot that lifts it to the ground's height within that cell.
    function placeSlotted(b, origin, cellSize, cells, slots, wx, wz, slice, sink = 0.35) {
        const wy = outerHeightAt(wx, wz) - sink;
        const ix = Math.floor((wx - origin[0]) / cellSize);
        const iz = Math.floor((wz - origin[2]) / cellSize);
        const fy = (wy - origin[1]) / cellSize;
        const iy = Math.floor(fy);
        if (ix < 1 || ix >= cells - 1 || iz < 1 || iz >= cells - 1 || iy < 1 || iy >= cells - 2) return false;
        const s = slice[Math.min(slots - 1, Math.floor(clamp(fy - iy, 0, 0.9999) * slots))];
        if (!s) return false;
        b.push(ix, iy, iz, s.main);
        b.push(ix, iy + 1, iz, s.upper);
        b.push(ix, iy - 1, iz, s.below);
        counts.instances++;
        counts.virtualVoxels += 32768;
        return true;
    }
    const slope = (x, z, d) => Math.max(
        Math.abs(outerHeightAt(x + d, z) - outerHeightAt(x, z)),
        Math.abs(outerHeightAt(x, z + d) - outerHeightAt(x, z))) / d;

    // ── meadow ring ───────────────────────────────────────────────────────
    {
        const cellSize = 8, cells = 128, b = batcher(32000, cells);
        const occupied = new Set();
        const cellOf = (w, o) => Math.floor((w - o) / cellSize);
        // windmills: a loose ring of 14 on the meadow, skipping steep ground
        const [cx, cz] = MEADOW_CENTER;
        for (let i = 0, placed = 0; i < 40 && placed < 14; i++) {
            const a = i * 2.39996, r = 10 + 7.5 * Math.sqrt(i);
            const wx = cx + Math.cos(a) * r, wz = cz + Math.sin(a) * r;
            if (inHero(wx, wz) || slope(wx, wz, 3) > 0.35) continue;
            if (placeSlotted(b, meadowOrigin, cellSize, cells, 4, wx, wz, arch.windmill[placed % 8], 0.2)) {
                placed++; counts.windmills++;
                const ix = cellOf(wx, meadowOrigin[0]), iz = cellOf(wz, meadowOrigin[2]);
                for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) occupied.add(((iz + dz) << 8) | (ix + dx));
            }
        }
        for (let iz = 10; iz < 118; iz++) {
            const wz = meadowOrigin[2] + (iz + 0.5) * cellSize;
            for (let ix = 10; ix < 118; ix++) {
                if (occupied.has((iz << 8) | ix)) continue;
                const wx = meadowOrigin[0] + (ix + 0.5) * cellSize;
                const r = Math.hypot(wx, wz);
                if (r > 430 || inHero(wx, wz) || inHero(wx * 0.92, wz * 0.92)) continue;
                if (Math.hypot(wx - mx, wz - mz) < 26) continue;          // the monument's plinth
                if (slope(wx, wz, 2.5) > 0.6) continue;
                const rnd = hash2u(ix + 17, iz + 43);
                if (rnd > (r < 180 ? 0.5 : 0.66)) continue;
                const roll = hash2u(ix * 3 + 7, iz * 5 + 11), ph = (ix + iz * 3) & 3;
                const h = outerHeightAt(wx, wz);
                const patch = 0.5 + 0.5 * Math.sin(wx * 0.025 + Math.cos(wz * 0.022));
                let slice;
                if (roll < 0.03) slice = arch.beacon[ph];
                else if (roll < 0.05) slice = arch.ruin;
                else if (roll < 0.14) slice = arch.boulders[(ix + iz) & 1];
                else if (h > 70 || patch < 0.34) slice = arch.conifer[(ix ^ iz) & 1][ph];
                else if (roll < 0.28) slice = arch.autumn[ph];
                else slice = arch.broadleaf[(ix + iz) & 1][ph];
                placeSlotted(b, meadowOrigin, cellSize, cells, 4, wx, wz, slice);
            }
        }
        vd.placeBatchTyped(meadowId, b.array, 7, b.used);
    }

    // ── horizon ───────────────────────────────────────────────────────────
    {
        const cellSize = 32, cells = 128, b = batcher(18000, cells);
        for (let iz = 28; iz < 100; iz++) {
            const wz = horizonOrigin[2] + (iz + 0.5) * cellSize;
            for (let ix = 28; ix < 100; ix++) {
                const wx = horizonOrigin[0] + (ix + 0.5) * cellSize;
                const r = Math.hypot(wx, wz);
                if (r < 320 || r > 1060) continue;
                const rnd = hash2u(ix + 101, iz + 203);
                if (rnd > 0.72) continue;
                const wy = outerHeightAt(wx, wz), s = slope(wx, wz, 6);
                const kind = (s > 0.55 || wy > 110) && rnd < 0.24 ? arch.farSpire
                    : (wy > 80 || ((ix + iz) & 1) ? arch.farPine : arch.farLush);
                placeSlotted(b, horizonOrigin, cellSize, cells, 8, wx, wz, kind, 1.5);
            }
        }
        vd.placeBatchTyped(horizonId, b.array, 7, b.used);
    }

    // ── the Sierpinski monument: 5^5 references to one unit ───────────────
    {
        const count = 3125, b = batcher(count, 128), unit = arch.sierpinskiUnit;
        const emit = (ox, oy, oz, size) => {
            if (size === 1) { b.push(ox, oy, oz, unit); return; }
            const h = size >> 1;
            emit(ox, oy, oz, h); emit(ox + h, oy, oz, h); emit(ox, oy, oz + h, h); emit(ox + h, oy, oz + h, h);
            emit(ox + (h >> 1), oy + h, oz + (h >> 1), h);
        };
        emit(48, 0, 48, 32);
        vd.placeBatchTyped(monumentId, b.array, 7, b.used);
        counts.instances += b.used;
        counts.virtualVoxels += 512 * 512 * 512;
    }

    return {
        vd, counts,
        setVisible(on) { vd.node.visible = on; },
        apply() {
            vd.setLodScale(settings.lodScale);
            vd.setMaxRaySteps(settings.maxRaySteps);
            vd.setAnimFps(settings.animFps);
            vd.setAutoAnimate(settings.animate);
        },
        monumentPose: [mx, monumentGround, mz],
    };
}
