// designing.js: design() in a Worker, so that a page goes on while plans are looked for.

import { Building } from './model.js';

/** As design(), but a Promise, and without each option's `plan`. `signal` gives it up. */
export function designAsync(given, { signal, ...options } = {}) {
    return new Promise((resolve, reject) => {
        if (signal && signal.aborted) { reject(new Error('building: given up')); return; }
        const worker = new Worker(new URL('./design_worker.js', import.meta.url), { type: 'module' });
        const stop = () => end(reject, new Error('building: given up'));
        const end = (tell, value) => { worker.terminate(); if (signal) signal.removeEventListener('abort', stop); tell(value); };
        if (signal) signal.addEventListener('abort', stop);
        worker.onmessage = ({ data }) => { if (data.error) end(reject, new Error(data.error)); else end(resolve, { ...data, options: data.options.map((o) => ({ ...o, building: Building.from(o.building) })) }); };
        worker.onerror = (e) => end(reject, new Error((e && e.message) || 'building: the design stopped'));
        worker.postMessage({ given, options });
    });
}
