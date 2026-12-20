// shut.js — finds the lights of a thing that its own pieces shut in, as a
// candle in a closed box is: nothing here lets light through but the open air,
// clear glass, and what can be opened.
import { MATTERS } from "/app/make/matters.js";

/** How near to a light what shuts it in is, m; how many ways out of it are tried; the part of them that may be shut. */
const NEAR = 1, WAYS = 64, MOST = 0.85;

/** Those of a recipe's `lights` that are shut in by its `groups` (as kit.js's build makes them), as [number from 1, part shut]. */
export function shutIn({ lights, parts }, groups) {
    const found = [];
    for (const [n, light] of lights.entries()) {
        const at = light.part ? light.at.map((v, i) => v + parts[light.part].at[i]) : light.at, near = [];
        for (const { part, clear, at: off, data: { positions: p, colors: c, indices: ix } } of groups) {
            // (Clear glass lets it out, and so does what opens.)
            if (clear || (part && /lid|hatch|door|gate/.test(part))) continue;
            const [ox, oy, oz] = off.map((v, i) => v - at[i]);
            for (let t = 0; t < ix.length; t += 3) {
                const a = 3 * ix[t], b = 3 * ix[t + 1], d = 3 * ix[t + 2];
                if (c[4 * ix[t]] === MATTERS.glow.number) continue;
                const tri = [p[a] + ox, p[a + 1] + oy, p[a + 2] + oz, p[b] + ox, p[b + 1] + oy, p[b + 2] + oz, p[d] + ox, p[d + 1] + oy, p[d + 2] + oz];
                let out = false;
                for (let k = 0; k < 3 && !out; k++) out = Math.min(tri[k], tri[k + 3], tri[k + 6]) > NEAR || Math.max(tri[k], tri[k + 3], tri[k + 6]) < -NEAR;
                if (!out) near.push(tri);
            }
        }
        let shut = 0;
        for (let w = 0; w < WAYS; w++) {
            // (Evenly round it.)
            const y = 1 - (2 * w + 1) / WAYS, r = Math.sqrt(1 - y * y), turn = w * 2.399963;
            if (near.some((t) => meets(t, r * Math.cos(turn), y, r * Math.sin(turn)))) shut++;
        }
        if (shut / WAYS > MOST) found.push([n + 1, shut / WAYS]);
    }
    return found;
}

/** Whether the way (x, y, z) from the origin meets a triangle within NEAR. */
function meets([ax, ay, az, bx, by, bz, cx, cy, cz], x, y, z) {
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const px = y * vz - z * vy, py = z * vx - x * vz, pz = x * vy - y * vx, det = ux * px + uy * py + uz * pz;
    if (Math.abs(det) < 1e-12) return false;
    const u = -(ax * px + ay * py + az * pz) / det;
    if (u < 0 || u > 1) return false;
    const qx = -(ay * uz - az * uy), qy = -(az * ux - ax * uz), qz = -(ax * uy - ay * ux), v = (x * qx + y * qy + z * qz) / det;
    if (v < 0 || u + v > 1) return false;
    const far = (vx * qx + vy * qy + vz * qz) / det;
    return far > 0 && far < NEAR;
}

/** The same in words, or null. */
export function tellShut(found) {
    if (!found.length) return null;
    return `its light ${found.map(([n]) => n).join(', ')} (counted from 1) is shut in by its own pieces, and next to none of it gets out: every matter here is opaque but 'pane', which is clear glass. Make what is round it of that, leave the sides open between thin bars, or use kit.lantern`;
}
