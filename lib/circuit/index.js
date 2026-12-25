// lib/circuit/index.js — electronics designed as text or code: checked, calculated, drawn as a schematic, laid out
// on a board and written for the maker. See README.md.
//
//   import { bench, board, design, examine, schematic } from '/lib/circuit/index.js';

import { bench } from './bench.js';
import { check } from './checks.js';

export { Bench, bench, Rest } from './bench.js';
export { Board, board, RULES } from './board.js';
export { check } from './checks.js';
export { gap, groups, prove } from './copper.js';
export { CircuitError, Design, design, isGround, Part } from './design.js';
export { resistances } from './extract.js';
export { files, partsFile, partsList, proveFiles, readDrill, readGerber } from './fab.js';
export { addFootprint, footprint } from './footprints.js';
export { band, distortion, edge, gainAt, slope, wave } from './measure.js';
export { addPart, partNamed, partNames } from './parts.js';
export { Schematic, schematic } from './schematic.js';
export { Picture } from './shapes.js';
export { solid, stage } from './solid.js';
export { divider, isSold, mark, nearest, SERIES, show, value, values } from './units.js';

/**
 * A design checked in both ways: by what is joined to what, and by what the calculation at rest finds, with the
 * `sources` and `loads` of bench(). { ok, faults, problems, rest, notes }; `rest` is null where nothing could be
 * calculated, and `notes` says why, or what was left out of it.
 */
export function examine(d, options = {}) {
    let rest = null, notes = [];
    try { const b = bench(d, options); rest = b.op(); notes = b.notes; } catch (e) { notes = [`Nothing was calculated: ${e.message}`]; }
    return { ...check(d, { op: rest }), rest, notes };
}
