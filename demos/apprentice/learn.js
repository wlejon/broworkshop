// learn.js — the apprentice rule (apprentice.bk): recorded play packed for
// it, its knobs fitted to that play, and it compiled hard to play with.

import { knobFitter, anneal } from "/lib/fit.js";

export const KNOBS = ['LOW_HP', 'CROWD', 'KITE', 'ENGAGE', 'STRAFE', 'WALL'];

let source = null;
export async function loadRule() {
    if (!source) source = await (await fetch('/app/apprentice.bk')).text();
    return source;
}

export function compileRule(src) {
    const mod = bro.kernel.compile(src, { file: 'apprentice.bk', runtimeKnobs: true });
    const hand = {};
    for (const k of KNOBS) hand[k] = mod.knobs[k];
    return { src, mod, hand };
}

/** Recorded moments (arena.step results) as rows of 9 floats; idle moments (no foe) are left out. */
export function pack(rows) {
    const kept = rows.filter((r) => r.obs.foe);
    const out = new Float32Array(kept.length * 9);
    kept.forEach((r, i) => {
        const o = r.obs;
        out.set([o.hp, o.dist, o.crowd, o.dx, o.dz, o.wall[0], o.wall[1], r.move[0], r.move[1]], i * 9);
    });
    return { rows: out, n: kept.length };
}

/** Fits the knobs to packed play from the hand values; W annealed from soft to nearly hard. */
export function fitRule(rule, packed, { steps = 500, onStep } = {}) {
    const buf = bro.kernel.createBuffer(packed.rows);
    const fit = knobFitter(rule.mod, 'cell_loss', {
        LOW_HP: { value: rule.hand.LOW_HP, min: 0, max: 1 },
        CROWD: { value: rule.hand.CROWD, min: 0.5, max: 9, lr: 0.1 },
        KITE: { value: rule.hand.KITE, log: true },
        ENGAGE: { value: rule.hand.ENGAGE, log: true },
        STRAFE: { value: rule.hand.STRAFE, min: -1.5, max: 1.5 },
        WALL: { value: rule.hand.WALL, min: 0, max: 4 },
        W: { value: 1, fixed: true },
    }, { lr: 0.03 });
    for (let s = 1; s <= steps; s++) {
        fit.set({ W: anneal(1, 0.03, s, steps) });
        fit.step(packed.n, buf);
        if (onStep && s % 25 === 0) onStep(s, { ...fit.values });
    }
    const out = {};
    for (const k of KNOBS) out[k] = fit.values[k];
    return out;
}

/** The rule at `knobs`, hard, as an arena policy. */
export function rulePolicy(rule, knobs) {
    const steer = bro.kernel.compile(rule.src, { file: 'apprentice-play.bk', knobs: { ...knobs, W: 0 } }).fn('steer');
    return () => (o) => {
        if (!o.foe) return [0, 0];
        const m = steer.eval(o.hp, o.dist, o.crowd, o.dx, o.dz, o.wall[0], o.wall[1]);
        return [m[0], m[1]];
    };
}

/**
 * How closely a policy moves as recorded play did, in the very moments the
 * player was in: the mean squared difference of the moves (0 the same; 2 is
 * a unit move against no move at all twice over).
 */
export function moveError(policyFactory, packed) {
    const p = policyFactory();
    let e = 0;
    for (let i = 0; i < packed.n; i++) {
        const r = packed.rows.subarray(i * 9, i * 9 + 9);
        const o = { hp: r[0], dist: r[1], crowd: r[2], dx: r[3], dz: r[4], wall: [r[5], r[6]], foe: true };
        const m = p(o);
        e += (m[0] - r[7]) ** 2 + (m[1] - r[8]) ** 2;
    }
    return e / packed.n;
}
