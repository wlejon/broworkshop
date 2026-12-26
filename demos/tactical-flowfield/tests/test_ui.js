// The page: tools used on the map by the mouse, the shape and the number, the
// maps, what is drawn over them, and what it says.
//
//   scripts/validate.sh demos/tactical-flowfield
import { check, eq, test, done, frames, text, q, clickOn, setValue, shot } from "/lib/kit/test.js";
import { COLS, ROWS, TERRAIN, field, getCost } from "/app/field.js";
import { tactics } from "/app/tactics.js";
import { swarm } from "/app/units.js";
import { show, toCanvas } from "/app/render.js";
import { lab } from "/app/lab.js";

frames(30);

/** Viewport coordinates of a world (cell-space) point on the stage canvas. */
function at(x, y) {
    const r = q('#stage').getBoundingClientRect(), p = toCanvas(x, y);
    return { x: r.left + p.x, y: r.top + p.y };
}
function clickWorld(x, y, button) { const p = at(x, y); click(p.x, p.y, button || 0); flush(); }
function dragWorld(points) {
    const p0 = at(points[0][0], points[0][1]);
    mouseMove(p0.x, p0.y); mouseDown(p0.x, p0.y, 0);
    for (const [x, y] of points.slice(1)) { const p = at(x, y); mouseMove(p.x, p.y); }
    const pn = at(...points[points.length - 1]);
    mouseUp(pn.x, pn.y, 0);
    flush();
}

test('begins with a swarm on its way through a gap', () => {
    eq(q('#map').value, 'choke', 'the first map');
    eq(text('#unit-count-val'), '1,000', 'how many');
    eq(text('#status'), 'On their way', 'what they do');
    check(/^The way for all 1,000 found in \d+ ms$/.test(text('#found')), text('#found'));
    check(q('[data-tool=goal]').classList.contains('active') && q('#brush').hidden, 'ready to lead');
});
shot('boot');

test('lead: a click places the goal, a drag turns them', () => {
    clickWorld(100, 20);
    check(Math.abs(field.goal.x - 100) < 0.6 && Math.abs(field.goal.y - 20) < 0.6, `goal ${field.goal.x.toFixed(1)},${field.goal.y.toFixed(1)}`);
    check(!field.dirty, 'wave re-ran');
    dragWorld([[100, 20], [100, 26], [100, 32]]);
    check(Math.abs(swarm.facing - Math.PI / 2) < 0.2, 'facing south ' + swarm.facing.toFixed(2));
    clickWorld(90, 50, 2);
    check(Math.abs(field.goal.x - 90) < 0.6 && Math.abs(field.goal.y - 50) < 0.6, 'right-click moves the goal');
});

test('nowhere to go: said', () => {
    clickWorld(COLS / 2, 5);
    frames(20);
    eq(text('#status'), 'There is no way there', 'on a wall');
    clickWorld(100, 35);
    frames(20);
    eq(text('#status'), 'On their way', 'and off it');
});

test('wall, mud and erase are drawn by dragging, as wide as asked', () => {
    clickOn('[data-tool=wall]');
    check(!q('#brush').hidden && /wall/.test(text('#status')), text('#status'));
    dragWorld([[20, 10], [20, 15], [20, 20]]);
    check(getCost(20, 15) === TERRAIN.WALL && !field.grid.isWalkable(20.5, 15.5), 'a wall');
    clickOn('[data-tool=rough]');
    clickWorld(30, 60);
    check(getCost(30, 60) === TERRAIN.ROUGH, 'mud');
    clickOn('[data-tool=erase]');
    dragWorld([[20, 10], [20, 15], [20, 20]]);
    clickWorld(30, 60);
    check(getCost(20, 15) === TERRAIN.OPEN && getCost(30, 60) === TERRAIN.OPEN, 'erased');
    setValue('#brush-size-slider', 5);
    clickOn('[data-tool=wall]');
    clickWorld(40, 40);
    check(getCost(44, 40) === TERRAIN.WALL && getCost(36, 40) === TERRAIN.WALL, 'wide');
    setValue('#brush-size-slider', 2.4);
});

test('danger is put down and erased', () => {
    const n = tactics.threats.length;
    clickOn('[data-tool=threat]');
    clickWorld(100, 60);
    eq(tactics.threats.length, n + 1, 'put down');
    clickOn('[data-tool=erase]');
    clickWorld(100, 60);
    eq(tactics.threats.length, n, 'erased');
    clickOn('[data-tool=goal]');
});

test('the shape and the number', () => {
    for (const f of ['Wedge', 'Circle', 'Flank', 'Box']) { setValue('#formation', f); eq(swarm.formation, f, f); }
    setValue('#unit-count-slider', 2000);
    check(swarm.n === 2000 && text('#unit-count-val') === '2,000', 'n ' + swarm.n);
    setValue('#unit-count-slider', 1000);
});

test('what is drawn over the map', () => {
    const pick = (title) => { clickOn('#btn-show'); clickOn([...document.querySelectorAll('#menu *')].find((e) => e.textContent === title)); };
    const each = { 'How far each place is': 'integration', 'Danger, and where they are': 'influence', 'Narrow ways and cover': 'chokes', 'The way one alone would take': 'leader' };
    for (const [title, key] of Object.entries(each)) { pick(title); check(show[key], title); }
    check(show.cover, 'cover with the narrow ways');
    frames(40);
    shot('overlays');
    for (const title of Object.keys(each)) pick(title);
    check(!show.integration && !show.influence && !show.chokes && !show.cover && !show.leader && show.flow, 'and taken away');
});

test('the maps, and arriving', () => {
    setValue('#map', 'river');
    check(lab.scenario === 'river' && tactics.chokes.length === 2 && tactics.threats.length === 0, 'two bridges');
    frames(240);
    shot('river');
    setValue('#map', 'clear');
    let walls = 0;
    for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) if (getCost(x, y) !== TERRAIN.OPEN) walls++;
    eq(walls, 0, 'open ground');
    setValue('#map', 'choke');
    frames(300);
    shot('gap');
    frames(700);
    check(/^Click where/.test(text('#status')), 'there: ' + text('#status'));
    shot('choke-arrived');
});

done('tactical-flowfield ui');
