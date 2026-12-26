// The 3D viewport: scene canvas, orbit camera with the kit's standard mouse
// controls, editor lighting, the ground grid + axes, and screen -> world
// rays for picking.

import { orbitControls, orbitRotation, Camera } from "/lib/kit/viewport3d.js";
import { SceneAxes } from "../model/scene-axes.js";

/**
 * opts: { onCamera() after every camera change, acceptOrbit(e) (see
 * orbitControls' accept) }.
 */
export function createViewport(canvas, opts) {
    const o = opts || {};
    const scene = canvas.getContext('scene');
    // Three-quarter view from above, so the default box shows three faces.
    const cam = Camera.createOrbit({ target: [0, 0, 0], dist: 7, fov: 45, rot: orbitRotation(0.6, -0.45) });

    const view = () => Camera.orbitViewOpts(cam, canvas);
    const size = () => [canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height];
    const apply = () => {
        scene.setCamera(view());
        if (o.onCamera) o.onCamera();
    };

    // Editor look: evenly lit from every side, no shadows. High ambient gives
    // each face a readable base colour; a soft key + fill add just enough
    // shading to read shape. Linear tonemap keeps authored colours faithful.
    scene.setToneMap({ mode: 'linear', gamma: 2.2 });
    scene.setAmbient([0.55, 0.56, 0.58]);
    scene.createLight({ type: 'directional', direction: [-0.4, -1.0, -0.3],
        color: [1.0, 0.98, 0.94], intensity: 0.7, name: 'editor-key' });
    scene.createLight({ type: 'directional', direction: [0.5, -0.3, 0.6],
        color: [0.88, 0.92, 1.0], intensity: 0.4, name: 'editor-fill' });

    // Ground grid + XYZ axes: a static mesh outside the registry, so it never
    // takes part in picking or snapping.
    const axes = SceneAxes.buildSceneAxes();
    const axesNode = scene.createMesh({
        positions: axes.positions, normals: axes.normals, colors: axes.colors,
        indices: axes.indices, name: 'scene-axes',
    });

    const controls = orbitControls(canvas, cam, { minDist: 0.1, onChange: apply, accept: o.acceptOrbit });

    /** World box around everything seen in `obj`: [min, max], or null for nothing. */
    const boundsOf = (obj) => {
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        obj.traverseLeaves((leaf) => {
            if (!leaf.isEffectivelyVisible()) return;
            const at = leaf.getWorldInferenceGeo().positions;
            for (let i = 0; i < at.length; i++) {
                lo[i % 3] = Math.min(lo[i % 3], at[i]);
                hi[i % 3] = Math.max(hi[i % 3], at[i]);
            }
        });
        return lo[0] <= hi[0] ? [lo, hi] : null;
    };

    /** Stand back, looking the same way, until all of `obj` is in view. */
    const fit = (obj) => {
        const [lo, hi] = boundsOf(obj) || [[-1, 0, -1], [1, 2, 1]];
        const radius = Math.max(0.5, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2);
        const [w, h] = size(), half = Math.atan(Math.tan(cam.fov * Math.PI / 360) * Math.min(1, w / h));
        Camera.orbitReframe(cam, lo.map((v, i) => (v + hi[i]) / 2), radius / Math.sin(half) * 1.1);
        apply();
    };

    return {
        canvas, scene, cam, controls, axesNode,
        apply, boundsOf, fit,
        /** Step back to all of `root` if any of `obj` is out of view. */
        keepInSight(obj, root) {
            const box = boundsOf(obj), [w, h] = size();
            if (!box) return;
            for (let i = 0; i < 8; i++) {
                const s = scene.projectLocal(box[i & 1][0], box[(i >> 1) & 1][1], box[i >> 2][2]);
                if (s && (s.behind || s.x < 0 || s.y < 0 || s.x > w || s.y > h)) { fit(root); return; }
            }
        },
        /** scene.setCamera options for the current orbit. */
        view,
        /** Canvas size in CSS pixels, [w, h]. */
        size,
        /** Canvas-relative position of a mouse event. */
        point(e) {
            const r = canvas.getBoundingClientRect();
            return { cx: e.clientX - r.left, cy: e.clientY - r.top };
        },
        /** World ray through canvas pixel (cx, cy): scene.unprojectLocal (the camera is applied on every change). */
        ray(cx, cy) {
            return scene.unprojectLocal(cx, cy);
        },
        /** Unit camera forward. */
        forward() {
            const v = view();
            const f = [v.target[0] - v.position[0], v.target[1] - v.position[1], v.target[2] - v.position[2]];
            const L = Math.hypot(f[0], f[1], f[2]) || 1;
            return [f[0] / L, f[1] / L, f[2] / L];
        },
    };
}
