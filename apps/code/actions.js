// actions.js — the app's commands: their names in the palette, their keys, and what
// they do. The editor's own (lib/code/commands.js) are in the palette beside them.

import { commands } from '/lib/code/commands.js';
import { languageNames, languageOf } from '/lib/code/lexer.js';
import { escape } from '/lib/code/popup.js';
import { nameOf, path, slashes } from './disk.js';

const words = (id) => id.replace(/([A-Z])/g, (c) => ' ' + c.toLowerCase()).replace(/^./, (c) => c.toUpperCase());

/** Those of a list that fit a text, the best first: bro's fuzzy finder. */
const fuzzy = (query, list, limit = 60) => (query ? bro.search.fuzzy(query, list, { limit, withPositions: true }) : list.slice(0, limit).map((item) => ({ item, positions: [] })));

const bold = (text, at) => { const hit = new Set(at); return [...text].map((c, i) => (hit.has(i) ? `<b>${escape(c)}</b>` : escape(c))).join(''); };

async function findFile(app, start = '') {
    const open = app.buffers.list.filter((b) => b.path && b !== app.active).map((b) => slashes(b.path));
    const chosen = await app.palette.pick('File, or > for commands, @ for names here, # in the folder, : for a line', async (text) => {
        if (text[0] === '>') return commandList(app, text.slice(1).trim());
        if (text[0] === '#') return (await app.project.find(text.slice(1).trim())).map((r) => ({ ...r, go: () => app.project.show(r.d) }));
        if (text[0] === '@') return nameList(app, text.slice(1).trim());
        const m = /^(.*?)(?::(\d+))?$/.exec(text), line = Number(m[2]) || 0;
        if (!m[1] && line) return [{ label: `Line ${line}`, go: () => app.editor.goTo(line) }];
        const files = await app.allFiles();
        // With nothing typed: what is open already.
        const found = m[1] ? fuzzy(m[1], files) : open.map((item) => ({ item, positions: [] })).concat(fuzzy('', files, 30));
        return found.map(({ item, positions }) => {
            const cut = item.lastIndexOf('/') + 1;
            return { label: item.slice(cut), html: bold(item.slice(cut), positions.map((p) => p - cut)), detail: item.slice(0, cut), go: () => app.openFile(path.resolve(app.root || '.', item), { line, keep: true }) };
        });
    }, { value: start });
    if (chosen && chosen.go) await chosen.go();
}

function commandList(app, text) {
    const { keymap } = app.editor;
    const all = new Map(actions.filter((a) => a.title).map((a) => [a.title, { key: a.key || keymap.keyOf(a.id), go: () => a.run(app) }]));
    for (const id of [...Object.keys(commands), ...Object.keys(app.editor.own)]) {
        if (/^(?:cursor|type$|suggest(?:N|P)|accept|close|dismiss|leave|delete(?:Left|Right)$|newLine|tab$)/.test(id) || all.has(words(id)) || actions.some((a) => a.id === id)) continue;
        all.set(words(id), { key: keymap.keyOf(id), go: () => { app.editor.focus(); app.editor.run(id); } });
    }
    return fuzzy(text, [...all.keys()].sort()).map(({ item, positions }) => ({ label: item, html: bold(item, positions), ...all.get(item) }));
}

async function nameList(app, text) {
    const list = await app.outlinePanel.names(), by = new Map(list.map((s, i) => [`${s.name}\u0000${i}`, s]));
    return fuzzy(text, [...by.keys()], 200).map(({ item }) => { const s = by.get(item); return { label: s.name, detail: s.kind, go: () => { app.editor.goTo(s.line + 1, s.col + 1); app.editor.focus(); } }; });
}

const step = (by) => (app) => {
    const { list } = app.buffers;
    if (list.length < 2) return;
    app.show(list[(list.indexOf(app.active) + by + list.length) % list.length]);
    app.editor.focus();
};

const chosenText = ({ editor: { doc, main } }) => doc.slice(Math.min(main.anchor, main.head), Math.max(main.anchor, main.head));

export const actions = [
    { id: 'quickOpen', title: 'Go to file', key: 'mod+p', run: (app) => { findFile(app); } },
    { id: 'showCommands', title: 'Show commands', key: 'mod+shift+p', run: (app) => { findFile(app, '>'); } },
    { id: 'goToSymbol', title: 'Go to a name in this file', key: 'mod+shift+o', run: (app) => { findFile(app, '@'); } },
    { id: 'goToName', title: 'Go to a name in the folder', key: 'mod+t', run: (app) => { findFile(app, '#'); } },
    { id: 'askUses', title: 'Where a name is used, and who calls it with what', key: 'mod+k f12', run: (app) => { app.showSide('references'); app.referencesPanel.query.focus(); app.referencesPanel.query.select(); } },
    { id: 'refactor', title: 'Refactor', key: 'mod+shift+r', run: (app) => { app.refactorings.choose(); } },
    { id: 'renameEverywhere', title: 'Refactor: rename in every file', key: '', run: (app) => { app.refactorings.rename(); } },
    { id: 'extractFunction', title: 'Refactor: extract a function', key: '', run: (app) => { app.refactorings.extractFunction(); } },
    { id: 'extractVariable', title: 'Refactor: extract a variable', key: '', run: (app) => { app.refactorings.extractVariable(); } },
    { id: 'inline', title: 'Refactor: inline', key: '', run: (app) => { app.refactorings.inline(); } },
    { id: 'changeParameters', title: 'Refactor: change the parameters', key: '', run: (app) => { app.refactorings.signature(); } },
    { id: 'moveToFile', title: 'Refactor: move to another file', key: '', run: (app) => { app.refactorings.move(); } },
    { id: 'callbacksToAsync', title: 'Refactor: callbacks to async and await', key: '', run: (app) => { app.refactorings.toAsync(); } },
    { id: 'splitFile', title: 'Refactor: split this file', key: '', run: (app) => { app.refactorings.split(); } },
    { id: 'replaceByForm', title: 'Refactor: replace by form in the folder', key: '', run: (app) => { app.refactorings.replaceCode(); } },
    { id: 'goToCounterpart', title: 'C++: go to the declaration or the definition', key: '', run: (app) => { app.refactorings.counterpart(); } },
    { id: 'makeDefinition', title: 'C++: make the definition, or make it agree', key: '', run: (app) => { app.refactorings.toDefinition(); } },
    { id: 'makeDeclaration', title: 'C++: make the declaration, or make it agree', key: '', run: (app) => { app.refactorings.toDeclaration(); } },
    { id: 'tidyImports', title: 'Refactor: tidy the imports or #includes', key: '', run: (app) => { app.refactorings.tidyImports(); } },
    { id: 'newFile', title: 'New file', key: 'mod+n', run: (app) => { app.show(app.buffers.create()); app.editor.focus(); } },
    { id: 'openFile', title: 'Open a file', key: 'mod+o', run: async (app) => { for (const f of await showOpenFileDialogAsync('', true) || []) await app.openFile(f, { keep: true }); } },
    { id: 'openFolder', title: 'Open a folder', key: 'mod+k mod+o', run: async (app) => { const [dir] = await showOpenFolderDialogAsync(app.root || '') || []; if (dir) await app.openRoot(dir); } },
    { id: 'save', title: 'Save', key: 'mod+s', run: (app) => { if (app.comparing && app.comparing.merge) app.useMerge(); else app.save(); } },
    { id: 'saveAs', title: 'Save as', key: 'mod+shift+s', run: (app) => { app.save(app.active, true); } },
    { id: 'saveAll', title: 'Save all', key: 'mod+k s', run: async (app) => { for (const b of app.buffers.list) if (b.path && app.buffers.dirty(b)) await app.save(b); } },
    { id: 'closeTab', title: 'Close this tab', key: 'mod+w', run: (app) => { if (app.comparing) app.endCompare(); else app.closeTab(); } },
    { id: 'nextTab', title: 'Next tab', key: 'ctrl+tab', run: step(1) },
    { id: 'previousTab', title: 'Previous tab', key: 'ctrl+shift+tab', run: step(-1) },
    { id: 'toggleSide', title: 'Show or hide the side', key: 'mod+b', run: (app) => app.toggleSide() },
    { id: 'showFiles', title: 'Show files', key: 'mod+shift+e', run: (app) => { app.showSide('files'); document.getElementById('files').focus(); } },
    { id: 'showSearch', title: 'Search in files', key: 'mod+shift+f', run: (app) => app.showSide('search') },
    { id: 'replaceInFiles', title: 'Replace in files', key: 'mod+shift+h', run: (app) => { app.showSide('search'); app.searchPanel.showReplace(true); } },
    { id: 'showReferences', title: 'Show where the last name asked about is used', key: '', run: (app) => app.showSide('references') },
    { id: 'showOutline', title: 'Show the outline', key: '', run: (app) => app.showSide('outline') },
    { id: 'showProblems', title: 'Show problems', key: 'mod+shift+m', run: (app) => app.showSide('problems') },
    { id: 'toggleTerminal', title: 'Show or hide the terminal', key: 'ctrl+`', run: (app) => app.terminals.toggle() },
    { id: 'newTerminal', title: 'New terminal', key: 'ctrl+shift+`', run: (app) => { app.terminals.open(); } },
    { id: 'chooseTerminal', title: 'New terminal with another shell', key: '', run: async (app) => {
        if (!app.terminals.available) { app.note('This build of bro has no terminal', 'warning'); return; }
        const list = await app.terminals.profiles();
        const chosen = await app.palette.pick('Shell', (text) => list.filter((p) => p.name.toLowerCase().includes(text.toLowerCase())).map((p) => ({ label: p.name, detail: p.command, profile: p })));
        if (chosen) app.terminals.open(undefined, chosen.profile);
    } },
    { id: 'findInTerminal', title: 'Find in the terminal', key: '', run: (app) => { app.terminals.show(true); app.terminals.find(true); } },
    { id: 'runSelection', title: 'Run what is selected, or the line, in the terminal', key: 'mod+k mod+enter', run: (app) => { const text = chosenText(app); app.terminals.send(text || app.editor.doc.line(app.editor.doc.lineOf(app.editor.main.head))); } },
    { id: 'runScratch', title: 'Run what is selected, or the file, and show its values', key: 'alt+enter', run: (app) => { app.scratch.running = app.scratch.run(); } },
    { id: 'format', title: 'Format this file', key: '', run: (app) => { app.formatter.format(app.active); } },

    { id: 'showGit', title: 'Show Git', key: 'mod+shift+g', run: (app) => { app.showSide('git'); app.gitPanel.message.focus(); } },
    { id: 'gitBranch', title: 'Git: go to a branch, or make one', key: '', run: (app) => { app.gitPanel.sync.choose(); } },
    { id: 'gitFetch', title: 'Git: fetch', key: '', run: (app) => { app.gitPanel.sync.fetch(); } },
    { id: 'gitPull', title: 'Git: pull', key: '', run: (app) => { app.gitPanel.sync.pull(); } },
    { id: 'gitPush', title: 'Git: push', key: '', run: (app) => { app.gitPanel.sync.push(); } },
    { id: 'gitContinue', title: 'Git: go on with the merge or rebase', key: '', run: (app) => { app.gitPanel.sync.goOn(); } },
    { id: 'gitAbort', title: 'Git: give up the merge or rebase', key: '', run: (app) => { app.gitPanel.sync.abort(); } },
    { id: 'reviewChanges', title: 'Review what is changed', key: 'mod+k r', run: (app) => { app.reviewing.all('work'); } },
    { id: 'reviewStaged', title: 'Review what is staged', key: '', run: (app) => { app.reviewing.all('staged'); } },
    { id: 'reviewLast', title: 'Review the last commit', key: '', run: async (app) => { await app.git.found; const [c] = app.git.repo ? await app.git.repo.log({ count: 1 }).catch(() => []) : []; if (c) app.reviewing.all(c.hash); else app.note('There is no commit', 'warning'); } },
    { id: 'showLog', title: 'Show the commits', key: '', run: (app) => { app.gitPanel.showLog(''); } },
    { id: 'showFileLog', title: 'Show the commits of this file', key: '', run: (app) => { if (app.active && app.active.path) app.gitPanel.showLog(app.active.path); } },
    { id: 'toggleBlame', title: 'Show or hide who wrote each line', key: 'mod+k b', run: (app) => { app.git.toggleBlame(); } },
    { id: 'stageLines', title: 'Stage or unstage the selected lines', key: 'mod+k mod+alt+s', run: (app) => { app.git.stageLines(); } },
    { id: 'stageFile', title: 'Stage or unstage this whole file', key: '', run: (app) => { app.git.stageLines(true); } },
    { id: 'revertLines', title: 'Take the selected lines back to what is staged', key: 'mod+k mod+r', run: (app) => { app.git.revertLines(); } },

    { id: 'showDebug', title: 'Show the debugger', key: 'mod+shift+d', run: (app) => app.showSide('debug') },
    { id: 'debugRun', title: 'Debug: run, or go on', key: 'f5', run: (app) => { app.debug.run(); } },
    { id: 'debugChoose', title: 'Debug: choose what to run', key: '', run: (app) => { app.debug.choose(); } },
    { id: 'debugStop', title: 'Debug: end', key: 'shift+f5', run: (app) => { app.debug.stop(); } },
    { id: 'debugRestart', title: 'Debug: start again', key: 'mod+shift+f5', run: (app) => { app.debug.restart(); } },
    { id: 'debugPause', title: 'Debug: pause', key: 'f6', run: (app) => { app.debug.pause(); } },
    { id: 'debugOver', title: 'Debug: step over', key: 'f10', run: (app) => { app.debug.step('next'); } },
    { id: 'debugInto', title: 'Debug: step into', key: 'f11', run: (app) => { app.debug.step('stepIn'); } },
    { id: 'debugOut', title: 'Debug: step out', key: 'shift+f11', run: (app) => { app.debug.step('stepOut'); } },
    { id: 'toggleBreakpoint', title: 'Put a breakpoint here, or take it away', key: 'f9', run: (app) => { app.debug.toggle(); } },
    { id: 'watchSelection', title: 'Debug: watch what is selected', key: '', run: (app) => { app.showSide('debug'); app.debugPanel.watch(chosenText(app).trim()); } },

    { id: 'compareHead', title: 'Compare with the last commit', key: 'mod+k g', run: async (app) => {
        const b = app.active;
        if (!b || !b.path) return;
        const text = await app.git.head(b.path);
        if (text === null) app.note('The last commit does not have this file', 'warning'); else app.compare(text, `${b.name}: the last commit, and now`);
    } },
    { id: 'compareSaved', title: 'Compare with the saved file', key: 'mod+k d', run: async (app) => {
        const b = app.active;
        if (b && b.path) app.compare(await require('fs').promises.readFile(b.path, 'utf8'), `${b.name}: as saved, and now`);
    } },
    { id: 'compareWith', title: 'Compare with another file', key: '', run: async (app) => {
        if (!app.active) return;
        const [file] = await showOpenFileDialogAsync('', false) || [];
        if (file) app.compare(await require('fs').promises.readFile(file, 'utf8'), `${nameOf(file)}, and ${app.active.name}`);
    } },
    { id: 'changeLanguage', title: 'Change the language', key: 'mod+k m', run: async (app) => {
        const b = app.active;
        if (!b) return;
        const r = await app.palette.pick('Language', (text) => fuzzy(text, ['auto', ...languageNames()]).map(({ item, positions }) => ({ label: item, html: bold(item, positions) })));
        if (!r) return;
        b.language = r.label === 'auto' ? '' : r.label;
        app.editor.language = b.language || languageOf(b.path || b.name, b.doc.line(0)).name;
        app.servers.show(b);
    } },
    { id: 'openPrivacy', title: 'What this app may do', run: (app) => app.openPrivacy() },
    { id: 'openSettings', title: 'Settings', key: 'mod+,', run: async (app) => { await app.openFile(await app.settings.ensure(), { keep: true }); } },
    { id: 'restartServers', title: 'Restart the language servers', key: '', run: async (app) => { await app.servers.stop(); app.servers.show(app.active); app.servers.folder(); app.status(); } },
];

/** The actions' keys, in the form of lib/code/keymap.js. */
export const keys = actions.filter((a) => a.key).map((a) => ({ key: a.key, command: a.id }));
