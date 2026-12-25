// devtools.js — a bro app that runs, over the DevTools protocol it serves with
// --remote-debugging-port (bro's docs/devtools-protocol.md): breakpoints and steps,
// its console, what it throws, and evaluating in it. No page here. The form of a
// session is dap.js's.
//
// bro makes a script debuggable when it is compiled while a debugger is attached: an
// app that ran before that is loaded again (reload()) for its breakpoints. A bro whose
// server has no Debugger domain gives the console alone, and `can` says so.
//
//   const { child, port } = await launchApp(bro, ['apps/talk']);
//   const session = new DevToolsSession(await pageOf(port), { breakpoints });
//   (await session.evaluate('document.title')).value;

import { Emitter } from '../document.js';
import { fromUri, toUri } from '../lsp/client.js';

const KINDS = { error: 'error', assert: 'error', warning: 'warning' };
const STEPS = { continue: 'resume', next: 'stepOver', stepIn: 'stepInto', stepOut: 'stepOut' };
const SCOPES = { local: 'Local', closure: 'Closure', block: 'Block', catch: 'Catch', module: 'Module', global: 'Global' };
const quote = (s) => JSON.stringify(s);

/** The address of the page's socket on a port of this machine. */
export async function pageOf(port, host = '127.0.0.1') {
    const list = await (await fetch(`http://${host}:${port}/json/list`)).json();
    const page = list.find((t) => t.type === 'page');
    if (!page) throw new Error('No page is there');
    return page.webSocketDebuggerUrl;
}

/** Start bro on an app with the server on: { child, port } when it says where it listens. */
export function launchApp(program, args = [], { cwd, timeout = 60000 } = {}) {
    return new Promise((resolve, reject) => {
        const child = require('child_process').spawn(program, ['--remote-debugging-port=0', ...args], { cwd, stdio: 'pipe', encoding: 'utf8' });
        let text = '', done = false;
        const fail = (why) => { clearTimeout(timer); if (!done) { done = true; child.kill(); reject(new Error(why)); } };
        const timer = setTimeout(() => fail('The app did not say where it listens'), timeout);
        // Read to its end: with a full pipe the app would wait.
        const hear = (d) => {
            if (done) return;
            text = (text + d).slice(-20000);
            const m = /DevTools listening on ws:\/\/[^\s/]*:(\d+)\//.exec(text);
            if (!m) return;
            clearTimeout(timer);
            done = true;
            resolve({ child, port: Number(m[1]) });
        };
        child.stderr.on('data', hear);
        child.stdout.on('data', hear);
        child.on('error', (e) => fail(e.message));
        child.on('exit', (code) => fail(`The app ended with ${code}\n${text.trim().split('\n').slice(-3).join('\n')}`));
    });
}

export class DevToolsSession extends Emitter {
    /**
     * `url` is the page's socket. `breakpoints` is a Map path → [{ line, condition, logMessage }];
     * `stopOnThrow` is 'none', 'uncaught' or 'all'. With `fresh` the app was started for this, and
     * is loaded again when there are breakpoints. `end()`, when given, ends what was started.
     */
    constructor(url, { name = 'App', breakpoints = new Map(), stopOnThrow = 'uncaught', fresh = false, end = null, timeout = 20000 } = {}) {
        super();
        Object.assign(this, { name, breakpoints, stopOnThrow, fresh, ending: end, timeout, state: 'starting', frames: [], threads: [], thread: 0, why: '', root: '' });
        this.can = { breakpoints: false, step: false, pause: false, set: true, reload: true };
        this.next = 1;
        this.waiting = new Map();
        this.refs = new Map();          // our number → { objectId } of what can be unfolded, and { frame, scope } of a scope
        this.nextRef = 1;
        this.placedAt = new Map();      // the server's name of a breakpoint → { file, b }
        this.placing = new Map();       // path → the promise of what is being set there
        this.scripts = 0;
        this.socket = new WebSocket(url);
        this.socket.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } this.receive(m); };
        this.socket.onclose = () => this.over('The app has ended');
        this.socket.onerror = () => this.over('The app cannot be reached');
        this.started = new Promise((resolve, reject) => { this.socket.onopen = resolve; this.refuse = reject; }).then(() => this.start());
        this.started.catch((e) => this.over(e.message));
    }

    async start() {
        await this.request('Runtime.enable');
        // Loads that failed.
        await this.request('Log.enable').catch(() => {});
        const root = await this.request('Runtime.evaluate', { expression: 'bro.appDir', returnByValue: true }).catch(() => null);
        this.root = String((root && root.result && root.result.value) || '').replace(/\\/g, '/').replace(/\/$/, '');
        try {
            await this.request('Debugger.enable');
            Object.assign(this.can, { breakpoints: true, step: true, pause: true });
        } catch { this.say('This bro serves no debugger: there are no breakpoints here, only the console.'); }
        if (this.can.breakpoints) {
            await this.request('Debugger.setPauseOnExceptions', { state: this.stopOnThrow }).catch((e) => this.complain(e));
            for (const file of this.breakpoints.keys()) await this.setBreakpoints(file, this.breakpoints.get(file));
        }
        if (this.state === 'starting') this.set('running');
        if (this.can.breakpoints && [...this.breakpoints.values()].some((l) => l.length)) {
            // Not waited for: it may stop while it loads.
            if (this.fresh) this.reload(); else this.say('What the app loaded before now cannot stop: load it again for its breakpoints.');
        }
        return this;
    }

    set(state) { if (this.state === state || this.state === 'ended') return; this.state = state; this.emit('state', { state }); }
    say(text, kind = 'log') { this.emit('output', { text: `${text}\n`, kind, value: null }); }
    complain(e) { if (this.state !== 'ended') this.say(e.message, 'error'); }

    request(method, params = {}) {
        const id = this.next++;
        return new Promise((resolve, reject) => {
            if (this.state === 'ended') { reject(new Error('The app has ended')); return; }
            const timer = setTimeout(() => { this.waiting.delete(id); reject(new Error(`${method} took too long`)); }, this.timeout);
            this.waiting.set(id, { resolve, reject, timer });
            this.socket.send(JSON.stringify({ id, method, params }));
        });
    }

    receive(m) {
        if (m.id !== undefined) {
            const w = this.waiting.get(m.id);
            if (!w) return;
            this.waiting.delete(m.id);
            clearTimeout(w.timer);
            if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result || {});
            return;
        }
        const p = m.params || {};
        if (m.method === 'Runtime.consoleAPICalled') this.logged(p);
        else if (m.method === 'Runtime.exceptionThrown') this.say(this.thrown(p.exceptionDetails), 'error');
        else if (m.method === 'Log.entryAdded' && p.entry) this.say(`${p.entry.text}${p.entry.url ? ` ${p.entry.url}` : ''}`, p.entry.level === 'error' ? 'error' : 'log');
        else if (m.method === 'Runtime.executionContextsCleared') { this.refs.clear(); this.scripts = 0; this.say('The page was loaded again'); }
        else if (m.method === 'Debugger.scriptParsed') this.scripts++;
        else if (m.method === 'Debugger.paused') this.paused(p);
        else if (m.method === 'Debugger.resumed') { this.frames = []; this.set('running'); }
        else if (m.method === 'Debugger.breakpointResolved') {
            const at = this.placedAt.get(p.breakpointId);
            if (at) { Object.assign(at.b, { verified: true, at: p.location.lineNumber + 1 }); this.emit('breakpoints', { file: at.file }); }
        }
    }

    // ── The console ─────────────────────────────────────────────────────────

    logged({ type, args = [] }) {
        if (type === 'clear' || type === 'endGroup') return;
        const values = args.map((a) => this.value('', a)), text = args.map((a, i) => (a.type === 'string' ? a.value : values[i].value)).join(' ');
        // Of several objects the first can be unfolded.
        const deep = values.find((v) => v.ref);
        this.emit('output', { text: `${text}\n`, kind: KINDS[type] || 'text', value: deep || null });
    }

    thrown(d) {
        if (!d) return 'Unknown error';
        const e = d.exception;
        return `${d.text || 'Uncaught'} ${e ? e.description || String(e.value) : ''}`.trim();
    }

    // ── Breakpoints ─────────────────────────────────────────────────────────

    /** Have these breakpoints in a file: [{ line, condition, logMessage }], lines from 1. */
    setBreakpoints(file, list) {
        this.breakpoints.set(file, list);
        if (!this.can.breakpoints) return Promise.resolve();
        // One list at a time: the server refuses a second one at a place.
        const next = (this.placing.get(file) || Promise.resolve()).then(() => this.place(file, list)).catch((e) => this.complain(e));
        this.placing.set(file, next);
        return next;
    }

    async place(file, list) {
        for (const [id, at] of [...this.placedAt]) if (at.file === file) { this.placedAt.delete(id); await this.request('Debugger.removeBreakpoint', { breakpointId: id }); }
        const seen = new Set();
        for (const b of list) {
            if (seen.has(b.line)) continue;
            seen.add(b.line);
            const { breakpointId, locations = [] } = await this.request('Debugger.setBreakpointByUrl', { url: toUri(file), lineNumber: b.line - 1, condition: conditionOf(b) });
            this.placedAt.set(breakpointId, { file, b });
            Object.assign(b, { verified: locations.length > 0, at: locations.length ? locations[0].lineNumber + 1 : b.line, message: locations.length ? '' : 'Not in a script that is loaded' });
        }
        this.emit('breakpoints', { file });
        if (list.length && !this.scripts && this.state !== 'starting' && !this.told) { this.told = true; this.say('What the app loaded before now cannot stop: load it again for its breakpoints.'); }
    }

    // ── Stopping and going on ───────────────────────────────────────────────

    // A script's address as a path: bro://app/ is the app's folder, and what is outside it a file:// one.
    pathOf(url) {
        const m = /^bro:\/\/app\/(.*)$/.exec(url || '');
        try { return m ? (this.root ? `${this.root}/${decodeURIComponent(m[1])}` : '') : /^file:/.test(url || '') ? fromUri(url) : ''; } catch { return ''; }
    }

    paused({ callFrames = [], reason, data, asyncStackTrace }) {
        const place = (f, at) => ({ name: f.functionName || '(anonymous)', path: this.pathOf(f.url), line: at.lineNumber + 1, column: (at.columnNumber || 0) + 1 });
        this.frames = callFrames.map((f) => ({ id: f.callFrameId, ...place(f, f.location), dim: false, chain: f.scopeChain || [], self: f.this }));
        // Those that wait for this one can be gone to, and not looked into.
        for (const f of (asyncStackTrace && asyncStackTrace.callFrames) || []) this.frames.push({ id: '', ...place(f, f), name: `await ${f.functionName || '(anonymous)'}`, dim: true, chain: [], self: null });
        this.why = reason === 'exception' ? `Threw ${(data && (data.description || data.value)) || ''}` : 'Stopped';
        this.set('stopped');
        this.emit('frames');
    }

    /** 'continue', 'next' (over), 'stepIn' or 'stepOut'. */
    async go(verb) { if (this.state === 'stopped') await this.request(`Debugger.${STEPS[verb]}`).catch((e) => this.complain(e)); }

    async pause() { if (this.state === 'running') await this.request('Debugger.pause').catch((e) => this.complain(e)); }

    async pick() {}

    /** Load the page again: what it loads then stops at the breakpoints. */
    async reload() { this.refs.clear(); await this.request('Page.reload').catch((e) => this.complain(e)); }

    // ── Looking ─────────────────────────────────────────────────────────────

    // CDP's RemoteObject as { name, value, type, ref }.
    value(name, o) {
        if (!o) return { name, value: 'undefined', type: 'undefined', ref: 0 };
        const text = o.subtype === 'null' ? 'null' : o.type === 'string' ? quote(o.value) : o.type === 'undefined' ? 'undefined'
            : o.type === 'function' ? (o.description || 'function').split('\n')[0].slice(0, 120) : o.preview ? preview(o.preview) : o.unserializableValue || o.description || String(o.value);
        return { name, value: text, type: o.className || o.subtype || o.type, ref: o.objectId && o.type !== 'symbol' ? this.hold({ objectId: o.objectId }) : 0 };
    }

    hold(what) { const ref = this.nextRef++; this.refs.set(ref, what); return ref; }
    held(ref) { const h = this.refs.get(ref); if (!h) throw new Error('That value is gone: the page was loaded again'); return h; }

    async scopes(frame) {
        const list = frame.chain.map((s, scope) => ({ name: SCOPES[s.type] || s.type, value: '', type: '', ref: s.object.objectId ? this.hold({ objectId: s.object.objectId, frame: s.type === 'global' ? '' : frame.id, scope }) : 0, slow: s.type === 'global' || s.type === 'module' }));
        return frame.self && frame.self.type !== 'undefined' ? [{ ...this.value('this', frame.self), slow: true }, ...list] : list;
    }

    async children(ref) {
        const r = await this.request('Runtime.getProperties', { objectId: this.held(ref).objectId, ownProperties: true, generatePreview: true });
        const own = (r.result || []).map((p) => (p.value ? this.value(p.name, p.value) : { name: p.name, value: p.get && p.get.type !== 'undefined' ? '(a getter)' : '(a setter)', type: '', ref: 0 }));
        return own.concat((r.internalProperties || []).filter((p) => p.value && p.value.subtype !== 'null').map((p) => this.value(p.name, p.value)));
    }

    // Run an expression, in a frame when the app is stopped: a RemoteObject, or what it threw is thrown.
    async run(expression, frame) {
        const at = this.state === 'stopped' ? frame && frame.id ? frame : this.frames[0] : null;
        const r = at ? await this.request('Debugger.evaluateOnCallFrame', { callFrameId: at.id, expression, generatePreview: true })
            : await this.request('Runtime.evaluate', { expression, generatePreview: true, awaitPromise: true });
        if (r.exceptionDetails) throw new Error(this.thrown(r.exceptionDetails));
        return r.result;
    }

    /** What an expression is; where the app runs, a promise is waited for. What it throws is thrown. */
    async evaluate(text, frame = null) { return this.value(text, await this.run(text, frame)); }

    /** Give a variable or a property another value: an expression, as in the program. */
    async setValue(ref, name, text, frame = null) {
        const to = this.held(ref), o = await this.run(`(${text}\n)`, frame);
        const arg = o.objectId ? { objectId: o.objectId } : o.unserializableValue ? { unserializableValue: o.unserializableValue } : { value: o.value };
        if (to.frame) await this.request('Debugger.setVariableValue', { scopeNumber: to.scope, variableName: name, newValue: arg, callFrameId: to.frame });
        else {
            const r = await this.request('Runtime.callFunctionOn', { objectId: to.objectId, functionDeclaration: 'function (name, value) { this[name] = value; }', arguments: [{ value: name }, arg] });
            if (r.exceptionDetails) throw new Error(this.thrown(r.exceptionDetails));
        }
        return this.value(name, o);
    }

    // ── The end ─────────────────────────────────────────────────────────────

    /** Let go of the app; one that was started for this ends. */
    async stop() { this.stopping = true; this.over(''); }

    over(why) {
        if (this.state === 'ended') return;
        this.why = this.stopping ? '' : why;
        this.frames = [];
        this.set('ended');
        if (this.refuse) this.refuse(new Error(why || 'ended'));
        for (const w of this.waiting.values()) { clearTimeout(w.timer); w.reject(new Error(why || 'The app has ended')); }
        this.waiting.clear();
        this.refs.clear();
        this.socket.close();
        if (this.ending) this.ending();
    }
}

/** A breakpoint's condition; one that logs says its message, with what is in {braces} evaluated, and does not stop. */
export function conditionOf({ condition = '', logMessage = '' }) {
    if (!logMessage) return condition;
    const parts = logMessage.split(/\{([^{}]*)\}/).map((p, i) => (i % 2 ? `(${p})` : quote(p))).filter((p) => p !== '""' && p !== '()');
    return `${condition ? `(${condition}) && ` : ''}(console.log(${parts.join(', ')}), false)`;
}

// An object in a line: {a: 1, b: "x", …}, [1, 2].
function preview(p) {
    const one = (v) => (v.type === 'string' ? quote(v.value) : v.type === 'function' ? 'function' : v.type === 'accessor' ? '(a getter)' : v.value ?? v.description ?? v.type);
    const more = p.overflow ? ', …' : '';
    if (p.entries) return `${p.description} {${p.entries.map((e) => (e.key ? `${one(e.key)} => ${one(e.value)}` : one(e.value))).join(', ')}${more}}`;
    if (p.subtype === 'array' || p.subtype === 'typedarray') return `${p.subtype === 'array' ? '' : p.description + ' '}[${(p.properties || []).map(one).join(', ')}${more}]`;
    if (p.subtype) return p.description;
    const list = (p.properties || []).map((v) => `${v.name}: ${one(v)}`).join(', ');
    return `${p.description === 'Object' ? '' : `${p.description} `}{${list}${more}}`;
}
