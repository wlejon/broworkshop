// wash.js — thin watercolour built up as for a plate in a book of plants: a few clear washes, each dry before the next, that go
// from much to nothing by a field, and then the point of a small brush, stroke beside stroke along the way a thing grows.
//
//   const s = seen(meshes, { within, light });                                                   // thin.js
//   washIn(page, s.field((k) => 0.3 + 0.7 * s.shade[k], { soft: 6 }), { sap: 0.4 });             // drying as it goes, or `dry: false`
//   touchIn(page, (x, y) => ..., { way: s.way(1, 0.4), paints: [{ sap: 0.5 }, { sap: 0.5, indigo: 0.4 }], within });
//
// What is left out is the white of the paper, and it is the only white there is.
import { shadeIn } from '/lib/paint/pencil.js';

/**
 * One wash by a tone, { at, step, wide, values } as thin.js's `field` gives it or any (x, y) => 0 to 1 over `within`. `water` how wet it is laid,
 * `flow` how long it runs before it dries (few steps keep a fine field, many ease it), `even` 0 a hand's unevenness to 1 none.
 */
export function washIn(page, tone, paint, { within = null, water = 0.35, flow = 14, even = 0.6, dry = true, ...o } = {}) {
    const [x, y, w, h] = typeof tone === 'function' ? within ?? [...page.corner, page.width / page.scale, page.height / page.scale] : [...tone.at, tone.wide * tone.step, tone.values.length / tone.wide * tone.step];
    page.area([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], paint, { ragged: 0, soft: 1, water, uneven: 0.45 * (1 - even), tone, ...o });
    if (flow) page.flow(flow);
    if (dry) page.dry();
}

/**
 * The goings over of a small sable's point, as pencil.js's GOINGS are a pencil's: long and pale first, short and dark last. `much` is how dark a
 * stroke at full pressure makes the page where they lie `every` px apart.
 */
export const TOUCHES = [
    { every: 3.4, long: 46, turn: 0, share: 0.6, from: 0.04, size: 3, much: 0.3 },
    { every: 2.9, long: 30, turn: 0.14, share: 0.75, from: 0.1, size: 2.4, much: 0.34 },
    { every: 2.4, long: 18, turn: -0.12, share: 1, from: 0.25, size: 2, much: 0.4 },
];
/** The brush for them: wrung out, so that a stroke dries as it is laid and does not run into the next. */
const WRUNG = { brush: 'rigger', depth: 0.03, lay: 0.9, reach: 4000, soft: 0.9, thirst: 0 };

/**
 * Brings the page to `dark` (x, y) => 0 to 1, or null for what is not to be touched, with the point of a brush along `way`: each going looks at the page and
 * goes only where it is still too light. `paints` are the mixtures from the first going to the last (the last serves for the rest), as strong as a full
 * wash of them; the rest as for `shadeIn`. Gives how many touches it took.
 */
export const touchIn = (page, dark, { paints, goings = TOUCHES, ...o }) => shadeIn(page, dark, { goings: goings.map((g, i) => ({ grade: 0, medium: 'watercolour', with: WRUNG, paint: paints[Math.min(i, paints.length - 1)], ...g })), ...o });
