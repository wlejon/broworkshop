// media.js — where the pictures and sounds of a film come from.
//
//   const pool = new Pool({ base: 'C:/films/lake' });     // relative paths are from here
//   await pool.ready(film);                               // opens what has to be waited for
//   pool.picture(film, layer, scale)                      // from then on, at once
//
// Kinds of media, in a film's `media`:
//   video, sound, image   { path }
//   html     { path: 'title/index.html' } or { html: '<h1>…</h1>' }, with width and height.
//            CSS animations are held at the clip's time; a page may have `window.seek(seconds, info)`.
//   canvas   { path: 'graph.js' } or { name } of a register()ed one: a module whose
//            `draw(ctx, { t, width, height, params })` paints a moment, from nothing but these.
//   scene    the same with `create(scene, { width, height, params })`, giving `seek(t)`,
//            which sets a bro 3D scene to a moment.
// A clip's `params` go to all three, keyed or not.

import { capitalOf } from './text.js';

const READERS = 8, STILLS = 24, ON = 0.25;     // seconds that a reader is sooner read on than another opened
// Two clips come to one moment by different sums.
const same = (a, b) => Math.abs(a - b) < 1e-6;
const GONE = 'the file is not there any more';
const registered = new Map();

// A file that is gone is told from one that is there and cannot be read.
const gone = (path) => path && !/^[a-z]+:\/\//i.test(path) && !require('fs').existsSync(path);

/** Give a drawing or a 3D scene a name that media can have: `{ draw }` or `{ create }`. */
export function register(name, source) {
    registered.set(name, source);
}

const absolute = (p) => /^([a-z]:[\\/]|[\\/]|[a-z]+:\/\/)/i.test(p);

/** What a file is, as media for a film, or null: { kind, path, duration, width, height, fps, sound }. */
export function probeMedia(path) {
    const name = path.toLowerCase();
    if (/\.(png|jpe?g|webp|avif|bmp|tiff?|qoi)$/.test(name)) {
        const p = bro.image.decodeOriented(path);
        return p && p.width > 0 && !p.error ? { kind: 'image', path, width: p.width, height: p.height, alpha: seeThrough(p) } : null;
    }
    if (/\.html?$/.test(name)) return { kind: 'html', path, width: 1920, height: 1080 };
    const found = bro.media.probe(path);
    if (!found) return null;
    const v = found.tracks.find((t) => t.kind === 'video'), a = found.tracks.find((t) => t.kind === 'audio');
    if (!v && !a) return null;
    if (!v) {
        // Some containers do not say how long they are.
        const seconds = found.duration || a.duration || (bro.media.decodeAudio(path) || {}).duration;
        return seconds > 0 ? { kind: 'sound', path, duration: seconds } : null;
    }
    const r = bro.media.openVideo(path), duration = r.duration || v.duration || found.duration;
    return { kind: 'video', path, duration, width: r.width, height: r.height, fps: r.frameRate || v.frameRate || 0, sound: !!a };
}

function seeThrough({ pixels, channels, width, height }) {
    if (channels !== 4) return false;
    for (let i = 3, n = width * height * 4; i < n; i += 4) if (pixels[i] < 250) return true;
    return false;
}

function canvasOf(w, h) {
    const c = new OffscreenCanvas(w, h);
    return { image: c, ctx: c.getContext('2d'), width: w, height: h };
}

// Notes each text that is written in a context, { text, height }, its capitals' height in
// pixels, until the function it gives is called. What is hardly there yet is left out.
function listen(ctx, words) {
    const write = ctx.fillText;
    ctx.fillText = (text, ...rest) => {
        if (ctx.globalAlpha > 0.5 && String(text).trim()) { const m = ctx.getTransform(); words.push({ text: String(text), height: capitalOf(ctx) * Math.hypot(m.c, m.d) }); }
        return write.call(ctx, text, ...rest);
    };
    return () => { delete ctx.fillText; };
}

const clamped = (d) => (d instanceof Uint8ClampedArray ? d : new Uint8ClampedArray(d.buffer, d.byteOffset, d.byteLength));

/** Keeps the last `most` used of something; `drop` is told of those let go. */
class Kept extends Map {
    constructor(most, drop = null) { super(); this.most = most; this.drop = drop; }
    use(k) { const v = super.get(k); if (v !== undefined) { this.delete(k); super.set(k, v); } return v; }
    keep(k, v) {
        super.set(k, v);
        while (this.size > this.most) {
            const [old, was] = this.entries().next().value;
            this.delete(old);
            if (this.drop) this.drop(was);
        }
        return v;
    }
}

export class Pool {
    constructor({ base = '' } = {}) {
        this.base = base;
        this.sources = new Map();
        this.readers = new Kept(READERS);
        this.stills = new Kept(STILLS);
        this.sounds = new Map();
        this.host = null;
        this.problems = new Map();
        /** Counts the pictures painted: the Stage says when another begins. */
        this.turn = 0;
    }

    /** A media's path as the machine has it. */
    path(m) {
        return !m.path || !this.base || absolute(m.path) ? m.path : this.base.replace(/[\\/]$/, '') + '/' + m.path;
    }

    // Media are known by what they say, so that a changed one is another.
    keyOf(m) { return [m.kind, m.path ? this.path(m) : m.name || m.html, m.width, m.height].join('|'); }

    /** Why a media cannot be shown or heard; null when it can, as far as is known. */
    problem(film, id) {
        const m = film.media[id];
        return m ? this.problems.get(this.keyOf(m)) || null : 'it is not in the film';
    }

    /** Open all that the film uses and that takes waiting: pages, scenes, drawings. Resolves to what is wrong: [{ media, message }]. */
    async ready(film) {
        const used = new Set();
        for (const t of film.tracks) for (const c of t.clips) if (c.media !== undefined) used.add(c.media);
        await Promise.all([...used].map(async (id) => {
            const m = film.media[id], key = this.keyOf(m);
            if (this.problems.has(key)) return;
            try {
                if (m.kind === 'html' || m.kind === 'canvas' || m.kind === 'scene') {
                    if (!this.sources.has(key)) this.sources.set(key, this.open(m));
                    const source = await this.sources.get(key);
                    this.sources.set(key, source);
                } else if (m.kind === 'image') this.still(m, key);
                else if (!bro.media.probe(this.path(m))) throw new Error('nothing here can read it');
            } catch (e) {
                this.sources.delete(key);
                this.problems.set(key, (m.kind === 'image' || m.kind === 'video' || m.kind === 'sound') && gone(this.path(m)) ? GONE : String((e && e.message) || e));
            }
        }));
        return [...used].filter((id) => this.problem(film, id)).map((media) => ({ media, message: this.problem(film, media) }));
    }

    /** The media whose files are not where they were, by id. */
    lost(film) { return Object.keys(film.media).filter((id) => this.problem(film, id) === GONE); }

    /** Try again what could not be opened. */
    retry() {
        this.problems.clear();
        for (const [path, sound] of this.sounds) if (!sound) this.sounds.delete(path);
    }

    async open(m) {
        if (m.kind === 'html') return this.openPage(m);
        let made = m.path ? await import(this.path(m)) : registered.get(m.name);
        if (made && made.default && !made.draw && !made.create) made = made.default;
        const width = m.width || 1280, height = m.height || 720;
        if (m.kind === 'canvas') {
            if (!made || typeof made.draw !== 'function') throw new Error(`${m.path || m.name} has no draw()`);
            const c = canvasOf(width, height);
            return (t, params, words = null) => {
                c.ctx.reset();
                const quiet = words && listen(c.ctx, words);
                try { made.draw(c.ctx, { t, width, height, params }); } finally { if (quiet) quiet(); }
                return c;
            };
        }
        if (!made || typeof made.create !== 'function') throw new Error(`${m.path || m.name} has no create()`);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        this.place(canvas, width, height);
        const scene = canvas.getContext('scene');
        if (!scene) { canvas.remove(); throw new Error('there is no 3D here'); }
        const show = await made.create(scene, { width, height, params: m.params || {} }), c = canvasOf(width, height);
        return (t, params) => {
            const own = show && show.seek ? show : made;
            own.seek(t, { scene, width, height, params });
            const p = scene.captureFrame(width, height);
            c.ctx.putImageData(new ImageData(clamped(p.data), p.width, p.height), 0, 0);
            return c;
        };
    }

    // On the page, for it to be live, but where no one sees it.
    place(el, width, height) {
        if (!this.host) {
            this.host = document.createElement('div');
            this.host.style.cssText = 'position:fixed;left:-20000px;top:0;width:1px;height:1px;pointer-events:none;';
            this.host.setAttribute('aria-hidden', 'true');
            document.body.append(this.host);
        }
        el.style.cssText = `position:absolute;left:0;top:0;border:0;width:${width}px;height:${height}px;`;
        this.host.append(el);
    }

    async openPage(m) {
        const f = document.createElement('iframe'), width = m.width || 1920, height = m.height || 1080;
        await new Promise((resolve, reject) => {
            f.addEventListener('load', resolve);
            f.addEventListener('error', () => reject(new Error('the page did not load')));
            f.src = m.html !== undefined ? '/lib/film/blank/' : this.path(m);
            this.place(f, width, height);
        });
        const doc = f.contentDocument, win = f.contentWindow;
        if (!doc) throw new Error('the page did not load');
        if (m.html !== undefined) doc.body.innerHTML = m.html;
        const c = canvasOf(width, height), moving = new Set();
        return (t, params) => {
            if (win && typeof win.seek === 'function') win.seek(t, { width, height, params });
            // One that has ended is no longer listed, and is wanted again when time goes back.
            // Asked of the element: bro's document.getAnimations() answers for the script's own document.
            for (const a of doc.documentElement.getAnimations({ subtree: true })) moving.add(a);
            for (const a of moving) { a.pause(); a.currentTime = t * 1000; }
            doc.documentElement.getBoundingClientRect();
            const p = f.capture();
            if (!p) return null;
            c.ctx.putImageData(new ImageData(clamped(p.data), p.width, p.height), 0, 0);
            return c;
        };
    }

    still(m, key) {
        const kept = this.stills.use(key);
        if (kept) return kept;
        const p = bro.image.decodeOriented(this.path(m));
        if (!p || p.error || !(p.width > 0)) throw new Error((p && p.error) || 'the picture cannot be read');
        const c = canvasOf(p.width, p.height);
        c.ctx.putImageData(new ImageData(clamped(p.pixels), p.width, p.height), 0, 0);
        return this.stills.keep(key, c);
    }

    /**
     * What a layer shows: { image, width, height }, or null when there is nothing. Videos
     * are read at `scale` of their size, and come as `pixels` as well, to be graded.
     * `words`: a list to put what a drawing writes in.
     */
    picture(film, layer, scale = 1, words = null) {
        const m = film.media[layer.media];
        if (!m) return null;
        const key = this.keyOf(m);
        if (this.problems.has(key)) return null;
        try {
            if (m.kind === 'image') return this.still(m, key);
            if (m.kind === 'video') return this.videoFrame(m, layer, scale);
            const show = this.sources.get(key);
            return typeof show === 'function' ? show(layer.source, layer.params || {}, words) : null;
        } catch (e) {
            this.problems.set(key, String((e && e.message) || e));
            return null;
        }
    }

    // The second half of a clip cut in two goes on where the first one is: with its reader, so
    // that neither the cut nor playing over it has to find the place in the file again.
    takeOver(name, source) {
        const file = name.slice(name.indexOf('|'));
        for (const [other, r] of this.readers) {
            if (!other.endsWith(file) || r.time < 0 || r.time > source + 1e-6 || source - r.time > ON) continue;
            // Two of one file in one picture, a little apart, would take it from each other for ever.
            if (r.turn === this.turn && !same(r.time, source)) continue;
            this.readers.delete(other);
            return this.readers.keep(name, r);
        }
        return null;
    }

    videoFrame(m, layer, scale) {
        // One reader to a clip: two clips of one file in a dissolve would have it seek for each frame.
        const name = layer.clip + '|' + this.path(m);
        let r = this.readers.use(name) || this.takeOver(name, layer.source);
        if (!r) r = this.readers.keep(name, { video: bro.media.openVideo(this.path(m)), bytes: null, shown: null, time: -1 });
        r.turn = this.turn;
        const w = Math.max(2, Math.round(r.video.width * Math.min(1, scale))), h = Math.max(2, Math.round(r.video.height * Math.min(1, scale)));
        if (!r.shown || r.shown.width !== w || r.shown.height !== h) {
            r.shown = canvasOf(w, h);
            r.bytes = new Uint8Array(w * h * 4);
            r.time = -1;
        }
        if (!same(r.time, layer.source)) {
            // The same moment of the file, for another clip: both sides of a dissolve over a cut.
            for (const [other, o] of this.readers) if (same(o.time, layer.source) && o.shown.width === w && o.shown.height === h && other.endsWith(name.slice(name.indexOf('|')))) return o.shown;
            const f = r.video.frameAt(layer.source, { width: w, height: h, into: r.bytes });
            if (!f) return null;
            r.time = layer.source;
            r.shown.pixels = clamped(r.bytes);
            r.shown.ctx.putImageData(new ImageData(r.shown.pixels, w, h), 0, 0);
        }
        return r.shown;
    }

    /** A media's whole sound: { sampleRate, channels, duration, samples }, or null when it has none. */
    sound(m) {
        const path = this.path(m);
        if (!this.sounds.has(path)) {
            let s = null;
            try { s = bro.media.decodeAudio(path); } catch (e) { this.problems.set(this.keyOf(m), String((e && e.message) || e)); }
            this.sounds.set(path, s);
        }
        return this.sounds.get(path);
    }

    /** Let go of the sounds of files that a film does not use. */
    trim(film) {
        const used = new Set(Object.values(film.media).filter((m) => m.path).map((m) => this.path(m)));
        for (const p of this.sounds.keys()) if (!used.has(p)) this.sounds.delete(p);
    }

    dispose() {
        if (this.host) this.host.remove();
        this.host = null;
        for (const k of [this.sources, this.readers, this.stills, this.sounds, this.problems]) k.clear();
    }
}
