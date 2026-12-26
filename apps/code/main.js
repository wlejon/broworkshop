// main.js — the app: one editor, the files open in it as tabs, and what is around
// it. What a key, the palette or a menu does is in actions.js.

import { $, clear, h, rowKeys, trackDrag } from '/lib/kit/dom.js';
import { keyText } from '/lib/kit/keys.js';
import { prefStore } from '/lib/kit/prefs.js';
import { Doc, Emitter } from '/lib/code/document.js';
import { codeEditor } from '/lib/code/editor.js';
import { diffView, findConflicts, mergeView, showConflicts } from '/lib/code/diffview.js';
import { actions, keys } from './actions.js';
import { agentOf } from './agent.js';
import { Asks } from './asks.js';
import { Buffers, isInside, keyOf, nameOf, path, relative, slashes, watchFolder } from './disk.js';
import { Debug } from './debug.js';
import { DebugPanel } from './debugpanel.js';
import { Formatter } from './format.js';
import { Git } from './gitlines.js';
import { GitPanel } from './gitpanel.js';
import { menu, Palette } from './palette.js';
import { OutlinePanel, ProblemsPanel, ReferencesPanel, SearchPanel } from './panels.js';
import { Project } from './project.js';
import { Reach } from './reach.js';
import { Refactorings } from './refactor.js';
import { Reviewing } from './review.js';
import { Scratch } from './scratch.js';
import { Servers } from './servers.js';
import { Settings } from './settings.js';
import { Terminals } from './terminals.js';
import { Tree } from './tree.js';

const SIDES = ['files', 'search', 'git', 'debug', 'references', 'refactor', 'scratch','outline', 'problems'];
const el = Object.fromEntries(['side', 'sides', 'side-grip', ...SIDES, 'tabs', 'asks', 'notice', 'stage', 'editor', 'compare', 'review', 'welcome', 'recent', 'welcome-title', 'open-folder', 'open-file', 'new-file', 'top', 'menu-button', 'folder-name', 'go-to', 'run', 'show-terminal',
    'term-grip', 'terminals', 'st-branch', 'st-problems', 'st-note', 'st-server', 'st-pos', 'st-indent', 'st-eol', 'st-lang'].map((id) => [id, $('#' + id)]));

class App extends Emitter {
    constructor() {
        super();
        this.root = '';
        this.active = null;
        this.preview = null;           // the tab that the next file looked at takes
        this.comparing = null;
        this.prefs = prefStore('code.v1', { root: '', recent: [], open: [], active: '', side: 'files', sideOpen: true, sideWidth: 260 });
        this.settings = new Settings();
        this.buffers = new Buffers();
        this.editor = codeEditor(el.editor, { commands: this.commands(), keys, readOnly: true });
        this.palette = new Palette(el.stage);
        this.servers = new Servers(this);
        this.terminals = new Terminals(el.terminals, el['term-grip'], this);
        this.tree = new Tree(el.files, { app: this, open: (file, keep) => this.openFile(file, { keep, focus: !!keep }) });
        this.searchPanel = new SearchPanel(el.search, this);
        this.referencesPanel = new ReferencesPanel(el.references, this);
        this.outlinePanel = new OutlinePanel(el.outline, this);
        this.problemsPanel = new ProblemsPanel(el.problems, this);
        this.formatter = new Formatter(this);
        this.git = new Git(this);
        this.gitPanel = new GitPanel(el.git, this);
        this.debug = new Debug(this);
        this.debugPanel = new DebugPanel(el.debug, this);
        this.project = new Project(this);
        this.reach = new Reach(this);
        this.refactorings = new Refactorings(el.refactor, this);
        this.scratch = new Scratch(el.scratch, this);
        this.reviewing = new Reviewing(el.review, this);
        this.asks = new Asks(el.asks);
        this.drafts = new Map();       // file → a merge that was begun and put away
        showConflicts(this.editor);
        this.wire();
    }

    // The app's own commands, for the editor's keymap to find beside its own.
    commands() { return { ...Object.fromEntries(actions.map((a) => [a.id, () => a.run(this)])), undo: () => { if (!this.undoWide()) this.editor.undo(); } }; }

    async start() {
        try { await this.settings.load(); } catch (e) { this.note(`Settings: ${e.message}`, 'error'); }
        this.applySettings();
        const { data } = this.prefs;
        el.side.style.width = data.sideWidth + 'px';
        el.side.classList.toggle('closed', !data.sideOpen);
        this.showSide(data.side, false);
        const given = this.given(bro.app.argv, bro.app.cwd);
        if (given.length) await this.openGiven(given);
        else if (data.root) {
            await this.openRoot(data.root, true);
            for (const file of data.open) await this.openFile(file, { keep: true, quiet: true, focus: false });
            const last = data.active && this.buffers.find(data.active);
            if (last) this.show(last);
        }
        this.terminals.restore();
        this.drawTabs();
        this.drawRecent();
        this.ready = true;
        this.emit('ready');
    }

    // The files and folders on a command line.
    given(argv, cwd) { return (argv || []).filter((a) => a && !a.startsWith('-')).map((a) => path.resolve(cwd || '.', a)); }

    async openGiven(list) {
        for (const p of list) {
            const stat = await require('fs').promises.stat(p).catch(() => null);
            if (stat && stat.isDirectory()) await this.openRoot(p);
            else if (stat) await this.openFile(p, { keep: true });
        }
    }

    wire() {
        const { editor, buffers } = this;
        // The tree has keys of its own.
        for (const side of SIDES) if (side !== 'files') rowKeys(el[side], '.row, .value');
        rowKeys(el.review, '.row, .risk, .fn > div:first-child');
        rowKeys(el.recent, '#recent > div');
        rowKeys(el.tabs, '.tab', { role: 'tab', across: true });
        // The one that is shown already puts the side away.
        for (const b of el.sides.children) b.addEventListener('click', () => (b.classList.contains('on') && !el.side.classList.contains('closed') ? this.toggleSide() : this.showSide(b.dataset.side)));
        el['menu-button'].addEventListener('click', () => this.fileMenu());
        const kbd = $('#go-to kbd'); kbd.textContent = keyText(kbd.textContent);
        for (const [button, command] of [['go-to', 'quickOpen'], ['run', 'runScratch'], ['show-terminal', 'toggleTerminal'], ['new-file', 'newFile']]) el[button].addEventListener('click', () => this.run(command));
        el['side-grip'].addEventListener('mousedown', (e) => {
            e.preventDefault();
            const x = e.clientX, wide = el.side.offsetWidth;
            trackDrag((m) => { el.side.style.width = Math.max(140, Math.min(innerWidth - 300, wide + m.clientX - x)) + 'px'; }, () => this.prefs.set({ sideWidth: el.side.offsetWidth }));
        });
        el['open-folder'].addEventListener('click', () => this.run('openFolder'));
        el['open-file'].addEventListener('click', () => this.run('openFile'));
        el['st-pos'].addEventListener('click', () => editor.run('gotoLine'));
        el['st-lang'].addEventListener('click', () => this.run('changeLanguage'));
        el['st-problems'].addEventListener('click', () => this.showSide('problems'));
        el['st-server'].addEventListener('click', () => this.run('restartServers'));
        el['st-branch'].addEventListener('click', () => this.showSide('git'));
        el['st-eol'].addEventListener('click', () => { if (this.active) { const { doc } = this.active; doc.eol = doc.eol === '\n' ? '\r\n' : '\n'; this.active.unsaved = true; this.status(); this.drawTabs(); } });
        el['st-indent'].addEventListener('click', (e) => menu(e.clientX, e.clientY - 150, [2, 4, 8].map((n) => [`${n} spaces`, () => this.indent({ tabs: false, size: n })]).concat([null], [2, 4, 8].map((n) => [`Tabs, ${n} wide`, () => this.indent({ tabs: true, size: n })]))));
        editor.on('select', () => this.status());
        editor.on('language', () => this.status());
        editor.on('error', (e) => this.note(e.message || String(e), 'error'));
        editor.on('refused', () => { if (this.active) this.note('This text cannot be changed', 'warning'); });
        editor.on('contextmenu', (e) => {
            e.preventDefault();
            const at = editor.view.at(e.clientX, e.clientY);
            if ((at.zone === 'gutter' || at.zone === 'fold') && this.active && this.active.path) { this.debug.menu(e.clientX, e.clientY, this.active.path, at.line + 1); return; }
            const item = (name, command) => [name, () => { editor.focus(); editor.run(command); }, editor.keymap.keyOf(command)];
            const server = this.servers.current && this.servers.current.state === 'ready', chosen = editor.selections.some((s) => s.anchor !== s.head);
            menu(e.clientX, e.clientY, [...(server || this.project.on ? [item('Go to definition', 'goToDefinition'), item('Where it is used', 'goToReferences')] : []), ...(server ? [item('Rename', 'rename'), item('Actions', 'codeAction'), item('Format', 'format')] : []), ...(/^(?:java|type)script$/.test(editor.language) ? [item('Refactor', 'refactor'), item(chosen ? 'Run this and show its values' : 'Run the file and show its values', 'runScratch')] : []), ...(server || this.project.on ? [null] : []),
                item('Cut', 'cut'), item('Copy', 'copy'), item('Paste', 'paste'), null,
                ...(this.git.repo ? [item('Stage these lines', 'stageLines'), item('Take these lines back', 'revertLines'), item('Compare with last commit', 'compareHead'), item('Who wrote it', 'toggleBlame'), item('Its commits', 'showFileLog'), null] : []),
                ...(chosen ? [item('Run in the terminal', 'runSelection'), item('Watch', 'watchSelection')] : []), item('Breakpoint', 'toggleBreakpoint')]);
        });
        buffers.on('state', (b) => { this.keep(b); this.drawTabs(); });
        buffers.on('close', (b) => this.servers.forget(b));
        buffers.on('renamed', ({ buffer: b, from }) => { if (b === this.active) this.servers.leave(); if (from) this.servers.forget(b, from); if (b === this.active) this.show(b, true); this.drawTabs(); });
        buffers.on('saved', (b) => { this.servers.saved(b); if (b === this.active) { this.git.show(b); this.notice(); } this.git.refreshSoon(); if (b.path && keyOf(b.path) === keyOf(this.settings.file)) this.reloadSettings(); this.drawTabs(); });
        buffers.on('conflict', (b) => { if (b === this.active) this.notice(); });
        buffers.on('reloaded', (b) => { if (b === this.active) this.notice(); });
        this.on('server', () => this.status());
        this.on('counted', () => this.status());
        this.on('git', () => {
            const { state } = this.git;
            el['st-branch'].textContent = !state ? '' : `${state.branch}${state.files.length ? '*' : ''}${state.ahead ? ` ↑${state.ahead}` : ''}${state.behind ? ` ↓${state.behind}` : ''}`;
        });
        // What git was told elsewhere, in a terminal say, is not seen by the watcher.
        window.addEventListener('focus', () => { buffers.checkAll(); this.git.refreshSoon(); });
        window.addEventListener('beforeunload', (e) => {
            this.remember();
            const lost = buffers.list.filter((b) => buffers.dirty(b));
            if (lost.length && !confirm(`Leave without saving ${lost.map((b) => b.name).slice(0, 5).join(', ')}?`)) { e.preventDefault(); return; }
            this.servers.stop();
            this.debug.stop();
            this.scratch.stop();
        });
        // Keys where the editor has not the focus: the same table.
        window.addEventListener('keydown', (e) => {
            if (e.defaultPrevented) return;
            const inTerminal = e.target && e.target.closest && e.target.closest('terminal');
            if (inTerminal && !(e.ctrlKey && (e.shiftKey || e.key === '`' || e.key === 'Tab'))) return;
            if (this.appKeys.press({ run: (id) => { const a = actions.find((x) => x.id === id); return !!a && a.run(this) !== false; }, options: {} }, e)) e.preventDefault();
        });
        el.stage.addEventListener('dragover', (e) => { if ([...((e.dataTransfer && e.dataTransfer.types) || [])].includes('Files')) e.preventDefault(); });
        el.stage.addEventListener('drop', (e) => {
            const files = e.dataTransfer ? [...e.dataTransfer.files].map((f) => f.path).filter(Boolean) : [];
            if (files.length) { e.preventDefault(); this.openGiven(files); }
        });
        if (bro.app.addEventListener) bro.app.addEventListener('instance', (e) => this.openGiven(this.given(e.argv, e.cwd)));
    }

    fileMenu() {
        const item = (name, id) => { const a = actions.find((x) => x.id === id); return [name, () => a.run(this), this.editor.keymap.keyOf(id)]; }, { left, bottom } = el['menu-button'].getBoundingClientRect(), { active } = this;
        menu(left, bottom + 2, [item('New file', 'newFile'), item('Open a file…', 'openFile'), item('Open a folder…', 'openFolder'), null,
            ...(active ? [item('Save', 'save'), item('Save as…', 'saveAs'), item('Save all', 'saveAll'), null] : []),
            item('Search in files', 'showSearch'), item('Replace in files', 'replaceInFiles'), item('All commands', 'showCommands'), item('Settings', 'openSettings'), item('What this app may do', 'openPrivacy'),
            ...(this.prefs.data.recent.some((r) => r !== this.root) ? [null, ...this.prefs.data.recent.filter((r) => r !== this.root).slice(0, 5).map((r) => [nameOf(r), () => this.openRoot(r)])] : [])]);
    }

    run(id) { const a = actions.find((x) => x.id === id); return a ? a.run(this) : this.editor.run(id); }

    // ── The folder ──────────────────────────────────────────────────────────

    /**
     * A change was made in several files, some in `tabs` and others on the disk: while a tab is as it was left, undo there
     * takes back all of it, as half of a rename is worse than none.
     */
    changedWide(files, tabs, back) { this.wide = files > 1 ? { back, versions: new Map(tabs.map((b) => [b, b.doc.version])) } : null; }
    undoWide() {
        const { wide, active } = this;
        if (!wide || !active || wide.versions.get(active) !== active.doc.version) return false;
        this.wide = null;
        wide.back();
        return true;
    }

    async openRoot(root, quiet = false) {
        root = path.resolve(root);
        const there = await require('fs').promises.stat(root).catch(() => null);
        if (!there || !there.isDirectory()) { if (!quiet) this.note(`${root} is not a folder`, 'error'); return; }
        if (this.unwatch) this.unwatch();
        const was = this.root;
        this.root = this.editor.options.folder = root;
        this.files = null;
        this.unwatch = watchFolder(root, (paths) => this.changedOnDisk(paths), (e) => this.note(`Not watching the folder: ${e.message}`, 'warning'));
        await this.tree.setRoot(root);
        // The tabs of the folder before go with it, but for what is not saved.
        if (was) for (const b of this.buffers.list.slice()) if (b.path && isInside(was, b.path) && !isInside(root, b.path) && !this.buffers.dirty(b)) this.closeTab(b);
        const recent = [root, ...this.prefs.data.recent.filter((r) => keyOf(r) !== keyOf(root))].slice(0, 8);
        this.prefs.set({ root, recent });
        document.title = `${nameOf(root)} - Code`;
        this.git.found = this.git.setRoot(root);
        this.project.setRoot();
        if (this.active) this.servers.show(this.active);
        this.servers.folder();
        this.welcome();
        if (!quiet) this.showSide('files');
    }

    changedOnDisk(paths) {
        this.files = null;
        this.tree.refresh(paths);
        this.git.refreshSoon();
        this.project.disk(paths);
        const keys = new Set([...paths].map(keyOf));
        for (const b of this.buffers.list) if (keys.has(b.key)) this.buffers.check(b);
    }

    /** Every file of the folder that its .gitignore lets through, as paths from the root. */
    async allFiles() {
        for (;;) {
            const { root } = this;
            if (!root) return [];
            // `files` is the promise of a list, dropped when something changes: one that was begun before that is of what was.
            const own = this.files ||= bro.search.files(root, { ignore: true, requireGit: false, maxResults: 200000 })
                .then((list) => list.map((f) => relative(root, path.isAbsolute(f) ? f : path.join(root, f))));
            let list = null;
            try { list = await own; } catch (e) { if (this.files !== own) continue; this.files = null; throw e; }
            if (this.files === own) return list;
        }
    }

    // ── Tabs ────────────────────────────────────────────────────────────────

    /** Show a file, at a place in it. Without `keep` its tab gives way to the next one looked at. */
    async openFile(file, { line = 0, col = 1, length = 0, keep = false, focus = true, quiet = false } = {}) {
        let b;
        const had = !!this.buffers.find(file);
        try { b = await this.buffers.open(file); } catch (e) { if (!quiet) this.note(e.message, 'error'); return null; }
        if (!had && !keep) {
            const old = this.preview;
            this.preview = b;
            if (old && old !== b && !this.buffers.dirty(old)) this.buffers.close(old);
        } else if (keep && this.preview === b) this.preview = null;
        this.show(b);
        if (line) {
            const { doc } = this.editor, at = doc.pos(line - 1, col - 1);
            this.editor.select({ anchor: at, head: Math.min(doc.length, at + length) }, { center: true });
        }
        if (focus) this.editor.focus();
        return b;
    }

    keep(b) { if (this.preview === b && b.doc.dirty) this.preview = null; }

    /** Put a buffer in the editor. */
    show(b, again = false) {
        if (this.comparing) this.endCompare();
        if (b === this.active && !again) { this.drawTabs(); return; }
        this.leave();
        this.active = b;
        this.editor.options.readOnly = !b;
        if (b) {
            this.editor.setDoc(b.doc, { path: b.path || b.name, language: b.language || '', state: b.state });
            this.servers.show(b);
            if (b.path) this.tree.reveal(b.path);
        }
        this.git.show(b);
        this.scratch.show(b);
        this.notice();
        this.drawTabs();
        this.welcome();
        this.outlinePanel.later(0);
        this.status();
        if (this.ready) this.remember();
    }

    leave() {
        if (this.active) this.active.state = this.editor.getState();
        this.servers.leave();
    }

    /** Close a tab, asking about what is not saved. False when the user would rather not. */
    closeTab(b = this.active) {
        if (!b) return false;
        if (this.buffers.dirty(b) && !confirm(`Close ${b.name} without saving it?`)) return false;
        const { list } = this.buffers, i = list.indexOf(b);
        if (this.preview === b) this.preview = null;
        if (b === this.active) {
            const next = list[i + 1] || list[i - 1] || null;
            if (next) this.show(next);
            else { this.leave(); this.active = null; this.editor.setDoc(new Doc('')); this.editor.options.readOnly = true; this.git.show(null); }
        }
        this.buffers.close(b);
        this.drawTabs();
        this.welcome();
        this.status();
        this.notice();
        this.remember();
        return true;
    }

    async save(b = this.active, as = false) {
        if (!b) return false;
        let file = b.path;
        if (!file || as) {
            [file] = await showSaveFileDialogAsync('', b.path || b.name).then((r) => [].concat(r || []));
            if (!file) return false;
        }
        const failed = await this.formatter.beforeSave(b);
        try { await this.buffers.save(b, file); } catch (e) { this.note(`Not saved: ${e.message}`, 'error'); return false; }
        if (failed) this.note(`Saved ${b.name}, not formatted: ${failed}`, 'error'); else this.note(`Saved ${b.name}`);
        return true;
    }

    drawTabs() {
        clear(el.tabs);
        el.tabs.append(...this.buffers.list.map((b) => {
            const dirty = this.buffers.dirty(b);
            const close = h('button.close', { title: 'Close (Ctrl+W)', onclick: (e) => { e.stopPropagation(); this.closeTab(b); } }, dirty ? '●' : '×');
            return h('div.tab' + (b === this.active ? '.on' : '') + (b === this.preview ? '.preview' : ''), {
                title: b.path || b.name, role: 'tab', onclick: () => { this.show(b); this.editor.focus(); }, ondblclick: () => { if (this.preview === b) { this.preview = null; this.drawTabs(); } },
                onmousedown: (e) => { if (e.button === 1) { e.preventDefault(); this.closeTab(b); } },
            }, h('span.name', null, b.name), close);
        }));
        const on = el.tabs.querySelector('.on');
        if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        this.tree.draw();
    }

    remember() { this.prefs.set({ open: this.buffers.list.filter((b) => b.path).map((b) => b.path), active: this.active ? this.active.path : '' }); }

    // ── What is around it ───────────────────────────────────────────────────

    showSide(name, open = true) {
        // What a refactoring would change is over the editor only beside its own panel.
        if (this.comparing && this.comparing.plan && name !== 'refactor') this.endCompare();
        for (const b of el.sides.children) { b.classList.toggle('on', b.dataset.side === name); b.setAttribute('aria-selected', String(b.dataset.side === name)); }
        for (const p of SIDES) el[p].classList.toggle('on', p === name);
        if (open) el.side.classList.remove('closed');
        this.outlinePanel.shown = name === 'outline';
        this.problemsPanel.shown = name === 'problems';
        this.gitPanel.shown = name === 'git';
        if (name === 'git') this.gitPanel.show();
        if (name === 'refactor' && !this.comparing) this.refactorings.lookAgain();
        if (name === 'outline') this.outlinePanel.update();
        if (name === 'problems') this.problemsPanel.update();
        if (name === 'search' && open) this.searchPanel.focus();
        this.prefs.set({ side: name, sideOpen: !el.side.classList.contains('closed') });
    }

    toggleSide() {
        el.side.classList.toggle('closed');
        this.prefs.set({ sideOpen: !el.side.classList.contains('closed') });
    }

    welcome() {
        el.welcome.hidden = !!this.active || !!this.comparing;
        el['folder-name'].textContent = el['welcome-title'].textContent = this.root ? nameOf(this.root) : 'Code';
        el['open-folder'].hidden = !!this.root;
    }

    drawRecent() {
        clear(el.recent);
        el.recent.append(...this.prefs.data.recent.map((r) => h('div', { title: r, onclick: () => this.openRoot(r) }, nameOf(r), h('small', null, slashes(path.dirname(r))))));
    }

    /** Say something in the status bar for a while. */
    /** `does`, [name, fn], is a button that stands behind the note. */
    note(text, kind = '', does = null) {
        el['st-note'].textContent = text;
        if (does) el['st-note'].append(' ', h('button.link', { onclick: does[1] }, does[0]));
        el['st-note'].className = kind;
        this.lastNote = text;
        clearTimeout(this.noteTimer);
        this.noteTimer = setTimeout(() => { el['st-note'].textContent = ''; }, kind === 'error' ? 12000 : 5000);
        if (kind === 'error') this.editor.announce(text);
    }

    // ── What the user allows ────────────────────────────────────────────────

    /** Why git and the terminal cannot work, when the user has not let this app start programs; else ''. */
    get noPrograms() { return bro.app.permissions.granted.includes('spawn') ? '' : 'to start programs, which you did not allow.'; }

    /** Ask for that again, or show where it was turned off. Whether it is allowed now; git is then asked again. */
    async allowPrograms() {
        if (bro.app.permissions.denied.includes('spawn')) { this.openPrivacy(); return false; }
        if (!await bro.app.requestPermission('spawn')) return false;
        this.note('');
        this.git.refresh();
        return true;
    }

    /** The page of bro's Preferences where that is changed. Git is asked again once it is. */
    openPrivacy() {
        bro.settings.openPreferences('privacy');
        clearInterval(this.allowing);
        const until = Date.now() + 300000;
        this.allowing = this.noPrograms && setInterval(() => {
            if (this.noPrograms && Date.now() < until) return;
            clearInterval(this.allowing);
            this.note('');
            this.git.refresh();
        }, 500);
    }

    status() {
        const { editor, active } = this, { error, warning } = this.problemsPanel.counts, s = this.servers.current;
        const set = (name, text) => { if (el[name].textContent !== text) el[name].textContent = text; };
        set('st-problems', error || warning ? `${error} errors, ${warning} warnings` : '');
        el.run.hidden = !active || !/^(?:java|type)script$/.test(editor.language);
        set('st-server', !s || s.state === 'missing' ? '' : s.state === 'ready' ? s.name : `${s.name}: ${s.state}`);
        el['st-server'].title = s ? `${s.why || ''}\nClick to restart the language servers` : '';
        if (!active) { for (const n of ['st-pos', 'st-indent', 'st-eol', 'st-lang']) set(n, ''); return; }
        const { line, col } = editor.doc.at(editor.main.head), chosen = editor.selections.reduce((n, x) => n + Math.abs(x.head - x.anchor), 0);
        set('st-pos', `${line + 1}:${col + 1}${editor.selections.length > 1 ? `, ${editor.selections.length} carets` : ''}${chosen ? `, ${chosen} selected` : ''}`);
        set('st-indent', editor.indent.tabs ? `Tabs, ${editor.indent.size} wide` : `${editor.indent.size} spaces`);
        set('st-eol', active.doc.eol === '\n' ? 'LF' : 'CRLF');
        set('st-lang', editor.language);
    }

    indent(indent) { this.editor.indent = indent; this.editor.view.configure(); this.status(); }

    // The bar over the text: what the disk has, when it and the text here both changed.
    notice() {
        const b = this.active;
        clear(el.notice);
        const button = (name, fn) => h('button', { onclick: fn }, name);
        if (this.comparing && this.comparing.merge) {
            el.notice.append(h('span', null, this.comparing.title), button('Save and stage it', () => this.useMerge()), button('Close', () => this.endCompare()));
        } else if (this.comparing) {
            const { view, title, git } = this.comparing, verb = git && git.kind === 'index' ? 'Unstage' : 'Stage';
            el.notice.append(h('span', null, title), ...(git ? [button(`${verb} lines`, () => this.git.stageLines()), button(`${verb} all`, () => this.git.stageLines(true))] : []), button(this.reviewing.on ? 'End the review' : 'Review', () => { this.reviewing.toggle(); this.notice(); }), button('Next change', () => view.next(1)), button(view.hiding ? 'Show all' : 'Only changes', () => { view.hideSame(!view.hiding); this.notice(); }), button(view.mode === 'side' ? 'One column' : 'Side by side', () => { view.setMode(view.mode === 'side' ? 'inline' : 'side'); this.notice(); }), button('Close', () => this.endCompare()));
        } else if (b && b.conflict) {
            el.notice.append(h('span', null, `${b.name} changed on the disk, and here`), button('Compare', () => this.compare(b.theirs, `${b.name}: the disk, and here`)),
                button('Take the disk\'s', () => this.buffers.reload(b)), button('Keep mine', () => { b.conflict = false; b.disk = new Doc(b.theirs).text; this.notice(); }));
        }
        el.notice.hidden = !el.notice.children.length;
    }

    /**
     * Show the text beside another version of it; what is typed there is typed in the file.
     * With `modified`, a text, that is shown in its place, to look at; `path` is then the file it
     * was. `git` says that it is what is staged or what is not, as { kind, file } (gitlines.js).
     */
    compare(original, title, { modified = this.active && this.active.doc, path: file = this.active ? this.active.path : '', git = null, plan = false } = {}) {
        if (modified === null) return;
        if (this.comparing) this.endCompare();
        const own = this.active && modified === this.active.doc;
        el.compare.hidden = false;
        el.editor.style.visibility = 'hidden';
        const view = diffView(el.compare, { original, modified, ...this.settings.editorOptions(), folder: this.root, language: own ? this.editor.language : '', readOnly: !own, commands: this.commands(), keys: [...keys, ...this.settings.keys], path: file });
        this.comparing = { view, title, git, plan, path: file };
        this.welcome();
        this.notice();
        this.reviewing.shown();
        view.after.focus();
        view.next(1);
    }

    /** Settle a file in conflict: ours and theirs above, each beside what both were made from, and the result to edit below. */
    merge({ base, ours, theirs }, name, file) {
        if (this.comparing) this.endCompare();
        [base, ours, theirs] = [base, ours, theirs].map((t) => t.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'));
        el.compare.hidden = false;
        el.editor.style.visibility = 'hidden';
        const view = mergeView(el.compare, { base, ours, theirs, ...this.settings.editorOptions(), folder: this.root, commands: this.commands(), keys: [...keys, ...this.settings.keys], path: file });
        const of = JSON.stringify([base, ours, theirs]), draft = this.drafts.get(keyOf(file));
        // Begun before, on the same three texts.
        if (draft && draft.of === of) view.result.value = draft.text;
        // Where to look first: what clashes, by its name, and what fits no longer though no line does.
        const { places, broken } = view.merged, some = (list) => `${list.slice(0, 3).join('; ')}${list.length > 3 ? ` and ${list.length - 3} more` : ''}`;
        const about = [places.some((p) => p.name) ? `in conflict: ${some(places.filter((p) => p.name).map((p) => p.name))}` : '', broken.length ? some(broken.map((p) => `line ${p.line}: ${p.why}`)) : ''].filter(Boolean).join('. ');
        this.comparing = { view, title: `${name}: ours, theirs, and below what it becomes${about ? `. ${about[0].toUpperCase()}${about.slice(1)}` : ''}`, git: null, merge: { file, name, of, first: view.value } };
        this.welcome();
        this.notice();
        view.result.focus();
    }

    /** Take the result of a merge into its file, save that and stage it. */
    async useMerge() {
        // Counted in the text: what the view has of them is behind for a moment after typing.
        const { view, merge } = this.comparing, left = findConflicts(view.value).length, { git } = this;
        if (left) { this.note(`${left} conflicts are left in it`, 'warning'); return false; }
        const text = view.value, b = await this.buffers.open(merge.file).catch((e) => { this.note(e.message, 'error'); return null; });
        if (!b) return false;
        b.doc.replaceAll(text);
        merge.used = true;
        this.drafts.delete(keyOf(merge.file));
        this.show(b);
        return await this.save(b) && git.act(() => git.repo.stage([merge.name]));
    }

    endCompare() {
        if (!this.comparing) return;
        const { merge } = this.comparing;
        if (merge && !merge.used && this.comparing.view.value !== merge.first) this.drafts.set(keyOf(merge.file), { of: merge.of, text: this.comparing.view.value });
        this.comparing.view.dispose();
        this.comparing = null;
        this.reviewing.shown();
        el.compare.hidden = true;
        el.editor.style.visibility = '';
        this.welcome();
        this.notice();
        this.editor.focus();
    }

    // ── Settings ────────────────────────────────────────────────────────────

    async reloadSettings() {
        try { await this.settings.load(); } catch (e) { this.note(`Settings: ${e.message}`, 'error'); return; }
        await this.servers.stop();
        this.applySettings();
        this.project.disk([]);
        if (this.active) this.servers.show(this.active);
        this.servers.folder();
    }

    applySettings() {
        const own = this.settings.keys;
        this.editor.setOptions({ ...this.settings.editorOptions(), keys: [...keys, ...own] });
        this.appKeys = new this.editor.keymap.constructor(keys, own.filter((k) => actions.some((a) => a.id === String(k.command).replace(/^-/, ''))));
        this.colours();
    }

    colours() {
        const { theme } = this.editor, s = document.documentElement.style;
        const from = { bg: 'background', text: 'text', muted: 'popupMuted', panel: 'popup', popup: 'popup', border: 'popupBorder', selected: 'popupSelected', input: 'input', accent: 'accent', error: 'error', warning: 'warning', hover: 'selectionIdle', fresh: 'addedMark' };
        for (const [name, key] of Object.entries(from)) s.setProperty('--' + name, theme[key]);
        s.setProperty('--mono', this.editor.options.fontFamily);
        s.colorScheme = theme.dark ? 'dark' : 'light';
        this.terminals.themed();
    }
}

export const app = new App();
// The same for an agent, by calls that answer with data: see lib/code/AGENT.md.
globalThis.code = agentOf(app);
app.editor.on('options', (o) => { if ('theme' in o) app.colours(); });
export const started = app.start();
