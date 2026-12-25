// features.js — what an editor shows of a language server: attach(editor, client,
// { uri }) and it completes, explains, marks problems, goes to definitions,
// renames, formats, offers fixes and colours by meaning. It returns what takes
// all that away again.

import { T } from '../lexer.js';
import * as motion from '../motion.js';
import { ask, Card, choose, docHtml, escape } from '../popup.js';
import { fromUri, uriKey } from './client.js';

const KINDS = ['', 'text', 'method', 'function', 'constructor', 'field', 'variable', 'class', 'interface', 'module', 'property', 'unit', 'value', 'enum', 'keyword',
    'snippet', 'color', 'file', 'reference', 'folder', 'enumMember', 'constant', 'struct', 'event', 'operator', 'typeParameter'];
export const SYMBOLS = ['', 'file', 'module', 'namespace', 'package', 'class', 'method', 'property', 'field', 'constructor', 'enum', 'interface', 'function', 'variable',
    'constant', 'string', 'number', 'boolean', 'array', 'object', 'key', 'null', 'enumMember', 'struct', 'event', 'operator', 'typeParameter'];
const SEVERITY = ['error', 'error', 'warning', 'info', 'hint'];
const COLOURS = {
    namespace: 'type', type: 'type', class: 'type', enum: 'type', interface: 'type', struct: 'type', typeParameter: 'type', concept: 'type', parameter: 'variable', variable: 'variable',
    property: 'property', enumMember: 'constant', event: 'property', function: 'function', method: 'function', macro: 'meta', decorator: 'meta',
};

export const toPosition = (doc, pos) => { const { line, col } = doc.at(pos); return { line, character: col }; };
export const toOffset = (doc, p) => doc.pos(p.line, p.character);
export const toRange = (doc, from, to) => ({ start: toPosition(doc, from), end: toPosition(doc, to) });
/** A server's text edits as a document's; they are all in the text as it is before any of them. */
export const toEdits = (doc, list) => list.map((e) => { const r = e.range || e.replace || e.insert; return { from: toOffset(doc, r.start), to: toOffset(doc, r.end), text: e.newText }; });

/** A workspace edit as a list: [{ uri, edits }] and [{ kind: 'create' | 'rename' | 'delete', ... }] in the order given. */
export function workspaceEdits(edit) {
    if (edit.documentChanges) return edit.documentChanges.map((c) => (c.kind ? c : { uri: c.textDocument.uri, edits: c.edits }));
    return Object.entries(edit.changes || {}).map(([uri, edits]) => ({ uri, edits }));
}

/**
 * Options: `uri` of the text; `languageId`; `openAt(path, position)` to show another
 * file (go to definition); `applyEdit(workspaceEdit)` for edits in several files,
 * which without it are done only when they are all in this one; `showReferences(
 * list, name)` to show where a name is used, [{ path, range, maybe }], which without it
 * are chosen from beside the caret; `ownRename` when the editor's own rename is to be
 * asked, though the server can do it.
 */
export function attach(ed, client, { uri, languageId = ed.language, openAt = null, applyEdit = null, showReferences = null, ownRename = false } = {}) {
    const { doc } = ed;
    client.open(uri, languageId, doc);
    const textDocument = { uri }, offs = [];
    const has = (name) => !client.closed && !!client.capabilities[name];
    const on = (type, fn) => offs.push(ed.on(type, fn));
    const alive = () => !client.closed && ed.doc === doc;
    const fail = (e) => { ed.emit('error', e); return null; };
    const at = (pos) => ({ textDocument, position: toPosition(doc, pos) });
    // Requests that a change makes pointless answer null.
    const current = async (method, params) => {
        const { version } = doc;
        const r = await client.request(method, params).catch(fail);
        return alive() && doc.version === version ? r : null;
    };
    const apply = async (edit) => {
        if (applyEdit) return applyEdit(edit);
        const list = workspaceEdits(edit);
        if (list.some((c) => c.kind || uriKey(c.uri) !== uriKey(uri))) return false;
        ed.edit(list.flatMap((c) => toEdits(doc, c.edits)), { reveal: false });
        return true;
    };

    // ── Problems ────────────────────────────────────────────────────────────

    const showProblems = (list) => ed.setMarks('problems', list.map((d) => {
        const from = toOffset(doc, d.range.start), name = SEVERITY[d.severity || 1];
        return { from, to: Math.max(from, toOffset(doc, d.range.end)), underline: name, ruler: name === 'hint' ? undefined : name, side: true, keep: true, message: d.message, source: d.source, data: d };
    }));
    offs.push(client.on('diagnostics', (d) => { if (ed.doc === doc && uriKey(d.uri) === uriKey(uri)) showProblems(d.list); }));
    showProblems(client.diagnostics.get(uriKey(uri)) || []);
    const card = new Card(ed);
    on('marker', (m) => card.show(m.from, `<p><span class="${m.underline}">${escape(m.message)}</span></p>`));

    // ── Completion, hover, signatures ───────────────────────────────────────

    const source = async (c) => {
        if (!has('completionProvider') || !alive()) return null;
        const r = await client.request('textDocument/completion', { ...at(c.pos), context: c.trigger ? { triggerKind: 2, triggerCharacter: c.trigger } : { triggerKind: 1 } });
        if (!r || !alive()) return null;
        const items = Array.isArray(r) ? r : r.items, defaults = r.itemDefaults || {};
        return {
            incomplete: !Array.isArray(r) && !!r.isIncomplete,
            items: items.map((i) => {
                const range = i.textEdit && (i.textEdit.range || i.textEdit.insert);
                return {
                    label: i.label.trim(), kind: KINDS[i.kind] || '', detail: (i.labelDetails && (i.labelDetails.detail || i.labelDetails.description)) || i.detail, doc: i.documentation,
                    filter: i.filterText, sort: i.sortText, preselect: i.preselect, insert: i.textEdit ? i.textEdit.newText : i.insertText ?? i.label,
                    snippet: (i.insertTextFormat ?? defaults.insertTextFormat) === 2, from: range ? toOffset(doc, range.start) : undefined,
                    more: i.additionalTextEdits && toEdits(doc, i.additionalTextEdits),
                    resolve: client.capabilities.completionProvider.resolveProvider ? async () => {
                        const f = await client.request('completionItem/resolve', i);
                        return f ? { doc: f.documentation, detail: f.detail || i.detail, more: f.additionalTextEdits && toEdits(doc, f.additionalTextEdits) } : {};
                    } : null,
                };
            }),
        };
    };
    ed.completion.sources.unshift(source);

    const hover = async (pos) => {
        if (!has('hoverProvider') || !alive()) return '';
        const r = await client.request('textDocument/hover', at(pos)).catch(() => null);
        return r ? docHtml(r.contents) : '';
    };
    ed.hover.sources.push(hover);

    const signature = new Card(ed, { above: true, stay: true });
    let signing = 0;
    const help = async (trigger) => {
        if (!has('signatureHelpProvider') || !alive()) return;
        const mine = ++signing;
        const r = await client.request('textDocument/signatureHelp', { ...at(ed.main.head), context: { triggerKind: trigger ? 2 : 1, triggerCharacter: trigger || undefined, isRetrigger: signature.open } }).catch(() => null);
        if (mine !== signing) return;
        const s = r && r.signatures && r.signatures[r.activeSignature || 0];
        if (!s) { signature.hide(); return; }
        const p = (s.parameters || [])[s.activeParameter ?? r.activeParameter ?? 0];
        let label = escape(s.label);
        if (p) {
            const a = Array.isArray(p.label) ? p.label[0] : s.label.indexOf(p.label), b = Array.isArray(p.label) ? p.label[1] : a + p.label.length;
            if (a >= 0) label = `${escape(s.label.slice(0, a))}<b>${escape(s.label.slice(a, b))}</b>${escape(s.label.slice(b))}`;
        }
        signature.show(ed.main.head, `<pre>${label}</pre>${docHtml(p && p.documentation)}`);
    };
    on('typed', ({ text }) => {
        const p = client.capabilities.signatureHelpProvider;
        if (!p) return;
        if ((p.triggerCharacters || []).includes(text) || (signature.open && (p.retriggerCharacters || [',', ')']).includes(text))) help(text);
        else if (signature.open) help('');
    });
    on('select', () => { if (signature.open && doc.lineOf(ed.main.head) !== doc.lineOf(Math.min(signature.pos, doc.length))) { signing++; signature.hide(); } });

    // ── Going places ────────────────────────────────────────────────────────

    const locations = (r) => [].concat(r || []).map((l) => ({ uri: l.targetUri || l.uri, range: l.targetSelectionRange || l.range, maybe: !!l.maybe }));
    const go = (l) => {
        if (uriKey(l.uri) === uriKey(uri)) { ed.select(toOffset(doc, l.range.start), { center: true }); ed.focus(); } else if (openAt) openAt(fromUri(l.uri), l.range.start);
    };
    const goTo = async (method, pos) => {
        const list = locations(await client.request(method, at(pos)).catch(fail));
        if (!list.length || !alive()) return;
        if (list.length === 1) { go(list[0]); return; }
        await pick(list, pos);
    };
    const references = async () => {
        const pos = ed.main.head, word = motion.wordAt(doc, pos), name = doc.slice(word.from, word.to);
        const list = locations(await client.request('textDocument/references', { ...at(pos), context: { includeDeclaration: true } }).catch(fail));
        if (!alive()) return;
        if (!list.length) { ed.announce('No references'); return; }
        if (showReferences) showReferences(list.map((l) => ({ path: fromUri(l.uri), range: l.range, maybe: l.maybe })), name); else await pick(list, pos);
    };
    const pick = async (list, pos) => {
        const i = await choose(ed, list.map((l) => `${fromUri(l.uri).split('/').pop()}:${l.range.start.line + 1}`), pos);
        if (i >= 0) go(list[i]);
    };
    const link = ed.link;
    ed.link = (pos) => { if (!has('definitionProvider')) return link ? link(pos) : false; goTo('textDocument/definition', pos); return true; };

    // ── Changing the text ───────────────────────────────────────────────────

    const unit = () => ({ tabSize: ed.indent.size, insertSpaces: !ed.indent.tabs });
    const format = async (range) => {
        const r = await current(range ? 'textDocument/rangeFormatting' : 'textDocument/formatting', { textDocument, options: unit(), ...(range ? { range } : {}) });
        if (r && r.length) ed.edit(toEdits(doc, r), { reveal: false });
    };
    const rename = async () => {
        const pos = ed.main.head, word = motion.wordAt(doc, pos);
        let from = word.from, to = word.to, name = '';
        if (client.capabilities.renameProvider.prepareProvider) {
            const p = await client.request('textDocument/prepareRename', at(pos)).catch(fail);
            if (!p) return;
            const range = p.range || (p.start ? p : null);
            if (range) { from = toOffset(doc, range.start); to = toOffset(doc, range.end); }
            name = p.placeholder || '';
        }
        name = name || doc.slice(from, to);
        const next = await ask(ed, { value: name, hint: 'New name' });
        if (!next || next === name) return;
        const edit = await current('textDocument/rename', { ...at(pos), newName: next });
        if (edit) await apply(edit);
    };
    const act = async () => {
        const a = motion.from(ed.main), b = motion.to(ed.main);
        const diagnostics = (ed.marks.get('problems') || []).filter((m) => m.from <= b && m.to >= a).map((m) => ({ ...m.data, range: toRange(doc, m.from, m.to) }));
        const list = await current('textDocument/codeAction', { textDocument, range: toRange(doc, a, b), context: { diagnostics, triggerKind: 1 } });
        if (!list || !list.length) { ed.announce('No actions here'); return; }
        const usable = list.filter((x) => !x.disabled);
        const i = usable.length ? await choose(ed, usable.map((x) => x.title)) : -1;
        if (i < 0) return;
        let action = usable[i];
        if (!action.edit && !action.command && client.capabilities.codeActionProvider.resolveProvider) action = await client.request('codeAction/resolve', action).catch(fail) || action;
        if (action.edit) await apply(action.edit);
        const command = typeof action.command === 'string' ? action : action.command;
        if (command) await client.request('workspace/executeCommand', { command: command.command, arguments: command.arguments }).catch(fail);
    };

    // What the editor had for these, an app's index say, does them where the server cannot.
    const had = { ...ed.own }, else_ = (name) => (had[name] ? had[name](ed) : false);
    const mine = {
        goToDefinition: () => { if (!has('definitionProvider')) return else_('goToDefinition'); goTo('textDocument/definition', ed.main.head); },
        goToTypeDefinition: () => { if (!has('typeDefinitionProvider')) return false; goTo('textDocument/typeDefinition', ed.main.head); },
        goToImplementation: () => { if (!has('implementationProvider')) return false; goTo('textDocument/implementation', ed.main.head); },
        goToReferences: () => { if (!has('referencesProvider')) return else_('goToReferences'); references(); },
        signatureHelp: () => { help(''); },
        rename: () => { if (ed.options.readOnly) return false; if (ownRename || !has('renameProvider')) return else_('rename'); rename(); },
        format: () => { if (!has('documentFormattingProvider')) return false; return format(); },
        formatSelection: () => { if (!has('documentRangeFormattingProvider')) return false; return format(toRange(doc, motion.from(ed.main), motion.to(ed.main))); },
        codeAction: () => { if (!has('codeActionProvider')) return false; act(); },
    };
    Object.assign(ed.own, mine);

    // ── Colours by meaning, and hints ───────────────────────────────────────

    let timer = 0, colouring = null;
    const colour = async () => {
        const p = client.capabilities.semanticTokensProvider;
        if (!p || !p.full || !alive() || doc.length > 3000000) return;
        if (colouring) colouring.cancel();
        const { version } = doc;
        colouring = client.request('textDocument/semanticTokens/full', { textDocument });
        const r = await colouring.catch(() => null);
        if (r && r.data && alive() && doc.version === version) ed.setSemantic(semantic(r.data, p.legend.tokenTypes));
    };
    const hints = async () => {
        if (!has('inlayHintProvider') || ed.options.inlayHints === false || !alive() || !ed.view.list) return;
        const { list } = ed.view;
        if (!list.length) return;
        const r = await current('textDocument/inlayHint', { textDocument, range: { start: { line: Math.max(0, list[0].line - 50), character: 0 }, end: { line: list[list.length - 1].line + 50, character: 0 } } });
        if (r) ed.setInlays('hints', r.map((h) => ({ pos: toOffset(doc, h.position), text: (h.paddingLeft ? ' ' : '') + (Array.isArray(h.label) ? h.label.map((x) => x.value).join('') : h.label) + (h.paddingRight ? ' ' : ''), kind: 'hint' })));
    };
    const later = () => { clearTimeout(timer); timer = setTimeout(() => { colour(); hints(); }, 350); };
    on('change', later);
    on('scroll', () => { if (has('inlayHintProvider')) later(); });
    offs.push(client.on('refresh', later));

    client.ready.then(() => {
        if (!alive()) return;
        const p = client.capabilities.completionProvider;
        for (const c of (p && p.triggerCharacters) || []) ed.completion.triggers.add(c);
        colour();
        hints();
    }, () => {});

    return () => {
        clearTimeout(timer);
        for (const off of offs) off();
        for (const c of [card, signature]) { c.hide(); for (const off of c.offs) off(); }
        ed.completion.sources = ed.completion.sources.filter((s) => s !== source);
        ed.completion.triggers.clear();
        ed.hover.sources = ed.hover.sources.filter((s) => s !== hover);
        ed.link = link;
        for (const name of Object.keys(mine)) if (ed.own[name] === mine[name]) { if (had[name]) ed.own[name] = had[name]; else delete ed.own[name]; }
        if (ed.doc === doc) { ed.setMarks('problems', []); ed.setSemantic(null); ed.setInlays('hints', []); }
        client.close(uri);
    };
}

/** A server's packed tokens as Map line → [from, to, type, ...] for Editor.setSemantic. */
export function semantic(data, legend) {
    const types = legend.map((n) => (COLOURS[n] ? T[COLOURS[n]] : -1)), out = new Map();
    let line = 0, col = 0;
    for (let i = 0; i + 4 < data.length; i += 5) {
        if (data[i]) { line += data[i]; col = 0; }
        col += data[i + 1];
        const type = types[data[i + 3]] ?? -1;
        if (type < 0) continue;
        let spans = out.get(line);
        if (!spans) out.set(line, spans = []);
        spans.push(col, col + data[i + 2], type);
    }
    return out;
}

/** The names a file defines as its server knows them, in the form of structure.js outline(); null when it has none. */
export async function symbols(client, uri) {
    if (client.closed || !client.capabilities.documentSymbolProvider) return null;
    const list = await client.request('textDocument/documentSymbol', { textDocument: { uri } }).catch(() => null);
    if (!list || !list.length) return null;
    const out = [];
    const add = (items, depth) => {
        for (const s of items) {
            const r = s.selectionRange || s.location.range;
            out.push({ name: s.name, kind: SYMBOLS[s.kind] || '', line: r.start.line, col: r.start.character, depth });
            if (s.children) add(s.children, depth + 1);
        }
    };
    add(list, 0);
    return out;
}
