// client.js — a language server: JSON-RPC over a transport, the handshake, and the
// documents that are open in it. What an editor shows of it is in features.js.
//
//   const client = new Client(spawnServer('clangd', [], { cwd: root }), { root });
//   await client.ready;
//   client.open(uri, 'cpp', doc);
//   await client.request('textDocument/hover', { ... });
//
// A transport is { send(message), onMessage, onClose, close() }: a child process
// in an app, two functions in a test.

import { Emitter } from '../document.js';
import * as rope from '../rope.js';

/** Cuts a stream of bytes into the messages in it. */
export class Frames {
    constructor(onMessage) {
        this.onMessage = onMessage;
        this.bytes = new Uint8Array(65536);
        this.length = 0;
        this.need = -1;
    }

    push(chunk) {
        if (this.length + chunk.length > this.bytes.length) {
            const more = new Uint8Array(Math.max(this.bytes.length * 2, this.length + chunk.length));
            more.set(this.bytes.subarray(0, this.length));
            this.bytes = more;
        }
        this.bytes.set(chunk, this.length);
        this.length += chunk.length;
        let at = 0;
        for (;;) {
            if (this.need < 0) {
                const end = this.headerEnd(at);
                if (end < 0) break;
                const m = /content-length:\s*(\d+)/i.exec(new TextDecoder().decode(this.bytes.subarray(at, end)));
                this.need = m ? Number(m[1]) : 0;
                at = end + 4;
            }
            if (this.length - at < this.need) break;
            const text = new TextDecoder().decode(this.bytes.subarray(at, at + this.need));
            at += this.need;
            this.need = -1;
            let message = null;
            try { message = JSON.parse(text); } catch { /* a server's stray output */ }
            if (message) this.onMessage(message);
        }
        this.bytes.copyWithin(0, at, this.length);
        this.length -= at;
    }

    headerEnd(from) {
        const b = this.bytes;
        for (let i = from; i + 3 < this.length; i++) if (b[i] === 13 && b[i + 1] === 10 && b[i + 2] === 13 && b[i + 3] === 10) return i;
        return -1;
    }
}

/** A message as the bytes that are sent. */
export function encode(message) {
    const body = new TextEncoder().encode(JSON.stringify(message)), head = new TextEncoder().encode(`Content-Length: ${body.length}\r\n\r\n`);
    const out = new Uint8Array(head.length + body.length);
    out.set(head);
    out.set(body, head.length);
    return out;
}

/** Start a language server as a child process, as a transport. Needs the 'spawn' permission. */
export function spawnServer(command, args = [], { cwd, env, shell = false } = {}) {
    const child = require('child_process').spawn(command, args, { cwd, env, shell, stdio: 'pipe' });
    const t = { onMessage: null, onClose: null, onLog: null, child };
    const frames = new Frames((m) => t.onMessage && t.onMessage(m));
    let over = false;
    const end = (why) => { if (!over) { over = true; if (t.onClose) t.onClose(why); } };
    child.stdout.on('data', (chunk) => frames.push(typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk));
    if (child.stderr) child.stderr.on('data', (chunk) => { if (t.onLog) t.onLog(typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk)); });
    child.on('error', (e) => end(String(e && e.message || e)));
    child.on('exit', (code) => end(`${command} ended with ${code}`));
    t.send = (message) => { if (!over) child.stdin.write(encode(message)); };
    t.close = () => { if (!over) child.kill(); };
    return t;
}

const TOKEN_TYPES = ['namespace', 'type', 'class', 'enum', 'interface', 'struct', 'typeParameter', 'parameter', 'variable', 'property', 'enumMember', 'event',
    'function', 'method', 'macro', 'keyword', 'modifier', 'comment', 'string', 'number', 'regexp', 'operator', 'decorator'];

const CAPABILITIES = {
    general: { positionEncodings: ['utf-16'] },
    workspace: { applyEdit: true, configuration: true, workspaceFolders: true, didChangeWatchedFiles: { dynamicRegistration: false } },
    window: { workDoneProgress: true, showMessage: {} },
    textDocument: {
        synchronization: { didSave: true },
        completion: { contextSupport: true, completionItem: { snippetSupport: true, documentationFormat: ['markdown', 'plaintext'], insertReplaceSupport: false, labelDetailsSupport: true, preselectSupport: true, resolveSupport: { properties: ['documentation', 'detail', 'additionalTextEdits'] } } },
        hover: { contentFormat: ['markdown', 'plaintext'] },
        signatureHelp: { contextSupport: true, signatureInformation: { documentationFormat: ['markdown', 'plaintext'], activeParameterSupport: true, parameterInformation: { labelOffsetSupport: true } } },
        definition: { linkSupport: true }, references: {}, documentSymbol: { hierarchicalDocumentSymbolSupport: true },
        codeAction: { codeActionLiteralSupport: { codeActionKind: { valueSet: ['quickfix', 'refactor', 'source'] } }, resolveSupport: { properties: ['edit'] }, dataSupport: true },
        formatting: {}, rangeFormatting: {}, rename: { prepareSupport: true },
        publishDiagnostics: { relatedInformation: true, tagSupport: { valueSet: [1, 2] } },
        semanticTokens: { requests: { full: true, range: false }, tokenTypes: TOKEN_TYPES, tokenModifiers: ['declaration', 'readonly', 'static', 'deprecated', 'defaultLibrary'], formats: ['relative'], overlappingTokenSupport: false, multilineTokenSupport: false },
        inlayHint: {},
    },
};

export const toUri = (path) => {
    const p = path.replace(/\\/g, '/');
    return 'file://' + (p[0] === '/' ? '' : '/') + p.split('/').map(encodeURIComponent).join('/').replace(/^(\/?[A-Za-z])%3A/, '$1:');
};
export const fromUri = (uri) => {
    const p = decodeURIComponent(uri.replace(/^file:\/\//, ''));
    return /^\/[A-Za-z]:/.test(p) ? p.slice(1) : p;
};
/** A name for a file that is the same however its URI is written. */
export const uriKey = (uri) => { const p = /^file:/.test(uri) ? fromUri(uri) : uri; return /^[A-Za-z]:/.test(p) ? p.toLowerCase() : p; };

/** Events: 'diagnostics' { uri, list }, 'message' { type, text }, 'log', 'progress', 'close' why. */
export class Client extends Emitter {
    /** `files` says that `applyEdit` can also make, rename and delete files. */
    constructor(transport, { root = '', options = null, settings = {}, name = 'server', timeout = 20000, files = false } = {}) {
        super();
        this.transport = transport;
        this.name = name;
        this.settings = settings;
        this.timeout = timeout;
        this.next = 1;
        this.waiting = new Map();
        this.docs = new Map();       // key → { uri, doc, version, off, users }
        this.diagnostics = new Map();
        this.capabilities = {};
        this.closed = false;
        this.applyEdit = null;       // async (workspaceEdit) => boolean, the app's
        transport.onMessage = (m) => this.receive(m);
        transport.onLog = (text) => this.emit('log', text);
        transport.onClose = (why) => this.end(why);
        const folder = root ? { uri: toUri(root), name: root.replace(/\\/g, '/').split('/').pop() } : null;
        this.folders = folder ? [folder] : null;
        const workspaceEdit = files ? { documentChanges: true, resourceOperations: ['create', 'rename', 'delete'], failureHandling: 'abort' } : { documentChanges: true };
        this.ready = this.request('initialize', {
            processId: null, clientInfo: { name: 'bro code' }, rootUri: folder ? folder.uri : null, workspaceFolders: this.folders,
            capabilities: { ...CAPABILITIES, workspace: { ...CAPABILITIES.workspace, workspaceEdit } }, initializationOptions: options || undefined,
        }).then((r) => {
            this.capabilities = (r && r.capabilities) || {};
            this.notify('initialized', {});
            this.live = true;
            for (const d of this.docs.values()) this.sendOpen(d);
            this.emit('ready');
            return this;
        });
        this.ready.catch((e) => this.end(e.message));
    }

    send(message) { if (!this.closed) this.transport.send({ jsonrpc: '2.0', ...message }); }
    notify(method, params) { this.send({ method, params }); }

    /** Ask the server: a promise of its answer, whose cancel() makes it null. */
    request(method, params) {
        const id = this.next++;
        const promise = new Promise((resolve, reject) => {
            if (this.closed) { reject(new Error(`${this.name} is not running`)); return; }
            const timer = setTimeout(() => { this.waiting.delete(id); this.notify('$/cancelRequest', { id }); reject(new Error(`${this.name}: ${method} took too long`)); }, this.timeout);
            this.waiting.set(id, { resolve, reject, timer });
            this.send({ id, method, params });
        });
        promise.cancel = () => {
            const w = this.waiting.get(id);
            if (!w) return;
            clearTimeout(w.timer);
            this.waiting.delete(id);
            this.notify('$/cancelRequest', { id });
            w.resolve(null);
        };
        return promise;
    }

    receive(m) {
        if (m.method === undefined) {
            const w = this.waiting.get(m.id);
            if (!w) return;
            this.waiting.delete(m.id);
            clearTimeout(w.timer);
            if (m.error) w.reject(Object.assign(new Error(m.error.message || 'error'), { code: m.error.code })); else w.resolve(m.result);
            return;
        }
        if (m.id !== undefined) {
            Promise.resolve().then(() => this.answer(m.method, m.params || {})).then(
                (result) => this.send({ id: m.id, result: result === undefined ? null : result }),
                (e) => this.send({ id: m.id, error: { code: e.code || -32603, message: String(e.message || e) } }));
            return;
        }
        const p = m.params || {};
        if (m.method === 'textDocument/publishDiagnostics') {
            // The list keeps the name as the server writes it: the key has lost its capitals.
            // `of` is the version of the document they are about, as near as the server says; -1 for an older one.
            const d = this.docs.get(uriKey(p.uri));
            const list = Object.assign(p.diagnostics || [], { uri: p.uri, of: !d ? 0 : p.version != null && p.version !== d.version ? -1 : d.doc.version });
            this.diagnostics.set(uriKey(p.uri), list);
            this.emit('diagnostics', { uri: p.uri, list, version: p.version });
        } else if (m.method === 'window/showMessage') this.emit('message', { type: p.type, text: p.message });
        else if (m.method === 'window/logMessage') this.emit('log', p.message);
        else if (m.method === '$/progress') this.emit('progress', p);
    }

    // What a server asks of us.
    answer(method, params) {
        if (method === 'workspace/configuration') return (params.items || []).map((i) => (i.section || '').split('.').reduce((o, k) => (k ? (o || {})[k] : o), this.settings) ?? null);
        if (method === 'workspace/workspaceFolders') return this.folders;
        if (method === 'workspace/applyEdit') return Promise.resolve(this.applyEdit ? this.applyEdit(params.edit) : false).then((applied) => ({ applied: !!applied }));
        if (/^(?:client\/(?:un)?registerCapability|window\/workDoneProgress\/create|window\/showMessageRequest)$/.test(method)) return null;
        if (/^workspace\/\w+\/refresh$/.test(method)) { this.emit('refresh', method); return null; }
        throw Object.assign(new Error('not known: ' + method), { code: -32601 });
    }

    // ── Documents ───────────────────────────────────────────────────────────

    /** Tell the server of a document, and of every change to it until close(uri). */
    open(uri, languageId, doc) {
        const key = uriKey(uri);
        const there = this.docs.get(key);
        if (there) { there.users++; if (there.doc !== doc) this.swap(there, doc); return there; }
        const d = { uri, languageId, doc, version: 1, users: 1 };
        d.off = doc.on('change', (e) => this.changed(d, e));
        this.docs.set(key, d);
        if (this.live) this.sendOpen(d);
        return d;
    }

    // Another document has the file now: that one is followed, and its text is sent whole.
    swap(d, doc) {
        d.off();
        this.outdated(d.uri);
        d.doc = doc;
        d.off = doc.on('change', (e) => this.changed(d, e));
        d.version++;
        if (this.live) this.notify('textDocument/didChange', { textDocument: { uri: d.uri, version: d.version }, contentChanges: [{ text: doc.toString() }] });
    }

    sendOpen(d) { this.notify('textDocument/didOpen', { textDocument: { uri: d.uri, languageId: d.languageId, version: d.version, text: d.doc.toString() } }); }

    changed(d, { edits, before }) {
        if (!this.live) return;
        const sync = this.capabilities.textDocumentSync, kind = typeof sync === 'object' && sync ? sync.change : sync;
        if (!kind) return;
        d.version++;
        // Parts go from the last to the first, so that no range is moved by the ones before it.
        const changes = kind === 2 ? edits.map((e) => ({ range: { start: at(before, e.from), end: at(before, e.to) }, text: e.text })).reverse()
            : [{ text: d.doc.toString() }];
        this.notify('textDocument/didChange', { textDocument: { uri: d.uri, version: d.version }, contentChanges: changes });
    }

    saved(uri) {
        const d = this.docs.get(uriKey(uri));
        if (d && this.live) this.notify('textDocument/didSave', { textDocument: { uri: d.uri }, text: d.doc.toString() });
    }

    close(uri) {
        const key = uriKey(uri), d = this.docs.get(key);
        if (!d || --d.users > 0) return;
        d.off();
        this.outdated(uri);
        this.docs.delete(key);
        if (this.live) this.notify('textDocument/didClose', { textDocument: { uri: d.uri } });
    }

    // Another document of this file begins to count its versions again: what was said is not of that one.
    outdated(uri) { const list = this.diagnostics.get(uriKey(uri)); if (list) list.of = -1; }

    /** Ask the server to end, and make it when it does not. */
    async stop() {
        if (this.closed) return;
        for (const d of this.docs.values()) d.off();
        this.docs.clear();
        await Promise.race([this.request('shutdown').catch(() => {}), new Promise((r) => { setTimeout(r, 1500); })]);
        this.notify('exit');
        setTimeout(() => this.transport.close(), 300);
        this.closed = true;
    }

    end(why) {
        if (this.closed) return;
        this.closed = true;
        this.live = false;
        for (const w of this.waiting.values()) { clearTimeout(w.timer); w.reject(new Error(why || 'closed')); }
        this.waiting.clear();
        this.emit('close', why);
    }
}

// The line and character of an offset in a text that was.
function at(text, pos) {
    const line = rope.lineAt(text, pos);
    return { line, character: pos - rope.lineStart(text, line) };
}
