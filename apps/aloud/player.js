// Plays what is said, one message at a time, in the order it came.

import { Level, Pace, boop } from './sound.js';

const AHEAD = 0.12;          // seconds of sound that must be there before one starts
const QUIET = 20;             // seconds of silence after which a voice is announced

export class Player {
    /**
     * @param {Object} o
     * @param {Object} o.settings volume, ceiling, speed
     * @param {function(string): number} o.volumeOf of one who speaks, 0..2
     * @param {function(Object, string)} o.change (message, 'speaking' | 'said' | 'skipped')
     */
    constructor(o) {
        this.o = o;
        this.context = new AudioContext();
        this.main = this.context.createGain();
        this.main.connect(this.context.destination);
        this.rate = 24000;
        this.queue = [];
        this.now = null;
        this.paused = false;
        this.quietSince = -QUIET;     // when the last one ended, in the context's time
        this.announced = 0;
        this.volume();
    }

    volume() { this.main.gain.value = this.o.settings.volume; if (this.now) this.now.out.gain.value = this.o.volumeOf(this.now.message.from); }

    /** One that has just come: before what is only being caught up on.
     * @param {Object} message { from, sound: Float32Array[], whole } */
    add(message) {
        const old = this.queue.findIndex((m) => m.late);
        message.late = false;
        message.live = true;
        this.queue.splice(old < 0 ? this.queue.length : old, 0, message);
        this.look();
    }

    /** One to catch up on, after all that waits. */
    later(message) { message.late = true; message.live = false; this.queue.push(message); this.look(); }

    first(message) { message.live = false; this.queue.unshift(message); if (this.now) this.skip(); else this.look(); }

    pause(paused) {
        this.paused = paused;
        if (paused) this.context.suspend(); else this.context.resume();
        this.look();
    }

    skip() { if (this.now) this.end('skipped'); }

    /** More of a message's sound has come, or the last of it. */
    look() {
        if (!this.now && !this.paused) {
            const next = this.queue[0];
            if (!next) return;
            if (next.failed || (next.whole && !next.sound.length)) { this.queue.shift(); this.o.change(next, 'skipped'); return this.look(); }
            const there = next.sound.reduce((n, s) => n + s.length, 0) / this.rate;
            if (!next.whole && there < AHEAD) return;
            this.queue.shift();
            const out = this.context.createGain();
            out.gain.value = this.o.volumeOf(next.from);
            out.connect(this.main);
            this.now = { message: next, out, taken: 0, at: 0, sources: new Set(), level: new Level(), pace: new Pace(this.o.settings.speed), closed: false };
            if (next.live && this.o.settings.boop && this.context.currentTime - this.quietSince >= QUIET) this.now.at = this.announce();
            this.o.change(next, 'speaking');
        }
        if (this.now) this.feed();
    }

    /** @returns {number} when a voice may begin after it */
    announce() {
        const x = boop(this.rate), buffer = this.context.createBuffer(1, x.length, this.rate), source = this.context.createBufferSource(), at = this.context.currentTime + 0.03;
        buffer.copyToChannel(x, 0);
        source.buffer = buffer;
        source.connect(this.main);
        source.start(at);
        this.announced++;
        return at + 0.75;
    }

    feed() {
        const n = this.now, m = n.message;
        while (this.now === n && n.taken < m.sound.length) this.play(n, m.sound[n.taken++], false);
        if ((m.whole || m.failed) && !n.closed) { n.closed = true; this.play(n, new Float32Array(0), true); this.over(n); }
    }

    play(n, piece, last) {
        const x = n.pace.push(n.level.push(piece, this.o.settings.ceiling), last);
        if (!x.length) return;
        const buffer = this.context.createBuffer(1, x.length, this.rate), source = this.context.createBufferSource();
        buffer.copyToChannel(x, 0);
        source.buffer = buffer;
        source.connect(n.out);
        n.at = Math.max(n.at, this.context.currentTime + 0.03);
        source.start(n.at);
        n.at += x.length / this.rate;
        n.sources.add(source);
        source.onended = () => { n.sources.delete(source); this.over(n); };
    }

    over(n) { if (this.now === n && n.closed && !n.sources.size) this.end('said'); }

    end(how) {
        const n = this.now;
        this.now = null;
        this.quietSince = this.context.currentTime;
        for (const s of n.sources) { s.onended = null; try { s.stop(); } catch { /* it had not begun */ } }
        n.out.disconnect();
        this.o.change(n.message, how);
        this.look();
    }
}
