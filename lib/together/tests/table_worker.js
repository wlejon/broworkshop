// Holds the tiny game's table for test_room.js, on a line of its own.
import { serve } from '/lib/together/room.js';
import { game } from '/lib/together/tests/tiny.js';
const kept = new Map(), lines = [];
let table = null;
onmessage = (e) => {
    if (e.data.port) table = serve(game, { port: e.data.port, load: (n) => kept.get(n) || null, save: (n, k) => kept.set(n, k), log: (l) => lines.push(l) });
    postMessage({ who: table.who, state: table.state, stats: table.stats(), lines, kept: [...kept] });
};
