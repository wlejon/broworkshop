// sample.js — a mesh to open when there is none: a signed-distance part
// (a rounded block with a torus blended into it, a bore and two holes)
// meshed by bromesh, saved as GLB in the app's cache dir, so it goes through
// the same loader, stats and edits as any file.

const NAME = 'sample-part.glb';

/** Path of the sample GLB, built on first use. Null where it cannot be written. */
export function samplePath() {
    const dir = (globalThis.bro && bro.app && bro.app.cacheDir) || null;
    if (!dir || !bro.mesh || !bro.mesh.Mesh) return null;
    const path = dir.replace(/\\/g, '/') + '/' + NAME;
    const g = bro.mesh.Mesh.createSDF();
    const block = g.roundedBox([0.9, 0.35, 0.55], 0.12);
    const ring = g.translate(g.torus(0.48, 0.13), [0, 0.32, 0]);
    const body = g.smoothUnion(block, ring, 0.12);
    const bore = g.cylinder(0.22, 1.2);
    const holes = g.union(g.translate(g.cylinder(0.09, 1.2), [0.66, 0, 0.3]),
                          g.translate(g.cylinder(0.09, 1.2), [-0.66, 0, -0.3]));
    g.setRoot(g.smoothSubtraction(g.smoothSubtraction(body, bore, 0.05), holes, 0.03));
    const mesh = g.surfaceNets({ dims: 112, bounds: { size: 1.3 } });
    return mesh.saveGLTF(path) ? path : null;
}
