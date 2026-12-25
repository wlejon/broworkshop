// debug.js — running a program under a debugger: the breakpoints, which are kept over
// runs and go along with the text; what can be started; and the session itself, over
// the Debug Adapter Protocol or a bro app's DevTools. debugpanel.js shows it.
//
// What can be started is what .vscode/launch.json lists, and what the shown file
// offers. settings.json's "debuggers" adds or changes adapters by their type:
// { "debuggers": { "lldb": { "command": "C:/llvm/bin/lldb-dap.exe" }, "go": { "command": "dlv", "args": ["dap"], "listens": true } } }

import { DapSession, startServer } from '/lib/code/debug/dap.js';
import { DevToolsSession, launchApp, pageOf } from '/lib/code/debug/devtools.js';
import { spawnServer } from '/lib/code/lsp/client.js';
import { escape } from '/lib/code/popup.js';
import { lineStart } from '/lib/code/rope.js';
import { fs, isInside, keyOf, nameOf, path, relative, slashes } from './disk.js';
import { menu } from './palette.js';

const WINDOWS = require('os').platform() === 'win32';
const python = { command: WINDOWS ? 'python' : 'python3', args: ['-m', 'debugpy.adapter'] };
const lldb = { command: 'lldb-dap' };
const ADAPTERS = {
    python, debugpy: python, lldb, 'lldb-dap': lldb, gdb: { command: 'gdb', args: ['-q', '-i', 'dap'] },
    go: { command: 'dlv', args: ['dap', '--listen=127.0.0.1:0'], listens: true },
};

/** JSON as VS Code writes it: with comments, and commas after the last. */
export function parseJsonc(text) {
    const plain = text.replace(/^\ufeff/, '').replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (all, s) => s || '');
    return JSON.parse(plain.replace(/("(?:[^"\\]|\\.)*")|,(?=\s*[}\]])/g, (all, s) => s || ''));
}

export class Debug {
    constructor(app) {
        Object.assign(this, { app, session: null, frame: null, last: null, breaks: new Map(), at: null });
        // path as it was first written, by the key that is the same for all its spellings
        for (const [file, list] of Object.entries(app.prefs.data.breakpoints || {})) this.breaks.set(keyOf(file), { file, list });
        const { editor, buffers } = app;
        buffers.on('open', (b) => { b.offBreaks = b.doc.on('change', (e) => this.moved(b, e)); });
        buffers.on('close', (b) => { if (b.offBreaks) b.offBreaks(); });
        buffers.on('renamed', ({ buffer: b, from }) => { const had = from && this.breaks.get(keyOf(from)); if (had) { this.breaks.delete(keyOf(from)); this.breaks.set(b.key, { ...had, file: b.path }); this.changed(b.path); } });
        editor.addLineStyle((line) => this.style(line));
        editor.on('gutter', (e) => { if (e.x >= 0 && e.x < 20 && app.active && app.active.path) { e.handled = true; this.toggle(e.line + 1); } });
        editor.hover.sources.push((pos) => this.about(pos));
    }

    get live() { return !!this.session && this.session.state !== 'ended'; }

    // ── Breakpoints ─────────────────────────────────────────────────────────

    list(file) { const b = file && this.breaks.get(keyOf(file)); return b ? b.list : []; }

    /** Every breakpoint, as [{ file, b }]. */
    all() { return [...this.breaks.values()].flatMap(({ file, list }) => list.map((b) => ({ file, b }))); }

    /** Put one at a line (from 1) of the shown file, or take it away. */
    toggle(line = this.app.editor.doc.lineOf(this.app.editor.main.head) + 1) {
        const { active } = this.app;
        if (!active || !active.path) return;
        const there = this.list(active.path).find((b) => b.line === line);
        if (there) this.drop(active.path, there); else this.add(active.path, { line });
    }

    add(file, b) {
        const key = keyOf(file);
        if (!this.breaks.has(key)) this.breaks.set(key, { file: path.resolve(file), list: [] });
        const { list } = this.breaks.get(key);
        list.push(b);
        list.sort((x, y) => x.line - y.line);
        this.changed(file);
        return b;
    }

    drop(file, b) {
        const at = this.breaks.get(keyOf(file));
        if (!at) return;
        at.list = at.list.filter((x) => x !== b);
        this.changed(file);
        if (!at.list.length) this.breaks.delete(keyOf(file));
    }

    clear() { for (const { file, b } of this.all()) this.drop(file, b); }

    /** Turn one off, or on again. */
    flip(file, b) { b.off = !b.off; this.changed(file); }

    async change(file, b, name, hint) {
        const text = await this.app.palette.ask(hint, b[name] || '');
        if (text === null) return;
        b[name] = text;
        this.changed(file);
    }

    /** The menu of a line's breakpoint, or of one that could be there. */
    menu(x, y, file, line) {
        const b = this.list(file).find((k) => k.line === line), at = () => b || this.add(file, { line });
        menu(x, y, [
            b ? ['Take the breakpoint away', () => this.drop(file, b), 'F9'] : ['Stop here', () => this.add(file, { line }), 'F9'],
            ['Stop when', () => this.change(file, at(), 'condition', 'Stop only when this is true')], ['Print, and go on', () => this.change(file, at(), 'logMessage', 'What to print; {what is in braces} is evaluated')],
            ...(b ? [[b.off ? 'Turn on' : 'Turn off', () => this.flip(file, b)]] : []),
        ]);
    }

    changed(file) {
        this.keep();
        if (this.live) this.session.setBreakpoints(this.breaks.get(keyOf(file)).file, this.wanted(file));
        this.redraw();
    }

    // The same objects go to the session: it writes into them whether they are taken.
    wanted(file) { return this.list(file).filter((b) => !b.off); }

    keep() {
        const all = {};
        for (const { file, list } of this.breaks.values()) if (list.length) all[file] = list.map(({ line, condition, logMessage, off }) => ({ line, condition, logMessage, off }));
        this.app.prefs.set({ breakpoints: all });
    }

    redraw() { this.app.editor.view.invalidate(); this.app.emit('breakpoints'); }

    // A breakpoint stays with its line. The session is not told: what it runs is as it was.
    moved(b, { edits, lines, before }) {
        const list = this.list(b.path);
        if (!list.length) return;
        for (let i = edits.length - 1; i >= 0; i--) {
            const e = lines[i], under = edits[i].from === lineStart(before, e.line) && edits[i].text.endsWith('\n');
            if (e.removed === e.added) continue;
            for (const p of list) {
                const line = p.line - 1;
                if (line > e.line + e.removed || (line === e.line + e.removed && (under || e.removed))) p.line += e.added - e.removed;
                else if (line > e.line) p.line = Math.min(line, e.line + e.added) + 1;
            }
        }
        // Those whose lines are now one are one.
        const seen = new Set();
        this.breaks.get(b.key).list = list.filter((p) => !seen.has(p.line) && seen.add(p.line));
        clearTimeout(this.keeping);
        this.keeping = setTimeout(() => { this.keep(); this.app.emit('breakpoints'); }, 400);
    }

    style(line) {
        const { active } = this.app;
        if (!active || !active.path) return null;
        const there = this.breaks.get(active.key), b = there && there.list.find((p) => p.line === line + 1);
        const { at } = this, here = at && at.line === line + 1 && at.key === active.key;
        if (!b && !here) return null;
        const sign = !b ? {} : { sign: b.logMessage ? '◆' : b.off || (this.live && this.session.can.breakpoints && b.verified === false) ? '○' : '●', signColor: b.off ? 'gutter' : 'breakpoint' };
        return here ? { ...sign, fill: at.top ? 'stopped' : 'called' } : sign;
    }

    // ── What can be started ─────────────────────────────────────────────────

    /** What there is to choose from: [{ label, detail, config }]. */
    async choices() {
        const { app } = this, out = [], file = app.active && app.active.path;
        const launch = app.root ? path.join(app.root, '.vscode', 'launch.json') : '';
        const text = launch ? await fs.readFile(launch, 'utf8').catch(() => '') : '';
        if (text) try { for (const config of parseJsonc(text).configurations || []) out.push({ label: config.name || config.type, detail: `launch.json: ${config.type}`, config }); } catch (e) { app.note(`launch.json: ${e.message}`, 'error'); }
        const bro = await this.appOf(file);
        if (bro) out.push({ label: `The bro app ${nameOf(bro)}`, detail: 'its console and its scripts', config: { type: 'bro', request: 'launch', name: nameOf(bro), app: bro } });
        if (file && app.editor.language === 'python') out.push({ label: `Python: ${nameOf(file)}`, detail: 'debugpy', config: { type: 'debugpy', request: 'launch', name: nameOf(file), program: file, cwd: app.root || path.dirname(file), console: 'internalConsole' } });
        if (file && app.editor.language === 'go') out.push({ label: `Go: ${nameOf(path.dirname(file))}`, detail: 'dlv', config: { type: 'go', request: 'launch', mode: 'debug', name: nameOf(path.dirname(file)), program: path.dirname(file) } });
        out.push({ label: 'A program', detail: 'lldb-dap', config: { type: 'lldb', request: 'launch', name: 'Program', program: '${input:The program to run}', cwd: app.root || undefined } });
        out.push({ label: 'A bro app that runs already', detail: '--remote-debugging-port', config: { type: 'bro', request: 'attach', name: 'bro', port: '${input:The port it was started with}' } });
        return out;
    }

    // The bro app that a file is in, or that the folder is.
    async appOf(file) {
        const { root } = this.app;
        for (let dir = file ? path.dirname(file) : root; dir && (!root || isInside(root, dir) || dir === root); dir = path.dirname(dir)) {
            if (await fs.stat(path.join(dir, 'bro.json')).then(() => true, () => false)) return dir;
            if (path.dirname(dir) === dir) break;
        }
        return '';
    }

    /** Put what the ${names} in a configuration stand for in their places; null when one was asked for and not given. */
    async filled(config) {
        const { app } = this, file = app.active ? app.active.path : '', root = app.root || (file ? path.dirname(file) : ''), base = file ? nameOf(file) : '';
        const known = {
            workspaceFolder: root, workspaceRoot: root, workspaceFolderBasename: nameOf(root), cwd: root, file, fileDirname: file ? path.dirname(file) : '', fileBasename: base,
            fileBasenameNoExtension: base.replace(/\.[^.]*$/, ''), fileExtname: path.extname(base), relativeFile: file ? relative(root, file) : '', pathSeparator: WINDOWS ? '\\' : '/', userHome: require('os').homedir(),
        };
        const given = new Map();
        const text = async (s) => {
            let out = '', at = 0;
            for (const m of s.matchAll(/\$\{([^}]+)\}/g)) {
                const [all, name] = m;
                if (!(name in known) && !/^(?:env|input|command):/.test(name)) throw new Error(`${all} is not known`);
                let value = name in known ? known[name] : name.startsWith('env:') ? process.env[name.slice(4)] || '' : given.get(name);
                if (value === undefined) {
                    value = await app.palette.ask(name.replace(/^\w+:/, ''));
                    if (!value) return null;
                    given.set(name, value);
                }
                out += s.slice(at, m.index) + value;
                at = m.index + all.length;
            }
            return out + s.slice(at);
        };
        const walk = async (v) => {
            if (typeof v === 'string') return text(v);
            if (Array.isArray(v)) { const out = []; for (const x of v) { const y = await walk(x); if (y === null && x !== null) return null; out.push(y); } return out; }
            if (v && typeof v === 'object') { const out = {}; for (const [k, x] of Object.entries(v)) { const y = await walk(x); if (y === null && x !== null) return null; if (y !== undefined) out[k] = y; } return out; }
            return v;
        };
        return walk(config);
    }

    // ── Running ─────────────────────────────────────────────────────────────

    /** Choose what to run, and run it. */
    async choose() {
        const list = await this.choices();
        const chosen = await this.app.palette.pick('What to run', (text) => list.filter((c) => c.label.toLowerCase().includes(text.toLowerCase())));
        if (chosen) await this.start(chosen.config);
    }

    /** F5: go on when it is stopped, else run what was run last, or ask what. */
    async run() {
        if (this.live) return this.session.go('continue');
        return this.last ? this.start(this.last) : this.choose();
    }

    async start(wanted) {
        const { app } = this;
        await this.stop();
        const mine = this.starting = {};
        let session = null;
        try {
            const config = await this.filled(wanted);
            if (!config || mine !== this.starting) { if (mine === this.starting) this.starting = null; return null; }
            this.last = wanted;
            for (const b of app.buffers.list) if (b.path && app.buffers.dirty(b) && !b.gone && !await app.save(b)) throw new Error(`${b.name} is not saved`);
            app.showSide('debug');
            app.emit('debug', { starting: config.name || config.type });
            session = config.type === 'bro' ? await this.startBro(config) : await this.startAdapter(config);
        } catch (e) {
            if (mine === this.starting) { this.starting = null; app.note(`Not started: ${e.message}`, 'error'); app.emit('debug', { failed: e.message }); }
            return null;
        }
        // Something else was started, or this given up, while it was on its way.
        if (mine !== this.starting) { session.stop(); return null; }
        this.starting = null;
        this.watch(session);
        return session;
    }

    breakpointMap() { const map = new Map(); for (const { file } of this.breaks.values()) map.set(file, this.wanted(file)); return map; }

    async startAdapter(config) {
        const { app } = this, own = (app.settings.data.debuggers || {})[config.type], a = own || ADAPTERS[config.type];
        if (!a || !a.command) throw new Error(`no debugger is known for "${config.type}": settings.json's "debuggers" can name one`);
        const cwd = app.root || undefined, options = { cwd, shell: !!a.shell };
        const transport = a.listens ? await startServer(a.command, a.args || [], options) : spawnServer(a.command, a.args || [], options);
        return new DapSession(transport, config, {
            breakpoints: this.breakpointMap(), stopOnThrow: Array.isArray(app.settings.data.stopOnThrow) ? app.settings.data.stopOnThrow : null,
            runInTerminal: ({ title, cwd: dir, args = [], env }) => {
                const term = app.terminals.open(dir || cwd, { name: title || config.name || 'Program', command: args[0], args: args.slice(1), env: Object.fromEntries(Object.entries(env || {}).filter(([, v]) => v !== null)) }, { keep: true });
                if (!term) throw new Error('No terminal could be opened');
                return term.pid;
            },
        });
    }

    async startBro(config) {
        const shared = { name: config.name || 'bro', breakpoints: this.breakpointMap(), stopOnThrow: config.stopOnThrow || 'uncaught' };
        if (config.request === 'attach') return new DevToolsSession(await pageOf(Number(config.port)), shared);
        const beside = path.join(path.dirname(process.execPath), WINDOWS ? 'bro.exe' : 'bro');
        const program = config.program || this.app.settings.data.bro || (await fs.stat(beside).then(() => true, () => false) ? beside : 'bro');
        const { child, port } = await launchApp(program, [...(config.broArgs || []), config.app, ...(config.args || [])], { cwd: config.cwd || this.app.root || undefined });
        const end = () => child.kill();
        try { return new DevToolsSession(await pageOf(port), { ...shared, fresh: true, end }); } catch (e) { end(); throw e; }
    }

    watch(session) {
        const { app } = this;
        this.session = session;
        this.frame = null;
        const ours = (fn) => (e) => { if (this.session === session) fn(e); };
        const tell = ({ state }) => {
            if (state !== 'stopped') { this.frame = this.at = null; app.editor.view.invalidate(); }
            if (state === 'ended') { for (const { b } of this.all()) b.verified = b.id = b.message = undefined; if (session.why) app.note(session.why, 'warning'); }
            app.emit('debug', { state });
        };
        session.on('state', ours(tell));
        session.on('frames', ours(() => this.look(session.frames.find((f) => f.path && !f.dim) || session.frames[0] || null)));
        session.on('output', ours((e) => app.emit('output', e)));
        session.on('breakpoints', ours(() => this.redraw()));
        // It may have ended already: a debugger that is not installed does so at once.
        tell(session);
    }

    /** Look at a frame of the stack: its line, and what is in it. */
    async look(frame) {
        const { app, session } = this;
        this.frame = frame;
        this.at = frame && frame.path ? { key: keyOf(frame.path), line: frame.line, top: frame === session.frames[0] } : null;
        app.emit('debug', { frame });
        app.editor.view.invalidate();
        if (frame && frame.path) await app.openFile(frame.path, { line: frame.line, col: frame.column, focus: false });
    }

    step(verb) { if (this.live) this.session.go(verb); }
    pause() { if (this.live) this.session.pause(); }

    /** End what runs, or give up what is being started. */
    async stop() {
        if (this.starting) { this.starting = null; this.app.emit('debug', {}); }
        if (this.live) await this.session.stop();
    }

    /** End it and start it again; a bro app is loaded again in its place. */
    async restart() {
        if (this.live && this.session.can.reload) { await this.session.reload(); return; }
        if (this.last) await this.start(this.last);
    }

    // The card over a name while the program is stopped: what it is.
    async about(pos) {
        const { editor } = this.app, { session, frame } = this;
        if (!this.live || session.state !== 'stopped' || editor.quiet(pos)) return '';
        const { line, col } = editor.doc.at(pos), text = editor.doc.line(line), end = col + /^[\w$]*/.exec(text.slice(col))[0].length;
        const m = /[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.exec(text.slice(0, end));
        if (!m || end < col || m.index + m[0].length < col) return '';
        const v = await session.evaluate(m[0], frame, { quiet: true }).catch(() => null);
        return v ? `<pre>${escape(`${m[0]} = ${v.value}`.slice(0, 2000))}</pre>` : '';
    }

    /** Where a frame is, in few words. */
    where(f) { return f.path ? `${nameOf(slashes(f.path))}:${f.line}` : ''; }
}
