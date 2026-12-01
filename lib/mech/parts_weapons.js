// lib/mech/parts_weapons.js — Physically motivated ballistic, artillery, missile, and energy weapons.
// All barrels point along local -Z (forward). Each weapon emits cradle (`bodyGeo`) + recoiling barrel (`barrelGeo`).

import { MechGeo } from "./geo.js";
import { M, partPaint } from "./materials.js";

const sock = (id, label, kind, pos, normal, up = [0, 1, 0]) => ({ id, label, kind, pos, normal, up });
const boxCol = (center, half) => ({ center, half, rotation: [0, 0, 0, 1] });
const calcMass = (volM3, grade, fill = 0.34, baseKg = 15) => Math.max(baseKg, volM3 * grade.densityKgM3 * fill);

export const WEAPON_PARTS = {
    autocannon: {
        type: 'autocannon',
        label: 'Rotary Autocannon',
        cat: 'weapon',
        summary: 'High-rate multi-barrel kinetic cannon firing streams of armor-piercing tracer shells.',
        defaultMat: 'rha_steel',
        defaultPaint: 'frame',
        defaults: { caliberMm: 30, barrels: 4, barrelLen: 1.9, rof: 14 },
        schema: {
            caliberMm: { label: 'Caliber', min: 20, max: 45, step: 5, unit: 'mm' },
            barrels: { label: 'Barrels', min: 1, max: 6, step: 1, unit: '' },
            barrelLen: { label: 'Barrel Len', min: 1.0, max: 3.6, step: 0.1, unit: 'm' },
            rof: { label: 'Fire Rate', min: 4, max: 25, step: 1, unit: '/s' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const nb = Math.max(1, Math.round(p.barrels));
            const br = Math.max(0.025, (p.caliberMm / 1000) * 1.15);
            const clusterR = nb === 1 ? br * 1.6 : br * (1.2 + nb * 0.42);
            const recL = 0.72 + br * 6;
            const massKg = calcMass(clusterR * clusterR * 4 * (recL + p.barrelLen * 0.5), grade, 0.36, 48);
            const shellMassKg = Math.pow(p.caliberMm / 30, 3) * 0.42;
            const muzzleVel = 165;
            const buildGeo = () => {
                const rec = new MechGeo();
                rec.cbox([-clusterR * 1.35, -clusterR * 1.25, -recL * 0.45], [clusterR * 1.35, clusterR * 1.25, recL * 0.55], {
                    color: col, mat, bevel: clusterR * 0.2,
                });
                // Underslung ammo drum
                rec.cyl(clusterR * 1.05, -clusterR * 0.85, clusterR * 0.85, {
                    at: [0, -clusterR * 1.6, recL * 0.08], axis: 'x', color: palette.secondary, mat: M.PAINT, segs: 16,
                });
                const bar = new MechGeo();
                const z0 = -recL * 0.42, z1 = z0 - p.barrelLen;
                if (nb === 1) {
                    bar.cyl(br, z1, z0, { axis: 'z', color: palette.steel, mat: M.STEEL, segs: 12 });
                    bar.cyl(br * 1.65, z1 - 0.16, z1 + 0.06, { axis: 'z', color: palette.frame, mat: M.CAST, segs: 10 });
                } else {
                    for (let k = 0; k < nb; k++) {
                        const a = (k / nb) * Math.PI * 2;
                        bar.cyl(br * 0.85, z1, z0, {
                            at: [Math.cos(a) * clusterR * 0.65, Math.sin(a) * clusterR * 0.65, 0],
                            axis: 'z', color: palette.steel, mat: M.STEEL, segs: 8,
                        });
                    }
                    // Cooling clamp rings along barrel bundle
                    for (const f of [0.25, 0.62, 0.92]) {
                        const zc = z0 + (z1 - z0) * f;
                        bar.cyl(clusterR * 1.08, zc - 0.05, zc + 0.05, { axis: 'z', color: palette.frame, mat: M.CAST, segs: 14 });
                    }
                }
                return { bodyGeo: rec, subGeos: { barrel: { geo: bar, pivot: [0, 0, 0] } } };
            };
            const muzzleZ = -recL * 0.42 - p.barrelLen - 0.1;
            return {
                bounds: { min: [-clusterR * 1.35, -clusterR * 2.65, muzzleZ], max: [clusterR * 1.35, clusterR * 1.25, recL * 0.55] },
                massKg,
                armorHp: massKg * 2.2 * grade.armorFactor,
                dragArea: clusterR * clusterR * 5,
                colliders: [boxCol([0, 0, -p.barrelLen * 0.25], [clusterR * 1.2, clusterR * 1.2, (recL + p.barrelLen) * 0.45])],
                sockets: [sock('mount', 'Weapon Mount', 'weapon', [0, 0, recL * 0.52], [0, 0, 1])],
                stats: {
                    weapon: {
                        kind: 'autocannon',
                        caliberMm: p.caliberMm,
                        rof: p.rof,
                        muzzleVel,
                        shellMassKg,
                        shellRadius: Math.max(0.08, p.caliberMm * 0.004),
                        recoilNs: shellMassKg * muzzleVel * 2.2,
                        heatPerShot: 0.45 * (p.caliberMm / 30),
                        blastRadius: 1.4,
                        impactScale: 2.2,
                        gravityScale: 0.35,
                        muzzles: [[0, 0, muzzleZ]],
                        recoilStroke: 0.12,
                        rotary: nb > 1,
                    },
                    powerDrawMW: 0.4,
                },
                buildGeo,
            };
        },
    },

    heavy_cannon: {
        type: 'heavy_cannon',
        label: 'Heavy Battle Cannon',
        cat: 'weapon',
        summary: 'High-velocity smoothbore cannon with fume extractor and heavy armor-breaching shell impact.',
        defaultMat: 'rha_steel',
        defaultPaint: 'secondary',
        defaults: { caliberMm: 130, barrelLen: 4.2, breechScale: 1.0 },
        schema: {
            caliberMm: { label: 'Caliber', min: 90, max: 165, step: 5, unit: 'mm' },
            barrelLen: { label: 'Barrel Len', min: 2.2, max: 7.0, step: 0.2, unit: 'm' },
            breechScale: { label: 'Mantlet Size', min: 0.7, max: 1.5, step: 0.05, unit: '' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const r = (p.caliberMm / 1000) * 1.05;
            const bs = p.breechScale;
            const bw = r * 3.1 * bs, bh = r * 2.8 * bs, bl = r * 7.2 * bs;
            const massKg = calcMass(bw * bh * bl * 2.5 + Math.PI * r * r * p.barrelLen * 1.4, grade, 0.36, 380);
            const shellMassKg = Math.pow(p.caliberMm / 120, 3) * 24;
            const muzzleVel = 148;
            const buildGeo = () => {
                const cradle = new MechGeo();
                cradle.taperBox({ y0: -bh, y1: bh, bx: bw, bz: bl * 0.55, tx: bw * 0.85, tz: bl * 0.48, bevel: 0.06, color: col, mat });
                cradle.cbox([-bw * 0.9, bh * 0.65, -bl * 0.35], [bw * 0.9, bh * 0.95, bl * 0.25], { color: palette.accent, mat: M.PAINT, bevel: 0.02 });
                const bar = new MechGeo();
                const z0 = -bl * 0.45, z1 = z0 - p.barrelLen;
                // Thermal sleeve, bore evacuator, tapered barrel & muzzle collar
                bar.cyl(r * 1.38, z0 - p.barrelLen * 0.32, z0 + 0.1, { axis: 'z', color: palette.frame, mat: M.CAST, segs: 16 });
                bar.cyl(r * 1.52, z0 - p.barrelLen * 0.52, z0 - p.barrelLen * 0.36, { axis: 'z', color: col, mat, segs: 16 });
                bar.cyl(r * 1.04, z1, z0 - p.barrelLen * 0.3, { axis: 'z', color: palette.steel, mat: M.STEEL, segs: 16 });
                bar.cbox([-r * 1.7, -r * 1.4, z1 - 0.36], [r * 1.7, r * 1.4, z1 + 0.04], { color: palette.frame, mat: M.CAST, bevel: 0.03 });
                return { bodyGeo: cradle, subGeos: { barrel: { geo: bar, pivot: [0, 0, 0] } } };
            };
            const muzzleZ = -bl * 0.45 - p.barrelLen - 0.38;
            return {
                bounds: { min: [-bw, -bh, muzzleZ], max: [bw, bh, bl * 0.55] },
                massKg,
                armorHp: massKg * 2.5 * grade.armorFactor,
                dragArea: bw * bh * 3.5,
                colliders: [boxCol([0, 0, -p.barrelLen * 0.2], [bw, bh, bl * 0.6 + p.barrelLen * 0.35])],
                sockets: [sock('mount', 'Breech Mount', 'weapon', [0, 0, bl * 0.55], [0, 0, 1])],
                stats: {
                    weapon: {
                        kind: 'heavy_cannon',
                        caliberMm: p.caliberMm,
                        rof: 0.65,
                        muzzleVel,
                        shellMassKg,
                        shellRadius: Math.max(0.22, p.caliberMm * 0.0022),
                        recoilNs: shellMassKg * muzzleVel * 8.5,
                        heatPerShot: 7.5,
                        blastRadius: 4.5,
                        impactScale: 22,
                        gravityScale: 0.75,
                        muzzles: [[0, 0, muzzleZ]],
                        recoilStroke: 0.48,
                    },
                    powerDrawMW: 0.6,
                },
                buildGeo,
            };
        },
    },

    howitzer_artillery: {
        type: 'howitzer_artillery',
        label: 'Siege Howitzer Artillery',
        cat: 'weapon',
        summary: 'Massive long-caliber indirect/direct siege howitzer with twin recoil recuperators & ballistic arc computer.',
        defaultMat: 'rha_steel',
        defaultPaint: 'secondary',
        defaults: { caliberMm: 203, barrelLen: 6.4, brakeBaffles: 2 },
        schema: {
            caliberMm: { label: 'Caliber', min: 155, max: 260, step: 10, unit: 'mm' },
            barrelLen: { label: 'Barrel Len', min: 3.8, max: 10.5, step: 0.2, unit: 'm' },
            brakeBaffles: { label: 'Muzzle Baffles', min: 1, max: 3, step: 1, unit: '' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const r = (p.caliberMm / 1000) * 1.12;
            const bw = r * 3.2, bh = r * 2.8, bl = r * 8.2;
            const massKg = calcMass(bw * bh * bl * 3.0 + Math.PI * r * r * p.barrelLen * 1.8, grade, 0.38, 1250);
            const shellMassKg = Math.pow(p.caliberMm / 155, 3) * 48;
            const muzzleVel = 112;
            const buildGeo = () => {
                const cradle = new MechGeo();
                // Massive armored breech block & cradle rails
                cradle.cbox([-bw, -bh * 0.9, -bl * 0.42], [bw, bh * 0.9, bl * 0.58], { color: col, mat, bevel: 0.08 });
                cradle.cbox([-bw * 0.72, -bh * 1.15, -bl * 0.95], [bw * 0.72, -bh * 0.45, bl * 0.45], { color: palette.frame, mat: M.CAST, bevel: 0.04 });
                // Twin hydraulic recoil recuperator cylinders flanking the barrel
                for (const sx of [-1, 1]) {
                    cradle.cyl(r * 0.68, -bl * 1.05, bl * 0.48, { at: [sx * r * 1.85, bh * 0.58, 0], axis: 'z', color: palette.frame, mat: M.CAST, segs: 12 });
                    cradle.cyl(r * 0.38, -bl * 1.35, -bl * 0.95, { at: [sx * r * 1.85, bh * 0.58, 0], axis: 'z', color: palette.chrome, mat: M.CHROME, segs: 12 });
                }
                // Recoiling long-tom barrel + double/triple baffle muzzle brake
                const bar = new MechGeo();
                const z0 = -bl * 0.35, z1 = z0 - p.barrelLen;
                bar.cyl(r * 1.48, z0 - p.barrelLen * 0.28, z0 + 0.3, { axis: 'z', color: palette.frame, mat: M.CAST, segs: 18 });
                bar.cyl(r * 1.12, z1, z0 - p.barrelLen * 0.25, { axis: 'z', color: palette.steel, mat: M.STEEL, segs: 18 });
                // Heavy baffled muzzle brake
                const nb = Math.max(1, Math.round(p.brakeBaffles));
                const mbLen = 0.28 * nb + 0.16;
                bar.cbox([-r * 2.1, -r * 1.55, z1 - mbLen], [r * 2.1, r * 1.55, z1 + 0.06], { color: palette.frame, mat: M.CAST, bevel: 0.04 });
                for (let k = 0; k < nb; k++) {
                    const zb = z1 - 0.12 - k * 0.28;
                    bar.cbox([-r * 2.22, -r * 0.65, zb - 0.14], [r * 2.22, r * 0.65, zb], { color: palette.accent, mat: M.PAINT, bevel: 0.015 });
                }
                return { bodyGeo: cradle, subGeos: { barrel: { geo: bar, pivot: [0, 0, 0] } } };
            };
            const muzzleZ = -bl * 0.35 - p.barrelLen - (0.28 * p.brakeBaffles + 0.2);
            return {
                bounds: { min: [-bw, -bh * 1.15, muzzleZ], max: [bw, bh * 1.1, bl * 0.58] },
                massKg,
                armorHp: massKg * 2.8 * grade.armorFactor,
                dragArea: bw * bh * 4.2,
                colliders: [boxCol([0, 0, -p.barrelLen * 0.22], [bw, bh, bl * 0.5 + p.barrelLen * 0.4])],
                sockets: [sock('mount', 'Trunnion Mount', 'weapon', [0, 0, bl * 0.2], [0, -1, 0], [0, 0, -1])],
                stats: {
                    weapon: {
                        kind: 'howitzer_artillery',
                        caliberMm: p.caliberMm,
                        rof: 0.34,
                        muzzleVel,
                        shellMassKg,
                        shellRadius: Math.max(0.32, p.caliberMm * 0.0024),
                        recoilNs: shellMassKg * muzzleVel * 14.0,
                        heatPerShot: 14,
                        blastRadius: 8.5,
                        impactScale: 48,
                        gravityScale: 1.0,
                        isArtillery: true,
                        muzzles: [[0, 0, muzzleZ]],
                        recoilStroke: 0.85,
                    },
                    powerDrawMW: 0.8,
                },
                buildGeo,
            };
        },
    },

    railgun: {
        type: 'railgun',
        label: 'Electromagnetic Railgun',
        cat: 'weapon',
        summary: 'Twin-rail hypervelocity kinetic accelerator with plasma channel. Punches straight through heavy structures.',
        defaultMat: 'aero_titanium',
        defaultPaint: 'primary',
        defaults: { railLen: 5.2, gapMm: 80, powerDrawMJ: 24 },
        schema: {
            railLen: { label: 'Rail Length', min: 2.4, max: 9.0, step: 0.2, unit: 'm' },
            gapMm: { label: 'Bore Gap', min: 40, max: 140, step: 10, unit: 'mm' },
            powerDrawMJ: { label: 'Discharge', min: 8, max: 80, step: 4, unit: 'MJ' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const g = p.gapMm / 1000;
            const bw = 0.26 + g * 2.2, bh = 0.32 + g * 2.4, bl = 1.45;
            const massKg = calcMass(bw * bh * (bl + p.railLen * 0.45) * 3, grade, 0.32, 320) + p.powerDrawMJ * 14;
            const muzzleVel = 285;
            const shellMassKg = 12 + p.powerDrawMJ * 0.55;
            const buildGeo = () => {
                const body = new MechGeo();
                body.cbox([-bw, -bh, -bl * 0.4], [bw, bh, bl * 0.6], { color: col, mat, bevel: 0.06 });
                const bar = new MechGeo();
                const z0 = -bl * 0.38, z1 = z0 - p.railLen;
                // Upper and lower armored rail housings with exposed glowing plasma channel between them
                for (const sy of [-1, 1]) {
                    bar.cbox([-bw * 0.65, sy * (g * 0.65 + bh * 0.32) - bh * 0.28, z1], [bw * 0.65, sy * (g * 0.65 + bh * 0.32) + bh * 0.28, z0], {
                        color: col, mat, bevel: 0.04,
                    });
                    // Copper electromagnetic induction busbars
                    bar.cbox([-bw * 0.38, sy * (g * 0.55) - 0.03, z1 + 0.1], [bw * 0.38, sy * (g * 0.55) + 0.03, z0], {
                        color: palette.copper, mat: M.STEEL, bevel: 0.008,
                    });
                }
                // Glowing accelerator plasma strip along bore
                bar.cbox([-bw * 0.24, -g * 0.32, z1 + 0.08], [bw * 0.24, g * 0.32, z0], {
                    color: palette.glow, mat: M.GLOW, bevel: 0.005,
                });
                // Structural coil ribs along rails
                const ribs = Math.max(3, Math.round(p.railLen * 0.9));
                for (let k = 0; k < ribs; k++) {
                    const zr = z0 - p.railLen * ((k + 0.5) / ribs);
                    bar.cbox([-bw * 0.82, -bh * 0.92, zr - 0.07], [bw * 0.82, bh * 0.92, zr + 0.07], {
                        color: palette.frame, mat: M.CAST, bevel: 0.02,
                    });
                }
                return { bodyGeo: body, subGeos: { barrel: { geo: bar, pivot: [0, 0, 0] } } };
            };
            const muzzleZ = -bl * 0.38 - p.railLen - 0.1;
            return {
                bounds: { min: [-bw, -bh, muzzleZ], max: [bw, bh, bl * 0.6] },
                massKg,
                armorHp: massKg * 2.3 * grade.armorFactor,
                dragArea: bw * bh * 3.8,
                colliders: [boxCol([0, 0, -p.railLen * 0.25], [bw, bh, (bl + p.railLen) * 0.45])],
                sockets: [sock('mount', 'Rail Mount', 'weapon', [0, 0, bl * 0.58], [0, 0, 1])],
                stats: {
                    weapon: {
                        kind: 'railgun',
                        caliberMm: p.gapMm,
                        rof: 0.42,
                        muzzleVel,
                        shellMassKg,
                        shellRadius: 0.18,
                        recoilNs: shellMassKg * muzzleVel * 4.5,
                        heatPerShot: 11 + p.powerDrawMJ * 0.25,
                        blastRadius: 3.8,
                        impactScale: 42,
                        gravityScale: 0.15,
                        muzzles: [[0, 0, muzzleZ]],
                        recoilStroke: 0.22,
                    },
                    powerDrawMW: p.powerDrawMJ * 0.22,
                },
                buildGeo,
            };
        },
    },

    missile_pod: {
        type: 'missile_pod',
        label: 'MLRS Missile Salvo Pod',
        cat: 'weapon',
        summary: 'Multi-cell armored rocket artillery / missile launcher. Ripple-fires arced or direct salvos.',
        defaultMat: 'rha_steel',
        defaultPaint: 'secondary',
        defaults: { cols: 4, rows: 3, tubeRadius: 0.11, arced: true },
        schema: {
            cols: { label: 'Columns', min: 2, max: 6, step: 1, unit: '' },
            rows: { label: 'Rows', min: 2, max: 6, step: 1, unit: '' },
            tubeRadius: { label: 'Tube Radius', min: 0.06, max: 0.22, step: 0.02, unit: 'm' },
            arced: { label: 'High-Arc Salvo' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const nc = Math.max(2, Math.round(p.cols)), nr = Math.max(2, Math.round(p.rows));
            const tr = p.tubeRadius, pitch = tr * 2.45;
            const hw = nc * pitch * 0.5 + 0.12, hh = nr * pitch * 0.5 + 0.12, hl = tr * 8.5 + 0.35;
            const cells = nc * nr;
            const massKg = calcMass(hw * 2 * hh * 2 * hl * 2, grade, 0.22, 65) + cells * (tr * tr * 1400);
            const muzzles = [];
            for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
                const x = (c - (nc - 1) * 0.5) * pitch;
                const y = (r - (nr - 1) * 0.5) * pitch;
                muzzles.push([x, y, -hl - 0.08]);
            }
            const buildGeo = () => {
                const g = new MechGeo();
                // Armored launcher pod box
                g.cbox([-hw, -hh, -hl], [hw, hh, hl], { color: col, mat, bevel: 0.06 });
                g.cbox([-hw * 1.03, -hh * 0.3, -hl * 0.65], [hw * 1.03, hh * 0.3, hl * 0.55], {
                    color: palette.accent, mat: M.PAINT, bevel: 0.02,
                });
                // Individual missile launch tubes & red warhead tips visible at front face
                for (const m of muzzles) {
                    g.cyl(tr * 0.95, -hl - 0.04, -hl + 0.08, { at: [m[0], m[1], 0], axis: 'z', color: palette.frame, mat: M.CAST, segs: 10 });
                    g.cyl(tr * 0.62, -hl - 0.08, -hl - 0.01, { at: [m[0], m[1], 0], axis: 'z', color: palette.accent, mat: M.PAINT, segs: 8 });
                }
                return { bodyGeo: g };
            };
            return {
                bounds: { min: [-hw * 1.04, -hh, -hl - 0.1], max: [hw * 1.04, hh, hl] },
                massKg,
                armorHp: massKg * 1.8 * grade.armorFactor,
                dragArea: hw * hh * 3.6,
                colliders: [boxCol([0, 0, 0], [hw, hh, hl])],
                sockets: [
                    sock('bottom', 'Base Mount', 'weapon', [0, -hh, 0], [0, -1, 0], [0, 0, -1]),
                    sock('rear', 'Rear Mount', 'weapon', [0, 0, hl], [0, 0, 1]),
                ],
                stats: {
                    weapon: {
                        kind: 'missile_pod',
                        caliberMm: Math.round(tr * 1800),
                        rof: 0.32,
                        salvoCount: Math.min(8, Math.max(3, Math.ceil(cells * 0.5))),
                        muzzleVel: 68,
                        shellMassKg: 18 * (tr / 0.11),
                        shellRadius: Math.max(0.14, tr * 1.4),
                        recoilNs: 350,
                        heatPerShot: 5.5,
                        blastRadius: 6.2,
                        impactScale: 24,
                        gravityScale: p.arced ? 0.55 : 0.18,
                        arced: !!p.arced,
                        muzzles,
                        recoilStroke: 0,
                    },
                    powerDrawMW: 0.35,
                },
                buildGeo,
            };
        },
    },

    pulse_laser: {
        type: 'pulse_laser',
        label: 'High-Energy Pulse Laser',
        cat: 'weapon',
        summary: 'Zero-drop optical beam emitter with high reactor draw and thermal load. Precision aerial & anti-armor cutter.',
        defaultMat: 'aero_titanium',
        defaultPaint: 'primary',
        defaults: { apertureMm: 160, barrelLen: 2.3, beamMW: 22 },
        schema: {
            apertureMm: { label: 'Aperture', min: 80, max: 320, step: 20, unit: 'mm' },
            barrelLen: { label: 'Lens Barrel', min: 1.0, max: 4.2, step: 0.1, unit: 'm' },
            beamMW: { label: 'Beam Power', min: 6, max: 80, step: 2, unit: 'MW' },
        },
        build(p, palette, matGrade, paintSlot, customHex) {
            const { col, mat, grade } = partPaint(palette, paintSlot, matGrade, customHex);
            const r = (p.apertureMm / 1000) * 1.15;
            const bw = r * 1.75, bh = r * 1.65, bl = 1.05;
            const massKg = calcMass(bw * bh * (bl + p.barrelLen * 0.6) * 2.4, grade, 0.26, 65) + p.beamMW * 12;
            const buildGeo = () => {
                const body = new MechGeo();
                body.cbox([-bw, -bh, -bl * 0.4], [bw, bh, bl * 0.6], { color: col, mat, bevel: 0.05 });
                // Cooling fin shroud along barrel
                const z0 = -bl * 0.38, z1 = z0 - p.barrelLen;
                body.cyl(r * 1.12, z1, z0, { axis: 'z', color: palette.frame, mat: M.CAST, segs: 16 });
                for (let k = 0; k < 5; k++) {
                    const zf = z0 - p.barrelLen * (0.18 + k * 0.16);
                    body.cyl(r * 1.38, zf - 0.04, zf + 0.04, { axis: 'z', color: palette.steel, mat: M.ALU, segs: 16 });
                }
                // Glowing focusing aperture lens
                body.cyl(r * 0.78, z1 - 0.08, z1 + 0.04, { axis: 'z', color: palette.glow, mat: M.GLOW, segs: 16 });
                return { bodyGeo: body };
            };
            const muzzleZ = -bl * 0.38 - p.barrelLen - 0.1;
            return {
                bounds: { min: [-bw, -bh, muzzleZ], max: [bw, bh, bl * 0.6] },
                massKg,
                armorHp: massKg * 2.1 * grade.armorFactor,
                dragArea: bw * bh * 3.0,
                colliders: [boxCol([0, 0, -p.barrelLen * 0.25], [bw, bh, (bl + p.barrelLen) * 0.45])],
                sockets: [sock('mount', 'Emitter Mount', 'weapon', [0, 0, bl * 0.58], [0, 0, 1])],
                stats: {
                    weapon: {
                        kind: 'pulse_laser',
                        caliberMm: p.apertureMm,
                        rof: 2.2,
                        beamMW: p.beamMW,
                        muzzleVel: 900,
                        shellMassKg: 0,
                        recoilNs: 0,
                        heatPerShot: 3.5 + p.beamMW * 0.28,
                        blastRadius: 2.2,
                        impactScale: 10 + p.beamMW * 0.65,
                        muzzles: [[0, 0, muzzleZ]],
                        recoilStroke: 0,
                    },
                    powerDrawMW: p.beamMW * 0.45,
                },
                buildGeo,
            };
        },
    },
};
