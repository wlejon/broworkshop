// Attachments: what kind each is, and its words. They are read by bro alone;
// nothing in them runs and nothing is fetched for them.

import { addressLine, whenFully } from './format.js';

const mail = require('mail');

export const BYTES = 60 * 1024 * 1024;      // bigger ones are only saved
const KINDS = {
    pdf: /\.pdf$/i, sheet: /\.(xlsx|xlsm|ods|xls)$/i, csv: /\.(csv|tsv)$/i, document: /\.(docx|odt|rtf|doc|epub)$/i, slides: /\.(pptx|odp|ppt)$/i,
    picture: /\.(png|jpe?g|gif|webp|bmp|avif)$/i, mail: /\.eml$/i, page: /\.html?$/i, text: /\.(txt|md|log|json|xml|ya?ml|ini|diff|patch)$/i,
};

/** What an attachment is shown as, or ''. */
export function kindOf(part) {
    if (part.message) return 'mail';
    if (part.type === 'application/pdf') return 'pdf';
    const named = Object.keys(KINDS).find((kind) => KINDS[kind].test(part.filename || ''));
    if (named) return named;
    if (/^image\/(png|jpeg|gif|webp|bmp|avif)$/.test(part.type)) return 'picture';
    return { 'text/plain': 'text', 'text/html': 'page', 'text/csv': 'csv' }[part.type] || '';
}

/** A text part's letters. */
export const letters = (part) => part.text || new TextDecoder().decode(part.content);

/** The words of a page, a mail or a plain text. */
export function plainOf(part, kind) {
    if (kind === 'page') return mail.htmlToText(letters(part));
    if (kind !== 'mail') return letters(part);
    const m = part.message || mail.parse(part.content);
    return `From: ${addressLine(m.from ? [m.from] : [])}\nTo: ${addressLine(m.to)}\n${m.date ? `Date: ${whenFully(m.date)}\n` : ''}Subject: ${m.subject}\n\n${m.text}`;
}

/** Any attachment that has words, as text; throws when it has none. */
export function textOf(part) {
    const kind = kindOf(part), { content } = part;
    if (!kind || kind === 'picture') throw new Error(`${part.filename || part.type} has no text to read`);
    if (part.size > BYTES) throw new Error('It is too big to be read here');
    if (kind === 'pdf') {
        const pdf = bro.pdf.open(content);
        try {
            const text = pdf.text();
            if (!text.trim()) throw new Error('This PDF has no text: its pages are pictures');
            return text;
        } finally { pdf.close(); }
    }
    if (kind === 'document') return bro.doc.toText(bro.doc.read(content));
    if (kind === 'slides') return bro.slides.read(content).text();
    if (kind === 'sheet') return bro.sheet.open(content).sheets.filter((s) => s.state === 'visible').map((s) => `[${s.name}]\n${s.toCSV()}`).join('\n');
    return plainOf(part, kind);
}
