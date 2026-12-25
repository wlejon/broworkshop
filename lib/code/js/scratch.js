// scratch.js — a piece of a JavaScript file made into a program of its own that says what its
// lines held: the piece, what it needs of the rest of the file, and looks at its values.
//
//   const p = prepare(text, { from, to });          // { code, places, taken, lost }
//   const files = await gather(file, p.code, { ... });   // with all that it imports, to be written and run
//   const r = readRun(stdout, stderr, { ... });     // { events, error }
//
// The code has every line where the file has it, so that an error's line is the file's.

import { isFunction, parse, walk } from './parse.js';
import { folderOf, normal, relativeSource } from './project.js';
import { analyse, declared } from './scope.js';

const LOOK = '__look', SAY = '__say', END = '__lookEnd';
const blank = (text) => text.replace(/[^\n]/g, ' ');
const tidy = (text, most = 40) => { const t = text.trim().replace(/\s+/g, ' '); return t.length > most ? `${t.slice(0, most - 3)}...` : t; };
const isConsole = (n) => n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && !n.callee.computed && !n.callee.outer && n.callee.object.type === 'Identifier' && n.callee.object.name === 'console' && /^(?:log|info|warn|error|debug)$/.test(n.callee.property.name);
const made = (n) => isFunction(n) || n.type === 'ClassExpression';

/**
 * { code, places, taken, lost, alone }: `places` by id has { line, kind, name }, `kind` 'value', 'does' (a statement) or 'said'.
 * `taken` are names of the file that came along with their declarations; what the file does to them elsewhere did not.
 * `lost` are names that only exist inside the function that the piece is in: `given` ({ name: expression }) says what they are.
 * Without `from` and `to` all of the text runs. `look` is where look.js is imported from, `mark` what its lines begin with.
 * `alone` says why the rest of the file could not be read. Throws a ParseError where the piece is no JavaScript.
 * `into`, [start, end] of a function outside of the piece, has that looked into as well: places of kind 'enters' with what it was given, and 'step'
 * for a statement, which tells also what gives nothing.
 */
export function prepare(text, { from = 0, to = text.length, given = {}, look = './look.js', mark = '@', into = null } = {}) {
    const first = text.startsWith('#!') ? text.split('\n', 1)[0].length : 0;
    from = Math.max(from, first);
    while (from < to && /\s/.test(text[from])) from++;
    while (to > from && /\s/.test(text[to - 1])) to--;
    const whole = !text.slice(first, from).trim() && !text.slice(to).trim(), edits = [], places = [], piece = text.slice(from, to);
    let m = null, alone = '';
    try { m = analyse(text); } catch (e) { if (whole && !/^\s*\{/.test(piece)) throw e; alone = e.message; }

    // { a: 1 } alone is meant as an object, though a file would have it as a block.
    let tree = null, value = false;
    if (piece[0] === '{') try { parse(`(${piece}\n)`); value = true; } catch { /* a block */ }
    if (!value) try { tree = parse(piece); } catch (e) {
        const above = text.slice(0, from).split('\n').length - 1;
        throw Object.assign(e, { pos: e.pos + from, line: e.line + above, message: e.message.replace(/^line \d+/, `line ${e.line + above}`) });
    }

    const lineAt = (() => { let line = 1, at = 0; return (pos) => { if (pos < at) { line = 1; at = 0; } for (; at < pos; at++) if (text[at] === '\n') line++; return line; }; })();
    let own = true, does = 'does';
    const put = (a, b, next, order = 1) => edits.push({ from: a, to: b, text: next, order, own });
    const wrap = (a, b, kind, name, tail = '') => { put(a, a, ` ${LOOK}(${places.length},(`); put(b, b, `${tail}))`, 0); places.push({ line: lineAt(a), kind, name: tidy(name) }); };
    // Looks at what is in a tree of a text that begins at `from`.
    const inspect = (root, from) => {
        const at = (n) => (n.outer ? n.outer[0] : n.start) + from, end = (n) => (n.outer ? n.outer[1] : n.end) + from, src = (n) => text.slice(n.start + from, n.end + from);
        const before = (n) => (text[n.end - 1 + from] === ';' ? n.end - 1 : n.end) + from, heads = new Set();
        walk(root, (n) => {
            switch (n.type) {
                case 'ExpressionStatement': {
                    const e = n.expression;
                    if (isConsole(e) || (e.type === 'AssignmentExpression' && made(e.right))) break;
                    if (e.type === 'UpdateExpression') { if (e.argument.type === 'Identifier') wrap(n.start + from, before(n), 'value', e.argument.name, `,${e.argument.name}`); break; }
                    if (e.type === 'AssignmentExpression') wrap(n.start + from, before(n), 'value', src(e.left)); else wrap(n.start + from, before(n), does, text.slice(n.start + from, before(n)));
                    break;
                }
                case 'ForStatement': if (n.init) heads.add(n.init); break;
                case 'VariableDeclaration': if (!heads.has(n)) for (const d of n.declarations) if (d.init && !made(d.init)) wrap(at(d.init), end(d.init), 'value', src(d.id)); break;
                case 'ReturnStatement': if (n.argument && !made(n.argument)) wrap(n.start + from + 6, before(n), 'value', 'return'); break;
                case 'IfStatement': if (n.test.type !== 'SequenceExpression') wrap(at(n.test), end(n.test), 'value', 'if'); break;
                case 'ForOfStatement':
                    if (n.body.type === 'BlockStatement' && n.left.type === 'VariableDeclaration' && n.left.declarations[0].id.type === 'Identifier') {
                        const { name } = n.left.declarations[0].id, pos = n.body.start + from + 1;
                        put(pos, pos, ` ${LOOK}(${places.length},${name});`);
                        places.push({ line: lineAt(n.start + from), kind: 'value', name });
                    }
                    break;
                case 'CallExpression':
                    if (isConsole(n)) { put(n.callee.start + from, n.callee.end + from, `${SAY}(${places.length})`); places.push({ line: lineAt(n.start + from), kind: 'said', name: n.callee.property.name }); }
                    break;
                case 'ExportNamedDeclaration': put(n.start + from, (n.declaration ? n.declaration.start : n.end) + from, blank(text.slice(n.start + from, (n.declaration ? n.declaration.start : n.end) + from))); break;
                case 'ExportAllDeclaration': put(n.start + from, n.end + from, blank(src(n))); return false;
                case 'ExportDefaultDeclaration': {
                    const d = n.declaration, named = /Declaration$/.test(d.type), stop = named && d.id ? d.start + from : named || made(d) ? n.end + from : at(d);
                    put(n.start + from, stop, blank(text.slice(n.start + from, stop)));
                    if (!named && !made(d)) wrap(stop, before(n), 'value', 'default');
                    return !(stop === n.end + from);
                }
                default:
            }
            return true;
        });
    };
    if (value) wrap(from, to, 'does', ''); else inspect(tree, from);
    // The function to look into, where the piece does not have it itself.
    let fn = null;
    if (into && m && !(into[0] >= from && into[1] <= to)) {
        walk(m.ast, (n) => { if (isFunction(n) && n.start === into[0] && n.end === into[1]) fn = n; return !fn && n.start <= into[0] && n.end >= into[1]; });
        if (!fn) throw new Error('There is no function at this place');
        [own, does] = [false, 'step'];
        const names = declared({ type: 'VariableDeclaration', declarations: fn.params.map((id) => ({ id })) }).map((id) => id.name), enters = `${LOOK}(${places.length},{${names.join(',')}})`, { body } = fn;
        places.push({ line: lineAt(fn.start), kind: 'enters', name: '' });
        if (fn.expression) {
            const [a, b] = body.outer || [body.start, body.end];
            put(a, a, ` (${enters},`);
            if (!made(body)) wrap(a, b, 'value', 'return');
            put(b, b, ')', 0);
        } else put(body.start + 1, body.start + 1, ` ${enters};`);
        inspect(fn, 0);
        own = true;
    }

    // What it needs of the rest: the statements that declare its names, and what those need.
    const need = new Set(), taken = new Set(), lost = new Map();
    if (m && !whole) {
        const inside = (n, a, b) => n.start >= a && n.end <= b, done = new Set();
        const follow = (a, b) => {
            for (const r of m.refs) {
                const { binding: d, node } = r;
                if (!d || !inside(node, a, b) || done.has(d) || d.decls.some((x) => inside(x, a, b))) continue;
                if (d.scope !== m.top) { if (Object.hasOwn(given, d.name)) continue; if (!lost.has(d.name)) lost.set(d.name, { name: d.name, line: lineAt(d.decls[0].start) }); continue; }
                done.add(d);
                if (d.decls.some((x) => inside(x, from, to))) continue;
                for (const x of d.decls) {
                    const s = m.ast.body.find((y) => inside(x, y.start, y.end));
                    if (s.start < to && s.end > from) { if (!Object.hasOwn(given, d.name)) lost.set(d.name, { name: d.name, line: lineAt(x.start) }); continue; }
                    taken.add(d.name);
                    if (need.has(s)) continue;
                    need.add(s);
                    follow(s.start, s.end);
                }
            }
        };
        follow(from, to);
        // One that the piece does not name, a method say, has to be there all the same.
        const home = fn && m.ast.body.find((y) => inside(fn, y.start, y.end));
        if (home && !need.has(home)) { need.add(home); follow(home.start, home.end); }
        // What is given may name things of the file too.
        for (const v of Object.values(given)) {
            let names = [];
            try { names = [...analyse(`(${v}\n)`).globals.keys()]; } catch { /* running it says what is wrong */ }
            for (const name of names) {
                const d = m.top.names.get(name), s = d && m.ast.body.find((y) => inside(d.decls[0], y.start, y.end));
                if (!s || (s.start < to && s.end > from)) continue;
                taken.add(name);
                if (!need.has(s)) { need.add(s); follow(s.start, s.end); }
            }
        }
    }
    const keep = [...need].map((s) => {
        const exported = s.type === 'ExportNamedDeclaration' || s.type === 'ExportDefaultDeclaration';
        return { from: exported ? s.declaration.start : s.start, to: s.end };
    }).concat({ from, to, own: true }).sort((a, b) => a.from - b.from);

    edits.sort((a, b) => a.from - b.from || a.order - b.order);
    const wanted = Object.entries(given).filter(([, v]) => String(v).trim()).map(([name, v]) => `const ${name} = (${String(v).replace(/\s*\n\s*/g, ' ')}); `).join('');
    let code = `import { looker as ${LOOK}er } from ${JSON.stringify(look)}; const { look: ${LOOK}, say: ${SAY}, end: ${END} } = ${LOOK}er(${JSON.stringify(mark)}); `, pos = 0;
    for (const k of keep) {
        code += blank(text.slice(pos, k.from));
        pos = k.from;
        if (k.own) code += wanted;
        for (const e of edits) if (k.own ? e.own : !e.own && e.from >= k.from && e.to <= k.to) { code += text.slice(pos, e.from) + e.text; pos = e.to; }
        code += text.slice(pos, k.to) + (k.own ? '' : ';');
        pos = k.to;
    }
    return { code: `${code}\n${END}();\n`, places, taken: [...taken], lost: [...lost.values()], alone };
}

/** The same for code that parse.js cannot read, TypeScript say: the piece as it is, with nothing looked at. */
export const plainly = (text, { from = 0, to = text.length } = {}) => ({ code: `${blank(text.slice(0, from))}${text.slice(from, to)}\n`, places: [], taken: [], lost: [], alone: '' });

// ── The files it takes ──────────────────────────────────────────────────────

/** Where a file goes inside the folder of a run: its whole path, without the colon of a drive. */
export const placeOf = (file) => normal(file).replace(/^([A-Za-z]):/, '$1').replace(/^\/+/, '');

const SOURCE = /\b(from|import|require)(\s*\(?\s*)(["'])([^"'\n]+)\3/g;

/**
 * All that has to be there for `code` to run in the place of `file`: { files: Map place → text, missing }. Sources that begin with /
 * are found by `resolve(from, source)` and written as relative ones: bronze knows no others. A package is not taken along.
 */
export async function gather(file, code, { read, resolve = () => '', key = (f) => f, most = 2000 }) {
    const files = new Map(), had = new Set(), missing = new Set(), queue = [{ file, code }];
    while (queue.length) {
        const { file: here, code: given } = queue.shift(), text = given ?? await Promise.resolve(read(here)).catch(() => null);
        if (text === null || text === undefined) { missing.add(here); continue; }
        files.set(placeOf(here), text.replace(SOURCE, (all, word, space, quote, source) => {
            const path = source.replace(/[?#].*$/, ''), to = /^\.\.?\//.test(path) ? normal(`${folderOf(here)}/${path}`) : path[0] === '/' ? resolve(here, path) : '';
            if (!to) { if (path[0] === '/') missing.add(path); return all; }
            if (!had.has(key(to)) && had.size < most) { had.add(key(to)); queue.push({ file: to }); }
            return path[0] === '/' ? word + space + quote + relativeSource(placeOf(here), placeOf(to)) + quote : all;
        }));
    }
    return { files, missing: [...missing] };
}

// ── What it said ────────────────────────────────────────────────────────────

/**
 * What a run printed: { events: [{ line, kind, name, text, n }], error: { message, line, notes } or null }. `kind` is that of its place (see prepare()), or
 * 'printed' for what other files print, with line 0. `folder` is the name of the run's folder, `entry` the place of what ran and
 * `file` what it is called for the user.
 */
export function readRun(out, err, { mark, places, folder, entry, file, code = 0 }) {
    const events = [];
    for (const row of out.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n')) {
        let got = null;
        if (row.startsWith(mark)) try { got = JSON.parse(row.slice(mark.length)); } catch { /* cut off as the run was ended */ }
        if (got) { const p = places[got[0]]; if (p && !(p.kind === 'does' && got[1] === 'undefined')) events.push({ ...p, text: got[1], n: got[2] }); } else if (row && !row.startsWith(mark)) events.push({ line: 0, kind: 'printed', name: '', text: row, n: 1 });
    }
    // Paths in the run's folder are those of the files again.
    const safe = folder.replace(/[^\w]/g, '\\$&'), names = new RegExp(`(?:file:///?)?(?:[A-Za-z]:)?[\\\\/][^\\n:"']*?${safe}[\\\\/]([^\\n:"')]*)`, 'g');
    let line = 0;
    const text = err.replace(/\r\n/g, '\n').replace(names, (all, rest, pos, full) => {
        const place = rest.replace(/\\/g, '/');
        if (place !== entry) return place.replace(/^([A-Za-z])\//, '$1:/');
        const at = /^:(\d+)/.exec(full.slice(pos + all.length));
        if (at && !line) line = Number(at[1]);
        return file;
    });
    if (!text.trim() && !code) return { events, error: null };
    const rows = text.split('\n').filter((r) => r.trim()), notes = [];
    // What --explain adds: the names of the line and what they held. The line itself is not the user's, with the looks in it.
    const from = rows.findIndex((r) => /^\S.*:\d+:\d+(?: in .*)?$/.test(r));
    if (from > 0) for (const r of rows.slice(from + 1)) if (/^ {4,}\S/.test(r) && !/^\s*(?:\^|at |__)/.test(r)) notes.push(r.slice(4));
    const traced = rows.findIndex((r) => /^ {4}at /.test(r)), head = rows.slice(0, traced > 0 ? traced : from > 0 ? from : rows.length);
    return { events, error: { message: head.join('\n').slice(0, 4000) || `It ended with ${code}`, line, notes } };
}

/** What stands beside the lines: Map line → text, of a place its last value and how often it was passed. */
export function beside(events, error = null) {
    const by = new Map(), out = new Map();
    for (const e of events) if (e.line) { if (!by.has(e.line)) by.set(e.line, new Map()); by.get(e.line).set(`${e.kind} ${e.name}`, e); }
    for (const [line, all] of by) out.set(line, [...all.values()].map((e) => `${e.kind === 'value' ? `${e.name}${e.name === 'return' || e.name === 'if' ? ' ' : ' = '}` : ''}${tidy(e.text, 120)}${e.kind !== 'said' && e.n > 1 ? ` (${e.n} times)` : ''}`).join('   '));
    if (error && error.line) out.set(error.line, `${out.has(error.line) ? `${out.get(error.line)}   ` : ''}${tidy(error.message, 160)}`);
    return out;
}
