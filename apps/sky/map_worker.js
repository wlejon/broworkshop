// apps/sky/map_worker.js: the map of an eclipse, reckoned beside the page: the sky goes on turning meanwhile.

import { eclipseMap } from '/lib/sky/pictures.js';

self.onmessage = ({ data: { id, eclipse, options } }) => {
    try {
        const { width, height, unit, background, title, shapes } = eclipseMap(eclipse, options);
        self.postMessage({ id, drawing: { width, height, unit, background, title, shapes } });
    } catch (e) { self.postMessage({ id, error: String((e && e.message) || e) }); }
};
