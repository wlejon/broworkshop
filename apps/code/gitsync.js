// gitsync.js — the top of the git panel: the branch and the others to go to, what goes
// to a remote and comes from one, and what is begun and waits for conflicts.
//
// What sends something, or could lose something, is asked about first, by `agree(text)`:
// a dialog, unless whoever calls (lib/code/agent.js) brings another way to ask.

import { clear, h } from '/lib/kit/dom.js';
import { findConflicts } from '/lib/code/diffview.js';
import { nameOf, readText } from './disk.js';

const byDialog = (text) => confirm(text);
const VERBS = { merge: 'Merging', rebase: 'Rebasing', 'cherry-pick': 'Picking a commit', revert: 'Reverting a commit' };
const SHOWN = 8;

const some = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;
const listed = (list) => list.slice(0, SHOWN).map((t) => `\n  ${t}`).join('') + (list.length > SHOWN ? `\n  and ${list.length - SHOWN} more` : '');

export class GitSync {
    constructor(el, app) {
        Object.assign(this, { el, app, busy: '' });
        this.branch = h('button.branch', { title: 'Go to another branch, or make one', onclick: () => this.choose() });
        const button = (name, title, fn) => h('button.all', { title, onclick: fn }, name);
        this.buttons = [button('Fetch', 'Ask the remotes what is new. Changes nothing here.', () => this.fetch()), button('Pull', 'Bring in what the remote has', () => this.pull()), button('Push', 'Send your commits. Asks first.', () => this.push())];
        this.line = h('div.line', null, this.branch, ...this.buttons);
        this.doing = h('div.doing', { hidden: true });
        el.append(this.line, this.doing);
        app.on('git', () => this.draw());
        this.draw();
    }

    get repo() { return this.app.git.repo; }
    get state() { return this.app.git.state; }

    draw() {
        const { state } = this;
        this.el.hidden = !state;
        if (!state) return;
        const { ahead, behind, upstream, doing, first } = state;
        this.branch.textContent = this.busy || `${state.branch === '(detached)' ? 'No branch' : state.branch}${ahead ? ` ↑${ahead}` : ''}${behind ? ` ↓${behind}` : ''} ▾`;
        this.branch.title = upstream ? `Follows ${upstream}. Click to go to another branch, or to make one.` : 'Follows no remote branch. Click to go to another branch, or to make one.';
        for (const b of [this.branch, ...this.buttons]) b.disabled = !!this.busy;
        this.buttons[1].disabled ||= !upstream || !!doing;
        this.buttons[2].disabled ||= first || !!doing;
        clear(this.doing);
        this.doing.hidden = !doing;
        if (!doing) return;
        const left = state.files.filter((f) => f.conflict).length;
        this.doing.append(h('span.name', null, `${VERBS[doing.kind]}${doing.message ? `: ${doing.message.split('\n')[0]}` : ''}. ${left ? `${some(left, 'file')} with conflicts.` : 'All is settled.'}`),
            h('button.link', { disabled: !!left, onclick: () => this.goOn() }, 'Continue'), h('button.link', { onclick: () => this.abort() }, 'Give up'));
    }

    // Do one thing at a time, and say meanwhile what. What goes wrong is said, and is false.
    async work(what, fn) {
        if (!this.repo || this.busy) { this.app.note(this.busy ? `${this.busy}: wait for that` : 'This folder is not in a git repository', 'warning'); return false; }
        this.busy = what;
        this.draw();
        let answer = false;
        try {
            const ok = await this.app.git.act(async () => { answer = await fn(this.repo); });
            return ok && answer;
        } finally {
            this.busy = '';
            this.draw();
            // Other files may be on the disk now, in place of those in the tabs.
            this.app.buffers.checkAll();
        }
    }

    say(text, kind = '') { this.app.note(text, kind); return !kind; }

    // ── Remotes ─────────────────────────────────────────────────────────────

    async fetch() {
        const ok = await this.work('Fetching', async (repo) => {
            if (!(await repo.remotes()).length) return this.say('This repository has no remote', 'warning');
            await repo.fetch();
            return true;
        });
        if (ok && this.state) this.say(this.state.behind ? `${this.state.upstream} has ${some(this.state.behind, 'new commit')}` : 'Nothing new to pull');
        return ok;
    }

    /** Bring in what the remote has. Where both sides have commits, `how` is 'merge' or 'rebase', and is asked when it is not given. */
    async pull({ how = '' } = {}) {
        if (!await this.fetch()) return false;
        const { behind, ahead, upstream } = this.state || {};
        if (!upstream) return this.say('This branch follows no remote branch', 'warning');
        if (!behind) return true;
        if (ahead && !how) {
            const chosen = await this.app.palette.pick(`${some(ahead, 'commit')} here, ${behind} there`, () => [
                { label: 'Merge them', detail: 'a commit that joins both', how: 'merge' }, { label: 'Rebase', detail: 'yours are written again, on top of theirs', how: 'rebase' }]);
            if (!chosen) return false;
            how = chosen.how;
        }
        return this.join(upstream, ahead ? how : 'ff');
    }

    /** Send the branch to its remote: says first exactly what goes where. */
    async push({ agree = byDialog, remote = '' } = {}) {
        const { repo } = this;
        if (!repo || this.busy) return this.say(this.busy ? `${this.busy}: wait for that` : 'This folder is not in a git repository', 'warning');
        let out;
        try {
            const all = await repo.remotes();
            if (!remote && all.length > 1 && !this.state.upstream) {
                const chosen = agree === byDialog ? await this.app.palette.pick('Which remote', () => all.map((label) => ({ label }))) : null;
                if (agree === byDialog && !chosen) return false;
                if (chosen) remote = chosen.label;
            }
            out = await repo.outgoing(remote);
        } catch (e) { return this.say(e.message, 'error'); }
        if (!out.commits.length && !out.fresh) return this.say(`${out.remote}/${out.to} has everything already`);
        const what = out.commits.length ? `Send ${some(out.commits.length, 'commit')} of ${out.branch}` : `Send the branch ${out.branch}`;
        const question = `${what} to ${out.remote}/${out.to}${out.fresh ? ', which is new there' : ''}?\n${out.urls.join('\n')}${listed(out.commits.map((c) => `${c.hash.slice(0, 8)} ${c.subject}`))}`;
        if (!await agree(question)) return false;
        const ok = await this.work('Pushing', async () => {
            try { await repo.push(out); } catch (e) { throw /non-fast-forward|fetch first/.test(e.message) ? new Error(`${out.remote}/${out.to} has commits that are not here: pull first`) : e; }
            return true;
        });
        if (ok) this.say(`Sent to ${out.remote}/${out.to}`);
        return ok;
    }

    // ── Branches ────────────────────────────────────────────────────────────

    /** Bring another branch into this one. */
    async join(ref, how = 'merge') {
        let done = true;
        const ok = await this.work(how === 'rebase' ? 'Rebasing' : 'Merging', async (repo) => { done = await repo.join(ref, how); return true; });
        if (!ok) return false;
        return done ? this.say(how === 'rebase' ? `On top of ${ref}` : `${ref} is in it`) : this.say('Conflicts to settle: they are listed above what is staged', 'warning');
    }

    async switchTo(b) {
        const ok = await this.work('Switching', async (repo) => { await repo.switchTo(b); return true; });
        return ok && this.say(`On ${this.state.branch}`);
    }

    async create(name, from = '') {
        const ok = await this.work('Switching', async (repo) => { await repo.create(name, from); return true; });
        return ok && this.say(`On ${this.state.branch}, which is new`);
    }

    async remove(name, { agree = byDialog } = {}) {
        const { repo } = this;
        if (!repo) return false;
        let only;
        try { only = await repo.only(name); } catch (e) { return this.say(e.message, 'error'); }
        if (!await agree(`Delete the branch ${name}, here and not on a remote?${only ? ` ${some(only, 'commit')} that no other branch has would be lost.` : ' Other branches have all its commits.'}`)) return false;
        const ok = await this.work('Deleting', async () => { await repo.deleteBranch(name); return true; });
        return ok && this.say(`Deleted ${name}`);
    }

    /** The branches in the box at the top: Enter goes to one; a name that none has makes it. */
    async choose() {
        const { app, repo } = this;
        if (!repo) return;
        let list;
        try { list = await repo.branches(); } catch (e) { this.say(e.message, 'error'); return; }
        const here = new Set(list.filter((b) => !b.remote).map((b) => b.name));
        // One of a remote that is here already is not another place to go.
        const others = list.filter((b) => !b.on && !(b.remote && here.has(b.name.slice(b.name.indexOf('/') + 1))));
        const more = [['Merge a branch into this one', (b) => this.join(b.name), others], ['Rebase this branch onto another', (b) => this.join(b.name, 'rebase'), others], ['Delete a branch', (b) => this.remove(b.name), others.filter((b) => !b.remote)]];
        const rows = (from, text, go) => from.filter((b) => b.name.toLowerCase().includes(text.toLowerCase())).map((b) => ({ label: b.name, detail: `${b.remote ? 'on the remote, ' : ''}${b.subject || ''}`, go: () => go(b) }));
        const chosen = await app.palette.pick('A branch to go to, or the name of a new one', (text) => {
            const name = text.trim(), found = rows(others, name, (b) => this.switchTo(b));
            if (!name) return [...found, ...more.filter(([, , from]) => from.length).map(([label, go, from]) => ({ label, detail: '', go: () => this.pickOne(label, rows, from, go) }))];
            return list.some((b) => b.name === name) ? found : [...found, { label: `Make ${name}`, detail: `from ${this.state.branch}`, go: () => this.create(name) }];
        });
        if (chosen) await chosen.go();
    }

    async pickOne(hint, rows, from, go) {
        const chosen = await this.app.palette.pick(hint, (text) => rows(from, text, go));
        if (chosen) await chosen.go();
    }

    // ── Conflicts ───────────────────────────────────────────────────────────

    /** Those of some files that still have conflict marks in them. */
    async marked(files) {
        const { app, repo } = this, out = [];
        for (const f of files) {
            const file = repo.file(f.path), b = app.buffers.find(file), text = b ? b.doc.toString() : await readText(file).catch(() => '');
            if (findConflicts(text).length) out.push(f.path);
        }
        return out;
    }

    /** Settle a file by one side of it, 'ours' or 'theirs'. */
    async take(f, side, { agree = byDialog } = {}) {
        // In a rebase git calls the branch that is gone on to "ours", and one's own commits "theirs".
        const whose = this.state.doing && this.state.doing.kind === 'rebase' ? { ours: 'the other branch', theirs: 'your commit' } : { ours: 'this branch', theirs: 'the other branch' };
        if (!await agree(`Take ${f.path} whole as ${whose[side]} has it? What was settled in it is lost.`)) return false;
        const { repo } = this;
        return this.work('Settling', async () => {
            await repo.take(f.path, side);
            const b = this.app.buffers.find(repo.file(f.path)), text = b ? await readText(b.path).catch(() => null) : null;
            if (text !== null) this.app.buffers.reload(b, text);
            return true;
        });
    }

    /** Settle a file with its three texts beside each other. */
    async settle(f) {
        const sides = await this.repo.sides(f.path);
        if (sides.ours === null || sides.theirs === null) {
            const gone = sides.ours === null ? 'ours' : 'theirs';
            return this.say(`${nameOf(f.path)} was deleted on one side (${gone}): take one side whole`, 'warning');
        }
        if ((sides.ours + sides.theirs).includes('\0')) return this.say(`${nameOf(f.path)} is not a text file: take one side whole`, 'warning');
        this.app.merge({ base: sides.base || '', ours: sides.ours, theirs: sides.theirs }, f.path, this.repo.file(f.path));
        return true;
    }

    /** Go on with a merge or a rebase whose conflicts are all settled. */
    async goOn() {
        const { doing, files } = this.state || {};
        if (!doing) return this.say('Nothing is waiting to go on', 'warning');
        if (files.some((f) => f.conflict)) return this.say('There are conflicts to settle first', 'warning');
        let done = true;
        const ok = await this.work(VERBS[doing.kind], async (repo) => { done = await repo.goOn(doing.kind); return true; });
        if (!ok) return false;
        return done ? this.say('Done') : this.say('The next commit has conflicts too', 'warning');
    }

    async abort({ agree = byDialog } = {}) {
        const { doing } = this.state || {};
        if (!doing) return this.say('Nothing is waiting', 'warning');
        if (!await agree(`Give up the ${doing.kind}? The files go back to what they were before it, and what was settled is lost.`)) return false;
        const ok = await this.work('Giving up', async (repo) => { await repo.abort(doing.kind); return true; });
        return ok && this.say('As it was before');
    }
}
