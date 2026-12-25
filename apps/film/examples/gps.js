// gps.js — makes "How GPS knows where you are", three minutes in the colours of a sea chart, from the text in gps/board.js: what is
// said, and under it what happens at which word. Every number in it is worked out by gps/sums.js.
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files apps/film apps/film/examples/gps.js [-- --silent] [--sheet] [--mp4] [--scale 0.5]

import { makeExplainer } from './explaining.js';
import { SOURCE, board } from './gps/board.js';
import { ANGLES } from './gps/drawing.js';
import { music } from './gps/music.js';
import { LIGHT, astray, distanceTo, faster, given, slower, speed, together } from './gps/sums.js';

makeExplainer('gps', {
    source: SOURCE, path: '/app/examples/gps/board.js', board, music,
    voice: { instruct: 'A calm, curious man who tells a good story about science, clear and unhurried, with quiet delight.', seed: 21 },
    claims() {
        const way = distanceTo(ANGLES[1]), said = {
            'the message takes 0.070 s': (way / LIGHT).toFixed(3) === '0.070', 'it came 21 000 km': Math.round(way / 1e6) === 21,
            'a thousandth of a second is 300 km': Math.round(LIGHT * 1e-3 / 1000) === 300, 'nearly four kilometres a second': speed > 3800 && speed < 4000,
            'seven, almost forty-six, a good thirty-eight': slower.toFixed(1) === '7.2' && faster.toFixed(1) === '45.8' && together.toFixed(1) === '38.6',
            'more than eleven kilometres a day': (astray / 1000).toFixed(1) === '11.6', '10.229 999 995 43 MHz': (given / 1e6).toFixed(11) === '10.22999999543',
        }, wrong = Object.keys(said).filter((k) => !said[k]);
        if (wrong.length) throw new Error(`the numbers are not as they are said: ${wrong.join('; ')}`);
    },
});
