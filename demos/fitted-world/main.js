// Fitted World — a world made of three fits, run by the GPU: land fitted to a
// real place's elevation (terrain.bk), its rock and its soil fitted to
// photoscans (material.bk twice). Pick them and press Make: the three fits
// run (each from scouted starts, by gradients on the GPU, a few seconds
// each), then the world is drawn from those three sources alone, from orbit
// down to the stones at your feet.
import { boot } from "/lib/kit/app.js";
import { frameLoop } from "/lib/kit/ui.js";
import { SKY, AIR, SUN_LUX, daylight, sunDirection } from "/lib/kit/sky.js";
import { regions, bodyOf, placeAt, bodyMap, loadRegion, mapAround, fetchGlo30, colourAround, hasColour, nightAround, cloudsAround, cloudTopsAround, goesAround, BODIES } from "/lib/match/dem.js";
import { createClouds } from "/app/clouds.js";
import { loadTerrain, compileTerrain, prepareRegion, calibrate as fitLand, N as LAND_N, LEVEL as LAND_LEVEL } from "/lib/match/terrain_fit.js";
import { SWATCHES, loadSwatch } from "/lib/match/swatches.js";
import { loadMaterial, compileMaterial, prepareSwatch, calibrate as fitMaterial, N as MAT_N } from "/lib/match/material_fit.js";
import { fitStore, sourceHash } from "/lib/match/store.js";
import { climateAt } from "/lib/match/climate.js";
import { createWorld } from "/app/world.js";
import { createFine } from "/app/fine.js";
import {
    hasExternalDem, hasExternalGlobal, hasExternalClimate, hasExternalMaterial,
    fallbackRegions, loadFallbackRegion, prepareFallbackRegion,
    fallbackBodyMap, fallbackMapAround, loadFallbackSwatch, fallbackClimate,
} from "/app/fallback_targets.js";
import { createLivingSite } from "/app/site.js";

boot();
const $ = (id) => document.getElementById(id);
const status = (t) => { $('status').textContent = t; };

const terrain = compileTerrain(await loadTerrain());
const material = compileMaterial(await loadMaterial());
const USE_EXT_DEM = hasExternalDem();
const USE_EXT_GLOBAL = hasExternalGlobal();
const USE_EXT_CLIMATE = hasExternalClimate();
const REGIONS = USE_EXT_DEM ? regions() : fallbackRegions();

// How wide a swatch of each material is, metres: the scans' own sides.
const COVER = 'Moss002';
const SIZE = { Rock: 2, Ground: 1.2, Gravel: 0.4, Moss: 0.8, Snow: 1.5, Lava: 2, Bark: 0.6 };
const sizeOf = (id) => SIZE[id.replace(/\d+$/, '')] || 1;

$('place').innerHTML = REGIONS.map((r) => `<option value="${r.label}">${r.title}</option>`).join('');
$('toward').innerHTML = $('place').innerHTML;
const swatchOptions = SWATCHES.map((s) => `<option value="${s.id}">${s.title}</option>`).join('');
$('rock').innerHTML = swatchOptions;
$('soil').innerHTML = swatchOptions;

const stage = $('stage');
const box = stage.getBoundingClientRect();
stage.width = Math.max(320, Math.round(box.width));
stage.height = Math.max(240, Math.round(box.height));
export const scene = stage.getContext('scene');
const sky = daylight(scene, { presets: { day: { ...SKY.afternoon, sun: { elevation: 24, heading: 230 } } }, pcf: 3 });
sky.apply('day');

const FOV = 60;
// adapt: the exposure's adaptation rates ({speedUp, speedDown}), faster while
// the hours run on so the eye keeps up with a clock thousands of times fast.
export const app = { world: null, fits: null, site: null, siteView: false, day: 337, hour: 14, adapt: undefined, clouds: null, cloudsOn: true, cloudDay: undefined, weather: null, cloudsReady: Promise.resolve(), eye: { x: 0, z: 0, heading: 0.7, altitude: 2000, speed: 0 } };
const out = bro.kernel.createBuffer(4);

function heightOf(knobs, tile, x, z) {
    terrain.window.setKnobs(knobs);
    terrain.window.dispatch(1, 1, x / tile, z / tile, 0, Math.min(10, Math.log2(tile / (512 * 0.25)) + 1), out);
    return out.read(new Float32Array(1))[0] * 1000;
}

// The real map's height (m) and roughness at (x, z), Catmull-Rom as the hook reads it.
const cr = (t) => { const t2 = t * t, t3 = t2 * t; return [-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1, -1.5 * t3 + 2 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2]; };
function mapAt(m, x, z) {
    const fx = (x - m.x) / m.metres - 0.5, fz = (z - m.z) / m.metres - 0.5;
    const i = Math.floor(fx), j = Math.floor(fz), wx = cr(fx - i), wz = cr(fz - j);
    const clamp = (k) => Math.max(0, Math.min(m.n - 1, k));
    let h = 0, r = 0;
    for (let b = 0; b < 4; b++) {
        for (let a = 0; a < 4; a++) {
            const k = clamp(j + b - 1) * m.n + clamp(i + a - 1), w = wx[a] * wz[b];
            h += w * m.h[k];
            r += w * m.rough[k];
        }
    }
    return [h * 1000, Math.max(0, r)];
}

// The 30 m tiles' GPU memory (207 MB) let go when the world leaves the real map.
function dropFine() {
    if (app.fits?.fine) {
        app.fits.fine.buffer.destroy();
        app.fits = { ...app.fits, fine: null };
    }
}

/** The land's height (m) under (x, z), at the octaves the nearest ring draws (the 30 m tiles' only about the eye). */
export function groundAt(x, z) {
    const { land, map, fine } = app.fits;
    if (!map) return heightOf(land.knobs, land.tile, x, z);
    let [h, r] = mapAt(map, x, z), lo = 0;
    if (fine) {
        const [fh, w] = fine.at(x, z);
        h += (fh - h) * w;
        lo = w * Math.log2(land.tile / (128 * 3.5 * fine.texel));
    }
    terrain.detailWindow.setKnobs(land.knobs);
    terrain.detailWindow.dispatch(1, 1, x / land.tile, z / land.tile, 0, lo, Math.min(10, Math.log2(land.tile / (512 * 0.25)) + 1), out);
    return h + r * out.read(new Float32Array(1))[0] * 1000;
}

// Each fit once, ever: a rock, a soil or a place picked again is the fit it
// was, this run or a past one (lib/match/store.js, keyed on the generator's
// source).
const store = fitStore();
const SRC = { land: sourceHash(terrain.src), mat: sourceHash(material.src) };
const fitCache = {};
function fitOne(kind, id) {
    const k = kind === 'land' ? 'land' : 'mat';
    const key = `${k}:${SRC[k]}:${id}`;
    if (fitCache[key]) return fitCache[key];
    const fit = store.or(key, () => fitFresh(kind, id));
    if (kind === 'land') {
        const region = REGIONS.find((r) => r.label === id);
        fit.climate = climateOf(region, fit);
        fit.lat = whereOf(region)?.lat;
    }
    return (fitCache[key] = fit);
}

// The snow line through the year, from the stations about an Earth place
// (lib/match/climate.js), kept like a fit. A picked place's own point; a
// listed one's from its name's 1° tile (N27E086: 27 to 28° N, 86 to 87° E).
function whereOf(region) {
    if (region.lat !== undefined) return region;
    const m = /_([NS])(\d+)([EW])(\d+)$/.exec(region.name || '');
    return m ? { lat: (m[1] === 'N' ? 1 : -1) * Number(m[2]) + 0.5, lon: (m[3] === 'E' ? 1 : -1) * Number(m[4]) + 0.5 } : null;
}

function climateOf(region, fit) {
    if (fit.body.name !== 'earth') return null;
    const at = whereOf(region);
    if (!at) return null;
    const c = store.or(`climate2:${USE_EXT_CLIMATE ? 'ext' : 'fb'}:${region.label}`, () => {
        if (!USE_EXT_CLIMATE) return fallbackClimate(at.lat);
        const got = climateAt(at.lat, at.lon, Math.max(1.5, fit.tile / 2000 / 111));
        return got ? { stations: got.stations, snowline: Array.from(got.snowline, (v) => Math.round(v)), treeline: Math.round(got.treeline), dryness: got.dryness } : { stations: 0 };
    });
    return c.stations ? c : null;
}

// The green: below the tree line, as far as the place is damp. A month's
// mean daily range under 12.5 C is green, over 16 C bare.
const greenOf = (c) => Math.min(1, Math.max(0, (16 - c.dryness) / 3.5));

/** The land's tree line (m) and greenness. */
function trees() {
    const c = app.fits.land.climate;
    return c ? [c.treeline, greenOf(c)] : [-1e6, 0];
}

/** The land's snow line (m) on the day of the year. */
function snowline() {
    const c = app.fits.land.climate;
    return c ? c.snowline[app.day] : 4600;
}

// The sun at `hour` local solar time on day `d` at latitude `lat` (degrees):
// its declination by day, its elevation and bearing (from north, east
// positive) by the hour angle; as sky.js's heading (the light's way, x east
// and z south) that bearing is negated.
function sunOn(d, lat, hour) {
    const r = Math.PI / 180;
    const decl = 23.44 * Math.sin((2 * Math.PI * (284 + d + 1)) / 365) * r;
    return altAz(decl, lat * r, 15 * (hour - 12) * r);
}

// A body at declination `decl` and hour angle `H` (radians) seen from
// latitude `phi`: its elevation and bearing, degrees.
function altAz(decl, phi, H) {
    const r = Math.PI / 180;
    const el = Math.asin(Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) + Math.PI;
    return { elevation: el / r, bearing: az / r };
}

// The Moon then: its age from a new moon (29 January 2025, 12:36 UTC; the
// hour taken as UTC, a few hours' error in its place), its ecliptic longitude
// the sun's and its phase angle more (its orbit's 5° tilt ignored), and its
// hour angle the sun's less how far east of the sun that puts it. `lit` is
// its disc's lit share, 0 new to 1 full; `phase` 0 to 1 through a month.
function moonOn(d, lat, hour) {
    const r = Math.PI / 180, eps = 23.44 * r, month = 29.530589;
    const t = d + hour / 24;
    const age = (((t - 28.525) % month) + month) % month;
    const phase = age / month;
    const ls = (2 * Math.PI * (t - 79.5)) / 365.25, lm = ls + 2 * Math.PI * phase;
    const ra = (l) => Math.atan2(Math.cos(eps) * Math.sin(l), Math.cos(l));
    const decl = Math.asin(Math.sin(eps) * Math.sin(lm));
    const H = 15 * (hour - 12) * r - (ra(lm) - ra(ls));
    return { ...altAz(decl, lat * r, H), phase, lit: (1 - Math.cos(2 * Math.PI * phase)) / 2 };
}

const NIGHT_GAIN = 500, STAR_GAIN = 1500, CLOUD_GLOW = 600, FLASH_GAIN = 10000, MOON_LUX = 220, MOON_COLOUR = [0.55, 0.68, 1.0];
export const FAST_ADAPT = { speedUp: 30, speedDown: 30 };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** The day of the year (0 = 1 January) the snow lies as on. */
export function setDay(d) {
    app.day = ((Math.round(d) % 365) + 365) % 365;
    $('day').value = String(app.day);
    const date = new Date(Date.UTC(2025, 0, 1 + app.day));
    const land = app.fits?.land, c = land?.climate;
    let sunText = '';
    if (land?.lat !== undefined && land.body.name === 'earth') {
        const s = sunOn(app.day, land.lat, app.hour);
        // Under the horizon too: the air lights the twilight, and nothing once it is deep.
        sky.sun.direction = sunDirection(s.elevation, -s.bearing);
        // Night from the sun at the horizon to 8° under it: the towns' lights
        // come on and the stars come out, and the eye adapts, the exposure's
        // floor falling from EV 11 to 8 (so the twilight's blue still shows);
        // the lights' and stars' gains are for EV 11, scaled by the stops it
        // falls so they read the same.
        const k = Math.min(1, Math.max(0, -s.elevation / 8)), night = k * k * (3 - 2 * k);
        const floor = 11 - 3 * night, atFloor = 2 ** (floor - 11);
        scene.setExposure({ mode: 'auto', meter: 'incident', minEv: floor, ...app.adapt });
        app.world?.setNight(NIGHT_GAIN * night * atFloor);
        // The towns' glow on the clouds' bases with the lights, and the
        // lightning (lost by day in the sunlit cloud, and not marched).
        app.clouds?.setGlow(CLOUD_GLOW * night * atFloor);
        app.flashGain = FLASH_GAIN * night * atFloor;
        if (night > 0) scene.setStarfield({ starCount: 1400, starSize: STAR_GAIN * night * atFloor });
        else scene.setStarfield(null);
        // Once the sun is 10° under, its twilight gone, the light is the
        // Moon's: the rig's sun moved to it, so the air lights a moonlit sky
        // from it, draws its disc (the sun's size, near enough) and reddens it
        // low, and its shadows are the sun's. A full moon's 0.25 lux at the
        // gain that lets a moonlit land read at the night's EV 8, by its lit
        // share (the bright limb's more than its area's), the blue a
        // dark-adapted eye sees.
        const m = moonOn(app.day, land.lat, app.hour);
        const moonLight = s.elevation < -10 && m.elevation > 0;
        if (moonLight) {
            sky.sun.direction = sunDirection(m.elevation, -m.bearing);
            // Faded in as the sun goes from 10 to 14° under, the twilight's last as dark as it.
            sky.sun.intensity = MOON_LUX * m.lit ** 1.5 * Math.min(1, (-10 - s.elevation) / 4);
            sky.sun.color = MOON_COLOUR;
        } else {
            sky.sun.intensity = SUN_LUX;
            sky.sun.color = [1, 1, 1];
        }
        // The Moon's disc lit by the real sun: its phase, the crescent tilted as it is.
        if (moonLight !== app.moonLight || moonLight) {
            const toSun = sunDirection(s.elevation, -s.bearing).map((v) => -v);
            scene.setAtmosphere({ enabled: true, ...AIR, ...(moonLight ? { discLitFrom: toSun } : {}) });
            app.moonLight = moonLight;
        }
        const hh = Math.floor(app.hour), mm = Math.round((app.hour - hh) * 60);
        sunText = `, the sun ${s.elevation.toFixed(0)}° up at ${hh}:${String(mm).padStart(2, '0')}` +
            (m.elevation > 0 ? `, the moon ${m.elevation.toFixed(0)}° (${Math.round(m.lit * 100)}% lit)` : '');
    } else {
        sky.sun.intensity = SUN_LUX;
        sky.sun.color = [1, 1, 1];
    }
    $('day-value').textContent = `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}` + (c ? `: snow from ${(c.snowline[app.day] / 1000).toFixed(1)} km (${c.stations} stations)` : '') + sunText;
    colourOfDay();
    loadClouds();
    look(0);
}

/** The hour of the day (local solar time, 0 to 24) the sun stands as at. */
export function setHour(h) {
    app.hour = Math.min(24, Math.max(0, h));
    $('hour').value = String(app.hour);
    setDay(app.day);
}

// The real colour of the day: the two Blue Marble months either side of it
// (each at its middle, day 15 + 30.4 m), each read when first wanted and
// kept for the place; their snow and water from July's.
function monthColour(m) {
    const col = app.fits?.colour;
    // Each month's fourth channel the lights at night (Black Marble), which
    // the world shows as the sun goes down.
    if (col.night === undefined) col.night = nightAround(col.lat, col.lon, col.n, col.metres);
    const lit = (c) => {
        if (col.night) for (let k = 0; k < col.n * col.n; k++) c[4 * k + 3] = col.night[k];
        return c;
    };
    if (!col.months[m]) {
        const july = col.months[6] || (col.months[6] = lit(colourAround(col.lat, col.lon, col.n, col.metres, 7)));
        col.months[m] = m === 6 ? july : lit(colourAround(col.lat, col.lon, col.n, col.metres, m + 1, july));
    }
    return { data: col.months[m], n: col.n };
}

// The clouds of the day (2025's, as MODIS saw them) over the real Earth's
// map, fetched when the day changes; none elsewhere, or with app.cloudsOn off.
// app.cloudsReady settles once the day's are on.
function loadClouds() {
    const c = app.fits?.colour, map = app.fits?.map;
    if (c && map && app.cloudsOn && app.weather) {
        weatherClouds();
        return;
    }
    if (!c || !map || !app.cloudsOn) {
        app.clouds?.setEnabled(false);
        app.world?.setClouds(null);
        app.cloudsReady = Promise.resolve();
        return;
    }
    if (app.cloudDay === app.day) return;
    const day = app.cloudDay = app.day;
    cloudsNode();
    // Three covers, each the same day's: the map's, a wider one about it
    // (its outer map's grid), and NEAR_M texels about the map's middle (the
    // satellite's own resolution: a hurricane's eye, a squall line's cells).
    const outer = app.fits.outer;
    const nside = c.n * NEAR_M;
    app.cloudsReady = Promise.all([
        cloudsAround(c.lat, c.lon, c.n, c.metres, day),
        outer ? cloudsAround(c.lat, c.lon, outer.n, outer.metres, day) : null,
        cloudsAround(c.lat, c.lon, c.n, NEAR_M, day),
        cloudTopsAround(c.lat, c.lon, c.n, c.metres, day).catch(() => null),
    ]).then(([cover, wide, near, tops]) => {
        if (app.cloudDay !== day || app.fits?.colour !== c) return;
        const ngrid = [map.x + (map.n * map.metres - nside) / 2, map.z + (map.n * map.metres - nside) / 2, nside];
        app.clouds.setCover(cover && { data: cover, n: c.n }, [map.x, map.z, map.n * map.metres],
            wide && { data: wide, n: outer.n }, outer && [outer.x, outer.z, outer.side],
            near && { data: near, n: c.n }, ngrid);
        app.clouds.setTops(cover && tops && { data: tops, n: c.n });
        app.clouds.setEnabled(!!cover);
        app.world?.setClouds(cover && { data: cover, n: c.n });
        app.world?.setNearClouds(near && { data: near, n: c.n, x: ngrid[0], z: ngrid[1], side: nside });
        if (outer) app.world?.setOuter(outer, undefined, wide && { data: wide });
    }).catch((e) => console.log(`clouds: ${e.message}`));
}

// The weather of a real day as it moved (setWeather(date): a day GIBS keeps
// GOES's frames for, about the last 90): the clouds at the hour (the sun's
// time there; UTC by the longitude) from the two 10-minute frames either
// side of it, blended; each frame fetched when first wanted and kept.
// setWeather(null) goes back to MODIS's day (2025's).
export function setWeather(date) {
    app.weather = date ? { date, frames: new Map(), ready: new Map() } : null;
    app.cloudDay = undefined;
    app.clouds?.setFrameB(null, null, null);
    app.clouds?.setBlend(0);
    if (date) {
        const t = Date.parse(`${date}T00:00:00Z`);
        setDay(Math.round((t - Date.UTC(new Date(t).getUTCFullYear(), 0, 1)) / 86400000));
    } else setDay(app.day);
}

// The UTC minute of the day at the hour (sun time) here, and its frame's.
function weatherMinute() {
    const lon = app.fits.colour.lon;
    return Math.round((app.hour - lon / 15) * 60);
}

const isoAt = (date, minute) => new Date(Date.parse(`${date}T00:00:00Z`) + minute * 60000).toISOString().slice(0, 19) + 'Z';

/** The frame at a UTC minute (a multiple of 10) of the weather's day: a promise of {map, wide} or null. */
function weatherFrame(minute) {
    const w = app.weather, c = app.fits.colour, outer = app.fits.outer;
    const iso = isoAt(w.date, minute), key = `${c.lat},${c.lon} ${iso}`;
    if (!w.frames.has(key)) {
        w.frames.set(key, Promise.all([
            goesAround(c.lat, c.lon, c.n, c.metres, iso),
            outer ? goesAround(c.lat, c.lon, outer.n, outer.metres, iso) : null,
        ]).then(([map, wide]) => {
            const f = map ? { map, wide } : null;
            w.ready.set(key, f);
            return f;
        }).catch(() => { w.ready.set(key, null); return null; }));
    }
    return w.frames.get(key);
}

// A frame already fetched (undefined while it is not).
function weatherReady(minute) {
    const c = app.fits.colour;
    return app.weather.ready.get(`${c.lat},${c.lon} ${isoAt(app.weather.date, minute)}`);
}

/** Every frame from hour a to hour b (sun time) fetched: a promise. */
export function preloadWeather(a, b) {
    if (!app.weather) return Promise.resolve();
    const lon = app.fits.colour.lon;
    const m0 = Math.floor(((a - lon / 15) * 60) / 10) * 10, m1 = Math.ceil(((b - lon / 15) * 60) / 10) * 10;
    const all = [];
    for (let m = m0; m <= m1; m += 10) all.push(weatherFrame(m));
    return Promise.all(all);
}

// The clouds' node, made when first wanted; the place's lights under them
// (Black Marble's, for their bases' glow at night) whenever the place changes.
function cloudsNode() {
    if (!app.clouds) app.clouds = createClouds(scene);
    const col = app.fits?.colour;
    if (col && app.clouds.lightsFor !== col) {
        app.clouds.lightsFor = col;
        app.clouds.setLights(col.night ? { data: col.night, n: col.n } : null);
    }
    return app.clouds;
}

function weatherClouds() {
    const c = app.fits.colour, map = app.fits.map, outer = app.fits.outer;
    cloudsNode();
    const minute = weatherMinute(), m0 = Math.floor(minute / 10) * 10, t = (minute - m0) / 10;
    const pair = `${c.lat},${c.lon} ${app.weather.date} ${m0}`;
    app.clouds.setBlend(t);
    if (app.cloudDay === pair) return;
    app.cloudDay = pair;
    const n = c.n;
    const apply = (a, b) => {
        let A = a || b, B = b || a;
        // A frame the visible band missed by day takes its neighbour's (its
        // infrared cover is the cirrus's too: a white flash); so does the
        // pair at dusk and dawn, the lit frame held for its 10 minutes.
        if (A && B && A.map.lit !== B.map.lit) {
            if (B.map.lit) A = B; else B = A;
        }
        if (!A) { app.clouds.setEnabled(false); app.world?.setClouds(null); return; }
        const grid = [map.x, map.z, map.n * map.metres];
        app.clouds.setCover({ data: A.map.cover, n }, grid, A.wide && { data: A.wide.cover, n: outer.n }, outer && [outer.x, outer.z, outer.side], null, null);
        app.clouds.setTops({ data: A.map.tops, n });
        app.clouds.setFrameB({ data: B.map.cover, n }, { data: B.map.tops, n }, B.wide && { data: B.wide.cover, n: outer.n });
        app.clouds.setEnabled(true);
        app.world?.setClouds({ data: A.map.cover, n });
        app.world?.setNearClouds(null);
        if (outer) app.world?.setOuter(outer, undefined, A.wide && { data: A.wide.cover });
    };
    const a = weatherReady(m0), b = weatherReady(m0 + 10);
    if (a !== undefined && b !== undefined) {
        apply(a, b);
        app.cloudsReady = Promise.resolve();
        return;
    }
    app.cloudsReady = Promise.all([weatherFrame(m0), weatherFrame(m0 + 10)]).then(([fa, fb]) => {
        if (app.cloudDay === pair) apply(fa, fb);
    });
}

function colourOfDay() {
    if (!app.fits?.colour || !app.world) return;
    const f = (app.day - 15) / (365 / 12), m0 = Math.floor(f), t = f - m0;
    const a = ((m0 % 12) + 12) % 12, b = (a + 1) % 12;
    app.world.setColour(monthColour(a), monthColour(b), t);
    // The outer map's colour: the nearer month's, its lights the night's.
    const outer = app.fits.outer, m = t < 0.5 ? a : b;
    if (outer && outer.month !== m) {
        const col = app.fits.colour;
        if (!outer.colours[m]) {
            const lab = colourAround(col.lat, col.lon, outer.n, outer.metres, m + 1);
            if (outer.night === undefined) outer.night = nightAround(col.lat, col.lon, outer.n, outer.metres);
            if (outer.night) for (let k = 0; k < outer.n * outer.n; k++) lab[4 * k + 3] = outer.night[k];
            outer.colours[m] = lab;
        }
        outer.month = m;
        app.world.setOuter(outer, { data: outer.colours[m] }, undefined);
    }
}

function fitFresh(kind, id) {
    const t0 = Date.now();
    if (kind === 'land') {
        const region = REGIONS.find((r) => r.label === id);
        const useExt = region.lat !== undefined ? USE_EXT_GLOBAL && USE_EXT_DEM : USE_EXT_DEM;
        const target = useExt ? prepareRegion(terrain, region) : prepareFallbackRegion(terrain, region);
        const r = fitLand(terrain, target);
        // Water where the place has sea: 2% of it at or under 0. A flat plain
        // the fit lays at its sea level is drawn as land.
        const h = useExt ? loadRegion(region, LAND_LEVEL, LAND_N).heights : target.heights;
        let wet = 0;
        for (const v of h) if (v <= 0.001) wet++;
        return { knobs: r.values, tile: LAND_N * target.cell * 1000, from: r.from, ms: Date.now() - t0, title: region.title, body: bodyOf(region), sea: wet > 0.02 * h.length };
    }
    const sw = SWATCHES.find((s) => s.id === id);
    const swData = hasExternalMaterial(sw) ? loadSwatch(sw, MAT_N) : loadFallbackSwatch(sw, MAT_N);
    const target = prepareSwatch(material, swData);
    const r = fitMaterial(material, target);
    const M = r.best.stats.M;
    return { knobs: r.values, mean: [M[2], M[4], M[6]], size: sizeOf(id), from: r.from, ms: Date.now() - t0, title: sw.title };
}

// Mars's air: thin (a 1% of Earth's Rayleigh), a scale height of 11 km, and
// dust that scatters the red and drinks the blue, forward-scattering the blue
// most: a butterscotch day, a blue ring about a low sun. The dust a clear
// season's (a vertical optical depth near 0.1): its canyons 100 km off still
// stand out.
const MARS_AIR = {
    rayleigh: [5.8e-8, 1.36e-7, 3.3e-7], rayleighScaleHeight: 11000,
    mieScattering: [8e-6, 6.3e-6, 4.7e-6], mieAbsorption: [7e-7, 4e-6, 1.1e-5], mieG: [0.62, 0.7, 0.85],
    mieScaleHeight: 11000, ozone: [0, 0, 0], planetRadius: 3389500, groundAlbedo: [0.25, 0.14, 0.08],
};

// The ground's hue on each world (linear, luminance 1, then how far it is
// drawn there): Earth's scans as they are, Mars's iron oxide, the Moon's grey.
const TINT = { earth: [1, 1, 1, 0], mars: [1.9, 0.82, 0.45, 0.7], moon: [1, 1, 1, 0.85] };

/** The sky over a world: Earth's air, Mars's dust, or the Moon's black. */
function setSky(kind) {
    sky.apply('day');
    app.moonLight = false;
    scene.setStarfield(null);
    // Metered on the light falling on the ground, not the frame: a frame half
    // black sky reads the ground far too bright. Held at EV 11 and up (an
    // overcast day's), so after sunset the twilight reads as dusk, dimmer
    // by the stops it is, instead of lifted to day.
    scene.setExposure({ mode: 'auto', meter: 'incident', minEv: 11, ...app.adapt });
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
    // The green under the tree line: the moss scan, fitted like the others.
    const g = fitOne('cover', COVER);
    app.fits = { land, rock: r, soil: s, cover: g };
    $('blend').value = '0';
    setSky(land.body.sky);
    const mat = (f) => ({ src: material.src, knobs: f.knobs, mean: f.mean, size: f.size });
    app.world = createWorld(scene, {
        pixelAngle: (FOV * Math.PI / 180) / stage.height, snow: land.body.name === 'earth', water: land.sea, tint: TINT[land.body.name], radius: land.body.radius,
        land: { src: terrain.src, knobs: land.knobs, tile: land.tile },
        rock: mat(r), soil: mat(s), cover: mat(g),
    });
    const took = (f) => `${(f.ms / 1000).toFixed(1)} s (from ${f.from}${f.stored ? ', kept' : ''})`;
    $('fits').textContent = `${land.title}: land fitted in ${took(land)}; ${r.title} as rock in ${took(r)}; ${s.title} as soil in ${took(s)}; ${g.title} as the green in ${took(g)}`
        + (land.climate ? `; tree line ${(land.climate.treeline / 1000).toFixed(1)} km, ${Math.round(greenOf(land.climate) * 100)}% green (${land.climate.stations} weather stations)` : '');
    status(`${land.title} with ${r.title.toLowerCase()} and ${s.title.toLowerCase()}: three fits, drawn by the GPU from their sources alone`);
    if (app.site?.ready) app.site.setOrigin(app.eye.x, app.eye.z);
    setDay(app.day);
}

// Every fit is a point in the one knob space, so two places can be blended:
// their heights geometrically (a 1 km and a 4 km range meet at 2 km), the
// rest (the level, the sea, the pull onto terraces, the warp, the grain's
// way) linearly, the tile's width geometrically. Past 0 or 1 a place is
// pushed further from the other than it is.
const LINEAR = new Set(['BASE', 'SEA', 'TERR', 'WARP', 'ANG']);

/** Land `t` of the way from fit a to fit b. */
export function blendLand(a, b, t) {
    const knobs = {};
    for (const k of Object.keys(a.knobs)) {
        const x = a.knobs[k], y = b.knobs[k];
        knobs[k] = LINEAR.has(k) || x <= 0 || y <= 0 ? x + (y - x) * t : x * Math.pow(y / x, t);
    }
    knobs.TERR = Math.min(1, Math.max(0, knobs.TERR));
    knobs.WARP = Math.max(0, knobs.WARP);
    return { ...a, knobs, tile: a.tile * Math.pow(b.tile / a.tile, t), body: t < 0.5 ? a.body : b.body };
}

/** The world's land `t` of the way from the place it was made of toward `place` (fitted once, then remembered). */
export function toward(place, t) {
    if (!app.world) return;
    const base = app.fits.base || app.fits.land;
    const other = fitOne('land', place);
    const land = blendLand(base, other, t);
    // A blend is of fits alone: it leaves the real map.
    dropFine();
    app.fits = { ...app.fits, base, land, other, t, map: null, fine: null, colour: null };
    const ta = TINT[base.body.name], tb = TINT[other.body.name], u = Math.min(1, Math.max(0, t));
    const tint = ta.map((v, i) => v + (tb[i] - v) * u);
    setSky(land.body.sky);
    app.world.setLand({ src: terrain.src, knobs: land.knobs, tile: land.tile }, { snow: land.body.name === 'earth', water: t < 0.5 ? base.sea : other.sea, tint, radius: base.body.radius * Math.pow(other.body.radius / base.body.radius, u) });
    $('blend-value').textContent = `${Math.round((1 - t) * 100)}% ${base.title}, ${Math.round(t * 100)}% ${other.title}`;
    setDay(app.day);
}

/** Moves the eye dt seconds on and points the camera. */
export function look(dt) {
    const e = app.eye;
    e.x += Math.sin(e.heading) * e.speed * dt;
    e.z -= Math.cos(e.heading) * e.speed * dt;
    if (!app.world) return;
    app.world.update(e.x, e.z);
    app.clouds?.setEye(e.x, e.z, app.fits.land.body.radius);
    // Lightning's clock: the page's (app.flashClock, when a film sets its own).
    app.clouds?.setFlash(app.flashClock ?? performance.now() / 1000, app.flashGain ?? 0);
    app.world.setSnowline(snowline());
    app.world.setTrees(...trees());
    const g = groundAt(e.x, e.z);
    const y = g + e.altitude;
    let camPos, camTarget;
    if (app.site?.ready && app.siteView && e.altitude <= 250) {
        const [ox, baseY, oz] = app.site.origin;
        camPos = [ox + 5.6, baseY + 2.5, oz + 5.2];
        camTarget = [ox + 0.4, baseY + 0.65, oz - 0.6];
    } else {
        // Looking some 8 degrees below the horizon (more when low, to see the
        // ground at the feet), or e.down (the drop a metre ahead, 0.14 that 8°).
        const d = Math.max(4, e.altitude * 3);
        const tx = e.x + Math.sin(e.heading) * d, tz = e.z - Math.cos(e.heading) * d;
        const ty = y - Math.max(e.altitude * 3 * (e.down ?? 0.14), 1.4);
        camPos = [e.x, y, e.z];
        camTarget = [tx, ty, tz];
    }
    scene.setCamera({ fov: FOV, near: Math.max(0.05, e.altitude * 0.02), far: Math.max(1200000, e.altitude * 3), up: [0, 1, 0], position: camPos, target: camTarget });
    if (app.site?.ready) {
        const wantSite = e.altitude <= 250;
        if (app.site.visible !== wantSite) app.site.setVisible(wantSite);
        if (wantSite && dt > 0) app.site.step(dt, { position: camPos, target: camTarget });
    }
    $('alt-value').textContent = e.altitude >= 1000 ? `${(e.altitude / 1000).toFixed(1)} km` : `${e.altitude.toFixed(e.altitude < 10 ? 1 : 0)} m`;
}

/** The eye's height over the ground, metres. */
export function setAltitude(m) {
    app.eye.altitude = m;
    if (m > 250) app.siteView = false;
    $('alt').value = String(Math.log10(m));
    look(0);
}

/** Descends to the living 3D ground site (initializing it on first entry). */
export async function enterGroundSite() {
    if (!app.world) make($('place').value, $('rock').value, $('soil').value);
    if (!app.site) app.site = createLivingSite(scene, { groundAt, status });
    await app.site.init(app.eye.x, app.eye.z);
    app.siteView = true;
    app.site.setVisible(true);
    setAltitude(2.4);
    return app.site;
}

/** Advance the living ground site by dt seconds (syncing camera listener). */
export function stepSite(dt = 1 / 30) {
    if (!app.site?.ready || !app.site.visible) return;
    const [ox, baseY, oz] = app.site.origin;
    const cam = {
        position: [ox + 5.6, baseY + 2.5, oz + 5.2],
        target: [ox + 0.4, baseY + 0.65, oz - 0.6],
    };
    app.site.step(dt, cam);
}

// The day played on (the ▶ by the hour): an hour every 2 s, into the next day past midnight.
let playing = false;
frameLoop((dt) => {
    if (playing && app.world) {
        const h = app.hour + dt / 2;
        // A day's weather fetched some hours ahead, and on into the next day's.
        if (app.weather && Math.floor(h) !== Math.floor(app.hour)) preloadWeather(h, Math.min(24, h + 3));
        if (h >= 24) {
            app.hour = h - 24;
            if (app.weather) {
                const next = new Date(Date.parse(`${app.weather.date}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
                $('weather').value = next;
                setWeather(next);
            } else setDay(app.day + 1);
        } else setHour(h);
    }
    look(dt);
});
$('play-day').addEventListener('click', () => {
    playing = !playing;
    app.adapt = playing ? FAST_ADAPT : undefined;
    setHour(app.hour);
    $('play-day').textContent = playing ? '❚❚' : '▶';
});

$('make').addEventListener('click', () => {
    status('fitting…');
    requestAnimationFrame(() => make($('place').value, $('rock').value, $('soil').value));
});
$('ground-site').addEventListener('click', () => {
    status('descending to living ground site…');
    enterGroundSite();
});
$('alt').addEventListener('input', () => setAltitude(10 ** Number($('alt').value)));
$('speed').addEventListener('input', () => { app.eye.speed = Number($('speed').value); });
$('turn').addEventListener('input', () => { app.eye.heading = Number($('turn').value) * Math.PI / 180; look(0); });
$('day').addEventListener('input', () => {
    // The day by its slider is 2025's, MODIS's: off the weather's date.
    const d = Number($('day').value);
    if (app.weather) { $('weather').value = ''; setWeather(null); }
    setDay(d);
});
// A day's weather: its frames for the next hours fetched at once (the rest as the hours come).
const weatherFrom = (date) => {
    if (!app.fits?.colour) return;
    setWeather(date || null);
    if (date) preloadWeather(app.hour, Math.min(24, app.hour + 4));
};
$('weather').addEventListener('change', () => weatherFrom($('weather').value));
$('weather-today').addEventListener('click', () => {
    const d = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    $('weather').value = d;
    weatherFrom(d);
});
$('hour').addEventListener('input', () => setHour(Number($('hour').value)));
$('blend').addEventListener('change', () => toward($('toward').value, Number($('blend').value)));
$('toward').addEventListener('change', () => toward($('toward').value, Number($('blend').value)));

// Anywhere on a world: its map, shaded from its own heights (the Earth's sea
// blue), and a click there fits the land about that point and makes the world.
const maps = {};
export function drawMap(body) {
    const W = 360, H = 180;
    const h = maps[body] || (maps[body] = USE_EXT_GLOBAL ? bodyMap(body, W, H) : fallbackBodyMap(body, W, H));
    let lo = Infinity, hi = -Infinity;
    for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const ctx = $('map').getContext('2d');
    const img = ctx.createImageData(W, H);
    const base = { earth: [150, 140, 105], moon: [150, 150, 150], mars: [190, 110, 65] }[body];
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = y * W + x;
            const e = h[y * W + ((x + 1) % W)] - h[y * W + ((x + W - 1) % W)];
            const n = h[Math.min(H - 1, y + 1) * W + x] - h[Math.max(0, y - 1) * W + x];
            const shade = Math.max(0.25, Math.min(1.6, 1 - 0.9 * (e - n) / Math.max(0.5, (hi - lo) * 0.08)));
            const t = 0.55 + 0.45 * (h[i] - lo) / (hi - lo);
            const sea = body === 'earth' && h[i] <= 0;
            const c = sea ? [30, 60, 110] : base.map((v) => v * t * shade);
            img.data.set([c[0], c[1], c[2], 255], i * 4);
        }
    }
    ctx.putImageData(img, 0, 0);
}

function addRegion(r) {
    if (REGIONS.some((q) => q.label === r.label)) return;
    REGIONS.push(r);
    const opt = `<option value="${r.label}">${r.title}</option>`;
    $('place').insertAdjacentHTML('beforeend', opt);
    $('toward').insertAdjacentHTML('beforeend', opt);
}

/** Fits the land about (lat, lon) on `body` and makes the world there with the chosen rock and soil. */
export function makeAt(body, lat, lon) {
    const r = placeAt(body, lat, lon);
    addRegion(r);
    $('place').value = r.label;
    make(r.label, $('rock').value, $('soil').value);
    return r;
}

// The real map: the world's land is the body's own heights (ETOPO1, LOLA or
// MOLA, a texel a raster pixel: 1.85 km on the Earth) about the place, 1024
// texels across, and the place's fit gives all that is finer, as rough as
// the real land is there: each texel's roughness is the spread of the 5 x 5
// about it against the place's median spread.
const MAP_N = 1024, OUTER = 4, NEAR_M = 250;
function roughness(h, n) {
    const r = new Float32Array(n * n);
    const S = new Float64Array((n + 1) * (n + 1)), Q = new Float64Array((n + 1) * (n + 1));
    for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
            const v = h[j * n + i], k = (j + 1) * (n + 1) + i + 1;
            S[k] = v + S[k - 1] + S[k - n - 1] - S[k - n - 2];
            Q[k] = v * v + Q[k - 1] + Q[k - n - 1] - Q[k - n - 2];
        }
    }
    for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
            const i0 = Math.max(0, i - 2), i1 = Math.min(n, i + 3), j0 = Math.max(0, j - 2), j1 = Math.min(n, j + 3);
            const box = (T) => T[j1 * (n + 1) + i1] - T[j0 * (n + 1) + i1] - T[j1 * (n + 1) + i0] + T[j0 * (n + 1) + i0];
            const c = (i1 - i0) * (j1 - j0), m = box(S) / c;
            r[j * n + i] = Math.sqrt(Math.max(0, box(Q) / c - m * m));
        }
    }
    const mid = Float32Array.from(r).sort()[r.length >> 1] || 1e-3;
    for (let k = 0; k < r.length; k++) r[k] = Math.min(2.5, Math.max(0.15, r[k] / Math.max(mid, 1e-3)));
    return r;
}

/** Makes the world at (lat, lon) on `body` on the real map, the place's fit giving the detail. */
export function realFrom(body, lat, lon) {
    dropFine();
    const r = makeAt(body, lat, lon);
    const land = app.fits.land;
    const metres = BODIES[body].cell * 1000;
    const t0 = Date.now();
    const h = USE_EXT_GLOBAL ? mapAround(body, lat, lon, MAP_N, metres) : fallbackMapAround(body, lat, lon, MAP_N, metres);
    const rough = roughness(h, MAP_N);
    const data = new Float32Array(MAP_N * MAP_N * 2);
    for (let k = 0; k < h.length; k++) { data[2 * k] = h[k]; data[2 * k + 1] = rough[k]; }
    const side = MAP_N * metres;
    // On the Earth, the 30 m GLO-30 tiles about the eye nested in the map
    // (fine.js), fetched as the eye nears them: the fit's octaves start finer
    // there, past 3.5 texels.
    const fine = (body === 'earth' && USE_EXT_DEM) ? createFine(lat, lon, land.body.radius) : null;
    // The Earth's real colour (Blue Marble) over the same grid, by month.
    const colour = body === 'earth' && hasColour(7) ? { lat, lon, n: MAP_N, metres, months: [] } : null;
    app.fits = { ...app.fits, map: { h, rough, n: MAP_N, metres, x: -side / 2, z: -side / 2 }, fine, colour };
    app.world.setMap({ data, n: MAP_N, x: -side / 2, z: -side / 2, side }, { src: terrain.src, knobs: land.knobs, tile: land.tile },
        { snow: body === 'earth', water: body === 'earth', tint: TINT[body], radius: land.body.radius }, fine, colour && monthColour(6));
    // The outer map: the same land OUTER times coarser and wider about it,
    // to the horizon from orbit (its colour by colourOfDay, clouds by loadClouds).
    const om = metres * OUTER, oside = MAP_N * om;
    const oh = USE_EXT_GLOBAL ? mapAround(body, lat, lon, MAP_N, om) : fallbackMapAround(body, lat, lon, MAP_N, om), orough = roughness(oh, MAP_N);
    const odata = new Float32Array(MAP_N * MAP_N * 2);
    for (let k = 0; k < oh.length; k++) { odata[2 * k] = oh[k]; odata[2 * k + 1] = orough[k]; }
    app.fits.outer = { data: odata, n: MAP_N, metres: om, x: -oside / 2, z: -oside / 2, side: oside, colours: [], month: -1 };
    app.world.setOuter(app.fits.outer, null, null);
    colourOfDay();
    app.cloudDay = undefined;
    loadClouds();
    const within = fine ? '; GLO-30 at 30 m about the eye' : '';
    status(`${r.title} on the real map (${(side / 1000).toFixed(0)} km of it${within}, read in ${Date.now() - t0} ms), the fit giving everything finer`);
    look(0);
    return r;
}

$('world').addEventListener('change', () => drawMap($('world').value));
$('map').addEventListener('click', (ev) => {
    const box = $('map').getBoundingClientRect();
    const lon = -180 + 360 * (ev.clientX - box.left) / box.width;
    const lat = 90 - 180 * (ev.clientY - box.top) / box.height;
    const body = $('world').value;
    status(body === 'earth' ? `fetching the 30 m land at ${lat.toFixed(1)}°, ${lon.toFixed(1)}° (once, some 40 MB)…` : `fitting ${lat.toFixed(1)}°, ${lon.toFixed(1)}°…`);
    // The Earth's 30 m tile there first (kept once fetched); without it, or
    // offline, the real map alone.
    const ready = body === 'earth' ? fetchGlo30(lat, lon).catch(() => false) : Promise.resolve(false);
    ready.then(() => {
        status(`fitting ${lat.toFixed(1)}°, ${lon.toFixed(1)}°…`);
        requestAnimationFrame(() => realFrom(body, lat, lon));
    });
});
drawMap('earth');

$('place').value = 'grand_canyon';
$('toward').value = 'moon_farside_highlands';
$('rock').value = 'Rock051';
$('soil').value = 'Ground054';
status('pick a place, a rock and a soil, and press Make');
