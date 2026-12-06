// lib/city/generate.js — the whole city from a site, deterministically:
// field -> streets -> road graph -> the roads' ground -> lots (on the graded
// ground) -> buildings -> the blocks' surfaces.

import { buildField } from "./field.js";
import { traceStreets } from "./streets.js";
import { buildGraph } from "./graph.js";
import { placeLots } from "./lots.js";
import { buildMasses } from "./buildings.js";
import { packRoads, packSurfaces, gradedHeight, groundGrid } from "./ground.js";
import { planLines, tramEdges } from "./transit.js";

// `hooks` watch it grow (none change it): stage(name) as each stage begins
// ('field', 'streets', 'graph', 'ground', 'lots', 'masses'), line(line) as
// each street is traced, ground(ground) once the roads are packed (before
// the blocks' surfaces: its `surf` null).
export function generateCity(site, opts = {}, hooks = {}) {
    const t = {};
    let t0 = perf.now();
    hooks.stage?.('field');
    const field = buildField(site);
    t.field = perf.now() - t0; t0 = perf.now();
    hooks.stage?.('streets');
    const lines0 = traceStreets(field, opts.streets, hooks.line);
    t.streets = perf.now() - t0; t0 = perf.now();
    hooks.stage?.('graph');
    const graph = buildGraph(lines0, field, { waterY: site.waterY ?? 0, ...opts.graph });
    t.graph = perf.now() - t0; t0 = perf.now();
    hooks.stage?.('ground');
    // Tram lines between the centres, their rails in the roads.
    // (The site's own plan over the centres it placed, else opts', else transit.js's.)
    const lines = site.centers ? planLines(graph, site.centers, site.lines ?? opts.lines) : [];
    const ground = packRoads(graph, { half: site.half, tramEdges: tramEdges(lines) });
    const graded = (x, z) => gradedHeight(ground, site.height, x, z);
    t.ground = perf.now() - t0; t0 = perf.now();
    hooks.ground?.(ground);   // (its roads; the blocks' surfaces come after the masses)
    hooks.stage?.('lots');
    const lots = placeLots(graph, field, { height: graded, isPark: site.isPark, isIndustrial: site.isIndustrial, ...opts.lots });
    t.lots = perf.now() - t0; t0 = perf.now();
    hooks.stage?.('masses');
    const masses = buildMasses(lots, field);
    packSurfaces(ground, graph);
    t.masses = perf.now() - t0; t0 = perf.now();
    // (The grade on a grid under the city, what the wreck stands it on.)
    const grid = groundGrid(masses, graded);
    t.groundGrid = perf.now() - t0;
    return { field, streetLines: lines0, graph, ground, graded, lots, masses, transit: lines, groundGrid: grid, timings: t };
}
