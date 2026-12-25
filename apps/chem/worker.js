// apps/chem/worker.js: the slow part of what is said of a molecule: its shape in space, and its systematic name.

import { Molecule, commonName, inSpace, nameOf } from '/lib/chem/index.js';

self.onmessage = ({ data: { id, atoms, bonds } }) => {
    const m = new Molecule(atoms, bonds, ''), out = { id, common: commonName(m), name: null, nameWhy: '', model: null, modelWhy: '' };
    try { out.name = nameOf(m).name; } catch (e) { out.nameWhy = e.reason || e.message; }
    try { out.model = inSpace(m); } catch (e) { out.modelWhy = e.reason || e.message; }
    self.postMessage(out);
};
