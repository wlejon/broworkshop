// gitlines.js — git beside the text: what differs from the index marked by its line,
// staging and taking back a part of a file, and who wrote each line. It also keeps
// what git last said of the folder (app.git.state), for the panel and the status bar.
// Where there is no git or no repository, nothing.

import { diffLines } from '/lib/code/diff.js';
import * as motion from '/lib/code/motion.js';
import { repoOf, Repo, takePart, touching } from './git.js';
import { nameOf, path } from './disk.js';

const two = (n) => String(n).padStart(2, '0');
export const day = (time) => { const d = new Date(time); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };

const AUTHOR = 14, BLAME = { width: AUTHOR + 12 };

export class Git {
    constructor(app) {
        this.app = app;
        this.repo = null;               // that of the folder, when `found`, a promise, is done
        this.found = null;
        this.state = null;              // its status, or null
        this.bars = new Map();          // line → colour, of the shown file
        this.blaming = false;
        this.blamed = null;
        this.reasons = new Map();       // name → [text]: why an agent staged what it did, until it is committed
        app.editor.addLineStyle((line) => (this.bars.has(line) ? { bar: this.bars.get(line) } : null));
        app.editor.on('change', (e) => { this.later(); this.moveBlame(e.lines); });
        app.editor.on('gutter', (e) => { if (e.x < 0) { e.handled = true; this.showCommit(e.line); } });
    }

    // ── The folder ──────────────────────────────────────────────────────────

    async setRoot(root) {
        // Nothing is shown of the folder before.
        this.repo = null;
        this.state = null;
        this.reasons.clear();
        this.app.emit('git');
        const top = root ? await repoOf(root) : '';
        if (root !== this.app.root) return;
        this.repo = top ? new Repo(top) : null;
        await this.refresh();
    }

    /** Ask git how the folder is. While it is being asked, the answer to come may be of before: it is asked once more, and that is waited for. */
    async refresh() {
        if (this.asking) return this.next ||= this.asking.catch(() => {}).then(() => { this.next = null; return this.refresh(); });
        this.asking = this.ask();
        try { await this.asking; } finally { this.asking = null; }
    }

    async ask() {
        const { repo } = this;
        let state = null;
        this.why = '';
        if (repo) try { state = await repo.status(); } catch (e) { this.why = e.message; }
        if (repo !== this.repo) return;
        // Something else may have staged or committed: what the lines are compared with is then another text.
        const other = JSON.stringify(state) !== JSON.stringify(this.state);
        this.state = state;
        const staged = new Set(state ? state.files.filter((f) => f.index !== '.').map((f) => f.path) : []);
        for (const name of [...this.reasons.keys()]) if (!staged.has(name)) this.reasons.delete(name);
        this.app.emit('git');
        if (other && this.shown) this.show(this.app.active);
    }

    /** After something that may have changed it. One who said no to programs is not asked at every save: the panel has a button. */
    refreshSoon() { if (!this.repo || (this.why && this.app.noPrograms)) return; clearTimeout(this.soon); this.soon = setTimeout(() => this.refresh(), 300); }

    /** The repository a file is in: the folder's, or one inside or outside it. */
    async repoFor(file) {
        const top = await repoOf(path.dirname(file));
        return !top ? null : this.repo && path.resolve(top) === path.resolve(this.repo.top) ? this.repo : new Repo(top);
    }

    /** The committed text of a file, or null. */
    async head(file) {
        const repo = await this.repoFor(file);
        return repo ? repo.text('HEAD', repo.name(file)) : null;
    }

    /** Do something to the repository, say what went wrong, and look again. False when it did. */
    async act(fn) {
        let ok = true;
        try { await fn(); } catch (e) { ok = false; this.app.note(e.message, 'error'); }
        await this.refresh();
        await this.show(this.app.active);
        return ok;
    }

    // ── Beside the lines ────────────────────────────────────────────────────

    /** Another file is shown, or what git has of this one is no longer the same. */
    async show(buffer) {
        const mine = this.showing = {}, { app } = this;
        if (buffer !== this.shown) { this.setBars(new Map(), []); this.lines = null; }
        this.shown = buffer;
        if (!buffer || !buffer.path || buffer.doc.length > 3000000) { this.lines = null; this.setBars(new Map(), []); this.setBlame(null); return; }
        const repo = await this.repoFor(buffer.path), text = repo ? await repo.text('', repo.name(buffer.path)) : null;
        if (mine !== this.showing || buffer !== app.active) return;
        this.lines = text === null ? null : text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n');
        if (this.lines) this.update(); else this.setBars(new Map(), []);
        await this.blame();
    }

    later() {
        clearTimeout(this.timer);
        if (this.lines) this.timer = setTimeout(() => this.update(), 250);
        clearTimeout(this.blameTimer);
        if (this.blaming) this.blameTimer = setTimeout(() => this.blame(), 900);
    }

    setBars(bars, marks) {
        this.bars = bars;
        this.app.editor.setMarks('changes', marks);
        this.app.editor.view.invalidate();
    }

    update() {
        const { doc } = this.app.editor;
        if (!this.lines) return;
        const bars = new Map(), marks = [];
        for (const g of diffLines(this.lines, doc.toString().split('\n'))) {
            const color = g.a0 === g.a1 ? 'addedMark' : g.b0 === g.b1 ? 'removedMark' : 'changedMark';
            const last = Math.min(doc.lines - 1, Math.max(g.b0, g.b1 - 1));
            for (let l = Math.min(g.b0, last); l <= last; l++) bars.set(l, color);
            const from = doc.lineStart(Math.min(g.b0, last));
            marks.push({ from, to: from + 1, ruler: color, side: true });
        }
        this.setBars(bars, marks);
    }

    // ── A part of a file ────────────────────────────────────────────────────

    // The lines a selection covers; one that ends before the first letter of a line leaves that out.
    selected(ed) {
        const a = motion.from(ed.main), b = motion.to(ed.main), from = ed.doc.lineOf(a), end = ed.doc.at(b);
        return [from, end.col === 0 && end.line > from ? end.line - 1 : end.line];
    }

    /** What stageLines and revertLines are about: the editor that is seen, and its file. */
    target() {
        const { comparing, editor, active } = this.app;
        if (comparing) return comparing.git ? { ed: comparing.view.after, ...comparing.git } : null;
        return active && active.path ? { ed: editor, kind: 'work', file: active.path } : null;
    }

    /** Stage what is selected, or take it out of the index where that is what is shown. `all`: the whole file. */
    async stageLines(all = false) {
        const t = this.target();
        if (!t) return;
        const repo = await this.repoFor(t.file), back = t.kind === 'index';
        if (!repo) { this.app.note('This file is not in a git repository', 'warning'); return; }
        const chosen = all ? () => true : touching(...this.selected(t.ed));
        let did = false;
        const ok = await this.act(async () => { did = await repo.stagePart(repo.name(t.file), t.ed.doc.fileText(), chosen, back); });
        if (!ok) return;
        this.app.note(did ? (back ? 'Unstaged' : 'Staged') : 'Nothing changed in these lines', did ? '' : 'warning');
        if (did && this.app.comparing) await this.recompare(repo);
    }

    // The comparison that is open, with the index as it is now.
    async recompare(repo) {
        const { comparing } = this.app;
        if (!comparing || !comparing.git) return;
        const text = await repo.text('', repo.name(comparing.git.file)) || '';
        if (comparing !== this.app.comparing) return;
        if (comparing.git.kind === 'index') { comparing.view.after.doc.replaceAll(text); comparing.view.update(); } else comparing.view.setOriginal(text);
    }

    /** Make the selected lines as the index has them. It is an edit of the text: undo takes it back. */
    async revertLines() {
        const t = this.target();
        if (!t || t.kind !== 'work' || t.ed.options.readOnly) return;
        const repo = await this.repoFor(t.file), text = repo ? await repo.text('', repo.name(t.file)) : null;
        if (text === null) { this.app.note('Git does not have this file yet', 'warning'); return; }
        const { doc } = t.ed, a = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n'), b = doc.toString().split('\n');
        const next = takePart(a, b, touching(...this.selected(t.ed)), true);
        // As small edits, so that the carets and what is folded stay.
        doc.seal();
        t.ed.edit(lineEdits(doc, b, next), { reveal: false });
        doc.seal();
    }

    /** Show what is staged of a file, or what is not, beside what was before it. */
    async compareFile(repo, f, staged) {
        const { app } = this, file = repo.file(f.path), name = nameOf(file);
        const original = await repo.text(staged ? 'HEAD' : '', staged && f.from ? f.from : f.path) || '';
        const show = (modified, title, git) => {
            if ([original, modified].some((t) => typeof t === 'string' && t.slice(0, 8000).includes('\0'))) { app.note(`${name} is not a text file`, 'warning'); return; }
            app.compare(original, title, { modified, path: file, git });
        };
        if (staged) { show(await repo.text('', f.path) || '', `${name}: the last commit, and what is staged`, { kind: 'index', file }); return; }
        if (f.work === 'D') { show('', `${name}: deleted`, null); return; }
        const b = await app.openFile(file, { focus: false });
        if (b) show(b.doc, `${name}: what is staged, and now`, { kind: 'work', file });
    }

    // ── Who wrote it ────────────────────────────────────────────────────────

    toggleBlame() {
        this.blaming = !this.blaming;
        if (this.blaming) return this.blame();
        this.setBlame(null);
    }

    async blame() {
        const b = this.app.active;
        clearTimeout(this.blameTimer);
        if (!this.blaming) return;
        if (!b || !b.path) { this.setBlame(null); return; }
        const { version } = b.doc, repo = await this.repoFor(b.path);
        let blamed = null;
        // A file that git does not know has nobody to name.
        if (repo) try { blamed = await repo.blame(repo.name(b.path), b.doc.fileText()); } catch { /* shown without */ }
        if (!this.blaming || b !== this.app.active || b.doc.version !== version) return;
        this.setBlame(blamed);
    }

    setBlame(blamed) {
        const { editor } = this.app;
        this.blamed = blamed;
        if (!blamed && !editor.column) return;
        editor.setColumn(blamed ? { ...BLAME, text: (line) => this.blameText(line) } : null);
    }

    // The first line of each stretch of one commit names it.
    blameText(line) {
        const { lines, commits } = this.blamed, hash = lines[line];
        if (!hash || lines[line - 1] === hash) return '';
        const c = commits.get(hash);
        return c.none ? 'Not committed' : `${c.author.slice(0, AUTHOR).padEnd(AUTHOR + 1)} ${day(c.time)}`;
    }

    // Until git is asked again, lines keep their names as they move.
    moveBlame(lines) {
        if (!this.blamed) return;
        for (const e of lines.slice().reverse()) this.blamed.lines.splice(e.line + 1, e.removed, ...new Array(Math.min(e.added, 10000)).fill(undefined));
    }

    showCommit(line) {
        const hash = this.blamed && this.blamed.lines[line], c = hash && this.blamed.commits.get(hash);
        if (c && !c.none) this.app.gitPanel.showCommit(c, this.app.active.path);
    }
}

/** The edits of a document that make its lines `before` into `after`. */
export function lineEdits(doc, before, after) {
    return diffLines(before, after).map((h) => {
        const text = after.slice(h.b0, h.b1).join('\n');
        if (h.a1 > h.a0 && h.b1 > h.b0) {
            // Only what differs in them, so that a caret in the rest stays.
            const old = before.slice(h.a0, h.a1).join('\n'), most = Math.min(old.length, text.length), from = doc.lineStart(h.a0);
            let a = 0, b = 0;
            while (a < most && old[a] === text[a]) a++;
            while (b < most - a && old[old.length - 1 - b] === text[text.length - 1 - b]) b++;
            return { from: from + a, to: from + old.length - b, text: text.slice(a, text.length - b) };
        }
        if (h.a1 > h.a0) {
            // Lines that go take a line end with them: their last, or the one before them at the end of the text.
            const last = h.a1 >= doc.lines;
            return { from: Math.max(0, doc.lineStart(h.a0) - (last ? 1 : 0)), to: last ? doc.length : doc.lineStart(h.a1), text: '' };
        }
        return h.a0 < doc.lines ? { from: doc.lineStart(h.a0), text: text + '\n' } : { from: doc.length, text: '\n' + text };
    });
}
