// app.js — Repaint: paint over part of a picture, say what should be there, and
// Stable Diffusion 1.5 (bro.diffusion, in lib/worker.js) paints it in. Each
// Repaint is one more try to choose from; painting on keeps the one that is
// shown. The model loads with the first Repaint. main.js calls start(); tests
// import this.

import { boot } from "/lib/kit/app.js";
import { $, h, clear } from "/lib/kit/dom.js";
import { History } from "/lib/kit/history.js";
import { bindControl, segmented, progressBar } from "/lib/kit/index.js";
import { prefStore } from "/lib/kit/prefs.js";
import { recentFiles, startScreen } from "/lib/kit/start.js";
import { findWeights } from "/lib/kit/weights.js";
import { workerClient } from "/lib/kit/worker-rpc.js";
import { appPath, baseName, imageDataFromFile, pickFile, pickFolder, pickSaveFile } from "/lib/kit/ml.js";
import { runGeneration } from "/lib/kit/imagegen.js";
import { MAX_SIDE, Stage } from "./stage.js";
import { FILL_MODES, edgeMap, fillMasked, grayToRgba, maskToRgba } from "./pixels.js";

export const SD15_CANDIDATES = ['brodiffusion/weights/sd15', 'brodiffusion/weights/lcm-dreamshaper'];
const PROBE = 'tokenizer/vocab.json';
const CONTROLNETS = {
    canny: ['brodiffusion/weights/controlnet-canny'],
    depth: ['brodiffusion/weights/controlnet-depth'],
};
const DEPTH_ANNOTATOR = ['brovisionml/weights/Depth-Anything-V2-Small'];
const FOLLOW = { none: 'Nothing', canny: 'The outlines there now', depth: 'The depth there now' };
const EXAMPLE = '../../demos/vision-lab/assets/street.jpg';
const PICTURES = 'Pictures|png;jpg;jpeg;webp;bmp;avif';

export const prefs = prefStore('inpainting-studio.v3', {
    modelDir: '', change: 0.8, follow: 'none', followWeight: 0.8, from: 'original', guidance: 7.5, steps: 25, avoid: '',
});

/** Live page state (an object, so tests read current values). */
export const studio = {
    name: '', changed: false,              // the picture open, and whether it holds unsaved work
    loaded: '', loading: false,            // the model folder in the worker
    scheduler: '', controlnets: [],        // kinds registered in the worker, in prime order
    run: null, error: null, lastParams: null,
    seed: null,                            // a number makes a run repeatable (tests)
};

let status, stage, rpc, progress, recent, history;
const sliders = {};

const exists = (p) => { try { return require('fs').existsSync(p); } catch (_) { return false; } };
const example = () => { const p = appPath(EXAMPLE); return exists(p) ? p : null; };
const modelDir = () => (prefs.data.modelDir && exists(prefs.data.modelDir + '/' + PROBE) ? prefs.data.modelDir : findWeights(SD15_CANDIDATES, { probe: PROBE }));
const controlNets = () => Object.keys(CONTROLNETS)
    .map((kind) => ({ kind, path: findWeights(CONTROLNETS[kind], { probe: 'config.json' }) }))
    .filter((c) => c.path && (c.kind !== 'depth' || findWeights(DEPTH_ANNOTATOR, { probe: 'config.json' })));

// ── the picture ──────────────────────────────────────────────────────────────

export function open(path) {
    let img;
    try { img = imageDataFromFile(path); } catch (_) { status.error(`${baseName(path)} is not a picture this can open`); return; }
    $('#start').hidden = true;
    for (const id of ['#work', '#open', '#undo', '#redo', '#save']) $(id).hidden = false;
    stage.load(img);
    history.clear();
    studio.name = baseName(path);
    studio.changed = false;
    if (path !== example()) recent.add(path);
    $('#name').textContent = document.title = studio.name;
    say();
}

const mayLeave = () => !studio.run && (!studio.changed || confirm(`Leave “${studio.name}” without saving it?`));

function choose() {
    if (!mayLeave()) return;
    const p = pickFile(PICTURES);
    if (p) open(p);
}

export function save() {
    if (!stage.open) return;
    const p = pickSaveFile('PNG picture|png|JPEG picture|jpg', studio.name.replace(/\.[^.]*$/, '') + ' repainted.png');
    if (!p) return;
    const img = stage.pixels();
    try {
        if (/\.jpe?g$/i.test(p)) bro.image.encodeJpegFile(p, img.data, img.width, img.height, 4, 94);
        else bro.image.encodePngFile(p, img.data, img.width, img.height, 4);
        studio.changed = false;
        status.ok('Saved ' + baseName(p));
    } catch (_) { status.error('It could not be saved there'); }
}

export function grow(side) {
    if (studio.run) return;
    if (!stage.grow(side)) status.warn(`It is ${MAX_SIDE} pixels that way, the most this can do`);
}

// ── the page ─────────────────────────────────────────────────────────────────

/** What to do next, in the status line. */
function say() {
    if (studio.run || studio.loading || !stage.open) return;
    if (stage.at >= 0) status.set('Repaint again for another try, or paint the next place');
    else if (!stage.tries.length) status.set(stage.marked ? 'Say what should be there, then Repaint' : 'Paint over what should change');
}

function refresh() {
    const busy = !!studio.run || studio.loading, dir = modelDir();
    stage.marked = stage.open && stage.mask.alpha().some((a) => a > 30);
    $('#go').hidden = !dir;
    $('#go').disabled = busy || !stage.marked;
    $('#stop').hidden = !studio.run;
    $('#progress').hidden = !busy;
    $('#no-model').hidden = !!dir;
    $('#model-row').hidden = !dir;
    $('#model-name').textContent = dir ? baseName(dir) : '';
    $('#model-name').title = dir || '';
    $('#change-model').disabled = $('#open').disabled = busy;
    $('#mask-clear').disabled = $('#mask-invert').disabled = busy || !stage.marked;
    $('#before').hidden = stage.at < 0;
    $('#undo').disabled = busy || !history.canUndo();
    $('#redo').disabled = busy || !history.canRedo();
    $('#follow-weight-row').hidden = $('#follow').value === 'none';
    for (const b of document.querySelectorAll('[data-grow]')) b.disabled = busy;
    const list = clear($('#tries'));
    $('#tries-panel').hidden = !stage.tries.length;
    stage.tries.forEach((t, i) => list.append(
        h('button', { title: `Try ${i + 1}`, class: i === stage.at ? 'active' : '', disabled: busy, onclick: () => stage.show(i) }, t.thumb)));
}

const step = (which) => () => {
    if (studio.run || studio.loading) return;
    history[which]();
    say();
};

// ── the model ────────────────────────────────────────────────────────────────

/** Load the model unless it is the one in the worker. Throws when it cannot. */
async function ensureModel() {
    const dir = modelDir();
    if (studio.loaded === dir) return;
    studio.loading = true;
    studio.loaded = '';
    refresh();
    status.busy('Getting the model ready…');
    try {
        const msg = await rpc.request({ type: 'load', modelDir: dir, controlnets: controlNets() });
        Object.assign(studio, { loaded: dir, scheduler: msg.scheduler, controlnets: msg.controlnets });
    } finally { studio.loading = false; }
}

function chooseModel() {
    const dir = pickFolder(modelDir());
    if (!dir) return;
    if (!exists(dir + '/' + PROBE)) { status.error(`${baseName(dir)} does not hold a Stable Diffusion 1.5 model`); return; }
    prefs.set({ modelDir: dir.replace(/\\/g, '/') });
    status.ok('Using ' + baseName(dir));
    refresh();
}

/** The picture the ControlNet follows: outlines or depth of the part worked on. */
async function guide(kind, image) {
    if (kind === 'canny') return edgeMap(image);
    const d = await rpc.request({ type: 'depth', weights: findWeights(DEPTH_ANNOTATOR, { probe: 'config.json' }), imagePath: stage.writePng('depth-src', image) });
    const c = document.createElement('canvas'), small = document.createElement('canvas');
    small.width = d.width; small.height = d.height;
    small.getContext('2d').putImageData(new ImageData(grayToRgba(d.gray, d.width, d.height), d.width, d.height), 0, 0);
    c.width = image.width; c.height = image.height;
    c.getContext('2d').drawImage(small, 0, 0, c.width, c.height);
    return c.getContext('2d').getImageData(0, 0, c.width, c.height);
}

/** The GenerateOptions for a Stage.work(); writes the pictures the worker reads. */
export async function buildOpts(work) {
    const { width, height } = work.area, p = prefs.data, seed = studio.seed != null ? studio.seed : Math.floor(Math.random() * 1e9);
    // An LCM model is taught to be done in a few steps, with little guidance.
    const lcm = studio.scheduler === 'lcm';
    const opts = {
        width, height, seed,
        steps: lcm ? Math.min(8, p.steps) : p.steps,
        guidanceScale: lcm ? Math.min(2, p.guidance) : p.guidance,
        negativePrompt: p.avoid.trim(),
        strength: p.change,
        initImagePath: stage.writePng('init', fillMasked(work.image, work.bits, p.from, seed + 1)),
        maskImagePath: stage.writePng('mask', { width, height, data: maskToRgba(work.bits, width, height) }),
    };
    // Every registered net needs an entry; the unused ones ride at scale 0.
    if (studio.controlnets.length) {
        const kind = studio.controlnets.includes(p.follow) ? p.follow : null;
        const imagePath = stage.writePng('control', kind ? await guide(kind, work.image) : work.image);
        opts.controls = studio.controlnets.map((k) => ({ imagePath, scale: k === kind ? p.followWeight : 0 }));
    }
    return opts;
}

export async function repaint() {
    if (studio.run || studio.loading || !stage.open || !modelDir()) return;
    const work = stage.work();
    if (!work) return;
    studio.error = null;
    progress.set(0);
    try {
        await ensureModel();
        const prompt = $('#ask').value.trim(), opts = await buildOpts(work);
        studio.lastParams = { prompt, opts, area: work.area };
        studio.run = runGeneration(rpc, { prompt, opts, onStep: (m) => progress.set(m.numSteps ? m.stepIndex / m.numSteps : 0) });
        refresh();
        status.busy('Painting…');
        const r = await studio.run.promise;
        studio.run = null;
        if (!r.cancelled) {
            stage.addTry(work, r.final.bitmap);
            r.final.bitmap.close();
        }
        say();
    } catch (e) {
        studio.run = null;
        studio.error = e.message;
        console.error('repaint: ' + e.message);
        status.error('It could not be painted: ' + e.message);
    } finally { refresh(); }
}

export function stop() { if (studio.run) studio.run.cancel(); }

// ── wiring ───────────────────────────────────────────────────────────────────

/** A <select> of { value: label } kept in prefs under `key`. */
function choice(id, key, options) {
    const s = $(id);
    s.append(...Object.keys(options).map((k) => h('option', { value: k }, options[k])));
    s.value = options[prefs.data[key]] ? prefs.data[key] : Object.keys(options)[0];
    s.addEventListener('change', () => { prefs.set({ [key]: s.value }); refresh(); });
}

/** A slider kept in prefs under `key`. */
function slider(id, key, fmt) {
    $(id).value = String(prefs.data[key]);
    sliders[key] = bindControl(id, { out: id + '-val', fmt, onChange: (v) => prefs.set({ [key]: v }) });
}

function keys(e) {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range';
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    const run = (fn) => { e.preventDefault(); fn(); };
    if (ctrl && k === 'enter') run(repaint);
    else if (ctrl && k === 'o') run(choose);
    else if (ctrl && k === 's') run(save);
    else if (typing) return;
    else if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) run(step('redo'));
    else if (ctrl && k === 'z') run(step('undo'));
    else if (k === '[' || k === ']') {
        const s = $('#brush-size');
        s.value = String(+s.value + (k === ']' ? 8 : -8));
        s.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (k === 'escape') stop();
}

export function start() {
    status = boot().status;
    rpc = workerClient('lib/worker.js');
    progress = progressBar('#progress');
    recent = recentFiles('inpainting-studio');
    history = new History({ limit: 30 });
    stage = new Stage({ history, busy: () => !!studio.run || studio.loading, onChange: refresh });
    history.on('change', () => { studio.changed = history.canUndo(); refresh(); say(); });

    startScreen('#start', {
        begin: [['Open a picture…', choose]], recent: recent.files, open,
        examples: example() ? [['A street', () => open(example())]] : [],
    });
    segmented('#tool', { brush: 'Paint', eraser: 'Rub out' }, { onChange: (v) => { stage.mask.tool = v; } });
    bindControl('#brush-size', { onChange: (v) => { stage.mask.size = v; } });
    slider('#change', 'change', (v) => Math.round(v * 100) + '%');
    slider('#follow-weight', 'followWeight', (v) => v.toFixed(2));
    slider('#guidance', 'guidance', (v) => String(v));
    slider('#steps', 'steps', (v) => String(v));
    choice('#from', 'from', FILL_MODES);
    const have = controlNets().map((c) => c.kind);
    choice('#follow', 'follow', Object.fromEntries(Object.entries(FOLLOW).filter(([k]) => k === 'none' || have.includes(k))));
    $('#follow-row').hidden = !have.length;
    $('#avoid').value = prefs.data.avoid;
    $('#avoid').addEventListener('change', () => prefs.set({ avoid: $('#avoid').value }));

    const on = (id, fn) => $(id).addEventListener('click', fn);
    on('#open', choose);
    on('#save', save);
    on('#undo', step('undo'));
    on('#redo', step('redo'));
    on('#go', repaint);
    on('#stop', stop);
    on('#mask-clear', () => stage.mask.clear());
    on('#mask-invert', () => stage.mask.invert());
    on('#find-model', chooseModel);
    on('#change-model', chooseModel);
    for (const b of document.querySelectorAll('[data-grow]')) b.addEventListener('click', () => grow(b.dataset.grow));
    $('#before').addEventListener('mousedown', () => {
        stage.shown.hidden = true;
        window.addEventListener('mouseup', () => { stage.shown.hidden = stage.at < 0; }, { once: true });
    });
    document.addEventListener('keydown', keys);
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', (e) => {
        const f = e.dataTransfer && e.dataTransfer.files[0];
        if (!f || !f.path) return;
        e.preventDefault();
        if (mayLeave()) open(f.path);
    });

    refresh();
    status.set('Drop a picture here');
    Object.assign(studio, { rpc, stage, status, history, sliders });
    return studio;
}
