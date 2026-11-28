// plan_worker.js — the searches and rollouts the networks learn from, off the page's thread.
//   { id, kind: 'plan', state, team } -> { id, q, choice }   (tactics.js planTeam)
//   { id, kind: 'field', state }      -> { id, field }       (tactics.js valueGrid)
//   { id, kind: 'values', seed, count, leafTicks } -> { id, X, Y }   (tactics.js valueSamples)
// state: tactics.js snapshot().

import { planTeam, valueGrid, valueSamples } from "./tactics.js";

self.onmessage = (e) => {
    const { id, kind, state, team } = e.data;
    if (kind === 'plan') {
        const { q, choice } = planTeam(state, team);
        self.postMessage({ id, q, choice }, [q.buffer]);
    } else if (kind === 'values') {
        const { X, Y } = valueSamples(e.data.seed, e.data.count, e.data.leafTicks);
        self.postMessage({ id, X, Y }, [X.buffer, Y.buffer]);
    } else {
        const field = valueGrid(state);
        self.postMessage({ id, field }, [field.buffer]);
    }
};
