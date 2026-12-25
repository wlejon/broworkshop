// remote.js — the page's end of the Worker that desk-worker.js is: each method of desk.js as a promise.
//
//   const desk = new Remote(({ done, of }) => ...);
//   await desk.ask('open', dir, { cacheDir });
//   const { spec } = await desk.ask('picture', { kind: 'modules' }, { colour: 'kind' });

import { workerClient } from '/lib/kit/worker-rpc.js';

export class Remote {
    /** `said` is told how far the reading of a folder is. */
    constructor(said = () => {}) {
        this.rpc = workerClient(new URL('./desk-worker.js', import.meta.url), { type: 'module', name: 'codemap desk' });
        this.rpc.on('progress', said); this.ended = false; this.waiting = [];
    }
    /** How many questions have no answer yet. */
    get pending() { return this.rpc.pending; }

    /** Throws in the words of whoever could not answer; one that nobody waits for any more has `gone`. */
    async ask(what, ...args) {
        if (this.ended) throw gone();
        try { return (await this.rpc.request({ type: 'ask', what, args })).value; } catch (e) {
            throw e.abandoned ? gone() : new Error(e.message.replace(/^\[ask\] /, '').replace(/^(?:diagram|codemap): /, ''));
        } finally { if (!this.pending) for (const go of this.waiting.splice(0)) go(); }
    }
    /** When every question has its answer. */
    quiet() { return this.pending ? new Promise((r) => { this.waiting.push(r); }) : Promise.resolve(); }

    /** The Worker ends by itself once it is done with what it is at: terminate() would hold the page until then. */
    end() {
        if (this.ended) return;
        this.ended = true;
        this.rpc.abandon();
        this.rpc.post({ type: 'end' });
    }
}
const gone = () => Object.assign(new Error('The folder was closed'), { gone: true });
