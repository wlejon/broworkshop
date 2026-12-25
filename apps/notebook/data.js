// data.js: cells of data. The cell holds a table (CSV, with commas, semicolons or
// tabs), names a file beside the notebook, or goes on from another table a line at a
// time:
//
//     file measurements.csv          from cases
//                                    filter day > 3
//                                    derive growth = cases / lag
//                                    group region: total = sum(cases)
//                                    sort total desc
//                                    take 10
//                                    tidy        (one spelling for each word, odd dates read)

import { Frame, frame, loadTable, parseTable } from '/lib/frame/index.js';
import { oneWay } from '/lib/frame/oneway.js';
import { CellError } from './cells.js';

const FROM = /^from\s+([A-Za-z_$][\w$]*)\s*$/, FILE = /^file\s+(\S.*?)\s*$/;

const lines = (source) => source.split('\n').map((text, i) => ({ text: text.trim(), line: i + 1 })).filter((l) => l.text);

/** The table a cell goes on from, as its only use. */
export function dataNames(source, name) {
    const [first] = lines(source), from = first && FROM.exec(first.text), join = lines(source).map((l) => /^join\s+([A-Za-z_$][\w$]*)/.exec(l.text)).filter(Boolean).map((m) => m[1]);
    return { defines: name ? [name] : [], uses: from ? [...new Set([from[1], ...join])] : [] };
}

/** "a = f(x), b = g(y)" as { a: 'f(x)', b: 'g(y)' }. */
function named(text, line) {
    const out = {};
    let depth = 0, from = 0;
    const parts = [];
    for (let i = 0; i <= text.length; i++) {
        if ('([{'.includes(text[i] || ' ')) depth++; else if (')]}'.includes(text[i] || ' ')) depth--;
        if (i === text.length || (text[i] === ',' && !depth)) { parts.push(text.slice(from, i)); from = i + 1; }
    }
    for (const p of parts) { const m = /^\s*`?([^=`]+?)`?\s*=(?!=)\s*([\s\S]+?)\s*$/.exec(p); if (!m) throw new CellError(`"${p.trim()}" should be: name = expression`, line); out[m[1]] = m[2]; }
    return out;
}
const words = (text) => text.split(',').map((w) => w.trim()).filter(Boolean);

const VERBS = {
    tidy: (t) => oneWay(t).table,
    filter: (t, rest) => t.filter(rest),
    derive: (t, rest, line) => t.derive(named(rest, line)),
    window: (t, rest, line) => { const m = /^(.*?)(?:\s+order\s+(.+))?$/.exec(rest); return t.window(named(m[1], line), m[2] ? { order: m[2] } : {}); },
    group: (t, rest, line) => { const at = rest.indexOf(':'); if (at < 0) throw new CellError('written: group region: total = sum(cases)', line); return t.groupBy(...words(rest.slice(0, at))).agg(named(rest.slice(at + 1), line)); },
    sort: (t, rest) => t.sort(...words(rest)),
    select: (t, rest) => t.select(...words(rest)),
    drop: (t, rest) => t.drop(...words(rest)),
    take: (t, rest, line) => { const n = Number(rest); if (!(n >= 0)) throw new CellError('take how many rows?', line); return t.head(n); },
    join: (t, rest, line, scope) => { const m = /^([A-Za-z_$][\w$]*)\s+on\s+(.+)$/.exec(rest); if (!m) throw new CellError('written: join other on key', line); const on = words(m[2]); return t.join(tableOf(scope, m[1], line), { on: on.length === 1 ? on[0] : on, how: 'left' }); },
};

function tableOf(scope, name, line) {
    const v = scope.get(name);
    if (v === undefined) throw new CellError(`no cell gives ${name}`, line);
    if (v instanceof Frame) return v;
    try { return frame(v); } catch { throw new CellError(`${name} is no table`, line); }
}

/** The table a cell stands for. `folder` is where the notebook is, for files named beside it. */
export async function runData(source, scope, folder) {
    const list = lines(source);
    if (!list.length) throw new CellError('a table goes here: names in the first line, a row in each line after it');
    const file = FILE.exec(list[0].text), from = FROM.exec(list[0].text);
    if (from) {
        let t = tableOf(scope, from[1], list[0].line);
        for (const { text, line } of list.slice(1)) {
            const [, verb, rest] = /^(\S+)\s*([\s\S]*)$/.exec(text);
            if (!VERBS[verb]) throw new CellError(`"${verb}" is no step: there are ${Object.keys(VERBS).join(', ')}`, line);
            // Each line is worked out here, so that what is wrong is said with its line.
            try { t = frame(VERBS[verb](t, rest, line, scope)).table(); } catch (error) { if (error instanceof CellError) throw error; throw new CellError(error.message, line); }
        }
        return t.table();
    }
    if (file && list.length === 1) {
        const path = require('path');
        if (!folder && !path.isAbsolute(file[1])) throw new CellError('save the notebook first: files are looked for beside it');
        try { return await loadTable(path.resolve(folder || '.', file[1])); } catch (error) { throw new CellError(`${file[1]} could not be read: ${error.message}`, 1); }
    }
    return parseTable(`${list.map((l) => l.text).join('\n')}\n`, { format: 'csv' });
}
