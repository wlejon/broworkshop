// lib/chem/spectra/known.js: measured shifts in CDCl3 against which the predictions are held.
//
// Most are the common solvents and impurities whose shifts every laboratory has on its wall (the table of Fulmer and others,
// Organometallics 2010, 29, 2176); the last few are simple benzenes, by common tables. They were written down from memory.
// Protons on O and N are left out, since they move with concentration.

import { carbonNMR, protonNMR } from './nmr.js';

/** [name, SMILES, proton shifts, carbon shifts], each list in the order of the shifts, highest first. */
export const KNOWN = [
    ['acetic acid', 'CC(=O)O', [2.10], [175.99, 20.81]], ['acetone', 'CC(C)=O', [2.17], [207.07, 30.92]], ['acetonitrile', 'CC#N', [2.10], [116.43, 1.89]], ['benzene', 'c1ccccc1', [7.36], [128.37]],
    ['tert-butyl alcohol', 'CC(C)(C)O', [1.28], [69.15, 31.25]], ['chloroform', 'ClC(Cl)Cl', [7.26], [77.36]], ['cyclohexane', 'C1CCCCC1', [1.43], [26.94]], ['1,2-dichloroethane', 'ClCCCl', [3.73], [43.50]], ['dichloromethane', 'ClCCl', [5.30], [53.52]],
    ['diethyl ether', 'CCOCC', [3.48, 1.21], [65.91, 15.20]], ['1,2-dimethoxyethane', 'COCCOC', [3.55, 3.40], [71.84, 59.08]], ['1,4-dioxane', 'C1COCCO1', [3.71], [67.14]], ['ethanol', 'CCO', [3.72, 1.25], [58.28, 18.41]], ['ethyl acetate', 'CCOC(C)=O', [4.12, 2.05, 1.26], [171.36, 60.49, 21.04, 14.19]],
    ['butan-2-one', 'CCC(C)=O', [2.46, 2.14, 1.06], [209.56, 36.89, 29.49, 7.86]], ['ethylene', 'C=C', [5.40], [123.13]], ['ethylene glycol', 'OCCO', [3.76], [63.79]], ['methanol', 'CO', [3.49], [50.41]], ['nitromethane', 'C[N+](=O)[O-]', [4.33], [62.50]],
    ['pentane', 'CCCCC', null, [34.16, 22.38, 14.08]], ['hexane', 'CCCCCC', null, [31.64, 22.70, 14.14]], ['propan-2-ol', 'CC(C)O', [4.04, 1.22], [64.50, 25.14]], ['pyridine', 'c1ccncc1', [8.62, 7.68, 7.29], [149.90, 135.96, 123.75]], ['pyrrole', 'c1cc[nH]c1', [6.83, 6.26], [117.77, 107.98]],
    ['tetrahydrofuran', 'C1CCOC1', [3.76, 1.85], [67.97, 25.62]], ['toluene', 'Cc1ccccc1', [7.25, 7.17, 7.17, 2.36], [137.89, 129.07, 128.26, 125.33, 21.46]], ['triethylamine', 'CCN(CC)CC', [2.53, 1.03], [46.25, 11.61]],
    ['anisole', 'COc1ccccc1', [7.28, 6.94, 6.90, 3.80], [159.6, 129.5, 120.7, 113.9, 55.1]], ['benzaldehyde', 'O=Cc1ccccc1', [10.02, 7.88, 7.63, 7.53], [192.4, 136.4, 134.4, 129.7, 129.0]], ['nitrobenzene', 'O=[N+]([O-])c1ccccc1', [8.22, 7.70, 7.55], [148.3, 134.6, 129.3, 123.5]], ['aniline', 'Nc1ccccc1', [7.15, 6.76, 6.68], [146.4, 129.3, 118.5, 115.1]],
];

/** Predictions beside them: { '1H', '13C' }, each { count, mean, worst: [name, measured, predicted], within, rows }, `mean` of the distances without sign, `within` what nine in ten keep to. */
export function accuracy() {
    const one = (kind, column, predict) => {
        const rows = KNOWN.flatMap(([name, smi, ...lists]) => { const seen = lists[column]; if (!seen) return []; const got = predict(smi).peaks.filter((p) => !p.exchange).map((p) => p.shift).sort((a, b) => b - a); if (got.length !== seen.length) throw new Error(`${name}: ${got.length} ${kind} signals, ${seen.length} are known`); return seen.map((x, i) => [name, x, got[i]]); });
        const off = rows.map(([, a, b]) => Math.abs(a - b)), order = off.slice().sort((a, b) => a - b);
        return { count: rows.length, mean: off.reduce((a, b) => a + b, 0) / off.length, within: order[Math.ceil(0.9 * order.length) - 1], worst: rows[off.indexOf(Math.max(...off))], rows };
    };
    return { '1H': one('1H', 0, protonNMR), '13C': one('13C', 1, carbonNMR) };
}
