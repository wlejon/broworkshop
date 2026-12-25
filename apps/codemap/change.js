// change.js — a change as git tells of it: which files, which lines, and the functions
// those lines are in.
//
// A diff is of a version that need not be the one on the disk. Lines are therefore brought from
// the change's own end to the files as they are now by the diff between those two.

import { CPP, PYTHON } from '/lib/diagram/from-code/languages.js';
import { isTest } from '/lib/diagram/from-code/sources.js';
import { Atlas } from './atlas.js';

/** A path as git writes it: in quotes where it has odd letters, after `a/` or `b/`. */
function pathOf(s) {
    s = s.replace(/\t.*$/, '').trim();
    if (s[0] === '"') try { s = JSON.parse(s); } catch { s = s.slice(1, -1); }
    return s === '/dev/null' ? '' : s.replace(/^[abciow]\//, '');
}

/**
 * A unified diff as [{ path, from, status, runs }]: `status` is A, D, R or M; each of `runs` is an unbroken row of changed
 * lines, `at` its first line now and `n` how many (none: what was after line `at` is gone), `was` its first line before,
 * `gone` and `come` the texts.
 */
export function parseDiff(text) {
    const out = [], rows = String(text).split('\n');
    let f = null;
    const begin = (path, from = path) => { f = { path, from, status: 'M', runs: [] }; out.push(f); };
    for (let i = 0; i < rows.length; i++) {
        const r = rows[i].replace(/\r$/, '');
        let m;
        if (r.startsWith('diff --git ')) {
            // Where there is nothing but a mode or a rename the paths stand here alone; a name may have blanks.
            const s = r.slice(11), half = (s.length - 1) / 2, same = Number.isInteger(half) && s.slice(0, half).replace(/^a\//, '') === s.slice(half + 1).replace(/^b\//, '');
            const [a, b] = same ? [s.slice(0, half), s.slice(half + 1)] : /^(.+?) (b\/.+)$/.exec(s)?.slice(1) || [s, s];
            begin(pathOf(b), pathOf(a));
        } else if (r.startsWith('--- ') && (rows[i + 1] || '').startsWith('+++ ')) {
            const a = pathOf(r.slice(4)), b = pathOf(rows[++i].replace(/\r$/, '').slice(4));
            // A plain diff has no line of git's before this one.
            if (!f || f.runs.length) begin(b || a, a || b); else if (b) f.path = b;
            if (!a) f.status = 'A'; else if (!b) f.status = 'D';
        } else if (!f) continue; else if (r.startsWith('new file')) f.status = 'A'; else if (r.startsWith('deleted file')) f.status = 'D';
        else if ((m = /^rename (from|to) (.+)$/.exec(r))) { f.status = 'R'; if (m[1] === 'from') f.from = pathOf(`a/${m[2]}`); else f.path = pathOf(`b/${m[2]}`); } else if (/^Binary files /.test(r)) f.binary = true;
        else if ((m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(r))) {
            let old = Number(m[1]), now = Number(m[3]), left = Number(m[2] ?? 1), right = Number(m[4] ?? 1), run = null;
            // Of an empty side git says the line before it.
            if (!left) old++;
            if (!right) now++;
            const end = () => { if (run) { run.n = run.come.length; if (!run.n) run.at--; f.runs.push(run); } run = null; };
            while ((left > 0 || right > 0) && i + 1 < rows.length) {
                const l = rows[++i].replace(/\r$/, ''), c = l[0];
                if (c === '\\') continue;
                if (c === '-' || c === '+') { run ||= { at: now, n: 0, was: old, gone: [], come: [] }; if (c === '-') { run.gone.push(l.slice(1)); old++; left--; } else { run.come.push(l.slice(1)); now++; right--; } } else { end(); old++; now++; left--; right--; }
            }
            end();
        }
    }
    return out;
}

/** Where a line of a diff's old side is on its new one. */
export function lineNow(line, runs) {
    let by = 0;
    for (const r of runs) {
        const n = r.gone.length;
        if (r.was + n - 1 < line || (!n && r.was <= line)) { by += r.n - n; continue; }
        if (n && r.was <= line) return Math.max(1, r.n ? r.at + Math.min(line - r.was, r.n - 1) : r.at);
        break;
    }
    return line + by;
}

/** A line that says nothing to a compiler: empty, or a comment of its own. */
export function isIdle(text, path) {
    const t = text.trim();
    if (!t) return true;
    if (PYTHON.test(path) || /\.(?:sh|cmake|ya?ml|toml)$|CMakeLists\.txt$/i.test(path)) return t[0] === '#';
    return /^(?:\/\/|\/\*(?:(?!\*\/).)*(?:\*\/)?$|\*(?:\s|\/$|$))/.test(t);
}
const BRINGS = /^\s*(?:#\s*(?:include|pragma)\b|import\b|export\s[^=]*\bfrom\b|from\s+\S+\s+import\b|using\s+namespace\b)/;
/** The name that a line outside of functions gives to something, or ''. */
export const givenBy = (text) => (/^\s*#\s*define\s+(\w+)/.exec(text) || /^\s*(?:export\s+)?(?:(?:static|inline|const|constexpr|constinit|extern|let|var|thread_local)\s+)+(?:[\w:<>,*&\s]*?[\s*&])?([A-Za-z_$][\w$]*)\s*(?:\[[^\]]*\]\s*)*(?:=|\{|;)/.exec(text) || [])[1] || '';

/** What is in each file, functions of C++ with the file they are written in: `path` -> [{ s, a, b }], the innermost first. */
export function placesOf(atlas) {
    return atlas.keep('by file', () => { const out = new Map(); for (const s of atlas.symbols) if (s.kind !== 'file' && (s.picture === 'calls' || s.picture === 'classes')) { if (!out.has(s.file)) out.set(s.file, []); out.get(s.file).push(s); } return out; });
}
export function spansIn(atlas, path) {
    return atlas.keep(`spans ${path}`, () => (placesOf(atlas).get(path) || []).map((s) => ({ s, a: s.line, b: s.line + atlas.span(s) - 1 })).sort((p, q) => (p.s.picture === 'classes') - (q.s.picture === 'classes') || (p.b - p.a) - (q.b - q.a)));
}

/**
 * The things a changed file's lines are in: `{ things: Map of id -> { s, lines }, given: Map of name -> line, loose, brings, idle }`.
 * `given` are constants and the like outside of functions, `loose` how many other lines are in no function, `brings` whether
 * imports changed, `idle` that nothing but comments did. `later` are the runs between the change's end and now.
 */
export function thingsIn(atlas, path, runs, later = []) {
    const spans = spansIn(atlas, path), out = { things: new Map(), given: new Map(), loose: 0, brings: false, idle: true };
    const put = (s, line) => { if (!out.things.has(s.id)) out.things.set(s.id, { s, lines: [] }); out.things.get(s.id).lines.push(line); };
    for (const r of runs) {
        if ([...r.gone, ...r.come].every((t) => isIdle(t, path))) continue;
        out.idle = false;
        const outer = (text, line) => { if (BRINGS.test(text)) { out.brings = true; return; } const name = givenBy(text); if (name) out.given.set(name, line); else if (!/^\s*[{}()[\];,]*\s*$/.test(text)) out.loose++; };
        const real = r.come.map((t, i) => [t, r.at + i]).filter(([t]) => !isIdle(t, path));
        if (!real.length) {
            // Something is gone from between two lines: from a function only where both are in it.
            const a = lineNow(r.at, later), hit = spans.find((q) => q.a <= a && a + 1 <= q.b);
            if (hit) put(hit.s, a); else for (const t of r.gone) if (!isIdle(t, path)) outer(t, a);
            continue;
        }
        for (const [t, l] of real) { const line = lineNow(l, later), hit = spans.find((q) => q.a <= line && line <= q.b); if (hit) put(hit.s, line); else outer(t, line); }
    }
    return out;
}

/** The names of functions and classes an old text had that a file has no more. */
export function goneFrom(atlas, path, was, old) {
    let list;
    try { list = new Atlas({ [was]: old }, { tests: true }).listOf(was); } catch { return []; }
    const last = (n) => n.split('::').pop(), now = new Set((placesOf(atlas).get(path) || []).map((s) => last(s.name)));
    return [...new Set(list.map(([name]) => last(name)))].filter((n) => n && n !== 'constructor' && !now.has(n) && /^[\w$~]+$/.test(n));
}

/** The functions of a file, other than some, that have a word in them, with the line. */
export function saying(atlas, path, word) {
    const rows = atlas.src.text(path).split('\n'), re = new RegExp(`(?<![\\w$])${word.replace(/\$/g, '\\$&')}(?![\\w$])`), out = new Map();
    rows.forEach((t, i) => { if (!re.test(t) || isIdle(t, path)) return; const hit = spansIn(atlas, path).find((q) => q.s.picture === 'calls' && q.a <= i + 1 && i + 1 <= q.b); if (hit && !out.has(hit.s.id)) out.set(hit.s.id, { s: hit.s, line: i + 1 }); });
    return [...out.values()];
}

/** One thing of a repository by its name, for a change that has no diff. `pre` is what its paths begin with. */
export function namedThing(atlas, name, pre = '') {
    const own = atlas.symbols.filter((s) => s.id.startsWith(pre)), plain = name.replace(/\(\)$/, ''), id = `${pre}${plain}`;
    let got = own.filter((s) => s.id === id);
    for (let rest = plain; !got.length; rest = rest.slice(rest.indexOf('::') + 2)) {
        const i = rest.lastIndexOf('::'), dot = i > 0 ? `${rest.slice(0, i)}.${rest.slice(i + 2)}` : rest;
        got = own.filter((s) => s.id.endsWith(`/${rest}`) || s.name === rest || (s.of && `${s.of}.${s.name}` === dot));
        if (!rest.includes('::')) break;
    }
    // What the program has goes before what a test calls the same.
    const main = got.filter((s) => !isTest(s.file));
    if (main.length) got = main;
    if (got.length > 1 && !got.every((s) => s.name === got[0].name && s.of === got[0].of && s.file === got[0].file)) throw new Error(`"${name}" is the name of several: ${got.slice(0, 8).map((s) => s.id.slice(pre.length)).join(', ')}`);
    if (!got.length) throw new Error(`Nothing here is called "${name}", and git knows no such version`);
    return got[0];
}
export const isCpp = (path) => CPP.test(path);
