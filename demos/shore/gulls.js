// gulls.js — herring gulls about the cove by day (flocks.js): they glide the
// length of the surf and up along the cliffs, with a few slow beats between.
import { mix } from "/lib/nature/plumage.js";
import { createFlocks } from "/lib/nature/flocks.js";
import { smooth, landAt } from "/app/land.js";

const WHITE = [0.66, 0.66, 0.65], PEARL = [0.17, 0.19, 0.215], BLACK = [0.02, 0.02, 0.022], BILL = [0.62, 0.36, 0.04], SHADE = [0.5, 0.51, 0.52];
const GULL = {
    body: [[0.31, 0.003, 0.005, -0.008, BILL, BILL], [0.29, 0.009, 0.014, -0.004, BILL, BILL], [0.262, 0.016, 0.02, 0, BILL, BILL], [0.25, 0.03, 0.031, 0.003, WHITE, WHITE], [0.21, 0.044, 0.045, 0.006, WHITE, WHITE], [0.16, 0.05, 0.05, 0, WHITE, WHITE], [0.09, 0.07, 0.07, -0.006, PEARL, WHITE], [0, 0.074, 0.072, -0.008, PEARL, WHITE], [-0.1, 0.052, 0.05, -0.002, PEARL, WHITE], [-0.18, 0.026, 0.024, 0.004, WHITE, WHITE], [-0.24, 0.008, 0.008, 0.006, WHITE, WHITE]],
    shoulder: 0.05, half: 0.7,
    // (Long in the arm, its hand swept back to a point.)
    lead: (t) => 0.085 + 0.075 * smooth(0, 0.42, t) - 0.46 * Math.max(0, t - 0.42) ** 1.5,
    trail: (t) => -0.085 + 0.02 * smooth(0.1, 0.45, t) - 0.21 * Math.max(0, t - 0.5) ** 1.35 + 0.03 * smooth(0.9, 1, t),
    upper: (t, k) => (t > 0.8 ? (t > 0.95 && t < 0.985 ? WHITE : BLACK) : mix(PEARL, WHITE, Math.max(smooth(0.82, 0.95, k), smooth(0.15, 0.02, k) * 0.6))),
    under: (t, k) => (t > 0.86 ? (t > 0.95 && t < 0.985 ? WHITE : BLACK) : mix(WHITE, SHADE, smooth(0.4, 0.8, k) * (0.4 + 0.6 * t))),
    tail: [-0.2, -0.35, 0.07, -0.1, WHITE, WHITE], eye: [0.036, 0.014, 0.232, 0.0052], spans: 36,
};

const KINDS = {
    gull: {
        shape: GULL, count: 7, speed: [6.5, 10.5], turn: 0.75, quick: 1.4, wrist: 0.33, gloss: 0.2, thin: 0.45, floor: 2.6, lean: 0.95, steep: 0.22, near: 8, bound: 5, gone: 260,
        when: ({ elevation }) => elevation > 0,
        next: (eye, rnd) => {
            const x = Math.max(-115, Math.min(95, eye[0] + (rnd() - 0.5) * 130)), over = rnd();
            // Most along the surf; some up over the heads; some far out.
            const z = over < 0.55 ? -22 + 26 * rnd() : over < 0.8 ? -70 + 50 * rnd() : -110 + 40 * rnd();
            return [x, Math.max(0, landAt(x, z)) + 3.5 + 15 * rnd() ** 1.6, z];
        },
        // Off along the cliffs, where they roost.
        home: (eye, rnd) => [rnd() < 0.5 ? -290 : 270, 24 + 8 * rnd(), -75 - 25 * rnd()],
        wings: (b, dt, rnd) => {
            b.bout -= dt;
            if (b.bout < 0) { b.stroking = !b.stroking; b.bout = b.stroking ? 1.2 + 2.2 * rnd() : 4 + 9 * rnd(); }
            const work = b.stroking || b.v[1] > 1.2 ? 1 : 0;
            b.work += (work - b.work) * Math.min(1, dt * 2.5);
            b.beat += dt * 2 * Math.PI * 2.7;
            // Arms up and hands down, the bow a gull glides on.
            return [0.2 + 0.4 * b.work * Math.sin(b.beat), -0.3 + 0.1 * b.work + 0.4 * b.work * Math.sin(b.beat - 1), 0.14 + 0.1 * b.work, 0.15 + Math.min(1, b.hard)];
        },
    },
};

export const createGulls = (scene) => createFlocks(scene, landAt, KINDS);
