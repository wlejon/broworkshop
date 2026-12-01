// lib-tests/test_mech.js — lib/mech: every piece builds, a mirrored part's
// twin is its reflection (joints turning the mirrored way), what the pieces
// make of a mech (legs, ankles, steering, flight, aim) is found from how they
// are put together, the budgets answer to what is built (cost, power, a
// starved weapon), IK reaches, and the starter designs walk, drive, turn and fly.

import { check, near, eq, test, done, frames } from "/lib/kit/test.js";
import { PIECE_LIST, buildPiece } from "/lib/mech/pieces.js";
import { resolvePalette } from "/lib/mech/materials.js";
import { compileMech, qRot, poseApply } from "/lib/mech/compile.js";
import { design, getDesign, DESIGN_ORDER } from "/lib/mech/designs.js";
import { Articulation, reach } from "/lib/mech/ik.js";
import { spawnMech, LAYER_ENV } from "/lib/mech/sim.js";

const palette = resolvePalette({ preset: 'vanguard' });
const yawOf = (q) => { const f = qRot(q, [0, 0, -1]); return Math.atan2(-f[0], -f[2]); };

test('pieces: every piece builds a mesh with finite mass and cost; joints have a turning half', () => {
    for (const def of PIECE_LIST) {
        const p = buildPiece(def.type, {}, { palette });
        check(p.stats.massKg > 0 && Number.isFinite(p.stats.massKg), `${def.type} mass ${p.stats.massKg}`);
        check(p.stats.cost > 0 && Number.isFinite(p.stats.cost), `${def.type} cost ${p.stats.cost}`);
        const m = p.geo.finish({ ao: 0 });
        check(m.triangleCount > 0, `${def.type} has triangles`);
        if (p.joint) {
            check(!!p.geoOut && p.geoOut.finish({ ao: 0 }).triangleCount > 0, `${def.type} has a turning half`);
            check(p.joint.min <= p.joint.rest && p.joint.rest <= p.joint.max, `${def.type} rests within its limits`);
        }
    }
});

test('mirror: a twin is the reflection of its part, and its joint turns the mirrored way', () => {
    const d = design('m', 'm');
    const core = d.add('block', { w: 2, h: 1, d: 1 });
    d.add('reactor', {}, { parent: core, pos: [0, 1, 0] });
    d.add('cockpit', {}, { parent: core, pos: [0, 1, -0.4] });
    const sw = d.add('swivel', { min: -20, max: 70, rest: 30 }, { parent: core, pos: [1, 0.5, 0.2], face: 'right', mirror: true });
    d.add('beam', { length: 1 }, { parent: sw, pos: [0, 0.3, 0] });
    const c = compileMech(d.blueprint());
    const a = c.instById.get(sw), b = c.instById.get(`${sw}~m`);
    check(!!b && b.twin, 'the twin exists');
    near(b.restPose.pos[0], -a.restPose.pos[0], 1e-5, 'twin x is reflected');
    near(b.restPose.pos[2], a.restPose.pos[2], 1e-5, 'twin z is the same');
    // A swivel's axis is its local y, which a mirror reverses: its limits swap and negate.
    eq([b.joint.min, b.joint.max], [-a.joint.max, -a.joint.min], 'limits reflected');
    near(b.joint.rest, -a.joint.rest, 1e-9, 'rest reflected');
    const tipA = poseApply(c.restFrames[a.outSeg], [0, 1.3, 0]), tipB = poseApply(c.restFrames[b.outSeg], [0, 1.3, 0]);
    near(tipB[0], -tipA[0], 1e-4, 'the turned beam tip is reflected too');
    near(tipB[2], tipA[2], 1e-4, '(in z as well)');
    near(c.telemetry.com[0], 0, 1e-4, 'centre of mass on the centre line');
});

test('roles: legs, ankles, steering, flight and aim are found from how the pieces go together', () => {
    const w = compileMech(getDesign('warden'));
    eq(w.legs.length, 2, 'warden: two legs');
    check(w.legs.every((l) => l.ankle), 'warden: each leg has an ankle');
    check(w.telemetry.capabilities.includes('walk') && w.telemetry.capabilities.includes('aim'), `warden: ${w.telemetry.capabilities}`);
    const t = compileMech(getDesign('thunderbolt'));
    eq(t.telemetry.wheelCount, 6, 'thunderbolt: six wheels');
    eq(t.groups.wheels.filter((x) => x.wheelInfo.steer).length, 2, 'thunderbolt: two steered');
    check(t.telemetry.capabilities.includes('drive'), 'thunderbolt drives');
    const m = compileMech(getDesign('mosquito'));
    check(m.telemetry.twrHover > 1.05 && m.telemetry.capabilities.includes('hover'), `mosquito hovers (twr ${m.telemetry.twrHover.toFixed(2)})`);
    eq(compileMech(getDesign('skitter')).legs.length, 6, 'skitter: six legs');
    eq(compileMech(getDesign('bastion')).legs.length, 4, 'bastion: four legs');
    for (const id of DESIGN_ORDER) {
        const c = compileMech(getDesign(id));
        eq(c.errors.length, 0, `${id} compiles (${c.errors.join('; ')})`);
        near(c.bounds.min[1], 0, 1e-4, `${id} stands on y = 0`);
        check(!c.warnings.some((x) => x.includes('cannot fire')), `${id}: every weapon can fire`);
    }
});

test('budgets: cost, power and the store answer to what is built', () => {
    const base = getDesign('skitter');
    const c0 = compileMech(base);
    const big = getDesign('skitter');
    big.parts.find((p) => p.type === 'reactor').params.outputMW = 30;
    const c1 = compileMech(big);
    check(c1.telemetry.supplyMW > c0.telemetry.supplyMW, 'a bigger reactor supplies more');
    check(c1.telemetry.cost > c0.telemetry.cost && c1.telemetry.totalMassKg > c0.telemetry.totalMassKg, 'and costs and weighs more');
    const none = getDesign('skitter');
    none.parts = none.parts.filter((p) => p.type !== 'reactor');
    check(compileMech(none).errors.some((e) => e.includes('reactor')), 'no reactor is an error');
    const starved = getDesign('skitter');
    starved.parts = starved.parts.filter((p) => p.type !== 'battery');
    starved.parts.find((p) => p.type === 'laser').params.powerMW = 40;
    check(compileMech(starved).warnings.some((x) => x.includes('cannot fire')), 'a shot bigger than the store is warned of');
});

test('ik: reach brings a leg\'s foot to a target within its span', () => {
    const c = compileMech(getDesign('warden'));
    const art = new Articulation(c);
    const leg = c.legs[0];
    const foot = leg.foot;
    const local = foot.piece.contact;
    const start = poseApply(art.segFrame(foot.seg), poseApply(foot.segPose, local));
    const target = [start[0], start[1] + 0.4, start[2] - 0.5];
    reach(art, leg.chain, foot.seg, poseApply(foot.segPose, local), target, { iterations: 30 });
    const got = poseApply(art.segFrame(foot.seg), poseApply(foot.segPose, local));
    check(Math.hypot(got[0] - target[0], got[1] - target[1], got[2] - target[2]) < 0.05, `foot within 5 cm of target (${got.map((x) => x.toFixed(2))})`);
});

test('sim: the warden walks and turns, the thunderbolt drives and steers, the mosquito climbs', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 240;
    document.body.appendChild(canvas);
    const scene = canvas.getContext('scene');
    scene.setCamera({ eye: [8, 5, 10], target: [0, 2, 0] });
    const ground = () => {
        const w = bro.dynamics.createWorld({ gravity: [0, -9.81, 0] });
        w.addBox({ position: [0, -1, 0], half: [300, 1, 300], mass: 0, friction: 1.0, layers: LAYER_ENV });
        return w;
    };
    const run = (w, m, n, input) => { for (let i = 0; i < n; i++) { m.step(input, null, 1 / 60); w.step(1 / 60, 6); } };

    let w = ground();
    let m = spawnMech(w, scene, compileMech(getDesign('warden')), { ao: 0 });
    run(w, m, 180, { moveF: 1, moveR: 0, up: 0, boost: false, aimYaw: 0 });
    check(m.pose().pos[2] < -6, `warden walked forward to z=${m.pose().pos[2].toFixed(1)}`);
    run(w, m, 180, { moveF: 0, moveR: 0, up: 0, boost: false, aimYaw: 1.2 });
    near(yawOf(m.pose().quat), 1.2, 0.25, 'warden turned to its aim');
    check(qRot(m.pose().quat, [0, 1, 0])[1] > 0.9, 'and stayed upright');
    m.destroy(); w.destroy();

    w = ground();
    m = spawnMech(w, scene, compileMech(getDesign('thunderbolt')), { ao: 0 });
    run(w, m, 150, { moveF: 1, moveR: 0, steer: 0, up: 0, boost: false, aimYaw: 0 });
    const p0 = m.pose().pos;
    check(p0[2] < -6 && Math.abs(p0[0]) < 1.5, `thunderbolt drove straight ahead to (${p0[0].toFixed(2)}, ${p0[2].toFixed(1)})`);
    const y0 = yawOf(m.pose().quat);
    run(w, m, 120, { moveF: 1, moveR: -1, steer: -1, up: 0, boost: false, aimYaw: 0 });
    check(yawOf(m.pose().quat) - y0 > 0.3, `steering left turned it left (${(yawOf(m.pose().quat) - y0).toFixed(2)} rad)`);
    const arc = m.predictArtilleryArc();
    check(arc && arc.points.length >= 4, 'its cannon predicts an arc');
    m.destroy(); w.destroy();

    w = ground();
    m = spawnMech(w, scene, compileMech(getDesign('mosquito')), { ao: 0 });
    run(w, m, 150, { moveF: 0, moveR: 0, up: 1, boost: false, aimYaw: 0 });
    check(m.pose().pos[1] > 8, `mosquito climbed to ${m.pose().pos[1].toFixed(1)} m`);
    const hit = m.visual.raycastParts([0, m.pose().pos[1] + 0.5, 15], [0, 0, -1], 40);
    check(hit !== null, 'a ray finds one of its pieces');
    m.destroy(); w.destroy();
    frames(2);
});

done('lib/mech');
