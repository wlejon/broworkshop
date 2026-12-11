// choir.js — every sound by the creek, made of voices.js's voices by a few
// workers while the page builds the rest.
import { random } from "/app/noise.js";

/** Those who sing or call, four songs each. */
const SINGERS = ['willowWarbler', 'chaffinch', 'wren', 'blackbird', 'robin', 'owl', 'swallow', 'buzzard', 'dipper', 'heron', 'goldfinch', 'hind', 'goose', 'stag'];
const CRICKETS = 9;

/** What is made: by what it is for, each [voice, ...what it is made with]. (The loops are of unlike lengths.) */
function parts() {
    const rnd = random(4200), each = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
    return {
        run: [['flow', 13, { seconds: 17 }], ['flow', 14, { seconds: 13, low: 450, high: 2800 }]],
        round: [['flow', 11, { seconds: 11, eddies: 10, low: 600, high: 2600, tilt: 0.9, quick: 3 }]],
        crowns: [41, 43, 45].map((seed, i) => ['leafage', seed, { seconds: 17 + 2 * i }]),
        dripping: [51, 52, 53].map((seed, i) => ['dripping', seed, { seconds: 19 + 2 * i }]),
        rains: [['hush', 31], ['hush', 32, { seconds: 23 }], ['patter', 33], ['patter', 34, { seconds: 13, drops: 260, most: 3.5 }], ['patter', 35, { seconds: 11, drops: 200, most: 3.5 }]],
        pours: [['patter', 36, { seconds: 11, drops: 14000, most: 1.1, soft: 0.005, bright: 0.2 }], ['patter', 37, { seconds: 13, drops: 14000, most: 1.1, soft: 0.005, bright: 0.2 }]],
        dull: [['air', 21, { seconds: 19, low: 160, high: 620 }], ['air', 22, { seconds: 23, low: 190, high: 760 }]],
        bright: [['air', 24, { seconds: 21, low: 320, high: 1700 }], ['air', 25, { seconds: 17, low: 380, high: 2100 }]],
        rustle: [['air', 23, { low: 1800, high: 5200 }]],
        embers: [['blaze', 61, { seconds: 23 }], ['crackle', 62, { seconds: 31, ticks: 5 }], ['crackle', 63, { seconds: 27, ticks: 15 }]],
        hiss: [['air', 64, { seconds: 11, low: 3200, high: 7000 }]],
        crickets: each(CRICKETS, (i) => ['cricket', 300 + i, { hz: 4200 + 700 * rnd(), chirps: 1.9 + 0.8 * rnd() }]),
        ...Object.fromEntries(SINGERS.map((kind, k) => [kind, each(4, (i) => ['song', kind, 50 * k + i + 1])])),
        cracks: each(6, (i) => ['crack', 71 + i]),
        plashes: each(4, (i) => ['plash', 81 + i]),
        glen: [['glen', 5]],
    };
}

/** All of it, at sample rate `sr`: resolves to { what it is for: [samples, ...] }. */
export function rehearse(sr, workers = 6) {
    const made = {}, jobs = [];
    for (const [name, list] of Object.entries(parts())) {
        made[name] = [];
        for (const [i, [voice, ...args]] of list.entries()) jobs.push({ name, i, voice, args });
    }
    return new Promise((resolve, reject) => {
        let next = 0, left = jobs.length;
        for (let w = 0; w < workers; w++) {
            const worker = new Worker(new URL('./singer.js', import.meta.url), { type: 'module' });
            const go = () => {
                if (next === jobs.length) { worker.terminate(); return; }
                const { voice, args } = jobs[next];
                worker.postMessage({ id: next++, voice, sr, args });
            };
            worker.onmessage = ({ data: { id, samples } }) => {
                made[jobs[id].name][jobs[id].i] = samples;
                if (--left === 0) resolve(made);
                go();
            };
            worker.onerror = (e) => reject(new Error(`a voice could not be made: ${e.message}`));
            go();
        }
    });
}
