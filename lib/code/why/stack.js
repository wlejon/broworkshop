// stack.js — what a program printed as it failed, as frames: JavaScript, Python (also as pytest shows it), Go, Rust, and C++ as
// gdb, lldb, cdb, the sanitizers and std::stacktrace write it. The frame that failed comes first, whatever the order in the text.

import { placesIn } from '../testreport.js';

const ESCAPES = /\x1b\[[0-9;?]*[A-Za-z]/g;
const JS = /^\s*at (?:async )?(?:(?:new )?(.*?) (?:\[as [^\]]*\] )?\()?(.*?):(\d+)(?::(\d+))?\)?\s*$/;
const NOWHERE = /^\s*at .*(?:\(<anonymous>\)|\(native\)|<anonymous>)\s*$/;
const MOZ = /^(?:async\*)?([^\s@]*)@((?:[A-Za-z]:|\w+:\/\/)?[^\s:]*[\\/.][^:]*):(\d+)(?::(\d+))?$/;
const PYTHON = /^\s*File "([^"]+)", line (\d+)(?:, in (.+))?$/;
const PYTEST = /^(\S.*?\.py):(\d+): (?:in (\S+)|(\w*(?:Error|Exception|Exit|Interrupt|Failed|Warning)\w*))\s*$/;
const GO = /^\s+(\S.*\.(?:go|s)):(\d+)(?: \+0x[\da-f]+)?$/, GO_NAME = /^(?:created by )?([\w./*()[\]·{}-]+?)(?:\([\da-fx?{}., ]*\))?(?: in goroutine \d+)?$/;
const GDB = /^#(\d+)\s+(?:0x[\da-f]+ in )?(.+?) ?\((.*)\) at (.+?):(\d+)(?::(\d+))?$/;
const LLDB = /^\s*(?:\* )?frame #(\d+): 0x[\da-f]+ [^`]*`(.+?) at (.+?):(\d+)(?::(\d+))?(?: \[.*\])?$/;
const SANITIZER = /^\s*#(\d+) 0x[\da-f]+ in (.+?) ((?:[A-Za-z]:)?[\\/][^:]*|[^\s:]+\.\w+):(\d+)(?::(\d+))?$/;
const UNPLACED = /^\s*#(\d+)\s+(?:0x[\da-f]+ )?(?:in )?\S/;
const CDB = /(?:^|\s)[\w.]+!(\S.*?)(?:\+0x[\da-f]+)?\s+\[(.+?) @ (\d+)\]/;
const MSVC = /^\s*(?:\d+> ?)?(.+?\.\w{1,4})\((\d+)\): (?!(?:fatal |internal )?(?:error|warning|note)\b)(?:[\w.-]+!)?(\S.*?)(?:\+0x[\da-f]+)?$/i;
const EXPLAINED = /^(\S.*?\.\w+):(\d+):(\d+)(?: in (.+))?$/;
const BEGINS = /^(?:Uncaught\s+)?(?:\(in promise\)\s*)?[\w.]*(?:Error|Exception)\b|^Uncaught\b|^panic: |^fatal error: |ERROR: \w+Sanitizer|runtime error: |^Assertion|assertion .*failed|^thread '.*' .*panicked|received signal|stop reason = |Unhandled exception/i;

const path = (file) => file.replace(/^(?:file:\/\/\/(?=[A-Za-z]:)|file:\/\/)/, '').replace(/[?#].*$/, '');
// a=1, b=0x0 <text>, c={x = 1}
function argumentsOf(text) {
    const out = [];
    let depth = 0, from = 0, quoted = false;
    for (let i = 0; i <= text.length; i++) {
        const c = text[i];
        if (c === '"' && text[i - 1] !== '\\') quoted = !quoted;
        if (!quoted && /[({[<]/.test(c || '')) depth++; else if (!quoted && /[)}\]>]/.test(c || '')) depth--;
        if (i === text.length || (c === ',' && !depth && !quoted)) { const m = /^\s*([\w$]+)\s*=\s*([^]+)$/.exec(text.slice(from, i)); if (m) out.push({ name: m[1], value: m[2].trim() }); from = i + 1; }
    }
    return out;
}

/** The text of something that was thrown: a string as it is, an Error with its message, its stack and what caused it. */
export function textOfError(e) {
    if (typeof e === 'string') return e;
    if (!e || typeof e !== 'object') return String(e);
    const head = `${e.name || 'Error'}: ${e.message || ''}`, stack = String(e.stack || '');
    const own = !stack ? head : e.message && !stack.includes(e.message) ? `${head}\n${stack}` : stack;
    return e.cause && typeof e.cause === 'object' ? `${own}\nCaused by:\n${textOfError(e.cause)}` : own;
}

/**
 * { message, frames, also, values }. A frame is { name, file, line, column, values: [{ name, value }] }, the one that failed first; `values` are what the text says that
 * names held (gdb, lldb, `bronze run --explain`). `also` are the other stacks of the text, { title, frames }: where it was freed, what caused it. `hidden` counts
 * frames without a place. Where the text has no stack, its frames are the places it names, in their order.
 */
export function readStack(text) {
    const rows = text.replace(ESCAPES, '').replace(/\r\n?/g, '\n').split('\n'), parts = [];
    let part = null, title = '', before = '', other = false, hidden = 0, explained = null, explaining = false;
    const start = (kind) => { part = { kind, title, frames: [], message: '' }; parts.push(part); other = false; };
    const add = (kind, frame, fresh) => {
        if (!part || part.kind !== kind || fresh || (other && kind === 'js')) start(kind);
        part.frames.push({ name: '', column: 0, values: [], ...frame, file: path(frame.file), line: Number(frame.line), column: Number(frame.column) || 0 });
    };
    rows.forEach((raw) => {
        const row = raw.replace(/\s+$/, '');
        if (!row.trim()) return;
        let m;
        // What --explain adds repeats the frame that failed, with what its names held.
        if (part && part.kind === 'js' && !explained && (m = EXPLAINED.exec(row))) { explained = { file: path(m[1]), line: Number(m[2]), values: [] }; explaining = true; return; }
        explaining &&= /^\s/.test(row);
        if (explaining) {
            if ((m = /^\s+written at (.+?)(?::(\d+))(?::\d+)?$/.exec(row)) && explained.values.length) Object.assign(explained.values[explained.values.length - 1], { file: path(m[1]), line: Number(m[2]) });
            else if ((m = /^ {4,}([\w$.#[\]'"]+) = (.+)$/.exec(row)) && !m[1].startsWith('__')) explained.values.push({ name: m[1], value: m[2] });
            return;
        }
        if (/^Traceback \(most recent call last\)/.test(row.trim())) { start('python'); before = ''; return; }
        if ((m = PYTHON.exec(row))) { add('python', { file: m[1], line: m[2], name: m[3] || '' }); return; }
        if ((m = PYTEST.exec(row))) { add('pytest', { file: m[1], line: m[2], name: m[3] || '' }); return; }
        if ((m = GDB.exec(row))) { add('cpp', { name: m[2], file: m[4], line: m[5], column: m[6], values: argumentsOf(m[3]) }, m[1] === '0'); return; }
        if ((m = LLDB.exec(row))) { const at = m[2].indexOf('('); add('cpp', { name: at > 0 ? m[2].slice(0, at) : m[2], file: m[3], line: m[4], column: m[5], values: at > 0 ? argumentsOf(m[2].slice(at + 1, -1)) : [] }, m[1] === '0'); return; }
        if ((m = SANITIZER.exec(row))) { add('cpp', { name: m[2].replace(/\(.*$/, ''), file: m[3], line: m[4], column: m[5] }, m[1] === '0'); return; }
        if ((m = UNPLACED.exec(row))) { if (m[1] === '0') start('cpp'); hidden++; return; }
        if ((m = CDB.exec(row))) { add('cpp', { name: m[1], file: m[2], line: m[3] }); return; }
        if (!NOWHERE.test(row) && (m = JS.exec(row))) {
            const rust = !m[1] && /^\s*\d+: +(.+)$/.exec(before);
            add('js', { name: rust ? rust[1] : m[1] || '', file: m[2].replace(/^\(/, ''), line: m[3], column: m[4] });
            other = false;
            return;
        }
        if (NOWHERE.test(row)) { hidden++; return; }
        if ((m = GO.exec(row))) {
            const n = GO_NAME.exec(before.trim());
            add('go', { file: m[1], line: m[2], name: n && !/^goroutine /.test(before) ? n[1] : '' });
            before = '';
            return;
        }
        if (/^goroutine \d+ .*:$/.test(row)) { start('go'); return; }
        // The next test that failed.
        if (part && part.kind === 'pytest' && /^_{3,} .+ _{3,}$/.test(row)) { part = null; title = row.replace(/_/g, '').trim(); return; }
        if ((m = MOZ.exec(row.trim()))) { add('js', { name: m[1], file: m[2], line: m[3], column: m[4] }); return; }
        if ((m = MSVC.exec(row))) { add('cpp', { name: m[3], file: m[1], line: m[2] }); return; }
        // Neither a frame nor what belongs to one.
        if (part && part.frames.length && part.kind === 'python' && !/^\s/.test(row) && !part.message) part.message = row;
        if ((m = /^E\s+(\S.*)$/.exec(row)) && part && part.kind === 'pytest' && !part.message) part.message = m[1];
        if (!/^\s*\d+: /.test(row)) { title = row.trim(); if (!/^\s{4,}\S/.test(raw)) other = true; }
        before = row;
    });
    let found = parts.filter((p) => p.frames.length);
    if (!found.length) {
        const places = placesIn(text.replace(ESCAPES, '')).filter((p) => p.line), seen = new Set();
        return { message: messageIn(rows, rows.length), frames: places.filter((p) => { const k = `${p.file}:${p.line}`; return !seen.has(k) && seen.add(k); }).map((p) => ({ name: '', values: [], ...p, file: path(p.file) })), also: [], hidden, told: false };
    }
    for (const p of found) if (p.kind === 'python' || p.kind === 'pytest') p.frames.reverse();
    // Python tells of the last error at the end, the others at the beginning.
    if (found[0].kind === 'python') found = [found[found.length - 1], ...found.slice(0, -1).reverse()];
    const [main, ...rest] = found, first = main.frames[0];
    if (explained) { const f = main.frames.find((x) => x.line === explained.line && x.file === explained.file) || first; f.values.push(...explained.values); }
    let head = rows.findIndex((r) => isFrame(r));
    if (head < 0) head = rows.length;
    return { message: main.message || messageIn(rows, head), frames: main.frames, also: rest.map((p) => ({ title: p.message || p.title, frames: p.frames })), hidden, told: true };
}

const isFrame = (row) => { const r = row.replace(/\s+$/, ''); return [JS, MOZ, PYTHON, PYTEST, GO, GDB, LLDB, SANITIZER, UNPLACED, CDB, MSVC].some((re) => re.test(r)); };
// The lines before the first frame that say what went wrong.
function messageIn(rows, end) {
    const all = rows.slice(0, end).map((r) => r.trim().replace(/^E\s{2,}/, '')).filter((r) => r && !/^goroutine \d+ |^\d+: \S+$/.test(r));
    // In Go the name of a function stands in the line before its place.
    if (end < rows.length && GO.test(rows[end]) && all.length > 1) all.pop();
    let from = all.findIndex((r) => BEGINS.test(r));
    if (from < 0) from = Math.max(0, all.length - 1);
    return all.slice(from, from + 6).join('\n').slice(0, 1000);
}

// ── What a message says ─────────────────────────────────────────────────────

const NONE = '(null|undefined)', EXPR = '([\\w$#.[\\]\'"()]+)';
const SAYS = [
    [new RegExp(`Cannot (?:read|set) propert(?:y|ies) (?:'([^']*)' )?of ${NONE}(?: \\((?:reading|setting) '([^']*)'\\))?`), (m) => ({ how: 'member', prop: m[1] || m[3] || '', value: m[2] })],
    [new RegExp(`can't access property "([^"]*)", (?:"([^"]+)"|${EXPR}) is ${NONE}`), (m) => ({ how: 'member', prop: m[1], expr: m[2] || m[3], value: m[4] })],
    [new RegExp(`${EXPR} is not a (function|constructor)`), (m) => ({ how: 'call', expr: m[1], value: `not a ${m[2]}` })],
    [new RegExp(`${EXPR} is not iterable`), (m) => ({ how: 'iterate', expr: /^(?:object|undefined|null)$/.test(m[1]) ? '' : m[1], value: 'nothing that can be gone through' })],
    [/Cannot access '(.+?)' before initialization/, (m) => ({ how: 'name', expr: m[1], value: 'not there yet' })],
    [/(?:^|[\s:])([\w$]+) is not defined/, (m) => ({ how: 'name', expr: m[1], value: 'not defined' })],
    [/name '(\w+)' is not defined|local variable '(\w+)'/, (m) => ({ how: 'name', expr: m[1] || m[2], value: 'not defined' })],
    [new RegExp(`(?:^|[\\s:])${EXPR} is ${NONE}(?![\\w$])`), (m) => ({ how: 'null', expr: m[1], value: m[2] })],
    [/'(\w+)' object has no attribute '(\w+)'/, (m) => ({ how: 'member', prop: m[2], value: m[1] === 'NoneType' ? 'None' : `of type ${m[1]}` })],
    [/'(\w+)' object is not (subscriptable|callable|iterable)/, (m) => ({ how: { subscriptable: 'index', callable: 'call', iterable: 'iterate' }[m[2]], value: m[1] === 'NoneType' ? 'None' : `of type ${m[1]}` })],
    [/^KeyError: ([^]+)/, (m) => ({ how: 'index', value: `without ${m[1].split('\n')[0]}` })],
    [/index out of range \[(-?\d+)\](?: with length (\d+))?/, (m) => ({ how: 'index', value: `too short for ${m[1]}${m[2] ? `: its length is ${m[2]}` : ''}` })],
    [/index out of range|IndexError|buffer-overflow|subscript out of range|out_of_range|index-out-of-bounds/i, () => ({ how: 'index', value: 'too short' })],
    [/assignment to entry in nil map/, () => ({ how: 'index', value: 'a nil map' })],
    [/divi(?:de|sion|ded) by zero|ZeroDivisionError|\bFPE\b|SIGFPE/i, () => ({ how: 'divide', value: '0' })],
    [/nil pointer dereference/, () => ({ how: 'member', value: 'nil' })],
    [/use-after-free|use-after-scope|use-after-return/, () => ({ how: 'member', value: 'no longer there' })],
    [/\bSEGV\b|SIGSEGV|EXC_BAD_ACCESS|[Ss]egmentation fault|[Aa]ccess violation|c0000005|null pointer/, () => ({ how: 'member', value: 'null' })],
];
/** What a message says went wrong: { how, expr, prop, value }, `how` 'member', 'call', 'index', 'iterate', 'divide', 'name', 'null' or '' when it is not one of these. */
export function problemOf(message) {
    for (const [re, make] of SAYS) { const m = re.exec(message); if (m) { const { how, expr = '', prop = '', value } = make(m); return { how, expr, prop, value }; } }
    return { how: '', expr: '', prop: '', value: '' };
}
