// steps.js — what the file list did to the disk, to be taken back and done again. Every step is a move: a deleted
// file goes to a folder of the app's own and stays there for a week, a new one that is taken back goes there too.

import { fs, isInside, keyOf, nameOf, path, transfer } from './disk.js';

const WEEK = 7 * 864e5, there = (file) => fs.lstat(file).then(() => true, () => false);
let count = 0;

export class Steps {
    constructor(app) {
        this.app = app;
        this.kept = path.join(bro.app.dataDir, 'deleted');
        this.forget();
        this.tidy();
    }

    /** What was done is not taken back any more. */
    forget() { this.list = []; this.at = 0; this.last = null; }

    // One after another, however fast the keys come.
    after(fn) { const now = Promise.resolve(this.last).catch(() => {}).then(fn); this.last = now; return now; }

    /** What was deleted more than a week ago goes for good. */
    async tidy() {
        for (const name of await fs.readdir(this.kept).catch(() => [])) if (Date.now() - parseInt(name, 10) > WEEK) await fs.rm(path.join(this.kept, name), { recursive: true, force: true }).catch(() => {});
    }

    /** What Ctrl+Z would do now, and Ctrl+Shift+Z, in words; '' for nothing. */
    get back() { const s = this.list[this.at - 1]; return s ? `Undo: ${s.said}` : ''; }
    get on() { const s = this.list[this.at]; return s ? `Redo: ${s.said}` : ''; }

    add(step) { this.list.splice(this.at); this.list.push(step); this.at++; }
    slot(file) { return path.join(this.kept, `${Date.now()}-${++count}`, nameOf(file)); }

    // The tabs in it that nothing would be lost with close; those that are open again are told by `tabs`.
    async go(from, to, step) {
        const { app } = this, keeping = (file) => isInside(this.kept, file);
        if (keyOf(from) !== keyOf(to) && await there(to)) throw new Error(`${nameOf(to)} is there already`);
        if (keeping(to)) step.tabs = app.buffers.list.filter((b) => b.path && isInside(from, b.path) && !app.buffers.dirty(b)).map((b) => b.path);
        await fs.mkdir(path.dirname(to), { recursive: true });
        await transfer(from, to);
        if (keeping(to)) for (const file of step.tabs) { const b = app.buffers.find(file); if (b) app.closeTab(b); }
        else if (keeping(from)) { for (const file of step.tabs || []) await app.openFile(file, { keep: true, focus: false, quiet: true }); } else app.buffers.moved(from, to);
        app.changedOnDisk(new Set([from, to].filter((f) => !keeping(f))));
    }

    rename(from, to) { return this.first({ from, to, said: `rename ${nameOf(from)} to ${nameOf(to)}` }); }
    remove(file) { return this.first({ from: file, to: this.slot(file), said: `delete ${nameOf(file)}` }); }
    first(step) { return this.after(async () => { await this.go(step.from, step.to, step); this.add(step); }); }
    /** A file or folder was made. */
    made(file) { this.add({ from: this.slot(file), to: file, said: `make ${nameOf(file)}` }); }

    /** Takes the last step back, or with `again` does the next one again. Gives the path that is there now, or ''. */
    step(again = false) { return this.after(() => this.walk(again)); }
    async walk(again) {
        const s = this.list[again ? this.at : this.at - 1]; if (!s) return '';
        const [from, to] = again ? [s.from, s.to] : [s.to, s.from];
        if (!await there(from)) { this.list.splice(again ? this.at : --this.at, 1); throw new Error(`${nameOf(from)} is not there any more`); }
        await this.go(from, to, s);
        this.at += again ? 1 : -1;
        this.app.note(`${again ? 'Done again' : 'Undone'}: ${s.said}`);
        return isInside(this.kept, to) ? '' : to;
    }
}
