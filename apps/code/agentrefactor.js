// agentrefactor.js — refactorings as calls for an agent. Each answers the patch, what could
// not be told, the tests that can reach it, and the number that takeBack() undoes it by; or why it is refused.

import { hunksOf, offsetOf } from '/lib/code/agent.js';
import { counterpart, toDeclaration, toDefinition } from '/lib/code/cpp/declare.js';
import { isCpp } from '/lib/code/cpp/project.js';
import { Doc } from '/lib/code/document.js';
import { toAsync } from '/lib/code/js/awaited.js';
import { changeSignature, moveSymbol } from '/lib/code/js/modules.js';
import { extractFunction, extractVariable, inline } from '/lib/code/js/refactor.js';
import { groupsOf, splitFile } from '/lib/code/js/split.js';
import { patchText } from '/lib/code/patch.js';
import { formOf } from '/lib/code/reader/form.js';
import { changeForm, findForm, importsOf, kindOf, renameIn, tidyImports } from '/lib/code/source.js';
import { isInside, path } from './disk.js';
import { applyPlan, projectFor } from './refactor.js';

// A patch longer than this is told file by file, and the rest by name.
const LONGEST = 100000;

/** `parts` are those of agent.js: { app, define, at, short, place, textOf, saveClean, taken }. Answers what rename() uses. */
export function refactorCalls({ app, define, at, short, place, textOf, saveClean, taken }) {
    const answer = async (plan, dry) => {
        if (plan.refused) return { done: false, refused: plan.refused };
        let patch = '';
        const left = [], changes = plan.changes.map((c) => {
            const own = patchText(short(c.file), c.before, c.after), hunks = hunksOf(c.before || '', c.after), count = (what) => hunks.reduce((n, x) => n + x[what].length, 0);
            if (patch.length + own.length > LONGEST) left.push(short(c.file)); else patch += own;
            return { file: short(c.file), ...(c.fresh ? { fresh: true } : {}), added: count('added'), removed: count('removed') };
        });
        // Asked before anything is changed: it goes by the files as the plan found them.
        const { tests, more, by, why } = await app.reach.of(plan).catch((e) => ({ tests: [], more: false, by: '', why: `Which tests reach it is not known: ${e.message}` }));
        const told = {
            title: plan.title, changes, patch, ...(left.length ? { patchLeft: left } : {}), ...(plan.removed ? { removed: plan.removed, added: plan.added } : {}),
            unsure: plan.unsure.map((p) => (p.file ? { file: short(p.file), line: p.line, column: p.column, text: p.text.trim().slice(0, 300), why: p.why } : { why: p.why })),
            tests, testsBy: by, ...(more ? { moreTests: true } : {}), ...(why ? { testsWhy: why } : {}),
        };
        if (dry) return { done: false, dry: true, ...told };
        const { tabs, undo } = await applyPlan(app, plan), unsaved = await saveClean(tabs);
        return { done: true, ...told, ...(unsaved.length ? { unsaved } : {}), takeBack: taken.push(undo) };
    };
    // Where something is, by a name or a place in a file.
    const found = async (what) => { const p = await place(what); if (!p.file) throw new Error(`${p.name} is defined in ${p.all.length} places: give { file, line, name }`); return p; };
    const does = async (what, make, dry) => { const p = await found(what); return answer(await make(await projectFor(app, p.file), p), dry); };

    // ── By form ─────────────────────────────────────────────────────────────

    // The folder's project, and options with paths as it has them.
    const whole = async ({ files = null, from, imports, ...options }) => {
        if (!app.root) throw new Error('No folder is open: openFolder(path)');
        if (!app.project.on) throw new Error('The index is turned off in the settings ("index")');
        const project = await projectFor(app, path.join(app.root, '.')), real = (map) => Object.fromEntries(Object.entries(map).map(([name, f]) => [name, project.has(at(f)) ? at(f) : f]));
        if (files) {
            const wanted = [].concat(files).map(at), all = project.all().filter((f) => wanted.some((w) => isInside(w, f))), scripts = new Set(project.files()), js = all.filter((f) => scripts.has(f)), other = all.find(formOf);
            // What is said, else JavaScript where there is any, else what the files are in.
            options.language ||= js.length || !other ? 'javascript' : formOf(other);
            options.files = options.language === 'javascript' ? js : all.filter((f) => formOf(f) === options.language || (options.language === 'c' && isCpp(f)));
            if (!options.files.length) throw new Error(`There is no ${options.language === 'javascript' ? 'JavaScript' : options.language} in ${wanted.map(short).join(', ')}`);
        }
        return { project, options: { ...options, ...(from ? { from: real(from) } : {}), ...(imports ? { imports: real(imports) } : {}) } };
    };
    define('findCode(pattern, { language, files, where, inside, outside, from, limit })', "Find code by its form, in JavaScript or, by language, 'python', 'go', 'cpp': findCode('foo($a, $b)'). $a is one thing, the same wherever it is written again, $_ anything, $...rest a list; spaces, comments and quotes do not matter. where: { a: 'string', b: '!function', c: /^on/, rest: 2 }; inside and outside are patterns; from: { foo: 'lib/foo.js' } is whose foo, in JavaScript; files are files or folders. unread are those that could not be read.", async (pattern, given = {}) => {
        const { project, options } = await whole({ limit: 200, ...given }), r = await findForm(project, pattern, options);
        return { places: r.places.map(({ file, line, column, text, names }) => ({ file: short(file), line, column, text: text.slice(0, 500), names })), more: r.more, unread: r.unread.map((u) => ({ file: short(u.file), why: u.why })) };
    });
    define('replaceCode(pattern, to, { language, files, where, inside, outside, from, imports, dry })', "Replace what findCode finds: replaceCode('foo($a, $b)', 'bar({ $a, $b })', { imports: { bar: 'lib/bar.js' } }). Comments and layout of what stands for $a stay; '' takes whole statements out. dry only shows the patch.", async (pattern, to, { dry = false, ...given } = {}) => { const { project, options } = await whole(given); return answer(await changeForm(project, pattern, to, options), dry); });

    // ── Imports ─────────────────────────────────────────────────────────────

    define('imports(file)', 'What a C, C++, Python or Go file imports, with the line, the file or folder it is, and what of it is used: names in C++ and Go, how often in Python; null where that is not known.', async (file) => { file = at(file); return (await importsOf(await projectFor(app, file), file)).map((i) => ({ ...i, file: i.file ? short(i.file) : '' })); });
    define('tidyImports(file, { all, dry })', 'Take out the imports or #includes that nothing in a C, C++, Python or Go file needs and put in those it lacks. all, in C++, asks for a header for each thing that is used, also what comes by way of others.', async (file, { all = false, dry = false } = {}) => { file = at(file); return answer(await tidyImports(await projectFor(app, file), file, { all }), dry); });

    // ── JavaScript ──────────────────────────────────────────────────────────

    define('extract(file, what, { name, as, dry })', "Give a piece of JavaScript a name: what is its text, which has to be there once, or { from: { line, column }, to: { line, column } }; as is 'function' or 'variable'. dry only shows it.", async (file, what, { name, as = 'variable', dry = false } = {}) => {
        if (as !== 'function' && as !== 'variable') throw new Error("as is 'function' or 'variable'");
        file = at(file);
        const text = await textOf(file), doc = new Doc(text);
        let from, to;
        if (typeof what === 'string') {
            from = text.indexOf(what);
            if (!what || from < 0) throw new Error('Not found: the text has to be as it is in the file');
            if (text.indexOf(what, from + 1) >= 0) throw new Error('This text is there more than once: give { from, to }');
            to = from + what.length;
        } else { from = offsetOf(doc, what.from); to = offsetOf(doc, what.to); }
        return answer(await (as === 'function' ? extractFunction : extractVariable)(await projectFor(app, file), file, { from, to, name }), dry);
    });
    define('inline(what, { dry })', 'Put the value of a variable, or what a small function returns, in place of its name everywhere, and take the declaration away. what is a name or { file, line, name }.', (what, { dry = false } = {}) => does(what, (project, p) => inline(project, p.file, { at: p.pos }), dry));
    define('moveSymbol(what, to, { dry })', 'Move a function, class or variable to another file, which may be new, with the imports it needs, and change who imports it.', (what, to, { dry = false } = {}) => does(what, (project, p) => moveSymbol(project, p.file, { at: p.pos, to: at(to) }), dry));
    define('signature(what, params, { given, dry })', "Other parameters for a function, and its callers with it: params is the new list as text, 'b, a, size'. Those of an old name keep what they are given; given: { size: '10' } is what callers give for a new one.", (what, params, { given = {}, dry = false } = {}) => does(what, (project, p) => changeSignature(project, p.file, { at: p.pos, params, given }), dry));
    define('toAsync(what, { promises, dry })', "Write a function's callbacks as async and await, and change who calls it. promises: { 'fs.readFile': 'fs.promises.readFile' } says what gives a promise in place of a call that takes a callback.", (what, { promises = {}, dry = false } = {}) => does(what, (project, p) => toAsync(project, p.file, { at: p.pos, promises }), dry));
    define('groups(file, { most })', 'What belongs together in a JavaScript file: { by, groups: [{ title, to, names, lines, uses }] }, which split() takes, changed as you like.', async (file, { most = 6 } = {}) => {
        const r = await groupsOf(await projectFor(app, at(file)), at(file), { most });
        return { ...r, groups: r.groups.map((g) => ({ ...g, to: short(g.to) })) };
    });
    define('split(file, parts, { keep, dry })', 'Put parts of a JavaScript file into new ones: parts are [{ to, names }], as groups(file) tells them; what is in none stays. Who imports the file is changed, or with keep the file gives on what went.', async (file, parts, { keep = false, dry = false } = {}) => {
        if (!Array.isArray(parts)) throw new Error('parts are [{ to, names }]: groups(file) tells what belongs together');
        file = at(file);
        return answer(await splitFile(await projectFor(app, file), file, { parts: parts.map(({ to, names }) => ({ to: at(to), names })), keep }), dry);
    });

    // ── C and C++ ───────────────────────────────────────────────────────────

    const cpp = (file) => { if (!isCpp(file)) throw new Error(`${short(file)} is not C or C++`); return file; };
    const doesCpp = (what, make, dry) => does(what, (project, p) => { cpp(p.file); return make(project, p); }, dry);
    define('counterpart(what)', 'The definition of a C or C++ function that is declared somewhere, or its declaration: { name, defined, here, other, differs }; other is null when there is none.', async (what) => {
        const p = await found(what), r = await counterpart(await projectFor(app, cpp(p.file)), p.file, { at: p.pos }), told = (x) => x && { ...x, file: short(x.file) };
        return r.refused ? r : { ...r, here: told(r.here), other: told(r.other) };
    });
    define('toDefinition(what, { to, dry })', 'Make the definition of a C or C++ function that is only declared, move out a body that stands in the class, or make a definition agree with its declaration. to is the file, when the others of its class do not tell.', (what, { to = '', dry = false } = {}) => doesCpp(what, (project, p) => toDefinition(project, p.file, { at: p.pos, to: to && at(to) }), dry));
    define('toDeclaration(what, { to, dry })', 'Declare a C or C++ function that is only defined, in its class or the header, or make its declaration agree with the definition.', (what, { to = '', dry = false } = {}) => doesCpp(what, (project, p) => toDeclaration(project, p.file, { at: p.pos, to: to && at(to) }), dry));

    return { can: (file) => kindOf(file) !== '', rename: async (p, to, dry) => answer(await renameIn(await projectFor(app, p.file), p.file, { at: p.pos, to }), dry) };
}
