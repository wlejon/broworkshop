// source.js — the same questions to every language that is read here: what a file declares, another name for
// something, its imports, code of a form. Which module answers goes by the file's name.

import { includesOf, tidyIncludes } from './cpp/includes.js';
import { isCpp } from './cpp/project.js';
import { isLocal as isLocalCpp, readCpp } from './cpp/read.js';
import { renameCpp } from './cpp/rename.js';
import { importsOfGo, tidyGo } from './go/imports.js';
import { isGo } from './go/project.js';
import { readGo } from './go/read.js';
import { renameGo } from './go/rename.js';
import { rename } from './js/modules.js';
import { replace, search } from './js/pattern.js';
import { importsOfPython, tidyPython } from './python/imports.js';
import { isPython } from './python/project.js';
import { readPython } from './python/read.js';
import { renamePython } from './python/rename.js';
import { isLocal } from './reader/base.js';
import { FORMS, formOf, replaceForm, searchForm } from './reader/form.js';

/** 'js', 'cpp', 'python', 'go', or '' for a file that nothing here reads. */
export const kindOf = (file) => (isCpp(file) ? 'cpp' : isPython(file) ? 'python' : isGo(file) ? 'go' : /\.[mc]?js$/i.test(file) ? 'js' : '');

const RENAMES = { js: rename, cpp: renameCpp, python: renamePython, go: renameGo };
/** Another name for what stands at an offset, in every file: a plan. */
export function renameIn(project, file, options) {
    const make = RENAMES[kindOf(file)] || (/\.(?:[cm]?ts|[jt]sx)$/i.test(file) ? rename : null);   // which says what of TypeScript it cannot read
    if (!make) throw new Error(`${file} is in a language whose names are not followed here`);
    return make(project, file, options);
}

const TIDIES = { cpp: tidyIncludes, python: tidyPython, go: tidyGo }, IMPORTS = { cpp: includesOf, python: importsOfPython, go: importsOfGo };
/** Whether the imports of a file can be tidied. */
export const canTidy = (file) => kindOf(file) in TIDIES;
/** A plan that takes out what a file imports and does not use, and puts in what it lacks. */
export function tidyImports(project, file, options) {
    if (!canTidy(file)) throw new Error('Imports are tidied in C, C++, Python and Go');
    return TIDIES[kindOf(file)](project, file, options);
}
/** What a file imports, and what of it is used. */
export function importsOf(project, file) {
    if (!canTidy(file)) throw new Error('Imports are told of C, C++, Python and Go');
    return IMPORTS[kindOf(file)](project, file);
}

// The language of a pattern: what is said, else that of the files that are named, else JavaScript.
function languageFor({ language = '', files = null }) {
    const own = language || formOf([].concat(files || [])[0] || '') || 'javascript';
    if (own !== 'javascript' && !FORMS.includes(own)) throw new Error(`${own} cannot be searched by form: javascript, ${FORMS.join(', ')}`);
    return own;
}
/** Code of a form in one language: search() of js/pattern.js, or searchForm(). */
export function findForm(project, pattern, { language, ...options } = {}) { const own = languageFor({ language, ...options }); return own === 'javascript' ? search(project, pattern, options) : searchForm(project, pattern, { language: own, ...options }); }
/** The plan that replaces it. */
export function changeForm(project, pattern, to, { language, ...options } = {}) { const own = languageFor({ language, ...options }); return own === 'javascript' ? replace(project, pattern, to, options) : replaceForm(project, pattern, to, { language: own, ...options }); }

/**
 * What a C, C++, Python or Go text declares outside of functions, in its order: [{ name, kind, within, line, end, takes }], lines from 1, `takes` the
 * text between the brackets of a function. null for another language.
 */
export function outlineOf(text, file) {
    const kind = kindOf(file);
    if (kind === 'cpp') {
        const m = readCpp(text);
        return m.decls.filter((d) => d.kind !== 'param' && !isLocalCpp(d)).map((d) => ({ name: d.name, kind: d.kind, within: m.ownerOf(d).join('::'), from: d.head ?? d.token.start, to: endOf(m, d, d.stop !== undefined ? d.stop : d.body ? d.body[1] : -1), takes: d.open >= 0 && d.close ? m.textOf(d.open + 1, d.close) : null })).map((d) => lined(text, d)).sort((a, b) => a.line - b.line);
    }
    if (kind !== 'python' && kind !== 'go') return null;
    const m = kind === 'go' ? readGo(text) : readPython(text);
    return m.decls.filter((d) => !/^(?:param|import)$/.test(d.kind) && !isLocal(d) && !(d.kind === 'type' && d.param)).map((d) => {
        const last = kind === 'go' ? (d.body ? d.body[1] - (d.kind === 'type' ? 1 : 0) : d.tail ? d.tail - 1 : d.type ? d.type[1] - 1 : d.token.i) : d.body ? d.body[1] - 1 : d.value ? d.value[1] - 1 : d.token.i;
        return lined(text, { name: d.name, kind: d.kind, within: m.ownerOf(d).join('.'), from: d.head !== undefined && m.t[d.head] ? m.t[d.head].start : d.token.start, to: endOf(m, d, last), takes: d.open >= 0 && d.close ? m.textOf(d.open + 1, d.close) : null });
    }).sort((a, b) => a.line - b.line);
}
const endOf = (m, d, i) => (m.t[i] ? m.t[i].end : d.token.end);
const lined = (text, { from, to, ...d }) => { const line = text.slice(0, from).split('\n').length; return { name: d.name, kind: d.kind, within: d.within, line, end: line + text.slice(from, Math.max(from, to)).split('\n').length - 1, takes: d.takes }; };
