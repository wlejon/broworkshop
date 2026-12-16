// stuff.js — what is built in a place out of made.js's shapes: things that
// stand still, gathered to a few meshes, and things that move, each a node of
// its own, all of them dressed by the place's one hook, its shaders/stuff.bk,
// which tells by a number what each is made of.
import { hook } from "/lib/nature/build.js";
import { Gathered, put } from "/lib/nature/made.js";

/**
 * `of` has the hook's number for each matter by name, `uniforms` and
 * `textures` are the hook's own, and dressed(node) is told of each node that
 * has been given it. What stands still is gathered by where it is and what it
 * is made of: groupOf(at, matter) names the mesh. Matters in `unshadowing`
 * cast no shadow.
 */
export function createStuff(scene, { of: OF, uniforms, textures = {}, dressed, groupOf = () => 'still', unshadowing = [] }) {
    const groups = new Map(), nodes = [], waits = [], now = { ...uniforms };
    const dress = async (node) => { nodes.push(node); await hook(node, 'stuff', now, textures); dressed?.(node); return node; };
    const gather = (name, of) => {
        const key = unshadowing.includes(of) ? `${name}, lit` : name;
        if (!groups.has(key)) groups.set(key, { gathered: new Gathered(), shadow: key === name });
        return groups.get(key).gathered;
    };
    let number = 0;
    /** The next piece's own number, 0 to 1. */
    const own = () => (++number * 0.618034) % 1;

    const stuff = {
        scene, own, nodes,
        /** A place that faces +z, at `at` and turned by `yaw`, on the `parent` node if it goes with one: what is built in it is told where it lies from there. */
        place(at, yaw = 0, parent = null) {
            const group = scene.createNode({ position: at });
            group.setRotation(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2));
            parent?.add(group);
            const c = Math.cos(yaw), s = Math.sin(yaw);
            const here = {
                at, yaw, group,
                /** Where p of it is in the world (or on its parent). */
                world: ([x, y, z]) => [at[0] + x * c + z * s, at[1] + y, at[2] + z * c - x * s],
                /** Put a shape that will not move: { at, yaw, tilt, roll, scale } first, then with the place. */
                add(shape, of, { own: which, ...turn } = {}) {
                    gather(groupOf(at, of), of).add(put(put(shape, turn.at, turn), at, { yaw }), OF[of], { own: which ?? own() });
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
                    const node = scene.createMesh({ name: 'glass', data: g.mesh(), color, roughness, metallic: 0, castsShadow: false, vertexColorTint: false, doubleSided: false });
                    group.add(node);
                    return node;
                },
                /** A mesh with a picture of its own. */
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
            const still = [...groups].map(([name, { gathered, shadow }]) => scene.createMesh({ name, data: gathered.mesh(), castsShadow: shadow }));
            groups.clear();
            waits.push(...still.map(dress));
            await Promise.all(waits);
            for (const node of still) node.hookStill = true;
            return still;
        },
        /** Set one of the hook's uniforms on all of it. */
        set(name, v) { now[name] = v; for (const n of nodes) n.setShaderUniform(name, v); },
    };
    return stuff;
}
