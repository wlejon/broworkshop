// mixer.js — mixFilm in a Worker, so that the page goes on while a film's sound is made.
//
//   const mixer = new Mixer();
//   const mix = await mixer.mix(film);      // as mixFilm gives it; null when a later call took its place
//
// It reads the files itself, once each, so only sounds that are in files can be heard.

export class Mixer {
    /** `base`: where relative paths are from, as a Pool has it. */
    constructor({ base = '' } = {}) {
        this.base = base;
        this.worker = null;
        this.count = 0;
        this.asked = null;
    }

    /** Whether a mix is being made. */
    get busy() { return !!this.asked; }

    /** Mix a film with mixFilm's `from`, `to`, `master` and `onProgress`. Only the last one asked for is made. */
    mix(film, { onProgress = null, ...options } = {}) {
        this.drop();
        if (!this.worker) {
            this.worker = new Worker(new URL('./mix_worker.js', import.meta.url), { type: 'module' });
            this.worker.onmessage = ({ data }) => this.heard(data);
            this.worker.onerror = (e) => this.end(new Error((e && e.message) || 'the mixing stopped'));
        }
        const id = ++this.count;
        return new Promise((resolve, reject) => {
            this.worker.postMessage({ id, film, base: this.base, options });
            this.asked = { id, resolve, reject, onProgress };
        });
    }

    heard({ id, done, mix, error }) {
        // What a film since given up still had to say.
        if (!this.asked || this.asked.id !== id) return;
        if (done !== undefined) { if (this.asked.onProgress) this.asked.onProgress(done); return; }
        this.end(error === undefined ? null : new Error(error), mix);
    }

    end(error, mix = null) {
        const { asked } = this;
        this.asked = null;
        if (!asked) return;
        if (error) asked.reject(error); else asked.resolve(mix);
    }

    drop() { this.end(null); }

    /** Give up the mix being made; its promise gives null. */
    stop() {
        if (!this.asked) return;
        this.drop();
        this.worker.postMessage({ stop: true });
    }

    dispose() {
        this.drop();
        if (this.worker) this.worker.terminate();
        this.worker = null;
    }
}
