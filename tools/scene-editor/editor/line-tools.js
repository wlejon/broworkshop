// Line and Arc: polylines drawn on a locked sketch plane.
//
// Line is a click chain. Clicking back onto an earlier vertex closes the loop
// into a filled face (self-crossing loops split into one face per simple
// sub-loop); the dangling prefix before the closing vertex, or the whole
// chain when it is ended open (right-click, double-click, tool switch), is
// kept as a free-standing edge primitive.
//
// Arc is SketchUp's two-point + bulge arc: click start, click end, click the
// bulge. It is kept as an edge primitive (usable as a Follow Me path).
//
// Clicks land on corners, middles and edges that are on the plane, so lines and
// arcs go on from what is there.

import { Sketch } from "../model/sketch.js";
import { LineTool } from "../tools/line-tool.js";
import { ArcTool } from "../tools/arc-tool.js";
import { groundPlane, polygonMesh } from "../model/mesh-ops.js";
import { Preview } from "./overlays.js";
import { num } from "./words.js";

// World distance within which a click lands on an earlier vertex and closes
// the loop.
const CLOSE_EPS = 0.05;
const CLOSE_PX = 9;           // the same, on screen, however far away it is
const LINE_THICKNESS = 0.015;

export function lineTool(ed) {
    const st = LineTool.createState();
    const preview = new Preview(ed.viewport.scene, 'line-preview');

    // Committed points plus the rubber band to the cursor.
    const redraw = () => {
        if (!st.active || st.points.length === 0) { preview.clear(); return; }
        preview.polyline(st.preview ? st.points.concat([st.preview]) : st.points, false, LINE_THICKNESS);
    };
    const reset = () => { LineTool.cancel(st); preview.clear(); };

    // Fill a closed loop. The 2D projection is split at self-crossings into
    // simple CCW sub-loops, each lifted back to 3D and triangulated.
    const fillLoop = (polygon, plane) => {
        if (!polygon || polygon.length < 3) {
            reset();
            return;
        }
        const uv = polygon.map(p => Sketch.project3Dto2D(p, plane.origin, plane.u, plane.v));
        for (const loop2D of Sketch.splitSelfIntersectingPolygon(uv)) {
            const loop3D = loop2D.map(q => [
                plane.origin[0] + q[0] * plane.u[0] + q[1] * plane.v[0],
                plane.origin[1] + q[0] * plane.u[1] + q[1] * plane.v[1],
                plane.origin[2] + q[0] * plane.u[2] + q[1] * plane.v[2],
            ]);
            const data = polygonMesh(loop3D, plane.normal, true);
            if (data) ed.cmd.addMesh('Shape', data);
        }
        reset();
    };

    const tool = {
        state: st,
        busy: () => st.active,

        begin(pos, plane) {
            LineTool.begin(st, plane || groundPlane(), pos);
            redraw();
        },

        /**
         * Canvas point -> position on the locked plane, snapped to an earlier
         * vertex when within CLOSE_PX of it on screen, else to what is already
         * drawn: { position, closureIndex } or null.
         */
        resolvePoint(cx, cy) {
            if (!st.active || !st.plane) return null;
            const hit = ed.snap.onPlane({ cx, cy, ray: ed.viewport.ray(cx, cy) }, st.plane);
            if (!hit) return null;
            const near = (p) => {
                const s = ed.viewport.scene.projectLocal(...p);
                return !!s && !s.behind && Math.hypot(s.x - cx, s.y - cy) < CLOSE_PX;
            };
            // Not the point it is going on from: that would end nothing.
            const seen = st.points.findIndex((p, k) => k < st.points.length - 1 && near(p));
            const i = seen >= 0 ? seen : LineTool.findClosureIndex(st, hit, CLOSE_EPS);
            return i >= 0 ? { position: st.points[i].slice(), closureIndex: i } : { position: hit, closureIndex: -1 };
        },

        update(pos) {
            if (!st.active) return;
            LineTool.update(st, pos);
            redraw();
            const last = st.points[st.points.length - 1];
            ed.vcb.measure(num(Math.hypot(...pos.map((v, i) => v - last[i]))));
        },

        addPoint(pos) {
            if (!st.active) return null;
            const plane = st.plane;     // addPoint clears the state when the loop closes
            const result = LineTool.addPoint(st, pos, CLOSE_EPS);
            if (result.kind !== 'closed') { redraw(); return result; }
            preview.clear();
            fillLoop(result.polygon, plane);
            if (result.orphan && result.orphan.length >= 2) ed.cmd.addEdges(result.orphan, 'Line');
            ed.vcb.measure('');
            return result;
        },

        /** End the chain open; its points become an edge primitive. */
        commit() {
            if (!st.active) return;
            const points = st.points.slice();
            LineTool.commit(st);
            preview.clear();
            ed.vcb.measure('');
            ed.cmd.addEdges(points, 'Line');
        },

        cancel() {
            if (!st.active) return;
            reset();
            ed.vcb.measure('');
        },

        down(p) {
            if (!st.active) {
                const plane = ed.snap.planeAt(p);
                const hit = ed.snap.onPlane(p, plane);
                if (hit) tool.begin(hit, plane);
                return;
            }
            const r = tool.resolvePoint(p.cx, p.cy);
            if (r) tool.addPoint(r.position);
        },

        move(p) {
            if (!st.active) return false;
            const r = tool.resolvePoint(p.cx, p.cy);
            if (r) tool.update(r.position);
            return true;
        },

        // Right-click and double-click finish the chain open (SketchUp).
        claimsRightClick: () => st.active,
        rightClick() { tool.commit(); },
        dblclick() {
            if (!st.active) return false;
            tool.commit();
            return true;
        },
    };
    return tool;
}

export function arcTool(ed) {
    const st = ArcTool.createState();
    const preview = new Preview(ed.viewport.scene, 'arc-preview');
    const redraw = () => preview.polyline(ArcTool.buildPolyline(st), false);

    const tool = {
        state: st,
        busy: () => ArcTool.active(st),

        begin(pos, plane) {
            ArcTool.begin(st, plane || groundPlane(), pos);
            redraw();
        },

        update(pos) {
            if (!ArcTool.active(st)) return;
            ArcTool.update(st, pos);
            redraw();
        },

        /** Second click: lock the chord end. False for a zero-length chord. */
        setEnd(pos) {
            const ok = ArcTool.setEnd(st, pos, 1e-4);
            if (ok) redraw();
            return ok;
        },

        commit() {
            if (!ArcTool.active(st)) return;
            const poly = ArcTool.commit(st);
            preview.clear();
            if (poly) ed.cmd.addEdges(poly, 'Arc');
        },

        cancel() {
            if (!ArcTool.active(st)) return;
            ArcTool.cancel(st);
            preview.clear();
        },

        down(p) {
            const active = ArcTool.active(st);
            const plane = active ? st.plane : ed.snap.planeAt(p);
            const hit = ed.snap.onPlane(p, plane);
            if (!hit) return;
            if (!active) tool.begin(hit, plane);
            else if (st.stage === 'await-end') tool.setEnd(hit);
            else if (st.stage === 'await-bulge') { ArcTool.update(st, hit); tool.commit(); }
        },

        move(p) {
            if (!ArcTool.active(st)) return false;
            const hit = ed.snap.onPlane(p, st.plane);
            if (hit) tool.update(hit);
            return true;
        },
    };
    return tool;
}
