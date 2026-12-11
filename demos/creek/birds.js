// birds.js — what flies over the creek (flocks.js): swallows hawking along the
// stream by day and buzzards in circles over the glen.
import { mix } from "/lib/nature/plumage.js";
import { createFlocks } from "/lib/nature/flocks.js";
import { smooth, middle, landAt } from "/app/land.js";

const INK = [0.01, 0.013, 0.026], SOOT = [0.02, 0.019, 0.02], RUST = [0.24, 0.05, 0.02], CREAM = [0.5, 0.42, 0.32];
const SWALLOW = {
    body: [[0.082, 0.001, 0.001, 0, INK, INK], [0.072, 0.0035, 0.003, 0.001, INK, SOOT], [0.064, 0.012, 0.011, 0.002, INK, RUST], [0.05, 0.0155, 0.0155, 0.002, INK, RUST], [0.035, 0.016, 0.016, 0, INK, INK], [0.015, 0.0185, 0.0185, -0.001, INK, CREAM], [-0.015, 0.0165, 0.0165, -0.001, INK, CREAM], [-0.045, 0.009, 0.009, 0, INK, CREAM], [-0.062, 0.002, 0.002, 0, INK, CREAM]],
    shoulder: 0.013, half: 0.165,
    lead: (t) => 0.034 + 0.016 * smooth(0, 0.35, t) - 0.1 * Math.max(0, t - 0.3) ** 1.35,
    trail: (t) => -0.022 + 0.004 * t - 0.04 * t ** 2 + 0.03 * t ** 6,
    upper: (t, k) => mix(INK, SOOT, smooth(0.35, 0.8, k)), under: (t, k) => mix([0.28, 0.23, 0.18], [0.045, 0.04, 0.042], Math.max(smooth(0.1, 0.5, k), smooth(0.35, 0.7, t))),
    tail: [-0.05, -0.145, 0.014, 0.62, INK, SOOT],
};
const UMBER = [0.065, 0.04, 0.024], STRAW = [0.2, 0.14, 0.085], PALE = [0.36, 0.3, 0.23], DARK = [0.035, 0.024, 0.018];
const BUZZARD = {
    body: [[0.27, 0.004, 0.004, -0.015, DARK, DARK], [0.25, 0.014, 0.016, -0.005, UMBER, UMBER], [0.215, 0.036, 0.038, 0, UMBER, STRAW], [0.17, 0.045, 0.047, 0, UMBER, UMBER], [0.08, 0.072, 0.07, -0.005, UMBER, UMBER], [-0.02, 0.07, 0.068, -0.005, UMBER, STRAW], [-0.13, 0.04, 0.04, 0, UMBER, STRAW], [-0.2, 0.012, 0.012, 0, UMBER, STRAW]],
    shoulder: 0.05, half: 0.62,
    lead: (t) => 0.12 + 0.055 * smooth(0, 0.42, t) - 0.24 * Math.max(0, t - 0.5) ** 2,
    // (Its tip is slotted: the five long feathers stand apart.)
    trail: (t) => -0.13 - 0.03 * Math.sin(t * 3) + (t > 0.72 ? 0.13 * smooth(0.72, 1, t) + 0.07 * (0.5 + 0.5 * Math.cos((t - 0.72) * 112)) : 0),
    upper: (t, k) => mix(UMBER, DARK, smooth(0.5, 0.9, k)),
    under: (t, k) => mix(k < 0.4 ? UMBER : mix(STRAW, PALE, smooth(0.2, 0.7, t)), DARK, Math.max(smooth(0.86, 1, k), smooth(0.8, 0.9, t))),
    tail: [-0.16, -0.36, 0.11, -0.12, UMBER, STRAW], spans: 40,
};

const KINDS = {
    swallow: {
        shape: SWALLOW, count: 7, speed: [8, 12], turn: 3.4, quick: 5, wrist: 0.06, gloss: 0.75, thin: 0.15, floor: 0.3, lean: 1.25, gone: 120,
        // (Here with the insects, and gone south with them.)
        when: ({ elevation, warm = 1 }) => elevation > 3 && warm > 0.4,
        next: (eye, rnd) => {
            // Low along the water, then up and round for another go.
            const z = eye[2] + (rnd() - 0.5) * 70, low = rnd() < 0.55, x = middle(z) + (rnd() - 0.5) * (low ? 1.6 : 15);
            return [x, low ? 0.32 + 0.5 * rnd() : Math.max(0, landAt(x, z)) + 2.5 + 9 * rnd(), z];
        },
        // Up and down the stream.
        home: (eye, rnd, going) => {
            if (going) return [middle(eye[2] + 190), 12, eye[2] + 190];
            const z = eye[2] + (rnd() < 0.5 ? -1 : 1) * (50 + 30 * rnd()), x = middle(z) + (rnd() - 0.5) * 12;
            return [x, Math.max(0, landAt(x, z)) + 3 + 8 * rnd(), z];
        },
        wings: (b, dt, rnd) => {
            // Some quick strokes and a glide, its hands back; always strokes to climb.
            b.bout -= dt;
            if (b.bout < 0) { b.stroking = !b.stroking; b.bout = b.stroking ? 0.5 + 0.9 * rnd() : 0.25 + 0.8 * rnd(); }
            const work = b.stroking || b.v[1] > 1.5 ? 1 : 0;
            b.work += (work - b.work) * Math.min(1, dt * 9);
            b.beat += dt * 2 * Math.PI * 7.5 * (0.35 + 0.65 * b.work);
            return [0.08 + 0.75 * b.work * Math.sin(b.beat), -0.06 + 0.5 * b.work * Math.sin(b.beat - 1.1), 0.75 - 0.5 * b.work, 2.5 * Math.min(1, b.hard)];
        },
    },
    buzzard: {
        shape: BUZZARD, count: 2, wrist: 0.28, gloss: 0.25, thin: 0.3, gone: 360,
        when: ({ elevation }) => elevation > 5,
        // One up the glen and one down it, in the sky between its sides; or away along it.
        round: (b, own, eye, going) => {
            const z = eye[2] + (own % 2 ? 1 : -1) * (going ? 460 : 150 + 30 * Math.sin(b.t * 0.011 + 2.4 * own));
            return [middle(z) + 24 * Math.sin(b.t * 0.017 + 1.3 + 2 * own), z];
        },
        wings: (b, dt, rnd) => {
            // Wings up in a shallow V, a few slow beats now and then.
            b.bout -= dt;
            if (b.bout < 0) { b.stroking = !b.stroking; b.bout = b.stroking ? 1.5 + 1.5 * rnd() : 9 + 16 * rnd(); }
            b.work += ((b.stroking ? 1 : 0) - b.work) * Math.min(1, dt * 3);
            b.beat += dt * 2 * Math.PI * 2.6;
            return [0.16 + 0.4 * b.work * Math.sin(b.beat), 0.06 + 0.3 * b.work * Math.sin(b.beat - 0.9), 0.06 + 0.1 * b.work, 0.1];
        },
    },
};

export const createBirds = (scene) => createFlocks(scene, landAt, KINDS);
