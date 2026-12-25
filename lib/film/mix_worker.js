// mix_worker.js — the other end of mixer.js: mixes films, and keeps the sounds it has read.
//
// A new film stops the one being mixed. mixFilm gives way every few milliseconds, which is
// when the message that says so is heard.

import { Pool } from './media.js';
import { mixFilm } from './sound.js';

const pools = new Map();
let now = null;

self.onmessage = async ({ data: { id, film, base, options, stop } }) => {
    if (now) now.aborted = true;
    now = null;
    if (stop) return;
    const signal = now = { aborted: false, reason: null };
    let pool = pools.get(base);
    if (!pool) pools.set(base, pool = new Pool({ base }));
    try {
        pool.trim(film);
        pool.retry();     // (a file that was gone may be back)
        const mix = await mixFilm(film, pool, { ...options, signal, onProgress: (done) => self.postMessage({ id, done }) });
        if (!signal.aborted) self.postMessage({ id, mix }, mix.channels.map((c) => c.buffer));
    } catch (e) {
        if (!signal.aborted) self.postMessage({ id, error: String((e && e.message) || e) });
    } finally {
        if (now === signal) now = null;
    }
};
