// lib/geosim/measure_baselines.js — Measure real Earth, Mars, Moon baselines at 6x128x128
const { createSphereGrid } = require('./sphere_grid.js');
const { loadRealBaselines, formatMetricsReport, savePlanetAuditPng } = require('./metrics.js');
const { ART_DIR: ART } = require('../planetforge/paths.js');
require('fs').mkdirSync(ART, { recursive: true });
const t0 = Date.now();
const grid = createSphereGrid(128);
console.log(`Built 6x128x128 sphere grid (${grid.N} cells, meanRad=${(grid.meanRad * 6371).toFixed(1)} km) in ${Date.now() - t0} ms`);

const real = loadRealBaselines(grid);
console.log(formatMetricsReport('REAL EARTH (NOAA ETOPO1 6x128x128)', real.earth.metrics));
console.log(formatMetricsReport('REAL MARS  (NASA MOLA   6x128x128)', real.mars.metrics));
console.log(formatMetricsReport('REAL MOON  (NASA LOLA   6x128x128)', real.moon.metrics));

savePlanetAuditPng(real.earth.cube, 128, `${ART}/geosim_ref_earth.png`, 'earth', 0.0);
savePlanetAuditPng(real.mars.cube,  128, `${ART}/geosim_ref_mars.png`,  'mars',  0.0);
savePlanetAuditPng(real.moon.cube,  128, `${ART}/geosim_ref_moon.png`,  'moon',  0.0);
console.log('Saved reference audit PNGs.');
