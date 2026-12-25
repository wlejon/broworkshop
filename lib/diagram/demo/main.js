// lib/diagram/demo — a text on the left, its diagram on the right, and under the
// text what check() finds in it.

import { boot, h, ids } from '/lib/kit/index.js';
import { rowKeys } from '/lib/kit/dom.js';
import { diagram } from '/lib/diagram/index.js';
import { EXAMPLES } from '/app/examples.js';

const app = boot(), el = ids('example', 'routing', 'direction', 'theme', 'grow', 'relayout', 'fit', 'source', 'faults', 'view');
let d = null, timer = 0, count = 0;

for (const name of Object.keys(EXAMPLES)) el.example.append(h('option', { value: name }, name));

const specOf = (text) => (/^\s*\{/.test(text) ? JSON.parse(text) : text);

/** Shows how the diagram is: its size, and its faults, which show where they are when pressed. */
function tell() {
    const f = d.check({ width: el.view.clientWidth }), { crossings, bends } = f.counts, bad = f.filter((q) => q.severity !== 'note').length;
    app.status.ok(`${d.scene.nodes.length} nodes, ${d.scene.edges.length} edges, ${d.width} by ${d.height} px, ${crossings} crossings, ${bends} bends, ${bad ? `${bad} faults` : 'no faults'}`);
    el.faults.replaceChildren(...f.filter((q) => q.fault !== 'crossing').map((q) => h('div', { class: q.severity, onclick: () => { d.select(q.ids); if (q.ids.length) d.fit(q.ids); } }, `${q.what} ${q.remedy}`)));
}

function show(fresh) {
    const options = { theme: el.theme.value };
    if (el.routing.value) options.routing = el.routing.value;
    if (el.direction.value) options.direction = el.direction.value;
    try {
        const spec = specOf(el.source.value);
        if (d && !fresh) d.set(spec);
        else {
            const next = diagram(spec, options);
            if (d) d.destroy();
            d = next;
            d.mount(el.view);
            d.on('move', tell); d.on('change', tell);
        }
        tell();
    } catch (e) { app.status.error(e.message); }
}

rowKeys(el.faults, 'div');
el.example.addEventListener('change',() => { el.source.value = EXAMPLES[el.example.value]; show(true); });
for (const k of ['routing', 'direction', 'theme']) el[k].addEventListener('change', () => show(true));
el.source.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => show(false), 300); });
el.fit.addEventListener('click', () => d && d.fit());
el.relayout.addEventListener('click', () => d && d.relayout());
el.grow.addEventListener('click', () => {
    if (!d || !d.movable) { app.status.warn('Nodes are added to a chart of this kind in its text.'); return; }
    const from = [...d.chosen].find((id) => d.model.nodes.has(id)) || d.scene.nodes[Math.floor(d.scene.nodes.length / 2)].id, id = `new ${++count}`, lane = d.model.nodes.get(from).lane;
    d.add({ nodes: [{ id, tone: 'amber', ...(lane != null ? { lane } : {}) }], edges: [{ from, to: id }] });
});

el.source.value = EXAMPLES[el.example.value];
show(true);
