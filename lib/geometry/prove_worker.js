// lib/geometry/prove_worker.js: proofs away from the page (later.js asks).

import { serveWorker } from '../kit/worker-rpc.js';
import { geometry, prove } from './prove.js';

let last = { key: '', g: null };

serveWorker({
    /** The verdict on one claim of a figure, its steps written out. */
    prove({ source, values, index }) {
        const key = JSON.stringify([source, values]);
        if (last.key !== key) last = { key, g: geometry(source, values) };
        const c = prove(last.g, last.g.claims[index]);
        return { type: 'proved', verdict: { ...c, steps: c.steps ? c.steps() : null } };
    },
});
