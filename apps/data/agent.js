// apps/data/agent.js — the open page as `data`, for whoever drives it from
// outside (bro-ctl eval, a test). Every step it takes is written into the program
// on the page, where a person reads the same thing; every answer is text or plain
// data, and comes when the work is done.
//
//   data.describe()                                       what there is, with keys between tables
//   data.describe('orders')                               one table: columns, faults, first rows
//   data.step('Paid', 'orders', (t) => t.filter('status == "paid"'))
//   data.step('Named', 'Paid', 'customers', (t, c) => t.join(c, { on: 'customer_id', how: 'left' }))
//   data.check()                                          what may be wrong now
//   data.figure('Sales by city', 'Named', { x: 'amount', y: 'city', mark: 'bar' })
//   data.compare('Do the cities differ?', 'Named', 'amount ~ city')      a sentence, then its grounds
//   data.related('What goes with the amount', 'Named', 'amount')
//   data.rows('Named', 20)                               rows as objects

import { line as findingText } from './checks.js';

export function agentOf(desk, { write, code, scan, append, nameFor, namesIn, quote }) {
    const { data } = desk;
    /** The variable a table goes by in the program. */
    const variable = (what) => { const i = data.item(what); if (!i.variable) throw new Error(`data: "${i.name}" has no variable in the program; write const name = data.${i.kind === 'source' ? 'open' : 'step'}(...)`); return i.variable; };
    // What fails is taken back, so that the program always runs.
    const put = (text, name) => {
        const before = code();
        write(append(before, text), { name, now: true });
        if (data.error) { const e = data.error; write(before, { now: true }); throw new Error(`data: ${e.message}`); }
    };
    const said = (name) => {
        const i = data.item(name), found = data.check(i.name).filter((f) => f.level === 'high');
        return [i.effect.text, ...found.map(findingText), i.table.text(5)].join('\n');
    };
    // A question the data do not fit is taken back too, and thrown with the reason.
    const ask = (kind, title, table, rest) => {
        const before = code();
        put(`data.${kind}(${[quote(title), variable(table), ...rest.filter((x) => x !== undefined).map((x) => (typeof x === 'string' ? quote(x) : JSON.stringify(x)))].join(', ')});`);
        const { answer } = data.figures[data.figures.length - 1];
        if (answer.refused) { write(before, { now: true }); throw new Error(`data: not answered: ${answer.refused}`); }
        return answer.text;
    };
    return {
        /** Opens a file, or several as one; answers with what is in it. */
        open(path, options = {}) {
            const first = String([].concat(path)[0]).split(/[\\/]/).pop().replace(/\.gz$/i, '').replace(/\.[^.]+$/, ''), v = nameFor(options.name || first.replace(/[*?]/g, ''), namesIn(scan(code()))), given = Object.keys(options).length ? `, ${JSON.stringify(options)}` : '';
            put(`const ${v} = data.open(${Array.isArray(path) ? `[${path.map(quote).join(', ')}]` : quote(path)}${given});`);
            return data.describe(v);
        },
        /** A step on tables named by their names or variables; answers with what it did. */
        step(name, ...rest) {
            const fn = rest.pop();
            if (typeof fn !== 'function' || !rest.length) throw new Error('data: step(name, table, ..., (t, ...) => t.filter(...))');
            const v = nameFor(name, namesIn(scan(code())));
            put(`const ${v} = data.step(${quote(name)}, ${rest.map(variable).join(', ')}, ${fn.toString()});`, name);
            return said(name);
        },
        /** A figure; answers with what it shows and what is wrong with it. */
        figure(title, table, spec) {
            put(`data.figure(${quote(title)}, ${variable(table)}, ${JSON.stringify(spec)});`);
            const { fig } = data.figures[data.figures.length - 1];
            return `${fig.describe().text}\n${fig.check().text}`;
        },
        /** Whether a number or a kind differs between groups: `data.compare('By city', 'Named', 'amount ~ city')`; the plain sentence first. */
        compare: (title, table, formula, options) => ask('compare', title, table, [formula, options]),
        /** What goes with a column, or without one which columns go together. */
        related: (title, table, target, options) => ask('related', title, table, [target ?? (options ? null : undefined), options]),
        /** One column by others: 'amount ~ pieces + city', with '+ (1 | customer_id)' where several rows are of one. */
        model: (title, table, formula, options) => ask('model', title, table, [formula, options]),
        accept(where, kind, why) { put(`data.accept(${quote(where)}, ${quote(kind)}, ${quote(why)});`); return data.check().text; },
        /** Any statements; answers as describe() does. */
        write(text) { put(text); return data.describe(); },
        describe: (what, options) => (what === undefined ? data.describe() : data.describe(what, options)),
        check: (...names) => data.check(...names).text,
        rows: (name, n = 20) => data.table(name).rows(n),
        table: (name) => data.table(name),
        keys: () => data.keys,
        export: (name, path, options) => { const { path: to, beside } = data.export(name, path, options); return beside ? `${to}, and how it was made in ${beside}` : to; },
        /** The whole program; setting it runs it. */
        get program() { return code(); },
        set program(text) { write(text, { now: true }); },
    };
}
