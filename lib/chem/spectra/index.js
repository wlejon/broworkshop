// lib/chem/spectra: spectra to be expected of a molecule, and which molecule a measured one fits. See ../README.md.

export { carbonNMR, multipletLines, multipletName, peakText, protonNMR } from './nmr.js';
export { infrared } from './ir.js';
export { exactMass, isotopePattern, massSpectrum, nominalMass, sticks } from './mass.js';
export { drawSpectrum, letteredMolecule } from './draw.js';
export { readPeaks, whichOf } from './which.js';
export { KNOWN, accuracy } from './known.js';
