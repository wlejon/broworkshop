// Scene Editor: a SketchUp-style modeller on bro.scene.
//
// Layout of the code:
//   model/    the document: SceneObject tree (groups, primitives, edge
//             primitives), SceneRegistry, mesh surgery, snapping geometry,
//             project file format, undo snapshots. No DOM.
//   tools/    pure tool state machines (MoveTool, LineTool, MeasureBox, ...).
//   editor/   the interactive layer: viewport, overlays, gizmo, VCB, the tool
//             controllers that drive tools/ from input, document commands,
//             outliner and inspector panels, and the words of the page.
//   main.js   builds the shared editor context `ed`, routes input to the
//             current tool, and wires history / project / page.
//
// Every tool controller is a toolbox tool (lib/kit/editor.js) with input
// hooks: down(p), move(p) -> handled?, up(p), dblclick(), claimsRightClick()
// + rightClick(), and an optional `vcb` block (editor/vcb.js). p is
// { cx, cy, ray } in canvas pixels / world space, and for down() also what is
// there: pick (a face), line (a drawn line) and whether shift is held.

import { History } from "/lib/kit/history.js";
import { Project } from "/lib/kit/project.js";
import { boot } from "/lib/kit/app.js";
import { menu } from "/lib/kit/float.js";
import { toolbox, documentCommands } from "/lib/kit/editor.js";
import { SceneRegistry } from "./model/scene-registry.js";
import { PROJECT_SCHEMA, serializeScene, deserializeScene } from "./model/project-io.js";
import { createViewport } from "./editor/viewport.js";
import { Chosen, Highlight } from "./editor/overlays.js";
import { createSnap } from "./editor/snap.js";
import { createVcb } from "./editor/vcb.js";
import { createGizmo } from "./editor/gizmo.js";
import { createCommands } from "./editor/commands.js";
import { createOutliner } from "./editor/outliner.js";
import { createInspector } from "./editor/inspector.js";
import { selectTool, moveTool, gizmoTool, pickLine } from "./editor/transform-tools.js";
import { pushPullTool } from "./editor/pushpull.js";
import { rectangleTool, circleTool } from "./editor/shape-tools.js";
import { lineTool, arcTool } from "./editor/line-tools.js";
import { offsetTool, followMeTool, eraseTool, tapeTool } from "./editor/face-tools.js";
import { HELP, KEYS } from "./editor/words.js";
import { installTestHook } from "./editor/test-hook.js";

const byId = (id) => document.getElementById(id);
const canvas = byId('canvas');

// --- the editor context -----------------------------------------------------

const ed = {};
ed.viewport = createViewport(canvas, {
    onCamera: () => { if (ed.gizmo) ed.gizmo.update(); },
    // Right-click finishes a line chain instead of orbiting.
    acceptOrbit: (e) => !(e.button === 2 && claimsRightClick()),
});
ed.registry = new SceneRegistry({ scene: ed.viewport.scene });
ed.history = new History({ limit: 200 });
ed.highlight = new Highlight(ed.viewport.scene);
ed.snap = createSnap(ed, byId('snap-marker'));
ed.vcb = createVcb(ed, byId('measure-box'));
ed.gizmo = createGizmo(ed);
ed.cmd = createCommands(ed);

/** Registry pick under canvas pixel (cx, cy); { primitive, object, hit } or null. */
ed.pickAt = (cx, cy, excludeId) => {
    const r = ed.viewport.ray(cx, cy);
    return ed.registry.pickAt(r.origin, r.dir, excludeId != null ? { excludeId } : null);
};
/** An object is going away: drop every gesture and overlay bound to it. */
ed.release = (obj) => {
    for (const n of ed.tools.names) {
        const t = ed.tools.get(n);
        if (t.release) t.release(obj);
    }
    ed.gizmo.release(obj);
    ed.highlight.clear();
};
ed.redoLast = (distance) => ed.tools.get('pushpull').redoLast(distance);

ed.cmd.resetScene();

ed.tools = toolbox({
    tools: {
        select:    selectTool(ed),
        move:      moveTool(ed),
        rotate:    gizmoTool(ed),
        scale:     gizmoTool(ed),
        pushpull:  pushPullTool(ed),
        line:      lineTool(ed),
        rectangle: rectangleTool(ed),
        circle:    circleTool(ed),
        arc:       arcTool(ed),
        offset:    offsetTool(ed),
        followme:  followMeTool(ed),
        erase:     eraseTool(ed),
        tape:      tapeTool(ed),
    },
    initial: 'select',
    buttons: '#toolbar',
    onChange: () => {
        ed.vcb.dismiss();
        ed.highlight.clear();
        ed.snap.clear();
        ed.status();
        ed.gizmo.update();
    },
});

function claimsRightClick() {
    const t = ed.tools && ed.tools.tool;
    return !!(t && t.claimsRightClick && t.claimsRightClick());
}

// --- project + commands ------------------------------------------------------

const proj = new Project({
    app: 'scene-editor',
    schema: PROJECT_SCHEMA,
    serialize: () => serializeScene(ed.registry, { nextAddX: ed.cmd.nextAddX }),
    deserialize: (data) => {
        ed.tools.cancelAll();
        ed.highlight.clear();
        deserializeScene(ed.registry, data);
        if (typeof data.nextAddX === 'number') ed.cmd.nextAddX = data.nextAddX;
        ed.vcb.dismiss();
        ed.viewport.fit(ed.registry.root);
    },
    onNew: () => { ed.cmd.resetScene(); ed.viewport.fit(ed.registry.root); },
    promptDirty: () => confirm(`Leave “${nameOf()}” without saving it?`),
    history: ed.history,
});
ed.project = proj;
const nameOf = () => proj.name.replace(/\.bro$/, '');

const doc = documentCommands({
    history: ed.history,
    project: proj,
    canRun: () => !ed.tools.busy(),     // a half-done gesture would confuse undo / save
    after: () => ed.vcb.dismiss(),      // what it offered to do again is not there any more
    undoButton: '#undo',
    redoButton: '#redo',
});
const app = boot();
/** Say something in the status bar, or nothing: then it says what the tool does. */
ed.status = (text, kind) => app.status.set(text || HELP[ed.tools.name], kind);
const saying = (what, run) => () => { try { run(); } catch (e) { ed.status(`${what}: ${e.message.replace(/^Project\.\w+: /, '')}`, 'err'); } };

byId('save').addEventListener('click', saying('It could not be saved', doc.save));
const titleEl = byId('project-title');
titleEl.addEventListener('click', () => menu(titleEl, [
    { title: 'New', key: 'Ctrl+N', run: doc.new },
    { title: 'Open…', key: 'Ctrl+O', run: saying('It could not be opened', doc.open) },
    null,
    { title: 'Save', key: 'Ctrl+S', run: saying('It could not be saved', doc.save) },
    { title: 'Save as…', key: 'Ctrl+Shift+S', run: saying('It could not be saved', doc.saveAs) },
]));
byId('fit').addEventListener('click', () => ed.viewport.fit(ed.registry.root));

// --- panels ------------------------------------------------------------------

const outliner = createOutliner(ed, {
    list: byId('outliner-list'), breadcrumb: byId('context-breadcrumb'), add: byId('outliner-add'),
});
const inspector = createInspector(ed, byId('inspector'));
const chosen = new Chosen();

ed.registry.onChange = () => {
    outliner.render();
    inspector.refresh();
    chosen.show(ed.registry.chosen());
    ed.gizmo.update();
};

function renderHistory() {
    const h = ed.history, last = h.canUndo() ? h.entries()[h.size() - 1].label : '';
    byId('undo').title = last ? `${last} (Ctrl+Z)` : 'Ctrl+Z';
}
ed.history.on('change', () => { renderHistory(); inspector.refresh(); });

function renderTitle() {
    titleEl.textContent = nameOf() + (proj.isDirty() ? ' •' : '') + ' ▾';
    document.title = `${nameOf()} – Scene Editor`;
}
proj.on('change', renderTitle);

ed.registry.onChange();
renderHistory();
renderTitle();
ed.vcb.render();
ed.status();
ed.viewport.fit(ed.registry.root);

// --- input ---------------------------------------------------------------------

const isTyping = (t) => !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' ||
    (t.getAttribute && t.getAttribute('contenteditable') === 'true'));

canvas.addEventListener('mousedown', (e) => {
    if (e.button === 2) {
        // orbitControls skipped this press (acceptOrbit); finish the chain.
        if (claimsRightClick()) { ed.tools.tool.rightClick(); e.preventDefault(); }
        return;
    }
    if (e.button !== 0) return;
    // Any click ends the VCB's "re-apply last push/pull" offer.
    if (ed.vcb.state.lastOp && !ed.tools.busy()) ed.vcb.dismiss();
    const { cx, cy } = ed.viewport.point(e);
    // A click on a gizmo handle never gets here (the engine consumes it);
    // keep the pivot current so a drag that starts now anchors correctly.
    ed.gizmo.update();
    ed.status();
    const ray = ed.viewport.ray(cx, cy);
    const pick = ed.registry.pickAt(ray.origin, ray.dir);
    window.__lastPick = pick && pick.hit;      // test hook: the raw hit
    const tool = ed.tools.tool;
    if (tool.down) tool.down({ cx, cy, ray, pick, line: pickLine(ed, cx, cy, pick), shift: e.shiftKey });
});

document.addEventListener('mouseup', (e) => {
    const tool = ed.tools.tool;
    if (e.button === 0 && tool.up) tool.up();
});

document.addEventListener('mousemove', (e) => {
    if (ed.viewport.controls.dragging) return;
    const { cx, cy } = ed.viewport.point(e);
    const p = { cx, cy, ray: ed.viewport.ray(cx, cy) };
    const tool = ed.tools.tool;
    if (e.target !== canvas && !ed.tools.busy()) { ed.snap.clear(); ed.highlight.clear(); return; }
    if (tool.move && tool.move(p)) return;
    // Idle hover: inference snap feedback, unless the cursor is over a gizmo
    // handle (the engine highlights those itself).
    ed.gizmo.update();
    if (e.target !== canvas || bro.gizmo.hovered) { ed.snap.clear(); return; }
    ed.snap.show(ed.snap.resolve(cx, cy, p.ray, false));
});

canvas.addEventListener('dblclick', (e) => {
    const tool = ed.tools.tool;
    if (tool.dblclick && tool.dblclick()) { e.preventDefault(); return; }
    // Double-clicking a group works inside it.
    if (ed.tools.name !== 'select' && ed.tools.name !== 'move') return;
    const { cx, cy } = ed.viewport.point(e);
    const pick = ed.pickAt(cx, cy);
    if (pick && pick.object !== ed.registry.editContext && ed.registry.enterContext(pick.object)) e.preventDefault();
});

document.addEventListener('keydown', (e) => {
    if (isTyping(e.target) || e.defaultPrevented) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (!ctrl && ed.vcb.key(e.key)) { e.preventDefault(); return; }
    const k = (e.key || '').toLowerCase(), idle = !ed.tools.busy();
    const run = (fn) => { fn(); e.preventDefault(); };
    if (ctrl) {
        if (k === 'g' && idle) run(e.shiftKey ? ed.cmd.ungroup : () => ed.cmd.group());
        else if (k === 'd' && idle) run(() => ed.cmd.duplicate());
    } else if (e.key === 'Escape') {
        // Cancel a gesture first; with none running, step out of one level of
        // group editing, and then choose nothing.
        if (!ed.tools.cancelAll() && !ed.registry.exitContext()) ed.registry.chooseNone();
        ed.vcb.dismiss();
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && idle) run(ed.cmd.deleteChosen);
    else if (e.key === 'Home') run(() => ed.viewport.fit(ed.registry.root));
    else if (KEYS[k] && !e.altKey && !(k === ' ' && e.target.tagName === 'BUTTON')) run(() => ed.tools.set(KEYS[k]));
});

installTestHook(ed, { proj });
