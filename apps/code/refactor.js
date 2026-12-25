// refactor.js — changes to JavaScript, C++, Python and Go (lib/code/) that keep what it does: asked for here,
// shown before they are made with what could not be told, and taken back.

import { clear, h } from '/lib/kit/dom.js';
import { keyText } from '/lib/kit/keys.js';
import { counterpart, toDeclaration, toDefinition } from '/lib/code/cpp/declare.js';
import { toAsync } from '/lib/code/js/awaited.js';
import { groupsOf, splitFile } from '/lib/code/js/split.js';
import { extractFunction, extractVariable, inline } from '/lib/code/js/refactor.js';
import { changeSignature, moveSymbol, paramsIn, signatureOf } from '/lib/code/js/modules.js';
import { projectOf, projectOfOne } from '/lib/code/js/project.js';
import { changeForm, renameIn, tidyImports } from '/lib/code/source.js';
import { fs, isInside, keyOf, nameOf, path, readText, relative, remove } from './disk.js';
import { Results } from './results.js';

const plain = (text) => text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');

// Edits of a text with \n as its line ends, done to the text as the file has it.
function intoFile(raw, edits) {
    const bom = raw[0] === '\ufeff' ? 1 : 0, eol = /\r\n?|\n/.exec(raw);
    let out = raw.slice(0, bom), at = bom, pos = 0, from = bom;
    const to = (target) => { while (pos < target) { at += raw[at] === '\r' && raw[at + 1] === '\n' ? 2 : 1; pos++; } return at; };
    for (const e of edits) { const a = to(e.from); out += raw.slice(from, a) + e.text.replace(/\n/g, eol ? eol[0] : '\n'); from = to(e.to); }
    return out + raw.slice(from);
}

/**
 * Do a plan: in the tabs of files that are open, on the disk in the others. When a file is no longer as
 * it was planned from, nothing is done and it throws. Answers { files, tabs: [{ b, was }], undo }, `was`
 * whether a tab had unsaved changes before.
 */
export async function applyPlan(app, plan) {
    if (plan.refused) throw new Error(plan.refused);
    const work = [], done = [], { buffers } = app;
    for (const c of plan.changes) {
        const b = buffers.find(c.file), changed = () => { throw new Error(`${nameOf(c.file)} was changed meanwhile: nothing was done`); };
        if (c.fresh) { if (b || await fs.stat(c.file).then(() => true, () => false)) throw new Error(`${nameOf(c.file)} is there already`); work.push({ c }); continue; }
        if (b) {
            await buffers.check(b);
            if (b.conflict || b.gone) throw new Error(`${b.name} is not the same on the disk and in its tab`);
            if (b.doc.toString() !== c.before) changed();
            work.push({ c, b, was: buffers.dirty(b) });
            continue;
        }
        const raw = await readText(c.file);
        if (raw.includes('\ufffd')) throw new Error(`${nameOf(c.file)} is not all UTF-8`);
        if (plain(raw) !== c.before) changed();
        work.push({ c, raw });
    }
    const files = plan.changes.map((c) => c.file), fresh = plan.changes.filter((c) => c.fresh).map((c) => c.file);
    // Take it back in every file that nothing else has changed since.
    const undo = async () => {
        let left = 0;
        for (const d of done.splice(0)) {
            try {
                const b = d.b || buffers.find(d.file);
                if (d.b) {
                    if (b.doc.version !== d.version) { left++; continue; }
                    if (b === app.active) app.editor.undo(); else b.doc.undo();
                } else if ((b && buffers.dirty(b)) || await readText(d.file) !== d.after) left++;
                else if (d.before === null) await remove(d.file);
                else await fs.writeFile(d.file, d.before);
            } catch { left++; }
        }
        await buffers.checkAll();
        if (fresh.length) app.changedOnDisk(new Set(fresh));
        app.project.touch(files, 0);
        return left;
    };
    try {
        for (const { c, b, raw } of work) {
            if (b) {
                if (b.doc.toString() !== c.before) throw new Error(`${b.name} was changed meanwhile`);
                b.doc.seal();
                app.formatter.edit(b, c.edits);
                b.doc.seal();
                done.push({ b, file: c.file, version: b.doc.version });
            } else {
                const after = c.fresh ? c.after : intoFile(raw, c.edits);
                if (c.fresh) await fs.mkdir(path.dirname(c.file), { recursive: true });
                done.push({ file: c.file, before: c.fresh ? null : raw, after });
                await fs.writeFile(c.file, after);
            }
        }
    } catch (e) { await undo(); throw e; }
    if (fresh.length) app.changedOnDisk(new Set(fresh));
    app.project.touch(files, 0);
    return { files, tabs: work.filter((w) => w.b).map(({ b, was }) => ({ b, was })), undo };
}

/** What the refactorings go by: the folder's index, or one file where there is none. */
export async function projectFor(app, file) {
    const read = (f) => app.project.read(f);
    if (!app.project.on || !isInside(app.root, file)) return projectOfOne(read, keyOf);
    await app.project.whole();
    const pages = async () => (await app.allFiles()).filter((f) => /\.html?$/i.test(f)).slice(0, 500).map((f) => path.join(app.root, f));
    return projectOf(app.project.names, { root: app.root, pages });
}

/** A plan of another name for what stands at an offset: in JavaScript the language service makes it, which knows members too. */
export async function planRename(app, file, { at, to }) {
    const own = /\.[cm]?js$/i.test(file) ? await app.servers.renamePlan(file, at, to) : null;
    return own || renameIn(await projectFor(app, file), file, { at, to });
}

const SCRIPT = /^(?:javascript|typescript)$/, NATIVE = /^(?:c|cpp)$/, OTHER = /^(?:python|go)$/, TIDY = /^(?:c|cpp|python|go)$/, ANY = /^(?:javascript|typescript|c|cpp|python|go)$/;
const WHAT = new Map([[SCRIPT, 'JavaScript'], [NATIVE, 'C and C++'], [TIDY, 'C, C++, Python and Go'], [ANY, 'JavaScript, C, C++, Python and Go']]);
const RENAME = ['Rename in every file', 'rename'], REPLACE = ['Replace by form in the folder', 'replaceCode'];
const FOR_SCRIPT = [RENAME, ['Extract a function', 'extractFunction'], ['Extract a variable', 'extractVariable'], ['Inline', 'inline'], ['Change the parameters', 'signature'], ['Move to another file', 'move'], ['Callbacks to async and await', 'toAsync'], ['Split this file by what belongs together', 'split'], REPLACE];
const FOR_NATIVE = [RENAME, ['Go to the declaration or the definition', 'counterpart'], ['Make the definition, or make it agree', 'toDefinition'], ['Make the declaration, or make it agree', 'toDeclaration'], ['Tidy the #includes', 'tidyImports'], REPLACE];
const FOR_OTHER = [RENAME, ['Tidy the imports', 'tidyImports'], REPLACE];

export class Refactorings {
    constructor(el, app) {
        Object.assign(this, { app, plan: null, back: null });
        this.head = h('div.form');
        this.files = h('div');
        const unsure = h('div');
        this.told = h('div.quiet', { hidden: true });
        this.unsure = new Results(unsure, app);
        el.append(this.head, this.files, this.told, unsure);
        app.editor.own.rename = () => { this.rename(); };
        this.draw();
    }

    // The file, the place and what is chosen in the text that is shown.
    here(only = SCRIPT) {
        const { active, editor } = this.app, { anchor, head } = editor.main;
        if (!active) return null;
        if (!active.path) { this.app.note('Save it first: it has no name yet', 'warning'); return null; }
        if (!only.test(editor.language)) { this.app.note(`This is only for ${WHAT.get(only)}, not ${editor.language}`, 'warning'); return null; }
        return { file: active.path, at: head, from: Math.min(anchor, head), to: Math.max(anchor, head), word: this.app.project.wordAt(head) };
    }

    async run(make, only = SCRIPT) {
        const place = this.here(only);
        if (!place) return;
        try {
            // The names of the whole folder may take a while: who asks something first need not wait for them.
            const project = make.length > 1 ? await projectFor(this.app, place.file) : null, plan = await make(place, project);
            if (plan) await this.propose(plan);
        } catch (e) { this.app.note(e.message, 'error'); }
    }

    /** Show a plan. One that is of the shown file alone and leaves no question is done at once. */
    async propose(plan) {
        const { app } = this, [first] = plan.changes;
        this.plan = plan;
        this.back = null;
        if (!plan.refused && plan.changes.length === 1 && !plan.unsure.length && app.active && keyOf(first.file) === app.active.key) { await this.apply(); return; }
        app.showSide('refactor');
        this.draw();
        if (plan.refused) app.note(plan.refused, 'warning'); else this.look(first);
    }

    look(c) { this.app.compare(c.before || '', `${nameOf(c.file)}: now, and after "${this.plan.title}"`, { modified: c.after, path: c.file, plan: true }); this.seen = c; }
    lookAgain() { const { plan, seen } = this; if (plan && !plan.refused && plan.changes.includes(seen)) this.look(seen); }

    async apply() {
        const { app, plan } = this;
        if (!plan || plan.refused) return false;
        try {
            const { files, tabs, undo } = await applyPlan(app, plan);
            this.plan = null;
            if (app.comparing) app.endCompare();
            app.note(`${plan.title}: done in ${files.length === 1 ? nameOf(files[0]) : `${files.length} files`}`);
            this.back = { title: plan.title, undo };
            app.changedWide(files.length, tabs.map((t) => t.b), () => this.takeBack());
            this.draw();
            return true;
        } catch (e) { app.note(e.message, 'error'); return false; }
    }

    async takeBack() {
        const { back, app } = this;
        if (!back) return;
        this.back = app.wide = null;
        this.draw();
        const left = await back.undo();
        app.note(left ? `${left} files were changed since and are left as they are` : 'Taken back', left ? 'warning' : '');
    }

    draw() {
        const { plan, back, app } = this, button = (name, fn) => h('button.all', { onclick: fn }, name);
        clear(this.head);
        clear(this.files);
        this.told.hidden = !plan || !plan.unsure.length;
        this.told.textContent = this.told.hidden ? '' : `What could not be told, to look at yourself: ${plan.unsure.length}`;
        this.unsure.show(plan ? plan.unsure.filter((p) => p.file).map((p) => ({ ...p, length: 0 })) : []);
        if (back) this.head.append(h('div', null, `${back.title}: done.`), h('div.line', null, button('Take it back', () => this.takeBack())));
        if (!plan) { if (!back) this.head.append(h('div.quiet', null, keyText('Select some code and press Ctrl+Shift+R'))); return; }
        this.head.append(h('div', null, plan.title));
        if (plan.refused) { this.head.append(h('div.warning', null, `Not done. ${plan.refused}`)); return; }
        this.head.append(h('div.line', null, button('Do it', () => this.apply()), button('Leave it', () => { this.plan = null; if (app.comparing) app.endCompare(); this.draw(); })));
        this.files.append(...plan.changes.map((c) => h('div.row', { title: c.file, onclick: () => this.look(c) }, h('span.name', null, nameOf(c.file)), h('span.more', null, `${relative(app.root, path.dirname(c.file))} ${c.fresh ? 'new' : c.edits.length}`))),
            ...plan.unsure.filter((p) => !p.file).map((p) => h('div.quiet', null, p.why)));
    }

    // ── What can be asked for ───────────────────────────────────────────────

    async choose() {
        const { language } = this.app.editor, list = NATIVE.test(language) ? FOR_NATIVE : OTHER.test(language) ? FOR_OTHER : FOR_SCRIPT;
        const chosen = await this.app.palette.pick('Refactor', (text) => list.filter(([name]) => name.toLowerCase().includes(text.toLowerCase())).map(([label, id]) => ({ label, id })));
        if (chosen) await this[chosen.id]();
    }

    rename() {
        return this.run(async ({ file, at, word }) => {
            const to = word && await this.app.palette.ask(`Rename ${word} to`, word);
            return to && to !== word ? planRename(this.app, file, { at, to }) : null;
        }, ANY);
    }

    toAsync() { return this.run(({ file, at }, project) => toAsync(project, file, { at })); }

    split() {
        return this.run(async ({ file }, project) => {
            const { groups, refused } = await groupsOf(project, file);
            if (refused || groups.length < 2) { this.app.note(refused || 'All of this file belongs together', 'warning'); return null; }
            // The largest stays where it is.
            const stays = groups.slice().sort((a, b) => b.lines - a.lines)[0];
            return splitFile(project, file, { parts: groups.filter((g) => g !== stays) });
        });
    }

    replaceCode() {
        return this.run(async (place, project) => {
            const { palette, editor } = this.app, language = SCRIPT.test(editor.language) ? 'javascript' : editor.language, pattern = await palette.ask('What to replace: foo($a, $b), where $a is any one thing and $...rest a list');
            if (!pattern) return null;
            const to = await palette.ask('With what: bar($b, $a)');
            return to === null ? null : changeForm(project, pattern, to, { language });
        }, ANY);
    }

    tidyImports() { return this.run(({ file }, project) => tidyImports(project, file), TIDY); }
    toDefinition() { return this.run(({ file, at }, project) => toDefinition(project, file, { at }), NATIVE); }
    toDeclaration() { return this.run(({ file, at }, project) => toDeclaration(project, file, { at }), NATIVE); }
    counterpart() {
        return this.run(async ({ file, at }, project) => {
            const r = await counterpart(project, file, { at });
            if (r.other) await this.app.openFile(r.other.file, { line: r.other.line, col: r.other.column, keep: true });
            else this.app.note(r.refused || `${r.name} has no ${r.defined ? 'declaration' : 'definition'} here`, 'warning');
            return null;
        }, NATIVE);
    }

    extract(make, hint) {
        return this.run(async ({ file, from, to }, project) => {
            if (from === to) { this.app.note('Select first what is to be extracted', 'warning'); return null; }
            const name = await this.app.palette.ask(hint);
            return name ? make(project, file, { from, to, name }) : null;
        });
    }

    extractFunction() { return this.extract(extractFunction, 'Name of the function'); }
    extractVariable() { return this.extract(extractVariable, 'Name of the variable'); }
    inline() { return this.run(({ file, at }, project) => inline(project, file, { at })); }

    signature() {
        return this.run(async ({ file, at }, project) => {
            const { palette } = this.app, old = await signatureOf(project, file, at);
            if (old.refused) { this.app.note(old.refused, 'warning'); return null; }
            const params = await palette.ask(`Parameters of ${old.name}`, old.params.join(', '));
            if (params === null) return null;
            const given = {}, had = new Set(paramsIn(old.params.join(', ')).map((p) => p.name));
            for (const p of paramsIn(params)) if (!had.has(p.name)) {
                const value = await palette.ask(`What callers give for ${p.name}${p.optional ? ' (nothing: its default)' : ''}`);
                if (value === null) return null;
                given[p.name] = value;
            }
            return changeSignature(project, file, { at, params, given });
        });
    }

    move() {
        return this.run(async ({ file, at, word }, project) => {
            const { app } = this;
            if (!word) return null;
            const files = (await app.allFiles()).filter((f) => /\.m?js$/.test(f));
            const chosen = await app.palette.pick(`Move ${word} to which file`, (text) => {
                const list = (text ? bro.search.fuzzy(text, files, { limit: 40 }).map((r) => r.item) : files.slice(0, 40)).map((label) => ({ label }));
                return /\.m?js$/.test(text) && !files.includes(text) ? [...list, { label: text, detail: 'new file' }] : list;
            });
            return chosen ? moveSymbol(project, file, { at, to: path.resolve(app.root || path.dirname(file), chosen.label) }) : null;
        });
    }
}
