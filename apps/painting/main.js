// Painting: a page, brushes of hairs and twelve pigments in the hand, and any painting watched
// being made. lib/paint does the painting; this is the easel round it.
import { $, h, clear, rowKeys } from '/lib/kit/dom.js';
import { statusLine, segmented } from '/lib/kit/ui.js';
import { menu, ask } from '/lib/kit/float.js';
import { pickFile, pickSaveFileAsync, baseName } from '/lib/kit/ml.js';
import { createPainting, openPainting } from '/lib/paint/painting.js';
import { BRUSHES, MEDIA } from '/lib/paint/brush.js';
import { tracker } from '/lib/paint/hand.js';
import { mixer, recipe } from '/lib/paint/palette.js';
import { greyed, mirrored, squinted } from '/lib/paint/look.js';
import { recentFiles } from '/lib/kit/start.js';
import { colourAt, isPicture, photoStand, PICTURES } from '/app/photo.js';
import { showTools, trialOf } from '/app/trials.js';
import { GALLERY } from '/app/gallery/index.js';

const fs = require('fs'), recent = recentFiles('painting');
const status = statusLine('#status'), page = $('#page'), seen = $('#seen'), easel = $('#easel'), ring = $('#ring');
const PAGE = { width: 1200, height: 900 }, EMPTY = ['smudge', 'blend', 'eraser', 'scrape'], WET = ['watercolour', 'ink'], FIRST = 'painting';
const TOOLS = {
    Paint: [['oil', 'Oil'], ['impasto', 'Thick oil'], ['knife', 'Knife'], ['gouache', 'Gouache'], ['watercolour', 'Watercolour'], ['ink', 'Ink wash']],
    Draw: [['pencil', 'Pencil'], ['charcoal', 'Charcoal'], ['pastel', 'Pastel'], ['pen', 'Pen'], ['marker', 'Marker']],
    Change: [['smudge', 'Smudge'], ['blend', 'Blend'], ['eraser', 'Rubber'], ['scrape', 'Scrape']],
};
const COLOURS = ['lemon', 'ochre', 'burntSienna', 'vermilion', 'rose', 'crimson', 'violet', 'ultramarine', 'phthalo', 'cerulean', 'sap', 'white'];
const capital = (s) => s[0].toUpperCase() + s.slice(1), WORDS = { burntSienna: 'Burnt sienna', sap: 'Sap green' }, wordOf = (n) => WORDS[n] ?? capital(n);
const told = (paint) => recipe(paint).replace(/burntSienna/g, 'burnt sienna').replace(/\bsap\b/g, 'sap green');
const MOD = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+';

/** What the app is doing, for its tests too. */
export const state = { painting: null, medium: 'oil', brush: 'filbert', size: 26, load: 1, paint: { ochre: 0.7, white: 0.3 }, layer: FIRST, view: 'painting', playing: false, zoom: 1, pan: [0, 0], file: null, name: 'Untitled', changed: false, busy: false, dropper: false };
let dirty = true, hand = null, held = null, used = [], mixes = {}, stale = true, space = false, alt = false, pointer = null;

// ── the page on the easel ──
const fitOf = (p) => Math.min((easel.clientWidth - 40) / p.width, (easel.clientHeight - 40) / p.height);
function place() {
    const p = state.painting;
    if (!p) return;
    const w = easel.clientWidth, t = easel.clientHeight, fit = fitOf(p) * state.zoom, x = (w - p.width * fit) / 2 + state.pan[0], y = (t - p.height * fit) / 2 + state.pan[1];
    for (const c of [page, seen]) { c.style.left = `${x}px`; c.style.top = `${y}px`; c.style.width = `${p.width * fit}px`; c.style.height = `${p.height * fit}px`; }
    $('#fit').textContent = `${Math.round(state.zoom * 100)}%`;
    circle();
}
/** Larger or smaller, about a place on the easel. */
function zoomTo(zoom, x = 0, y = 0) {
    const was = state.zoom;
    state.zoom = Math.min(12, Math.max(1, zoom));
    const k = state.zoom / was;
    state.pan = state.zoom === 1 ? [0, 0] : [x - (x - state.pan[0]) * k, y - (y - state.pan[1]) * k];
    place();
}
/** Where a pointer is on the page, in its px. */
export function onPage(e) {
    const r = page.getBoundingClientRect(), p = state.painting;
    return [(e.clientX - r.left) / r.width * p.width, (e.clientY - r.top) / r.height * p.height];
}
const dropping = () => state.dropper || alt;
/** A ring as large as the brush, where the pointer is. */
function circle() {
    const p = state.painting, shown = pointer && p && !dropping() && !space && !held?.from && !state.busy;
    ring.hidden = !shown;
    easel.classList.toggle('moving', space);
    if (!shown) return;
    const r = easel.getBoundingClientRect(), d = Math.max(5, state.size * fitOf(p) * state.zoom);
    ring.style.width = ring.style.height = `${d}px`;
    ring.style.left = `${pointer[0] - r.left - d / 2}px`; ring.style.top = `${pointer[1] - r.top - d / 2}px`;
}
const asSeen = (im) => ({ values: () => greyed(im, 5), squint: () => squinted(im), flipped: () => mirrored(im) }[state.view]?.() ?? im);
function draw() {
    const p = state.painting;
    if (!p) return;
    p.show(page);
    if (state.view === 'painting') return;
    const im = p.image(), out = asSeen(im);
    if (seen.width !== im.width || seen.height !== im.height) { seen.width = im.width; seen.height = im.height; }
    seen.getContext('2d').putImageData(out, 0, 0);
}

function called(name, file = null) {
    state.name = name; state.file = file;
    named();
}
function named() {
    $('#title').textContent = state.name;
    document.title = `${state.changed ? '• ' : ''}${state.name} · Painting`;
}
function changed(is = true) {
    if (state.changed === is) return;
    state.changed = is;
    named();
}
/** Whether what is on the easel may go: it is saved, or not wanted. */
const mayGo = () => !state.changed || confirm(`Leave “${state.name}” without saving it?`);

async function put(p, name, file = null) {
    state.painting?.destroy();
    state.painting = p;
    page.width = p.page.width; page.height = p.page.height;
    state.layer = p.layers().pop()?.name ?? FIRST;
    state.zoom = 1; state.pan = [0, 0];
    state.changed = false;
    called(name, file);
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
export const fresh = (surface = 'canvas', size = PAGE) => busy('', async () => { await put(await createPainting({ ...size, surface, palette: COLOURS }), 'Untitled'); });
export const watch = (name) => busy('Mixing the colours…', async () => {
    const { title, sheet, paint } = GALLERY[name];
    const p = await createPainting({ ...PAGE, ...sheet });
    p.plan(paint);
    await put(p, title);
    state.playing = true;
});

// ── painting ──
const options = () => ({ medium: state.medium, brush: state.brush, size: state.size, load: state.load, layer: state.layer });
function begin(e) {
    if (state.busy || !state.painting || held || e.target.closest('#zoom')) return;
    if (e.button === 1 || e.button === 2 || (space && e.button === 0)) { held = { id: e.pointerId, from: [e.clientX, e.clientY], pan: [...state.pan] }; easel.setPointerCapture(e.pointerId); circle(); return; }
    if (e.button !== 0) return;
    if (dropping()) { take(onPage(e)); return; }
    state.playing = false;
    if (state.view !== 'painting') views.value = state.view = 'painting', seen.hidden = true;
    const track = tracker({ steady: +$('#steady').value });
    try { hand = { id: e.pointerId, live: state.painting.live(EMPTY.includes(state.medium) ? {} : state.paint, options()), track }; } catch (err) { hand = null; status.error(err); return; }
    held = { id: e.pointerId };
    easel.setPointerCapture(e.pointerId);
    $('#hint').hidden = true;
    go(e);
    if (!EMPTY.includes(state.medium)) remember();
}
function go(e) {
    pointer = [e.clientX, e.clientY];
    circle();
    if (!held || held.id !== e.pointerId) return;
    if (held.from) { state.pan = [held.pan[0] + e.clientX - held.from[0], held.pan[1] + e.clientY - held.from[1]]; place(); return; }
    const all = e.type === 'pointermove' && e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    for (const c of all.length ? all : [e]) hand.live.add(hand.track.add(c, ...onPage(c)));
    dirty = true;
}
function end(e) {
    if (!held || held.id !== e.pointerId) return;
    held = null;
    circle();
    if (!hand) return;
    const live = hand.live;
    hand = null;
    live.end();
    // Water goes on moving when the brush is up.
    if (WET.includes(state.medium)) state.painting.flow(45);
    dirty = stale = true;
    changed();
}
const TIME = ['flow', 'dry', 'tack'];
/** The last stroke taken back, and the time that passed after it. */
export function undo() {
    const p = state.painting;
    if (!p.ops.length || hand) return;
    state.playing = false;
    while (p.ops.length) { const last = p.ops[p.ops.length - 1]; p.undo(); if (!TIME.includes(last.do)) break; }
    dirty = stale = true;
    changed();
}
export function redo() {
    const p = state.painting;
    if (hand || !p.redo()) return;
    while (TIME.includes(p.next?.do)) p.redo();
    dirty = stale = true;
    changed();
}

// ── colour ──
const trial = trialOf($('#trial'), COLOURS);
function tried() { trial.show({ medium: state.medium, brush: state.brush, size: state.size, load: state.load, paint: state.paint }); }
function mixed() {
    const wet = WET.includes(state.medium), mix = mixes[wet] ??= mixer(COLOURS, { body: !wet });
    state.paint = Object.fromEntries(Object.entries(state.paint).filter(([n, v]) => v > 0 && COLOURS.includes(n)));
    const color = mix.color(state.paint);
    $('#swatch').style.background = $('#want').value = color;
    $('#recipe').textContent = told(state.paint);
    tried();
    return mix;
}
function sliders() { for (const n of COLOURS) $(`#p-${n}`).value = String(state.paint[n] ?? 0); mixed(); }
/** The nearest mixture to a colour, put on the brush. */
function match(color) {
    const near = mixed().near(color);
    state.paint = { ...near.paint };
    sliders();
    if (near.off > 0.08) status.set('The nearest these pigments come to that colour'); else status.set('');
}
/** The colour of the painting at a place on it. */
function take([x, y]) {
    const im = state.painting.image(), k = im.width / state.painting.width, color = colourAt(im, x * k, y * k);
    drop(false);
    if (color) match(color);
}
function drop(is) { state.dropper = is; $('#dropper').classList.toggle('active', is); circle(); }
/** The colours painted with, to take up again. */
function remember() {
    const color = $('#swatch').style.background, paint = { ...state.paint }, key = JSON.stringify(paint);
    if (used[0]?.key === key) return;
    used = [{ key, color, paint }, ...used.filter((u) => u.key !== key)].slice(0, 16);
    const box = clear($('#used'));
    for (const u of used) box.appendChild(h('button', { title: told(u.paint), 'aria-label': told(u.paint), style: { background: u.color }, onclick: () => { state.paint = { ...u.paint }; sliders(); } }));
}

// ── what is beside the page ──
function sized(size) {
    state.size = Math.min(140, Math.max(1, size));
    $('#size').value = String(state.size); $('#sizeVal').textContent = String(state.size);
    circle(); tried();
}
function choose(medium) {
    state.medium = medium;
    state.brush = MEDIA[medium].brush;
    $('#brush').value = state.brush;
    for (const b of $('#media').querySelectorAll('button')) { const is = b.dataset.medium === medium; b.classList.toggle('active', is); b.setAttribute('aria-pressed', String(is)); }
    sized(MEDIA[medium].size);
    mixed();
}
const EYE = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1.5 10C4 5.5 7 4 10 4s6 1.500 8.500 6C16 14.500 13 16 10 16s-6-1.500-8.500-6z"/>', OPEN = `${EYE}<circle cx="10" cy="10" r="2.700"/></svg>`, SHUT = `${EYE}<path d="M3 17 17 3"/></svg>`;
function lists() {
    const p = state.painting, layers = clear($('#layers')), passages = clear($('#passages')), all = p.layers(), steps = p.passages();
    if (!all.some((l) => l.name === state.layer)) all.push({ name: state.layer, strokes: 0, hidden: false });
    for (const l of all.reverse()) {
        const word = l.name === FIRST ? 'Layer 1' : capital(l.name), eye = h('button', { title: l.hidden ? 'Show' : 'Hide', 'aria-label': `${l.hidden ? 'Show' : 'Hide'} ${word}`, onclick: (e) => { e.stopPropagation(); state.playing = false; p.hide(l.name, !l.hidden); dirty = stale = true; changed(); } });
        eye.innerHTML = l.hidden ? SHUT : OPEN;
        layers.appendChild(h('div.item', { class: `${l.name === state.layer ? 'on' : ''} ${l.hidden ? 'off' : ''}`, dataset: { layer: l.name }, onclick: () => { state.layer = l.name; stale = true; } }, h('span', null, word), eye));
    }
    $('#steps').hidden = !steps.length;
    for (const g of steps) passages.appendChild(h('div.item', { dataset: { from: String(g.from) }, onclick: () => { state.playing = false; p.seek(g.from + g.strokes); dirty = true; } }, h('span', null, capital(g.name || 'Strokes'))));
    $('#undo').disabled = !p.ops.length;
    $('#redo').disabled = !p.next;
    // (It keeps its place, or the page would move at the first stroke.)
    $('#replay').inert = !p.ops.length;
    $('#hint').hidden = p.ops.length > 0;
    place();
}
function clock() {
    const p = state.painting, time = $('#time'), n = p.ops.length, text = p.at < n ? `${p.at} of ${n} strokes` : `${n} stroke${n === 1 ? '' : 's'}`;
    if (time.max !== String(n)) time.max = String(n);
    if (document.activeElement !== time || state.playing) time.value = String(p.at);
    if ($('#where').textContent !== text) $('#where').textContent = text;
    const word = state.playing ? '❚❚ Pause' : '▶ Replay';
    if ($('#play').textContent !== word) $('#play').textContent = word;
}

const tiles = [];
for (const [kind, list] of Object.entries(TOOLS)) {
    $('#media').appendChild(h('h2', null, kind));
    for (const [medium, name] of list) {
        const canvas = h('canvas');
        tiles.push([medium, canvas]);
        $('#media').appendChild(h('button', { dataset: { medium }, onclick: () => choose(medium) }, canvas, name));
    }
}
for (const name of Object.keys(BRUSHES)) $('#brush').appendChild(h('option', { value: name }, capital(name)));
{
    const alone = mixer(COLOURS);
    for (const n of COLOURS) {
        const neat = alone.color({ [n]: n === 'white' ? 1 : 0.7 }), tint = n === 'white' ? neat : alone.color({ [n]: 0.35, white: 0.35 });
        $('#pigments').appendChild(h('label.pigment', null, h('i', { style: { background: `linear-gradient(90deg, ${neat} 50%, ${tint} 50%)` } }), h('span', null, wordOf(n)),
            h(`input#p-${n}`, { type: 'range', min: '0', max: '1.5', step: '0.01', value: '0', oninput: (e) => { state.paint = { ...state.paint, [n]: +e.target.value }; mixed(); } })));
    }
}
const views = segmented('#views', { painting: 'Normal', values: 'Values', squint: 'Squint', flipped: 'Mirror' }, { value: 'painting', title: (v) => ({ painting: 'As it is', values: 'Five greys: where it is light and dark', squint: 'Blurred, as with half shut eyes', flipped: 'Left for right' }[v]), onChange: (v) => { state.view = v; seen.hidden = v === 'painting'; dirty = true; photo.draw(); } });
/** A photo to paint from. Its colours are taken as they are, also from its values or its mirror image. */
export const photo = photoStand($('#photo'), {
    take: (color) => { drop(false); match(color); },
    seen: (im, own) => (own ? (state.view === 'flipped' ? mirrored(im) : im) : asSeen(im)),
    changed: () => { $('#from-photo').classList.toggle('active', !!photo.path); photo.place(); place(); },
});
function photograph() {
    if (photo.path) { photo.close(); return; }
    const path = pickFile(`Picture|${PICTURES}`);
    if (path) try { photo.open(path); } catch (e) { status.error(e); }
}

// ── files ──
export async function save(as = false) {
    const path = (!as && state.file) || await pickSaveFileAsync('Painting|json', `${state.name}.json`);
    if (!path) return;
    const name = baseName(path).replace(/\.json$/i, '');
    try { fs.writeFileSync(path, state.painting.save({ title: name, ...(photo.path ? { photo: photo.path } : {}) })); state.changed = false; called(name, path); recent.add(path); status.ok(`Saved as ${baseName(path)}`); } catch (e) { status.error(e); }
}
/** A saved painting from its text. */
export const openText = (text, path = null) => busy('Painting it again…', async () => {
    const { photo: beside, ...all } = JSON.parse(text);
    await put(await openPainting(all), path ? baseName(path).replace(/\.json$/i, '') : all.title ?? 'Untitled', path);
    if (path) recent.add(path);
    // The photo it was painted from, if that is still there.
    photo.close();
    if (beside && fs.existsSync(beside)) try { photo.open(beside); } catch { /* the painting is there without it */ }
});
function open() {
    if (!mayGo()) return;
    const path = pickFile('Painting|json');
    if (path) openPath(path);
}
function openPath(path) {
    let text;
    try { text = fs.readFileSync(path, 'utf8'); } catch (e) { status.error(e); return; }
    openText(text, path);
}
async function picture() {
    const path = await pickSaveFileAsync('PNG|png', `${state.name}.png`);
    if (!path) return;
    const im = state.painting.image();
    try { bro.image.encodePngFile(path, new Uint8Array(im.data.buffer), im.width, im.height, 4); status.ok(`Exported ${baseName(path)}`); } catch (e) { status.error(e); }
}
const SHAPES = { landscape: [1200, 900], portrait: [900, 1200], square: [1000, 1000], wide: [1440, 810] };
async function begun() {
    if (!mayGo()) return;
    const o = await ask('New painting', [
        { name: 'surface', label: 'On', kind: 'choice', value: 'canvas', choices: [['canvas', 'Canvas'], ['paper', 'Paper'], ['board', 'Board']] },
        { name: 'shape', label: 'Shape', kind: 'choice', value: 'landscape', choices: [['landscape', 'Landscape'], ['portrait', 'Portrait'], ['square', 'Square'], ['wide', 'Wide']] },
    ], 'Create');
    if (o) { const [width, height] = SHAPES[o.shape]; fresh(o.surface, { width, height }); }
}
/** The paintings that come with the app, to be watched. */
function shelf() {
    const back = document.activeElement, box = h('div#shelf', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Gallery' }), shut = () => { box.remove(); back?.focus?.(); };
    const rows = h('div.rows', null, Object.entries(GALLERY).map(([name, { title }]) => h('button', { dataset: { painting: name }, onclick: () => { shut(); if (mayGo()) watch(name); } }, h('img', { src: `/app/gallery/small/${name}.jpg`, alt: '' }), title)));
    box.append(h('div', null, h('header', null, h('b', null, 'Watch one being painted'), h('button', { onclick: shut, 'aria-label': 'Close' }, '✕')), rows));
    box.addEventListener('mousedown', (e) => { if (e.target === box) shut(); });
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } });
    document.body.append(box);
    rows.querySelector('button').focus();
}
const lastOnes = () => recent.files.filter((f) => f !== state.file).map((f) => ({ title: baseName(f).replace(/\.json$/i, ''), run: () => { if (mayGo()) openPath(f); } }));
$('#file').addEventListener('click', () => menu($('#file'), [
    { title: 'New…', key: `${MOD}N`, run: begun }, { title: 'Open…', key: `${MOD}O`, run: open }, ...(lastOnes().length ? [{ title: 'Open recent', more: lastOnes() }] : []), null,
    { title: 'Save', key: `${MOD}S`, run: () => save() }, { title: 'Save as…', run: () => save(true) }, { title: 'Export picture…', key: `${MOD}E`, run: picture },
]));
$('#gallery').addEventListener('click', shelf);
$('#picture').addEventListener('click', picture);
$('#from-photo').addEventListener('click', photograph);
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
    const path = [...(e.dataTransfer?.files ?? [])].map((f) => f.path).find(Boolean);
    if (!path) return;
    e.preventDefault();
    if (isPicture(path)) try { photo.open(path); } catch (err) { status.error(err); }
    else if (mayGo()) openPath(path);
});
window.addEventListener('beforeunload', (e) => { if (!mayGo()) e.preventDefault(); });

rowKeys('#layers', '.item');
rowKeys('#passages', '.item');
$('#brush').addEventListener('change', (e) => { state.brush = e.target.value; tried(); });
$('#size').addEventListener('input', (e) => sized(+e.target.value));
$('#load').addEventListener('input', (e) => { state.load = +e.target.value; $('#loadVal').textContent = percent(e.target); tried(); });
$('#steady').addEventListener('input', (e) => { $('#steadyVal').textContent = percent(e.target); });
$('#want').addEventListener('input', (e) => match(e.target.value));
$('#dropper').addEventListener('click', () => drop(!state.dropper));
$('#undo').addEventListener('click', undo);
$('#redo').addEventListener('click', redo);
$('#dry').addEventListener('click', () => { state.painting.dry(); dirty = stale = true; changed(); status.ok('Dry'); });
$('#layer').addEventListener('click', () => { const names = state.painting.layers().map((l) => l.name); let n = names.length + 1; while (names.includes(`layer ${n}`)) n++; state.layer = `layer ${n}`; stale = true; });
$('#play').addEventListener('click', () => { const p = state.painting; if (state.playing) { state.playing = false; return; } if (p.at >= p.ops.length) p.seek(0); state.playing = p.ops.length > 0; dirty = true; });
$('#time').addEventListener('input', (e) => { state.playing = false; state.painting.seek(+e.target.value); dirty = true; });
$('#fit').addEventListener('click', () => zoomTo(1));
for (const b of $('#zoom').querySelectorAll('[data-by]')) b.addEventListener('click', () => zoomTo(state.zoom * (b.dataset.by > 0 ? 1.5 : 1 / 1.5)));

easel.addEventListener('pointerdown', begin);
easel.addEventListener('pointermove', go);
easel.addEventListener('pointerup', end);
easel.addEventListener('pointercancel', end);
easel.addEventListener('lostpointercapture', end);
easel.addEventListener('pointerleave', () => { if (!held) { pointer = null; circle(); } });
easel.addEventListener('contextmenu', (e) => e.preventDefault());
easel.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = easel.getBoundingClientRect();
    zoomTo(state.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
}, { passive: false });
window.addEventListener('resize', () => { photo.place(); place(); });
const typing = (e) => e.target.matches?.('input:not([type=range]), select, textarea') || document.querySelector('#dialog, #shelf');
const KEYS = { z: (e) => (e.shiftKey ? redo() : undo()), y: redo, s: (e) => save(e.shiftKey), o: open, n: begun, e: picture };
window.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if (e.key === 'Alt') { alt = true; circle(); return; }
    if (typing(e)) return;
    if (e.ctrlKey || e.metaKey) { if (KEYS[key]) { e.preventDefault(); KEYS[key](e); } return; }
    if (e.key === ' ' && !e.target.closest?.('button')) { e.preventDefault(); space = true; circle(); }
    else if (e.key === 'Escape') drop(false);
    else if (e.key === '0') zoomTo(1);
    else if (e.key === '[' || e.key === ']') sized(Math.round(state.size * (e.key === ']' ? 1.15 : 0.87) + (e.key === ']' ? 0.5 : -0.5)));
});
window.addEventListener('keyup', (e) => { if (e.key === ' ') space = false; if (e.key === 'Alt') alt = false; circle(); });
window.addEventListener('blur', () => { space = alt = false; circle(); });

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

function percent(input) { return `${Math.round(+input.value * 100)}%`; }
for (const id of ['load', 'steady']) $(`#${id}Val`).textContent = percent($(`#${id}`));
if (!bro.kernel?.gpu) status.error('Painting needs a graphics card, and none was found.');
else {
    choose('oil');
    sliders();
    await fresh();
    requestAnimationFrame(frame);
    showTools(tiles, COLOURS);
}
