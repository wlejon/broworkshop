// record.js — plays a tour (read.js) on the app of the page and records it: its window, frame after frame, and its sound.
//
// It runs in bro-headless, as the script of the app that is filmed. The app's clock goes on by a thirtieth of a second for each
// frame, however long the frame takes to be made. Where the app needs time of its own (a Worker, a file), `wait until` stops the
// film and lets the app run until its answer is there; so the film is the same on a fast machine and on a slow one.
//
// What comes is `log`: where the pointer went and when it was pressed, where the picture went near, what was lit, and the frame that
// each line of the narration begins at. The recording itself has none of that in it; compose.js puts them together.

import { writeSound } from '../sound.js';
import { landing, moveTo, pointerAt, rhythm, seeded } from './hand.js';
import { checkTour } from './read.js';
import { stageOf, viewOn, whole, withIn } from './view.js';

/** A picture comes a little ahead of its word. */
const LEAD = 0.12;
/** For how long the film stands still where it waits, in seconds. */
const HOLD = 0.6;
/** Seconds of the engine's sound that are taken at a time. */
const SOUND = 20;

const seenBox = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; };
const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
const called = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : ''}`;
const nameOf = (t) => (t.words ? `"${t.words}"` : t.css || t.name);
const CONTROLS = 'button, a, summary, label, input, textarea, select, option, [role], [aria-label], [title]';

/** The control that has these words on it, or is called so; the one that says no more than them goes first. */
function byWords(words) {
    const want = words.toLowerCase(), said = (el) => [el.textContent, el.getAttribute('aria-label'), el.getAttribute('title'), el.getAttribute('placeholder')].filter(Boolean).map((s) => s.trim().replace(/\s+/g, ' ').toLowerCase());
    const all = Array.from(document.querySelectorAll(CONTROLS)).filter(shown).map((el) => ({ el, said: said(el) }));
    const found = all.find((k) => k.said.includes(want)) || all.find((k) => k.said.some((s) => s.startsWith(want)));
    return found ? found.el : null;
}

/** What the engine plays, taken as it is heard, and nothing of what it plays while the film stands still. */
class Sound {
    constructor(fps) { this.ctx = new AudioContext(); this.fps = fps; this.pieces = []; this.at = null; this.cut = true; }
    /** `cut`: what comes does not follow on from what was taken last. */
    begin(at, cut) { this.at = at; this.cut = cut; this.ctx.startRecording({ channels: 2, seconds: SOUND + 10 }); }
    end(cut) { if (this.at === null) return; const samples = this.ctx.stopRecording(); if (samples) this.pieces.push({ at: this.at, samples, begins: this.cut, ends: cut }); this.at = null; }
    /** Writes `frames` of the film's length; null when nothing could be heard. */
    write(path, frames) {
        const rate = this.ctx.sampleRate, total = Math.ceil(frames / this.fps * rate), out = new Float32Array(total * 2), edge = Math.round(rate * 0.005);
        let most = 0;
        for (const { at, samples, begins, ends } of this.pieces) {
            const from = Math.round(at / this.fps * rate), n = Math.min(samples.length / 2, total - from);
            for (let i = 0; i < n; i++) {
                // In and out within 5 ms, where the sound was cut.
                const k = Math.min(1, begins ? i / edge : 1, ends ? (n - 1 - i) / edge : 1);
                for (const c of [0, 1]) { const v = samples[2 * i + c] * k; out[2 * (from + i) + c] = v; if (Math.abs(v) > most) most = Math.abs(v); }
            }
        }
        if (most < 1e-3) return null;
        writeSound(path, { samples: out, channels: 2, sampleRate: rate });
        return path;
    }
}

class Recorder {
    constructor(text, { out, names, when, size, density, fps, film, typing, patience }) {
        Object.assign(this, { text, out, names, when, density, fps, typing, patience: patience * 1000, f: 0, encoder: null, last: null, spoken: 0, rnd: null });
        this.stage = stageOf(size, film);
        this.sound = new Sound(fps);
        this.view = whole(this.stage);
        const start = [Math.round(size[0] * 0.6), Math.round(size[1] * 0.72)];
        this.log = { title: text.title, fps, size, density, film, start, moves: [], shapes: [], presses: [], turns: [], marks: [], keyed: [], waits: [], lines: [], late: [], stills: [], frames: 0 };
        this.at = start.slice();
        mouseMove(...start);
    }
    frames(seconds) { return Math.round(seconds * this.fps); }

    // ── Time ────────────────────────────────────────────────────────────────

    /** The mouse where the pointer is drawn at this frame. */
    follow() {
        const p = pointerAt(this.log.moves, this.f, this.log.start);
        if (p[0] === this.at[0] && p[1] === this.at[1]) return;
        mouseMove(...p);
        this.at = p;
        const kind = currentCursor(), { shapes } = this.log;
        if (kind !== (shapes.length ? shapes[shapes.length - 1].kind : 'default')) shapes.push({ at: this.f, kind });
    }
    /** One frame of the film, in which the app goes on as long as it lasts. */
    frame() {
        this.follow();
        if (this.sound.at === null) this.sound.begin(this.f, true); else if (this.f - this.sound.at >= SOUND * this.fps) { this.sound.end(false); this.sound.begin(this.f, false); }
        for (let i = 0, n = Math.max(1, Math.round(60 / this.fps)); i < n; i++) advanceTime(1000 / this.fps / n);
        this.last = frameImage();
        this.write();
    }
    write() {
        const { width, height, data } = this.last;
        if (!this.encoder) {
            if (width % 2 || height % 2) throw new Error(`a window of ${this.log.size.join(' x ')} at ${this.density} to a pixel is ${width} x ${height}; a video wants even numbers`);
            Object.assign(this.log, { width, height });
            this.encoder = new VideoEncoder({ path: `${this.out}/window.webm`, width, height, fps: this.fps, quality: 'good', bitrateKbps: Math.max(8000, Math.round(width * height * this.fps * 0.4 / 1000)), keyframeIntervalSec: 1 });
        }
        this.encoder.addFrameRGBA(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
        this.f++;
    }
    until(frame) { while (this.f < frame) this.frame(); }

    // ── What is on the page ─────────────────────────────────────────────────

    /** A target as it is now: { el, box }; null when it is not to be seen. */
    find(target) {
        let is = target.name ? this.names[target.name] : target.words ? byWords(target.words) : target.css;
        if (typeof is === 'function') is = is();
        if (typeof is === 'string') is = Array.from(document.querySelectorAll(is)).find(shown);
        if (!is) return null;
        if (Array.isArray(is)) return { el: null, box: { x: is[0], y: is[1], width: 0, height: 0 } };
        if (typeof is.getBoundingClientRect !== 'function') return { el: null, box: { x: is.x, y: is.y, width: is.width, height: is.height } };
        return shown(is) ? { el: is, box: seenBox(is) } : null;
    }
    locate(target) {
        const found = this.find(target);
        if (!found) throw new Error(`${nameOf(target)} is not to be seen`);
        const { el, box } = found, [w, h] = this.log.size;
        if (!el) return found;
        // What is scrolled away comes into view, as it would for the keyboard.
        const inWindow = box.y + box.height / 2 >= 0 && box.y + box.height / 2 <= h && box.x + box.width / 2 >= 0 && box.x + box.width / 2 <= w;
        if (inWindow && this.over(el, [box.x + box.width / 2, box.y + box.height / 2])) return found;
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        flush();
        return { el, box: seenBox(el) };
    }
    /** Whether a press at a place would reach an element. */
    over(el, [x, y]) { const hit = document.elementFromPoint(x, y); return !!hit && (hit === el || el.contains(hit) || hit.contains(el)); }
    holds(c) {
        if (c.name) return !!this.when[c.name]();
        const found = this.find(c.target);
        return c.gone ? !found : c.there ? !!found : !!found && (found.el.textContent + (found.el.value || '')).includes(c.shows);
    }

    // ── What is done ────────────────────────────────────────────────────────

    turn(to, seconds) {
        if (to === this.view) return;
        const { turns } = this.log, last = turns[turns.length - 1], at = Math.max(this.f, last ? last.at + last.len : 0);
        turns.push({ at, len: this.frames(seconds), from: this.view, to });
        this.view = to;
    }
    /** The pointer goes to a target, and after it when that has moved meanwhile. */
    aim(target, careful = false) {
        for (let tries = 0; tries < 4; tries++) {
            const { box } = this.locate(target);
            this.turn(withIn(this.stage, this.view, box), 0.7);
            const move = moveTo(this.at, landing(box, this.rnd), { at: this.f, size: Math.min(box.width, box.height), fps: this.fps, careful }, this.rnd);
            this.log.moves.push(move);
            this.until(this.f + move.len);
            this.follow();
            const { el, box: now } = this.locate(target), [x, y] = this.at;
            if (x >= now.x - 0.5 && x <= now.x + now.width + 0.5 && y >= now.y - 0.5 && y <= now.y + now.height + 0.5) return el;
        }
        throw new Error(`${nameOf(target)} does not hold still`);
    }
    press(target, el) {
        this.until(this.f + this.frames(0.12));
        this.follow();
        if (el && !this.over(el, this.at)) throw new Error(`${nameOf(target)} is covered by ${called(document.elementFromPoint(...this.at) || document.body)}`);
        mouseDown(...this.at);
        this.log.presses.push({ at: this.f, len: 0, x: this.at[0], y: this.at[1] });
    }
    release() {
        mouseUp(...this.at);
        const p = this.log.presses[this.log.presses.length - 1];
        p.len = this.f - p.at;
        this.frame();
    }
    click(target) {
        this.press(target, this.aim(target));
        this.until(this.f + this.frames(0.09));
        this.release();
    }

    step(c) {
        switch (c.do) {
            case 'point': this.aim(c.target); break;
            case 'click': this.click(c.target); break;
            case 'type': {
                if (c.target) this.click(c.target);
                const field = document.activeElement;
                if (!field || !(/^(?:INPUT|TEXTAREA)$/.test(field.tagName) || field.isContentEditable)) throw new Error('nothing is there to type into; say: type "..." in X');
                if (field.value && field.select) field.select();
                const began = this.f + this.frames(0.25);
                rhythm(c.text, this.rnd, { rate: this.typing, fps: this.fps }).forEach((at, i) => { this.until(began + at); textInput([...c.text][i]); });
                this.until(this.f + this.frames(0.2));
                break;
            }
            case 'press':
                this.log.keyed.push({ at: this.f, len: this.frames(1.1), text: c.shown });
                keyDown(c.key, c.held);
                this.frame();
                keyUp(c.key, c.held);
                this.frame();
                break;
            case 'drag': {
                // Where it goes is asked first: once a thing is held, places may be worked out anew.
                const { box } = this.locate(c.to), el = this.aim(c.target);
                this.turn(withIn(this.stage, this.view, box), 0.7);
                this.press(c.target, el);
                this.until(this.f + this.frames(0.1));
                const move = moveTo(this.at, landing(box, this.rnd), { at: this.f, size: 40, fps: this.fps, careful: true }, this.rnd);
                this.log.moves.push(move);
                this.until(this.f + move.len + this.frames(0.15));
                this.follow();
                this.release();
                break;
            }
            case 'scroll':
                this.aim(c.target);
                for (let i = 0; i < Math.abs(c.lines); i++) { wheel(...this.at, Math.sign(c.lines)); this.until(this.f + 2); }
                break;
            case 'zoom': this.turn(c.target ? viewOn(this.stage, this.locate(c.target).box, c.by) : whole(this.stage), 0.9); break;
            case 'highlight': this.log.marks.push({ at: this.f, len: this.frames(c.seconds), box: this.locate(c.target).box, note: c.note }); break;
            case 'rest': this.until(this.f + this.frames(c.seconds)); break;
            case 'watch': {
                const from = this.f, most = this.frames(60);
                while (!this.holds(c.until)) { if (this.f - from > most) throw new Error('it was watched for a minute, and has not come; "wait until" leaves the time out'); this.frame(); }
                break;
            }
            case 'wait': this.wait(c.until); break;
            case 'still': this.still(c); break;
            default: throw new Error(`"${c.do}" is not known here`);
        }
    }
    /** The film stands still for a moment, the same each time, and the app runs until its answer is there. */
    wait(c) {
        this.sound.end(true);
        this.log.waits.push({ at: this.f, len: this.frames(HOLD) });
        for (let i = this.frames(HOLD); i > 0; i--) this.write();
        if (c.settled) { perf.settle(); return; }
        if (!waitUntil(() => this.holds(c), { timeoutMs: this.patience, stepMs: 1000 / 60 })) throw new Error(`it has not come in ${this.patience / 1000} s`);
    }
    still({ name, target }) {
        const path = `${this.out}/stills/${name}.png`;
        if (target) { const { box } = this.locate(target); screenshot(path, box.x, box.y, box.width, box.height); } else screenshot(path);
        this.log.stills.push(path);
    }

    // ── The whole ───────────────────────────────────────────────────────────

    play(takes, { opening, gap, tail }) {
        const { log } = this;
        this.spoken = this.frames(opening);
        this.until(this.spoken);
        takes.forEach((take, line) => {
            const rest = take.pause === undefined ? (line ? gap : 0) : take.pause;
            this.until(this.spoken + this.frames(rest));
            const at = this.f;
            log.lines.push(at);
            this.spoken = at + Math.ceil(take.duration * this.fps);
            for (const act of this.text.acts.filter((a) => a.line === line)) {
                const due = Math.max(at, at + this.frames(take.cues[act.cue] - LEAD));
                if (this.f - due > this.fps) log.late.push({ source: act.source, cue: act.cue, by: (this.f - due) / this.fps });
                this.until(due);
                act.commands.forEach((c, i) => {
                    // Of its own words, so that a change to one line leaves the hand's way in the others as it was.
                    this.rnd = seeded(`${take.text}|${act.cue}|${i}|${JSON.stringify(c)}`);
                    try { this.step(c); } catch (e) { throw new Error(`tour: line ${act.source}, ${c.do}: ${e.message}`); }
                });
            }
        });
        const ends = [this.spoken, this.f, ...[...log.marks, ...log.turns, ...log.keyed].map((k) => k.at + k.len)];
        this.until(Math.max(...ends) + this.frames(tail));
        log.frames = this.f;
    }
}

/**
 * Plays a tour and records it into the folder `out`: window.webm, app.wav when the app is heard, stills/, tour.json. Gives the log.
 * `text` is readTour's, `takes` recordScript's of its script. `names` are places, { 'the kitchen': () => element, selector, [x, y] or
 * { x, y, width, height } }, in pixels of the window; `when` is what can be waited for, { 'the plans are there': () => true }.
 * `size` is the window's, `density` how many pixels of the recording one of the window has, `typing` letters a second, `patience`
 * the seconds that a wait may take.
 */
export function recordTour(text, takes, { out, names = {}, when = {}, size = [1360, 768], density = 1.5, fps = 30, film = [1920, 1080], typing = 14, patience = 240, opening = 1.9, gap = 0.4, tail = 1.2 } = {}) {
    if (takes.length !== text.script.length) throw new Error(`tour: there are ${takes.length} takes for ${text.script.length} lines`);
    checkTour(text, { names, when });
    const fs = require('fs'), was = [innerWidth, innerHeight, devicePixelRatio];
    fs.mkdirSync(out, { recursive: true });
    resize(...size);
    setDeviceScaleFactor(density);
    advanceTime(1000 / 60);
    waitForImages();
    if (typeof perf !== 'undefined' && perf.settle) perf.settle();
    const r = new Recorder(text, { out, names, when, size, density, fps, film, typing, patience });
    try {
        r.play(takes, { opening: text.title ? opening : 0.5, gap, tail });
        r.sound.end(true);
        r.log.sound = r.sound.write(`${out}/app.wav`, r.log.frames);
    } finally {
        // One that was stopped half way leaves neither the engine recording nor a file open.
        r.sound.end(true);
        if (r.encoder) r.encoder.finish();
        setDeviceScaleFactor(was[2]);
        resize(was[0], was[1]);
    }
    fs.writeFileSync(`${out}/tour.json`, JSON.stringify(r.log, null, 1));
    return { ...r.log, picture: `${out}/window.webm` };
}
