// out.js — a picture as a file: SVG, PNG, PDF, or the words of report.js.

const fs = require('fs');

/** One PDF page as large as the diagram, its text and lines as such. */
export function toPDF(d, { title = '', path = '' } = {}) {
    const el = document.createElement('div');
    el.style.cssText = `position:absolute;left:0;top:0;width:${d.width}px;height:${d.height}px;overflow:hidden;`;
    el.innerHTML = d.svg().replace(/^\s*<\?xml[^>]*\?>/, '');
    document.body.append(el);
    try { return bro.pdf.print(el, { size: { width: d.width, height: d.height }, margins: 0, title: title || 'Codemap', ...(path ? { path } : {}) }); } finally { el.remove(); }
}

export const ENDINGS = ['svg', 'png', 'pdf', 'md'];

/** Writes a diagram, or with .md or .txt `words()`, by the file's ending. */
export function saveTo(path, d, { title = '', words = () => '', scale = 2 } = {}) {
    const kind = path.split('.').pop().toLowerCase();
    if (kind === 'svg' || kind === 'png') d.save(path, kind === 'png' ? { scale } : {});
    else if (kind === 'pdf') toPDF(d, { title, path });
    else if (kind === 'md' || kind === 'txt') fs.writeFileSync(path, words());
    else throw new Error(`Save as .svg, .png, .pdf or .md, not .${kind}`);
    return path;
}
