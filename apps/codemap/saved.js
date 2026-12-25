// saved.js — what was found out about a folder as a whole: which file imports which, which
// function calls which, where everything is. It is kept beside the index of
// lib/diagram/from-code/store.js and holds for as long as no file changed; the index knows that by its key.
//
// The file is a text with a line for each part, its name and its JSON, so that only what is
// asked for is taken apart.

const VERSION = 1;

/** Numbers for names, and the names in their order. */
function table() { const names = [], at = new Map(); return { names, of: (s) => { let i = at.get(s); if (i === undefined) { at.set(s, i = names.length); names.push(s); } return i; } }; }

/** Each part as something shorter than what it is, and back. */
const FORMS = {
    graph: {
        to: ({ links, missing, outer }) => {
            const f = table(), k = table(), l = [];
            for (const q of links) if (q.kind !== 'body') l.push(f.of(q.from), f.of(q.to), q.soft ? 1 : 0, k.of(q.kind), q.line);
            const m = missing.map((q) => [f.of(q.from), q.to, q.line]), o = [...outer].map(([name, users]) => [name, [...users].map(f.of)]);
            return { l, m, o, f: f.names, k: k.names };
        },
        from: ({ l, m, o, f, k }) => {
            const links = [];
            for (let i = 0; i < l.length; i += 5) links.push({ from: f[l[i]], to: f[l[i + 1]], soft: !!l[i + 2], kind: k[l[i + 3]], line: l[i + 4] });
            return { links, missing: m.map(([from, to, line]) => ({ from: f[from], to, line })), outer: new Map(o.map(([name, users]) => [name, new Set(users.map((i) => f[i]))])) };
        },
    },
    calls: {
        to: (links) => {
            const f = table(), k = table(), l = [];
            for (const q of links) l.push(f.of(q.from), f.of(q.to), q.count, q.line, q.file ? f.of(q.file) + 1 : 0, q.kind ? k.of(q.kind) + 1 : 0);
            return { l, f: f.names, k: k.names };
        },
        from: ({ l, f, k }) => {
            const out = [];
            for (let i = 0; i < l.length; i += 6) { const q = { from: f[l[i]], to: f[l[i + 1]], count: l[i + 2], line: l[i + 3] }; if (l[i + 4]) q.file = f[l[i + 4] - 1]; if (l[i + 5]) q.kind = k[l[i + 5] - 1]; out.push(q); }
            return out;
        },
    },
};
const PLAIN = { to: (x) => x, from: (x) => x };

export class Saved {
    /** `index` is an Index that has read its folder. */
    constructor(index) {
        this.head = `codemap links ${VERSION}\t${index.key}`; this.path = `${index.dir}/links-${index.name}.txt`; this.parts = new Map(); this.changed = false;
        const fs = require('fs');
        if (!fs.existsSync(this.path)) return;
        try {
            const text = fs.readFileSync(this.path, 'utf8'), first = text.indexOf('\n');
            if (text.slice(0, first) !== this.head) return;
            for (let a = first + 1, b = text.indexOf('\n', a); b >= 0; a = b + 1, b = text.indexOf('\n', a)) { const t = text.indexOf('\t', a); this.parts.set(text.slice(a, t), text.slice(t + 1, b)); }
        } catch { this.parts.clear(); }
    }
    /** What is kept of folders whose index is. */
    static of(index) { return index && index.key && index.save ? new Saved(index) : null; }

    has(name) { return this.parts.has(name); }
    /** A part, or null when it is not here or cannot be read. */
    get(name) {
        const text = this.parts.get(name);
        if (text === undefined) return null;
        try { return (FORMS[name] || PLAIN).from(JSON.parse(text)); } catch { this.parts.delete(name); return null; }
    }
    put(name, data) { this.parts.set(name, JSON.stringify((FORMS[name] || PLAIN).to(data))); this.changed = true; }

    /** Writes it where something was added; answers whether it did. What cannot be written is found out again the next time. */
    write() {
        if (!this.changed) return false;
        const fs = require('fs'), part = `${this.path}.${Date.now().toString(36)}.part`, rows = [this.head];
        for (const [name, text] of this.parts) if (!/[\t\n]/.test(name)) rows.push(`${name}\t${text}`);
        try { fs.writeFileSync(part, `${rows.join('\n')}\n`); fs.renameSync(part, this.path); this.changed = false; return true; } catch { try { fs.rmSync(part, { force: true }); } catch { /* it was not made */ } return false; }
    }
}
