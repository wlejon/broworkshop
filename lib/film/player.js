// player.js — watching a film as it is being made. The sound is the clock: the frame shown
// is the one for the moment heard, and frames there is no time for are left out.

import { filmLength } from './film.js';
import { clamp, rateOf } from './time.js';

export class Player {
    /** `sound: false` never opens the sound device. */
    constructor(stage, { sound = true } = {}) {
        this.stage = stage;
        this.sound = sound;
        this.film = null;
        this.frame = 0;
        this.speed = 0;
        this.loop = null;
        this.mix = null;
        this.buffer = null;
        this.source = null;
        this.audio = null;
        this.heard = new Set();
        this.asked = 0;
        this.tick = this.tick.bind(this);
    }

    /** Call `fn(frame)` whenever another frame is shown, or it starts or stops; gives what ends it. */
    onChange(fn) { this.heard.add(fn); return () => this.heard.delete(fn); }

    tell() { for (const fn of this.heard) fn(this.frame); }

    get playing() { return this.speed !== 0; }

    setFilm(film) {
        this.film = film;
        this.frame = clamp(this.frame, 0, Math.max(0, filmLength(film)));
        this.draw();
    }

    /** The sound to go with it (sound.js); without one it plays silently. */
    setMix(mix) {
        this.mix = mix;
        this.buffer = null;
        if (this.playing) this.play(this.speed);
    }

    draw() {
        if (this.film) this.stage.show(this.film, Math.min(this.frame, Math.max(0, filmLength(this.film) - 1)));
    }

    seek(frame) {
        const f = clamp(Math.round(frame), 0, filmLength(this.film));
        if (this.playing) { this.frame = f; this.play(this.speed); return; }
        if (f === this.frame) return;
        this.frame = f;
        this.draw();
        this.tell();
    }

    /** Play at a speed, backwards when negative. Only 1 has sound. */
    play(speed = 1) {
        this.hush();
        const end = filmLength(this.film);
        if (!end) return;
        const [a, b] = this.loop || [0, end];
        if (speed > 0 && this.frame >= b - 1) this.frame = a;
        if (speed < 0 && this.frame <= a) this.frame = b - 1;
        this.speed = speed;
        this.began = this.frame;
        this.at = performance.now() / 1000;
        this.clock = () => performance.now() / 1000 - this.at;
        if (speed === 1 && this.mix && this.sound) this.startSound();
        cancelAnimationFrame(this.asked);
        this.asked = requestAnimationFrame(this.tick);
        this.tell();
    }

    startSound() {
        const { mix } = this;
        if (!this.audio) this.audio = new AudioContext({ sampleRate: mix.sampleRate });
        const { audio } = this;
        if (audio.state === 'suspended') audio.resume();
        if (!this.buffer) {
            this.buffer = audio.createBuffer(2, Math.max(1, mix.length), mix.sampleRate);
            mix.channels.forEach((c, i) => this.buffer.copyToChannel(c, i));
        }
        const s = audio.createBufferSource(), when = audio.currentTime + 0.03, offset = this.frame / rateOf(this.film);
        s.buffer = this.buffer;
        s.connect(audio.destination);
        if (offset < this.buffer.duration) s.start(when, offset);
        this.source = s;
        this.clock = () => Math.max(0, audio.currentTime - when);
    }

    hush() {
        if (!this.source) return;
        try { this.source.stop(); } catch (_) { /* not started: the film was at its end */ }
        this.source.disconnect();
        this.source = null;
    }

    pause() {
        if (!this.playing) return;
        this.speed = 0;
        this.hush();
        cancelAnimationFrame(this.asked);
        this.draw();
        this.tell();
    }

    toggle() { if (this.playing) this.pause(); else this.play(); }

    tick() {
        if (!this.playing) return;
        const [a, b] = this.loop || [0, filmLength(this.film)], f = Math.floor(this.began + this.clock() * rateOf(this.film) * this.speed + 1e-6);
        if (this.speed > 0 ? f >= b : f < a) {
            if (this.loop) { this.frame = this.speed > 0 ? a : b - 1; this.play(this.speed); return; }
            this.frame = this.speed > 0 ? b : a;
            this.pause();
            return;
        }
        if (f !== this.frame) {
            this.frame = f;
            this.draw();
            this.tell();
        }
        this.asked = requestAnimationFrame(this.tick);
    }

    dispose() {
        this.pause();
        this.heard.clear();
        if (this.audio) this.audio.close();
        this.audio = null;
    }
}
