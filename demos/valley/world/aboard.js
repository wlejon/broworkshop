// aboard.js — what is on another thing and goes where it goes: one who sits on
// a seat, and a load that lies on a truck's bed, a table or another load.
import { CELL } from "/app/world/solid.js";
import { after, bearing, turnOf, turned } from "/app/world/turns.js";

/** The quaternion that undoes `q`. */
const back = ([x, y, z, w]) => [-x, -y, -z, w];

/** `m` is where it rides on `its`, by m.riding: { at: [x, y, z] and yaw, as that has them; lies: it leans as that does }. */
export function aboard(m, its) {
    const { at, yaw, lies } = m.riding, q = turnOf(its), [x, y, z] = turned(q, at);
    Object.assign(m, { x: its.x + x, y: its.y + y, z: its.z + z, ...(lies ? bearing(after(q, turnOf({ yaw }))) : { yaw: Math.atan2(Math.sin(its.yaw + yaw), Math.cos(its.yaw + yaw)) }) });
}

/** Where [x, y, z] and the turn `yaw` are as `its` has them: { at, yaw }. */
export const asOf = (its, [x, y, z], yaw) => ({ at: turned(back(turnOf(its)), [x - its.x, y - its.y, z - its.z]), yaw: Math.atan2(Math.sin(yaw - its.yaw), Math.cos(yaw - its.yaw)) });

/**
 * How high the highest of `solid` (solid.js) is, under height `most`, at [x, z] of the world, or null with nothing there:
 * it was worked out for its thing at `home`, that is now where `its` is.
 */
export function topOn(solid, home, its, [x, z], most) {
    const { at: [a, , c] } = asOf(its, [x, its.y, z], 0), s = Math.sin(home.yaw), k = Math.cos(home.yaw), cell = solid.cells.get(`${Math.floor((home.x + a * k + c * s) / CELL)},${Math.floor((home.z + c * k - a * s) / CELL)}`);
    let best = null;
    for (const h of cell?.tops ?? []) { const y = its.y + turned(turnOf(its), [a, h - home.y, c])[1]; if (y <= most && (best === null || y > best)) best = y; }
    return best;
}

/** `states`, of the things of a world, with what rides on any of `moved` (a Set of ids) where that is now; what is in `moved` is let be. */
export function carriedAlong(states, moved) {
    let all = states;
    const gone = new Set(moved);
    // (A load may lie on a load.)
    for (let k = 0; k < 3; k++) for (const [id, it] of Object.entries(states)) {
        const { riding } = it;
        if (!riding || gone.has(id) || !gone.has(riding.on) || !all[riding.on]) continue;
        if (all === states) all = { ...states };
        aboard(all[id] = { ...it, now: true }, all[riding.on]);
        gone.add(id);
    }
    return all;
}
