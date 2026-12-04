// hunch.js — the topple hunch (rule.bk) as a model: scored against what
// bro.dynamics does, its knobs fitted to it through their gradients, and run
// backwards to find the throw that just tips a box. No DOM; main.js and the
// tests share it.

import { knobFitter, anneal } from "/lib/fit.js";

export const KNOBS = ['KICK', 'SPIN', 'SLIDE', 'LOW'];

let source = null;
export async function loadRule() {
    if (!source) source = await (await fetch('/app/rule.bk')).text();
    return source;
}

/** The rule compiled with runtime knobs: {mod, predict, hand (the knobs as written)}. */
export function compileRule(src) {
    const mod = bro.kernel.compile(src, { file: 'rule.bk', runtimeKnobs: true });
    const hand = {};
    for (const k of [...KNOBS, 'W']) hand[k] = mod.knobs[k];
    return { mod, predict: mod.kernel('predict'), hand };
}

/** The rule's truth for every scene of `data` at `knobs` (W 0: the hard rule). */
export function predictAll(rule, knobs, data) {
    rule.predict.setKnobs(knobs);
    return rule.predict.run(data.labels.length, data.xs);
}

/** Share of scenes the hard rule (W 0) gets right at `knobs`. */
export function accuracy(rule, knobs, data) {
    const p = predictAll(rule, { ...knobs, W: 0 }, data);
    let right = 0;
    for (let i = 0; i < p.length; i++) if ((p[i] > 0.5 ? 1 : 0) === data.labels[i]) right++;
    return right / p.length;
}

/**
 * Fits KICK, SPIN, SLIDE and LOW to `data` from the hand values, the
 * comparisons' width annealed from soft (0.5, about ±65%) to nearly hard.
 * onStep(step, knobs) every `every` steps. Returns the fitted knobs (W 0).
 */
export function fitRule(rule, data, { steps = 400, every = 20, onStep } = {}) {
    const n = data.labels.length;
    const xs = bro.kernel.createBuffer(data.xs), ys = bro.kernel.createBuffer(data.ys);
    const fit = knobFitter(rule.mod, 'cell_loss', {
        KICK: { value: rule.hand.KICK, log: true },
        SPIN: { value: rule.hand.SPIN, log: true },
        SLIDE: { value: rule.hand.SLIDE, log: true },
        LOW: { value: rule.hand.LOW, min: 0.05, max: 1 },
        W: { value: 0.5, fixed: true },
    }, { lr: 0.03 });
    for (let s = 1; s <= steps; s++) {
        fit.set({ W: anneal(0.5, 0.03, s, steps) });
        fit.step(n, xs, ys);
        if (onStep && (s % every === 0 || s === steps)) onStep(s, { ...fit.values });
    }
    return { ...fit.values, W: 0 };
}

/**
 * The ball speed at which the rule (at `knobs`) says `scene` is as likely to
 * tip as not: the speed is made a knob and fitted until the rule's log-odds
 * are 0. Returns {speed, p} (p: the hard rule's verdict just above and below,
 * as a check), or null when no speed in 0.1-200 m/s gets there (a low blow
 * on a slippery floor slides the box at any speed).
 */
export function aimSpeed(src, knobs, scene) {
    const aimSrc = src + `
@knob const SPEED: f32 = 5.0;
pub fn aim_loss(g: grid<1>, s: read_store<f32, 1>) -> f32 {
    let l: f32 = fuzzy::logit(tips(s[0], s[1], s[2], s[3], s[4], SPEED, s[6]));
    return l * l;
}
`;
    const mod = bro.kernel.compile(aimSrc, { file: 'aim.bk', runtimeKnobs: true });
    const fixed = {};
    for (const k of KNOBS) fixed[k] = { value: knobs[k], fixed: true };
    const fit = knobFitter(mod, 'aim_loss', {
        ...fixed,
        W: { value: 2, fixed: true },
        SPEED: { value: scene.vb, log: true, min: 0.1, max: 200, lr: 0.08 },
    });
    const s = new Float32Array([scene.w, scene.h, scene.m, scene.mu, scene.mb, scene.vb, scene.y]);
    // Soft at first (a width of 2: e-folds of energy), so a box far from
    // tipping still has a slope to climb; nearly hard at the end.
    for (let i = 0; i < 300; i++) {
        fit.set({ W: anneal(2, 0.01, i, 300) });
        fit.step(1, s);
    }
    const speed = fit.values.SPEED;
    // The hard rule just either side of it must disagree.
    const hard = bro.kernel.compile(src, { file: 'check.bk', knobs: { ...knobs, W: 0 } }).fn('tips');
    const at = (v) => hard.eval(scene.w, scene.h, scene.m, scene.mu, scene.mb, v, scene.y);
    const below = at(speed * 0.97), above = at(speed * 1.03);
    if (!(below < 0.5 && above > 0.5)) return null;
    return { speed, below, above };
}
