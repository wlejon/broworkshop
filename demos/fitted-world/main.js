// Fitted World — a world made of three fits, run by the GPU: land fitted to a
// real place's elevation (terrain.bk), its rock and its soil fitted to
// photoscans (material.bk twice). Pick them and press Make: the three fits
// run (each from scouted starts, by gradients on the GPU, a few seconds
// each), then the world is drawn from those three sources alone, from orbit
// down to the stones at your feet.
import { boot } from "/lib/kit/app.js";
import { frameLoop } from "/lib/kit/ui.js";
import { SKY, daylight } from "/lib/kit/sky.js";
import { regions, bodyOf } from "/lib/match/dem.js";
import { loadTerrain, compileTerrain, prepareRegion, calibrate as fitLand, N as LAND_N } from "/lib/match/terrain_fit.js";
import { SWATCHES, loadSwatch } from "/lib/match/swatches.js";
import { loadMaterial, compileMaterial, prepareSwatch, calibrate as fitMaterial, N as MAT_N } from "/lib/match/material_fit.js";
import { createWorld } from "/app/world.js";

boot();
const $ = (id) => document.getElementById(id);
const status = (t) => { $('status').textContent = t; };

const terrain = compileTerrain(await loadTerrain());
const material = compileMaterial(await loadMaterial());
const REGIONS = regions();

// How wide a swatch of each material is, metres: the scans' own sides.
const SIZE = { Rock: 2, Ground: 1.2, Gravel: 0.4, Moss: 0.8, Snow: 1.5, Lava: 2, Bark: 0.6 };
const sizeOf = (id) => SIZE[id.replace(/\d+$/, '')] || 1;

$('place').innerHTML = REGIONS.map((r) => `<option value="${r.label}">${r.title}</option>`).join('');
const swatchOptions = SWATCHES.map((s) => `<option value="${s.id}">${s.title}</option>`).join('');
$('rock').innerHTML = swatchOptions;
$('soil').innerHTML = swatchOptions;

const stage = $('stage');
const box = stage.getBoundingClientRect();
stage.width = Math.max(320, Math.round(box.width));
stage.height = Math.max(240, Math.round(box.height));
const scene = stage.getContext('scene');
const sky = daylight(scene, { presets: { day: { ...SKY.afternoon, sun: { elevation: 24, heading: 230 } } }, pcf: 3 });
sky.apply('day');

const FOV = 60;
export const app = { world: null, fits: null, eye: { x: 0, z: 0, heading: 0.7, altitude: 2000, speed: 0 } };
const out = bro.kernel.createBuffer(4);

/** The land's height (m) under (x, z), at the octaves the nearest ring draws. */
export function groundAt(x, z) {
    const { knobs, tile } = app.fits.land;
    terrain.window.setKnobs(knobs);
    terrain.window.dispatch(1, 1, x / tile, z / tile, 0, Math.min(10, Math.log2(tile / (512 * 0.25)) + 1), out);
    return out.read(new Float32Array(1))[0] * 1000;
}

function fitOne(kind, id) {
    const t0 = Date.now();
    if (kind === 'land') {
        const region = REGIONS.find((r) => r.label === id);
        const target = prepareRegion(terrain, region);
        const r = fitLand(terrain, target);
        return { knobs: r.values, tile: LAND_N * target.cell * 1000, from: r.from, ms: Date.now() - t0, title: region.title, body: bodyOf(region) };
    }
    const sw = SWATCHES.find((s) => s.id === id);
    const target = prepareSwatch(material, loadSwatch(sw, MAT_N));
    const r = fitMaterial(material, target);
    const M = r.best.stats.M;
    return { knobs: r.values, mean: [M[2], M[4], M[6]], size: sizeOf(id), from: r.from, ms: Date.now() - t0, title: sw.title };
}

// Mars's air: thin (a 1% of Earth's Rayleigh), a scale height of 11 km, and
// dust that scatters the red and drinks the blue, forward-scattering the blue
// most: a butterscotch day, a blue ring about a low sun.
const MARS_AIR = {
    rayleigh: [5.8e-8, 1.36e-7, 3.3e-7], rayleighScaleHeight: 11000,
    mieScattering: [2.4e-5, 1.9e-5, 1.4e-5], mieAbsorption: [2e-6, 1.2e-5, 3.2e-5], mieG: [0.62, 0.7, 0.85],
    mieScaleHeight: 11000, ozone: [0, 0, 0], planetRadius: 3389500, groundAlbedo: [0.25, 0.14, 0.08],
};

// The ground's hue on each world (linear, luminance 1, then how far it is
// drawn there): Earth's scans as they are, Mars's iron oxide, the Moon's grey.
const TINT = { earth: [1, 1, 1, 0], mars: [1.9, 0.82, 0.45, 0.7], moon: [1, 1, 1, 0.85] };

/** The sky over a world: Earth's air, Mars's dust, or the Moon's black. */
function setSky(kind) {
    sky.apply('day');
    if (kind === 'black') {
        scene.setAtmosphere({ enabled: false });
        stage.style.background = '#000';
    } else if (kind === 'mars') {
        scene.setAtmosphere(MARS_AIR);
    }
}

/** Fits the place, the rock and the soil, then makes the world of them. */
export function make(place, rock, soil) {
    if (app.world) { app.world.destroy(); app.world = null; }
    const land = fitOne('land', place);
    const r = fitOne('rock', rock);
    const s = fitOne('soil', soil);
    app.fits = { land, rock: r, soil: s };
    setSky(land.body.sky);
    app.world = createWorld(scene, {
        pixelAngle: (FOV * Math.PI / 180) / stage.height, snow: land.body.name === 'earth', water: land.body.name === 'earth', tint: TINT[land.body.name],
        land: { src: terrain.src, knobs: land.knobs, tile: land.tile },
        rock: { src: material.src, knobs: r.knobs, mean: r.mean, size: r.size },
        soil: { src: material.src, knobs: s.knobs, mean: s.mean, size: s.size },
    });
    $('fits').textContent = `${land.title}: land fitted in ${(land.ms / 1000).toFixed(1)} s (from ${land.from}); `
        + `${r.title} as rock in ${(r.ms / 1000).toFixed(1)} s (from ${r.from}); ${s.title} as soil in ${(s.ms / 1000).toFixed(1)} s (from ${s.from})`;
    status(`${land.title} with ${r.title.toLowerCase()} and ${s.title.toLowerCase()}: three fits, drawn by the GPU from their sources alone`);
    look(0);
}

/** Moves the eye dt seconds on and points the camera. */
export function look(dt) {
    const e = app.eye;
    e.x += Math.sin(e.heading) * e.speed * dt;
    e.z -= Math.cos(e.heading) * e.speed * dt;
    if (!app.world) return;
    app.world.update(e.x, e.z);
    const g = groundAt(e.x, e.z);
    const y = g + e.altitude;
    // Looking some 8 degrees below the horizon (more when low, to see the ground at the feet).
    const d = Math.max(4, e.altitude * 3);
    const tx = e.x + Math.sin(e.heading) * d, tz = e.z - Math.cos(e.heading) * d;
    const ty = y - Math.max(e.altitude * 0.42, 1.4);
    scene.setCamera({ fov: FOV, near: Math.max(0.05, e.altitude * 0.02), far: 250000, up: [0, 1, 0], position: [e.x, y, e.z], target: [tx, ty, tz] });
    $('alt-value').textContent = e.altitude >= 1000 ? `${(e.altitude / 1000).toFixed(1)} km` : `${e.altitude.toFixed(e.altitude < 10 ? 1 : 0)} m`;
}

/** The eye's height over the ground, metres. */
export function setAltitude(m) {
    app.eye.altitude = m;
    $('alt').value = String(Math.log10(m));
    look(0);
}

frameLoop((dt) => look(dt));

$('make').addEventListener('click', () => {
    status('fitting…');
    requestAnimationFrame(() => make($('place').value, $('rock').value, $('soil').value));
});
$('alt').addEventListener('input', () => setAltitude(10 ** Number($('alt').value)));
$('speed').addEventListener('input', () => { app.eye.speed = Number($('speed').value); });
$('turn').addEventListener('input', () => { app.eye.heading = Number($('turn').value) * Math.PI / 180; look(0); });

$('place').value = 'sognefjord';
$('rock').value = 'Rock030';
$('soil').value = 'Ground068';
status('pick a place, a rock and a soil, and press Make');
