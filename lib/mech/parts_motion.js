// lib/mech/parts_motion.js — Ground locomotion (wheels, tracks, biped & arachnid legs, skids),
// flight propulsion (main thrusters, tilt-VTOL fans, jump jets, RCS, hover skirts) & joints/actuators.

import { MechGeo } from "./geo.js";
import { M, partPaint } from "./materials.js";

const sock = (id, label, kind, pos, normal, up = [0, 1, 0]) => ({ id, label, kind, pos, normal, up });
const boxCol = (center, half) => ({ center, half, rotation: [0, 0, 0, 1] });
const calcMass = (volM3, grade, fill = 0.28, baseKg = 10) => Math.max(baseKg, volM3 * grade.densityKgM3 * fill);

export const MOTION_PARTS = {
    // ── GROUND LOCOMOTION ───────────────────────────────────────────────────────
    wheel_assembly: {
        type: 'wheel_assembly',
        label: 'Heavy Suspension Wheel',
        cat: 'locomotion',
        summary: 'Independent wishbone suspension + hub motor + lugged tire. Configurable steer angle, spring rate, and drive torque.',
        defaultMat: 'rha_steel',
        defaultPaint: 'secondary',
        defaults: { radius: 0.78, width: 0.52, travel: 0.28, springHz: 4.2, steerDeg: 28, driven: true, powerKW: 420, lugs: 18 },
        schema: {
            radius: { label: 'Tire Radius', min: 0.35, max: 1.8, step: 0.05, unit: 'm' },
            width: { label: 'Tire Width', min: 0.2, max: 1.0, step: 0.04, unit: 'm' },
            travel: { label: 'Susp. Travel', min: 0.1, max: 0.65, step: 0.02, unit: 'm' },
            springHz: { label: 'Spring Hz', min: 1.8, max: 9.0, step: 0.2, unit: 'Hz' },
            steerDeg: { label: 'Steer Angle', min: -45, max: 45, step: 1, unit: '°' },
            driven: { label: 'Motor Driven' },
            powerKW: { label: 'Hub Motor', min: 40, max: 1500, step: 20, unit: 'kW' },
            lugs: { label: 'Tread Lugs', min: 10, max: 28, step: 2, unit: '' },
        },
        build(p, palette, matGrade, paintSlot, customHex, side = 1) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const s = side >= 0 ? 1 : -1;
            const r = p.radius, w = p.width;
            const axleOff = s * (w * 0.65 + 0.18);
            const drop = p.travel * 0.45;
            const massKg = Math.max(45, (Math.PI * r * r * w * 420) + (p.driven ? p.powerKW * 0.28 : 0));
            const buildGeo = () => {
                // Chassis-side wishbone & coilover shock strut
                const mount = new MechGeo();
                mount.cbox([s > 0 ? -0.1 : -0.22, -0.18, -0.26], [s > 0 ? 0.22 : 0.1, 0.26, 0.26], {
                    color: palette.frame, mat: M.CAST, bevel: 0.03,
                });
                mount.strut([0, 0.08, -0.16], [axleOff * 0.72, -drop, -0.06], r * 0.085, { color: palette.steel, mat: M.STEEL });
                mount.strut([0, 0.08, 0.16], [axleOff * 0.72, -drop, 0.06], r * 0.085, { color: palette.steel, mat: M.STEEL });
                mount.strut([s * 0.06, 0.28, 0], [axleOff * 0.62, -drop * 0.4, 0], r * 0.075, { color: palette.chrome, mat: M.CHROME });
                mount.strut([s * 0.06, 0.28, 0], [axleOff * 0.35, 0.04, 0], r * 0.11, { color: palette.accent, mat: M.PAINT });
                // Spinning wheel mesh centered at [0,0,0] in its own child frame
                const wheel = new MechGeo();
                wheel.luggedTire(r, w, p.lugs, Math.min(0.08, r * 0.075), {
                    tireColor: palette.rubber, rimColor: col, hubColor: palette.frame, axis: 'x',
                });
                return { bodyGeo: mount, subGeos: { wheel: { geo: wheel, pivot: [axleOff, -drop, 0] } } };
            };
            const xMin = Math.min(-0.15, axleOff - w * 0.55), xMax = Math.max(0.15, axleOff + w * 0.55);
            return {
                bounds: { min: [xMin, -drop - r, -r], max: [xMax, Math.max(0.3, -drop + r), r] },
                massKg,
                armorHp: massKg * 2.6 * grade.armorFactor,
                dragArea: r * w * 1.1,
                colliders: [boxCol([s * 0.12, 0, 0], [0.16, 0.22, 0.26])],
                sockets: [sock('mount', 'Axle Mount', 'loco', [0, 0, 0], [-s, 0, 0])],
                stats: {
                    locomotion: 'wheel',
                    wheelSpec: {
                        hubLocal: [axleOff, -drop, 0],
                        radius: r, width: w, travel: p.travel,
                        springHz: p.springHz,
                        steerRad: (p.steerDeg * Math.PI) / 180,
                        driven: !!p.driven,
                        powerKW: p.driven ? p.powerKW : 0,
                        side: s,
                    },
                    powerDrawMW: p.driven ? p.powerKW / 1000 : 0,
                },
                buildGeo,
            };
        },
    },

    track_pod: {
        type: 'track_pod',
        label: 'Armored Track Bogie',
        cat: 'locomotion',
        summary: 'Caterpillar track pod with multi-roller suspension, high traction, and differential skid steering.',
        defaultMat: 'rha_steel',
        defaultPaint: 'frame',
        defaults: { length: 4.2, height: 1.05, width: 0.72, rollers: 5, powerKW: 950 },
        schema: {
            length: { label: 'Track Length', min: 1.6, max: 7.5, step: 0.2, unit: 'm' },
            height: { label: 'Track Height', min: 0.55, max: 1.9, step: 0.05, unit: 'm' },
            width: { label: 'Track Width', min: 0.35, max: 1.4, step: 0.05, unit: 'm' },
            rollers: { label: 'Road Wheels', min: 3, max: 7, step: 1, unit: '' },
            powerKW: { label: 'Drive Power', min: 150, max: 3000, step: 50, unit: 'kW' },
        },
        build(p, palette, matGrade, paintSlot, customHex, side = 1) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const hl = p.length * 0.5, hh = p.height * 0.5, hw = p.width * 0.5;
            const vol = p.length * p.height * p.width * 0.65;
            const massKg = calcMass(vol, grade, 0.36, 480);
            const rWheel = hh * 0.72;
            const buildGeo = () => {
                const g = new MechGeo();
                // Armored upper track shroud & side skirt
                g.cbox([-hw * 1.08, -hh * 0.05, -hl * 0.96], [hw * 1.08, hh, hl * 0.96], { color: col, mat, bevel: 0.07 });
                // Upper & lower rubber-steel tread belt runs
                g.cbox([-hw, hh * 0.72, -hl * 0.88], [hw, hh * 0.92, hl * 0.88], { color: palette.rubber, mat: M.RUBBER, bevel: 0.02 });
                g.cbox([-hw, -hh, -hl * 0.78], [hw, -hh * 0.78, hl * 0.78], { color: palette.rubber, mat: M.RUBBER, bevel: 0.02 });
                // Drive sprocket (rear) and idler (front)
                g.cyl(hh * 0.86, -hw * 0.96, hw * 0.96, { at: [0, 0.08 * hh, -hl * 0.82], axis: 'x', color: palette.steel, mat: M.STEEL, segs: 16 });
                g.cyl(hh * 0.86, -hw * 0.96, hw * 0.96, { at: [0, 0.08 * hh, hl * 0.82], axis: 'x', color: palette.steel, mat: M.STEEL, segs: 16 });
                // Road wheels
                const nr = Math.max(3, Math.round(p.rollers));
                for (let k = 0; k < nr; k++) {
                    const z = -hl * 0.64 + (hl * 1.28) * (k / Math.max(1, nr - 1));
                    g.cyl(rWheel * 0.82, -hw * 0.92, hw * 0.92, { at: [0, -hh * 0.25, z], axis: 'x', color: palette.frame, mat: M.CAST, segs: 14 });
                }
                return { bodyGeo: g };
            };
            return {
                bounds: { min: [-hw * 1.08, -hh, -hl], max: [hw * 1.08, hh, hl] },
                massKg,
                armorHp: vol * 680 * grade.armorFactor,
                dragArea: p.width * p.height * 1.2,
                colliders: [boxCol([0, 0, 0], [hw, hh * 0.85, hl * 0.92])],
                sockets: [
                    sock('top', 'Deck Mount', 'loco', [0, hh, 0], [0, 1, 0], [0, 0, -1]),
                    sock('inner', 'Hull Side', 'loco', [-(side >= 0 ? 1 : -1) * hw, hh * 0.35, 0], [-(side >= 0 ? 1 : -1), 0, 0]),
                ],
                stats: {
                    locomotion: 'track',
                    trackSpec: { length: p.length, height: p.height, width: p.width, radius: rWheel, powerKW: p.powerKW, side: side >= 0 ? 1 : -1 },
                    powerDrawMW: p.powerKW / 1000,
                },
                buildGeo,
            };
        },
    },

    biped_leg: {
        type: 'biped_leg',
        label: 'Articulated Mech Leg',
        cat: 'locomotion',
        summary: 'Heavy plantigrade (Bulwark) or reverse-joint digitigrade (Lynx) mech leg with hydraulic actuators and IK gait.',
        defaultMat: 'rha_steel',
        defaultPaint: 'primary',
        defaults: { thighLen: 2.0, shinLen: 2.2, footLen: 1.6, footWidth: 1.05, bulk: 0.72, reverseJoint: false, powerKW: 1200 },
        schema: {
            thighLen: { label: 'Thigh Length', min: 0.7, max: 3.8, step: 0.1, unit: 'm' },
            shinLen: { label: 'Shin Length', min: 0.8, max: 4.2, step: 0.1, unit: 'm' },
            footLen: { label: 'Foot Length', min: 0.5, max: 3.0, step: 0.1, unit: 'm' },
            footWidth: { label: 'Foot Width', min: 0.35, max: 2.0, step: 0.05, unit: 'm' },
            bulk: { label: 'Armor Bulk', min: 0.3, max: 1.5, step: 0.05, unit: '' },
            reverseJoint: { label: 'Reverse Joint' },
            powerKW: { label: 'Actuator Power', min: 150, max: 4000, step: 50, unit: 'kW' },
        },
        build(p, palette, matGrade, paintSlot, customHex, side = 1) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const s = side >= 0 ? 1 : -1;
            const L1 = p.thighLen, L2 = p.shinLen, b = p.bulk;
            const totalH = (L1 + L2) * 0.92 + 0.32;
            const vol = (L1 + L2) * b * b * 0.55 + p.footLen * p.footWidth * 0.32;
            const massKg = calcMass(vol, grade, 0.30, 260);
            const buildGeo = () => {
                // Hip actuator housing at origin [0,0,0]
                const hip = new MechGeo();
                hip.cyl(b * 0.42, -b * 0.48, b * 0.48, { axis: 'x', color: palette.frame, mat: M.CAST, segs: 16 });
                hip.cbox([-b * 0.36, -b * 0.36, -b * 0.42], [b * 0.36, b * 0.36, b * 0.42], { color: palette.steel, mat: M.STEEL, bevel: 0.04 });

                // Upper thigh segment (origin at hip, extends down along -Y to -L1)
                const thigh = new MechGeo();
                // Dark inner structural femur frame
                thigh.taperBox({
                    y0: -L1, y1: 0,
                    bx: b * 0.30, bz: b * 0.34,
                    tx: b * 0.38, tz: b * 0.42,
                    bevel: b * 0.06, color: palette.frame, mat: M.CAST,
                });
                // Sculpted front armored thigh shell + outer hip skirt
                thigh.taperBox({
                    y0: -L1 * 0.88, y1: -L1 * 0.04,
                    bx: b * 0.44, bz: b * 0.34,
                    tx: b * 0.56, tz: b * 0.48,
                    at: [0, 0, -b * 0.18], bevel: b * 0.07, color: col, mat,
                });
                thigh.cbox([s > 0 ? b * 0.32 : -b * 0.62, -L1 * 0.82, -b * 0.42], [s > 0 ? b * 0.62 : -b * 0.32, -L1 * 0.08, b * 0.36], {
                    color: palette.secondary, mat: M.PAINT, bevel: 0.045,
                });
                // Twin rear hydraulic pistons + heavy knee drum
                for (const px of [-b * 0.22, b * 0.22]) {
                    thigh.strut([px, -L1 * 0.10, b * 0.42], [px, -L1 * 0.86, b * 0.36], b * 0.065, { color: palette.chrome, mat: M.CHROME });
                }
                thigh.cyl(b * 0.36, -b * 0.54, b * 0.54, { at: [0, -L1, 0], axis: 'x', color: palette.steel, mat: M.STEEL, segs: 16 });
                thigh.boltCircle(b * 0.24, 6, s * b * 0.54, b * 0.045, { at: [0, -L1, 0], axis: 'x' });

                // Lower shin / greave segment (origin at knee, extends down along -Y to -L2)
                const shin = new MechGeo();
                shin.taperBox({
                    y0: -L2, y1: 0,
                    bx: b * 0.30, bz: b * 0.34,
                    tx: b * 0.42, tz: b * 0.46,
                    bevel: b * 0.06, color: palette.frame, mat: M.CAST,
                });
                // Sculpted knee armor shield protruding forward/up
                shin.taperBox({
                    y0: -b * 0.32, y1: b * 0.44,
                    bx: b * 0.48, bz: b * 0.28,
                    tx: b * 0.36, tz: b * 0.18,
                    at: [0, 0, -b * 0.44], bevel: 0.05, color: palette.secondary, mat: M.PAINT,
                });
                // Flared armored front greave & side calf thrusters/armor skirts
                shin.taperBox({
                    y0: -L2 * 0.90, y1: -b * 0.14,
                    bx: b * 0.52, bz: b * 0.30,
                    tx: b * 0.44, tz: b * 0.26,
                    at: [0, 0, -b * 0.36], bevel: 0.055, color: col, mat,
                });
                shin.taperBox({
                    y0: -L2 * 0.84, y1: -L2 * 0.18,
                    bx: b * 0.18, bz: b * 0.42,
                    tx: b * 0.14, tz: b * 0.32,
                    at: [s * b * 0.48, 0, -b * 0.06], bevel: 0.035, color: palette.secondary, mat: M.PAINT,
                });
                shin.cbox([-b * 0.30, -L2 * 0.58, -b * 0.68], [b * 0.30, -L2 * 0.38, -b * 0.52], {
                    color: palette.accent, mat: M.PAINT, bevel: 0.02,
                });
                // Calf hydraulic actuators + ankle ball drum
                for (const px of [-b * 0.22, b * 0.22]) {
                    shin.strut([px, -L2 * 0.08, b * 0.42], [px, -L2 * 0.92, b * 0.34], b * 0.065, { color: palette.chrome, mat: M.CHROME });
                }
                shin.cyl(b * 0.28, -b * 0.46, b * 0.46, { at: [0, -L2, 0], axis: 'x', color: palette.steel, mat: M.STEEL, segs: 14 });

                // Armored foot with articulated twin front toes & heel spur (origin at ankle)
                const foot = new MechGeo();
                const fw = p.footWidth * 0.5, fl = p.footLen * 0.5;
                foot.cbox([-fw * 0.72, -0.28, -fl * 0.38], [fw * 0.72, 0.04, fl * 0.68], { color: palette.frame, mat: M.CAST, bevel: 0.04 });
                // Twin splayed front toe armor pads
                for (const tx of [-0.52, 0.52]) {
                    foot.taperBox({
                        y0: -0.32, y1: -0.02,
                        bx: fw * 0.44, bz: fl * 0.46,
                        tx: fw * 0.34, tz: fl * 0.34,
                        at: [tx * fw, 0, -fl * 0.62], bevel: 0.03, color: col, mat,
                    });
                }
                // Rear stabilizer heel claw
                foot.cbox([-fw * 0.42, -0.32, fl * 0.55], [fw * 0.42, -0.08, fl * 0.98], { color: palette.secondary, mat: M.PAINT, bevel: 0.03 });
                return {
                    bodyGeo: hip,
                    subGeos: {
                        thigh: { geo: thigh, pivot: [0, 0, 0] },
                        shin: { geo: shin, pivot: [0, -L1, 0] },
                        foot: { geo: foot, pivot: [0, -L1 - L2, 0] },
                    },
                };
            };
            const halfW = Math.max(b * 0.65, p.footWidth * 0.55);
            return {
                bounds: { min: [-halfW, -totalH, -p.footLen * 0.65], max: [halfW, b * 0.42, p.footLen * 0.55] },
                massKg,
                armorHp: vol * 520 * grade.armorFactor,
                dragArea: (L1 + L2) * b * 0.55,
                colliders: [boxCol([0, -totalH * 0.45, 0], [b * 0.48, totalH * 0.45, b * 0.52])],
                sockets: [
                    sock('hip', 'Hip Joint', 'loco', [0, 0, 0], [0, 1, 0], [0, 0, -1]),
                    sock('thigh_outer', 'Thigh Hardpoint', 'weapon', [s * b * 0.56, -L1 * 0.45, 0], [s, 0, 0]),
                ],
                stats: {
                    locomotion: 'biped_leg',
                    legSpec: {
                        kind: 'biped', thighLen: L1, shinLen: L2, standHeight: totalH,
                        reverseJoint: !!p.reverseJoint, powerKW: p.powerKW, side: s, footOffset: 0.32,
                    },
                    powerDrawMW: p.powerKW / 1000,
                },
                buildGeo,
            };
        },
    },

    arachnid_leg: {
        type: 'arachnid_leg',
        label: 'Arachnid / Quad Leg',
        cat: 'locomotion',
        summary: 'Splayed multi-segment spider/quadruped leg for ultra-stable artillery walkers & heavy bastions.',
        defaultMat: 'rha_steel',
        defaultPaint: 'secondary',
        defaults: { coxaLen: 0.75, femurLen: 2.1, tibiaLen: 2.6, spreadDeg: 40, bulk: 0.52, powerKW: 900 },
        schema: {
            coxaLen: { label: 'Coxa Out', min: 0.3, max: 1.8, step: 0.05, unit: 'm' },
            femurLen: { label: 'Femur Len', min: 0.8, max: 4.0, step: 0.1, unit: 'm' },
            tibiaLen: { label: 'Tibia Len', min: 1.0, max: 4.8, step: 0.1, unit: 'm' },
            spreadDeg: { label: 'Stance Angle', min: 15, max: 70, step: 2, unit: '°' },
            bulk: { label: 'Armor Bulk', min: 0.22, max: 1.1, step: 0.04, unit: '' },
            powerKW: { label: 'Actuator Power', min: 100, max: 3000, step: 50, unit: 'kW' },
        },
        build(p, palette, matGrade, paintSlot, customHex, side = 1) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const s = side >= 0 ? 1 : -1;
            const b = p.bulk;
            const reachOut = p.coxaLen + p.femurLen * 0.78 + p.tibiaLen * 0.28;
            const dropH = p.tibiaLen * 0.84;
            const vol = (p.coxaLen + p.femurLen + p.tibiaLen) * b * b * 0.45;
            const massKg = calcMass(vol, grade, 0.30, 190);
            const buildGeo = () => {
                const hip = new MechGeo();
                hip.cyl(b * 0.44, -b * 0.42, b * 0.42, { axis: 'y', color: palette.frame, mat: M.CAST, segs: 14 });
                hip.cbox([s > 0 ? 0 : -p.coxaLen, -b * 0.32, -b * 0.32], [s > 0 ? p.coxaLen : 0, b * 0.32, b * 0.32], {
                    color: palette.steel, mat: M.STEEL, bevel: 0.04,
                });
                // Femur extends along local +X (or -X) from [s*coxaLen, 0, 0]
                const femur = new MechGeo();
                const fx0 = s > 0 ? 0 : -p.femurLen, fx1 = s > 0 ? p.femurLen : 0;
                femur.cbox([fx0, -b * 0.34, -b * 0.38], [fx1, b * 0.42, b * 0.38], {
                    color: palette.frame, mat: M.CAST, bevel: b * 0.08,
                });
                // Armored upper femur carapace shield
                femur.cbox([s > 0 ? p.femurLen * 0.12 : -p.femurLen * 0.92, b * 0.12, -b * 0.46], [s > 0 ? p.femurLen * 0.92 : -p.femurLen * 0.12, b * 0.56, b * 0.46], {
                    color: col, mat, bevel: b * 0.08,
                });
                femur.strut([s * p.femurLen * 0.12, -b * 0.44, 0], [s * p.femurLen * 0.88, -b * 0.32, 0], b * 0.095, {
                    color: palette.chrome, mat: M.CHROME,
                });
                femur.cyl(b * 0.42, -b * 0.52, b * 0.52, { at: [s * p.femurLen, 0, 0], axis: 'z', color: palette.steel, mat: M.STEEL, segs: 16 });

                // Heavy armored tibia leg extending down along -Y to -tibiaLen
                const tibia = new MechGeo();
                tibia.taperBox({
                    y0: -p.tibiaLen, y1: 0,
                    bx: b * 0.28, bz: b * 0.30,
                    tx: b * 0.48, tz: b * 0.50,
                    bevel: b * 0.07, color: palette.frame, mat: M.CAST,
                });
                // Outer knee shield + flared greave carapace
                tibia.taperBox({
                    y0: -p.tibiaLen * 0.78, y1: b * 0.34,
                    bx: b * 0.34, bz: b * 0.46,
                    tx: b * 0.48, tz: b * 0.56,
                    at: [s * b * 0.22, 0, 0], bevel: 0.055, color: col, mat,
                });
                tibia.strut([-s * b * 0.34, -p.tibiaLen * 0.08, 0], [-s * b * 0.24, -p.tibiaLen * 0.82, 0], b * 0.085, {
                    color: palette.chrome, mat: M.CHROME,
                });
                // Broad armored ground foot pad with triple hydraulic cleats
                tibia.cyl(b * 0.62, -p.tibiaLen - 0.18, -p.tibiaLen + 0.06, { axis: 'y', color: palette.rubber, mat: M.RUBBER, segs: 14 });
                tibia.cyl(b * 0.52, -p.tibiaLen - 0.04, -p.tibiaLen + 0.14, { axis: 'y', color: palette.steel, mat: M.STEEL, segs: 14 });
                return {
                    bodyGeo: hip,
                    subGeos: {
                        thigh: { geo: femur, pivot: [s * p.coxaLen, 0, 0] },
                        shin: { geo: tibia, pivot: [s * (p.coxaLen + p.femurLen * 0.85), p.femurLen * 0.45, 0] },
                    },
                };
            };
            const xMin = Math.min(-b * 0.5, s * reachOut), xMax = Math.max(b * 0.5, s * reachOut);
            return {
                bounds: { min: [xMin, -dropH - 0.14, -b * 0.6], max: [xMax, p.femurLen * 0.55, b * 0.6] },
                massKg,
                armorHp: vol * 480 * grade.armorFactor,
                dragArea: (p.femurLen + p.tibiaLen) * b * 0.4,
                colliders: [boxCol([s * reachOut * 0.45, -dropH * 0.35, 0], [reachOut * 0.35, dropH * 0.4, b * 0.45])],
                sockets: [sock('hip', 'Coxa Mount', 'loco', [0, 0, 0], [-s, 0, 0])],
                stats: {
                    locomotion: 'arachnid_leg',
                    legSpec: {
                        kind: 'arachnid', coxaLen: p.coxaLen, thighLen: p.femurLen, shinLen: p.tibiaLen,
                        reachOut, standHeight: dropH + 0.14, powerKW: p.powerKW, side: s, footOffset: 0.14,
                    },
                    powerDrawMW: p.powerKW / 1000,
                },
                buildGeo,
            };
        },
    },

    landing_skid: {
        type: 'landing_skid',
        label: 'VTOL Landing Skid',
        cat: 'locomotion',
        summary: 'Shock-absorbing tubular landing skid for Mosquito VTOL interceptors & light airframes.',
        defaultMat: 'aero_titanium',
        defaultPaint: 'frame',
        defaults: { length: 2.4, strutHeight: 0.72, tubeR: 0.055 },
        schema: {
            length: { label: 'Skid Length', min: 0.9, max: 5.5, step: 0.1, unit: 'm' },
            strutHeight: { label: 'Clearance', min: 0.3, max: 1.8, step: 0.05, unit: 'm' },
            tubeR: { label: 'Tube Radius', min: 0.025, max: 0.14, step: 0.005, unit: 'm' },
        },
        build(p, palette, matGrade, paintSlot, customHex, side = 1) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const hl = p.length * 0.5, h = p.strutHeight, r = p.tubeR;
            const s = side >= 0 ? 1 : -1;
            const out = s * h * 0.32;
            const massKg = calcMass(p.length * Math.PI * r * r * 2.5, grade, 0.9, 14);
            const buildGeo = () => {
                const g = new MechGeo();
                // Main skid runner with upturned front ski tip
                g.tube([[out, -h + 0.16, -hl * 1.08], [out, -h, -hl * 0.85], [out, -h, hl * 0.95]], r, { color: col, mat, segs: 10 });
                // Fore and aft angled shock struts
                g.strut([0, 0, -hl * 0.48], [out, -h, -hl * 0.48], r * 0.85, { color: palette.steel, mat: M.STEEL });
                g.strut([0, 0, hl * 0.48], [out, -h, hl * 0.48], r * 0.85, { color: palette.steel, mat: M.STEEL });
                // Skid rubber foot pads
                g.cbox([out - r * 1.4, -h - r * 1.1, -hl * 0.72], [out + r * 1.4, -h, hl * 0.78], { color: palette.rubber, mat: M.RUBBER, bevel: 0.01 });
                return { bodyGeo: g };
            };
            const xMin = Math.min(-0.1, out - r * 1.5), xMax = Math.max(0.1, out + r * 1.5);
            return {
                bounds: { min: [xMin, -h - r * 1.1, -hl * 1.1], max: [xMax, 0.05, hl] },
                massKg,
                armorHp: massKg * 2.4 * grade.armorFactor,
                dragArea: p.length * r * 1.2,
                colliders: [boxCol([out * 0.6, -h * 0.55, 0], [Math.abs(out) * 0.5 + 0.1, h * 0.5, hl * 0.9])],
                sockets: [sock('mount', 'Airframe Mount', 'loco', [0, 0, 0], [0, 1, 0], [0, 0, -1])],
                stats: { locomotion: 'skid', skidSpec: { clearance: h + r * 1.1, length: p.length } },
                buildGeo,
            };
        },
    },

    // ── FLIGHT & PROPULSION ─────────────────────────────────────────────────────
    main_thruster: {
        type: 'main_thruster',
        label: 'Main Vector Thruster',
        cat: 'propulsion',
        summary: 'High-thrust gimballed afterburner bell nozzle. Primary forward cruise and boost propulsion.',
        defaultMat: 'aero_titanium',
        defaultPaint: 'frame',
        defaults: { thrustKN: 140, radius: 0.48, length: 1.35, gimbalDeg: 18 },
        schema: {
            thrustKN: { label: 'Thrust', min: 15, max: 1200, step: 15, unit: 'kN' },
            radius: { label: 'Nozzle R', min: 0.18, max: 1.4, step: 0.04, unit: 'm' },
            length: { label: 'Length', min: 0.45, max: 3.0, step: 0.05, unit: 'm' },
            gimbalDeg: { label: 'Gimbal', min: 0, max: 30, step: 2, unit: '°' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const r = p.radius, len = p.length;
            const vol = Math.PI * r * r * len * 0.6;
            const massKg = calcMass(vol, grade, 0.24, 32) + p.thrustKN * 1.2;
            const buildGeo = () => {
                const g = new MechGeo();
                // Fore turbine shroud (z: -len*0.4 .. len*0.15)
                g.cyl(r * 0.94, -len * 0.42, len * 0.14, { axis: 'z', color: col, mat, segs: 20 });
                // Exhaust nozzle bell facing +Z (thrust pushes -Z forward)
                g.lathe([
                    [r * 0.65, len * 0.10], [r * 0.85, len * 0.14], [r * 0.72, len * 0.34],
                    [r * 1.02, len * 0.96], [r * 0.92, len * 1.0], [r * 0.62, len * 0.38], [0, len * 0.26],
                ], { axis: 'z', color: palette.steel, mat: M.STEEL, segs: 20, chamfer: r * 0.04 });
                // Glowing plasma combustion throat
                g.cyl(r * 0.60, len * 0.22, len * 0.44, { axis: 'z', color: palette.glow, mat: M.GLOW, segs: 16 });
                // Gimbal actuators
                for (let k = 0; k < 4; k++) {
                    const a = (k / 4) * Math.PI * 2 + Math.PI * 0.25;
                    g.strut([Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9, len * 0.05], [Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84, len * 0.56], r * 0.06, {
                        color: palette.chrome, mat: M.CHROME,
                    });
                }
                return { bodyGeo: g };
            };
            return {
                bounds: { min: [-r * 1.04, -r * 1.04, -len * 0.42], max: [r * 1.04, r * 1.04, len] },
                massKg,
                armorHp: vol * 240 * grade.armorFactor,
                dragArea: Math.PI * r * r * 0.75,
                colliders: [boxCol([0, 0, len * 0.25], [r * 0.95, r * 0.95, len * 0.7])],
                sockets: [sock('mount', 'Engine Mount', 'prop', [0, 0, -len * 0.42], [0, 0, -1])],
                stats: {
                    thruster: {
                        kind: 'main',
                        thrustN: p.thrustKN * 1000,
                        dir: [0, 0, -1],
                        nozzlePos: [0, 0, len],
                        gimbalRad: (p.gimbalDeg * Math.PI) / 180,
                        radius: r,
                    },
                    powerDrawMW: p.thrustKN * 0.018,
                    heatMW: p.thrustKN * 0.03,
                },
                buildGeo,
            };
        },
    },

    vtol_lift_fan: {
        type: 'vtol_lift_fan',
        label: 'VTOL Tilt-Lift Fan',
        cat: 'propulsion',
        summary: 'Shrouded ducted lift-fan with high hover efficiency. Auto-tilts between vertical hover and forward cruise.',
        defaultMat: 'carbon_composite',
        defaultPaint: 'secondary',
        defaults: { thrustKN: 85, radius: 0.72, thickness: 0.34, tiltDeg: 55, blades: 7 },
        schema: {
            thrustKN: { label: 'Lift Thrust', min: 15, max: 900, step: 10, unit: 'kN' },
            radius: { label: 'Duct Radius', min: 0.35, max: 2.0, step: 0.05, unit: 'm' },
            thickness: { label: 'Shroud Depth', min: 0.18, max: 0.75, step: 0.03, unit: 'm' },
            tiltDeg: { label: 'Vector Tilt', min: 0, max: 75, step: 5, unit: '°' },
            blades: { label: 'Fan Blades', min: 4, max: 10, step: 1, unit: '' },
        },
        build(p, palette, matGrade, paintSlot, customHex, side = 1) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const r = p.radius, ht = p.thickness * 0.5, s = side >= 0 ? 1 : -1;
            const vol = Math.PI * r * r * p.thickness * 0.42;
            const massKg = calcMass(vol, grade, 0.22, 24) + p.thrustKN * 1.1;
            const buildGeo = () => {
                // Shroud ring + tilt trunnion nacelle
                const shroud = new MechGeo();
                shroud.lathe([
                    [r * 0.86, -ht], [r * 1.04, -ht * 0.85], [r * 1.08, 0],
                    [r * 1.04, ht * 0.85], [r * 0.88, ht], [r * 0.84, ht * 0.65],
                    [r * 0.82, -ht * 0.65], [r * 0.86, -ht],
                ], { axis: 'y', color: col, mat, segs: 24, chamfer: 0.03 });
                // Support spider vanes & glowing thrust ring
                for (let k = 0; k < 3; k++) {
                    const a = (k / 3) * Math.PI * 2;
                    shroud.strut([0, -ht * 0.45, 0], [Math.cos(a) * r * 0.86, -ht * 0.45, Math.sin(a) * r * 0.86], r * 0.05, {
                        color: palette.frame, mat: M.CAST,
                    });
                }
                shroud.cyl(r * 0.24, -ht * 0.72, ht * 0.72, { axis: 'y', color: palette.steel, mat: M.STEEL, segs: 12 });
                shroud.cyl(r * 0.84, -ht * 0.92, -ht * 0.72, { axis: 'y', color: palette.glow, mat: M.GLOW, segs: 20 });
                // Spinning rotor sub-mesh
                const rotor = new MechGeo();
                const nb = Math.max(4, Math.round(p.blades));
                for (let k = 0; k < nb; k++) {
                    const a = (k / nb) * Math.PI * 2;
                    const ca = Math.cos(a), sa = Math.sin(a);
                    const px = -sa * r * 0.09, pz = ca * r * 0.09;
                    const inner = [ca * r * 0.22, 0, sa * r * 0.22];
                    const outer = [ca * r * 0.80, 0, sa * r * 0.80];
                    rotor.quad(
                        [inner[0] - px, -0.025, inner[2] - pz], [outer[0] - px * 1.2, -0.02, outer[2] - pz * 1.2],
                        [outer[0] + px * 1.2, 0.025, outer[2] + pz * 1.2], [inner[0] + px, 0.03, inner[2] + pz],
                        palette.alu || palette.steel, M.ALU, 0.4,
                    );
                }
                return { bodyGeo: shroud, subGeos: { rotor: { geo: rotor, pivot: [0, 0, 0] } } };
            };
            return {
                bounds: { min: [-r * 1.08, -ht, -r * 1.08], max: [r * 1.08, ht, r * 1.08] },
                massKg,
                armorHp: vol * 210 * grade.armorFactor,
                dragArea: r * 2 * p.thickness * 0.8,
                colliders: [boxCol([0, 0, 0], [r, ht, r])],
                sockets: [
                    sock('inboard', 'Nacelle Strut', 'prop', [-s * r * 1.06, 0, 0], [-s, 0, 0]),
                    sock('top', 'Top Mount', 'prop', [0, ht, 0], [0, 1, 0], [0, 0, -1]),
                ],
                stats: {
                    thruster: {
                        kind: 'vtol',
                        thrustN: p.thrustKN * 1000,
                        dir: [0, 1, 0],
                        nozzlePos: [0, -ht, 0],
                        tiltRad: (p.tiltDeg * Math.PI) / 180,
                        radius: r * 0.85,
                    },
                    powerDrawMW: p.thrustKN * 0.015,
                    heatMW: p.thrustKN * 0.014,
                },
                buildGeo,
            };
        },
    },

    jump_jet: {
        type: 'jump_jet',
        label: 'Heavy Jump-Jet Pack',
        cat: 'propulsion',
        summary: 'High-impulse vertical/angled burst nozzles enabling heavy Bulwark leaps, dodge dashes, and hard landings.',
        defaultMat: 'rha_steel',
        defaultPaint: 'secondary',
        defaults: { thrustKN: 520, bells: 2, size: 0.72 },
        schema: {
            thrustKN: { label: 'Burst Thrust', min: 40, max: 2200, step: 20, unit: 'kN' },
            bells: { label: 'Nozzles', min: 1, max: 4, step: 1, unit: '' },
            size: { label: 'Housing Size', min: 0.3, max: 1.5, step: 0.05, unit: 'm' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const s = p.size, nb = Math.max(1, Math.round(p.bells));
            const hw = s * (0.45 + nb * 0.28), hh = s * 0.85, hd = s * 0.52;
            const vol = hw * 2 * hh * 2 * hd * 2 * 0.6;
            const massKg = calcMass(vol, grade, 0.24, 95) + p.thrustKN * 0.85;
            const buildGeo = () => {
                const g = new MechGeo();
                g.taperBox({ y0: -hh * 0.45, y1: hh, bx: hw, bz: hd, tx: hw * 0.82, tz: hd * 0.82, bevel: 0.06, color: col, mat });
                g.cbox([-hw * 0.75, hh * 0.55, -hd * 0.2], [hw * 0.75, hh * 0.88, hd * 0.92], { color: palette.accent, mat: M.PAINT, bevel: 0.02 });
                const rBell = Math.min(hd * 0.62, (hw * 1.5) / Math.max(1.5, nb));
                for (let k = 0; k < nb; k++) {
                    const x = nb === 1 ? 0 : -hw * 0.62 + (hw * 1.24) * (k / (nb - 1));
                    g.lathe([
                        [rBell * 0.55, -hh * 0.4], [rBell * 0.85, -hh * 0.55], [rBell * 1.05, -hh * 1.18],
                        [rBell * 0.92, -hh * 1.22], [rBell * 0.55, -hh * 0.55], [0, -hh * 0.48],
                    ], { at: [x, 0, hd * 0.15], axis: 'y', color: palette.steel, mat: M.STEEL, segs: 16 });
                    g.cyl(rBell * 0.58, -hh * 0.85, -hh * 0.48, { at: [x, 0, hd * 0.15], axis: 'y', color: palette.glow, mat: M.GLOW, segs: 14 });
                }
                return { bodyGeo: g };
            };
            return {
                bounds: { min: [-hw, -hh * 1.22, -hd], max: [hw, hh, hd] },
                massKg,
                armorHp: vol * 340 * grade.armorFactor,
                dragArea: hw * 2 * hh * 1.5,
                colliders: [boxCol([0, hh * 0.2, 0], [hw, hh * 0.8, hd])],
                sockets: [
                    sock('front', 'Back Mount', 'prop', [0, 0, -hd], [0, 0, -1]),
                    sock('top', 'Pack Top', 'weapon', [0, hh, 0], [0, 1, 0], [0, 0, -1]),
                ],
                stats: {
                    thruster: {
                        kind: 'jump',
                        thrustN: p.thrustKN * 1000,
                        dir: [0, 0.94, -0.34],
                        nozzlePos: [0, -hh * 1.2, hd * 0.15],
                        radius: s * 0.45,
                    },
                    powerDrawMW: p.thrustKN * 0.012,
                    heatMW: p.thrustKN * 0.045,
                },
                buildGeo,
            };
        },
    },

    rcs_vernier: {
        type: 'rcs_vernier',
        label: 'RCS Vernier Cluster',
        cat: 'propulsion',
        summary: '4-way reaction control thruster block providing razor-sharp pitch, yaw, roll, and strafe stabilization.',
        defaultMat: 'aero_titanium',
        defaultPaint: 'frame',
        defaults: { torqueKNm: 120, size: 0.34 },
        schema: {
            torqueKNm: { label: 'Control Torque', min: 10, max: 600, step: 10, unit: 'kN·m' },
            size: { label: 'Cluster Size', min: 0.16, max: 0.75, step: 0.03, unit: 'm' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const s = p.size;
            const massKg = calcMass(s * s * s, grade, 0.35, 8) + p.torqueKNm * 0.22;
            const buildGeo = () => {
                const g = new MechGeo();
                g.cbox([-s * 0.5, -s * 0.45, -s * 0.5], [s * 0.5, s * 0.45, s * 0.5], { color: col, mat, bevel: s * 0.12 });
                for (const ax of ['y', '-y', 'z', '-z']) {
                    g.cyl(s * 0.22, s * 0.42, s * 0.72, { axis: ax, color: palette.steel, mat: M.STEEL, segs: 10 });
                }
                g.cbox([-s * 0.24, -s * 0.12, -s * 0.54], [s * 0.24, s * 0.12, s * 0.54], { color: palette.glow, mat: M.GLOW, bevel: 0.005 });
                return { bodyGeo: g };
            };
            return {
                bounds: { min: [-s * 0.55, -s * 0.72, -s * 0.72], max: [s * 0.55, s * 0.72, s * 0.72] },
                massKg,
                armorHp: massKg * 2.0 * grade.armorFactor,
                dragArea: s * s * 0.8,
                colliders: [boxCol([0, 0, 0], [s * 0.5, s * 0.5, s * 0.5])],
                sockets: [sock('base', 'Mount', 'prop', [0, 0, 0], [-1, 0, 0])],
                stats: {
                    thruster: { kind: 'rcs', thrustN: p.torqueKNm * 280, dir: [0, 1, 0], nozzlePos: [0, 0, 0], radius: s * 0.22 },
                    gyroTorqueNm: p.torqueKNm * 1000,
                    powerDrawMW: 0.3 + p.torqueKNm * 0.004,
                },
                buildGeo,
            };
        },
    },

    hover_skirt: {
        type: 'hover_skirt',
        label: 'Ground-Effect Repulsor',
        cat: 'propulsion',
        summary: 'High-efficiency repulsor cushion pad for fast frictionless street skimming over urban terrain.',
        defaultMat: 'aero_titanium',
        defaultPaint: 'secondary',
        defaults: { liftKN: 340, width: 1.4, length: 2.2, hoverHeight: 1.6 },
        schema: {
            liftKN: { label: 'Repulsor Lift', min: 30, max: 1800, step: 20, unit: 'kN' },
            width: { label: 'Width', min: 0.6, max: 3.6, step: 0.1, unit: 'm' },
            length: { label: 'Length', min: 0.8, max: 5.0, step: 0.1, unit: 'm' },
            hoverHeight: { label: 'Hover Alt', min: 0.6, max: 4.0, step: 0.1, unit: 'm' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const hw = p.width * 0.5, hl = p.length * 0.5, hh = 0.28;
            const vol = p.width * p.length * hh * 2;
            const massKg = calcMass(vol, grade, 0.24, 55) + p.liftKN * 0.45;
            const buildGeo = () => {
                const g = new MechGeo();
                g.taperBox({ y0: -hh, y1: hh, bx: hw, bz: hl, tx: hw * 0.86, tz: hl * 0.88, bevel: 0.05, color: col, mat });
                g.cbox([-hw * 0.82, -hh * 1.12, -hl * 0.84], [hw * 0.82, -hh * 0.72, hl * 0.84], { color: palette.glow, mat: M.GLOW, bevel: 0.01 });
                return { bodyGeo: g };
            };
            return {
                bounds: { min: [-hw, -hh * 1.12, -hl], max: [hw, hh, hl] },
                massKg,
                armorHp: vol * 310 * grade.armorFactor,
                dragArea: p.width * hh * 1.5,
                colliders: [boxCol([0, 0, 0], [hw, hh, hl])],
                sockets: [sock('top', 'Hull Mount', 'loco', [0, hh, 0], [0, 1, 0], [0, 0, -1])],
                stats: {
                    locomotion: 'hover',
                    thruster: { kind: 'hover', thrustN: p.liftKN * 1000, hoverHeight: p.hoverHeight, dir: [0, 1, 0], nozzlePos: [0, -hh, 0], radius: Math.min(hw, hl) },
                    powerDrawMW: p.liftKN * 0.01,
                },
                buildGeo,
            };
        },
    },

    // ── ARTICULATION & ACTUATORS ────────────────────────────────────────────────
    yaw_slew: {
        type: 'yaw_slew',
        label: 'Yaw Slew Bearing',
        cat: 'joint',
        summary: 'Compact powered azimuth rotary joint for waist twist, radar pedestals, or gun mounts.',
        defaultMat: 'rha_steel',
        defaultPaint: 'frame',
        defaults: { radius: 0.68, height: 0.34, limitDeg: 180, rateDeg: 110 },
        schema: {
            radius: { label: 'Radius', min: 0.25, max: 2.0, step: 0.05, unit: 'm' },
            height: { label: 'Height', min: 0.14, max: 0.9, step: 0.02, unit: 'm' },
            limitDeg: { label: 'Max Sweep', min: 30, max: 360, step: 10, unit: '°' },
            rateDeg: { label: 'Slew Speed', min: 20, max: 240, step: 10, unit: '°/s' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const r = p.radius, h = p.height;
            const vol = Math.PI * r * r * h;
            const massKg = calcMass(vol, grade, 0.45, 40);
            const buildGeo = () => {
                const base = new MechGeo();
                base.cyl(r, 0, h * 0.48, { axis: 'y', color: col, mat, segs: 20 });
                const rot = new MechGeo();
                rot.cyl(r * 0.88, h * 0.48, h, { axis: 'y', color: palette.steel, mat: M.STEEL, segs: 20 });
                rot.boltCircle(r * 0.76, 10, h, r * 0.05, { axis: 'y' });
                return { bodyGeo: base, subGeos: { yaw: { geo: rot, pivot: [0, 0, 0] } } };
            };
            return {
                bounds: { min: [-r, 0, -r], max: [r, h, r] },
                massKg,
                armorHp: vol * 480 * grade.armorFactor,
                dragArea: r * 2 * h,
                colliders: [boxCol([0, h * 0.5, 0], [r, h * 0.5, r])],
                sockets: [
                    sock('base', 'Base', 'joint', [0, 0, 0], [0, -1, 0], [0, 0, -1]),
                    sock('top', 'Rotating Deck', 'turret', [0, h, 0], [0, 1, 0], [0, 0, -1]),
                ],
                stats: { jointKind: 'yaw_turret', slewRateRad: (p.rateDeg * Math.PI) / 180, limitRad: (p.limitDeg * Math.PI) / 180, powerDrawMW: 0.35 },
                buildGeo,
            };
        },
    },

    pitch_elevation: {
        type: 'pitch_elevation',
        label: 'Artillery Elevation Cradle',
        cat: 'joint',
        summary: 'High-torque trunnion elevation cradle allowing -12° to +75° artillery barrel pitch.',
        defaultMat: 'rha_steel',
        defaultPaint: 'frame',
        defaults: { width: 1.05, height: 0.78, minDeg: -10, maxDeg: 72, rateDeg: 55 },
        schema: {
            width: { label: 'Cradle Width', min: 0.4, max: 2.4, step: 0.05, unit: 'm' },
            height: { label: 'Trunnion H', min: 0.3, max: 1.8, step: 0.05, unit: 'm' },
            minDeg: { label: 'Depression', min: -35, max: 0, step: 2, unit: '°' },
            maxDeg: { label: 'Elevation', min: 15, max: 82, step: 2, unit: '°' },
            rateDeg: { label: 'Pitch Speed', min: 15, max: 160, step: 5, unit: '°/s' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const hw = p.width * 0.5, h = p.height;
            const vol = p.width * h * h * 0.55;
            const massKg = calcMass(vol, grade, 0.4, 65);
            const buildGeo = () => {
                const base = new MechGeo();
                base.cbox([-hw, 0, -h * 0.48], [hw, h * 0.22, h * 0.48], { color: col, mat, bevel: 0.03 });
                // Twin side cheek cheeks
                for (const sx of [-1, 1]) {
                    base.cbox([sx * hw * 0.78 - hw * 0.16, h * 0.2, -h * 0.42], [sx * hw * 0.78 + hw * 0.16, h * 0.96, h * 0.42], {
                        color: col, mat, bevel: 0.03,
                    });
                }
                const cradle = new MechGeo();
                cradle.cyl(h * 0.22, -hw * 0.98, hw * 0.98, { axis: 'x', color: palette.steel, mat: M.STEEL, segs: 16 });
                cradle.cbox([-hw * 0.56, -h * 0.24, -h * 0.52], [hw * 0.56, h * 0.24, h * 0.52], { color: palette.secondary, mat: M.PAINT, bevel: 0.03 });
                return { bodyGeo: base, subGeos: { pitch: { geo: cradle, pivot: [0, h * 0.72, 0] } } };
            };
            return {
                bounds: { min: [-hw, 0, -h * 0.55], max: [hw, h, h * 0.55] },
                massKg,
                armorHp: vol * 460 * grade.armorFactor,
                dragArea: p.width * h * 0.7,
                colliders: [boxCol([0, h * 0.5, 0], [hw, h * 0.5, h * 0.48])],
                sockets: [
                    sock('base', 'Turret Mount', 'joint', [0, 0, 0], [0, -1, 0], [0, 0, -1]),
                    sock('gun', 'Ordnance Cradle', 'weapon', [0, h * 0.72, -h * 0.42], [0, 0, -1]),
                ],
                stats: {
                    jointKind: 'pitch_cradle',
                    minRad: (p.minDeg * Math.PI) / 180,
                    maxRad: (p.maxDeg * Math.PI) / 180,
                    slewRateRad: (p.rateDeg * Math.PI) / 180,
                    powerDrawMW: 0.3,
                },
                buildGeo,
            };
        },
    },

    manipulator_arm: {
        type: 'manipulator_arm',
        label: 'Articulated Weapon Arm',
        cat: 'joint',
        summary: 'Powered shoulder + upper arm + forearm actuator with end hardpoint that tracks the aim reticle.',
        defaultMat: 'rha_steel',
        defaultPaint: 'primary',
        defaults: { upperLen: 1.45, foreLen: 1.55, bulk: 0.52, rateDeg: 130 },
        schema: {
            upperLen: { label: 'Upper Arm', min: 0.5, max: 3.2, step: 0.05, unit: 'm' },
            foreLen: { label: 'Forearm', min: 0.5, max: 3.2, step: 0.05, unit: 'm' },
            bulk: { label: 'Armor Bulk', min: 0.22, max: 1.1, step: 0.04, unit: '' },
            rateDeg: { label: 'Aim Speed', min: 40, max: 260, step: 10, unit: '°/s' },
        },
        build(p, palette, matGrade, paintSlot, customHex, side = 1) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const s = side >= 0 ? 1 : -1, b = p.bulk;
            const uL = p.upperLen, fL = p.foreLen;
            const vol = (uL + fL) * b * b * 0.55;
            const massKg = calcMass(vol, grade, 0.28, 120);
            const buildGeo = () => {
                const shoulder = new MechGeo();
                const sx0 = s > 0 ? 0 : -b * 0.78, sx1 = s > 0 ? b * 0.78 : 0;
                shoulder.cyl(b * 0.52, sx0, sx1, { axis: 'x', color: palette.frame, mat: M.CAST, segs: 16 });
                shoulder.cbox([s > 0 ? b * 0.08 : -b * 0.96, -b * 0.32, -b * 0.52], [s > 0 ? b * 0.96 : -b * 0.08, b * 0.58, b * 0.52], {
                    color: col, mat, bevel: b * 0.08,
                });
                // Upper arm hangs down from shoulder to elbow at [s*b*0.58, -uL, 0] (proper sorted min/max for both sides!)
                const arm = new MechGeo();
                const ux0 = Math.min(s * b * 0.18, s * b * 0.98), ux1 = Math.max(s * b * 0.18, s * b * 0.98);
                arm.cbox([ux0, -uL, -b * 0.42], [ux1, 0.16, b * 0.42], { color: col, mat, bevel: b * 0.08 });
                arm.strut([s * b * 0.58, -uL * 0.12, b * 0.46], [s * b * 0.58, -uL * 0.88, b * 0.42], b * 0.08, { color: palette.chrome, mat: M.CHROME });
                const ex0 = Math.min(s * b * 0.08, s * b * 1.08), ex1 = Math.max(s * b * 0.08, s * b * 1.08);
                arm.cyl(b * 0.38, ex0, ex1, { at: [0, -uL, 0], axis: 'x', color: palette.steel, mat: M.STEEL, segs: 16 });
                // Armored forearm weapon gauntlet extending forward along -Z
                const fx0 = Math.min(s * b * 0.18, s * b * 1.02), fx1 = Math.max(s * b * 0.18, s * b * 1.02);
                arm.cbox([fx0, -uL - b * 0.42, -fL], [fx1, -uL + b * 0.42, b * 0.34], {
                    color: palette.secondary, mat: M.PAINT, bevel: b * 0.08,
                });
                const ax0 = Math.min(s * b * 0.28, s * b * 0.90), ax1 = Math.max(s * b * 0.28, s * b * 0.90);
                arm.cbox([ax0, -uL - b * 0.24, -fL * 0.82], [ax1, -uL + b * 0.24, -fL * 0.14], {
                    color: palette.accent, mat: M.PAINT, bevel: 0.02,
                });
                return { bodyGeo: shoulder, subGeos: { pitch: { geo: arm, pivot: [0, 0, 0] } } };
            };
            const xMin = Math.min(0, s * b * 1.05), xMax = Math.max(0, s * b * 1.05);
            return {
                bounds: { min: [xMin, -uL - b * 0.4, -fL], max: [xMax, b * 0.5, b * 0.5] },
                massKg,
                armorHp: vol * 420 * grade.armorFactor,
                dragArea: (uL + fL) * b * 0.5,
                colliders: [boxCol([s * b * 0.58, -uL * 0.55, -fL * 0.3], [b * 0.42, uL * 0.55, fL * 0.55])],
                sockets: [
                    sock('shoulder', 'Shoulder Mount', 'weapon', [0, 0, 0], [-s, 0, 0]),
                    sock('wrist', 'Weapon Hardpoint', 'weapon', [s * b * 0.58, -uL, -fL], [0, 0, -1]),
                    sock('forearm', 'Forearm Side', 'weapon', [s * b * 0.96, -uL, -fL * 0.5], [s, 0, 0]),
                ],
                stats: {
                    jointKind: 'pitch_cradle',
                    minRad: -0.75, maxRad: 1.05,
                    slewRateRad: (p.rateDeg * Math.PI) / 180,
                    powerDrawMW: 0.45,
                },
                buildGeo,
            };
        },
    },

    hydraulic_stabilizer: {
        type: 'hydraulic_stabilizer',
        label: 'Siege Recoil Stabilizer',
        cat: 'joint',
        summary: 'Deployable hydraulic outrigger spade ([X] Siege Mode). Locks artillery chassis into the ground against recoil.',
        defaultMat: 'rha_steel',
        defaultPaint: 'accent',
        defaults: { length: 1.8, padWidth: 0.85 },
        schema: {
            length: { label: 'Boom Length', min: 0.8, max: 3.8, step: 0.1, unit: 'm' },
            padWidth: { label: 'Spade Width', min: 0.35, max: 1.8, step: 0.05, unit: 'm' },
        },
        build(p, palette, matGrade, paintSlot, customHex, side = 1) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const s = side >= 0 ? 1 : -1, len = p.length, pw = p.padWidth * 0.5;
            const massKg = calcMass(len * 0.24 * 0.24 + pw * 0.4, grade, 0.45, 75);
            const buildGeo = () => {
                const base = new MechGeo();
                base.cbox([s > 0 ? -0.05 : -0.35, -0.22, -0.25], [s > 0 ? 0.35 : 0.05, 0.22, 0.25], {
                    color: palette.frame, mat: M.CAST, bevel: 0.03,
                });
                const boom = new MechGeo();
                boom.cbox([s > 0 ? 0 : -len * 0.72, -0.14, -0.16], [s > 0 ? len * 0.72 : 0, 0.14, 0.16], { color: col, mat, bevel: 0.03 });
                boom.strut([s * len * 0.1, 0.24, 0], [s * len * 0.65, -0.12, 0], 0.065, { color: palette.chrome, mat: M.CHROME });
                boom.cbox([s * len * 0.72 - pw * 0.4, -0.42, -pw], [s * len * 0.72 + pw * 0.4, -0.1, pw], {
                    color: palette.frame, mat: M.CAST, bevel: 0.03,
                });
                return { bodyGeo: base, subGeos: { deploy: { geo: boom, pivot: [0, 0, 0] } } };
            };
            const xMin = Math.min(-0.2, s * len * 0.9), xMax = Math.max(0.2, s * len * 0.9);
            return {
                bounds: { min: [xMin, -0.45, -pw], max: [xMax, 0.3, pw] },
                massKg,
                armorHp: massKg * 3.0 * grade.armorFactor,
                dragArea: len * 0.3,
                colliders: [boxCol([s * len * 0.35, -0.1, 0], [len * 0.35, 0.22, 0.24])],
                sockets: [sock('mount', 'Chassis Mount', 'joint', [0, 0, 0], [-s, 0, 0])],
                stats: { jointKind: 'stabilizer', deployLen: len, side: s },
                buildGeo,
            };
        },
    },
};
