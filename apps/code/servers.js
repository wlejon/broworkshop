// servers.js — which language server a file has, started when the first such file is
// shown and shared by the rest. settings.json's "servers" changes the table:
// { "servers": { "python": { "command": "pylsp", "args": [] }, "cpp": false } }

import { attach, workspaceEdits, toEdits } from '/lib/code/lsp/features.js';
import { Client, fromUri, spawnServer, toUri } from '/lib/code/lsp/client.js';
import { Doc } from '/lib/code/document.js';
import { languageOf } from '/lib/code/lexer.js';
import { fs, isInside, keyOf, nameOf, path, readText, relative, remove } from './disk.js';

const exists = (file) => fs.stat(file).then(() => true, () => false);

const WINDOWS = require('os').platform() === 'win32';
const node = (command, ...args) => ({ command, args, shell: WINDOWS });     // npm's programs are .cmd files on Windows
const ts = node('typescript-language-server', '--stdio');

const SERVERS = {
    javascript: ts, typescript: ts, tsx: ts,
    c: { command: 'clangd', args: [] }, cpp: { command: 'clangd', args: [] },
    rust: { command: 'rust-analyzer', args: [] }, go: { command: 'gopls', args: [] },
    python: node('pyright-langserver', '--stdio'),
    json: node('vscode-json-language-server', '--stdio'), css: node('vscode-css-language-server', '--stdio'), html: node('vscode-html-language-server', '--stdio'),
};
const IDS = { tsx: 'typescriptreact', shell: 'shellscript' };

export class Servers {
    constructor(app) {
        this.app = app;
        this.running = new Map();    // command line and root → { client, name, state }
        this.current = null;
        this.detach = null;
        this.agree = (text) => confirm(text);   // asked before a server's edit loses a file; may be a promise
    }

    entry(lang) {
        const own = this.app.settings.data.servers || {};
        return lang in own ? own[lang] : SERVERS[lang];
    }

    start(entry, root) {
        const key = [entry.command, ...(entry.args || []), root].join('\0');
        let s = this.running.get(key);
        if (s) return s;
        s = { name: entry.command, state: 'starting', client: null };
        this.running.set(key, s);
        try {
            s.client = new Client(spawnServer(entry.command, entry.args || [], { cwd: root, shell: !!entry.shell }), { root, name: entry.command, options: entry.options, settings: entry.settings || {}, files: true });
        } catch (e) { s.state = 'missing'; s.why = e.message; return s; }
        const { client } = s;
        client.applyEdit = (edit) => this.apply(edit);
        client.on('message', (m) => { if (m.type <= 2) this.app.note(m.text, m.type === 1 ? 'error' : 'warning'); });
        client.on('diagnostics', () => this.app.emit('problems'));
        client.on('ready', () => { s.state = 'ready'; this.app.emit('server'); });
        client.on('close', (why) => { s.why = why; s.state = s.state === 'ready' ? 'ended' : 'missing'; client.diagnostics.clear(); this.app.emit('server'); this.app.emit('problems'); });
        return s;
    }

    /** Give the shown file its server. */
    show(buffer) {
        this.leave();
        if (!buffer || !buffer.path) return;
        const { editor } = this.app, s = this.open(buffer, editor.language);
        if (!s) return;
        this.current = s;
        if (!s.client || s.client.closed) return;
        this.detach = attach(editor, s.client, {
            uri: toUri(buffer.path), languageId: IDS[editor.language] || editor.language,
            openAt: (file, p) => this.app.openFile(file, { line: p.line + 1, col: p.character + 1, keep: true }), applyEdit: (edit) => this.apply(edit),
            showReferences: (list, name) => this.app.referencesPanel.show(list, name),
        });
    }

    /**
     * Ask a file's server something: fn({ client, doc, uri }) with the file open in it, for as
     * long as that takes when it has no tab. `client` is null where there is no server for it.
     */
    async served(file, fn, { patience = 15000 } = {}) {
        const { app } = this, b = app.buffers.find(file);
        // The watcher may not have said yet that the disk has another text.
        if (b) await app.buffers.check(b);
        const doc = b ? b.doc : new Doc(await readText(file)), uri = toUri(file);
        const language = b ? app.formatter.language(b) : languageOf(file, doc.line(0)).name, entry = this.entry(language);
        const s = !entry ? null : b ? this.open(b, language) : this.start(entry, isInside(app.root, file) ? app.root : path.dirname(file)), client = s && s.client;
        if (!client || client.closed) return fn({ client: null, doc, uri });
        if (!b) client.open(uri, IDS[language] || language, doc);
        let timer = 0;
        try {
            await Promise.race([client.ready.catch(() => {}), new Promise((r) => { timer = setTimeout(r, patience); })]);
            return await fn({ client: client.live && !client.closed ? client : null, doc, uri });
        } finally { clearTimeout(timer); if (!b) client.close(uri); }
    }

    /** Open a file's buffer in the server of its language, whether it is shown or not: the server, or null where there is none for it. */
    open(b, language) {
        const { root } = this.app, entry = this.entry(language);
        if (!entry || !b.path || b.doc.length > 5000000) return null;
        const s = this.start(entry, isInside(root, b.path) ? root : path.dirname(b.path));
        // For as long as its tab is there.
        if (s.client && !s.client.closed && !b.server) { b.server = s; s.client.open(toUri(b.path), IDS[language] || language, b.doc); }
        return s;
    }

    /** Take the server away from the editor: before another document is put in it. */
    leave() {
        if (this.detach) this.detach();
        this.detach = null;
        this.current = null;
    }

    saved(b) { if (b.server && b.server.client) b.server.client.saved(toUri(b.path)); }

    /** A buffer was closed or has another name (`file` its old path). */
    forget(b, file = b.path) {
        if (b.server && b.server.client) b.server.client.close(toUri(file));
        b.server = null;
    }

    /**
     * Do a server's edit, part by part in its order. Text is changed in tabs, and left
     * for the user to save; files are made, renamed and deleted on the disk, and what
     * would be lost is asked about first. False when it was not all done.
     */
    async apply(edit, { agree = this.agree } = {}) {
        const { app } = this, parts = workspaceEdits(edit), touched = new Set(), changed = new Set();
        const lost = [];
        for (const p of parts) {
            const file = p.kind === 'delete' ? fromUri(p.uri) : p.kind && p.options && p.options.overwrite ? fromUri(p.newUri || p.uri) : '';
            if (file && await exists(file)) lost.push(file);
        }
        if (lost.length && !await agree(`The language server wants to delete or write over ${lost.map((f) => relative(app.root, f)).slice(0, 8).join(', ')}${lost.length > 8 ? ` and ${lost.length - 8} more` : ''}. This cannot be undone.`)) return false;
        let all = true;
        try {
            for (const p of parts) {
                if (p.kind) { await this.changeFile(p, touched); continue; }
                const b = await app.buffers.open(fromUri(p.uri)), edits = toEdits(b.doc, p.edits);
                if (b === app.active) app.editor.edit(edits, { reveal: false }); else b.doc.edit(edits);
                changed.add(b.name);
            }
        } catch (e) {
            all = false;
            app.note(`Only partly done: ${e.message}`, 'error');
        }
        if (touched.size) { app.files = null; await app.tree.refresh(touched); }
        if (all && (touched.size || changed.size > 1)) app.note([changed.size ? `Changed ${[...changed].slice(0, 4).join(', ')}${changed.size > 4 ? ` and ${changed.size - 4} more` : ''}` : '', touched.size ? `${parts.filter((p) => p.kind).length} files made, moved or deleted` : ''].filter(Boolean).join('; '));
        return all;
    }

    // One file made, renamed or deleted, by the rules the protocol has for one that is there, or is not.
    async changeFile(p, touched) {
        const { buffers } = this.app, o = p.options || {};
        if (p.kind === 'delete') {
            const file = fromUri(p.uri), stat = await fs.stat(file).catch(() => null);
            if (!stat) { if (o.ignoreIfNotExists) return; throw new Error(`${nameOf(file)} is not there`); }
            const dir = stat.isDirectory();
            if (dir && !o.recursive && (await fs.readdir(file)).length) throw new Error(`${nameOf(file)} is not empty`);
            // What was typed and not saved stays in its tab.
            const open = buffers.list.filter((b) => b.path && isInside(file, b.path)), typed = new Set(open.filter((b) => buffers.dirty(b)));
            touched.add(file);
            await remove(file, { recursive: dir });
            for (const b of open) {
                if (typed.has(b)) { await buffers.check(b); continue; }
                b.gone = false;        // the watcher may have seen it already, and this is meant
                this.app.closeTab(b);
            }
            return;
        }
        if (p.kind !== 'create' && p.kind !== 'rename') throw new Error(`${p.kind} is not known`);
        const from = p.kind === 'rename' ? fromUri(p.oldUri) : '', to = fromUri(p.newUri || p.uri);
        // Only the capitals of a name may change: then what is there is the file itself.
        const there = !(from && keyOf(from) === keyOf(to)) && await exists(to);
        if (there && !o.overwrite) { if (o.ignoreIfExists) return; throw new Error(`${nameOf(to)} is there already`); }
        await fs.mkdir(path.dirname(to), { recursive: true });
        if (!from) {
            await fs.writeFile(to, '');
            const b = buffers.find(to);
            if (b) buffers.reload(b, '');
        } else {
            const old = there && buffers.find(to);
            if (old && buffers.dirty(old)) throw new Error(`${nameOf(to)} is not saved`);
            if (!await exists(from)) throw new Error(`${nameOf(from)} is not there`);
            if (old) this.app.closeTab(old);
            if (there) await remove(to, { recursive: true });
            await fs.rename(from, to);
            buffers.moved(from, to);
            touched.add(from);
        }
        touched.add(to);
    }

    /** Problems of every file, as [{ path, list }]. */
    problems() {
        const all = new Map();
        for (const { client } of this.running.values()) {
            if (!client || client.closed) continue;
            for (const [key, list] of client.diagnostics) {
                if (!list.length) continue;
                const there = all.get(key);
                if (there) there.list = there.list.concat(list); else all.set(key, { path: fromUri(list.uri), list });
            }
        }
        return [...all.values()];
    }

    async stop() {
        this.leave();
        for (const b of this.app.buffers.list) b.server = null;
        const all = [...this.running.values()];
        this.running.clear();
        await Promise.all(all.map((s) => s.client && s.client.stop()));
    }
}
