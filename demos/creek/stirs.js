// stirs.js — what stirs the water: a trout that rises, a bill struck in, a
// foot set down. Each sends its rings out (water.bk's `stirred`), carried
// down by the current till they are spent.
import { middle, landAt } from "/app/land.js";

/** Rings at once (water.bk's stir0..3); s that they last. */
const AT_ONCE = 4, LASTS = 5;

/** The rings on `water`, in currentAt(x, z, across, depth, out)'s stream. */
export function createStirs(water, currentAt) {
    const rings = Array.from({ length: AT_ONCE }, () => ({ x: 0, z: 0, age: LASTS, hard: 0 })), flow = [0, 0, 0];
    const tell = (i, { x, z, age, hard }) => water.setShaderUniform(`stir${i}`, age < LASTS ? [x, z, age, hard] : [0, 0, 0, 0]);
    const stirs = {
        rings,
        /** Called with where the water was broken, and how hard. */
        onStir: null,
        /** Something breaks the water at (x, z): `hard` 1 is a fair trout. */
        at(x, z, hard = 1) {
            // In place of the one that has sunk the lowest.
            const left = ({ hard: h, age }) => (age < LASTS ? h * Math.exp(-0.45 * age) : 0), i = rings.reduce((a, r, k) => (left(r) < left(rings[a]) ? k : a), 0);
            rings[i] = { x, z, age: 0, hard };
            tell(i, rings[i]);
            stirs.onStir?.([x, 0, z], hard);
        },
        update(dt) {
            for (const [i, r] of rings.entries()) {
                if (r.age >= LASTS) continue;
                r.age += dt;
                currentAt(r.x, r.z, r.x - middle(r.z), Math.max(0, -landAt(r.x, r.z)), flow);
                r.x += flow[0] * dt;
                r.z += flow[1] * dt;
                tell(i, r);
            }
        },
    };
    return stirs;
}
