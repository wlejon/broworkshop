// disk.js — files: reading and writing them, noticing when something else does,
// and the open ones (Buffers), each a document that knows what is on the disk.

import { Doc, Emitter } from '/lib/code/document.js';
import { toString } from '/lib/code/rope.js';

const fs = require('fs').promises;
const path = require('path');

export const slashes = (p) => p.replace(/\\/g, '/');
const WINDOWS = /^[A-Za-z]:/;
/** A path in one form, so that two spellings of it are equal. */
export const keyOf = (p) => { const s = slashes(path.resolve(p)); return WINDOWS.test(s) ? s.toLowerCase() : s; };
export const nameOf = (p) => slashes(p).split('/').pop();
export const isInside = (root, p) => !!root && (keyOf(p) + '/').startsWith(keyOf(root).replace(/\/$/, '') + '/');
export const relative = (root, p) => (isInside(root, p) ? slashes(path.resolve(p)).slice(slashes(path.resolve(root)).replace(/\/$/, '').length + 1) : slashes(p));

/** The text of a file; throws when it is not one of text. */
export async function readText(file) {
    const text = await fs.readFile(file, 'utf8');
    if (text.slice(0, 8000).includes('\0')) throw new Error(`${nameOf(file)} is not a text file`);
    return text;
}

const LARGEST = 512 * 1024 * 1024;

/**
 * The open files. Events with the buffer: 'open', 'close', 'saved', 'renamed'
 * ({ buffer, from }), 'state' (dirty or not), 'conflict' (changed on the disk and here), 'reloaded'.
 */
export class Buffers extends Emitter {
    constructor() {
        super();
        this.list = [];
        this.untitled = 0;
    }

    find(file) { const key = keyOf(file); return this.list.find((b) => b.path && b.key === key) || null; }

    add(b, text) {
        b.doc = new Doc(text);
        b.disk = b.doc.text;
        b.state = null;           // the editor's carets and scroll while another file is shown
        // Every letter changes the document's state; the tabs only care when it becomes dirty or clean.
        let was = false;
        b.off = b.doc.on('state', () => { if (b.doc.dirty !== was) { was = b.doc.dirty; this.emit('state', b); } });
        this.list.push(b);
        this.emit('open', b);
        return b;
    }

    /** The buffer of a file, read if it is not open. */
    async open(file) {
        file = path.resolve(file);
        const there = this.find(file);
        if (there) return there;
        const stat = await fs.stat(file);
        if (stat.isDirectory()) throw new Error(`${nameOf(file)} is a folder`);
        if (stat.size > LARGEST) throw new Error(`${nameOf(file)} is too large to edit`);
        const text = await readText(file);
        // Asked for twice while it was read.
        return this.find(file) || this.add({ path: file, key: keyOf(file), name: nameOf(file) }, text);
    }

    create(text = '', name = '') { return this.add({ path: '', key: '', name: name || `Untitled ${++this.untitled}` }, text); }

    async save(b, file = b.path) {
        const text = b.doc.fileText(), rope = b.doc.text;
        await fs.writeFile(file, text);
        const moved = file !== b.path;
        b.disk = rope;
        b.gone = b.conflict = b.unsaved = false;
        if (b.doc.text === rope) b.doc.markSaved();
        if (moved) this.rename(b, file);
        this.emit('saved', b);
    }

    rename(b, file) {
        const from = b.path;
        b.path = path.resolve(file);
        b.key = keyOf(file);
        b.name = nameOf(file);
        this.emit('renamed', { buffer: b, from });
    }

    /** A file or folder has another name on the disk: the open files in it go along. */
    moved(from, to) { for (const b of this.list) if (b.path && isInside(from, b.path)) this.rename(b, path.resolve(to) + b.path.slice(path.resolve(from).length)); }

    close(b) {
        this.list = this.list.filter((x) => x !== b);
        b.off();
        this.emit('close', b);
    }

    /** Whether closing would lose something: typed text, other line ends, or a file that is no longer there. */
    dirty(b) { return b.doc.dirty || !!b.gone || !!b.unsaved; }

    /** Look whether a file is still as it was read, and take in what changed when nothing here did. */
    async check(b) {
        if (!b.path || b.checking) return;
        b.checking = true;
        try {
            const text = await readText(b.path);
            const plain = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
            b.gone = false;
            if (plain === toString(b.disk)) return;
            if (plain === b.doc.toString()) { b.disk = b.doc.text; b.doc.markSaved(); return; }
            if (b.doc.dirty) { b.conflict = true; b.theirs = text; this.emit('conflict', b); return; }
            this.reload(b, text);
        } catch {
            if (!b.gone) { b.gone = true; this.emit('state', b); }
        } finally { b.checking = false; }
    }

    /** Make a buffer what the disk has; undo brings back what it was. */
    reload(b, text = b.theirs) {
        b.doc.replaceAll(text);
        b.doc.eol = /\r\n/.test(text) ? '\r\n' : '\n';
        b.disk = b.doc.text;
        b.conflict = false;
        b.doc.markSaved();
        this.emit('reloaded', b);
    }

    checkAll() { return Promise.all(this.list.map((b) => this.check(b))); }
}

/** Watch a folder: fn(Set of changed paths) a little after they change. Returns what ends it. */
export function watchFolder(root, fn, failed) {
    let timer = 0, changed = new Set(), watcher = null;
    try {
        watcher = require('fs').watch(root, { recursive: true }, (event, file) => {
            if (!file || /(?:^|\/)(?:\.git|node_modules)\//.test(slashes(file))) return;
            changed.add(path.join(root, file));
            clearTimeout(timer);
            timer = setTimeout(() => { const now = changed; changed = new Set(); fn(now); }, 150);
        });
        watcher.on('error', (e) => failed && failed(e));
    } catch (e) { if (failed) failed(e); }
    return () => { clearTimeout(timer); if (watcher) watcher.close(); };
}

/** What a folder holds: [{ name, path, dir }], folders first. */
export async function readFolder(dir) {
    const list = await fs.readdir(dir, { withFileTypes: true });
    return list.filter((e) => e.name !== '.git').map((e) => ({ name: e.name, path: path.join(dir, e.name), dir: e.isDirectory() }))
        .sort((a, b) => (a.dir !== b.dir ? (a.dir ? -1 : 1) : a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })));
}

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

/**
 * Delete a file, or a folder and all in it. Windows keeps a folder for as long as
 * some program runs in it or reads a file of it, which most do only for a moment:
 * it is tried again for a while before that is an error.
 */
export async function remove(file, { recursive = false } = {}) {
    for (let tries = 0; ; tries++) {
        let error = null;
        try { await fs.rm(file, { recursive }); } catch (e) { error = e; }
        const there = await fs.stat(file).then(() => true, () => false);
        if (!there) return;
        if (tries === 20) throw error || new Error(`${nameOf(file)} could not be deleted`);
        await wait(50);
    }
}

/** Gives a file or folder another place, on another disk too. Tried again for a while, as remove() is. */
export async function transfer(from, to) {
    for (let tries = 0; ; tries++) {
        try { await fs.rename(from, to); return; } catch (e) {
            if (e.code === 'EXDEV') { await fs.cp(from, to, { recursive: true }); await remove(from, { recursive: true }); return; }
            if (tries === 20 || !/^(EPERM|EACCES|EBUSY)$/.test(e.code)) throw e;
        }
        await wait(50);
    }
}

// Start something with more variables. spawn's own `env` would be in place of all there are,
// of which an app sees only some; so they are there for as long as the start takes.
function beside(env, start) {
    const had = new Map();
    for (const [name, value] of Object.entries(env || {})) { had.set(name, process.env[name]); process.env[name] = value; }
    try { return start(); } finally { for (const [name, value] of had) if (value === undefined) delete process.env[name]; else process.env[name] = value; }
}

/**
 * Run a program to its end:{ code, text, error }, what it printed and what it
 * complained of. `input` is given to it to read; after `timeout` ms it is ended.
 * `env` are variables it gets beside those that are there; `hear(text)` is told what it
 * prints as it does, and `started(child)` of the process. The code is -1 when it could not be started.
 */
export function run(command, args, cwd, { input = '', timeout = 0, shell = false, env = null, hear = null, started = null } = {}) {
    return new Promise((resolve) => {
        let text = '', error = '';
        try {
            const child = beside(env, () => require('child_process').spawn(command, args, { cwd, shell, timeout, stdio: 'pipe', encoding: 'utf8' }));
            if (started) started(child);
            if (hear) for (const s of [child.stdout, child.stderr]) s.on('data', hear);
            child.stdout.on('data', (d) => { text += d; });
            child.stderr.on('data', (d) => { error += d; });
            child.on('error', (e) => resolve({ code: -1, text, error: e.message }));
            child.on('close', (code) => resolve({ code, text, error }));
            if (input) child.stdin.write(input);
            child.stdin.end();
        } catch (e) { resolve({ code: -1, text, error: e.message }); }
    });
}

export { fs, path };
