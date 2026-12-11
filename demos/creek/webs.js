// webs.js — spiders' webs slung between the log's dead boughs and its trunk:
// next to nothing to be seen until the sun finds a thread, or dew or rain
// hangs on them.
import { hook, unit, cross } from "/lib/nature/build.js";

/** `boughs` (log.js): each one's `line`, and the places `along` the trunk before it. Each web is strung in the corner between. */
export async function createWebs(scene, boughs) {
    const p = [], n = [], uv = [], c = [], index = [];
    // (None so low that the stream in spate would have it.)
    for (const [own, { line, along }] of boughs.filter((b) => b.along[0][1] > 0.28).entries()) {
        const on = (t) => line[Math.round(t * (line.length - 1))];
        const rim = [on(0.82), on(0.66), on(0.5), ...along], hub = [0, 1, 2].map((j) => rim.reduce((a, q) => a + q[j], 0) / rim.length);
        const face = [0, 0, 0];
        for (let i = 0; i < rim.length; i++) cross(rim[i].map((x, j) => x - hub[j]), rim[(i + 1) % rim.length].map((x, j) => x - hub[j])).forEach((x, j) => { face[j] += x; });
        // Its plane, and the two ways across it (as web.bk has them).
        const up = unit(face), e1 = unit(cross(up, [0, 1, 0])), e2 = cross(up, e1);
        const vertex = (q, from, high) => {
            const d = q.map((x, j) => x - hub[j]), dot = (e) => d[0] * e[0] + d[1] * e[1] + d[2] * e[2];
            p.push(...q); n.push(...up); uv.push(dot(e1), dot(e2)); c.push(from, high, own, 1);
            return p.length / 3 - 1;
        };
        for (let i = 0; i < rim.length; i++) {
            const a = rim[i], b = rim[(i + 1) % rim.length], side = unit(b.map((x, j) => x - a[j]));
            const high = Math.hypot(...cross(hub.map((x, j) => x - a[j]), side));
            index.push(vertex(hub, 1, high), vertex(a, 0, high), vertex(b, 0, high));
        }
    }
    const node = scene.createInstancedMesh({
        name: 'webs', capacity: 1, instances: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 1, 1, 1]), color: [0.5, 0.5, 0.5, 0.5], doubleSided: true, castsShadow: false,
        mesh: new Mesh({ positions: new Float32Array(p), normals: new Float32Array(n), uvs: new Float32Array(uv), colors: new Float32Array(c), indices: new Uint32Array(index) }),
    });
    node.cullMargin = 0.05;
    await hook(node, 'web', { dew: 0 });
    return node;
}
