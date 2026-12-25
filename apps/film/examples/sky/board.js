// board.js — the board of "Why the sky is blue": on paper, with the drawing of the earth, its air and the light in it, and a curve.

import { boardOf } from '/lib/film/explain/board.js';
import { dot, figure, line, text } from '/lib/figure/index.js';
import { SIZE, draw as sky, places } from './drawing.js';
import { BLUE, RED, scattered } from './light.js';

export const SOURCE = `
# Why the sky is blue

(2.6) Light from the [sun]sun looks white, but it is all the [colours]colours together.
    > sun: draw sky sun=1
    > colours: draw sky split=1

(0.6) Each colour is a wave. [red]Red waves are long, and [blue]blue ones are short.
    > draw sky zoom=1 over 1.3
    > red: red "red" text at sky.red; draw sky red=1
    > blue: blue "blue" text at sky.blue; draw sky blue=1

Air is made of [air]molecules, far smaller than either.
    > air: draw sky air=1

When a wave meets one, a little of it is [thrown]thrown off, every way at once. That is called [scattering]scattering.
    > thrown: draw sky scatter=1
    > scattering: s "scattering" text at sky.scattered

And the shorter the wave, the [more]more it scatters: blue nearly [six]six times as much as red.
    > more: clear; figure curve
    > six: figure curve becomes six

(0.5) So the red goes [through]straight through the air. The blue [bounces]bounces about in it, until it comes from [everywhere]everywhere.
    > clear; draw sky sun=1 split=1
    > through: draw sky through=1
    > bounces: draw sky bounce=1
    > everywhere: draw sky fill=1 over 1.6

(0.4) Why not violet? The sun sends [less]less of it, and our eyes [see]see it less well.
    > less: v "violet:\u00a0less\u00a0sent" purple at sky.note
    > see: v "violet:\u00a0less\u00a0sent,\u00a0less\u00a0seen"

(0.5) At [sunset]sunset, light has far more [far]air to cross. The blue is lost on the way, and what is left is [left]red.
    > sunset: drop v; draw sky low=1 over 1.4
    > far: path "much more air" text at sky.path
    > left: draw sky dusk=1 over 1.4
`;

const WAVES = Array.from({ length: 71 }, (_, i) => ({ nm: 400 + i * 5, times: scattered(400 + i * 5) })), TWO = [{ nm: BLUE, times: scattered(BLUE), name: `blue: ${scattered(BLUE).toFixed(1)}` }, { nm: RED, times: 1, name: 'red: 1' }];
const curve = (...marks) => (theme) => figure(WAVES, {
    title: 'How much air scatters each colour', x: { value: 'nm', label: 'length of the wave (nm)', domain: [400, 750] }, y: { value: 'times', label: 'times as much as red', domain: [0, 10] },
    marks: [line({ color: theme.ink, width: 6 }), ...marks], theme, size: { width: 1500, height: 680, text: 55 },
});

export const board = boardOf({
    theme: 'paper',
    drawings: { sky: { size: SIZE, draw: sky, places } },
    figures: { curve: curve(), six: curve(dot([TWO[0]], { x: 'nm', y: 'times', r: 17, color: '#2f78d2' }), dot([TWO[1]], { x: 'nm', y: 'times', r: 17, color: '#d9402b' }), text(TWO, { x: 'nm', y: 'times', text: 'name' })) },
});
export const draw = board.draw;
