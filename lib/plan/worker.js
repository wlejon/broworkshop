// lib/plan/worker.js: solves on a thread of its own, for solveAsync in index.js.

import { emit, serveWorker } from '/lib/kit/worker-rpc.js';
import { PlanError } from './common.js';
import { solve } from './solve.js';

serveWorker({
    solve({ problem, options }) {
        try {
            return { type: 'solved', answer: solve(problem, { ...options, onProgress: (state) => emit('progress', { state }) }) };
        } catch (e) {
            // The sentences go back one by one, not as the text of an error.
            if (e instanceof PlanError) return { type: 'refused', problems: e.problems };
            throw e;
        }
    },
});
