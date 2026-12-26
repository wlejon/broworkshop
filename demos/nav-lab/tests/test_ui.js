// The building's page: the first screen, walking by button and by click, the
// flat map beside it, someone of another size, the crowd, and the screenshots.
//
//   scripts/validate.sh demos/nav-lab
import { check, eq, test, done, text, clickOn, setValue, shot, frames, simUntil } from "/lib/kit/test.js";
import { bakeParams, navState } from "/app/navmesh.js";
import { gridState } from "/app/grid.js";
import { agentState } from "/app/agents.js";
import { crowdState } from "/app/crowd.js";
import { lab, state, pickLevel } from "/app/lab.js";
import { reach, reveal, turnTo } from "./reach.js";

frames(30);

test('begins with a way drawn, and one topic', () => {
    check(navState.mesh && navState.mesh.valid && state.path && !state.path.partial, 'baked, with a route');
    check(/^\d+\.\d m$/.test(text('#say')), text('#say'));
    eq([...document.querySelectorAll('[data-topic]')].filter((r) => !r.hidden).length, 1, 'rows of buttons');
});
shot('boot');

test('a click sends them there', () => {
    const r = lab.vp.canvas.getBoundingClientRect();
    const target = { x: -8, y: 0, z: -8 };
    const s = lab.vp.toScreen([target.x, target.y, target.z]);
    const expect = pickLevel(s.x, s.y);
    check(expect && Math.hypot(expect.x - target.x, expect.z - target.z) < 1.0 && expect.y < 0.5, 'the floor under the pointer');
    click(r.left + s.x, r.top + s.y, 0);
    frames(2);
    check(Math.hypot(state.goal.x - expect.x, state.goal.z - expect.z) < 1e-4, 'the goal');
    check(agentState.agents.every((a) => a.goal && Math.abs(a.goal.x - expect.x) < 1e-4), 'everyone is sent');
    check(simUntil(() => agentState.agents.every((a) => a.done), 15000), 'and gets there');
});

test('up to the balcony, and what a flat map says of it', () => {
    setValue('#aSpeed', 8);
    check(agentState.agents.every((a) => a.agent.speed === 8), 'speed');
    clickOn('#btnCrossFloor');
    check(state.path && state.path.rise > 3 && /climbing \d/.test(text('#say')), text('#say'));
    setValue('#gridOn', true);
    check(state.gridPath === null || state.gridPath.points.every((p) => p.y === 0), 'the flat way is flat');
    check(/stops underneath|finds no way/.test(text('#say')), text('#say'));
    shot('flat-map');
    setValue('#gridOn', false);
    clickOn('#btnToRoof');
    check(state.path && state.path.maxY > 7, 'the roof');
    check(simUntil(() => agentState.agents.every((a) => a.done && a.y > 7), 40000), 'they climb to it');
});

test('someone wider has fewer places to stand', () => {
    const samples = navState.walkableSamples;
    reveal('#pRadius');
    const before = text('#say');
    check(/m² to walk on/.test(before), before);
    setValue('#pRadius', 1.0);
    check(bakeParams.agentRadius === 1.0 && text('#pRadiusV') === '2.0 m', text('#pRadiusV'));
    check(navState.walkableSamples < samples && text('#say') !== before, `${samples} -> ${navState.walkableSamples}`);
    setValue('#pRadius', 0.5);
    eq(navState.walkableSamples, samples, 'as before');
});

test('the Show menu', () => {
    const pick = (title) => { clickOn('#btn-show'); clickOn([...document.querySelectorAll('#menu *')].find((e) => e.textContent === title)); };
    pick('The flat map');
    check(gridState.visible, 'the flat map');
    pick('The flat map');
    pick('The building');
    check(!state.showShell && !gridState.visible, 'without the building');
    pick('The building');
});

test('a crowd through one doorway', () => {
    reach('#btnFunnel');
    eq(crowdState.agents.length, +text('#cCountV'), 'as many as asked');
    frames(150);
    check(/walk/.test(text('#say')), text('#say'));
    shot('crowd');
    turnTo('walk');
    eq(crowdState.agents.length, 0, 'gone when done with');
});

turnTo('chase');
frames(150);
shot('chase');
turnTo('slope');
clickOn('#btnWalkRamp');
frames(240);
shot('slope');
done('nav-lab ui');
