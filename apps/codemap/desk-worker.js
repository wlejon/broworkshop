// desk-worker.js — the Worker with a Desk in it, one for each folder that is open; remote.js asks it.

import { emit, serveWorker } from '/lib/kit/worker-rpc.js';
import { Desk } from './desk.js';

/** After so long without a question there is time to write down what was worked out. */
const REST = 3000;

const desk = new Desk((said) => emit('progress', said));
let timer = 0;

serveWorker({
    async ask({ what, args }) {
        clearTimeout(timer);
        try { return { type: 'answer', value: await desk[what](...args) }; } finally { clearTimeout(timer); timer = setTimeout(() => desk.keep(), REST); }
    },
    end() { clearTimeout(timer); self.close(); },
});
