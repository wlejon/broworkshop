// gunnery.js — a gun or a catapult that one works (workings.js): where what it
// shoots comes down, as it is laid now, which a ring on the ground shows; its
// firing, its recoil, and its loading again. What is shot is a spell that flies
// in an arc (world/spells.js), and does there what that does.
import { createRing } from "/app/select.js";
import { darkAt } from "/app/world/hours.js";
import { flings, muzzleIn, placeAt, speedAt, wayAt } from "/app/world/levers.js";
import { topAt } from "/app/world/solid.js";
import { FALLS, SPELLS } from "/app/world/spells.js";
import { placeOn } from "/app/world/wheels.js";

/** s between what is looked at of its way, how long that may be, and how far from the middle of the world it may go, m. */
const STEP = 0.04, LONG = 14, EDGE = 550;
/** s a gun takes to be loaded again; where the arm of a catapult is when it lets go, of its way; and where it is down again. */
const LOADS = 1.6, LOOSE = 0.97, DOWN = 0.03;

/** Where what flies off from `from` at `v`, [x, y, z] m/s, comes down on `top(x, z)`: { at, takes: s, far: m over the ground }. */
export function comesDown(from, v, top) {
    const at = (t) => [from[0] + v[0] * t, from[1] + v[1] * t - 0.5 * FALLS * t * t, from[2] + v[2] * t], under = ([x, y, z]) => y <= top(x, z);
    let t = 0;
    while (t < LONG) {
        const next = at(t + STEP);
        if (under(next) || Math.abs(next[0]) > EDGE || Math.abs(next[2]) > EDGE) break;
        t += STEP;
    }
    // (Between this moment and the next it is under it.)
    let low = t, high = t + STEP;
    for (let i = 0; i < 6; i++) { const m = (low + high) / 2; if (under(at(m))) high = m; else low = m; }
    const takes = Math.max(0.05, high), end = at(takes);
    return { at: end, takes, far: Math.hypot(end[0] - from[0], end[2] - from[2]) };
}

/** The guns one works in `place`; topNow(x, z) is how high what is there stands. */
export function createGunnery(place, { others }) {
    const { land } = place, top = (solids) => (x, z) => Math.max(0, topAt(solids, x, z, land.landAt(x, z)));
    let ring = null, laid = null, as = '', wait = 0, off = false;
    /** How the gun `recipe` at `me` is laid: { from, at, takes, far }. A catapult lets go at the end of its arm's way. */
    const lay = (recipe, me) => {
        const name = muzzleIn(recipe), work = { ...me.work, kick: 0, ...(flings(recipe) ? { grip: 1 } : {}) }, from = placeOn(me, placeAt(recipe, work, name)), way = wayAt(recipe, work, name), end = placeOn(me, placeAt(recipe, work, name).map((v, i) => v + way[i])), speed = speedAt(recipe, work, name);
        return { from, ...comesDown(from, end.map((v, i) => speed * (v - from[i])), top(others())) };
    };
    const fire = (id, recipe, me) => {
        const { from, at, takes } = lay(recipe, me), spell = recipe.spots[muzzleIn(recipe)].shoots;
        place.spells.cast({ spell, from, to: at, by: id, ...(SPELLS[spell].arcs ? { takes } : {}) });
        me.work.kick = 1;
    };
    return {
        /** The gun `id` of `recipe` at `me` is worked for dt s, its levers having moved. */
        go(id, recipe, me, dt) {
            const { work } = me;
            wait = Math.max(0, wait - dt);
            if (flings(recipe)) {
                // (Let go of, the arm is wound down again by itself, and loaded.)
                if (work.shut && work.grip >= LOOSE) { if (!off) { off = true; work.load = 0; fire(id, recipe, me); } work.shut = false; }
                if (!work.shut && work.grip <= DOWN) { off = false; work.load = 1; }
            } else if (Object.values(recipe.parts).some((p) => p.lever?.full)) work.load = wait > 0.4 * LOADS ? 0 : 1;
            const now = [me.x, me.y, me.z, me.yaw, work.turn ?? 0, work.raise ?? 0, work.reach ?? 0].map((v) => v.toFixed(3)).join();
            if (now !== as) { as = now; laid = lay(recipe, me); }
            ring ??= createRing(place.scene, land, [1, 0.3, 0.12]);
            // (Far off it is the larger and the broader, so that it is seen.)
            ring.lie({ x: laid.at[0], z: laid.at[2], r: Math.max(SPELLS[recipe.spots[muzzleIn(recipe)].shoots].size, 0.035 * laid.far), broad: Math.max(0.1, 0.008 * laid.far) },darkAt(place.host.world.time / 3600 % 24));
        },
        /** F: it is fired if it is loaded. What came of it in words, or null. */
        fire(id, recipe, me) {
            if (flings(recipe)) { if (off || !me.work?.load) return 'it is being wound down'; me.work.shut = true; return null; }
            if (wait > 0) return 'it is being loaded';
            wait = LOADS;
            fire(id, recipe, me);
            return null;
        },
        /** What its dash shows: { far: m to where that comes down, at: that place, ready: 0..1 }, or null. */
        get laid() { return laid && { far: laid.far, at: laid.at, ready: off ? 0 : 1 - wait / LOADS }; },
        /** One is on it no more. */
        leave() { ring?.destroy(); ring = laid = null; as = ''; wait = 0; off = false; },
    };
}
