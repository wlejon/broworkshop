// Inference snapping UI: resolve the best snap under the cursor across every
// visible primitive, and show it as a 2D marker over the canvas plus a small
// 3D sphere at the snapped point.

import { Inference } from "../model/inference.js";
import { groundPlane, sketchPlaneFromRay } from "../model/mesh-ops.js";
import { Sketch } from "../model/sketch.js";

// Marker glyphs per snap type (18x18 SVG).
const SHAPES = {
    'endpoint': '<circle cx="9" cy="9" r="5" fill="#2ecc71" stroke="#fff" stroke-width="1.5"/>',
    'midpoint': '<polygon points="9,2 16,9 9,16 2,9" fill="none" stroke="#1abc9c" stroke-width="2"/>',
    'on-edge':  '<rect x="3" y="3" width="12" height="12" fill="none" stroke="#e74c3c" stroke-width="2"/>',
    'on-face':  '<polygon points="9,3 15,9 9,15 3,9" fill="#3498db" fill-opacity="0.4" stroke="#3498db" stroke-width="1.5"/>',
};
const NAMES = { 'endpoint': 'corner', 'midpoint': 'middle', 'on-edge': 'edge', 'on-face': 'face' };
const SPHERE_RADIUS = 0.04;

/**
 * ed: { registry, viewport }. markerEl sits over the canvas (same origin) and
 * holds the shape and the name of the snap.
 */
export function createSnap(ed, markerEl) {
    const [shapeEl, infoEl] = markerEl.children;
    const sphereMesh = Mesh.sphere(SPHERE_RADIUS, 12, 8);
    const spheres = {};
    for (const [type, color] of Object.entries(Inference._COLOR)) {
        const node = ed.viewport.scene.createMesh({ data: sphereMesh, color, unlit: true, name: 'snap-sphere-' + type });
        node.visible = false;
        spheres[type] = node;
    }
    let active = null;

    const hideSpheres = () => { for (const t in spheres) spheres[t].visible = false; };

    return {
        get active() { return active; },

        /** Show `snap` (from resolve), or hide everything for null. */
        show(snap) {
            active = snap || null;
            hideSpheres();
            if (!snap) {
                markerEl.style.display = 'none';
                infoEl.textContent = '';
                return;
            }
            markerEl.style.display = 'block';
            markerEl.style.left = snap.screen.x + 'px';
            markerEl.style.top = snap.screen.y + 'px';
            shapeEl.innerHTML = '<svg width="18" height="18">' + (SHAPES[snap.type] || '') + '</svg>';
            infoEl.textContent = NAMES[snap.type] || '';
            infoEl.style.color = snap.color;
            const s = spheres[snap.type];
            if (s) { s.x = snap.position[0]; s.y = snap.position[1]; s.z = snap.position[2]; s.visible = true; }
        },

        clear() { this.show(null); },

        /**
         * The plane a drawing tool starts on at pointer `p`: the face under it,
         * else the ground. Near a corner or an edge the pointer may be just off
         * the face it belongs to, so the pixels around it are asked as well.
         */
        planeAt(p) {
            const here = sketchPlaneFromRay(ed.registry, p.ray);
            const snap = this.resolve(p.cx, p.cy, p.ray, false);
            if (!snap) return here;
            const holds = (plane) => Math.abs(snapAxisDistance(snap, plane.origin, plane.normal)) < 1e-3;
            if (holds(here)) return here;
            for (let i = 0; i < 8; i++) {
                const a = i * Math.PI / 4;
                const near = sketchPlaneFromRay(ed.registry, ed.viewport.ray(p.cx + 12 * Math.cos(a), p.cy + 12 * Math.sin(a)));
                if (holds(near)) return near;
            }
            return { ...groundPlane(), origin: snap.position.slice() };
        },

        /**
         * Where a drawing tool's pointer `p` is on `plane`: the corner, middle
         * or edge it is near that lies on the plane, else straight under it.
         * Shows the snap. Null when the plane is not under the pointer.
         */
        onPlane(p, plane) {
            const snap = this.resolve(p.cx, p.cy, p.ray, false);
            if (snap) {
                const off = snapAxisDistance(snap, plane.origin, plane.normal);
                if (Math.abs(off) < 1e-3) { this.show(snap); return snap.position.slice(); }
            }
            this.show(null);
            return Sketch.rayToPlane(p.ray, plane.origin, plane.normal);
        },

        /**
         * Best snap at canvas (cx, cy) for world `ray`. `face` adds the
         * on-face fallback (nearest primitive under the ray); `excludeTypes`
         * drops snap kinds; `excludeId` ignores one object (the one being
         * dragged, so it cannot snap to itself).
         */
        resolve(cx, cy, ray, face, excludeTypes, excludeId) {
            const filter = excludeId != null ? { excludeId } : null;
            let onFaceHit = null;
            if (face) {
                const pick = ed.registry.pickAt(ray.origin, ray.dir, filter);
                if (pick) onFaceHit = pick.hit;
            }
            const [width, height] = ed.viewport.size();
            return Inference.findSnap({
                cursorX: cx, cursorY: cy, ray,
                camOpts: ed.viewport.view(), width, height,
                geos: ed.registry.collectInferenceGeos(filter),
                onFaceHit, excludeTypes,
            });
        },
    };
}

/** Signed distance of a snap point from `pivot` along `axis`. */
export function snapAxisDistance(snap, pivot, axis) {
    return (snap.position[0] - pivot[0]) * axis[0] +
           (snap.position[1] - pivot[1]) * axis[1] +
           (snap.position[2] - pivot[2]) * axis[2];
}
