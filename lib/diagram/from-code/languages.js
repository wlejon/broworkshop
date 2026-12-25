// lib/diagram/from-code/languages.js — which reader a file has: JavaScript and
// TypeScript, Python, Rust, C and C++. All give the same shape, so one project can have several.

import * as cpp from './cpp.js';
import * as js from './js.js';
import * as python from './python.js';
import * as rust from './rust.js';

export const PYTHON = /\.pyw?$/, RUST = /\.rs$/, CPP = /\.(?:c|cc|cpp|cxx|cu|mm|h|hh|hpp|hxx|inl|ipp)$/i;
/** Those that others include, and in which what is defined is seen elsewhere. */
export const HEADER = /\.(?:h|hh|hpp|hxx|inl|ipp)$/i;
/** The files that are read for imports, classes and calls. */
export const CODE = /\.(?:[mc]?[jt]sx?|pyw?|rs|c|cc|cpp|cxx|cu|mm|h|hh|hpp|hxx|inl|ipp)$/i;
export const isCode = (path) => js.isCode(path) || PYTHON.test(path) || RUST.test(path) || CPP.test(path);
const reader = (path) => (PYTHON.test(path) ? python : RUST.test(path) ? rust : CPP.test(path) ? cpp : js);
export const importsOf = (text, path) => reader(path).importsOf(text, path);
export const parseCode = (text, path) => reader(path).parseCode(text, path);
