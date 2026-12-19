// bodies.js — the living bodies a thing can be, a beast on four legs (beast.js)
// or a figure on two (figure.js), each from the plain data in a recipe's
// `beast`: its frame, its flesh, its size, and what goes about with it.
import { Walker, beastCarries, beastFrame, beastOpts, beastParts, beastSize } from "/app/make/beast.js";
import { Figure, figureCarries, figureFrame, figureOpts, figureParts, figureSize } from "/app/make/figure.js";

const FOUR = { frame: beastFrame, parts: beastParts, opts: beastOpts, size: beastSize, carries: beastCarries, walker: (scene, body, b, ...where) => new Walker(scene, body, b, ...where) };
const TWO = { frame: figureFrame, parts: figureParts, opts: figureOpts, size: figureSize, carries: figureCarries, walker: (scene, body, b, ...where) => new Figure(scene, body, b, ...where) };

/**
 * What `b` is made by: frame(b), parts(b, frame), opts(b, frame), size(b);
 * carries(b, name), where a part of that name goes with it, or null; and
 * walker(scene, body, b, footing, x, z, { yaw }), it on the land.
 */
export const kindOf = (b) => (b.upright ? TWO : FOUR);

const known = new WeakMap();
/** The places on what `recipe` makes where another thing can be, by name, { at, yaw, seat }: those told of it (kit.spot), and those of a body. */
export function placesOn(recipe) {
    const { spots, beast } = recipe, all = known.get(recipe) ?? { ...spots };
    if (known.has(recipe)) return all;
    known.set(recipe, all);
    if (beast) {
        const kind = kindOf(beast), frame = kind.frame(beast);
        for (const name of beast.upright ? ['shoulder', 'head', 'back'] : ['back', 'head']) { const { bone, at } = kind.carries(beast, name); all[name] ??= { at: at.map((v, i) => v + frame.at[frame.of[bone]][i]), yaw: 0, ...(name === 'back' && !beast.upright ? { seat: 0 } : {}) }; }
    }
    return all;
}
