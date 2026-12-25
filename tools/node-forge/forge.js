// Node Forge: the page. A node-graph canvas (kit nodegraph) whose nodes are
// whole audio labs on a card (nodes/), with undoable structural edits,
// Run / Reset / Clear, and save / open through lib/project.js.
//
// mountForge() boots the kit shell and returns the handle main.js publishes
// as globalThis.nodeForge (tests drive the app through it).

import { History } from "/lib/kit/history.js";
import { Project } from "/lib/kit/project.js";
import { $, h } from "/lib/kit/dom.js";
import { boot } from "/lib/kit/app.js";
import { documentCommands } from "/lib/kit/editor.js";
import { Graph, graphEdits, Runner } from "/lib/kit/nodegraph.js";
import { graphView, nodePalette } from "/lib/kit/nodegraph-view.js";
import { types } from "./nodes/index.js";

const PALETTE_HINT = 'Drag from dot to dot to join two boxes.';

/** bro.tensor's probe doubles as "will these models run on the GPU". */
export function gpuReady() {
    return !!(typeof bro !== 'undefined' && bro.tensor && bro.tensor.available);
}

export function mountForge() {
    const graph = new Graph(types);
    const history = new History({ limit: 200 });
    const edits = graphEdits(graph, history);
    const runner = new Runner(graph, { ready: gpuReady });
    const project = new Project({
        app: 'node-forge', schema: 1, history,
        serialize: () => graph.serialize(),
        deserialize: (data) => {
            const res = graph.deserialize(data);
            if (res.skipped.length) status.warn(res.skipped.length + ' of the boxes are of a kind this app does not have, and were left out');
        },
        onNew: () => graph.clear(),
    });
    const doc = documentCommands({
        history, project,
        undoButton: '#btn-undo', redoButton: '#btn-redo',
        after: (cmd, ok) => {
            if (!ok) return;
            if (cmd === 'save' || cmd === 'saveAs') status.ok('Saved ' + project.name + '.');
            updateStats();
        },
    });
    const { status } = boot({ menu: doc.menu });

    // A card recomputed its own output (a live edit): keep that result, forget
    // everything downstream, and rerun just that part shortly after.
    let continueTimer = 0;
    function onInvalidate(node, out, ms) {
        graph.invalidateFrom(node);
        if (out !== undefined) { node._out = out; node._ran = true; node._time = ms || 0; node.error = null; }
        updateStats();
        clearTimeout(continueTimer);
        continueTimer = setTimeout(() => {
            if (!runner.ready()) return;
            try { runner.continue(); } catch (e) { /* reported on the failing node's card */ }
            updateStats();
        }, 40);
    }

    const view = graphView('#stage', graph, {
        edits,
        onChange: () => { project.markDirty(); updateStats(); },
        onInvalidate,
    });
    nodePalette('#palette', types, { title: 'Add', onAdd: (type) => view.addAtCentre(type), hint: PALETTE_HINT });

    // The empty canvas offers each card type; it goes once a card is on it.
    const emptyCard = $('#nf-empty');
    for (const cat of types.categories()) {
        for (const def of types.byCategory(cat).filter((d) => !d.hidden)) {
            $('#nf-empty-actions').appendChild(h('button', { dataset: { type: def.type }, onclick: () => view.addAtCentre(def.type) },
                h('span.dot', { style: { background: def.color } }), def.label));
        }
    }
    const syncEmpty = () => { emptyCard.hidden = graph.nodes.length > 0; };

    // --- status ------------------------------------------------------------------------
    const statNodes = $('#stat-nodes'), statTime = $('#stat-time'), fileStatus = $('#file-status');
    function updateStats() {
        syncEmpty();
        const n = graph.nodes.length;
        statNodes.textContent = !n ? '' : n === 1 ? '1 box' : n + ' boxes';
        const t = graph.nodes.reduce((s, x) => s + (x._time || 0), 0);
        statTime.textContent = graph.nodes.some((x) => x._ran) ? 'made in ' + (t / 1000).toFixed(1) + ' s' : '';
    }
    const updateFile = () => { fileStatus.textContent = project.name + (project.isDirty() ? ' *' : ''); };
    project.on('change', updateFile);
    graph.on('change', updateStats);
    for (const ev of ['new', 'loaded']) {
        project.on(ev, () => { runner.reset(); view.frameAll(); updateStats(); });
    }

    // --- run controls ------------------------------------------------------------------
    const forge = {
        graph, types, history, edits, runner, project, view, status, commands: doc,
        run() {
            if (!runner.ready()) { status.warn('This needs a graphics card'); return 0; }
            if (!graph.nodes.length) { status.warn('Add a box first'); return 0; }
            let n = 0;
            try { n = runner.run(); status.set(''); }
            catch (e) { status.error(e); }
            updateStats();
            return n;
        },
        reset() { runner.reset(); updateStats(); },
        clear() {
            if (!graph.nodes.length) return;
            edits.clear();
            project.markDirty();
            updateStats();
            status.set('Cleared. Undo brings it back.');
        },
    };
    $('#btn-run').addEventListener('click', forge.run);
    $('#btn-clear').addEventListener('click', forge.clear);
    $('#btn-fit').addEventListener('click', () => view.frameAll());
    if (gpuReady()) {
        try { bro.tensor.init(); } catch (e) { /* reported when a model loads */ }
    } else {
        const badge = $('#backend');
        badge.textContent = 'Needs a graphics card';
        badge.classList.add('warn');
        badge.hidden = false;
        $('#btn-run').disabled = true;
    }

    updateFile();
    updateStats();
    return forge;
}
