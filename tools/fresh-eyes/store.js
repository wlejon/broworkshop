// The server's briefs and answers, and its files kept here once fetched.
import { argument } from "/app/args.js";
import { kept } from "/app/place.js";
import { prefStore } from "/lib/kit/prefs.js";
const fs = require('fs'), download = require('download');

const prefs = prefStore('fresh-eyes', { server: '', person: '' });

async function ask(url, options) {
    const r = await fetch(url, options), v = await r.json();
    if (!r.ok) throw new Error(v.error);
    return v;
}
const post = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const store = {
    prefs,
    briefs: [],
    answers: [],
    get host() { return argument('--server') || prefs.data.server || kept; },
    get base() { const h = this.host; return 'http://' + (/:\d+$/.test(h) ? h : h + ':8765'); },
    /** The server's machine, for ssh; '' when it is this one. */
    get machine() { const m = this.host.replace(/:\d+$/, ''); return /^(localhost|127\.0\.0\.1)$/.test(m) ? '' : m; },

    /** What people are shown; `away` adds the briefs that were put away. */
    async load(away) { const all = await ask(this.base + '/all' + (away ? '?away' : '')); this.briefs = all.briefs.filter((b) => b.items.length); this.answers = all.answers; },
    brief(id) { return this.briefs.find((b) => b.id === id); },
    item(card, id) { return this.brief(card.brief).items.find((i) => i.id === id); },
    people() { return [...new Set(this.answers.map((a) => a.person))].sort(); },
    async add(answer) { await ask(this.base + '/answer', post(answer)); this.answers.push(answer); },
    open(id) { return ask(this.base + '/open', post({ id })); },
    /** The item's whole file, on this computer. */
    async file(item) {
        const file = bro.app.cacheDir.replace(/\\/g, '/') + '/files/' + item.id + item.ext;
        if (!fs.existsSync(file)) await download(this.base + '/file/' + item.id, file);
        return file;
    },
};
