// index.js — the code editor: import { codeEditor } from '/lib/code/index.js'.
// See README.md.

export { codeEditor, Editor, DEFAULTS } from './editor.js';
export { Doc } from './document.js';
export { commands } from './commands.js';
export { defaultKeys, keyName, Keymap } from './keymap.js';
export { defineLanguage, Highlighter, language, languageNames, languageOf, TYPES } from './lexer.js';
export { outline } from './structure.js';
export { insertSnippet, parseSnippet } from './snippets.js';
export { defineTheme, theme, themeNames } from './themes.js';
export { diffLines, diffWords, merge3, mergeText } from './diff.js';
export { mergeCode, mergesAs } from './merge/index.js';
export { diffView, findConflicts, mergeView, showConflicts } from './diffview.js';
export { Client, fromUri, spawnServer, toUri, uriKey } from './lsp/client.js';
export { attach as attachServer, symbols, toEdits, workspaceEdits } from './lsp/features.js';
export { connectServer, DapSession, startServer } from './debug/dap.js';
export { DevToolsSession, launchApp, pageOf } from './debug/devtools.js';
export { Names } from './names.js';
export { isTestFile, review, risksIn } from './review.js';
export { projectOf, projectOfOne } from './js/project.js';
export { extractFunction, extractVariable, inline } from './js/refactor.js';
export { changeSignature, moveSymbol, rename } from './js/modules.js';
export { replace as replaceCode, search as findCode } from './js/pattern.js';
export { toAsync } from './js/awaited.js';
export { groupsOf, splitFile } from './js/split.js';
export { counterpart, toDeclaration, toDefinition } from './cpp/declare.js';
export { includesOf, tidyIncludes } from './cpp/includes.js';
export { renameCpp } from './cpp/rename.js';
export { editsBetween, patchOf, patchText } from './patch.js';
export { edited, format, formats } from './format/index.js';
export { gather, prepare, readRun } from './js/scratch.js';
export { Agent, editsOf, hunksOf, offsetOf } from './agent.js';
export { readReport } from './testreport.js';
