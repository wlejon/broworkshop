// driver.js — a merge as git asks for one: three files, the result into the second, and a number that says how it went.

import { mergeText } from '../diff.js';
import { mergeCode } from './index.js';

export const USAGE = 'usage: bronze run git-driver.js -- <base> <ours> <theirs> [<path in the repository> [<name of base> <of ours> <of theirs>]]';

/**
 * Do what git calls a merge driver for: `args` are its %O %A %B %P, and %S %X %Y where git knows them. `read(file)` gives a text,
 * `write(file, text)` writes one, `say(line)` tells a person. Answers the exit code: 0 all merged, 1 something is left to settle,
 * 129 it could not be done, and git gives up.
 */
export function drive(args, { read, write, say }) {
    if (args[0] === '--') args = args.slice(1);
    if (args.length < 3) { say(USAGE); return 129; }
    const [base, ours, theirs, path = ours] = args, names = {};
    // A git that does not know a letter leaves it as it is.
    ['baseName', 'oursName', 'theirsName'].forEach((k, i) => { const v = args[4 + i]; if (v && v[0] !== '%') names[k] = v; });
    let raw;
    try { raw = [base, ours, theirs].map(read); } catch (e) { say(`${path}: ${e.message}`); return 129; }
    if (raw.some((t) => t.includes('\0'))) { say(`${path} is not text: ours is kept`); return 1; }
    const texts = raw.map((t) => t.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n')), back = (text) => (raw[1].startsWith('\ufeff') ? '\ufeff' : '') + (/\r\n/.test(raw[1]) ? text.replace(/\n/g, '\r\n') : text);
    let r;
    try { r = mergeCode(...texts, { file: path, ...names }); } catch (e) {
        say(`${path}: merged by lines: ${e.message}`);
        r = { ...mergeText(...texts, { baseName: 'base', ...names }), how: 'lines', why: '', places: [], broken: [], renamed: [] };
    }
    try { write(ours, back(r.text)); } catch (e) { say(`${path}: ${e.message}`); return 129; }
    if (r.how === 'lines' && r.why) say(`${path}: merged by lines: ${r.why}`);
    for (const p of r.places) say(`${path}:${p.line}: conflict${p.name ? ` in ${p.name}` : ''}`);
    for (const p of r.renamed) say(`${path}: ${p.from} is ${p.to} now, also where the other side had begun to use it`);
    for (const p of r.broken) say(`${path}:${p.line}: ${p.why}`);
    return r.conflicts || r.broken.length ? 1 : 0;
}
