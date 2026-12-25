// paper.js — what a document has besides its text: the paper, its margins, what
// is at the head and foot of each page, and how each style looks. All of it is
// one plain object, `settings`, kept with the document. Lengths are points.

export const SIZES = { A4: [595.3, 841.9], A5: [419.5, 595.3], A3: [841.9, 1190.6], Letter: [612, 792], Legal: [612, 1008] };

/** CSS pixels of points. */
export const px = (pt) => pt * 4 / 3;

export const LOOKS = {
    Normal: { font: 'Georgia', size: 11, line: 1.45, after: 8 },
    Title: { font: 'Segoe UI', size: 26, bold: true, line: 1.2, after: 6 },
    Subtitle: { font: 'Segoe UI', size: 14, color: '#6e6e73', line: 1.3, after: 14 },
    'Heading 1': { font: 'Segoe UI', size: 19, bold: true, line: 1.25, before: 14, after: 6 },
    'Heading 2': { font: 'Segoe UI', size: 15, bold: true, line: 1.25, before: 11, after: 5 },
    'Heading 3': { font: 'Segoe UI', size: 12.5, bold: true, line: 1.25, before: 9, after: 4 },
    'Heading 4': { font: 'Segoe UI', size: 11, bold: true, line: 1.25, before: 8, after: 4 },
    Quote: { color: '#48484a', italic: true },
    Caption: { size: 9.5, color: '#6e6e73' },
};

/** `numbers`: headings are numbered; `floats`: a figure a page has no room for goes to the top of the next, with text in its place; `references`: the works that can be cited, as CSL-JSON, in the style `citeStyle` (lib/cite). */
export const newSettings = () => ({
    page: { size: 'A4', landscape: false, margin: { top: 72, right: 72, bottom: 72, left: 72 } },
    header: '', footer: '{page}', firstPage: true, title: '', author: '', language: 'en', looks: structuredClone(LOOKS),
    numbers: false, floats: true, references: [], citeStyle: 'apa',
});

/** Settings with what `given` leaves out as it is by default. */
export function settingsOf(given = {}) {
    const base = newSettings();
    return {
        ...base, ...given,
        page: { ...base.page, ...given.page, margin: { ...base.page.margin, ...given.page?.margin } },
        looks: { ...base.looks, ...given.looks },
    };
}

/** The sheet in points: `{ width, height, margin }`. */
export function sheetOf({ page }) {
    const [w, h] = Array.isArray(page.size) ? page.size : SIZES[page.size] || SIZES.A4;
    const [width, height] = page.landscape && w < h ? [h, w] : [w, h];
    // A margin never leaves less than an inch to write in.
    const m = page.margin, wide = Math.min(1, (width - 72) / Math.max(1, m.left + m.right)), high = Math.min(1, (height - 72) / Math.max(1, m.top + m.bottom));
    return { width, height, margin: { top: m.top * high, bottom: m.bottom * high, left: m.left * wide, right: m.right * wide } };
}

/** How wide the text is, in whole CSS pixels. */
export function textWidth(settings) {
    const { width, margin } = sheetOf(settings);
    return Math.round(px(width)) - Math.round(px(margin.left)) - Math.round(px(margin.right));
}

/** Which elements a style is on. */
function selectorOf(name) {
    if (name === 'Normal') return ['.prose'];
    const heading = /^Heading ([1-6])$/.exec(name);
    if (heading) return [`.prose h${heading[1]}`];
    if (name === 'Quote') return ['.prose blockquote'];
    if (name === 'Caption') return ['.prose figcaption', '.prose caption'];
    return [`.prose [data-style="${name.replace(/["\\]/g, '\\$&')}"]`];
}

const family = (font) => `'${font.replace(/['\\;{}]/g, '')}', ${/mono|code|consol|courier/i.test(font) ? 'monospace' : /segoe|sans|arial|helvet|calibri|inter|verdana/i.test(font) ? 'system-ui, sans-serif' : 'serif'}`;

/** The looks as a style sheet over lib/prose's own. */
export function cssOf(looks) {
    const out = [];
    for (const name in looks) {
        const l = looks[name], rules = [];
        if (l.font) rules.push(`font-family: ${family(l.font)}`);
        if (l.size) rules.push(`font-size: ${l.size}pt`);
        if (l.bold !== undefined) rules.push(`font-weight: ${l.bold ? 700 : 400}`);
        if (l.italic !== undefined) rules.push(`font-style: ${l.italic ? 'italic' : 'normal'}`);
        if (l.color) rules.push(`color: ${l.color}`);
        if (l.line) rules.push(`line-height: ${l.line}`);
        if (l.align) rules.push(`text-align: ${l.align}`);
        if (name !== 'Normal' && l.before !== undefined) rules.push(`padding-top: ${l.before}pt`);
        if (name !== 'Normal' && l.after !== undefined) rules.push(`margin-bottom: ${l.after}pt`);
        for (const s of selectorOf(name)) out.push(`${s} { ${rules.join('; ')} }`);
        if (name === 'Normal' && l.after !== undefined) out.push(`.prose > p { margin-bottom: ${l.after}pt }`);
    }
    return out.join('\n');
}

/** The style a line of the document has, by name. */
export function styleOf(node) {
    if (!node) return 'Normal';
    if (node.attrs.style) return node.attrs.style;
    return node.type === 'heading' ? `Heading ${node.attrs.level}` : node.type === 'code' ? 'Code' : node.type === 'figure' ? 'Caption' : 'Normal';
}

/** A command (lib/prose commands.js): give the selected lines a style by name. */
export function applyStyle(tr, session, name) {
    const { commands } = session, heading = /^Heading ([1-6])$/.exec(name);
    if (heading) return commands.heading(tr, session, Number(heading[1]));
    if (name === 'Quote') return commands.quote(tr, session);
    if (name === 'Code') return commands.codeBlock(tr, session);
    commands.paragraph(tr, session);
    if (name !== 'Normal') commands.style(tr, session, name);
    return tr.changed;
}

/** The head or foot of a page: its parts, left to right, from "left | middle | right" or one part in the middle. */
export function headline(string, { page, pages, title, chapter = '' }) {
    return string.split('|').map((s) => s.trim().replace(/\{(page|pages|title|date|chapter)\}/g, (_, k) => (
        { page, pages, title, chapter, date: new Date().toLocaleDateString() }[k])));
}
