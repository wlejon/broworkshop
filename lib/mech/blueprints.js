// lib/mech/blueprints.js — 5 flagship starter vehicles proving the full design envelope:
//   1. mosquito          — MQ-9 Mosquito (3.8t agile VTOL strike interceptor)
//   2. wheeled_artillery — M108 Thunderbolt 8x8 (46t wheeled mobile siege artillery)
//   3. bulwark           — BW-01 Bulwark Bastion (115t heavy jump-capable bipedal titan)
//   4. lynx_striker      — LX-4 Lynx (26t fast reverse-joint flight-hybrid skirmisher)
//   5. quad_bastion      — GL-4 Goliath (76t four-legged arachnid artillery fortress)

import { qFromEuler, cloneBlueprint } from "./compile.js";

const DEG = Math.PI / 180;
const rot = (rx, ry, rz) => qFromEuler(rx * DEG, ry * DEG, rz * DEG);

const RAW_BLUEPRINTS = {
    mosquito: {
        version: 1,
        id: 'mosquito',
        name: 'MQ-9 Mosquito',
        notes: 'Ultra-light carbon-titanium VTOL interceptor. Twin tilt-lift fans, vectored afterburner, swept wings & twin rotary autocannons.',
        livery: { preset: 'mosquito' },
        parts: [
            {
                id: 'core', type: 'reactor_core', parentId: null, pos: [0, 0, 0], rot: [0, 0, 0, 1],
                matGrade: 'carbon_composite', paintSlot: 'secondary',
                params: { width: 1.05, height: 0.72, length: 2.0, outputMW: 24, coolingMW: 18 },
            },
            {
                id: 'canopy', type: 'cockpit_canopy', parentId: 'core', pos: [0, 0.14, -1.62], rot: [0, 0, 0, 1],
                matGrade: 'carbon_composite', paintSlot: 'primary',
                params: { width: 1.02, height: 0.74, length: 2.3, style: 'fighter', noseDrop: 0.34 },
            },
            {
                id: 'spine', type: 'glacis_wedge', parentId: 'core', pos: [0, 0.34, 0.12], rot: [0, 0, 0, 1],
                matGrade: 'carbon_composite', paintSlot: 'primary',
                params: { width: 0.88, length: 1.75, frontH: 0.38, rearH: 0.12, taper: 0.62, eraBlocks: 0 },
            },
            {
                id: 'tail_boom', type: 'frame_truss', parentId: 'core', pos: [0, 0.14, 1.82], rot: [0, 0, 0, 1],
                matGrade: 'carbon_composite', paintSlot: 'frame',
                params: { width: 0.36, height: 0.32, length: 1.85, bays: 3, tubeRadius: 0.032 },
            },
            {
                id: 'afterburner', type: 'main_thruster', parentId: 'core', pos: [0, -0.02, 1.38], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'frame',
                params: { thrustKN: 135, radius: 0.36, length: 1.12, gimbalDeg: 22 },
            },
            {
                id: 'main_wing', type: 'aero_wing', parentId: 'core', pos: [0.50, 0.08, -0.04], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'carbon_composite', paintSlot: 'primary',
                params: { span: 2.75, rootChord: 1.50, tipChord: 0.44, sweepDeg: 28, dihedralDeg: 7, thickness: 0.12 },
            },
            {
                id: 'tail_fin', type: 'aero_wing', parentId: 'tail_boom', pos: [0.16, 0.14, 0.56], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'carbon_composite', paintSlot: 'accent',
                params: { span: 0.96, rootChord: 0.72, tipChord: 0.28, sweepDeg: 36, dihedralDeg: 40, thickness: 0.07 },
            },
            {
                id: 'vtol_fan', type: 'vtol_lift_fan', parentId: 'core', pos: [1.38, 0.04, 0.04], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'carbon_composite', paintSlot: 'secondary',
                params: { thrustKN: 74, radius: 0.62, thickness: 0.24, tiltDeg: 70, blades: 7 },
            },
            {
                id: 'rcs', type: 'rcs_vernier', parentId: 'core', pos: [0.52, 0.14, -0.95], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'aero_titanium', paintSlot: 'frame',
                params: { torqueKNm: 72, size: 0.20 },
            },
            {
                id: 'skid', type: 'landing_skid', parentId: 'core', pos: [0.42, -0.34, -0.10], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'aero_titanium', paintSlot: 'frame',
                params: { length: 2.15, strutHeight: 0.62, tubeR: 0.036 },
            },
            {
                id: 'gyro', type: 'gyro_stabilizer', parentId: 'core', pos: [0, -0.14, 0.22], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'frame',
                params: { radius: 0.32, height: 0.22, torqueKNm: 160 },
            },
            {
                id: 'gun_pod', type: 'autocannon', parentId: 'core', pos: [0.68, -0.28, -0.78], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'aero_titanium', paintSlot: 'frame', weaponGroup: 1,
                params: { caliberMm: 25, barrels: 4, barrelLen: 1.75, rof: 20 },
            },
            {
                id: 'wing_rockets', type: 'missile_pod', parentId: 'core', pos: [1.55, -0.24, 0.02], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'carbon_composite', paintSlot: 'secondary', weaponGroup: 2,
                params: { cols: 3, rows: 2, tubeRadius: 0.055, arced: false },
            },
        ],
    },

    wheeled_artillery: {
        version: 1,
        id: 'wheeled_artillery',
        name: 'M108 Thunderbolt 8x8',
        notes: 'Heavy 8x8 mobile siege artillery carrier. Twin-steer front axles, 360° dorsal turret, 203mm howitzer, twin MLRS pods & siege spades.',
        livery: { preset: 'siege' },
        parts: [
            {
                id: 'chassis', type: 'chassis_bed', parentId: null, pos: [0, 0, 0], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'primary',
                params: { width: 3.1, height: 1.2, length: 9.8, axlePairs: 4, noseSlope: 0.46 },
            },
            {
                id: 'cab', type: 'cockpit_canopy', parentId: 'chassis', pos: [0, 1.08, -3.15], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'primary',
                params: { width: 2.35, height: 1.05, length: 2.45, style: 'armored_slit', noseDrop: 0.18 },
            },
            {
                id: 'glacis_front', type: 'glacis_wedge', parentId: 'chassis', pos: [0, 0.56, -4.45], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'secondary',
                params: { width: 2.5, length: 1.15, frontH: 0.16, rearH: 0.56, taper: 0.85, eraBlocks: 3 },
            },
            // 4 pairs of heavy suspension wheels (8x8): axles 1 & 2 front-steer, 3 fixed, 4 counter-steer
            {
                id: 'wheel_1', type: 'wheel_assembly', parentId: 'chassis', pos: [1.46, -0.32, -3.52], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'rha_steel', paintSlot: 'secondary',
                params: { radius: 0.88, width: 0.56, travel: 0.34, springHz: 3.6, steerDeg: 28, driven: true, powerKW: 460, lugs: 18 },
            },
            {
                id: 'wheel_2', type: 'wheel_assembly', parentId: 'chassis', pos: [1.46, -0.32, -1.18], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'rha_steel', paintSlot: 'secondary',
                params: { radius: 0.88, width: 0.56, travel: 0.34, springHz: 3.6, steerDeg: 14, driven: true, powerKW: 460, lugs: 18 },
            },
            {
                id: 'wheel_3', type: 'wheel_assembly', parentId: 'chassis', pos: [1.46, -0.32, 1.18], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'rha_steel', paintSlot: 'secondary',
                params: { radius: 0.88, width: 0.56, travel: 0.34, springHz: 3.8, steerDeg: 0, driven: true, powerKW: 460, lugs: 18 },
            },
            {
                id: 'wheel_4', type: 'wheel_assembly', parentId: 'chassis', pos: [1.46, -0.32, 3.52], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'rha_steel', paintSlot: 'secondary',
                params: { radius: 0.88, width: 0.56, travel: 0.34, springHz: 3.8, steerDeg: -10, driven: true, powerKW: 460, lugs: 18 },
            },
            {
                id: 'fender_f', type: 'wheel_arch', parentId: 'chassis', pos: [1.96, -0.44, -3.52], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'rha_steel', paintSlot: 'primary',
                params: { radius: 0.98, width: 0.62, arcDeg: 128, thickness: 0.08 },
            },
            {
                id: 'fender_r', type: 'wheel_arch', parentId: 'chassis', pos: [1.96, -0.44, 3.52], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'rha_steel', paintSlot: 'primary',
                params: { radius: 0.98, width: 0.62, arcDeg: 128, thickness: 0.08 },
            },
            {
                id: 'turret', type: 'turret_ring', parentId: 'chassis', pos: [0, 0.60, 0.95], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'primary',
                params: { radius: 1.48, height: 0.68, bustleLen: 1.75, slewRateDeg: 68 },
            },
            {
                id: 'cradle', type: 'pitch_elevation', parentId: 'turret', pos: [0, 0.68, -0.68], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'frame',
                params: { width: 1.18, height: 0.82, minDeg: -8, maxDeg: 74, rateDeg: 48 },
            },
            {
                id: 'howitzer', type: 'howitzer_artillery', parentId: 'cradle', pos: [0, 0.58, -0.52], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'secondary', weaponGroup: 1,
                params: { caliberMm: 203, barrelLen: 6.8, brakeBaffles: 2 },
            },
            {
                id: 'mlrs', type: 'missile_pod', parentId: 'turret', pos: [1.56, 0.72, 0.15], rot: rot(16, 0, 0),
                mirror: true, matGrade: 'rha_steel', paintSlot: 'secondary', weaponGroup: 2,
                params: { cols: 4, rows: 3, tubeRadius: 0.11, arced: true },
            },
            {
                id: 'roof_ac', type: 'autocannon', parentId: 'turret', pos: [0.55, 1.16, -0.15], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'frame', weaponGroup: 3,
                params: { caliberMm: 30, barrels: 2, barrelLen: 1.65, rof: 12 },
            },
            {
                id: 'stabilizer', type: 'hydraulic_stabilizer', parentId: 'chassis', pos: [1.46, -0.22, 4.45], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'rha_steel', paintSlot: 'accent',
                params: { length: 1.85, padWidth: 0.88 },
            },
            {
                id: 'heatsink', type: 'heatsink_array', parentId: 'chassis', pos: [0, 0.74, -1.25], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'frame',
                params: { width: 1.5, height: 0.42, length: 1.2, finCount: 7, coolingMW: 22 },
            },
            {
                id: 'rear_boost', type: 'jump_jet', parentId: 'chassis', pos: [0, 0.08, 5.15], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'secondary',
                params: { thrustKN: 260, bells: 2, size: 0.56 },
            },
        ],
    },

    bulwark: {
        version: 1,
        id: 'bulwark',
        name: 'BW-01 Bulwark Bastion',
        notes: '115-ton heavy bipedal siege titan. Layered tungsten glacis, massive pauldrons, quad jump-jets, 150mm cannon, railgun & MLRS.',
        livery: { preset: 'vanguard' },
        parts: [
            {
                id: 'torso', type: 'torso_hull', parentId: null, pos: [0, 0, 0], rot: [0, 0, 0, 1],
                matGrade: 'tungsten_plate', paintSlot: 'primary',
                params: { width: 4.1, height: 3.1, length: 3.2, chestTaper: 0.80, waistRatio: 0.62, dorsalHump: 0.52 },
            },
            {
                id: 'chest_glacis', type: 'glacis_wedge', parentId: 'torso', pos: [0, -0.58, -1.72], rot: [0, 0, 0, 1],
                matGrade: 'tungsten_plate', paintSlot: 'secondary',
                params: { width: 2.75, length: 1.32, frontH: 0.44, rearH: 1.58, taper: 0.76, eraBlocks: 3 },
            },
            {
                id: 'head', type: 'cockpit_canopy', parentId: 'torso', pos: [0, 1.72, -0.35], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'primary',
                params: { width: 1.55, height: 0.92, length: 1.55, style: 'armored_slit', noseDrop: 0.1 },
            },
            {
                id: 'pauldron', type: 'curved_cowl', parentId: 'torso', pos: [2.18, 0.92, 0.0], rot: rot(0, 0, -28),
                mirror: true, matGrade: 'tungsten_plate', paintSlot: 'primary',
                params: { radius: 1.18, length: 2.05, arcDeg: 148, thickness: 0.24, flare: 0.16 },
            },
            {
                id: 'leg', type: 'biped_leg', parentId: 'torso', pos: [1.34, -1.36, 0.0], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'rha_steel', paintSlot: 'primary',
                params: { thighLen: 2.4, shinLen: 2.6, footLen: 2.15, footWidth: 1.38, bulk: 1.04, reverseJoint: false, powerKW: 2400 },
            },
            {
                id: 'jump_pack', type: 'jump_jet', parentId: 'torso', pos: [0.96, 0.36, 1.82], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'rha_steel', paintSlot: 'secondary',
                params: { thrustKN: 1350, bells: 2, size: 0.92 },
            },
            {
                id: 'heatsink', type: 'heatsink_array', parentId: 'torso', pos: [0, 1.88, 0.96], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'frame',
                params: { width: 1.55, height: 0.68, length: 1.65, finCount: 8, coolingMW: 38 },
            },
            {
                id: 'gyro', type: 'gyro_stabilizer', parentId: 'torso', pos: [0, -0.42, 1.15], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'frame',
                params: { radius: 0.72, height: 0.48, torqueKNm: 650 },
            },
            {
                id: 'cap', type: 'capacitor_bank', parentId: 'torso', pos: [0, 0.62, 1.52], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'secondary',
                params: { radius: 0.42, length: 1.55, powerMW: 52 },
            },
            {
                id: 'arm_r', type: 'manipulator_arm', parentId: 'torso', pos: [2.05, 0.62, 0.0], rot: [0, 0, 0, 1],
                side: 1, matGrade: 'rha_steel', paintSlot: 'secondary',
                params: { upperLen: 1.85, foreLen: 1.95, bulk: 0.76, rateDeg: 95 },
            },
            {
                id: 'cannon_r', type: 'heavy_cannon', parentId: 'arm_r', pos: [0.46, -1.85, -1.75], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'frame', weaponGroup: 1,
                params: { caliberMm: 150, barrelLen: 4.4, breechScale: 1.08 },
            },
            {
                id: 'arm_l', type: 'manipulator_arm', parentId: 'torso', pos: [-2.05, 0.62, 0.0], rot: [0, 0, 0, 1],
                side: -1, matGrade: 'rha_steel', paintSlot: 'secondary',
                params: { upperLen: 1.85, foreLen: 1.95, bulk: 0.76, rateDeg: 95 },
            },
            {
                id: 'rail_l', type: 'railgun', parentId: 'arm_l', pos: [-0.46, -1.85, -1.78], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'primary', weaponGroup: 2,
                params: { railLen: 4.8, gapMm: 90, powerDrawMJ: 32 },
            },
            {
                id: 'shoulder_mlrs', type: 'missile_pod', parentId: 'torso', pos: [1.34, 2.02, 0.18], rot: rot(10, 0, 0),
                mirror: true, matGrade: 'rha_steel', paintSlot: 'secondary', weaponGroup: 3,
                params: { cols: 4, rows: 3, tubeRadius: 0.11, arced: true },
            },
        ],
    },

    lynx_striker: {
        version: 1,
        id: 'lynx_striker',
        name: 'LX-4 Lynx Skirmisher',
        notes: '26-ton agile reverse-joint hybrid striker. Sprints on digitigrade legs and transitions seamlessly into sustained VTOL flight.',
        livery: { preset: 'obsidian' },
        parts: [
            {
                id: 'torso', type: 'torso_hull', parentId: null, pos: [0, 0, 0], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'primary',
                params: { width: 2.35, height: 1.85, length: 2.15, chestTaper: 0.66, waistRatio: 0.48, dorsalHump: 0.35 },
            },
            {
                id: 'head', type: 'cockpit_canopy', parentId: 'torso', pos: [0, 1.12, -0.35], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'primary',
                params: { width: 0.96, height: 0.68, length: 1.35, style: 'cyclops', noseDrop: 0.2 },
            },
            {
                id: 'leg', type: 'biped_leg', parentId: 'torso', pos: [0.86, -0.88, 0.05], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'aero_titanium', paintSlot: 'secondary',
                params: { thighLen: 1.85, shinLen: 2.15, footLen: 1.45, footWidth: 0.82, bulk: 0.54, reverseJoint: true, powerKW: 1400 },
            },
            {
                id: 'wing', type: 'aero_wing', parentId: 'torso', pos: [0.98, 0.52, 0.72], rot: rot(0, 0, -6),
                mirror: true, matGrade: 'carbon_composite', paintSlot: 'accent',
                params: { span: 2.05, rootChord: 1.35, tipChord: 0.44, sweepDeg: 40, dihedralDeg: 4, thickness: 0.14 },
            },
            {
                id: 'vtol', type: 'vtol_lift_fan', parentId: 'torso', pos: [1.35, 0.48, 0.95], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'carbon_composite', paintSlot: 'secondary',
                params: { thrustKN: 210, radius: 0.78, thickness: 0.32, tiltDeg: 65, blades: 7 },
            },
            {
                id: 'thruster', type: 'main_thruster', parentId: 'torso', pos: [0.56, -0.05, 1.22], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'aero_titanium', paintSlot: 'frame',
                params: { thrustKN: 185, radius: 0.42, length: 1.25, gimbalDeg: 20 },
            },
            {
                id: 'arm', type: 'manipulator_arm', parentId: 'torso', pos: [1.18, 0.38, 0.0], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'aero_titanium', paintSlot: 'primary',
                params: { upperLen: 1.22, foreLen: 1.35, bulk: 0.56, rateDeg: 155 },
            },
            {
                id: 'laser', type: 'pulse_laser', parentId: 'arm', pos: [0.32, -1.22, -1.35], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'primary', weaponGroup: 1,
                params: { apertureMm: 160, barrelLen: 2.1, beamMW: 24 },
            },
            {
                id: 'dorsal_ac', type: 'autocannon', parentId: 'torso', pos: [0.68, 1.25, 0.05], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'aero_titanium', paintSlot: 'frame', weaponGroup: 2,
                params: { caliberMm: 30, barrels: 4, barrelLen: 1.95, rof: 15 },
            },
            {
                id: 'cap', type: 'capacitor_bank', parentId: 'torso', pos: [0, 0.38, 1.05], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'secondary',
                params: { radius: 0.36, length: 1.25, powerMW: 46 },
            },
        ],
    },

    quad_bastion: {
        version: 1,
        id: 'quad_bastion',
        name: 'GL-4 Goliath Quad',
        notes: '76-ton four-legged arachnid mobile fortress. Wide terrain-conforming stance, 360° dual-railgun & howitzer turret, hover-boost.',
        livery: { preset: 'solaris' },
        parts: [
            {
                id: 'core', type: 'reactor_core', parentId: null, pos: [0, 0, 0], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'secondary',
                params: { width: 3.4, height: 1.35, length: 4.8, outputMW: 76, coolingMW: 42 },
            },
            {
                id: 'deck_armor', type: 'glacis_wedge', parentId: 'core', pos: [0, -0.32, -2.72], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'primary',
                params: { width: 3.1, length: 1.35, frontH: 0.32, rearH: 1.02, taper: 0.72, eraBlocks: 3 },
            },
            {
                id: 'cab', type: 'cockpit_canopy', parentId: 'core', pos: [0, 0.62, -2.05], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'primary',
                params: { width: 1.85, height: 0.85, length: 1.85, style: 'panoramic', noseDrop: 0.1 },
            },
            {
                id: 'leg_fore', type: 'arachnid_leg', parentId: 'core', pos: [1.65, -0.18, -1.65], rot: rot(0, 26, 0),
                mirror: true, matGrade: 'rha_steel', paintSlot: 'primary',
                params: { coxaLen: 0.82, femurLen: 2.35, tibiaLen: 2.85, spreadDeg: 42, bulk: 0.62, powerKW: 1200 },
            },
            {
                id: 'leg_aft', type: 'arachnid_leg', parentId: 'core', pos: [1.65, -0.18, 1.65], rot: rot(0, -26, 0),
                mirror: true, matGrade: 'rha_steel', paintSlot: 'primary',
                params: { coxaLen: 0.82, femurLen: 2.35, tibiaLen: 2.85, spreadDeg: 42, bulk: 0.62, powerKW: 1200 },
            },
            {
                id: 'turret', type: 'turret_ring', parentId: 'core', pos: [0, 0.68, 0.35], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'primary',
                params: { radius: 1.55, height: 0.72, bustleLen: 1.7, slewRateDeg: 72 },
            },
            {
                id: 'cradle', type: 'pitch_elevation', parentId: 'turret', pos: [0, 0.72, -0.72], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'frame',
                params: { width: 1.2, height: 0.8, minDeg: -10, maxDeg: 68, rateDeg: 52 },
            },
            {
                id: 'main_howitzer', type: 'howitzer_artillery', parentId: 'cradle', pos: [0, 0.56, -0.5], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'secondary', weaponGroup: 1,
                params: { caliberMm: 185, barrelLen: 5.8, brakeBaffles: 2 },
            },
            {
                id: 'cheek_rail', type: 'railgun', parentId: 'turret', pos: [1.55, 0.76, -0.25], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'aero_titanium', paintSlot: 'secondary', weaponGroup: 2,
                params: { railLen: 4.8, gapMm: 80, powerDrawMJ: 26 },
            },
            {
                id: 'jump', type: 'jump_jet', parentId: 'core', pos: [0, 0.15, 2.75], rot: [0, 0, 0, 1],
                matGrade: 'rha_steel', paintSlot: 'secondary',
                params: { thrustKN: 920, bells: 3, size: 0.85 },
            },
            {
                id: 'heatsink', type: 'heatsink_array', parentId: 'core', pos: [0, 0.78, 2.15], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'frame',
                params: { width: 1.65, height: 0.56, length: 1.35, finCount: 8, coolingMW: 34 },
            },
        ],
    },

    hover_lancer: {
        version: 1,
        id: 'hover_lancer',
        name: 'VX-7 Wraith Repulsor',
        notes: '38-ton high-speed ground-effect hover tank. Frictionless street skimming, 360° twin-railgun turret & dorsal vector boosters.',
        livery: { preset: 'arctic' },
        parts: [
            {
                id: 'core', type: 'reactor_core', parentId: null, pos: [0, 0, 0], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'secondary',
                params: { width: 2.8, height: 0.95, length: 5.4, outputMW: 86, coolingMW: 48 },
            },
            {
                id: 'prow', type: 'glacis_wedge', parentId: 'core', pos: [0, -0.45, -3.55], rot: [0, 0, 0, 1],
                matGrade: 'reactive_ceramic', paintSlot: 'primary',
                params: { width: 2.9, length: 2.2, frontH: 0.22, rearH: 0.92, taper: 0.58, eraBlocks: 3 },
            },
            {
                id: 'canopy', type: 'cockpit_canopy', parentId: 'core', pos: [0, 0.52, -2.15], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'primary',
                params: { width: 1.65, height: 0.68, length: 2.1, style: 'fighter', noseDrop: 0.28 },
            },
            {
                id: 'hover_f', type: 'hover_skirt', parentId: 'core', pos: [1.35, -0.52, -1.55], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'aero_titanium', paintSlot: 'secondary',
                params: { liftKN: 380, width: 1.25, length: 2.4, hoverHeight: 1.75 },
            },
            {
                id: 'hover_r', type: 'hover_skirt', parentId: 'core', pos: [1.45, -0.52, 1.45], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'aero_titanium', paintSlot: 'secondary',
                params: { liftKN: 380, width: 1.35, length: 2.4, hoverHeight: 1.75 },
            },
            {
                id: 'strake', type: 'aero_wing', parentId: 'core', pos: [1.42, 0.08, 0.85], rot: rot(0, 0, -6),
                mirror: true, matGrade: 'carbon_composite', paintSlot: 'accent',
                params: { span: 1.55, rootChord: 2.2, tipChord: 0.72, sweepDeg: 38, dihedralDeg: -6, thickness: 0.14 },
            },
            {
                id: 'main_jet', type: 'main_thruster', parentId: 'core', pos: [0.85, 0.0, 2.95], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'aero_titanium', paintSlot: 'frame',
                params: { thrustKN: 260, radius: 0.46, length: 1.45, gimbalDeg: 20 },
            },
            {
                id: 'turret', type: 'turret_ring', parentId: 'core', pos: [0, 0.48, 0.45], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'primary',
                params: { radius: 1.32, height: 0.56, bustleLen: 1.45, slewRateDeg: 95 },
            },
            {
                id: 'cradle', type: 'pitch_elevation', parentId: 'turret', pos: [0, 0.56, -0.62], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'frame',
                params: { width: 1.1, height: 0.65, minDeg: -10, maxDeg: 45, rateDeg: 75 },
            },
            {
                id: 'twin_rail', type: 'railgun', parentId: 'cradle', pos: [0.46, 0.45, -0.45], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'aero_titanium', paintSlot: 'primary', weaponGroup: 1,
                params: { railLen: 5.4, gapMm: 80, powerDrawMJ: 26 },
            },
            {
                id: 'side_laser', type: 'pulse_laser', parentId: 'turret', pos: [1.35, 0.62, -0.15], rot: [0, 0, 0, 1],
                mirror: true, matGrade: 'aero_titanium', paintSlot: 'secondary', weaponGroup: 2,
                params: { apertureMm: 140, barrelLen: 2.1, beamMW: 20 },
            },
            {
                id: 'cap', type: 'capacitor_bank', parentId: 'core', pos: [0, 0.12, 2.35], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'secondary',
                params: { radius: 0.38, length: 1.45, powerMW: 56 },
            },
        ],
    },
};

export const BLUEPRINT_ORDER = ['mosquito', 'wheeled_artillery', 'bulwark', 'lynx_striker', 'quad_bastion', 'hover_lancer'];

export function getStarterBlueprint(id) {
    const raw = RAW_BLUEPRINTS[id] || RAW_BLUEPRINTS.mosquito;
    return cloneBlueprint(raw);
}

export function listStarterBlueprints() {
    return BLUEPRINT_ORDER.map((id) => ({
        id,
        name: RAW_BLUEPRINTS[id].name,
        notes: RAW_BLUEPRINTS[id].notes,
    }));
}

export function createBlankBlueprint(name = 'New Custom Mech') {
    return cloneBlueprint({
        version: 1,
        id: 'custom_' + Date.now().toString(36),
        name,
        notes: 'Fresh core ready for custom engineering.',
        livery: { preset: 'vanguard' },
        parts: [
            {
                id: 'core', type: 'reactor_core', parentId: null, pos: [0, 0, 0], rot: [0, 0, 0, 1],
                matGrade: 'aero_titanium', paintSlot: 'primary',
                params: { width: 1.6, height: 1.2, length: 2.2, outputMW: 32, coolingMW: 18 },
            },
        ],
    });
}
