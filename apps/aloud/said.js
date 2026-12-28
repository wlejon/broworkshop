// What was given to be said, one after the other: each becomes speech only
// when the one before it has, and goes to everybody who listens. No DOM, no
// sockets, no model: server.js brings those.

export const LONGEST = 600;          // characters; what is heard is short
const KEPT = 60;                     // how many are told to somebody who comes later
const MOST_THINGS = 12;              // files with one message
export const KINDS = ['done', 'question', 'trouble', 'note'];

/** How a kind is said when its mood is not given. */
const MOOD = { done: { glad: 0.7 }, question: { surprised: 0.4 }, trouble: { worried: 0.8 }, note: {} };
const MOST_MOOD = 1.6;               // beyond it a voice is no longer its own

export class Refused extends Error {}
const need = (ok, what) => { if (!ok) throw new Refused(what); };

/** How long a text may take to say, in seconds: a take beyond it has lost its way. */
export const longest = (text) => 4 + text.length * 0.16;

export class Said {
    /**
     * @param {Object} o
     * @param {string[]} o.voices the speakers there are
     * @param {function(string, string, number, function(Float32Array): boolean): Promise<void>} o.speak
     *   (text, voice, mood, seed, onSound); onSound's false asks it to stop
     * @param {function(Object|{id: number, samples: Float32Array})} o.tell to all listeners
     * @param {function(): number} o.listeners how many there are
     * @param {string[]} [o.moods] the moods there are
     * @param {Object<string, string>} [o.own] who, in lower case -> the voice that is theirs from the start
     * @param {Object<string, string>} [o.given] who -> voice, as kept
     * @param {number} [o.feeling] how much of every mood is heard, 0 to 1.5
     * @param {function(Object<string, string>)} [o.keep] when that changes
     * @param {{all: Object[], add: function(Object), find: function(number): Object, thing: function(string): Object}} [o.kept] what is kept for good (kept.js)
     */
    constructor(o) {
        this.o = o;
        this.given = Object.fromEntries(Object.entries(o.given || {}).filter(([, v]) => o.voices.includes(v)));
        this.feeling = o.feeling ?? 1;
        this.all = (o.kept ? o.kept.all.slice(-KEPT) : []).map((m) => ({ ...m, state: 'missed' }));
        this.waiting = [];
        this.next = this.all.length ? this.all.at(-1).id + 1 : 1;
        this.busy = false;
    }

    /** @returns {{id: number, listeners: number, waiting: number}} */
    add({ from, text, kind = 'note', mood, show = [], quiet = false } = {}) {
        need(typeof from === 'string' && from.trim() && from.length <= 40, 'from is the computer you are on, up to 40 characters');
        need(typeof text === 'string' && text.trim(), 'text is what to say');
        need(text.length <= LONGEST, 'text is up to ' + LONGEST + ' characters: say less, and write the rest');
        need(KINDS.includes(kind), 'kind is one of ' + KINDS.join(', '));
        mood = typeof mood === 'string' ? { [mood]: 1 } : mood ?? MOOD[kind];
        const moods = this.o.moods || [];
        need(mood && typeof mood === 'object' && Object.entries(mood).every(([m, a]) => moods.includes(m) && a >= 0 && a <= MOST_MOOD) || !moods.length,
            'mood is one of ' + moods.join(', ') + ', or how much of each, 0 to ' + MOST_MOOD);
        if (typeof show === 'string') show = [show];
        need(Array.isArray(show) && show.length <= MOST_THINGS, 'show is up to ' + MOST_THINGS + ' files, by the names their upload gave them');
        show = show.map((f) => { const t = this.o.kept && this.o.kept.thing(f); need(t, 'no such file: ' + f + ' (first: curl -T <file> http://…/file/)'); return t; });
        need(typeof quiet === 'boolean', 'quiet is true for what is only to be written');
        from = this.who(from.trim());
        const one = { id: this.next++, from, text: text.trim().replace(/\s+/g, ' '), kind, mood, at: Date.now(), state: 'waiting', ...(show.length ? { show } : {}), ...(quiet ? { quiet } : {}) };
        const listeners = this.o.listeners();
        this.voiceOf(one.from);
        if (!listeners || quiet) one.state = 'missed';
        this.all.push(one);
        if (this.all.length > KEPT) this.all.shift();
        if (this.o.kept) this.o.kept.add(one);
        this.o.tell({ add: one, voices: this.given });
        if (listeners && !quiet) { this.waiting.push(one); this.work(); }
        return { id: one.id, listeners, waiting: this.waiting.length + (this.busy ? 1 : 0) };
    }

    /** `halo` and `Halo` are one. */
    who(from) { return Object.keys(this.given).find((g) => g.toLowerCase() === from.toLowerCase()) || from; }

    /** Everybody keeps one voice: their own from the start, else the one the fewest others have. */
    voiceOf(from) {
        if (!this.o.voices.includes(this.given[from])) {
            const own = this.o.own || {}, count = (v) => [...Object.values(this.given), ...Object.values(own)].filter((g) => g === v).length;
            this.setVoice(from, own[from.toLowerCase()] || this.o.voices.reduce((best, v) => (count(v) < count(best) ? v : best)));
        }
        return this.given[from];
    }

    setVoice(from, voice) {
        need(typeof from === 'string' && from.length <= 40, 'from is who speaks');
        need(this.o.voices.includes(voice), 'voice is one of ' + this.o.voices.join(', '));
        this.given[from] = voice;
        this.keep();
        this.o.tell({ voices: this.given });
    }

    setFeeling(much) {
        need(much >= 0 && much <= 1.5, 'feeling is 0 to 1.5');
        this.feeling = much;
        this.keep();
    }
    keep() { if (this.o.keep) this.o.keep(this.given, this.feeling); }

    /** What is heard: who it is comes first, unless they said so. */
    spoken(one) {
        const name = one.from.toLowerCase();
        return one.text.toLowerCase().startsWith(name) ? one.text : one.from[0].toUpperCase() + one.from.slice(1) + ' here. ' + one.text;
    }

    /** Say one again: one that was missed, or whose sound the listener no longer has. */
    again(id) {
        const old = this.o.kept && this.o.kept.find(id), one = this.all.find((o) => o.id === id) || (old && { ...old, state: 'missed' });
        if (!one || this.waiting.some((o) => o.id === id) || one.state === 'waiting' || one.state === 'coming') return;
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
            const voice = this.voiceOf(one.from), text = this.spoken(one);
            const mood = Object.fromEntries(Object.entries(one.mood || {}).map(([m, a]) => [m, a * this.feeling]));
            let good = false;
            for (let seed = 1; seed <= 2 && !good; seed++) {
                let n = 0, over = false;
                this.state(one, 'coming');     // a listener forgets what came of an earlier take
                try {
                    await this.o.speak(text, voice, mood, seed, (samples, rate) => {
                        n += samples.length;
                        over = over || n > longest(text) * rate;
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
