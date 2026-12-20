// things.js — the things in the valley as they are seen: each the meshes of its
// recipe (make/kit.js), where the world says it stands, its moving parts and
// its lights as the world says they are. Nothing that made a thing runs here.
import { hook } from "/lib/nature/build.js";
import { createAir } from "/app/airs.js";
import { walkAfter } from "/app/herd.js";
import { NO_BIRD, winging } from "/app/make/bird.js";
import { kindOf } from "/app/make/bodies.js";
import { beastWinging } from "/app/make/wings.js";
import { createHides } from "/app/hides.js";
import { wornBy, wornFrame } from "/app/make/worn.js";
import { boxOf, treeOf } from "/app/pick.js";
import { limbAt, limbsOf, moved } from "/app/world/limbs.js";
import { after, turnOf, turned } from "/app/world/turns.js";
import { crankAt } from "/app/world/wheels.js";
import { followed } from "/app/world/works.js";

/** A lantern's light (`bright` 1), by the scene's reckoning. */
const LANTERN = 1800;
/** What flies and is no bird leans as one (make/bird.js). */
const LEANS = { span: 1, high: 1, arm: 0, ...NO_BIRD };
/** 1/s a light comes up and goes down; m a part may be from where it is told before it is put there at once. */
const KINDLES = 4;
/** What goes up and down on a part that goes round: '<its name> up 2' (make/carousel.js). */
const UP = / up (\d+)$/, HUNG = / hung (\d+)$/;
/** How many times brighter what shines is at noon than at midnight, as the eye is then. */
const BY_DAY = 26;

/** How far from where the part `name` of `body` turns, about the `axis`, it reaches, m. */
export function reachOf(body, name, axis) {
    const at = body.home.recipe.parts[name].at, [a, b] = { x: [1, 2], y: [0, 2], z: [0, 1] }[axis];
    let most = 0;
    for (const f of body.faces) if (f.at.every((v, i) => v === at[i])) for (let i = 0; i < f.positions.length; i += 15) most = Math.max(most, Math.hypot(f.positions[i + a], f.positions[i + b]));
    return most;
}
/** Where a part that goes with a body's bone is now, as the body's root has it: { at, turn (a quaternion) }. */
function heldAt({ beast, at: [X, Y, Z], yaw }, { goes, own }) {
    const m = beast.creature.boneWorld(goes.bone), c = Math.cos(yaw), s = Math.sin(yaw), p = goes.at.map((v, i) => v + own[i]);
    const back = ([x, y, z]) => [x * c - z * s, y, x * s + z * c], size = Math.hypot(m[0], m[1], m[2]);
    const at = back([0, 1, 2].map((i) => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i] - [X, Y, Z][i]));
    const [a, b, d] = [0, 4, 8].map((k) => back([m[k] / size, m[k + 1] / size, m[k + 2] / size])), w = Math.sqrt(Math.max(0, 1 + a[0] + b[1] + d[2])) / 2;
    // (Never turned quite about: w is not near 0.)
    const turn = w > 0.05 ? [(b[2] - d[1]) / (4 * w), (d[0] - a[2]) / (4 * w), (a[1] - b[0]) / (4 * w), w] : [0, 0, 0, 1];
    return { at, turn };
}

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
    const built = ({ recipe, x, y, z, yaw }, hide) => new Promise((yes, no) => { waiting.set(next, { yes, no }); worker.postMessage({ id: next++, recipe, place: { x, y, z, yaw }, hide }); });
    const wornOf = (recipe) => (recipe.beast ? wornBy(recipe.beast) : null);
    // (A skin has come: what is to wear it is made again, in it.)
    const hides = createHides((file) => { for (const { thing } of [...shown.values()]) if (wornOf(thing.recipe)?.file === file) things.show(thing, true).catch((e) => console.error(`${thing.id} in its skin: ${e.message}`)); });

    /** The meshes and lights of `thing`, in the scene. */
    async function make(thing) {
        const root = scene.createNode({ position: [thing.x, thing.y, thing.z] });
        root.setRotation(...turnOf({ yaw: thing.yaw }));
        const worn = wornOf(thing.recipe), hide = worn && hides.have(worn.file), frame = hide ? wornFrame(worn, thing.recipe.beast) : null;
        const { groups, solid, beast } = await built(thing, hide), parts = new Map(), glows = [];
        const partOf = (name) => {
            if (!name) return root;
            if (!parts.has(name)) {
                const node = scene.createNode({ position: thing.recipe.parts[name].at });
                root.add(node);
                const { at } = thing.recipe.parts[name], goes = beast && kindOf(thing.recipe.beast).carries(thing.recipe.beast, name);
                // (Its skin's bones are not quite where its own body's are.)
                if (goes && frame) { const own = kindOf(thing.recipe.beast).frame(thing.recipe.beast), at = (f) => f.at[f.of[goes.bone]]; goes.at = goes.at.map((v, i) => v + at(own)[i] - at(frame)[i]); }
                parts.set(name, { node, at, ...(goes ? { goes, own: at } : {}) });
            }
            return parts.get(name).node;
        };
        await Promise.all(groups.map(async ({ part, tint, hair, clear, data }) => {
            const mesh = new Mesh(data), how = { name: thing.id, castsShadow: !clear, doubleSided: true, vertexColorTint: true, ...(clear ? { color: [1, 1, 1, clear] } : {}) };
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
        // (What it can be pointed at by: pick.js.)
        const faces = groups.map(({ part, data: { positions, indices } }) => ({ at: part ? thing.recipe.parts[part].at : [0, 0, 0], positions, indices, tree: treeOf({ positions, indices }) }));
        const driven = (name) => (thing.recipe.parts[name]?.crank ? 1 : 0);
        return { root, parts: new Map([...parts].sort(([a], [b]) => driven(a) - driven(b))), glows, lights, airs, solid, faces, box: boxOf(faces, thing.recipe), beast: beast ? await walker(thing, beast, frame) : null, worn: hide ? worn.name : null, home: thing, at: [thing.x, thing.y, thing.z], lit: 0, shone: 1, gone: false };
    }
    /** The animal of `thing` (make/beast.js), its body built, on the engine's rig. */
    async function walker({ id, recipe, x, z, yaw }, { lods, hair }, frame) {
        const body = { name: id, flesh: true, ...(hair ? { coat: hair } : {}), lods: lods.map(({ mesh, skin, boneCount, maxDist }) => ({ geometry: scene.createGeometry(new Mesh(mesh), { skin: new bro.rigging.SkinData({ ...skin, boneCount }) }), maxDist })) };
        const beast = kindOf(recipe.beast).walker(scene, body, recipe.beast, footing, x, z, { yaw, ...(frame ? { frame } : {}) });
        beast.glow = recipe.beast.eyes?.glow ?? null;
        await hook(beast.node, 'beast', { glow: [...(beast.glow ?? [0, 0, 0]), 0], own: next * 7.3, wet });
        return beast;
    }
    const drop = (body) => { body.gone = true; body.root.destroy(); body.beast?.node.destroy(); for (const a of body.airs) a.destroy(); };

    const things = {
        shown,
        /** Where what stands where it was put is solid (world/solid.js). */
        get solids() { return things.solidsBut(() => false); },
        /** The same, but for those that not(id) is so of. */
        solidsBut(not) { return [...shown.values()].filter(({ body, thing }) => body && !thing.sketch && !not(thing.id) && Math.hypot(body.at[0] - body.home.x, body.at[2] - body.home.z) < 0.2).map(({ body }) => body.solid); },
        /** Show `thing`, { id, recipe, made, x, y, z, yaw }, in the place of the one with its id: resolves when it can be seen. `again`: though it is the one there. */
        async show(thing, again = false) {
            const was = shown.get(thing.id);
            if (was?.made === thing.made && !again) return;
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
                // (What one drives oneself is told of by no one: it is where it is.)
                const old = me.now ? 0 : age;
                const k = me.now || Math.hypot(...to.map((v, i) => v - at[i])) > 3 ? 1 : on;
                body.at = at.map((v, i) => v + (to[i] - v) * k);
                root.setPosition(...body.at);
                body.yaw = (body.yaw ?? me.yaw) + Math.atan2(Math.sin(me.yaw - (body.yaw ?? me.yaw)), Math.cos(me.yaw - (body.yaw ?? me.yaw))) * k;
                // (A bird's wings, and how what flies leans in its turns, go by the time here: the world's is told ten times a second.)
                const { bird, beast: kind } = body.home.recipe, wings = kind?.wings ? beastWinging(kind.wings, body.winging ??= {}, me, dt) : bird || me.air ? winging(bird ?? LEANS, body.winging ??= {}, me, dt) : null;
                body.tilt = (body.tilt ?? 0) + ((me.tilt ?? 0) - (body.tilt ?? 0)) * k;
                body.roll = (body.roll ?? 0) + ((me.roll ?? 0) - (body.roll ?? 0)) * k;
                body.leans = { tilt: wings?.tilt ?? body.tilt, roll: wings?.roll ?? body.roll };
                // (What has legs steps as it goes, and what dances hops to the beat: world/limbs.js.)
                const limbs = body.limbs ??= limbsOf(body.home.recipe) ?? false, steps = body.steps ??= {}, hops = moved(limbs, steps, me, dt);
                if (hops) root.setPosition(body.at[0], body.at[1] + hops.y, body.at[2]);
                root.setRotation(...turnOf({ yaw: body.yaw + (hops?.yaw ?? 0), tilt: body.leans.tilt, roll: body.leans.roll + (hops?.roll ?? 0) }));
                root.visible = me.shown !== false;
                // (Who drives it here has how it runs; of what another drives, or goes by itself, it is told by how it goes.)
                const { works } = body.home.recipe;
                if (works) { if (me.now && me.run) body.run = me.run; else followed(works, body.run ??= {}, Math.min(dt, 0.1), { v: me.going ?? 0, air: !!me.air }); }
                if (body.beast) {
                    const { beast } = body, { going = 0, turn = 0, head = 0, look = 0 } = me;
                    // (Come out of its hole, it is where it comes out at once.)
                    if (root.visible && !beast.node.visible) { footing.cover(me.x, me.z, 6); beast.creature.place(me.x, me.z, me.yaw); }
                    beast.node.visible = root.visible;
                    // (On a bridge or a roof it goes as high over the land as that is.)
                    const over = me.y - Math.max(land.landAt(me.x, me.z), -0.6), up = over > 0.12 ? over : 0;
                    beast.over = (beast.over ?? up) + (up - (beast.over ?? up)) * Math.min(1, dt * 6);
                    beast.creature.height = beast.over;
                    beast.pose = me.pose ?? null;
                    beast.seat = Number.isFinite(me.seat) ? me.seat : null;
                    beast.lies = !!me.lie;
                    // (A picture posed: it has long been as it is.)
                    beast.atOnce = dt > 1;
                    // (In the air its legs hang.)
                    const hangs = beast.hangs = !!(kind.wings && me.air);
                    if (hangs && root.visible) beast.creature.place(me.x, me.z, body.yaw);
                    // (And on a seat or a back it is where and as that is.)
                    else if (me.riding && root.visible && (Math.hypot(me.x - beast.x, me.z - beast.z) > 0.02 || Math.abs(Math.sin((me.yaw - beast.yaw) / 2)) > 0.01)) beast.creature.place(me.x, me.z, me.yaw);
                    if (root.visible && dt > 0) walkAfter(beast, { x: me.x, z: me.z, yaw: hangs ? body.yaw : me.yaw, going: hangs ? 0 : going, turn: hangs ? 0 : turn, down: head, look }, old, Math.min(dt, 0.1), footing);
                }
                for (const [name, part] of body.parts) {
                    // (A rod goes as the wheel does that it is on, which comes before it here.)
                    const { crank } = body.home.recipe.parts[name] ?? {}, own = crank ? crankAt(crank, body.parts.get(crank.wheel)?.now?.tilt ?? 0) : (bird || kind?.wings) && wings.parts[name], to = own || (me.parts?.[name] ?? (hops && limbs && limbs[name] ? limbAt(limbs[name], steps) : {})), was = part.now ??= { yaw: 0, tilt: 0, roll: 0, x: 0, y: 0, z: 0 };
                    for (const a of ['yaw', 'tilt', 'roll', 'x', 'y', 'z']) was[a] += ((to[a] ?? 0) - was[a]) * (own || me.now ? 1 : on);
                    // (A wheel turns far between two tellings, and is nowhere but where it was told; a propeller spins by the time here.)
                    if (/^wheel/.test(name) && Math.abs((to.tilt ?? 0) - was.tilt) > 2.5) was.tilt = to.tilt ?? 0;
                    // (A clock's hand goes on past the top of its round, and not all the way back.)
                    if (/^(hour|minute)\b/.test(name) && Math.abs((to.roll ?? 0) - was.roll) > Math.PI) was.roll += 2 * Math.PI * Math.sign((to.roll ?? 0) - was.roll);
                    // (As fast as its engine runs, slowed down to what can be seen to turn.)
                    const { run } = body;
                    if (/^(prop|fan)/.test(name) && !own && (run ? me.now || run.still < 5 : me.air || Math.abs(me.going ?? 0) > 0.3)) was.roll = part.spun = ((part.spun ?? 0) + (run?.rpm ? 9 + 20 * run.rpm / body.home.recipe.works.engine.redline : 23) * dt) % (2 * Math.PI);
                    // (A rotor goes round upright, slowly while its engine only idles, and the tail's faster about its own axle.)
                    if (/rotor$/.test(name) && run?.rpm && (me.now || run.still < 5)) {
                        const { idle, redline } = body.home.recipe.works.engine, tail = name !== 'rotor', q = Math.max(0, (run.rpm - idle) / (redline - idle));
                        was[tail ? 'tilt' : 'yaw'] = part.spun = ((part.spun ?? 0) + (tail ? 1.7 : 1) * (4 + 24 * Math.sqrt(q)) * dt) % (2 * Math.PI);
                    }
                    // (What turns by itself, roles.js, or as the wind blows, which is 0.3 on a common day.)
                    if (me.turns?.part === name) {
                        const { rate, about, wind } = me.turns;
                        part.spun = ((part.spun ?? 0) + rate * Math.PI / 30 * (wind ? 0.4 + 2 * breeze.strength : 1) * Math.min(dt, 0.1)) % (2 * Math.PI);
                        const a = { x: 'tilt', y: 'yaw', z: 'roll' }[about];
                        was[a] = (to[a] ?? 0) + part.spun;
                    } else if (me.turns && UP.test(name) && name.startsWith(`${me.turns.part} up `)) {
                        // (A carousel's horses go round with it, and each lot of them up and down as they go.)
                        const spun = body.parts.get(me.turns.part)?.spun ?? 0;
                        was.yaw = spun;
                        was.y = 0.17 * Math.sin(3 * spun + 2 * Math.PI / 3 * name.match(UP)[1]);
                    } else if (me.turns && HUNG.test(name) && name.startsWith(`${me.turns.part} hung `)) {
                        // (The cars of a big wheel are taken round by it, and hang upright, rocking a little.)
                        const { parts } = body.home.recipe, spun = body.parts.get(me.turns.part)?.spun ?? 0, hub = parts[me.turns.part].at, u = parts[name].at.map((v, i) => v - hub[i]), c = Math.cos(spun), s = Math.sin(spun), rocks = 0.025 * Math.sin(0.0017 * performance.now() + 2.4 * name.match(HUNG)[1]);
                        if (me.turns.about === 'x') Object.assign(was, { y: u[1] * (c - 1) - u[2] * s, z: u[1] * s + u[2] * (c - 1), tilt: rocks });
                        else Object.assign(was, { x: u[0] * (c - 1) - u[1] * s, y: u[0] * s + u[1] * (c - 1), roll: rocks });
                    }
                    // (What goes to and fro by itself, roles.js: those after its first each in a time of their own, and as far as whoever sits on it swings it.)
                    if (me.sways && (name === me.sways.part || name.startsWith(`${me.sways.part} `))) {
                        const { far, rate, about, ridden } = me.sways, n = Number(name.match(/ (\d+)$/)?.[1] ?? 0), by = body.ridden, held = by && by.part === name && performance.now() - by.at < 400;
                        const sway = part.sway ??= { far: ridden ? 0 : far, at: 2.4 * n };
                        sway.far += ((held ? far * by.push : ridden ? 0.07 * far : far) - sway.far) * Math.min(1, 0.45 * dt);
                        // (As many times a minute as what hangs so long does, if nothing else is said.)
                        sway.rate = rate ?? (sway.own ??= 30 / Math.PI * Math.sqrt(9.81 / Math.max(0.1, reachOf(body, name, about))));
                        sway.at = (sway.at + (1 + 0.02 * n) * sway.rate * Math.PI / 30 * Math.min(dt, 0.1)) % (2 * Math.PI);
                        const a = { x: 'tilt', y: 'yaw', z: 'roll' }[about];
                        was[a] = (to[a] ?? 0) + sway.far * Math.sin(sway.at);
                    }
                    // (The wheels of what draws them up go into it in the air.)
                    if (body.home.recipe.works?.tucks && /^(wheel|gear)/.test(name)) part.tuck = Math.max(0, Math.min(1, (part.tuck ?? 0) + (me.air ? 0.7 : -1.4) * dt));
                    let turn = turnOf(was);
                    if (part.goes) {
                        const held = heldAt(body, part);
                        part.at = held.at;
                        if (!part.goes.level) turn = after(held.turn, turn);
                    }
                    part.node.setPosition(part.at[0] + was.x, part.at[1] + was.y + 0.7 * (part.tuck ?? 0), part.at[2] + was.z);
                    part.node.setRotation(...turn);
                    // (A rope is let out: levers.js.)
                    if (to.tall !== undefined) { part.tall = me.now ? to.tall : (part.tall ?? to.tall) + (to.tall - (part.tall ?? to.tall)) * on; part.node.setScale(1, part.tall, 1); }
                    part.turn = turn;
                    const { when, lever } = body.home.recipe.parts[name] ?? {};
                    // (Dark glass is not seen by who looks out through it.)
                    part.node.visible = (to.shown ?? (!lever?.full || lever.full === 'empty')) &&!(part.tuck === 1) && !(me.inside && name === 'glass') && (!when || (when === 'day' ? dark < 0.6 : dark > 0.4));
                }
                for (const a of body.airs) {
                    const part = body.parts.get(a.part), own = part ? turned(part.turn, a.at).map((v, i) => v + part.at[i] + part.now[['x', 'y', 'z'][i]]) : a.at, c = Math.cos(body.yaw), s = Math.sin(body.yaw);
                    const foot = [body.at[0] + own[0] * c + own[2] * s, body.at[1] + own[1], body.at[2] + own[2] * c - own[0] * s];
                    const full = !root.visible || (part && !part.node.visible) ? 0 : { smoke: me.smoke, fire: me.fire, water: me.water, veil: me.light }[a.kind] ?? 1;
                    const [ox, oy, oz] = part && a.way ? turned(part.turn, a.way) : a.way ?? [0, 1, 0];
                    a.update(dt, foot, full, breeze, grey, dark, [ox * c + oz * s, oy, oz * c - ox * s]);
                }
                // (Windows and lanterns no one sees to are lit by night.)
                const lit = me.light ?? (body.home.recipe.nightly ? (dark > 0.35 ? 1 : 0) : 1), up = body.lit + (lit - body.lit) * Math.min(1, dt * KINDLES);
                // (What shines is the brighter by day, or it would not be seen to.)
                const shone = up * BY_DAY ** (1 - Math.min(1, dark));
                if (Math.abs(shone - body.shone) > 0.004 * Math.max(0.1, body.shone)) { body.shone = shone; for (const n of body.glows) n.setShaderUniform('lit', shone); }
                if (Math.abs(up - body.lit) > 1e-4) {
                    body.lit = up;
                    for (const l of body.lights) l.node.intensity = l.full * up;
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
