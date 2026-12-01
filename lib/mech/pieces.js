// lib/mech/pieces.js — the foundational pieces a mech is built from.
//
// A piece is built in its own frame: its base on the surface it is mounted to,
// +Y out of that surface (so a piece placed on a face stands on it), -Z
// forward. Structure (frames, beams, rounded hulls), armour (plates, wedges,
// fins) and machinery (joints, feet, wheels, thrusters, reactors, batteries,
// cockpits, gyros, weapons) are all pieces; what a mech is (a walker, a
// tank, a jumper) is found from how they are put together (compile.js), not
// chosen.
//
// A joint is two halves: `geo`, which stays with what it is mounted on, and
// `geoOut`, which turns about the joint's pivot and carries every piece
// mounted on it. Its output frame has its origin at the pivot and the
// piece's own axes at angle 0.
//
// Each build returns { geo, geoOut?, joint?, bounds, stats, role?, ... }:
//   stats: massKg, cost (credits), armor (hit points), powerMW (supplied),
//          drawMW (at full effort), idleMW, storeMJ, torqueKNm, thrustKN.
// The balance is physical where it can be: a joint draws its rated torque at
// ~2 rad/s, a thruster its thrust times half its exhaust speed, a piece
// costs its material by the kilogram plus what its machinery costs.

import { MechGeo } from "./geo.js";
import { M, partPaint, getMaterialGrade, srgbToLin } from "./materials.js";

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/** The balance's constants, in one place. */
export const BALANCE = {
    jointOmega: 2.0,          // rad/s a joint turns at full effort
    motorEff: 0.85,
    jointKgPerKNm: 0.9,       // actuator mass per kN·m of rated torque
    jointCostPerKNm: 11,
    exhaustMS: 380,           // a thruster's exhaust speed: MW = kN · v / 2 / 1000
    thrusterKgPerKN: 2.4,
    thrusterCostPerKN: 28,
    reactorKgPerMW: 95,
    reactorCostPerMW: 1100,
    batteryKgPerMJ: 9,
    batteryCostPerMJ: 140,
    wheelKgPerKW: 0.9,
    wheelCostPerKW: 7,
    armorPerKg: 0.55,         // hit points per kg of armour material, times its grade's factor
};

// ── Paint ───────────────────────────────────────────────────────────────────

function paints(ctx) {
    const pal = ctx.pal;
    const main = partPaint(pal, ctx.slot, ctx.grade.id, ctx.customHex);
    return {
        main: { color: main.col, mat: main.mat },
        trim: { color: pal.secondary, mat: M.PAINT },
        frame: { color: pal.frame, mat: M.CAST },
        steel: { color: pal.steel, mat: M.STEEL },
        dark: { color: pal.darkSteel, mat: M.STEEL },
        chrome: { color: pal.chrome, mat: M.CHROME },
        glow: { color: pal.glow, mat: M.GLOW },
        accent: { color: pal.accent, mat: M.PAINT },
        rubber: { color: pal.rubber, mat: M.RUBBER },
        glass: { color: pal.canopy, mat: M.CANOPY },
    };
}

function boundsOf(...geos) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const g of geos) {
        if (!g) continue;
        for (let k = 0; k < g.p.length; k += 3) {
            for (let a = 0; a < 3; a++) {
                const v = g.p[k + a];
                if (v < min[a]) min[a] = v;
                if (v > max[a]) max[a] = v;
            }
        }
    }
    if (!Number.isFinite(min[0])) return { min: [-0.1, 0, -0.1], max: [0.1, 0.2, 0.1] };
    return { min, max };
}

// An outline for prism() and ring() runs counter-clockwise: its angle in
// (x, z) increases, as (-1,-1), (1,-1), (1,1), (-1,1) does, so prism()'s top
// faces +y.

/** Regular n-gon outline (x, z) of radius r. */
function ngon(n, rx, rz = rx, phase = Math.PI / n) {
    const out = [];
    for (let k = 0; k < n; k++) {
        const a = phase + (k / n) * TAU;
        out.push([Math.cos(a) * rx, Math.sin(a) * rz]);
    }
    return out;
}

/** Rectangle (x, z) with its corners clipped by c; `taper` narrows the +z end. */
function clippedRect(hw, hl, c = 0, taper = 0) {
    const hw1 = hw * (1 - taper);
    const c0 = Math.min(c, hw * 0.9, hl * 0.9), c1 = Math.min(c, hw1 * 0.9, hl * 0.9);
    const pts = [
        [-hw + c0, -hl], [hw - c0, -hl], [hw, -hl + c0],
        [hw1, hl - c1], [hw1 - c1, hl], [-hw1 + c1, hl], [-hw1, hl - c1],
        [-hw, -hl + c0],
    ];
    // Drop repeated corners (c = 0).
    const out = [];
    for (const p of pts) {
        const q = out[out.length - 1];
        if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6) out.push(p);
    }
    if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-6) out.pop();
    return out;
}

const structMass = (vol, fill, grade) => Math.max(1, vol * fill * grade.densityKgM3);
const matCost = (kg, grade) => kg * (grade.costPerKg ?? 10);

// ── Structure ───────────────────────────────────────────────────────────────

const block = {
    type: 'block', label: 'Frame Block', cat: 'structure',
    summary: 'A chamfered structural box: the bones of a torso, pelvis or limb.',
    defaults: { w: 1.0, h: 0.6, d: 1.0, chamfer: 0.08, style: 'plain' },
    schema: {
        w: { min: 0.1, max: 6, step: 0.05, label: 'Width' },
        h: { min: 0.1, max: 6, step: 0.05, label: 'Height' },
        d: { min: 0.1, max: 6, step: 0.05, label: 'Depth' },
        chamfer: { min: 0, max: 0.6, step: 0.01, label: 'Chamfer' },
        style: { options: ['plain', 'panelled', 'ribbed'], label: 'Style' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        const hw = p.w / 2, hd = p.d / 2;
        const ch = Math.min(p.chamfer, Math.min(p.w, p.h, p.d) * 0.42);
        g.cbox([-hw, 0, -hd], [hw, p.h, hd], { bevel: ch, ...P.main });
        if (p.style === 'panelled') {
            // A raised panel on each side face, inset from the chamfers.
            const ix = hw - ch - 0.02, iy0 = ch + 0.03, iy1 = p.h - ch - 0.03, iz = hd - ch - 0.02, t = Math.min(0.035, p.w * 0.04);
            if (iy1 > iy0 && ix > 0.05 && iz > 0.05) {
                for (const s of [-1, 1]) {
                    g.cbox([s > 0 ? hw - 0.004 : -hw - t + 0.004, iy0, -iz], [s > 0 ? hw + t - 0.004 : -hw + 0.004, iy1, iz], { bevel: t * 0.6, ...P.trim });
                    g.cbox([-ix, iy0, s > 0 ? hd - 0.004 : -hd - t + 0.004], [ix, iy1, s > 0 ? hd + t - 0.004 : -hd + 0.004], { bevel: t * 0.6, ...P.trim });
                }
            }
        } else if (p.style === 'ribbed') {
            const n = Math.max(2, Math.round(p.h / 0.22));
            const t = Math.min(0.04, p.h / n * 0.3);
            for (let k = 1; k < n; k++) {
                const y = (k / n) * p.h;
                g.cbox([-hw - t, y - t, -hd - t], [hw + t, y + t, hd + t], { bevel: t * 0.5, ...P.frame });
            }
        }
        const vol = p.w * p.h * p.d;
        const massKg = structMass(vol, 0.09, ctx.grade);
        return {
            geo: g, stats: {
                massKg, cost: matCost(massKg, ctx.grade) + 40,
                armor: massKg * BALANCE.armorPerKg * ctx.grade.armorFactor * 0.6,
            },
        };
    },
};

const beam = {
    type: 'beam', label: 'Beam', cat: 'structure',
    summary: 'A long member along its mount’s normal: thighs, shins, booms and arms.',
    defaults: { length: 1.4, width: 0.26, depth: 0.32, profile: 'box' },
    schema: {
        length: { min: 0.2, max: 8, step: 0.05, label: 'Length' },
        width: { min: 0.05, max: 2, step: 0.01, label: 'Width' },
        depth: { min: 0.05, max: 2, step: 0.01, label: 'Depth' },
        profile: { options: ['box', 'round', 'truss', 'armored'], label: 'Profile' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        const hw = p.width / 2, hd = p.depth / 2, L = p.length;
        if (p.profile === 'round') {
            g.cyl(Math.min(hw, hd), 0, L, { axis: 'y', segs: 18, chamfer: Math.min(hw, hd) * 0.2, ...P.main });
            for (const y of [L * 0.08, L * 0.92]) g.cyl(Math.min(hw, hd) * 1.15, y - 0.04, y + 0.04, { axis: 'y', segs: 18, ...P.frame });
        } else if (p.profile === 'truss') {
            // trussBox runs along z; turned to run along y.
            const t = new MechGeo();
            t.trussBox([-hw, -hd, 0], [hw, hd, L], Math.max(0.014, Math.min(hw, hd) * 0.13), Math.max(2, Math.round(L / Math.max(0.3, p.depth))), { ...P.frame });
            g.xform(([x, y, z]) => [x, z, -y], () => g.append(t));
            for (const y of [0, L]) g.cbox([-hw * 1.1, y - 0.04, -hd * 1.1], [hw * 1.1, y + 0.04, hd * 1.1], { bevel: 0.015, ...P.main });
        } else {
            const ch = Math.min(hw, hd) * 0.35;
            g.cbox([-hw, 0, -hd], [hw, L, hd], { bevel: ch, ...P.main });
            if (p.profile === 'armored') {
                // A shaped guard down its front (-z), narrowing toward the far end.
                const t = Math.min(0.12, p.depth * 0.3);
                const guard = new MechGeo();
                guard.prism(clippedRect(hw * 1.15, L * 0.42, hw * 0.6, 0.15), 0, t, { bevel: t * 0.45, ...P.trim });
                // (x, y, z) -> (x, z + L/2, -hd - y): a rotation taking the guard's +y to -z.
                g.xform(([x, y, z]) => [x, z + L / 2, -hd - y], () => g.append(guard));
            }
            // End collars.
            for (const y of [0, L]) g.cbox([-hw * 1.12, y - Math.min(0.06, L * 0.05), -hd * 1.12], [hw * 1.12, y + Math.min(0.06, L * 0.05), hd * 1.12], { bevel: 0.02, ...P.frame });
        }
        const vol = p.width * p.depth * L;
        const massKg = structMass(vol, p.profile === 'truss' ? 0.06 : 0.2, ctx.grade);
        return { geo: g, stats: { massKg, cost: matCost(massKg, ctx.grade) + 30, armor: massKg * BALANCE.armorPerKg * ctx.grade.armorFactor * 0.4 } };
    },
};

const hull = {
    type: 'hull', label: 'Rounded Hull', cat: 'structure',
    summary: 'A smooth shell from a soft box to an egg or dome: torsos, heads, pods and cowls.',
    defaults: { w: 1.6, h: 1.2, d: 1.4, round: 0.55, bottom: 0.5, taper: 0.85, lean: 0, bands: 1 },
    schema: {
        w: { min: 0.15, max: 8, step: 0.05, label: 'Width' },
        h: { min: 0.1, max: 8, step: 0.05, label: 'Height' },
        d: { min: 0.15, max: 8, step: 0.05, label: 'Depth' },
        round: { min: 0, max: 1, step: 0.01, label: 'Roundness' },
        bottom: { min: 0, max: 1, step: 0.01, label: 'Flat base' },
        taper: { min: 0.3, max: 1.6, step: 0.01, label: 'Top taper' },
        lean: { min: -2, max: 2, step: 0.01, label: 'Lean' },
        bands: { min: 0, max: 6, step: 1, label: 'Panel bands' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        g.shell({ hx: p.w / 2, hz: p.d / 2, h: p.h, round: p.round, bottom: p.bottom, taper: p.taper, lean: p.lean, bands: p.bands, ...P.main });
        const vol = p.w * p.h * p.d * (0.52 + 0.48 * (1 - p.round)) * (1 - 0.25 * p.bottom);
        const massKg = structMass(vol, 0.05, ctx.grade);
        return { geo: g, stats: { massKg, cost: matCost(massKg, ctx.grade) + 60, armor: massKg * BALANCE.armorPerKg * ctx.grade.armorFactor * 0.8 } };
    },
};

// ── Armour ──────────────────────────────────────────────────────────────────

const plate = {
    type: 'plate', label: 'Armor Plate', cat: 'armor',
    summary: 'A bevelled slab of armour, tapered and clipped to shape: lay them over a frame.',
    defaults: { w: 1.0, l: 1.0, t: 0.08, bevel: 0.03, taper: 0, corner: 0.12, style: 'plain' },
    schema: {
        w: { min: 0.1, max: 6, step: 0.02, label: 'Width' },
        l: { min: 0.1, max: 6, step: 0.02, label: 'Length' },
        t: { min: 0.01, max: 0.5, step: 0.005, label: 'Thickness' },
        bevel: { min: 0, max: 0.2, step: 0.005, label: 'Bevel' },
        taper: { min: 0, max: 0.9, step: 0.01, label: 'Taper' },
        corner: { min: 0, max: 1.5, step: 0.01, label: 'Corner clip' },
        style: { options: ['plain', 'riveted', 'striped'], label: 'Style' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        const outline = clippedRect(p.w / 2, p.l / 2, p.corner, p.taper);
        g.prism(outline, 0, p.t, { bevel: Math.min(p.bevel, p.t * 0.6), ...P.main });
        if (p.style === 'riveted') {
            const inset = Math.max(0.05, p.corner * 0.5 + 0.06);
            const s = Math.min(0.03, p.t * 0.5 + 0.008);
            for (const [x, z] of outline.map(([x, z]) => [x * (1 - inset / Math.max(0.1, Math.abs(x) + 1e-3) * 0.5), z * 0.86])) {
                g.bolt([x * 0.88, p.t, z], 'y', s, P.steel);
            }
        } else if (p.style === 'striped') {
            // A hazard band across the plate's front third.
            const band = new MechGeo();
            const hw = p.w / 2 * 0.92, z0 = -p.l / 2 * 0.72, z1 = -p.l / 2 * 0.42;
            band.prism([[-hw, z1], [hw, z1], [hw, z0], [-hw, z0]].reverse(), p.t - 0.001, p.t + 0.004, { ...P.accent });
            g.append(band);
        }
        const area = p.w * p.l * (1 - p.taper / 2) - 2 * p.corner * p.corner;
        const massKg = Math.max(1, area * p.t * ctx.grade.densityKgM3);
        return { geo: g, stats: { massKg, cost: matCost(massKg, ctx.grade) + 10, armor: massKg * BALANCE.armorPerKg * ctx.grade.armorFactor * 1.6 } };
    },
};

const wedge = {
    type: 'wedge', label: 'Armor Wedge', cat: 'armor',
    summary: 'A sloped block (glacis, prow, shoulder ridge): its height changes front to back.',
    defaults: { w: 1.2, l: 1.0, front: 0.15, back: 0.5, bevel: 0.03 },
    schema: {
        w: { min: 0.1, max: 6, step: 0.02, label: 'Width' },
        l: { min: 0.1, max: 6, step: 0.02, label: 'Length' },
        front: { min: 0.02, max: 4, step: 0.01, label: 'Front height' },
        back: { min: 0.02, max: 4, step: 0.01, label: 'Back height' },
        bevel: { min: 0, max: 0.2, step: 0.005, label: 'Bevel' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        // The side profile (z, y) extruded across x.
        const hl = p.l / 2;
        const prof = [[-hl, 0], [hl, 0], [hl, p.back], [-hl, p.front]];
        const side = new MechGeo();
        // prism() extrudes along y; build the profile in (x, z) and turn y into x.
        side.prism(prof.map(([z, y]) => [y, z]).reverse(), -p.w / 2, p.w / 2, { bevel: p.bevel, bevelBottom: p.bevel, ...P.main });
        g.xform(([x, y, z]) => [y, x, z], () => g.append(side));
        // Flip winding: the swap of x and y mirrors the mesh.
        for (let k = 0; k < g.i.length; k += 3) { const t = g.i[k + 1]; g.i[k + 1] = g.i[k + 2]; g.i[k + 2] = t; }
        const vol = p.w * p.l * (p.front + p.back) / 2;
        const massKg = structMass(vol, 0.25, ctx.grade);
        return { geo: g, stats: { massKg, cost: matCost(massKg, ctx.grade) + 20, armor: massKg * BALANCE.armorPerKg * ctx.grade.armorFactor * 1.3 } };
    },
};

const fin = {
    type: 'fin', label: 'Fin / Wing', cat: 'armor',
    summary: 'A swept airfoil out of its mount: wings, tail fins, head crests, blade edges.',
    defaults: { span: 1.4, root: 1.0, tip: 0.35, sweep: 30, thickness: 0.08 },
    schema: {
        span: { min: 0.1, max: 8, step: 0.05, label: 'Span' },
        root: { min: 0.1, max: 6, step: 0.05, label: 'Root chord' },
        tip: { min: 0.02, max: 6, step: 0.05, label: 'Tip chord' },
        sweep: { min: -60, max: 70, step: 1, label: 'Sweep°' },
        thickness: { min: 0.01, max: 0.6, step: 0.005, label: 'Thickness' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        g.xform(([x, y, z]) => [-y, x, z], () => g.wing({ span: p.span, rootChord: p.root, tipChord: p.tip, sweepDeg: p.sweep, dihedralDeg: 0, thickness: p.thickness, ...P.main }));
        const area = p.span * (p.root + p.tip) / 2;
        const massKg = Math.max(1, area * p.thickness * 0.35 * ctx.grade.densityKgM3);
        return { geo: g, stats: { massKg, cost: matCost(massKg, ctx.grade) + 25, armor: massKg * BALANCE.armorPerKg * ctx.grade.armorFactor * 0.5, wingAreaM2: area } };
    },
};

// ── Joints ──────────────────────────────────────────────────────────────────

function jointStats(torque, grade, extraKg = 0) {
    const massKg = 25 + extraKg + torque * BALANCE.jointKgPerKNm * (grade.densityKgM3 / 7850 * 0.5 + 0.5);
    const drawMW = torque * BALANCE.jointOmega / 1000 / BALANCE.motorEff;
    return {
        massKg, cost: 250 + torque * BALANCE.jointCostPerKNm + matCost(massKg * 0.3, grade),
        armor: massKg * 0.2, torqueKNm: torque, drawMW, idleMW: drawMW * 0.03,
    };
}

const hinge = {
    type: 'hinge', label: 'Hinge Actuator', cat: 'joint',
    summary: 'Turns what is mounted on it about one axis: knees, elbows, hips that swing, gun cradles.',
    defaults: { r: 0.2, width: 0.5, torque: 120, min: -90, max: 90, rest: 0 },
    schema: {
        r: { min: 0.05, max: 1.2, step: 0.01, label: 'Barrel radius' },
        width: { min: 0.1, max: 3, step: 0.02, label: 'Width' },
        torque: { min: 2, max: 4000, step: 1, label: 'Torque kN·m' },
        min: { min: -180, max: 0, step: 1, label: 'Min angle°' },
        max: { min: 0, max: 180, step: 1, label: 'Max angle°' },
        rest: { min: -180, max: 180, step: 1, label: 'Rest angle°' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo(), o = new MechGeo();
        const r = p.r, w = p.width;
        const cheek = Math.max(0.03, w * 0.16), gap = Math.max(0.01, w * 0.02);
        const padH = r * 0.45, py = padH + r * 1.15;
        // The mounting pad and the two cheeks, rounded about the pivot.
        g.prism(ngon(8, w / 2 + r * 0.1, r * 1.25), 0, padH, { bevel: padH * 0.3, ...P.frame });
        for (const s of [-1, 1]) {
            const x0 = s * (w / 2 - cheek), x1 = s * (w / 2);
            g.cbox([Math.min(x0, x1), padH * 0.8, -r * 0.92], [Math.max(x0, x1), py, r * 0.92], { bevel: cheek * 0.25, ...P.main });
            g.cyl(r * 1.02, 0, cheek, { at: [Math.min(x0, x1), py, 0], axis: 'x', segs: 22, ...P.main });
            // The axle's end cap, proud of the cheek's outer face.
            g.cyl(r * 0.42, s > 0 ? cheek : -0.03, s > 0 ? cheek + 0.03 : 0, { at: [Math.min(x0, x1), py, 0], axis: 'x', segs: 16, ...P.steel });
            g.boltCircle(r * 0.7, 6, 0, Math.max(0.012, r * 0.08), { at: [s > 0 ? x1 : x0, py, 0], axis: s > 0 ? 'x' : '-x' }, P.steel);
        }
        // The turning half: barrel, tongue and the lug its pieces mount on.
        const inner = w / 2 - cheek - gap;
        o.cyl(r * 0.92, -inner, inner, { axis: 'x', segs: 24, ...P.steel });
        o.cyl(r * 0.98, -inner * 0.55, inner * 0.55, { axis: 'x', segs: 24, ...P.main });
        o.cbox([-inner * 0.95, 0, -r * 0.7], [inner * 0.95, r * 1.75, r * 0.7], { bevel: r * 0.18, ...P.main });
        o.cbox([-inner, r * 1.55, -r * 0.82], [inner, r * 1.8, r * 0.82], { bevel: r * 0.06, ...P.frame });
        return {
            geo: g, geoOut: o,
            joint: { kind: 'hinge', pivot: [0, py, 0], axis: [1, 0, 0], min: p.min * DEG, max: p.max * DEG, rest: Math.max(p.min, Math.min(p.max, p.rest)) * DEG },
            outMount: [0, r * 1.8, 0],
            // Where a hydraulic ram meets each half (render.js draws it).
            ram: { base: [0, padH, -r * 1.15], end: [0, r * 1.2, -r * 0.72], r: Math.max(0.025, r * 0.16) },
            stats: jointStats(p.torque, ctx.grade, r * r * w * 1200),
        };
    },
};

const swivel = {
    type: 'swivel', label: 'Swivel Ring', cat: 'joint',
    summary: 'Turns what is mounted on it about its mount’s normal: waists, turrets, hip yaw.',
    defaults: { r: 0.45, h: 0.24, torque: 80, min: -180, max: 180, rest: 0 },
    schema: {
        r: { min: 0.08, max: 3, step: 0.01, label: 'Radius' },
        h: { min: 0.05, max: 1.2, step: 0.01, label: 'Height' },
        torque: { min: 2, max: 3000, step: 1, label: 'Torque kN·m' },
        min: { min: -180, max: 0, step: 1, label: 'Min angle°' },
        max: { min: 0, max: 180, step: 1, label: 'Max angle°' },
        rest: { min: -180, max: 180, step: 1, label: 'Rest angle°' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo(), o = new MechGeo();
        const r = p.r, h = p.h, py = h * 0.5;
        g.prism(ngon(20, r, r, 0), 0, py, { bevel: Math.min(0.03, h * 0.15), ...P.frame });
        g.cyl(r * 1.04, py * 0.35, py * 0.65, { axis: 'y', segs: 32, ...P.steel });
        o.prism(ngon(20, r * 0.94, r * 0.94, 0), 0, py, { bevel: Math.min(0.04, h * 0.2), ...P.main });
        o.boltCircle(r * 0.78, 10, py, Math.max(0.012, r * 0.05), { axis: 'y' }, P.steel);
        return {
            geo: g, geoOut: o,
            joint: { kind: 'swivel', pivot: [0, py, 0], axis: [0, 1, 0], min: p.min * DEG, max: p.max * DEG, rest: Math.max(p.min, Math.min(p.max, p.rest)) * DEG },
            outMount: [0, py, 0],
            stats: jointStats(p.torque, ctx.grade, r * r * h * 900),
        };
    },
};

const ball = {
    type: 'ball', label: 'Ball Joint', cat: 'joint',
    summary: 'Turns about two axes (pitch and roll) within a cone: hips and shoulders.',
    defaults: { r: 0.22, torque: 160, cone: 70, restPitch: 0, restRoll: 0 },
    schema: {
        r: { min: 0.05, max: 1.2, step: 0.01, label: 'Ball radius' },
        torque: { min: 2, max: 4000, step: 1, label: 'Torque kN·m' },
        cone: { min: 5, max: 120, step: 1, label: 'Cone°' },
        restPitch: { min: -120, max: 120, step: 1, label: 'Rest pitch°' },
        restRoll: { min: -120, max: 120, step: 1, label: 'Rest roll°' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo(), o = new MechGeo();
        const r = p.r, py = r * 1.25;
        g.lathe([[0, 0], [r * 1.35, 0], [r * 1.35, r * 0.35], [r * 1.18, r * 0.55], [r * 1.12, py], [r * 0.9, py + r * 0.18], [0, py + r * 0.18]], { axis: 'y', segs: 24, ...P.frame });
        o.shell({ hx: r, hz: r, h: 2 * r, round: 1, at: [0, -r, 0], segs: 24, rings: 14, ...P.steel });
        o.cyl(r * 0.55, 0, r * 1.9, { axis: 'y', segs: 18, ...P.main });
        o.cyl(r * 0.85, r * 1.6, r * 1.95, { axis: 'y', segs: 18, ...P.frame });
        return {
            geo: g, geoOut: o,
            joint: { kind: 'ball', pivot: [0, py, 0], axis: [1, 0, 0], axis2: [0, 0, 1], cone: p.cone * DEG, rest: p.restPitch * DEG, rest2: p.restRoll * DEG, min: -p.cone * DEG, max: p.cone * DEG },
            outMount: [0, r * 1.95, 0],
            stats: jointStats(p.torque * 1.25, ctx.grade, r * r * r * 3000),
        };
    },
};

// ── Locomotion ──────────────────────────────────────────────────────────────

const foot = {
    type: 'foot', label: 'Foot', cat: 'locomotion',
    summary: 'Ends a leg. Any chain of joints from the body to a foot walks.',
    defaults: { length: 0.9, width: 0.5, h: 0.3, toes: 2, style: 'pad' },
    schema: {
        length: { min: 0.15, max: 4, step: 0.02, label: 'Length' },
        width: { min: 0.1, max: 3, step: 0.02, label: 'Width' },
        h: { min: 0.08, max: 1.2, step: 0.01, label: 'Height' },
        toes: { min: 0, max: 4, step: 1, label: 'Toes' },
        style: { options: ['pad', 'claw', 'hoof'], label: 'Style' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        // +Y points to the ground: the ankle mounts at y = 0, the sole at y = h.
        const hl = p.length / 2, hw = p.width / 2, h = p.h;
        const ank = Math.min(hw, hl) * 0.55;
        g.cyl(ank, 0, h * 0.45, { axis: 'y', segs: 16, ...P.frame });
        if (p.style === 'hoof') {
            g.shell({ hx: hw, hz: hl * 0.7, h: h * 0.62, round: 0.8, at: [0, h * 0.3, 0], ...P.main });
            g.prism(ngon(12, hw * 1.05, hl * 0.74), h * 0.9, h, { bevel: 0.015, ...P.rubber });
        } else {
            // The sole, the upper armour, and toes splayed forward.
            const sole = clippedRect(hw, hl, Math.min(hw, hl) * 0.5, 0.15).map(([x, z]) => [x, -z]);
            g.prism(sole.reverse(), h * 0.78, h, { bevel: 0.02, ...P.rubber });
            g.prism(clippedRect(hw * 0.94, hl * 0.9, Math.min(hw, hl) * 0.55, 0.25).map(([x, z]) => [x, -z]).reverse(), h * 0.4, h * 0.8, { bevel: h * 0.12, ...P.main });
            const n = Math.round(p.toes);
            for (let k = 0; k < n; k++) {
                const x = n === 1 ? 0 : (-0.6 + 1.2 * k / (n - 1)) * hw;
                const tl = hl * (p.style === 'claw' ? 0.75 : 0.45), tw = Math.max(0.04, hw / Math.max(2, n) * 0.8);
                g.prism([[x - tw, -hl * 0.6], [x + tw, -hl * 0.6], [x + tw * 0.4, -hl - tl], [x - tw * 0.4, -hl - tl]].reverse(), h * 0.62, h, { bevel: 0.02, ...(p.style === 'claw' ? P.steel : P.main) });
            }
            // A heel spur.
            g.prism([[-hw * 0.3, hl * 0.7], [hw * 0.3, hl * 0.7], [hw * 0.2, hl * 1.15], [-hw * 0.2, hl * 1.15]], h * 0.66, h, { bevel: 0.02, ...P.frame });
        }
        const massKg = structMass(p.length * p.width * p.h, 0.35, ctx.grade) + 40;
        return {
            geo: g, role: 'foot', contact: [0, h, 0],
            stats: { massKg, cost: matCost(massKg, ctx.grade) + 120, armor: massKg * 0.3 },
        };
    },
};

const wheel = {
    type: 'wheel', label: 'Drive Wheel', cat: 'locomotion',
    summary: 'A motorised wheel on an axle out of its mount. Mounted below a swivel, it steers.',
    defaults: { radius: 0.55, width: 0.4, motorKW: 160, lugs: 14 },
    schema: {
        radius: { min: 0.15, max: 2.5, step: 0.01, label: 'Radius' },
        width: { min: 0.08, max: 1.6, step: 0.01, label: 'Width' },
        motorKW: { min: 5, max: 3000, step: 5, label: 'Motor kW' },
        lugs: { min: 8, max: 32, step: 1, label: 'Tread lugs' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo(), o = new MechGeo();
        const gap = Math.max(0.05, p.width * 0.2), cy = gap + p.width / 2;
        g.cyl(p.radius * 0.24, 0, gap + 0.02, { axis: 'y', segs: 16, ...P.steel });
        g.prism(ngon(8, p.radius * 0.36), 0, gap * 0.45, { bevel: 0.01, ...P.frame });
        o.luggedTire(p.radius, p.width, p.lugs, Math.min(0.08, p.radius * 0.12), {
            axis: 'y', tireColor: P.rubber.color, rimColor: P.main.color, hubColor: P.frame.color,
        });
        const massKg = 30 + p.radius * p.radius * p.width * 900 + p.motorKW * BALANCE.wheelKgPerKW;
        return {
            geo: g, geoOut: o, role: 'wheel',
            joint: { kind: 'spin', pivot: [0, cy, 0], axis: [0, 1, 0], min: -Infinity, max: Infinity, rest: 0 },
            wheel: { radius: p.radius, width: p.width, motorKW: p.motorKW },
            stats: {
                massKg, cost: 200 + p.motorKW * BALANCE.wheelCostPerKW + matCost(massKg * 0.4, ctx.grade),
                armor: massKg * 0.25, drawMW: p.motorKW / 1000 / BALANCE.motorEff, idleMW: 0,
            },
        };
    },
};

const thruster = {
    type: 'thruster', label: 'Thruster', cat: 'locomotion',
    summary: 'Pushes toward its mount. Pointed down they lift, back they drive, in bursts they jump.',
    defaults: { thrustKN: 120, radius: 0.32, length: 0.8 },
    schema: {
        thrustKN: { min: 5, max: 4000, step: 5, label: 'Thrust kN' },
        radius: { min: 0.08, max: 2, step: 0.01, label: 'Nozzle radius' },
        length: { min: 0.15, max: 4, step: 0.02, label: 'Length' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        const r = p.radius, L = p.length;
        g.prism(ngon(10, r * 1.15), 0, L * 0.12, { bevel: 0.02, ...P.frame });
        g.lathe([[r * 0.7, L * 0.1], [r * 0.95, L * 0.18], [r * 0.95, L * 0.45], [r * 0.78, L * 0.55], [r * 0.82, L * 0.62], [r * 1.02, L], [r * 0.9, L], [r * 0.55, L * 0.6]], { axis: 'y', segs: 26, ...P.steel });
        g.lathe([[r * 0.98, L * 0.2], [r * 1.02, L * 0.24], [r * 1.02, L * 0.42], [r * 0.98, L * 0.46]], { axis: 'y', segs: 26, ...P.main });
        g.cyl(r * 0.55, L * 0.55, L * 0.62, { axis: 'y', segs: 20, ...P.glow });
        const massKg = 20 + p.thrustKN * BALANCE.thrusterKgPerKN;
        return {
            geo: g, role: 'thruster',
            thruster: { dir: [0, -1, 0], at: [0, L, 0], thrustKN: p.thrustKN, radius: r },
            stats: {
                massKg, cost: 300 + p.thrustKN * BALANCE.thrusterCostPerKN, armor: massKg * 0.2,
                thrustKN: p.thrustKN, drawMW: p.thrustKN * BALANCE.exhaustMS / 2 / 1000, idleMW: 0,
            },
        };
    },
};

// ── Power & control ─────────────────────────────────────────────────────────

const reactor = {
    type: 'reactor', label: 'Reactor', cat: 'power',
    summary: 'Supplies the power every joint, wheel, thruster and weapon draws.',
    defaults: { outputMW: 18 },
    schema: { outputMW: { min: 1, max: 400, step: 1, label: 'Output MW' } },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        const s = Math.cbrt(p.outputMW / 18);
        const r = 0.42 * s, h = 1.0 * s;
        g.prism(ngon(8, r * 1.25), 0, h * 0.12, { bevel: 0.02 * s, ...P.frame });
        g.cyl(r, h * 0.1, h, { axis: 'y', segs: 28, chamfer: r * 0.12, ...P.main });
        for (let k = 0; k < 3; k++) {
            const y = h * (0.3 + 0.2 * k);
            g.cyl(r * 1.02, y, y + h * 0.05, { axis: 'y', segs: 28, chamfer: 0.002, ...P.glow });
        }
        for (let k = 0; k < 8; k++) {
            const a = (k / 8) * TAU;
            const c = [Math.cos(a) * r, 0, Math.sin(a) * r];
            g.cbox([c[0] - 0.03 * s, h * 0.18, c[2] - 0.03 * s], [c[0] + 0.03 * s, h * 0.92, c[2] + 0.03 * s], { bevel: 0.01 * s, ...P.frame });
        }
        g.cyl(r * 0.7, h, h * 1.06, { axis: 'y', segs: 20, ...P.steel });
        const massKg = 300 + p.outputMW * BALANCE.reactorKgPerMW;
        return {
            geo: g, role: 'reactor',
            stats: { massKg, cost: 1500 + p.outputMW * BALANCE.reactorCostPerMW, armor: massKg * 0.15, powerMW: p.outputMW },
        };
    },
};

const battery = {
    type: 'battery', label: 'Battery Bank', cat: 'power',
    summary: 'Stores energy for bursts past the reactor’s output: jumps, sprints, volleys.',
    defaults: { storeMJ: 60 },
    schema: { storeMJ: { min: 2, max: 2000, step: 1, label: 'Store MJ' } },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        const s = Math.cbrt(p.storeMJ / 60);
        const w = 0.8 * s, h = 0.45 * s, d = 0.55 * s;
        g.cbox([-w / 2, 0, -d / 2], [w / 2, h, d / 2], { bevel: 0.03 * s, ...P.main });
        const n = 4;
        for (let k = 0; k < n; k++) {
            const x = -w / 2 + (k + 0.5) * w / n;
            g.cbox([x - w / n * 0.3, h, -d * 0.35], [x + w / n * 0.3, h + 0.04 * s, d * 0.35], { bevel: 0.01 * s, ...P.frame });
        }
        g.cbox([-w * 0.3, h * 0.55, -d / 2 - 0.012], [w * 0.3, h * 0.65, -d / 2 + 0.01], { bevel: 0.003, ...P.glow });
        const massKg = 30 + p.storeMJ * BALANCE.batteryKgPerMJ;
        return { geo: g, role: 'battery', stats: { massKg, cost: 300 + p.storeMJ * BALANCE.batteryCostPerMJ, armor: massKg * 0.15, storeMJ: p.storeMJ } };
    },
};

const cockpit = {
    type: 'cockpit', label: 'Cockpit', cat: 'control',
    summary: 'Where the pilot sits and sees from. Every mech needs one; the camera rides it.',
    defaults: { w: 1.1, h: 0.85, d: 1.2, style: 'visor' },
    schema: {
        w: { min: 0.4, max: 4, step: 0.02, label: 'Width' },
        h: { min: 0.3, max: 3, step: 0.02, label: 'Height' },
        d: { min: 0.4, max: 4, step: 0.02, label: 'Depth' },
        style: { options: ['visor', 'canopy', 'mono'], label: 'Style' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        const hw = p.w / 2, hd = p.d / 2, h = p.h;
        if (p.style === 'canopy') {
            g.shell({ hx: hw, hz: hd, h: h * 0.62, round: 0.55, bottom: 0.7, taper: 0.9, ...P.main });
            g.shell({ hx: hw * 0.72, hz: hd * 0.62, h: h * 0.62, round: 0.9, bottom: 1, taper: 0.8, at: [0, h * 0.38, -hd * 0.18], ...P.glass });
            g.cbox([-hw * 0.74, h * 0.4, hd * 0.25], [hw * 0.74, h * 0.62, hd * 0.6], { bevel: 0.02, ...P.frame });
        } else if (p.style === 'mono') {
            g.shell({ hx: hw, hz: hd, h, round: 0.85, bottom: 0.6, taper: 0.9, bands: 1, ...P.main });
            g.lathe([[0, 0], [hw * 0.42, 0], [hw * 0.42, 0.05], [hw * 0.34, 0.08], [0, 0.08]], { at: [0, h * 0.52, -hd * 0.86], axis: '-z', segs: 24, ...P.frame });
            g.shell({ hx: hw * 0.28, hz: hw * 0.28, h: hw * 0.2, round: 1, bottom: 1, at: [0, h * 0.52, -hd * 0.86], ...P.glow });
        } else {
            // A faceted helm, wider at the brow, and a glowing visor slit.
            g.prism(clippedRect(hw, hd, Math.min(hw, hd) * 0.45, 0).map(([x, z]) => [x, z]), 0, h * 0.55, { bevel: 0.04, ...P.main });
            g.prism(clippedRect(hw * 0.92, hd * 0.92, Math.min(hw, hd) * 0.55, 0.12), h * 0.55, h, { bevel: 0.06, ...P.main });
            g.cbox([-hw * 0.7, h * 0.5, -hd - 0.02], [hw * 0.7, h * 0.62, -hd + 0.06], { bevel: 0.01, ...P.glow });
            g.cbox([-hw * 0.78, h * 0.47, -hd - 0.04], [hw * 0.78, h * 0.5, -hd + 0.05], { bevel: 0.008, ...P.frame });
            g.cbox([-hw * 0.12, h * 0.62, -hd - 0.03], [hw * 0.12, h * 1.02, hd * 0.6], { bevel: 0.02, ...P.trim });
        }
        const massKg = 500 + p.w * p.h * p.d * 220;
        return {
            geo: g, role: 'cockpit', eye: [0, h * 0.55, -hd * 0.6],
            stats: { massKg, cost: 2400 + massKg * 2, armor: massKg * 0.35 * ctx.grade.armorFactor, idleMW: 0.08 },
        };
    },
};

const gyro = {
    type: 'gyro', label: 'Gyro Stabilizer', cat: 'control',
    summary: 'Holds the body level: a tall or narrow mech needs more of it to stay up.',
    defaults: { torqueKNm: 200 },
    schema: { torqueKNm: { min: 10, max: 5000, step: 10, label: 'Torque kN·m' } },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        const s = Math.cbrt(p.torqueKNm / 200) * 0.9;
        const r = 0.3 * s;
        g.prism(ngon(6, r * 1.2), 0, r * 0.2, { bevel: 0.01, ...P.frame });
        g.shell({ hx: r, hz: r, h: r * 2, round: 1, at: [0, r * 0.2, 0], ...P.steel });
        g.lathe([[r * 1.08, r * 1.12], [r * 1.18, r * 1.15], [r * 1.18, r * 1.25], [r * 1.08, r * 1.28]], { axis: 'y', segs: 28, ...P.glow });
        const massKg = 80 + p.torqueKNm * 0.6;
        return {
            geo: g, role: 'gyro',
            stats: { massKg, cost: 600 + p.torqueKNm * 6, armor: massKg * 0.1, gyroKNm: p.torqueKNm, idleMW: p.torqueKNm * 0.0004, drawMW: p.torqueKNm * 0.002 },
        };
    },
};

// ── Weapons ─────────────────────────────────────────────────────────────────

function weaponStats(kind, massKg, ctx, w) {
    return {
        massKg, cost: w.cost, armor: massKg * 0.25,
        drawMW: w.shotMJ / w.reload, idleMW: 0.01,
    };
}

const cannon = {
    type: 'cannon', label: 'Cannon', cat: 'weapon',
    summary: 'A long gun firing forward (-Z): heavy, slow and hard-hitting by its caliber.',
    defaults: { caliber: 90, length: 3.2, brake: true },
    schema: {
        caliber: { min: 20, max: 240, step: 1, label: 'Caliber mm' },
        length: { min: 0.6, max: 10, step: 0.05, label: 'Barrel m' },
        brake: { label: 'Muzzle brake' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        const cr = p.caliber / 1000, rb = cr * 1.35 + 0.02, L = p.length;
        const rw = Math.max(0.22, cr * 4), rh = Math.max(0.2, cr * 3.2), rl = Math.max(0.5, cr * 9);
        g.cbox([-rw / 2, 0, -rl * 0.55], [rw / 2, rh, rl * 0.45], { bevel: rh * 0.12, ...P.main });
        const by = rh * 0.58;
        g.cyl(rb * 1.5, rl * 0.55 - 0.02, rl * 0.55 + L * 0.3, { at: [0, by, 0], axis: '-z', segs: 18, ...P.frame });
        g.cyl(rb, rl * 0.55, rl * 0.55 + L, { at: [0, by, 0], axis: '-z', segs: 18, ...P.steel });
        if (p.brake) {
            g.cyl(rb * 1.6, rl * 0.55 + L - Math.max(0.12, cr * 3), rl * 0.55 + L, { at: [0, by, 0], axis: '-z', segs: 8, ...P.frame });
        }
        const shotMJ = Math.pow(p.caliber / 100, 3) * 9 * Math.min(2, L / 3);
        const massKg = 60 + Math.pow(p.caliber, 2) * 0.035 * (0.6 + L / 4);
        const w = { kind: 'cannon', caliber: p.caliber, speed: 900 + L * 60, damage: shotMJ * 22, reload: 0.8 + p.caliber / 60, shotMJ, cost: 800 + p.caliber * p.caliber * 0.7 * (0.5 + L / 6) };
        return {
            geo: g, role: 'weapon', weapon: w, muzzle: [0, by, -(rl * 0.55 + L)],
            stats: weaponStats('cannon', massKg, ctx, w),
        };
    },
};

const gatling = {
    type: 'gatling', label: 'Rotary Gun', cat: 'weapon',
    summary: 'A spinning cluster of barrels firing forward: light rounds, very fast.',
    defaults: { barrels: 6, caliber: 30, length: 1.6 },
    schema: {
        barrels: { min: 3, max: 10, step: 1, label: 'Barrels' },
        caliber: { min: 7, max: 50, step: 1, label: 'Caliber mm' },
        length: { min: 0.4, max: 4, step: 0.05, label: 'Barrel m' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        const cr = p.caliber / 1000, ring = Math.max(0.05, cr * 2.6), L = p.length;
        const by = ring * 1.6 + 0.06, rl = Math.max(0.35, ring * 5);
        g.shell({ hx: ring * 1.9, hz: rl * 0.5, h: by * 1.9, round: 0.6, bottom: 0.9, ...P.main });
        g.cyl(ring * 1.5, rl * 0.45, rl * 0.6, { at: [0, by, 0], axis: '-z', segs: 18, ...P.frame });
        for (let k = 0; k < p.barrels; k++) {
            const a = (k / p.barrels) * TAU;
            g.cyl(cr * 0.9 + 0.006, rl * 0.5, rl * 0.5 + L, { at: [Math.cos(a) * ring, by + Math.sin(a) * ring, 0], axis: '-z', segs: 8, ...P.steel });
        }
        for (const z of [0.35, 0.95]) g.cyl(ring * 1.35, rl * 0.5 + L * z - 0.02, rl * 0.5 + L * z + 0.03, { at: [0, by, 0], axis: '-z', segs: 16, ...P.frame });
        const shotMJ = Math.pow(p.caliber / 30, 3) * 0.25;
        const massKg = 40 + p.barrels * p.caliber * p.caliber * 0.012 * (0.6 + L / 3);
        const w = { kind: 'gatling', caliber: p.caliber, speed: 1100, damage: shotMJ * 22, reload: 0.9 / p.barrels / 1.5 + 0.02, shotMJ, cost: 600 + p.barrels * p.caliber * p.caliber * 0.6 };
        return { geo: g, role: 'weapon', weapon: w, muzzle: [0, by, -(rl * 0.5 + L)], stats: weaponStats('gatling', massKg, ctx, w) };
    },
};

const missiles = {
    type: 'missiles', label: 'Missile Pod', cat: 'weapon',
    summary: 'A box of launch tubes facing forward: volleys of guided rockets.',
    defaults: { rows: 3, cols: 4, cell: 0.16, depth: 0.9 },
    schema: {
        rows: { min: 1, max: 8, step: 1, label: 'Rows' },
        cols: { min: 1, max: 8, step: 1, label: 'Columns' },
        cell: { min: 0.06, max: 0.5, step: 0.01, label: 'Tube size' },
        depth: { min: 0.3, max: 3, step: 0.05, label: 'Depth' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        const w = p.cols * p.cell + 0.08, h = p.rows * p.cell + 0.08, d = p.depth;
        g.cbox([-w / 2, 0, -d / 2], [w / 2, h, d / 2], { bevel: Math.min(0.04, w * 0.06), ...P.main });
        for (let r = 0; r < p.rows; r++) for (let c = 0; c < p.cols; c++) {
            const x = -w / 2 + 0.04 + (c + 0.5) * p.cell, y = 0.04 + (r + 0.5) * p.cell;
            g.ring(ngon(6, p.cell * 0.46), -0.02, 0.01, { at: [x, y, -d / 2], axis: '-z', bore: p.cell * 0.32, ...P.frame });
            g.fine(() => g.cyl(p.cell * 0.2, -0.02, 0.0, { at: [x, y, -d / 2 + 0.06], axis: '-z', segs: 8, ...P.accent }));
        }
        const n = p.rows * p.cols;
        const shotMJ = p.cell * p.cell * 40;
        const massKg = 30 + n * p.cell * p.cell * d * 600;
        const wpn = { kind: 'missiles', cells: n, speed: 140, damage: shotMJ * 30, reload: 0.25, salvo: n, shotMJ, cost: 500 + n * 220 * p.cell / 0.16 };
        return { geo: g, role: 'weapon', weapon: wpn, muzzle: [0, h / 2, -d / 2], stats: weaponStats('missiles', massKg, ctx, wpn) };
    },
};

const laser = {
    type: 'laser', label: 'Beam Laser', cat: 'weapon',
    summary: 'A lens and focusing coils firing forward: instant hits, hungry for power.',
    defaults: { aperture: 0.14, length: 1.6, powerMW: 6 },
    schema: {
        aperture: { min: 0.04, max: 0.8, step: 0.01, label: 'Aperture' },
        length: { min: 0.4, max: 6, step: 0.05, label: 'Length' },
        powerMW: { min: 0.5, max: 120, step: 0.5, label: 'Beam MW' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        const r = p.aperture, L = p.length, by = r * 1.8 + 0.05;
        g.cbox([-r * 1.9, 0, -L * 0.2], [r * 1.9, by * 1.55, L * 0.35], { bevel: r * 0.4, ...P.main });
        g.cyl(r * 1.15, L * 0.2, L, { at: [0, by, 0], axis: '-z', segs: 20, ...P.frame });
        for (let k = 0; k < 4; k++) {
            const z = L * (0.32 + 0.16 * k);
            g.cyl(r * 1.45, z, z + L * 0.07, { at: [0, by, 0], axis: '-z', segs: 20, ...P.steel });
            g.cyl(r * 1.5, z + L * 0.025, z + L * 0.045, { at: [0, by, 0], axis: '-z', segs: 20, ...P.glow });
        }
        g.cyl(r * 0.7, L, L + 0.02, { at: [0, by, 0], axis: '-z', segs: 20, ...P.glow });
        const massKg = 50 + p.powerMW * 18 + r * r * L * 2000;
        const w = { kind: 'laser', speed: 0, damage: p.powerMW * 0.12 * 22, reload: 0.12, shotMJ: p.powerMW * 0.12, cost: 1500 + p.powerMW * 600 };
        return { geo: g, role: 'weapon', weapon: w, muzzle: [0, by, -(L + 0.02)], stats: { ...weaponStats('laser', massKg, ctx, w), drawMW: p.powerMW } };
    },
};

// ── Details ─────────────────────────────────────────────────────────────────

const vent = {
    type: 'vent', label: 'Heat Vent', cat: 'detail',
    summary: 'A louvred grille that glows as the reactor works.',
    defaults: { w: 0.5, l: 0.35, slats: 5 },
    schema: {
        w: { min: 0.1, max: 3, step: 0.02, label: 'Width' },
        l: { min: 0.1, max: 3, step: 0.02, label: 'Length' },
        slats: { min: 2, max: 16, step: 1, label: 'Slats' },
    },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        const hw = p.w / 2, hl = p.l / 2;
        g.prism(clippedRect(hw, hl, Math.min(hw, hl) * 0.25), 0, 0.03, { bevel: 0.01, ...P.frame });
        g.cbox([-hw * 0.86, 0.018, -hl * 0.86], [hw * 0.86, 0.024, hl * 0.86], { bevel: 0.001, ...P.glow });
        for (let k = 0; k < p.slats; k++) {
            const z = -hl * 0.8 + (k + 0.5) * (1.6 * hl / p.slats);
            g.cbox([-hw * 0.84, 0.02, z - hl * 0.6 / p.slats], [hw * 0.84, 0.05, z + hl * 0.25 / p.slats], { bevel: 0.004, ...P.steel });
        }
        return { geo: g, stats: { massKg: 6 + p.w * p.l * 20, cost: 60, armor: 1 } };
    },
};

const antenna = {
    type: 'antenna', label: 'Antenna', cat: 'detail',
    summary: 'A sensor mast or whip.',
    defaults: { length: 1.2, r: 0.025 },
    schema: { length: { min: 0.1, max: 5, step: 0.02, label: 'Length' }, r: { min: 0.005, max: 0.15, step: 0.002, label: 'Radius' } },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        g.cyl(p.r * 3, 0, 0.06, { axis: 'y', segs: 12, ...P.frame });
        g.cyl(p.r, 0.04, p.length, { axis: 'y', segs: 8, ...P.steel });
        g.shell({ hx: p.r * 1.8, hz: p.r * 1.8, h: p.r * 3.6, round: 1, at: [0, p.length, 0], ...P.glow });
        return { geo: g, stats: { massKg: 3 + p.length * 4, cost: 80, armor: 1 } };
    },
};

const lamp = {
    type: 'lamp', label: 'Lamp', cat: 'detail',
    summary: 'A searchlight or running light.',
    defaults: { r: 0.09 },
    schema: { r: { min: 0.02, max: 0.6, step: 0.01, label: 'Radius' } },
    build(p, ctx) {
        const P = paints(ctx), g = new MechGeo();
        g.lathe([[0, 0], [p.r * 1.3, 0], [p.r * 1.4, p.r * 0.6], [p.r * 1.2, p.r * 1.0], [0, p.r * 1.0]], { axis: 'y', segs: 20, ...P.frame });
        g.shell({ hx: p.r, hz: p.r, h: p.r * 0.5, round: 1, bottom: 1, at: [0, p.r * 0.95, 0], ...P.glow });
        return { geo: g, stats: { massKg: 2 + p.r * 30, cost: 40, armor: 1 } };
    },
};

export const PIECES = Object.fromEntries([
    block, beam, hull, plate, wedge, fin,
    hinge, swivel, ball,
    foot, wheel, thruster,
    reactor, battery, cockpit, gyro,
    cannon, gatling, missiles, laser,
    vent, antenna, lamp,
].map((d) => [d.type, d]));

export const PIECE_LIST = Object.values(PIECES);

export const CATEGORIES = [
    { id: 'all', label: 'All' },
    { id: 'structure', label: 'Structure' },
    { id: 'armor', label: 'Armor' },
    { id: 'joint', label: 'Joints' },
    { id: 'locomotion', label: 'Locomotion' },
    { id: 'power', label: 'Power' },
    { id: 'control', label: 'Control' },
    { id: 'weapon', label: 'Weapons' },
    { id: 'detail', label: 'Details' },
];

export function getPieceDef(type) {
    const def = PIECES[type];
    if (!def) throw new Error(`mech/pieces: unknown piece "${type}"`);
    return def;
}

/** Defaults merged with `raw`, numbers clamped to the schema and options checked. */
export function sanitizeParams(type, raw = {}) {
    const def = getPieceDef(type);
    const out = { ...def.defaults };
    for (const [k, spec] of Object.entries(def.schema || {})) {
        if (raw[k] === undefined) continue;
        if (typeof def.defaults[k] === 'boolean') out[k] = !!raw[k];
        else if (spec.options) out[k] = spec.options.includes(raw[k]) ? raw[k] : def.defaults[k];
        else {
            const n = Number(raw[k]);
            if (Number.isFinite(n)) out[k] = Math.max(spec.min ?? -Infinity, Math.min(spec.max ?? Infinity, n));
        }
    }
    return out;
}

/** Build piece `type` with `params` in `palette` of material `matGrade`. */
export function buildPiece(type, params, { palette, matGrade, paintSlot, customHex } = {}) {
    const def = getPieceDef(type);
    const p = sanitizeParams(type, params);
    const grade = getMaterialGrade(matGrade || def.defaultMat || 'rha_steel');
    const ctx = { pal: palette, grade, slot: paintSlot || 'primary', customHex };
    const built = def.build(p, ctx);
    const stats = {
        massKg: 0, cost: 0, armor: 0, powerMW: 0, drawMW: 0, idleMW: 0, storeMJ: 0, torqueKNm: 0, thrustKN: 0, gyroKNm: 0,
        ...built.stats,
    };
    stats.massKg = Math.round(stats.massKg);
    stats.cost = Math.round(stats.cost);
    return {
        type, label: def.label, cat: def.cat, params: p, grade,
        ...built, stats,
        bounds: boundsOf(built.geo),
        boundsOut: built.geoOut ? boundsOf(built.geoOut) : null,
    };
}

export { srgbToLin };
