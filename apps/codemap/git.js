// git.js — what git knows of a folder: its commits with the files of each, and the
// files as they were in one. Nothing here changes a repository.

import { isSkipped, LARGEST, Sources } from '/lib/diagram/from-code/sources.js';
import { short } from '/lib/diagram/from-code/store.js';

const fs = require('fs'), path = require('path');

/** Run a program to its end: { code, text, error }. The code is -1 when it could not be started. */
export function run(command, args, cwd, { input = '', env = {} } = {}) {
    return new Promise((resolve) => {
        let text = '', error = '';
        // spawn's own `env` would stand in place of all variables there are: these are there while it starts.
        const had = Object.keys(env).map((k) => [k, process.env[k]]);
        try {
            Object.assign(process.env, env);
            const child = require('child_process').spawn(command, args, { cwd, shell: false, stdio: 'pipe', encoding: 'utf8' });
            child.stdout.on('data', (d) => { text += d; });
            child.stderr.on('data', (d) => { error += d; });
            child.on('error', (e) => resolve({ code: -1, text, error: e.message }));
            child.on('close', (code) => resolve({ code, text, error }));
            if (input) child.stdin.write(input);
            child.stdin.end();
        } catch (e) { resolve({ code: -1, text, error: e.message }); } finally { for (const [k, v] of had) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    });
}

/** The top folder of the repository a folder is in, or ''. */
export function repoOf(dir) {
    for (let at = path.resolve(dir); ;) {
        if (fs.existsSync(path.join(at, '.git'))) return at;
        const up = path.dirname(at);
        if (up === at) return '';
        at = up;
    }
}

// How git is to work here. As variables, so that a person who is asked whether git may start reads what it is to do.
const SET = [['core.quotepath', 'false'], ['color.ui', 'false'], ['log.showSignature', 'false']];
const ALWAYS = { GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', GIT_OPTIONAL_LOCKS: '0', GIT_LITERAL_PATHSPECS: '1', GIT_CONFIG_COUNT: String(SET.length), ...Object.fromEntries(SET.flatMap(([k, v], i) => [[`GIT_CONFIG_KEY_${i}`, k], [`GIT_CONFIG_VALUE_${i}`, v]])) };
const FIELD = '\x1f', RECORD = '\x1e', LOG = '--format=%x1e%H%x1f%an%x1f%at%x1f%s';

/** `git log -z --name-status` in the form of LOG: [{ hash, author, time, subject, files: [{ status, path, from }] }], the newest first. */
export function parseLog(text) {
    const out = [];
    for (const r of text.split(RECORD)) {
        const [hash, author, time, ...rest] = r.split(FIELD);
        if (!rest.length) continue;
        const [subject, ...parts] = rest.join(FIELD).split('\0'), list = parts.map((p) => p.replace(/^\n+/, '')).filter(Boolean), files = [];
        for (let i = 0; i < list.length; i++) {
            const status = list[i][0], from = status === 'R' || status === 'C' ? list[++i] : '';
            if (list[i + 1] !== undefined) files.push({ status, path: list[++i], from });
        }
        out.push({ hash, author, time: Number(time) * 1000, subject: subject.replace(/\n+$/, ''), files });
    }
    return out;
}

/** What is read of a version's files; the others are known by name alone. */
const READ = /\.(?:[mc]?[jt]sx?|pyw?|rs|c|cc|cpp|cxx|h|hh|hpp|hxx|inl|mm?|java|cs|go|kt|swift|sql|ddl|cmake)$|(?:^|\/)(?:CMakeLists\.txt|Cargo\.toml|package\.json|[jt]sconfig(?:\.base)?\.json)$/i;
const BETWEEN = 'codemap-between-two-files';

/** A folder in a repository. Paths are from that folder, which need not be the repository's top. */
export class Git {
    constructor(dir) { this.dir = path.resolve(dir); }

    async git(args, options) {
        const r = await run('git', args, this.dir, { ...options, env: ALWAYS });
        if (r.code !== 0) throw new Error((r.error || r.text).trim().split('\n').slice(0, 3).join(' ') || `git ${args[0]} ended with ${r.code}`);
        return r.text;
    }

    /** The newest commits. With a folder `keep` what git said is kept there, and the next time it is only asked for what is newer. */
    async log({ most = 3000, keep = '' } = {}) {
        const read = (range) => this.git(['log', `-n${most}`, '--relative', '--name-status', '-z', '-M', LOG, ...range, '--', '.']);
        if (!keep) return parseLog(await read([]));
        const head = (await this.git(['rev-parse', '--verify', 'HEAD'])).trim(), file = `${keep}/log-${short(this.dir)}.txt`, first = `codemap log 1\t${most}\t${this.dir}\t`;
        let had = '', text = null;
        try { if (fs.existsSync(file)) had = fs.readFileSync(file, 'utf8'); } catch { /* git is asked for all */ }
        const end = had.indexOf('\n'), was = had.startsWith(first) ? had.slice(first.length, end) : '';
        if (was === head) return parseLog(had.slice(end + 1)).slice(0, most);
        // Where history was written anew the old commits are not under the new ones.
        if (was) try { await this.git(['merge-base', '--is-ancestor', was, head]); text = `${await read([`${was}..${head}`])}${had.slice(end + 1)}`; } catch { text = null; }
        const commits = parseLog(text ?? (text = await read([head]))).slice(0, most), part = `${file}.${Date.now().toString(36)}.part`;
        // A few commits are asked for sooner than they are kept.
        if (commits.length > 200) try { fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(part, `${first}${head}\n${text}`); fs.renameSync(part, file); } catch { try { fs.rmSync(part, { force: true }); } catch { /* it was not made */ } }
        return commits;
    }

    /** Branches and tags, those with the newest commits first. */
    async refs() { return (await this.git(['for-each-ref', '--sort=-committerdate', '--count=60', '--format=%(refname:short)', 'refs/heads', 'refs/tags', 'refs/remotes'])).split('\n').filter((r) => r && !/\/HEAD$|^origin$/.test(r)); }

    /** The commit a name means; throws when it is none. */
    async commit(name) {
        if (!name || /^-|[\0\n]/.test(name)) throw new Error(`"${name}" is no version`);
        try { return (await this.git(['rev-parse', '--verify', '--quiet', `${name}^{commit}`])).trim(); } catch { throw new Error(`git knows no version "${name}"`); }
    }

    /** The lines that differ between two versions, or from one to the files as they are; paths are from the repository's top. */
    diff(from, to = '') { return this.git(['diff', '--no-color', '--no-ext-diff', '--no-textconv', '-U0', '-M', '--src-prefix=a/', '--dst-prefix=b/', from, ...(to ? [to] : []), '--']); }
    /** The texts of files, each named `version:path`; null for one that is not there. */
    async texts(names) {
        if (!names.length) return [];
        const list = (await this.git(['cat-file', '--batch'], { input: names.map((n) => `${n}\n${BETWEEN}\n`).join('') })).split(`\n${BETWEEN} missing\n`);
        return names.map((_, i) => { const t = list[i] || '', end = t.indexOf('\n'); return end < 0 || !/^[0-9a-f]+ blob \d+$/.test(t.slice(0, end)) ? null : t.slice(end + 1); });
    }

    /** The folder as it was in a version, as Sources. */
    async sourcesAt(name) {
        const hash = await this.commit(name), wanted = [], texts = {};
        for (const line of (await this.git(['ls-tree', '-r', '-z', '-l', hash])).split('\0')) {
            const m = /^\d+ blob ([0-9a-f]+) +(\d+)\t([\s\S]+)$/.exec(line);
            if (!m || isSkipped(m[3])) continue;
            texts[m[3]] = '';
            if (READ.test(m[3]) && Number(m[2]) <= LARGEST) wanted.push([m[1], m[3]]);
        }
        if (!Object.keys(texts).length) throw new Error(`This folder has no files in ${name}`);
        // A name git does not know after each file: what it says of that stands between the texts,
        // whose lengths it gives in bytes and not in letters.
        const all = wanted.length ? await this.git(['cat-file', '--batch'], { input: wanted.map(([h]) => `${h}\n${BETWEEN}\n`).join('') }) : '', list = all.split(`\n${BETWEEN} missing\n`);
        wanted.forEach(([, p], i) => { const t = list[i] || ''; texts[p] = t.slice(t.indexOf('\n') + 1); });
        const src = Sources.of(texts);
        src.name = `${path.basename(this.dir)} at ${/^[0-9a-f]{12,}$/i.test(name) ? name.slice(0, 8) : name}`;
        return src;
    }
}
