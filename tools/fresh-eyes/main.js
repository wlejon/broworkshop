// Fresh Eyes: people watch clips and say how real they are, which of two is
// better, and where and when something looks wrong. README.md has the whole of it.
import { ids, h, clear } from "/lib/kit/dom.js";
import { boot } from "/lib/kit/app.js";
import { openStore } from "/app/store.js";
import { nextCard, progress } from "/app/core.js";

boot();
const el = ids('start', 'people', 'name', 'studies', 'watch', 'stage', 'play', 'line', 'head', 'slow', 'hint', 'ask', 'stop', 'count', 'next');
const LOOK = ['Clearly fake', 'Mostly fake', 'Not sure', 'Mostly real', 'Completely real'];
const QUESTIONS = {
    look: { looks: 'Does it look real?', moves: 'Does it move like the real thing?', sounds: 'Does it sound real?' },
    pair: { looks: 'Which looks more real?', moves: 'Which moves more like the real thing?', sounds: 'Which sounds more real?' },
};

export const app = { store: openStore(), study: null, person: '', card: null, answer: null, shown: [] };

// --- the first screen -----------------------------------------------------------

export function showStart() {
    stopClips();
    el.watch.hidden = true;
    el.start.hidden = false;
    clear(el.people);
    for (const p of app.store.people()) {
        el.people.appendChild(h('button', { onclick: () => { el.name.value = p; showStudies(); } }, p));
    }
    showStudies();
}

function showStudies() {
    app.person = el.name.value.trim();
    for (const b of el.people.children) b.classList.toggle('active', b.textContent === app.person);
    clear(el.studies);
    const studies = app.store.studies();
    if (!studies.length) el.studies.appendChild(h('p', null, 'Nothing to watch yet.'));
    for (const s of studies) {
        const p = progress(s, app.person ? app.store.answers(s) : [], app.person);
        el.studies.appendChild(h('button', { disabled: !app.person || p.done === p.of, onclick: () => begin(s) }, s.title,
            h('span', null, !app.person ? 'type your name first' : p.done === p.of ? 'all watched' : p.done ? p.done + ' of ' + p.of : p.of + ' to watch')));
    }
}

export function begin(study) {
    app.study = study;
    el.start.hidden = true;
    el.watch.hidden = false;
    advance();
}

// --- one card ---------------------------------------------------------------------

function advance() {
    const answers = app.store.answers(app.study);
    const card = nextCard(app.study, answers, app.person);
    if (!card) { showStart(); return; }
    const p = progress(app.study, answers, app.person);
    app.card = card;
    app.answer = { marks: [] };
    app.startedAt = Date.now();
    el.count.textContent = p.done + ' of ' + p.of + ' watched';
    el.hint.textContent = 'If something looks or sounds wrong, click on it when it happens and say what.';
    stopClips();
    for (const id of card.clips) {
        const clip = app.study.clips.find((c) => c.id === id);
        const video = h('video', { muted: card.kind === 'pair' });
        const box = h('div.clip', null, video);
        box.addEventListener('click', (e) => { if (e.target === video) openNote(shown, e); });
        const shown = { clip, video, box };
        app.shown.push(shown);
        el.stage.appendChild(box);
        video.addEventListener('ended', restart);
        // With two clips, the one under the mouse is the one heard.
        box.addEventListener('mouseenter', () => { for (const s of app.shown) s.video.muted = s !== shown; });
        video.src = app.store.clipPath(app.study, clip);
    }
    fit();
    ask();
    setSlow(false);
    setPlaying(true);
}

function stopClips() {
    for (const s of app.shown) s.video.pause();
    app.shown = [];
    clear(el.stage);
    for (const d of [...el.line.querySelectorAll('.at')]) d.remove();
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
    const { kind } = app.card, sound = app.shown.every((s) => s.clip.sound);
    const options = kind === 'look' ? LOOK.map((t, i) => [t, i + 1]) : [['Left', -1], ['No difference', 0], ['Right', 1]];
    app.asked = ['looks', 'moves', ...(sound ? ['sounds'] : [])];
    for (const aspect of app.asked) {
        const row = h('div.q', { dataset: { aspect } }, h('span', null, QUESTIONS[kind][aspect]));
        for (const [label, value] of options) {
            row.appendChild(h('button', { onclick: (e) => {
                app.answer[aspect] = value;
                for (const b of row.querySelectorAll('button')) b.classList.toggle('active', b === e.currentTarget);
                ready();
            } }, label));
        }
        el.ask.appendChild(row);
    }
    ready();
    fit();
}

const ready = () => { el.next.disabled = !app.asked.every((a) => app.answer[a] !== undefined); };

export function submit() {
    if (el.next.disabled) return;
    closeNote();
    const { kind, clips, repeat } = app.card;
    app.store.add(app.study, { person: app.person, at: new Date().toISOString(), kind, clips, repeat,
        ...app.answer, seconds: Math.round((Date.now() - app.startedAt) / 1000) });
    advance();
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
    if (app.shown.length) el.head.style.left = 100 * Math.max(...app.shown.map((s) => s.video.currentTime)) / length() + '%';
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
    const box = h('div.note', { style: { left: Math.max(0, Math.min(x * r.width + 20, r.width - 400)) + 'px', top: Math.max(0, Math.min(y * r.height + 16, r.height - 60)) + 'px' } },
        input, h('button.primary', { onclick: save }, 'Save'), h('button', { onclick: () => { closeNote(); setPlaying(true); } }, 'Cancel'));
    input.addEventListener('keydown', (k) => { k.stopPropagation(); if (k.key === 'Enter') save(); if (k.key === 'Escape') { closeNote(); setPlaying(true); } });
    note = { remove() { pin.remove(); box.remove(); } };
    shown.box.append(pin, box);
    input.focus();
}

// --- wiring ---------------------------------------------------------------------------------

el.name.addEventListener('input', showStudies);
el.next.addEventListener('click', submit);
el.stop.addEventListener('click', showStart);
el.play.addEventListener('click', () => setPlaying(!app.playing));
el.slow.addEventListener('click', () => setSlow(!app.slow));
el.line.addEventListener('click', (e) => { const r = el.line.getBoundingClientRect(); seek(length() * (e.clientX - r.left) / r.width); });
window.addEventListener('resize', fit);
window.addEventListener('keydown', (e) => {
    if (el.watch.hidden || e.target.tagName === 'INPUT') return;
    if (e.key === ' ') { e.preventDefault(); setPlaying(!app.playing); }
});
showStart();
drawLine();
