// apps/strength/report.js: what was found of a part, on paper: a PDF of text, tables and the bent part from two sides.

import { h } from '/lib/kit/dom.js';
import { paint } from '/lib/strength/index.js';
import { G } from './shapes.js';
import * as say from './tell.js';

const Z_UP = { right: [1, 0, 0], front: [0, -1, 0], up: [0, 0, 1] };
const table = (head, rows, right = []) => h('table', null, h('thead', null, h('tr', null, ...head.map((t, i) => h(right.includes(i) ? 'th.n' : 'th', null, t)))), h('tbody', null, ...rows.map((r) => h('tr', null, ...r.map((t, i) => h(right.includes(i) ? 'td.n' : 'td', null, t))))));

/** The bent part seen from a side, what is held dotted in blue, the weakest place ringed. */
function drawing(study, holds, { turn, tilt, by }, name) {
    const c = h('canvas', { width: 1040, height: 827, 'aria-label': name }), g = c.getContext('2d'), s = study.surface, held = new Set(holds.flatMap((e) => e.faces.map((f) => f.id)));
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
    const v = paint(g, s, { x: 0, y: 0, width: c.width, height: c.height, magnify: by, ...Z_UP, turn, tilt, values: s.asked.map((q) => q / study.top), edges: true, margin: 0.07, mark: (t) => (held.has(s.faces[t]) ? '#1d4ed8' : null) }), [w] = study.spots;
    if (!w) return c;
    let best = Infinity, at = 0;
    for (let i = 0; i < s.asked.length; i++) { const d = Math.hypot(s.positions[3 * i] - w.point[0], s.positions[3 * i + 1] - w.point[1], s.positions[3 * i + 2] - w.point[2]); if (d < best) { best = d; at = i; } }
    const [x, y] = v.moved(at), hidden = v.eye.reduce((a, e, k) => a + e * s.normals[3 * at + k], 0) < 0;
    g.strokeStyle = '#111827'; g.lineWidth = 4; g.setLineDash(hidden ? [9, 9] : []); g.beginPath(); g.arc(x, y, 24, 0, 2 * Math.PI); g.stroke(); g.setLineDash([]);
    return c;
}

/** Writes the report of a state to `path`; without one it gives the bytes. `by`: how many times as far it is drawn bent. */
export function report(s, { path, by, date = new Date() } = {}) {
    const f = s.study, m = f.material, bad = f.ok === false, shown = by || (0.06 * f.span) / (f.displacement.max || 1), size = s.view.bounds.max.map((v, k) => v - s.view.bounds.min[k]);
    const page = h('div.report', { lang: 'en' },
        h('h1', null, `Strength of ${s.name}`),
        h('p', null, `${date.toISOString().slice(0, 10)}. ${size.map((v) => say.three(v)).join(' by ')} mm, ${say.sayMass(f.mass)}, of ${m.name}.`),
        h(bad ? 'p.lead.bad' : 'p.lead', null, say.verdict(f)), h('p', null, say.weakest(f)), h('p', null, `${say.movement(f)} ${say.buckling(f)}`), bad ? h('p', null, say.mending(f, s.source)) : null,
        h('div.two', null,
            h('figure', null, drawing(f, s.holds, { turn: 0.7, tilt: 0.45, by: shown }, 'The bent part from the front, coloured by stress'), h('figcaption', null, `From the front. Drawn bent ${say.three(shown)} times as far as it bends.`)),
            h('figure', null, drawing(f, s.holds, { turn: 0.7 + Math.PI, tilt: -0.35, by: shown }, 'The bent part from behind and below, coloured by stress'), h('figcaption', null, 'From behind and below. Blue dots: held. Ring: the weakest place, broken where it is on the far side.'))),
        h('p', null, `Colours go from pale at 0 to dark red at ${say.three(f.top)} N/mm2${f.top === m.yield ? `, where ${m.name} ${m.brittle ? 'breaks' : 'bends for good'}` : ''}.`),
        h('h2', null, 'How it is held and loaded'), h('ul', null, ...s.holds.map((e) => h('li', null, say.cap(say.sayHold(e)))), ...s.loads.map((e) => h('li', null, say.cap(say.sayLoad(e))))),
        h('h2', null, 'Material'), table(['', 'Value'], [['Material', m.name], [m.brittle ? 'It breaks at' : 'It bends for good at', m.yield ? `${m.yield} N/mm2` : 'not known'], ['Stiffness', `${say.three(m.E)} N/mm2`], ['Density', `${say.three(m.density)} kg/m3`]], [1]),
        h('h2', null, 'Where it is strained the most'), table(['Place', 'Stress, N/mm2', 'Times over'], f.spots.map((w) => [`${say.cap(w.where)}${w.sharp ? ' (straightened out through the wall)' : ''}`, say.three(w.stress), m.yield ? say.times(m.yield / w.stress) : '']), [1, 2]),
        h('h2', null, 'What its supports bear'), table(['Support', 'x, N', 'y, N', 'z, N'], f.reactions.map((r, i) => [s.holds[i] ? say.cap(say.facesOf(s.holds[i])) : r.name, ...r.force.map((v) => say.three(Math.abs(v) < 0.005 ? 0 : v))]), [1, 2, 3]),
        s.ring ? [h('h2', null, 'How it swings'), table(['Way', 'Frequency'], s.ring.modes.filter((k) => !k.rigid).map((k, i) => [String(i + 1), say.sayHz(k.frequency)]), [1])] : null,
        s.tries && s.tries.ways && s.tries.ways.length ? [h('h2', null, 'What was tried to make it hold'), table(['Way', 'Mass', 'Times over', 'Moves, mm', ''], [['As it was', say.sayMass(s.tries.now.mass), say.times(s.tries.now.safety), say.three(s.tries.now.move), ''], ...s.tries.ways.map((w, i) => [say.kindOf(w), say.sayMass(w.mass), say.times(w.safety), say.three(w.move), i === s.tries.best ? 'taken' : w.ok ? 'holds' : 'does not hold'])], [1, 2, 3])] : null,
        s.tries && s.tries.changes && s.tries.changes.length ? [h('h2', null, 'What was left out to make it lighter'), h('ol', null, ...s.tries.changes.map((c) => h('li', null, `${say.cap(c.text)}: ${say.three(c.grams)} g.`)))] : null,
        h('h2', null, 'How sure this is'), h('p', null, say.certainty(f, s.settle)),
        s.settle ? table(['Elements of', 'How many', 'Stress, N/mm2', 'Times over', 'Moves, mm'], s.settle.rows.map((r) => [`${say.three(r.size)} mm`, say.three(r.elements), say.three(r.stress), say.times(r.safety), say.three(r.move)]), [1, 2, 3, 4]) : h('p', null, `Worked out with ${say.three(f.elements)} ${f.solver} of ${say.three(f.size)} mm.`),
        h('p', null, `It holds for a load that comes slowly and once, small movements, and a part made as drawn. Welds, screws, shocks, wear and heat are not in it. The material's figures are usual ones; a kilogram presses with ${say.three(G)} N.`));
    document.body.append(page);
    try { return bro.pdf.print(page, { size: 'A4', margins: '15mm', title: `Strength of ${s.name}`, date, ...(path ? { path } : {}) }); } finally { page.remove(); }
}
