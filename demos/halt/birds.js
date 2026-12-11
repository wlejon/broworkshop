// birds.js — what flies at the halt (flocks.js): jackdaws, from field to
// field and round over the trees, by day and when it is dry.
import { mix } from "/lib/nature/plumage.js";
import { createFlocks } from "/lib/nature/flocks.js";
import { landAt, smooth } from "/app/land.js";

const COAL = [0.010, 0.010, 0.014], GLOSS = [0.016, 0.016, 0.028], GREY = [0.075, 0.077, 0.085];
const JACKDAW = {
    body: [[0.160, 0.002, 0.002, -0.006, COAL, COAL], [0.142, 0.008, 0.009, -0.002, COAL, COAL], [0.132, 0.017, 0.018, 0, COAL, COAL], [0.112, 0.024, 0.024, 0.002, COAL, COAL], [0.084, 0.026, 0.026, 0, GREY, COAL], [0.04, 0.038, 0.037, -0.003, GLOSS, COAL], [-0.02, 0.037, 0.035, -0.003, GLOSS, COAL], [-0.08, 0.021, 0.019, 0, COAL, COAL], [-0.12, 0.008, 0.007, 0, COAL, COAL]],
    shoulder: 0.027, half: 0.335,
    lead: (t) => 0.063 + 0.034 * smooth(0, 0.42, t) - 0.14 * Math.max(0, t - 0.48) ** 1.8,
    // (Fingered at the tip.)
    trail: (t) => -0.075 - 0.015 * Math.sin(t * 3) + (t > 0.7 ? 0.075 * smooth(0.7, 1, t) + 0.032 * (0.5 + 0.5 * Math.cos((t - 0.7) * 112)) : 0),
    upper: (t, k) => mix(GLOSS, COAL, smooth(0.3, 0.9, k)), under: (t, k) => mix(COAL, [0.022, 0.022, 0.026], smooth(0.4, 0.9, k)),
    tail: [-0.095, -0.22, 0.04, 0.10, COAL, COAL], spans: 36,
};

export function createBirds(scene) {
    // Where they are all making for, a while.
    let bound = [60, 40];
    return createFlocks(scene, landAt, {
        jackdaw: {
            shape: JACKDAW, count: 11, speed: [9, 12], turn: 1.5, quick: 3, wrist: 0.15, gloss: 0.6, thin: 0.1, floor: 5, lean: 0.9, steep: 0.4, gone: 260, bound: 5, near: 6,
            when: ({ elevation }) => elevation > 2,
            next: (eye, rnd) => {
                if (rnd() < 0.10) { const a = rnd() * 6.283, r = 30 + 90 * rnd(); bound = [r * Math.cos(a), r * Math.sin(a)]; }
                const x = bound[0] + (rnd() - 0.5) * 40, z = bound[1] + (rnd() - 0.5) * 40;
                return [x, landAt(x, z) + 12 + 12 * rnd(), z];
            },
            home: (eye, rnd, going) => [(going ? 300 : 190) + 30 * rnd(), 28 + 10 * rnd(), -150 + 40 * rnd()],
            wings: (b, dt, rnd) => {
                // Quick steady beats, and now and then a glide.
                b.bout -= dt;
                if (b.bout < 0) { b.stroking = !b.stroking; b.bout = b.stroking ? 2 + 4 * rnd() : 0.5 + 1.1 * rnd(); }
                b.work += ((b.stroking || b.v[1] > 1 ? 1 : 0) - b.work) * Math.min(1, dt * 4);
                b.beat += dt * 2 * Math.PI * 4.8 * (0.6 + 0.4 * b.work);
                return [0.12 + 0.55 * b.work * Math.sin(b.beat), 0.02 + 0.38 * b.work * Math.sin(b.beat - 1), 0.12 + 0.14 * b.work * (0.5 + 0.5 * Math.cos(b.beat)), 0.3];
            },
        },
    });
}
