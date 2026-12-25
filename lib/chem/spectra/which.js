// lib/chem/spectra/which.js: which of some molecules a measured spectrum belongs to.
//
//     whichOf({ '1H': '4.12 (q, 2H), 2.05 (s, 3H), 1.26 (t, 3H)', '13C': '171.4, 60.5, 21.0, 14.2' }, ['ethyl acetate', 'butanoic acid', '1,4-dioxane'])
//
// Each candidate's spectrum is predicted and laid beside the measured one, peak on peak in their order, a peak left over on either
// side at a price. The misfit is a sum of squares in units of the usual error of a prediction. The answer is the best of those
// that were asked about: a molecule that is not among them cannot be found, and `clear` says whether the second is far enough behind.

import { ChemError, formula } from '../formula.js';
import { molecule } from '../names.js';
import { Molecule } from '../smiles.js';
import { infrared } from './ir.js';
import { massSpectrum, sticks } from './mass.js';
import { carbonNMR, protonNMR } from './nmr.js';

/** Peaks from their text, as papers list them: '7.26 (d, J = 8.0 Hz, 2H), 2.35 (s, 3H)', '128.4, 77.2', '43 (100), 58 (30)' for masses. */
export function readPeaks(kind, text) {
    const out = [];
    for (const [, number, end, more = ''] of String(text).matchAll(/(-?\d+(?:\.\d+)?)(?:\s*[-\u2013]\s*(\d+(?:\.\d+)?))?\s*(?:\(([^()]*)\))?\s*(?:,|;|$)/g)) {
        const at = end ? (Number(number) + Number(end)) / 2 : Number(number);
        if (kind === 'MS') { out.push({ mz: at, height: Number(more) || 0 }); continue; }
        if (kind === 'IR') { out.push({ at }); continue; }
        const n = /(\d+)\s*[HC]\b/.exec(more), name = more.split(',').map((s) => s.trim()).find((s) => /^(br\s*)?(s|d|t|q|quint|sext|sept|m|[dtq]{2,3})$/.test(s));
        out.push({ shift: at, ...(n ? { n: Number(n[1]) } : {}), ...(name ? { name } : {}) });
    }
    if (!out.length) throw new ChemError(`no ${kind} peaks can be read from this`, String(text));
    return out;
}

/** Two lists in the order of their shifts laid beside each other at the least cost: { cost, pairs: [[i, j]] }, i or j -1 for one left over. */
function aligned(a, b, cost, alone) {
    const best = [[0]], from = [];
    for (let i = 0; i <= a.length; i++) {
        best[i] = best[i] || []; from[i] = [];
        for (let j = 0; j <= b.length; j++) {
            if (!i && !j) continue;
            const ways = [[i && j ? best[i - 1][j - 1] + cost(a[i - 1], b[j - 1]) : Infinity, 0], [i ? best[i - 1][j] + alone(a[i - 1], 0) : Infinity, 1], [j ? best[i][j - 1] + alone(b[j - 1], 1) : Infinity, 2]].sort((x, y) => x[0] - y[0]);
            [best[i][j], from[i][j]] = ways[0];
        }
    }
    const pairs = [];
    for (let i = a.length, j = b.length; i || j;) { const f = from[i][j]; if (f === 0) pairs.unshift([--i, --j]); else if (f === 1) pairs.unshift([--i, -1]); else pairs.unshift([-1, --j]); }
    return { cost: best[a.length][b.length], pairs };
}
const byShift = (l) => l.slice().sort((a, b) => b.shift - a.shift);
const plain = (name) => (name || '').replace(/^br\s*/, '');

const FITS = {
    '1H'(seen, m) {
        // Protons on O and N may be missing, and come anywhere: what is left over after the others may be theirs.
        const all = protonNMR(m).peaks, told = all.filter((p) => !p.exchange), loose = all.filter((p) => p.exchange), a = byShift(seen), counted = a.every((p) => p.n);
        const one = (x, p) => Math.min(16, ((x.shift - p.shift) / p.spread) ** 2) + (counted && x.n !== p.n ? Math.min(9, 3 * Math.abs(x.n - p.n)) : 0) + (x.name && p.name !== 'm' && !p.tight && plain(x.name) !== 'm' && plain(x.name) !== p.name ? 3 : 0);
        const r = aligned(a, told, one, (p, side) => (side ? 9 : loose.length ? 6 : 12)), pairs = r.pairs.map(([i, j]) => ({ seen: i < 0 ? null : a[i], peak: j < 0 ? null : told[j] }));
        let { cost } = r;
        const open = loose.slice();
        for (const p of pairs) if (p.seen && !p.peak && open.length) { const k = open.reduce((b, q, i) => (Math.abs(q.shift - p.seen.shift) < Math.abs(open[b].shift - p.seen.shift) ? i : b), 0), [peak] = open.splice(k, 1), c = Math.min(6, ((p.seen.shift - peak.shift) / (2 * peak.spread)) ** 2); cost += c - 6; p.peak = peak; }
        return { cost, pairs, count: Math.max(a.length, told.length) };
    },
    '13C'(seen, m) {
        const b = carbonNMR(m).peaks, a = byShift(seen), r = aligned(a, b, (x, p) => Math.min(16, ((x.shift - p.shift) / p.spread) ** 2) + (x.n && x.n !== p.n ? 2 : 0), (p, side) => (side && p.name === 'C' ? 6 : 12));
        return { cost: r.cost, pairs: r.pairs.map(([i, j]) => ({ seen: i < 0 ? null : a[i], peak: j < 0 ? null : b[j] })), count: Math.max(a.length, b.length) };
    },
    IR(seen, m) {
        // Only the bands that show a group count: from 1500 up, and strong. A band seen there that no group explains counts too.
        const bands = infrared(m).peaks.filter((p) => p.at > 1500), pairs = [], used = new Set();
        let cost = 0;
        for (const p of bands) { if (p.strength < 0.4) continue; const x = seen.filter((s) => s.at >= p.from - 25 - p.width / 4 && s.at <= p.to + 25 + p.width / 4).sort((u, v) => Math.abs(u.at - p.at) - Math.abs(v.at - p.at))[0]; if (x) { used.add(x); cost += Math.max(0, p.from - x.at, x.at - p.to) / 12; } else cost += 8 * p.strength; pairs.push({ seen: x || null, peak: p }); }
        for (const x of seen) if (x.at > 1600 && !used.has(x)) { const p = bands.find((q) => x.at >= q.from - 25 && x.at <= q.to + 25); if (p) pairs.push({ seen: x, peak: p }); else { cost += 6; pairs.push({ seen: x, peak: null }); } }
        return { cost, pairs, count: pairs.length };
    },
    MS(seen, m) {
        // The molecule's own peak and the fragments that were predicted; heights only as strong or weak.
        const s = massSpectrum(m), given = sticks(s), top = Math.max(...seen.map((x) => x.height)), high = seen.filter((x) => !top || x.height >= 0.15 * top), heaviest = Math.max(...seen.map((x) => x.mz)), own = Math.max(...s.peaks.filter((p) => p.name !== 'isotope').map((p) => p.mz)), pairs = [];
        let cost = 0;
        if (heaviest > own + 4) cost += 25; else if (!seen.some((x) => Math.round(x.mz) === own)) cost += s.peaks.find((p) => p.mz === own && p.name !== 'isotope').height > 15 ? 10 : 3;
        for (const x of high) { const g = given.find((p) => p.mz === Math.round(x.mz)); if (!g) cost += top ? 2 + 4 * x.height / top : 3; pairs.push({ seen: x, peak: g ? s.peaks.find((p) => p.mz === g.mz && p.name !== 'isotope') || s.peaks.find((p) => p.mz === g.mz) : null }); }
        for (const p of given) if (p.height > 50 && !seen.some((x) => Math.round(x.mz) === p.mz)) { cost += 4; pairs.push({ seen: null, peak: s.peaks.find((q) => q.mz === p.mz) }); }
        return { cost, pairs, count: pairs.length };
    },
};

/**
 * Candidates in the order in which they fit: { best, clear, ranking: [{ candidate, molecule, misfit, parts: { '1H': { cost, pairs } }, out }] }.
 * `spectrum` holds any of '1H', '13C', 'IR', 'MS' as text or as lists of peaks ({ shift, n, name }, { at }, { mz, height }), and
 * `formula` where it is known: `out` then says why a candidate is out altogether. `clear` is true where the second is behind by 9 or
 * more, which is three times the usual error of one peak.
 */
export function whichOf(spectrum, candidates) {
    const known = Object.keys(FITS).filter((k) => spectrum[k] !== undefined), whole = spectrum.formula ? formula(spectrum.formula) : null;
    if (!known.length) throw new ChemError("a spectrum is given as '1H', '13C', 'IR' or 'MS'");
    if (!candidates.length) throw new ChemError('there are no candidates to choose from');
    const seen = Object.fromEntries(known.map((k) => [k, typeof spectrum[k] === 'string' ? readPeaks(k, spectrum[k]) : spectrum[k].map((p) => (typeof p !== 'number' ? p : k === 'IR' ? { at: p } : k === 'MS' ? { mz: p, height: 0 } : { shift: p }))]));
    const ranking = candidates.map((candidate) => {
        const m = candidate instanceof Molecule ? candidate : molecule(candidate), parts = {};
        if (whole && !m.formula.same(whole)) return { candidate, molecule: m, misfit: Infinity, parts, out: `it is ${m.formula}, not ${whole}` };
        let misfit = 0;
        for (const k of known) { parts[k] = FITS[k](seen[k], m); misfit += parts[k].cost; }
        return { candidate, molecule: m, misfit, parts, out: '' };
    }).sort((a, b) => (a.misfit === b.misfit ? 0 : a.misfit - b.misfit)), [first, second] = ranking;
    if (first.misfit === Infinity) return { best: null, clear: false, ranking };
    return { best: first, clear: !second || second.misfit - first.misfit >= 9, ranking };
}
