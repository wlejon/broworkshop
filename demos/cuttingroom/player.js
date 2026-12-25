// Plays the film: sound from Web Audio, whose clock everything follows, and pictures from <video>s that
// are opened a little before they are wanted, drawn on one canvas.

import { at, boxAt, end, fade, lengthOf, mediaOf } from './edit.js';

const AHEAD = 1.5;    // seconds a picture is made ready before its cut
const SPARE = 12;     // <video>s kept open for the next cut

export class Player {
    /** `sounds`: a Map of media id to AudioBuffer. */
    constructor(canvas, sounds) {
        this.canvas = canvas; this.g = canvas.getContext('2d', { alpha: false }); this.sounds = sounds;
        this.ac = new AudioContext({ latencyHint: 'interactive' }); this.out = this.ac.createGain(); this.out.connect(this.ac.destination);
        this.playing = false; this.frame = 0; this.strips = new Map(); this.slots = new Map(); this.spare = []; this.late = 0;
        this.shown = null;
    }

    /** Takes a changed film; playing, it goes on where it is. */
    set film(film) {
        const before = this._film; this._film = film; this.shown = null;
        if (film.width !== this.canvas.width) this.canvas.width = film.width; if (film.height !== this.canvas.height) this.canvas.height = film.height;
        for (const t of film.tracks) if (t.kind === 'a' && !this.strips.has(t.id)) {
            const gain = this.ac.createGain(), meter = this.ac.createAnalyser(); meter.fftSize = 1024; meter.smoothingTimeConstant = 0; gain.connect(meter).connect(this.out);
            this.strips.set(t.id, { gain, meter, data: new Float32Array(1024), level: 0, sources: new Map() });
        }
        for (const [id, s] of this.strips) if (!film.tracks.some((t) => t.id === id)) { for (const n of s.sources.values()) n.stop(); s.gain.disconnect(); s.meter.disconnect(); this.strips.delete(id); }
        this.balance();
        if (this.playing) for (const t of film.tracks) if (t.kind === 'a') {
            const was = before?.tracks.find((o) => o.id === t.id);
            if (was?.clips !== t.clips) this.sound(t, this.now());
        }
    }
    get film() { return this._film; }

    now() { return this.playing ? this.from + (this.ac.currentTime - this.since) * this.film.fps : this.frame; }

    balance() {
        const some = (kind) => this.film.tracks.some((t) => t.kind === kind && t.solo), solo = { a: some('a'), v: some('v') };
        this.heard = new Set(this.film.tracks.filter((t) => !t.mute && (!solo[t.kind] || t.solo)).map((t) => t.id));
        for (const t of this.film.tracks) this.strips.get(t.id)?.gain.gain.setTargetAtTime(this.heard.has(t.id) ? t.gain ?? 1 : 0, this.ac.currentTime, 0.01);
    }

    play() {
        if (this.playing) return;
        if (this.frame >= lengthOf(this.film)) this.frame = 0;
        this.prepare(this.frame); this.playing = true; this.from = this.frame; this.since = this.ac.currentTime + 0.05; this.ac.resume();
        for (const t of this.film.tracks) if (t.kind === 'a') this.sound(t, this.frame);
    }
    pause() {
        if (!this.playing) return;
        const f = Math.max(0, Math.round(this.now())); this.playing = false; this.hush();
        for (const s of this.slots.values()) s.v.pause();
        this.frame = f; this.shown = null;
    }
    seek(f) {
        f = Math.max(0, Math.min(Math.round(f), lengthOf(this.film)));
        const go = this.playing; if (go) this.pause(); this.frame = f; this.shown = null; if (go) this.play();
    }
    hush() { for (const s of this.strips.values()) { for (const n of s.sources.values()) n.stop(); s.sources.clear(); } }

    // A track's clips from frame f on, each a source with its fades, all set going at once.
    sound(track, f) {
        const strip = this.strips.get(track.id), fps = this.film.fps;
        for (const n of strip.sources.values()) n.stop(); strip.sources.clear();
        for (const c of track.clips) {
            const buffer = this.sounds.get(c.media); if (!buffer || end(c) <= f) continue;
            const n = voice(this.ac, buffer, c, fps, this.since - this.from / fps, f, strip.gain);
            strip.sources.set(c.id, n); n.onended = () => { if (strip.sources.get(c.id) === n) strip.sources.delete(c.id); };
        }
    }

    /** How loud each sound track is now: its id to 0..1, falling slowly. */
    levels(out) {
        for (const [id, s] of this.strips) {
            let top = 0;
            if (this.playing) { s.meter.getFloatTimeDomainData(s.data); for (let i = 0; i < 1024; i++) { const v = Math.abs(s.data[i]); if (v > top) top = v; } }
            s.level = Math.max(top, s.level * 0.93); out.set(id, s.level);
        }
        return out;
    }

    // The <video> of a clip: its own, the one of the clip it goes on from, a spare, or a new one.
    slot(track, c) {
        let s = this.slots.get(c.id); if (s) return s;
        const m = mediaOf(this.film, c); if (!m) return null;
        const i = track.clips.indexOf(c), p = track.clips[i - 1];
        if (p && p.media === c.media && end(p) === c.start && p.in + p.len === c.in && this.slots.has(p.id)) {
            s = this.slots.get(p.id); s.shared = true; this.slots.set(c.id, s); return s;
        }
        const k = this.spare.findIndex((x) => x.media === c.media);
        if (k >= 0) s = this.spare.splice(k, 1)[0];
        else { const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.playsInline = true; v.src = m.url; s = { v, media: c.media }; }
        this.slots.set(c.id, s); return s;
    }

    // Opens what is wanted from f to a little after, set where each will begin, and lets go what is over.
    prepare(f) {
        const { fps, tracks } = this.film, wanted = new Set();
        for (const t of tracks) if (t.kind === 'v') for (const c of t.clips) {
            if (end(c) <= f || c.start > f + AHEAD * fps) continue;
            const had = this.slots.has(c.id), s = this.slot(t, c); if (!s) continue; wanted.add(s);
            if (!had && c.start > f && !(s.shared && s.v.paused === false)) this.put(s, c.in / fps);
        }
        for (const [id, s] of this.slots) if (!wanted.has(s)) { this.slots.delete(id); if (!this.spare.includes(s)) { s.v.pause(); s.shared = false; this.spare.push(s); } }
        while (this.spare.length > SPARE) { const s = this.spare.shift(); s.v.removeAttribute('src'); s.v.load(); }
    }
    put(s, to) {
        if (s.v.readyState < 1 || s.v.seeking) { s.next = to; if (!s.waits) { s.waits = true; const go = () => { s.waits = false; const n = s.next; s.next = null; if (n !== null) this.put(s, n); this.shown = null; }; s.v.addEventListener(s.v.readyState < 1 ? 'loadedmetadata' : 'seeked', go, { once: true }); } return; }
        if (Math.abs(s.v.currentTime - to) > 0.5 / this.film.fps) { s.v.currentTime = to + 0.001; this.shown = null; }
    }

    /** Draws the frame it is at. True when the film has run out. */
    draw() {
        const film = this.film, { fps, width: W, height: H } = film, now = this.now(), f = Math.max(0, now);
        if (this.playing && f >= lengthOf(film)) { this.pause(); this.frame = lengthOf(film); return true; }
        this.prepare(f);
        if (!this.playing && this.shown === f) return false;
        const g = this.g; g.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
        let waiting = false;
        for (const t of film.tracks) {
            if (t.kind !== 'v' || !this.heard.has(t.id)) continue;
            const c = at(t, f); if (!c) continue;
            const s = this.slots.get(c.id); if (!s) continue; const v = s.v, want = (c.in + f - c.start) / fps;
            if (this.playing && now >= this.from) {
                if (v.paused && v.readyState >= 1) { if (Math.abs(v.currentTime - want) > 0.1) this.put(s, want); v.play().catch(() => {}); }
                else if (Math.abs(v.currentTime - want) > 0.15 && !v.seeking) { this.late++; this.put(s, want); }
            } else if (!this.playing) this.put(s, want);
            if (v.seeking) waiting = true;   // it shows the picture before until then
            if (v.readyState < 2) { waiting = true; continue; }
            paint(g, v, c, f, W, H);
        }
        this.shown = this.playing || waiting ? null : f;
        return false;
    }
}

/** A clip's sound with its fades, set going from frame f on, where the film's start is at `zero` on the context's clock. */
export function voice(ac, buffer, c, fps, zero, f, into) {
    const from = Math.max(f, c.start), t0 = Math.max(ac.currentTime, zero + from / fps), t1 = zero + end(c) / fps;
    const n = ac.createBufferSource(), g = ac.createGain(), loud = c.gain ?? 1; n.buffer = buffer; n.connect(g).connect(into);
    g.gain.setValueAtTime(loud * fade(c, from), t0);
    if (c.fadeIn && from < c.start + c.fadeIn) g.gain.linearRampToValueAtTime(loud, zero + (c.start + c.fadeIn) / fps);
    if (c.fadeOut) { const s = zero + (end(c) - c.fadeOut) / fps; if (s > t0) g.gain.setValueAtTime(loud, s); g.gain.linearRampToValueAtTime(0, t1); }
    n.start(t0, (c.in + from - c.start) / fps, t1 - t0); return n;
}

/** A picture `v` as clip `c` shows it at frame f on a page W by H: its part seen, filling its box. */
export function paint(g, v, c, f, W, H) {
    const [bx, by, bw, bh] = boxAt(c, f), w = bw * W, h = bh * H, vw = v.videoWidth ?? v.width, vh = v.videoHeight ?? v.height, [lx, ly, zoom] = c.look ?? [0.5, 0.5, 1];
    if (w < 1 || h < 1 || !vw) return;
    const k = Math.max(w / vw, h / vh) * zoom, sw = w / k, sh = h / k, sx = Math.max(0, Math.min(vw - sw, lx * vw - sw / 2)), sy = Math.max(0, Math.min(vh - sh, ly * vh - sh / 2));
    g.globalAlpha = (c.gain ?? 1) * fade(c, f); g.drawImage(v, sx, sy, sw, sh, bx * W, by * H, w, h); g.globalAlpha = 1;
}
