// The microphone. It is open in two cases only: while talking, and while the
// person looks at the microphones in the settings (`preview`, which goes
// nowhere). `state` always says which.
//
// What the others get is the track, with the echo of our speakers and the
// room's noise taken out. The gate and the bars go by the loudness of the
// input itself, which bro.audio.inputLevel() tells without opening a track.

import { Gate, Loudness } from './gate.js';

const PIECE_MS = 10;
const CREST = 4;           // a voice's peaks over its loudness, about

export class Mic {
    /**
     * @param {Object} on level(rms), voice(boolean), gain(number), change(), lost(message): it is closed,
     *   track(track): another one while it is open, trouble(message)
     */
    constructor(on) {
        this.on = on;
        this.all = [];                        // the inputs there are, { id, name }, the system's own first
        this.track = null;
        this.preview = false;
        this.opening = null;
        this.changing = null;
        this.openedFor = '';                  // the choice the track was opened for
        this.refused = null;                  // a choice that did not open, not tried again by itself
        this.wanted = { id: '', name: '' };   // chosen by the person; '' is the system's own
        this.gated = true;
        this.echo = true;                     // take out what the speakers play
        this.others = () => false;            // whether others are heard just now
        this.gate = new Gate();
        this.loudness = new Loudness();
        this.voice = true;
        this.used = null;                     // the input in use
        this.heard = null;                    // its loudness, as last asked
        this.timer = 0;
        this.last = 0;
    }

    /** 'off', 'preview' or 'live' */
    get state() { return this.track || this.opening ? 'live' : this.preview ? 'preview' : 'off'; }

    /** The input in use is not the one the person chose: that one is not connected. */
    get wrong() {
        return !!this.wanted.id && !!this.used && this.used.id !== this.wanted.id;
    }

    /** Asks which inputs there are now. */
    async refresh() {
        this.all = (await navigator.mediaDevices.enumerateDevices())
            .filter((d) => d.kind === 'audioinput').map((d) => ({ id: d.deviceId, name: d.label }));
        this.look();
    }

    /** Looks which input is in use, and turns to the one chosen when it is there again. */
    look() {
        const { all } = this;
        // The system's own does not end when it is unplugged, but is silent till there is another.
        if (this.track && !all.length) { this.used = null; this.fail('The microphone is not connected any more.'); return; }
        // A device plugged in somewhere else has another id and the same name.
        if (this.wanted.id && !all.some((d) => d.id === this.wanted.id)) {
            const same = all.find((d) => d.name === this.wanted.name);
            if (same) this.wanted = { id: same.id, name: same.name };
        }
        const id = this.track ? this.track.getSettings().deviceId : this.wanted.id;
        const used = all.find((d) => id && d.id === id) || all[0] || null;
        const changed = (used && used.id) !== (this.used && this.used.id);
        this.used = used;
        if (changed) {
            this.gate = new Gate();
            this.on.change();
        }
        const back = this.wrong && this.wanted.id !== this.refused && all.some((d) => d.id === this.wanted.id);
        if (this.track && !this.changing && back) this.change();
    }

    choose(device) {
        this.wanted = device ? { id: device.id, name: device.name } : { id: '', name: '' };
        this.refused = null;
        if (this.track && this.openedFor !== this.wanted.id) this.change();
        this.look();
        this.on.change();
    }

    /** A track of the input chosen, and for which choice it is. */
    async ask() {
        await this.refresh();
        const choice = this.wanted.id;
        const audio = { echoCancellation: this.echo, noiseSuppression: true, autoGainControl: false };
        if (choice) audio.deviceId = choice;
        const stream = await navigator.mediaDevices.getUserMedia({ audio });
        return { track: stream.getAudioTracks()[0], choice };
    }

    take(track, choice) {
        this.track = track;
        this.openedFor = choice;
        track.onended = () => { if (this.track === track) this.fail('The microphone stopped.'); };
        this.gate = new Gate();
        this.loudness = new Loudness();
    }

    /** Opens it to be heard. Resolves with the track; rejects when there is none, or it is refused. */
    async open() {
        if (this.track) return this.track;
        if (this.opening) {
            await this.opening;
            return this.track;
        }
        const mine = this.opening = this.ask();
        try {
            const { track, choice } = await mine;
            if (this.opening !== mine) {    // closed meanwhile
                track.stop();
                throw new Error('the microphone was closed again');
            }
            this.take(track, choice);
        } finally {
            if (this.opening === mine) this.opening = null;
        }
        this.setEcho(this.echo);        // (switched meanwhile)
        if (this.openedFor !== this.wanted.id) this.change();
        this.look();
        this.listen();
        this.on.change();
        return this.track;
    }

    /** From the input it is open on to the one chosen since, without a stop. */
    async change() {
        const mine = this.changing = {};
        let track, choice;
        try {
            ({ track, choice } = await this.ask());
        } catch (_) {
            if (this.changing !== mine) return;
            this.changing = null;
            this.refused = this.wanted.id;
            this.on.trouble('That microphone could not be opened. You are heard through the one before.');
            return;
        }
        if (this.changing !== mine || !this.track) return track.stop();
        this.changing = null;
        const old = this.track;
        old.onended = null;
        this.take(track, choice);
        this.on.track(track);
        old.stop();
        this.look();
        this.on.change();
    }

    close() {
        const track = this.track;
        this.track = null;
        this.opening = this.changing = null;
        if (track) {
            track.onended = null;
            track.stop();
        }
        this.settle();
    }

    /** Listens to it for the settings only; nothing of it leaves the machine. */
    setPreview(on) {
        if (this.preview === on) return;
        this.preview = on;
        this.look();
        if (on) this.listen();
        this.settle();
    }

    setEcho(on) {
        this.echo = on;
        if (this.track) this.track.applyConstraints({ echoCancellation: on }).catch(() => {});
    }

    fail(message) {
        this.preview = false;
        this.close();
        this.on.lost(message);
    }

    settle() {
        if (this.state === 'off') {
            clearInterval(this.timer);
            this.timer = 0;
            this.heard = null;
            this.on.level(0);
        }
        this.on.change();
    }

    // ---- how loud --------------------------------------------------------------

    listen() {
        if (this.timer) return;
        this.last = performance.now();
        this.timer = setInterval(() => this.hear(), PIECE_MS);
    }

    hear() {
        const now = performance.now();
        const pieces = Math.min(10, Math.floor((now - this.last) / PIECE_MS));
        if (pieces < 1) return;
        this.last = now;
        try {
            this.heard = this.used ? bro.audio.inputLevel(this.used.id) : null;
        } catch (e) {
            this.heard = null;
            if (e.name === 'NotAllowedError') this.fail('Talk is not allowed to use the microphone.');
            return;
        }
        if (!this.heard) return;
        const { rms, peak } = this.heard;
        this.on.level(rms);
        // `rms` is of a tenth of a second; the peak says at once that a word begins, and that it is over.
        if (this.track) for (let i = 0; i < pieces; i++) this.piece(peak / CREST, rms, now);
    }

    piece(quick, rms, now) {
        const voice = this.gate.push(quick, now);
        const passes = voice || !this.gated;
        if (passes !== this.voice) {
            this.voice = passes;
            this.on.voice(passes);
        }
        // The input hears our speakers too: nothing is learnt about our voice from the others'.
        const gain = this.loudness.push(rms, voice && !this.others());
        if (gain !== null) this.on.gain(gain);
    }

    /** How loud any input is, 0..1, for its bar. Asked for a while, it is listened to; then no more. */
    levelOf(id) {
        if (this.used && id === this.used.id) return this.heard ? this.heard.rms : 0;
        try {
            const level = bro.audio.inputLevel(id);
            return level ? level.rms : 0;
        } catch (_) { return 0; }
    }

    setGated(on) {
        this.gated = on;
        if (!on && !this.voice) {
            this.voice = true;
            this.on.voice(true);
        }
    }
}
