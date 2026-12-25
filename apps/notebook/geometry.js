// geometry.js: cells of plane geometry: constructions, what is claimed of them, and the values they give.
//
// The figure is lib/geometry's. A cell gives the names of `show d = |A B|`, and takes numbers by name: on(k, turn).

import { Expr, toNumber } from '/lib/algebra/index.js';
import { KINDS, RELATIONS, geometry, verdicts } from '/lib/geometry/index.js';
import { CellError } from './cells.js';

const WORDS = new Set([...Object.keys(KINDS), ...RELATIONS, 'claim', 'given', 'show', 'hide', 'plain', 'angle', 'area', 'radius', 'dist', 'pi', 'e', 'sqrt', 'sin', 'cos', 'tan']);
const lines = (source) => source.split('\n').map((l) => l.replace(/\s*(#|\/\/).*$/, '').trim());

export function geometryNames(source) {
    const made = new Set(), defines = [], uses = new Set();
    for (const line of lines(source)) {
        const shown = /^show\s+([A-Za-z_]\w*)\s*=/.exec(line), step = !/^(claim|given|show|hide|plain)\s/.test(line) && /^([^=()]+)=/.exec(line);
        if (shown && !defines.includes(shown[1])) defines.push(shown[1]);
        if (step) for (const n of step[1].split(',')) made.add(n.trim());
    }
    // Only the arguments of steps can be numbers from elsewhere.
    for (const line of lines(source)) {
        const at = line.indexOf('=');
        if (at < 0 || /^(claim|given|show|hide|plain)\s/.test(line)) continue;
        for (const [n] of line.slice(at + 1).matchAll(/[\p{L}_$][\p{L}\p{N}_$']*/gu)) if (!made.has(n) && !WORDS.has(n)) uses.add(n);
    }
    return { defines, uses: [...uses].filter((n) => !defines.includes(n)) };
}

/** Kept when every claim on the page has its verdict: those come from a worker, after the cell has run. */
export async function settled(nb) { await nb.run(); await Promise.all(nb.cells.flatMap((c) => nb.of(c).outputs.map((p) => p.done))); }

export function runGeometry(source, scope) {
    if (!source.trim()) return { values: new Map(), outputs: [] };
    const values = {};
    for (const [name, v] of scope) {
        const n = typeof v === 'number' ? v : v instanceof Expr ? toNumber(v) : NaN;
        if (!Number.isFinite(n)) throw new CellError(`${name} is no number`);
        values[name] = n;
    }
    let g;
    try { g = geometry(source, values); } catch (error) { if (error.name === 'GeometryError') throw new CellError(error.reason, error.line); throw error; }
    const at = g.place(), given = new Map();
    for (const s of g.shows) if (s.name) given.set(s.name, s.measure.value(at));
    const { claims, done } = verdicts(g);
    return { values: given, outputs: [{ type: 'geometry', g, claims, done }] };
}
