// index.js — a rich-text document and its editor. See README.md.
//
//     import { proseEditor, openDocument } from '/lib/prose/index.js';

import { Session } from './session.js';

export { proseEditor, Editor } from './editor.js';
export { Session, documentOf } from './session.js';

/** A document to change without a page: `{ html }`, `{ markdown }`, `{ text }` or `{ json }`. */
export const openDocument = (options) => new Session(options);

export { commands, markAround } from './commands.js';
export { KEYS, keyFor, keyName } from './keys.js';
export { MARKS, NODES, SPOKEN, mark } from './schema.js';
export { Node, Place, fromJSON, node, nodeAt, paragraph, text, textblocks, textBetween } from './node.js';
export { Mapping, Remark, Splice, Transaction, stepFromJSON } from './steps.js';
export { Selection, near } from './selection.js';
export { Grid, gridAt } from './grid.js';
export { makeTable } from './edit.js';
export { listAt } from './lists.js';
export { fromHTML, mathOf, nodesOf, safeLink, toHTML } from './html.js';
export { fromMarkdown, toMarkdown } from './markdown.js';
export { listChanges, listComments, settled } from './review.js';
export { compared } from './compare.js';
export { Finder, findAll, replaceAll } from './find.js';
export { spelling } from './spelling.js';
export { Authority, Client } from './rebase.js';
export { checkDocument, checkView } from './check.js';
export { copyOf, paste } from './clipboard.js';
export { PROSE_CSS, installStyle } from './style.js';
