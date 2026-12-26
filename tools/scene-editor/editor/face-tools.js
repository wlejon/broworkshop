// Tools that act on a picked face or point: Offset, Follow Me, Erase, Tape.
//
// Offset   pick a face, drag (or type) a distance, click: a new face,
//          coplanar with the source, inset (negative) or grown (positive).
//          The source face is left intact.
// Follow Me  click a drawn line (the path), then a face (the profile): sweeps
//          the profile along the path into a new primitive. Profile and path
//          are left intact.
// Erase    click a face to delete that face group, or a drawn line; the last
//          face of a primitive deletes the primitive.
// Tape     click two points (inference snaps) to read their distance.
//
// Offset, Follow Me and Erase highlight the face under the cursor on hover.

import { Sketch } from "../model/sketch.js";
import { OffsetTool } from "../tools/offset-tool.js";
import { FollowMeTool } from "../tools/followme-tool.js";
import { TapeTool } from "../tools/tape-tool.js";
import {
    pickedGroup, faceGroupBoundaryWorld, planeForFaceGroup, edgePrimitiveToPath, polygonMesh,
} from "../model/mesh-ops.js";
import { hoverFace, Preview } from "./overlays.js";
import { num } from "./words.js";

export function offsetTool(ed) {
    const st = OffsetTool.createState();
    const preview = new Preview(ed.viewport.scene, 'offset-preview');
    const redraw = () => {
        const loop = OffsetTool.buildOffsetLoop(st);
        if (loop && loop.length >= 3) preview.polyline(loop, true);
        else preview.clear();
    };
    const end = () => { preview.clear(); ed.vcb.close(); };

    const tool = {
        state: st,
        busy: () => OffsetTool.active(st),

        /** Start on face group gIdx; false for faces with holes. */
        begin(prim, gIdx, clickPos) {
            const loop = faceGroupBoundaryWorld(prim, gIdx);
            if (!loop) { ed.status('That face has a hole in it, so it cannot be inset', 'warn'); return false; }
            OffsetTool.begin(st, prim, gIdx, loop, planeForFaceGroup(prim, gIdx, loop), clickPos);
            redraw();
            ed.vcb.open(false);
            return true;
        },

        update(cursorWorld) {
            if (!OffsetTool.active(st)) return;
            OffsetTool.updateFromCursor(st, cursorWorld);
            redraw();
            ed.vcb.measure(num(st.distance));
        },

        setDistance(d) {
            if (!OffsetTool.active(st)) return false;
            OffsetTool.setDistance(st, d);
            redraw();
            return true;
        },

        commit() {
            if (!OffsetTool.active(st)) return;
            const normal = st.plane.normal.slice();
            const loop = OffsetTool.commit(st);
            end();
            const data = loop && loop.length >= 3 && polygonMesh(loop, normal, false);
            if (data) ed.cmd.addMesh('Inset', data);
            else ed.status('Nothing is left that far in', 'warn');
        },

        cancel() {
            if (!OffsetTool.active(st)) return;
            OffsetTool.cancel(st);
            end();
        },

        down(p) {
            if (!OffsetTool.active(st)) {
                if (p.pick) tool.begin(p.pick.primitive, pickedGroup(p.pick), p.pick.hit.position);
                return;
            }
            const hit = Sketch.rayToPlane(p.ray, st.plane.origin, st.plane.normal);
            if (hit) tool.update(hit);
            tool.commit();
        },

        move(p) {
            if (!OffsetTool.active(st)) return hoverFace(ed, p);
            const hit = Sketch.rayToPlane(p.ray, st.plane.origin, st.plane.normal);
            if (hit) tool.update(hit);
            return true;
        },

        vcb: {
            live: (d) => tool.setDistance(d),
            commit: (d) => { if (d !== null) { tool.setDistance(d); tool.commit(); } },
        },
    };
    return tool;
}

export function followMeTool(ed) {
    const st = FollowMeTool.createState();

    const tool = {
        state: st,
        busy: () => FollowMeTool.active(st),
        cancel() {
            if (!FollowMeTool.active(st)) return;
            FollowMeTool.cancel(st);
        },

        /** Sweep face group `profileGroup` of profilePrim along an edge primitive. Returns the new id. */
        run(profilePrim, profileGroup, pathPrim) {
            const loop = faceGroupBoundaryWorld(profilePrim, profileGroup);
            if (!loop) { ed.status('That face has a hole in it, so it cannot be swept', 'warn'); return null; }
            const path = edgePrimitiveToPath(pathPrim);
            if (!path || path.length < 2) { ed.status('That line branches, so nothing can be swept along it', 'warn'); return null; }
            const normal = profilePrim.localToWorldNormal(profilePrim.faceGroups.groups[profileGroup].normal);
            FollowMeTool.beginWithProfile(st, profilePrim, profileGroup, loop, normal);
            const mesh = FollowMeTool.commitWithPath(st, path);
            if (!mesh) { ed.status('That face cannot be swept along that line', 'warn'); return null; }
            const prim = ed.cmd.addMesh('Sweep', { positions: mesh.positions, indices: mesh.indices, normals: mesh.normals });
            return prim ? prim.id : null;
        },

        down(p) {
            const path = ed.registry.active, ready = !!path && path.kind === 'edge-primitive';
            if (p.line) {
                ed.registry.setActive(p.line.object.id);
                ed.status('Now click the face');
            } else if (p.pick && ready) tool.run(p.pick.primitive, pickedGroup(p.pick), path);
            else ed.status(ready ? 'Now click the face' : 'First click a line or an arc to sweep along');
        },

        move: (p) => hoverFace(ed, p),
    };
    return tool;
}

export function eraseTool(ed) {
    return {
        down(p) {
            if (p.line) ed.cmd.deleteObject(p.line.object);
            else if (p.pick) ed.cmd.eraseFace(p.pick.primitive, pickedGroup(p.pick));
        },
        move: (p) => hoverFace(ed, p),
    };
}

export function tapeTool(ed) {
    const st = TapeTool.createState();
    const preview = new Preview(ed.viewport.scene, 'tape-preview');
    const redraw = () => preview.polyline([st.from, st.to], false);

    const tool = {
        state: st,
        busy: () => st.active,

        begin(pos) {
            TapeTool.begin(st, pos);
            redraw();
        },

        update(pos) {
            if (!st.active) return;
            TapeTool.update(st, pos);
            redraw();
            ed.vcb.measure(num(TapeTool.distance(st)));
        },

        /** Second click: the distance and its line stay until the next one. */
        commit() {
            if (!st.active) return undefined;
            return TapeTool.commit(st);
        },

        cancel() {
            if (!st.active) return;
            TapeTool.cancel(st);
            tool.deactivate();
        },

        deactivate() { preview.clear(); ed.vcb.measure(''); },

        down(p) {
            const snap = ed.snap.resolve(p.cx, p.cy, p.ray, true);
            if (!snap) return;
            if (!st.active) tool.begin(snap.position);
            else { tool.update(snap.position); tool.commit(); }
        },

        move(p) {
            if (!st.active) return false;
            const snap = ed.snap.resolve(p.cx, p.cy, p.ray, true);
            if (snap) tool.update(snap.position);
            ed.snap.show(snap);
            return true;
        },
    };
    return tool;
}
