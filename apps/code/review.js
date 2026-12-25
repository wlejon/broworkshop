// review.js — a review beside a comparison (lib/code/review.js): what is worth a second look, the
// functions that change, who calls them and which tests use them. And the files of a whole change.

import { clear, h } from '/lib/kit/dom.js';
import { reviewChange } from '/lib/code/changes/index.js';
import { review } from '/lib/code/review.js';
import { keyOf, nameOf, path, readText, relative } from './disk.js';

const LONGEST = 1024 * 1024, FILES = 300;
const plain = (text) => text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');

/**
 * The files of a change with both their texts, null where there is none: { files: [{ file, name, from, before, after }], left }. `base` is a commit,
 * `head` another, 'staged' (what is staged) or 'work' (the files as they are, those that git does not know too). `left` are those that
 * are no text, in conflict, or too long or many; a file that only has another name is there with its text twice.
 */
export async function changedTexts(app, base = 'HEAD', head = 'work') {
    const { repo, state } = app.git, left = [], files = [];
    if (!repo || !state) throw new Error(app.git.why || 'This folder is not in a git repository');
    const work = head === 'work', staged = head === 'staged', fresh = work ? state.files.filter((f) => f.work === '?').map((f) => ({ name: f.path, from: f.path })) : [];
    let list;
    if ((work || staged) && base === 'HEAD') list = state.files.filter((f) => !f.conflict && (work || f.index !== '.')).map((f) => ({ name: f.path, from: f.from || f.path }));
    else {
        const to = work || staged ? head : await repo.commitOf(head);
        // The first commit has nothing before it.
        const from = await repo.commitOf(base).catch((e) => { if (base === `${head}^`) return ''; throw e; });
        const known = (from ? await repo.between(from, to) : await repo.changed(to)).map((f) => ({ name: f.path, from: f.from || f.path })), had = new Set(known.map((f) => f.name));
        list = [...known, ...fresh.filter((f) => !had.has(f.name))].filter((f) => !(work || staged) || !state.files.some((x) => x.conflict && x.path === f.name));
        base = from;
        if (!work && !staged) head = to;
    }
    for (const f of state.files) if (f.conflict && (work || staged)) left.push(f.path);
    for (const { name, from } of list) {
        if (files.length >= FILES) { left.push(name); continue; }
        const file = repo.file(name), b = work && app.buffers.find(file);
        const [before, after] = await Promise.all([base ? repo.text(base, from) : null, work ? (b ? b.doc.toString() : readText(file).catch(() => null)) : repo.text(staged ? '' : head, name)]);
        const both = (before || '') + (after || '');
        if (both.includes('\0') || both.length > LONGEST) { left.push(name); continue; }
        if (before !== after || from !== name) files.push({ file, name, ...(from !== name ? { from: repo.file(from) } : {}), before: before === null ? null : plain(before), after: after === null ? null : plain(after) });
    }
    return { files, left };
}

/** What a whole change does (lib/code/changes/), with the tests that it can reach. The index has the files as they are now, whatever `head` was. */
export async function wholeReview(app, files) {
    const names = app.project.on ? await app.project.whole() : null;
    // Followed back from the functions as they are now: that is what the links are made of.
    const reach = (list) => app.reach.of({ changes: list.filter((f) => f.after !== null).map((f) => ({ file: f.file, before: f.after, after: f.before || '' })) });
    return reviewChange({ files, names, root: app.root, ...(names ? { reach } : {}) });
}

/** Review a file: with the index where there is one. */
export async function reviewOf(app, { file, before, after }) {
    if (app.project.on) await app.project.whole();
    return review({ file, before, after, names: app.project.on ? app.project.names : null });
}

export class Reviewing {
    constructor(el, app) {
        Object.assign(this, { el, app, on: false, of: '', files: [], mine: null });
        this.head = h('div');
        this.body = h('div');
        el.append(this.head, this.body);
    }

    toggle() { this.on = !this.on; if (!this.on) this.files = []; this.shown(); }

    /** Another comparison is shown, or none. */
    shown() {
        const { comparing } = this.app, show = this.on && !!comparing && !comparing.merge;
        if (this.off) { this.off(); this.off = null; }
        clearTimeout(this.timer);
        this.el.hidden = !show;
        document.getElementById('stage').classList.toggle('reviewing', show);
        this.drawFiles();
        clear(this.body);
        if (!show) return;
        this.off = comparing.view.after.on('diff', () => { clearTimeout(this.timer); this.timer = setTimeout(() => this.read(), 500); });
        this.reading = this.read();
    }

    async read() {
        const { comparing } = this.app, mine = this.mine = {};
        if (!comparing || !comparing.path) { clear(this.body); return; }
        try {
            const r = await reviewOf(this.app, { file: comparing.path, before: comparing.view.before.value, after: comparing.view.after.value });
            if (mine === this.mine && comparing === this.app.comparing) this.draw(r);
        } catch (e) { if (mine === this.mine) this.app.note(`The review: ${e.message}`, 'error'); }
    }

    draw(r) {
        const { app } = this, { view } = app.comparing;
        this.result = r;
        clear(this.body);
        const go = (side, line) => { const ed = side === 'old' && view.mode === 'side' ? view.before : view.after; ed.goTo(Math.min(line, ed.doc.lines)); ed.focus(); };
        const marks = { old: [], new: [] };
        for (const x of r.risks) { const { doc } = x.side === 'old' ? view.before : view.after, l = Math.min(x.line, doc.lines) - 1; marks[x.side].push({ from: doc.lineStart(l) + /^\s*/.exec(doc.line(l))[0].length, to: doc.lineEnd(l), underline: 'warning', ruler: 'warning', message: x.why }); }
        view.before.setMarks('problems', marks.old);
        view.after.setMarks('problems', marks.new);
        const head = (text) => h('div.head', null, text), rel = (f) => relative(app.root, f);
        this.body.append(head(r.risks.length ? 'Worth a second look' : 'Nothing here looks unusual, which does not say that it is right'),
            ...r.risks.map((x) => h('div.risk', { title: x.text, onclick: () => go(x.side, x.line) }, h('b', null, `${x.side === 'old' ? 'was ' : ''}${x.line}`), ' ', x.why)));
        if (r.functions.length) this.body.append(head('What changes'));
        for (const f of r.functions) {
            const places = f.callers.places, list = (items) => h('div', { hidden: true }, ...items.map((p) => h('div.row', { title: p.text, onclick: () => app.openFile(p.file, { line: p.line, col: p.column, length: p.length }) }, h('span.name', null, `${nameOf(p.file)}:${p.line}`), h('span.more', null, p.in || ''))));
            const calls = list(places), tests = list(f.tests.flatMap((t) => t.places));
            const open = (el) => { el.hidden = !el.hidden; };
            this.body.append(h('div.fn', null, h('div', { onclick: () => go(f.line ? 'new' : 'old', f.line || f.old) }, h('b', null, `${f.within ? `${f.within}.` : ''}${f.name}`), f.how === 'changed' ? '' : f.how === 'comment' ? ' only its comments or spaces' : ` ${f.how}`),
                f.takes ? h('div.quiet', null, `took (${f.takes.before}), takes (${f.takes.after})`) : null,
                app.project.on ? h('div.line', null, h('button.link', { disabled: !places.length, onclick: () => open(calls) }, `${f.callers.count}${f.callers.more ? '+' : ''} callers`), h('button.link', { disabled: !f.tests.length, onclick: () => open(tests) }, f.tests.length ? `in ${f.tests.length} ${f.tests.length === 1 ? 'test' : 'tests'}` : 'in no test')) : h('div.quiet', null, 'Callers are not known: there is no index'),
                f.same ? h('div.quiet', null, `${f.same} others have this name: these may be theirs`) : null, calls, tests));
        }
        this.body.dataset.of = rel(r.file);
    }

    // ── A whole change ──────────────────────────────────────────────────────

    /** Review every file that is changed, or staged, or that a commit changed, and show the first. */
    async all(of = 'work') {
        const { app } = this;
        try {
            await app.git.found;
            const { files, left } = await (of === 'work' || of === 'staged' ? changedTexts(app, 'HEAD', of) : changedTexts(app, `${of}^`, of));
            if (!files.length) { app.note('Nothing is changed'); return; }
            this.on = true;
            this.of = of;
            this.left = left;
            this.whole = '';
            this.files = files.map((f) => ({ ...f, before: f.before || '', after: f.after || '', risks: -1 }));
            this.look(this.files[0]);
            const { files: mine } = this, whole = await wholeReview(app, files);
            if (mine !== this.files) return;
            this.whole = whole.text;
            this.drawFiles();
            for (const f of mine) { const r = await reviewOf(app, f); if (mine !== this.files) return; f.risks = r.risks.length; this.drawFiles(); }
        } catch (e) { app.note(e.message, 'error'); }
    }

    look(f) {
        const { app } = this, open = app.buffers.find(f.file), what = this.of === 'work' ? 'the last commit, and now' : this.of === 'staged' ? 'the last commit, and what is staged' : `in ${this.of.slice(0, 10)}`;
        if (this.of === 'work' && open && !open.gone) { app.show(open); app.compare(f.before, `${nameOf(f.file)}: ${what}`); } else app.compare(f.before, `${nameOf(f.file)}: ${what}`, { modified: f.after, path: f.file });
    }

    drawFiles() {
        clear(this.head);
        if (!this.files.length) return;
        const { comparing } = this.app, at = comparing && comparing.path ? keyOf(comparing.path) : '';
        if (this.whole) this.head.append(h('div.head', null, 'What it does'), h('pre.whole', null, this.whole.trimEnd()));
        this.head.append(h('div.head', null, `${this.files.length} files`), ...this.files.map((f) => h(`div.row${keyOf(f.file) === at ? '.on' : ''}`, { title: f.name, onclick: () => this.look(f) }, h('span.name', null, nameOf(f.file)), h('span.more', null, path.dirname(f.name) === '.' ? '' : path.dirname(f.name)), f.risks > 0 ? h('span.warning', null, String(f.risks)) : null)));
        if (this.left && this.left.length) this.head.append(h('div.quiet', { title: this.left.join('\n') }, `${this.left.length} more are not text, in conflict or too long`));
    }
}
