// runner.js — a Worker that a world runs in (core.js), made of the text of its
// rules and its things. It is confined (docs/worker-api.js): nothing in it
// reaches out of it, whoever wrote what it runs.

import { hills } from "/app/world/hills.js";
import { REACH } from "/app/world/land.js";

/** ms a Worker is given to come up, and between looks at the clock. */
const UP = 8000, LOOK = 100;

/** What went wrong in a change, for who made it: `rule` or `thing` and `line` are where, if it was in one. */
export class ChangeError extends Error {
    constructor(message, { rule = null, thing = null, line = null } = {}) { super(message); Object.assign(this, { name: 'ChangeError', rule, thing, line }); }
}

const PARTS = ['look', 'start', 'step', 'pass'];

/** A thing's module as the inside of a function: its own lines, where they were. */
function inside(text, id) {
    const line = (re) => text.split('\n').findIndex((l) => re.test(l)) + 1;
    if (/^\s*import\b/m.test(text)) throw new ChangeError('a thing imports nothing: all it needs is in kit, me and world', { thing: id, line: line(/^\s*import\b/) });
    if (/^export\s+default\b/m.test(text)) throw new ChangeError('a thing exports its functions by name: export function look(kit), export function step(me, world, dt)', { thing: id, line: line(/^export\s+default\b/) });
    return text.replace(/^export\s+(?=(const|let|var|function|async|class)\b)/gm, '').replace(/^export\s*\{[^}]*\};?/gm, '');
}

/** The script of a Worker that runs the world by `sources` ({ name: text }) and `things` ({ id: { text } }), and where in it each one's text begins. */
function script(sources, things) {
    // (Under a name no thing would look for: one without a start() has none.)
    const lines = ['import { start as runTheWorld } from "/app/world/core.js";','const rules = {}, things = {};'], starts = [];
    const put = (what, text, open, close) => {
        lines.push(open);
        starts.push({ ...what, first: lines.length + 1, last: lines.length + text.split('\n').length });
        lines.push(...text.split('\n'), close);
    };
    for (const [name, text] of Object.entries(sources)) {
        const from = /^export default\b/m;
        if (!from.test(text)) throw new ChangeError('a rule is written `export default { begin, step, pass }`', { rule: name });
        put({ rule: name }, text.replace(from, 'return'), `rules[${JSON.stringify(name)}] = (() => {`, '})();');
    }
    for (const [id, { text }] of Object.entries(things)) {
        put({ thing: id }, inside(text, id), `things[${JSON.stringify(id)}] = () => {`, `return { ${PARTS.map((p) => `${p}: typeof ${p} === "function" ? ${p} : undefined`).join(', ')}, heeds: ${/\bpressed\b/.test(text)}, minds: ${/\bstruck\b/.test(text)} }; };`);
    }
    lines.push('runTheWorld(rules, things);');
    return { text: lines.join('\n'), starts };
}

/**
 * The mason (mason.js), one for as long as the world goes on: measure({ recipe,
 * place, course }, id, ms) resolves to what the thing `id` comes to as a body.
 * One that takes longer is refused, and another mason takes over.
 */
export function createMason() {
    let worker = null, n = 0, closed = false;
    const waiting = new Map();
    const end = (error) => {
        worker?.terminate();
        worker = null;
        for (const w of waiting.values()) { clearTimeout(w.timer); w.no(error); }
        waiting.clear();
    };
    const begin = () => {
        worker = new Worker(new URL('./mason.js', import.meta.url), { type: 'module' });
        worker.postMessage({ heights: hills(), over: REACH });
        worker.onmessage =({ data }) => {
            const w = waiting.get(data.n);
            if (!w) return;
            waiting.delete(data.n);
            clearTimeout(w.timer);
            if (data.error) w.no(new ChangeError(data.error, { thing: w.id })); else w.yes(data.got);
        };
        worker.onerror = (e) => { e.preventDefault?.(); end(new ChangeError(String(e.message))); };
    };
    return {
        measure: (what, id, ms) => new Promise((yes, no) => {
            if (closed) { no(new ChangeError('ended')); return; }
            if (!worker) begin();
            const timer = setTimeout(() => end(new ChangeError('it is too much to build: make it of fewer pieces', { thing: id })), ms);
            waiting.set(++n, { yes, no, timer, id });
            worker.postMessage({ ...what, n });
        }),
        end: () => { closed = true; end(new ChangeError('ended')); },
    };
}

/**
 * The Worker: ask(what, with, ms) resolves to its answer, or rejects with a
 * ChangeError if it fails or takes longer, which ends it. told(text, { thing })
 * is such an error for a Worker's own words.
 */
export function createRunner(sources, things) {
    const { text, starts } = script(sources, things), url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
    const worker = new Worker(url, { type: 'module', confined: true }), waiting = new Map();
    let next = 1, ended = null, hilly = false;
    const told = (says, { thing = null, when = null } = {}) => {
        const first = says.split('\n')[0].replace(/\S*blob-worker-\d+\.js:\d+:\d+: /, '').replace(/^(\w*Error: )(error: )/, '$1').replace(/^Error: /, ''), message = when ? `${first} (${when})` : first;
        for (const [, l] of says.matchAll(/blob-worker-\d+\.js:(\d+)/g)) {
            const at = starts.find((s) => Number(l) >= s.first && Number(l) <= s.last);
            if (at) return new ChangeError(message, { ...at, line: Number(l) - at.first + 1 });
        }
        return new ChangeError(message, { thing });
    };
    const end = (error) => {
        if (ended) return;
        ended = error;
        worker.terminate();
        URL.revokeObjectURL(url);
        for (const w of waiting.values()) { clearInterval(w.timer); w.no(error); }
        waiting.clear();
    };
    const wait = (id, ms, late) => new Promise((yes, no) => {
        if (ended) { no(ended); return; }
        // (Counted by short looks at the clock, none for more than it was set:
        // a machine put to sleep meanwhile has not kept anyone waiting.)
        let spent = 0, last = Date.now();
        const timer = setInterval(() => {
            const t = Date.now();
            spent += Math.min(2 * LOOK, Math.max(0, t - last));
            last = t;
            if (spent >= ms) end(new ChangeError(late));
        }, LOOK);
        waiting.set(id, { yes, no, timer });
    });
    worker.onmessage = ({ data }) => {
        const w = waiting.get(data.up ? 0 : data.id);
        if (!w) return;
        waiting.delete(data.up ? 0 : data.id);
        clearInterval(w.timer);
        if (data.error) w.no(told(data.error, data)); else w.yes(data.got);
    };
    worker.onerror = (e) => { e.preventDefault?.(); end(told(String(e.message))); };
    const up = wait(0, UP, 'it never came up');
    up.catch(() => {});
    return {
        async ask(ask, more = {}, ms) {
            await up;
            if (!ended && !hilly) { hilly = true; worker.postMessage({ ask: 'hills', heights: hills(), over: REACH }); }
            const id = next++, got = wait(id, ms, 'it never came to an end: there is a loop in it that does not stop');
            if (!ended) worker.postMessage({ ...more, id, ask });
            return got;
        },
        told,
        end: () => end(new ChangeError('ended')),
    };
}
