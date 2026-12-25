// out.js — a picture as a file: SVG, PNG, PDF, or the words of report.js. The desk draws it; a PDF is
// printed by the page, which alone can.

const fs = require('fs');

/** What a picture is saved as, by the file's ending. */
export const ENDINGS = [['png', 'Picture (PNG)…'], ['svg', 'Drawing (SVG)…'], ['pdf', 'PDF…'], ['md', 'As text…']];

/** One PDF page as large as the picture, its text and lines as such. */
export function toPDF({ data, width, height }, { title = '', path = '' } = {}) {
    const el = document.createElement('div');
    el.style.cssText = `position:absolute;left:0;top:0;width:${width}px;height:${height}px;overflow:hidden;`;
    el.innerHTML = data;
    document.body.append(el);
    try { return bro.pdf.print(el, { size: { width, height }, margins: 0, title: title || 'Codemap', ...(path ? { path } : {}) }); } finally { el.remove(); }
}

/** Writes a picture by the file's ending: `drawn(kind)` is a promise of it as the desk's `file` gives it, `words()` of its text. */
export async function saveTo(path, { title = '', drawn, words }) {
    const kind = path.split('.').pop().toLowerCase();
    if (kind === 'svg' || kind === 'png') fs.writeFileSync(path, (await drawn(kind)).data);
    else if (kind === 'pdf') toPDF(await drawn('svg'), { title, path });
    else if (kind === 'md' || kind === 'txt') fs.writeFileSync(path, await words());
    else throw new Error(`Save as .svg, .png, .pdf or .md, not .${kind}`);
    return path;
}
