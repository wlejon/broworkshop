// player.js — the piece heard, the mixer's hand on it, the note just written, and a
// MIDI keyboard.

import { Recording } from './mixer.js';

const S = bro.score;

export class Player {
    constructor(app) {
        this.app = app;
        this.playback = null;
        this.soundfont = null;
        this.silent = false;            // nothing is ever heard: for tests
        this.muted = new Set();         // names of parts, not their numbers: they can be moved
        this.alone = new Set();
        this.said = null;
    }
    get playing() { return !!this.playback && !this.playback.stopped; }

    /** From a place on, or from the start. */
    play(place) {
        this.stop();
        if (this.silent) return;
        const { score } = this.app.edit, { performance } = this.app.how;
        // The parts at full, and the mixer over them, so that a slider is heard at once.
        const full = score.clone();
        for (const p of full.parts) p.volume = 1;
        this.parts = score.parts.slice();
        this.follow(full.play({ performance, from: this.timeOf(performance, place), soundfont: this.soundfont || undefined }));
        this.mix();
    }
    /** A mix of the piece, from a place on or from the start. */
    playMix(result, performance, place) {
        this.stop();
        if (this.silent) return;
        this.parts = this.app.edit.score.parts.slice();
        this.follow(new Recording(result, performance, this.timeOf(performance, place)));
    }
    timeOf(performance, place) { const b = place && performance.bars.find((x) => x.bar === place.bar); return b ? performance.timeAt(b.quarter + S.fraction(place.at || 0).valueOf() * 4) : 0; }
    follow(mine) {
        const { app } = this;
        this.playback = mine;
        mine.ended.then(() => { if (this.playback === mine) { this.playback = null; app.playingChanged(); } });
        app.page.view.follow(mine);
        app.playingChanged();
    }
    stop() { const p = this.playback; this.playback = null; if (p) { p.stop(); this.app.playingChanged(); } }

    /** Every part as loud as its slider, its M and the S of others say. */
    mix() {
        if (!this.playing) return;
        this.app.edit.score.parts.forEach((part, i) => {
            if (i >= this.parts.length) return;
            const was = this.parts[i].pan, shift = part.pan === null || part.pan === undefined ? 0 : part.pan - (was === null || was === undefined ? 0 : was);
            this.playback.mix(i, this.heard(part) ? part.volume : 0, shift);
        });
    }
    heard(part) { return !this.muted.has(part.name) && (!this.app.edit.score.parts.some((p) => this.alone.has(p.name)) || this.alone.has(part.name)); }
    toggle(set, part) { if (set.has(part.name)) set.delete(part.name); else set.add(part.name); this.mix(); this.app.mixer.changed(); }

    /** Notes as they sound in a part, for a moment. */
    say(notes, part) {
        if (this.silent || this.playing || !notes.length) return;
        if (this.said) this.said.stop();
        const { name, instrument, program, percussion, clefs, transpose } = part;
        const s = S.create({ bars: 1, tempo: 120, parts: [{ name, instrument, program, percussion, clefs, transpose }] });
        s.parts[0].bars[0].voices[0] = [S.event(notes, 4, 0), S.event([], 4, 0), S.event([], 2, 0)];
        const said = this.said = s.play({ human: 0, phrasing: 0, reverb: 0.15, gain: 0.5, soundfont: this.soundfont || undefined });
        said.ended.then(() => { if (this.said === said) this.said = null; });
    }
}

/** The keys of every MIDI keyboard, those plugged in later too. */
export class Keyboard {
    constructor(app) { this.app = app; this.midi = null; this.on = false; this.held = new Set(); }
    async start() {
        if (!this.midi) {
            this.midi = await navigator.requestMIDIAccess();
            this.midi.onstatechange = (e) => { if (e.port.state === 'connected') this.listen(e.port); this.app.said(); };
        }
        this.on = true;
        this.midi.inputs.forEach((port) => this.listen(port));
    }
    stop() { this.on = false; this.held.clear(); if (this.midi) this.midi.inputs.forEach((port) => { port.onmidimessage = null; }); }
    listen(port) { if (this.on && port.type === 'input') port.onmidimessage = (e) => this.message(e.data); }
    get names() { return this.midi ? [...this.midi.inputs.values()].filter((p) => p.state === 'connected').map((p) => p.name) : []; }

    /** One MIDI message. Keys that are down together are a chord. */
    message([status, key, velocity]) {
        const kind = status & 0xf0;
        if (kind === 0x90 && velocity > 0) {
            const chord = this.held.size > 0;
            this.held.add(key);
            this.app.key(key, chord);
        } else if (kind === 0x80 || kind === 0x90) this.held.delete(key);
    }
}
