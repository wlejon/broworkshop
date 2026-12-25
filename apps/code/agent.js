// agent.js — the app's work as calls for an agent (lib/code/agent.js): `code.uses('load')`
// from bro-ctl does what Shift+F12 does, and answers with the places. The page for whoever
// calls them is lib/code/AGENT.md; `code.help()` is the list.
//
// What would lose work or leave this machine is asked of the user in a bar (asks.js),
// and is a job until it is answered.

import { Agent, editsOf, hunksOf, offsetOf, until } from '/lib/code/agent.js';
import { findConflicts } from '/lib/code/diffview.js';
import { Doc } from '/lib/code/document.js';
import { expand } from '/lib/code/find.js';
import { fromUri, uriKey } from '/lib/code/lsp/client.js';
import { symbols, toPosition, toRange, workspaceEdits } from '/lib/code/lsp/features.js';
import { mergeCode } from '/lib/code/merge/index.js';
import * as motion from '/lib/code/motion.js';
import { parseCall } from '/lib/code/skim.js';
import { kindOf, outlineOf } from '/lib/code/source.js';
import { readReport } from '/lib/code/testreport.js';
import { faultCalls } from './agentfaults.js';
import { refactorCalls } from './agentrefactor.js';
import { fs, isInside, keyOf, path, readText, relative, run } from './disk.js';
import { touching } from './git.js';
import { replacePlaces } from './results.js';
import { changedTexts, reviewOf, wholeReview } from './review.js';
import { runPiece } from './scratch.js';
import { searchFolder } from './search.js';

const SEVERITY = ['error', 'error', 'warning', 'info', 'hint'];
const plain = (text) => text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
const exists = (file) => fs.stat(file).then(() => true, () => false);

/** The calls, for `globalThis.code`. */
export function agentOf(app) {
    const agent = new Agent({ ask: (question, options) => app.asks.ask(question, options) });
    const at = (file) => { if (!file) throw new Error('Which file?'); return path.resolve(app.root || '.', file); };
    const short = (file) => relative(app.root, file);
    // Paths as an agent has them, wherever they are in an answer.
    const shorter = (x) => (Array.isArray(x) ? x.map(shorter) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === 'file' && typeof v === 'string' ? short(v) : shorter(v)])) : x);
    const need = () => { if (!app.root) throw new Error('No folder is open: openFolder(path)'); };
    // The names in the folder as its files are now. Without the index "nothing found" would be no answer.
    const indexed = async () => { need(); if (!app.project.on) throw new Error('The index is turned off in the settings ("index")'); await app.project.whole(); return app.project.names; };
    const taken = [];

    // The text of a file as it is here: what is typed in its tab, else what is on the disk.
    const textOf = async (file) => { const b = app.buffers.find(file); if (b) { await app.buffers.check(b); return b.doc.toString(); } return plain(await readText(file)); };
    const buffer = async (file) => {
        const there = app.buffers.find(file), b = there || await app.buffers.open(file);
        // The disk may have changed a moment ago, and the watcher not said so yet.
        if (there) await app.buffers.check(b); else app.drawTabs();
        if (b.conflict) throw new Error(`${short(file)} changed on the disk and in its tab: the user has to choose`);
        return b;
    };
    // Save what was changed here, but not what the user typed and has not saved.
    const saveClean = async (list) => { const left = []; for (const { b, was } of list) if (was) left.push(short(b.path)); else if (app.buffers.dirty(b)) await app.save(b); return left; };
    // A place with its line, in few words.
    const brief = (p) => ({ file: short(p.file), line: p.line, column: p.column, text: String(p.text ?? '').trim().slice(0, 300), ...(p.kind ? { kind: p.kind } : {}), ...(p.in ? { in: p.in } : {}), ...(p.given ? { given: p.given, args: p.args } : {}), ...(p.why ? { why: p.why } : {}) });
    const located = async (list) => {
        const texts = new Map(), out = [];
        for (const l of [].concat(list || [])) {
            const file = path.resolve(fromUri(l.targetUri || l.uri)), { start } = l.targetSelectionRange || l.range;
            if (!texts.has(file)) texts.set(file, new Doc(await textOf(file).catch(() => '')));
            out.push(brief({ file, line: start.line + 1, column: start.character + 1, text: texts.get(file).line(start.line), why: l.maybe ? 'only of that name: whose it is cannot be told' : '' }));
        }
        return out;
    };
    /** What a name or a place is about: { file, pos, name }; a name alone is where it is defined, when that is one place. */
    const place = async (what) => {
        if (typeof what === 'string') what = { name: what };
        if (what.file) {
            const file = at(what.file), doc = new Doc(await textOf(file)), pos = offsetOf(doc, what), w = motion.wordAt(doc, pos);
            return { file, pos, name: doc.slice(w.from, w.to) };
        }
        if (!what.name) throw new Error('A name, or { file, line, name }');
        const all = (await indexed()).definitions(what.name);
        if (all.length !== 1) return { file: '', pos: 0, name: what.name, all };
        const doc = new Doc(await textOf(all[0].file));
        return { file: all[0].file, pos: doc.pos(all[0].line - 1, all[0].column - 1), name: what.name, all };
    };
    // Ask the server of a place's file; null where there is none or it cannot do this.
    const byServer = async (p, can, method, more = {}) => (p.file ? app.servers.served(p.file, async ({ client, doc, uri }) => (client && client.capabilities[can] ? client.request(method, { textDocument: { uri }, position: toPosition(doc, p.pos), ...more }) : null)) : null);
    const define = (form, help, fn) => agent.define(form, help, fn);
    const did = (ok) => ({ done: !!ok, said: app.lastNote || '' });

    // ── Files ───────────────────────────────────────────────────────────────

    define('state()', 'The folder, the open files, the branch, the language servers, the debugger, and what runs.', () => ({
        root: app.root, active: app.active && app.active.path ? short(app.active.path) : '',
        open: app.buffers.list.map((b) => ({ file: b.path ? short(b.path) : b.name, unsaved: app.buffers.dirty(b), ...(b.conflict ? { conflict: true } : {}) })),
        git: app.git.state ? { branch: app.git.state.branch, upstream: app.git.state.upstream, ahead: app.git.state.ahead, behind: app.git.state.behind, changed: app.git.state.files.length, doing: app.git.state.doing } : null,
        servers: [...app.servers.running.values()].map((s) => ({ name: s.name, state: s.state })), index: { ready: app.project.names.ready, files: app.project.names.files.size, left: app.project.names.left },
        debug: app.debug.session ? app.debug.session.state : '', jobs: [...agent.jobs.values()].filter((j) => j.state !== 'done').map((j) => ({ job: j.id, what: j.what, state: j.state })),
    }));
    define('openFolder(path)', 'Open a folder. The one that is open is closed.', async (dir) => { const root = path.resolve(dir); await app.openRoot(root); if (keyOf(app.root || '.') !== keyOf(root)) throw new Error(app.lastNote); return { root: app.root }; });
    define('files(letters, { limit })', 'Files of the folder that .gitignore lets through; with letters, those that fit them, the best first.', async (text = '', { limit = 200 } = {}) => {
        need();
        const all = await app.allFiles();
        return text ? bro.search.fuzzy(text, all, { limit }).map((r) => r.item) : all.slice(0, limit);
    });
    define('read(file, { from, to })', 'A file as it is here, with what is typed and not saved; lines from 1, both included.', async (file, { from = 1, to = Infinity } = {}) => {
        const lines = (await textOf(at(file))).split('\n'), b = app.buffers.find(at(file));
        return { file: short(at(file)), lines: lines.length, from, text: lines.slice(from - 1, to).join('\n'), unsaved: !!b && app.buffers.dirty(b) };
    });
    define('show(file, { line, column })', 'Show the user a file, at a line.', async (file, { line = 1, column = 1 } = {}) => { if (!await app.openFile(at(file), { line, col: column, keep: true, focus: false })) throw new Error(app.lastNote); return { shown: short(at(file)), line }; });
    define('edit(file, edits, { save })', 'Change a file: [{ old, new, all }] or [{ from, to, text }] by lines (to = from - 1 puts lines in, no text takes them out). Saved, unless the user has unsaved changes in it or save is false.', async (file, edits, { save = true } = {}) => {
        const b = await buffer(at(file)), was = app.buffers.dirty(b), list = editsOf(b.doc, edits);
        b.doc.seal();
        app.formatter.edit(b, list);
        b.doc.seal();
        const left = save ? await saveClean([{ b, was }]) : [];
        return { file: short(b.path), edits: list.length, lines: b.doc.lines, saved: !app.buffers.dirty(b), ...(left.length ? { why: 'The user has changes in it that are not saved' } : {}) };
    });
    define('create(file, text)', 'Make a file that is not there yet, and the folders it is in.', async (file, text = '') => {
        file = at(file);
        await fs.mkdir(path.dirname(file), { recursive: true });
        if (await exists(file)) throw new Error(`${short(file)} is there already: edit(file, edits)`);
        await fs.writeFile(file, text);
        app.changedOnDisk(new Set([file]));
        return { file: short(file) };
    });
    define('move(from, to)', 'Give a file or a folder another name or place. Imports are not changed.', async (from, to) => {
        [from, to] = [at(from), at(to)];
        if (keyOf(from) !== keyOf(to) && await exists(to)) throw new Error(`${short(to)} is there already`);
        await fs.mkdir(path.dirname(to), { recursive: true });
        await fs.rename(from, to);
        app.buffers.moved(from, to);
        app.changedOnDisk(new Set([from, to]));
        return { from: short(from), to: short(to) };
    });
    define('remove(file)', 'Delete a file or a folder. Asks the user, who can take it back with Ctrl+Z in the list of files.', (file) => agent.job('remove', async ({ agree }) => {
        file = at(file);
        const { dir } = await fs.stat(file).then((s) => ({ dir: s.isDirectory() }));
        if (!await agree(`Delete ${short(file)}${dir ? ' and everything in it' : ''}?`)) return false;
        await app.tree.steps.remove(file);
        return { removed: short(file) };
    }));
    define('save(file)', 'Save a file, or without one all that have a name. What the user typed is saved too.', async (file = '') => {
        const list = file ? [app.buffers.find(at(file))].filter(Boolean) : app.buffers.list.filter((b) => b.path && app.buffers.dirty(b));
        const out = [];
        for (const b of list) { if (!await app.save(b)) throw new Error(app.lastNote); out.push(short(b.path)); }
        return { saved: out };
    });
    define('undo(file)', 'Take back the last change in a file that is open. The file is not saved by it.', async (file) => {
        const b = await buffer(at(file));
        if (b === app.active) app.editor.undo(); else b.doc.undo();
        return { file: short(b.path), unsaved: app.buffers.dirty(b) };
    });
    define('format(file)', 'Format a file as saving would, by the program the settings name, its language server, or rules that only change spaces.', async (file) => { const b = await buffer(at(file)), was = app.buffers.dirty(b); await app.servers.served(b.path, () => {}); const done = await app.formatter.format(b); if (done) await saveClean([{ b, was }]); return done ? { done, saved: !app.buffers.dirty(b) } : { done, why: app.lastNote }; });

    // ── Finding ─────────────────────────────────────────────────────────────

    define('search(text, { regex, caseSensitive, word, globs, limit })', 'Text in the folder, also what is typed and not saved. For a name, uses() is better: it leaves out comments and strings.', async (text, { limit = 200, ...options } = {}) => {
        need();
        const r = await searchFolder(app, text, options);
        if (!r) throw new Error('Another folder was opened');
        return { places: r.places.slice(0, limit).map(brief), found: r.places.length, more: r.ended || r.places.length > limit };
    });
    define('replace(text, with, { regex, caseSensitive, word, globs, dry })', 'Replace in the folder; with `dry`, only say where. Files in tabs are changed there and saved when they had nothing unsaved. takeBack(id) undoes it.', async (text, next, { dry = false, ...options } = {}) => {
        need();
        const r = await searchFolder(app, text, options);
        if (!r) throw new Error('Another folder was opened');
        const places = r.places.map((p) => ({ ...p, new: p.match ? (options.regex ? expand(next, p.match) : next) : undefined }));
        return dry ? { places: places.slice(0, 500).map((p) => ({ ...brief(p), new: p.new })), found: places.length, more: r.ended } : { ...await swap(places), more: r.ended };
    });
    define('takeBack(id)', 'Undo a replace, a rename or another refactoring that gave this number, in the files that nothing has changed since. Files that had nothing unsaved are saved.', async (id) => {
        const undo = taken[id - 1];
        if (!undo) throw new Error(`There is nothing to take back by ${id}`);
        taken[id - 1] = null;
        // What was saved with the change is saved without it.
        const tabs = app.buffers.list.filter((b) => b.path && !b.gone && !app.buffers.dirty(b)), left = await undo();
        await saveClean(tabs.filter((b) => !b.gone && !b.conflict).map((b) => ({ b, was: false })));
        return { left };
    });
    const swap = async (places) => {
        const tabs = [...new Set(places.map((p) => p.file))].map((f) => app.buffers.find(f)).filter(Boolean).map((b) => ({ b, was: app.buffers.dirty(b) }));
        const { count, files, skipped, failed, undo } = await replacePlaces(app, places), unsaved = await saveClean(tabs);
        app.project.touch(places.map((p) => p.file), 0);
        return { count, files, skipped, failed, unsaved, takeBack: taken.push(undo) };
    };
    define('symbols(letters, { limit, kind })', 'Definitions in the folder whose names fit some letters, the best first.', async (text = '', options = {}) => { const names = await indexed(); return names.find(text, options).map((d) => ({ ...d, file: short(d.file) })); });
    define('outline(file)', 'What a file defines, with lines from and to; for Python and Go also fields, variables, and what functions take.', async (file) => {
        file = at(file);
        if (/^(?:python|go)$/.test(kindOf(file))) return outlineOf(plain(await textOf(file)), file).map(({ takes, ...d }) => (takes === null ? d : { ...d, takes }));
        if (app.project.on && isInside(app.root, file)) { await app.project.whole(); const own = app.project.names.outline(file); if (own.length) return own.map(({ name, kind, line, end, within }) => ({ name, kind, line, end, within })); }
        return await app.servers.served(file, async ({ client, uri }) => ((client && await symbols(client, uri)) || []).map(({ name, kind, line }) => ({ name, kind, line: line + 1 })));
    });
    define('definition(what)', 'Where something is defined: what is a name, or { file, line, name } for the one used there.', async (what) => {
        const p = await place(what), r = p.all ? null : await byServer(p, 'definitionProvider', 'textDocument/definition'), list = await located(r);
        if (list.length) return { by: 'server', places: list };
        return { by: 'name', places: (p.all || (await indexed()).definitions(p.name)).map((d) => ({ name: d.name, kind: d.kind, file: short(d.file), line: d.line, end: d.end, within: d.within })) };
    });
    define('uses(what, { kind, limit })', 'Where something is used, as `by` its language server or by its name: definition, call, import, write, read. kind keeps one of these.', async (what, { kind = '', limit = 500 } = {}) => {
        const p = await place(what), r = kind ? null : await byServer(p, 'referencesProvider', 'textDocument/references', { context: { includeDeclaration: true } });
        if (r && r.length) return { by: 'server', places: (await located(r.slice(0, limit))), more: r.length > limit };
        const { places, more } = await (await indexed()).uses(p.name, { kind, limit });
        return { by: 'name', places: places.map(brief), more };
    });
    define('callers(call, { limit })', "Who calls a function, and with what: 'load', or 'load(null)' for null first, 'load(_, null)' second, 'load(..., null)' anywhere. given is yes or maybe, and why.", async (call, { limit = 500 } = {}) => {
        if (!parseCall(call) && !/^[\w$#]+$/.test(call)) throw new Error(`${call} is not a name or a call like load(null)`);
        const { places, more } = await (await indexed()).calls(call, { limit });
        return { places: places.map(brief), more };
    });
    define('hover(what)', 'What the language server says of something: its type and its documentation.', async (what) => {
        const r = await byServer(await place(what), 'hoverProvider', 'textDocument/hover');
        const text = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map(text).join('\n\n') : (c && c.value) || '');
        return r ? text(r.contents) : '';
    });

    // ── Language servers ────────────────────────────────────────────────────

    define('diagnostics(files, { wait })', 'Problems that language servers find in these files, or all they have told of. unsure lists files whose server had not answered in time, without those that have none.', async (files = [], { wait = 6000 } = {}) => {
        const out = [], unsure = [], none = [], add = (file, list) => { for (const d of list) out.push({ file: short(file), line: d.range.start.line + 1, column: d.range.start.character + 1, severity: SEVERITY[d.severity || 1], message: d.message, source: d.source || '', code: d.code ?? '' }); };
        files = [].concat(files);
        if (!files.length) for (const p of app.servers.problems()) add(p.path, p.list);
        await Promise.all(files.map(async (f) => {
            const file = at(f);
            await app.servers.served(file, async ({ client, doc, uri }) => {
                if (!client) { none.push(short(file)); return; }
                const said = () => client.diagnostics.get(uriKey(uri)), fresh = () => client.closed || (said() && said().of === doc.version);
                const end = Date.now() + wait;
                let sure = await until(client, ['diagnostics', 'close'], fresh, wait);
                // Servers tell of a file in parts, and may still be telling of it as it was closed before.
                for (let last = said(); sure && Date.now() < end && await until(client, ['diagnostics'], () => said() !== last, 400);) last = said();
                if (client.closed || !fresh()) sure = false;
                if (!sure) unsure.push(short(file));
                add(file, said() || []);
            });
        }));
        return { problems: out, unsure, none };
    });
    define('fixes(file, line, title)', 'What the language server offers at a line; with a title, do that one.', async (file, line, title = '') => {
        const b = await buffer(at(file)), was = app.buffers.dirty(b);
        return app.servers.served(b.path, async ({ client, doc, uri }) => {
            if (!client || !client.capabilities.codeActionProvider) return [];
            const range = toRange(doc, doc.lineStart(line - 1), doc.lineEnd(line - 1)), diagnostics = (client.diagnostics.get(uriKey(uri)) || []).filter((d) => d.range.start.line <= line - 1 && d.range.end.line >= line - 1);
            const list = (await client.request('textDocument/codeAction', { textDocument: { uri }, range, context: { diagnostics, triggerKind: 1 } }) || []).filter((x) => !x.disabled);
            if (!title) return list.map((x) => x.title);
            let action = list.find((x) => x.title === title);
            if (!action) throw new Error(`That is not offered here: ${list.map((x) => x.title).join('; ') || 'nothing is'}`);
            if (!action.edit && !action.command && client.capabilities.codeActionProvider.resolveProvider) action = await client.request('codeAction/resolve', action) || action;
            return agent.job('fix', async ({ agree }) => {
                if (action.edit && !await app.servers.apply(action.edit, { agree })) return false;
                const command = typeof action.command === 'string' ? action : action.command;
                if (command) {
                    // The server's edits come back while the command runs: a dialog then would hold the page.
                    const { agree: before } = app.servers;
                    app.servers.agree = agree;
                    try { await client.request('workspace/executeCommand', { command: command.command, arguments: command.arguments }); } finally { app.servers.agree = before; }
                }
                return { done: true, unsaved: await saveClean([{ b, was }]) };
            });
        });
    });
    define('rename(what, to, { byName, dry })', 'Give something another name in every file, by its language server; without one, in JavaScript, C, C++, Python and Go, by what each name is bound to. byName: true changes every word of that name that is code and not in a comment or a string; dry only says where.', (what, to, { byName = false, dry = false } = {}) => agent.job('rename', async ({ agree }) => {
        if (!/^[^\s()]+$/.test(to || '')) throw new Error('To what?');
        const p = await place(what), edit = byName || app.servers.hasOwn(p.file) ? null : await byServer(p, 'renameProvider', 'textDocument/rename', { newName: to });
        if (edit) {
            const parts = workspaceEdits(edit), files = [...new Set(parts.filter((x) => !x.kind).map((x) => path.resolve(fromUri(x.uri))))];
            if (dry) return { by: 'server', files: parts.map((x) => (x.kind ? { [x.kind]: short(fromUri(x.newUri || x.uri)) } : { file: short(fromUri(x.uri)), edits: x.edits.length })) };
            const were = new Map(files.map((f) => { const b = app.buffers.find(f); return [f, !!b && app.buffers.dirty(b)]; }));
            if (!await app.servers.apply(edit, { agree })) return false;
            const unsaved = await saveClean(files.map((f) => ({ b: app.buffers.find(f), was: were.get(f) })).filter((x) => x.b));
            return { by: 'server', files: files.map(short), unsaved };
        }
        if (!byName && refactor.can(p.file)) {
            const r = await refactor.rename(p, to, dry);
            return r.refused ? { by: 'scopes', ...r, why: 'byName: true changes every word of this name, which may be of several things' } : { by: 'scopes', ...r };
        }
        const { places, more } = await (await indexed()).uses(p.name, { limit: 20000 });
        if (more) throw new Error(`${p.name} is used in more than 20000 places`);
        if (dry || !byName) return { by: 'name', done: false, places: places.slice(0, 500).map(brief), found: places.length, ...(dry ? {} : { why: `No language server can rename it. byName: true changes these ${places.length} places, which may be of several things with one name` }) };
        return { by: 'name', ...await swap(places.map((x) => ({ ...x, new: to }))) };
    }));

    const refactor = refactorCalls({ app, define, at, short, place, textOf, saveClean, taken });

    // ── Tests ───────────────────────────────────────────────────────────────

    // What runs a folder's tests, by what is in it.
    const testing = async () => {
        const own = app.settings.data.test;
        if (own && own.command) return own;
        const has = (name) => exists(path.join(app.root, name));
        const pack = await has('package.json') ? JSON.parse(await readText(path.join(app.root, 'package.json')).catch(() => '{}')) : {};
        if (pack.scripts && pack.scripts.test) return { command: 'npm', args: ['test', '--silent'], shell: true };
        if (await has('Cargo.toml')) return { command: 'cargo', args: ['test'] };
        if (await has('go.mod')) return { command: 'go', args: ['test', './...'] };
        if (await has('pytest.ini') || await has('pyproject.toml') || await has('conftest.py')) return { command: 'python', args: ['-m', 'pytest', '-q'] };
        throw new Error('What runs the tests here is not known: give { command, args }, or the setting "test"');
    };
    define('test({ command, args, cwd, shell, timeout, wait })', 'Run tests, or a build, and read what failed: { code, passed, failed, failures: [{ name, message, places }], problems }. Without a command: what the setting "test" names, or npm, cargo, go or pytest.', ({ wait, ...given } = {}) => agent.job('test', async ({ signal, said }) => {
        need();
        const t = given.command ? given : { ...await testing(), ...given }, cwd = path.resolve(app.root, t.cwd || '.');
        const r = await run(t.command, t.args || [], cwd, { shell: !!t.shell, timeout: t.timeout || 0, hear: said, started: (child) => signal.addEventListener('abort', () => child.kill()) });
        if (r.code === -1) throw new Error(`${t.command} could not be started: ${r.error}`);
        const report = readReport(`${r.text}\n${r.error}`), texts = new Map();
        // Places in files that are here, with their lines; a path may be from where it ran or from the folder.
        const real = async (p) => {
            for (const file of [path.resolve(cwd, p.file), path.resolve(app.root, p.file)]) {
                if (!texts.has(file)) texts.set(file, await textOf(file).then((x) => x.split('\n'), () => null));
                const lines = texts.get(file);
                if (lines) return { ...p, file: short(file), text: (lines[p.line - 1] || '').trim().slice(0, 300) };
            }
            return null;
        };
        const all = async (list) => (await Promise.all(list.map(real))).filter(Boolean);
        for (const f of report.failures) f.places = await all(f.places);
        report.problems = await Promise.all(report.problems.map(async (p) => await real(p) || p));
        return { ran: [t.command, ...(t.args || [])].join(' '), code: r.code, ok: r.code === 0, ...report, ...(r.code && !report.failures.length && !report.problems.length ? { end: `${r.text}\n${r.error}`.trim().slice(-3000) } : {}) };
    }, { wait }));

    define('scratch(what, { file, given, timeout, wait })', "Run a piece of JavaScript with bronze and see what each line held. what is code, with file as if it stood at that file's end and could use what it has, or { file, from, to } for lines of a file; given: { name: 'expression' } for names that only exist inside a function. It really runs: what it does is done.", (what, { file = '', given = {}, timeout = 30000, wait } = {}) => agent.job('scratch', async ({ signal }) => {
        const own = typeof what === 'string', of = own ? file : what.file, where = of ? at(of) : path.join(app.root || bro.app.cwd, 'scratch.js'), body = of ? await textOf(where) : '', doc = new Doc(own ? `${body}\n${what}` : body);
        const first = own ? doc.lineOf(body.length + 1) : 0, piece = own ? { from: body.length + 1, to: doc.length } : { from: doc.lineStart((what.from || 1) - 1), to: doc.lineEnd(Math.min(what.to || (what.from ? what.from : doc.lines), doc.lines) - 1) };
        const r = await runPiece(app, { file: where, text: doc.toString(), ...piece, given, timeout, signal });
        if (r.lost) throw new Error(`These only exist inside a function: ${r.lost.map((l) => `${l.name} (line ${l.line})`).join(', ')}. Say what they are: given: { ${r.lost[0].name}: '...' }`);
        const line = (n) => (n > first ? n - first : 0);
        return { ok: !r.error && !r.ended, values: r.events.filter((e) => e.kind === 'value' || e.kind === 'does').slice(-500).map((e) => ({ line: line(e.line), ...(e.name ? { name: e.name } : {}), value: e.text, ...(e.n > 1 ? { n: e.n } : {}) })), printed: r.events.filter((e) => e.kind === 'said' || e.kind === 'printed').slice(-500).map((e) => ({ ...(e.line ? { line: line(e.line) } : {}), text: e.text })), error: r.error && { ...r.error, line: line(r.error.line) }, taken: r.taken, ...(r.missing.length ? { missing: r.missing } : {}), ...(r.plain ? { why: 'Values are only shown for JavaScript without types' } : {}), ...(r.ended ? { ended: r.ended } : {}) };
    }, { wait }));

    // ── The debugger ────────────────────────────────────────────────────────

    const session = () => { const s = app.debug.session; if (!s || s.state === 'ended') throw new Error('Nothing is being debugged: debug(config)'); return s; };
    const output = [];
    app.on('output', (e) => { output.push({ kind: e.kind, text: e.text }); if (output.length > 2000) output.splice(0, 1000); });
    const frame = (n) => { const s = session(), f = s.frames[n]; if (!f) throw new Error(s.state === 'stopped' ? `There is no frame ${n}` : 'It is not stopped'); return f; };
    const whereabouts = async () => {
        const s = app.debug.session;
        if (!s) return { state: '' };
        const frames = s.frames.slice(0, 30).map((f) => ({ name: f.name, file: f.path ? short(f.path) : '', line: f.line })), top = s.frames.find((f) => f.path);
        const text = top ? (await textOf(top.path).catch(() => '')).split('\n')[top.line - 1] || '' : '';
        return { state: s.state, why: s.why || '', frames, text: text.trim() };
    };
    // Until it stops somewhere, ends, or has run for a while.
    const settled = async (s, old, wait) => { await until(s, ['state', 'frames'], () => s.state === 'ended' || (s.state === 'stopped' && s.frames.length > 0 && s.frames !== old), wait); return whereabouts(); };
    define('breakpoint(file, line, { condition, log, off })', 'Stop at a line; with a condition only then, with log print it and go on, { off: true } takes it away.', async (file, line, { condition = '', log = '', off = false } = {}) => {
        file = at(file);
        const { debug } = app, there = debug.list(file).find((b) => b.line === line);
        if (there) debug.drop(file, there);
        if (!off) debug.add(file, { line, condition: condition || undefined, logMessage: log || undefined });
        return debug.all().map(({ file: f, b }) => ({ file: short(f), line: b.line, condition: b.condition || '', log: b.logMessage || '', ...(b.verified === undefined ? {} : { verified: b.verified }) }));
    });
    define('debugChoices()', 'What can be debugged: what .vscode/launch.json lists and what the shown file is.', () => app.debug.choices());
    define('debug(config, { wait })', "Start a program under the debugger: the label of a choice, or a configuration as launch.json has it, or { type: 'bro', request: 'launch', app: folder }. Answers where it stopped, or that it runs. Files with unsaved changes are saved.", async (config, { wait } = {}) => {
        if (typeof config === 'string') { const all = await app.debug.choices(), c = all.find((x) => x.label === config); if (!c) throw new Error(`Not a choice: ${all.map((x) => x.label).join('; ')}`); ({ config } = c); }
        if (/\$\{(?:input|command):/.test(JSON.stringify(config))) throw new Error(`This has something to fill in: ${JSON.stringify(config)}`);
        return agent.job('debug', async ({ signal }) => {
            output.length = 0;
            signal.addEventListener('abort', () => app.debug.stop());
            const s = await app.debug.start(config.app ? { ...config, app: at(config.app) } : config);
            if (!s) throw new Error(app.lastNote);
            // Short: a program that runs on is an answer too.
            await until(s, ['state'], () => s.state !== 'starting', 60000);
            return settled(s, null, 3000);
        }, { wait });
    });
    define('step(how, { wait })', "Go on: 'next' (over), 'stepIn', 'stepOut' or 'continue'. Answers where it stopped, or state running after `wait` ms.", async (how = 'next', { wait = 5000 } = {}) => {
        if (!['next', 'stepIn', 'stepOut', 'continue'].includes(how)) throw new Error("How is 'next', 'stepIn', 'stepOut' or 'continue'");
        const s = session(), old = s.frames;
        if (s.state !== 'stopped') throw new Error('It is not stopped: pause()');
        await s.go(how);
        return settled(s, old, wait);
    });
    define('pause()', 'Stop a program that runs where it is.', async () => { const s = session(); await s.pause(); return settled(s, null, 5000); });
    define('where()', 'Whether it runs or is stopped, and the stack.', whereabouts);
    define('variables({ frame, of })', "The variables of a frame (0 is the top one); of: ['point', 'x'] looks into one.", async ({ frame: n = 0, of = [] } = {}) => {
        const s = session(), brief1 = (v) => ({ name: v.name, value: String(v.value).slice(0, 500), type: v.type, ...(v.ref ? { more: true } : {}) });
        const scopes = (await s.scopes(frame(n))).filter((x) => !x.slow && x.name !== 'Global');
        const lists = await Promise.all(scopes.map(async (x) => ({ scope: x.name, all: await s.children(x.ref) })));
        if (!of.length) return lists.map((x) => ({ scope: x.scope, variables: x.all.slice(0, 200).map(brief1) }));
        let list = lists.flatMap((x) => x.all), v = null;
        for (const name of [].concat(of)) {
            v = list.find((x) => x.name === name);
            if (!v) throw new Error(`There is no ${name} in ${list.slice(0, 40).map((x) => x.name).join(', ')}`);
            list = v.ref ? await s.children(v.ref) : [];
        }
        return { ...brief1(v), children: list.slice(0, 500).map(brief1) };
    });
    define('evaluate(text, { frame })', 'What an expression is in a frame of the program. It runs there: it can change things.', async (text, { frame: n = 0 } = {}) => { const s = session(), v = await s.evaluate(text, s.state === 'stopped' ? frame(n) : null); return { value: v.value, type: v.type }; });
    define('output({ last })', 'What the program that is or was debugged printed.', ({ last = 100 } = {}) => output.slice(-last));
    define('stopDebugging()', 'End it.', async () => { await app.debug.stop(); return whereabouts(); });

    // ── Git ─────────────────────────────────────────────────────────────────

    const repo = async () => { await app.git.found; if (!app.git.repo) throw new Error(app.root ? 'This folder is not in a git repository' : 'No folder is open'); await app.git.refresh(); if (!app.git.state) throw new Error(app.git.why); return app.git.repo; };
    faultCalls({ app, agent, define, at, short, shorter, need, place, textOf, repo, testing });
    const { sync } = app.gitPanel;
    const known = (r, file) => { const name = r.name(at(file)), f = app.git.state.files.find((x) => x.path === name); if (!f) throw new Error(`Nothing is changed in ${name}`); return f; };
    const act = async (fn) => { if (!await app.git.act(fn)) throw new Error(app.lastNote); };
    // What is staged of a file against the last commit, or what is here against what is staged.
    const parts = async (r, f, staged) => {
        const before = await r.text(staged ? 'HEAD' : '', staged && f.from ? f.from : f.path) || '', after = staged ? await r.text('', f.path) || '' : f.work === 'D' ? '' : await textOf(r.file(f.path));
        if ((before + after).includes('\0')) throw new Error(`${f.path} is not a text file`);
        return hunksOf(plain(before), plain(after));
    };
    // The hunks or lines that were named, in the form of git.js takePart().
    const chosen = (list, { hunks, lines }) => {
        if (lines) return touching(lines[0] - 1, (lines[1] ?? lines[0]) - 1);
        const wanted = [].concat(hunks), missing = wanted.filter((id) => !list.some((x) => x.id === id));
        if (missing.length) throw new Error(`No longer there: ${missing.join(', ')}. Look at changes(file) again`);
        const key = (x) => [x.a0, x.a1, x.b0, x.b1].join(), keys = new Set(list.filter((x) => wanted.includes(x.id)).map((x) => key(x.at)));
        return (x) => keys.has(key(x));
    };
    define('status()', 'The branch, what is staged and why, what is changed, and conflicts.', async () => {
        await repo();
        const { files, ...rest } = app.git.state;
        return { ...rest, staged: files.filter((f) => !f.conflict && f.index !== '.').map((f) => ({ file: f.path, how: f.index, ...(f.from ? { from: f.from } : {}), reasons: app.git.reasons.get(f.path) || [] })), changed: files.filter((f) => !f.conflict && f.work !== '.').map((f) => ({ file: f.path, how: f.work })), conflicts: files.filter((f) => f.conflict).map((f) => f.path) };
    });
    define('changes(file, { staged })', 'The changes in a file by hunk: [{ id, line, removed, added }]; staged: those against the last commit that are staged.', async (file, { staged = false } = {}) => { const r = await repo(); return (await parts(r, known(r, file), staged)).map(({ at: where, ...x }) => x); });
    define('review(base, head)', "What a change does, by structure: text is short and to be read first; then moved, renamed, signatures, behaviour, added, removed, exports, stale (who still uses what is no longer so), risks and tests. base is a commit or a branch, 'HEAD' when left out; head another, 'staged', or 'work', the files as they are. Who uses what is told by the files as they are now. reviewFile(file) tells more of one file.", (base = 'HEAD', head = 'work') => agent.job('review', async () => {
        await repo();
        if (typeof base !== 'string' || typeof head !== 'string') throw new Error("review(base, head) takes commits: review('main', 'work')");
        const { files, left } = await changedTexts(app, base, head), r = shorter(await wholeReview(app, files));
        return { ...r, behaviour: r.behaviour.map((b) => ({ ...b, tests: b.tests.map(short) })), files: r.files.map((f) => ({ ...f, ...(f.from ? { from: short(f.from) } : {}) })), left };
    }));
    define('reviewFile(file, { base, head })', 'The functions of one file that a change touches, with callers and the tests that use them, and what is worth a second look (risks: a check that is gone, another default, an error nobody hears of). base and head as in review().', async (file, { base = 'HEAD', head = 'work' } = {}) => {
        await repo();
        const f = (await changedTexts(app, base, head)).files.find((x) => keyOf(x.file) === keyOf(at(file)));
        if (!f) throw new Error(`${short(at(file))} is not changed between ${base} and ${head}`);
        const r = await reviewOf(app, f);
        return { file: short(f.file), risks: r.risks, functions: r.functions.map(({ callers, tests, ...x }) => ({ ...x, callers: { count: callers.count, more: callers.more, places: callers.places.slice(0, 20).map(brief) }, tests: tests.map((t) => ({ file: short(t.file), lines: t.places.map((p) => p.line) })) })), by: app.project.on ? 'name' : 'lines alone: there is no index' };
    });
    define('stage(file, { hunks, lines, reason })', 'Stage some hunks of a file by their ids, or lines [from, to], or all of it. The reason is shown to the user beside it until it is committed.', async (file, { hunks = null, lines = null, reason = '' } = {}) => {
        const r = await repo(), f = known(r, file);
        if (f.conflict) throw new Error(`${f.path} is in conflict: settle(file, { text })`);
        let staged = true;
        if ((hunks || lines) && f.work === 'D') throw new Error(`${f.path} is deleted: stage it whole`);
        if (hunks || lines) {
            const pick = chosen(await parts(r, f, false), { hunks, lines }), b = app.buffers.find(r.file(f.path)), text = f.work === 'D' ? '' : b ? b.doc.fileText() : await readText(r.file(f.path));
            if (b && b.conflict) throw new Error(`${f.path} changed on the disk and in its tab: the user has to choose`);
            await act(async () => { staged = await r.stagePart(f.path, text, pick); });
        } else {
            const b = app.buffers.find(r.file(f.path));
            if (b && app.buffers.dirty(b)) throw new Error(`${f.path} has changes that are not saved: save(file), or stage by hunks`);
            await act(() => r.stage([f.path]));
        }
        if (staged && reason) { app.git.reasons.set(f.path, [...(app.git.reasons.get(f.path) || []), reason]); app.emit('git'); }
        return { staged, file: f.path, left: app.git.state.files.some((x) => x.path === f.path && x.work !== '.') };
    });
    define('unstage(file, { hunks, lines })', 'Take hunks (ids of changes(file, { staged: true })), lines or all of a file out of what is staged. The file is not changed.', async (file, { hunks = null, lines = null } = {}) => {
        const r = await repo(), f = known(r, file);
        if ((hunks || lines) && (f.from || f.index === 'D')) throw new Error(`${f.path} is ${f.from ? 'renamed' : 'deleted'}: unstage it whole`);
        let done = true;
        if (hunks || lines) { const pick = chosen(await parts(r, f, true), { hunks, lines }); await act(async () => { done = await r.stagePart(f.path, null, pick, true); }); } else await act(() => r.unstage(f.from ? [f.path, f.from] : [f.path], app.git.state.first));
        return { unstaged: done, file: f.path };
    });
    define('commit(message, { reasons })', 'Commit what is staged, here; reasons: true puts the reasons it was staged for under the message.', async (message, { reasons = false } = {}) => {
        const r = await repo(), { files, doing } = app.git.state;
        if (!message || !message.trim()) throw new Error('A commit needs a message');
        if (files.some((f) => f.conflict)) throw new Error('There are conflicts to settle first');
        if (!doing && !files.some((f) => f.index !== '.')) throw new Error('Nothing is staged');
        const why = reasons ? [...app.git.reasons].map(([name, list]) => list.map((t) => `- ${name}: ${t}`).join('\n')).join('\n') : '';
        await act(() => r.commit(why ? `${message.trim()}\n\n${why}` : message));
        const [c] = await r.log({ count: 1 });
        return { hash: c.hash, subject: c.subject };
    });
    define('log({ file, count })', 'The last commits, of a file when it is named.', async ({ file = '', count = 20 } = {}) => { const r = await repo(); return (await r.log({ name: file ? r.name(at(file)) : '', count })).map((c) => ({ ...c, time: new Date(c.time).toISOString() })); });
    define('blame(file, { from, to })', 'Who wrote these lines, in which commit.', async (file, { from = 1, to = from } = {}) => {
        file = at(file);
        const r = await app.git.repoFor(file);
        if (!r) throw new Error(`${short(file)} is not in a git repository`);
        const { lines, commits } = await r.blame(r.name(file), await textOf(file));
        return lines.slice(from - 1, to).map((hash, i) => { const c = commits.get(hash); return { line: from + i, ...(c.none ? { none: true } : { hash, author: c.author, time: new Date(c.time).toISOString(), subject: c.subject }) }; });
    });
    define('branches()', 'The branches, here and on the remotes as they were last seen.', async () => (await (await repo()).branches()).map((b) => ({ ...b, time: new Date(b.time).toISOString() })));
    define('switchTo(name)', 'Go to a branch. Git refuses when changes would be lost.', async (name) => { const r = await repo(), b = (await r.branches()).find((x) => x.name === name); if (!b) throw new Error(`There is no branch ${name}`); return did(await sync.switchTo(b)); });
    define('branch(name, { from })', 'Make a branch and go to it.', async (name, { from = '' } = {}) => { await repo(); return did(await sync.create(name, from)); });
    define('deleteBranch(name)', 'Delete a branch that is here. Asks the user.', (name) => agent.job('delete a branch', async ({ agree }) => { await repo(); return did(await sync.remove(name, { agree })); }));
    define('merge(name, { how })', "Bring a branch into this one, how 'merge' or 'rebase'. Conflicts, when there are any, are in status().", (name, { how = 'merge' } = {}) => agent.job('merge', async () => { await repo(); const ok = await sync.join(name, how); return { ...did(ok), conflicts: app.git.state.files.filter((f) => f.conflict).map((f) => f.path) }; }));
    define('conflict(file)', "A file in conflict: its texts base, ours and theirs, and its text with the marks, whose lines are in marks. merged is the three merged by what is in them and not by lines: { text, conflicts, places: [{ line, name }], renamed, broken }, often with less to settle; settle(file, { text }) takes it when it is right.", async (file) => {
        const r = await repo(), f = known(r, file), text = f.work === 'D' ? '' : await textOf(r.file(f.path)).catch(() => ''), sides = await r.sides(f.path);
        const merged = sides.ours === null || sides.theirs === null ? null : mergeCode(...[sides.base || '', sides.ours, sides.theirs].map(plain), { file: f.path });
        return { file: f.path, ...sides, text, marks: findConflicts(text).map((c) => ({ from: c.start + 1, middle: c.middle + 1, to: c.end + 1 })), merged };
    });
    define("settle(file, { text, take })", "Settle a conflict: with the file's whole text as it is to be, or with one side whole, take: 'ours' or 'theirs', which asks the user.", (file, { text = null, take = '' } = {}) => agent.job('settle', async ({ agree }) => {
        const r = await repo(), f = known(r, file);
        if (!f.conflict) throw new Error(`${f.path} is not in conflict`);
        if (take) { if (take !== 'ours' && take !== 'theirs') throw new Error("take is 'ours' or 'theirs'"); return did(await sync.take(f, take, { agree })); }
        if (text === null) throw new Error('Give the text, or take');
        if (findConflicts(plain(text)).length) throw new Error('The text still has conflict marks');
        if (!await exists(r.file(f.path))) await fs.writeFile(r.file(f.path), '');
        const b = await buffer(r.file(f.path));
        b.doc.replaceAll(plain(text));
        if (!await app.save(b)) throw new Error(app.lastNote);
        await act(() => r.stage([f.path]));
        return { settled: f.path, left: app.git.state.files.filter((x) => x.conflict).map((x) => x.path) };
    }));
    define('goOn()', 'Go on with a merge or a rebase whose conflicts are settled.', () => agent.job('go on', async () => { await repo(); return did(await sync.goOn()); }));
    define('abort()', 'Give up a merge or a rebase. Asks the user.', () => agent.job('abort', async ({ agree }) => { await repo(); return did(await sync.abort({ agree })); }));
    define('discard(files)', 'Lose what is changed and not staged in some files. Asks the user.', (files) => agent.job('discard', async ({ agree }) => { const r = await repo(), list = [].concat(files).map((f) => known(r, f)).filter((f) => f.work !== '.' && !f.conflict); if (!list.length) throw new Error('Nothing in them is changed and not staged'); return did(await app.gitPanel.discard(list, { agree })); }));
    define('fetch()', 'Ask the remotes what is new. Changes no file and sends nothing.', () => agent.job('fetch', async () => { await repo(); return did(await sync.fetch()); }));
    define('pull({ how })', "Bring in what the remote has; how is 'merge' or 'rebase' where both sides have commits.", ({ how = '' } = {}) => agent.job('pull', async () => {
        await repo();
        if (!await sync.fetch()) return did(false);
        const { ahead, behind } = app.git.state;
        if (ahead && behind && how !== 'merge' && how !== 'rebase') throw new Error(`Both sides have commits, ${ahead} here and ${behind} there: how is 'merge' or 'rebase'`);
        return did(await sync.pull({ how }));
    }));
    define('push({ remote })', 'Send the branch to its remote. Asks the user, with what goes where; never by force.', ({ remote = '' } = {}) => agent.job('push', async ({ agree }) => { await repo(); return did(await sync.push({ agree, remote })); }));

    return agent.calls;
}
