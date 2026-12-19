// sketches.js — what is being made, seen before it is there: motes of light
// gather where somebody who was asked for something thinks of it, and then each
// thing stands at its place as far as it has been written (server/sketch.js),
// till the thing itself comes. Nothing of it is solid, and nothing of it is in
// the world.

/** The thing `id` goes by this among the things shown while it is a sketch; no thing is called so. */
const nameOf = (id) => `~${id}`;
/** Motes a second, and how bright one is in the sun and in the dark, as the scene's lights go (shaders/stuff.bk's glow is 900). */
const MOTES = 60, BRIGHT = [45000, 450];

/** Sketches among `things` (things.js), in place of those of `host`'s world that are made anew; none are `seen` if not. */
export function createSketches(scene, things, host, seen = true) {
    const drawn = new Map(), motes = scene.createParticles3D({
        name: 'motes', maxParticles: 400, rate: 0, blend: 'additive', lifetime: { min: 1.4, max: 2.6 }, size: { start: 0.055, end: 0.015 },
        color: { start: [1, 0.8, 0.42, 1], end: [1, 0.55, 0.2, 0] }, gravity: [0, 0.1, 0], drag: 0.6, softness: 0.05, shape: { type: 'point' },
    });
    let number = 0, place = null, turn = 0, due = 0;
    const drop = (id) => { drawn.delete(id); things.hide(nameOf(id)); };
    const sketches = {
        /** Whether `id`, of those shown, is a sketch. */
        has: (id) => id[0] === '~',
        /** Motes gather at [x, y, z]; null, they go. */
        gather(at) { place = seen ? at : null; },
        /** `dt` s go by, and it is `dark`, 0..1: the motes rise round their place and draw in over it. */
        update(dt, dark) {
            if (!place) return;
            const bright = BRIGHT[0] * (BRIGHT[1] / BRIGHT[0]) ** dark;
            for (due = Math.min(8, due + MOTES * dt); due >= 1; due--) {
                turn += 2.4;
                const r = 0.35 + 0.95 * Math.random(), s = Math.sin(turn), c = Math.cos(turn);
                motes.emit({ count: 1, position: [place[0] + r * s, place[1] + 0.1 + 0.5 * Math.random(), place[2] + r * c], direction: [0.7 * c - 0.5 * s, 0.9, -0.7 * s - 0.5 * c], spread: 20, speed: 0.75, tint: [bright, bright, bright, 1] });
            }
        },
        /** { id, recipe, x, y, z, yaw }: a thing as far as it has come. */
        show(now) {
            if (!seen) return;
            const was = drawn.get(now.id);
            drawn.set(now.id, { ...now, over: was ? was.over : host.things[now.id]?.made });
            things.show({ ...now, id: nameOf(now.id), made: ++number, sketch: true }).then(() => { if (drawn.has(now.id)) sketches.gather(null); }).catch((e) => console.error('valley: a sketch', e));
        },
        /** The ids of those whose things have come. */
        get come() { return [...drawn.values()].filter(({ id, over }) => host.things[id]?.made !== over).map(({ id }) => id); },
        drop,
        /** There is nothing more being made. */
        clear() { sketches.gather(null); for (const id of [...drawn.keys()]) drop(id); },
        /** `states`, of the things of the world, with the sketches': what is made anew gives way to its sketch. */
        among(states) {
            if (!drawn.size) return states;
            const all = { ...states };
            for (const { id, x, y, z, yaw } of drawn.values()) {
                all[nameOf(id)] = { x, y, z, yaw, light: 1 };
                if (all[id] && things.shown.get(nameOf(id))?.body) all[id] = { ...all[id], shown: false };
            }
            return all;
        },
    };
    return sketches;
}
