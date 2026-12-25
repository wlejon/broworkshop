// project.js — the names in the whole folder (lib/code/names.js): kept as the files are,
// on the disk and in the tabs, and used to go to a definition, to list uses and to
// answer who calls what with what. settings.json's "index": false turns it off.

import * as motion from '/lib/code/motion.js';
import { Names } from '/lib/code/names.js';
import { fs, isInside, keyOf, path, readText, relative } from './disk.js';

const LONGEST = 1024 * 1024;

export class Project {
    constructor(app) {
        Object.assign(this, { app, changed: new Set(), listed: false, timer: 0 });
        this.names = new Names({ key: keyOf, read: (file) => this.read(file) });
        this.names.on('error', (e) => app.note(`The index: ${e.message}`, 'error'));
        const { buffers } = app;
        // What is typed counts as soon as typing rests.
        buffers.on('open', (b) => { b.offNames = b.doc.on('change', () => { if (b.path) this.touch([b.path], 600); }); });
        buffers.on('close', (b) => { if (b.offNames) b.offNames(); if (b.path && b.doc.dirty) this.touch([b.path]); });
        buffers.on('renamed', ({ buffer: b, from }) => { this.listed = false; this.touch([b.path, from].filter(Boolean)); });
        // Where no language server answers, these do.
        app.editor.own.goToDefinition = () => { this.goToDefinition(app.editor.main.head); };
        app.editor.own.goToReferences = () => { this.usesHere(); };
        app.editor.link = (pos) => {
            if (!this.names.definitions(this.wordAt(pos)).length) return false;
            this.goToDefinition(pos);
            return true;
        };
    }

    get on() { return !!this.app.root && this.app.settings.data.index !== false; }

    async read(file) {
        const b = this.app.buffers.find(file);
        if (b && !b.gone) return b.doc.toString();
        const { size } = await fs.stat(file);
        return size > LONGEST ? null : readText(file);
    }

    setRoot() { this.changed.clear(); this.names.setFiles([]); this.disk([]); }

    /** Something changed on the disk: files may be new or gone too. */
    disk(paths) { this.listed = false; this.touch(paths, 100); }

    touch(paths, ms = 100) {
        for (const p of paths) this.changed.add(p);
        this.app.servers.touched(paths);
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.update(), ms);
    }

    // Tell the index what there is and what changed. One at a time: the list of files takes a while.
    update() {
        clearTimeout(this.timer);
        this.timer = 0;
        this.updating = (this.updating || Promise.resolve()).then(async () => {
            const { app } = this, { root } = app;
            if (!this.on) { this.names.setFiles([]); return; }
            if (!this.listed) {
                this.listed = true;
                let files;
                try { files = await app.allFiles(); } catch (e) { this.listed = false; app.note(`The index: ${e.message}`, 'error'); return; }
                if (root !== app.root) return;
                this.names.setFiles(files.map((f) => path.join(root, f)));
            }
            const now = [...this.changed];
            this.changed.clear();
            this.names.touch(now);
        });
        return this.updating;
    }

    /** A promise of the names being those of the files as they are now. */
    async whole() {
        if (this.timer) this.update();
        await this.updating;
        return this.names.whole();
    }

    // ── From the text ───────────────────────────────────────────────────────

    wordAt(pos) {
        const { doc } = this.app.editor, { from, to } = motion.wordAt(doc, pos), word = doc.slice(from, to);
        return /^#?[A-Za-z_$\u0080-\uffff][\w$\u0080-\uffff]*$/.test(word) ? word : '';
    }

    async goToDefinition(pos) {
        const { app } = this, word = this.wordAt(pos), here = app.active;
        if (!word) return;
        await this.whole();
        if (here !== app.active) return;
        const { line } = app.editor.doc.at(pos);
        const all = this.names.definitions(word).filter((d) => !(here && here.path && keyOf(d.file) === here.key && d.line === line + 1));
        const own = here && here.path ? all.filter((d) => keyOf(d.file) === here.key) : [], list = own.length ? own : all;
        if (!list.length) { app.note(`No definition of ${word} was found`, 'warning'); return; }
        const chosen = list.length === 1 ? { d: list[0] } : await app.palette.pick(`${word} is defined in ${list.length} places`, (text) => rows(app, list).filter((r) => r.detail.toLowerCase().includes(text.toLowerCase())));
        if (chosen) await this.show(chosen.d);
    }

    show(d) { return this.app.openFile(d.file, { line: d.line, col: d.column, length: d.name.length, keep: true }); }

    async usesHere() {
        const word = this.wordAt(this.app.editor.main.head);
        if (word) await this.app.referencesPanel.ask(word);
    }

    /** Definitions in the folder that some letters fit, for the box at the top. */
    async find(text) { return rows(this.app, this.names.find(text, { limit: 60 })); }
}

const rows = (app, list) => list.map((d) => ({ label: d.name, detail: `${d.kind}${d.within ? ` in ${d.within}` : ''}, ${isInside(app.root, d.file) ? relative(app.root, d.file) : d.file}:${d.line}`, d }));
