// impacts.js — all that impact.js has to be given for a repository on the disk: the code of it and of those
// that build against it, read as one; what git says of a change; how long tests took; the repository's own rules.
//
//   const i = new Impacts('../bro', { cacheDir: bro.app.cacheDir });
//   await i.open();
//   print(impactText(await i.of('HEAD~3..HEAD')));
//
// Which repositories build against which is in scripts/repos.txt, of the repository itself or of bro beside it.
// Those with a CMakeLists.txt are read with the code of the first, so that a call from one to the other is
// followed like any; the others are searched for the names that a script calls.

import { isCode } from '/lib/diagram/from-code/languages.js';
import { LARGEST, Sources } from '/lib/diagram/from-code/sources.js';
import { Index, short } from '/lib/diagram/from-code/store.js';
import { Atlas } from './atlas.js';
import { parseDiff } from './change.js';
import { Git, repoOf } from './git.js';
import { History } from './history.js';
import { impactOf } from './impact.js';
import { Times } from './times.js';

const fs = require('fs'), path = require('path');
const slashes = (p) => p.replace(/\\/g, '/');
const EMPTY = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
/** Logs larger than this are not of tests. */
const LOG = 2e7;

/** scripts/repos.txt as [{ name, deps }]. */
export const parseRepos = (text) => text.split(/\r?\n/).filter((l) => /^\w/.test(l)).map((l) => l.trim().split(/\s+/)).filter((c) => c.length >= 6).map((c) => ({ name: c[0], deps: c[5] === '-' ? [] : c[5].split(',') }));

/** Rules of the form "if you touched this, run that": the rows of a table with paths in its first cell and a command in its second. */
export function parseRules(text, name = 'AGENTS.md') {
    const out = [], quoted = (s) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());
    for (const row of text.split(/\r?\n/)) {
        const m = /^\s*\|(.+)\|(.+)\|\s*$/.exec(row);
        if (!m) continue;
        const paths = quoted(m[1]).filter((p) => /^[\w.][\w./*-]*$/.test(p) && p.includes('/') && !p.startsWith('../')), [command] = quoted(m[2]).filter((c) => /^[\w./]+ \S|^[\w./-]+\.sh\b/.test(c)).sort((a, b) => b.length - a.length);
        if (paths.length && command) out.push({ paths: paths.map((p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*+/g, '.*')}`)), command, why: `${name} asks for it` });
    }
    return out;
}

/** From lists of CMake what a program is called as a test of ctest: a function of the program's name. */
export function testNames(text) {
    const rows = [...text.matchAll(/\badd_test\(\s*NAME\s+"?([^\s"()]+)"?\s+COMMAND\s+"?([^\s"()]+)"?/g)].map(([, name, command]) => {
        const vars = [...command.matchAll(/\$\{(\w+)\}/g)].map((m) => m[1]);
        return { name, vars, re: new RegExp(`^${command.split(/\$\{\w+\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+)')}$`) };
    });
    return (program) => {
        const all = [];
        for (const { name, vars, re } of rows) { const m = re.exec(program); if (!m) continue; const own = vars.reduce((s, v, i) => s.replaceAll(`\${${v}}`, m[i + 1]), name); if (!own.includes('${')) all.push(own); }
        return !all.length || all.includes(program) ? program : all[0];
    };
}

/** Several folders beside each other as Sources, each file's path beginning with its folder. */
export function together(parent, names) {
    const src = new Sources(names[0]);
    src.root = slashes(parent);
    for (const n of names) { const s = Sources.folder(`${src.root}/${n}`); for (const p of s.files.keys()) src.files.set(`${n}/${p}`, null); src.notes.push(...s.notes); src.left.ignored += s.left.ignored; src.left.made += s.left.made; src.left.folders.push(...s.left.folders.map((f) => `${n}/${f}`)); }
    return src;
}

/** Of a diff that is not applied yet the files are as before it: its lines are brought there by the way back. */
export function notYet(f, read) {
    if (f.status === 'A') return;
    if (f.path !== f.from && read(f.path) === null && read(f.from) !== null) f.path = f.from;
    const text = read(f.path);
    if (text === null) return;
    const rows = text.split(/\r?\n/), has = (list, at) => list.every((t, i) => rows[at - 1 + i] === t.replace(/\r$/, ''));
    if (f.runs.every((r) => has(r.come, r.at)) || !f.runs.every((r) => has(r.gone, r.was))) return;
    f.later = f.runs.map((r) => ({ at: r.gone.length ? r.was : r.was - 1, n: r.gone.length, was: r.n ? r.at : r.at + 1, gone: r.come, come: r.gone }));
}

const textOf = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

export class Impacts {
    /**
     * `logs` are files or folders with logs of tests, beside those in the repository's tests/out; `beside` the names of the
     * repositories to take in, null for all that build against this one. `said({ done, of })` is told how far the reading is.
     */
    constructor(dir, { cacheDir = '', logs = [], beside = null, said = () => {}, tell = () => {} } = {}) {
        this.top = repoOf(dir) || path.resolve(dir); this.home = path.basename(this.top); this.parent = path.dirname(this.top); this.git = repoOf(dir) ? new Git(this.top) : null;
        Object.assign(this, { cacheDir, logs, beside, said, tell, atlas: null, others: [], commits: [], runners: new Map(), programs: new Map(), rules: [], times: null });
    }

    /** Those that build against this one and are here. */
    neighbours() {
        const list = [`${this.top}/scripts/repos.txt`, `${this.parent}/bro/scripts/repos.txt`].map(textOf).find(Boolean) || '', here = (n) => n !== this.home && isDir(`${this.parent}/${n}`);
        if (this.beside) { const none = this.beside.filter((n) => !here(n)); if (none.length) throw new Error(`There is no ${none.join(', ')} beside ${this.home}`); return this.beside; }
        return parseRepos(list).filter((r) => r.deps.includes(this.home) && here(r.name)).map((r) => r.name);
    }

    /** Reads everything but the change. */
    async open() {
        const { home, parent, top } = this, built = (n) => fs.existsSync(`${parent}/${n}/CMakeLists.txt`), near = this.neighbours(), joined = built(home) ? near.filter(built) : [], names = [home, ...joined], alone = !joined.length;
        // Paths begin with a repository's name only where there are several.
        this.first = alone ? '' : home;
        this.tell(`${home}${joined.length ? ` read as one with ${joined.join(', ')}` : ''}${near.length > joined.length ? `; searched for names: ${near.filter((n) => !joined.includes(n)).join(', ')}` : ''}`);
        const log = this.git ? this.git.log({ keep: this.cacheDir }).catch((e) => { this.tell(`git: ${e.message}`); return []; }) : [];
        const src = alone ? Sources.folder(slashes(top)) : together(parent, names), index = new Index(src, this.cacheDir && !alone ? `${this.cacheDir}/together-${short(names.join(' '))}` : this.cacheDir);
        let last = 0;
        for await (const s of index.read()) if (Date.now() - last > 80) { last = Date.now(); this.said(s); }
        this.tell(`${index.fresh} files read, ${index.known} known from before`);
        this.atlas = new Atlas(src, { tests: true });
        this.others = near.filter((n) => !joined.includes(n)).map((name) => { const s = Sources.folder(slashes(`${parent}/${name}`)); return { name, src: s }; });
        this.commits = await log;
        for (const n of names) {
            const at = `${parent}/${n}`, key = alone ? '' : n, script = textOf(`${at}/tests/run_tests.sh`), list = /NATIVE_TESTS=\(([^)]*)\)/.exec(script), runner = script ? 'run_tests' : fs.existsSync(`${at}/scripts/validate.sh`) ? 'validate' : built(n) ? 'ctest' : '';
            this.runners.set(key, runner);
            if (list) { const own = new Set(list[1].split(/\s+/).filter(Boolean)); this.programs.set(key, (t) => (own.has(t) ? `native/${t}` : t)); }
            if (runner === 'ctest') this.programs.set(key, testNames(src.paths.filter((p) => (alone || p.startsWith(`${n}/`)) && /(?:^|\/)CMakeLists\.txt$|\.cmake$/i.test(p)).map((p) => src.text(p)).join('\n')));
        }
        for (const n of ['AGENTS.md', 'CLAUDE.md']) { const r = parseRules(textOf(`${top}/${n}`), n); if (r.length) { this.rules = r; break; } }
        this.times = this._times();
        return this;
    }

    /** What is known of how long tests take: from before, and from logs that are new. */
    _times() {
        const kept = this.cacheDir ? `${this.cacheDir}/times-${short(slashes(this.top))}.json` : '';
        let had = {};
        try { had = JSON.parse(textOf(kept) || '{}'); } catch { /* they are learned again */ }
        const times = new Times(had), files = [];
        for (const given of [`${this.top}/tests/out`, ...this.logs]) {
            if (isDir(given)) for (const n of fs.readdirSync(given)) { if (/\.(?:log|txt|out|output)$/i.test(n)) files.push(`${slashes(given)}/${n}`); } else if (fs.existsSync(given)) files.push(slashes(given)); else if (this.logs.includes(given)) throw new Error(`There is no log "${given}"`);
        }
        const dated = files.map((file) => { try { const s = fs.statSync(file); return { file, time: s.mtimeMs, size: s.size }; } catch { return null; } }).filter((f) => f && f.size < LOG).sort((a, b) => a.time - b.time);
        let added = 0;
        for (const f of dated) if (times.add(textOf(f.file), `${f.file} ${f.time} ${f.size}`)) added++;
        if (added && kept) try { fs.mkdirSync(this.cacheDir, { recursive: true }); fs.writeFileSync(kept, JSON.stringify(times.data())); } catch (e) { this.tell(`times: ${e.message}`); }
        this.tell(times.size ? `times of ${times.size} tests${added ? `, ${added} new logs` : ''}` : 'no log of tests was found: their times are not known (--log file)');
        return times;
    }

    /**
     * What a change means: a commit, `a..b`, the text of a diff, '' for what is not committed yet, or names of functions, classes and
     * files with commas between them. Answers what impactOf() takes, with the commits that came before.
     */
    async change(what = '') {
        const { git } = this, text = String(what).trim();
        if (/^(?:diff --git |--- |Index: )/m.test(text) && /\n/.test(text)) return this._diffed('a diff', '', parseDiff(what), '', '', this.commits);
        if (!git) { if (!text) throw new Error('This folder is in no git repository: name a function or give a diff'); return { change: named(text), commits: [] }; }
        if (!text) {
            const files = parseDiff(await git.diff('HEAD'));
            for (const p of (await git.git(['ls-files', '--others', '--exclude-standard', '-z'])).split('\0')) if (p && isCode(p) && this._small(p)) { const come = textOf(`${this.top}/${p}`).split('\n'); files.push({ path: p, from: p, status: 'A', runs: [{ at: 1, n: come.length, was: 1, gone: [], come }] }); }
            if (!files.length) throw new Error('Nothing is changed since the last commit; name a commit, a range as a..b, or a function');
            return this._diffed('what is not committed', '', files, 'HEAD', '', this.commits);
        }
        const range = /^(\S*?)(\.{2,3})(\S*)$/.exec(text);
        let from, to;
        if (range && (range[1] || range[3])) {
            from = await git.commit(range[1] || 'HEAD'); to = await git.commit(range[3] || 'HEAD');
            if (range[2] === '...') from = (await git.git(['merge-base', from, to])).trim();
        } else {
            try { to = await git.commit(text); } catch { return { change: named(text), commits: this.commits }; }
            // Of a merge, what it brought to the branch it is on.
            try { from = await git.commit(`${to}^1`); } catch { from = EMPTY; }
        }
        const of = from === EMPTY ? [to] : (await git.git(['rev-list', '--max-count=3000', `${from}..${to}`])).split('\n').filter(Boolean), some = new Set(of), subjects = this.commits.filter((c) => some.has(c.hash)).map((c) => c.subject), last = this.commits.reduce((at, c, i) => (some.has(c.hash) ? i : at), -1);
        const says = !of.length ? '' : range ? `${of.length} commit${of.length === 1 ? '' : 's'}: ${subjects.slice(0, 3).join('; ')}${subjects.length > 3 ? ' ...' : ''}` : (await git.git(['log', '-n1', '--format=%s', to])).trim();
        return this._diffed(/^[0-9a-f]{12,}$/i.test(text) ? text.slice(0, 9) : text, says, parseDiff(await git.diff(from, to)), from, to, this.commits.slice(last + 1).filter((c) => !some.has(c.hash)));
    }
    _small(p) { try { return fs.statSync(`${this.top}/${p}`).size <= LARGEST; } catch { return false; } }

    /** Adds to files what they were before, and what became of them since. */
    async _diffed(what, says, files, from, to, commits) {
        if (!files.length) throw new Error(`${what} changes no file`);
        if (!from && !to) for (const f of files) notYet(f, (p) => (fs.existsSync(`${this.top}/${p}`) ? textOf(`${this.top}/${p}`) : null));
        if (to) {
            const later = new Map(parseDiff(await this.git.diff(to)).map((f) => [f.from, f]));
            for (const f of files) { const l = later.get(f.path); if (l) { f.later = l.runs; if (l.status === 'R') f.path = l.path; } }
        }
        if (from) {
            const old = files.filter((f) => f.status !== 'A' && isCode(f.from) && f.runs.some((r) => r.gone.length)).slice(0, 300), texts = await this.git.texts(old.map((f) => `${from}:${f.from}`));
            old.forEach((f, i) => { if (texts[i] && texts[i].length <= LARGEST) f.old = texts[i]; });
        }
        return { change: { what, says, files }, commits };
    }

    /** What a change touches, as impactOf() has it. */
    async of(what) {
        const { change, commits } = await this.change(what), { first: home, atlas, runners, programs, rules, times, others } = this;
        return impactOf(change, { atlas, home, runners, programs, rules, times, others, history: commits.length ? new History(commits) : null });
    }
    /** Writes what was worked out for the next time. */
    save() { return !!this.atlas && this.atlas.save(); }
}
const named = (text) => ({ what: `a change to ${text}`, names: text.split(/\s*,\s*/).filter(Boolean) });
