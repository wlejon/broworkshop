// Diffusion Lab — watch a diffusion model think, whichever family it is.
//
// The model directory picks the family, and the family picks the panels
// (body[data-family]):
//
//   SD1.5    driven step by step from the worker through brodiffusion's
//            prime() / stepOnce() / decode() API: every step is decoded so
//            the trajectory can be scrubbed, and cross-attention is recorded
//            (or steered) for the inspector on the right (lab/inspector.js).
//            LoRA, ControlNet and init-image extras live in lab/adapters.js.
//   Sana     word axes in Gemma conditioning space, the identity anchor and
//            live re-rendering from the sliders (lab/dit.js).
//   PixArt-Σ plain text-to-image (lab/dit.js); its T5 branch has no seam.
//
// The worker (lab/diffusion-worker.js) owns the one pipeline. Word axes, the
// settings panel, the gallery and the step loop are the kit's
// (lib/kit/imagegen.js).

import { boot } from "/lib/kit/app.js";
import { ids, fmtMs } from "/lib/kit/dom.js";
import { foldPanels } from "/lib/kit/ui.js";
import { prefStore } from "/lib/kit/prefs.js";
import { workerClient } from "/lib/kit/worker-rpc.js";
import { modelPicker, genPanel, runBar, runGeneration, imageView, imageStrip, wordAxes }
    from "/lib/kit/imagegen.js";
import { deviceBadge } from "/lib/kit/ml.js";
import { Tokenizer } from "/app/lab/tokenizer.js";
import { Profiles } from "/app/lab/profiles.js";
import { createInspector } from "/app/lab/inspector.js";
import { createAdapters } from "/app/lab/adapters.js";
import { createDit } from "/app/lab/dit.js";

const FIELDS = [
    { key: 'steps', def: 25, min: 1, max: 150 },
    { key: 'guidance', def: 7.5, min: 1, max: 30, step: 0.5 },
    { key: 'width', def: 512, min: 64, max: 1024, step: 64, snap: 8 },
    { key: 'height', def: 512, min: 64, max: 1024, step: 64, snap: 8 },
    { key: 'seed', def: 0, min: 0, random: true },
];

// Each family's standard recipe, applied when the picked directory changes family.
const RECIPES = {
    sd: { steps: 25, guidance: 7.5, width: 512, height: 512 },
    sana: { steps: 20, guidance: 4.5, width: 1024, height: 1024 },
    pixart: { steps: 20, guidance: 4.5, width: 1024, height: 1024 },
};
const FAMILY_LABEL = { sd: 'Stable Diffusion 1.5', sana: 'Sana', pixart: 'PixArt-Σ' };

export const prefs = prefStore('diffusion-lab.v3');
const { status } = boot();
foldPanels();
const el = ids('model-name', 'scheduler', 'int8', 'trace', 'scrub', 'run', 'timing', 'diff-version', 'axes-sub');
const rpc = workerClient('lab/diffusion-worker.js');
const badge = deviceBadge('#backend');
const gpu = !!(typeof bro !== 'undefined' && bro.tensor && bro.tensor.available);
const fs = require('fs');
const pathMod = require('path');

const lab = {
    family: null,          // 'sd' | 'sana' | 'pixart' of the adopted directory
    detected: null,        // { dir, name, ... } of the adopted directory (+ Profiles.detect() for SD)
    loaded: false, loading: false, busy: false, run: null, error: null, config: null,
    frames: [],            // SD: { stepIndex, bitmap, owned } per decoded step of the current run
    final: null,           // SD: the current run's final bitmap (owned by the gallery)
};

let dit = null;              // lab/dit.js, built once the shared widgets exist

const persist = () => prefs.set(Object.assign({
    modelDir: picker.path, family: lab.family, form: panel.state(), scheduler: el.scheduler.value,
    int8: el.int8.checked, trace: el.trace.checked, axes: axes.serialize(),
}, dit ? dit.prefs() : {}));

const picker = modelPicker('#model', {
    label: 'model directory (diffusers layout)',
    candidates: ['brodiffusion/weights/lcm-dreamshaper', 'brodiffusion/weights/sd15',
                 'brodiffusion/weights/sana-1.6b', 'brodiffusion/weights/sana-600m',
                 'brodiffusion/weights/pixart-sigma'],
    probe: 'vae',
    value: prefs.data.modelDir,
    buttonText: 'Load weights',
    onLoad: loadWeights,
    onPick: (dir) => { adoptModel(dir); persist(); },
});

const panel = genPanel('#gen', {
    prompt: 'a fox in autumn leaves, oil painting',
    placeholder: 'a fox in autumn leaves, oil painting',
    fields: FIELDS,
    onSubmit: generate,
    onCancel: cancel,
    onChange: persist,
});
panel.restore(prefs.data.form);

const view = imageView('#view', { hint: '#view-hint' });
const insp = createInspector(view);
const adapters = createAdapters({ prefs, status, running: () => !!lab.run || lab.loading, onStale: markStale });
const bar = runBar('#run');
el.run.appendChild(el.scrub);           // progress, label, then the trajectory scrubber
const strip = imageStrip('#gallery', { onSelect: showEntry });

const axes = wordAxes('#axes', {
    rpc, status,
    range: { min: -40, max: 40, step: 0.5 },
    placeholders: { name: 'age', from: 'a young person, a child', to: 'an old person, an elderly man' },
    ready: () => lab.loaded && !lab.busy,
    setBusy,
    onChange: persist,
    onInput: () => dit.axisInput(),
    onCommit: () => dit.axisCommit(),
});

dit = createDit({
    lab, rpc, panel, axes, view, strip, bar, status, prefs, setBusy, persist, timing: el.timing,
});

function setBusy(b) {
    lab.busy = !!b;
    const on = lab.busy || lab.loading;
    panel.setEnabled(lab.loaded && !on);
    panel.setRunning(!!lab.run);
    picker.setBusy(on);
    adapters.setBusy(on);
    axes.setEnabled(lab.loaded && !on);
    if (dit) dit.setEnabled(lab.loaded && !on);
    el.scheduler.disabled = on;
    el.int8.disabled = on || !gpu;
    el.trace.disabled = on || !insp.traceCapable;
    panel.promptEl.disabled = !!lab.run;
    if (panel.negativeEl) panel.negativeEl.disabled = !!lab.run;
}

// A LoRA / ControlNet change needs a reload from the base weights.
function markStale(msg) {
    if (!lab.loaded || lab.run) return;
    lab.loaded = false;
    setBusy(false);
    status.warn(msg);
}

// ---- model ---------------------------------------------------------------------

/** The family of a diffusers directory: SD1.5 by its layout, a DiT by model_index.json. */
function familyOf(dir) {
    try {
        const det = Profiles.detect(dir);
        return { family: 'sd', det };
    } catch (e) {
        const idx = pathMod.join(dir, 'model_index.json');
        if (!fs.existsSync(pathMod.join(dir, 'transformer')) || !fs.existsSync(idx)) throw e;
        const cls = String(JSON.parse(Profiles.readText(idx))._class_name || '');
        if (/^Sana/.test(cls)) return { family: 'sana' };
        if (/^PixArt/.test(cls)) return { family: 'pixart' };
        throw new Error('unsupported pipeline ' + (cls || '(no _class_name)') + ' — SD1.5, Sana or PixArt');
    }
}

function setFamily(family) {
    const prev = lab.family;
    lab.family = family;
    document.body.dataset.family = family || '';
    el.axesSub.textContent = family === 'sana' ? 'Gemma conditioning space' : 'CLIP conditioning space';
    // A different family's recipe, unless this is the family the saved form was made for.
    const saved = prefs.data.family;
    if (family && family !== prev && (prev || family !== saved)) {
        for (const [k, v] of Object.entries(RECIPES[family])) panel.set(k, v);
    }
    if (prev && prev !== family) dit.resetAnchor();
}

/** Recognise a directory, set its family, and for SD build its tokenizer. */
function adoptModel(dir) {
    if (lab.run || lab.loading) return false;
    let found;
    try {
        found = familyOf(dir);
        if (found.family === 'sd') {
            const tk = Tokenizer.create(Profiles.readText(found.det.vocabPath), Profiles.readText(found.det.mergesPath));
            insp.setTokenizer(tk, panel.prompt);
        } else {
            insp.setTokenizer(null, '');
        }
    } catch (e) {
        lab.detected = null;
        insp.setTokenizer(null, '');
        el.modelName.textContent = 'no model';
        status.error('cannot use that folder: ' + e.message);
        return false;
    }
    lab.detected = found.det || { dir, name: pathMod.basename(dir) };
    lab.loaded = false;
    setFamily(found.family);
    el.modelName.textContent = lab.detected.name;
    el.modelName.classList.remove('dim');
    setBusy(false);
    status.set(found.family === 'sd'
        ? lab.detected.profile.label + ' detected — sampler suggestion: ' +
          lab.detected.suggestedScheduler.toUpperCase() + '. Click Load weights.'
        : FAMILY_LABEL[found.family] + ' detected. Click Load weights.');
    return true;
}

async function loadWeights() {
    if (lab.run || lab.loading) return;
    const dir = picker.path;
    if (!lab.detected || lab.detected.dir !== dir) { if (!adoptModel(dir)) return; }
    persist();
    lab.loading = true; lab.loaded = false; lab.error = null;
    setBusy(true);
    badge.set('loading…', 'warn');
    try {
        if (lab.family === 'sd') await loadSd(dir);
        else await loadDit(dir);
        prefs.set({ autoLoad: dir });
        // The worker starts clean on every load: re-register the saved axes.
        if (lab.family !== 'pixart') {
            axes.setLoaded(true);
            axes.reset();
            lab.loading = false;
            setBusy(true);
            await axes.restore(prefs.data.axes);
        }
    } catch (e) {
        lab.error = e.message;
        badge.set('error', 'err');
        status.error('load failed: ' + e.message);
    } finally {
        lab.loading = false;
        setBusy(false);
        dit.pump();
    }
}

async function loadSd(dir) {
    const det = lab.detected;
    const sel = el.scheduler.value;
    const scheduler = sel === 'auto' ? det.suggestedScheduler : sel;
    const spec = Object.assign(det.profile.buildSpec(det, scheduler, el.int8.checked), adapters.loadSpec());
    const extras = [];
    if (spec.loras.length) extras.push(spec.loras.length + ' LoRA');
    if (spec.controlnets.length) extras.push(spec.controlnets.length + ' ControlNet');
    status.busy(extras.length ? 'loading weights + ' + extras.join(' + ') + ' — please wait…'
                              : 'loading weights — this reads multi-GB files, please wait…');
    const info = await rpc.request({ type: 'load', spec });
    const cfg = info.config || {};
    lab.loaded = true;
    lab.config = cfg;
    adapters.markLoaded(cfg.numControlNets || 0);
    badge.set(info.backend);
    // Nudge a step count that is clearly wrong for the sampler: LCM
    // resolves in a handful of steps, DDIM needs a couple dozen.
    const steps = panel.get('steps');
    if (scheduler === 'lcm' && steps > 12) panel.set('steps', 6);
    else if (scheduler === 'ddim' && steps < 15) panel.set('steps', 25);
    // An INT8 U-Net cannot trace (brodiffusion's traced cross-attention is
    // FP16-only), so capture and steering go dark. cfg.quantizeWeights is
    // what actually happened (a no-op on the CPU backend).
    insp.setTraceCapable(!cfg.quantizeWeights);
    if (cfg.quantizeWeights) el.trace.checked = false;
    status.ok('ready — ' + (cfg.modelClass || 'model') + ' · ' + (cfg.scheduler || scheduler) + ' · ' +
              (info.backend || '?') + ' · ' + info.numXAttnBlocks + ' cross-attention blocks' +
              (info.lorasApplied ? ' · ' + info.lorasApplied + ' LoRA' : '') +
              (adapters.cnLoaded ? ' · ' + adapters.cnLoaded + ' ControlNet' : '') +
              (cfg.quantizeWeights ? ' — INT8: capture & steering off' : ''));
}

async function loadDit(dir) {
    dit.resetAnchor();
    status.busy('loading model — this reads multi-GB weights, give it a moment');
    const msg = await rpc.request({ type: 'load', modelDir: dir });
    lab.loaded = true;
    lab.config = msg.config;
    badge.set(msg.backend);
    status.ok((msg.config.modelClass || 'model') + ' ready');
}

// ---- generation ----------------------------------------------------------------

const readOpts = () => adapters.applyOpts(panel.opts());

function dropFrames() {
    for (const f of lab.frames) if (!f.owned) { try { f.bitmap.close(); } catch (_) {} }
    lab.frames = [];
    el.scrub.disabled = true;
    el.scrub.max = '0';
    el.scrub.value = '0';
}

function generate() {
    if (lab.family !== 'sd') { dit.schedule('full'); return; }
    generateSd();
}

async function generateSd() {
    if (!lab.loaded || lab.run || lab.busy) return;
    const prompt = panel.prompt.trim();
    if (!prompt) { status.error('enter a prompt first'); return; }
    const problem = adapters.problem();
    if (problem) { status.error(problem); return; }

    const opts = readOpts();
    const controls = axes.controls();
    const nAxes = Object.keys(controls).length;
    persist();
    const run = insp.beginRun(el.trace.checked);
    // The gallery owns the last run's final image; everything else goes now.
    if (lab.frames.some((f) => !f.owned && f.bitmap === view.image)) view.setImage(lab.final);
    dropFrames();
    const bits = [];
    if (run.steered) bits.push('steering ' + run.steered + ' token(s)');
    if (nAxes) bits.push(nAxes + ' axis' + (nAxes > 1 ? 'es' : ''));
    status.busy('encoding prompt' + (bits.length ? ' — ' + bits.join(' · ') : '') + '…');
    el.timing.textContent = '';
    bar.set(0, 'encoding prompt…');

    let latent = { latentWidth: 0, latentHeight: 0 };
    lab.run = runGeneration(rpc, {
        prompt, opts, controls,
        decode: () => true,                     // every step: the trajectory is the point
        ctrl: () => insp.stepCtrl(),
        onPrimed: (p) => { latent = p; },
        onStep: (m) => {
            if (m.bitmap) {
                lab.frames.push({ stepIndex: m.stepIndex, bitmap: m.bitmap, owned: false });
                view.setImage(m.bitmap);
            }
            if (m.trace) insp.accumulate(m.trace);
            if (m.done) bar.set(1, 'done · ' + m.numSteps + ' steps');
            else bar.step(m.stepIndex, m.numSteps);
        },
    });
    setBusy(true);
    try {
        const r = await lab.run.promise;
        if (r.cancelled) { status.warn('cancelled'); bar.idle(); return; }
        const f = r.final;
        const last = lab.frames[lab.frames.length - 1];
        if (last) last.owned = true;
        lab.final = f.bitmap;
        strip.add(f.bitmap, {
            label: 'seed ' + opts.seed,
            file: 'diffusion-seed' + opts.seed,
            title: prompt + '\nseed ' + opts.seed + ' · ' + f.numSteps + ' steps · cfg ' + opts.guidanceScale +
                   ' · ' + f.width + '×' + f.height + (bits.length ? ' · ' + bits.join(' · ') : '') + ' · ' + fmtMs(r.ms),
        });
        el.scrub.max = String(lab.frames.length - 1);
        el.scrub.value = el.scrub.max;
        el.scrub.disabled = lab.frames.length < 2;
        insp.finish(latent.latentWidth, latent.latentHeight);
        status.ok('generated ' + f.numSteps + ' steps · seed ' + opts.seed);
        el.timing.textContent = fmtMs(r.ms);
    } catch (e) {
        status.error('generation failed: ' + e.message);
        bar.idle('failed');
    } finally {
        lab.run = null;
        setBusy(false);
    }
}

function cancel() {
    if (lab.family !== 'sd') { dit.cancel(); return; }
    if (lab.run) lab.run.cancel();
}

// ---- viewing -------------------------------------------------------------------

function scrubTo(i) {
    const f = lab.frames[i];
    if (!f) return;
    view.setImage(f.bitmap);
    bar.set((i + 1) / lab.frames.length, 'step ' + f.stepIndex + ' / ' + lab.frames.length);
    insp.setOnLastFrame(i === lab.frames.length - 1);
}

function showEntry(entry) {
    if (entry.bitmap === lab.final && lab.frames.length) {
        el.scrub.value = String(lab.frames.length - 1);
        scrubTo(lab.frames.length - 1);
        return;
    }
    view.setImage(entry.bitmap);
    insp.setOnLastFrame(false);             // the trace belongs to the current run only
}

// ---- wiring --------------------------------------------------------------------

if (prefs.data.scheduler) el.scheduler.value = prefs.data.scheduler;
if (prefs.data.trace === false) el.trace.checked = false;
el.int8.checked = gpu && !!prefs.data.int8;
el.scheduler.addEventListener('change', persist);
el.int8.addEventListener('change', persist);
el.trace.addEventListener('change', persist);
el.scrub.addEventListener('input', () => scrubTo(+el.scrub.value));
document.getElementById('zero-axes').addEventListener('click', () => {
    axes.zero();
    dit.axisCommit();
});

// Live re-tokenization, debounced: an edit shifts token indices, so steering
// and any captured trace are dropped.
let promptTimer = 0;
panel.promptEl.addEventListener('input', () => {
    if (lab.family !== 'sd') return;
    clearTimeout(promptTimer);
    promptTimer = setTimeout(() => insp.promptChanged(panel.prompt), 300);
});

badge.set(gpu ? 'GPU' : 'CPU');
if (typeof bro !== 'undefined' && bro.diffusion && bro.diffusion.version) {
    el.diffVersion.textContent = 'brodiffusion ' + bro.diffusion.version;
}
setBusy(false);
if (picker.path) adoptModel(picker.path);
if (!gpu) status.warn('CPU backend — generation will be slow; an LCM model helps.');

rpc.onReady(() => {
    if (prefs.data.autoLoad && prefs.data.autoLoad === picker.path) loadWeights();
});

/** Live state for tests and the console. */
export const dlab = {
    rpc, picker, panel, axes, view, strip, bar, status, insp, adapters, dit, el,
    viewport: view,
    adoptModel, loadWeights, generate, cancel, readOpts, scrubTo,
    addLoraPath: adapters.addLora,
    addControlNetPath: adapters.addControlNet,
    setInitImage: adapters.setInitImage,
    setMaskImage: adapters.setMaskImage,
    setStrength: adapters.setStrength,
    setVaeSample: adapters.setVaeSample,
    get frames() { return lab.frames; },
    state: () => ({
        family: lab.family,
        detected: !!lab.detected, loaded: lab.loaded, loading: lab.loading, busy: lab.busy,
        running: !!lab.run, error: lab.error, frames: lab.frames.length, hasTrace: insp.hasTrace,
        traceCapable: insp.traceCapable, images: strip.entries.length, axes: axes.count,
        loras: adapters.loras.length, controlnets: adapters.controlnets.length, cnLoaded: adapters.cnLoaded,
        initImage: adapters.init.image, maskImage: adapters.init.mask,
        modelClass: lab.config && lab.config.modelClass, scheduler: lab.config && lab.config.scheduler,
        pending: dit.pending, live: dit.live, armed: dit.armed, anchorSteps: dit.anchorSteps, renders: dit.renders,
    }),
};
