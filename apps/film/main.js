// main.js — the film editor: one film, what is chosen in it, and the way back.
//
// Everything that changes the film goes through edit(), which keeps the one before, or,
// while something is being dragged, through preview() until it is let go.

import { asButton, h, ids, trackDrag } from '/lib/kit/dom.js';
import { prefStore } from '/lib/kit/prefs.js';
import { recentFiles } from '/lib/kit/start.js';
import {
    Mixer, Player, Pool, Stage, addCaptions, addMedia, addTrack, endOf, filmLength, findClip, fromText, mapPaths, newFilm, parseCaptions, place, probeMedia, rateOf, renderFilm, soundKey, timecode, toFrames, toText,
} from '/lib/film/index.js';
import { actions, joinWith, keyOf, keyText } from './actions.js';
import { Inspector } from './inspector.js';
import { menu } from './palette.js';
import { Timeline } from './timeline.js';
import { Viewer } from './viewer.js';

const path = require('path'), fs = require('fs');
const el = ids('file', 'title', 'undo', 'redo', 'viewer', 'picture', 'handles', 'inspector', 'welcome', 'open-media', 'open-film', 'last', 'transport', 'tr-start', 'tr-play', 'tr-time', 'tr-length', 'tr-level', 'tr-note', 'tr-show', 'tr-check', 'tr-render', 'tr-join', 'tr-more', 'tr-snap', 'tr-bar', 'grip', 'timeline', 'lanes');
const FILES = 'Media|webm;mp4;mov;mkv;png;jpg;jpeg;webp;avif;wav;flac;mp3;ogg;opus;m4a;html;srt;vtt';

// What a file says is 29.97 a second is 30000/1001 of them.
function rateFor(fps) {
    for (const n of [24, 30, 60]) if (Math.abs(fps - n * 1000 / 1001) < 0.005) return [n * 1000, 1001];
    return Math.min(120, Math.max(1, Math.abs(fps - Math.round(fps)) < 0.02 ? Math.round(fps) : Math.round(fps * 1000) / 1000)) || 30;
}

class App {
    constructor() {
        this.prefs = prefStore('film.v1', { snap: true, inspector: true, height: 300, draft: null, unsaved: false, file: '' });
        this.recent = recentFiles('film', 5);
        this.film = newFilm();
        this.file = '';
        this.past = [];
        this.future = [];
        this.selection = new Set();
        this.clipboard = [];
        this.mix = null;
        this.findings = null;
        this.pool = new Pool();
        this.mixer = new Mixer();
        this.stage = new Stage(this.pool, { canvas: el.picture, width: 640 });
        this.player = new Player(this.stage, { sound: !this.quiet });
        this.busy = null;
        this.looks = new Map();
    }

    async start() {
        this.timeline = new Timeline(this, el.timeline, el.lanes);
        this.viewer = new Viewer(this, el.viewer, el.picture, el.handles);
        this.inspector = new Inspector(this, el.inspector);
        el.timeline.style.height = this.prefs.data.height + 'px';
        this.player.onChange(() => this.moved());
        this.listen();
        this.layout();
        const draft = this.prefs.data.draft, given = (bro.app.argv || []).find((a) => /\.film$/i.test(a));
        if (given) await this.openFile(path.resolve(bro.app.cwd || '.', given));
        else if (draft) {
            // (Read before load(), which keeps the draft anew.)
            const { file, unsaved } = this.prefs.data;
            try { await this.load(fromText(draft), file); if (unsaved) { this.saved = null; this.named(); } } catch (e) { this.note(e.message, true); }
        }
        if (!this.film.tracks.length) await this.load(this.empty(), '');
        this.layout();
    }

    empty() {
        let film = newFilm();
        for (const kind of ['sound', 'picture', 'picture']) [film] = addTrack(film, kind);
        return film;
    }

    listen() {
        el.openMedia.onclick = () => this.importDialog();
        el.openFilm.onclick = () => this.openDialog();
        el.trStart.onclick = () => this.run('start');
        el.trPlay.onclick = () => this.run('play');
        el.trTime.onclick = () => this.run('goTo');
        el.trCheck.onclick = () => (this.findings && this.checked === this.film ? this.showFindings(this.findings) : this.run('check'));
        el.trRender.onclick = () => (this.busy ? this.stopWork() : this.run('render'));
        el.trMore.onclick = () => this.run('palette');
        el.undo.onclick = () => this.undo();
        el.redo.onclick = () => this.redo();
        el.file.onclick = () => this.menuUnder(el.file, ['new', 'open', ...this.others().map((f) => [path.basename(f), () => (this.mayGo() ? this.told(this.openFile(f)) : null), '']), null, 'save', 'saveAs', 'render', null, 'import', 'sheet', 'captions', null, 'palette']);
        el.trJoin.onclick = () => { const r = el.trJoin.getBoundingClientRect(); menu(r.left, r.top, joinWith(this), true); };
        for (const b of el.transport.querySelectorAll('[data-do]')) b.onclick = () => this.run(b.dataset.do);
        el.grip.addEventListener('mousedown', (e) => {
            const from = el.timeline.offsetHeight, y = e.clientY;
            e.preventDefault();
            trackDrag((m) => { el.timeline.style.height = Math.max(90, Math.min(innerHeight - 180, from + y - m.clientY)) + 'px'; this.layout(); }, () => this.prefs.set({ height: el.timeline.offsetHeight }));
        });
        window.addEventListener('resize', () => this.layout());
        window.addEventListener('focus', () => this.lookAgain());
        window.addEventListener('keydown', (e) => {
            const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target && e.target.tagName);
            if (typing && !(e.ctrlKey && /^[se]$/i.test(e.key))) { if (e.key === 'Escape') e.target.blur(); return; }
            // Space and Enter press the button that Tab came to.
            if (/^[ ]$|^Enter$/.test(e.key) && !e.ctrlKey && e.target && e.target.localName === 'button' && e.target.matches(':focus-visible')) return;
            const key = keyOf(e), a = actions.find((x) => x.key === key) || actions.find((x) => x.key && 'shift+' + x.key === key && /^[^a-z]$/.test(x.key));
            if (!a) return;
            e.preventDefault();
            this.run(a.id);
        });
        document.body.addEventListener('dragover', (e) => { if (e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) e.preventDefault(); });
        document.body.addEventListener('drop', (e) => {
            const files = e.dataTransfer ? [...e.dataTransfer.files].map((f) => f.path).filter(Boolean) : [];
            if (!files.length) return;
            e.preventDefault();
            const spot = el.timeline.contains(e.target) ? this.timeline.spot(e.clientX, e.clientY) : null;
            this.told(this.add(files, spot));
        });
    }

    /** Do a command by its id. */
    run(id) {
        const a = actions.find((x) => x.id === id);
        try { return this.told(Promise.resolve(a.run(this))); } catch (e) { this.note(e.message, true); return Promise.resolve(); }
    }

    /** What goes wrong in a promise is said on the page. */
    told(promise) { return promise.catch((e) => { console.error(e); this.note(e.message || String(e), true); }); }

    note(text, bad = false) {
        el.trNote.textContent = text;
        el.trNote.classList.toggle('bad', bad);
        el.trShow.hidden = true;
    }

    // What cannot be shown, and, of a file that is gone, the way to say where it is now.
    tellWrong(wrong) {
        const { film } = this, [lost] = this.pool.lost(film), id = lost || wrong[0].media, name = path.basename((film.media[id] || {}).path || id);
        const more = lost ? this.pool.lost(film).length - 1 : 0;
        this.note(`${name}${more ? ` and ${more} more` : ''}: ${this.pool.problem(film, id)}`, true);
        if (lost) this.offer('Find it…', () => this.told(this.find(lost)));
    }

    /** Asks where a file is now; others that are gone too are taken from the same folder. */
    async find(id) {
        const was = this.film.media[id].path, [file] = [].concat(await showOpenFileDialogAsync(FILES, false) || []);
        if (!file) return;
        const now = probeMedia(file), { film } = this;
        if (!now || now.kind !== film.media[id].kind) { this.note(`${path.basename(file)} cannot stand for ${path.basename(was)}`, true); this.offer('Find it…', () => this.told(this.find(id))); return; }
        const places = new Map([[was, file]]);
        for (const other of this.pool.lost(film)) {
            const p = film.media[other].path, near = path.join(path.dirname(file), path.basename(p));
            if (!places.has(p) && fs.existsSync(near)) places.set(p, near);
        }
        this.note('');
        this.edit(mapPaths(film, (p) => places.get(p) || p));
    }

    // Files that were gone may be back: a disk put in, a folder named again.
    lookAgain() {
        if (!this.pool.lost(this.film).length) return;
        this.pool.retry();
        for (const [key, look] of this.looks) if (look === null) this.looks.delete(key);
        this.mixKey = undefined;
        this.note('');
        this.take(this.film);
    }

    // The button beside the note: what can be done about it.
    offer(label, act) {
        el.trShow.textContent = label;
        el.trShow.onclick = act;
        el.trShow.hidden = false;
    }

    /** Whether the film on the table may go: it is saved, or not wanted. */
    mayGo() { return this.saved === this.film || !Object.keys(this.film.media).length && !filmLength(this.film) || confirm(`Leave “${this.film.title}” without saving it?`); }

    // ── The film ────────────────────────────────────────────────────────────

    /** The film is now this one; the one before can be come back to. `selection`: ids to choose; `frame`: where to go with it. */
    edit(film, selection = null, frame = null) {
        const before = this.base || this.film;
        this.base = null;
        if (selection) this.selection = new Set(selection);
        if (film !== before) {
            this.past.push(before);
            if (this.past.length > 500) this.past.shift();
            this.future = [];
        }
        if (frame !== null && !this.player.playing) this.player.frame = Math.max(0, Math.min(filmLength(film), frame));
        this.take(film);
        if (frame !== null) this.seek(frame);
    }

    /** Show a film that is not decided on yet, at a frame of it; edit() or cancel() ends it. */
    preview(film, frame = this.player.frame) {
        if (!this.base) this.base = this.film;
        this.film = film;
        this.player.frame = frame;
        this.player.setFilm(film);
        this.redraw();
    }

    cancel() {
        if (!this.base) return;
        const film = this.base;
        this.base = null;
        this.take(film);
    }

    undo() { this.step(this.past, this.future); }
    redo() { this.step(this.future, this.past); }
    step(from, to) {
        if (this.base || !from.length) return;
        to.push(this.film);
        this.take(from.pop());
    }

    // Everything that follows from the film being another.
    take(film) {
        this.film = film;
        for (const id of [...this.selection]) if (!findClip(film, id)) this.selection.delete(id);
        this.player.setFilm(film);
        const begun = !!Object.keys(film.media).length || filmLength(film) > 0;
        if (!begun) el.last.replaceChildren(...this.others().map((f) => h('button', { title: f, onclick: () => this.told(this.openFile(f)) }, path.basename(f))));
        el.welcome.hidden = begun;
        el.trLength.textContent = timecode(film, filmLength(film));
        const same = this.checked === film;
        const wrong = same ? this.findings.filter((f) => f.severity !== 'note').length : 0;
        el.trCheck.textContent = !same ? 'Check' : wrong ? `${wrong} to look at` : '✓ Checked';
        el.trCheck.classList.toggle('bad', same && this.findings.some((f) => f.severity !== 'note'));
        el.trCheck.classList.toggle('good', same && !this.findings.some((f) => f.severity !== 'note'));
        this.named();
        this.redraw();
        this.told(this.pool.ready(film).then((wrong) => { if (this.film !== film) return; if (wrong.length) this.tellWrong(wrong); this.player.draw(); }));
        clearTimeout(this.keeping);
        this.keeping = setTimeout(() => this.prefs.set({ draft: toText(film), unsaved: this.saved !== film, file: this.file }), 600);
        this.remix();
    }

    named() {
        el.title.textContent = this.film.title;
        document.title = `${this.saved !== this.film ? '• ' : ''}${this.film.title} – Film`;
    }

    // The sound is worked out again, by a worker, when something that is heard has changed. Until
    // it is there the one before is heard. `mixed` is the promise of the newest: null when it was given up.
    remix() {
        const key = soundKey(this.film);
        if (key === this.mixKey) return;
        this.mixKey = key;
        clearTimeout(this.waiting);
        if (this.skip) this.skip();
        const { film } = this;
        this.mixed = new Promise((resolve) => {
            this.skip = () => resolve(null);
            this.waiting = setTimeout(() => {
                this.mixer.mix(film).then((mix) => {
                    if (mix && this.mixKey === key) {
                        this.mix = mix;
                        this.player.setMix(mix);
                        this.moved();
                    }
                    resolve(mix);
                }, (e) => { this.note(e.message, true); resolve(null); });
            }, 200);
        });
    }

    /** The film's sound, once it is made; null when it cannot be, or when the film has since become another. */
    async sound() {
        const key = soundKey(this.film), mix = await this.mixed;
        return key === this.mixKey ? mix : null;
    }

    select(list) {
        this.selection = new Set(list);
        this.redraw();
    }

    seek(frame) {
        this.player.seek(frame);
        this.timeline.reveal(this.player.frame);
    }

    redraw() { this.moved(); }

    // Another frame is shown.
    moved() {
        const { film, player } = this;
        el.trTime.textContent = timecode(film, player.frame);
        el.trPlay.textContent = player.playing ? '⏸' : '▶';
        const m = this.mix && this.mix.measured, now = m ? m.momentary[Math.floor(player.frame / rateOf(film) * 10)] : -Infinity, ctx = el.trLevel.getContext('2d');
        const x = (l) => Math.max(0, Math.min(1, (l + 45) / 45)) * 120, want = film.loudness && film.loudness.target;
        ctx.clearRect(0, 0, 120, 8);
        ctx.fillStyle = '#30343e';
        ctx.fillRect(0, 2, 120, 4);
        ctx.fillStyle = now > want + 6 ? '#ff6276' : '#5fc7a4';
        if (now > -45) ctx.fillRect(0, 2, x(now), 4);
        ctx.fillStyle = '#e4e7ee';
        if (typeof want === 'number') ctx.fillRect(x(want), 0, 1, 8);
        el.trPlay.title = player.playing ? 'Pause (Space)' : 'Play (Space)';
        el.trPlay.setAttribute('aria-label', player.playing ? 'Pause' : 'Play');
        el.undo.disabled = !this.past.length;
        el.redo.disabled = !this.future.length;
        el.trSnap.classList.toggle('on', this.prefs.data.snap);
        const none = !filmLength(film);
        for (const b of el.transport.querySelectorAll('[data-do=split], #tr-join')) b.disabled = none;
        el.transport.querySelector('[data-do=extract]').disabled = !this.selection.size;
        el.trRender.disabled = el.trCheck.disabled = none && !this.busy;
        if (player.playing) this.timeline.reveal(player.frame); else this.inspector.show();
        this.timeline.draw();
        this.viewer.draw();
    }

    layout() {
        this.viewer.layout();
        this.timeline.layout();
        this.player.draw();
        this.inspector.show();
    }

    // ── Files ───────────────────────────────────────────────────────────────

    async load(film, file) {
        this.player.pause();
        this.base = null;
        this.past = [];
        this.future = [];
        this.selection.clear();
        this.file = file || '';
        this.saved = film;
        this.mix = null;
        this.mixKey = undefined;
        this.note('');
        const found = document.getElementById('findings');
        if (found) found.remove();
        this.pool.retry();
        this.stage.forgetCubes();
        this.pool.trim(film);
        this.take(film);
        this.player.seek(0);
        this.timeline.fit();
    }

    /** The films opened or saved last, but for the one on the table. */
    others() { return this.recent.files.filter((f) => f !== this.file); }

    newFilm() { return this.load(this.empty(), ''); }

    async openDialog() {
        if (!this.mayGo()) return;
        const [file] = [].concat(await showOpenFileDialogAsync('Film|film', false) || []);
        if (file) await this.openFile(file);
    }

    /** Open a film; the paths in it are from where it is. */
    async openFile(file) {
        const dir = path.dirname(file);
        await this.load(mapPaths(fromText(fs.readFileSync(file, 'utf8')), (p) => (path.isAbsolute(p) ? p : path.join(dir, p))), file);
        this.recent.add(file);
        this.note('');
    }

    async save(as = false) {
        let { file } = this;
        if (!file || as) file = await showSaveFileDialogAsync('Film|film', file || `${this.film.title}.film`);
        if (!file) return false;
        if (!/\.film$/i.test(file)) file += '.film';
        if (!this.file || as) this.film = { ...this.film, title: path.basename(file).replace(/\.film$/i, '') };
        // Files beside the film are named from it, so that the folder can be moved.
        const dir = path.dirname(file), beside = (p) => {
            const near = path.relative(dir, p).replace(/\\/g, '/');
            return near && !near.startsWith('..') && !path.isAbsolute(near) ? near : p;
        };
        fs.writeFileSync(file, toText(mapPaths(this.film, beside)));
        this.file = file;
        this.saved = this.film;
        this.recent.add(file);
        this.take(this.film);
        this.note('Saved');
        return true;
    }

    async importDialog() {
        const files = await showOpenFileDialogAsync(FILES, true);
        if (files && files.length) await this.add([].concat(files));
    }

    /** Add files: at a spot { track, at } of the timeline, or each kind after what there is of it. */
    async add(files, spot = null) {
        let { film } = this, at = spot ? spot.at : null;
        const ids = [], lost = [], first = !Object.keys(film.media).length;
        for (const file of files) {
            if (/\.film$/i.test(file)) { if (this.mayGo()) await this.openFile(file); return; }
            if (/\.(srt|vtt)$/i.test(file)) { [film] = addCaptions(film, parseCaptions(fs.readFileSync(file, 'utf8'))); continue; }
            let media = null;
            try { media = probeMedia(file); } catch (e) { console.error(e); }
            if (!media) { lost.push(path.basename(file)); continue; }
            // The first video says what the film is like, but for what was chosen before.
            const plain = newFilm(), size = film.width === plain.width && film.height === plain.height ? { width: media.width & ~1, height: media.height & ~1 } : {};
            if (first && media.kind === 'video' && !filmLength(film)) film = { ...film, ...size, fps: media.fps && film.fps === plain.fps ? rateFor(media.fps) : film.fps };
            let m, id;
            [film, m] = addMedia(film, media);
            const kind = media.kind === 'sound' ? 'sound' : 'picture', under = spot && film.tracks.find((t) => t.id === spot.track && t.kind === kind && !t.locked);
            let track = under || film.tracks.find((t) => t.kind === kind && !t.locked);
            if (!track) { [film] = addTrack(film, kind); track = film.tracks[film.tracks.length - 1]; }
            const last = track.clips[track.clips.length - 1];
            [film, id] = place(film, track.id, { media: m }, { at: at === null ? (last ? endOf(last) : 0) : at, mode: under ? 'insert' : 'overwrite' });
            if (at !== null) at = endOf(findClip(film, id).clip);
            ids.push(id);
        }
        const whole = !filmLength(this.film);
        // One is chosen, to be gone on with; of several none, or the next cut would be only theirs.
        this.edit(film, ids.length === 1 ? ids : []);
        if (whole) this.timeline.fit();
        this.note(lost.length ? `${lost.join(', ')} cannot be read` : '', true);
    }

    async render(file = null) {
        if (!file) file = await showSaveFileDialogAsync('Video|mp4;webm;mov;gif', `${this.film.title}.mp4`);
        if (!file) return null;
        const { film } = this, began = Date.now();
        this.player.pause();
        // A .gif is for a page or a message: whole, it would be a hundred times the video.
        const small = /\.gif$/i.test(file) ? { scale: Math.min(1, 480 / Math.max(film.width, film.height)), every: Math.max(1, Math.round(rateOf(film) / 12)) } : {};
        const r = await this.work('Exporting', async (o) => renderFilm(film, file, { pool: this.pool, mix: await this.sound(), ...small, ...o }));
        this.player.draw();
        if (r) {
            this.note(`${path.basename(file)} is done, in ${toFrames({ fps: 1 }, (Date.now() - began) / 1000)} s`);
            this.offer('Show the file', () => bro.app.revealPath(file));
        }
        return r;
    }

    // ── Long work ───────────────────────────────────────────────────────────

    breathe() { return new Promise((r) => setTimeout(r, 0)); }

    /** Do one long thing, `job({ onProgress, signal })`, with a bar; null when it is stopped. */
    async work(what, job) {
        if (this.busy) { this.note(`${what} waits: something else is going on`, true); return null; }
        const bar = el.trBar.firstElementChild, signal = this.busy = { aborted: false, reason: new Error('stopped') };
        el.trBar.hidden = false;
        el.trRender.textContent = 'Stop';
        this.note(what + '…');
        try {
            const r = await job({ signal, onProgress: (u) => { bar.style.width = (u * 100).toFixed(1) + '%'; this.note(`${what}… ${Math.floor(u * 100)}%`); } });
            this.note('');
            return r;
        } catch (e) {
            if (!signal.aborted) throw e;
            this.note('Stopped');
            return null;
        } finally {
            this.busy = null;
            el.trBar.hidden = true;
            bar.style.width = '0';
            el.trRender.textContent = 'Export';
        }
    }

    stopWork() { if (this.busy) this.busy.aborted = true; }

    showFindings(findings) {
        this.findings = findings;
        this.checked = this.film;
        this.take(this.film);
        const old = document.getElementById('findings');
        if (old) old.remove();
        if (!findings.length) { this.note('Nothing is wrong'); return; }
        const box = h('div#findings.popup', null, findings.map((f) => asButton(h('div.row', { onclick: () => { this.select(f.clip ? [f.clip] : []); this.seek(f.at); } }, h('span.more', null, timecode(this.film, f.at)), h('span.name.' + f.severity, null, f.message)))));
        const away = (e) => { if (box.contains(e.target)) return; box.remove(); document.removeEventListener('mousedown', away, true); };
        el.viewer.append(box);
        document.addEventListener('mousedown', away, true);
    }

    // ── Waveforms and thumbnails ────────────────────────────────────────────

    /** Whether the worker is still at a look that was asked for. */
    waits(media, kind) { return !!media && this.looks.get(kind + '|' + media.path) === undefined; }

    /** The 'wave' or the 'strip' of a media; nothing until the worker has it, or when it has none. */
    look(media, kind) {
        if (!media || !media.path) return null;
        const key = kind + '|' + media.path;
        if (this.looks.has(key)) return this.looks.get(key);
        this.looks.set(key, undefined);
        if (!this.worker) {
            this.worker = new Worker(new URL('./look_worker.js', import.meta.url), { type: 'module' });
            this.worker.onmessage = ({ data }) => {
                let { out } = data;
                if (out && data.kind === 'strip') {
                    const c = new OffscreenCanvas(out.width * out.count, out.height);
                    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(out.data), c.width, c.height), 0, 0);
                    out = { ...out, image: c, data: null };
                }
                this.looks.set(data.kind + '|' + data.path, out);
                this.timeline.draw();
            };
        }
        this.worker.postMessage({ path: media.path, kind, still: media.kind === 'image', duration: media.duration || 1 });
        return null;
    }

    menu(x, y, list) {
        menu(x, y, list.map((id) => { if (!id || Array.isArray(id)) return id; const a = actions.find((q) => q.id === id); return [a.title, () => this.run(id), keyText(a.key)]; }));
    }

    menuUnder(button, list) { const r = button.getBoundingClientRect(); this.menu(r.left, r.bottom + 4, list); }
}

export const app = new App();
export const started = app.start();
started.catch((e) => { console.error(e); app.note(e.message, true); });
