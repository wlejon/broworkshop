// hashmap.js — makes "What a hash map does", a minute on a dark board, from the text in hashmap/board.js: what is said, and under it
// what happens at which word.
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files apps/film apps/film/examples/hashmap.js [-- --silent] [--sheet] [--mp4] [--scale 0.5]

import { makeExplainer } from './explaining.js';
import { SOURCE, board } from './hashmap/board.js';
import { PEOPLE, boxOf, looksInList, looksInMap, sumOf } from './hashmap/hash.js';
import { music } from './hashmap/music.js';

makeExplainer('hashmap', {
    source: SOURCE, path: '/app/examples/hashmap/board.js', board, music,
    voice: { instruct: 'A friendly engineer who explains with ease, clear and lively, at a calm pace.', seed: 8 },
    claims() {
        const at = (n) => PEOPLE.map((p) => boxOf(p, n)).join(' ');
        if (sumOf('Ada') !== 262 || at(4) !== '2 1 3 3' || at(8) !== '6 5 3 7' || Math.floor(looksInList(1000)) !== 500 || !(looksInMap(1000) > 1 && looksInMap(1000) < 2)) throw new Error('the numbers are not as they are said');
    },
});
