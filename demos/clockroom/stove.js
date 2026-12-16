// stove.js — the iron stove in the corner: its barrel, the fire behind the
// mica of its door, its pipe, and what stands about it; the light it throws
// on the boards, and the steam of the kettle on its top and of the tea on the
// bench (steam.bk).
import { board, oblong, plate, put, ring, rod, turned, wire } from "/lib/nature/made.js";
import { hook } from "/lib/nature/build.js";
import { random, smooth } from "/lib/nature/noise.js";
import { wanderer } from "/lib/nature/wind.js";
import { createHearth } from "/lib/fire/hearth.js";
import { ROOM } from "/app/shell.js";

/** Where it stands, and which way its door looks. */
export const STOVE = { x: 1.98, z: 1.66, yaw: -2.28 };
/** What its fire gives, candela, at its height. */
const CANDELA = 46;

const TAU = 2 * Math.PI, DOOR = { w: 0.150, h: 0.135, y: 0.345, z: 0.222 };
/** The firebox within (its floor the grate), how far either side of the door the barrel and its lining are open, and where the door's frame ends within. */
const FIREBOX = { r: 0.14, floor: 0.205, top: 0.58 }, OPEN = 0.088, TUNNEL = 0.105;

/** The parts of lathe line `line` (rising) below y0, from y0 to y1, and above y1, the cuts' points put in. */
function cut(line, y0, y1) {
    const parts = [[], [], []], which = (y) => (y < y0 ? 0 : y <= y1 ? 1 : 2);
    for (let k = 0; k < line.length; k++) {
        const p = line[k];
        if (k > 0) {
            const q = line[k - 1];
            for (const c of (p[1] >= q[1] ? [y0, y1] : [y1, y0])) {
                if ((q[1] - c) * (p[1] - c) < 0) { const t = (c - q[1]) / (p[1] - q[1]), m = [q[0] + t * (p[0] - q[0]), c]; parts[which(q[1])].push(m); parts[which(p[1])].push(m); }
            }
        }
        parts[which(p[1])].push(p);
    }
    return parts;
}

/** Line turned, but for `gap` radians of it, about +z. */
const opened = (line, sides, gap, o = {}) => {
    const part = 1 - gap / TAU;
    return put(turned(line, Math.round(sides * part), { ...o, part }), [0, 0, 0], { yaw: Math.PI * (0.5 + part) });
};

export function createStove(stuff, rnd) {
    const here = stuff.place([STOVE.x, 0, STOVE.z], STOVE.yaw);
    // A slab of slate under it, and the ash that has got out.
    here.add(board(0.82, 0.026, 0.80, { ease: 0.004 }), 'stone', { at: [0, 0.013, 0.07], own: 0.3 });
    const up = 0.026, iron = (shape, o = {}) => here.add(shape, 'castIron', o);
    for (const a of [0.78, 2.36, 3.93, 5.5]) {
        const c = Math.cos(a), s = Math.sin(a), at = (r, y) => [r * c, up + y, r * s];
        iron(wire([at(0.215, 0.006), at(0.205, 0.012), at(0.180, 0.045), at(0.172, 0.085), at(0.135, 0.125)], (t) => 0.013 + 0.010 * Math.sin(Math.PI * t) ** 2 + 0.006 * (1 - t), 12));
        iron(turned([[0, 0], [0.020, 0], [0.021, 0.004], [0.016, 0.010], [0, 0.011]], 16), { at: at(0.215, 0) });
    }
    // Its barrel, ribbed where the castings are bolted, and the plate on its
    // top; open where the door is, onto a firebox lined with iron, sooted.
    const { w, h, y, z } = DOOR, dy = up + y, band = [y - h / 2 - 0.012, y + h / 2 + 0.012];
    const barrel = cut([[0.105, 0.115], [0.172, 0.118], [0.180, 0.126], [0.178, 0.140], [0.160, 0.150], [0.165, 0.175], [0.186, 0.230], [0.199, 0.300], [0.203, 0.350], [0.198, 0.410], [0.183, 0.475], [0.164, 0.520], [0.162, 0.532], [0.178, 0.540], [0.180, 0.556], [0.164, 0.564], [0.150, 0.580], [0.147, 0.690], [0.152, 0.706], [0.204, 0.716], [0.212, 0.724], [0.212, 0.736], [0.205, 0.742], [0, 0.742]], ...band);
    for (const [k, line] of barrel.entries()) iron(k === 1 ? opened(line, 64, 2 * Math.asin(OPEN / 0.2), { crease: 38 }) : turned(line, 64, { crease: 38 }), { at: [0, up, 0] });
    const lining = cut([[0, FIREBOX.top], [FIREBOX.r, FIREBOX.top], [FIREBOX.r, FIREBOX.floor], [0, FIREBOX.floor]], ...band);
    for (const [k, line] of lining.entries()) here.add(k === 1 ? opened(line, 40, 2 * Math.asin(OPEN / FIREBOX.r)) : turned(line, 40), 'soot', { at: [0, up, 0] });
    // (The two before the door stop at its frame.)
    for (let k = 0; k < 12; k++) {
        const a = (k + 0.5) / 12 * TAU, rib = [[0.1655, 0.18], [0.1885, 0.235], [0.2015, 0.305], [0.2050, 0.352], [0.2000, 0.412], [0.1845, 0.478]];
        const runs = Math.abs(Math.sin(a) - 1) < 0.1 ? [cut(rib, ...band)[0], cut(rib, ...band)[2]] : [rib];
        for (const run of runs) iron(wire(run.map(([r, y]) => [r * Math.cos(a), up + y, r * Math.sin(a)]), 0.0042, 8));
    }
    for (const r of [0.066, 0.128]) iron(turned([[r - 0.0035, 0], [r - 0.0015, 0.0014], [r + 0.0015, 0.0014], [r + 0.0035, 0]], 48), { at: [0, up + 0.7425, 0.045] });
    // Its door: a frame cast with it, through the barrel to the firebox,
    // sheets of mica between bars, and the fire seen through them.
    const deep = z - 0.0105 - TUNNEL;
    iron(plate([oblong(w + 0.055, h + 0.06, 0.008), oblong(w, h, 0.004)], deep, { ease: 0.002 }), { at: [0, dy, z - 0.0105 - deep / 2] });
    iron(plate([oblong(w + 0.036, h + 0.040, 0.014), oblong(w, h, 0.010)], 0.014, { ease: 0.003 }), { at: [0, dy, z + 0.001] });
    here.glass(put(plate([oblong(w + 0.004, h + 0.004, 0.010)], 0.0015), [0, dy, z - 0.006]), {}, { color: [1.0, 0.78, 0.52, 0.05], roughness: 0.45 });
    for (let k = -1; k <= 1; k++) iron(board(0.0065, h, 0.006, { ease: 0.0015 }), { at: [k * w / 4, dy, z + 0.002] });
    iron(board(w, 0.0065, 0.006, { ease: 0.0015 }), { at: [0, dy + 0.018, z + 0.003] });
    for (const s of [-1, 1]) iron(put(rod(0.0065, 0.030, 12), [-w / 2 - 0.020, dy + s * 0.044 - 0.015, z + 0.002]));
    here.add(turned([[0.006, 0], [0.005, 0.018], [0.0105, 0.026], [0.0125, 0.036], [0.009, 0.045], [0, 0.047]], 20), 'brass', { at: [w / 2 + 0.012, dy, z + 0.006], tilt: Math.PI / 2 });
    // The ash door, with its slots, red at their edges.
    iron(board(0.125, 0.042, 0.03, { ease: 0.004 }), { at: [0, up + 0.205, 0.172], tilt: 0.2 });
    here.add(board(0.085, 0.012, 0.002), 'ember', { at: [0, up + 0.206, 0.188], tilt: 0.2, own: 0.1 });
    for (let k = 0; k < 6; k++) iron(board(0.007, 0.016, 0.004), { at: [-0.0375 + 0.015 * k, up + 0.206, 0.189], tilt: 0.2 });
    // Its pipe, to the ceiling, with a damper in it and a collar where it goes through.
    const high = ROOM.high - up - 0.74;
    iron(turned([[0.066, 0], [0.064, 0.018], [0.0555, 0.024], [0.0555, 0.62], [0.0575, 0.625], [0.0575, 0.655], [0.0555, 0.66], [0.0555, 1.28], [0.0575, 1.285], [0.0575, 1.315], [0.0555, 1.32], [0.0555, high]], 40), { at: [0, up + 0.738, -0.095] });
    iron(turned([[0.0556, 0.016], [0.098, 0.012], [0.102, 0.006], [0.102, 0]].reverse(), 40, { crease: 60 }), { at: [0, ROOM.high - 0.016, -0.095] });
    iron(put(rod(0.0035, 0.125, 10), [0, 0, 0], { roll: Math.PI / 2 }), { at: [0.0625, up + 1.12, -0.095] });
    iron(wire(ring(0.015, 18).map(([a, b]) => [a + 0.080, b, 0]), 0.0026, 8, true), { at: [0, up + 1.12, -0.095] });
    kettle(here, [0.0, up + 0.742, 0.058]);
    scuttle(stuff.place([STOVE.x + 0.16, 0, STOVE.z - 0.56], -1.2), rnd);
    // A poker and a brush against the wall by it.
    const tools = stuff.place([ROOM.x - 0.035, 0, STOVE.z - 0.34], -Math.PI / 2);
    for (const [x, lean, of] of [[0.05, 0.05, 'iron'], [-0.06, -0.04, 'iron']]) {
        tools.add(put(rod(0.0055, 0.62, 12), [0, 0, 0]), of, { at: [x, 0.012, 0.055], roll: lean, tilt: -0.06 });
        tools.add(put(turned([[0.0055, 0], [0.011, 0.006], [0.008, 0.016], [0.013, 0.040], [0.010, 0.058], [0, 0.064]], 18), [0, 0.61, 0]), 'brass', { at: [x, 0.012, 0.055], roll: lean, tilt: -0.06 });
    }
    tools.add(board(0.052, 0.10, 0.022, { ease: 0.006, grain: 'y' }), 'black', { at: [-0.06, 0.062, 0.050], roll: -0.04, tilt: -0.06 });
    const at = here.world([0, dy - 0.01, z + 0.085]);
    const node = stuff.scene.createLight({ type: 'point', color: [1, 0.37, 0.095], intensity: 0, range: 5, radius: 0.05, castsShadow: true, position: at });
    // Within: the fire's light on the lining and the logs (not out
    // through the iron: it reaches no farther than the lining).
    const grate = up + FIREBOX.floor;
    const within = stuff.scene.createLight({ type: 'point', color: [1, 0.45, 0.14], intensity: 0, range: 0.28, radius: 0.04, castsShadow: false, position: here.world([0, grate + 0.12, 0]) });
    // Its logs, laid across the grate: a back log, a front one, one over
    // them, and the coals between, as the fire was last made up.
    const logs = [];
    const lay = (length, radius, [x, ly, lz], { yaw = 0, tilt = 0, burns = 1, glow = 0.5 } = {}) => {
        const q = mul(mul([0, Math.sin(STOVE.yaw / 2), 0, Math.cos(STOVE.yaw / 2)], [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)]), mul([Math.sin(tilt / 2), 0, 0, Math.cos(tilt / 2)], [0, 0, -Math.SQRT1_2, Math.SQRT1_2]));
        logs.push({ length, radius, pose: [...here.world([x, grate + ly, lz]), ...q], burns, glow });
    };
    lay(0.235, 0.036, [0.0, 0.036, -0.045], { yaw: 0.08, burns: 0.7, glow: 0.55 });
    lay(0.215, 0.030, [0.005, 0.030, 0.040], { yaw: -0.12, burns: 1, glow: 0.7 });
    lay(0.200, 0.026, [-0.01, 0.086, -0.004], { yaw: 0.55, tilt: 0.12, burns: 1, glow: 0.35 });
    for (let k = 0; k < 7; k++) lay(0.03 + 0.02 * rnd(), 0.010 + 0.006 * rnd(), [-0.08 + 0.16 * rnd(), 0.010, -0.01 + 0.03 * (rnd() - 0.5)], { yaw: TAU * rnd(), burns: 0.15, glow: 1 });
    return { here, node, at, within, logs, foot: here.world([0, grate, 0]), spout: here.world([0.168, up + 0.742 + 0.168, 0.058]) };
}

const mul = ([ax, ay, az, aw], [bx, by, bz, bw]) => [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];

/** A copper kettle, its spout to the right. */
function kettle(here, at) {
    const add = (shape, of = 'copper', o = {}) => here.add(put(shape, [0, 0, 0], o), of, { at, own: 0.37 });
    add(turned([[0, 0], [0.086, 0], [0.094, 0.005], [0.101, 0.028], [0.100, 0.058], [0.088, 0.092], [0.066, 0.114], [0.046, 0.122], [0.045, 0.126], [0.047, 0.129], [0.042, 0.131], [0.030, 0.140], [0.010, 0.146], [0.006, 0.152], [0.010, 0.160], [0.0105, 0.166], [0.006, 0.172], [0, 0.173]], 56, { crease: 40 }));
    add(wire([[0.070, 0.042, 0], [0.108, 0.056, 0], [0.126, 0.086, 0], [0.138, 0.122, 0], [0.160, 0.146, 0]], (t) => 0.021 - 0.0125 * t, 18));
    add(wire([[0.066, 0.104, 0], [0.076, 0.140, 0], [0.060, 0.196, 0], [0.022, 0.222, 0], [-0.022, 0.222, 0], [-0.060, 0.196, 0], [-0.076, 0.140, 0], [-0.066, 0.104, 0]], 0.0042, 12));
    add(put(turned([[0.0055, -0.036], [0.0095, -0.028], [0.0105, 0], [0.0095, 0.028], [0.0055, 0.036]], 20), [0, 0.224, 0], { roll: Math.PI / 2 }), 'bench');
}

/** A scuttle of coal. */
function scuttle(here, rnd) {
    const r = 0.135, h = 0.26;
    here.add(turned([[0, 0], [r * 0.72, 0], [r * 0.74, 0.012], [r * 0.80, 0.016], [r, h - 0.006], [r * 1.035, h], [r * 0.985, h], [r * 0.79, 0.03], [0, 0.03]], 44), 'oldBrass', { own: 0.6 });
    here.add(wire(Array.from({ length: 17 }, (_, k) => { const a = k / 16 * Math.PI; return [r * 1.01 * Math.cos(a), h - 0.02 + 0.105 * Math.sin(a) * 0.2, -r * 0.92 * Math.sin(a)]; }), 0.0042, 10), 'iron');
    for (let k = 0; k < 46; k++) {
        const a = rnd() * TAU, q = r * 0.83 * Math.sqrt(rnd()), s = 0.020 + 0.022 * rnd(), top = h - 0.052 + 0.055 * (1 - (q / r) ** 2) + 0.012 * rnd();
        here.add(turned([[0, -0.52], [0.48, -0.40], [0.80, 0.02], [0.52, 0.42], [0, 0.50]], 5 + (k % 3), { crease: 10 }), 'coal', { at: [q * Math.cos(a), top, q * Math.sin(a)], yaw: rnd() * TAU, tilt: rnd() * 3, roll: rnd() * 3, scale: s });
    }
}

/** The life of it: how high it burns by the hour, its light, and what steams. `mug` is where the tea is. */
export async function kindle(scene, stove, { stuff, day, mug, field }) {
    const rnd = random(611), slow = wanderer(rnd, 1.7), quick = wanderer(rnd, 0.23);
    const plume = async (foot, tall, wide, strong) => {
        const node = scene.createMesh({ name: 'steam', mesh: 'box', color: [0, 0, 0, 0.5], castsShadow: false, position: [foot[0], foot[1] + tall / 2, foot[2]], scale: [tall, tall, tall] });
        await hook(node, 'steam', { foot, tall, wide, strong, t: 0, round: [0, 0, 0], lamp: 0 }, { field });
        return { node, strong };
    };
    const plumes = [await plume(stove.spout, 0.42, 0.012, 1), await plume(mug, 0.24, 0.026, 0.42)];
    // (Its gas 0.24 m wide and 0.34 high, within the firebox.)
    const hearth = await createHearth(scene, { foot: stove.foot, cell: 0.006, grid: [40, 56, 40], logs: stove.logs, kW: 3, seed: 61 });
    const kW = (heat) => 0.5 + 2.2 * heat;
    let t = 0;
    const fire = {
        at: stove.at, spout: stove.spout, plumes, hearth,
        /** How high it burns, 0 to 1: it is kept in by day, and made up for the evening and when it is wet out. */
        heat: 0.5,
        update(dt) {
            t += dt;
            const want = 0.42 + 0.58 * Math.max(smooth(14, 1, day.elevation), 0.7 * day.grey);
            fire.heat += (want - fire.heat) * (1 - Math.exp(-dt / 20));
            hearth.kW = kW(fire.heat);
            hearth.step(dt);
            const alive = fire.heat * (1 + 0.12 * slow(dt) + 0.05 * quick(dt)) * Math.sqrt(hearth.flare);
            stove.node.intensity = CANDELA * alive;
            stove.within.intensity = 0.5 * CANDELA * alive;
            stuff.set('fire', alive);
            for (const { node, strong } of plumes) for (const [k, v] of Object.entries({ t, round: [...day.round], lamp: day.lamps, strong: strong * (node === plumes[0].node ? 0.35 + 0.65 * fire.heat : 1) })) node.setShaderUniform(k, v);
        },
        /** As the hour has it, at once. */
        settle() { fire.heat = 0.42 + 0.58 * Math.max(smooth(14, 1, day.elevation), 0.7 * day.grey); },
    };
    return fire;
}
