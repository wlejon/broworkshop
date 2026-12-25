// Painting: a page, brushes of hairs and eight pigments in the hand, and any painting watched
// being made. lib/paint does the painting; this is the easel round it.
import { $, h, clear, rowKeys } from '/lib/kit/dom.js';
import { statusLine, segmented } from '/lib/kit/ui.js';
import { pickFile, pickSaveFileAsync, baseName } from '/lib/kit/ml.js';
import { createPainting, openPainting } from '/lib/paint/painting.js';
import { BRUSHES, MEDIA } from '/lib/paint/brush.js';
import { tracker } from '/lib/paint/hand.js';
import { mixer, recipe } from '/lib/paint/palette.js';
import { greyed, mirrored, squinted } from '/lib/paint/look.js';
import { GALLERY } from '/app/gallery/index.js';

const fs = require('fs');
const status = statusLine('#status'), page = $('#page'), seen = $('#seen'), easel = $('#easel');
const PAGE = { width: 1200, height: 900 }, EMPTY = ['smudge', 'blend', 'eraser', 'scrape'], WET = ['watercolour', 'ink'];
const HANDS = [['oil', 'Oil'], ['impasto', 'Thick oil'], ['knife', 'Knife'], ['gouache', 'Gouache'], ['watercolour', 'Watercolour'], ['ink', 'Ink wash'], ['pencil', 'Pencil'], ['charcoal', 'Charcoal'], ['pastel', 'Pastel'], ['pen', 'Pen'], ['marker', 'Marker'], ['smudge', 'Smudge'], ['blend', 'Blend'], ['eraser', 'Rubber'], ['scrape', 'Scrape']];
const COLOURS = ['lemon', 'ochre', 'vermilion', 'crimson', 'ultramarine', 'phthalo', 'burntSienna', 'white'];
const WORDS = { burntSienna: 'burnt sienna', rawSienna: 'raw sienna' };

/** What the app is doing, for its tests too. */
export const state = { painting: null, medium: 'oil', brush: 'filbert', size: 26, load: 1, paint: { ochre: 0.7, white: 0.3 }, layer: 'painting', view: 'painting', playing: false, zoom: 1, pan: [0, 0], file: null, busy: false };
let dirty = true, hand = null, held = null, used = [], mixes = {}, stale = true;

// ── the page on the easel ──
function place() {
    const p = state.painting;
    if (!p) return;
    const w = easel.clientWidth, t = easel.clientHeight, fit = Math.min((w - 40) / p.width, (t - 40) / p.height) * state.zoom, x = (w - p.width * fit) / 2 + state.pan[0], y = (t - p.height * fit) / 2 + state.pan[1];
    for (const c of [page, seen]) { c.style.left = `${x}px`; c.style.top = `${y}px`; c.style.width = `${p.width * fit}px`; c.style.height = `${p.height * fit}px`; }
}
/** Where a pointer is on the page, in its px. */
export function onPage(e) {
    const r = page.getBoundingClientRect(), p = state.painting;
    return [(e.clientX - r.left) / r.width * p.width, (e.clientY - r.top) / r.height * p.height];
}
function draw() {
    const p = state.painting;
    if (!p) return;
    p.show(page);
    if (state.view === 'painting') return;
    const im = p.image(), out = state.view === 'values' ? greyed(im, 5) : state.view === 'squint' ? squinted(im) : mirrored(im);
    if (seen.width !== im.width || seen.height !== im.height) { seen.width = im.width; seen.height = im.height; }
    seen.getContext('2d').putImageData(out, 0, 0);
}

async function put(p, title = '') {
    state.painting?.destroy();
    state.painting = p;
    page.width = p.page.width; page.height = p.page.height;
    state.layer = p.layers().pop()?.name ?? 'painting';
    state.zoom = 1; state.pan = [0, 0];
    if (title) document.title = title;
    dirty = stale = true;
    place();
}
/** One thing at a time that has to wait for another: a page being made ready. */
async function busy(what, run) {
    if (state.busy) return;
    state.busy = true;
    state.playing = false;
    status.busy(what);
    try { await run(); status.set(''); } catch (e) { status.error(e); } finally { state.busy = false; stale = dirty = true; }
}
export const fresh = (surface = $('#surface').value) => busy('', async () => { state.file = null; await put(await createPainting({ ...PAGE, surface, palette: COLOURS }), 'Painting'); });
export const watch = (name) => busy('mixing the colours', async () => {
    const { title, sheet, paint } = GALLERY[name];
    const p = await createPainting({ ...PAGE, ...sheet });
    p.plan(paint);
    state.file = null;
    await put(p, title);
    state.playing = true;
});

// ── painting ──
const options = () => ({ medium: state.medium, brush: state.brush, size: state.size, load: state.load, layer: state.layer });
function begin(e) {
    if (state.busy || !state.painting || held) return;
    if (e.button === 1 || e.button === 2) { held = { id: e.pointerId, from: [e.clientX, e.clientY], pan: [...state.pan] }; easel.setPointerCapture(e.pointerId); return; }
    if (e.button !== 0) return;
    state.playing = false;
    if (state.view !== 'painting') views.value = state.view = 'painting', seen.hidden = true;
    try { hand = { id: e.pointerId, live: state.painting.live(EMPTY.includes(state.medium) ? {} : state.paint, options()), track: tracker({ steady: +$('#steady').value }) }; } catch (err) { hand = null; status.error(err); return; }
    held = { id: e.pointerId };
    easel.setPointerCapture(e.pointerId);
    go(e);
    if (!EMPTY.includes(state.medium)) remember();
}
function go(e) {
    if (!held || held.id !== e.pointerId) return;
    if (held.from) { state.pan = [held.pan[0] + e.clientX - held.from[0], held.pan[1] + e.clientY - held.from[1]]; place(); return; }
    const all = e.type === 'pointermove' && e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const c of all.length ? all : [e]) hand.live.add(hand.track.add(c, ...onPage(c)));
    dirty = true;
}
function end(e) {
    if (!held || held.id !== e.pointerId) return;
    held = null;
    if (!hand) return;
    const live = hand.live;
    hand = null;
    live.end();
    // Water goes on moving when the brush is up.
    if (WET.includes(state.medium)) state.painting.flow(45);
    dirty = stale = true;
}
const TIME = ['flow', 'dry', 'tack'];
/** The last stroke taken back, and the time that passed after it. */
export function undo() {
    const p = state.painting;
    state.playing = false;
    while (p.ops.length) { const last = p.ops[p.ops.length - 1]; p.undo(); if (!TIME.includes(last.do)) break; }
    dirty = stale = true;
}
export function redo() {
    const p = state.painting;
    if (p.redo()) while (TIME.includes(p.next?.do)) p.redo();
    dirty = stale = true;
}

// ── colour ──
function mixed() {
    const wet = WET.includes(state.medium), mix = mixes[wet] ??= mixer(COLOURS, { body: !wet });
    const kept = Object.fromEntries(Object.entries(state.paint).filter(([n, v]) => v > 0 && COLOURS.includes(n)));
    state.paint = kept;
    $('#swatch').style.background = mix.color(kept);
    $('#recipe').textContent = recipe(kept);
    return mix;
}
function sliders() { for (const n of COLOURS) $(`#p-${n}`).value = String(state.paint[n] ?? 0); mixed(); }
/** The colours painted with, to take up again. */
function remember() {
    const color = $('#swatch').style.background, paint = { ...state.paint }, key = JSON.stringify(paint);
    if (used[0]?.key === key) return;
    used = [{ key, color, paint }, ...used.filter((u) => u.key !== key)].slice(0, 16);
    const box = clear($('#used'));
    for (const u of used) box.appendChild(h('button', { title: recipe(u.paint), style: { background: u.color }, onclick: () => { state.paint = { ...u.paint }; sliders(); } }));
}

// ── what is beside the page ──
function choose(medium) {
    state.medium = medium;
    state.brush = MEDIA[medium].brush;
    state.size = MEDIA[medium].size;
    $('#brush').value = state.brush;
    $('#size').value = String(state.size); $('#sizeVal').textContent = String(state.size);
    for (const b of $('#media').children) b.classList.toggle('active', b.dataset.medium === medium);
    mixed();
}
function lists() {
    const p = state.painting, layers = clear($('#layers')), passages = clear($('#passages')), all = p.layers();
    if (!all.some((l) => l.name === state.layer)) all.push({ name: state.layer, strokes: 0, hidden: false });
    for (const l of all.reverse()) {
        layers.appendChild(h('div.item', { class: l.name === state.layer ? 'on' : '', dataset: { layer: l.name }, onclick: () => { state.layer = l.name; stale = true; } },
            h('span', null, l.name), h('b', null, String(l.strokes)),
            h('button', { title: l.hidden ? 'Show it' : 'Hide it', onclick: (e) => { e.stopPropagation(); state.playing = false; p.hide(l.name, !l.hidden); dirty = stale = true; } }, l.hidden ? 'show' : 'hide')));
    }
    for (const g of p.passages()) passages.appendChild(h('div.item', { dataset: { from: String(g.from) }, onclick: () => { state.playing = false; p.seek(g.from + g.strokes); dirty = true; } }, h('span', null, g.name), h('b', null, String(g.strokes))));
}
function clock() {
    const p = state.painting, time = $('#time'), text = `${p.at} / ${p.ops.length}`;
    if (time.max !== String(p.ops.length)) time.max = String(p.ops.length);
    if (document.activeElement !== time || state.playing) time.value = String(p.at);
    if ($('#where').textContent !== text) $('#where').textContent = text;
    const word = state.playing ? 'Pause' : 'Watch';
    if ($('#play').textContent !== word) $('#play').textContent = word;
    $('#undo').disabled = !p.ops.length;
}

for (const [medium, name] of HANDS) $('#media').appendChild(h('button', { dataset: { medium }, onclick: () => choose(medium) }, name));
for (const name of Object.keys(BRUSHES)) $('#brush').appendChild(h('option', { value: name }, name));
for (const [name, { title }] of Object.entries(GALLERY)) $('#gallery').appendChild(h('option', { value: name }, title));
{
    const alone = mixer(COLOURS);
    for (const n of COLOURS) $('#pigments').appendChild(h('div.pigment', null, h('i', { style: { background: alone.color({ [n]: n === 'white' ? 1 : 0.7 }) } }), h('span', null, WORDS[n] ?? n),
        h(`input#p-${n}`, { type: 'range', min: '0', max: '1.5', step: '0.01', value: '0', oninput: (e) => { state.paint = { ...state.paint, [n]: +e.target.value }; mixed(); } })));
}
const views = segmented('#views', { painting: 'Painting', values: 'Values', squint: 'Squint', flipped: 'Flipped' }, { value: 'painting', onChange: (v) => { state.view = v; seen.hidden = v === 'painting'; dirty = true; } });

rowKeys('#layers', '.item');
rowKeys('#passages', '.item');
$('#brush').addEventListener('change',(e) => { state.brush = e.target.value; });
$('#size').addEventListener('input', (e) => { state.size = +e.target.value; $('#sizeVal').textContent = e.target.value; });
$('#load').addEventListener('input', (e) => { state.load = +e.target.value; $('#loadVal').textContent = e.target.value; });
$('#steady').addEventListener('input', (e) => { $('#steadyVal').textContent = e.target.value; });
$('#want').addEventListener('input', (e) => { const near = mixed().near(e.target.value); state.paint = { ...near.paint }; sliders(); if (near.off > 0.08) status.warn('this palette comes no nearer to that colour'); else status.set(''); });
$('#gallery').addEventListener('change', (e) => { const name = e.target.value; e.target.value = ''; if (name) watch(name); });
$('#new').addEventListener('click', () => fresh());
$('#undo').addEventListener('click', undo);
$('#redo').addEventListener('click', redo);
$('#dry').addEventListener('click', () => { state.painting.dry(); dirty = stale = true; });
$('#layer').addEventListener('click', () => { const names = state.painting.layers().map((l) => l.name); let n = names.length + 1; while (names.includes(`layer ${n}`)) n++; state.layer = `layer ${n}`; stale = true; });
$('#play').addEventListener('click', () => { const p = state.painting; if (state.playing) { state.playing = false; return; } if (p.at >= p.ops.length) p.seek(0); state.playing = p.ops.length > 0; dirty = true; });
$('#time').addEventListener('input', (e) => { state.playing = false; state.painting.seek(+e.target.value); dirty = true; });

export async function save() {
    const path = state.file ?? await pickSaveFileAsync('Painting|json', 'painting.json');
    if (!path) return;
    try { fs.writeFileSync(path, state.painting.save({ title: document.title })); state.file = path; status.ok(`saved ${baseName(path)}`); } catch (e) { status.error(e); }
}
/** A saved painting from its text. */
export const openText = (text, path = null) => busy('painting it again', async () => { const all = JSON.parse(text); await put(await openPainting(all), all.title ?? 'Painting'); state.file = path; });
$('#save').addEventListener('click', save);
$('#open').addEventListener('click', () => { const path = pickFile('Painting|json'); if (path) openText(fs.readFileSync(path, 'utf8'), path); });
$('#picture').addEventListener('click', async () => {
    const path = await pickSaveFileAsync('PNG|png', 'painting.png');
    if (!path) return;
    const im = state.painting.image();
    try { bro.image.encodePngFile(path, new Uint8Array(im.data.buffer), im.width, im.height, 4); status.ok(`saved ${baseName(path)}`); } catch (e) { status.error(e); }
});

easel.addEventListener('pointerdown', begin);
easel.addEventListener('pointermove', go);
easel.addEventListener('pointerup', end);
easel.addEventListener('pointercancel', end);
easel.addEventListener('lostpointercapture', end);
easel.addEventListener('contextmenu', (e) => e.preventDefault());
easel.addEventListener('wheel', (e) => {
    e.preventDefault();
    // Larger about the place the pointer is on.
    const r = easel.getBoundingClientRect(), was = state.zoom, x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
    state.zoom = Math.min(12, Math.max(1, was * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    const k = state.zoom / was;
    state.pan = state.zoom === 1 ? [0, 0] : [x - (x - state.pan[0]) * k, y - (y - state.pan[1]) * k];
    place();
}, { passive: false });
window.addEventListener('resize', place);
window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if ((e.ctrlKey || e.metaKey) && key === 'y') { e.preventDefault(); redo(); }
    else if ((e.ctrlKey || e.metaKey) && key === 's') { e.preventDefault(); save(); }
    else if (e.key === '[' || e.key === ']') { state.size = Math.min(140, Math.max(1, Math.round(state.size * (e.key === ']' ? 1.15 : 0.87) + (e.key === ']' ? 0.5 : -0.5)))); $('#size').value = String(state.size); $('#sizeVal').textContent = String(state.size); }
});

function frame() {
    const p = state.painting;
    if (p && !state.busy) {
        if (state.playing) {
            // A long painting is made in about half a minute, a short one a stroke at a time.
            p.seek(p.at + Math.max(1, Math.round(p.ops.length / 1800)));
            dirty = true;
            if (p.at >= p.ops.length) state.playing = false;
        }
        if (dirty) { dirty = false; draw(); }
        if (stale) { stale = false; lists(); }
        clock();
    }
    requestAnimationFrame(frame);
}

for (const id of ['load', 'steady']) $(`#${id}Val`).textContent = $(`#${id}`).value;
choose('oil');
sliders();
if (!bro.kernel?.gpu) status.error('Painting needs a graphics card, and none was found.');
else { await fresh(); requestAnimationFrame(frame); }
