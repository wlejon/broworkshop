// scratch.js — run what is selected, or the whole file, as a program of its own with bronze
// (lib/code/js/scratch.js) and show beside the lines what they held. The line under the list is
// run as if it stood at the end of the file.
//
// The program is written to a folder in the system's temporary one, with all it imports as it is in the
// tabs, and deleted after. settings.json's "bronze" is what runs it, else the one beside bro.

import { clear, h } from '/lib/kit/dom.js';
import { keyText } from '/lib/kit/keys.js';
import { beside, gather, placeOf, plainly, prepare, readRun } from '/lib/code/js/scratch.js';
import { folderOf } from '/lib/code/js/project.js';
import { languageOf } from '/lib/code/lexer.js';
import { fs, keyOf, nameOf, path, remove, run, slashes } from './disk.js';
import { projectFor } from './refactor.js';

const os = require('os'), PATIENCE = 30000, MOST = 20 * 1024 * 1024, SHOWN = 1000;
let looks = null, runs = 0;

/** What runs JavaScript here. */
export async function bronzeOf(app) {
    if (app.settings.data.bronze) return app.settings.data.bronze;
    const own = path.join(path.dirname(process.execPath), os.platform() === 'win32' ? 'bronze.exe' : 'bronze');
    return await fs.stat(own).then(() => true, () => false) ? own : 'bronze';
}

/**
 * Run a piece of a text that is, or could be, in `file`: { events, error, taken, missing, plain, ended } (readRun), or { lost } when it uses names
 * that only exist inside a function and `given` does not say what they are. `ended` says why it was ended, if it was; `into` is a function to look into too, and
 * `places` are all that was looked at.
 */
export async function runPiece(app, { file, text, from = 0, to = text.length, given = {}, into = null, timeout = PATIENCE, signal = null }) {
    looks ||= fetch('/lib/code/js/look.js').then((r) => { if (!r.ok) throw new Error('look.js is not there'); return r.text(); });
    const id = `bro-scratch-${Date.now().toString(36)}-${++runs}`, mark = `@${id}@`, folder = path.join(os.tmpdir(), id), dir = folderOf(slashes(file));
    const plain = languageOf(file).name !== 'javascript' || /\.jsx$/i.test(file), piece = { from, to };
    const p = plain ? plainly(text, piece) : prepare(text, { ...piece, given, into, mark, look: `./${id}.mjs` });
    if (p.lost.length) return { lost: p.lost, events: [], error: null };
    const look = `${dir}/${id}.mjs`, entry = `${dir}/${nameOf(file).replace(/(\.\w+)?$/, (end) => `.${id}${end || '.js'}`)}`, looked = await looks;
    const project = await projectFor(app, file), all = await gather(entry, p.code, { key: keyOf, resolve: (a, source) => (keyOf(a) === keyOf(entry) ? project.resolve(file, source) : project.resolve(a, source)), read: (f) => (keyOf(f) === keyOf(look) ? looked : app.project.read(f)) });
    let ended = '';
    try {
        for (const [place, body] of all.files) { const f = path.join(folder, place); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, body); }
        if (signal && signal.aborted) return { events: [], error: null, taken: p.taken, missing: all.missing, plain, ended: 'it was stopped' };
        let child = null, timer = 0, length = 0;
        const end = (why) => { ended ||= why; if (child) child.kill(); }, stop = () => end('it was stopped');
        const r = await run(await bronzeOf(app), ['run', '--explain', path.join(folder, placeOf(entry))], app.root || path.dirname(file), {
            started: (c) => { child = c; timer = setTimeout(() => end(`it ran for ${timeout / 1000} seconds`), timeout); if (signal) signal.addEventListener('abort', stop); },
            hear: (d) => { length += d.length; if (length > MOST) end('it printed too much'); },
        });
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', stop);
        if (r.code === -1 && !ended) throw new Error(`bronze could not be started: ${r.error}. The setting "bronze" says where it is`);
        const { events, error } = readRun(r.text, r.error, { mark, places: p.places, folder: id, entry: placeOf(entry), file: nameOf(file), code: ended ? 0 : r.code });
        return { events, error, places: p.places, taken: p.taken, missing: all.missing, plain, ended };
    } finally { await remove(folder, { recursive: true }).catch(() => {}); }
}

export class Scratch {
    constructor(el, app) {
        Object.assign(this, { app, stopper: null, answers: new Map(), result: null, buffer: null, tried: [] });
        this.head = h('div.form');
        this.list = h('div', { id: 'scratch-list' });
        this.input = h('input', { id: 'scratch-input', placeholder: 'Try something with what this file has', 'aria-label': 'Try something with what this file has' });
        this.input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && this.input.value.trim()) this.trying = this.attempt(this.input.value);
            else if (e.key === 'ArrowUp' && this.tried.length) this.input.value = this.tried[this.tried.length - 1];
            else return;
            e.preventDefault();
            e.stopPropagation();
        });
        el.append(this.head, this.list, this.input);
        this.draw();
    }

    // What is shown, as something to run: null where it cannot be, which is said.
    here() {
        const { active: b, editor } = this.app;
        if (!b) return null;
        if (!/^(?:javascript|typescript|jsx|tsx)$/.test(editor.language)) { this.app.note(`This runs JavaScript, not ${editor.language}`, 'warning'); return null; }
        return { b, file: b.path || path.join(this.app.root || bro.app.cwd, /\.\w+$/.test(b.name) ? b.name : `${b.name}.${editor.language === 'typescript' ? 'ts' : 'js'}`), text: b.doc.toString() };
    }

    /** Run what is selected, or all of the file where nothing is. */
    async run() {
        const it = this.here();
        if (!it) return;
        const { anchor, head } = this.app.editor.main, chosen = anchor !== head;
        await this.go(it, chosen ? { from: Math.min(anchor, head), to: Math.max(anchor, head) } : {});
    }

    /** Run a line that stands nowhere, with what the shown file has. */
    async attempt(code) {
        const it = this.here();
        if (!it) return;
        this.tried.push(code);
        const text = `${it.text}\n`;
        if (await this.go({ ...it, text: text + code }, { from: text.length, to: text.length + code.length })) this.input.value = '';
    }

    async go({ b, file, text }, piece) {
        const { app } = this;
        this.stop();
        const stopper = this.stopper = new AbortController(), { version } = b.doc, given = {};
        this.clear();
        app.showSide('scratch');
        this.draw();
        let r = null;
        try {
            for (;;) {
                r = await runPiece(app, { file, text, ...piece, given, signal: stopper.signal });
                if (!r.lost) break;
                for (const { name, line } of r.lost) {
                    const key = `${keyOf(file)} ${name}`, value = await app.palette.ask(`What is ${name} here (line ${line})? Any JavaScript`, this.answers.get(key) || '');
                    if (!value) { r = null; return false; }
                    this.answers.set(key, value);
                    given[name] = value;
                }
            }
            if (stopper !== this.stopper) return false;
            this.result = r;
            this.lines = text.split('\n').length;
            this.own = b.doc.lines;
            // Typed in meanwhile: the lines are no longer those that ran.
            if (b.doc.version === version && app.buffers.list.includes(b)) { this.buffer = b; this.show(app.active); this.off = b.doc.on('change', () => this.clear()); }
            return !r.error;
        } catch (e) { app.note(e.message, 'error'); return false; } finally { if (stopper === this.stopper) { this.stopper = null; this.draw(); } }
    }

    stop() { if (this.stopper) this.stopper.abort(); this.stopper = null; }

    /** Take the values from beside the lines; the list stays. */
    clear() {
        if (this.off) { this.off(); this.off = null; }
        if (this.buffer && this.buffer === this.app.active) this.app.editor.setInlays('scratch', []);
        this.buffer = null;
    }

    /** A tab is shown: its values, when it is the one that ran. */
    show(b) {
        const { editor } = this.app;
        if (!b || b !== this.buffer) return;
        const { doc } = editor;
        editor.setInlays('scratch', [...beside(this.result.events, this.result.error)].filter(([line]) => line <= doc.lines).map(([line, text]) => ({ pos: doc.lineEnd(line - 1), text: `    ${text}`, kind: 'ghost', after: true })));
    }

    draw() {
        const { app, result: r } = this, button = (name, fn) => h('button.all', { onclick: fn }, name);
        clear(this.head);
        this.head.append(h('div.line', null, this.stopper ? button('Stop', () => { this.stop(); this.draw(); }) : button('Run', () => { this.run(); }), !this.stopper && this.buffer ? button('Hide the values', () => { this.clear(); this.draw(); }) : null));
        clear(this.list);
        if (this.stopper) { this.list.append(h('div.quiet', null, 'It runs')); return; }
        if (!r) { this.list.append(h('div.quiet', null, keyText('Press Alt+Enter to run the file, or what is selected'))); return; }
        const at = (line) => (line && line <= this.own ? String(line) : ''), go = (line) => { if (line && line <= app.editor.doc.lines) { app.editor.goTo(line); app.editor.focus(); } };
        if (r.taken.length) this.list.append(h('div.quiet', null, `With ${r.taken.join(', ')} from the file`));
        if (r.plain) this.list.append(h('div.quiet', null, 'Only what it printed: values are shown for JavaScript without types'));
        if (r.missing.length) this.list.append(h('div.quiet', null, `Not found: ${r.missing.join(', ')}`));
        this.list.append(...r.events.slice(-SHOWN).map((e) => h('div.value', { onclick: () => go(e.line) }, h('span.at', null, at(e.line)), h('span', null, e.kind === 'value' ? h('b', null, `${e.name} `) : null, e.text))));
        if (r.events.length > SHOWN) this.list.append(h('div.quiet', null, `The last ${SHOWN} of ${r.events.length}`));
        if (r.error) this.list.append(h('div.value.error', { onclick: () => go(r.error.line) }, h('span.at', null, at(r.error.line)), h('span', null, [r.error.message, ...r.error.notes].join('\n'))));
        if (r.ended) this.list.append(h('div.quiet.warning', null, `Ended: ${r.ended}`));
        if (!r.events.length && !r.error && !r.ended) this.list.append(h('div.quiet', null, 'It ran, and there is nothing to show'));
    }
}
