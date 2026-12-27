// Plays what is said, one message at a time, in the order it came.

import { Level, Pace } from './sound.js';

const AHEAD = 0.12;          // seconds of sound that must be there before one starts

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
        this.volume();
    }

    volume() { this.main.gain.value = this.o.settings.volume; if (this.now) this.now.out.gain.value = this.o.volumeOf(this.now.message.from); }

    /** @param {Object} message { from, sound: Float32Array[], whole } */
    add(message) { this.queue.push(message); this.look(); }

    first(message) { this.queue.unshift(message); if (this.now) this.skip(); else this.look(); }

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
            this.o.change(next, 'speaking');
        }
        if (this.now) this.feed();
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
        for (const s of n.sources) { s.onended = null; try { s.stop(); } catch { /* it had not begun */ } }
        n.out.disconnect();
        this.o.change(n.message, how);
        this.look();
    }
}
