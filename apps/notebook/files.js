// files.js: notebooks read from files and written to them, by their ending.

import { readNotebook, writeNotebook } from './cells.js';
import { fromPage, htmlOf, pdfOf } from './export.js';
import { fromIpynb, toIpynb } from './ipynb.js';
import { docxOf } from './word.js';

const fs = require('fs').promises, path = require('path');

export const OPENS = 'Notebooks|md;markdown;ipynb;html;htm';
export const SAVES = 'Notebooks|md;ipynb';
/** What a notebook can be made into, by ending: [name, what the menu calls it]. */
export const MAKES = { html: ['Web page', 'As a web page...'], pdf: ['PDF', 'As a PDF...'], docx: ['Word document', 'As a Word document...'], ipynb: ['Jupyter notebook', 'As a Jupyter notebook...'] };

export const extOf = (file) => path.extname(file).slice(1).toLowerCase();
export const nameOf = (file) => path.basename(file);
/** The name without its ending, of which `.nb.md` is one. */
export const stemOf = (file) => nameOf(file).replace(/(\.nb)?\.\w+$/, '');

/** `{ about, cells, problems }` of a file. */
export async function readFile(file) {
    const text = await fs.readFile(file, 'utf8'), kind = extOf(file);
    if (kind === 'ipynb') return fromIpynb(text);
    if (kind === 'html' || kind === 'htm') {
        const found = fromPage(text);
        if (!found) throw new Error('this page was not made from a notebook');
        return found;
    }
    return readNotebook(text);
}

export function bytesOf(nb, kind) {
    switch (kind) {
    case 'ipynb': return toIpynb(nb);
    case 'html': return htmlOf(nb);
    case 'pdf': return pdfOf(nb);
    case 'docx': return docxOf(nb);
    default: return writeNotebook(nb);
    }
}
export const writeFile = async (file, nb) => { await fs.writeFile(file, bytesOf(nb, extOf(file))); };
