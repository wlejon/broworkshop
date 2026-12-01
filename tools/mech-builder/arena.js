// tools/mech-builder/arena.js — Urban Combat Proving Ground:
//   - City avenues, concrete highway overpass ramp & 6 Deformable + Collapsible Multi-Story Buildings
//     shaded with shaders/city_surface.bk (glass windows, floor slabs & scorched crater deformation!)
//   - Proper vp.onView() camera integration (Chase, Artillery Overview, Close Shoulder, Cockpit)
//   - Control-mapped piloting via controls.js (decoupled hull steering vs turret mouse/arrow aim,
//     Quick-Dash, Seismic Ground-Slam shockwaves, Siege Lock +35% ROF, live G1/G2/G3 convergence pippers!)
//   - Spawnable AI sparring mechs

import { skyEnvironment } from "/lib/kit/sky.js";
import { structureView } from "/lib/kit/dynamics3d.js";
import { compileMech, qRot } from "/lib/mech/compile.js";
import { getStarterBlueprint } from "/lib/mech/blueprints.js";
import { spawnMech, LAYER_ENV, LAYER_MECH_AI, LAYER_PROJ_PLAYER } from "/lib/mech/sim.js";
import { createArenaFX } from "./effects.js";

const fs = require('fs');
const CITY_BK = fs.readFileSync(bro.resolvePath('/app/shaders/city_surface.bk'), 'utf8');
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function buildDeformableFacade(w, h, d, sx = 8, sy = 10, baseTint = [0.68, 0.66, 0.62]) {
    const pos = [], col = [], idx = [];
    const addQuadWall = (origin, uVec, vVec, nu, nv) => {
        const base = pos.length / 3;
        for (let j = 0; j <= nv; j++) {
            const fv = j / nv;
            for (let i = 0; i <= nu; i++) {
                const fu = i / nu;
                pos.push(
                    origin[0] + uVec[0] * fu + vVec[0] * fv,
                    origin[1] + uVec[1] * fu + vVec[1] * fv,
                    origin[2] + uVec[2] * fu + vVec[2] * fv,
                );
                col.push(baseTint[0], baseTint[1], baseTint[2], 1);
            }
        }
        const stride = nu + 1;
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
            const a = base + j * stride + i, b = a + 1, c = a + stride, dd = c + 1;
            idx.push(a, b, dd, a, dd, c);
        }
    };
    const hw = w * 0.5, hd = d * 0.5;
    addQuadWall([-hw, 0, hd], [w, 0, 0], [0, h, 0], sx, sy);
    addQuadWall([hw, 0, -hd], [-w, 0, 0], [0, h, 0], sx, sy);
    addQuadWall([hw, 0, hd], [0, 0, -d], [0, h, 0], sx, sy);
    addQuadWall([-hw, 0, -hd], [0, 0, d], [0, h, 0], sx, sy);
    addQuadWall([-hw, h, hd], [w, 0, 0], [0, 0, -d], Math.max(3, sx >> 1), Math.max(3, sx >> 1));

    const positions = new Float32Array(pos);
    const colors = new Float32Array(col);
    const indices = new Uint32Array(idx);
    const mesh = new Mesh({ positions, colors, indices });
    mesh.computeNormals();
    return { positions, basePositions: new Float32Array(pos), colors, indices, mesh };
}

function makeCityBuildingSpec(cx, cz, w, h, d, floors) {
    const hw = w * 0.5, hd = d * 0.5, fh = h / floors;
    const slabH = 0.44;
    const colH = Math.max(1.2, fh - slabH);
    const maxSpan = Math.max(w, d) + 4;
    const members = [], ties = [], kinds = [];
    const addM = (center, half, kind, extra = {}) => {
        const id = members.length;
        members.push({ center: [cx + center[0], center[1], cz + center[2]], half, span: maxSpan, ...extra });
        kinds.push(kind);
        return id;
    };
    const foot = addM([0, -0.5, 0], [hw + 0.6, 0.5, hd + 0.6], 'footing', { anchored: true });
    let prevSlab = foot;
    for (let f = 0; f < floors; f++) {
        const y0 = f * fh;
        const ym = y0 + colH * 0.5;
        const ySlab = y0 + colH + slabH * 0.5;
        const cols = [
            addM([-hw + 0.7, ym, -hd + 0.7], [0.65, colH * 0.5, 0.65], 'column', { sigma: 3.4e6, crush: 4.5e7 }),
            addM([hw - 0.7, ym, -hd + 0.7], [0.65, colH * 0.5, 0.65], 'column', { sigma: 3.4e6, crush: 4.5e7 }),
            addM([-hw + 0.7, ym, hd - 0.7], [0.65, colH * 0.5, 0.65], 'column', { sigma: 3.4e6, crush: 4.5e7 }),
            addM([hw - 0.7, ym, hd - 0.7], [0.65, colH * 0.5, 0.65], 'column', { sigma: 3.4e6, crush: 4.5e7 }),
            addM([0, ym, 0], [1.4, colH * 0.5, 1.4], 'core', { sigma: 4.2e6, crush: 5.5e7 }),
        ];
        const walls = [
            addM([0, ym, hd - 0.35], [hw - 1.4, colH * 0.5, 0.32], 'wall', { sigma: 1.8e6, crush: 3.0e7 }),
            addM([0, ym, -hd + 0.35], [hw - 1.4, colH * 0.5, 0.32], 'wall', { sigma: 1.8e6, crush: 3.0e7 }),
            addM([hw - 0.35, ym, 0], [0.32, colH * 0.5, hd - 1.4], 'wall', { sigma: 1.8e6, crush: 3.0e7 }),
            addM([-hw + 0.35, ym, 0], [0.32, colH * 0.5, hd - 1.4], 'wall', { sigma: 1.8e6, crush: 3.0e7 }),
        ];
        const slab = addM([0, ySlab, 0], [hw, slabH * 0.5, hd], 'slab', { sigma: 3.0e6, crush: 4.0e7 });
        for (const c of cols) ties.push([prevSlab, c], [c, slab]);
        for (const wl of walls) ties.push([prevSlab, wl], [wl, slab]);
        prevSlab = slab;
    }
    return { members, ties, kinds };
}

const BUILDING_LAYOUT = [
    { cx: -21, cz: -46, w: 14, h: 32, d: 14, floors: 6, tint: [0.58, 0.63, 0.70] },
    { cx:  21, cz: -46, w: 15, h: 26, d: 14, floors: 5, tint: [0.74, 0.60, 0.52] },
    { cx:   0, cz: -86, w: 16, h: 30, d: 14, floors: 6, tint: [0.70, 0.66, 0.60] },
    { cx: -26, cz: -88, w: 16, h: 42, d: 16, floors: 8, tint: [0.55, 0.60, 0.68] },
    { cx:  26, cz: -88, w: 15, h: 34, d: 15, floors: 7, tint: [0.68, 0.64, 0.58] },
    { cx:   0, cz: -126, w: 22, h: 52, d: 16, floors: 9, tint: [0.60, 0.64, 0.70] },
];

export function createArena(vp, audio, controls, callbacks) {
    const scene = vp.scene;
    let active = false;
    let world = null;
    let arenaRoot = null;
    let sun = null;
    let fx = null;
    let player = null;
    let rivals = [];
    let buildings = [];
    let projectiles = [];
    let pendingShots = [];

    const keys = new Set();
    const mouseBtns = new Set();
    let aimYaw = 0, aimPitch = -0.05;
    let camMode = 'chase'; // 'chase' | 'artillery' | 'close' | 'cockpit'
    let flightMode = 'hover';
    let siegeMode = false;
    let dashQueued = false;
    let cameraShake = 0;
    let camPos = [0, 8, 22];
    let camPosShaken = [0, 8, 22];
    let camTarget = [0, 3, -20];
    let camFov = 56;
    let aimWorld = [0, 4, -80];
    let simStats = { deformedVerts: 0, fracturedCells: 0, hitsLanded: 0, shotsFired: 0, groundSlams: 0 };

    function applyArenaLighting() {
        skyEnvironment(scene, { hdri: 'kloofendal_43d_clear_puresky', intensity: 0.62, rotation: 1.0 });
        scene.setEnvironment({ background: true });
        scene.setAmbient([0.11, 0.13, 0.17]);
        scene.setToneMap({ mode: 'aces' });
        scene.setExposure({ mode: 'fixed', ev: -0.56 });
        scene.setFog({ enabled: true, color: [0.28, 0.34, 0.42], density: 0.0018, start: 130, heightFalloff: 0.014 });
        scene.setBloom({ threshold: 1.35, intensity: 0.32, radius: 0.52, iterations: 4 });
        if (!sun) {
            sun = scene.createLight({
                type: 'directional', direction: [-0.42, -0.74, -0.52],
                color: [1.0, 0.94, 0.84], intensity: 2.8, castsShadow: true,
            });
        }
        sun.visible = true;
    }

    function buildUrbanEnvironment() {
        world.addBox({ position: [0, -1, 0], half: [420, 1, 420], mass: 0, friction: 0.95, layers: LAYER_ENV });
        arenaRoot.add(scene.createMesh({
            mesh: Mesh.plane(380, 380, 4, 4),
            color: '#20242a', roughness: 0.93, metallic: 0.04, castsShadow: false, receivesShadow: true,
        }));

        // Main avenue asphalt & center road dashes + range lines
        arenaRoot.add(scene.createMesh({
            mesh: Mesh.box(13, 0.02, 180), color: '#16191e', roughness: 0.94,
            position: [0, 0.015, -75], castsShadow: false, receivesShadow: true,
        }));
        for (let z = 12; z >= -155; z -= 8) {
            arenaRoot.add(scene.createMesh({
                mesh: Mesh.box(0.22, 0.025, 2.2), color: '#c4962c', roughness: 0.8,
                position: [0, 0.02, z], castsShadow: false,
            }));
        }
        for (const rz of [-40, -80, -120]) {
            arenaRoot.add(scene.createMesh({
                mesh: Mesh.box(32, 0.03, 0.42), color: '#d49a2a', emissive: 0.3,
                position: [0, 0.025, rz], castsShadow: false,
            }));
        }

        // Cross-streets & concrete sidewalk curbs for readable urban scale
        for (const cz of [-34, -78]) {
            arenaRoot.add(scene.createMesh({
                mesh: Mesh.box(120, 0.018, 11), color: '#171a20', roughness: 0.94,
                position: [0, 0.014, cz], castsShadow: false, receivesShadow: true,
            }));
        }

        // Elevated concrete highway overpass ramp on the left flank (for 8x8 suspension & hill-climb testing)
        const rampSteps = [
            { pos: [-17, 0.65, -16], rot: [0.18, 0, 0], half: [4.4, 0.4, 7.6] },
            { pos: [-17, 1.98, -29], rot: [0, 0, 0], half: [4.4, 0.4, 6.2] },
            { pos: [-17, 0.65, -42], rot: [-0.18, 0, 0], half: [4.4, 0.4, 7.6] },
        ];
        for (const rs of rampSteps) {
            const q = [Math.sin(rs.rot[0] * 0.5), 0, 0, Math.cos(rs.rot[0] * 0.5)];
            world.addBox({ position: rs.pos, rotation: q, half: rs.half, mass: 0, friction: 1.0, layers: LAYER_ENV });
            const rm = scene.createMesh({
                mesh: Mesh.box(rs.half[0], rs.half[1], rs.half[2]),
                color: '#464b54', roughness: 0.88, position: rs.pos,
                castsShadow: true, receivesShadow: true,
            });
            rm.quaternion = q;
            arenaRoot.add(rm);
        }

        // 6 Deformable + Collapsible Multi-Story Buildings
        buildings = [];
        for (const cfg of BUILDING_LAYOUT) {
            // Sidewalk concrete plinth apron around building base
            arenaRoot.add(scene.createMesh({
                mesh: Mesh.box(cfg.w * 0.5 + 2.4, 0.14, cfg.d * 0.5 + 2.4),
                color: '#343a44', roughness: 0.9, position: [cfg.cx, 0.07, cfg.cz],
                castsShadow: false, receivesShadow: true,
            }));
            const spec = makeCityBuildingSpec(cfg.cx, cfg.cz, cfg.w, cfg.h, cfg.d, cfg.floors);
            const structure = world.addStructure({
                members: spec.members, ties: spec.ties, chunk: 2.4, safety: 3.0, layers: LAYER_ENV, maxPieces: 36,
            });
            const sView = structureView(scene, structure, {
                color(member, cell) {
                    const k = 0.88 + 0.16 * (((cell * 2654435761) >>> 0) / 4294967296);
                    return [cfg.tint[0] * 0.48 * k, cfg.tint[1] * 0.46 * k, cfg.tint[2] * 0.44 * k];
                },
            });

            const fac = buildDeformableFacade(cfg.w + 0.22, cfg.h + 0.12, cfg.d + 0.22, 8, Math.max(8, cfg.floors * 2), cfg.tint);
            const facNode = scene.createMesh({
                mesh: fac.mesh, color: [1, 1, 1], vertexColorTint: true,
                position: [cfg.cx, 0, cfg.cz], castsShadow: true, receivesShadow: true,
                name: `bldg_facade_${buildings.length}`,
            });
            facNode.setShader({ module: CITY_BK, file: 'shaders/city_surface.bk' });
            arenaRoot.add(facNode);
            buildings.push({ cfg, structure, sView, fac, facNode, damageEnergy: 0, fractured: false, deformedCount: 0 });
        }
    }

    function impactBuilding(bldg, worldPt, impulseDir, radius, impulseMag, spawnBreacher = false) {
        const { cfg, fac, facNode } = bldg;
        const lx = worldPt[0] - cfg.cx, ly = worldPt[1], lz = worldPt[2] - cfg.cz;
        const pos = fac.positions, base = fac.basePositions, col = fac.colors;
        const r2 = radius * radius;
        const maxDent = Math.min(3.5, 0.35 + impulseMag * 0.000018);
        let moved = 0;

        for (let k = 0; k < pos.length; k += 3) {
            const dx = pos[k] - lx, dy = pos[k + 1] - ly, dz = pos[k + 2] - lz;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= r2) continue;
            const falloff = Math.pow(1 - Math.sqrt(d2) / radius, 1.55);
            const dent = maxDent * falloff;
            pos[k] += impulseDir[0] * dent;
            pos[k + 1] += impulseDir[1] * dent * 0.5 - dent * 0.18;
            pos[k + 2] += impulseDir[2] * dent;
            const ox = pos[k] - base[k], oy = pos[k + 1] - base[k + 1], oz = pos[k + 2] - base[k + 2];
            const disp = Math.hypot(ox, oy, oz);
            if (disp > 4.2) {
                const sc = 4.2 / disp;
                pos[k] = base[k] + ox * sc; pos[k + 1] = base[k + 1] + oy * sc; pos[k + 2] = base[k + 2] + oz * sc;
            }
            const ci = (k / 3) * 4;
            const dark = 1 - 0.62 * falloff;
            col[ci] *= dark; col[ci + 1] *= dark; col[ci + 2] *= dark;
            moved++;
        }

        if (moved > 0) {
            facNode.updateMesh({ positions: pos, colors: col, indices: fac.indices }, { recomputeNormals: true });
            bldg.deformedCount += moved;
            simStats.deformedVerts += moved;
        }
        bldg.damageEnergy += impulseMag;
        const c = bldg.structure.counts;
        if (c && c.standing < c.cells * 0.80 && !bldg.fractured) {
            bldg.fractured = true;
            facNode.visible = false;
        }
        if (spawnBreacher && impulseMag > 85000) {
            const bx = worldPt[0] - impulseDir[0] * 2.2;
            const by = Math.max(1.5, worldPt[1] - impulseDir[1] * 2.2);
            const bz = worldPt[2] - impulseDir[2] * 2.2;
            const mass = clamp(impulseMag / 55, 900, 15000);
            const body = world.addSphere({
                position: [bx, by, bz], radius: 0.78, mass, bullet: true,
                velocity: [impulseDir[0] * 72, impulseDir[1] * 72, impulseDir[2] * 72],
                layers: LAYER_PROJ_PLAYER, mask: LAYER_ENV,
            });
            projectiles.push({ body, node: null, kind: 'breacher', life: 0.28, blastRadius: 0, impactScale: 0, owner: null, hit: false });
        }
    }

    function findBuildingAt(pt, pad = 3.2) {
        for (const b of buildings) {
            const c = b.cfg;
            if (Math.abs(pt[0] - c.cx) <= c.w * 0.5 + pad && pt[1] <= c.h + pad && Math.abs(pt[2] - c.cz) <= c.d * 0.5 + pad) return b;
        }
        return null;
    }

    function damageRivalByBody(bodyId, dmg, pt, dir) {
        const all = [player, ...rivals].filter(Boolean);
        for (const m of all) {
            if (m.chassis === bodyId || m.wheels.some((w) => w.body === bodyId)) {
                m.state.hp = Math.max(0, m.state.hp - dmg);
                world.applyImpulse(m.chassis, [dir[0] * dmg * 40, dir[1] * dmg * 40 + dmg * 15, dir[2] * dmg * 40], pt);
            }
        }
    }

    function launchShot(shot) {
        simStats.shotsFired++;
        fx.emitMuzzle(shot.pos, shot.dir, shot.kind);
        audio.weapon(shot.kind);
        if (shot.mech === player) {
            cameraShake = Math.min(1.0, cameraShake + (shot.kind === 'howitzer_artillery' ? 0.55 : shot.kind === 'heavy_cannon' ? 0.34 : 0.08));
        }
        if (shot.kind === 'pulse_laser') {
            const hit = world.raycast(shot.pos, shot.dir, 320, shot.projMask);
            const end = hit ? hit.point : [shot.pos[0] + shot.dir[0] * 260, shot.pos[1] + shot.dir[1] * 260, shot.pos[2] + shot.dir[2] * 260];
            fx.spawnBeam(shot.pos, end, '#4ef2ff', 0.16, 0.14);
            if (hit) {
                simStats.hitsLanded++;
                fx.emitImpact(hit.point, hit.normal, 1.1, true);
                audio.impact(0.5);
                const bldg = findBuildingAt(hit.point, 2.5);
                if (bldg) impactBuilding(bldg, hit.point, shot.dir, 3.2, shot.impactScale * 4200, false);
                damageRivalByBody(hit.body, shot.impactScale * 18, hit.point, shot.dir);
            }
            return;
        }
        const col = shot.kind === 'railgun' ? '#4ef2ff' : shot.kind === 'howitzer_artillery' ? '#ff9d2e' : '#ffd254';
        const node = scene.createMesh({
            mesh: Mesh.sphere(Math.max(0.14, shot.radius * 1.1), 8, 6),
            color: col, emissive: 4.0, emissiveColor: col, unlit: true, castsShadow: false, position: shot.pos,
        });
        arenaRoot.add(node);
        const body = world.addSphere({
            position: shot.pos, radius: Math.max(0.14, shot.radius),
            mass: Math.max(8, shot.mass * (shot.kind === 'howitzer_artillery' ? 18 : shot.kind === 'railgun' ? 28 : 4)),
            velocity: shot.velocity, gravityScale: shot.gravityScale, bullet: true,
            layers: shot.projLayer, mask: shot.projMask,
        });
        projectiles.push({
            body, node, kind: shot.kind, life: shot.kind === 'howitzer_artillery' ? 10 : 5,
            blastRadius: shot.blastRadius, impactScale: shot.impactScale,
            owner: shot.mech, prevPos: shot.pos.slice(), hit: false,
        });
    }

    function stepProjectiles(dt) {
        for (let i = pendingShots.length - 1; i >= 0; i--) {
            pendingShots[i].delay -= dt;
            if (pendingShots[i].delay <= 0) launchShot(pendingShots.splice(i, 1)[0]);
        }

        const hits = world.hits();
        for (let i = 0; i < hits.length; i += 9) {
            const bA = hits[i], bB = hits[i + 1];
            const pt = [hits[i + 2], hits[i + 3], hits[i + 4]];
            const nrm = [hits[i + 5], hits[i + 6], hits[i + 7]];
            const speed = hits[i + 8];

            const pr = projectiles.find((p) => !p.hit && (p.body === bA || p.body === bB));
            if (pr && pr.kind !== 'breacher') {
                pr.hit = true;
                simStats.hitsLanded++;
                const vel = world.velocity(pr.body);
                const vl = Math.hypot(vel[0], vel[1], vel[2]) || 1;
                const dir = [vel[0] / vl, vel[1] / vl, vel[2] / vl];
                fx.emitImpact(pt, nrm, Math.max(0.6, pr.blastRadius * 0.28), true);
                audio.impact(Math.min(1.5, pr.blastRadius * 0.18));
                if (pr.owner === player && pr.blastRadius > 3) cameraShake = Math.min(1.0, cameraShake + 0.25);
                const bldg = findBuildingAt(pt, pr.blastRadius * 0.8);
                if (bldg) impactBuilding(bldg, pt, dir, Math.max(3.6, pr.blastRadius), pr.impactScale * 7800, pr.kind === 'howitzer_artillery' || pr.kind === 'missile_pod');
                damageRivalByBody(pr.body === bA ? bB : bA, pr.impactScale * 22, pt, dir);
                continue;
            }

            if (player && (bA === player.chassis || bB === player.chassis) && speed > 4.5) {
                const bldg = findBuildingAt(pt, 4.2);
                if (bldg) {
                    const pv = world.velocity(player.chassis);
                    const pvl = Math.hypot(pv[0], pv[1], pv[2]) || 1;
                    const pDir = [pv[0] / pvl, pv[1] / pvl, pv[2] / pvl];
                    const impulse = player.compiled.telemetry.totalMassKg * speed;
                    impactBuilding(bldg, pt, pDir, Math.max(4.8, player.compiled.size[0] * 1.15), impulse, impulse > 120000);
                    fx.emitImpact(pt, nrm, Math.min(2.2, impulse / 200000), true);
                    audio.impact(Math.min(1.4, impulse / 250000));
                    cameraShake = Math.min(1.0, cameraShake + 0.45);
                }
            }
        }

        for (let i = projectiles.length - 1; i >= 0; i--) {
            const p = projectiles[i];
            p.life -= dt;
            if (p.hit || p.life <= 0 || !world.hasBody(p.body)) {
                if (p.node) p.node.destroy();
                if (world.hasBody(p.body)) world.removeBody(p.body);
                projectiles.splice(i, 1);
                continue;
            }
            const pose = world.pose(p.body);
            const cur = [pose[0], pose[1], pose[2]];
            if (p.node) p.node.position = cur;
            if (p.kind === 'missile_pod') {
                const v = world.velocity(p.body);
                const vl = Math.hypot(v[0], v[1], v[2]) || 1;
                fx.emitMissileTrail(cur, [v[0] / vl, v[1] / vl, v[2] / vl]);
            } else if (p.kind === 'railgun' && p.prevPos) {
                fx.spawnBeam(p.prevPos, cur, '#4eeeff', 0.08, 0.08);
            }
            p.prevPos = cur;
        }
    }

    function stepRivals(dt) {
        if (!player) return;
        const pPose = player.pose();
        for (const r of rivals) {
            if (r.state.hp <= 0) continue;
            const rp = r.pose();
            const dx = pPose.pos[0] - rp.pos[0], dz = pPose.pos[2] - rp.pos[2];
            const dist = Math.hypot(dx, dz) || 1;
            const desiredYaw = Math.atan2(-dx, -dz);
            const isFlyer = r.compiled.telemetry.twrHover > 1.1;
            const orbitSign = (r.id.charCodeAt(r.id.length - 1) % 2) ? 1 : -1;
            const moveF = dist > 55 ? 0.85 : dist < 24 ? -0.4 : 0.25;
            const moveR = orbitSign * 0.55;
            const up = isFlyer ? (rp.pos[1] < 16 ? 0.75 : rp.pos[1] > 28 ? -0.35 : 0) : 0;
            r.step({ moveF, moveR, steer: moveR, up, boost: false, flightMode: 'hover', aimYaw: desiredYaw, aimPitch: 0 }, pPose.pos, dt);
            if (dist < 130 && Math.random() < dt * 1.1) {
                for (const s of r.fireGroup(1, [pPose.pos[0], pPose.pos[1] + 2.0, pPose.pos[2]])) pendingShots.push(s);
            }
            if (r.state.thrustFrac > 0.1) {
                for (const n of r.thrusterNozzlesWorld()) fx.emitThruster(n.pos, n.exhaustDir, n.radius, r.state.thrustFrac, false);
            }
        }
    }

    function updateCamera(dt) {
        if (!player) return;
        const p = player.pose();
        const sz = Math.max(3.6, Math.max(...player.compiled.size));
        const lookDir = [
            -Math.sin(aimYaw) * Math.cos(aimPitch),
            Math.sin(aimPitch),
            -Math.cos(aimYaw) * Math.cos(aimPitch),
        ];
        const pivot = [p.pos[0], p.pos[1] + Math.max(1.8, player.compiled.size[1] * 0.62), p.pos[2]];

        let desiredEye;
        let desiredTarget;
        if (camMode === 'cockpit') {
            desiredEye = [pivot[0] + lookDir[0] * (sz * 0.22), pivot[1] + 0.55, pivot[2] + lookDir[2] * (sz * 0.22)];
            desiredTarget = [desiredEye[0] + lookDir[0] * 60, desiredEye[1] + lookDir[1] * 60, desiredEye[2] + lookDir[2] * 60];
        } else if (camMode === 'artillery') {
            // Dramatic offset siege-battery vantage showing both the artillery rig AND target skyline!
            const backDist = sz * 1.45 + 9;
            const sideOff = sz * 0.72 + 4.5;
            const rx = Math.cos(aimYaw), rz = -Math.sin(aimYaw);
            desiredEye = [
                pivot[0] + Math.sin(aimYaw) * backDist + rx * sideOff,
                Math.max(3.4, pivot[1] + sz * 0.45 + 2.8),
                pivot[2] + Math.cos(aimYaw) * backDist + rz * sideOff,
            ];
            desiredTarget = [pivot[0] + lookDir[0] * 26, pivot[1] + lookDir[1] * 14 + 1.5, pivot[2] + lookDir[2] * 26];
        } else {
            const backDist = camMode === 'close' ? sz * 1.25 + 4.5 : sz * 1.55 + 6.5;
            const elev = clamp(-aimPitch + 0.14, -0.28, 0.62);
            desiredEye = [
                pivot[0] + Math.sin(aimYaw) * Math.cos(elev) * backDist,
                Math.max(1.8, pivot[1] + Math.sin(elev) * backDist + sz * 0.20),
                pivot[2] + Math.cos(aimYaw) * Math.cos(elev) * backDist,
            ];
            // Aim slightly above mech pivot so the player's mech sits heroically in the lower-center viewport
            desiredTarget = [pivot[0] + lookDir[0] * 34, pivot[1] + lookDir[1] * 34 + sz * 0.16, pivot[2] + lookDir[2] * 34];
        }

        const smooth = dt >= 0.5 ? 1 : (1 - Math.exp(-dt * 16));
        camPos = [
            camPos[0] + (desiredEye[0] - camPos[0]) * smooth,
            camPos[1] + (desiredEye[1] - camPos[1]) * smooth,
            camPos[2] + (desiredEye[2] - camPos[2]) * smooth,
        ];

        const aimHit = world.raycast(camPos, lookDir, 340, LAYER_ENV | LAYER_MECH_AI);
        aimWorld = aimHit
            ? aimHit.point.slice()
            : [camPos[0] + lookDir[0] * 180, Math.max(1, camPos[1] + lookDir[1] * 180), camPos[2] + lookDir[2] * 180];

        cameraShake = Math.max(0, cameraShake - dt * 2.8);
        const sAmp = cameraShake * cameraShake * 0.36;
        camPosShaken = [
            camPos[0] + (Math.random() - 0.5) * sAmp,
            camPos[1] + (Math.random() - 0.5) * sAmp,
            camPos[2] + (Math.random() - 0.5) * sAmp,
        ];
        camTarget = desiredTarget;
        camFov = (camMode === 'artillery' ? 50 : 56) + clamp(player.state.speed * 0.16, 0, 14);
        return { position: camPosShaken, target: camTarget, up: [0, 1, 0], fov: camFov, near: 0.25, far: 950 };
    }

    const canvas = vp.canvas;
    const onKeyDown = (e) => {
        if (!active || controls.listeningAction) return;
        const k = (e.key || '').toLowerCase();
        keys.add(k);
        if (controls.matchesKey('flightMode', k)) flightMode = flightMode === 'hover' ? 'cruise' : 'hover';
        else if (controls.matchesKey('siege', k)) {
            siegeMode = !siegeMode;
            if (siegeMode && player && player.compiled.telemetry.capabilities.includes('siege_artillery')) camMode = 'artillery';
            else if (!siegeMode && camMode === 'artillery') camMode = 'chase';
        }
        else if (controls.matchesKey('camMode', k)) {
            const ord = ['chase', 'artillery', 'close', 'cockpit'];
            camMode = ord[(ord.indexOf(camMode) + 1) % ord.length];
        }
        else if (controls.matchesKey('dash', k)) dashQueued = true;
        else if (controls.matchesKey('mouseLock', k)) {
            if (document.pointerLockElement === canvas) document.exitPointerLock();
            else if (canvas.requestPointerLock) canvas.requestPointerLock();
        }
    };
    const onKeyUp = (e) => { keys.delete((e.key || '').toLowerCase()); };
    const onMouseDown = (e) => {
        if (!active || controls.listeningAction) return;
        mouseBtns.add('mouse' + e.button);
        if (e.button === 0 && controls.presetId === 'tactical_mouse' && document.pointerLockElement !== canvas && canvas.requestPointerLock) {
            try { canvas.requestPointerLock(); } catch (_) {}
        }
    };
    const onMouseUp = (e) => { mouseBtns.delete('mouse' + e.button); };
    const onMouseMove = (e) => {
        if (!active || controls.listeningAction) return;
        if (document.pointerLockElement === canvas || mouseBtns.has('mouse1')) {
            aimYaw -= (e.movementX || 0) * 0.0034;
            aimPitch = clamp(aimPitch - (e.movementY || 0) * 0.0028, -0.78, 0.85);
        }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);

    function teardownWorld() {
        for (const p of projectiles) if (p.node) p.node.destroy();
        projectiles = []; pendingShots = [];
        for (const r of rivals) r.destroy();
        rivals = [];
        if (player) { player.destroy(); player = null; }
        for (const b of buildings) { b.sView.destroy(); b.structure.destroy(); }
        buildings = [];
        if (fx) { fx.destroy(); fx = null; }
        if (arenaRoot) { arenaRoot.destroy(); arenaRoot = null; }
        if (world) { world.destroy(); world = null; }
    }

    return {
        get active() { return active; },
        get player() { return player; },
        get rivals() { return rivals; },
        get buildings() { return buildings; },
        get stats() { return simStats; },
        get flightMode() { return flightMode; },
        get siegeMode() { return siegeMode; },
        get camMode() { return camMode; },

        /** Camera options pulled by vp.onView() every frame so sceneViewport uses Arena camera! */
        getCameraOpts() {
            return { position: camPosShaken, target: camTarget, up: [0, 1, 0], fov: camFov, near: 0.25, far: 950 };
        },

        enter(compiled) {
            teardownWorld();
            active = true;
            keys.clear(); mouseBtns.clear();
            aimYaw = 0; aimPitch = -0.04;
            flightMode = 'hover';
            siegeMode = false;
            dashQueued = false;
            camMode = 'chase';
            simStats = { deformedVerts: 0, fracturedCells: 0, hitsLanded: 0, shotsFired: 0, groundSlams: 0 };

            applyArenaLighting();
            world = bro.dynamics.createWorld({ gravity: [0, -9.81, 0] });
            world.hitSpeed = 3.0;
            arenaRoot = scene.createNode({ name: 'proving_ground' });
            fx = createArenaFX(scene);
            buildUrbanEnvironment();

            player = spawnMech(world, scene, compiled, { position: [0, 0.25, 10], yaw: 0, team: 'player', ao: 16 });
            camPos = [0, Math.max(5, compiled.size[1] * 1.4), 26];
            updateCamera(1);
        },

        exit() {
            if (!active) return;
            active = false;
            keys.clear(); mouseBtns.clear();
            if (document.pointerLockElement === canvas) document.exitPointerLock();
            if (sun) sun.visible = false;
            teardownWorld();
        },

        resetBuildings() {
            if (!active || !player) return;
            this.enter(player.compiled);
        },

        spawnRival(presetId = 'mosquito') {
            if (!active || !world) return null;
            const c = compileMech(getStarterBlueprint(presetId));
            const idx = rivals.length;
            const x = (idx % 2 === 0 ? -1 : 1) * (16 + idx * 8);
            const z = -26 - idx * 14;
            const y = c.telemetry.twrHover > 1.1 ? 14 : 0.3;
            const r = spawnMech(world, scene, c, { position: [x, y, z], yaw: Math.PI, team: 'ai', ao: 10 });
            rivals.push(r);
            return r;
        },

        setControls(override) {
            if (!override) return;
            if (override.aimYaw != null) aimYaw = override.aimYaw;
            if (override.aimPitch != null) aimPitch = override.aimPitch;
            if (override.flightMode != null) flightMode = override.flightMode;
            if (override.siege != null) siegeMode = !!override.siege;
            if (override.camMode != null) camMode = override.camMode;
        },

        stepFixed(dt, testInput = null) {
            if (!active || !world || !player) return;

            // Arrow / IJKL precision turret & aim slewing (works in all control presets!)
            if (!testInput) {
                const aimL = controls.isDown('aimLeft', keys, mouseBtns) || keys.has('j');
                const aimR = controls.isDown('aimRight', keys, mouseBtns) || keys.has('l');
                const aimU = controls.isDown('aimUp', keys, mouseBtns) || keys.has('i');
                const aimD = controls.isDown('aimDown', keys, mouseBtns) || keys.has('k');
                if (aimL) aimYaw += dt * 1.7;
                if (aimR) aimYaw -= dt * 1.7;
                if (aimU) aimPitch = clamp(aimPitch + dt * 1.1, -0.78, 0.85);
                if (aimD) aimPitch = clamp(aimPitch - dt * 1.1, -0.78, 0.85);
            }

            const input = testInput || {
                moveF: (controls.isDown('forward', keys, mouseBtns) ? 1 : 0) - (controls.isDown('backward', keys, mouseBtns) ? 1 : 0),
                moveR: (controls.isDown('right', keys, mouseBtns) ? 1 : 0) - (controls.isDown('left', keys, mouseBtns) ? 1 : 0),
                steer: (controls.isDown('right', keys, mouseBtns) ? 1 : 0) - (controls.isDown('left', keys, mouseBtns) ? 1 : 0),
                up: (controls.isDown('climb', keys, mouseBtns) ? 1 : 0) - (controls.isDown('descend', keys, mouseBtns) ? 1 : 0),
                boost: controls.isDown('boost', keys, mouseBtns),
                dash: dashQueued,
                flightMode,
                siege: siegeMode,
                aimYaw,
                aimPitch,
            };
            dashQueued = false;

            player.step(input, aimWorld, dt);

            // Handle Heavy Seismic Ground-Slam shockwave!
            if (player.state.slamEvent) {
                const sl = player.state.slamEvent;
                simStats.groundSlams++;
                cameraShake = 1.0;
                fx.emitImpact(sl.pos, [0, 1, 0], 2.8, true);
                audio.impact(1.6);
                for (const b of buildings) {
                    const dx = b.cfg.cx - sl.pos[0], dz = b.cfg.cz - sl.pos[2];
                    const dist = Math.hypot(dx, dz) || 1;
                    if (dist < sl.radius + Math.max(b.cfg.w, b.cfg.d) * 0.5) {
                        impactBuilding(b, [sl.pos[0] + (dx / dist) * 4, 2.5, sl.pos[2] + (dz / dist) * 4], [dx / dist, 0.2, dz / dist], sl.radius, sl.impulse * 0.7, true);
                    }
                }
            }

            stepRivals(dt);

            for (const g of [1, 2, 3]) {
                const act = g === 1 ? 'fire1' : g === 2 ? 'fire2' : 'fire3';
                const fireNow = testInput ? (testInput.fireGroup === g) : controls.isDown(act, keys, mouseBtns);
                if (fireNow) {
                    for (const s of player.fireGroup(g, aimWorld)) pendingShots.push(s);
                }
            }

            world.step(dt, 6);
            stepProjectiles(dt);

            let looseTotal = 0;
            for (const b of buildings) {
                b.sView.update();
                const c = b.structure.counts;
                if (c) looseTotal += (c.cells - c.standing);
                if (c && c.standing < c.cells * 0.80 && !b.fractured) {
                    b.fractured = true;
                    b.facNode.visible = false;
                }
            }
            simStats.fracturedCells = looseTotal;

            if (player.state.thrustFrac > 0.08) {
                for (const n of player.thrusterNozzlesWorld()) fx.emitThruster(n.pos, n.exhaustDir, n.radius, player.state.thrustFrac, player.state.boostActive);
            }

            const arc = player.predictArtilleryArc();
            fx.updateArtillerySight(arc);
            fx.step(dt);
            updateCamera(dt);

            if (callbacks.onHudUpdate) {
                // Compute live 2D screen-space weapon convergence pippers (G1, G2, G3)
                const pippers = {};
                for (const g of [1, 2, 3]) {
                    const conv = player.weaponConvergence(g);
                    if (conv && vp.toScreen) {
                        const sc = vp.toScreen(conv.point);
                        if (sc && !sc.behind) pippers[g] = { x: sc.x, y: sc.y, ready: conv.ready };
                    }
                }
                // Compute hull yaw vs turret/aim yaw for decoupled heading indicator
                const pFwd = qRot(player.pose().quat, [0, 0, -1]);
                const hullYaw = Math.atan2(-pFwd[0], -pFwd[2]);
                let deltaDeg = Math.round(((aimYaw - hullYaw) * 180) / Math.PI);
                while (deltaDeg > 180) deltaDeg -= 360;
                while (deltaDeg < -180) deltaDeg += 360;

                callbacks.onHudUpdate({
                    player: player.state,
                    tel: player.compiled.telemetry,
                    arc,
                    pippers,
                    hullDeltaDeg: deltaDeg,
                    rivalsAlive: rivals.filter((r) => r.state.hp > 0).length,
                    stats: simStats,
                    flightMode,
                    siegeMode,
                    camMode,
                });
            }
        },

        destroy() {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            canvas.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('mouseup', onMouseUp);
            window.removeEventListener('mousemove', onMouseMove);
            teardownWorld();
            if (sun) { sun.destroy(); sun = null; }
        },
    };
}
