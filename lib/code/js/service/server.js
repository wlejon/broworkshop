// server.js — a language server for JavaScript that is no program: it takes the messages of the
// Language Server Protocol and gives back such, wherever it runs. In an app that is a Worker (worker.js, connect.js).
//
//   const server = new Server({ send, realms, builtins, docs, wantFiles });
//   server.receive({ id: 1, method: 'initialize', params: { rootUri } });
//
// What is asked is answered at once; what goes over many files stops now and then, so that a key
// press never waits for it. After the open files the whole folder is looked through for errors.

import { fromUri, toUri } from '../../lsp/client.js';
import { actions, complete } from './complete.js';
import { hover, outline, signature } from './describe.js';
import { disk, docsFiles, docsFolder } from './disk.js';
import { definitions, references, renamed, symbolAt } from './find.js';
import { globalsOf, HINT, problems } from './problems.js';
import { Types } from './types.js';
import { isScript, slashes, Workspace } from './workspace.js';
import { World } from './world.js';

const COMPLETION = { text: 1, method: 2, function: 3, constructor: 4, field: 5, variable: 6, class: 7, module: 9, property: 10, keyword: 14, file: 17, folder: 19, constant: 21 };
const SYMBOL = { class: 5, method: 6, property: 7, field: 8, constructor: 9, function: 12, variable: 13, constant: 14 };
const SLICE = 12, REST = 120, MOST = 8000;

const CAPABILITIES = {
    positionEncoding: 'utf-16',
    textDocumentSync: { openClose: true, change: 2, save: false },
    completionProvider: { triggerCharacters: ['.', '/', "'", '"', '#'], resolveProvider: true },
    hoverProvider: true, definitionProvider: true, referencesProvider: true, documentSymbolProvider: true,
    renameProvider: { prepareProvider: true }, codeActionProvider: { codeActionKinds: ['quickfix'] },
    signatureHelpProvider: { triggerCharacters: ['(', ','], retriggerCharacters: [')'] },
};

const nextTurn = () => new Promise((r) => { setTimeout(r, 0); });
const lines = (text) => text.replace(/\r\n?/g, '\n');

export class Server {
    /** `realms` as runtime.js describe() has them; `docs` { program, folder } says where bro's docs are; `wantFiles()` is to lead to setFiles(), without it the disk is gone through. */
    constructor({ send, realms = [], builtins = [], docs = {}, wantFiles = null, host = disk }) {
        Object.assign(this, { send, builtins, docs, wantFiles, host, world: new World(realms), ws: null, gone: new Set(), last: [], serial: 0, told: new Map(), globals: null, timer: 0, round: 0, turn: 0 });
        this.stats = { files: 0, ms: 0 };
        // What goes over all files waits until they have been read once.
        this.whole = new Promise((r) => { this.known = r; });
        this.asked = 0;    // when somebody typed or asked last: the folder is looked through between that
    }

    get ctx() { return { ws: this.ws, types: this.types, world: this.world }; }

    async receive(m) {
        if (/^textDocument\/(?:didChange|completion|hover|signatureHelp)$/.test(m.method)) this.asked = performance.now();
        if (m.id === undefined) { try { await this.notice(m.method, m.params || {}); } catch (e) { this.complain(m.method, e); } return; }
        if (!m.method) return;
        let reply;
        try {
            const result = await this.answer(m.method, m.params || {}, m.id);
            reply = this.gone.delete(m.id) ? { error: { code: -32800, message: 'cancelled' } } : { result: result === undefined ? null : result };
        } catch (e) { reply = { error: { code: e.code || -32603, message: e.message || String(e) } }; if (!e.code) this.complain(m.method, e); }
        this.send({ jsonrpc: '2.0', id: m.id, ...reply });
    }

    notify(method, params) { this.send({ jsonrpc: '2.0', method, params }); }
    complain(what, e) { this.notify('window/logMessage', { type: 1, message: `${what}: ${e.stack || e.message || e}` }); }

    // Let others in when this has gone on for a while; false when there is no use in going on.
    async breathe(alive = () => true) {
        if (performance.now() - this.turn < SLICE) return true;
        await nextTurn();
        this.turn = performance.now();
        return alive() && !!this.ws;
    }

    // The same for what nobody waits for: it also stands back while somebody types, though not for ever.
    async idle(alive) {
        for (let i = 0; i < 20 && performance.now() - this.asked < REST * 3 && alive(); i++) await new Promise((r) => { setTimeout(r, REST); });
        return this.breathe(alive);
    }

    // The folder has been read once.
    settle() { this.ws.known = this.ws.scripts.length <= MOST; this.settled = true; this.known(); this.soon(0); }

    file(params) { const uri = params.textDocument.uri, f = this.ws.file(fromUri(uri)); if (!f) throw Object.assign(new Error(`${fromUri(uri)} is not there`), { code: -32602 }); return f; }
    place(params) { this.ws.sweep(); const f = this.file(params); return [f, f.pos(params.position)]; }
    location(d) { return { uri: toUri(d.f.path), range: d.f.range(d.start, d.end), ...(d.maybe ? { maybe: true } : {}) }; }

    // ── What is asked ───────────────────────────────────────────────────────

    async answer(method, params, id) {
        if (method === 'initialize') return this.start(params);
        if (method === 'shutdown') { this.round++; clearTimeout(this.timer); return null; }
        if (!this.ws) throw Object.assign(new Error('not initialized'), { code: -32002 });
        const alive = () => !this.gone.has(id);
        switch (method) {
            case 'textDocument/completion': { const [f, pos] = this.place(params); return this.completion(f, pos); }
            case 'completionItem/resolve': return this.about(params);
            case 'textDocument/hover': { const [f, pos] = this.place(params), h = hover(this.ctx, f, pos); return h && { contents: { kind: 'markdown', value: h.text }, range: f.range(h.start, h.end) }; }
            case 'textDocument/signatureHelp': {
                const [f, pos] = this.place(params), s = signature(this.ctx, f, pos);
                return s && { signatures: [{ label: s.label, documentation: { kind: 'markdown', value: s.text }, parameters: s.params.map((p) => ({ label: [p.from, p.to], documentation: { kind: 'markdown', value: p.text } })) }], activeSignature: 0, activeParameter: s.active };
            }
            case 'textDocument/definition': { const [f, pos] = this.place(params); return definitions(this.ctx, symbolAt(this.ctx, f, pos)).map((d) => this.location(d)); }
            case 'textDocument/references': return this.uses(params, alive);
            case 'textDocument/prepareRename': {
                const [f, pos] = this.place(params), s = symbolAt(this.ctx, f, pos);
                return s && s.k !== 'path' && s.k !== 'global' ? { range: f.range(s.node.start, s.node.end), placeholder: s.node.name } : null;
            }
            case 'textDocument/rename': {
                const plan = await this.plan(params, alive);
                if (plan.refused) throw Object.assign(new Error(plan.refused), { code: -32803 });
                return { changes: Object.fromEntries(plan.changes.map((c) => { const f = this.ws.file(c.file); return [toUri(c.file), c.edits.map((e) => ({ range: f.range(e.from, e.to), newText: e.text }))]; })) };
            }
            // The same with what could not be told, for who shows it before it is done: { title, changes, unsure, refused }.
            case 'code/renamePlan': return this.plan(params, alive);
            case 'textDocument/documentSymbol': { const f = this.file(params), symbol = (x) => ({ name: x.name, kind: SYMBOL[x.kind] || 13, range: f.range(x.start, x.end), selectionRange: f.range(x.from, x.to), children: x.children.map(symbol) }); return outline(f).map(symbol); }
            case 'textDocument/codeAction': return this.actions(params);
            default: throw Object.assign(new Error(`not known: ${method}`), { code: -32601 });
        }
    }

    async notice(method, params) {
        if (method === '$/cancelRequest') { this.gone.add(params.id); if (this.gone.size > 200) this.gone.clear(); return; }
        if (method === 'exit') { this.round++; this.ws = null; return; }
        if (!this.ws) return;
        const { ws } = this, path = params.textDocument ? fromUri(params.textDocument.uri) : '';
        switch (method) {
            case 'textDocument/didOpen': ws.open(path, lines(params.textDocument.text)).number = params.textDocument.version; this.told.delete(ws.key(slashes(path))); this.soon(0); break;
            case 'textDocument/didChange': {
                const f = ws.files.get(ws.key(slashes(path)));
                if (!f || !f.open) return;
                let { text } = f;
                for (const c of params.contentChanges) {
                    if (!c.range) { text = lines(c.text); continue; }
                    const { from, to } = span(text, c.range);
                    text = text.slice(0, from) + lines(c.text) + text.slice(to);
                }
                f.number = params.textDocument.version;
                ws.change(f, text);
                this.soon(REST);
                break;
            }
            case 'textDocument/didClose': { const f = ws.files.get(ws.key(slashes(path))); if (f && f.open) { ws.close(f); this.told.delete(f.key); this.publish(f.path, []); this.again([f.path]); } break; }
            case 'workspace/didChangeWatchedFiles': {
                const { paths, other } = ws.touch((params.changes || []).map((c) => fromUri(c.uri)));
                if (other) this.list();
                if (paths.length || other) { this.soon(REST); this.again(paths); }
                break;
            }
            default:
        }
    }

    // ── The beginning ───────────────────────────────────────────────────────

    start(params) {
        const root = params.rootUri ? fromUri(params.rootUri) : '';
        this.ws = new Workspace({ host: this.host, root, builtins: this.builtins });
        this.types = new Types(this.ws, this.world);
        this.root = slashes(root);
        this.learn().then(() => this.list()).catch((e) => this.complain('the docs', e));
        return { capabilities: CAPABILITIES, serverInfo: { name: 'bro code, JavaScript' } };
    }

    // bro's docs, and a project's own list of its API.
    async learn() {
        const { docs, host, root, world } = this, folder = docs.folder ?? docsFolder(docs.program, root, host);
        const files = folder ? docsFiles(folder, host) : [`${root}/bro.d.ts`];
        this.docsAt = folder;
        for (const file of files) { const text = host.read(file); if (typeof text === 'string') world.learn(file, text); await this.breathe(); }
        if (this.types) this.types.reset();
        this.ready = true;
        this.soon(0);
    }

    list() {
        if (this.wantFiles) this.wantFiles(); else this.setFiles(this.root ? this.host.walk(this.root) : []);
    }

    /** The files of the folder, whole paths: what is offered, looked through and changed. */
    setFiles(paths) {
        const { ws } = this;
        if (!ws) return;
        ws.setFiles(paths);
        ws.watched = !!this.wantFiles;
        this.look();
    }

    // ── Problems ────────────────────────────────────────────────────────────

    /** What open files are told, after typing has rested. */
    soon(ms) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => { if (this.ws) for (const f of this.ws.files.values()) if (f.open && isScript(f.path)) this.check(f, true); }, ms);
    }

    // Whether the folder's scripts make a global of that name; null before they have been read.
    defines = (name) => (this.globals ? this.globals.has(name) || this.ofOpen(name) : null);
    ofOpen(name) { for (const f of this.ws.files.values()) if (f.open && f.text.includes(name) && globalsOf(f).has(name)) return true; return false; }

    check(f, open) {
        if (!this.ready) return;
        let list = [];
        try { list = problems(f, { ws: this.ws, world: this.world, defines: this.defines }); } catch (e) { this.complain(f.path, e); }
        if (!open) list = list.filter((d) => d.severity < HINT);
        // Before the folder has been read not all can be told: -1 says that this is of no version.
        this.publish(f.path, list.map((d) => diagnostic(f, d)), open ? (this.settled ? f.number : -1) : undefined);
    }

    // Nothing is said twice of a file that is not open.
    publish(path, diagnostics, version) {
        const key = this.ws.key(path), text = version === undefined ? JSON.stringify(diagnostics) : null, had = this.told.get(key);
        if (text !== null && (had === undefined ? '[]' : had) === text && !(had === undefined && this.ws.files.get(key)?.number)) return;
        if (text === null) this.told.delete(key); else this.told.set(key, text);
        this.notify('textDocument/publishDiagnostics', { uri: toUri(path), diagnostics, ...(version === undefined ? {} : { version }) });
    }

    /** Look through the whole folder: first which globals its scripts make, then what is wrong in them. */
    async look() {
        const mine = ++this.round, { ws } = this, alive = () => mine === this.round && ws === this.ws, begun = performance.now(), globals = new Set(), { scripts } = ws;
        if (scripts.length > MOST) { this.globals = null; this.settle(); return; }
        for (const path of scripts) {
            const f = ws.file(path);
            if (f && !f.open) for (const g of globalsOf(f)) globals.add(g);
            if (f) void f.facts;
            if (!await this.idle(alive)) return;
        }
        this.globals = globals;
        this.settle();
        this.left = new Set(scripts);
        this.stats = { files: 0, ms: 0 };
        await this.through(alive);
        if (alive()) { this.stats.ms = performance.now() - begun; this.notify('window/logMessage', { type: 3, message: `${this.stats.files} files looked through in ${Math.round(this.stats.ms)} ms` }); }
    }

    async through(alive) {
        this.going = true;
        try {
            for (const path of this.left) {
                this.left.delete(path);
                const f = this.ws.file(path);
                this.ws.sweep();
                if (f && !f.open) { this.check(f, false); this.stats.files++; } else if (!f) this.publish(path, []);
                if (!await this.idle(alive)) return;
            }
        } finally { if (alive()) this.going = false; }
    }

    // Files that changed on the disk, and those that take something from them, are looked at again.
    again(paths) {
        const { ws, left } = this;
        if (!left || !paths.length) return;
        for (const p of paths) { if (!isScript(p) || (this.root && !ws.key(p).startsWith(`${ws.key(this.root)}/`))) continue; left.add(p); const f = ws.file(p); if (f) for (const g of ws.usersOf(f)) left.add(g.path); }
        if (!this.going) { const mine = this.round; this.through(() => mine === this.round); }
    }

    // ── Answers that take more ──────────────────────────────────────────────

    completion(f, pos) {
        const r = complete(this.ctx, f, pos);
        this.last = r ? r.items : [];
        this.serial++;
        if (!r) return null;
        return {
            isIncomplete: !!r.partial,
            items: r.items.map((i, n) => ({
                label: i.label, kind: COMPLETION[i.kind] || 1, sortText: i.sort, data: [this.serial, n], ...(i.filter ? { filterText: i.filter } : {}), ...(i.detail ? { detail: i.detail } : {}),
                ...(i.from !== undefined ? { textEdit: { range: f.range(i.from, pos), newText: i.insert ?? i.label } } : i.insert ? { insertText: i.insert } : {}),
                ...(i.more ? { additionalTextEdits: i.more().map((e) => ({ range: f.range(e.from, e.to), newText: e.text })) } : {}),
            })),
        };
    }

    about(item) {
        const [serial, n] = item.data || [], i = serial === this.serial ? this.last[n] : null;
        if (!i || !i.about) return item;
        this.types.begin();
        const text = i.about(), value = i.detail ? `${text}\n\nfrom \`${i.detail}\`` : text;
        return text ? { ...item, documentation: { kind: 'markdown', value } } : item;
    }

    async uses(params, alive) {
        await this.whole;
        const [f, pos] = this.place(params), s = symbolAt(this.ctx, f, pos), out = [];
        this.turn = performance.now();
        for (const _ of references(this.ctx, s, out)) if (!await this.breathe(alive)) return null; else void _;
        const all = out.filter((u) => !u.decl || !params.context || params.context.includeDeclaration !== false);
        // Those that are only of that name come last.
        return [...all.filter((u) => !u.maybe), ...all.filter((u) => u.maybe).slice(0, 200)].map((u) => this.location(u));
    }

    async plan(params, alive) {
        await this.whole;
        const [f, pos] = this.place(params);
        this.turn = performance.now();
        return renamed(this.ctx, f, pos, params.newName, { pause: async () => { if (!await this.breathe(alive)) throw Object.assign(new Error('cancelled'), { code: -32800 }); } });
    }

    actions(params) {
        const f = this.file(params), from = f.pos(params.range.start), to = f.pos(params.range.end), uri = toUri(f.path);
        const list = problems(f, { ws: this.ws, world: this.world, defines: this.defines }).filter((d) => d.start <= to && d.end >= from);
        return actions(this.ctx, f, list).map((a) => ({ title: a.title, kind: 'quickfix', ...(a.problem ? { diagnostics: [diagnostic(f, a.problem)] } : {}), edit: { changes: { [uri]: a.edits.map((e) => ({ range: f.range(e.from, e.to), newText: e.text })) } } }));
    }
}

const diagnostic = (f, d) => ({ range: f.range(d.start, d.end), severity: d.severity, code: d.code, source: 'js', message: d.message, ...(d.unused ? { tags: [1] } : {}) });

// The offsets of a range in a text, without making a list of its lines.
function span(text, { start, end }) {
    let at = 0;
    for (let i = 0; i < start.line; i++) { const n = text.indexOf('\n', at); if (n < 0) break; at = n + 1; }
    const from = Math.min(text.length, at + start.character);
    for (let i = start.line; i < end.line; i++) { const n = text.indexOf('\n', at); if (n < 0) break; at = n + 1; }
    return { from, to: Math.min(text.length, at + end.character) };
}
