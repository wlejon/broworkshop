// agent.js — an editor's work as calls for an agent: each answers with plain data, and
// says in words what is wrong when it throws. AGENT.md is the page to read first.
//
// Here is what any app with the editor can use: a table of calls with their help, work
// that outlasts one call (a job), questions to the user, and places and edits in the
// form that they are given and answered in. apps/code/agent.js has the calls themselves.
//
//   const agent = new Agent({ ask: (question, { signal }) => promiseOfYesOrNo });
//   agent.define('lines(file)', 'How many lines a file has.', async (file) => ...);
//   globalThis.code = agent.calls;

import { diffLines } from './diff.js';
import { wordAt } from './motion.js';

const WAIT = 8000;             // less than bro-ctl waits for an answer
const KEPT = 50;               // jobs that are done and can still be asked about

export class Agent {
    /** `ask(question, { signal })` asks the user: a promise of true or false, which must not hold the page. */
    constructor({ ask }) {
        Object.assign(this, { ask, calls: {}, about: new Map(), jobs: new Map(), next: 1 });
        this.define('help(name)', 'What there is to call; with a name, that call.', (name = '') => {
            if (name && !this.about.has(name)) throw new Error(`There is no ${name}: help() lists the calls`);
            return (name ? [this.about.get(name)] : [...this.about.values()]).map((a) => `${a.form}: ${a.help}`).join('\n');
        });
        this.define('job(id, { wait, cancel })', 'What became of something that was not done when it was answered: { job, state } while it goes on, else what it answers. `cancel` gives it up.', (id, options = {}) => {
            const job = this.jobs.get(Number(id));
            if (!job) throw new Error(`There is no job ${id}`);
            if (options.cancel && job.state !== 'done') job.stop.abort();
            return this.answer(job, options.wait);
        });
    }

    /** Add a call. `form` is its name and what it is given, as help() shows it. */
    define(form, help, fn) {
        const name = form.split('(')[0];
        this.about.set(name, { form, help });
        this.calls[name] = fn;
    }

    /**
     * Do something that may take long or need the user: `fn({ agree, signal, said })`, where
     * `agree(question)` is a promise of the user's yes, `signal` is aborted when the job is given up, and
     * `said(text)` keeps what it says meanwhile. It answers what fn does when that is soon enough.
     */
    job(what, fn, { wait } = {}) {
        const job = { id: this.next++, what, state: 'running', question: '', text: '', result: undefined, error: null, stop: new AbortController(), hear: new Set() };
        const tell = () => { for (const go of [...job.hear]) go(); };
        const agree = async (question) => {
            Object.assign(job, { state: 'waiting', question });
            tell();
            const yes = await this.ask(question, { signal: job.stop.signal });
            Object.assign(job, { state: 'running', question: '', refused: !yes });
            return yes;
        };
        this.jobs.set(job.id, job);
        for (const [id, old] of this.jobs) if (this.jobs.size > KEPT && old.state === 'done') this.jobs.delete(id);
        Promise.resolve().then(() => fn({ agree, signal: job.stop.signal, said: (text) => { job.text = (job.text + text).slice(-20000); } }))
            .then((result) => { job.result = result; }, (e) => { job.error = e; })
            .then(() => { job.state = 'done'; tell(); });
        return this.answer(job, wait);
    }

    // The result, or that there is none yet: at once when the user was asked, for that takes as long as it takes.
    async answer(job, wait = WAIT) {
        const asked = job.state === 'waiting';
        if (job.state !== 'done' && wait > 0) {
            await new Promise((resolve) => {
                const end = () => { if (job.state === 'running' || (asked && job.state === 'waiting')) return; clearTimeout(timer); job.hear.delete(end); resolve(); };
                const timer = setTimeout(() => { job.hear.delete(end); resolve(); }, wait);
                job.hear.add(end);
            });
        }
        if (job.state === 'done') {
            if (job.error) throw job.error;
            return job.refused && (!job.result || job.result.done === false) ? { done: false, why: 'The user said no' } : job.result;
        }
        return { job: job.id, state: job.state, what: job.what, ...(job.question ? { question: job.question } : {}), ...(job.text ? { said: job.text.slice(-2000) } : {}) };
    }
}

/** A promise that is resolved when `ready()` is true, looked at after each of an emitter's events; false after `ms`. */
export function until(emitter, events, ready, ms) {
    if (ready()) return Promise.resolve(true);
    return new Promise((resolve) => {
        const offs = events.map((name) => emitter.on(name, () => { if (ready()) end(true); }));
        const timer = setTimeout(() => end(false), ms);
        const end = (ok) => { clearTimeout(timer); for (const off of offs) off(); resolve(ok); };
    });
}

// ── Places ──────────────────────────────────────────────────────────────────

/**
 * The offset of a place in a document: { line, column } from 1, or { line, name } for a
 * name in that line, or { name } for the first of it in the text, as a word of its own.
 */
export function offsetOf(doc, { line = 0, column = 0, name = '' }) {
    if (line && (line < 1 || line > doc.lines)) throw new Error(`There is no line ${line}: the file has ${doc.lines}`);
    if (!name) {
        if (!line) throw new Error('A place needs a line, a name, or both');
        return doc.pos(line - 1, Math.max(0, (column || 1) - 1));
    }
    const from = line ? doc.lineStart(line - 1) : 0, text = line ? doc.line(line - 1) : doc.toString();
    for (let i = text.indexOf(name); i >= 0; i = text.indexOf(name, i + 1)) {
        const w = wordAt(doc, from + i);
        if (w.from === from + i && w.to === from + i + name.length) return from + i;
    }
    const i = text.indexOf(name);
    if (i < 0) throw new Error(line ? `Line ${line} does not have ${name}: it is ${JSON.stringify(text.slice(0, 200))}` : `The file does not have ${name}`);
    return from + i;
}

// ── Edits ───────────────────────────────────────────────────────────────────

/**
 * An agent's edits as a document's: { old, new } puts one text for another, which must be
 * there once or `all: true` be said; { from, to, text } puts a text for whole lines, from
 * 1, both included, and with `to` one less than `from` between two. All are of the text as it is before any of them.
 */
export function editsOf(doc, list) {
    const text = doc.toString(), out = [], plain = (t) => String(t).replace(/\r\n?/g, '\n');
    for (const e of [].concat(list)) {
        if (typeof e.old === 'string') {
            const old = plain(e.old), next = plain(e.new ?? '');
            if (!old) throw new Error('An edit\'s old text is empty');
            const found = [];
            for (let i = text.indexOf(old); i >= 0; i = text.indexOf(old, i + old.length)) found.push(i);
            if (!found.length) throw new Error(`Not found in the file: ${JSON.stringify(old.slice(0, 200))}`);
            if (found.length > 1 && !e.all) throw new Error(`Found ${found.length} times, at lines ${found.slice(0, 10).map((i) => doc.lineOf(i) + 1).join(', ')}: give more of the text, or all: true`);
            for (const i of found) out.push({ from: i, to: i + old.length, text: next });
        } else if (e.from) {
            const { from, to = from } = e, next = plain(e.text ?? '').replace(/\n$/, '');
            if (from < 1 || to > doc.lines || to < from - 1 || from > doc.lines + 1) throw new Error(`There are no lines ${from} to ${to}: the file has ${doc.lines}`);
            if (to < from) out.push(from > doc.lines ? { from: doc.length, to: doc.length, text: '\n' + next } : { from: doc.lineStart(from - 1), to: doc.lineStart(from - 1), text: next + '\n' });
            // Without a text the lines go, and with them a line end.
            else if (e.text === undefined || e.text === '') out.push(to < doc.lines ? { from: doc.lineStart(from - 1), to: doc.lineStart(to), text: '' } : { from: Math.max(0, doc.lineStart(from - 1) - 1), to: doc.length, text: '' });
            else out.push({ from: doc.lineStart(from - 1), to: doc.lineEnd(to - 1), text: next });
        } else throw new Error('An edit is { old, new } or { from, to, text }');
    }
    out.sort((a, b) => a.from - b.from || a.to - b.to);
    for (let i = 1; i < out.length; i++) if (out[i].from < out[i - 1].to) throw new Error('Two of the edits change the same text');
    return out;
}

// ── Changes ─────────────────────────────────────────────────────────────────

// A short name for a text that is the same whenever the text is.
function nameFor(text) {
    let a = 0x811c9dc5, b = 5381;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

/**
 * What makes one text another: [{ id, line, removed, added, at }], `line` (from 1) in the new
 * one, `at` as diffLines() gives it. An id goes by what is changed and not by where, so that it
 * is good for as long as that change is there, whatever is staged before it.
 */
export function hunksOf(before, after) {
    const a = before.split('\n'), b = after.split('\n'), seen = new Map();
    return diffLines(a, b).map((at) => {
        const removed = a.slice(at.a0, at.a1), added = b.slice(at.b0, at.b1), name = nameFor(JSON.stringify([removed, added])), n = (seen.get(name) || 0) + 1;
        seen.set(name, n);
        return { id: n > 1 ? `${name}-${n}` : name, line: at.b0 + 1, removed, added, at };
    });
}
