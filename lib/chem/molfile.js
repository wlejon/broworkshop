// lib/chem/molfile.js: molecules as MDL molfiles (V2000), written and read.

import { ELEMENTS } from './elements.js';
import { ChemError } from './formula.js';
import { Sketch } from './sketch.js';

const pad = (v, n) => String(v).padStart(n), num = (v) => pad(v.toFixed(4), 10);
/** The mass number a molfile's column of isotopes counts from is the rounded weight; `M  ISO` says it outright. */
function write(title, comment, atoms, bonds, flat) {
    if (atoms.length > 999 || bonds.length > 999) throw new ChemError('a molfile of this kind holds 999 atoms at most');
    const lists = (tag, l) => { const out = []; for (let i = 0; i < l.length; i += 8) { const part = l.slice(i, i + 8); out.push(`M  ${tag}${pad(part.length, 3)}${part.map(([a, v]) => ` ${pad(a + 1, 3)} ${pad(v, 3)}`).join('')}`); } return out; };
    return [
        title.replace(/[\r\n]+/g, ' ').slice(0, 80), `  brochem             ${flat ? '2D' : '3D'}`, comment,
        `${pad(atoms.length, 3)}${pad(bonds.length, 3)}  0  0${bonds.some((b) => b.stereo === 1 || b.stereo === 6) ? '  1' : '  0'}  0  0  0  0  0999 V2000`,
        ...atoms.map((a) => `${num(a.at[0])}${num(a.at[1])}${num(a.at[2])} ${a.el.padEnd(3)} 0${'  0'.repeat(11)}`),
        ...bonds.map((b) => `${pad(b.a + 1, 3)}${pad(b.b + 1, 3)}${pad(b.order, 3)}${pad(b.stereo || 0, 3)}  0  0  0`),
        ...lists('CHG', atoms.map((a, i) => [i, a.charge || 0]).filter(([, q]) => q)), ...lists('ISO', atoms.map((a, i) => [i, a.iso || 0]).filter(([, q]) => q)), 'M  END', '',
    ].join('\n');
}
/** The drawing as a molfile: places in units of 1.5 angstroms to a bond, wedges, and double bonds whose sides are not known marked so. */
export function toMolfile(sketch, { title = '' } = {}) {
    if (sketch.faults.some((f) => !f.mild)) throw new ChemError(sketch.faults.find((f) => !f.mild).says);
    return write(title, '', sketch.atoms.map((a) => ({ ...a, at: [1.5 * a.x, 1.5 * a.y, 0] })), sketch.bonds.map((b) => ({ ...b, stereo: b.wedge === 'up' ? 1 : b.wedge === 'down' ? 6 : b.order === 2 && b.loose && !b.aromatic ? 3 : 0 })), true);
}
/** The model of space.js as a molfile, hydrogens and all; `molecule` gives charges and isotopes. */
export const modelMolfile = (model, molecule, { title = '' } = {}) => write(title, 'a shape by rules of thumb, not a measured or computed structure', model.atoms.map((a, i) => ({ ...a, charge: i < molecule.atoms.length ? molecule.atoms[i].charge : 0, iso: i < molecule.atoms.length ? molecule.atoms[i].iso : 0 })), model.bonds, false);

/** A Sketch from a molfile. Hydrogens written out are counted instead, unless they are isotopes or stand on a wedge. */
export function fromMolfile(text) {
    const lines = String(text).split(/\r?\n/), at = lines.findIndex((l) => /V[23]000\s*$/.test(l));
    if (at < 0) throw new ChemError('this is no molfile: the line that ends in V2000 is missing');
    if (/V3000/.test(lines[at])) throw new ChemError('this molfile is of the kind V3000; only V2000 is read');
    const count = [Number(lines[at].slice(0, 3)), Number(lines[at].slice(3, 6))], rows = lines.slice(at + 1, at + 1 + count[0]), links = lines.slice(at + 1 + count[0], at + 1 + count[0] + count[1]);
    if (!count.every(Number.isInteger) || rows.length < count[0] || links.length < count[1]) throw new ChemError('this molfile ends too soon');
    const atoms = rows.map((l) => { const el = l.slice(31, 34).trim(), q = Number(l.slice(36, 39)) || 0, [x, y, z] = [l.slice(0, 10), l.slice(10, 20), l.slice(20, 30)].map(Number), heavy = { D: 2, T: 3 }[el]; if (!heavy && !ELEMENTS.has(el)) throw new ChemError(`"${el}" in this molfile is no element`); if (![x, y].every(Number.isFinite)) throw new ChemError('a place in this molfile is no number'); return { x, y, z: z || 0, el: heavy ? 'H' : el, charge: q && q !== 4 ? 4 - q : 0, iso: heavy || 0, h: null, aromatic: false }; });
    const bonds = links.map((l) => { const [a, b, order, stereo] = [0, 3, 6, 9].map((k) => Number(l.slice(k, k + 3)) || 0); if (order === 4) throw new ChemError('this molfile has aromatic bonds without double ones; save it with alternating bonds'); if (!(a > 0 && b > 0 && a <= atoms.length && b <= atoms.length && order > 0 && order < 4)) throw new ChemError(`a bond of this molfile cannot be read: ${l.trim()}`); return { a: a - 1, b: b - 1, order, aromatic: false, wedge: order === 1 ? { 1: 'up', 6: 'down' }[stereo] || '' : '', loose: order === 2 && stereo === 3 }; });
    let first = true;
    for (const l of lines.slice(at + 1 + count[0] + count[1])) {
        const kind = /^M  (CHG|ISO)/.exec(l);
        if (!kind) continue;
        // Charges said here replace all those in the atoms' lines.
        if (kind[1] === 'CHG' && first) { for (const a of atoms) a.charge = 0; first = false; }
        const v = l.slice(9).trim().split(/\s+/).map(Number);
        for (let i = 0; i + 1 < v.length; i += 2) if (atoms[v[i] - 1]) atoms[v[i] - 1][kind[1] === 'CHG' ? 'charge' : 'iso'] = v[i + 1];
    }
    const space = atoms.some((a) => Math.abs(a.z) > 1e-3), long = bonds.map((b) => Math.hypot(atoms[b.a].x - atoms[b.b].x, atoms[b.a].y - atoms[b.b].y)).sort((a, b) => a - b), k = long.length ? 1 / (long[long.length >> 1] || 1) : 1;
    const s = new Sketch(atoms.map(({ z, ...a }) => ({ ...a, x: a.x * k, y: a.y * k })), bonds), light = s.atoms.flatMap((a, i) => { const n = s.near(i); return a.el === 'H' && !a.iso && !a.charge && n.length === 1 && !n[0].b.wedge && s.atoms[n[0].to].el !== 'H' ? [i] : []; });
    const own = light.length ? s.remove({ atoms: light }) : s;
    if (!space) return own;
    // From space only what is joined to what is taken; the hands and sides that its places would tell are left open.
    return new Sketch(own.atoms, own.bonds.map((b) => ({ ...b, wedge: '', loose: b.order === 2 }))).clean();
}
