// lib/geometry/index.js: plane geometry as constructions. See README.md.

export { Construction, GeometryError, KINDS, withNumbers } from './construction.js';
export { RELATIONS, measure, readRelation } from './relations.js';
export { discover, geometry, placements, prepare, prove, proveAll } from './prove.js';
export { closeProver, verdicts } from './later.js';
export { describe, faults, layout, paint, toCanvas, toPixels, toPlane, toSVG, windowOf } from './draw.js';
export { GEOMETRY_CSS, GeometryView, SIGNS, measureText, saidElement } from './view.js';
export { shapeOf } from './plane.js';
