// What the service keeps in its folder: every message there was, and the files
// that came with them. Server side only.

const fs = require('fs'), path = require('path');

export const LARGEST = 300 * 1024 * 1024;       // bytes of one file
const PAGE = 60;

/** A name that is safe as a file's: its own, as far as it is plain. */
const plain = (name) => name.normalize('NFC').replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^[.-]+/, '').slice(-80) || 'file';

export class Kept {
    /** @param {string} dir */
    constructor(dir) {
        this.log = path.join(dir, 'said.jsonl');
        this.files = path.join(dir, 'files');
        fs.mkdirSync(this.files, { recursive: true });
        this.all = [];
        const lines = fs.existsSync(this.log) ? fs.readFileSync(this.log, 'utf8').split('\n') : [];
        if (lines.at(-1)) fs.appendFileSync(this.log, '\n');       // (what comes next is a line of its own)
        for (const l of lines) { try { if (l) this.all.push(JSON.parse(l)); } catch { /* the computer went off while it was written */ } }
    }

    add({ state, ...one }) {
        this.all.push(one);
        fs.appendFileSync(this.log, JSON.stringify(one) + '\n');
    }

    /** One that was said before this service began, as it was. */
    find(id) { return this.all.find((o) => o.id === id); }

    /**
     * @param {{find?: string, who?: string, first?: boolean, skip?: number}} [what] `first`: the oldest first
     * @returns {{past: Object[], from: number, more: boolean, who: string[]}}
     */
    look({ find = '', who = '', first = false, skip = 0 } = {}) {
        const words = String(find).toLowerCase().split(/\s+/).filter(Boolean);
        const them = this.all.filter((o) => (!who || o.from === who) && words.every((w) => [o.text, o.from, ...(o.show || []).map((t) => t.name)].join(' ').toLowerCase().includes(w)));
        if (!first) them.reverse();
        skip = Math.max(0, Number(skip) || 0);
        return { past: them.slice(skip, skip + PAGE), from: skip, more: them.length > skip + PAGE, who: [...new Set(this.all.map((o) => o.from))].sort() };
    }

    /** Keeps a file and says what it is called from now on. */
    keep(name, data) {
        const file = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('') + '-' + plain(name);
        fs.writeFileSync(path.join(this.files, file), data);
        return file;
    }

    /** @returns {string|null} where a file is, or null if there is none of that name */
    where(file) {
        if (typeof file !== 'string' || !/^[0-9a-f]{12}-[^/\\]+$/.test(file)) return null;
        const at = path.join(this.files, file);
        return fs.existsSync(at) ? at : null;
    }

    /** @returns {{file: string, name: string, size: number}|null} as a message carries it */
    thing(file) {
        const at = this.where(file);
        return at && { file, name: file.slice(13), size: fs.statSync(at).size };
    }
}
