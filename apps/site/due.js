// apps/site/due.js: the words a new site or section came with that nobody has put their own in place of yet. Hours, prices
// and sentences nobody meant would else be published as if they were true.

import { FORMS, read, take } from './blocks.js';
import { begin, TEMPLATES } from './templates.js';

const NOBODY = 'mailto:you@example.org', flat = (s) => s.replace(/\s+/g, ' ').trim();
/** What a section says, each piece by itself: its own sentences, and of each thing in it what is said about it, else its name. */
function pieces({ kind, body }) {
    if (kind === 'text') return body.split(/\n\s*\n/).filter((p) => !/^\s*#/.test(p)).map(flat);
    const o = take(kind, body);
    return [o.text, ...o.items.map((i) => i.points || i.text || i.name)].map(flat).filter(Boolean);
}
const came = new Set();
for (const [kind, { first }] of Object.entries(FORMS)) if (first) for (const p of pieces({ kind, body: first })) came.add(p);
for (const kind of TEMPLATES) for (const [name, data] of begin(kind, {}).entries()) if (/\.md$/.test(name)) for (const part of read(data).parts) for (const p of pieces(part)) came.add(p);

/** How many pieces of a section still are what it came with; a form whose answers go to nobody is one. */
export const dueIn = (part) => pieces(part).filter((p) => came.has(p)).length + (part.kind === 'contact' && take('contact', part.body).fields.action === NOBODY ? 1 : 0);
/** All of a site: `[{ file, part, count }]`, a part by its place on the page. */
export function due(project) {
    const out = [];
    for (const [file, data] of project) if (/\.md$/.test(file) && typeof data === 'string') read(data).parts.forEach((p, part) => { const count = dueIn(p); if (count) out.push({ file, part, count }); });
    return out;
}
