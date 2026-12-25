// DEM Match — a real body's relief beside the generator's, and the
// generator's knobs fitted until its heights and slopes are distributed like
// the body's. The fit steps a few times a frame, so the page stays live and
// the generated map changes as it goes.
import { boot } from "/lib/kit/app.js";
import { frameLoop } from "/lib/kit/ui.js";
import { historyPlot } from "/lib/kit/gauges.js";
import { BODIES, hasData, dataDir } from "/app/dem.js";
import { loadPlanet, compilePlanet, prepareBody, calibration, lossAt, KNOBS, NX, NY } from "/app/calibrate.js";
import { drawMap, drawHistograms } from "/app/view.js";

boot();
const $ = (id) => document.getElementById(id);
const status = (t) => { $('status').textContent = t; };

const planet = compilePlanet(await loadPlanet());
export const app = { body: null, gen: null, run: null, fitted: null, written: null };
const plot = historyPlot($('plot'), { size: 260, min: 0, max: 1, fmt: (v) => v.toFixed(2) });
$('grid-note').textContent = `fitted on a ${NX} × ${NY} grid of the sphere`;

const fmt = (v) => (Math.abs(v) >= 10 ? v.toFixed(1) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(3));
function showKnobs() {
    const rows = ['<tr><th></th><th>as written</th><th>fitted</th></tr>'];
    const f = app.fitted ? app.fitted.values : null;
    for (const k of KNOBS) rows.push(`<tr><td>${k}</td><td>${fmt(planet.hand[k])}</td><td>${f ? '<span class="up">' + fmt(f[k]) + '</span>' : '—'}</td></tr>`);
    const w = app.written.loss;
    rows.push(`<tr><td>loss</td><td>${w.toFixed(4)}</td><td>${app.fitted ? '<span class="up">' + app.fitted.loss.toFixed(4) + '</span>' : '—'}</td></tr>`);
    $('knobs').innerHTML = rows.join('');
}

function draw() {
    const t = app.body, b = BODIES[t.id];
    const sea = t.id === 'earth';
    const opts = { sea, radius: b.radius };
    drawMap($('real'), t.field, t.bins, { ...opts, caption: `${b.label}: ${b.note}` });
    drawMap($('gen'), app.gen.field, t.bins, { ...opts, caption: app.genCaption });
    drawHistograms($('hist'), t.hist, app.gen.hist, t.bins, app.fitted ? '#7ddc8a' : '#ffb35c');
}

/** Loads a body and shows the generator as written beside it. */
export function load(id) {
    app.run = null;
    app.fitted = null;
    app.body = prepareBody(planet, id);
    app.written = lossAt(planet, app.body, planet.hand);
    app.gen = app.written;
    app.genCaption = 'planet.bk as written';
    plot.reset();
    plot.draw();
    showKnobs();
    draw();
    $('fit-note').textContent = `press Calibrate: Adam over the ${KNOBS.length} knobs, each step a gradient through every cell of the sphere on the GPU`;
    status(`${BODIES[id].label} loaded; the generator as written is at loss ${app.written.loss.toFixed(4)}`);
}

export function startCalibration(steps = 250) {
    app.run = calibration(planet, app.body, { steps });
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
            app.genCaption = 'planet.bk fitted';
            const ms = Date.now() - c.t0;
            $('fit-note').textContent = `${c.steps} steps in ${(ms / 1000).toFixed(1)} s; loss ${app.written.loss.toFixed(4)} as written → ${c.best.loss.toFixed(4)} fitted`;
            showKnobs();
            draw();
            status(`${BODIES[app.body.id].label}: fitted, loss ${(c.best.loss / app.written.loss * 100).toFixed(1)}% of the generator's as written`);
            return false;
        }
        plot.push(Math.min(1, c.history[c.history.length - 1] / app.written.loss));
    }
    app.gen = c.best;
    app.genCaption = `planet.bk, step ${c.i} of ${c.steps}`;
    plot.draw();
    $('fit-note').textContent = `step ${c.i}: loss ${c.history[c.history.length - 1].toFixed(4)}`;
    draw();
    return true;
}

frameLoop(() => { if (app.run) stepCalibration(5); });

function begin() {
    $('calibrate').textContent = 'Calibrate';
    if (hasData()) load($('body').value);
    else status(`no heights to fit: bro-data is not checked out beside broworkshop (looked in ${dataDir()})`);
}

$('body').addEventListener('change', () => { if (app.body) load($('body').value); else begin(); });
$('calibrate').addEventListener('click', () => { if (app.body) startCalibration(); else begin(); });
$('reset').addEventListener('click', () => { if (app.body) load(app.body.id); });
// The heights lie outside the app: until it may read them, they are read when asked for.
if (bro.app.permissions.undecided.includes('files')) {
    $('calibrate').textContent = 'Load heights';
    status('');
} else begin();
