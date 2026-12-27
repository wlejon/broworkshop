// What was given to be said, one after the other: each becomes speech only
// when the one before it has, and goes to everybody who listens. No DOM, no
// sockets, no model: server.js brings those.

export const LONGEST = 600;          // characters; what is heard is short
const KEPT = 60;                     // how many are told to somebody who comes later
export const KINDS = ['done', 'question', 'trouble', 'note'];

export class Refused extends Error {}
const need = (ok, what) => { if (!ok) throw new Refused(what); };

/** How long a text may take to say, in seconds: a take beyond it has lost its way. */
export const longest = (text) => 4 + text.length * 0.16;

export class Said {
    /**
     * @param {Object} o
     * @param {string[]} o.voices the speakers there are
     * @param {function(string, string, number, function(Float32Array): boolean): Promise<void>} o.speak
     *   (text, voice, seed, onSound); onSound's false asks it to stop
     * @param {function(Object|{id: number, samples: Float32Array})} o.tell to all listeners
     * @param {function(): number} o.listeners how many there are
     * @param {Object<string, string>} [o.given] who -> voice, as kept
     * @param {function(Object<string, string>)} [o.keep] when that changes
     */
    constructor(o) {
        this.o = o;
        this.given = { ...o.given };
        this.all = [];
        this.waiting = [];
        this.next = 1;
        this.busy = false;
    }

    /** @returns {{id: number, listeners: number, waiting: number}} */
    add({ from, text, kind = 'note' } = {}) {
        need(typeof from === 'string' && from.trim() && from.length <= 40, 'from is who speaks, up to 40 characters');
        need(typeof text === 'string' && text.trim(), 'text is what to say');
        need(text.length <= LONGEST, 'text is up to ' + LONGEST + ' characters: say less, and write the rest');
        need(KINDS.includes(kind), 'kind is one of ' + KINDS.join(', '));
        const one = { id: this.next++, from: from.trim(), text: text.trim().replace(/\s+/g, ' '), kind, at: Date.now(), state: 'waiting' };
        const listeners = this.o.listeners();
        this.voiceOf(one.from);
        if (!listeners) one.state = 'missed';
        this.all.push(one);
        if (this.all.length > KEPT) this.all.shift();
        this.o.tell({ add: one, voices: this.given });
        if (listeners) { this.waiting.push(one); this.work(); }
        return { id: one.id, listeners, waiting: this.waiting.length + (this.busy ? 1 : 0) };
    }

    /** Whoever speaks for the first time gets the voice the fewest others have. */
    voiceOf(from) {
        if (!this.o.voices.includes(this.given[from])) {
            const count = (v) => Object.values(this.given).filter((g) => g === v).length;
            this.setVoice(from, this.o.voices.reduce((best, v) => (count(v) < count(best) ? v : best)));
        }
        return this.given[from];
    }

    setVoice(from, voice) {
        need(typeof from === 'string' && from.length <= 40, 'from is who speaks');
        need(this.o.voices.includes(voice), 'voice is one of ' + this.o.voices.join(', '));
        this.given[from] = voice;
        if (this.o.keep) this.o.keep(this.given);
        this.o.tell({ voices: this.given });
    }

    /** Say one again: one that was missed, or whose sound the listener no longer has. */
    again(id) {
        const one = this.all.find((o) => o.id === id);
        if (!one || one.state === 'waiting' || one.state === 'coming') return;
        this.state(one, 'waiting');
        this.waiting.push(one);
        this.work();
    }

    state(one, state) {
        one.state = state;
        this.o.tell({ id: one.id, state });
    }

    async work() {
        if (this.busy) return;
        this.busy = true;
        for (let one; (one = this.waiting.shift());) {
            const voice = this.voiceOf(one.from);
            let good = false;
            for (let seed = 1; seed <= 2 && !good; seed++) {
                let n = 0, over = false;
                this.state(one, 'coming');     // a listener forgets what came of an earlier take
                try {
                    await this.o.speak(one.text, voice, seed, (samples, rate) => {
                        n += samples.length;
                        over = over || n > longest(one.text) * rate;
                        if (!over) this.o.tell({ id: one.id, samples });
                        return !over;
                    });
                    good = !over && n > 0;
                } catch (e) { console.log('ERROR saying ' + one.id + ': ' + (e.message || e)); }
            }
            this.state(one, good ? 'whole' : 'failed');
        }
        this.busy = false;
    }
}
