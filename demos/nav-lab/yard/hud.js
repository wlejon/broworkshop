// hud.js — the yard's row of buttons, and one line saying how they get there.

import { $, h } from "/lib/kit/dom.js";
import { toggleButton } from "/lib/kit/ui.js";
import { TARGETS, SPAWN } from "/app/yard/level.js";
import { linksOf } from "/app/yard/plan.js";
import { callLift } from "/app/yard/elevator.js";
import { agentState, spawnSquad, clearAgents, sendAll } from "/app/yard/agents.js";
import { doors, view, on, toggle, setView } from "/app/yard/lab.js";

const LABELS = {
    gate: ['Shut the gate', 'Open the gate'],
    barricade: ['Block the ramp', 'Clear the ramp'],
    bridge: ['Bridge out', 'Bridge in'],
};
const BY = { ladder: 'the ladder', jump: 'a jump', lift: 'the lift' };

export function wireHud() {
    const buttons = {};
    // On means in the way, for the gate and the crates; out, for the bridge.
    for (const name of ['gate', 'barricade', 'bridge']) {
        const is = () => (name === 'gate' ? !doors.gate.open : doors[name].open);
        buttons[name] = toggleButton('#btn-toggle-' + name, { on: is(), labels: LABELS[name], onChange: () => toggle(name) });
        buttons[name].sync = () => { buttons[name].on = is(); };
    }
    on('doors', () => { for (const k in buttons) buttons[k].sync(); });
    for (const f of [0, 1, 2]) $('#btn-elev-' + f).addEventListener('click', () => callLift(f));

    $('#btn-spawn-5').addEventListener('click', () => { spawnSquad(5, SPAWN); say(); });
    $('#btn-clear-agents').addEventListener('click', () => { clearAgents(); say(); });
    $('#targets').append(...Object.entries(TARGETS).map(([key, t]) => h('button', { id: 'btn-target-' + key, onclick: () => { sendAll(t); say(); } }, t.label)));
    for (const ev of ['pick', 'tick', 'surface']) on(ev, say);
    say();
}

/** What the Show menu holds for the yard. */
export const showing = () => [['overlay', 'Where they can walk'], ['paths', 'Their ways'], ['links', 'Ladder, jump and lift']]
    .map(([key, title]) => ({ title, on: view[key], run: () => setView(key, !view[key]) }));

/** How many there are, how many are stuck, and what the first one's way goes by. */
function say() {
    const all = agentState.agents, stuck = all.filter((r) => r.blocked).length, first = all.find((r) => r.goal && r.plan);
    const by = first ? linksOf(first.plan).map((l) => BY[l] || l) : [];
    $('#sayYard').textContent = !all.length ? 'Nobody here'
        : stuck === all.length ? 'They cannot get there, and wait as near as they can'
            : stuck ? `${stuck} of ${all.length} cannot get there`
                : !first ? `${all.length} here` : by.length ? `By ${by.join(', then ')}` : 'Walking all the way';
}
