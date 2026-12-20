// chamber.js — the chamber: a world of its own (host.js) beside the valley's,
// on the level ground of range.js, where things are made and tried. Its Worker,
// its record and its time are its own, so that nothing made in it can touch
// the valley.
import { openWorld } from "/app/world/host.js";
import { RANGE } from "/app/world/range.js";
import { chamberRules } from "/app/world/store.js";

/** Open the chamber that `store` keeps, or begin it: openWorld's host. */
export const openChamber = async ({ store, now, patience, seed = 5 }) => openWorld({ store, now, seed, patience, shipped: await chamberRules(), course: RANGE });
