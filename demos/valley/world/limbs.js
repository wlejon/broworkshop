// limbs.js — legs and arms of what is made of parts, and is no beast or figure: a
// part whose name has 'leg' or 'arm' in it, its `at` the joint it hangs from. Its
// legs step as it goes and its arms swing with them; and whatever dances (the
// role `dances`, roles.js), limbs or none, hops and sways to the beat. All of it
// by the time where it is drawn (things.js), unless the thing's own code moves them.
const PI = Math.PI, SWINGS = 0.46, REACHES = 0.36;
/** What the parts that are legs, and arms, are called. */
export const LEG =/(^|\s)legs?(\s|\d|$)|^(left|right)Leg$|(^|[a-z])(leg|Leg)(L|R|Left|Right)$/, ARM = /(^|\s)arms?(\s|\d|$)|^(left|right)Arm$|(^|[a-z])(arm|Arm)(L|R|Left|Right)$/;

/** The limbs of `recipe`: by name { leg, side: 1 at its +x, -1 at its -x, or 0, long: its legs, m, half: whether it steps with the other half of them }; or null. */
export function limbsOf(recipe) {
    const all = Object.entries(recipe.parts ?? {}).filter(([name, { at }]) => (LEG.test(name) || ARM.test(name)) && at[1] > 0.04), legs = all.filter(([name]) => LEG.test(name));
    if (!all.length || recipe.beast || recipe.bird || recipe.levers) return null;
    const row = ([, , z]) => Math.round(z * 4), rows = [...new Set(legs.map(([, { at }]) => row(at)))].sort((a, b) => b - a), long = legs.length ? Math.max(...legs.map(([, { at }]) => at[1])) : 0.6 * all[0][1].at[1];
    return Object.fromEntries(all.map(([name, { at }]) => {
        const leg = LEG.test(name), side = Math.abs(at[0]) < 0.02 ? 0 : Math.sign(at[0]);
        // (Two legs one after the other; more by their corners; and an arm with the leg across from it.)
        return [name, { leg, side, long, half: ((side > 0 ? 1 : 0) + (leg ? rows.indexOf(row(at)) : 1)) % 2 === 1 }];
    }));
}

/** Whether what is made as `recipe` goes on legs. */
export const legsOf = (recipe) => Object.values(limbsOf(recipe) ?? {}).some((l) => l.leg);
/** What its own code did with the limbs of `me` is done with: who drives it has it step as it goes. */
export function strides(me, recipe) { if (me.parts) for (const name of Object.keys(limbsOf(recipe) ?? {})) delete me.parts[name]; }

/**
 * How the whole of a thing with `limbs` (or null) is moved as it dances: { y, yaw, roll }, or null if it neither goes nor dances.
 * `me` is it as the world has it, dt s on, and `state` is kept for it: how far it has gone, and where it is in the dance.
 */
export function moved(limbs, state, me, dt) {
    const on = Math.min(1, 7 * dt), far = me.stride ?? 0;
    state.far = state.far === undefined || Math.abs(far - state.far) > 3 ? far : state.far + (far - state.far) * (me.now ? 1 : Math.min(1, 12 * dt));
    state.goes = (state.goes ?? 0) + ((limbs && !me.air && Math.abs(me.going ?? 0) > 0.05 ? 1 : 0) - (state.goes ?? 0)) * on;
    state.dances = (state.dances ?? 0) + ((me.dances ? 1 : 0) - (state.dances ?? 0)) * on;
    if (me.dances) Object.assign(state, me.dances);
    if (state.dances < 0.002 && state.goes < 0.002) return null;
    if (state.dances >= 0.002) state.beat = ((state.beat ?? 0) + state.rate / 60 * Math.min(dt, 0.1)) % 8;
    const b = PI * (state.beat ?? 0), d = state.dances, legs = limbs && Object.values(limbs).find((l) => l.leg);
    // (Its legs apart, it comes down by as much as they reach less far, so that its feet stay on the ground.)
    const dips = legs ? state.goes * legs.long * (1 - Math.cos(back(phase(legs, state.far)))) : 0;
    return { y: -dips + d * (state.size ?? 1) * 0.055 * Math.abs(Math.sin(b)), yaw: d * 0.45 * Math.sin(b / 4), roll: d * 0.09 * Math.sin(b) };
}

/** How far round its step the limb `l` is when the thing has gone `far` m. */
const phase = (l, far) => PI * far / (2 * Math.max(0.05, l.long) * Math.sin(SWINGS)) + (l.half ? PI : 0);
/** How far back a leg is then, radians: such that its foot goes back as evenly as the thing goes on. */
const back = (at) => Math.asin(Math.sin(SWINGS) * 2 / PI * Math.asin(Math.sin(at)));

/** How many times a foot of what has `limbs` has come down, as it goes or to the beat; null if it neither goes nor dances. `state` is as moved() keeps it. */
export function footfalls(limbs, { far = 0, goes = 0, dances = 0, beat = 0 }) {
    const leg = limbs && Object.values(limbs).find((l) => l.leg);
    if (leg && goes > 0.5) return Math.floor((phase(leg, far) - (leg.half ? PI : 0)) / PI + 0.5);
    return dances > 0.5 ? Math.floor(beat) : null;
}

/** How the limb `l` is moved now, by the `state` that moved() keeps. */
export function limbAt(l, { far = 0, goes = 0, dances = 0, beat = 0 }) {
    const at = phase(l, far), b = PI * beat, other = l.half ? PI : 0;
    // (In the dance one leg is put out after the other, and the arms go up, for half of it in turn and then both.)
    const tilt = goes * back(at) * (l.leg ? 1 : REACHES / SWINGS) - (l.leg ? dances * 0.5 * Math.max(0, Math.sin(b + other)) : 0);
    // (A foot is put back as the thing goes on over it, and lifted to be brought forward.)
    return { tilt, y: l.leg ? goes * 0.14 * l.long * Math.max(0, -Math.cos(at)) : 0, roll: l.leg ? 0 : dances * l.side * (1.25 + 0.85 * Math.sin(b / 2 + (beat < 4 ? other : 0))) };
}
