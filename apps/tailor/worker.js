// apps/tailor/worker.js: hangs garments off the page's thread. { id, plan, quick } comes, { id, solid, report, seconds, anew } goes back. What
// hangs already is cut otherwise where that can be done, which takes a fraction of the time; `quick` lets it settle only a little.

import { Drape, Garment, solid } from '/lib/tailor/index.js';

let drape = null;
self.onmessage = ({ data: { id, plan, quick } }) => {
    try {
        const start = Date.now(), { pattern } = new Garment(plan), anew = !drape || !drape.recut(pattern, { steps: quick ? 14 : 70 });
        if (anew) drape = new Drape(pattern);
        self.postMessage({ id, solid: solid(drape), report: quick ? null : { ...drape.report }, seconds: (Date.now() - start) / 1000, anew });
    } catch (e) { drape = null; self.postMessage({ id, error: String((e && e.message) || e) }); }
};
