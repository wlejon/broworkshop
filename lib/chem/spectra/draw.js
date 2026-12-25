// lib/chem/spectra/draw.js: spectra as drawings, in the form of lib/chem's molecules: { shapes, width, height }.
//
// The molecule stands above its spectrum, and each atom bears the letter of the peak it makes. In a proton spectrum the multiplets,
// too narrow to be seen on the whole scale, stand enlarged in a row between the two.

import { INK, drawMolecule, widthOf } from '../skeletal.js';
import { sticks } from './mass.js';

const CURVE = '#1f4e9c', SOFT = '#6a7280', LETTER = '#b3261e', STEPS = '#2a7d3a', GRID = '#d9dde4';
const n1 = (x) => Math.round(x * 10) / 10;

/** Text about x (or beginning there), on the line y. */
function text(s, x, y, size, fill, align = 'middle') { const w = widthOf(s, size), left = align === 'middle' ? x - w / 2 : align === 'end' ? x - w : x; return { t: 'text', x: left, y, s, size, fill, box: [left, y - size * 0.74, left + w, y + size * 0.04] }; }
const line = (a, b, stroke, width = 1) => ({ t: 'line', a, b, stroke, width });
const moved = (shapes, dx, dy) => { const go = (p) => [p[0] + dx, p[1] + dy]; return shapes.map((s) => (s.a ? { ...s, a: go(s.a), b: go(s.b) } : s.points ? { ...s, points: s.points.map(go) } : { ...s, x: s.x + dx, y: s.y + dy, ...(s.box ? { box: [...go(s.box.slice(0, 2)), ...go(s.box.slice(2))] } : {}) })); };

/** The molecule with the peaks' letters beside its atoms; `show` a letter whose atoms are set off. */
export function letteredMolecule({ molecule: m, peaks }, { width = 420, height = 190, show = '' } = {}) {
    const chosen = peaks.find((p) => p.letter && p.letter === show), d = drawMolecule(m, { width: width - 24, height: height - 24, mark: chosen ? chosen.atoms : [], margin: 26 }), said = new Map(), size = 11;
    for (const p of peaks) if (p.letter) for (const a of p.atoms) said.set(a, [...(said.get(a) || []), p.letter]);
    const boxes = d.shapes.filter((s) => s.box).map((s) => s.box), bonds = m.bonds.map((b) => [d.atoms[b.a], d.atoms[b.b]]), long = bonds.length ? bonds.reduce((s, [a, b]) => s + Math.hypot(a[0] - b[0], a[1] - b[1]), 0) / bonds.length : 34;
    const shapes = d.shapes.slice(), away = ([x, y], [a, b]) => { const u = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((x - a[0]) * u[0] + (y - a[1]) * u[1]) / (u[0] ** 2 + u[1] ** 2 || 1))); return Math.hypot(x - a[0] - t * u[0], y - a[1] - t * u[1]); };
    for (const [i, letters] of said) {
        const s = letters.length > 3 ? '' : letters.join(','), w = widthOf(s, size) / 2, [x, y] = d.atoms[i];
        if (!s) continue;
        // The nearest place about the atom that is clear of bonds and of other letters.
        let best = null;
        for (const r of [0.34, 0.45, 0.6, 0.8]) for (let k = 0; k < 16; k++) {
            const t = k * Math.PI / 8, p = [x + r * long * Math.cos(t), y + r * long * Math.sin(t)], box = [p[0] - w - 1, p[1] - size * 0.45, p[0] + w + 1, p[1] + size * 0.45];
            const hit = boxes.filter((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1]).length, near = Math.min(9, ...bonds.map((b) => away(p, b))), cost = 10 * hit + Math.max(0, 8 - near) + r * 6;
            if (!best || cost < best.cost) best = { cost, p, box };
        }
        boxes.push(best.box);
        shapes.push(text(s, best.p[0], best.p[1] + size * 0.36, size, LETTER));
    }
    return { ...d, shapes };
}

/** A spectrum of lines [{ at, height }], each `wide` pixels at half its height, as a curve over the pixels x0 to x1. */
function curve(lines, x0, x1, wide, up, floor) {
    const points = [], ys = [];
    for (let x = x0; x <= x1; x += 0.5) ys.push([x, lines.reduce((s, l) => { const u = 2 * (x - l.at) / wide; return s + l.height / (1 + u * u); }, 0)]);
    const top = Math.max(1e-9, ...ys.map(([, y]) => y));
    // Straight stretches need no points between their ends.
    ys.forEach(([x, y], i) => { const p = [x, floor - up * y / top], was = points[points.length - 1]; if (i && i + 1 < ys.length && was && Math.abs(was[1] - p[1]) < 0.05 && Math.abs(floor - up * ys[i + 1][1] / top - p[1]) < 0.05) return; points.push(p); });
    return { shape: { t: 'path', points, stroke: CURVE, width: 1.2 }, at: (x) => floor - up * lines.reduce((s, l) => { const u = 2 * (x - l.at) / wide; return s + l.height / (1 + u * u); }, 0) / top };
}
function axis(shapes, { x0, x1, y, from, to, step, label, size = 11 }) {
    shapes.push(line([x0, y], [x1, y], INK, 1));
    const x = (v) => x0 + (x1 - x0) * (v - from) / (to - from), low = Math.min(from, to), high = Math.max(from, to);
    for (let v = Math.ceil(low / step) * step; v <= high + 1e-9; v += step) shapes.push(line([x(v), y], [x(v), y + 5], INK, 1), text(String(n1(v)), x(v), y + 17, size, INK));
    shapes.push(text(label, (x0 + x1) / 2, y + 33, size + 1, INK));
    return x;
}
/** Labels over their peaks in as many rows as keep them apart: [{ x, s, peak }] -> the same with `row`. */
function rowsOf(labels, size) { const ends = []; for (const l of labels.slice().sort((a, b) => a.x - b.x)) { const w = widthOf(l.s, size) / 2 + 3; let r = 0; while (ends[r] !== undefined && ends[r] > l.x - w) r++; ends[r] = l.x + w; l.row = r; } return labels; }

/**
 * A spectrum drawn: { shapes, width, height, peaks: [{ letter, x, y, peak }] }, the last where each peak stands. `molecule` false
 * leaves the structure out, `show` sets off the atoms of one letter, `from` and `to` are the ends of the axis, left and right.
 */
export function drawSpectrum(spectrum, { width = 760, height = 280, molecule = true, show = '', from, to } = {}) {
    const { kind, peaks } = spectrum, shapes = [], out = [], x0 = 34, x1 = width - 18, size = 11;
    let top = 8;
    if (molecule) { const d = letteredMolecule(spectrum, { width: Math.min(460, width), height: 210, show }); shapes.push(...moved(d.shapes, (width - d.width) / 2, top)); top += d.height + 6; }
    if (kind === '1H') {
        const cell = Math.min(110, (x1 - x0) / Math.max(1, peaks.length)), split = peaks.filter((p) => p.lines.length > 1);
        if (split.length) {
            const per = Math.max(1, Math.floor((x1 - x0) / Math.max(84, cell))), columns = Math.min(per, split.length), w = Math.min(150, (x1 - x0) / columns), left = (x0 + x1 - w * columns) / 2;
            split.forEach((p, k) => {
                const mid = left + w * (k % per + 0.5), base = top + 58 + 84 * Math.floor(k / per), span = Math.max(24, (Math.max(...p.lines.map((l) => l.shift)) - p.shift) * spectrum.mhz * 2 + 14), px = (w - 16) / span;
                shapes.push(line([mid - w / 2 + 6, base], [mid + w / 2 - 6, base], GRID, 1), curve(p.lines.map((l) => ({ at: mid - (l.shift - p.shift) * spectrum.mhz * px, height: l.part })), mid - w / 2 + 6, mid + w / 2 - 6, Math.max(1.6, 0.9 * px), 46, base).shape);
                shapes.push(text(p.letter, mid - w / 2 + 12, base - 42, 12, LETTER), text(`${p.name}${p.tight ? ' *' : ''}`, mid, base + 13, size, INK));
            });
            top += 84 * Math.ceil(split.length / per);
            if (split.some((p) => p.tight)) { shapes.push(text('* so near its neighbour that measured lines lean and shift', x0, top + 2, 10, SOFT, 'start')); top += 14; }
        }
    }
    const labels = [], nmr = kind === '1H' || kind === '13C', high = nmr ? from ?? Math.max(kind === '1H' ? 10 : 200, ...peaks.map((p) => p.shift + (kind === '1H' ? 0.7 : 12))) : 0, low = nmr ? to ?? Math.min(0, ...peaks.map((p) => p.shift - (kind === '1H' ? 0.5 : 8))) : 0;
    const floor = top + height - 42;
    if (nmr) {
        const x = axis(shapes, { x0, x1, y: floor, from: high, to: low, step: kind === '1H' ? 1 : 20, label: `chemical shift (ppm), ${kind === '1H' ? `\u00b9H, ${spectrum.mhz} MHz` : '\u00b9\u00b3C, protons decoupled'}` });
        for (const p of peaks) labels.push({ x: x(p.shift), s: `${p.letter} ${p.shift.toFixed(kind === '1H' ? 2 : 1)}`, peak: p });
        const rows = Math.max(1, ...rowsOf(labels, size).map((l) => l.row + 1)), up = height - 58 - 14 * rows, wide = kind === '1H' ? 1.8 : 1.4;
        const lines = peaks.flatMap((p) => (p.lines || [{ shift: p.shift, part: 1 }]).map((l) => ({ at: x(l.shift), height: (kind === '1H' ? p.n * l.part * (p.exchange ? 0.35 : 1) : p.name === 'C' ? 0.45 * Math.sqrt(p.n) : Math.sqrt(p.n)) }))), c = curve(lines, x0, x1, wide, up, floor);
        shapes.push(c.shape);
        for (const l of labels) { const y = c.at(l.x), at = floor - up - 6 - 14 * l.row; shapes.push(line([l.x, Math.min(y, floor - 2) - 2], [l.x, at + 3], GRID, 1), text(l.s, l.x, at, size, LETTER)); out.push({ letter: l.peak.letter, x: l.x, y, peak: l.peak }); }
        if (kind === '1H') {
            // The integral climbs at each signal by its number of protons.
            const all = peaks.reduce((s, p) => s + p.n, 0), rise = up * 0.55, points = [[x0, floor - 8]];
            let y = floor - 8;
            // Signals that fall together, or nearly, are integrated as one.
            const steps = [];
            for (const p of peaks) { const at = x(p.shift), last = steps[steps.length - 1]; if (last && at - last.to < 18) { last.to = at; last.n += p.n; } else steps.push({ from: at, to: at, n: p.n }); }
            for (const s of steps) { points.push([s.from - 4, y]); y -= rise * s.n / all; points.push([s.to + 4, y]); shapes.push(text(`${s.n}H`, s.to + 6, y - 3, 10, STEPS, 'start')); }
            points.push([x1, y]); shapes.push({ t: 'path', points, stroke: STEPS, width: 1 });
        }
    } else if (kind === 'IR') {
        const a = from ?? 4000, b = to ?? 500, x = axis(shapes, { x0, x1, y: floor, from: a, to: b, step: 500, label: 'wavenumber (cm\u207b\u00b9), transmission downward from the top' }), roof = top + 10, deep = height - 78, per = (x1 - x0) / Math.abs(a - b), points = [];
        const through = (v) => peaks.reduce((s, p) => { const u = (v - p.at) / p.width; return s * (1 - p.strength * (p.width > 60 ? Math.exp(-u * u / 2) : 1 / (1 + u * u))); }, 0.97);
        for (let px = x0; px <= x1; px++) points.push([px, roof + deep * (1 - through(a + (px - x0) / per * Math.sign(b - a)))]);
        shapes.push({ t: 'path', points, stroke: CURVE, width: 1.3 });
        for (const p of peaks) labels.push({ x: x(p.at), s: `${p.letter} ${Math.round(p.at)}`, peak: p });
        for (const l of rowsOf(labels.filter((q) => q.x >= x0 && q.x <= x1 && q.peak.strength >= 0.2), 10)) { const y = roof + deep * (1 - through(l.peak.at)), at = Math.min(floor - 4, y + 12 + 11 * l.row); shapes.push(text(l.s, l.x, at, 10, LETTER)); out.push({ letter: l.peak.letter, x: l.x, y, peak: l.peak }); }
    } else {
        const list = sticks(spectrum), a = from ?? Math.max(0, Math.floor((list[0].mz - 5) / 10) * 10), b = to ?? list[list.length - 1].mz + 8, step = b - a > 250 ? 50 : b - a > 120 ? 20 : 10, x = axis(shapes, { x0, x1, y: floor, from: a, to: b, step, label: 'm/z, electron impact' }), up = height - 86;
        for (const s of list) shapes.push(line([x(s.mz), floor], [x(s.mz), floor - up * s.height / 100], CURVE, 1.6));
        const named = new Set();
        for (const p of peaks) { if (p.name === 'isotope' || named.has(p.mz)) continue; named.add(p.mz); const s = list.find((q) => q.mz === p.mz); if (s.height >= 3) labels.push({ x: x(p.mz), s: `${p.letter} ${p.mz}`, peak: p, y: floor - up * s.height / 100 }); }
        const taken = [];
        for (const l of labels.sort((p, q) => q.y - p.y)) { const w = widthOf(l.s, size) / 2 + 2; let y = l.y - 5; while (taken.some((t) => Math.abs(t.x - l.x) < t.w + w && Math.abs(t.y - y) < 12)) y -= 4; taken.push({ x: l.x, y, w }); shapes.push(text(l.s, l.x, y, size, LETTER)); out.push({ letter: l.peak.letter, x: l.x, y: l.y, peak: l.peak }); }
    }
    return { shapes, width, height: Math.ceil(floor + 42), peaks: out };
}
