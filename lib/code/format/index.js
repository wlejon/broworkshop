// index.js — make a text tidy: indentation, missing spaces, empty lines. Only spaces are
// changed, never a token, and never which line something is on.
//
//   const edits = format(text, { language: 'javascript', indent: { tabs: false, size: 4 } });
//
// JavaScript, TypeScript, JSON, CSS, HTML and Markdown; not JSX, where spaces are words.

import { layout } from './layout.js';
import { html, markdown } from './markup.js';
import { tokensOf } from './tokens.js';

const BRACES = new Set(['javascript', 'typescript', 'json', 'css']);

/** Whether there are rules for a language; `file` tells those that are its relatives apart. */
export const formats = (language, file = '') => (BRACES.has(language) ? !/\.(?:jsx|tsx|ipynb|map)$/i.test(file) : language === 'html' ? /^$|\.(?:html?|xhtml|svg)$/i.test(file) : language === 'markdown' && !/\.mdx$/i.test(file));

/** A text with edits done that are in order and do not overlap. */
export function edited(text, edits) {
    let out = '', pos = 0;
    for (const e of edits) { out += text.slice(pos, e.from) + e.text; pos = e.to; }
    return out + text.slice(pos);
}

/** Edits [{ from, to, text }] that make a text tidy, or null for a language without rules. Throws where the text cannot be read. Its lines end with \n. */
export function format(text, { language, file = '', indent = { tabs: false, size: 4 } }) {
    if (!formats(language, file)) return null;
    const edits = language === 'html' ? html(text, { indent }) : language === 'markdown' ? markdown(text) : layout(text, tokensOf(text, language), language, { indent });
    // Whatever the rules do: nothing but spaces may be another.
    if (edited(text, edits).replace(/\s+/g, '') !== text.replace(/\s+/g, '')) throw new Error('The rules would have changed more than spaces: nothing was done');
    return edits;
}
