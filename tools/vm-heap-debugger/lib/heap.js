// heap.js — one look at a program's memory, and what is asked of it: the kinds
// of things there are and how they grew, which ones, the way to one, and what
// it holds.

const NONE = 0xffffffff;
const WORD = /^[\p{ID_Start}$_#][\p{ID_Continue}$]*$/u;

export class Heap {
    constructor(arrays, { text = '', at = new Date(), title = '' } = {}) {
        Object.assign(this, arrays, { text, at, title });
        this.places = new Map(this.kinds.map((k, i) => [k.name, i]));
        this.below = null;
    }

    /**
     * The kinds: { name, count, size, holds, more, bigger }; the last two, how
     * many more and how much more they hold, against `base`, a Heap of the same
     * program before.
     */
    list(base) {
        const rows = this.kinds.map((k) => {
            const was = base && base.kinds[base.places.get(k.name)];
            return { ...k, more: base ? k.count - (was ? was.count : 0) : 0, bigger: base ? k.holds - (was ? was.holds : 0) : 0 };
        });
        if (base) for (const k of base.kinds) if (!this.places.has(k.name)) rows.push({ name: k.name, count: 0, size: 0, holds: 0, more: -k.count, bigger: -k.holds });
        return rows;
    }

    /** Whether `base` did not have this one. */
    isNew(i, base) {
        if (!base) return false;
        base.ids ||= new Set(base.id);
        return !base.ids.has(this.id[i]);
    }

    /** Those of a kind: new ones first, then by what they hold. */
    members(kindName, base, most = 60) {
        const k = this.places.get(kindName), out = [];
        if (k === undefined) return out;
        for (let i = 0; i < this.kind.length; i++) if (this.kind[i] === k) out.push(i);
        const fresh = base ? new Set(out.filter((i) => this.isNew(i, base))) : new Set();
        return out.sort((a, b) => (fresh.has(b) ? 1 : 0) - (fresh.has(a) ? 1 : 0) || this.holds[b] - this.holds[a]).slice(0, most).map((i) => ({ i, fresh: fresh.has(i) }));
    }

    /** What to call one. */
    nameOf(i) {
        const name = this.strings[this.name[i]], kind = this.kind[i] === NONE ? '' : this.kinds[this.kind[i]].name;
        if (name === 'Global & Modules') return 'The program';
        if (name === 'Host & Runtime Roots') return 'The engine';
        if (name === 'Call Stack & Fibers') return 'What runs now';
        if (this.roots[i]) return 'Everything';
        if (kind === 'Text') return /^"/.test(name) ? name : `"${name.length > 60 ? name.slice(0, 60) + '…' : name}"`;
        const much = /\[(\d+)B?\]$/.exec(name);
        return much && !/^\(/.test(kind) ? `${kind} (${much[1]})` : /^Module:/.test(name) ? name.slice(7) : kind;
    }

    // What of the one before holds it, as it is written in a program; a word for what is not.
    viaText(e) {
        const type = this.edgeTypes[this.viaType[e]], v = this.via[e];
        if (type === 'element' || type === 'hidden') return `[${v}]`;
        const name = this.strings[v];
        if (type === 'property' || type === 'shortcut') return WORD.test(name) ? `.${name}` : name === '[symbol]' ? name : `["${name}"]`;
        if (type === 'context') return name === 'captured' ? 'a variable' : `the variable ${name}`;
        if (/^get\(/.test(name)) return `.${name}`;
        return { member: 'in it', key: 'a key', root: '', reference: '' }[name] ?? name;
    }

    /** The nearest way to one from what lives by itself: [{ i, name, via }]. */
    way(i) {
        const out = [];
        let edge = NONE;
        for (let at = i; at !== NONE; at = this.parent[at]) {
            if (this.owner[at] !== at) continue;
            if (this.roots[at]) { if (this.nameOf(at) !== 'Everything' && !out.length) out.push({ i: at, name: this.nameOf(at), via: '' }); if (out.length) out[out.length - 1].root = this.nameOf(at); break; }
            edge = this.parentEdge[at];
            out.push({ i: at, name: this.nameOf(at), via: edge === NONE ? '' : this.viaText(edge) });
        }
        return out.reverse();
    }

    /** What the nearest thing that keeps it calls it: `.cache`, `[3]`, `.get("talk")`, or ''. */
    calledBy(i) {
        const e = this.roots[i] ? NONE : this.parentEdge[i], text = e === NONE ? '' : this.viaText(e);
        return /^[.[]/.test(text) && text !== '[symbol]' ? text : '';
    }

    /** One in a few words: what it is called where it is kept, else what it is; `full`, both. */
    label(i, full = false) {
        const called = this.calledBy(i), name = called.replace(/^\.get\((.*)\)$/, '$1').replace(/^\./, '');
        return !called ? this.nameOf(i) : full || !/^\.(?!get\()/.test(called) ? `${name} ${this.nameOf(i)}` : name;
    }

    /**
     * The ways those of a kind are kept, the commonest first:
     * [{ count, i }], `i` one kept so. Of the new ones, where there are any.
     */
    ways(kindName, base) {
        const all = this.members(kindName, base, 2000), fresh = all.filter((m) => m.fresh), groups = new Map();
        for (const { i } of fresh.length ? fresh : all) {
            // Whichever of many it is does not matter.
            const key = this.way(i).map((w) => `${w.via.replace(/^\[\d+\]$/, '[]').replace(/^\.get\(.*\)$/, '.get()')}|${w.name.replace(/^".*"$/, '""').replace(/ \(\d+\)$/, '')}`).join('>');
            const g = groups.get(key);
            if (g) g.count++; else groups.set(key, { count: 1, i });
        }
        return [...groups.values()].sort((a, b) => b.count - a.count);
    }

    /** What would go with one, biggest first. */
    held(i, most = Infinity) {
        if (!this.below) {
            this.below = new Map();
            for (let k = 0; k < this.above.length; k++) {
                const up = this.above[k];
                if (up === NONE) continue;
                const list = this.below.get(up);
                if (list) list.push(k); else this.below.set(up, [k]);
            }
            for (const list of this.below.values()) list.sort((a, b) => this.holds[b] - this.holds[a]);
        }
        const all = this.below.get(i) || [];
        return most === Infinity ? all : all.slice(0, most);
    }

    /** The one everything hangs from. */
    get top() { for (let i = this.roots.length - 1; i >= 0; i--) if (this.roots[i] && this.nameOf(i) === 'Everything') return i; return 0; }
}

let worker = null, asked = 0;
const waiting = new Map();

/** A snapshot's text as a Heap; what is wrong with it is thrown. */
export function readHeap(text, about) {
    if (!worker) {
        worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); if (data.error) w.reject(new Error(data.error)); else w.resolve(data.heap); };
        worker.onerror = (e) => { for (const w of waiting.values()) w.reject(new Error(e.message || 'The snapshot could not be read')); waiting.clear(); worker = null; };
    }
    const id = ++asked;
    return new Promise((resolve, reject) => { waiting.set(id, { resolve, reject }); worker.postMessage({ id, text }); }).then((arrays) => new Heap(arrays, { ...about, text }));
}
