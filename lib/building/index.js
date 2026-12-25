// lib/building: houses and rooms as data: designed from a brief, drawn, checked, shown in 3D, handed on as IFC.

export { briefOf, programOf, readBrief, USES } from './brief.js';
export { check, quantities, RULES } from './checks.js';
export { design } from './design.js';
export { drawings, elevationSheet, planSheet, sectionSheet, tableSheet, writeDrawings } from './drawings.js';
export { furnish } from './furnish.js';
export { garden } from './garden.js';
export { CLIMATES, envelope, heatDemand } from './heat.js';
export { guidOf, toIFC } from './ifc.js';
export { MATERIALS, SLABS, thicknessOf, uValue, WALLS } from './materials.js';
export { Building, compassName, OPENINGS, swings } from './model.js';
export { drawPlan } from './plans.js';
export { ROOFS, roofOver } from './roof.js';
export { PAPERS, SCALES, Sheet, toPDF, View } from './sheet.js';
export { localTime, Stage, sunHours, walkOf } from './show.js';
export { LOOKS, solids } from './solids.js';
export { layStair, stepsFor } from './stairs.js';
export { drawElevation, drawSection, sectionLine } from './views.js';
export { escapeLengths, Ground } from './ways.js';
