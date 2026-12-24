// The server's studies and answers, and its clips kept here once fetched.
import { argument } from "/app/args.js";
import { prefStore } from "/lib/kit/prefs.js";
const fs = require('fs'), download = require('download');

const prefs = prefStore('fresh-eyes', { server: 'localhost', person: '' });

async function ask(url, options) {
    const r = await fetch(url, options), v = await r.json();
    if (!r.ok) throw new Error(v.error);
    return v;
}
const post = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const store = {
    prefs,
    studies: [],
    answers: [],
    get host() { return argument('--server') || prefs.data.server; },
    get base() { const h = this.host; return 'http://' + (/:\d+$/.test(h) ? h : h + ':8765'); },
    /** The server's machine, for ssh; '' when it is this one. */
    get machine() { const m = this.host.replace(/:\d+$/, ''); return /^(localhost|127\.0\.0\.1)$/.test(m) ? '' : m; },

    async load() { const all = await ask(this.base + '/all'); this.studies = all.studies; this.answers = all.answers; },
    of(study) { return this.answers.filter((a) => a.study === study.name); },
    people() { return [...new Set(this.answers.map((a) => a.person))].sort(); },
    async add(answer) { await ask(this.base + '/answer', post(answer)); this.answers.push(answer); },
    async open(id) { return ask(this.base + '/open', post({ id })); },
    async clip(clip) {
        const file = bro.app.cacheDir.replace(/\\/g, '/') + '/clips/' + clip.id + '.webm';
        if (!fs.existsSync(file)) await download(this.base + '/clip/' + clip.id, file);
        return file;
    },
};
