// mill.js — a windmill: a tower (tower.js) with its door at the back, a shaft
// out of its front under the eaves, and on that four sails of lattice with
// cloth spread on them, the part 'sails', which turns about z.
import { known } from "/app/make/parts.js";

/** Make the mill `o` with `kit`, its sails before its front, +z. Returns { floor, top, hub: how high its sails turn, reach: how long they are }. */
export function mill(kit, o, want, say) {
    known(o, 'mill', ['wide', 'high', 'sails', 'walls', 'tint', 'roof', 'roofTint', 'wood', 'cloth', 'sailTint', 'windows'], say);
    const wide = want.number(o.wide ?? 5, "mill's wide", 3, 10), high = want.number(o.high ?? 7.5, "mill's high", 4, 20), count = o.sails ?? 4;
    if (!Number.isInteger(count) || count < 3 || count > 8) throw new RangeError(`mill's sails must be a whole number from 3 to 8, not ${say(count)}`);
    if (o.sailTint) o = { ...o, cloth: o.cloth ?? o.sailTint };
    const { floor, radius: R } = kit.tower({ wide, high, top: 'roof', roof: o.roof ?? 'thatch', door: { turn: 2.5 }, ...(o.walls ? { walls: o.walls } : {}), ...(o.tint ? { tint: o.tint } : {}), ...(o.roofTint ? { roofTint: o.roofTint } : {}), ...(o.windows === undefined ? {} : { windows: o.windows }) });
    const wood = { of: 'oak', ...(o.wood ? { tint: o.wood } : {}) }, cloth = { of: 'cloth', tint: o.cloth ?? [0.8, 0.75, 0.64], thick: 0.012 };
    // (Its shaft comes out through its wall, under the eaves.)
    const top = floor + high, hub = top - 0.55, front = R + 0.95;
    // (They go round clear of the ground, wherever that is highest under them, and of whoever walks by.)
    let ground = -Infinity;
    for (let x = -6; x <= 6; x++) for (const z of [front - 0.4, front + 0.4]) ground = Math.max(ground, kit.ground(x / 6 * high, z));
    const reach = Math.max(1.5, Math.min(1.05 * high, hub - ground - 0.9));

    // Its shaft, with the beam it lies on.
    kit.beam([0, hub, R - 0.5], [0, hub, front + 0.2], { wide: 0.3, round: true, ...wood });
    kit.beam([-0.5, hub - 0.27, R + 0.05], [0.5, hub - 0.27, R + 0.05], { wide: 0.24, ...wood });

    kit.part('sails', { at: [0, hub, front] }, (k) => {
        k.ball([0.5, 0.5, 0.34], { at: [0, 0, 0.1], of: 'iron' });
        const w = 0.21 * reach, from = 0.2 * reach, bars = Math.max(5, Math.round((reach - from) / 0.42));
        for (let i = 0; i < count; i++) {
            const a = i * 2 * Math.PI / count + 0.35, s = Math.sin(a), c = Math.cos(a);
            /** `u` m out along the sail, `v` m to its side: it is twisted, the more the nearer its root, and so drives. */
            const at = (u, v, off = 0) => { const lie = 0.34 - 0.24 * u / reach; return [u * s + v * Math.cos(lie) * c, u * c - v * Math.cos(lie) * s, off - v * Math.sin(lie)]; };
            k.beam(at(0, 0), at(reach, 0), { wide: 0.15 * Math.sqrt(reach / 6), ...wood });
            for (let j = 0; j <= bars; j++) { const u = from + (reach - 0.04 - from) * j / bars; k.beam(at(u, -0.14 * w, 0.05), at(u, w, 0.05), { wide: 0.045, ...wood }); }
            for (const v of [0.5 * w, w]) k.beam(at(from, v, 0.05), at(reach - 0.04, v, 0.05), { wide: 0.045, ...wood });
            // The cloth lies on the bars, a little of it taken in: they are bare at the tip and along its edge.
            k.sheet(Array.from({ length: 9 }, (_, p) => Array.from({ length: 4 }, (_, q) => at(from + 0.05 + 0.8 * (reach - from) * p / 8, (0.06 + 0.8 * q / 3) * w, 0.092 + 0.02 * Math.sin(Math.PI * q / 3)))), cloth);
        }
    });
    return { floor, top, hub, reach };
}
