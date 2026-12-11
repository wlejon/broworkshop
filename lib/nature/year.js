// year.js — the time of the year over a place, as day.js has the hour: how
// far on in it each thing is (leaf, colour, grass, flowers, snow, ice, warmth,
// the sun's height), told to the plants' hooks and the scene's snow.
import { smooth } from "/lib/nature/noise.js";

/** The seasons, and when in the year (0..4, round) each is at its fullest. */
export const SEASONS = { spring: 0, summer: 1, autumn: 2, winter: 3 };

// What is so when: [when, how much], straight from each to the next and from the last round to the first.
const WHEN = {
    // How many of their leaves the trees and bushes have.
    leaf: [[0, 0.62], [0.35, 1], [1.6, 1], [1.95, 0.93], [2.2, 0.6], [2.55, 0.06], [2.7, 0], [3.65, 0]],
    // How young the green is.
    fresh: [[0, 1], [0.55, 0.45], [1, 0], [3.5, 0], [3.8, 0.8]],
    // How far leaf and frond have turned (0.6: some trees gold, some green yet).
    turned: [[0, 0], [1.25, 0], [1.7, 0.5], [2, 0.85], [2.4, 1], [3.5, 1], [3.55, 0]],
    // How much of the grass is last year's: dead straw.
    dead: [[0, 0.42], [0.5, 0.05], [1, 0.1], [1.7, 0.4], [2, 0.58], [2.7, 0.95], [3.5, 1]],
    // How deep the snow lies at the place's level; below 0, how far up from there it starts (by RISE).
    snow: [[0, -0.75], [0.6, -2.5], [1.5, -2.5], [2, -1.35], [2.45, -0.5], [2.7, 0.35], [2.95, 1], [3.35, 1], [3.75, -0.15]],
    ice: [[2.6, 0], [2.95, 1], [3.3, 1], [3.65, 0]],
    // Whether what falls is snow.
    cold: [[2.4, 0], [2.6, 1], [3.5, 1], [3.7, 0]],
    // How many insects are about, and what hunts them.
    warm: [[0, 0.5], [0.6, 0.9], [1, 1], [1.6, 0.9], [2, 0.5], [2.4, 0], [3.7, 0]],
    // How high the sun goes, as a share of what day.js's SUN has.
    sun: [[0, 0.97], [1, 1.1], [2, 1], [3, 0.55], [3.3, 0.6]],
    // How long it is up by the clock: 0 a midwinter's day, 1 the whole of day.js's SUN.
    long: [[0, 0.72], [1, 1], [2, 0.45], [3, 0], [3.3, 0.05]],
    // How far the heather's bells are out.
    bells: [[0, 0], [0.5, 0], [1, 0.85], [1.4, 1], [2, 0.75], [2.4, 0.2], [2.7, 0]],
    // How many of the leaves that fell lie there yet, and how far gone those are.
    strewn: [[0, 0.5], [0.7, 0.08], [1.6, 0.08], [2, 0.8], [2.45, 1], [3.6, 0.8]],
    old: [[0, 0.7], [1.4, 0.7], [1.5, 0], [2.1, 0], [2.8, 0.5]],
};
/** How much deeper the snow lies for each metre up. */
const RISE = 0.012;

/** WHEN's `name` at `at` in the year. */
export function when(name, at) {
    const keys = WHEN[name], i = keys.findLastIndex(([t]) => t <= at), a = keys.at(i), b = keys[(i + 1) % keys.length];
    const from = i < 0 ? a[0] - 4 : a[0], to = b[0] + (b[0] <= from ? 4 : 0);
    return a[1] + (b[1] - a[1]) * (at - from) / (to - from);
}

/** Of `each` season's own, [spring, summer, autumn, winter], what is so at `at`. */
export function seasonal(each, at) {
    const i = Math.floor(at) % 4, f = at - Math.floor(at);
    return each[i] + (each[(i + 1) % 4] - each[i]) * f;
}

/** s a season takes to pass as the year runs on to another. */
const PASSES = 13;
/** How far the year runs on before the plants are told again, all at once: their shadows are drawn anew each time. */
const STEP = 0.02;

/**
 * The year over `scene`: apply(at) sets it (0..4), glideTo(at) lets it run on
 * there, update(dt) moving it. `plants` are the nodes whose hooks have a
 * `year`, `others` those that have none; what else a hook takes of it is its
 * node's `yearly(year)`, uniforms. `onTurn(year)` is called as it changes.
 */
export function createYear(scene, { plants, others, onTurn }) {
    const told = new Map();
    const tell = (node, uniforms) => {
        const was = told.get(node) ?? {};
        told.set(node, was);
        for (const [k, v] of Object.entries(uniforms)) if (String(v) !== was[k]) { was[k] = String(v); node.setShaderUniform(k, v); }
    };
    let left = 0, gone = 0, last = -1;
    const year = {
        at: SEASONS.autumn,
        /** The name of the season it is nearest. */
        get season() { return Object.keys(SEASONS)[Math.round(year.at) % 4]; },
        get gliding() { return left > 0; },
        /** How readily the trees let go of their leaves, 0 to 1. */
        falling: 0,
        apply(at) {
            year.at = ((at % 4) + 4) % 4;
            for (const name of Object.keys(WHEN)) year[name] = when(name, year.at);
            year.falling = smooth(0.3, 0.9, year.turned) * smooth(0, 0.04, year.leaf);
            if (left === 0 || Math.abs(year.at - last) >= STEP) {
                last = year.at;
                for (const node of plants) tell(node, { year: [year.fresh, year.turned, year.leaf, year.dead] });
                for (const node of [...plants, ...others]) if (node.yearly) tell(node, node.yearly(year));
            }
            scene.setSnow(year.snow, RISE);
            onTurn(year);
        },
        glideTo(at) { left = (((at - year.at) % 4) + 4) % 4; gone = 0; },
        update(dt) {
            if (left <= 0 || dt <= 0) return;
            // (It sets off and comes to rest gently.)
            gone += dt;
            const on = Math.min(left, dt / PASSES * Math.min(1, 0.1 + 0.4 * gone, 0.05 + 1.6 * Math.sqrt(left)));
            left = left - on < 1e-4 ? 0 : left - on;
            year.apply(year.at + on);
        },
    };
    return year;
}
