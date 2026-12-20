// ways.js — how a thing is driven, by what it is made of.
import { hoversOn, planesOn } from "/app/world/flight.js";
import { muzzleIn } from "/app/world/levers.js";
import { legsOf } from "/app/world/limbs.js";
import { goesOnWheels } from "/app/world/wheels.js";

/** Whether `recipe` is a gun that is laid where it stands, on wheels or not: it has no engine to drive it. */
const stands = (recipe) => Boolean(recipe.levers && muzzleIn(recipe) && !recipe.works);
/** What a machine of `recipe` goes by: 'fly', 'roll', 'walk' on its legs or, where it stands, 'work'; null if it is none. */
export const wayBy = (recipe) => (recipe.beast || recipe.bird ? null : planesOn(recipe) || hoversOn(recipe) ? 'fly' : stands(recipe) ? 'work' : goesOnWheels(recipe) ? 'roll' : recipe.levers ? 'work' : legsOf(recipe) ? 'walk' : null);

/**
 * `does` with the role drives as a machine of `recipe` has to have it, or null if it wants nothing: one with levers, or with
 * an engine or legs and a place for its driver, is driven, and by what it goes by, whichever of rolling and standing was said.
 * What is otherwise about by itself is let be.
 */
export function drivenAs(recipe, does) {
    const how = wayBy(recipe), { drives } = does ?? {}, { spots = {} } = recipe, sits = ['driver', ...Object.keys(spots)].find((n) => spots[n]?.seat !== undefined && !spots[n].shoots), place = spots.driver ? 'driver' : recipe.levers ? sits : undefined;
    // (A thing with levers that was said to roll, or to stand: its wheels and its engine know better.)
    const other = recipe.levers && ['roll', 'work'].includes(drives?.how) && ['roll', 'work'].includes(how) && drives.how !== how && !(how === 'roll' && !recipe.works);
    if (!how || (drives ? drives.how && !other : !recipe.levers && !((recipe.works || how === 'walk') && place)) || does?.runs || does?.pulled) return null;
    return { ...does, drives: { how, ...(place ? { seat: place } : {}), ...drives, ...(other ? { how } : {}) } };
}
