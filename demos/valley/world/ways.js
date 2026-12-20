// ways.js — how a thing is driven, by what it is made of.
import { hoversOn, planesOn } from "/app/world/flight.js";
import { goesOnWheels } from "/app/world/wheels.js";

/** What a machine of `recipe` goes by: 'fly', 'roll' or, where it stands, 'work'; null if it is none. */
export const wayBy = (recipe) => (recipe.beast || recipe.bird ? null : planesOn(recipe) || hoversOn(recipe) ? 'fly' : goesOnWheels(recipe) ? 'roll' : recipe.levers ? 'work' : null);

/**
 * `does` with the role drives as a machine of `recipe` has to have it, or null if it wants nothing: one with levers, or with
 * an engine and a place for its driver, is driven, and by what it goes by. What is otherwise about by itself is let be.
 */
export function drivenAs(recipe, does) {
    const how = wayBy(recipe), { drives } = does ?? {}, place = recipe.spots?.driver ? 'driver' : undefined;
    if (!how || (drives ? drives.how : !recipe.levers && !(recipe.works && place)) || does?.runs || does?.pulled) return null;
    return { ...does, drives: { how, ...(place ? { seat: place } : {}), ...drives } };
}
