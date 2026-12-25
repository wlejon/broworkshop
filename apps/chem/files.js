// apps/chem/files.js: what is written and read: pictures as SVG, PNG and PDF, molecules as molfile and SMILES.

import { withDpi } from '/lib/figure/output.js';
import { Sketch, fromMolfile, modelMolfile, moleculeCanvas, moleculeSVG, smiles, toMolfile } from '/lib/chem/index.js';

const fs = require('fs'), endingOf = (path) => (/\.([^.\\/]+)$/.exec(path) || ['', ''])[1].toLowerCase();

/** A drawing of lib/chem as .svg, .png (300 dpi) or .pdf (its lines stay lines). */
export function writeDrawing(path, drawing, title) {
    const ending = endingOf(path);
    if (ending === 'svg') fs.writeFileSync(path, moleculeSVG(drawing, title));
    else if (ending === 'png') { const c = moleculeCanvas(drawing, 300 / 96), px = c.getContext('2d').getImageData(0, 0, c.width, c.height); fs.writeFileSync(path, withDpi(bro.image.encodePng(px.data, c.width, c.height, 4), 300)); } else if (ending === 'pdf') {
        const c = moleculeCanvas(drawing, 1);
        c.style.cssText = `display:block;position:absolute;left:0;top:0;width:${drawing.width}px;height:${drawing.height}px;`;
        document.body.append(c);
        try { bro.pdf.print(c, { size: { width: Math.max(48, drawing.width), height: Math.max(48, drawing.height) }, margins: 0, dpi: 300, title, path }); } finally { c.remove(); }
    } else throw new Error(`A picture is saved as .svg, .png or .pdf${ending ? `, not .${ending}` : ''}`);
    return path;
}
/** The drawing as a picture, a molfile or a SMILES, by the ending. */
export function writeMolecule(path, sketch, title) {
    if (!sketch.size) throw new Error('Nothing is drawn yet');
    const ending = endingOf(path);
    if (ending === 'mol') fs.writeFileSync(path, toMolfile(sketch, { title }));
    else if (ending === 'smi') { const bad = sketch.faults.find((f) => !f.mild); if (bad) throw new Error(bad.says); fs.writeFileSync(path, `${sketch.molecule.source}${title ? ` ${title}` : ''}\n`); } else if (/^(?:svg|png|pdf)$/.test(ending)) writeDrawing(path, sketch.draw({ bond: 40 }), title); else throw new Error('A molecule is saved as .svg, .png, .pdf, .smi or .mol');
    return path;
}
/** The model as a molfile with places in angstroms, or the picture that is seen. */
export function writeModel(path, model, sketch, space, title) {
    if (!model) throw new Error('There is no model to save');
    const ending = endingOf(path);
    if (ending === 'mol') fs.writeFileSync(path, modelMolfile(model, sketch.molecule, { title }));
    else if (ending === 'png') { const { data, width, height } = space.picture(), rgb = new Uint8Array(width * height * 3); for (let i = 0, o = 0; o < rgb.length; i += 4) { rgb[o++] = data[i]; rgb[o++] = data[i + 1]; rgb[o++] = data[i + 2]; } bro.image.encodePngFile(path, rgb, width, height, 3); } else throw new Error('A model is saved as .mol or .png');
    return path;
}
/** A Sketch from a molfile (.mol, .sdf: its first) or a SMILES (.smi). */
export function readMolecule(path) {
    const text = fs.readFileSync(path, 'utf8');
    if (endingOf(path) !== 'smi') return fromMolfile(text);
    const line = text.split(/\r?\n/).find((l) => l.trim());
    if (!line) throw new Error('This file is empty');
    return Sketch.of(smiles(line.trim().split(/\s+/)[0]));
}
