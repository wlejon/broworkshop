// things.js — the things in the valley as they are seen: each the meshes of its
// recipe (make/kit.js), where the world says it stands, its moving parts and
// its lights as the world says they are. Nothing that made a thing runs here.
import { hook } from "/lib/nature/build.js";

/** A lantern's light (`bright` 1), by the scene's reckoning. */
const LANTERN = 130;
/** 1/s a light comes up and goes down; m a part may be from where it is told before it is put there at once. */
const KINDLES = 4;

const turnOf = ({ yaw = 0, tilt = 0, roll = 0 }) => {
    const [cy, sy, cx, sx, cz, sz] = [yaw, tilt, roll].flatMap((a) => [Math.cos(a / 2), Math.sin(a / 2)]);
    // (Roll, then tilt, then yaw: lib/nature/made.js's order.)
    return [cy * sx * cz + sy * cx * sz, sy * cx * cz - cy * sx * sz, cy * cx * sz - sy * sx * cz, cy * cx * cz + sy * sx * sz];
};

/** `textures` are shaders/stuff.bk's. */
export function createThings(scene, { textures, size }) {
    const shown = new Map();
    const worker = new Worker(new URL('./make/builder.js', import.meta.url), { type: 'module' }), waiting = new Map();
    let wet = 0, next = 1;
    worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); if (data.error) w.no(new Error(data.error)); else w.yes(data); };
    worker.onerror = (e) => { e.preventDefault?.(); for (const w of waiting.values()) w.no(new Error(e.message)); waiting.clear(); };
    const built = ({ recipe, x, y, z, yaw }) => new Promise((yes, no) => { waiting.set(next, { yes, no }); worker.postMessage({ id: next++, recipe, place: { x, y, z, yaw } }); });

    /** The meshes and lights of `thing`, in the scene. */
    async function make(thing) {
        const root = scene.createNode({ position: [thing.x, thing.y, thing.z] });
        root.setRotation(...turnOf({ yaw: thing.yaw }));
        const { groups, solid } = await built(thing), parts = new Map(), glows = [];
        const partOf = (name) => {
            if (!name) return root;
            if (!parts.has(name)) {
                const node = scene.createNode({ position: thing.recipe.parts[name].at });
                root.add(node);
                parts.set(name, { node, at: thing.recipe.parts[name].at });
            }
            return parts.get(name).node;
        };
        await Promise.all(groups.map(async ({ part, tint, data }) => {
            const node = scene.createMesh({ name: thing.id, data: new Mesh(data), castsShadow: true, doubleSided: true, vertexColorTint: true });
            partOf(part).add(node);
            await hook(node, 'stuff', { tint: tint ? [...tint, 1] : [0, 0, 0, 0], lit: 1, wet, size }, textures);
            // (What moves of itself is a part; what is still keeps its place in the shadow's map.)
            if (!part) node.hookStill = true;
            glows.push(node);
        }));
        const lights = thing.recipe.lights.map((l) => {
            const node = scene.createLight({ type: 'point', position: l.at, color: l.color, intensity: 0, range: l.reach, radius: 0.06, castsShadow: true });
            partOf(l.part).add(node);
            return { node, full: LANTERN * l.bright };
        });
        return { root, parts, glows, lights, solid, home: thing, at: [thing.x, thing.y, thing.z], lit: 0, gone: false };
    }
    const drop = (body) => { body.gone = true; body.root.destroy(); };

    const things = {
        shown,
        /** Where what stands where it was put is solid (world/solid.js). */
        get solids() { return [...shown.values()].filter(({ body }) => body && Math.hypot(body.at[0] - body.home.x, body.at[2] - body.home.z) < 0.2).map(({ body }) => body.solid); },
        /** Show `thing`, { id, recipe, made, x, y, z, yaw }, in the place of the one with its id: resolves when it can be seen. */
        async show(thing) {
            const was = shown.get(thing.id);
            if (was?.made === thing.made) return;
            const entry = { made: thing.made, thing, body: was?.body ?? null };
            shown.set(thing.id, entry);
            const body = await make(thing);
            // (Another may have come for it, or it may have been taken away, meanwhile.)
            if (shown.get(thing.id) !== entry) { drop(body); return; }
            if (entry.body) drop(entry.body);
            entry.body = body;
        },
        hide(id) {
            const was = shown.get(id);
            shown.delete(id);
            if (was?.body) drop(was.body);
        },
        /** Put each as the world has it: `states` has { x, y, z, yaw, shown, light, parts } by id. */
        update(states, dt, wetness) {
            for (const [id, { body }] of shown) {
                const me = states[id];
                if (!body || !me) continue;
                const on = Math.min(1, dt * 12), { root, at } = body, to = [me.x, me.y, me.z];
                const k = Math.hypot(...to.map((v, i) => v - at[i])) > 3 ? 1 : on;
                body.at = at.map((v, i) => v + (to[i] - v) * k);
                root.setPosition(...body.at);
                body.yaw = (body.yaw ?? me.yaw) + Math.atan2(Math.sin(me.yaw - (body.yaw ?? me.yaw)), Math.cos(me.yaw - (body.yaw ?? me.yaw))) * k;
                root.setRotation(...turnOf({ yaw: body.yaw }));
                root.visible = me.shown !== false;
                for (const [name, part] of body.parts) {
                    const to = me.parts?.[name] ?? {}, was = part.now ??= { yaw: 0, tilt: 0, roll: 0, x: 0, y: 0, z: 0 };
                    for (const a of ['yaw', 'tilt', 'roll', 'x', 'y', 'z']) was[a] += ((to[a] ?? 0) - was[a]) * on;
                    part.node.setPosition(part.at[0] + was.x, part.at[1] + was.y, part.at[2] + was.z);
                    part.node.setRotation(...turnOf(was));
                    part.node.visible = to.shown !== false;
                }
                const lit = me.light ?? 1, up = body.lit + (lit - body.lit) * Math.min(1, dt * KINDLES);
                if (Math.abs(up - body.lit) > 1e-4) {
                    body.lit = up;
                    for (const l of body.lights) l.node.intensity = l.full * up;
                    for (const n of body.glows) n.setShaderUniform('lit', up);
                }
            }
            if (Math.abs(wetness - wet) > 0.01) {
                wet = wetness;
                for (const { body } of shown.values()) for (const n of body?.glows ?? []) n.setShaderUniform('wet', wet);
            }
        },
    };
    return things;
}
