// tree.js — the folder as a tree: opened as it is unfolded, read again where the
// disk changed, and the menu that makes, renames and deletes.

import { clear, h } from '/lib/kit/dom.js';
import { keyText } from '/lib/kit/keys.js';
import { fs, isInside, keyOf, nameOf, path, readFolder } from './disk.js';
import { menu } from './palette.js';
import { Steps } from './steps.js';

export class Tree {
    /** `open(path, keep)` shows a file; `app` has buffers and note(). */
    constructor(el, { open, app }) {
        this.el = el;
        this.open = open;
        this.app = app;
        this.root = '';
        this.steps = new Steps(app);
        this.list = [];              // the rows that are drawn
        this.dirs = new Map();       // key → { dir, list: [{ name, path, dir }] } of the folders that are unfolded
        this.at = '';                // the row that keys act on
        el.addEventListener('click', (e) => { const r = this.rowOf(e); if (r) this.press(r, false); });
        el.addEventListener('dblclick', (e) => { const r = this.rowOf(e); if (r && !r.dir) this.open(r.path, true); });
        el.addEventListener('contextmenu', (e) => { e.preventDefault(); this.menu(this.rowOf(e), e.clientX, e.clientY); });
        el.addEventListener('keydown', (e) => this.key(e));
    }

    async setRoot(root) {
        this.root = root;
        this.steps.forget();
        this.dirs.clear();
        await this.read(root);
        this.draw();
    }

    async read(dir) {
        try { this.dirs.set(keyOf(dir), { dir, list: await readFolder(dir) }); } catch (e) { this.dirs.delete(keyOf(dir)); this.app.note(e.message, 'error'); }
    }

    rows() {
        const out = [];
        const add = (dir, depth) => {
            for (const e of (this.dirs.get(keyOf(dir)) || { list: [] }).list) {
                out.push({ ...e, depth });
                if (e.dir && this.dirs.has(keyOf(e.path))) add(e.path, depth + 1);
            }
        };
        if (this.root) add(this.root, 0);
        return out;
    }

    draw() {
        const top = this.el.scrollTop, active = this.app.active && this.app.active.path ? keyOf(this.app.active.path) : '';
        this.list = this.rows();
        clear(this.el);
        if (!this.root) { this.el.append(h('div.form', null, h('button.all', { onclick: () => this.app.run('openFolder') }, 'Open a folder'))); return; }
        if (!this.list.length) this.el.append(h('div.quiet', null, h('p', null, 'Nothing is in this folder yet.'), h('button.link', { onclick: () => this.make(this.root, false) }, 'New file')));
        this.el.append(...this.list.map((r, i) => {
            const key = keyOf(r.path), open = r.dir && this.dirs.has(key), b = r.dir ? null : this.app.buffers.find(r.path);
            const row = h('div.row', { role: 'treeitem', dataset: { index: String(i) }, title: r.path, style: `padding-left:${6 + r.depth * 12}px` },
                h('span.arrow', null, r.dir ? (open ? '▾' : '▸') : ''), h('span.name', null, r.name));
            if (key === active || key === this.at) row.classList.add('on');
            if (b && this.app.buffers.dirty(b)) row.classList.add('dirty');
            if (r.dir) row.setAttribute('aria-expanded', String(open));
            return row;
        }));
        this.el.scrollTop = top;
    }

    rowOf(e) { const el = e.target.closest('.row'); return el ? this.list[Number(el.dataset.index)] : null; }

    async press(r, keep) {
        this.at = keyOf(r.path);
        if (!r.dir) { this.open(r.path, keep); this.draw(); return; }
        if (this.dirs.has(this.at)) this.dirs.delete(this.at); else await this.read(r.path);
        this.draw();
    }

    /** Unfold down to a file and show its row. */
    async reveal(file) {
        if (!this.root || !isInside(this.root, file)) return;
        let dir = this.root;
        for (const part of path.relative(this.root, file).split(/[\\/]/).slice(0, -1)) { dir = path.join(dir, part); if (!this.dirs.has(keyOf(dir))) await this.read(dir); }
        this.at = keyOf(file);
        this.draw();
        this.showRow();
    }

    showRow() {
        const row = this.el.children[this.list.findIndex((r) => keyOf(r.path) === this.at)];
        if (row) row.scrollIntoView({ block: 'nearest' });
    }

    /** Read again the unfolded folders that something changed in. */
    async refresh(paths) {
        const dirs = new Set([...paths].map((p) => keyOf(path.dirname(p))));
        let any = false;
        for (const key of dirs) if (this.dirs.has(key)) { any = true; await this.read(this.dirs.get(key).dir); }
        if (any) this.draw();
    }

    key(e) {
        const k = e.ctrlKey || e.metaKey ? e.key.toLowerCase() : '';
        if (k === 'z' || k === 'y') { e.preventDefault(); this.undo(k === 'y' || e.shiftKey); return; }
        const i = Math.max(0, this.list.findIndex((r) => keyOf(r.path) === this.at)), r = this.list[i];
        if (!r) return;
        const go = (k) => { this.at = keyOf(this.list[Math.max(0, Math.min(this.list.length - 1, k))].path); this.draw(); this.showRow(); };
        const open = r.dir && this.dirs.has(this.at);
        if (e.key === 'ArrowDown') go(i + 1);
        else if (e.key === 'ArrowUp') go(i - 1);
        else if (e.key === 'ArrowRight') { if (r.dir) { if (open) go(i + 1); else this.press(r); } }
        else if (e.key === 'Home') go(0);
        else if (e.key === 'End') go(this.list.length - 1);
        else if (e.key === 'ArrowLeft') { if (open) this.press(r); else { let k = i; while (k > 0 && this.list[k].depth >= r.depth) k--; go(k); } }
        else if (e.key === 'Enter') this.press(r, true);
        else if (e.key === 'F2') this.rename(r);
        else if (e.key === 'Delete') this.remove(r);
        else return;
        e.preventDefault();
    }

    menu(r, x, y) {
        if (!this.root) return;
        const dir = !r ? this.root : r.dir ? r.path : path.dirname(r.path);
        const { back, on } = this.steps;
        menu(x, y, [
            ['New file', () => this.make(dir, false)], ['New folder', () => this.make(dir, true)],
            ...(r ? [null, ['Rename', () => this.rename(r)], ['Delete', () => this.remove(r)], null, ['Copy path', () => navigator.clipboard.writeText(r.path)]] : [null]),
            ['Terminal here', () => this.app.terminals.open(dir)],
            ...(back || on ? [null] : []), ...(back ? [[back, () => this.undo()]] : []), ...(on ? [[on, () => this.undo(true)]] : []),
        ]);
    }

    // Do something to the disk, say what went wrong, and show what became of it.
    async change(fn, ...touched) {
        try { await fn(); } catch (e) { this.app.note(e.message, 'error'); }
        await this.refresh(touched);
    }

    async make(dir, folder) {
        const name = await this.app.palette.ask(folder ? 'Name of the folder' : 'Name of the file');
        if (!name) return;
        const file = path.join(dir, name);
        if (!this.dirs.has(keyOf(dir))) await this.read(dir);
        // What there will be that was not: with a name such as a/b.txt the folder too.
        let first = file;
        while (keyOf(path.dirname(first)) !== keyOf(dir) && !await fs.stat(path.dirname(first)).then(() => true, () => false)) first = path.dirname(first);
        await this.change(async () => {
            if (await fs.stat(file).then(() => true, () => false)) throw new Error(`${name} is there already`);
            if (folder) await fs.mkdir(file, { recursive: true });
            else { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, '', { flag: 'wx' }); }
            this.steps.made(first);
            if (!folder) this.open(file, true);
        }, file);
    }

    async rename(r) {
        const name = await this.app.palette.ask(`New name of ${r.name}`, r.name);
        if (!name || name === r.name) return;
        const to = path.join(path.dirname(r.path), name);
        await this.change(async () => {
            await this.steps.rename(r.path, to);
            this.at = keyOf(to);
        }, r.path, to);
        this.el.focus();
    }

    /** Ctrl+Z here: the last file or folder that was made, renamed or deleted is as before; `again` does it again. */
    async undo(again = false) {
        await this.change(async () => { const now = await this.steps.step(again); if (now) this.at = keyOf(now); });
        this.draw();
        this.el.focus();
    }

    async remove(r) {
        await this.change(async () => { await this.steps.remove(r.path); this.app.note(`Deleted ${nameOf(r.path)}. ${keyText('Ctrl+Z')} in the list brings it back`); }, r.path);
        this.el.focus();
    }
}
