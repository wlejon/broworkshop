// search.js — a search through the folder: what the search panel lists and an agent asks.

import { findAll, pattern } from '/lib/code/find.js';
import { scan } from '/lib/code/scan.js';
import { keyOf, path } from './disk.js';

export const MOST = 5000;

/**
 * Where a text or a regular expression is in the files that .gitignore lets through:
 * { places: [{ file, line, column, length, text, match }], ended }, `ended` when there was
 * more than is given. What is typed and not saved is searched as it is in its tab. `token` can cancel it, and
 * it answers null when another folder was opened meanwhile or `current()` is no longer true.
 */
export async function searchFolder(app, query, { regex = false, caseSensitive = false, word = false, globs = [], limit = MOST, token = null, current = null } = {}) {
    const { root, buffers } = app, gone = () => root !== app.root || current && !current();
    const found = await bro.search.grep(root, query, {
        fixedStrings: !regex, caseSensitive, word, requireGit: false, maxResults: limit, ...(token ? { cancellationToken: token } : {}), ...(globs.length ? { globs } : {}),
    });
    if (gone()) return null;
    // A pattern that the search knows and JavaScript does not is only looked at, not replaced.
    let re = null;
    try { re = pattern(query, { regex, caseSensitive, word }); } catch { /* shown by line */ }
    const by = new Map(), typed = new Map(buffers.list.filter((b) => re && b.path && buffers.dirty(b)).map((b) => [b.key, b]));
    const keys = typed.size && !globs.length ? new Set((await app.allFiles()).map((f) => keyOf(path.join(root, f)))) : null;
    if (gone()) return null;
    for (const f of found) {
        const file = path.isAbsolute(f.path) ? f.path : path.join(root, f.path), text = f.text.replace(/[\r\n]+$/, '');
        if (!by.has(file)) by.set(file, []);
        if (!typed.has(keyOf(file))) by.get(file).push(...placesIn(file, f.line, text, re, f.column));
    }
    const listed = new Set([...by.keys()].map(keyOf));
    for (const b of typed.values()) if (keys && keys.has(b.key) && !listed.has(b.key)) by.set(b.path, []);
    for (const [file, list] of by) {
        const b = typed.get(keyOf(file));
        if (!b) continue;
        const lines = new Set(scan(b.doc, re, { limit, reach: 0 }).map((m) => b.doc.lineOf(m.from)));
        for (const line of lines) list.push(...placesIn(file, line + 1, b.doc.line(line), re, 0));
    }
    return { places: [...by.values()].flat(), ended: found.length >= limit };
}

// The matches in a line. With none that JavaScript finds: the line, at the byte the search gave (0 for none).
function placesIn(file, line, text, re, byte) {
    const found = re ? findAll(text, re) : [];
    if (found.length || !byte) return found.map((m) => ({ file, line, column: m.from + 1, length: m.to - m.from, text, match: m.match }));
    const column = new TextDecoder().decode(new TextEncoder().encode(text).subarray(0, byte - 1)).length + 1;
    return [{ file, line, column, length: 0, text }];
}
