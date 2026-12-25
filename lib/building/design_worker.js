// design_worker.js: design() off the page's thread, for designAsync (designing.js).

import { design } from './design.js';

self.onmessage = ({ data: { given, options } }) => {
    try {
        const { brief, notes, looked, text, options: found } = design(given, options);
        self.postMessage({ brief, notes, looked, text, options: found.map(({ building, points, reasons, faults, missing }) => ({ building: building.toJSON(), points, reasons, faults, missing })) });
    } catch (e) { self.postMessage({ error: String((e && e.message) || e) }); }
};
