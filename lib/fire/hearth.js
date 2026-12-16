// hearth.js — a fire kept in: a stove's or a grate's, burning on logs that
// are made up as they go, so its wood is never seen to burn away. Its gas is
// the bonfire's (gas.js), stepped on the async compute queue, and drawn by
// the same flames (look.js); its logs are firewood (logs.js) charred and
// glowing where the fire is, the heat of each part of them wandering.
import { createGas } from "/lib/fire/gas.js";
import { createFlames } from "/lib/fire/look.js";
import { createLog, woodClock } from "/lib/fire/logs.js";
import { Piece } from "/lib/fire/wood.js";
import { sootGlow } from "/lib/fire/glow.js";

const T0 = 290, HEAT = 15e6;

const rotate = ([x, y, z, w], [vx, vy, vz]) => {
    const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
    return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
};

/**
 * A fire in `scene` whose gas stands on world `foot` (its grid's foot, the
 * middle of its floor), `cell` m a cell (32 x 64 x 32 of them unless `grid`).
 * `logs` [{ length, radius, pose: [x, y, z, qx, qy, qz, qw] (world, the log
 * along its own y), burns: 0..1 how much of the fire is on it, glow: 0..1
 * how far its embers are through }]. `kW` how hard it burns, set again as
 * it is made up or let down.
 */
export async function createHearth(scene, { foot, cell = 0.0055, grid = null, knobs = {}, logs = [], kW = 4, seed = 1 } = {}) {
    const gas = await createGas({ cell, grid, knobs });
    const flames = await createFlames(scene, gas, foot, { shimmer: 0, blue: 0.15 });
    let s = seed >>> 0;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const pieces = [];
    for (const log of logs) {
        const piece = new Piece({ length: log.length, radius: log.radius, moisture: 0.1 });
        const look = await createLog(scene, piece, 100 * rnd());
        look.place(log.pose);
        const glow = log.glow ?? 0.5;
        // (Each part's own heat about which it wanders, and how fast.)
        const parts = piece.segs.map((g) => {
            g.char = log.radius * (0.25 + 0.35 * glow) * (0.8 + 0.4 * rnd());
            g.ash = 0.15 * glow * rnd();
            return { base: 580 + 380 * glow * (0.7 + 0.5 * rnd()), phase: 10 * rnd(), rate: 0.25 + 0.5 * rnd() };
        });
        pieces.push({ log, piece, look, parts });
    }
    // Where its gas comes off: along the top of each log, the most where the fire is on it.
    const sources = [];
    let shares = 0;
    for (const { log } of pieces) {
        const half = rotate(log.pose.slice(3), [0, log.length / 2, 0]);
        const at = log.pose.slice(0, 3).map((v, k) => v - foot[k]);
        at[1] += 0.55 * log.radius;
        const burns = log.burns ?? 1;
        // (Heat 1.15: a flame stands on it, and lights what it gives off.)
        sources.push({ at, along: half.map((v) => 0.8 * v), r: 0.9 * log.radius + 0.42 * cell, fuel: 0, heat: 1.15, share: burns * log.length });
        shares += burns * log.length;
    }
    const tint = (() => { const c = sootGlow(1350), m = Math.max(...c, 1e-6); return c.map((v) => v / m); })();
    let t = 0, power = kW * 1000, glowing = 0;
    const heart = [0, 0.3 * gas.extent[1], 0];
    const hearth = {
        gas, flames, foot,
        /** How hard it burns, kW. */
        get kW() { return power / 1000; },
        set kW(v) { power = Math.max(v, 0) * 1000; },
        /** Its flames' light now against what it gives on the mean: about 1, flickering. */
        flare: 1,
        /** The light it sends out, cd, coloured. */
        shines: [0, 0, 0],
        /** dt s of the fire's time: its gas, its flames and its logs. */
        step(dt) {
            t += dt;
            const fuel = power / HEAT;
            for (const src of sources) src.fuel = fuel * src.share / Math.max(shares, 1e-9);
            gas.step(dt, sources, [0, 0], { async: true, meter: true });
            const shone = gas.glow();
            const lum = shone ? 0.2126 * shone.rgb[0] + 0.7152 * shone.rgb[1] + 0.0722 * shone.rgb[2] : 0;
            if (lum > 0) {
                glowing += (lum - glowing) * Math.min(1, dt / 2.5);
                hearth.flare = Math.min(Math.max(lum / Math.max(glowing, 1e-6), 0.4), 1.8);
                if (shone.center) {
                    heart[0] += (shone.center[0] - heart[0]) * Math.min(1, dt * 6);
                    heart[2] += (shone.center[2] - heart[2]) * Math.min(1, dt * 6);
                }
                heart[1] += (Math.max(shone.at, 0.15 * gas.extent[1]) - heart[1]) * Math.min(1, dt * 6);
            }
            // (Some 30 cd a kW, as a wood fire gives, in its own colour.)
            const cd = 30 * (power / 1000) * hearth.flare;
            hearth.shines = tint.map((v) => v * cd);
            flames.update(t, { fire: hearth.shines, heart });
            const fireAt = [foot[0] + heart[0], foot[1] + heart[1], foot[2] + heart[2]];
            const up = Math.min(power / 4000, 1.5);
            for (const { piece, look, parts } of pieces) {
                piece.segs.forEach((g, i) => {
                    const p = parts[i];
                    g.Ts = T0 + (p.base - T0) * (0.75 + 0.25 * up) * (1 + 0.06 * Math.sin(t * p.rate + p.phase) + 0.04 * Math.sin(t * 2.7 * p.rate + 2 * p.phase));
                });
                look.update(t, fireAt);
            }
            woodClock(t);
        },
        dispose() {
            flames.node.destroy();
            for (const { look } of pieces) look.dispose();
        },
    };
    return hearth;
}
