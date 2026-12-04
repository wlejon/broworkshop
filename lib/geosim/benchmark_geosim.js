// lib/geosim/benchmark_geosim.js — Measure GeoSim v1 across Earth, Mars, Moon & Hybrid
// against real NASA/NOAA baselines (ETOPO1, MOLA, LOLA) + save side-by-side audit PNGs!

const { createSphereGrid } = require('./sphere_grid.js');
const {
    loadRealBaselines,
    evaluatePlanet,
    formatMetricsReport,
    savePlanetAuditPng,
} = require('./metrics.js');
const { simulateEarthPlanet } = require('./earth_tectonics.js');
const {
    simulateMarsPlanet,
    simulateLunarPlanet,
    simulateImpactedEarth,
} = require('./mars_lunar_sim.js');

const { ART_DIR: ART } = require('../planetforge/paths.js');
require('fs').mkdirSync(ART, { recursive: true });
const tag = 'v4';

const grid = createSphereGrid(128);
const real = loadRealBaselines(grid);

console.log('\n================ REAL NASA/NOAA TARGETS ================');
console.log(formatMetricsReport('TARGET EARTH (ETOPO1)', real.earth.metrics));
console.log(formatMetricsReport('TARGET MARS  (MOLA)  ', real.mars.metrics));
console.log(formatMetricsReport('TARGET MOON  (LOLA)  ', real.moon.metrics));

console.log(`\n================ GEOSIM ${tag} EARTH (3 seeds) ================`);
for (const seed of [1001, 2048, 7777]) {
    const t0 = Date.now();
    const res = simulateEarthPlanet(grid, seed);
    const ms = Date.now() - t0;
    const m = evaluatePlanet(grid, res.h, { hasSea: true, seaLevel: 0.0, radiusKm: 6371.0, ref: real.earth.metrics });
    console.log(formatMetricsReport(`GeoSim ${tag} Earth seed=${seed} (${ms} ms)`, m));
    savePlanetAuditPng(res.h, 128, `${ART}/geosim_${tag}_earth_${seed}.png`, 'earth', 0.0);
}

console.log(`\n================ GEOSIM ${tag} MARS (2 seeds) ================`);
for (const seed of [3001, 4096]) {
    const t0 = Date.now();
    const res = simulateMarsPlanet(grid, seed);
    const ms = Date.now() - t0;
    const m = evaluatePlanet(grid, res.h, { hasSea: false, radiusKm: 3390.0, ref: real.mars.metrics });
    console.log(formatMetricsReport(`GeoSim ${tag} Mars seed=${seed} (${ms} ms)`, m));
    savePlanetAuditPng(res.h, 128, `${ART}/geosim_${tag}_mars_${seed}.png`, 'mars', 0.0);
}

console.log(`\n================ GEOSIM ${tag} MOON (2 seeds) ================`);
for (const seed of [5001, 6002]) {
    const t0 = Date.now();
    const res = simulateLunarPlanet(grid, seed);
    const ms = Date.now() - t0;
    const m = evaluatePlanet(grid, res.h, { hasSea: false, radiusKm: 1737.0, ref: real.moon.metrics });
    console.log(formatMetricsReport(`GeoSim ${tag} Moon seed=${seed} (${ms} ms)`, m));
    savePlanetAuditPng(res.h, 128, `${ART}/geosim_${tag}_moon_${seed}.png`, 'moon', 0.0);
}

console.log(`\n================ GEOSIM ${tag} IMPACTED EARTH ================`);
{
    const t0 = Date.now();
    const res = simulateImpactedEarth(grid, 8080);
    const ms = Date.now() - t0;
    const m = evaluatePlanet(grid, res.h, { hasSea: true, seaLevel: 0.0, radiusKm: 6371.0, ref: real.earth.metrics });
    console.log(formatMetricsReport(`GeoSim ${tag} ImpactedEarth seed=8080 (${ms} ms)`, m));
    savePlanetAuditPng(res.h, 128, `${ART}/geosim_${tag}_hybrid_8080.png`, 'earth', 0.0);
}
