// lib/mech/parts_chassis.js — Core hulls, cockpits, turret rings, structural armor, aero wings & internal systems.
// Coordinate frame: -Z forward, +Y up, +X right (starboard). `side` is +1 (right/center) or -1 (X-mirrored twin).

import { MechGeo } from "./geo.js";
import { M, partPaint, linMix } from "./materials.js";

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const sock = (id, label, kind, pos, normal, up = [0, 1, 0]) => ({ id, label, kind, pos, normal, up });
const boxCol = (center, half) => ({ center, half, rotation: [0, 0, 0, 1] });
const calcMass = (volM3, grade, fill = 0.28, baseKg = 10) => Math.max(baseKg, volM3 * grade.densityKgM3 * fill);

export const CHASSIS_PARTS = {
    // ── CORES & COCKPITS ────────────────────────────────────────────────────────
    reactor_core: {
        type: 'reactor_core',
        label: 'Reactor Core',
        cat: 'core',
        summary: 'Central powerplant & structural spine. Supplies electrical/thermal power to drives, jets, and weapons.',
        defaultMat: 'aero_titanium',
        defaultPaint: 'secondary',
        defaults: { width: 1.5, height: 1.3, length: 2.0, outputMW: 24, coolingMW: 14 },
        schema: {
            width: { label: 'Width', min: 0.7, max: 4.0, step: 0.1, unit: 'm' },
            height: { label: 'Height', min: 0.6, max: 3.5, step: 0.1, unit: 'm' },
            length: { label: 'Length', min: 0.9, max: 5.0, step: 0.1, unit: 'm' },
            outputMW: { label: 'Output', min: 4, max: 140, step: 2, unit: 'MW' },
            coolingMW: { label: 'Cooling', min: 2, max: 80, step: 1, unit: 'MW' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const hw = p.width * 0.5, hh = p.height * 0.5, hl = p.length * 0.5;
            const vol = p.width * p.height * p.length;
            const massKg = calcMass(vol, grade, 0.24, 180) + p.outputMW * 38;
            const buildGeo = () => {
                const g = new MechGeo();
                // Armored main housing
                g.cbox([-hw, -hh, -hl], [hw, hh, hl], { color: col, mat, bevel: Math.min(hw, hh, hl) * 0.16 });
                // Frame rib straps fore & aft
                for (const sz of [-0.52, 0.52]) {
                    g.cbox([-hw * 1.04, -hh * 0.88, sz * hl - hl * 0.12], [hw * 1.04, hh * 0.88, sz * hl + hl * 0.12], {
                        color: palette.frame, mat: M.CAST, bevel: 0.03,
                    });
                }
                // Glowing core chamber rings on sides & dorsal vent
                g.cyl(Math.min(hw, hh) * 0.52, -hl * 0.42, hl * 0.42, { axis: 'z', color: palette.glow, mat: M.GLOW, segs: 16 });
                g.cbox([-hw * 1.03, -hh * 0.28, -hl * 0.32], [hw * 1.03, hh * 0.28, hl * 0.32], { color: palette.glow, mat: M.GLOW, bevel: 0.01 });
                // Top and rear mounting collars
                g.cyl(Math.min(hw, hl) * 0.42, hh * 0.9, hh * 1.04, { axis: 'y', color: palette.steel, mat: M.STEEL, segs: 16 });
                g.boltCircle(Math.min(hw, hl) * 0.34, 8, hh * 1.04, Math.min(hw, hl) * 0.05, { axis: 'y' });
                return { bodyGeo: g };
            };
            return {
                bounds: { min: [-hw, -hh, -hl], max: [hw, hh, hl] },
                massKg,
                armorHp: vol * 280 * grade.armorFactor,
                dragArea: p.width * p.height * 0.85,
                colliders: [boxCol([0, 0, 0], [hw, hh, hl])],
                sockets: [
                    sock('front', 'Nose Mount', 'struct', [0, 0, -hl], [0, 0, -1]),
                    sock('rear', 'Aft Thruster', 'prop', [0, 0, hl], [0, 0, 1]),
                    sock('top', 'Dorsal Mount', 'turret', [0, hh, 0], [0, 1, 0], [0, 0, -1]),
                    sock('bottom', 'Ventral Mount', 'loco', [0, -hh, 0], [0, -1, 0], [0, 0, -1]),
                    sock('left', 'Port Hardpoint', 'struct', [-hw, 0, 0], [-1, 0, 0]),
                    sock('right', 'Starboard Hardpoint', 'struct', [hw, 0, 0], [1, 0, 0]),
                ],
                stats: { powerGenMW: p.outputMW, coolingMW: p.coolingMW, gyroTorqueNm: massKg * 16, isCore: true },
                buildGeo,
            };
        },
    },

    torso_hull: {
        type: 'torso_hull',
        label: 'Mech Torso Hull',
        cat: 'core',
        summary: 'Sculpted armored chest & waist chassis with shoulder, hip, dorsal, and cockpit sockets.',
        defaultMat: 'rha_steel',
        defaultPaint: 'primary',
        defaults: { width: 2.8, height: 2.2, length: 2.4, chestTaper: 0.72, waistRatio: 0.56, dorsalHump: 0.35 },
        schema: {
            width: { label: 'Shoulder Width', min: 1.0, max: 6.5, step: 0.1, unit: 'm' },
            height: { label: 'Height', min: 0.8, max: 5.0, step: 0.1, unit: 'm' },
            length: { label: 'Depth', min: 0.9, max: 5.0, step: 0.1, unit: 'm' },
            chestTaper: { label: 'Chest Taper', min: 0.45, max: 1.0, step: 0.03, unit: '' },
            waistRatio: { label: 'Waist Ratio', min: 0.35, max: 0.95, step: 0.03, unit: '' },
            dorsalHump: { label: 'Dorsal Spine', min: 0, max: 1.0, step: 0.05, unit: 'm' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const hw = p.width * 0.5, hh = p.height * 0.5, hl = p.length * 0.5;
            const wWaist = hw * p.waistRatio;
            const vol = p.width * p.height * p.length * 0.72;
            const massKg = calcMass(vol, grade, 0.22, 320);
            const buildGeo = () => {
                const g = new MechGeo();
                // Lower armored pelvis / waist taper
                g.taperBox({
                    y0: -hh, y1: -hh * 0.15,
                    bx: wWaist * 0.88, bz: hl * 0.65,
                    tx: hw * 0.86, tz: hl * 0.88,
                    bevel: Math.min(hw, hh) * 0.08, color: palette.frame, mat: M.CAST,
                });
                // Broad upper chest armor block
                g.taperBox({
                    y0: -hh * 0.2, y1: hh * 0.85,
                    bx: hw * 0.88, bz: hl * 0.92,
                    tx: hw * p.chestTaper, tz: hl * 0.76,
                    topOffsetZ: hl * 0.06,
                    bevel: Math.min(hw, hh) * 0.12, color: col, mat,
                });
                // Sloped chest prow / sternum plate
                g.taperBox({
                    y0: -hh * 0.1, y1: hh * 0.68,
                    bx: hw * 0.48, bz: hl * 0.38,
                    tx: hw * 0.36, tz: hl * 0.22,
                    at: [0, 0, -hl * 0.78], topOffsetZ: hl * 0.14,
                    bevel: 0.06, color: palette.secondary, mat: M.PAINT,
                });
                // Dorsal reactor cowling hump
                if (p.dorsalHump > 0.02) {
                    g.taperBox({
                        y0: hh * 0.78, y1: hh * 0.85 + p.dorsalHump,
                        bx: hw * 0.52, bz: hl * 0.62,
                        tx: hw * 0.34, tz: hl * 0.42,
                        at: [0, 0, hl * 0.14], bevel: 0.05, color: palette.secondary, mat: M.PAINT,
                    });
                }
                // Glowing chest intake vents
                for (const sx of [-1, 1]) {
                    g.cbox([sx * hw * 0.44 - hw * 0.12, hh * 0.15, -hl * 0.96], [sx * hw * 0.44 + hw * 0.12, hh * 0.35, -hl * 0.86], {
                        color: palette.glow, mat: M.GLOW, bevel: 0.015,
                    });
                    // Shoulder drum joints
                    g.cyl(hh * 0.28, sx > 0 ? hw * 0.76 : -hw * 1.04, sx > 0 ? hw * 1.04 : -hw * 0.76, {
                        at: [0, hh * 0.42, 0], axis: 'x', color: palette.steel, mat: M.STEEL, segs: 16,
                    });
                }
                // Accent stripe on chest collar
                g.cbox([-hw * 0.42, hh * 0.68, -hl * 0.74], [hw * 0.42, hh * 0.82, -hl * 0.55], {
                    color: palette.accent, mat: M.PAINT, bevel: 0.02,
                });
                return { bodyGeo: g };
            };
            return {
                bounds: { min: [-hw * 1.04, -hh, -hl * 1.05], max: [hw * 1.04, hh * 0.85 + p.dorsalHump, hl] },
                massKg,
                armorHp: vol * 420 * grade.armorFactor,
                dragArea: p.width * p.height * 0.92,
                colliders: [boxCol([0, 0, 0], [hw, hh, hl])],
                sockets: [
                    sock('head', 'Cockpit / Head', 'struct', [0, hh * 0.84, -hl * 0.22], [0, 1, 0], [0, 0, -1]),
                    sock('dorsal', 'Dorsal Pack', 'prop', [0, hh * 0.38, hl * 0.88], [0, 0, 1]),
                    sock('shoulder_r', 'Right Shoulder', 'weapon', [hw * 1.0, hh * 0.42, 0], [1, 0, 0]),
                    sock('shoulder_l', 'Left Shoulder', 'weapon', [-hw * 1.0, hh * 0.42, 0], [-1, 0, 0]),
                    sock('top_r', 'Right Dorsal Mount', 'weapon', [hw * 0.55, hh * 0.86, 0.1], [0, 1, 0], [0, 0, -1]),
                    sock('top_l', 'Left Dorsal Mount', 'weapon', [-hw * 0.55, hh * 0.86, 0.1], [0, 1, 0], [0, 0, -1]),
                    sock('hip_r', 'Right Hip', 'loco', [wWaist * 0.82, -hh * 0.82, 0], [0, -1, 0], [0, 0, -1]),
                    sock('hip_l', 'Left Hip', 'loco', [-wWaist * 0.82, -hh * 0.82, 0], [0, -1, 0], [0, 0, -1]),
                    sock('waist', 'Waist Center', 'loco', [0, -hh, 0], [0, -1, 0], [0, 0, -1]),
                ],
                stats: { powerGenMW: 18 + vol * 2.5, coolingMW: 12 + vol * 1.4, gyroTorqueNm: massKg * 24, isCore: true },
                buildGeo,
            };
        },
    },

    chassis_bed: {
        type: 'chassis_bed',
        label: 'Armored Vehicle Chassis',
        cat: 'core',
        summary: 'Elongated heavy vehicle & mobile artillery frame (4x4 to 10x10) with multi-axle bays and turret deck.',
        defaultMat: 'rha_steel',
        defaultPaint: 'primary',
        defaults: { width: 2.8, height: 1.15, length: 9.2, axlePairs: 4, noseSlope: 0.42 },
        schema: {
            width: { label: 'Hull Width', min: 1.4, max: 5.5, step: 0.1, unit: 'm' },
            height: { label: 'Deck Height', min: 0.6, max: 2.5, step: 0.05, unit: 'm' },
            length: { label: 'Length', min: 3.6, max: 16.0, step: 0.2, unit: 'm' },
            axlePairs: { label: 'Axle Pairs', min: 2, max: 5, step: 1, unit: '' },
            noseSlope: { label: 'Nose Slope', min: 0.1, max: 0.8, step: 0.05, unit: '' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const hw = p.width * 0.5, hh = p.height * 0.5, hl = p.length * 0.5;
            const nAx = Math.max(2, Math.round(p.axlePairs));
            const vol = p.width * p.height * p.length * 0.78;
            const massKg = calcMass(vol, grade, 0.26, 1200);
            const buildGeo = () => {
                const g = new MechGeo();
                // Heavy lower armored tub (V-hull anti-mine bottom)
                g.taperBox({
                    y0: -hh, y1: -hh * 0.15,
                    bx: hw * 0.68, bz: hl * 0.92,
                    tx: hw * 0.98, tz: hl * 0.96,
                    bevel: 0.06, color: palette.frame, mat: M.CAST,
                });
                // Main flat armored upper deck
                g.cbox([-hw, -hh * 0.2, -hl * (1 - p.noseSlope * 0.35)], [hw, hh, hl], {
                    color: col, mat, bevel: 0.09,
                });
                // Sloped ballistic front glacis prow
                g.taperBox({
                    y0: -hh * 0.2, y1: hh * 0.88,
                    bx: hw * 0.96, bz: hl * p.noseSlope * 0.36,
                    tx: hw * 0.82, tz: hl * p.noseSlope * 0.18,
                    at: [0, 0, -hl * (1 - p.noseSlope * 0.18)], topOffsetZ: hl * p.noseSlope * 0.18,
                    bevel: 0.05, color: palette.secondary, mat: M.PAINT,
                });
                // Side armor skirts & axle housings
                for (let k = 0; k < nAx; k++) {
                    const z = -hl * 0.72 + (hl * 1.44) * (k / Math.max(1, nAx - 1));
                    g.cyl(hh * 0.34, -hw * 1.05, hw * 1.05, {
                        at: [0, -hh * 0.52, z], axis: 'x', color: palette.steel, mat: M.STEEL, segs: 12,
                    });
                }
                // Hazard trim strips along side rails
                for (const sx of [-1, 1]) {
                    g.cbox([sx * hw - 0.06, hh * 0.58, -hl * 0.5], [sx * hw + 0.06, hh * 0.86, hl * 0.92], {
                        color: palette.accent, mat: M.PAINT, bevel: 0.015,
                    });
                }
                // Rear engine grille & radiator glow
                g.cbox([-hw * 0.65, -hh * 0.1, hl * 0.96], [hw * 0.65, hh * 0.62, hl * 1.03], {
                    color: palette.frame, mat: M.CAST, bevel: 0.02,
                });
                g.cbox([-hw * 0.45, hh * 0.08, hl * 0.98], [hw * 0.45, hh * 0.42, hl * 1.04], {
                    color: palette.glow, mat: M.GLOW, bevel: 0.01,
                });
                return { bodyGeo: g };
            };
            const sockets = [
                sock('cab', 'Forward Cab', 'struct', [0, hh, -hl * 0.58], [0, 1, 0], [0, 0, -1]),
                sock('turret', 'Turret Deck', 'turret', [0, hh, hl * 0.18], [0, 1, 0], [0, 0, -1]),
                sock('mid_deck', 'Mid Deck', 'struct', [0, hh, -hl * 0.12], [0, 1, 0], [0, 0, -1]),
                sock('rear', 'Rear Transom', 'prop', [0, 0, hl], [0, 0, 1]),
                sock('stab_r', 'Right Stabilizer', 'joint', [hw * 0.92, -hh * 0.2, hl * 0.86], [1, 0, 0]),
                sock('stab_l', 'Left Stabilizer', 'joint', [-hw * 0.92, -hh * 0.2, hl * 0.86], [-1, 0, 0]),
            ];
            for (let k = 0; k < nAx; k++) {
                const z = -hl * 0.72 + (hl * 1.44) * (k / Math.max(1, nAx - 1));
                sockets.push(sock(`axle_${k + 1}_r`, `Axle ${k + 1} Right`, 'loco', [hw * 1.0, -hh * 0.52, z], [1, 0, 0]));
                sockets.push(sock(`axle_${k + 1}_l`, `Axle ${k + 1} Left`, 'loco', [-hw * 1.0, -hh * 0.52, z], [-1, 0, 0]));
            }
            return {
                bounds: { min: [-hw * 1.05, -hh, -hl], max: [hw * 1.05, hh, hl * 1.04] },
                massKg,
                armorHp: vol * 460 * grade.armorFactor,
                dragArea: p.width * p.height * 1.05,
                colliders: [boxCol([0, 0, 0], [hw, hh, hl])],
                sockets,
                stats: { powerGenMW: 26 + vol * 1.8, coolingMW: 18 + vol * 1.1, gyroTorqueNm: massKg * 12, isCore: true },
                buildGeo,
            };
        },
    },

    cockpit_canopy: {
        type: 'cockpit_canopy',
        label: 'Cockpit / Sensor Head',
        cat: 'core',
        summary: 'Pilot compartment & optical FCS array: fighter canopy, armored slit bunker, panoramic pod, or cyclops head.',
        defaultMat: 'aero_titanium',
        defaultPaint: 'primary',
        defaults: { width: 1.3, height: 0.95, length: 2.3, style: 'fighter', noseDrop: 0.22 },
        schema: {
            width: { label: 'Width', min: 0.55, max: 3.2, step: 0.05, unit: 'm' },
            height: { label: 'Height', min: 0.45, max: 2.2, step: 0.05, unit: 'm' },
            length: { label: 'Length', min: 0.7, max: 4.5, step: 0.1, unit: 'm' },
            style: { label: 'Canopy Style', options: [['fighter', 'Fighter Canopy'], ['armored_slit', 'Armored Slit'], ['panoramic', 'Panoramic Pod'], ['cyclops', 'Cyclops Sensor']] },
            noseDrop: { label: 'Nose Slope', min: 0, max: 0.6, step: 0.04, unit: '' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const hw = p.width * 0.5, hh = p.height * 0.5, hl = p.length * 0.5;
            const vol = p.width * p.height * p.length * 0.55;
            const massKg = calcMass(vol, grade, 0.20, 95);
            const buildGeo = () => {
                const g = new MechGeo();
                // Base armored tub
                g.taperBox({
                    y0: -hh, y1: 0,
                    bx: hw * 0.85, bz: hl * 0.88,
                    tx: hw, tz: hl,
                    bevel: 0.04, color: col, mat,
                });
                if (p.style === 'fighter') {
                    // Sleek swept nose cone
                    g.taperBox({
                        y0: -hh * 0.6, y1: hh * 0.25 - p.noseDrop * hh,
                        bx: hw * 0.82, bz: hl * 0.52,
                        tx: hw * 0.22, tz: hl * 0.18,
                        at: [0, 0, -hl * 0.72], topOffsetZ: -hl * 0.22,
                        bevel: 0.03, color: col, mat,
                    });
                    // Faceted tinted fighter canopy glass
                    g.taperBox({
                        y0: -hh * 0.02, y1: hh * 0.96,
                        bx: hw * 0.76, bz: hl * 0.78,
                        tx: hw * 0.36, tz: hl * 0.42,
                        topOffsetZ: hl * 0.15, bevel: 0.03, color: palette.canopy, mat: M.CANOPY,
                    });
                    // Canopy frame arches
                    g.cbox([-hw * 0.78, 0, -hl * 0.15], [hw * 0.78, hh * 0.16, -hl * 0.04], { color: palette.frame, mat: M.CAST, bevel: 0.01 });
                    g.cbox([-hw * 0.34, hh * 0.1, -hl * 0.92], [hw * 0.34, hh * 0.24, -hl * 0.82], { color: palette.glow, mat: M.GLOW, bevel: 0.01 });
                } else if (p.style === 'armored_slit') {
                    // Heavy sloped bunker brow over narrow glowing visor slit
                    g.taperBox({
                        y0: 0, y1: hh,
                        bx: hw, bz: hl * 0.95,
                        tx: hw * 0.78, tz: hl * 0.75,
                        bevel: 0.06, color: col, mat,
                    });
                    g.cbox([-hw * 0.76, hh * 0.12, -hl * 1.01], [hw * 0.76, hh * 0.36, -hl * 0.84], {
                        color: palette.glow, mat: M.GLOW, bevel: 0.01,
                    });
                    // Armored brow hood
                    g.cbox([-hw * 0.9, hh * 0.42, -hl * 1.06], [hw * 0.9, hh * 0.74, -hl * 0.55], {
                        color: palette.secondary, mat: M.PAINT, bevel: 0.03,
                    });
                } else if (p.style === 'panoramic') {
                    g.taperBox({
                        y0: 0, y1: hh * 0.95,
                        bx: hw * 0.96, bz: hl * 0.96,
                        tx: hw * 0.72, tz: hl * 0.72,
                        bevel: 0.05, color: palette.canopy, mat: M.CANOPY,
                    });
                    g.cbox([-hw * 0.74, hh * 0.82, -hl * 0.7], [hw * 0.74, hh * 1.02, hl * 0.72], {
                        color: col, mat, bevel: 0.04,
                    });
                } else {
                    // Cyclops armored sensor head
                    g.taperBox({
                        y0: 0, y1: hh * 0.95,
                        bx: hw * 0.95, bz: hl * 0.92,
                        tx: hw * 0.65, tz: hl * 0.68,
                        bevel: 0.06, color: col, mat,
                    });
                    g.cyl(Math.min(hw, hh) * 0.38, -hl * 1.04, -hl * 0.8, {
                        at: [0, hh * 0.25, 0], axis: 'z', color: palette.frame, mat: M.CAST, segs: 16,
                    });
                    g.cyl(Math.min(hw, hh) * 0.26, -hl * 1.07, -hl * 0.98, {
                        at: [0, hh * 0.25, 0], axis: 'z', color: palette.glow, mat: M.GLOW, segs: 16,
                    });
                }
                return { bodyGeo: g };
            };
            return {
                bounds: { min: [-hw, -hh, -hl * 1.15], max: [hw, hh * 1.02, hl] },
                massKg,
                armorHp: vol * 320 * grade.armorFactor,
                dragArea: p.width * p.height * 0.62,
                colliders: [boxCol([0, 0, 0], [hw, hh, hl])],
                sockets: [
                    sock('base', 'Base Mount', 'struct', [0, -hh, 0], [0, -1, 0], [0, 0, -1]),
                    sock('rear', 'Rear Bulkhead', 'struct', [0, 0, hl], [0, 0, 1]),
                    sock('top', 'Roof Optics', 'struct', [0, hh, 0], [0, 1, 0], [0, 0, -1]),
                    sock('chin', 'Chin Hardpoint', 'weapon', [0, -hh * 0.85, -hl * 0.65], [0, -1, 0], [0, 0, -1]),
                ],
                stats: { powerGenMW: 4, coolingMW: 2, gyroTorqueNm: massKg * 30, isCore: true, isCockpit: true },
                buildGeo,
            };
        },
    },

    turret_ring: {
        type: 'turret_ring',
        label: '360° Turret Ring',
        cat: 'core',
        summary: 'Powered armored azimuth slewing turret deck. Tracks aim reticle continuously in 360°.',
        defaultMat: 'rha_steel',
        defaultPaint: 'secondary',
        defaults: { radius: 1.25, height: 0.55, bustleLen: 1.4, slewRateDeg: 75 },
        schema: {
            radius: { label: 'Ring Radius', min: 0.45, max: 2.8, step: 0.05, unit: 'm' },
            height: { label: 'Turret Height', min: 0.25, max: 1.6, step: 0.05, unit: 'm' },
            bustleLen: { label: 'Rear Bustle', min: 0.2, max: 3.5, step: 0.1, unit: 'm' },
            slewRateDeg: { label: 'Slew Speed', min: 20, max: 200, step: 5, unit: '°/s' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const r = p.radius, h = p.height, bl = p.bustleLen;
            const vol = Math.PI * r * r * h * 0.8 + r * 1.2 * h * bl * 0.5;
            const massKg = calcMass(vol, grade, 0.25, 220);
            const buildGeo = () => {
                // Stationary base bearing collar
                const base = new MechGeo();
                base.cyl(r * 1.04, 0, h * 0.26, { axis: 'y', color: palette.frame, mat: M.CAST, segs: 28 });
                base.boltCircle(r * 0.94, 16, h * 0.26, r * 0.04, { axis: 'y' });
                // Rotating armored turret cupola & rear ammunition bustle
                const rot = new MechGeo();
                rot.cyl(r * 0.96, h * 0.26, h * 0.55, { axis: 'y', color: palette.steel, mat: M.STEEL, segs: 24 });
                rot.taperBox({
                    y0: h * 0.48, y1: h * 1.45,
                    bx: r * 0.92, bz: r * 0.95,
                    tx: r * 0.72, tz: r * 0.76,
                    at: [0, 0, bl * 0.15], bevel: 0.07, color: col, mat,
                });
                // Rear armored bustle rack
                rot.cbox([-r * 0.78, h * 0.56, r * 0.45], [r * 0.78, h * 1.32, r * 0.45 + bl], {
                    color: palette.secondary, mat: M.PAINT, bevel: 0.06,
                });
                rot.cbox([-r * 0.55, h * 0.85, r * 0.45 + bl - 0.02], [r * 0.55, h * 1.15, r * 0.45 + bl + 0.05], {
                    color: palette.accent, mat: M.PAINT, bevel: 0.015,
                });
                return { bodyGeo: base, subGeos: { yaw: { geo: rot, pivot: [0, 0, 0] } } };
            };
            return {
                bounds: { min: [-r * 1.04, 0, -r * 1.04], max: [r * 1.04, h * 1.45, r * 0.45 + bl] },
                massKg,
                armorHp: vol * 440 * grade.armorFactor,
                dragArea: r * 2 * h * 1.2,
                colliders: [boxCol([0, h * 0.7, bl * 0.2], [r * 0.95, h * 0.72, r + bl * 0.35])],
                sockets: [
                    sock('base', 'Hull Mount', 'turret', [0, 0, 0], [0, -1, 0], [0, 0, -1]),
                    sock('gun_center', 'Main Gun Mantle', 'weapon', [0, h * 0.98, -r * 0.82], [0, 0, -1]),
                    sock('top', 'Turret Roof', 'weapon', [0, h * 1.45, 0], [0, 1, 0], [0, 0, -1]),
                    sock('cheek_r', 'Right Cheek Mount', 'weapon', [r * 0.88, h * 0.98, 0.1], [1, 0, 0]),
                    sock('cheek_l', 'Left Cheek Mount', 'weapon', [-r * 0.88, h * 0.98, 0.1], [-1, 0, 0]),
                ],
                stats: {
                    powerDrawMW: 0.6,
                    jointKind: 'yaw_turret',
                    slewRateRad: (p.slewRateDeg * Math.PI) / 180,
                    limitRad: Math.PI * 2,
                },
                buildGeo,
            };
        },
    },

    // ── ARMOR, STRUCTURE & AERO ─────────────────────────────────────────────────
    glacis_wedge: {
        type: 'glacis_wedge',
        label: 'Sloped Glacis Armor',
        cat: 'armor',
        summary: 'Chiseled sloped ballistic armor wedge for prows, chest shields, and angular silhouette sculpting.',
        defaultMat: 'rha_steel',
        defaultPaint: 'primary',
        defaults: { width: 1.6, length: 1.8, frontH: 0.25, rearH: 1.05, taper: 0.72, eraBlocks: 0 },
        schema: {
            width: { label: 'Width', min: 0.3, max: 5.0, step: 0.1, unit: 'm' },
            length: { label: 'Length', min: 0.3, max: 5.0, step: 0.1, unit: 'm' },
            frontH: { label: 'Front Height', min: 0.08, max: 2.5, step: 0.05, unit: 'm' },
            rearH: { label: 'Rear Height', min: 0.12, max: 3.0, step: 0.05, unit: 'm' },
            taper: { label: 'Nose Taper', min: 0.25, max: 1.0, step: 0.05, unit: '' },
            eraBlocks: { label: 'ERA Bricks', min: 0, max: 4, step: 1, unit: '' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const hw = p.width * 0.5, hl = p.length * 0.5;
            const hAvg = (p.frontH + p.rearH) * 0.5;
            const vol = p.width * p.length * hAvg * (0.5 + 0.5 * p.taper);
            const massKg = calcMass(vol, grade, 0.28, 18);
            const buildGeo = () => {
                const g = new MechGeo();
                // Loft front face (-hl) to rear face (+hl)
                const wf = hw * p.taper;
                const rFront = [
                    [-wf, 0, -hl], [wf, 0, -hl], [wf * 0.92, p.frontH, -hl], [-wf * 0.92, p.frontH, -hl],
                ];
                const rRear = [
                    [-hw, 0, hl], [hw, 0, hl], [hw * 0.92, p.rearH, hl], [-hw * 0.92, p.rearH, hl],
                ];
                g.loft([rFront, rRear], { color: col, mat, edgeRings: new Set() });
                // Crisp armored prow bumper lip & side rib rails for clean specular definition
                g.cbox([-wf * 0.96, 0, -hl - 0.04], [wf * 0.96, Math.min(p.frontH * 0.85, 0.16), -hl + 0.06], {
                    color: palette.frame, mat: M.CAST, bevel: 0.02,
                });
                for (const sx of [-1, 1]) {
                    g.strut([sx * wf * 0.86, p.frontH * 0.88, -hl * 0.86], [sx * hw * 0.86, p.rearH * 0.92, hl * 0.86], 0.038, {
                        color: palette.steel, mat: M.STEEL,
                    });
                }
                // Optional reactive armor brick rows on the sloped top
                const nb = Math.round(p.eraBlocks);
                if (nb > 0) {
                    const stepW = (p.width * 0.72) / nb;
                    for (let k = 0; k < nb; k++) {
                        const x = -p.width * 0.36 + (k + 0.5) * stepW;
                        const ym = (p.frontH + p.rearH) * 0.5;
                        g.cbox([x - stepW * 0.42, ym - 0.05, -hl * 0.36], [x + stepW * 0.42, ym + 0.12, hl * 0.32], {
                            color: palette.secondary, mat: M.PAINT, bevel: 0.02,
                        });
                        g.cbox([x - stepW * 0.36, ym + 0.10, -hl * 0.26], [x + stepW * 0.36, ym + 0.14, hl * 0.22], {
                            color: palette.frame, mat: M.CAST, bevel: 0.01,
                        });
                    }
                }
                return { bodyGeo: g };
            };
            const maxH = Math.max(p.frontH, p.rearH);
            return {
                bounds: { min: [-hw, 0, -hl], max: [hw, maxH, hl] },
                massKg,
                armorHp: vol * 560 * grade.armorFactor,
                dragArea: p.width * maxH * 0.55,
                colliders: [boxCol([0, hAvg * 0.5, 0], [hw * 0.9, hAvg * 0.5, hl])],
                sockets: [
                    sock('bottom', 'Base Mount', 'struct', [0, 0, 0], [0, -1, 0], [0, 0, -1]),
                    sock('rear', 'Rear Face', 'struct', [0, p.rearH * 0.5, hl], [0, 0, 1]),
                    sock('top', 'Slope Hardpoint', 'weapon', [0, hAvg, 0], [0, 1, 0], [0, 0, -1]),
                ],
                stats: {},
                buildGeo,
            };
        },
    },

    curved_cowl: {
        type: 'curved_cowl',
        label: 'Curved Pauldron / Cowl',
        cat: 'armor',
        summary: 'Curved cylindrical or flared armor carapace for Bulwark shoulders, engine shrouds, and fairings.',
        defaultMat: 'rha_steel',
        defaultPaint: 'primary',
        defaults: { radius: 0.95, length: 1.5, arcDeg: 145, thickness: 0.16, flare: 0.18 },
        schema: {
            radius: { label: 'Radius', min: 0.25, max: 2.8, step: 0.05, unit: 'm' },
            length: { label: 'Length', min: 0.3, max: 4.0, step: 0.1, unit: 'm' },
            arcDeg: { label: 'Arc Span', min: 45, max: 260, step: 5, unit: '°' },
            thickness: { label: 'Thickness', min: 0.05, max: 0.55, step: 0.02, unit: 'm' },
            flare: { label: 'Flare', min: -0.4, max: 0.6, step: 0.04, unit: 'm' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const rMax = Math.max(p.radius, p.radius + p.flare);
            const arcRad = (p.arcDeg * Math.PI) / 180;
            const vol = arcRad * p.radius * p.thickness * p.length;
            const massKg = calcMass(vol, grade, 0.72, 16);
            const buildGeo = () => {
                const g = new MechGeo();
                g.cowlArc({
                    radius: p.radius, thickness: p.thickness, length: p.length,
                    arcDeg: p.arcDeg, flare: p.flare, segs: 14, color: col, mat,
                });
                // Structural rim flange + accent rib
                g.cowlArc({
                    radius: p.radius + p.thickness * 0.22, thickness: p.thickness * 0.45, length: p.length * 0.16,
                    arcDeg: p.arcDeg * 0.82, flare: 0, segs: 12, color: palette.accent, mat: M.PAINT,
                });
                return { bodyGeo: g };
            };
            return {
                bounds: { min: [-rMax, -rMax * 0.4, -p.length * 0.5], max: [rMax, rMax, p.length * 0.5] },
                massKg,
                armorHp: vol * 640 * grade.armorFactor,
                dragArea: rMax * p.length * 0.45,
                colliders: [boxCol([0, p.radius * 0.45, 0], [rMax * 0.85, p.radius * 0.45, p.length * 0.5])],
                sockets: [
                    sock('inner', 'Inner Mount', 'struct', [0, 0, 0], [0, -1, 0], [0, 0, -1]),
                    sock('crest', 'Outer Crest', 'weapon', [0, p.radius, 0], [0, 1, 0], [0, 0, -1]),
                ],
                stats: {},
                buildGeo,
            };
        },
    },

    frame_truss: {
        type: 'frame_truss',
        label: 'Spaceframe Truss Boom',
        cat: 'armor',
        summary: 'Ultralight cross-braced structural boom for Mosquito frames, tail spars, and artillery outriggers.',
        defaultMat: 'carbon_composite',
        defaultPaint: 'frame',
        defaults: { width: 0.5, height: 0.45, length: 2.4, bays: 4, tubeRadius: 0.045 },
        schema: {
            width: { label: 'Width', min: 0.2, max: 2.0, step: 0.05, unit: 'm' },
            height: { label: 'Height', min: 0.2, max: 2.0, step: 0.05, unit: 'm' },
            length: { label: 'Length', min: 0.6, max: 7.0, step: 0.1, unit: 'm' },
            bays: { label: 'Truss Bays', min: 1, max: 8, step: 1, unit: '' },
            tubeRadius: { label: 'Tube Radius', min: 0.02, max: 0.14, step: 0.005, unit: 'm' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const hw = p.width * 0.5, hh = p.height * 0.5, hl = p.length * 0.5;
            const totalTubeLen = p.length * 4 + (p.bays + 1) * (p.width + p.height) * 2 + p.bays * Math.hypot(p.width, p.length / p.bays) * 4;
            const vol = totalTubeLen * Math.PI * p.tubeRadius * p.tubeRadius;
            const massKg = calcMass(vol, grade, 0.85, 8);
            const buildGeo = () => {
                const g = new MechGeo();
                g.trussBox([-hw, -hh, -hl], [hw, hh, hl], p.tubeRadius, p.bays, { color: col, mat });
                // End bulkhead plates
                for (const sz of [-1, 1]) {
                    g.cbox([-hw - p.tubeRadius, -hh - p.tubeRadius, sz * hl - 0.03], [hw + p.tubeRadius, hh + p.tubeRadius, sz * hl + 0.03], {
                        color: palette.steel, mat: M.STEEL, bevel: 0.015,
                    });
                }
                return { bodyGeo: g };
            };
            return {
                bounds: { min: [-hw - p.tubeRadius, -hh - p.tubeRadius, -hl - 0.03], max: [hw + p.tubeRadius, hh + p.tubeRadius, hl + 0.03] },
                massKg,
                armorHp: massKg * 2.2 * grade.armorFactor,
                dragArea: p.width * p.height * 0.32,
                colliders: [boxCol([0, 0, 0], [hw, hh, hl])],
                sockets: [
                    sock('fore', 'Forward End', 'struct', [0, 0, -hl], [0, 0, -1]),
                    sock('aft', 'Aft End', 'struct', [0, 0, hl], [0, 0, 1]),
                    sock('top', 'Top Rail', 'weapon', [0, hh, 0], [0, 1, 0], [0, 0, -1]),
                    sock('bottom', 'Bottom Rail', 'loco', [0, -hh, 0], [0, -1, 0], [0, 0, -1]),
                ],
                stats: {},
                buildGeo,
            };
        },
    },

    aero_wing: {
        type: 'aero_wing',
        label: 'Swept Aero Wing / Fin',
        cat: 'armor',
        summary: 'Airfoil lifting surface & stabilizer fin. Generates real velocity-squared lift and banking authority in flight.',
        defaultMat: 'carbon_composite',
        defaultPaint: 'primary',
        defaults: { span: 2.6, rootChord: 1.45, tipChord: 0.52, sweepDeg: 26, dihedralDeg: 6, thickness: 0.14 },
        schema: {
            span: { label: 'Span', min: 0.5, max: 7.0, step: 0.1, unit: 'm' },
            rootChord: { label: 'Root Chord', min: 0.4, max: 3.5, step: 0.05, unit: 'm' },
            tipChord: { label: 'Tip Chord', min: 0.18, max: 2.2, step: 0.04, unit: 'm' },
            sweepDeg: { label: 'Sweep Angle', min: -35, max: 55, step: 2, unit: '°' },
            dihedralDeg: { label: 'Dihedral', min: -25, max: 45, step: 2, unit: '°' },
            thickness: { label: 'Thickness', min: 0.05, max: 0.4, step: 0.01, unit: 'm' },
        },
        build(p, palette, matGrade, paintSlot, customHex, side = 1) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const s = side >= 0 ? 1 : -1;
            const area = p.span * (p.rootChord + p.tipChord) * 0.5;
            const vol = area * p.thickness * 0.65;
            const massKg = calcMass(vol, grade, 0.24, 12);
            const dzTip = Math.tan((p.sweepDeg * Math.PI) / 180) * p.span;
            const dyTip = Math.tan((p.dihedralDeg * Math.PI) / 180) * p.span;
            const buildGeo = () => {
                const g = new MechGeo();
                g.wing({ ...p, side: s, color: col, mat });
                // Wingtip fairing & accent trim
                const tx = s * p.span;
                g.cbox([tx - 0.04, dyTip - p.thickness * 0.35, dzTip - p.tipChord * 0.42], [tx + 0.04, dyTip + p.thickness * 0.45, dzTip + p.tipChord * 0.48], {
                    color: palette.accent, mat: M.PAINT, bevel: 0.015,
                });
                // Root pylon fillet
                g.cbox([s > 0 ? -0.02 : -0.14, -p.thickness * 0.58, -p.rootChord * 0.38], [s > 0 ? 0.14 : 0.02, p.thickness * 0.58, p.rootChord * 0.42], {
                    color: palette.frame, mat: M.CAST, bevel: 0.02,
                });
                return { bodyGeo: g };
            };
            const xMin = Math.min(0, s * p.span), xMax = Math.max(0, s * p.span);
            const yMin = Math.min(-p.thickness, dyTip - p.thickness), yMax = Math.max(p.thickness, dyTip + p.thickness);
            const zMin = Math.min(-p.rootChord * 0.5, dzTip - p.tipChord * 0.5);
            const zMax = Math.max(p.rootChord * 0.55, dzTip + p.tipChord * 0.55);
            return {
                bounds: { min: [xMin, yMin, zMin], max: [xMax, yMax, zMax] },
                massKg,
                armorHp: area * 120 * grade.armorFactor,
                dragArea: p.span * p.thickness * 0.55,
                colliders: [boxCol([(xMin + xMax) * 0.5, (yMin + yMax) * 0.5, (zMin + zMax) * 0.5], [(xMax - xMin) * 0.5 || 0.2, Math.max(0.08, p.thickness), (zMax - zMin) * 0.45])],
                sockets: [
                    sock('root', 'Wing Root', 'struct', [0, 0, 0], [-s, 0, 0]),
                    sock('pylon', 'Underwing Pylon', 'weapon', [s * p.span * 0.45, dyTip * 0.45 - p.thickness * 0.55, dzTip * 0.45], [0, -1, 0], [0, 0, -1]),
                    sock('tip', 'Wingtip Pod', 'prop', [s * p.span, dyTip, dzTip], [s, 0, 0]),
                ],
                stats: { wingAreaM2: area, liftSlope: 3.4 },
                buildGeo,
            };
        },
    },

    wheel_arch: {
        type: 'wheel_arch',
        label: 'Armored Wheel Fender',
        cat: 'armor',
        summary: 'Heavy mudguard & ballistic side-skirt shrouding wheel and track assemblies.',
        defaultMat: 'rha_steel',
        defaultPaint: 'secondary',
        defaults: { radius: 0.92, width: 0.65, arcDeg: 135, thickness: 0.1 },
        schema: {
            radius: { label: 'Clearance Radius', min: 0.4, max: 2.1, step: 0.05, unit: 'm' },
            width: { label: 'Width', min: 0.25, max: 1.4, step: 0.05, unit: 'm' },
            arcDeg: { label: 'Arc Span', min: 60, max: 185, step: 5, unit: '°' },
            thickness: { label: 'Armor Thick', min: 0.04, max: 0.3, step: 0.01, unit: 'm' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const vol = (p.arcDeg * Math.PI / 180) * p.radius * p.width * p.thickness;
            const massKg = calcMass(vol, grade, 0.7, 14);
            const buildGeo = () => {
                const g = new MechGeo();
                g.cowlArc({
                    axis: 'x', radius: p.radius + p.thickness, thickness: p.thickness,
                    length: p.width, arcDeg: p.arcDeg, segs: 12, color: col, mat,
                });
                return { bodyGeo: g };
            };
            const rOut = p.radius + p.thickness;
            return {
                bounds: { min: [-p.width * 0.5, 0, -rOut], max: [p.width * 0.5, rOut, rOut] },
                massKg,
                armorHp: vol * 580 * grade.armorFactor,
                dragArea: p.width * rOut * 0.4,
                colliders: [boxCol([0, rOut * 0.65, 0], [p.width * 0.5, rOut * 0.35, rOut * 0.85])],
                sockets: [sock('top', 'Fender Top', 'struct', [0, rOut, 0], [0, 1, 0], [0, 0, -1])],
                stats: {},
                buildGeo,
            };
        },
    },

    bulkhead_pod: {
        type: 'bulkhead_pod',
        label: 'Armored Bulkhead Pod',
        cat: 'armor',
        summary: 'Modular beveled equipment bay, ammo sponson, or structural spacer block.',
        defaultMat: 'rha_steel',
        defaultPaint: 'secondary',
        defaults: { width: 1.0, height: 0.85, length: 1.5, chamfer: 0.14 },
        schema: {
            width: { label: 'Width', min: 0.25, max: 4.0, step: 0.05, unit: 'm' },
            height: { label: 'Height', min: 0.25, max: 3.5, step: 0.05, unit: 'm' },
            length: { label: 'Length', min: 0.25, max: 5.0, step: 0.05, unit: 'm' },
            chamfer: { label: 'Bevel', min: 0.02, max: 0.4, step: 0.02, unit: 'm' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const hw = p.width * 0.5, hh = p.height * 0.5, hl = p.length * 0.5;
            const vol = p.width * p.height * p.length;
            const massKg = calcMass(vol, grade, 0.25, 16);
            const buildGeo = () => {
                const g = new MechGeo();
                g.cbox([-hw, -hh, -hl], [hw, hh, hl], { color: col, mat, bevel: p.chamfer });
                g.cbox([-hw * 0.82, -hh * 0.62, -hl * 1.02], [hw * 0.82, hh * 0.62, hl * 1.02], {
                    color: palette.frame, mat: M.CAST, bevel: 0.02,
                });
                return { bodyGeo: g };
            };
            return {
                bounds: { min: [-hw, -hh, -hl], max: [hw, hh, hl] },
                massKg,
                armorHp: vol * 440 * grade.armorFactor,
                dragArea: p.width * p.height * 0.8,
                colliders: [boxCol([0, 0, 0], [hw, hh, hl])],
                sockets: [
                    sock('top', 'Top', 'weapon', [0, hh, 0], [0, 1, 0], [0, 0, -1]),
                    sock('bottom', 'Bottom', 'struct', [0, -hh, 0], [0, -1, 0], [0, 0, -1]),
                    sock('front', 'Front', 'weapon', [0, 0, -hl], [0, 0, -1]),
                    sock('rear', 'Rear', 'prop', [0, 0, hl], [0, 0, 1]),
                ],
                stats: {},
                buildGeo,
            };
        },
    },

    // ── INTERNAL & THERMAL SYSTEMS ──────────────────────────────────────────────
    heatsink_array: {
        type: 'heatsink_array',
        label: 'Thermal Heatsink Array',
        cat: 'system',
        summary: 'Finned dorsal radiator vents that dump weapon and thruster heat. Glows orange under heavy thermal load.',
        defaultMat: 'aero_titanium',
        defaultPaint: 'frame',
        defaults: { width: 1.1, height: 0.55, length: 1.4, finCount: 7, coolingMW: 14 },
        schema: {
            width: { label: 'Width', min: 0.4, max: 3.0, step: 0.1, unit: 'm' },
            height: { label: 'Height', min: 0.25, max: 1.5, step: 0.05, unit: 'm' },
            length: { label: 'Length', min: 0.5, max: 3.2, step: 0.1, unit: 'm' },
            finCount: { label: 'Vanes', min: 3, max: 12, step: 1, unit: '' },
            coolingMW: { label: 'Dissipation', min: 4, max: 60, step: 2, unit: 'MW' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const hw = p.width * 0.5, hh = p.height * 0.5, hl = p.length * 0.5;
            const vol = p.width * p.height * p.length;
            const massKg = calcMass(vol, grade, 0.22, 24) + p.coolingMW * 8;
            const buildGeo = () => {
                const g = new MechGeo();
                g.cbox([-hw, -hh, -hl], [hw, -hh * 0.35, hl], { color: col, mat, bevel: 0.03 });
                const n = Math.max(3, Math.round(p.finCount));
                for (let k = 0; k < n; k++) {
                    const z = -hl * 0.84 + (hl * 1.68) * (k / Math.max(1, n - 1));
                    g.cbox([-hw * 0.92, -hh * 0.35, z - 0.025], [hw * 0.92, hh, z + 0.025], {
                        color: palette.steel, mat: M.ALU, bevel: 0.008,
                    });
                }
                // Glowing inner thermal core strip
                g.cbox([-hw * 0.72, -hh * 0.3, -hl * 0.8], [hw * 0.72, hh * 0.42, hl * 0.8], {
                    color: linMix(palette.glow, [1, 0.25, 0.03], 0.55), mat: M.GLOW, bevel: 0.01,
                });
                return { bodyGeo: g };
            };
            return {
                bounds: { min: [-hw, -hh, -hl], max: [hw, hh, hl] },
                massKg,
                armorHp: vol * 160 * grade.armorFactor,
                dragArea: p.width * p.height * 0.7,
                colliders: [boxCol([0, 0, 0], [hw, hh, hl])],
                sockets: [sock('base', 'Base', 'struct', [0, -hh, 0], [0, -1, 0], [0, 0, -1])],
                stats: { coolingMW: p.coolingMW },
                buildGeo,
            };
        },
    },

    capacitor_bank: {
        type: 'capacitor_bank',
        label: 'Power Capacitor Bank',
        cat: 'system',
        summary: 'High-discharge energy cell supporting railguns, pulse lasers, and reactor surge power.',
        defaultMat: 'aero_titanium',
        defaultPaint: 'secondary',
        defaults: { radius: 0.32, length: 1.4, powerMW: 16 },
        schema: {
            radius: { label: 'Radius', min: 0.16, max: 0.9, step: 0.04, unit: 'm' },
            length: { label: 'Length', min: 0.5, max: 3.5, step: 0.1, unit: 'm' },
            powerMW: { label: 'Surge Output', min: 4, max: 80, step: 2, unit: 'MW' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const r = p.radius, hl = p.length * 0.5;
            const vol = Math.PI * r * r * p.length;
            const massKg = calcMass(vol, grade, 0.34, 25) + p.powerMW * 14;
            const buildGeo = () => {
                const g = new MechGeo();
                g.cyl(r, -hl, hl, { axis: 'z', color: col, mat, segs: 16 });
                for (const sz of [-0.65, 0, 0.65]) {
                    g.cyl(r * 1.07, sz * hl - 0.06, sz * hl + 0.06, { axis: 'z', color: palette.frame, mat: M.CAST, segs: 16 });
                }
                g.cyl(r * 1.03, -hl * 0.3, hl * 0.3, { axis: 'z', color: palette.glow, mat: M.GLOW, segs: 16 });
                return { bodyGeo: g };
            };
            return {
                bounds: { min: [-r * 1.08, -r * 1.08, -hl], max: [r * 1.08, r * 1.08, hl] },
                massKg,
                armorHp: vol * 210 * grade.armorFactor,
                dragArea: Math.PI * r * r * 0.8,
                colliders: [boxCol([0, 0, 0], [r, r, hl])],
                sockets: [sock('mount', 'Mount', 'struct', [0, -r, 0], [0, -1, 0], [0, 0, -1])],
                stats: { powerGenMW: p.powerMW },
                buildGeo,
            };
        },
    },

    gyro_stabilizer: {
        type: 'gyro_stabilizer',
        label: 'Control Moment Gyro',
        cat: 'system',
        summary: 'High-speed flywheel stabilizer boosting upright balance, airborne turn snap, and recoil recovery.',
        defaultMat: 'aero_titanium',
        defaultPaint: 'frame',
        defaults: { radius: 0.55, height: 0.45, torqueKNm: 180 },
        schema: {
            radius: { label: 'Flywheel R', min: 0.22, max: 1.4, step: 0.04, unit: 'm' },
            height: { label: 'Height', min: 0.18, max: 1.2, step: 0.04, unit: 'm' },
            torqueKNm: { label: 'Gyro Torque', min: 20, max: 1200, step: 20, unit: 'kN·m' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const r = p.radius, hh = p.height * 0.5;
            const vol = Math.PI * r * r * p.height;
            const massKg = calcMass(vol, grade, 0.38, 28) + p.torqueKNm * 0.9;
            const buildGeo = () => {
                const g = new MechGeo();
                g.cyl(r, -hh, hh, { axis: 'y', color: col, mat, segs: 20 });
                g.cyl(r * 1.06, -hh * 0.35, hh * 0.35, { axis: 'y', color: palette.accent, mat: M.PAINT, segs: 20 });
                g.cyl(r * 0.45, -hh * 1.12, hh * 1.12, { axis: 'y', color: palette.steel, mat: M.STEEL, segs: 16 });
                return { bodyGeo: g };
            };
            return {
                bounds: { min: [-r * 1.06, -hh * 1.12, -r * 1.06], max: [r * 1.06, hh * 1.12, r * 1.06] },
                massKg,
                armorHp: vol * 280 * grade.armorFactor,
                dragArea: r * p.height * 1.1,
                colliders: [boxCol([0, 0, 0], [r, hh, r])],
                sockets: [sock('base', 'Mount', 'struct', [0, -hh, 0], [0, -1, 0], [0, 0, -1])],
                stats: { gyroTorqueNm: p.torqueKNm * 1000, powerDrawMW: 0.5 + p.torqueKNm * 0.004 },
                buildGeo,
            };
        },
    },

    fuel_tank: {
        type: 'fuel_tank',
        label: 'Propellant Tank',
        cat: 'system',
        summary: 'Pressurized thruster propellant cell extending continuous boost and high-G flight endurance.',
        defaultMat: 'carbon_composite',
        defaultPaint: 'accent',
        defaults: { radius: 0.36, length: 1.8, fuelKg: 420 },
        schema: {
            radius: { label: 'Radius', min: 0.16, max: 1.0, step: 0.04, unit: 'm' },
            length: { label: 'Length', min: 0.5, max: 4.5, step: 0.1, unit: 'm' },
            fuelKg: { label: 'Propellant', min: 40, max: 4000, step: 20, unit: 'kg' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const r = p.radius, hl = p.length * 0.5;
            const vol = Math.PI * r * r * p.length;
            const massKg = calcMass(vol, grade, 0.12, 14) + p.fuelKg;
            const buildGeo = () => {
                const g = new MechGeo();
                g.lathe([
                    [0, -hl], [r * 0.55, -hl], [r * 0.92, -hl * 0.82], [r, -hl * 0.65],
                    [r, hl * 0.65], [r * 0.92, hl * 0.82], [r * 0.55, hl], [0, hl],
                ], { axis: 'z', color: col, mat, segs: 18, chamfer: r * 0.08 });
                for (const sz of [-0.45, 0.45]) {
                    g.cyl(r * 1.05, sz * hl - 0.05, sz * hl + 0.05, { axis: 'z', color: palette.frame, mat: M.CAST, segs: 18 });
                }
                return { bodyGeo: g };
            };
            return {
                bounds: { min: [-r * 1.05, -r * 1.05, -hl], max: [r * 1.05, r * 1.05, hl] },
                massKg,
                armorHp: vol * 160 * grade.armorFactor,
                dragArea: Math.PI * r * r * 0.72,
                colliders: [boxCol([0, 0, 0], [r, r, hl])],
                sockets: [sock('mount', 'Mount', 'struct', [0, r, 0], [0, 1, 0], [0, 0, -1])],
                stats: { fuelKg: p.fuelKg },
                buildGeo,
            };
        },
    },
};
