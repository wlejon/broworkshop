// imports.js — the imports of a Go file against the packages it names: those that nothing needs go, those that are
// missing come, in the order gofmt gives them.

import { doubt, line, lineStart, nameOfFile, refuse } from '../js/refactor.js';
import { folderOf, normal } from '../js/project.js';
import { cutLines, filesWith } from '../reader/base.js';
import { GO, guessed, isGo, Meanings, packageFolder, pathOfFolder, plannedGo, STANDARD } from './project.js';

// The names before a dot that nothing in the file declares: Map name → { t, members }.
function namedIn(m) {
    const out = new Map();
    for (const t of m.t) {
        if (t.type !== 'word' || m.reserved.has(t.value) || m.v(t.i + 1) !== '.' || !m.word(t.i + 2)) continue;
        const q = m.meaning(t);
        if (q.how !== 'name' || (q.decl && q.decl.kind !== 'import')) continue;
        if (!out.has(t.value)) out.set(t.value, { t, members: new Set() });
        out.get(t.value).members.add(m.v(t.i + 2));
    }
    return out;
}

/** The imports of a Go file: [{ path, as, name, line, file, uses }], `name` what it is called here, `file` its folder or '', `uses` what of it is named; null for _ and dot. */
export async function importsOfGo(project, file) {
    const out = [];
    await plannedGo('', project, async (plan, files) => {
        const d = await files.open(file), used = namedIn(d.m), means = new Meanings(project, files);
        for (const im of d.m.imports) {
            const folder = await packageFolder(project, d.file, im.path), names = await namesOf(means, folder, im), name = im.as || names.find((n) => used.has(n)) || names[0];
            out.push({ path: im.path, as: im.as, name, line: line(d, d.m.t[im.at].start), file: folder, uses: im.as === '_' || im.as === '.' || im.path === 'C' ? null : used.has(name) ? [...used.get(name).members] : [] });
        }
    });
    return out;
}

// What an import may be called; the first is the likeliest.
async function namesOf(means, folder, im) {
    if (im.as) return [im.as];
    if (STANDARD.has(im.path)) return [STANDARD.get(im.path)];
    const [x] = folder ? await means.filesOf(folder) : [];
    return x ? [x.m.pkg] : guessed(im.path);
}

/** A plan that takes out the imports a Go file does not need and puts in those it lacks. */
export function tidyGo(project, file) {
    return plannedGo(`The imports of ${nameOfFile(file)}`, project, async (plan, files) => {
        const d = await files.open(file), { m, text } = d, used = namedIn(m), means = new Meanings(project, files), own = await means.beside(d), had = new Set(), removed = [], added = [], cut = [], given = new Set(), open = [], say = (pos, why) => plan.unsure.push(doubt(d, pos, why));
        for (const im of m.imports) {
            const mark = `${im.as} ${im.path}`, twice = had.has(mark);
            had.add(mark);
            if (!twice && (im.as === '_' || im.as === '.' || im.path === 'C')) continue;
            const folder = await packageFolder(project, d.file, im.path), names = await namesOf(means, folder, im), hit = names.find((n) => used.has(n));
            if (hit && !twice) { given.add(hit); continue; }
            if (twice) cut.push(im); else open.push({ im, sure: !!im.as || !!folder || STANDARD.has(im.path) });
        }
        // What the package itself has under the name, a variable say, needs no import.
        const lacking = [];
        for (const [name, u] of used) if (!given.has(name) && !means.among(own, name)) lacking.push([name, u]);
        const wanted = [];
        for (const [name, u] of lacking) {
            const path = await pathFor(name, u);
            if (path) wanted.push({ name, t: u.t, ...path });
        }
        // Where a package comes from: as other files here import it, else from Go, else a folder here with that name.
        async function pathFor(name, { t, members }) {
            const votes = new Map(), ways = [];
            for (const f of project.having(name).slice(0, 80)) {
                if (!isGo(f) || project.key(f) === project.key(d.file)) continue;
                const x = await files.maybe(f), im = x && await means.importOf(x, name);
                if (im) { const key = `${im.as} ${im.path}`; if (!votes.has(key)) votes.set(key, { n: 0, path: im.path, as: im.as }); votes.get(key).n++; }
            }
            const all = [...votes.values()].sort((a, b) => b.n - a.n), known = [...STANDARD].filter(([, n]) => n === name).map(([path]) => path);
            const has = async (path) => { const folder = await packageFolder(project, d.file, path), list = folder ? await means.filesOf(folder) : []; return !list.length || [...members].every((n) => means.among(list, n)); };
            for (const v of all) if (await has(v.path)) ways.push(v);
            if (ways.length && (ways.length === 1 || ways[0].n > ways[1].n)) return ways[0];
            if (!ways.length) {
                for (const folder of new Set(filesWith(project, GO).all.map((f) => folderOf(normal(f))))) {
                    if (folder === means.folder(d)) continue;
                    const list = folder.split('/').pop() === name || project.having(name).some((f) => folderOf(normal(f)) === folder) ? await means.filesOf(folder) : [];
                    if (list.length && list[0].m.pkg === name && [...members].every((n) => means.among(list, n))) { const path = await pathOfFolder(project, folder); if (path) ways.push({ path, as: '' }); }
                }
                if (ways.length === 1) return ways[0];
                if (!ways.length && known.length) {
                    // rand and template are two: the one more often meant is said to be a choice.
                    const path = { rand: 'math/rand', template: name === 'template' && members.has('HTML') ? 'html/template' : 'text/template', pprof: 'runtime/pprof', scanner: 'text/scanner' }[name] || known[0];
                    if (known.length > 1) say(t.start, `${name} is taken from ${path}: ${known.filter((p) => p !== path).join(', ')} has the same name`);
                    return { path, as: '' };
                }
            }
            if (ways.length) { say(t.start, `${name} may be ${ways.slice(0, 4).map((w) => w.path).join(' or ')}`); return null; }
            const x = open.find((o) => !o.sure && !o.kept);
            if (x) { x.kept = true; say(t.start, `${name} is not known: it may be what ${x.im.path} is called`); } else say(t.start, `${name} is not declared, and where it comes from is not known`);
            return null;
        }
        for (const { im, kept } of open) if (!kept) cut.push(im);
        for (const im of cut) removed.push(im.path);

        // ── Writing it ──────────────────────────────────────────────────────
        const whole = (im) => { const a = lineStart(text, m.t[im.a].start), nl = text.indexOf('\n', m.t[im.at].end); return [a, nl < 0 ? text.length : nl + 1]; }, stays = m.imports.filter((im) => !cut.includes(im)), rowOf = (w) => `${w.as ? `${w.as} ` : ''}"${w.path}"`;
        const rows = wanted.filter((w) => !stays.some((im) => im.path === w.path && im.as === w.as)).sort((a, b) => (a.path < b.path ? -1 : 1));
        for (const w of rows) added.push(w.path);
        const groups = [...new Set(m.imports.filter((im) => im.group > 0).map((im) => im.from))].map((from) => m.imports.filter((im) => im.from === from)), main = groups.find((g) => g.some((im) => im.path !== 'C')) || null;
        const ranges = [];
        for (const g of groups) if (g.every((im) => cut.includes(im)) && !(g === main && rows.length)) { const a = lineStart(text, m.t[g[0].from].start), nl = text.indexOf('\n', m.t[g[0].to].end); ranges.push([a, nl < 0 ? text.length : nl + 1]); } else for (const im of g) if (cut.includes(im)) { const [a, b] = whole(im); if (text.slice(a, m.t[im.a].start).trim() || text.slice(m.t[im.at].end, b).trim().replace(/^\/\/.*/, '')) d.add(m.t[im.a].start, m.t[im.at + 1] && m.v(im.at + 1) === ';' ? m.t[im.at + 1].end : m.t[im.at].end, ''); else ranges.push([a, b]); }
        for (const im of m.imports) if (im.group < 0 && cut.includes(im)) { const [, b] = whole(im); ranges.push([lineStart(text, m.t[im.from].start), b]); }
        // What comes at each place, and where an empty line follows it.
        const own1 = new Map(), gaps = new Set(), external = (path) => path.split('/')[0].includes('.') || !STANDARD.has(path), put = (pos, row) => { if (own1.has(pos)) own1.get(pos).push(row); else own1.set(pos, [row]); };
        if (main) {
            // Parts of the bracket with empty lines between them: Go's own, and the others.
            const parts = [];
            for (const im of main) { const last = parts[parts.length - 1], prev = last && last[last.length - 1]; if (prev && !/\n[ \t]*\n/.test(text.slice(m.t[prev.at].end, m.t[im.a].start))) last.push(im); else parts.push([im]); }
            for (const w of rows.slice().sort((a, b) => external(a.path) - external(b.path))) {
                const share = (path) => { const a = path.split('/'), b = w.path.split('/'); let n = 0; while (n < a.length && a[n] === b[n]) n++; return n; }, alike = parts.filter((p) => external(p[0].path) === external(w.path)).sort((a, b) => Math.max(...b.map((im) => share(im.path))) - Math.max(...a.map((im) => share(im.path))))[0];
                if (alike) { const named = alike.filter((im) => im.as !== '_'), of = named.length ? named : alike, next = of.find((im) => im.path > w.path); put(next ? whole(next)[0] : whole(of[of.length - 1])[1], `\t${rowOf(w)}\n`); } else if (external(w.path)) { const pos = whole(main[main.length - 1])[1]; put(pos, `${own1.has(pos) && own1.get(pos).some((r) => r[0] === '\n') ? '' : '\n'}\t${rowOf(w)}\n`); } else { const pos = whole(main[0])[0]; put(pos, `\t${rowOf(w)}\n`); gaps.add(pos); }
            }
        } else if (rows.length) {
            const single = m.imports.filter((im) => im.group < 0 && im.path !== 'C'), last = single[single.length - 1], pos = last ? whole(last)[1] : (() => { const at = m.pkgAt >= 0 ? m.t[m.pkgAt].end : 0, nl = text.indexOf('\n', at); return nl < 0 ? text.length : nl + 1; })();
            const std = rows.filter((w) => !external(w.path)), rest = rows.filter((w) => external(w.path)), body = [std, rest].filter((l) => l.length).map((l) => l.map((w) => `\t${rowOf(w)}\n`).join('')).join('\n');
            put(pos, `${last ? '' : '\n'}${rows.length === 1 ? `import ${rowOf(rows[0])}\n` : `import (\n${body})\n`}`);
        }
        for (const [pos, list] of own1) d.add(pos, pos, list.join('') + (gaps.has(pos) ? '\n' : ''));
        cutLines(d, ranges);
        Object.assign(plan, { removed, added });
        if (!d.edits.length) refuse(plan.unsure.length ? `Nothing was changed; ${plan.unsure[0].why}` : 'Every import is used, and none is missing');
    });
}
