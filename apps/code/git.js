// git.js — git, as a program that is run: what it says of a repository as lists, and
// changes to its index, its branches and its remotes. Only discard(), take(), abort()
// and deleteBranch() lose work, and only push() sends any: whoever calls those has
// asked first. No page here; gitpanel.js, gitsync.js and gitlines.js show it.

import { diffLines } from '/lib/code/diff.js';
import { fs, path, remove, run, slashes } from './disk.js';

/** The top folder of the repository that a folder is in, or ''. */
export async function repoOf(dir) {
    for (let at = path.resolve(dir); ;) {
        // A file and not a folder in a worktree or a submodule.
        if (await fs.stat(path.join(at, '.git')).then(() => true, () => false)) return at;
        const up = path.dirname(at);
        if (up === at) return '';
        at = up;
    }
}

const ALWAYS = ['--no-optional-locks', '--literal-pathspecs', '-c', 'core.quotepath=false', '-c', 'color.ui=false'];

// How long a remote may take: a large one takes minutes.
const PATIENCE = 600000;

// What stands between the fields of `git log`, and after each commit.
const FIELD = '\x1f', RECORD = '\x1e';
const LOG = ['%H', '%an', '%at', '%D', '%s'].join('%x1f') + '%x1e';

/** `git status --porcelain=v2 --branch -z` as { branch, upstream, ahead, behind, first, files: [{ path, from, index, work, conflict }] }. */
export function parseStatus(text) {
    const out = { branch: '', upstream: '', ahead: 0, behind: 0, first: false, files: [] };
    const parts = text.split('\0');
    // The path is all that is after the n-th space: it may have spaces of its own.
    const after = (line, n) => { let at = 0; while (n--) at = line.indexOf(' ', at) + 1; return line.slice(at); };
    for (let i = 0; i < parts.length; i++) {
        const line = parts[i], kind = line[0];
        if (kind === '#') {
            const [, name, ...rest] = line.split(' '), value = rest.join(' ');
            if (name === 'branch.head') out.branch = value;
            else if (name === 'branch.oid') out.first = value === '(initial)';
            else if (name === 'branch.upstream') out.upstream = value;
            else if (name === 'branch.ab') { out.ahead = Number(rest[0]) || 0; out.behind = -Number(rest[1]) || 0; }
        } else if (kind === '1') out.files.push({ path: after(line, 8), from: '', index: line[2], work: line[3], conflict: false });
        else if (kind === '2') out.files.push({ path: after(line, 9), from: parts[++i], index: line[2], work: line[3], conflict: false });
        else if (kind === 'u') out.files.push({ path: after(line, 10), from: '', index: line[2], work: line[3], conflict: true });
        else if (kind === '?') out.files.push({ path: line.slice(2), from: '', index: '.', work: '?', conflict: false });
    }
    return out;
}

/** `git log` in the form of LOG as [{ hash, author, time, refs: [name], subject }]. */
export function parseLog(text) {
    return text.split(RECORD).map((r) => r.replace(/^\n/, '')).filter(Boolean).map((r) => {
        const [hash, author, time, refs, subject] = r.split(FIELD);
        return { hash, author, time: Number(time) * 1000, refs: refs ? refs.split(', ') : [], subject };
    });
}

/** `git show --name-status -z` as [{ status, path, from }]. */
export function parseNames(text) {
    const parts = text.replace(/^[\n\0]+/, '').split('\0'), out = [];
    for (let i = 0; i < parts.length && parts[i]; i++) {
        const status = parts[i].trim()[0], from = status === 'R' || status === 'C' ? parts[++i] : '';
        out.push({ status, path: parts[++i], from });
    }
    return out;
}

/** `git blame --porcelain` as { lines: [hash], commits: Map hash → { hash, author, time, subject } }. A line not committed has a hash of noughts. */
export function parseBlame(text) {
    const lines = [], commits = new Map();
    let c = null;
    for (const line of text.split('\n')) {
        if (line[0] === '\t') continue;
        const m = /^([0-9a-f]{40,64}) \d+ (\d+)/.exec(line);
        if (m) {
            c = commits.get(m[1]);
            if (!c) commits.set(m[1], c = { hash: m[1], author: '', time: 0, subject: '', none: /^0+$/.test(m[1]) });
            lines[Number(m[2]) - 1] = m[1];
        } else if (c && line.startsWith('author ')) c.author = line.slice(7);
        else if (c && line.startsWith('author-time ')) c.time = Number(line.slice(12)) * 1000;
        else if (c && line.startsWith('summary ')) c.subject = line.slice(8);
    }
    return { lines, commits };
}

const BRANCHES = ['%(refname)', '%(HEAD)', '%(upstream:short)', '%(upstream:track,nobracket)', '%(objectname)', '%(committerdate:unix)', '%(symref)', '%(contents:subject)'].join('%1f') + '%1e';

/** `git for-each-ref` in the form of BRANCHES as [{ name, remote, on, upstream, ahead, behind, gone, hash, time, subject }]. */
export function parseBranches(text) {
    const out = [];
    for (const r of text.split(RECORD)) {
        const [ref, head, upstream, track, hash, time, symref, subject] = r.replace(/^\n/, '').split(FIELD);
        // A remote's HEAD is another name for one of its branches.
        if (!ref || symref) continue;
        const remote = ref.startsWith('refs/remotes/'), count = (word) => Number((new RegExp(`${word} (\\d+)`).exec(track) || [])[1]) || 0;
        out.push({ name: ref.replace(/^refs\/(?:heads|remotes)\//, ''), remote, on: head === '*', upstream, ahead: count('ahead'), behind: count('behind'), gone: track === 'gone', hash, time: Number(time) * 1000, subject });
    }
    return out;
}

/** An address as it can be shown: without the password that some have in them. */
export const shownUrl = (url) => url.replace(/^(\w[\w+.-]*:\/\/)[^/@]*@/, '$1');

/**
 * The lines `a` with a part of what makes them `b`. `chosen(hunk)` says which: false for
 * none, true for all of a change, or [from, to], lines of `b`. With `back` it is `b` with
 * that part as it was in `a`. Where a change has as many lines as before, each goes by itself;
 * where it has not, the old ones go with the first new one that is chosen.
 */
export function takePart(a, b, chosen, back = false) {
    const out = [], add = (list) => { for (const l of list) out.push(l); };
    let i = 0;
    for (const h of diffLines(a, b)) {
        add(a.slice(i, h.a0));
        i = h.a1;
        const old = a.slice(h.a0, h.a1), now = b.slice(h.b0, h.b1), part = chosen(h);
        if (!part) { add(back ? now : old); continue; }
        const has = (k) => part === true || (h.b0 + k >= part[0] && h.b0 + k <= part[1]);
        if (old.length === now.length) add(now.map((l, k) => (has(k) === back ? old[k] : l)));
        else if (back) { add(old); add(now.filter((l, k) => !has(k))); } else add(now.filter((l, k) => has(k)));
    }
    add(a.slice(i));
    return out;
}

/** For takePart(): the changes that lines from..to of `b` touch. A deletion is touched from the line before it and the one after. */
export const touching = (from, to) => (h) => (h.b0 === h.b1 ? from <= h.b0 && to >= h.b0 - 1 : from < h.b1 && to >= h.b0) && [from, to];

const plain = (text) => text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');

/** A repository. Paths are from its top, with '/'. What git refuses is thrown, in its own words. */
export class Repo {
    constructor(top) { this.top = top; }

    name(file) { return slashes(path.relative(this.top, file)); }
    file(name) { return path.join(this.top, name); }

    // Every git runs in the top folder: one that ran in the file's own would keep that from being deleted.
    // Nobody can answer what it would ask in a terminal, or write in an editor it would open.
    async git(args, options) {
        const r = await run('git', [...ALWAYS, ...args], this.top, { ...options, env: { GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true' } });
        if (r.code !== 0) throw new Error((r.error || r.text).trim().split('\n').slice(0, 4).join(' ') || `git ${args[0]} ended with ${r.code}`);
        return r.text;
    }

    /** As parseStatus() has it, and `doing`: what is begun and not ended, a merge say (see doing()), or null. */
    async status() {
        const state = parseStatus(await this.git(['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all']));
        state.doing = await this.doing();
        return state;
    }

    /** A merge, rebase, cherry-pick or revert that waits for conflicts to be settled: { kind, message }, or null. */
    async doing() {
        if (!this.dir) this.dir = (await this.git(['rev-parse', '--absolute-git-dir'])).trim();
        const there = (name) => fs.stat(path.join(this.dir, name)).then(() => true, () => false);
        for (const [name, kind] of [['rebase-merge', 'rebase'], ['rebase-apply', 'rebase'], ['MERGE_HEAD', 'merge'], ['CHERRY_PICK_HEAD', 'cherry-pick'], ['REVERT_HEAD', 'revert']]) {
            if (!await there(name)) continue;
            const text = await fs.readFile(path.join(this.dir, 'MERGE_MSG'), 'utf8').catch(() => '');
            return { kind, message: text.split('\n').filter((l) => l[0] !== '#').join('\n').trim() };
        }
        return null;
    }

    /** The text of a file in a commit, or in the index (''); null when it is not there. */
    async text(rev, name) { return this.git(['show', `${rev}:${name}`]).catch(() => null); }

    // What the index has of a file: { mode, oid }, or null.
    async entry(name) {
        const text = await this.git(['ls-files', '-s', '-z', '--', name]), m = /^(\d+) ([0-9a-f]+) (\d)\t/.exec(text);
        if (m && m[3] !== '0') throw new Error(`${name} has conflicts: settle them, and stage it whole`);
        return m && { mode: m[1], oid: m[2] };
    }

    async stage(names) { await this.git(['add', '-A', '--', ...names]); }

    async unstage(names, first = false) {
        if (first) await this.git(['rm', '-r', '-q', '--cached', '--', ...names]); else await this.git(['reset', '-q', 'HEAD', '--', ...names]);
    }

    /**
     * Put a part of the text `now` of a file into the index, or with `back` take a part of
     * what is staged out of it (`now` is then not used). `chosen` is as in takePart(). False
     * when nothing was chosen.
     */
    async stagePart(name, now, chosen, back = false) {
        const entry = await this.entry(name), staged = entry ? await this.git(['cat-file', 'blob', entry.oid]) : '';
        const before = back ? await this.text('HEAD', name) || '' : staged, after = back ? staged : now;
        // Letters that were not UTF-8 are lost in reading, and would be so in the index.
        if ((before + after).includes('\ufffd')) throw new Error(`${name} is not all UTF-8: it can only be staged whole`);
        const a = plain(before).split('\n'), b = plain(after).split('\n');
        const next = takePart(a, b, chosen, back).join('\n');
        if (next === plain(staged)) return false;
        const like = staged || now || '';
        const text = (like[0] === '\ufeff' ? '\ufeff' : '') + (/\r\n/.test(like) ? next.replace(/\n/g, '\r\n') : next);
        const oid = (await this.git(['hash-object', '-w', '--stdin', '--path', name], { input: text })).trim();
        // Something else may have staged meanwhile: that is not written over.
        const still = await this.entry(name);
        if ((still && still.oid) !== (entry && entry.oid)) throw new Error(`${name} was staged by something else meanwhile`);
        // With nothing left of a file that the last commit does not have, it is not staged at all.
        if (back && !next && await this.text('HEAD', name) === null) { await this.git(['rm', '-q', '--cached', '--', name]); return true; }
        await this.git(['update-index', '--add', '--cacheinfo', `${entry ? entry.mode : '100644'},${oid},${name}`]);
        return true;
    }

    /** Lose what is on the disk and not staged; files that git does not know are deleted. Ask first. */
    async discard(files) {
        const known = files.filter((f) => f.work !== '?').map((f) => f.path);
        if (known.length) await this.git(['checkout', '-q', '--', ...known]);
        for (const f of files) if (f.work === '?') await remove(this.file(f.path), { recursive: true });
    }

    /** Commit what is staged. `amend` puts it into the last commit in place of making one. */
    async commit(message, { amend = false } = {}) { return this.git(['commit', '-F', '-', ...(amend ? ['--amend'] : [])], { input: message }); }

    async message() { return (await this.git(['log', '-1', '--format=%B'])).trimEnd(); }

    /** The commits, the newest first; of one file, over its renames, when it is named. */
    async log({ name = '', skip = 0, count = 100 } = {}) {
        return parseLog(await this.git(['log', `--format=${LOG}`, `--max-count=${count}`, `--skip=${skip}`, ...(name ? ['--follow', '--', name] : [])]));
    }

    /** What a commit changed, against its first parent. */
    async changed(hash) { return parseNames(await this.git(['show', '-m', '--first-parent', '--format=', '--name-status', '-z', '-M', hash])); }

    /** What differs between a commit and another, or 'staged', or 'work', the files as they are; there without those git does not know. */
    async between(base, head) { return parseNames(await this.git(['diff', '--name-status', '-z', '-M', ...(head === 'staged' ? ['--cached'] : []), base, ...(head === 'staged' || head === 'work' ? [] : [head]), '--'])); }

    /** The hash of what a user names, a branch say; throws where there is no such commit. */
    async commitOf(name) {
        if (!name || /^-|[\s\0]/.test(name)) throw new Error(`${JSON.stringify(name)} is not a commit`);
        return (await this.git(['rev-parse', '--verify', '-q', `${name}^{commit}`]).catch(() => { throw new Error(`There is no commit ${name}`); })).trim();
    }

    async about(hash) { return (await this.git(['show', '-s', '--format=%B', hash])).trim(); }

    /** One commit as log() has them. */
    async one(hash) { return parseLog(await this.git(['log', `--format=${LOG}`, '--max-count=1', hash]))[0]; }

    /** The commits that `bad` has and `good` has not: [{ hash, parents: [hash] }]. */
    async since(good, bad) { return (await this.git(['rev-list', '--parents', bad, `^${good}`])).split('\n').filter(Boolean).map((l) => { const [hash, ...parents] = l.trim().split(' '); return { hash, parents }; }); }

    /** The last commit that two have in common, or ''. */
    async common(a, b) { return (await this.git(['merge-base', a, b]).catch(() => '')).trim(); }

    /** The commits that changed lines of a file as the last commit has it, also those that took lines out: the newest first. */
    async touched(name, from, to, count = 10) { return parseLog(await this.git(['log', '-s', `--format=${LOG}`, `--max-count=${count}`, `-L${from},${to}:${name}`])); }

    // ── Branches ────────────────────────────────────────────────────────────

    /** The branches, here and as the remotes were last seen, the newest first. */
    async branches() { return parseBranches(await this.git(['for-each-ref', '--sort=-committerdate', `--format=${BRANCHES}`, 'refs/heads', 'refs/remotes'])); }

    /** Go to a branch; one of a remote gets one here that follows it. Git refuses when changes would be lost. */
    async switchTo({ name, remote }) {
        if (!remote) { await this.git(['switch', '-q', name]); return; }
        const own = name.slice(name.indexOf('/') + 1), there = await this.git(['rev-parse', '-q', '--verify', `refs/heads/${own}`]).then(() => true, () => false);
        await this.git(there ? ['switch', '-q', own] : ['switch', '-q', '--track', '-c', own, name]);
    }

    async create(name, from = '') { await this.git(['switch', '-q', '-c', name, ...(from ? [from] : [])]); }

    /** How many commits only this branch has, of all that are here. */
    async only(name) { return Number(await this.git(['rev-list', '--count', `refs/heads/${name}`, '--not', `--exclude=refs/heads/${name}`, '--all'])); }

    /** Delete a branch that is here. Commits that only it has are lost with it: ask first. */
    async deleteBranch(name) { await this.git(['branch', '-q', '-D', '--', name]); }

    /** Bring another branch into this one: 'merge', 'rebase', or 'ff' for only going forward. True when it was all done, false when conflicts wait. */
    async join(ref, how = 'merge') {
        return this.mayStop(how === 'rebase' ? ['rebase', ref] : how === 'ff' ? ['merge', '--ff-only', ref] : ['merge', '--no-edit', ref]);
    }

    // Something that conflicts can stop in the middle, which is not that it failed.
    async mayStop(args) {
        const before = await this.doing();
        try { await this.git(args); } catch (e) {
            const now = await this.doing();
            if (!now || (before && !(await this.status()).files.some((f) => f.conflict))) throw e;
            return false;
        }
        return true;
    }

    /** Go on with what doing() says, when all conflicts are settled and staged. */
    async goOn(kind) { return this.mayStop(kind === 'merge' ? ['commit', '--no-edit'] : [kind, '--continue']); }

    /** Give up what doing() says, and what was settled for it. Ask first. */
    async abort(kind) { await this.git([kind, '--abort']); }

    /** The three texts of a file in conflict: { base, ours, theirs }, null for one that does not have it. */
    async sides(name) {
        const [base, ours, theirs] = await Promise.all([1, 2, 3].map((n) => this.git(['cat-file', 'blob', `:${n}:${name}`]).catch(() => null)));
        return { base, ours, theirs };
    }

    /** Settle a file by taking one side of it whole, 'ours' or 'theirs'. What was settled in it is lost: ask first. */
    async take(name, side) {
        const sides = await this.sides(name);
        if (sides[side] === null) { await this.git(['rm', '-q', '-f', '--', name]); return; }
        await this.git(['checkout', '-q', `--${side}`, '--', name]);
        await this.stage([name]);
    }

    // ── Remotes ─────────────────────────────────────────────────────────────

    async remotes() { return (await this.git(['remote'])).split('\n').map((l) => l.trim()).filter(Boolean); }

    /** Ask the remotes what they have. Nothing here changes but what is known of them. */
    async fetch() { await this.git(['fetch', '--all', '-q'], { timeout: PATIENCE }); }

    /**
     * What a push would send: { branch, hash, remote, to, urls, fresh, commits }, `fresh` for
     * a branch that no remote has yet. It goes where the branch follows, else to `remote`.
     */
    async outgoing(remote = '') {
        const branch = (await this.git(['branch', '--show-current'])).trim();
        if (!branch) throw new Error('No branch is checked out');
        const config = (name) => this.git(['config', '--get', `branch.${branch}.${name}`]).then((t) => t.trim(), () => '');
        const [follows, ref, all] = await Promise.all([config('remote'), config('merge'), this.remotes()]);
        const fresh = !ref || !all.includes(follows), where = fresh ? remote || (all.includes('origin') ? 'origin' : all[0]) : follows;
        if (!where) throw new Error('This repository has no remote to push to');
        if (!all.includes(where)) throw new Error(`There is no remote ${where}`);
        const to = fresh ? branch : ref.replace(/^refs\/heads\//, ''), known = `refs/remotes/${where}/${to}`;
        const seen = await this.git(['rev-parse', '-q', '--verify', known]).then(() => true, () => false);
        const [hash, urls, commits] = await Promise.all([
            this.git(['rev-parse', 'HEAD']), this.git(['remote', 'get-url', '--push', '--all', where]),
            this.git(['log', `--format=${LOG}`, 'HEAD', '--not', ...(seen ? [known] : [`--remotes=${where}`])]),
        ]);
        return { branch, hash: hash.trim(), remote: where, to, fresh, urls: urls.trim().split('\n').map((u) => shownUrl(u.trim())), commits: parseLog(commits) };
    }

    /** Send exactly what outgoing() said, and nothing else: no tags, never by force. Ask first. */
    async push({ branch, hash, remote, to, fresh }) {
        const now = (await this.git(['rev-parse', `refs/heads/${branch}`])).trim();
        if (now !== hash) throw new Error(`${branch} has other commits by now: look again`);
        await this.git(['-c', 'push.followTags=false', 'push', '-q', '--recurse-submodules=check', ...(fresh ? ['--set-upstream'] : []), remote, `refs/heads/${branch}:refs/heads/${to}`], { timeout: PATIENCE });
    }

    // ── Who wrote it ────────────────────────────────────────────────────────

    /** Who wrote each line of a text of this file as it is in the editor. */
    async blame(name, text) { return parseBlame(await this.git(['blame', '--porcelain', '--contents', '-', '--', name], { input: text })); }
}
