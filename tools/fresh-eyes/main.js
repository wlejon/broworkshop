// Fresh Eyes: people watch clips and try apps, and say what looks, moves or
// sounds wrong, where and when. README.md has the whole of it.
import { ids, h, clear } from "/lib/kit/dom.js";
import { boot } from "/lib/kit/app.js";
import { store } from "/app/store.js";
import { nextCard, progress } from "/app/core.js";

boot();
const el = ids('start', 'people', 'name', 'studies', 'server', 'said', 'watch', 'stage', 'task', 'transport', 'play', 'line', 'head', 'slow', 'hint', 'ask', 'stop', 'count', 'next');
const LOOK = [['Clearly fake', 1], ['Mostly fake', 2], ['Not sure', 3], ['Mostly real', 4], ['Completely real', 5]];
const PAIR = [['Left', -1], ['No difference', 0], ['Right', 1]];
const QUESTIONS = {
    look: [['looks', 'Does it look real?', LOOK], ['moves', 'Does it move like the real thing?', LOOK], ['sounds', 'Does it sound real?', LOOK]],
    pair: [['looks', 'Which looks more real?', PAIR], ['moves', 'Which moves more like the real thing?', PAIR], ['sounds', 'Which sounds more real?', PAIR]],
    try: [['done', 'Did you manage it?', [['No', 1], ['Partly', 2], ['Yes', 3]]], ['easy', 'How was it to use?', [['Confusing', 1], ['So-so', 2], ['Easy', 3]]]],
};

// shown: what is on the stage, [{ clip, video, box }]; session: the app being tried
export const app = { store, study: null, person: '', card: null, answer: null, shown: [], session: null };

// --- the first screen -----------------------------------------------------------

export async function showStart() {
    leaveCard();
    el.watch.hidden = true;
    el.start.hidden = false;
    el.said.textContent = '';
    try { await store.load(); }
    catch (e) { el.said.textContent = 'Nothing answers there.'; store.studies = []; }
    clear(el.people);
    for (const p of store.people()) {
        el.people.appendChild(h('button', { onclick: () => { el.name.value = p; showStudies(); } }, p));
    }
    showStudies();
}

function showStudies() {
    app.person = el.name.value.trim();
    for (const b of el.people.children) b.classList.toggle('active', b.textContent === app.person);
    clear(el.studies);
    if (!store.studies.length) el.studies.appendChild(h('p', null, 'Nothing here yet.'));
    for (const s of store.studies) {
        const p = progress(s, store.of(s), app.person);
        el.studies.appendChild(h('button', { disabled: !app.person || p.done === p.of, onclick: () => begin(s) }, s.title,
            h('span', null, !app.person ? 'type your name first' : p.done === p.of ? 'all done' : p.done ? p.done + ' of ' + p.of + ' done' : p.of + ' to do')));
    }
}

export function begin(study) {
    store.prefs.set({ person: app.person });
    app.study = study;
    el.start.hidden = true;
    el.watch.hidden = false;
    return advance();
}

// --- one card ---------------------------------------------------------------------

async function advance() {
    const card = nextCard(app.study, store.of(app.study), app.person);
    if (!card) return showStart();
    leaveCard();
    const p = progress(app.study, store.of(app.study), app.person), trying = card.kind === 'try';
    app.card = card;
    app.answer = { marks: [] };
    app.startedAt = Date.now();
    el.count.textContent = p.done + ' of ' + p.of + ' done';
    el.transport.hidden = trying;
    el.task.hidden = !trying;
    el.ask.classList.toggle('try', trying);
    el.hint.textContent = trying ? 'Take as long as you like. Ctrl+Alt+Escape gives you the keyboard back.' : 'If something looks or sounds wrong, click on it when it happens and say what.';
    ask();
    try { await (trying ? showApp(card) : showClips(card)); }
    catch (e) { if (app.card === card) { el.hint.textContent = 'This could not be shown: ' + e.message; } }
}

function leaveCard() {
    closeNote();
    app.card = null;
    if (app.session) { app.session.close(); app.session = null; }
    for (const s of app.shown) if (s.video) s.video.pause();
    app.shown = [];
    clear(el.stage);
    for (const d of [...el.line.querySelectorAll('.at')]) d.remove();
}

const clipOf = (id) => app.study.clips.find((c) => c.id === id);

async function showClips(card) {
    const files = await Promise.all(card.clips.map((id) => store.clip(clipOf(id))));
    if (app.card !== card) return;
    card.clips.forEach((id, i) => {
        const clip = clipOf(id), video = h('video', { muted: card.kind === 'pair' }), box = h('div.clip', null, video);
        const shown = { clip, video, box };
        box.addEventListener('click', (e) => { if (e.target === video) openNote(shown, e); });
        video.addEventListener('ended', restart);
        // With two clips, the one under the mouse is the one heard.
        box.addEventListener('mouseenter', () => { for (const s of app.shown) s.video.muted = s !== shown; });
        app.shown.push(shown);
        el.stage.appendChild(box);
        video.src = files[i];
    });
    fit();
    setSlow(false);
    setPlaying(true);
    // The next card's clips come while this one is watched.
    const then = nextCard(app.study, [...store.of(app.study), { ...card, person: app.person }], app.person);
    if (then && then.kind !== 'try') for (const id of then.clips) store.clip(clipOf(id)).catch(() => {});
}

function fit() {
    const n = app.shown.length;
    if (!n) return;
    const wide = (el.stage.clientWidth - 16 * (n - 1)) / n, high = el.stage.clientHeight;
    for (const { clip, box } of app.shown) {
        const k = Math.min(wide / clip.w, high / clip.h);
        box.style.width = Math.floor(clip.w * k) + 'px';
        box.style.height = Math.floor(clip.h * k) + 'px';
    }
}

function ask() {
    clear(el.ask);
    const { kind, clips } = app.card, sound = kind !== 'try' && clips.every((id) => clipOf(id).sound);
    const questions = QUESTIONS[kind].filter(([aspect]) => aspect !== 'sounds' || sound);
    app.asked = questions.map(([aspect]) => aspect);
    for (const [aspect, text, options] of questions) {
        const row = h('div.q', { dataset: { aspect } }, h('span', null, text));
        for (const [label, value] of options) {
            row.appendChild(h('button', { onclick: (e) => {
                app.answer[aspect] = value;
                for (const b of row.querySelectorAll('button')) b.classList.toggle('active', b === e.currentTarget);
                ready();
            } }, label));
        }
        el.ask.appendChild(row);
    }
    if (kind === 'try') {
        el.ask.appendChild(h('div.q', null, h('span', null, 'Something wrong or confusing?'),
            h('input#say', { placeholder: 'Say it here and press Enter, with the app as it is', maxLength: 400, onkeydown: (e) => { if (e.key === 'Enter') sayAboutApp(e.currentTarget); } })));
    }
    ready();
}

const ready = () => { el.next.disabled = !app.asked.every((a) => app.answer[a] !== undefined); };

export async function submit() {
    if (el.next.disabled) return;
    closeNote();
    el.next.disabled = true;
    const { kind, clips, repeat } = app.card;
    try {
        await store.add({ study: app.study.name, person: app.person, kind, clips, repeat, ...app.answer, seconds: Math.round((Date.now() - app.startedAt) / 1000) });
    } catch (e) {
        el.hint.textContent = 'Your answer did not reach the server. Try Next again.';
        el.next.disabled = false;
        return;
    }
    return advance();
}

// --- an app, running on the server's machine ------------------------------------------

async function showApp(card) {
    const attempt = app.study.tries.find((a) => a.id === card.clips[0]);
    el.task.textContent = attempt.ask;
    const view = h('remoteview'), wait = h('div.wait', null, 'Starting ' + attempt.title + '…'), box = h('div.app', null, view, wait);
    app.shown = [{ clip: { w: 16, h: 9 }, box }];
    el.stage.appendChild(box);
    fit();
    const { socket } = await store.open(attempt.id);
    // It takes a moment to start listening.
    for (let tries = 0; app.card === card; ++tries) {
        const session = bro.remote.connect({ socket, name: app.person, mic: false, ...(store.machine ? { ssh: store.machine } : {}) });
        app.session = session;
        view.session = session;
        const state = await new Promise((done) => {
            const now = () => { const s = session.status(); if (s.state !== 'connecting') done(s); };
            session.onstate = now;
            now();
        });
        if (app.card !== card) return session.close();
        if (state.state === 'connected') { wait.remove(); view.capture(); return; }
        session.close();
        if (tries >= 40) throw new Error(state.message);
        await new Promise((r) => setTimeout(r, 500));
    }
}

/** Keeps the words with a picture of the app at that moment. */
async function sayAboutApp(input) {
    const say = input.value.trim(), answer = app.answer, t = (Date.now() - app.startedAt) / 1000;
    if (!say) return;
    input.value = '';
    const mark = { t: +t.toFixed(1), say };
    answer.marks.push(mark);
    el.hint.textContent = 'Noted: ' + say;
    if (!app.session) return;
    const shot = await app.session.request(['shot', 'fresh-eyes.png'], { outArg: 1 });
    if (shot.ok && shot.file) mark.shot = Buffer.from(shot.file).toString('base64');
}

// --- playing ------------------------------------------------------------------------

function setPlaying(on) {
    app.playing = on;
    el.play.textContent = on ? 'Pause' : 'Play';
    for (const { video } of app.shown) if (on) video.play(); else video.pause();
}

function setSlow(on) {
    app.slow = on;
    el.slow.classList.toggle('active', on);
    for (const { video } of app.shown) video.playbackRate = on ? 0.25 : 1;
}

/** The longest clip's end starts them all again together. */
function restart() {
    if (!app.playing || app.shown.some((s) => !s.video.ended)) return;
    seek(0);
    setPlaying(true);
}

export function seek(t) {
    for (const { video } of app.shown) video.currentTime = Math.min(t, Math.max(0, video.duration - 0.02));
}

const length = () => Math.max(0.1, ...app.shown.map((s) => s.video.duration || 0));

function drawLine() {
    if (app.shown.length && app.shown[0].video) el.head.style.left = 100 * Math.max(...app.shown.map((s) => s.video.currentTime)) / length() + '%';
    requestAnimationFrame(drawLine);
}

// --- what is wrong, where and when -----------------------------------------------------

let note = null;
function closeNote() { if (note) { note.remove(); note = null; } }

function openNote(shown, e) {
    closeNote();
    setPlaying(false);
    const r = shown.box.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, t = shown.video.currentTime;
    const pin = h('div.pin', { style: { left: x * 100 + '%', top: y * 100 + '%' } });
    const input = h('input', { placeholder: 'What is wrong here?', maxLength: 300 });
    const save = () => {
        const say = input.value.trim();
        if (say) {
            app.answer.marks.push({ clip: shown.clip.id, t: +t.toFixed(3), x: +x.toFixed(4), y: +y.toFixed(4), say });
            el.line.appendChild(h('div.at', { title: say, style: { left: 100 * t / length() + '%' } }));
        }
        closeNote();
        setPlaying(true);
    };
    const box = h('div.note', { style: { left: Math.max(0, Math.min(x * r.width + 20, r.width - 440)) + 'px', top: Math.max(0, Math.min(y * r.height + 16, r.height - 60)) + 'px' } },
        input, h('button.primary', { onclick: save }, 'Save'), h('button', { onclick: () => { closeNote(); setPlaying(true); } }, 'Cancel'));
    input.addEventListener('keydown', (k) => { k.stopPropagation(); if (k.key === 'Enter') save(); if (k.key === 'Escape') { closeNote(); setPlaying(true); } });
    note = { remove() { pin.remove(); box.remove(); } };
    shown.box.append(pin, box);
    input.focus();
}

// --- wiring ---------------------------------------------------------------------------------

el.name.value = store.prefs.data.person;
el.server.value = store.host;
el.server.addEventListener('change', () => { store.prefs.set({ server: el.server.value.trim() || 'localhost' }); showStart(); });
el.name.addEventListener('input', showStudies);
el.next.addEventListener('click', submit);
el.stop.addEventListener('click', showStart);
el.play.addEventListener('click', () => setPlaying(!app.playing));
el.slow.addEventListener('click', () => setSlow(!app.slow));
el.line.addEventListener('click', (e) => { const r = el.line.getBoundingClientRect(); seek(length() * (e.clientX - r.left) / r.width); });
window.addEventListener('resize', fit);
window.addEventListener('keydown', (e) => {
    if (el.watch.hidden || el.transport.hidden || e.target.tagName === 'INPUT') return;
    if (e.key === ' ') { e.preventDefault(); setPlaying(!app.playing); }
});
app.started = showStart();
drawLine();
