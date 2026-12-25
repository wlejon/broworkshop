// apart.js — the folder in a second place, to be changed and tried there while the files of the user stay as they are: a copy of
// it as it is in the tabs, or a commit of its repository. It is in the system's temporary folder, and end() takes it away.

import { fs, isInside, path, relative, remove, run, slashes } from './disk.js';
import { Repo } from './git.js';

const os = require('os'), MOST = 20000, AT_ONCE = 16;
let made = 0;

/** A command as { command, args, cwd, shell }: one that is a text goes to the shell. */
export const commandOf = (t) => (typeof t === 'string' ? { command: t, args: [], shell: true } : { args: [], ...t });

/** Run a command to its end, or until `timeout` ms are over: { code, text, error, ended }, `ended` why it was ended. What it started itself is ended with it. */
export async function runFor({ command, args = [], cwd = '', shell = false, input = '' }, { timeout = 0, signal = null, said = null } = {}) {
    if (signal && signal.aborted) return { code: null, text: '', error: '', ended: 'it was stopped' };
    let child = null, ended = '', timer = 0, give = null;
    // One that will not end does not hold what waits for it.
    const given = new Promise((resolve) => { give = resolve; });
    const end = (why) => {
        if (ended) return;
        ended = why;
        if (child && os.platform() === 'win32') run('taskkill', ['/PID', String(child.pid), '/T', '/F'], os.tmpdir()).then(() => child.kill()); else if (child) child.kill('SIGKILL');
        setTimeout(() => give({ code: null, text: '', error: '' }), 5000);
    };
    const stop = () => end('it was stopped');
    const r = await Promise.race([given, run(command, args, cwd, { shell, input, hear: said, started: (c) => { child = c; if (timeout) timer = setTimeout(() => end(`it ran for ${Math.round(timeout / 100) / 10} seconds`), timeout); if (signal) signal.addEventListener('abort', stop); } })]);
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', stop);
    if (r.code === -1 && !ended) throw new Error(`${command} could not be started: ${r.error}`);
    return { ...r, ended };
}

export class Apart {
    constructor(app, folder) { Object.assign(this, { app, folder, root: folder, repo: null, inner: null }); }

    static async folder() { const folder = path.join(os.tmpdir(), `bro-apart-${Date.now().toString(36)}-${++made}`); await fs.mkdir(folder, { recursive: true }); return folder; }

    /** A copy of the open folder without what .gitignore names, with what is typed in tabs and not saved. */
    static async copy(app, { signal = null } = {}) {
        const names = await app.allFiles();
        if (names.length > MOST) throw new Error(`This folder has ${names.length} files: more than ${MOST} are not copied`);
        const it = new Apart(app, await Apart.folder());
        try {
            const folders = new Set(names.map((n) => path.dirname(n)));
            for (const d of folders) await fs.mkdir(path.join(it.root, d), { recursive: true });
            for (let i = 0; i < names.length; i += AT_ONCE) {
                if (signal && signal.aborted) throw new Error('It was stopped');
                // A file that is gone by now is not missed.
                await Promise.all(names.slice(i, i + AT_ONCE).map((n) => it.take(n).catch(() => {})));
            }
        } catch (e) { await it.end(); throw e; }
        return it;
    }

    /** A commit of a repository, as a worktree of it that is on no branch. */
    static async at(app, repo, hash) {
        const it = new Apart(app, await Apart.folder()), tree = path.join(it.folder, 'tree');
        it.repo = repo;
        // The user's hooks are for the user's work.
        it.quiet = ['-c', `core.hooksPath=${slashes(path.join(it.folder, 'none'))}`];
        try { await repo.git([...it.quiet, 'worktree', 'add', '--detach', tree, hash]); } catch (e) { await it.end(); throw e; }
        it.inner = new Repo(tree);
        it.root = path.join(tree, isInside(repo.top, app.root) ? relative(repo.top, app.root) || '.' : '.');
        return it;
    }

    /** Go to another commit; what was written here is gone, what .gitignore names stays. */
    async go(hash) {
        await this.inner.git(['reset', '-q', '--hard']);
        await this.inner.git(['clean', '-fdq']);
        await this.inner.git([...this.quiet, 'checkout', '-q', '--detach', '-f', hash]);
    }

    // Where a file of the user's folder, or of its repository, is here.
    here(file) { return this.repo && !isInside(this.app.root, file) ? path.join(this.inner.top, relative(this.repo.top, file)) : path.join(this.root, relative(this.app.root, file)); }

    /** Write a file of the folder here; null takes it away. */
    async write(file, text) {
        const to = this.here(path.resolve(this.app.root, file));
        if (text === null) { await remove(to).catch(() => {}); return; }
        await fs.mkdir(path.dirname(to), { recursive: true });
        await fs.writeFile(to, text);
    }

    /** Bring a file here as it is in the user's folder now. */
    async take(name) {
        const from = path.resolve(this.app.root, name), to = this.here(from), b = this.app.buffers.find(from);
        await fs.mkdir(path.dirname(to), { recursive: true });
        if (b && !b.gone) await fs.writeFile(to, b.doc.fileText()); else await fs.copyFile(from, to);
    }

    /** Run a command here. Paths of the user's folder in it are those of this one. */
    async run(t, options) {
        const c = commandOf(t), { root } = this.app, forms = [...new Set([path.resolve(root), slashes(path.resolve(root))])];
        const own = (s) => forms.reduce((x, f) => x.split(f).join(f.includes('\\') ? this.root : slashes(this.root)), String(s));
        return runFor({ ...c, command: c.shell ? own(c.command) : c.command, args: c.args.map(own), cwd: path.resolve(this.root, own(c.cwd || '.')) }, options);
    }

    /** Take it away. Answers what could not be, in words, or ''. */
    async end() {
        let why = '';
        if (this.repo && this.inner) {
            const drop = () => this.repo.git(['worktree', 'remove', '--force', this.inner.top]);
            await drop().catch(async () => { await remove(this.folder, { recursive: true }).catch(() => {}); await drop().catch((e) => { if (!/not a working tree/.test(e.message)) why = e.message; }); });
        }
        if (await fs.stat(this.folder).then(() => true, () => false)) await remove(this.folder, { recursive: true }).catch((e) => { why = `${this.folder} is left: ${e.message}`; });
        return why;
    }
}
