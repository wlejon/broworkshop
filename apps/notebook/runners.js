// runners.js: what each kind of cell gives and takes, and what running it does (graph.js).

import { CellError, isName, readSliders } from './cells.js';
import { oneWay } from '/lib/frame/oneway.js';
import { firstChart } from './chart.js';
import { chemNames, runChem } from './chem.js';
import { dataNames, runData } from './data.js';
import { geometryNames, runGeometry } from './geometry.js';
import { mathNames, runMath } from './maths.js';
import { tablePiece } from './pieces.js';
import { proseNames, runProse, runScript, scriptNames } from './script.js';

const HELD = 'not run: this notebook came from elsewhere, and its code has not been allowed';

/** `folder()` is where the notebook is kept; `held()` whether its JavaScript is not to run. */
export function makeRunners({ folder = () => '', held = () => false } = {}) {
    const mathPieces = (items) => items.map((i) => ({ type: 'math', ...i }));
    return {
        prose: {
            names: (cell) => { const n = proseNames(cell.source); return held() && cell.source.includes('{=') ? { ...n, problem: HELD } : n; },
            run: (cell, scope) => runProse(cell.source, scope, folder()),
        },
        math: {
            names: (cell) => mathNames(cell.source),
            run(cell, scope) {
                try { const { values, items } = runMath(cell.source, scope); return { values, outputs: mathPieces(items) }; } catch (error) { error.items = mathPieces(error.items || []); throw error; }
            },
        },
        geometry: { names: (cell) => geometryNames(cell.source), run: (cell, scope) => runGeometry(cell.source, scope) },
        chem: { names: (cell) => chemNames(cell.source), run: (cell, scope) => runChem(cell.source, scope) },
        js: {
            names: (cell) => (held() ? { ...scriptNames(cell.source), problem: HELD } : scriptNames(cell.source)),
            run: (cell, scope, say) => runScript(cell.source, scope, say, folder()),
        },
        data: {
            names: (cell) => (cell.name && !isName(cell.name) ? { defines: [], uses: [], problem: `"${cell.name}" is no name` } : dataNames(cell.source, cell.name)),
            async run(cell, scope) { const t = await runData(cell.source, scope, folder()); return { values: new Map(cell.name ? [[cell.name, t]] : []), outputs: [{ ...tablePiece(t, cell.name), chart: firstChart(t, cell.name), untidy: !!cell.name && oneWay(t).changed.length > 0 }] }; },
        },
        slider: {
            names(cell) {
                const list = readSliders(cell.source), names = list.map((s) => s.name), twice = names.find((n, i) => names.indexOf(n) !== i);
                if (twice) throw new CellError(`${twice} is there twice`, list[names.lastIndexOf(twice)].line);
                return { defines: names, uses: [] };
            },
            run: (cell) => ({ values: new Map(readSliders(cell.source).map((s) => [s.name, s.value])), outputs: [] }),
        },
    };
}
