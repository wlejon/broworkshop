// Select, Move, Rotate and Scale.
//
// Select picks the outermost object in the current edit context, or a drawn
// line the pointer is on; Shift picks one more, and a click on nothing leaves
// nothing chosen. Move drags a whole object: the drag plane faces the camera
// through the grab point, and an inference snap (never on the moving object
// itself) overrides the plane hit, so dragging from a corner to another corner
// lands exactly. Rotate and Scale work through the engine gizmo
// (editor/gizmo.js), which Move also shows.
//
// Tool objects follow lib/kit/editor.js's toolbox contract plus the editor's
// input hooks: down(p) / move(p) / up(p) with p = { cx, cy, ray, pick, line,
// shift }.

import { MoveTool } from "../tools/move-tool.js";
import { captureTransform, applyTransform, transformChanged } from "../model/snapshots.js";
import { by } from "./words.js";

const LINE_PX = 7;        // how near the pointer has to be to a drawn line

/**
 * The drawn line under canvas pixel (cx, cy): { object, hit: { position } },
 * or null when there is none, or when `pick` is in front of it.
 */
export function pickLine(ed, cx, cy, pick) {
    const { scene } = ed.viewport, reg = ed.registry;
    let best = null, near = LINE_PX;
    reg.root.traverseLeaves((leaf) => {
        if (leaf.kind !== 'edge-primitive' || !leaf.isEffectivelyVisible()) return;
        const { positions, edges } = leaf.getWorldInferenceGeo();
        const at = (i) => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
        for (const e of edges) {
            const a = at(e.a), b = at(e.b), sa = scene.projectLocal(...a), sb = scene.projectLocal(...b);
            if (!sa || !sb || sa.behind || sb.behind) continue;
            const dx = sb.x - sa.x, dy = sb.y - sa.y;
            const t = Math.max(0, Math.min(1, ((cx - sa.x) * dx + (cy - sa.y) * dy) / (dx * dx + dy * dy || 1)));
            const far = Math.hypot(sa.x + dx * t - cx, sa.y + dy * t - cy);
            if (far < near) {
                near = far;
                best = { object: leaf.ancestorInContext(reg.editContext), hit: { position: a.map((v, i) => v + (b[i] - v) * t) } };
            }
        }
    });
    if (best && pick) {
        const eye = ed.viewport.view().position;
        const away = Math.hypot(...best.hit.position.map((v, i) => v - eye[i]));
        if (away > pick.hit.distance + 0.05) return null;
    }
    return best;
}

// Choose what was clicked. Returns { object, hit }, or null for nothing.
function choose(ed, p) {
    const got = p.line || p.pick;
    if (!got) { if (!p.shift) ed.registry.chooseNone(); return null; }
    if (p.shift) ed.registry.chooseAlso(got.object.id);
    else ed.registry.setActive(got.object.id);
    return got;
}

export function selectTool(ed) {
    return { down(p) { choose(ed, p); } };
}

export function moveTool(ed) {
    const st = MoveTool.createState();
    let prev = null;          // TRS at drag start, for undo

    const finish = () => {
        prev = null;
        ed.snap.clear();
        ed.vcb.measure('');
    };

    const tool = {
        state: st,
        busy: () => st.active || ed.gizmo.busy(),
        cancel() {
            ed.gizmo.cancel();
            if (!st.active) return;
            MoveTool.cancel(st);
            finish();
        },
        release(obj) {
            if (st.active && obj && st.object.id === obj.id) tool.cancel();
        },

        /** Start dragging `object` from world point hit.position. */
        begin(object, hit) {
            if (!object || !hit) return;
            prev = captureTransform(object);
            MoveTool.begin(st, object, hit.position, ed.viewport.forward());
        },

        applyDelta(dx, dy, dz) { MoveTool.applyDelta(st, dx, dy, dz); },

        commit() {
            if (!st.active) return;
            const obj = st.object, before = prev;
            if (MoveTool.commit(st) && transformChanged(before, obj)) {
                const after = captureTransform(obj);
                ed.history.record('Move', () => applyTransform(obj, after), () => applyTransform(obj, before));
            }
            finish();
            ed.gizmo.update();
        },

        down(p) {
            const got = choose(ed, p);
            if (got && !p.shift) tool.begin(got.object, got.hit);
        },

        move(p) {
            if (!st.active) return false;
            const snap = ed.snap.resolve(p.cx, p.cy, p.ray, true, null, st.object.id);
            let target;
            if (snap) {
                target = snap.position;
                ed.snap.show(snap);
            } else {
                target = MoveTool.rayVsPlane(p.ray, st.pivot, st.planeNormal);
                ed.snap.clear();
                if (!target) return true;
            }
            const d = [target[0] - st.pivot[0], target[1] - st.pivot[1], target[2] - st.pivot[2]];
            MoveTool.applyDelta(st, d[0], d[1], d[2]);
            ed.vcb.measure(by(d));
            return true;
        },

        up() { tool.commit(); },
    };
    return tool;
}

/** Rotate / Scale: all interaction is the gizmo's. */
export function gizmoTool(ed) {
    return {
        busy: () => ed.gizmo.busy(),
        cancel: () => ed.gizmo.cancel(),
        down(p) { choose(ed, p); },
    };
}
