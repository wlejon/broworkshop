// Fresh Eyes: one thing at a time fills the window, what it was made for above it,
// and a click on a star under it says how well it does that and brings the next.
// Versions of one thing come together, each with its own stars (set.js).
// core.js says what is next, store.js keeps the answers on the server.
import { h, ids, clear, rowKeys } from "/lib/kit/dom.js";
import { boot } from "/lib/kit/app.js";
import { store } from "/app/store.js";
import { queue, said } from "/app/core.js";
import { imageView, clipView, modelView, appView } from "/app/views.js";
import { setOf } from "/app/set.js";
import { version } from "/app/apps.js";
import { createShelf } from "/app/shelf.js";
import { installer } from "/app/installed.js";
import { shelf as offered } from "/app/place.js";

boot();
const LOOK_AGAIN = 15000, MOVE_ON = 350, SHELF_AGAIN = 3000;
const el = ids('start', 'people', 'name', 'begin', 'where', 'said', 'server', 'watch', 'brief', 'stage', 'bar', 'transport', 'play', 'line', 'head', 'slow',
    'ask', 'steps', 'back', 'hint', 'skip', 'left', 'who', 'idle', 'again', 'shelf', 'apps');
const HINTS = {
    image: 'Scroll to zoom in. Click any spot to say something about it.',
    clip: 'Scroll to zoom in. Click any spot to say something about it.',
    model: 'Drag to turn it, scroll to get closer. Click any spot to say something about it.',
    app: 'Take as long as you like. Ctrl+Alt+Escape gives you the keyboard back.',
};

/** `trail` is every card shown, `at` the one on the page; `set` is what holds the views when they are several. */
export const app = { store, person: '', trail: [], at: -1, set: null, views: [], playing: true, slow: false, since: 0 };
const show = (section) => { for (const s of [el.start, el.watch, el.idle, el.shelf]) s.hidden = s !== section; el.apps.textContent = section === el.shelf ? '\u2039 Back' : 'Apps'; };
const card = () => app.trail[app.at];
/** The thing the person is at: the only one, or the large one of a set. */
const one = () => (app.set ? app.set.large : app.views[0]) || null;
const itemOf = (id) => store.brief(card().brief).items.find((i) => i.id === id);

// --- who is looking -----------------------------------------------------------------

async function load() {
    try { await store.load(); el.where.hidden = true; return true; }
    catch (e) { el.said.textContent = store.host ? 'Nothing answers at' : 'Where do things come from?'; el.where.hidden = false; return false; }
}

export async function showStart() {
    clearStage();
    show(el.start);
    await load();
    clear(el.people);
    for (const p of store.people()) el.people.appendChild(h('button', { onclick: () => { el.name.value = p; begin(); } }, p));
    el.name.focus();
}

export async function begin() {
    app.person = el.name.value.trim();
    if (!app.person || !await load()) return showStart();
    store.prefs.set({ person: app.person });
    app.trail = []; app.at = -1;
    el.who.textContent = 'Not ' + app.person + '?';
    return forward();
}

// --- going through things --------------------------------------------------------------

const key = (c) => c.items.join();
const ahead = () => { const been = new Set(app.trail.map(key)); return queue(store.briefs, store.answers, app.person).filter((c) => !been.has(key(c))); };

/** On to the next card: one gone back from, else a new one, else there is nothing more. */
export async function forward() {
    if (app.at + 1 >= app.trail.length) {
        const [next] = ahead();
        if (!next) { clearStage(); app.at = app.trail.length; el.again.hidden = !app.at; return show(el.idle); }
        app.trail.push(next);
    }
    ++app.at;
    return draw();
}

export async function back() {
    if (app.set && app.set.large) return app.set.shrink();
    if (app.at <= 0) return;
    --app.at;
    return draw();
}

/** Leaves the thing without stars; one that has some keeps them. */
export async function skip() {
    const known = said(store.answers, app.person);
    for (const id of card().items) if (!known.has(id)) await tell(id, { pass: true });
    return forward();
}

/** An answer about an app says which version of it was tried. */
function tell(id, what) {
    const tried = version(itemOf(id).app);
    return store.add({ brief: card().brief, person: app.person, items: [id], seconds: Math.round((Date.now() - app.since) / 1000), ...(tried ? { version: tried } : {}), ...what });
}

// --- the page --------------------------------------------------------------------------

let drawing = 0;

/** The card on the page. What was there stays until this is ready to be seen. */
export async function draw() {
    const turn = ++drawing, c = card(), brief = store.brief(c.brief), alone = c.items.length === 1;
    closeNote();
    let views;
    try {
        views = await Promise.all(c.items.map((i) => makeView(brief, itemOf(i), (v, e) => { if (app.set && !app.set.ready(v)) app.set.enlarge(v); else if (e.clientX || e.clientY) openNote(v, e); })));
    } catch (e) {
        if (turn === drawing) { clearStage(); show(el.watch); el.hint.textContent = 'This one could not be shown: ' + e.message; }
        return;
    }
    if (turn !== drawing) { for (const v of views) v.dispose(); return; }
    clearStage();
    app.views = views;
    app.since = Date.now();
    el.brief.textContent = brief.purpose;
    el.transport.hidden = brief.kind !== 'clip';
    clear(el.ask);
    if (alone) {
        el.stage.appendChild(views[0].el);
        for (const m of brief.measures) el.ask.appendChild(starsOf(c.items[0], m));
        if (brief.kind === 'app') el.ask.appendChild(h('input#say', { placeholder: 'Anything to say about it? Type it and press Enter', maxLength: 400, onkeydown: (e) => { if (e.key === 'Enter') sayAboutApp(e.currentTarget); } }));
    } else {
        app.set = setOf(views.map((v) => ({ view: v, stars: brief.measures.map((m) => starsOf(v.item.id, m)), rated: () => said(store.answers, app.person).has(v.item.id) })), () => { closeNote(); steps(); });
        el.stage.appendChild(app.set.el);
    }
    show(el.watch);
    steps();
    fit();
    for (const v of views) if (v.shown) await v.shown();
    setSlow(false);
    app.playing = true; el.play.textContent = 'Pause';
    // The next one's files come while this is looked at.
    const next = app.trail[app.at + 1] || ahead()[0];
    if (next && turn === drawing && store.brief(next.brief).kind !== 'app') for (const i of next.items) store.file(store.brief(next.brief).items.find((x) => x.id === i)).catch(() => {});
}

async function makeView(brief, item, click) {
    if (brief.kind === 'app') return Object.assign(appView(item, app.person), { item });
    const file = await store.file(item), make = { image: imageView, clip: clipView, model: modelView }[brief.kind];
    const view = await make(file, (e) => click(view, e));
    return Object.assign(view, { item });
}

function clearStage() {
    closeNote();
    for (const v of app.views) v.dispose();
    app.views = [];
    if (app.set) app.set.dispose();
    app.set = null;
    clear(el.stage);
}

/** What the buttons under the stars say now. */
function steps() {
    const known = said(store.answers, app.person), c = card(), rated = c.items.every((id) => known.has(id)), large = app.set && app.set.large;
    el.back.textContent = large ? '\u2039 All of them' : '\u2039 Back';
    el.back.disabled = !large && app.at <= 0;
    el.skip.textContent = app.set || rated ? 'Next \u203a' : 'Skip \u203a';
    el.skip.classList.toggle('primary', !!app.set && rated);
    el.hint.textContent = app.set && !large ? 'Scroll on one to make it larger, or click it.' : HINTS[store.brief(c.brief).kind];
    // Of several clips, the large one is heard.
    for (const v of app.views) if (v.video) v.video.muted = !!app.set && v !== large;
    const n = ahead().length + app.trail.length - app.at - 1;
    el.left.textContent = n ? n + ' more' : 'The last one for now';
}

/** Five stars and what they say. Alone, a click brings the next thing; in a set it only counts. */
function starsOf(id, measure) {
    const now = () => ((said(store.answers, app.person).get(id) || {}).values || {})[measure.key] || 0;
    const word = h('div.word'), stars = [1, 2, 3, 4, 5].map((n) => h('div.star', {
        'aria-label': n + (n === 1 ? ' star: ' : ' stars: ') + measure.words[n - 1],
        onmouseenter: () => paint(n), onmouseleave: () => paint(0), onclick: () => rate(id, measure.key, n),
    }, '\u2605'));
    const paint = (over) => {
        const n = over || now();
        stars.forEach((s, i) => s.classList.toggle('on', i < n));
        word.textContent = n ? measure.words[n - 1] : measure.one;
        word.classList.toggle('on', !!n);
    };
    const row = h('div.q', null, word, h('div.stars', null, stars));
    row.paint = paint;
    rowKeys(row, '.star', { across: true });
    paint(0);
    return row;
}

export async function rate(id, measure, n) {
    const brief = store.brief(card().brief), at = drawing;
    if (app.moving) return;
    const values = { ...((said(store.answers, app.person).get(id) || {}).values || {}), [measure]: n };
    try { await tell(id, { values }); }
    catch (e) { el.hint.textContent = 'That did not get through. Try again.'; return; }
    if (at !== drawing) return;
    for (const q of document.querySelectorAll('.q')) q.paint(0);
    if (app.set) app.set.fit();
    steps();
    if (app.set || !brief.measures.every((m) => values[m.key])) return;
    app.moving = true;
    setTimeout(() => { app.moving = false; if (at === drawing) forward(); }, MOVE_ON);
}

/** As large as there is room for: one fills the stage, a set shares it out. */
function fit() {
    const [v] = app.views;
    if (!v) return;
    if (app.set) return app.set.fit();
    const W = el.stage.clientWidth, H = el.stage.clientHeight, k = v.w ? Math.min(W / v.w, H / v.h) : 0;
    v.el.style.width = Math.floor(k ? v.w * k : W) + 'px'; v.el.style.height = Math.floor(k ? v.h * k : H) + 'px';
}

// --- saying something about a spot ----------------------------------------------------------

let note = null;
function closeNote() { if (note) { const n = note; note = null; n.remove(); } }

/** A click on the thing: that spot, and what is liked or not about it. */
function openNote(view, e) {
    if (note) return closeNote();
    if (view.video) setPlaying(false);
    const r = view.el.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, mark = { item: view.item.id, ...view.mark(e) };
    const input = h('input', { placeholder: 'What about it? (you can leave this empty)', maxLength: 400 });
    const over = () => { closeNote(); if (view.video) setPlaying(true); };
    const save = async (feel) => {
        const say = input.value.trim();
        over();
        try { await tell(view.item.id, { values: {}, marks: [{ ...mark, feel, ...(say ? { say } : {}) }] }); el.hint.textContent = 'Noted, thank you.'; }
        catch (x) { el.hint.textContent = 'That did not get through. Try again.'; }
    };
    const pin = h('div.pin', { style: { left: px + 'px', top: py + 'px' } });
    const box = h('div.note', { style: { left: Math.max(0, Math.min(px + 20, r.width - 335)) + 'px', top: Math.max(0, Math.min(py + 16, r.height - 110)) + 'px' } },
        input, h('div.row', null, h('button', { onclick: () => save('like') }, 'I like this'), h('button', { onclick: () => save('dislike') }, "I don't like this"), h('button', { onclick: over }, 'Cancel')));
    for (const type of ['mousedown', 'wheel']) box.addEventListener(type, (x) => x.stopPropagation());
    input.addEventListener('keydown', (k) => { k.stopPropagation(); if (k.key === 'Escape') over(); });
    note = { remove() { pin.remove(); box.remove(); } };
    view.el.append(pin, box);
    input.focus();
}

/** Keeps the words with a picture of the app at that moment. */
async function sayAboutApp(input) {
    const say = input.value.trim(), view = app.views[0];
    if (!say || !view) return;
    input.value = '';
    await tell(view.item.id, { values: {}, marks: [{ item: view.item.id, t: +((Date.now() - app.since) / 1000).toFixed(1), say, shot: await view.shot() }] });
    el.hint.textContent = 'Noted: ' + say;
}

// --- playing ------------------------------------------------------------------------------

const videos = () => app.views.filter((v) => v.video).map((v) => v.video);

function setPlaying(on) {
    app.playing = on;
    el.play.textContent = on ? 'Pause' : 'Play';
    for (const v of videos()) if (on) v.play(); else v.pause();
}

function setSlow(on) {
    app.slow = on;
    el.slow.classList.toggle('active', on);
    for (const v of videos()) v.playbackRate = on ? 0.25 : 1;
}

function drawLine() {
    const [v] = videos();
    if (v) el.head.style.left = 100 * v.currentTime / Math.max(0.1, v.duration || 0) + '%';
    requestAnimationFrame(drawLine);
}

// --- the shelf of apps -------------------------------------------------------------------------

/** Puts the shelf's button on every page, and the shelf behind it; without this there is none. */
export async function openShelf(source) {
    const shelf = createShelf(source);
    let from = null, looking = false;
    el.shelf.appendChild(shelf.el);
    el.apps.hidden = false;
    el.apps.addEventListener('click', async () => {
        if (!el.shelf.hidden) { show(from); if (from === el.watch) { fit(); setPlaying(true); } return; }
        from = [el.start, el.watch, el.idle].find((s) => !s.hidden) || el.start;
        closeNote();
        setPlaying(false);
        show(el.shelf);
        await shelf.open();
    });
    setInterval(async () => {
        if (el.shelf.hidden || looking) return;
        looking = true;
        try { await shelf.look(); } finally { looking = false; }
    }, SHELF_AGAIN);
}
if (offered) openShelf(installer({ ...offered, who: () => app.person || store.prefs.data.person }));

// --- wiring ---------------------------------------------------------------------------------

el.name.value = store.prefs.data.person;
el.server.value = store.host;
el.server.addEventListener('change', () => { store.prefs.set({ server: el.server.value.trim() }); showStart(); });
el.name.addEventListener('keydown', (e) => { if (e.key === 'Enter') begin(); });
el.begin.addEventListener('click', begin);
el.who.addEventListener('click', showStart);
el.back.addEventListener('click', back);
el.again.addEventListener('click', back);
el.skip.addEventListener('click', skip);
el.play.addEventListener('click', () => setPlaying(!app.playing));
el.slow.addEventListener('click', () => setSlow(!app.slow));
el.line.addEventListener('click', (e) => { const r = el.line.getBoundingClientRect(); for (const v of videos()) v.currentTime = v.duration * (e.clientX - r.left) / r.width; });
el.line.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -0.05, ArrowRight: 0.05 }[e.key];
    if (!step) return;
    e.preventDefault(); e.stopPropagation();
    for (const v of videos()) if (v.duration) v.currentTime = Math.max(0, Math.min(v.duration, v.currentTime + v.duration * step));
});
window.addEventListener('resize', fit);
window.addEventListener('keydown', (e) => {
    if (el.watch.hidden || e.target.tagName === 'INPUT' || note) return;
    const brief = store.brief(card().brief);
    if (e.key === 'ArrowLeft' || e.key === 'Escape') back();
    else if (e.key === 'ArrowRight') skip();
    else if (e.key === ' ' && videos().length) { e.preventDefault(); setPlaying(!app.playing); }
    else if (/^[1-5]$/.test(e.key) && one() && !app.moving) {
        // The first question without stars; with all of them given, the first again.
        const id = one().item.id, given = (said(store.answers, app.person).get(id) || {}).values || {};
        rate(id, (brief.measures.find((m) => !given[m.key]) || brief.measures[0]).key, Number(e.key));
    }
});
setInterval(async () => {
    if (el.idle.hidden) return;
    try { await store.load(); } catch (e) { return; }
    if (!el.idle.hidden && ahead().length) { app.at = app.trail.length - 1; forward(); }
}, LOOK_AGAIN);
bro.menu.hide();
app.started = app.person || store.prefs.data.person ? begin() : showStart();
drawLine();
