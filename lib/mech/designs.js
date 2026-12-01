// lib/mech/designs.js — starter mechs, each built from the pieces a player
// builds with (pieces.js), as blueprints the hangar loads and edits.

import { qMul, qFromAxisAngle, qNorm } from "./compile.js";

const DEG = Math.PI / 180;

/** A piece's rotation to stand on a face of what it mounts on, turned `spin`° about its own +Y. */
export function faceRot(face = 'up', spin = 0) {
    const F = {
        up: [0, 0, 0, 1],
        down: [0, 0, 1, 0],                                  // half a turn about z: forward stays forward
        front: qFromAxisAngle([1, 0, 0], -Math.PI / 2),      // +Y to -Z
        back: qFromAxisAngle([1, 0, 0], Math.PI / 2),        // +Y to +Z
        right: qFromAxisAngle([0, 0, 1], -Math.PI / 2),      // +Y to +X
        left: qFromAxisAngle([0, 0, 1], Math.PI / 2),        // +Y to -X
    }[face];
    return qNorm(spin ? qMul(F, qFromAxisAngle([0, 1, 0], spin * DEG)) : F);
}

/** A blueprint built piece by piece: add() returns the new part's id. */
export function design(id, name, { livery = 'vanguard', notes = '' } = {}) {
    const parts = [];
    let n = 0;
    return {
        add(type, params = {}, o = {}) {
            const pid = o.id || `${type}${++n}`;
            parts.push({
                id: pid, type, parentId: o.parent || null,
                pos: o.pos || [0, 0, 0],
                rot: o.rot || faceRot(o.face, o.spin || 0),
                mirror: !!o.mirror,
                matGrade: o.mat || null,
                paintSlot: o.paint || null,
                weaponGroup: o.group ?? 1,
                label: o.label || null,
                params,
            });
            return pid;
        },
        blueprint() {
            return { version: 2, id, name, notes, livery: { preset: livery }, parts: parts.map((p) => ({ ...p })) };
        },
    };
}

// ── Warden: a biped line mech ──────────────────────────────────────────────
function warden() {
    const d = design('warden', 'Warden', { livery: 'vanguard', notes: 'Biped line mech: a turning torso, two arm guns, shoulder missiles.' });
    const pelvis = d.add('block', { w: 1.5, h: 0.7, d: 1.1, chamfer: 0.16, style: 'panelled' }, { label: 'Pelvis', paint: 'secondary' });
    // Legs: hip ball, thigh, knee, shin, ankle, foot.
    const hip = d.add('ball', { r: 0.26, torque: 900, cone: 60, restPitch: -20 }, { parent: pelvis, pos: [0.62, 0, 0], face: 'down', mirror: true, label: 'Hip' });
    const thigh = d.add('beam', { length: 1.7, width: 0.46, depth: 0.5, profile: 'box' }, { parent: hip, pos: [0, 0.48, 0], paint: 'frame', label: 'Thigh' });
    d.add('hull', { w: 0.78, h: 0.34, d: 1.45, round: 0.55, bottom: 1, taper: 0.85, bands: 1 }, { parent: thigh, pos: [0, 0.85, -0.24], face: 'front', label: 'Thigh armor' });
    const knee = d.add('hinge', { r: 0.26, width: 0.6, torque: 1100, min: -10, max: 120, rest: 40 }, { parent: thigh, pos: [0, 1.7, 0], label: 'Knee' });
    const shin = d.add('beam', { length: 1.8, width: 0.42, depth: 0.46, profile: 'box' }, { parent: knee, pos: [0, 0.47, 0], paint: 'frame', label: 'Shin' });
    d.add('hull', { w: 0.72, h: 0.32, d: 1.6, round: 0.45, bottom: 1, taper: 0.7, bands: 2 }, { parent: shin, pos: [0, 0.85, -0.22], face: 'front', label: 'Greave' });
    const ankle = d.add('hinge', { r: 0.22, width: 0.5, torque: 500, min: -60, max: 60, rest: -20 }, { parent: shin, pos: [0, 1.8, 0], label: 'Ankle' });
    d.add('foot', { length: 1.6, width: 0.82, h: 0.38, toes: 3, style: 'pad' }, { parent: ankle, pos: [0, 0.4, -0.15], label: 'Foot' });
    // Torso on a waist swivel.
    const waist = d.add('swivel', { r: 0.52, h: 0.3, torque: 260, min: -120, max: 120 }, { parent: pelvis, pos: [0, 0.7, 0], label: 'Waist' });
    const torso = d.add('hull', { w: 2.4, h: 1.75, d: 1.8, round: 0.5, bottom: 0.75, taper: 0.8, lean: 0.12, bands: 1 }, { parent: waist, pos: [0, 0.15, 0], label: 'Torso' });
    d.add('plate', { w: 1.5, l: 1.0, t: 0.1, taper: 0.3, corner: 0.22, style: 'striped' }, { parent: torso, pos: [0, 0.95, -0.86], face: 'front', spin: 180, label: 'Chest plate' });
    d.add('cockpit', { w: 1.0, h: 0.72, d: 1.0, style: 'visor' }, { parent: torso, pos: [0, 1.62, -0.3], label: 'Head' });
    d.add('reactor', { outputMW: 22 }, { parent: torso, pos: [0, 0.9, 0.82], face: 'back' });
    d.add('battery', { storeMJ: 60 }, { parent: torso, pos: [0, 1.72, 0.45], label: 'Battery' });
    d.add('gyro', { torqueKNm: 400 }, { parent: pelvis, pos: [0, 0.35, 0.55], face: 'back' });
    d.add('vent', { w: 0.7, l: 0.45, slats: 6 }, { parent: torso, pos: [0.55, 1.4, 0.55], face: 'up', mirror: true });
    d.add('antenna', { length: 1.4 }, { parent: torso, pos: [0.7, 1.55, 0.3], mirror: true });
    // Arms: shoulder swivel (pitch) on the torso's side, an upper arm, an elbow, a gun.
    const shoulder = d.add('swivel', { r: 0.36, h: 0.26, torque: 300, min: -100, max: 100 }, { parent: torso, pos: [1.12, 1.0, 0], face: 'right', mirror: true, label: 'Shoulder' });
    const pod = d.add('hull', { w: 1.15, h: 0.75, d: 1.4, round: 0.55, bottom: 0.65, taper: 0.85, bands: 1 }, { parent: shoulder, pos: [0, 0.13, 0], label: 'Shoulder pod' });
    // (The pod turns with the shoulder, whose +Y is the world's +X: its +X
    // face is underneath, its -X face on top.)
    const upper = d.add('beam', { length: 1.05, width: 0.38, depth: 0.42, profile: 'box' }, { parent: pod, pos: [0.5, 0.38, 0], face: 'right', paint: 'frame', label: 'Upper arm' });
    const elbow = d.add('hinge', { r: 0.22, width: 0.5, torque: 260, min: -110, max: 30, rest: 0 }, { parent: upper, pos: [0, 1.05, 0], label: 'Elbow' });
    d.add('cannon', { caliber: 105, length: 2.6, brake: true }, { parent: elbow, pos: [0, 0.4, 0], label: 'Arm cannon' });
    d.add('missiles', { rows: 3, cols: 3, cell: 0.17, depth: 0.9 }, { parent: pod, pos: [-0.5, 0.38, 0.1], face: 'left', group: 2, label: 'Shoulder missiles' });
    return d.blueprint();
}

/**
 * A spider leg on a side face of `body` at `pos` (right side; mirrored):
 * a hip that yaws, a hip that lifts, a femur, a knee, a tibia, a foot.
 */
function spiderLeg(d, body, pos, o) {
    const s = o.scale ?? 1;
    const yawHip = d.add('hinge', { r: 0.22 * s, width: 0.5 * s, torque: o.torque * 0.6, min: -45, max: 45, rest: o.yaw ?? 0 }, { parent: body, pos, face: 'right', mirror: true, label: 'Hip yaw' });
    const lift = d.add('hinge', { r: 0.22 * s, width: 0.5 * s, torque: o.torque, min: -80, max: 60, rest: o.lift ?? -30 }, { parent: yawHip, pos: [0, 0.4 * s, 0], spin: 90, label: 'Hip lift' });
    const femur = d.add('beam', { length: o.femur, width: 0.3 * s, depth: 0.36 * s, profile: 'box' }, { parent: lift, pos: [0, 0.4 * s, 0], paint: 'frame', label: 'Femur' });
    d.add('hull', { w: 0.5 * s, h: 0.24 * s, d: o.femur * 0.8, round: 0.5, bottom: 1, taper: 0.8, bands: 1 }, { parent: femur, pos: [0, o.femur * 0.5, 0.18 * s], face: 'back', spin: 180, label: 'Femur armor' });
    const knee = d.add('hinge', { r: 0.2 * s, width: 0.46 * s, torque: o.torque * 0.8, min: -10, max: 150, rest: o.knee ?? 100 }, { parent: femur, pos: [0, o.femur, 0], label: 'Knee' });
    const tibia = d.add('beam', { length: o.tibia, width: 0.26 * s, depth: 0.3 * s, profile: 'armored' }, { parent: knee, pos: [0, 0.36 * s, 0], label: 'Tibia' });
    d.add('foot', { length: 0.42 * s, width: 0.42 * s, h: 0.3 * s, toes: 0, style: 'hoof' }, { parent: tibia, pos: [0, o.tibia, 0], label: 'Foot' });
    return yawHip;
}

// ── Bastion: a quad walker with a turret ───────────────────────────────────
function bastion() {
    const d = design('bastion', 'Bastion', { livery: 'siege', notes: 'Quad walker: four spider legs under a wide hull, a turret on top. Steady: it needs no gyro.' });
    const hull = d.add('hull', { w: 3.0, h: 1.3, d: 4.0, round: 0.4, bottom: 0.45, taper: 0.82, bands: 1 }, { label: 'Hull' });
    for (const z of [-1.25, 1.25]) {
        spiderLeg(d, hull, [1.38, 0.42, z], { torque: 1400, femur: 2.0, tibia: 2.5, yaw: z < 0 ? -25 : 25, lift: -30, knee: 100 });
    }
    d.add('cockpit', { w: 1.0, h: 0.6, d: 1.0, style: 'visor' }, { parent: hull, pos: [0, 1.05, -1.3], label: 'Cockpit' });
    d.add('plate', { w: 2.2, l: 1.3, t: 0.12, taper: 0.35, corner: 0.3, style: 'striped' }, { parent: hull, pos: [0, 0.65, -1.85], face: 'front', spin: 180, label: 'Glacis' });
    const ring = d.add('swivel', { r: 0.7, h: 0.3, torque: 220 }, { parent: hull, pos: [0, 1.28, 0.3], label: 'Turret ring' });
    const turret = d.add('hull', { w: 1.8, h: 0.8, d: 2.0, round: 0.35, bottom: 1, taper: 0.75, lean: 0.1, bands: 0 }, { parent: ring, pos: [0, 0.15, 0], label: 'Turret' });
    const mantlet = d.add('hinge', { r: 0.22, width: 0.8, torque: 180, min: -15, max: 50 }, { parent: turret, pos: [0, 0.4, -0.88], face: 'front', label: 'Gun mantlet' });
    d.add('cannon', { caliber: 125, length: 3.8, brake: true }, { parent: mantlet, pos: [0, 0.4, 0], face: 'back', label: 'Main gun' });
    d.add('gatling', { barrels: 6, caliber: 20, length: 1.0 }, { parent: turret, pos: [0.55, 0.72, -0.2], group: 2, label: 'Coaxial gun' });
    d.add('reactor', { outputMW: 26 }, { parent: hull, pos: [0, 0.75, 1.85], face: 'back' });
    d.add('battery', { storeMJ: 120 }, { parent: hull, pos: [0.9, 1.05, 1.0], mirror: true });
    d.add('vent', { w: 0.8, l: 0.5, slats: 6 }, { parent: hull, pos: [0.9, 1.05, -0.4], mirror: true });
    d.add('lamp', { r: 0.12 }, { parent: hull, pos: [0.85, 0.75, -1.75], face: 'front', mirror: true });
    return d.blueprint();
}

// ── Thunderbolt: a six-wheeled gun carrier ─────────────────────────────────
function thunderbolt() {
    const d = design('thunderbolt', 'Thunderbolt', { livery: 'solaris', notes: '6×6 wheeled gun carrier: front wheels steered by swivels, a turreted cannon.' });
    const hull = d.add('block', { w: 2.6, h: 1.0, d: 5.4, chamfer: 0.24, style: 'panelled' }, { label: 'Hull', paint: 'secondary' });
    // Wheels hang on struts under the hull; the front pair's struts turn on swivels.
    const steer = d.add('swivel', { r: 0.3, h: 0.3, torque: 60, min: -40, max: 40 }, { parent: hull, pos: [1.0, 0, -1.9], face: 'down', mirror: true, label: 'Steering' });
    const fStrut = d.add('block', { w: 0.3, h: 0.35, d: 0.42, chamfer: 0.05 }, { parent: steer, pos: [0, 0.15, 0], paint: 'frame', label: 'Strut' });
    d.add('wheel', { radius: 0.62, width: 0.44, motorKW: 240 }, { parent: fStrut, pos: [-0.15, 0.17, 0], face: 'left', label: 'Wheel' });
    for (const z of [0, 1.9]) {
        const strut = d.add('block', { w: 0.3, h: 0.65, d: 0.42, chamfer: 0.05 }, { parent: hull, pos: [1.0, 0, z], face: 'down', mirror: true, paint: 'frame', label: 'Strut' });
        d.add('wheel', { radius: 0.62, width: 0.44, motorKW: 240 }, { parent: strut, pos: [-0.15, 0.47, 0], face: 'left', label: 'Wheel' });
    }
    d.add('wedge', { w: 2.5, l: 1.2, front: 0.1, back: 0.55 }, { parent: hull, pos: [0, 1.0, -2.05], label: 'Glacis' });
    d.add('cockpit', { w: 1.1, h: 0.7, d: 1.2, style: 'canopy' }, { parent: hull, pos: [0.55, 1.0, -0.9], label: 'Cab' });
    const ring = d.add('swivel', { r: 0.8, h: 0.3, torque: 200 }, { parent: hull, pos: [0, 1.0, 0.9], label: 'Turret ring' });
    const turret = d.add('hull', { w: 2.0, h: 0.85, d: 2.3, round: 0.3, bottom: 1, taper: 0.72, lean: 0.1, bands: 1 }, { parent: ring, pos: [0, 0.15, 0], label: 'Turret' });
    const mantlet = d.add('hinge', { r: 0.24, width: 0.9, torque: 220, min: -10, max: 60 }, { parent: turret, pos: [0, 0.42, -0.98], face: 'front', label: 'Gun mantlet' });
    d.add('cannon', { caliber: 140, length: 4.6, brake: true }, { parent: mantlet, pos: [0, 0.44, 0], face: 'back', label: 'Main gun' });
    d.add('missiles', { rows: 2, cols: 4, cell: 0.16, depth: 0.8 }, { parent: turret, pos: [0.85, 0.5, 0.2], face: 'right', spin: -90, group: 2, label: 'Rocket box' });
    d.add('reactor', { outputMW: 30 }, { parent: hull, pos: [0, 0.5, 2.7], face: 'back' });
    d.add('battery', { storeMJ: 150 }, { parent: hull, pos: [-0.7, 1.0, -0.9] });
    d.add('lamp', { r: 0.13 }, { parent: hull, pos: [0.95, 0.6, -2.7], face: 'front', mirror: true });
    return d.blueprint();
}

// ── Mosquito: a VTOL gunship ────────────────────────────────────────────────
function mosquito() {
    const d = design('mosquito', 'Mosquito', { livery: 'mosquito', notes: 'VTOL gunship: four lift thrusters on stub wings, a boost engine, a nose gun.' });
    const body = d.add('hull', { w: 1.7, h: 1.1, d: 4.4, round: 0.75, bottom: 0.25, taper: 0.85, bands: 2 }, { label: 'Fuselage' });
    d.add('cockpit', { w: 1.0, h: 0.75, d: 1.4, style: 'canopy' }, { parent: body, pos: [0, 0.85, -1.2], label: 'Canopy' });
    for (const z of [-0.9, 1.2]) {
        const wing = d.add('fin', { span: 1.8, root: 1.0, tip: 0.6, sweep: 15, thickness: 0.12 }, { parent: body, pos: [0.8, 0.45, z], face: 'right', mirror: true, label: 'Stub wing' });
        d.add('thruster', { thrustKN: 48, radius: 0.36, length: 0.8 }, { parent: wing, pos: [0.06, 1.35, 0], face: 'right', label: 'Lift thruster' });
    }
    d.add('thruster', { thrustKN: 40, radius: 0.36, length: 0.9 }, { parent: body, pos: [0, 0.55, 2.15], face: 'back', label: 'Boost engine' });
    d.add('fin', { span: 1.1, root: 1.0, tip: 0.35, sweep: 40, thickness: 0.07 }, { parent: body, pos: [0, 1.0, 1.6], label: 'Tail fin' });
    d.add('gatling', { barrels: 5, caliber: 25, length: 1.2 }, { parent: body, pos: [0, 0.05, -1.4], face: 'down', label: 'Nose gun' });
    d.add('missiles', { rows: 2, cols: 2, cell: 0.15, depth: 0.7 }, { parent: body, pos: [0.85, 0.2, -0.1], face: 'down', mirror: true, group: 2, label: 'Rocket pod' });
    d.add('foot', { length: 2.6, width: 0.22, h: 0.55, toes: 0, style: 'pad' }, { parent: body, pos: [0.55, 0.05, 0.2], face: 'down', mirror: true, label: 'Landing skid' });
    d.add('reactor', { outputMW: 40 }, { parent: body, pos: [0, 0.95, 0.6], label: 'Reactor' });
    d.add('battery', { storeMJ: 90 }, { parent: body, pos: [0, 0.98, 1.35] });
    d.add('gyro', { torqueKNm: 120 }, { parent: body, pos: [0, 0.98, -0.3] });
    return d.blueprint();
}

// ── Skitter: a light hexapod ────────────────────────────────────────────────
function skitter() {
    const d = design('skitter', 'Skitter', { livery: 'arctic', notes: 'Light hexapod: six spider legs, a laser on a gimbal, cheap and quick.' });
    const body = d.add('hull', { w: 2.0, h: 0.9, d: 3.0, round: 0.7, bottom: 0.4, taper: 0.8, bands: 2 }, { label: 'Body' });
    for (const [z, yaw] of [[-1.0, -30], [0, 0], [1.0, 30]]) {
        spiderLeg(d, body, [0.92, 0.32, z], { scale: 0.7, torque: 420, femur: 1.3, tibia: 1.7, yaw, lift: -35, knee: 105 });
    }
    d.add('cockpit', { w: 0.8, h: 0.55, d: 0.8, style: 'mono' }, { parent: body, pos: [0, 0.72, -0.95], label: 'Sensor head' });
    const pan = d.add('swivel', { r: 0.34, h: 0.2, torque: 40 }, { parent: body, pos: [0, 0.86, 0.15], label: 'Gimbal' });
    const tilt = d.add('hinge', { r: 0.14, width: 0.5, torque: 30, min: -20, max: 60 }, { parent: pan, pos: [0, 0.1, 0], label: 'Gimbal tilt' });
    d.add('laser', { aperture: 0.12, length: 1.4, powerMW: 5 }, { parent: tilt, pos: [0, 0.26, 0], label: 'Beam laser' });
    d.add('reactor', { outputMW: 9 }, { parent: body, pos: [0, 0.4, 1.4], face: 'back' });
    d.add('battery', { storeMJ: 40 }, { parent: body, pos: [0, 0.75, 0.95] });
    d.add('antenna', { length: 1.0 }, { parent: body, pos: [0.4, 0.75, 0.6], mirror: true });
    return d.blueprint();
}

export const DESIGNS = { warden, bastion, thunderbolt, mosquito, skitter };
export const DESIGN_ORDER = Object.keys(DESIGNS);

export function getDesign(id) {
    const f = DESIGNS[id];
    if (!f) throw new Error(`mech/designs: no design "${id}"`);
    return f();
}

export function listDesigns() {
    return DESIGN_ORDER.map((id) => { const b = getDesign(id); return { id, name: b.name, notes: b.notes }; });
}

export function blankDesign(name = 'New Mech') {
    const d = design('custom', name, { livery: 'vanguard' });
    d.add('block', { w: 1.6, h: 0.8, d: 1.4, chamfer: 0.12, style: 'panelled' }, { label: 'Core' });
    return d.blueprint();
}
