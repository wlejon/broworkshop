// bodies.js — the living bodies a thing can be, a beast on four legs (beast.js)
// or a figure on two (figure.js), each from the plain data in a recipe's
// `beast`: its frame, its flesh, its size, and what goes about with it.
import { Beast } from "/lib/nature/beast.js";
import { beastCarries, beastFrame, beastOpts, beastParts, beastSize } from "/app/make/beast.js";
import { Figure, figureCarries, figureFrame, figureOpts, figureParts, figureSize } from "/app/make/figure.js";

const FOUR = { frame: beastFrame, parts: beastParts, opts: beastOpts, size: beastSize, carries: beastCarries, walker: (scene, body, b, ...where) => new Beast(scene, body, beastFrame(b), ...where) };
const TWO = { frame: figureFrame, parts: figureParts, opts: figureOpts, size: figureSize, carries: figureCarries, walker: (scene, body, b, ...where) => new Figure(scene, body, b, ...where) };

/**
 * What `b` is made by: frame(b), parts(b, frame), opts(b, frame), size(b);
 * carries(b, name), where a part of that name goes with it, or null; and
 * walker(scene, body, b, footing, x, z, { yaw }), it on the land.
 */
export const kindOf = (b) => (b.upright ? TWO : FOUR);
