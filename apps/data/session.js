// apps/data/session.js — the `data` of a program: opens tables, does steps on
// them, draws figures, says what it has and what may be wrong. The program's text
// is the truth: running it again gives everything there is, and only what changed
// is done again.
//
//   import { Data } from '/app/session.js';
//   const data = new Data();
//   const orders = data.open('orders.csv'), cities = data.open('cities.csv');
//   const paid = data.step('Paid', orders, (t) => t.filter('status == "paid"'));
//   const named = data.step('With the city', paid, cities, (t, c) => t.join(c, { on: 'city_id', how: 'left' }));
//   console.log(data.describe()); console.log(data.check().text);
//   data.export('With the city', 'named.parquet');       // and named.parquet.provenance.json

import * as stats from '/lib/frame/index.js';
import { figure, marks, transform } from '/lib/figure/index.js';
import { workerClient } from '/lib/kit/worker-rpc.js';
import { compare, mixed, Refusal, regress, related } from '/lib/stats/index.js';
import { percent, plural, profileOf, keyText, say } from './about.js';
import { checkAll, keysAmong } from './checks.js';
import { effectOf } from './effect.js';
import { exportTable } from './provenance.js';
import { append, instrument, scan } from './scan.js';
import { baseName, expand, openSource, stamp, unpackTable } from '/lib/frame/open.js';

const { Query, Table, call, col, frame, literal, when } = stats, isFrame = (x) => x instanceof Table || x instanceof Query;
/** From here on work is taken off the page when there is someone to wait for it. */
const LARGE_FILE = 3e6, LARGE_TABLE = 200000;

/** Thrown through a program that has to wait; it is run again when the answer is there. */
class Waiting extends Error { constructor(what, promise) { super(`waiting for ${what}`); this.what = what; this.promise = promise; } }

export class Data {
    /**
     * `root` is where paths begin that do not say; `files` a Map of texts or bytes
     * that stand for files; `look` the theme and size of figures that name none.
     */
    constructor({ root = '', files = null, look = {} } = {}) {
        this.root = root; this.files = files; this.look = look;
        this.cache = new Map(); this.turn = 0; this.away = false; this.reader = null; this.code = '';
        this.begin_('');
    }
    begin_(code) {
        this.code = code; this.program = scan(code);
        /** Sources and steps in the order they were made; figures, answers and notes; what is accepted; the fault that stopped the program. */
        this.items = []; this.figures = []; this.accepted = []; this.error = null; this.waiting = null;
        this.here = -1; this.reached = -1; this.used = new Set(); this.keys_ = null; this.running = false;
    }
    /** Which call of the program comes next (scan.js writes it in). */
    at_(i) { this.here = this.reached = i; return this; }
    called_() { const c = this.running ? this.program.calls[this.here] : null; this.here = -1; return c || null; }
    place_(c) { return c ? { call: this.program.calls.indexOf(c), line: c.line, note: c.note, variable: c.variable } : { call: -1, line: null, note: '', variable: null }; }
    add_(item) { this.items.push(item); this.keys_ = null; return item.table; }
    item(what) {
        const i = typeof what === 'string' ? this.items.find((x) => x.name === what) || this.items.find((x) => x.variable === what) : this.items.find((x) => x.table === what);
        if (!i) throw new Error(`data: no table ${typeof what === 'string' ? `"${what}"` : 'like this one'}; there are ${this.items.map((x) => x.name).join(', ') || 'none yet'}`);
        return i;
    }
    /** A source's or step's table by its name, or by its variable in the program. */
    table(name) { return this.item(name).table; }

    // --- what a program calls -------------------------------------------------------------------------

    /**
     * Opens a file, several ('sales-*.csv', or a list) as one, or takes rows as they are.
     * Options: `name`, `sheet`, `header`, `layer`, `file` (lib/frame/open.js), and those of lib/frame's reading (`types`, `dayFirst`, ...).
     */
    open(source, { name, ...options } = {}) {
        const c = this.called_(), named = typeof source === 'string' || (Array.isArray(source) && typeof source[0] === 'string'), where = { root: this.root, files: this.files };
        const first = named ? baseName([].concat(source)[0]).replace(/\.gz$/i, '').replace(/\.[^.]+$/, '').replace(/[*?]+/g, '').replace(/^[-_ ]+|[-_ ]+$/g, '') || 'files' : 'rows';
        let title = name || first;
        for (let k = 2; !name && this.items.some((x) => x.name === title); k++) title = `${first} ${k}`;
        this.free_(title);
        // A file that was changed is another one.
        const stamps = named ? [].concat(source).flatMap((p) => expand(p, where)).map((p) => stamp(p, where)) : null, key = named ? `open ${JSON.stringify([source, options, stamps])}` : c && !c.loose && !c.deps.length ? `open ${c.key}` : null;
        const size = stamps ? stamps.reduce((s, f) => s + f.size, 0) : 0, virtual = named && stamps.some((f) => this.files && this.files.has(f.path));
        const held = this.hold_(key, () => {
            if (this.away && size > LARGE_FILE && !virtual) return { wait: this.readAway_(source, options), what: title };
            return { table: openSource(source, options, where) };
        });
        return this.add_(Object.assign(held.item || (held.item = { effect: effectOf([], held.table) }), { kind: 'source', name: title, table: held.table, inputs: [], ms: held.ms, code: c ? this.program.code.slice(c.at, c.end) : '', source: named ? source : null, ...this.place_(c) }));
    }

    /**
     * One step: `data.step('Paid orders', orders, (t) => t.filter('status == "paid"'))`. Before
     * the function stand the tables it works on, which it is given in that order;
     * it answers with a table or a query. The first is the one the step's effect is told against.
     */
    step(name, ...rest) {
        const c = this.called_(), fn = rest.pop();
        if (typeof name !== 'string') throw new Error('data: a step begins with its name: data.step(\'Paid orders\', orders, (t) => ...)');
        if (typeof fn !== 'function') throw new Error(`data: the step "${name}" has to end with a function that makes its table: (t) => t.filter(...)`);
        this.free_(name);
        const inputs = rest.map((t) => { const i = this.items.find((x) => x.table === t); if (i) return i; if (!isFrame(t)) throw new Error(`data: the step "${name}" was given something that is no table; its tables come from data.open or data.step`); return { name: 'a table made in the code', kind: 'made', table: t.table(), inputs: [] }; });
        // Tables a step uses without being given them are still what it is made from.
        if (c) for (const d of c.deps) { const i = this.items.find((x) => x.call === d); if (i && !inputs.includes(i)) inputs.push(i); }
        const tables = inputs.map((i) => i.table), code = c ? this.program.code.slice(c.at, c.end) : fn.toString(), rows = tables.reduce((s, t) => s + t.rowCount, 0);
        // Where the text does not tell what a step uses, it may be any table before it.
        const stamps = c ? this.stamps_(c.loose ? [...inputs, ...this.items] : inputs) : null, held = this.hold_(stamps !== null ? `step ${c.key} ${stamps}` : null, () => {
            const made = fn(...tables.slice(0, rest.length));
            if (made === undefined) throw new Error('the function gives nothing back: leave the braces out, or write `return`');
            if (made && typeof made.agg === 'function' && !isFrame(made)) throw new Error('groupBy(...) needs an .agg({ ... }) after it');
            // Without a key the answer could not be found again.
            if (this.away && stamps !== null && rows >= LARGE_TABLE && made instanceof Query) return { wait: made.collect(), what: name };
            return { table: frame(made).table() };
        }, name);
        // A step that hands on its input is still a table of its own.
        if (tables.includes(held.table)) held.table = new Table(held.table.columns, held.table.rowCount, held.table.notes);
        return this.add_(Object.assign(held.item || (held.item = { effect: effectOf(tables, held.table, fn.toString()) }), { kind: 'step', name, table: held.table, inputs, ms: held.ms, code, ...this.place_(c) }));
    }
    free_(name) { if (this.items.some((x) => x.name === name)) throw new Error(`data: there is a table named "${name}" already; every source and step needs its own name`); }
    /** Tables as a text that is the same for the same ones; null when one was made in the code. */
    stamps_(inputs) { const all = inputs.map((i) => (i.kind === 'made' ? null : this.serial_(i.table))); return all.includes(null) ? null : all.join('.'); }
    serial_(t) { this.serials ||= new WeakMap(); if (!this.serials.has(t)) { this.count = (this.count || 0) + 1; this.serials.set(t, this.count); } return this.serials.get(t); }

    /** What `make` gives, kept under a key as long as programs ask for it. */
    hold_(key, make, name) {
        // In a loop one call makes several tables, each time the program runs in the same order.
        while (key && this.used.has(key)) key += ' again';
        let held = key && this.cache.get(key);
        if (key) this.used.add(key);
        if (!held) {
            const t0 = performance.now();
            try {
                const r = make();
                if (r.wait) {
                    // The answer, good or bad, is there when the program comes by again.
                    const promise = r.wait.then((t) => { this.cache.set(key, { table: t, ms: performance.now() - t0 }); }, (error) => { this.cache.set(key, { error }); });
                    throw (this.waiting = new Waiting(r.what, promise));
                }
                held = { table: r.table, ms: performance.now() - t0 };
            } catch (e) { if (e instanceof Waiting) throw e; held = { error: e }; }
            if (key && !held.error) this.cache.set(key, held);
        }
        if (held.error) { if (key) this.cache.delete(key); const m = String((held.error && held.error.message) || held.error); throw new Error(name ? `the step "${name}": ${m.replace(/^frame: /, '')}` : m); }
        return held;
    }

    /** Opens a file in a worker; on this thread when there is none, or it could not. */
    async readAway_(source, options) {
        try {
            this.reader ||= workerClient(new URL('./worker.js', import.meta.url), { type: 'module' });
            return unpackTable(await this.reader.request({ type: 'open', source, options, root: this.root }));
        } catch { return openSource(source, options, { root: this.root, files: this.files }); }
    }

    /** A figure of a table, with a spec of lib/figure: `data.figure('Sales by month', byMonth, { x: 'month', y: 'sales' })`. */
    figure(title, table, spec) {
        const c = this.called_();
        if (typeof title !== 'string') throw new Error('data: a figure begins with its title: data.figure(\'Sales by month\', table, { x, y })');
        const whole = spec === undefined && table && (table.marks || table.panels), fig = whole ? figure({ title, ...this.look, ...table }) : figure(table, { title, ...this.look, ...spec }), of = whole ? null : this.items.find((x) => x.table === table) || null;
        this.figures.push({ title, fig, of, code: c ? this.program.code.slice(c.at, c.end) : '', ...this.place_(c) });
        return fig;
    }

    // Questions of a table, answered by lib/stats in a sentence, with a figure and what to doubt. One that the
    // data do not fit stands among the results with the reason, and the program goes on.

    /** Whether a number or a kind differs between groups: `data.compare('Do the beds differ?', heights, 'week8 ~ bed', { pair, test })`. */
    compare(title, table, formula, options = {}) { return this.ask_(title, table, ['compare', formula, options], (t) => compare(t, formula, options)); }
    /** What goes with a column: `data.related('What goes with the amount', sales, 'amount')`; without one, which columns go together. */
    related(title, table, target = null, options = {}) { return this.ask_(title, table, ['related', target, options], (t) => related(t, { ...options, target })); }
    /** One column by others: `data.model('What makes the price', homes, 'price ~ area + city')`; with `+ (1 | person)` where several rows are of one. */
    model(title, table, formula, options = {}) { return this.ask_(title, table, ['model', formula, options], (t) => (/\([^()|]*\|[^()|]*\)/.test(formula) ? mixed : regress)(t, formula, options)); }
    ask_(title, table, what, make) {
        const c = this.called_(), [kind] = what;
        if (typeof title !== 'string') throw new Error(`data: ${kind} begins with its title: data.${kind}('...', table, '${kind === 'related' ? 'column' : 'value ~ group'}')`);
        if (!isFrame(table)) throw new Error(`data: ${kind} "${title}" was given something that is no table; its tables come from data.open or data.step`);
        // A table never changes, so what was asked of it once holds as long as it is there.
        this.answers ||= new WeakMap();
        if (!this.answers.has(table)) this.answers.set(table, new Map());
        const known = this.answers.get(table), key = JSON.stringify(what);
        let answer = known.get(key);
        if (!answer) {
            try { answer = make(table.table()); } catch (e) { if (!(e instanceof Refusal)) throw e; const sentence = `Not answered: ${e.why}.`; answer = { refused: e.why, sentence, text: sentence }; }
            known.set(key, answer);
        }
        this.figures.push({ title, fig: answer.refused ? null : answer.figure({ title, ...this.look }), answer, of: this.items.find((x) => x.table === table) || null, code: c ? this.program.code.slice(c.at, c.end) : '', ...this.place_(c) });
        return answer;
    }

    /** What may be wrong (checks.js), of everything or of the tables named: a list with `ok` and `text`. */
    check(...names) { this.called_(); return checkAll(this.items, { accepted: this.accepted, only: names.length ? names.flat().map((n) => this.item(n).name) : null }); }

    /** Says that a finding is known and why it may stand: `data.accept('orders.amount', 'outliers', 'two wholesale orders, checked')`. */
    accept(where, kind, why) {
        this.called_();
        if (!why || typeof why !== 'string') throw new Error(`data: accept('${where}', '${kind}', why): say why it may stand`);
        const whole = this.items.find((x) => x.name === where || x.variable === where), own = whole || this.items.find((x) => where.startsWith(`${x.name}.`) || (x.variable && where.startsWith(`${x.variable}.`)));
        if (!own) throw new Error(`data: accept: no table for "${where}"; write 'table' or 'table.column'`);
        this.accepted.push({ where: own.name, column: whole ? null : where.slice(where.startsWith(`${own.name}.`) ? own.name.length + 1 : own.variable.length + 1), kind, why });
    }
    /** A line of text among the results. */
    note(text) { const c = this.called_(); this.figures.push({ title: String(text), fig: null, of: null, code: '', ...this.place_(c) }); }

    // --- running a program ------------------------------------------------------------------------------

    execute_() {
        const scope = { ...marks, transform, stats, col, when, literal, call, frame, data: this }, names = Object.keys(scope);
        this.running = true;
        // The block lets a program name its own variables as the marks are named.
        try { new Function(...names, `"use strict"; {${instrument(this.program)}\n}`)(...names.map((k) => scope[k])); } catch (e) {
            if (!(e instanceof Waiting) && !this.waiting) { const c = this.program.calls[this.reached], bad = e instanceof SyntaxError; this.error = { message: String((e && e.message) || e).replace(/^(frame|data|figure|stats): /, ''), line: bad || !c ? null : c.line, call: bad ? -1 : this.reached }; }
        }
        this.running = false; this.here = -1;
    }
    end_() { for (const k of this.cache.keys()) if (!this.used.has(k) && !(this.usedBefore && this.usedBefore.has(k))) this.cache.delete(k); this.usedBefore = this.used; }

    /** Runs a program from its beginning; what stopped it is in `error`. */
    run(code = this.code) { this.turn++; this.away = false; this.begin_(code); this.execute_(); this.end_(); return this; }
    /** The same with more code at its end. */
    add(code) { return this.run(append(this.code, code)); }
    /**
     * Runs a program with large files read and large tables worked on away from the page.
     * `told(what)` hears what is waited for. False when another run came in between.
     */
    async play(code = this.code, told = () => {}) {
        const turn = ++this.turn;
        for (;;) {
            this.away = true; this.begin_(code); this.execute_(); this.away = false;
            if (!this.waiting) break;
            told(this.waiting.what);
            await this.waiting.promise;
            if (turn !== this.turn) return false;
        }
        this.end_();
        return true;
    }
    close() { this.turn++; if (this.reader) this.reader.terminate(); this.reader = null; }

    // --- in words ------------------------------------------------------------------------------------------

    /** Columns that lead from one source to another (about.js). */
    get keys() { return this.keys_ || (this.keys_ = keysAmong(this.items.filter((x) => x.kind === 'source'))); }

    /** Everything there is, in words; or one table with its columns, its first rows and how it was made. */
    describe(what, { rows = 5 } = {}) {
        this.called_();
        if (what !== undefined) return this.describeOne_(this.item(what), rows);
        const out = [];
        if (this.error) out.push(`STOPPED${this.error.line ? ` at line ${this.error.line}` : ''}: ${this.error.message}`);
        for (const i of this.items) {
            const names = i.table.schema.map((c) => `${c.name} ${c.type}`), from = i.kind === 'source' ? (i.source ? [].concat(i.source).join(', ') : 'rows given') : i.inputs.map((x) => x.name).join(' + ');
            out.push(`${i.name} (${i.kind === 'source' ? 'from' : 'step on'} ${from})${i.variable && i.variable !== i.name ? `, variable ${i.variable}` : ''}: ${i.effect.text.split('\n').join('; ')}${i.kind === 'source' ? `: ${names.slice(0, 24).join(', ')}${names.length > 24 ? `, and ${names.length - 24} more` : ''}` : ''}`);
        }
        for (const f of this.figures) out.push(f.answer ? `${f.title}${f.of ? ` (${f.of.name})` : ''}: ${f.answer.sentence}` : f.fig ? `figure "${f.title}"${f.of ? ` of ${f.of.name}` : ''}: ${f.fig.describe().short || ''}` : `note: ${f.title}`);
        for (const k of this.keys) out.push(keyText(k));
        const found = this.check(), high = found.filter((f) => f.level === 'high').length;
        out.push(found.length ? `${plural(high, 'grave finding')} and ${plural(found.length - high, 'other')}: data.check().text` : 'nothing found to look into');
        return out.join('\n');
    }
    describeOne_(i, rows) {
        const p = profileOf(i.table), files = i.table.notes.files || [];
        return [
            `${i.name}: ${i.kind === 'source' ? files.map((f) => `${f.path} (${say(f.size)} bytes)`).join(', ') || 'rows given' : `a step on ${i.inputs.map((x) => x.name).join(' and ')}`}${i.note ? `. ${i.note}` : ''}`,
            i.kind === 'step' ? i.effect.text : '', i.kind === 'step' ? i.code : '',
            p.sampled ? `of a sample of ${say(p.sampled)} from ${say(i.table.rowCount)} rows (${percent(p.sampled, i.table.rowCount)}):` : '',
            p.text, ...this.keys.filter((k) => k.from.name === i.name || k.to.name === i.name).map(keyText), i.table.text(rows),
        ].filter(Boolean).join('\n');
    }

    /** Writes a table as its path's ending says, with how it was made beside it (provenance.js): `{ path, beside, provenance }`. */
    export(what, path, options) { return exportTable(this, this.item(what), path, options); }
}
