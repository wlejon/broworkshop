// scene.js — the play of "Gerald" and its picture at a time. The words are the script; who stands where, and when,
// follows from them and from how long the lines take to say.
//
// params: `takes`, [{ words, duration }] of the lines in their order; `start`, the second of the play at which the clip
// begins; `eye`, [x, y, zoom], keyed.

import { createPlay, drawLayers, drawPlay, linesOf, makePerson, paints, paperOver, smooth } from '/lib/film/animate/index.js';
import { once } from '/lib/film/motion/common.js';
import { behind, bus, rainOver, tree, umbrella } from './set.js';

export const SCRIPT = `
    (0.4)
    MIA comes in from the left to the stop.
    MIA sees the tree.
    MIA: Excuse me. Is this seat *taken*?
    TOM looks at Mia, nods.
    TOM: Yes. By *Gerald*. [points at the tree]
    MIA looks at the tree. (0.5) She is doubtful. (0.4)
    MIA: Gerald is a *tree*.
    TOM is proud.
    TOM: A *lemon* tree. [explains] We are moving to the *sea*.
    MIA is amused. She looks at Tom.
    MIA: Does he *talk*?
    TOM thinks. He looks at the tree. (0.4)
    TOM: Only when it *rains*.
    (0.5)
    [rain] TOM looks up. As MIA looks up. (0.9)
    MIA opens the umbrella. She steps to the tree. She holds the umbrella over the tree. MIA looks at the tree, smiles.
    (0.4)
    TOM looks at the tree. (0.5) TOM is glad. He looks at Mia.
    TOM: He says *thank* you.
    MIA laughs.
    TOM takes the tree. (0.4) TOM leans out to the left. TOM looks at Mia.
    TOM: And he says, *sit*.
    MIA sits on the seat. She holds the umbrella over Tom. TOM leans back. She looks at the tree. (0.4)
    [bus] TOM looks left. While MIA looks left. (0.9) TOM looks right. While MIA looks right. (1.2)
    MIA is worried. She looks at the tree. While TOM leans out a little to the left.
    MIA: What does he say *now*?
    TOM looks at the tree. TOM is shy. (0.7) TOM leans out to the left. TOM looks at Mia. (0.2)
    TOM: He says that was your *bus*.
    MIA looks at Tom. She gasps. (0.5)
    MIA is glad. MIA laughs. As TOM laughs.
    (0.6)
    MIA looks at the tree. While TOM looks at the tree.
    (2.4)
`;

const PEOPLE = {
    mia: () => makePerson({ skin: '#cf9570', hair: { kind: 'tail', colour: '#3a2733' }, top: { kind: 'coat', colour: '#dd9b2d' }, legs: { colour: '#39455c' }, shoes: '#7a3030', scarf: '#cf5542', lashes: true, body: { leg: 164, head: 60 } }),
    tom: () => makePerson({ skin: '#f0c3a2', hair: { kind: 'short', colour: '#aea59b' }, beard: '#eee6d8', cap: '#33475b', glasses: true, top: { kind: 'jumper', colour: '#4f7560', stripe: '#8fae8c' }, legs: { colour: '#6a5348' }, shoes: '#40302c', body: { leg: 158, thick: 1.14, arm: 146 } }),
};
export const CAST = { mia: { she: true, x: -1150 }, tom: { he: true, x: 196, seat: 88, mood: 'cosy', look: { way: 'us' } } };
export const LINES = linesOf(SCRIPT, CAST);

/** The play, with its lines as long as they were spoken. */
export const playOf = once((takes) => createPlay({
    script: SCRIPT, takes,
    cast: Object.fromEntries(Object.entries(CAST).map(([n, c]) => [n, { ...c, person: PEOPLE[n]() }])),
    places: { stop: { x: -190 }, seat: { x: -42, seat: 88 } },
    things: { tree: { x: 40, y: -92, z: -8, hold: 'cradle', grip: [0, -34, 0], lap: [26, -72, 24], tall: 230 }, umbrella: { by: 'mia', hold: 'dangle', opened: 'aloft', hand: 'R', tall: 40 } },
}), 4);

const smoothly = (play, name, over) => (T) => smooth((T - play.cues[name]) / over);
export const rainAt = (play, T) => smoothly(play, 'rain', 1.6)(T);
/** Where the bus is: it comes from the left, 2.1 seconds from side to side. */
export const busAt = (play, T) => { const u = (T - play.cues.bus - 0.5) / 2.1; return u > 0 && u < 1 ? -2900 + 5800 * u : null; };

const paintOf = new WeakMap();
export function draw(ctx, { t, width: w, height: h, params: { takes = null, start = 0, eye = [0, -300, 1] } }) {
    const play = playOf(takes), T = start + t, rain = rainAt(play, T), size = { width: w, height: h }, view = { x: eye[0], y: eye[1], zoom: eye[2] }, x = busAt(play, T), seed = 1 + Math.floor(T * 8) % 97;
    let paint = paintOf.get(ctx);
    if (!paint) paintOf.set(ctx, paint = paints(ctx, { keep: ['#fffaf0', '#ffffff', '#fff8ee', '#3a2a22', '#8e3b3f', '#d9777a', '#fffdf5'], gentle: { '#cf9570': 0.4, '#f0c3a2': 0.4 } }));
    drawLayers(ctx, size, view, [
        ...behind(T, rain),
        { depth: 1, draw: (c) => drawPlay(c, play, T, { paint, things: { tree, umbrella }, shade: `rgba(48,38,52,${0.24 - 0.06 * rain})` }) },
        ...(x === null ? [] : [{ depth: 1.3, draw: (c) => { c.translate(x, 210); bus(c, T, seed); } }]),
    ]);
    rainOver(ctx, w, h, T, rain);
    paperOver(ctx, w, h, { strong: 0.42, size: w / 1920 });
}
