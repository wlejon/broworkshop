// designing.js: design() shared out over Workers, so that a page goes on while plans are looked for and they are
// there sooner.

import { Designing } from './design.js';
import { startsOf } from './layout.js';
import { Building } from './model.js';

const MOST = 6;     // Workers at once

/** As design(), but a Promise, and without each option's `plan`. The plans are the same, however many Workers there are. `signal` gives it up. */
export async function designAsync(given, { signal, seed = 1, effort = 1, count = 3, furnished = true } = {}) {
    if (signal && signal.aborted) throw new Error('building: given up');
    const d = new Designing(given, { furnished }), workers = Array.from({ length: Math.max(1, Math.min(MOST, (globalThis.navigator?.hardwareConcurrency || 4) - 1)) }, () => new Worker(new URL('./design_worker.js', import.meta.url), { type: 'module' }));
    let stop;
    const stopped = new Promise((_, reject) => { stop = () => reject(new Error('building: given up')); });
    if (signal) signal.addEventListener('abort', stop);
    const ask = (worker, step, given) => new Promise((resolve, reject) => {
        worker.onmessage = ({ data }) => { if (data.error) reject(new Error(data.error)); else resolve(data.done); };
        worker.onerror = (e) => reject(new Error((e && e.message) || 'building: the design stopped'));
        worker.postMessage({ step, given });
    });
    // A step for each of a list: whichever Worker is free takes the next.
    const each = (step, list) => {
        const out = [];
        let next = 0;
        return Promise.race([stopped, Promise.all(workers.map(async (w) => { while (next < list.length) { const i = next++; out[i] = await ask(w, step, list[i]); } })).then(() => out)]);
    };
    try {
        await Promise.race([stopped, Promise.all(workers.map((w) => ask(w, 'begin', { given, options: { furnished } })))]);
        const climbs = await each('climb', Array.from({ length: startsOf(effort) }, (_, start) => ({ seed, effort, start })));
        const options = d.best(await each('house', d.choose(climbs, count)), count), finished = await each('finish', options.map((o) => o.building));
        return d.told(options.map((o, i) => ({ ...o, building: Building.from(finished[i]) })), climbs.reduce((n, c) => n + c.looked, 0));
    } finally {
        for (const w of workers) w.terminate();
        if (signal) signal.removeEventListener('abort', stop);
    }
}
