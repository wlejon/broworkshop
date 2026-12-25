// apps/site/blocks.js: a page's text as parts that a form can change: its head between lines of ---, its sections
// between ::: and :::, and the text between them. Only the part that is changed is written anew.

import { KINDS } from './text.js';

/** `{ front, parts: [{ kind, from, to, body }] }`; a part's place counts from the beginning of the text. The parts are in the order of text.js's sections. */
export function read(text) {
    const front = text.match(/^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(\r?\n|$)/)?.[0] || '', parts = [];
    let at = front.length, open = null, start = at, fenced = false;
    const plain = (end) => { const body = text.slice(start, end), lead = body.match(/^\s*/)[0].length, clean = body.trim(); if (clean) parts.push({ kind: 'text', from: start + lead, to: start + lead + clean.length, body: clean }); };
    for (const line of text.slice(front.length).split('\n')) {
        const next = at + line.length + 1;
        if (/^\s{0,3}(```|~~~)/.test(line)) fenced = !fenced;
        const mark = !fenced && line.match(/^:::\s*(\S*)\s*$/);
        if (mark && open) { parts.push({ kind: open.kind, from: open.from, to: Math.min(text.length, at + line.length), body: text.slice(open.body, at) }); open = null; start = Math.min(text.length, next); } else if (mark && KINDS.includes(mark[1])) { plain(at); open = { kind: mark[1], from: at, body: next }; }
        at = next;
    }
    if (!open) plain(text.length);
    return { front, parts };
}

const FIELD = /^([a-z]+):\s*(.*)$/, BUTTON = /^\[([^\]]+)\]\((\S+)\)$/, LINK = /^\[(.+)\]\((\S+)\)$/;
function takePart(lines, points) {
    const o = { fields: {}, text: '', points: '', buttons: [] }, text = [], list = [];
    let head = true;
    for (const l of lines) {
        const field = head && l.match(FIELD), button = l.trim().match(BUTTON);
        if (field) { o.fields[field[1]] = field[2].trim(); continue; }
        if (l.trim() || Object.keys(o.fields).length) head = false;
        if (button) o.buttons.push([button[1], button[2]]); else if (points && /^\s*[-*]\s/.test(l)) list.push(l.replace(/^\s*[-*]\s+/, '').trim()); else text.push(l);
    }
    o.text = text.join('\n').trim(); o.points = list.join('\n');
    return o;
}
/** A section's lines as `{ fields, text, buttons, items: [{ name, url, fields, text, points, buttons }] }`. */
export function take(kind, body) {
    const lines = body.replace(/\r/g, '').split('\n'), at = lines.findIndex((l) => /^###\s/.test(l)), items = [];
    for (const l of at < 0 ? [] : lines.slice(at)) { const m = l.match(/^###\s+(.*?)\s*$/); if (m) items.push({ name: m[1], lines: [] }); else items.at(-1).lines.push(l); }
    return { ...takePart(at < 0 ? lines : lines.slice(0, at), false), items: items.map(({ name, lines: own }) => { const link = kind === 'features' && name.match(LINK); return { name: link ? link[1] : name, url: link ? link[2] : '', ...takePart(own, kind === 'prices') }; }) };
}
const flat = (v) => String(v).replace(/\s*\n\s*/g, ' ').trim();
const lines = (o) => {
    const fields = Object.entries(o.fields).filter(([, v]) => v !== '' && v !== false && v !== undefined).map(([k, v]) => `${k}: ${flat(v)}`), text = o.text.trim();
    // Words that look like a field are kept apart from the fields by an empty line.
    return [...fields, ...(text ? [...(fields.length && FIELD.test(text.split('\n')[0]) ? [''] : []), text] : []), ...(o.points || '').split('\n').filter((l) => l.trim()).map((l) => `- ${l.trim()}`), ...o.buttons.filter(([t, u]) => t.trim() && u.trim()).map(([t, u]) => `[${flat(t).replace(/[[\]]/g, '')}](${u.trim().replace(/\s/g, '%20')})`)];
};
/** The same as text again. */
export const put = (kind, o) => [`::: ${kind}`, ...lines(o), ...o.items.flatMap((i) => [`### ${i.url ? `[${flat(i.name)}](${i.url})` : flat(i.name) || 'No name yet'}`, ...lines(i)]), ':::'].join('\n');

const swap = (text, p, by) => text.slice(0, p.from) + by + text.slice(p.to);
export const change = (text, i, by) => swap(text, read(text).parts[i], by);
export function remove(text, i) { const p = read(text).parts[i]; return `${`${text.slice(0, p.from).trimEnd()}\n\n${text.slice(p.to).trimStart()}`.trim()}\n`; }
/** A part put before part `i`, or at the end. */
export function insert(text, i, by) { const p = read(text).parts[i]; return p ? `${text.slice(0, p.from)}${by}\n\n${text.slice(p.from)}` : `${text.trimEnd()}\n\n${by}\n`; }
/** Part `i` and the next one change places. */
export function turn(text, i) { const { parts } = read(text), [a, b] = [parts[i], parts[i + 1]]; return text.slice(0, a.from) + text.slice(b.from, b.to) + text.slice(a.to, b.from) + text.slice(a.from, a.to) + text.slice(b.to); }

/** A field of a page's head, or ''. */
export const fieldOf = (text, k) => read(text).front.match(new RegExp(`^${k}:[ \\t]*(.*)$`, 'm'))?.[1].trim().replace(/^(["'])(.*)\1$/, '$2') ?? '';
/** A page's title and description. */
export function headOf(text) {
    const { front } = read(text);
    return { title: fieldOf(text, 'title') || text.slice(front.length).match(/^\s*#\s+(.+?)\s*$/m)?.[1] || '', description: fieldOf(text, 'description') };
}
export function setHead(text, key, v) {
    const { front } = read(text), words = flat(v), said = /^[\w(\u00c0-\uffff]/.test(words) && !/:\s|\s#|^(?:true|false|null|\d+)$/.test(words) ? words : JSON.stringify(words), line = `${key}: ${said}`, there = new RegExp(`^${key}:.*$`, 'm');
    if (there.test(front)) return front.replace(there, () => line) + text.slice(front.length);
    if (key === 'title' && /^\s*#\s+/.test(text.slice(front.length))) return front + text.slice(front.length).replace(/^(\s*#\s+).*$/m, (_, m) => m + words);
    return front ? front.replace(/^---[ \t]*\r?\n/, (m) => `${m}${line}\n`) + text.slice(front.length) : `---\n${line}\n---\n\n${text}`;
}

const T = ['title', 'Heading', 'line'], TEXT = ['*text', 'Text', 'area'], BUTTONS = ['*buttons', 'Buttons', 'buttons'], PICTURE = ['picture', 'Picture', 'picture'];
/** Each kind of section: what a person calls it, its fields, those of its items, and one to begin with. A field with * is no line of its own. */
export const FORMS = {
    hero: { name: 'Opening', head: [T, ['kicker', 'Small line above', 'line'], TEXT, PICTURE, BUTTONS], first: 'title: A clear promise\nOne or two sentences on what you do, and for whom.\n[Get in touch](/)' },
    text: { name: 'Text', first: 'Write here what there is to say.' },
    features: { name: 'Cards', head: [T, TEXT], item: 'Card', items: [['*name', 'Title', 'line'], TEXT, ['*url', 'Leads to', 'page'], PICTURE], first: 'title: What we do\n### First\nA sentence about it.\n### Second\nA sentence about it.\n### Third\nA sentence about it.' },
    prices: { name: 'Prices', head: [T, TEXT], item: 'Price', items: [['*name', 'Name', 'line'], ['price', 'Price', 'line'], ['per', 'Per', 'line'], TEXT, ['*points', 'What is in it, a line each', 'area'], ['chosen', 'Highlighted as', 'line'], ['*buttons', 'Button', 'button']], first: 'title: What it costs\n### Small\nprice: 20\nper: a month\n- One thing\n- Another\n### Large\nprice: 45\nper: a month\n- Everything in Small\n- And more' },
    questions: { name: 'Questions', head: [T], item: 'Question', items: [['*name', 'Question', 'line'], ['*text', 'Answer', 'area']], first: 'title: Questions\n### Is there a question people ask often?\nAnswer it here, in a sentence or two.' },
    gallery: { name: 'Pictures', head: [T], item: 'Picture', items: [PICTURE, ['*name', 'Words under it', 'line']] },
    quotes: { name: 'What people say', head: [T], item: 'Quote', items: [['*text', 'What was said', 'area'], ['*name', 'By whom', 'line']], first: 'title: What people say\n### Their name\nA sentence somebody said about you.' },
    facts: { name: 'Hours and facts', head: [T], item: 'List', items: [['*name', 'Title', 'line'], ['*text', 'A line each, as in "- Monday: 8 to 12"', 'area']], first: 'title: When and where\n### Open\n- Monday to Friday: 9 to 17\n- Saturday: 10 to 13\n### Where\nStreet and number, town' },
    call: { name: 'Call to action', head: [T, TEXT, BUTTONS], first: 'title: Shall we talk?\nOne sentence that makes it easy.\n[Get in touch](/)' },
    contact: { name: 'Contact form', head: [T, TEXT, ['action', 'Send answers to', 'mail'], ['button', 'Words on the button', 'line']], item: 'Field', items: [['*name', 'Label', 'line'], ['type', 'Kind', ['text', 'email', 'tel', 'date', 'number', 'select', 'textarea', 'check'], { text: 'Line', email: 'Email', tel: 'Phone', date: 'Day', number: 'Number', select: 'Choice', textarea: 'Long text', check: 'Tick' }], ['options', 'Choices, with commas', 'line'], ['hint', 'Hint', 'line'], ['optional', 'Can be left empty', 'check']], first: 'title: Write to us\naction: mailto:you@example.org' },
    listing: { name: 'Latest posts', head: [T, ['from', 'Taken from', 'list'], ['count', 'How many', 'line']] },
    dates: { name: 'Next dates', head: [T, ['from', 'Taken from', 'list'], ['count', 'How many', 'line']] },
    find: { name: 'Search', head: [T, ['label', 'Words at the field', 'line']] },
};
/** What a section is about, for a list of them. */
export const titleOf = (p) => (p.kind === 'text' ? p.body.replace(/[#*_>`[\]]/g, '').split('\n')[0].trim() : take(p.kind, p.body).fields.title || '');
