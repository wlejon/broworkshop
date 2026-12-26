// hud.js — the page about the map: tools, shape, how many, which map, what is
// drawn over it, and what the swarm is doing.

import { $, h } from "/lib/kit/dom.js";
import { segmented } from "/lib/kit/ui.js";
import { menu } from "/lib/kit/float.js";
import { bindControl } from "/lib/kit/params.js";
import { field } from "/app/field.js";
import { swarm, FORMATIONS, setFormation, setCount, slotError } from "/app/units.js";
import { show } from "/app/render.js";
import { lab, on, TOOLS, setTool, loadScenario } from "/app/lab.js";

const TOOL = {
    goal: ['Lead', 'Click where they should go; drag to turn them'],
    wall: ['Wall', 'Drag to build a wall'],
    rough: ['Mud', 'Drag to spread mud, which slows them'],
    threat: ['Danger', 'Click to put a danger they keep out of sight of'],
    erase: ['Erase', 'Drag to clear walls, mud and dangers'],
};
const LAYERS = [
    ['flow', 'Which way each place leads'],
    ['integration', 'How far each place is'],
    ['influence', 'Danger, and where they are'],
    ['chokes', 'Narrow ways and cover'],
    ['leader', 'The way one alone would take'],
];

export function wireHud() {
    const tools = segmented('#tools', TOOLS.map((t) => [t, TOOL[t][0]]), {
        value: lab.tool, small: false, onChange: (t) => { setTool(t); $('#brush').hidden = t === 'goal' || t === 'threat'; say(); },
    });
    tools.buttons.forEach((b) => { b.dataset.tool = b.dataset.value; });
    $('#formation').append(...FORMATIONS.map((f) => h('option', { value: f }, f)));
    $('#formation').value = swarm.formation;
    $('#formation').addEventListener('change', (e) => setFormation(e.target.value));

    bindControl('#unit-count-slider', { out: '#unit-count-val', fmt: (v) => v.toLocaleString('en'), onChange: setCount });
    bindControl('#brush-size-slider', { onChange: (v) => { lab.brush = v; } });
    setCount(+$('#unit-count-slider').value);

    $('#map').addEventListener('change', (e) => loadScenario(e.target.value));
    $('#btn-show').addEventListener('click', (e) => menu(e.currentTarget, LAYERS.map(([key, title]) => ({
        title, on: show[key], run: () => { show[key] = !show[key]; if (key === 'chokes') show.cover = show.chokes; },
    }))));

    on('tick', say);
    on('wave', say);
    on('scenario', (name) => { $('#map').value = name; say(); });
    say();
}

let there = false;
function say() {
    const off = slotError();
    there = off < (there ? 4 : 2.5);
    $('#status').textContent = lab.tool !== 'goal' ? TOOL[lab.tool][1] : field.reached === 0 ? 'There is no way there' : there ? TOOL.goal[1] : 'On their way';
    $('#found').textContent = `The way for all ${swarm.n.toLocaleString('en')} found in ${field.lastWaveMs.toFixed(0)} ms`;
}
