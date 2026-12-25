// apps/strength/worker.js: the Bench of work.js off the page's thread. In come { id, task, ... }; out go { id, some } while it
// is at work, and { id, all } or { id, error } at the end.

import { Bench, TASKS } from './work.js';

const bench = new Bench();
self.onmessage = ({ data }) => {
    const { id, task, quick = null, ...rest } = data;
    bench.quick = quick;
    try {
        if (!TASKS.includes(task)) throw new Error(`There is no task "${task}"`);
        self.postMessage({ id, all: bench[task](rest, (some) => self.postMessage({ id, some })) });
    } catch (e) { self.postMessage({ id, error: String((e && e.message) || e) }); }
};
