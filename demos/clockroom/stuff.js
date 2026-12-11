// stuff.js — what things in the room are made of, by stuff.bk's numbers, and
// what is built of it: things that stand still, gathered to one mesh, and
// things that move, each a node of its own.
import { hook } from "/lib/nature/build.js";
import { Gathered, put } from "/lib/nature/made.js";

export const OF = {
    plaster: 0, floor: 1, walnut: 2, bench: 3, mahogany: 4, black: 5, brass: 6, oldBrass: 7, steel: 8, blue: 9, iron: 10, enamel: 11, gilt: 12,
    leather: 13, paper: 14, wool: 15, shade: 16, ruby: 17, brick: 18, tile: 19, cork: 20, slate: 21, lead: 22, paint: 23, cord: 24, light: 25, pane: 26, stone: 27, oil: 28,
};

/** `field` is clouds.js's noise; `scene` what it is all put in. */
export function createStuff(scene, field) {
    // (What stands on the bench or hangs over it mirrors another picture of the room than what is on the floor: room.js.)
    // What gives light stands round a light and must not shut it in.
    const low = new Gathered(), high = new Gathered(), lit = new Gathered(), nodes = [];
    const dress = async (node) => { nodes.push(node); return hook(node, 'stuff', { lamps: 0, dark: 0 }, { field }); };
    const waits = [];
    let number = 0;
    /** The next piece's own number, 0 to 1. */
    const own = () => (++number * 0.618034) % 1;

    const stuff = {
        scene, own, nodes,
        /** A place that faces +z, at `at` and turned by `yaw`: what is built in it is told where it lies from there. */
        place(at, yaw = 0) {
            const group = scene.createNode({ position: at });
            group.setRotation(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2));
            const c = Math.cos(yaw), s = Math.sin(yaw), still = at[1] > 0.7 ? high : low;
            const here = {
                at, yaw, group,
                /** Where p of it is in the room. */
                world: ([x, y, z]) => [at[0] + x * c + z * s, at[1] + y, at[2] + z * c - x * s],
                /** Put a shape that will not move: { at, yaw, tilt, roll, scale } first, then with the place. */
                add(shape, of, { own: which, ...turn } = {}) {
                    (of === 'light' ? lit : still).add(put(put(shape, turn.at, turn), at, { yaw }), OF[of], { own: which ?? own() });
                    return here;
                },
                /** One that does: `parts` [shape, of, turn] about its own pivot, which is at `pivot`. */
                moving(pivot, parts, { shadow = true } = {}) {
                    const g = new Gathered();
                    for (const [shape, of, { own: which, ...turn } = {}] of parts) g.add(put(shape, turn.at, turn), OF[of], { own: which ?? own() });
                    const node = scene.createMesh({ data: g.mesh(), position: pivot, castsShadow: shadow });
                    group.add(node);
                    waits.push(dress(node));
                    return node;
                },
                /** A pane of it: clear glass, which is only seen by what it mirrors. */
                glass(shape, turn = {}, { color = [0.9, 0.95, 0.93, 0.05], roughness = 0.03 } = {}) {
                    const g = new Gathered();
                    g.add(put(shape, turn.at, turn), 0);
                    const node = scene.createMesh({ data: g.mesh(), color, roughness, metallic: 0, castsShadow: false, vertexColorTint: false, doubleSided: false });
                    group.add(node);
                    return node;
                },
                /** A mesh with a picture of its own (dials.js). */
                picture(mesh, texture, { position = [0, 0, 0], roughness = 0.35, metallic = 0, ...more } = {}) {
                    const node = scene.createMesh({ data: mesh, texture, position, roughness, metallic, castsShadow: false, ...more });
                    group.add(node);
                    return node;
                },
            };
            return here;
        },
        /** All that stands still, put in the scene once everything has been built; and what moves dressed. */
        async done() {
            const still = [low, high, lit].map((g, i) => scene.createMesh({ name: ['room', 'on the bench', 'lamps'][i], data: g.mesh(), castsShadow: g !== lit }));
            waits.push(...still.map(dress));
            await Promise.all(waits);
            for (const node of still) node.hookStill = true;
            return still;
        },
        /** How far the lamps are up, 0 to 1. */
        set lamps(v) { for (const n of nodes) n.setShaderUniform('lamps', v); },
        /** How dark it is outside: the houses across the way light theirs. */
        set dark(v) { for (const n of nodes) n.setShaderUniform('dark', v); },
    };
    return stuff;
}
