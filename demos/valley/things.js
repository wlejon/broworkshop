// things.js — the things in the valley as they are seen: each the meshes of its
// recipe (make/kit.js), where the world says it stands, its moving parts and
// its lights as the world says they are. Nothing that made a thing runs here.
import { Beast } from "/lib/nature/beast.js";
import { hook } from "/lib/nature/build.js";
import { createAir } from "/app/airs.js";
import { walkAfter } from "/app/herd.js";
import { beastFrame } from "/app/make/beast.js";

/** A lantern's light (`bright` 1), by the scene's reckoning. */
const LANTERN = 130;
/** 1/s a light comes up and goes down; m a part may be from where it is told before it is put there at once. */
const KINDLES = 4;

const turnOf = ({ yaw = 0, tilt = 0, roll = 0 }) => {
    const [cy, sy, cx, sx, cz, sz] = [yaw, tilt, roll].flatMap((a) => [Math.cos(a / 2), Math.sin(a / 2)]);
    // (Roll, then tilt, then yaw: lib/nature/made.js's order.)
    return [cy * sx * cz + sy * cx * sz, sy * cx * cz - cy * sx * sz, cy * cx * sz - sy * sx * cz, cy * cx * cz + sy * sx * sz];
};

/** The engine's coat (docs/scene-nodes-api.js) of hairs `long` m: the longer, the farther apart, and seen from farther. */
const coatOf = (long) => ({ length: long, shells: Math.round(Math.min(40, 12 + 300 * long)), density: Math.max(70, Math.min(520, 520 - 4200 * (long - 0.02))), maxDist: Math.min(45, 10 + 250 * long) });
/** A skin of `n` corners on one bone that stays: coats are worn by skinned meshes. */
const stiff = (n) => {
    const boneWeights = new Float32Array(4 * n);
    for (let i = 0; i < n; i++) boneWeights[4 * i] = 1;
    return new bro.rigging.SkinData({ boneWeights, boneIndices: new Uint32Array(4 * n), inverseBindMatrices: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), boneCount: 1 });
};

/** `textures` are shaders/stuff.bk's; `footing` is what its animals walk on (herd.js), laid on `land`. */
export function createThings(scene, { textures, size, footing, land }) {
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
        const { groups, solid, beast } = await built(thing), parts = new Map(), glows = [];
        const partOf = (name) => {
            if (!name) return root;
            if (!parts.has(name)) {
                const node = scene.createNode({ position: thing.recipe.parts[name].at });
                root.add(node);
                parts.set(name, { node, at: thing.recipe.parts[name].at });
            }
            return parts.get(name).node;
        };
        await Promise.all(groups.map(async ({ part, tint, hair, data }) => {
            const mesh = new Mesh(data), how = { name: thing.id, castsShadow: true, doubleSided: true, vertexColorTint: true };
            const node = hair ? scene.createSkinnedMesh({ ...how, mesh, skin: stiff(data.positions.length / 3), coat: coatOf(hair) }) : scene.createMesh({ ...how, data: mesh });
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
        for (const { part } of thing.recipe.airs ?? []) partOf(part);
        const airs = await Promise.all((thing.recipe.airs ?? []).map((a, i) => createAir(scene, a, next * 3.7 + 11.3 * i, textures.field)));
        return { root, parts, glows, lights, airs, solid, beast: beast ? await walker(thing, beast) : null, home: thing, at: [thing.x, thing.y, thing.z], lit: 0, gone: false };
    }
    /** The animal of `thing` (make/beast.js), its body built, on the engine's rig. */
    async function walker({ id, recipe, x, z, yaw }, { lods, hair }) {
        const body = { name: id, flesh: true, ...(hair ? { coat: hair } : {}), lods: lods.map(({ mesh, skin, boneCount, maxDist }) => ({ geometry: scene.createGeometry(new Mesh(mesh), { skin: new bro.rigging.SkinData({ ...skin, boneCount }) }), maxDist })) };
        const beast = new Beast(scene, body, beastFrame(recipe.beast), footing, x, z, { yaw });
        beast.glow = recipe.beast.eyes?.glow ?? null;
        await hook(beast.node, 'beast', { glow: [...(beast.glow ?? [0, 0, 0]), 0], own: next * 7.3, wet });
        return beast;
    }
    const drop = (body) => { body.gone = true; body.root.destroy(); body.beast?.node.destroy(); for (const a of body.airs) a.destroy(); };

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
        /** The land has changed under them. */
        renew() { for (const { body } of shown.values()) if (body?.beast) { const { beast } = body; footing.cover(beast.x, beast.z, 6); beast.creature.place(beast.x, beast.z, beast.yaw); } },
        /** Put each as the world had it `age` s ago: `states` has { x, y, z, yaw, shown, light, parts, going, turn, head, look } by id. */
        update(states, dt, wetness, age = 0, breeze = { way: [1, 0], strength: 0.3 }, grey = 0, dark = 0) {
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
                if (body.beast) {
                    const { beast } = body, { going = 0, turn = 0, head = 0, look = 0 } = me;
                    // (Come out of its hole, it is where it comes out at once.)
                    if (root.visible && !beast.node.visible) { footing.cover(me.x, me.z, 6); beast.creature.place(me.x, me.z, me.yaw); }
                    beast.node.visible = root.visible;
                    // (On a bridge or a roof it goes as high over the land as that is.)
                    const over = me.y - Math.max(land.landAt(me.x, me.z), -0.6), up = over > 0.12 ? over : 0;
                    beast.over = (beast.over ?? up) + (up - (beast.over ?? up)) * Math.min(1, dt * 6);
                    beast.creature.height = beast.over;
                    if (root.visible && dt > 0) walkAfter(beast, { x: me.x, z: me.z, yaw: me.yaw, going, turn, down: head, look }, age, Math.min(dt, 0.1), footing);
                }
                for (const [name, part] of body.parts) {
                    const to = me.parts?.[name] ?? {}, was = part.now ??= { yaw: 0, tilt: 0, roll: 0, x: 0, y: 0, z: 0 };
                    for (const a of ['yaw', 'tilt', 'roll', 'x', 'y', 'z']) was[a] += ((to[a] ?? 0) - was[a]) * on;
                    part.node.setPosition(part.at[0] + was.x, part.at[1] + was.y, part.at[2] + was.z);
                    part.node.setRotation(...turnOf(was));
                    part.node.visible = to.shown !== false;
                }
                for (const a of body.airs) {
                    const part = body.parts.get(a.part), own = part ? a.at.map((v, i) => v + part.at[i] + part.now[['x', 'y', 'z'][i]]) : a.at, c = Math.cos(body.yaw), s = Math.sin(body.yaw);
                    const foot = [body.at[0] + own[0] * c + own[2] * s, body.at[1] + own[1], body.at[2] + own[2] * c - own[0] * s];
                    const full = !root.visible || (part && !part.node.visible) ? 0 : (a.kind === 'smoke' ? me.smoke : me.fire) ?? 1;
                    a.update(dt, foot, full, breeze, grey, dark);
                }
                const lit = me.light ?? 1, up = body.lit + (lit - body.lit) * Math.min(1, dt * KINDLES);
                if (Math.abs(up - body.lit) > 1e-4) {
                    body.lit = up;
                    for (const l of body.lights) l.node.intensity = l.full * up;
                    for (const n of body.glows) n.setShaderUniform('lit', up);
                    if (body.beast?.glow) body.beast.node.setShaderUniform('glow', [...body.beast.glow, up]);
                }
            }
            if (Math.abs(wetness - wet) > 0.01) {
                wet = wetness;
                for (const { body } of shown.values()) for (const n of [...(body?.glows ?? []), ...(body?.beast ? [body.beast.node] : [])]) n.setShaderUniform('wet', wet);
            }
        },
    };
    return things;
}
