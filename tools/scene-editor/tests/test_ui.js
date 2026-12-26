// The editor through its UI: toolbar, outliner, inspector, undo buttons,
// keyboard shortcuts, the VCB panel, and drawing, choosing and push/pull by
// real mouse input on the canvas.
import { check, eq, near, test, done, frames, q, text, clickOn, setValue, press, shot } from "/lib/kit/test.js";
import { worldToScreen } from "/lib/kit/viewport3d.js";

const CTRL = 0x0040;
frames(6);
const E = window.__editor, ed = E.ed, reg = E.registry;
const rows = () => document.querySelectorAll('#outliner-list .ol-row').length;
const canvasRect = () => q('#canvas').getBoundingClientRect();
const lastStep = () => (E.history.size() ? E.history.entries()[E.history.size() - 1].label : '');
const lines = () => reg.root.children.filter(o => o.kind === 'edge-primitive');

// Page coordinates of a world point on the canvas.
function screenOf(world) {
    const r = canvasRect();
    const s = worldToScreen(world, ed.viewport.view(), r.width, r.height);
    return { x: r.left + s.x, y: r.top + s.y };
}
function clickAt(world) { const s = screenOf(world); click(s.x, s.y); flush(); }

test('starts with a box standing on the ground', () => {
    eq(rows(), 1, 'outliner rows');
    eq(reg.primitives[0].name, 'Box');
    const [lo, hi] = ed.viewport.boundsOf(reg.primitives[0]);
    near(lo[1], 0, 1e-6, 'its underside is on the ground');
    near(hi[1], 2, 1e-6, 'its top');
    check(q('[data-tool=select]').classList.contains('active'), 'select button active');
    check(q('#undo').disabled && q('#redo').disabled, 'undo/redo disabled');
    check(/^Untitled/.test(text('#project-title')), 'the file has no name yet');
});

test('sizes are lengths, and a height grows at the top', () => {
    const box = reg.primitives[0];
    eq(q('#inspector input[data-field=scale1]').value, '2', 'as tall as it is');
    setValue('#inspector input[data-field=scale1]', 5);
    const [lo, hi] = ed.viewport.boundsOf(box);
    near(lo[1], 0, 1e-5, 'still on the ground');
    near(hi[1], 5, 1e-5, 'five high');
    press('z', CTRL);
    near(ed.viewport.boundsOf(box)[1][1], 2, 1e-5, 'in one step');
});

test('a drawn shape turns about its own middle', () => {
    E.beginRectangle([3, 0, 3]);
    E.applyRectangleDimensions(2, 1);
    E.commitRectangle();
    const r = reg.active, was = r.worldCentroid();
    near(+q('#inspector input[data-field=translation0]').value, was[0], 1e-3, 'its place is where it is');
    check(q('#inspector input[data-field=scale1]').disabled, 'no height to set');
    setValue('#inspector input[data-field=rotation1]', 90);
    const now = r.worldCentroid();
    near(Math.hypot(now[0] - was[0], now[2] - was[2]), 0, 1e-4, 'it stays there');
});

E.setupDefaultScene();
E.history.clear();
const BOX = reg.primitives[0].id;

test('toolbar and keys switch tools, and the status line says what to do', () => {
    const before = text('#status');
    clickOn('[data-tool=line]');
    eq(E.currentTool, 'line');
    check(text('#status') !== before && text('#status').length > 5, 'the line says something else');
    check(q('[data-tool=line]').classList.contains('active'), 'line active');
    check(!q('[data-tool=select]').classList.contains('active'), 'select inactive');
    press('p');
    eq(E.currentTool, 'pushpull');
    clickOn('[data-tool=select]');
    eq(E.currentTool, 'select');
});

test('outliner add, undo and redo buttons', () => {
    clickOn('#outliner-add [data-type=sphere]');
    eq(rows(), 2, 'row added');
    check(/Ball/.test(text('#outliner-list')), 'named Ball');
    const ball = reg.active;
    near(ed.viewport.boundsOf(ball)[0][1], 0, 1e-3, 'it stands on the ground');
    check(!q('#undo').disabled, 'undo enabled');
    check(/Add Ball/.test(q('#undo').title), 'the button says what it undoes');
    clickOn('#undo');
    eq(rows(), 1, 'undo removes it');
    check(!q('#redo').disabled, 'redo enabled');
    clickOn('#redo');
    eq(rows(), 2, 'redo restores it');
    check(reg.active === ball, 'the same one, chosen');
});

test('outliner row selects; inspector edits the transform', () => {
    clickOn(`#outliner-list .ol-row[data-id="${BOX}"] .ol-name`);
    eq(reg.active.name, 'Box', 'box selected');
    check(/Box/.test(text('#inspector .insp-title')), 'inspector shows the box');
    setValue('#inspector input[data-field=translation1]', 2.5);
    near(reg.active.translation[1], 2.5, 1e-9, 'y moved');
    check(/Transform/.test(lastStep()), 'recorded as one step');
    setValue('#inspector input[data-field=rotation1]', 90);
    near(reg.active.worldCentroid()[1], 2.5, 1e-6, 'rotation keeps the centroid');
    press('z', CTRL);
    press('z', CTRL);
    near(reg.active.translation[1], 0, 1e-9, 'Ctrl+Z twice undoes both edits');
    eq(q('#inspector input[data-field=translation1]').value, '0', 'inspector follows undo');
});

test('a colour is one step', () => {
    const box = reg.active, was = box.color;
    const swatches = document.querySelectorAll('#inspector .insp-colors button');
    swatches[swatches.length - 1].click();
    flush();
    check(box.color !== was, 'recoloured');
    press('z', CTRL);
    eq(box.color, was, 'undo gives the old one back');
});

test('hide from the outliner, delete by key', () => {
    const ball = reg.primitives.find(p => /^Ball/.test(p.name));
    clickOn(`#outliner-list .ol-row[data-id="${ball.id}"] .ol-vis`);
    eq(ball.visible, false, 'hidden');
    clickOn(`#outliner-list .ol-row[data-id="${ball.id}"] .ol-name`);
    press('Delete');
    eq(reg.getById(ball.id), null, 'deleted');
    eq(rows(), 1);
});

test('undo past a delete still reaches the object', () => {
    ed.cmd.addPrimitive('box');
    const b = reg.active, x = b.translation[0];
    setValue('#inspector input[data-field=translation0]', x + 1);
    press('Delete');
    press('z', CTRL);
    check(reg.getById(b.id) === b, 'the same object is back');
    press('z', CTRL);
    near(b.translation[0], x, 1e-9, 'and the move before it is undone');
    press('z', CTRL);
    eq(rows(), 1);
});

test('duplicate stands beside the first', () => {
    reg.setActive(BOX);
    press('d', CTRL);
    eq(rows(), 2);
    const [lo] = ed.viewport.boundsOf(reg.active), [, hi] = ed.viewport.boundsOf(reg.getById(BOX));
    check(lo[0] >= hi[0], 'clear of it');
    press('z', CTRL);
    eq(rows(), 1);
});

test('shift chooses several, and one group holds them', () => {
    ed.cmd.addPrimitive('box');
    const other = reg.active;
    E.history.clear();
    clickOn(`#outliner-list .ol-row[data-id="${BOX}"] .ol-name`);
    q(`#outliner-list .ol-row[data-id="${other.id}"] .ol-name`)
        .dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    flush();
    eq(reg.chosen().length, 2);
    check(/2 shapes/.test(text('#inspector .insp-title')), 'the panel is about both');
    press('g', CTRL);
    eq(reg.active.kind, 'group');
    eq(reg.active.children.length, 2);
    press('z', CTRL);
    eq(reg.root.children.map(c => c.id).join(), [BOX, other.id].join(), 'undo puts both back in order');
    reg.setActive(BOX);
    reg.chooseAlso(other.id);
    press('Delete');
    eq(rows(), 0, 'delete takes everything chosen');
    press('z', CTRL);
    eq(reg.root.children.map(c => c.id).join(), [BOX, other.id].join(), 'as one step');
    ed.cmd.deleteObject(other);
    E.history.clear();
});

test('rectangle with typed dimensions through the VCB', () => {
    clickOn('[data-tool=rectangle]');
    const before = reg.primitives.length;
    E.beginRectangle([3, 0, 3]);
    check(!q('#measure-box').hidden, 'VCB shown');
    for (const k of ['2', ',', '3']) press(k);
    check(/2,3/.test(text('#measure-box')), 'VCB echoes the buffer');
    press('Enter');
    eq(reg.primitives.length, before + 1, 'rectangle created');
    check(q('#measure-box').hidden, 'VCB hidden after commit');
    press('z', CTRL);
    eq(reg.primitives.length, before, 'undo removes it');
});

test('push/pull by mouse on the canvas', () => {
    clickOn('[data-tool=pushpull]');
    const box = reg.primitives[0];
    reg.setActive(box.id);
    const trisBefore = box.indices.length / 3;
    const top = screenOf([0.3, 1, 0.3]);
    mouseDown(top.x, top.y, 0);
    flush();
    check(E.pushpull.active, 'drag started');
    near(E.pushpull.axis[1], 1, 1e-6, 'on the top face');
    check(!q('#measure-box').hidden, 'VCB shown during the drag');
    for (let i = 1; i <= 6; i++) { mouseMove(top.x, top.y - 15 * i); flush(); }
    check(E.pushpull.distance > 0.1, `pulled up (distance ${E.pushpull.distance})`);
    near(parseFloat(text('.vcb-value')), E.pushpull.distance, 0.01, 'the panel shows how far');
    mouseUp(top.x, top.y - 90, 0);
    flush();
    check(!E.pushpull.active, 'committed on release');
    eq(box.indices.length / 3, trisBefore, 'closed solid keeps its topology');
    check(box.worldCentroid()[1] > 0.05, 'box grew upward');
    check(/Push\/pull/.test(lastStep()), 'one step');
    check(!q('#measure-box').hidden, 'a number can still be typed for it');
    shot('ui-pushpull');
    press('Escape');
    check(q('#measure-box').hidden, 'Esc dismisses the offer');
    press('z', CTRL);
    near(box.worldCentroid()[1], 0, 1e-5, 'undo restores the box');
});

test('hovering a corner shows the snap marker', () => {
    clickOn('[data-tool=select]');
    const c = screenOf([1, 1, 1]);
    mouseMove(c.x + 2, c.y + 2);
    flush();
    eq(q('#snap-marker').style.display, 'block', 'marker shown');
    eq(text('#snap-info'), 'corner');
    mouseMove(canvasRect().left + 30, canvasRect().top + 30);
    flush();
    eq(q('#snap-marker').style.display, 'none', 'marker hidden off the model');
});

test('line by mouse; right-click keeps the open chain as edges', () => {
    clickOn('[data-tool=line]');
    const a = screenOf([2.2, 0, -1]), b = screenOf([2.2, 0, 0.5]);
    click(a.x, a.y); flush();
    check(E.lineToolState.active, 'first click starts the chain');
    click(b.x, b.y); flush();
    eq(E.lineToolState.points.length, 2, 'second click adds a point');
    mouseDown(b.x, b.y, 2); mouseUp(b.x, b.y, 2); flush();
    check(!E.lineToolState.active, 'right-click ended the chain');
    check(!ed.viewport.controls.dragging, 'and did not start an orbit');
    eq(lines().length, 1, 'one edge primitive');
    check(/^Line/.test(lines()[0].name), 'named Line');
});

test('a drawn line is chosen by a click on it, and swept along by two', () => {
    clickOn('[data-tool=select]');
    const line = lines()[0];
    clickAt([-4, 0, -4]);
    eq(reg.active, null, 'a click on nothing chooses nothing');
    clickAt([2.2, 0, -0.3]);
    check(reg.active === line, 'the line');
    reg.chooseNone();
    clickOn('[data-tool=followme]');
    clickAt([2.2, 0, -0.3]);
    check(reg.active === line, 'the first click is the line');
    const before = reg.primitives.length;
    clickAt([0.3, 0.2, 1]);
    eq(reg.primitives.length, before + 1, 'the second is the face');
    press('z', CTRL);
    press('z', CTRL);
    eq(lines().length, 0, 'undo removes the line');
});

test('a rectangle starts on the corner it is near', () => {
    ed.cmd.resetScene();
    clickOn('[data-tool=rectangle]');
    const c = screenOf([1, 0, 1]);
    click(c.x + 3, c.y + 2); flush();
    const at = E.rectangleToolState.corner0;
    near(Math.hypot(at[0] - 1, at[1], at[2] - 1), 0, 1e-6, 'exactly');
    press('Escape');
    E.setupDefaultScene();
    E.history.clear();
});

test('Esc cancels a drawing gesture, then leaves a group', () => {
    clickOn('[data-tool=line]');
    E.beginLine([0, 0, 3]);
    check(E.lineToolState.active, 'line started');
    press('Escape');
    check(!E.lineToolState.active, 'Esc cancelled the line');
    clickOn('[data-tool=select]');
    reg.setActive(reg.primitives[0].id);
    press('g', CTRL);
    const g = reg.active;
    eq(g.kind, 'group', 'grouped');
    clickOn('[data-action=inside]');
    check(reg.editContext === g, 'inside');
    check(!q('#context-breadcrumb').hidden, 'breadcrumb shown inside the group');
    press('Escape');
    check(reg.editContext === reg.root, 'Esc left the group');
    check(q('#context-breadcrumb').hidden, 'breadcrumb hidden');
    press('Escape');
    eq(reg.active, null, 'and then chooses nothing');
});

test('everything can be brought back into view', () => {
    ed.viewport.cam.pivot[0] = 50;
    ed.viewport.cam.pos[0] += 50;
    ed.viewport.apply();
    clickOn('#fit');
    const s = screenOf([0, 0, 0]), r = canvasRect();
    check(s.x > r.left && s.x < r.right && s.y > r.top && s.y < r.bottom, 'the box is on the page');
});

shot('ui-final');
done('scene-editor ui');
