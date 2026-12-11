// walls.js — where one walks at the halt: what is underfoot, the platform
// over the land, and what one goes round.
import { PLATFORM as P, fromLane, landAt, lineAt, smooth } from "/app/land.js";
import { ROOM } from "/app/platform.js";

/** What one stands on at (x, z). */
export function floorAt(x, z) {
    const land = landAt(x, z);
    if (x < P.edge || x > P.edge + P.wide) return land;
    const past = Math.max(P.z0 - z, z - P.z1, 0);
    if (past > P.ramp) return land;
    return Math.max(land, P.high - (P.high + 0.52) * past / P.ramp);
}

/** What stands in the way: [x0, z0, x1, z1]. */
const BACK = P.edge + P.wide, half = ROOM.long / 2, IN = 0.26;
const BLOCKS = [
    // The waiting room's walls, its door open in the middle of the front; its benches.
    [ROOM.x, ROOM.z - half, ROOM.x + 0.2, ROOM.z - 0.5], [ROOM.x, ROOM.z + 0.5, ROOM.x + 0.2, ROOM.z + half],
    [ROOM.x, ROOM.z - half, ROOM.x + ROOM.deep, ROOM.z - half + 0.16], [ROOM.x, ROOM.z + half - 0.16, ROOM.x + ROOM.deep, ROOM.z + half], [ROOM.x + ROOM.deep - 0.6, ROOM.z - half, ROOM.x + ROOM.deep, ROOM.z + half],
    [ROOM.x - 0.5, ROOM.z + 1.5, ROOM.x, ROOM.z + 3.1], [ROOM.x - 0.5, ROOM.z - 3.1, ROOM.x, ROOM.z - 1.5],
    // (And the leaf of the door, open into the room.)
    [ROOM.x + 0.1, ROOM.z - 0.64, ROOM.x + 1.1, ROOM.z - 0.5],
    // The fence along the platform's back, either side of the way in.
    [BACK - 0.12, P.z0, BACK + 0.05, -10.4], [BACK - 0.12, ROOM.z + half, BACK + 0.05, P.z1],
];

/** Where a walker from `from` who would go to (x, z) gets to; `car`, the railcar, is in the way while it is there. */
export function goRound([fx, , fz], x, z, car) {
    const blocks = car?.visible && Math.abs(car.z - z) < 40 ? [...BLOCKS, [...car.roof.box]] : BLOCKS;
    for (let pass = 0; pass < 2; pass++) for (const [x0, z0, x1, z1] of blocks) {
        if (x < x0 - IN || x > x1 + IN || z < z0 - IN || z > z1 + IN) continue;
        // (Out by the side one came in at.)
        const out = [[fx <= x0 - IN + 1e-3 ? 0 : x - x0 + IN, () => { x = x0 - IN; }], [fx >= x1 + IN - 1e-3 ? 0 : x1 + IN - x, () => { x = x1 + IN; }], [fz <= z0 - IN + 1e-3 ? 0 : z - z0 + IN, () => { z = z0 - IN; }], [fz >= z1 + IN - 1e-3 ? 0 : z1 + IN - z, () => { z = z1 + IN; }]];
        out.sort((a, b) => a[0] - b[0])[0][1]();
    }
    // One does not step off the platform's edge, nor up on to it but by its ends and its back.
    const on = (a, b) => a > P.edge && a < BACK && b > P.z0 - 1 && b < P.z1 + 1;
    if (on(fx, fz) && x <= P.edge + 0.05) x = P.edge + 0.05;
    if (!on(fx, fz) && on(x, z) && fx < P.edge + 0.1) x = Math.min(fx, P.edge - 0.15);
    return [x, z];
}

/** Whether (x, z) is out where the line or the lane lets one be heard on stone. */
export const hardAt = (x, z) => Math.max(smooth(3, 2, Math.abs(x - lineAt(z))), smooth(2.8, 2.2, fromLane(x, z)));
