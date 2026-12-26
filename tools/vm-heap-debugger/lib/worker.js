// worker.js — a snapshot's text in, analyze.js's arrays out.
import { analyze } from './analyze.js';

self.onmessage = ({ data: { id, text } }) => {
    try {
        const heap = analyze(text);
        self.postMessage({ id, heap }, Object.values(heap).filter((v) => ArrayBuffer.isView(v)).map((v) => v.buffer));
    } catch (e) { self.postMessage({ id, error: e instanceof SyntaxError ? 'It is not a heap snapshot' : e.message }); }
};
