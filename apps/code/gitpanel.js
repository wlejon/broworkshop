// gitpanel.js — the panel for git: the branch (gitsync.js), a message and the button that
// commits, what is changed and what is staged, and below that the commits, each with its files.

import { clear, h } from '/lib/kit/dom.js';
import { keyOf, nameOf, path, slashes } from './disk.js';
import { day } from './gitlines.js';
import { GitSync } from './gitsync.js';
import { menu } from './palette.js';

const NAMES = { M: 'changed', A: 'new', D: 'deleted', R: 'renamed', C: 'copied', T: 'of another kind', '?': 'new', U: 'in conflict' };
const COLOURS = { M: 'info', A: 'fresh', D: 'error', R: 'info', C: 'fresh', T: 'info', '?': 'fresh', U: 'warning' };
const ROWS = 1000, PAGE = 100;

export class GitPanel {
    constructor(el, app) {
        Object.assign(this, { el, app, shown: false, rows: [], commits: [], open: new Map(), of: '', ended: false });
        this.message = h('textarea#git-message', { placeholder: 'What this commit does', 'aria-label': 'Commit message', rows: 3 });
        this.go = h('button.all', { title: 'Commit what is staged (Ctrl+Enter)', onclick: () => this.commit() }, 'Commit');
        this.amend = h('input#git-amend', { type: 'checkbox', onchange: () => this.amending() });
        this.count = h('div.quiet', { 'aria-live': 'polite' });
        const top = h('div#git-sync');
        el.append(top);
        this.sync = new GitSync(top, app);
        this.files = h('div#git-files');
        this.head = h('div.head');
        this.log = h('div#git-log');
        this.form = h('div.form', null, this.message, h('div.line', null, this.go, h('label', { title: 'Put what is staged into the last commit' }, this.amend, ' Change the last one')));
        el.append(this.form, this.count, this.files, this.head, this.log);
        this.message.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); this.commit(); } });
        this.files.addEventListener('click', (e) => this.press(e));
        this.files.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            const r = this.rowOf(e);
            if (r && r.f) this.menu(r, e.clientX, e.clientY);
        });
        this.log.addEventListener('click', (e) => this.pressLog(e));
        app.on('git', () => { this.draw(); if (this.shown) this.freshLog(); });
    }

    show() { this.app.git.refresh(); }

    // ── What is changed ─────────────────────────────────────────────────────

    /** The rows: a head for each kind that has any, and its files. */
    lists() {
        const { files } = this.app.git.state;
        return [
            ['In conflict', files.filter((f) => f.conflict), 'conflict'],
            ['Staged', files.filter((f) => !f.conflict && f.index !== '.'), 'staged'],
            ['Changed', files.filter((f) => !f.conflict && f.work !== '.'), 'work'],
        ].filter(([, list]) => list.length);
    }

    /** What a commit takes when nothing was picked out for it: all that is changed. */
    whole() { const { state } = this.app.git; return state && !state.doing && !this.amend.checked && !state.files.some((f) => f.conflict || f.index !== '.') ? state.files : []; }

    draw() {
        const { state, repo } = this.app.git, refused = repo && !state && this.app.git.why && this.app.noPrograms, why = refused ? `Git needs ${refused}` : this.app.git.why;
        clear(this.files);
        this.rows = [];
        this.count.textContent = !this.app.root ? 'Open a folder to see its repository.' : !repo ? 'This folder is not in a git repository.' : why || (state && !state.files.length ? 'Nothing is changed.' : '');
        if (refused) this.count.append(' ', h('button.link', { onclick: () => this.app.allowPrograms() }, 'Allow…'));
        this.count.hidden = !this.count.textContent;
        this.form.hidden = !repo;
        this.go.disabled = !state;
        this.go.textContent = this.whole().length ? 'Commit all' : 'Commit';
        this.go.title = this.whole().length ? 'Commit all that is changed (Ctrl+Enter)' : 'Commit what is staged (Ctrl+Enter)';
        if (!state) { clear(this.head); clear(this.log); this.commits = []; this.at = ''; return; }
        for (const [name, list, kind] of this.lists()) {
            this.rows.push({ kind, list });
            const act = (title, text, what) => h('button.act', { title, 'aria-label': title, dataset: { act: what } }, text);
            const index = () => ({ row: String(this.rows.length - 1) });
            this.files.append(h('div.row.top', { dataset: index() }, h('span.name', null, name), h('span.more', null, String(list.length)),
                kind === 'work' ? act('Take back all', '↶', 'discard') : null, kind === 'staged' ? act('Unstage all', '−', 'unstage') : act(kind === 'conflict' ? 'Stage all as settled' : 'Stage all', '+', 'stage')));
            for (const f of list.slice(0, ROWS)) {
                const code = kind === 'conflict' ? 'U' : kind === 'staged' ? f.index : f.work;
                this.rows.push({ kind, f, list: [f] });
                this.files.append(h('div.row', { dataset: index(), title: `${f.path}: ${NAMES[code] || code}${f.from ? ` from ${f.from}` : ''}`, style: 'padding-left:14px' },
                    h('span.name.' + (COLOURS[code] || 'info'), null, nameOf(f.path)), h('span.more', null, path.dirname(f.path) === '.' ? '' : slashes(path.dirname(f.path))),
                    kind === 'work' ? act('Take back', '↶', 'discard') : null, kind === 'staged' ? act('Unstage', '−', 'unstage') : act('Stage', '+', 'stage'), h('span.code', null, code === '?' ? 'N' : code)));
                if (kind === 'staged') for (const why of this.app.git.reasons.get(f.path) || []) this.files.append(h('div.reason', { title: why }, why));
            }
            if (list.length > ROWS) this.files.append(h('div.quiet', null, `${list.length - ROWS} more are not listed.`));
        }
    }

    rowOf(e) { const el = e.target.closest('.row'); return el ? this.rows[Number(el.dataset.row)] : null; }

    press(e) {
        const r = this.rowOf(e), button = e.target.closest('.act');
        if (!r) return;
        if (button) this[button.dataset.act](r.list);
        else if (r.f) this.look(r);
    }

    async look({ f, kind }) {
        const { git } = this.app;
        if (kind === 'conflict') { await this.app.openFile(git.repo.file(f.path), { keep: true }); return; }
        await git.compareFile(git.repo, f, kind === 'staged');
    }

    menu(r, x, y) {
        const { app } = this, file = app.git.repo.file(r.f.path);
        menu(x, y, [
            ['Open the file', () => app.openFile(file, { keep: true })], ['Its commits', () => this.showLog(file)], null,
            ...(r.kind === 'conflict' ? [['Settle with all three beside each other', () => this.sync.settle(r.f)], ['Take ours whole', () => this.sync.take(r.f, 'ours')], ['Take theirs whole', () => this.sync.take(r.f, 'theirs')], null] : []),
            r.kind === 'staged' ? ['Unstage', () => this.unstage(r.list)] : [r.kind === 'conflict' ? 'Stage as settled' : 'Stage', () => this.stage(r.list)],
            ...(r.kind === 'work' ? [['Take back', () => this.discard(r.list)]] : []),
        ]);
    }

    // What is typed in a tab is not on the disk, and git stages what is.
    unsaved(list) {
        const { git, buffers } = this.app, names = new Set(list.map((f) => keyOf(git.repo.file(f.path))));
        return buffers.list.filter((b) => b.path && buffers.dirty(b) && !b.gone && names.has(b.key));
    }

    async stage(list, { agree = (text) => confirm(text) } = {}) {
        const { app } = this, typed = this.unsaved(list), marked = await this.sync.marked(list.filter((f) => f.conflict));
        if (marked.length && !await agree(`${marked.slice(0, 6).join(', ')} still ${marked.length > 1 ? 'have' : 'has'} conflict marks. Stage as settled all the same?`)) return false;
        for (const b of typed) if (!await app.save(b)) return false;
        return app.git.act(() => app.git.repo.stage(list.map((f) => f.path)));
    }

    // The old name of a renamed file goes with it.
    unstage(list) { return this.app.git.act(() => this.app.git.repo.unstage(list.flatMap((f) => (f.from ? [f.path, f.from] : [f.path])), this.app.git.state.first)); }

    async discard(list, { agree = (text) => confirm(text) } = {}) {
        const { app } = this, { repo } = app.git, fresh = list.filter((f) => f.work === '?').length, names = list.slice(0, 6).map((f) => f.path).join(', ') + (list.length > 6 ? ` and ${list.length - 6} more` : '');
        const what = fresh === list.length ? `Delete ${names}? Git does not have ${fresh > 1 ? 'these files' : 'this file'}.` : `Lose the changes in ${names} that are not staged?${fresh ? ` ${fresh} of them are new, and are deleted.` : ''}`;
        if (!await agree(`${what} This cannot be undone.`)) return false;
        const done = await app.git.act(() => repo.discard(list));
        for (const f of list) {
            const b = app.buffers.find(repo.file(f.path));
            if (!b) continue;
            const text = await require('fs').promises.readFile(b.path, 'utf8').catch(() => null);
            // It was asked: what was typed goes too, but undo still has it.
            if (text !== null) { b.gone = false; app.buffers.reload(b, text); } else if (f.work === '?') { b.gone = false; b.doc.markSaved(); app.closeTab(b); }
        }
        return done;
    }

    // ── Committing ──────────────────────────────────────────────────────────

    // To amend is to write a message again: the old one is there to begin with.
    async amending() {
        this.draw();
        const { git } = this.app;
        if (!this.amend.checked || this.message.value.trim() || !git.repo) return;
        try { this.message.value = await git.repo.message(); } catch (e) { this.app.note(e.message, 'error'); this.amend.checked = false; }
    }

    async commit({ agree = (text) => confirm(text) } = {}) {
        const { app } = this, { git } = app, amend = this.amend.checked;
        if (!git.state || this.busy) return false;
        // A merge has a message of its own, and is one even where nothing differs from this branch.
        const merging = git.state.doing && git.state.doing.kind === 'merge', message = this.message.value.trim() || (merging ? git.state.doing.message : '');
        const say = (text) => { app.note(text, 'warning'); return false; };
        if (!message) { this.message.focus(); return say('A commit needs a message'); }
        if (git.state.files.some((f) => f.conflict)) return say('There are conflicts to settle first');
        if (this.whole().length && !await this.stage(this.whole())) return false;
        if (!amend && !merging && !git.state.files.some((f) => f.index !== '.')) return say('Nothing is changed');
        if (amend && !await agree(`Write the last commit again?${git.state.upstream && !git.state.ahead ? ` ${git.state.upstream} has it already: others may have it too.` : ''}`)) return false;
        this.busy = true;
        this.go.disabled = true;
        const done = await git.act(() => git.repo.commit(message, { amend }));
        this.busy = false;
        this.go.disabled = !git.state;
        if (!done) return false;
        this.message.value = '';
        this.amend.checked = false;
        app.note('Committed');
        return true;
    }

    // ── The commits ─────────────────────────────────────────────────────────

    /** Show the commits of a file, or of all with ''. */
    async showLog(file = '') {
        const { git } = this.app;
        // The panel is that of the folder's repository.
        if (file && (!git.repo || await git.repoFor(file) !== git.repo)) { this.app.note(`${nameOf(file)} is not in this folder's repository`, 'warning'); return; }
        this.of = file;
        this.at = '';
        this.app.showSide('git');
        await this.freshLog();
    }

    // Read again when the last commit is another one, or another file's are wanted.
    async freshLog() {
        const { git } = this.app, { repo } = git;
        if (!repo || !git.state) return;
        const mine = this.reading = {};
        let first = [];
        const name = this.of ? repo.name(this.of) : '';
        if (!git.state.first) try { first = await repo.log({ name, count: PAGE }); } catch (e) { this.app.note(e.message, 'error'); }
        if (mine !== this.reading) return;
        const at = `${repo.top} ${name} ${first.length ? first[0].hash + first[0].refs : ''}`;
        if (at === this.at) return;
        this.at = at;
        this.commits = first;
        this.ended = first.length < PAGE;
        this.drawLog();
    }

    async more() {
        const { repo } = this.app.git, { at } = this;
        const next = await repo.log({ name: this.of ? repo.name(this.of) : '', skip: this.commits.length, count: PAGE }).catch(() => []);
        if (at !== this.at) return;
        this.commits = this.commits.concat(next);
        this.ended = next.length < PAGE;
        this.drawLog();
    }

    drawLog() {
        clear(this.head);
        clear(this.log);
        this.head.append(h('span', null, this.of ? `Commits of ${nameOf(this.of)}` : 'Commits'), ...(this.of ? [h('button.link', { onclick: () => this.showLog('') }, 'All')] : []));
        if (!this.commits.length) this.log.append(h('div.quiet', null, 'None yet.'));
        this.commits.forEach((c, i) => {
            const open = this.open.get(c.hash);
            this.log.append(h('div.row' + (open ? '.on' : ''), { dataset: { commit: String(i) }, title: `${c.hash.slice(0, 10)}  ${c.author}, ${new Date(c.time).toLocaleString()}\n${c.subject}` },
                h('span.name', null, ...c.refs.map((r) => h('span.ref', null, r.replace(/^HEAD -> /, ''))), c.subject)));
            if (!open) return;
            // Who and when are told of the one that is open: a row has room for what it did.
            const rest = open.about.split('\n').slice(1).join('\n').trim();
            this.log.append(h('div.about', null, `${c.author}, ${day(c.time)}${rest ? `\n${rest}` : ''}`));
            open.files.slice(0, ROWS).forEach((f, k) => this.log.append(h('div.row', { dataset: { commit: String(i), file: String(k) }, title: f.path, style: 'padding-left:20px' },
                h('span.name.' + (COLOURS[f.status] || 'info'), null, nameOf(f.path)), h('span.more', null, path.dirname(f.path) === '.' ? '' : slashes(path.dirname(f.path))), h('span.code', null, f.status))));
        });
        if (!this.ended) this.log.append(h('button.link.quiet', { onclick: () => this.more() }, 'More'));
    }

    async pressLog(e) {
        const el = e.target.closest('.row');
        if (!el) return;
        const c = this.commits[Number(el.dataset.commit)];
        if (el.dataset.file !== undefined) await this.lookAt(c, this.open.get(c.hash).files[Number(el.dataset.file)]);
        else if (this.open.has(c.hash)) { this.open.delete(c.hash); this.drawLog(); } else await this.unfold(c);
    }

    async unfold(c) {
        const { repo } = this.app.git;
        try {
            const [files, about] = await Promise.all([repo.changed(c.hash), repo.about(c.hash)]);
            this.open.set(c.hash, { files, about });
        } catch (e) { this.app.note(e.message, 'error'); return; }
        this.drawLog();
    }

    /** What a commit did to a file. */
    async lookAt(c, f) {
        const { repo } = this.app.git;
        const [before, after] = await Promise.all([f.status === 'A' ? '' : repo.text(`${c.hash}^`, f.from || f.path), f.status === 'D' ? '' : repo.text(c.hash, f.path)]);
        if (((before || '') + (after || '')).includes('\0')) { this.app.note(`${nameOf(f.path)} is not a text file`, 'warning'); return; }
        this.app.compare(before || '', `${nameOf(f.path)}: ${c.subject}`, { modified: after || '', path: repo.file(f.path) });
    }

    /** Go to a commit in the list, one of those of a file. */
    async showCommit(c, file) {
        await this.showLog(file);
        for (let i = 0; i < 20 && !this.commits.some((x) => x.hash === c.hash) && !this.ended; i++) await this.more();
        const i = this.commits.findIndex((x) => x.hash === c.hash);
        if (i < 0) { this.app.note(`${c.hash.slice(0, 10)} ${c.author}: ${c.subject}`); return; }
        if (!this.open.has(c.hash)) await this.unfold(this.commits[i]);
        const row = [...this.log.children].find((r) => r.dataset.commit === String(i));
        if (row) row.scrollIntoView({ block: 'nearest' });
    }
}
