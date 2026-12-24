// Fresh Eyes: people look at what was made, say which they like, and point at
// what they like or don't. README.md has the whole of it.
import { ids, h, clear } from "/lib/kit/dom.js";
import { boot } from "/lib/kit/app.js";
import { store } from "/app/store.js";
import { nextCard } from "/app/core.js";
import { createLens, imageView, clipView, modelView, appView } from "/app/views.js";

boot();
const el = ids('start', 'people', 'name', 'begin', 'said', 'server', 'watch', 'brief', 'stage', 'transport', 'play', 'line', 'head', 'slow', 'hint', 'ask', 'stop', 'pass', 'count', 'next', 'idle', 'leave');
const LOOK_AGAIN = 15000;   // how often an idle page asks for new things
const HINTS = {
    image: 'Scroll to zoom, drag to move. Click on anything you like or dislike and say so.',
    clip: 'Scroll to zoom, drag to move. Click on anything you like or dislike when it happens.',
    model: 'Drag to turn it, scroll to get closer. Click on anything you like or dislike and say so.',
    app: 'Take as long as you like. Ctrl+Alt+Escape gives you the keyboard back.',
};

export const app = { store, person: '', card: null, answer: null, views: [], done: 0 };
const show = (section) => { for (const s of [el.start, el.watch, el.idle]) s.hidden = s !== section; };

// --- the first screen -----------------------------------------------------------

export async function showStart() {
    leaveCard();
    show(el.start);
    el.said.textContent = '';
    try { await store.load(); }
    catch (e) { el.said.textContent = store.host ? 'Nothing answers at that address.' : 'It needs the address below first.'; store.briefs = []; }
    clear(el.people);
    for (const p of store.people()) el.people.appendChild(h('button', { onclick: () => { el.name.value = p; ready1(); } }, p));
    ready1();
}

function ready1() {
    app.person = el.name.value.trim();
    for (const b of el.people.children) b.classList.toggle('active', b.textContent === app.person);
    el.begin.disabled = !app.person || !!el.said.textContent;
}

export function begin() {
    store.prefs.set({ person: app.person });
    app.done = 0;
    return advance();
}

// --- one card ---------------------------------------------------------------------

/** The next card; with none, waits for new things to be made. */
export async function advance() {
    leaveCard();
    const card = nextCard(store.briefs, store.answers, app.person);
    if (!card) { show(el.idle); return; }
    const brief = store.brief(card.brief);
    app.card = card;
    app.brief = brief;
    app.answer = { values: {}, marks: [] };
    app.startedAt = Date.now();
    show(el.watch);
    el.brief.textContent = brief.kind === 'app' ? brief.brief : '';
    el.brief.hidden = brief.kind !== 'app';
    el.transport.hidden = brief.kind !== 'clip';
    el.hint.textContent = HINTS[brief.kind];
    el.count.textContent = app.done ? app.done + ' today' : '';
    ask();
    try {
        const lens = createLens(), orbit = { views: [], led: null };
        const views = await Promise.all(card.items.map(async (id) => {
            const item = store.item(card, id);
            if (brief.kind === 'app') return Object.assign(appView(store, item, app.person), { item });
            const file = await store.file(item), click = (e) => openNote(view, e);
            const view = await (brief.kind === 'image' ? imageView(file, lens, click) : brief.kind === 'clip' ? clipView(file, lens, click) : modelView(file, orbit, click));
            return Object.assign(view, { item });
        }));
        if (app.card !== card) { for (const v of views) v.dispose(); return; }
        app.views = views;
        for (const v of views) el.stage.appendChild(v.el);
        fit();
        for (const v of views) if (v.shown) await v.shown();
        if (app.card !== card) return;
        if (brief.kind === 'clip') {
            for (const v of views) {
                v.video.muted = views.length > 1;
                v.video.addEventListener('ended', restart);
                // Of two, the one under the mouse is the one heard.
                v.el.addEventListener('mouseenter', () => { for (const o of app.views) o.video.muted = o !== v; });
            }
            setSlow(false);
            setPlaying(true);
        }
        fetchNext(card);
    } catch (e) {
        if (app.card === card) el.hint.textContent = 'This could not be shown (' + e.message + '). Press "Stop for now" and start again.';
    }
}

/** Its files come while this card is looked at. */
function fetchNext(card) {
    const then = nextCard(store.briefs, [...store.answers, { ...card, person: app.person, values: {} }], app.person);
    if (then && store.brief(then.brief).kind !== 'app') for (const id of then.items) store.file(store.item(then, id)).catch(() => {});
}

function leaveCard() {
    closeNote();
    app.card = null;
    for (const v of app.views) v.dispose();
    app.views = [];
    clear(el.stage);
    for (const d of [...el.line.querySelectorAll('.at')]) d.remove();
}

function fit() {
    const n = app.views.length;
    if (!n) return;
    const wide = (el.stage.clientWidth - 16 * (n - 1)) / n, high = el.stage.clientHeight;
    for (const v of app.views) {
        const k = v.kind === 'model' ? 0 : Math.min(wide / v.w, high / v.h);
        v.el.style.width = Math.floor(k ? v.w * k : wide) + 'px';
        v.el.style.height = Math.floor(k ? v.h * k : high) + 'px';
    }
}

function ask() {
    clear(el.ask);
    const two = app.card.items.length === 2;
    for (const m of app.brief.measures) {
        const options = two ? [['Left', -1], ['Neither more', 0], ['Right', 1]] : [[m.low, 1], ['Not much', 2], ['In between', 3], ['Quite a bit', 4], [m.high, 5]];
        const row = h('div.q', { dataset: { key: m.key } }, h('span', null, two ? m.two : m.one));
        for (const [label, value] of options) {
            row.appendChild(h('button', { onclick: (e) => {
                app.answer.values[m.key] = value;
                for (const b of row.querySelectorAll('button')) b.classList.toggle('active', b === e.currentTarget);
                ready();
            } }, label));
        }
        el.ask.appendChild(row);
    }
    if (app.brief.kind === 'app') {
        el.ask.appendChild(h('div.q', null, h('span', null, 'Anything to say about it?'),
            h('input#say', { placeholder: 'Type it and press Enter, with the app as it is', maxLength: 400, onkeydown: (e) => { if (e.key === 'Enter') sayAboutApp(e.currentTarget); } })));
    }
    ready();
}

const ready = () => { el.next.disabled = !app.brief.measures.every((m) => app.answer.values[m.key] !== undefined); };

async function send(answer) {
    const { brief, items, repeat } = app.card;
    el.next.disabled = el.pass.disabled = true;
    try {
        await store.add({ brief, person: app.person, items, repeat, seconds: Math.round((Date.now() - app.startedAt) / 1000), ...answer });
    } catch (e) {
        el.hint.textContent = 'Your answer did not get through. Try again.';
        ready();
        return;
    } finally { el.pass.disabled = false; }
    ++app.done;
    return advance();
}

export const submit = () => { if (!el.next.disabled) return send(app.answer); };
/** Nothing of this brief comes back, and it says nothing about how good it is. */
export const pass = () => send({ pass: true });

/** Keeps the words with a picture of the app at that moment. */
async function sayAboutApp(input) {
    const say = input.value.trim(), view = app.views[0];
    if (!say || !view) return;
    input.value = '';
    const mark = { item: view.item.id, t: +((Date.now() - app.startedAt) / 1000).toFixed(1), say };
    app.answer.marks.push(mark);
    el.hint.textContent = 'Noted: ' + say;
    mark.shot = await view.shot();
}

// --- playing ------------------------------------------------------------------------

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

/** The longest clip's end starts them all again together. */
function restart() {
    if (!app.playing || videos().some((v) => !v.ended)) return;
    seek(0);
    setPlaying(true);
}

export function seek(t) { for (const v of videos()) v.currentTime = Math.min(t, Math.max(0, v.duration - 0.02)); }
const length = () => Math.max(0.1, ...videos().map((v) => v.duration || 0));

function drawLine() {
    if (videos().length) el.head.style.left = 100 * Math.max(...videos().map((v) => v.currentTime)) / length() + '%';
    requestAnimationFrame(drawLine);
}

// --- pointing at something -----------------------------------------------------------

let note = null;
function closeNote() { if (note) { note.remove(); note = null; } }

function openNote(view, e) {
    closeNote();
    const wasPlaying = app.playing;
    setPlaying(false);
    const r = view.el.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, at = view.mark(e);
    const pin = h('div.pin', { style: { left: px + 'px', top: py + 'px' } });
    const input = h('input', { placeholder: 'What about it? (or leave empty)', maxLength: 300 });
    const over = () => { closeNote(); if (wasPlaying) setPlaying(true); };
    const save = (feel) => {
        app.answer.marks.push({ item: view.item.id, feel, say: input.value.trim(), ...at });
        if (view.video) el.line.appendChild(h('div.at', { style: { left: 100 * at.t / length() + '%' } }));
        el.hint.textContent = 'Noted. Click on anything else you like or dislike.';
        over();
    };
    const box = h('div.note', { style: { left: Math.max(0, Math.min(px + 20, r.width - 330)) + 'px', top: Math.max(0, Math.min(py + 16, r.height - 105)) + 'px' } },
        input, h('div.row', null, h('button', { onclick: () => save('like') }, 'I like this'), h('button', { onclick: () => save('dislike') }, "I don't"), h('button', { onclick: over }, 'Cancel')));
    for (const type of ['mousedown', 'wheel']) box.addEventListener(type, (x) => x.stopPropagation());
    input.addEventListener('keydown', (k) => { k.stopPropagation(); if (k.key === 'Escape') over(); });
    note = { remove() { pin.remove(); box.remove(); } };
    view.el.append(pin, box);
    input.focus();
}

// --- wiring ---------------------------------------------------------------------------------

el.name.value = store.prefs.data.person;
el.server.value = store.host;
el.server.addEventListener('change', () => { store.prefs.set({ server: el.server.value.trim() }); showStart(); });
el.name.addEventListener('input', ready1);
el.begin.addEventListener('click', begin);
el.next.addEventListener('click', submit);
el.pass.addEventListener('click', pass);
el.stop.addEventListener('click', showStart);
el.leave.addEventListener('click', showStart);
el.play.addEventListener('click', () => setPlaying(!app.playing));
el.slow.addEventListener('click', () => setSlow(!app.slow));
el.line.addEventListener('click', (e) => { const r = el.line.getBoundingClientRect(); seek(length() * (e.clientX - r.left) / r.width); });
window.addEventListener('resize', fit);
window.addEventListener('keydown', (e) => {
    if (el.watch.hidden || e.target.tagName === 'INPUT' || !videos().length) return;
    if (e.key === ' ') { e.preventDefault(); setPlaying(!app.playing); }
});
setInterval(async () => {
    try { await store.load(); } catch (e) { return; }
    if (!el.idle.hidden) advance();
}, LOOK_AGAIN);
bro.menu.hide();
app.started = showStart();
drawLine();
