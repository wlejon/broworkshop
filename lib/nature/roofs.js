// roofs.js — what keeps the rain off: oblongs on the level, each at its
// height, told to what falls (roofs.bk) and to the hooks of what stands under
// them, which is dry.

/** `all` are the roofs: { box: [x0, z0, x1, z1], y }, which may move; update() keeps `store` telling where they are. */
export function createRoofs(all) {
    const now = new Float32Array(8 * all.length), store = bro.kernel.createBuffer(Math.max(32, now.byteLength));
    let was = '';
    const roofs = {
        store, all,
        /** Have a node whose hook has `roofs` read them. */
        tell(node) { node.setShaderBuffer('roofs', store); return node; },
        /** Whether there is one over (x, y, z). */
        over(x, y, z) { return all.some(({ box: [x0, z0, x1, z1], y: high }) => y < high && x > x0 && x < x1 && z > z0 && z < z1); },
        update() {
            for (const [i, { box: [x0, z0, x1, z1], y }] of all.entries()) now.set([x0, z0, x1, z1, y, 1, 0, 0], 8 * i);
            const key = now.join();
            if (key !== was) { was = key; store.write(now); }
        },
    };
    roofs.update();
    return roofs;
}
