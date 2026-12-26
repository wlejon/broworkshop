// terminals.js — the shells under the editor, one shown at a time: what can be
// started in them, finding in what they printed, and keeping them over a reload.
//
//   "terminals": [{ "name": "Build", "command": "make", "args": ["watch"] }]
//
// in settings.json adds to what the + button offers; the first with "first": true is
// the one that a new terminal is.

import { clear, h, trackDrag } from '/lib/kit/dom.js';
import { fs, path } from './disk.js';
import { menu } from './palette.js';

const WINDOWS = require('os').platform() === 'win32';
const PARKED = 'code.terminals';

// Shells that may be here, besides the system's own.
const SHELLS = WINDOWS ? [
    { name: 'PowerShell', command: 'C:\\Program Files\\PowerShell\\7\\pwsh.exe' },
    { name: 'Windows PowerShell', command: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe' },
    { name: 'Git Bash', command: 'C:\\Program Files\\Git\\bin\\bash.exe', args: ['--login', '-i'] },
] : ['/bin/bash', '/bin/zsh', '/usr/bin/fish'].map((command) => ({ name: path.basename(command), command }));

const plainName = (p) => path.basename(p || 'shell').replace(/\.exe$/i, '');

export class Terminals {
    constructor(el, grip, app) {
        Object.assign(this, { el, grip, app, list: [], at: -1 });
        this.available = !!(bro.terminal && bro.terminal.available);
        this.bar = h('div.bar', { role: 'tablist' });
        this.query = h('input#term-query', { placeholder: 'Find in this terminal', 'aria-label': 'Find in this terminal' });
        this.count = h('span.count', { 'aria-live': 'polite' });
        this.finder = h('div.find', { hidden: true }, this.query, this.count, h('button', { title: 'Previous (Shift+Enter)', onclick: () => this.next(-1) }, '↑'), h('button', { title: 'Next (Enter)', onclick: () => this.next(1) }, '↓'), h('button', { title: 'Close (Escape)', onclick: () => this.find(false) }, '×'));
        el.append(this.bar, this.finder);
        this.query.addEventListener('input', () => this.search());
        this.query.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') this.next(e.shiftKey ? -1 : 1); else if (e.key === 'Escape') this.find(false); else return;
            e.preventDefault();
            e.stopPropagation();
        });
        grip.addEventListener('mousedown', (e) => {
            e.preventDefault();
            const y = e.clientY, tall = el.offsetHeight;
            trackDrag((m) => { el.style.height = Math.max(80, Math.min(innerHeight - 160, tall + y - m.clientY)) + 'px'; }, () => app.prefs.set({ termHeight: el.offsetHeight }));
        });
        if (app.prefs.data.termHeight) el.style.height = app.prefs.data.termHeight + 'px';
        window.addEventListener('pagehide', () => this.park());
    }

    get shown() { return !this.el.hidden; }
    get current() { return this.list[this.at] || null; }

    show(on) {
        this.el.hidden = this.grip.hidden = !on;
        if (on) { if (!this.list.length) this.open(); else this.select(this.at); } else this.app.editor.focus();
    }

    toggle() { this.show(!this.shown); }

    // ── Starting ────────────────────────────────────────────────────────────

    /** What a terminal can be: the settings' own, the system's shell, and others that are found. */
    async profiles() {
        const own = (this.app.settings.data.terminals || []).filter((p) => p && p.name);
        const list = [...own, { name: plainName(bro.terminal.defaultShell), command: bro.terminal.defaultShell }];
        for (const s of SHELLS) if (!list.some((p) => p.command === s.command) && await fs.stat(s.command).then(() => true, () => false)) list.push(s);
        for (const d of WINDOWS ? bro.terminal.wslDistributions() : []) list.push({ name: `${d.name} (WSL)`, command: 'wsl.exe', args: ['-d', d.name] });
        return list;
    }

    /**
     * Start a shell, or what `profile` says ({ name, command, args, env }), in a folder.
     * With `keep` its tab stays when it has ended, for what it printed. Answers the element.
     */
    open(cwd = this.app.root || bro.app.cwd, profile = (this.app.settings.data.terminals || []).find((p) => p && p.first) || {}, { keep = false } = {}) {
        const refused = () => { const why = this.app.noPrograms; if (why) this.app.note(`A terminal needs ${why}`, 'error', ['Allow…', async () => { if (await this.app.allowPrograms()) this.open(cwd, profile, { keep }); }]); return !!why; };
        if (!this.available) { this.app.note('This build of bro has no terminal', 'warning'); return null; }
        const t = this.add({ name: profile.name || plainName(profile.command || bro.terminal.defaultShell), cwd: profile.cwd || cwd, keep });
        const { command, args, env } = profile;
        try { t.term.spawn({ cwd: t.cwd, ...(command ? { command } : {}), ...(args ? { args } : {}), ...(env ? { env } : {}) }); } catch (e) { if (!refused()) this.app.note(e.message, 'error'); this.close(t); return null; }
        this.select(this.list.length - 1);
        return t.term;
    }

    // An element and its tab, with nothing running in it yet.
    add({ name, cwd, keep = false, given = '' }) {
        const term = document.createElement('terminal'), t = { term, name, cwd, keep, given, title: '', ended: false, busy: false };
        this.el.hidden = this.grip.hidden = false;
        this.el.append(term);
        this.colour(term);
        const on = (type, fn) => term.addEventListener(type, fn);
        on('titlechange', () => { t.title = term.title; this.draw(); });
        // A command that has ended may have been git.
        on('foregroundchange', () => { this.draw(); this.app.git.refreshSoon(); });
        on('activity', () => { if (!t.busy && this.current !== t) { t.busy = true; this.draw(); } });
        on('exit', (e) => {
            t.ended = true;
            t.code = e.detail.exitCode;
            // One that failed stays, so that what it said can be read.
            if (!t.keep && !t.code) this.close(t); else this.draw();
        });
        on('searchchange', () => { if (this.current === t) this.counted(); });
        on('contextmenu', (e) => { e.preventDefault(); this.menu(t, e.clientX, e.clientY); });
        on('keydown', (e) => {
            if (t.ended && e.key === 'Enter') { e.preventDefault(); this.close(t); }
            else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') { e.preventDefault(); this.find(true); }
        });
        on('linkactivate', (e) => {
            if (e.detail.kind !== 'path') return;
            e.preventDefault();
            const m = /^(.*?)(?::(\d+))?(?::(\d+))?$/.exec(e.detail.uri.replace(/^file:\/\/\/?(?=[A-Za-z]:)|^file:\/\//, ''));
            this.app.openFile(path.resolve(term.cwd || t.cwd, m[1]), { line: Number(m[2]) || 0, col: Number(m[3]) || 1, keep: true });
        });
        this.list.push(t);
        return t;
    }

    select(i, focus = true) {
        this.at = i;
        this.list.forEach((t, k) => { t.term.style.display = k === i ? '' : 'none'; });
        const t = this.current;
        if (t) t.busy = false;
        this.draw();
        if (!this.finder.hidden) this.search();
        if (t && focus) t.term.focus();
    }

    close(t) {
        const i = this.list.indexOf(t);
        if (i < 0) return;
        // One that ends by itself does not take the focus from the text.
        const here = this.el.contains(document.activeElement);
        this.list.splice(i, 1);
        if (t.term.running) t.term.kill();
        t.term.remove();
        if (this.list.length) { this.select(Math.min(this.at > i ? this.at - 1 : this.at, this.list.length - 1), here); return; }
        this.at = -1;
        this.el.hidden = this.grip.hidden = true;
        if (here) this.app.editor.focus();
    }

    // ── Working with one ────────────────────────────────────────────────────

    /** Give text to the shown terminal as if it was typed, and Enter after it. */
    send(text) {
        if (!this.current || this.current.ended) this.open(); else if (!this.shown) this.show(true);
        const t = this.current;
        if (!t || !text.trim()) return false;
        t.term.paste(text.replace(/\n+$/, ''));
        return t.term.write('\r');
    }

    async rename(t) {
        const name = await this.app.palette.ask('Name of this terminal', this.label(t));
        if (name !== null) { t.given = name; this.draw(); }
    }

    menu(t, x, y) {
        const { term } = t, chosen = term.selectionText();
        const step = (by) => { if (!term.scrollToPrompt(by)) this.app.note('This shell does not mark its commands', 'warning'); };
        menu(x, y, [
            ...(chosen ? [['Copy', () => navigator.clipboard.writeText(chosen), 'Ctrl+Shift+C']] : []),
            ['Paste', async () => { term.paste(await navigator.clipboard.readText()); term.focus(); }, 'Ctrl+Shift+V'], ['Select all', () => term.selectAll()], ['Find', () => this.find(true), 'Ctrl+F'], null,
            ['Command before', () => step(-1)], ['Command after', () => step(1)], ['Select the last output', () => { if (!term.selectOutput()) this.app.note('This shell does not mark its commands', 'warning'); }], null,
            ['Rename', () => this.rename(t)], [t.ended ? 'Close' : 'End', () => this.close(t)],
        ]);
    }

    async offer(x, y) { menu(x, y, (await this.profiles()).map((p) => [p.name, () => this.open(undefined, p)])); }

    // ── Finding ─────────────────────────────────────────────────────────────

    find(on = true) {
        this.finder.hidden = !on;
        if (on) { const text = this.current ? this.current.term.selectionText() : ''; if (text && !text.includes('\n')) this.query.value = text; this.query.focus(); this.query.select(); this.search(); return; }
        for (const t of this.list) t.term.clearSearch();
        if (this.current) this.current.term.focus();
    }

    search() {
        if (!this.current) return;
        this.current.term.search(this.query.value);
        this.counted();
    }

    next(dir) {
        if (!this.current) return;
        // The first time: the newest, which is what one looks for in a terminal.
        if (dir > 0) this.current.term.searchNext(); else this.current.term.searchPrevious();
        this.counted();
    }

    counted() {
        const s = this.current ? this.current.term.searchStatus : null;
        this.count.textContent = !s || !this.query.value ? '' : s.count ? `${s.current === null ? '' : `${s.current + 1} of `}${s.count}` : s.complete ? 'Not found' : 'Searching';
    }

    // ── Over a reload ───────────────────────────────────────────────────────

    // The shells live on in the engine while the page is loaded again.
    park() {
        const kept = [];
        this.list.forEach((t, i) => {
            if (!t.term.running) return;
            const key = `code-${Date.now()}-${i}`;
            try { t.term.park(key); } catch { return; }
            kept.push({ key, name: t.name, given: t.given, cwd: t.cwd, keep: t.keep });
        });
        sessionStorage.setItem(PARKED, JSON.stringify({ kept, shown: this.shown }));
    }

    /** Take back what park() kept. */
    restore() {
        let was = null;
        try { was = JSON.parse(sessionStorage.getItem(PARKED) || 'null'); } catch { /* not ours */ }
        sessionStorage.removeItem(PARKED);
        if (!was || !this.available) return;
        for (const k of was.kept) {
            const t = this.add(k);
            let ok = false;
            try { ok = t.term.adopt(k.key); } catch { /* it has ended */ }
            if (!ok) { this.list.pop(); t.term.remove(); }
        }
        if (this.list.length) this.select(this.list.length - 1, false);
        this.el.hidden = this.grip.hidden = !(was.shown && this.list.length);
    }

    // ── What is seen ────────────────────────────────────────────────────────

    // What runs in it now; the profile's name while that is the shell itself.
    label(t) {
        if (t.given) return t.given;
        const p = t.ended ? null : t.term.foregroundProcess;
        return p && p.pid !== t.term.pid && p.name ? plainName(p.name) : t.name;
    }

    draw() {
        clear(this.bar);
        this.list.forEach((t, i) => this.bar.append(h('button' + (i === this.at ? '.on' : '') + (t.busy ? '.busy' : ''), {
            role: 'tab', title: [t.title || t.name, t.term.cwd || t.cwd, t.ended ? `Ended with ${t.code}. Enter closes it.` : ''].filter(Boolean).join('\n'),
            onclick: () => this.select(i), oncontextmenu: (e) => { e.preventDefault(); this.menu(t, e.clientX, e.clientY); }, onmousedown: (e) => { if (e.button === 1) { e.preventDefault(); this.close(t); } },
        }, this.label(t) + (t.ended ? ` (${t.code ?? 'ended'})` : ''))));
        this.bar.append(h('button', { title: 'New terminal (Ctrl+Shift+`)', onclick: () => this.open() }, '+'), h('button', { title: 'Another shell', 'aria-label': 'Another shell', onclick: (e) => this.offer(e.clientX, e.clientY) }, '▾'), h('span', { style: 'flex:1' }),
            h('button', { title: 'Find (Ctrl+F)', onclick: () => this.find(this.finder.hidden) }, 'Find'),
            h('button', { title: 'End this terminal', onclick: () => this.current && this.close(this.current) }, 'End'), h('button', { title: 'Hide the terminals', onclick: () => this.show(false) }, 'Hide'));
    }

    colour(term) {
        const { theme } = this.app.editor;
        term.theme = { background: theme.background, foreground: theme.text, cursor: theme.caret };
        term.options = { minimumContrast: 3 };
    }

    themed() { for (const t of this.list) this.colour(t.term); }
}
