// sky.js — makes "Why the sky is blue", a minute on paper, from the text in sky/board.js: what is said, and under it what happens
// at which word. The light in it is worked out by sky/light.js.
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files apps/film apps/film/examples/sky.js [-- --silent] [--sheet] [--mp4] [--scale 0.5]

import { makeExplainer } from './explaining.js';
import { SOURCE, board } from './sky/board.js';
import { BLUE, left, scattered } from './sky/light.js';
import { music } from './sky/music.js';

makeExplainer('sky', {
    source: SOURCE, path: '/app/examples/sky/board.js', board, music,
    voice: { instruct: 'A warm, curious woman who explains something she loves, quietly and clearly, at a calm pace.', seed: 12 },
    claims() { if (!(scattered(BLUE) > 5.7 && scattered(BLUE) < 6) || left(BLUE, 38) > 0.01) throw new Error('the numbers are not as they are said'); },
});
