// format.js — a file made tidy: by a program that settings.json names for its language,
// else by its language server, else by the rules of lib/code/format; and what is done to a file
// before it is saved. "formatters": { "css": false } leaves a language alone.
//
//   "formatOnSave": true,           or a list of languages: ["python", "cpp"]
//   "formatters": { "python": { "command": "black", "args": ["-q", "-"] } }
//
// A program gets the text to read and prints it formatted. "${file}" in an argument
// is the file's path, for one that goes by its name or looks for its settings beside it.

import { format } from '/lib/code/format/index.js';
import { toEdits } from '/lib/code/lsp/features.js';
import { toUri } from '/lib/code/lsp/client.js';
import { languageOf } from '/lib/code/lexer.js';
import { detectIndent } from '/lib/code/structure.js';
import { path, run } from './disk.js';
import { lineEdits } from './gitlines.js';

const PATIENCE = 5000;

export class Formatter {
    constructor(app) { this.app = app; }

    language(b) { return b === this.app.active ? this.app.editor.language : b.language || languageOf(b.path || b.name, b.doc.line(0)).name; }

    /** Change a file's text, in the editor when it is shown there, so that its carets stay. */
    edit(b, edits, options = {}) {
        if (!edits.length) return false;
        return b === this.app.active ? this.app.editor.edit(edits, { reveal: false, ...options }) : b.doc.edit(edits);
    }

    wanted(b) {
        const { formatOnSave: on } = this.app.settings.data;
        return Array.isArray(on) ? on.includes(this.language(b)) : !!on;
    }

    /** Format a file. False when nothing can, or when it failed, which is said. */
    async format(b, { quiet = false } = {}) {
        if (!b) return false;
        const { app } = this, { doc } = b, { version } = doc, own = (app.settings.data.formatters || {})[this.language(b)];
        try {
            const edits = own === false ? null : own && own.command ? await this.byProgram(b, own) : await this.byServer(b) || this.byRules(b);
            if (!edits) { if (!quiet) app.note(`Nothing here formats ${this.language(b)}`, 'warning'); return false; }
            // What was typed meanwhile is worth more.
            if (doc.version !== version) return false;
            this.edit(b, edits);
            return true;
        } catch (e) { this.failed = e.message; if (!quiet) app.note(`Not formatted: ${e.message}`, 'error'); return false; }
    }

    async byProgram(b, { command, args = [], shell = false }) {
        const { app } = this, file = b.path || path.join(app.root || bro.app.cwd, b.name), text = b.doc.toString();
        const r = await run(command, args.map((a) => String(a).replaceAll('${file}', file)), b.path ? path.dirname(b.path) : app.root || undefined, { input: text, timeout: PATIENCE, shell });
        if (r.code !== 0) throw new Error((r.error || r.text).trim().split('\n')[0] || `${command} ended with ${r.code}`);
        const next = r.text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
        // A program that wrote the file itself, or nothing, did not do what was asked.
        if (!next.trim() && text.trim()) throw new Error(`${command} printed nothing`);
        return lineEdits(b.doc, text.split('\n'), next.split('\n'));
    }

    indent(b) {
        const { tabSize = 4, insertSpaces = true } = this.app.settings.data;
        return b === this.app.active ? this.app.editor.indent : detectIndent(b.doc, { tabs: !insertSpaces, size: tabSize });
    }

    // Our own rules, which only change spaces.
    byRules(b) { return format(b.doc.toString(), { language: this.language(b), file: b.path || b.name, indent: this.indent(b) }); }

    async byServer(b) {
        const client = b.server && b.server.client;
        if (!client || client.closed || !client.capabilities.documentFormattingProvider) return null;
        const indent = this.indent(b);
        const asked = client.request('textDocument/formatting', { textDocument: { uri: toUri(b.path) }, options: { tabSize: indent.size, insertSpaces: !indent.tabs } });
        let timer = 0;
        const late = new Promise((resolve, reject) => { timer = setTimeout(() => { reject(new Error(`${b.server.name} took too long`)); asked.cancel(); }, PATIENCE); });
        try { return toEdits(b.doc, await Promise.race([asked, late]) || []); } finally { clearTimeout(timer); }
    }

    /** What the settings ask of every file that is saved. Answers why it could not be formatted, or ''. */
    async beforeSave(b) {
        const { data } = this.app.settings, { doc } = b;
        this.failed = '';
        if (this.wanted(b)) await this.format(b, { quiet: true });
        if (data.trimOnSave) {
            const edits = [];
            doc.toString().split('\n').forEach((text, line) => { const end = text.trimEnd().length; if (end < text.length) { const from = doc.lineStart(line); edits.push({ from: from + end, to: from + text.length }); } });
            this.edit(b, edits);
        }
        if (data.finalNewline && doc.length && doc.char(doc.length - 1) !== '\n') {
            const { editor } = this.app;
            this.edit(b, [{ from: doc.length, text: '\n' }], b === this.app.active ? { select: editor.selections.map((s) => ({ ...s })), main: editor.mainIndex } : {});
        }
        return this.failed;
    }
}
