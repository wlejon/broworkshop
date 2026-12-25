// lib/diagram/from-code/index.js — diagrams of real sources.
//
//   import { diagram } from '/lib/diagram/index.js';
//   import { modules, calls } from '/lib/diagram/from-code/index.js';
//   diagram(modules('../some-project')).save('modules.svg');
//   diagram(calls('../some-project', { focus: 'openFile', depth: 2 })).mount(host);
//
// Each function takes a folder's path, texts by their paths, or one text, and gives
// a spec, which can be changed before it is drawn. See the README beside the library's.

export { calls } from './calls.js';
export { classes } from './classes.js';
export { targets } from './cmake.js';
export { clip, specOf } from './clip.js';
export { modules } from './modules.js';
export { Sources } from './sources.js';
export { tables } from './sql.js';
export { states } from './states.js';
