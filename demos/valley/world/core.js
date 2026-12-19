// core.js — the world as it goes on, in a Worker of its own (host.js makes it,
// with the rules written into the Worker's script). It holds the world's state
// and the land, has each rule go on with its part of it, and answers the host.
// It reads no clock and keeps no file: the time that has gone by is told it.
import { createLand, cellAt, cellUnder, MEADOW } from "/app/world/land.js";
import { wrongIn } from "/app/world/check.js";

/** s a moment is, and the longest time gone through moment by moment: more is passed over in slices. */
const MOMENT = 0.1, LIVED = 60, SLICE = 3600, SLICES = 720;
/** The hour a world begins at, and how much of its tale it keeps. */
const FIRST = 8 * 3600, TALE = 200;

/** Run the world by `rules`, { name: { begin, step, pass } }, as the host asks. */
export function start(rules) {
    let world = null, about = null;

    /** What a rule is given beside the world: the land, the visitor, the chance and the tale. */
    const aboutOf = (course) => {
        const land = createLand(course), n = MEADOW.across * MEADOW.along;
        // What each cell of the meadow can bear, by this course.
        const meadow = { ...MEADOW, can: new Float32Array(n), edge: new Float32Array(n), cellAt, cellUnder };
        for (let j = 0, q = 0; j < MEADOW.along; j++) for (let i = 0; i < MEADOW.across; i++, q++) {
            const [x, z] = cellAt(i, j);
            meadow.edge[q] = land.pastEdge(x, z);
            meadow.can[q] = meadow.edge[q] < 0 ? 0 : land.grassAt(x, z);
        }
        return {
            land, meadow,
            /** Where the visitor is, [x, z], or null while none is there. */
            visitor: null,
            /** The next of the world's chances, 0 to 1: the same world goes on the same way. */
            chance() {
                let t = world.chance = (world.chance + 0x6D2B79F5) >>> 0;
                t = Math.imul(t ^ (t >>> 15), t | 1);
                t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
                return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
            },
            /** Say in the world's tale what has come about. */
            tell(says) {
                world.tale.push({ time: world.time, says: String(says).slice(0, 200) });
                if (world.tale.length > TALE) world.tale.splice(0, world.tale.length - TALE);
            },
        };
    };

    /** Let s seconds go by: lived through, or if they are many passed over. */
    const go = (s) => {
        if (s <= LIVED) {
            for (let left = s; left > 1e-6; left -= MOMENT) {
                const dt = Math.min(MOMENT, left);
                world.time += dt;
                for (const rule of Object.values(rules)) rule.step(world, dt, about);
            }
            return;
        }
        about.visitor = null;
        const slice = Math.max(SLICE, s / SLICES);
        for (let left = s; left > 1e-6; left -= slice) {
            const dt = Math.min(slice, left);
            world.time += dt;
            for (const rule of Object.values(rules)) rule.pass(world, dt, about);
        }
    };

    const sound = () => { const wrong = wrongIn(world, about.meadow); if (wrong) throw new Error(wrong); };

    const asked = {
        /** Take up a world (null: begin one, by `seed`) on the land its course makes. */
        open({ state, course, seed }) {
            world = state ?? { time: FIRST, chance: seed >>> 0, tale: [] };
            about = aboutOf(course);
            for (const rule of Object.values(rules)) rule.begin(world, about);
            sound();
            return world;
        },
        /** Go on s seconds with the visitor at `visitor`. `whole` asks for all of the world, not only what moves. */
        go({ seconds, visitor, whole }) {
            about.visitor = visitor;
            go(seconds);
            sound();
            if (whole) return world;
            const { grass, tale, ...moving } = world;
            return moving;
        },
        /**
         * Try the rules on this world, which is spoilt by it: someone far off,
         * someone come close, and a week with nobody there.
         */
        trial() {
            const names = world.herd.each.map((d) => d.name).join(), on = (says) => {
                sound();
                if (world.herd.each.map((d) => d.name).join() !== names) throw new Error(`${says}, the deer were not the same deer`);
            };
            about.visitor = null;
            go(20);
            on('after a moment');
            about.visitor = [world.herd.each[0].x + 3, world.herd.each[0].z + 3];
            go(20);
            on('with someone by');
            go(7 * 86400);
            on('after a week');
            go(20);
            on('after a week and a moment');
            return true;
        },
    };

    onmessage = ({ data: { id, ask, ...more } }) => {
        try { postMessage({ id, got: asked[ask](more) }); }
        catch (e) { postMessage({ id, error: String(e?.stack || e) }); }
    };
    for (const [name, rule] of Object.entries(rules)) for (const part of ['begin', 'step', 'pass']) {
        if (typeof rule?.[part] !== 'function') throw new Error(`the rule ${name} has no ${part}(world, ...)`);
    }
    postMessage({ up: true });
}
