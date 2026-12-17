// heron.js — a grey heron (lib/nature/heron.js) hunting voles on the open
// grass behind the paddocks, as herons do in meadows: it stands, stalks and
// strikes, and a beast that comes near (one running, nearer still) puts it up;
// it rows off along the row of paddocks and comes down behind another, clear
// of the beasts.
import { createHeron } from "/lib/nature/heron.js";

/** The grass it hunts: behind the paddocks (z), along their row (x). */
const BEHIND = [-10.5, -5.5];

/** The heron among `beasts()` (by x, z and speed), behind the paddocks at `homes`. */
export async function meadowHeron(scene, beasts, homes) {
    const xs = homes.map((h) => h[0]), lo = Math.min(...xs) - 3, hi = Math.max(...xs) + 3;
    const clear = (x, z) => Math.min(...beasts().map((b) => Math.hypot(b.x - x, b.z - z)));
    // (Somewhere behind the paddocks near x, as clear of the beasts as may be.)
    const spot = (near, rnd) => {
        const x0 = Array.isArray(near) ? near[0] : near;
        let best = null, room = -1;
        for (let i = 0; i < 40; i++) {
            const x = Math.max(lo, Math.min(hi, x0 + (rnd() - 0.5) * 6)), z = BEHIND[0] + (BEHIND[1] - BEHIND[0]) * rnd(), r = clear(x, z);
            if (r > room) { room = r; best = [x, 0, z]; }
            if (r > 9) break;
        }
        return best;
    };
    // (Somewhere along the row a good way off.)
    const elsewhere = (at, rnd) => { let x; do x = lo + (hi - lo) * rnd(); while (Math.abs(x - at[0]) < 10 && hi - lo > 20); return x; };
    const heron = await createHeron(scene, {
        ground: () => 0, seed: 311, first: (rnd) => spot(homes[Math.floor(homes.length / 2)][0] + 4, rnd), yaw: 2.4,
        near: 4.5, wary: 8, stays: [60, 150],
        spot,
        step: (x, z) => x > lo && x < hi && z > BEHIND[0] - 1 && z < BEHIND[1] + 1 && clear(x, z) > 4.5,
        away: (at, eye, rnd) => elsewhere(at, rnd),
        tired: (at, eye, off, rnd) => elsewhere(at, rnd),
        anew: () => null,
        route: (x) => x,
    });
    // (A running beast puts it up from further off: it is taken as nearer.)
    const day = { elevation: 40, grey: 0, rain: 0 };
    return Object.assign(heron, {
        go: heron.update,
        update(dt) {
            let eye = [1e9, 0, 1e9], best = Infinity;
            const [x, , z] = heron.at;
            for (const b of beasts()) { const d = Math.hypot(b.x - x, b.z - z) / (b.speed > 2 ? 1.8 : 1); if (d < best) { best = d; eye = [x + (b.x - x) / (b.speed > 2 ? 1.8 : 1), 0, z + (b.z - z) / (b.speed > 2 ? 1.8 : 1)]; } }
            heron.go(dt, eye, day);
        },
    });
}
