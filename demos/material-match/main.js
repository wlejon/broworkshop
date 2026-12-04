// Material Match — a photoscanned material beside material.bk's, and the
// generator's knobs fitted until its height and colour are made like the
// scan's. The fit steps a few times a frame; when it is done both are built
// as displaced slabs in 3D, the generated one at twice the fit's resolution.
import { boot } from "/lib/kit/app.js";
import { frameLoop } from "/lib/kit/ui.js";
import { historyPlot } from "/lib/kit/gauges.js";
import { SWATCHES, loadSwatch } from "/app/swatches.js";
import { loadMaterial, compileMaterial, prepareSwatch, calibration, lossAt, renderPlanes, HEIGHT_KNOBS, COLOUR_KNOBS, KNOBS, N, STARTS, SCOUT_STEPS } from "/app/calibrate.js";
import { drawSwatch, drawStats, createSlabView } from "/app/view.js";

boot();
const $ = (id) => document.getElementById(id);
const status = (t) => { $('status').textContent = t; };

const mat = compileMaterial(await loadMaterial());
export const app = { target: null, gen: null, run: null, fitted: null, written: null };
const plot = historyPlot($('plot'), { size: 400, min: 0, max: 1, fmt: (v) => v.toFixed(2) });
$('grid-note').textContent = `fitted on ${N} × ${N} pixels of the scan`;
$('swatch').innerHTML = SWATCHES.map((s) => `<option value="${s.id}">${s.title}</option>`).join('');

const stage = $('stage');
const box = stage.getBoundingClientRect();
stage.width = Math.max(320, Math.round(box.width));
stage.height = Math.max(200, Math.round(box.height));
const view3d = createSlabView(stage);

const fmt = (v) => (Math.abs(v) >= 10 ? v.toFixed(1) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toFixed(3));
function showKnobs() {
    const f = app.fitted ? app.fitted.values : null;
    const rows = ['<tr><th></th><th>as written</th><th>fitted</th></tr>'];
    const add = (k) => rows.push(`<tr><td>${k.replace(/_$/, '')}</td><td>${fmt(mat.hand[k])}</td><td>${f ? '<span class="up">' + fmt(f[k]) + '</span>' : '—'}</td></tr>`);
    rows.push('<tr class="sec"><td>height</td><td></td><td></td></tr>');
    HEIGHT_KNOBS.forEach(add);
    rows.push('<tr class="sec"><td>colour (Oklab)</td><td></td><td></td></tr>');
    COLOUR_KNOBS.forEach(add);
    rows.push(`<tr><td>loss</td><td>${app.written.loss.toFixed(4)}</td><td>${app.fitted ? '<span class="up">' + app.fitted.loss.toFixed(4) + '</span>' : '—'}</td></tr>`);
    $('knobs').innerHTML = rows.join('');
}

function draw() {
    const t = app.target;
    const range = [t.bins[0], t.bins[0] + NH_SPAN * t.bins[1]];
    drawSwatch($('real'), t.X, N, t.title, range);
    drawSwatch($('gen'), app.gen.X, N, app.genCaption, range);
    drawStats($('stats'), t.stats, app.gen.stats, app.fitted ? '#7ddc8a' : '#ffb35c');
}
const NH_SPAN = 24;

/** Both in 3D: the scan at the fit's resolution, the generator at twice it. */
function build3d(knobs) {
    const t = app.target;
    view3d.set({ n: N, X: t.X }, { n: 2 * N, X: renderPlanes(mat, knobs, 2 * N) });
    $('cap-real').textContent = `${t.title}, photoscan (${t.id}, ambientCG)`;
    $('cap-gen').textContent = `material.bk ${app.fitted ? 'fitted' : 'as written'}`;
}

export function load(id) {
    const sw = SWATCHES.find((s) => s.id === id);
    app.run = null;
    app.fitted = null;
    app.target = { ...prepareSwatch(mat, loadSwatch(sw, N)), id, title: sw.title };
    app.written = lossAt(mat, app.target, mat.hand);
    app.gen = app.written;
    app.genCaption = 'material.bk as written';
    plot.reset();
    plot.draw();
    showKnobs();
    draw();
    build3d(mat.hand);
    $('fit-note').textContent = `press Calibrate: Adam over the ${KNOBS.length} knobs, each step a gradient through every pixel on the GPU`;
    status(`${sw.title} loaded; the generator as written is at loss ${app.written.loss.toFixed(4)}`);
}

export function startCalibration(steps = 400) {
    app.run = calibration(mat, app.target, { steps });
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
            app.genCaption = 'material.bk fitted';
            const ms = Date.now() - c.t0;
            const scouts = Object.entries(c.scouts).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(', ');
            $('fit-note').textContent = `${c.steps} steps in ${(ms / 1000).toFixed(1)} s; loss ${app.written.loss.toFixed(4)} as written → ${c.best.loss.toFixed(4)} fitted, `
                + `going on from ${c.from} (each start's best after ${SCOUT_STEPS} steps: ${scouts})`;
            showKnobs();
            draw();
            build3d(c.best.values);
            status(`${app.target.title}: fitted, loss ${(c.best.loss / app.written.loss * 100).toFixed(1)}% of the generator's as written`);
            return false;
        }
        plot.push(Math.min(1, c.history[c.history.length - 1] / app.written.loss));
    }
    app.gen = c.best;
    app.genCaption = `material.bk, step ${c.i} of ${c.steps}`;
    plot.draw();
    const phase = c.from ? `going on from ${c.from}` : `scouting ${Object.keys(c.scouts).length + 1} of ${Object.keys(STARTS).length} starts`;
    $('fit-note').textContent = `step ${c.i}, ${phase}: loss ${c.history[c.history.length - 1].toFixed(4)}`;
    draw();
    return true;
}

frameLoop(() => {
    if (app.run) stepCalibration(5);
});

$('swatch').addEventListener('change', () => load($('swatch').value));
$('calibrate').addEventListener('click', () => startCalibration());
$('reset').addEventListener('click', () => load(app.target.id));
load('Bark001');
