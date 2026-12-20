// flight.js — what flies by an engine: on wings, which must go on to stay up,
// or under a rotor or a gasbag, which stands in the air; and how the second is flown.
import { spins } from "/app/world/works.js";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), bent = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Whether `recipe` stands in the air: it has a rotor it hangs from (its part 'rotor', kit.helicopter), or floats (kit.airship). */
export const hoversOn = (recipe) => Boolean((recipe?.parts?.rotor || recipe?.works?.floats) && recipe.works);
/** Whether it flies on wings by a propeller, or by jets. */
export const planesOn = (recipe) => !hoversOn(recipe) && !recipe?.works?.skims && (Boolean(recipe?.works?.flies) || Object.keys(recipe?.parts ?? {}).some((name) => /^prop/.test(name)));

/** How much of its revs a rotor has, 0 to 1 and over: from LIFTING on it carries. */
const share = ({ engine }, run) => ((run.rpm ?? engine.idle) - engine.idle) / (engine.redline - engine.idle);
const LIFTING = 0.5;
/** m/s: how fast it climbs, and goes down; m/s² that it can gather speed by; how much slower it goes aside than ahead; radians/s that it turns. */
const HANGS = { climbs: 7, sinks: 6, gathers: 7, aside: 0.5, turns: 1.5 };
/** The same of what floats, which is slow to go, to turn and to stop, and hardly goes aside. */
const FLOATS = { climbs: 3.2, sinks: 2.6, gathers: 1.9, aside: 0.16, turns: 0.45 };

/**
 * What hangs from a rotor, or floats, is flown on `dt` s: `f` ahead and `r` to its right
 * (-1 to 1), `rise` up or down, turning to `look` (radians), going `fast` m/s at
 * the most over ground `low`. `me` is changed, all but where it stands: returns
 * how far it has gone, [x, z].
 */
export function hoverOn(me, dt, { f, r, rise, look, fast, works, low }) {
    const run = me.run ??= {}, drift = me.drift ??= [0, 0], up = rise > 0.1, { floats } = works, { climbs, sinks, gathers, aside, turns } = floats ? FLOATS : HANGS;
    // (The propeller of what floats works for where it is sent alone, not to hold it up.)
    spins(works, run, dt, floats ? 0.12 + 0.75 * Math.min(1, Math.abs(f) + 0.4 * Math.abs(r) + 0.3 * Math.abs(rise)) : me.air || up ? clamp(0.68 + 0.14 * rise + 0.12 * Math.hypot(...drift) / fast, 0.4, 1) : 0.12);
    if (!me.air) {
        drift[0] = drift[1] = me.going = me.turn = me.up = 0;
        // (It wants a moment before its blades carry it.)
        if (up && (floats || share(works, run) > LIFTING)) Object.assign(me, { air: { bank: 0, climb: 0, flap: 0 }, up: 0.3, tilt: 0, roll: 0 });
        return [0, 0];
    }
    me.turn += (clamp(1.7 * bent(look - me.yaw), -turns, turns) - me.turn) * Math.min(1, (floats ? 1.2 : 3) * dt);
    me.yaw = bent(me.yaw + me.turn * dt);
    const ahead = [Math.sin(me.yaw), Math.cos(me.yaw)], left = [ahead[1], -ahead[0]], to = [0, 1].map((i) => fast * (f * (f < 0 ? Math.max(0.35, aside) : 1) * ahead[i] - aside * r * left[i])), d = to.map((v, i) => v - drift[i]), far = Math.hypot(...d), most = Math.min(0.9 * far, gathers);
    for (const i of [0, 1]) drift[i] += far > 1e-6 ? d[i] / far * most * dt : 0;
    const on = drift[0] * ahead[0] + drift[1] * ahead[1], side = drift[0] * left[0] + drift[1] * left[1];
    me.going = on;
    me.up += (clamp(rise * (rise > 0 ? climbs : sinks), -sinks, climbs) - me.up) * Math.min(1, (floats ? 0.9 : 1.6) * dt);
    // (Near the ground it comes down softly.)
    me.up = Math.max(me.up, -0.8 - 0.9 * Math.max(0, me.y - low));
    // (What floats lifts its nose to go up, and lowers it to go down.)
    if (floats) { me.air = { bank: clamp(-0.12 * me.turn, -0.06, 0.06), climb: clamp(0.07 * me.up, -0.2, 0.2), flap: 0 }; return drift.map((v) => v * dt); }
    // It leans the way it is drawn, and as far over as it goes fast.
    const leans = (v, a) => clamp(0.011 * v + 0.035 * a, -0.42, 0.42), pull = (way) => (far > 1e-6 ? most * (d[0] * way[0] + d[1] * way[1]) / far : 0);
    me.air = { bank: leans(side, pull(left)), climb: -leans(on, pull(ahead)), flap: 0 };
    return drift.map((v) => v * dt);
}
