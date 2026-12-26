// main.js — a sketchbook in which every page has been begun by somebody: one line, and the rest is yours. The back of each leaf is bare.
// Drawing is lib/paint on toned paper: follow.js makes a line of what the pointer says, painting.js keeps what was done, so that it can be taken back or watched again.
import { createPainting, openPainting } from '/lib/paint/painting.js';
import { follower, showTip } from '/lib/paint/follow.js';
import { outfit } from '/lib/paint/brush.js';
import { begun } from '/app/begun.js';
import { DRAWN, PALETTE, TOOLS, WAYS } from '/app/tools.js';

const fs = require('fs'), $ = (s) => document.querySelector(s), W = 960, H = 700, PAGES = 40, HOME = `${bro.app.dataDir}/book`;
const PAPERS = ['#c0ad90', '#a7b0ad', '#c4a89a', '#a9ab8e', '#b3aeb4'];
const canvas = $('#page'), tipCanvas = $('#tip'), tip = tipCanvas.getContext('2d');
const state = { n: 0, painting: null, tool: 'black', side: {}, busy: false, watching: null, wet: 0, dirty: false, zoom: 1, frames: [] };
let hand = null, k = 1;

const leafOf = (n) => (n % 2 ? `back of ${(n + 1) / 2}` : `page ${n / 2 + 1}`), fileOf = (n) => `${HOME}/${n}.json`;
const mine = () => state.painting?.ops.filter((o) => o.layer !== 'begun').length ?? 0;
const toolNow = (e) => { const t = TOOLS[state.tool], side = !!state.side[state.tool] !== !!e?.shiftKey; return { ...t, how: side ? t.side : t.point }; };

/** The sheet of page `n`: as it was left, or with what somebody began on it. */
async function sheet(n) {
    const color = PAPERS[(n >> 1) % PAPERS.length], much = { scale: k, keeps: 2, every: 90 };
    try { if (fs.existsSync(fileOf(n))) return await openPainting(fs.readFileSync(fileOf(n), 'utf8'), much); } catch (e) { console.error(`page ${n} could not be read: ${e}`); fs.renameSync(fileOf(n), `${fileOf(n)}.unread`); }
    const p = await createPainting({ width: W, height: H, surface: 'velvet', color, seed: n + 1, palette: PALETTE, ...much });
    if (n % 2 === 0) { const { line, tool, corners } = begun(n / 2, { width: W, height: H }), t = TOOLS[tool]; p.use({ layer: 'begun' }).brush(line, t.paint, { ...t.point, manner: { like: 'stroke', tremor: 0.35, wander: 2, press: [0.6, 0.85, 0.35] }, corners, layer: 'begun' }); p.use({ layer: 'mine' }); }
    return p;
}
function save() {
    const p = state.painting;
    if (!p || !state.changed) return;
    state.changed = false;
    fs.mkdirSync(HOME, { recursive: true });
    if (mine()) fs.writeFileSync(fileOf(state.n), p.save()); else if (fs.existsSync(fileOf(state.n))) fs.unlinkSync(fileOf(state.n));
    fs.writeFileSync(`${HOME}/open.json`, JSON.stringify({ n: state.n }));
}
/** Another page: the leaf turns over from the one side or the other, and what is under it is there already. */
async function turn(to) {
    if (state.busy || to === state.n && state.painting || to < 0 || to >= PAGES) return;
    state.busy = true;
    lift(); stop(); settle(); save();
    const old = state.painting, on = to > state.n, leaf = $('#leaf'), was = $('#was');
    if (old) { const im = old.image(); was.width = im.width; was.height = im.height; was.getContext('2d').putImageData(im, 0, 0); leaf.hidden = false; leaf.style.transform = 'none'; old.destroy(); state.painting = null; }
    try {
        state.n = to; state.painting = await sheet(to); state.changed = false; state.wet = 0;
        canvas.width = state.painting.page.width; canvas.height = state.painting.page.height;
        state.painting.show(canvas); words();
        fs.mkdirSync(HOME, { recursive: true }); fs.writeFileSync(`${HOME}/open.json`, JSON.stringify({ n: to }));
        if (old) await leaf.animate(on ? [{ transform: 'rotateY(0deg)', filter: 'brightness(1)' }, { transform: 'rotateY(-60deg)', filter: 'brightness(.72)', offset: 0.6 }, { transform: 'rotateY(-92deg)', filter: 'brightness(.5)' }] : [{ transform: 'translateX(0)', opacity: 1 }, { transform: 'translateX(26px)', opacity: 0 }], { duration: on ? 420 : 220, easing: 'ease-in' }).finished;
    } finally { leaf.hidden = true; state.busy = false; }
}
/** What the words and the buttons say. */
function words() {
    const some = mine() > 0;
    $('#where').textContent = leafOf(state.n); $('#back').disabled = state.n === 0; $('#on').disabled = state.n === PAGES - 1;
    $('#undo').disabled = !some; $('#watch').disabled = !some; $('#watch').textContent = state.watching ? 'Stop' : 'Watch it drawn';
    $('#word').textContent = state.n % 2 ? 'Nobody has been here.' : 'Somebody began. Go on.'; $('#word').classList.toggle('gone', some || !!hand || !!state.watching);
}

// ── drawing ──
const onPage = (e) => { const r = tipCanvas.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
function down(e) {
    if (state.busy || hand || e.button !== 0) return;
    e.preventDefault(); stop();
    const t = toolNow(e), fit = outfit(t.how), size = fit.size;
    hand = { id: e.pointerId, t, live: state.painting.live(t.paint, { ...t.how, layer: `${state.tool}${t.how === t.side ? ' side' : ''}` }), line: follower({ steady: 0.45, weight: t.how === t.side && !t.wet && t.shown ? 0.42 : 1, seed: state.painting.ops.length + 1 }), look: { width: size * (t.wet ? 0.8 : 0.9), point: fit.b.point, color: t.shown ?? '#fff', alpha: t.shown ? (t.wet ? 0.3 : t.how === t.side ? 0.45 : 0.85) : 0, k } };
    tipCanvas.setPointerCapture(e.pointerId);
    $('#word').classList.add('gone');
    move(e);
}
function move(e) {
    if (!hand || e.pointerId !== hand.id) return;
    const all = e.type === 'pointermove' ? e.getCoalescedEvents() : [];
    for (const c of all.length ? all : [e]) lay(hand.line.add(c, ...onPage(c)));
    hand.ahead = e.getPredictedEvents?.().slice(0, 2).map((q) => { const [x, y] = onPage(q); return { x, y }; });
    hand.told ??= performance.now();
    state.dirty = true;
}
const lay = (points) => { if (points.length) { hand.live.add(points); state.dirty = true; } };
function lift(e) {
    if (!hand || (e && e.pointerId !== hand.id)) return;
    lay(hand.line.lift(e?.type === 'pointerup' ? e : null, ...(e?.type === 'pointerup' ? onPage(e) : [])));
    hand.live.end();
    if (hand.t.wet) state.wet = 100;
    hand = null; showTip(tip, []); state.dirty = state.changed = true;
    clearTimeout(state.later); state.later = setTimeout(save, 1500);
    words();
}
/** The water left on the page goes where it was going, at once. */
function settle() { if (state.wet > 0) { state.painting.seep(state.wet); state.wet = 0; state.dirty = true; } }
function undo() {
    const p = state.painting;
    if (state.busy || hand || !mine()) return;
    stop(); state.wet = 0;
    while (p.ops.length && p.ops[p.ops.length - 1].do === 'flow') p.undo();
    p.undo(); state.changed = state.dirty = true; words();
    clearTimeout(state.later); state.later = setTimeout(save, 1500);
}
function redo() { const p = state.painting; if (state.busy || hand || !p.redo()) return; while (p.next?.do === 'flow') p.redo(); state.changed = state.dirty = true; words(); }

// ── seeing it drawn ──
function watch(seconds = null) {
    if (state.busy || hand || !mine()) return;
    settle();
    const p = state.painting, show = p.watch(p.ops.findIndex((o) => o.layer !== 'begun')), far = show.left;
    state.watching = { show, pace: far / ((seconds ?? Math.min(24, 4 + far / 2600)) * 60) }; state.dirty = true; words();
}
function stop() { if (!state.watching) return; state.watching = null; state.painting.seek(Infinity); state.dirty = true; words(); showHeld(state.tool, state.side); }

async function keep() {
    if (state.busy) return;
    settle();
    const { pickSaveFileAsync } = await import('/lib/kit/index.js'), path = await pickSaveFileAsync('PNG|png', `${leafOf(state.n)}.png`);
    if (path) picture(path);
}
function picture(path) { const im = state.painting.image(); bro.image.encodePngFile(path, new Uint8Array(im.data.buffer), im.width, im.height, 4); }

function pick(name, side = null) {
    if (side === null && name === state.tool) state.side[name] = !state.side[name]; else if (side !== null) state.side[name] = side;
    state.tool = name;
    showHeld(name, state.side);
}
/** The tools as they lie, `name` taken up. */
function showHeld(name, sides) {
    for (const b of document.querySelectorAll('#tools button')) { const own = b.dataset.tool, is = own === name, side = !!sides[own]; b.setAttribute('aria-checked', is); b.classList.toggle('side', side); b.querySelector('span').textContent = is ? `${TOOLS[own].name}, ${WAYS[own][+side]}` : TOOLS[own].name; b.title = is ? `Again: ${WAYS[own][+!side]}` : `${TOOLS[own].name} (${TOOLS[own].key})`; }
}
function place() {
    const zoom = Math.max(0.4, Math.min((innerWidth - 300) / W, (innerHeight - 124) / H)), w = Math.round(W * zoom), h = Math.round(H * zoom), x = Math.max(34, Math.round((innerWidth - w - 226) / 2)), y = Math.round((innerHeight - h - 56) / 2);
    const at = (s, o) => { for (const [n, v] of Object.entries(o)) $(s).style[n] = `${v}px`; };
    at('#book', { left: x, top: y, width: w, height: h }); at('#tools', { left: x + w + 6, top: y, height: h }); at('footer', { left: x, top: y + h + 16, width: w });
    return zoom;
}
function frame(t) {
    requestAnimationFrame(frame);
    const p = state.painting;
    if (!p || state.busy) return;
    if (hand) { lay(hand.line.on(t)); showTip(tip, hand.look.alpha ? hand.line.tip(hand.ahead ?? []) : [], hand.look); }
    else if (state.wet > 0) { p.seep(5); state.wet -= 5; state.dirty = true; }
    if (state.watching) {
        const w = state.watching; state.dirty = true;
        if (w.show.on(w.pace) === false) stop();
        else { const [tool, side] = (p.ops[p.at]?.layer ?? '').split(' '); if (TOOLS[tool] && w.held !== tool + side) { w.held = tool + side; showHeld(tool, { [tool]: !!side }); } }
    }
    if (state.dirty) { state.dirty = false; p.show(canvas); }
}

for (const [name, t] of Object.entries(TOOLS)) { const b = document.createElement('button'); b.dataset.tool = name; b.setAttribute('role', 'radio'); b.innerHTML = `<svg viewBox="0 0 230 56" aria-hidden="true">${DRAWN[name]}</svg><span>${t.name}</span>`; b.onclick = () => pick(name); $('#tools').append(b); }
// (A stroke may begin beside the sheet: a sky is laid in from past the edge.)
document.body.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) down(e); });tipCanvas.addEventListener('pointermove', move); tipCanvas.addEventListener('pointerup', lift); tipCanvas.addEventListener('pointercancel', lift); tipCanvas.addEventListener('lostpointercapture', lift);
$('#on').onclick = () => turn(state.n + 1); $('#back').onclick = () => turn(state.n - 1); $('#undo').onclick = undo; $('#watch').onclick = () => (state.watching ? stop() : watch()); $('#keep').onclick = keep;
addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase(), tool = Object.entries(TOOLS).find(([, t]) => t.key === key);
    if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); } else if (mod && key === 'y') { e.preventDefault(); redo(); }
    else if (mod) { /* the system's */ }
    else if (tool) pick(tool[0]);
    else if (key === 'arrowright') turn(state.n + 1); else if (key === 'arrowleft') turn(state.n - 1);
    else if (key === 's') keep();
    else if (key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (state.watching) stop(); else watch(); }
    else if (key === 'escape') stop();
});
addEventListener('resize', place); addEventListener('pagehide', () => { lift(); settle(); save(); });

if (!bro.kernel?.gpu) $('#word').textContent = 'This book needs a graphics card, and none was found.';
else {
    // (The sheet is drawn as fine as the screen shows it, up to where a card's memory is better kept.)
    k = Math.min(1.75, Math.max(1, place() * devicePixelRatio));
    tipCanvas.width = Math.round(W * k); tipCanvas.height = Math.round(H * k);
    pick('black', false);
    let n = 0; try { n = JSON.parse(fs.readFileSync(`${HOME}/open.json`, 'utf8')).n | 0; } catch { /* a new book */ }
    await turn(Math.min(PAGES - 1, Math.max(0, n)));
    requestAnimationFrame(frame);
}
globalThis.book = { state, turn, pick, undo, redo, watch, stop, settle, picture, onPage, get ready() { return !!state.painting && !state.busy; }, get drawing() { return !!hand; } };
