// Landform Match — a real place's terrain beside terrain.bk's, and the
// generator's knobs fitted until its land is made like the place's. The fit
// steps a few times a frame; the maps follow it, and when it is done both
// tiles are built in 3D at twice the resolution the fit saw.
import { boot } from "/lib/kit/app.js";
import { frameLoop } from "/lib/kit/ui.js";
import { historyPlot } from "/lib/kit/gauges.js";
import { regions, loadRegion, hasData, dataDir } from "/lib/match/dem.js";
import { loadTerrain, compileTerrain, prepareRegion, calibration, lossAt, generate, KNOBS, N, FS, LEVEL, STARTS, SCOUT_STEPS } from "/lib/match/terrain_fit.js";
import { drawMap, drawStats, createTerrainView } from "/app/view.js";
import { createExplorer } from "/app/explore.js";

boot();
const $ = (id) => document.getElementById(id);
const status = (t) => { $('status').textContent = t; };

const terrain = compileTerrain(await loadTerrain());
let REGIONS = [];
export const app = { target: null, gen: null, run: null, fitted: null, written: null };
const plot = historyPlot($('plot'), { size: 300, min: 0, max: 1, fmt: (v) => v.toFixed(2) });
$('grid-note').textContent = `fitted on ${N} × ${N} cells of a 1° tile (Copernicus GLO-30)`;

const stage = $('stage');
const box = stage.getBoundingClientRect();
stage.width = Math.max(320, Math.round(box.width));
stage.height = Math.max(200, Math.round(box.height));
const view3d = createTerrainView(stage);

const fmt = (v) => (Math.abs(v) >= 10 ? v.toFixed(1) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(3));
function showKnobs() {
    const rows = ['<tr><th></th><th>as written</th><th>fitted</th></tr>'];
    const f = app.fitted ? app.fitted.values : null;
    for (const k of KNOBS) rows.push(`<tr><td>${k}</td><td>${fmt(terrain.hand[k])}</td><td>${f ? '<span class="up">' + fmt(f[k]) + '</span>' : '—'}</td></tr>`);
    rows.push(`<tr><td>loss</td><td>${app.written.loss.toFixed(4)}</td><td>${app.fitted ? '<span class="up">' + app.fitted.loss.toFixed(4) + '</span>' : '—'}</td></tr>`);
    $('knobs').innerHTML = rows.join('');
}

const heightsOf = (field) => {
    const h = new Float32Array(N * N);
    for (let i = 0; i < N * N; i++) h[i] = field[i * FS];
    return h;
};

function draw() {
    const t = app.target;
    drawMap($('real'), t.heights, N, t.cell, `${t.region.title}: ${t.region.name.split('_').pop()}`);
    drawMap($('gen'), heightsOf(app.gen.field), N, t.cell, app.genCaption);
    drawStats($('stats'), t, app.gen, t.bins, app.fitted ? '#7ddc8a' : '#ffb35c');
}

/** Both tiles in 3D at level 2 (896 cells a side): the place, and the generator at its current knobs. */
function build3d(knobs) {
    const region = app.target.region;
    const real = loadRegion(region, LEVEL - 1, 2 * N);
    const gen = { n: real.n, cell: real.cell, heights: generate(terrain, knobs, real.n) };
    view3d.set(real, gen);
    $('cap-real').textContent = `${region.title}, real`;
    $('cap-gen').textContent = `terrain.bk ${app.fitted ? 'fitted' : 'as written'}`;
}

// ---- Explore: endless land at the current knobs, flown over ---------------------

const explorer = createExplorer(view3d.scene, terrain);
const fly = { x: 0, z: 0, y: 3000, heading: 0.6, on: false };

/** Into (or out of) the flyover: land made like the place, without end, at the knobs shown. */
export function explore(on) {
    fly.on = on;
    $('explore').classList.toggle('primary', on);
    if (on) {
        view3d.clear();
        explorer.setKnobs(app.fitted ? app.fitted.values : terrain.hand, N * app.target.cell);
        fly.y = explorer.heightAt(fly.x, fly.z) + 1500;
        $('cap-real').textContent = `land made like ${app.target.region.title}, without end`;
        $('cap-gen').textContent = `terrain.bk ${app.fitted ? 'fitted' : 'as written'}, true relief`;
        flyStep(0);
    } else {
        explorer.clear();
        build3d(app.fitted ? app.fitted.values : terrain.hand);
    }
}

/** Moves the camera dt seconds along its way and keeps the chunks about it. Returns chunks still to build. */
export function flyStep(dt, budget = 4) {
    const speed = 320;   // m/s
    fly.heading += 0.02 * dt;
    fly.x += Math.sin(fly.heading) * speed * dt;
    fly.z -= Math.cos(fly.heading) * speed * dt;
    // Hold a height over the highest land a little ahead.
    let ground = 0;
    for (const d of [0, 1500, 3000, 5000]) {
        ground = Math.max(ground, explorer.heightAt(fly.x + Math.sin(fly.heading) * d, fly.z - Math.cos(fly.heading) * d));
    }
    const want = ground + 900;
    fly.y += (want - fly.y) * Math.min(1, dt * 0.5);
    const look = 4000;
    view3d.scene.setCamera({
        fov: 55, near: 2, far: 60000, up: [0, 1, 0],
        position: [fly.x, fly.y, fly.z],
        target: [fly.x + Math.sin(fly.heading) * look, fly.y - 900, fly.z - Math.cos(fly.heading) * look],
    });
    return explorer.update(fly.x, fly.z, budget);
}

export function load(label) {
    const region = REGIONS.find((r) => r.label === label);
    if (fly.on) explore(false);
    app.run = null;
    app.fitted = null;
    app.target = prepareRegion(terrain, region);
    app.written = lossAt(terrain, app.target, terrain.hand);
    app.gen = app.written;
    app.genCaption = 'terrain.bk as written';
    plot.reset();
    plot.draw();
    showKnobs();
    draw();
    build3d(terrain.hand);
    $('fit-note').textContent = `press Calibrate: Adam over the ${KNOBS.length} knobs, each step a gradient through every cell on the GPU`;
    status(`${region.title} loaded; the generator as written is at loss ${app.written.loss.toFixed(4)}`);
}

export function startCalibration(steps = 300) {
    if (fly.on) explore(false);
    app.run = calibration(terrain, app.target, { steps });
    plot.reset();
    status('calibrating…');
}

/** Steps the running fit; true while it runs. */
export function stepCalibration(n) {
    const c = app.run;
    if (!c) return false;
    for (let k = 0; k < n; k++) {
        if (!c.step()) {
            app.run = null;
            app.fitted = c.best;
            app.gen = c.best;
            app.genCaption = 'terrain.bk fitted';
            const ms = Date.now() - c.t0;
            const scouts = Object.entries(c.scouts).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(', ');
            $('fit-note').textContent = `${c.steps} steps in ${(ms / 1000).toFixed(1)} s; loss ${app.written.loss.toFixed(4)} as written → ${c.best.loss.toFixed(4)} fitted, `
                + `going on from ${c.from} (each start's best after ${SCOUT_STEPS} steps: ${scouts})`;
            showKnobs();
            draw();
            build3d(c.best.values);
            status(`${app.target.region.title}: fitted, loss ${(c.best.loss / app.written.loss * 100).toFixed(1)}% of the generator's as written`);
            return false;
        }
        plot.push(Math.min(1, c.history[c.history.length - 1] / app.written.loss));
    }
    app.gen = c.best;
    app.genCaption = `terrain.bk, step ${c.i} of ${c.steps}`;
    plot.draw();
    const phase = c.from ? `going on from ${c.from}` : `scouting ${Object.keys(c.scouts).length + 1} of ${Object.keys(STARTS).length} starts`;
    $('fit-note').textContent = `step ${c.i}, ${phase}: loss ${c.history[c.history.length - 1].toFixed(4)}`;
    draw();
    return true;
}

frameLoop((dt) => {
    if (app.run) stepCalibration(5);
    else if (fly.on) flyStep(dt);
});

function begin() {
    $('calibrate').textContent = 'Calibrate';
    REGIONS = hasData() ? regions() : [];
    $('region').innerHTML = REGIONS.map((r) => `<option value="${r.label}">${r.title}${r.split === 'val' ? ' ·' : ''}</option>`).join('');
    if (REGIONS.length) {
        $('region').value = 'grand_canyon';
        load('grand_canyon');
    } else {
        status(`no heights to fit: bro-data is not checked out beside broworkshop (looked in ${dataDir()})`);
    }
}

$('region').addEventListener('change', () => { if (REGIONS.length) load($('region').value); });
$('explore').addEventListener('click', () => { if (app.target) explore(!fly.on); });
$('calibrate').addEventListener('click', () => { if (app.target) startCalibration(); else begin(); });
$('reset').addEventListener('click', () => { if (app.target) load(app.target.region.label); });
// The heights lie outside the app: until it may read them, they are read when asked for.
if (bro.app.permissions.undecided.includes('files')) {
    $('calibrate').textContent = 'Load heights';
    status('');
} else begin();
