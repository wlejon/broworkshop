// The yard's page: the gate, the crates and the bridge, the lift, sending
// people by button and by click, and the Show menu.
//
//   scripts/validate.sh demos/nav-lab
import { check, eq, test, done, text, q, clickOn, shot, frames, simUntil } from "/lib/kit/test.js";
import { TARGETS } from "/app/yard/level.js";
import { navState, generation } from "/app/yard/nav.js";
import { lift } from "/app/yard/elevator.js";
import { agentState } from "/app/yard/agents.js";
import { lab, doors, view, pickLevel } from "/app/yard/lab.js";

clickOn('#scenarios [data-tab="yard"]');
frames(30);

test('begins with five on their way up by the lift', () => {
    eq(agentState.agents.length, 5, 'five');
    eq(text('#sayYard'), 'By the lift', 'said');
    check(q('#say').hidden && q('#topics').hidden, 'nothing of the building');
    eq(text('#btn-toggle-gate'), 'Open the gate', 'the gate is shut');
    check(view.walkableSamples > 1000, 'overlay samples ' + view.walkableSamples);
});
shot('boot');

test('crates on the ramp are cleared and put back', () => {
    const gen = generation();
    clickOn('#btn-toggle-barricade');
    check(!doors.barricade.open && !navState.handles.barricade && generation() > gen, 'cleared');
    eq(text('#btn-toggle-barricade'), 'Block the ramp', 'the button');
    clickOn('#btn-toggle-barricade');
    check(navState.handles.barricade > 0, 'back');
});

test('the vault is shut until the gate opens', () => {
    clickOn('#btn-target-vault');
    check(agentState.agents.every((r) => r.blocked), 'nobody gets there');
    check(/^They cannot get there/.test(text('#sayYard')), text('#sayYard'));
    clickOn('#btn-toggle-gate');
    check(doors.gate.open && text('#btn-toggle-gate') === 'Shut the gate', 'opening');
    frames(120);
    check(!navState.handles.gate && agentState.agents.every((r) => !r.blocked), 'they find the way by themselves');
    check(!/cannot/.test(text('#sayYard')), text('#sayYard'));
});

test('the lift comes when called', () => {
    clickOn('#btn-elev-2');
    check(lift.queue.includes(2) || lift.floor === 2, 'asked for');
    check(simUntil(() => lift.floor === 2, 8000), 'there');
});

test('more people, and none', () => {
    clickOn('#btn-spawn-5');
    eq(agentState.agents.length, 10, 'ten');
    clickOn('#btn-clear-agents');
    eq(agentState.agents.length, 0, 'none');
    eq(text('#sayYard'), 'Nobody here', 'said');
    clickOn('#btn-spawn-5');
    eq(text('#sayYard'), '5 here', 'said');
});

test('a click sends everyone there', () => {
    const r = lab.vp.canvas.getBoundingClientRect();
    const t = TARGETS.roof;
    const s = lab.vp.toScreen([t.x, t.y, t.z]);
    const p = pickLevel(s.x, s.y);
    check(p && Math.abs(p.y - 7) < 0.4, 'the roof is under its own projection: ' + JSON.stringify(p));
    click(r.left + s.x, r.top + s.y, 0);
    frames(2);
    const goal = agentState.agents[0].goal;
    check(Math.hypot(goal.x - p.x, goal.z - p.z) < 1e-3, 'first agent goes where clicked');
    check(/the lift/.test(text('#sayYard')), text('#sayYard'));
});

test('the Show menu', () => {
    const pick = (title) => { clickOn('#btn-show'); clickOn([...document.querySelectorAll('#menu *')].find((e) => e.textContent === title)); };
    const all = ['Where they can walk', 'Their ways', 'Ladder, jump and lift'];
    all.forEach(pick);
    check(!view.overlay && !view.paths && !view.links, 'all off');
    all.forEach(pick);
    check(view.overlay && view.paths && view.links, 'all on');
});

frames(240);
shot('routes');
done('nav-lab yard ui');
