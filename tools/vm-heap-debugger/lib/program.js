// program.js — a bro app started to be looked at, over the DevTools protocol
// it serves (bro's docs/devtools-protocol.md).

import { launchApp, pageOf } from '/lib/code/debug/devtools.js';

const fs = require('fs'), path = require('path');

// The bro beside this one; a headless one starts its like, so a test opens no window.
function bro() {
    const exe = process.execPath, name = path.basename(exe).replace(/\.exe$/i, '');
    if (name === 'bro' || name === 'bro-headless') return exe;
    const beside = path.join(path.dirname(exe), process.platform === 'win32' ? 'bro.exe' : 'bro');
    return fs.existsSync(beside) ? beside : 'bro';
}

export const isApp = (dir) => ['bro.json', 'index.html'].some((f) => fs.existsSync(path.join(dir, f)));

export function titleOf(dir) {
    try { const m = JSON.parse(fs.readFileSync(path.join(dir, 'bro.json'), 'utf8')); return m.title || m.name || path.basename(dir); } catch { return path.basename(dir); }
}

export class Program {
    /** Start the app in `dir`; `onEnd()` when it is over. */
    static async start(dir, onEnd) {
        const { child, port } = await launchApp(bro(), [dir]);
        try {
            const p = new Program(dir, child, onEnd);
            await p.connect(await pageOf(port));
            return p;
        } catch (e) { child.kill(); throw e; }
    }

    constructor(dir, child, onEnd) {
        Object.assign(this, { dir, child, onEnd, title: titleOf(dir), next: 1, waiting: new Map(), pieces: [], ended: false });
        child.on('exit', () => this.over());
    }

    connect(url) {
        this.socket = new WebSocket(url);
        this.socket.onmessage = ({ data }) => this.receive(JSON.parse(data));
        this.socket.onclose = () => this.over();
        return new Promise((resolve, reject) => { this.socket.onopen = resolve; this.socket.onerror = () => reject(new Error('The app cannot be reached')); });
    }

    receive(m) {
        if (m.method === 'HeapProfiler.addHeapSnapshotChunk') this.pieces.push(m.params.chunk);
        const w = m.id && this.waiting.get(m.id);
        if (!w) return;
        this.waiting.delete(m.id);
        if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result);
    }

    request(method, params = {}) {
        if (this.ended) return Promise.reject(new Error('The app has been closed'));
        const id = this.next++;
        return new Promise((resolve, reject) => { this.waiting.set(id, { resolve, reject }); this.socket.send(JSON.stringify({ id, method, params })); });
    }

    /** What is in its memory now, as a snapshot's text. */
    async look() {
        this.pieces = [];
        await this.request('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
        const text = this.pieces.join('');
        this.pieces = [];
        return text;
    }

    /** Run something in it. */
    run(expression) { return this.request('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); }

    stop() { this.child.kill(); this.over(); }

    over() {
        if (this.ended) return;
        this.ended = true;
        for (const w of this.waiting.values()) w.reject(new Error('The app has been closed'));
        this.waiting.clear();
        if (this.socket) this.socket.close();
        this.onEnd();
    }
}
