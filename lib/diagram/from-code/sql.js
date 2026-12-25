// lib/diagram/from-code/sql.js — a database's tables from the SQL that makes them.
//
// The statements are followed in order, so a folder of migrations ends at the
// tables there are after the last: what is altered, renamed and dropped counts.
// Reads what PostgreSQL, SQLite, MySQL and SQL Server write.

import { clip, many, named, near, specOf } from './clip.js';
import { Sources } from './sources.js';
import { tokensOf } from './lexed.js';
import { partners, said } from './tokens.js';

const CONSTRAINT = /^(?:CONSTRAINT|PRIMARY|FOREIGN|UNIQUE|CHECK|EXCLUDE|KEY|INDEX|FULLTEXT|SPATIAL|LIKE|PERIOD)$/;
const AFTER_TYPE = /^(?:NOT|NULL|DEFAULT|PRIMARY|REFERENCES|UNIQUE|CHECK|CONSTRAINT|COLLATE|GENERATED|AUTO_INCREMENT|AUTOINCREMENT|IDENTITY|COMMENT|ON|AS|KEY|FIRST|AFTER)$/;
const bare = (s) => s.replace(/^["`]|["`]$/g, '');
const keyOf = (name) => name.toLowerCase().replace(/^(?:public|dbo|main)\./, '');

class Reader {
    constructor() { this.tables = new Map(); this.odd = 0; }

    read(text, file = '') {
        this.file = file;
        // Bodies of functions are no statements of the schema, nor is what would undo it.
        text = text.split(/^--\s*(?:\+goose Down|migrate:down)/m)[0].replace(/\$(\w*)\$[\s\S]*?\$\1\$/g, (s) => "''" + s.replace(/[^\n]/g, ''));
        this.toks = tokensOf(text, 'sql'); this.to = partners(this.toks);
        for (let i = 0; i < this.toks.length;) {
            let e = i;
            while (e < this.toks.length && this.toks[e].t !== ';') { if (this.to[e] > e) e = this.to[e]; e++; }
            this.statement(i, Math.min(e, this.toks.length)); i = e + 1;
        }
    }
    up(i) { const t = this.toks[i]; return t && t.k !== 'string' && !/^["`]/.test(t.t) ? t.t.toUpperCase() : ''; }
    /** The words that stand at i, one after another. */
    are(i, words) { return words.split(' ').every((w, k) => this.up(i + k) === w); }
    skip(i, ...phrases) { for (const p of phrases) if (this.are(i, p)) i += p.split(' ').length; return i; }

    /** A name, with its schema: [text, what follows]. */
    name(i) {
        const part = () => { const t = this.toks[i]; if (!t) return ''; if (t.t === '[') { const s = this.toks[i + 1].t; i += 3; return s; } i++; return bare(t.t); };
        let s = part();
        while (this.toks[i] && this.toks[i].t === '.') { i++; s += `.${part()}`; }
        return [s, i];
    }
    /** `(a, b)` as names, and what follows. */
    names(i) { const out = [], e = this.to[i]; if (!this.toks[i] || this.toks[i].t !== '(' || e < 0) return [out, i]; for (const [a] of this.items(i + 1, e)) out.push(this.name(a)[0]); return [out, e + 1]; }
    /** The stretches between commas. */
    items(lo, hi) { const out = []; let a = lo; for (let i = lo; i < hi; i++) { if (this.toks[i].t === ',') { if (i > a) out.push([a, i]); a = i + 1; } else if (this.to[i] > i) i = this.to[i]; } if (hi > a) out.push([a, hi]); return out; }

    table(name) { return this.tables.get(keyOf(name)); }
    add(name, kind) { const t = { name: name.replace(/^(?:public|dbo|main)\./i, ''), kind, file: this.file, line: this.line, columns: [], keys: [], unique: [], refs: [], reads: [] }; this.tables.set(keyOf(name), t); return t; }

    statement(lo, hi) {
        let i = lo;
        this.line = this.toks[lo] ? this.toks[lo].line + 1 : 0;
        if (this.are(i, 'CREATE')) {
            i = this.skip(i + 1, 'OR REPLACE', 'GLOBAL', 'LOCAL', 'TEMPORARY', 'TEMP', 'UNLOGGED', 'VIRTUAL', 'MATERIALIZED', 'RECURSIVE');
            const unique = this.are(i, 'UNIQUE');
            i = this.skip(i, 'UNIQUE', 'CLUSTERED', 'NONCLUSTERED');
            if (this.are(i, 'TABLE')) this.create(this.skip(i + 1, 'IF NOT EXISTS'), hi);
            else if (this.are(i, 'VIEW')) { const [name, j] = this.name(this.skip(i + 1, 'IF NOT EXISTS')); this.reads(this.add(name, 'view'), j, hi); } else if (this.are(i, 'INDEX') && unique) { while (i < hi && !this.are(i, 'ON')) i++; const [name, j] = this.name(this.skip(i + 1, 'ONLY')), t = this.table(name), at = this.toks[j] && this.toks[j].t === '(' ? j : j + 2; if (t) t.unique.push(this.names(at)[0]); }
        } else if (this.are(i, 'ALTER TABLE')) {
            const [name, j] = this.name(this.skip(i + 2, 'IF EXISTS', 'ONLY')), t = this.table(name);
            if (!t) { this.odd++; return; }
            for (const [a, b] of this.items(j, hi)) this.alter(t, a, b);
        } else if (this.are(i, 'DROP TABLE') || this.are(i, 'DROP VIEW')) for (const [a] of this.items(this.skip(i + 2, 'IF EXISTS'), hi)) this.tables.delete(keyOf(this.name(a)[0]));
    }

    create(i, hi) {
        const [name, j] = this.name(i);
        // A partition is a part of a table that is there already.
        if (!name || this.are(j, 'PARTITION OF')) return;
        const t = this.add(name, 'table'), e = this.toks[j] && this.toks[j].t === '(' ? Math.min(this.to[j], hi) : -1;
        if (e > 0 && !/^(?:SELECT|WITH)$/.test(this.up(j + 1))) for (const [a, b] of this.items(j + 1, e)) this.part(t, a, b);
        for (let k = e > 0 ? e : j; k < hi; k++) if (this.are(k, 'SELECT')) { this.reads(t, k, hi); break; }
    }
    /** A column or a constraint of a table. */
    part(t, a, b) {
        const w = this.up(a), next = this.toks[a + 1];
        // KEY and the like can also be a column's name, when a type and no list follows.
        if (!CONSTRAINT.test(w) || (/^(?:KEY|INDEX|PERIOD|LIKE)$/.test(w) && next && next.k === 'type')) { this.column(t, a, b); return; }
        let i = a;
        if (w === 'CONSTRAINT') i = this.name(a + 1)[1];
        if (this.are(i, 'PRIMARY KEY')) { i += 2; while (i < b && this.toks[i].t !== '(') i++; t.keys = this.names(i)[0]; } else if (this.are(i, 'FOREIGN KEY')) {
            i += 2;
            while (i < b && this.toks[i].t !== '(') i++;
            const [cols, j] = this.names(i);
            if (this.are(j, 'REFERENCES')) this.refer(t, cols, j + 1, b);
        } else if (this.are(i, 'UNIQUE')) { while (i < b && this.toks[i].t !== '(') i++; t.unique.push(this.names(i)[0]); }
    }
    column(t, a, b) {
        const [name, i] = this.name(a);
        let j = i;
        while (j < b && !AFTER_TYPE.test(this.up(j))) j = this.to[j] > j ? this.to[j] + 1 : j + 1;
        const c = { name, type: said(this.toks, i, Math.min(j, b), 20).toLowerCase(), must: false };
        t.columns = t.columns.filter((q) => q.name.toLowerCase() !== name.toLowerCase()).concat(c);
        for (; j < b; j++) {
            if (this.are(j, 'NOT NULL')) c.must = true; else if (this.are(j, 'PRIMARY KEY')) { t.keys = [name]; c.must = true; } else if (this.are(j, 'UNIQUE')) t.unique.push([name]); else if (this.are(j, 'REFERENCES')) this.refer(t, [name], j + 1, b);
            if (this.to[j] > j) j = this.to[j];
        }
    }
    refer(t, cols, i, b) { const [to, j] = this.name(i); t.refs.push({ cols, to, at: j < b ? this.names(j)[0] : [] }); }

    alter(t, a, b) {
        a = this.skip(a, 'WITH CHECK', 'WITH NOCHECK');
        if (this.are(a, 'ADD')) {
            const i = this.skip(a + 1, 'COLUMN', 'IF NOT EXISTS');
            if (this.toks[i] && this.toks[i].t === '(') for (const [p, q] of this.items(i + 1, this.to[i])) this.part(t, p, q); else this.part(t, i, b);
        } else if (this.are(a, 'DROP')) {
            if (this.are(a + 1, 'CONSTRAINT') || this.are(a + 1, 'PRIMARY') || this.are(a + 1, 'FOREIGN') || this.are(a + 1, 'INDEX') || this.are(a + 1, 'KEY')) return;
            const n = this.name(this.skip(a + 1, 'COLUMN', 'IF EXISTS'))[0].toLowerCase(), not = (list) => !list.some((c) => c.toLowerCase() === n);
            t.columns = t.columns.filter((c) => c.name.toLowerCase() !== n); t.refs = t.refs.filter((r) => not(r.cols)); t.unique = t.unique.filter(not); t.keys = t.keys.filter((k) => k.toLowerCase() !== n);
        } else if (this.are(a, 'RENAME TO') || this.are(a, 'RENAME AS')) {
            const [name] = this.name(a + 2), was = keyOf(t.name);
            this.tables.delete(was); t.name = name; this.tables.set(keyOf(name), t);
            for (const q of this.tables.values()) { q.reads = q.reads.map((x) => (keyOf(x) === was ? name : x)); for (const r of q.refs) if (keyOf(r.to) === was) r.to = name; }
        } else if (this.are(a, 'RENAME')) {
            const [was, i] = this.name(this.skip(a + 1, 'COLUMN')), [name] = this.name(i + 1), swap = (l) => l.map((c) => (c.toLowerCase() === was.toLowerCase() ? name : c));
            for (const c of t.columns) if (c.name.toLowerCase() === was.toLowerCase()) c.name = name;
            t.keys = swap(t.keys); t.unique = t.unique.map(swap);
            for (const r of t.refs) r.cols = swap(r.cols);
        }
    }
    /** The tables a SELECT reads, but for those it names itself. */
    reads(t, lo, hi) {
        const own = new Set(), seen = new Set();
        for (let i = lo; i < hi; i++) if (this.are(i + 1, 'AS') && this.toks[i + 2] && this.toks[i + 2].t === '(') own.add(bare(this.toks[i].t).toLowerCase());
        for (let i = lo; i < hi; i++) {
            if (!this.are(i, 'FROM') && !this.are(i, 'JOIN')) continue;
            for (let j = i + 1; j < hi;) {
                if (!this.toks[j] || this.toks[j].t === '(' || this.toks[j].k === 'keyword') break;
                const [name, k] = this.name(j);
                if (!own.has(name.toLowerCase())) seen.add(name);
                // FROM a x, b y
                j = k; if (this.are(j, 'AS')) j++; if (this.toks[j] && this.toks[j].k === 'variable') j++;
                if (!this.toks[j] || this.toks[j].t !== ',' || this.are(i, 'JOIN')) break;
                j++;
            }
        }
        t.reads = [...seen];
    }
}

/** A folder for each table: its schema where there are several, or the first word that three or more names share. */
function pathsOf(tables) {
    const schemas = new Set(tables.map((t) => (t.name.includes('.') ? t.name.split('.')[0] : ''))), first = (t) => t.name.split('.').pop().split('_')[0].toLowerCase().replace(/(?<=\w{3})s$/, ''), count = new Map();
    for (const t of tables) count.set(first(t), (count.get(first(t)) || 0) + 1);
    const words = [...count.values()].filter((n) => n >= 3);
    return new Map(tables.map((t) => {
        const name = t.name.replace(/\//g, ' ');
        if (schemas.size > 1) return [t, t.name.includes('.') ? name.replace('.', '/') : name];
        return [t, words.length > 1 && count.get(first(t)) >= 3 ? `${first(t)}/${name}` : name];
    }));
}

/**
 * The tables of a schema as a spec: from SQL text, or a folder whose .sql files are read in the order of
 * their names. Options: `columns` rows of each (keys always, fewer when there are many tables), `views` false
 * leaves those out, `focus` a table with those `depth` keys from it, `within` a schema, `max`, `ignore`.
 */
export function tables(from, { max = 24, edges, columns = 0, views = true, within = '', among = null, focus = null, depth = 1, title, direction = 'right', ignore } = {}) {
    const src = Sources.of(from, { ignore, as: 'schema.sql' }), r = new Reader(), files = src.list(/\.(?:sql|ddl)$/i).filter((p) => !/[._]down\.sql$|(?:^|\/)down\.sql$/i.test(p));
    for (const p of files) r.read(src.text(p), p);
    const all = [...r.tables.values()].filter((t) => views || t.kind === 'table');
    if (!all.length) throw new Error('diagram: no table is made here');
    const path = pathsOf(all), by = new Map([...path].map(([t, id]) => [id, t])), links = [], lost = new Set(), find = (name) => { const t = r.table(name) || all.find((q) => keyOf(q.name).split('.').pop() === keyOf(name).split('.').pop()); return t && path.has(t) ? t : null; };
    const same = (a, b) => a.length === b.length && a.every((c) => b.some((d) => d.toLowerCase() === c.toLowerCase()));
    for (const t of all) {
        for (const f of t.refs) {
            const to = find(f.to);
            if (!to) { lost.add(f.to); continue; }
            const cols = t.columns.filter((c) => f.cols.some((n) => n.toLowerCase() === c.name.toLowerCase())), one = same(f.cols, t.keys) || t.unique.some((u) => same(u, f.cols)), key = f.at[0] || to.keys[0];
            links.push({ from: path.get(t), to: path.get(to), kind: 'key', col: f.cols[0], key, many: !one, must: cols.length > 0 && cols.every((c) => c.must || same([c.name], t.keys)) });
        }
        for (const name of t.reads) { const to = find(name); if (to && to !== t) links.push({ from: path.get(t), to: path.get(to), kind: 'reads', soft: true }); }
    }
    let items = [...by.keys()], use = links, keep = [];
    if (focus) { keep = named(items, focus, 'table').slice(0, 1); const got = near(keep, links, depth); items = items.filter((i) => got.has(i)); use = links.filter((l) => got.has(l.from) && got.has(l.to)); }
    const c = clip(items, use, { max, ...(edges ? { edges } : {}), within, among, keep, hubs: false, nest: 1, trunk: 0 }), shown = c.cells.filter((q) => !q.folder && !q.rest).length, rows = columns || (shown <= 8 ? 14 : shown <= 14 ? 9 : 5), seen = new Map(), notes = [...src.notes];
    const list = (t) => {
        const isKey = (q) => t.keys.some((k) => k.toLowerCase() === q.name.toLowerCase()), isRef = (q) => t.refs.some((f) => f.cols.some((k) => k.toLowerCase() === q.name.toLowerCase())), must = t.columns.filter((q) => isKey(q) || isRef(q));
        // An index's or a key's columns first of all, and then as many of the others as there is room for.
        const room = Math.max(0, rows - must.length), some = new Set([...must, ...t.columns.filter((q) => !must.includes(q)).slice(0, room)]), out = t.columns.filter((q) => some.has(q)).map((q) => ({ name: q.name, type: q.type, key: [isKey(q) ? 'pk' : '', isRef(q) ? 'fk' : ''].filter(Boolean).join(' ') }));
        const over = t.columns.length - out.length;
        if (over > 0) out.push({ id: '…', cells: [`and ${over} more`] });
        return out;
    };
    if (lost.size) notes.push(`${many(lost.size, ['table is', 'tables are'])} referred to and not made here: ${[...lost].slice(0, 6).join(', ')}.`);
    const spec = specOf(c, {
        type: 'entity', direction, focus: keep, notes, noun: ['table', 'tables'], title: title ?? `${src.name ? `${src.name}: ` : ''}${focus ? `tables round ${by.get(keep[0]).name}` : many(all.length, ['table', 'tables'])}${within ? ` in ${within}` : ''}`,
        node: (q) => { const t = by.get(q.path), l = list(t); seen.set(q.id, new Set(l.map((x) => (x.name || '').toLowerCase()))); return { label: t.name, tone: t.kind === 'view' ? 'teal' : 'blue', detail: t.kind === 'view' ? 'view' : '', rows: l }; },
        facts: { tables: all.map((t) => ({ id: path.get(t), name: t.name, kind: t.kind, file: t.file, line: t.line, columns: t.columns.length, keys: t.keys, refs: t.refs })), links: links.map(({ from: a, to: b, kind }) => ({ from: a, to: b, kind })) },
    });
    // Between two tables that are seen each key has a line of its own, from its column to the one it means.
    const single = (e) => by.has(e.from) && by.has(e.to), kept = new Set(spec.edges.map((e) => `${e.from}\n${e.to}`));
    spec.edges = spec.edges.filter((e) => !single(e) || e.line === 'dashed').map((e) => (e.line === 'dashed' ? { ...e, head: 'open', width: undefined } : e));
    for (const l of use) {
        const self = l.from === l.to;
        if (l.kind !== 'key' || !(self || kept.has(`${l.from}\n${l.to}`)) || !seen.has(l.from) || !seen.has(l.to)) continue;
        const ends = { tail: l.many ? 'any' : 'maybe', head: l.must ? 'one' : 'maybe' };
        if (self) { spec.edges.push({ from: l.from, to: l.to, ...ends }); continue; }
        spec.edges.push({ from: l.from, to: l.to, ...ends,...(seen.get(l.from).has(l.col.toLowerCase()) ? { fromPort: l.col } : {}), ...(l.key && seen.get(l.to).has(l.key.toLowerCase()) ? { toPort: l.key } : {}) });
    }
    return spec;
}
