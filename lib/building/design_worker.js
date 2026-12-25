// design_worker.js: one step of a design at a time, for designAsync (designing.js).

import { Designing } from './design.js';
import { Building } from './model.js';

let d;
const STEPS = {
    begin: ({ given, options }) => { d = new Designing(given, options); },
    climb: (options) => d.climb(options),
    house: (chosen) => { const { building, points, reasons, faults, missing } = d.house(chosen); return { building: building.toJSON(), points, reasons, faults, missing }; },
    finish: (building) => d.finish(Building.from(building)).toJSON(),
};

self.onmessage = ({ data: { step, given } }) => {
    try { self.postMessage({ done: STEPS[step](given) }); } catch (e) { self.postMessage({ error: String((e && e.message) || e) }); }
};
