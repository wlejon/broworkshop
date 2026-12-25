// dap.js — a program under a debugger, over the Debug Adapter Protocol: debugpy,
// lldb-dap, gdb, dlv and others. No page here.
//
//   const session = new DapSession(spawnServer('lldb-dap'), { type: 'lldb-dap', request: 'launch', program });
//   session.setBreakpoints(file, [{ line: 12 }]);
//   session.on('state', () => session.state === 'stopped' && session.frames);
//   await session.go('next');
//
// A transport is what a language server's is (lsp/client.js): { send, onMessage,
// onClose, close }. What a session gives is the same as that of devtools.js:
//
//   state        'starting', 'running', 'stopped' or 'ended'
//   can          { breakpoints, step, pause, set, reload }
//   frames       where a thread stopped: [{ id, name, path, line, column }], lines from 1
//   scopes(frame), children(ref), evaluate(text, frame), go(verb), pause(), stop()
//   events       'state', 'frames', 'output' { text, kind, value }, 'breakpoints'
//
// A value is { name, value, type, ref }: with a ref that is not 0 it has children.

import { Emitter } from '../document.js';
import { encode, Frames } from '../lsp/client.js';

const valueOf = (v) => ({ name: v.name, value: v.value ?? v.result ?? '', type: v.type || '', ref: v.variablesReference || 0 });

export class DapSession extends Emitter {
    /**
     * `config` is what `launch` or `attach` gets, with `type` and `request`. `breakpoints`
     * is a Map path → [{ line, condition, logMessage }]. `stopOnThrow` are names of the
     * adapter's exception filters, else those it has on by itself. `runInTerminal({ title, cwd,
     * args, env })`, when given, starts what the adapter wants a terminal for and answers its pid.
     */
    constructor(transport, config, { breakpoints = new Map(), stopOnThrow = null, runInTerminal = null, timeout = 15000 } = {}) {
        super();
        Object.assign(this, { transport, config, breakpoints, stopOnThrow, runInTerminal, timeout });
        this.name = config.name || config.type;
        this.state = 'starting';
        this.can = { breakpoints: true, step: true, pause: true, set: false, reload: false };
        this.next = 1;
        this.waiting = new Map();
        this.capabilities = {};
        this.threads = [];
        this.thread = 0;
        this.frames = [];
        this.why = '';
        transport.onMessage = (m) => this.receive(m);
        transport.onLog = (text) => this.emit('output', { text, kind: 'log' });
        transport.onClose = (why) => this.end(why);
        this.started = this.start();
        this.started.catch((e) => { this.end(e.message); });
    }

    // ── Messages ────────────────────────────────────────────────────────────

    request(command, args, { timeout = this.timeout } = {}) {
        const seq = this.next++;
        return new Promise((resolve, reject) => {
            if (this.state === 'ended') { reject(new Error('The program has ended')); return; }
            const timer = timeout ? setTimeout(() => { this.waiting.delete(seq); reject(new Error(`${this.name}: ${command} took too long`)); }, timeout) : 0;
            this.waiting.set(seq, { resolve, reject, timer });
            this.transport.send({ seq, type: 'request', command, arguments: args });
        });
    }

    receive(m) {
        if (m.type === 'response') {
            const w = this.waiting.get(m.request_seq);
            if (!w) return;
            this.waiting.delete(m.request_seq);
            clearTimeout(w.timer);
            if (m.success) w.resolve(m.body || {}); else w.reject(new Error(messageOf(m)));
        } else if (m.type === 'event') this.event(m.event, m.body || {});
        else if (m.type === 'request') {
            const answer = (success, more) => this.transport.send({ seq: this.next++, type: 'response', request_seq: m.seq, command: m.command, success, ...more });
            if (m.command === 'runInTerminal' && this.runInTerminal) Promise.resolve().then(() => this.runInTerminal(m.arguments || {})).then((pid) => answer(true, { body: { processId: pid || undefined } }), (e) => answer(false, { message: e.message }));
            else answer(false, { message: `${m.command} is not done here` });
        }
    }

    event(name, b) {
        if (name === 'initialized') { this.initialized(); return; }
        if (name === 'output') { if (b.category !== 'telemetry') this.emit('output', { text: b.output || '', kind: b.category === 'stderr' ? 'error' : b.category === 'stdout' ? 'text' : 'log', value: b.variablesReference ? valueOf({ value: b.output, variablesReference: b.variablesReference }) : null }); return; }
        if (name === 'stopped') { this.stopped(b); return; }
        if (name === 'continued') { if (b.allThreadsContinued !== false || b.threadId === this.thread) this.running(); return; }
        if (name === 'thread') { if (b.reason === 'exited') this.threads = this.threads.filter((t) => t.id !== b.threadId); return; }
        if (name === 'breakpoint') { this.placed(b.breakpoint); return; }
        if (name === 'exited') { this.emit('output', { text: `Ended with ${b.exitCode}\n`, kind: 'log' }); return; }
        if (name === 'terminated') this.stop();
    }

    // ── Starting ────────────────────────────────────────────────────────────

    async start() {
        this.capabilities = await this.request('initialize', {
            clientID: 'bro-code', clientName: 'bro code', adapterID: this.config.type, locale: 'en', linesStartAt1: true, columnsStartAt1: true, pathFormat: 'path',
            supportsVariableType: true, supportsRunInTerminalRequest: !!this.runInTerminal, supportsANSIStyling: false,
        });
        this.can.set = !!this.capabilities.supportsSetVariable;
        const { request, name, ...args } = this.config;
        // Some answer this only when the program runs, which is after the breakpoints: it is
        // waited for without an end, since the program may be built first.
        await this.request(request === 'attach' ? 'attach' : 'launch', args, { timeout: 0 });
        // It may have said that it stopped before this was answered.
        if (this.state === 'starting' && !this.asked) this.running();
        return this;
    }

    // The adapter wants the breakpoints now, and to be told when it has them all.
    async initialized() {
        try {
            for (const file of this.breakpoints.keys()) await this.sendBreakpoints(file);
            const known = this.capabilities.exceptionBreakpointFilters || [], wanted = known.filter((f) => (this.stopOnThrow ? this.stopOnThrow.includes(f.filter) : f.default)).map((f) => f.filter);
            if (known.length) await this.request('setExceptionBreakpoints', { filters: wanted }).catch((e) => this.complain(e));
            if (this.capabilities.supportsConfigurationDoneRequest) await this.request('configurationDone', {});
        } catch (e) { this.complain(e); }
        this.live = true;
    }

    complain(e) { if (this.state !== 'ended') this.emit('output', { text: `${e.message}\n`, kind: 'error' }); }

    // ── Breakpoints ─────────────────────────────────────────────────────────

    /** Have these breakpoints in a file: [{ line, condition, logMessage }], lines from 1. */
    async setBreakpoints(file, list) {
        this.breakpoints.set(file, list);
        if (this.live) await this.sendBreakpoints(file).catch((e) => this.complain(e));
    }

    // The answer says of each whether it is one, and where: `verified`, `message` and `at` are put into them.
    async sendBreakpoints(file) {
        const list = this.breakpoints.get(file) || [];
        const r = await this.request('setBreakpoints', { source: { name: file.split(/[\\/]/).pop(), path: file }, lines: list.map((b) => b.line), breakpoints: list.map((b) => ({ line: b.line, condition: b.condition || undefined, logMessage: b.logMessage || undefined })), sourceModified: false });
        (r.breakpoints || []).forEach((b, i) => { if (list[i]) this.note(list[i], b); });
        this.emit('breakpoints', { file });
    }

    note(b, said) { Object.assign(b, { id: said.id ?? b.id, verified: !!said.verified, message: said.message || '', at: said.line || b.line }); }

    placed(said) {
        if (!said || said.id === undefined) return;
        for (const [file, list] of this.breakpoints) for (const b of list) if (b.id === said.id) { this.note(b, said); this.emit('breakpoints', { file }); }
    }

    // ── Running and stopping ────────────────────────────────────────────────

    set(state) { if (this.state === state || this.state === 'ended') return; this.state = state; this.emit('state', { state }); }

    running() { this.frames = []; this.asked = null; this.set('running'); }

    async stopped(b) {
        const mine = this.asked = {};
        this.why = b.text || b.description || b.reason || '';
        try {
            const { threads = [] } = await this.request('threads');
            if (mine !== this.asked) return;
            this.threads = threads;
            this.thread = b.threadId ?? (threads[0] ? threads[0].id : 0);
            await this.readFrames(mine);
        } catch (e) { this.complain(e); }
        if (mine !== this.asked) return;
        this.set('stopped');
        this.emit('frames');
    }

    async readFrames(mine) {
        const { stackFrames = [] } = await this.request('stackTrace', { threadId: this.thread, startFrame: 0, levels: 200 });
        if (mine !== this.asked) return;
        this.frames = stackFrames.map((f) => ({ id: f.id, name: f.name, path: (f.source && !f.source.sourceReference && f.source.path) || '', line: f.line, column: f.column || 1, dim: f.presentationHint === 'subtle' || !!(f.source && f.source.presentationHint === 'deemphasize') }));
    }

    /** Look at another thread's frames. */
    async pick(thread) {
        if (this.state !== 'stopped') return;
        this.thread = thread;
        await this.readFrames(this.asked);
        this.emit('frames');
    }

    /** 'continue', 'next' (over), 'stepIn' or 'stepOut'. */
    async go(verb) {
        if (this.state !== 'stopped') return;
        // Told before it is asked: an adapter may say that it stopped again before it answers.
        this.running();
        await this.request(verb, { threadId: this.thread }).catch((e) => this.complain(e));
    }

    async pause() {
        if (this.state !== 'running') return;
        const { threads = [] } = await this.request('threads').catch(() => ({}));
        await this.request('pause', { threadId: threads[0] ? threads[0].id : this.thread }).catch((e) => this.complain(e));
    }

    // ── Looking ─────────────────────────────────────────────────────────────

    async scopes(frame) {
        const { scopes = [] } = await this.request('scopes', { frameId: frame.id });
        return scopes.map((s) => ({ name: s.name, value: '', type: '', ref: s.variablesReference, slow: !!s.expensive }));
    }

    async children(ref) { return ((await this.request('variables', { variablesReference: ref })).variables || []).map(valueOf); }

    /** What an expression is there. `quiet`: for a card or a watch, where nothing should happen by it. */
    async evaluate(text, frame = null, { quiet = false } = {}) {
        const r = await this.request('evaluate', { expression: text, frameId: frame ? frame.id : undefined, context: quiet ? (this.capabilities.supportsEvaluateForHovers ? 'hover' : 'watch') : 'repl' });
        return { ...valueOf({ ...r, value: r.result }), name: text };
    }

    /** Give a variable another value, written as in the program. */
    async setValue(ref, name, text) { return valueOf(await this.request('setVariable', { variablesReference: ref, name, value: text })); }

    // ── The end ─────────────────────────────────────────────────────────────

    /** End it: a program that was launched ends too, one that was attached to goes on. */
    async stop() {
        if (this.state === 'ended' || this.stopping) return;
        this.stopping = true;
        await this.request('disconnect', { terminateDebuggee: this.config.request !== 'attach' }, { timeout: 3000 }).catch(() => {});
        this.end('');
    }

    end(why) {
        if (this.state === 'ended') return;
        this.frames = [];
        this.asked = null;
        // Our own end is no failure of what was still asked for.
        this.why = this.stopping ? '' : why || '';
        this.set('ended');
        for (const w of this.waiting.values()) { clearTimeout(w.timer); w.reject(new Error(why || 'The program has ended')); }
        this.waiting.clear();
        this.transport.close();
    }
}

// What an adapter says went wrong: a text with {names} in it to fill in, or a short one.
function messageOf(m) {
    const e = m.body && m.body.error;
    if (e && e.format) return e.format.replace(/\{(\w+)\}/g, (all, k) => (e.variables && k in e.variables ? e.variables[k] : all));
    return m.message || `${m.command} failed`;
}

/** An adapter that listens on a port of this machine, as a transport. Needs the 'net' permission. */
export function connectServer(port, host = '127.0.0.1') {
    const t = { onMessage: null, onClose: null, onLog: null }, frames = new Frames((m) => t.onMessage && t.onMessage(m));
    const socket = require('net').connect(port, host);
    let over = false;
    const end = (why) => { if (!over) { over = true; if (t.onClose) t.onClose(why); } };
    socket.on('data', (chunk) => frames.push(chunk));
    socket.on('error', (e) => end(String((e && e.message) || e)));
    socket.on('close', () => end('The debugger closed the connection'));
    t.send = (m) => { if (!over) socket.write(encode(m)); };
    t.close = () => { over = true; socket.destroy(); };
    return t;
}

/**
 * Start an adapter that prints the port it listens on, as `dlv dap` does, and
 * connect to it: a promise of a transport, which ends the adapter when it is closed.
 */
export function startServer(command, args = [], { cwd, shell = false, said = /listening (?:at|on)\D*?(?:[\d.]+|\[[\da-f:]*\]|localhost):(\d+)/i, timeout = 20000 } = {}) {
    return new Promise((resolve, reject) => {
        const child = require('child_process').spawn(command, args, { cwd, shell, stdio: 'pipe', encoding: 'utf8' });
        let text = '', t = null;
        const fail = (why) => { clearTimeout(timer); if (!t) { child.kill(); reject(new Error(why)); } };
        const timer = setTimeout(() => fail(`${command} did not say where it listens`), timeout);
        const hear = (d) => {
            if (t) { if (t.onLog) t.onLog(d); return; }
            text += d;
            const m = said.exec(text);
            if (!m) return;
            clearTimeout(timer);
            t = connectServer(Number(m[1]));
            const { close } = t;
            t.close = () => { close(); child.kill(); };
            resolve(t);
        };
        child.stdout.on('data', hear);
        child.stderr.on('data', hear);
        child.on('error', (e) => fail(e.message));
        child.on('exit', (code) => fail(`${command} ended with ${code}: ${text.trim().split('\n').pop()}`));
    });
}
