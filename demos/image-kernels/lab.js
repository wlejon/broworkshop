// Recolor — a picture's light and dark, or a drifting pattern's, drawn in other
// colors, with effects in between. All of it is bro.image's typed-array
// kernels: map, combine, stencil and resample run the effects (pipeline.js),
// reduce measures them, gradient makes the colors (kernels.js), gpu.colormap
// puts them on the screen and lookup into the file that is saved.
//
// This file owns the page: what is colored, the colors, the two ends, and
// drawing when something changed.

import { boot } from "/lib/kit/app.js";
import { $, h, ids, trackDrag } from "/lib/kit/dom.js";
import { toggleButton, frameLoop } from "/lib/kit/ui.js";
import { appPath, baseName, pickFile, pickSaveFile } from "/lib/kit/ml.js";
import { GRADIENTS, SOURCES, MOVING, buildGradient, buildEqLut } from "/app/kernels.js";
import { stages, stage, field, allocField, setPicture, applyPipeline } from "/app/pipeline.js";
import { buildCards } from "/app/cards.js";

const PATTERN_ACROSS = 640;
const PICTURES = 'Pictures|png;jpg;jpeg;webp;bmp;gif;avif;tif;tiff';

/** View state; tests read and drive it. */
export const view = {
    source: 'fbm', gradient: 'viridis', dark: 0, light: 1,   // the ends, 0..1 of what is there
    paused: false, time: 0, dirty: true, drawn: 0,
    lut: null, eqLut: new Uint8Array(256 * 4),
    all: { min: 0, max: 1 }, range: { lo: 0, hi: 1 },
    buf: null,
};

let el = null, histCtx = null, status = null;
const changed = () => { view.dirty = true; };
const moving = () => !view.paused && (MOVING.has(view.source) || (stage('mix').on && MOVING.has(stage('mix').cfg.src2)));

// The colors in use: evened out, they follow how much there is of each.
const colors = () => (stage('even').on ? buildEqLut(view.buf, view.range.lo, view.range.hi, view.eqLut, view.lut) : view.lut);

/** Measure and draw the picture as it is now. */
export function render() {
    view.dirty = false;
    view.buf = applyPipeline({ source: view.source, moving: moving(), time: view.time });
    const now = bro.image.reduce(view.buf, 'minmax'), k = moving() && view.drawn ? 0.1 : 1;
    view.all.min += (now.min - view.all.min) * k;      // a drifting pattern's range eases, so the colors don't flicker
    view.all.max += (now.max - view.all.max) * k;
    const { min, max } = view.all, span = Math.max(1e-6, max - min);
    view.range.lo = min + span * view.dark;
    view.range.hi = min + span * view.light;
    bro.image.gpu.colormap(el.picture, view.buf, colors(), { srcW: field.w, srcH: field.h, lo: view.range.lo, hi: view.range.hi });
    drawLevels(min, min + span);
    view.drawn++;
}

function drawLevels(lo, hi) {
    const w = el.hist.width, tall = el.hist.height, BINS = 128, bw = w / BINS;
    const hist = bro.image.reduce(view.buf, 'histogram', { bins: BINS, lo, hi });
    let peak = 1;
    for (const n of hist) if (n > peak) peak = n;
    histCtx.clearRect(0, 0, w, tall);
    for (let i = 0; i < BINS; i++) {
        const at = ((i + 0.5) / BINS - view.dark) / (view.light - view.dark), c = Math.max(0, Math.min(255, (at * 255) | 0)) * 4;
        histCtx.fillStyle = `rgb(${view.lut[c]},${view.lut[c + 1]},${view.lut[c + 2]})`;
        const high = Math.max(1, Math.pow(hist[i] / peak, 0.6) * tall);
        histCtx.fillRect(i * bw, tall - high, bw - 1, high);
    }
    el.dark.style.left = view.dark * 100 + '%';
    el.light.style.left = view.light * 100 + '%';
}

// A pattern fills the space; a picture keeps its shape.
function layout() {
    const W = el.view.clientWidth, H = el.view.clientHeight;
    if (!W || !H) return;
    let w = W, h = H;
    if (view.source === 'picture') {
        const k = Math.min(W / field.picture.w, H / field.picture.h);
        w = Math.max(1, Math.round(field.picture.w * k)); h = Math.max(1, Math.round(field.picture.h * k));
        allocField(field.picture.w, field.picture.h);
    } else {
        allocField(PATTERN_ACROSS, Math.max(2, Math.round(PATTERN_ACROSS * H / W)));
    }
    el.picture.width = w; el.picture.height = h;
    el.picture.style.width = w + 'px'; el.picture.style.height = h + 'px';
    el.hist.width = el.hist.clientWidth; el.hist.height = el.hist.clientHeight;
    changed();
}

export function setSource(kind) {
    view.source = kind;
    view.drawn = 0;
    $('#source').value = kind;
    el.pause.hidden = !MOVING.has(kind);
    status.set(kind === 'picture' ? `${field.picture.name} · ${field.picture.w} × ${field.picture.h}` : '');
    layout();
}

/** Show a picture: a path, or a dropped file's name and bytes. */
export function openPicture(from, name = baseName(from)) {
    const img = bro.image.decodeOriented(from);
    if (!img.width || !img.height) { status.error(`${name} is not a picture that can be opened`); return; }
    setPicture(name, img);
    if (!document.querySelector('#source option[value=picture]')) $('#source').prepend(h('option', { value: 'picture' }, 'My picture'));
    setSource('picture');
}

function save() {
    const name = view.source === 'picture' ? field.picture.name.replace(/\.[^.]*$/, '') + ' recolored' : SOURCES[view.source];
    const path = pickSaveFile('PNG picture|png', name + '.png');
    if (!path) return;
    const px = new Uint8Array(field.w * field.h * 4);
    bro.image.lookup(px, view.buf, colors(), { lo: view.range.lo, hi: view.range.hi });
    try { bro.image.encodePngFile(path, px, field.w, field.h, 4); status.ok(`Saved ${baseName(path)}`); } catch (e) { status.error(e); }
}

function setColors(name) {
    view.gradient = name;
    view.lut = buildGradient(name);
    for (const b of $('#colors').children) b.classList.toggle('active', b.dataset.colors === name);
    changed();
}

function buildSwatches() {
    for (const [name, title] of Object.entries(GRADIENTS)) {
        const lut = buildGradient(name), stops = [];
        for (let i = 0; i < 16; i++) {
            const c = Math.round((i + 0.5) / 16 * 255) * 4;
            stops.push(`rgb(${lut[c]},${lut[c + 1]},${lut[c + 2]}) ${i / 16 * 100}% ${(i + 1) / 16 * 100}%`);
        }
        const b = h('button.swatch', { title, dataset: { colors: name }, onclick: () => setColors(name) });
        b.style.backgroundImage = `linear-gradient(90deg, ${stops.join(', ')})`;
        $('#colors').append(b);
    }
}

function bindEnds() {
    const drag = (key, clampTo) => (e) => {
        e.preventDefault();
        trackDrag((m) => {
            const r = el.levels.getBoundingClientRect();
            view[key] = clampTo((m.clientX - r.left) / r.width);
            changed();
        });
    };
    el.dark.addEventListener('mousedown', drag('dark', (v) => Math.max(0, Math.min(view.light - 0.02, v))));
    el.light.addEventListener('mousedown', drag('light', (v) => Math.min(1, Math.max(view.dark + 0.02, v))));
    el.levels.addEventListener('dblclick', () => { view.dark = 0; view.light = 1; changed(); });
}

export function init() {
    status = boot().status;
    el = ids('view', 'picture', 'levels', 'hist', 'dark', 'light', 'pause');
    histCtx = el.hist.getContext('2d');
    $('#source').append(...Object.entries(SOURCES).map(([value, label]) => h('option', { value }, label)));
    $('#source').addEventListener('change', (e) => setSource(e.target.value));
    $('#open').addEventListener('click', () => { const p = pickFile(PICTURES); if (p) openPicture(appPath(p), baseName(p)); });
    $('#save').addEventListener('click', save);
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', async (e) => {
        e.preventDefault();
        const f = e.dataTransfer?.files?.[0];
        if (f) openPicture(new Uint8Array(await f.arrayBuffer()), f.name);
    });
    toggleButton(el.pause, { labels: ['Pause', 'Go on'], onChange: (on) => { view.paused = on; } });
    buildSwatches();
    buildCards($('#effects'), stages, changed);
    bindEnds();
    setColors(view.gradient);
    setSource(view.source);
    window.addEventListener('resize', layout);
    frameLoop((dt) => {
        if (moving()) { view.time += dt; view.dirty = true; }
        if (view.dirty) render();
    });
}
