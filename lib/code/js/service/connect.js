// connect.js — the language service for JavaScript as a transport for lsp/client.js: with nothing installed.
//
//   const client = new Client(javascriptService({ files: () => app.allPaths() }), { root });
//
// The page says once what names it has: the Worker that the service runs in has fewer of them.

import { describe, moduleNames } from './runtime.js';

let page = null;

/**
 * `files()` is a promise of the folder's files, whole paths, asked for again when files came or
 * went; without it the service goes through the disk itself. `docs` is the folder of bro's docs, where it is not beside the program.
 */
export function javascriptService({ files = null, docs } = {}) {
    const worker = new Worker(new URL('./worker.js', import.meta.url),{ type: 'module' });
    const t = { onMessage: null, onClose: null, onLog: null, worker };
    let over = false, asked = 0;
    const end = (why) => { if (!over) { over = true; worker.terminate(); if (t.onClose) t.onClose(why); } };
    page ||= { realm: describe(), builtins: moduleNames() };
    worker.postMessage({ begin: { ...page, program: process.execPath, folder: docs, files: !!files } });
    worker.onmessage = ({ data }) => {
        if (over) return;
        if (data.message) { if (t.onMessage) t.onMessage(data.message); return; }
        const mine = ++asked;
        Promise.resolve().then(files).then((list) => { if (!over && mine === asked) worker.postMessage({ files: list }); }, (e) => { if (t.onLog) t.onLog(String(e.message || e)); });
    };
    worker.onerror = (e) => end(`The language service stopped: ${e.message}`);
    t.send = (message) => { if (!over) worker.postMessage({ message }); };
    t.close = () => { over = true; worker.terminate(); };
    return t;
}
