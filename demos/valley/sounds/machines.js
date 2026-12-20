// machines.js — what machines are heard by, by how they run now: an engine's
// loops at the revs next below its own and next above, idling and pulling, each
// played so much faster or slower that it is at them; its propeller, its tyres
// or iron rims on the ground; and what comes once, a gear going in or a
// landing. The loops of an engine are made when one like it is first there.
import { rehearse } from "/lib/nature/choir.js";
import { random } from "/lib/nature/noise.js";
import { wheelsOf } from "/app/world/wheels.js";

/** The revs an engine's loops are made at, from its idle to its most: as many as leaves none played much faster than it was made. */
export const stepsOf = ({ idle, redline }) => { const n = Math.max(2, Math.min(9, 1 + Math.ceil(Math.log(redline / idle) / Math.log(1.42)))); return Array.from({ length: n }, (_, i) => Math.round(idle * (redline / idle) ** (i / (n - 1)))); };
/** How loud each is by its fuel, close by and pulling hard, and how much of it is left when it only idles. */
const LOUD = { petrol: [1.1, 0.34], diesel: [1.2, 0.5], steam: [1.3, 0.4], electric: [0.4, 0.15], jet: [1.8, 0.45] };
/** The loads the loops are made at. */
const LOADS = [0.08, 1], ONCE = ['shift', 'start', 'thud', 'crash'], clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const keyOf = (works) => JSON.stringify([works.engine, works.prop ?? null]);
/** The propeller's revs: its engine's, geared down to what its tips bear. */
const propAt = ({ engine, prop }, rpm) => rpm * Math.min(1, (prop.rotor ? 1950 : 2900) / prop.r / engine.redline);

/**
 * The machines' sounds in `ctx`: { of(body, me) -> { key: { clip, near, gain, at, s, rate } }, the loops it is
 * heard by now; hit(body, me) -> [{ clip, gain }], what is heard of it once; ready: all asked for so far is made }.
 */
export function createMachines(ctx, singer) {
    const sets = new Map(), rnd = random(881);
    let all = null, made = Promise.resolve();
    const clip = (samples) => ctx.createClip(samples, 1);
    /** What `parts` (choir.js) come to, after what was asked for before them. */
    const make = (parts) => { const now = made.then(() => rehearse(ctx.sampleRate, parts, { singer, workers: 1 })); made = now.catch((e) => console.error(`a machine is not heard: ${e.message}`)); return now; };
    const under = () => {
        if (!all) { all = {}; make({ tyre: [['wheels', 1, { kind: 'tyre' }]], wood: [['wheels', 2, { kind: 'wood' }]], slide: [['wheels', 3, { kind: 'slide', seconds: 1.9 }]], ...Object.fromEntries(ONCE.map((k, i) => [k, [['clank', i + 1, k]]])) }).then((got) => { for (const [k, [samples]] of Object.entries(got)) all[k] = clip(samples); }, () => {}); }
        return all;
    };
    const setOf = (works) => {
        const key = keyOf(works);
        if (!sets.has(key)) {
            const { engine, prop } = works, set = { steps: stepsOf(engine), loops: null, prop: null, most: prop ? propAt(works, engine.redline) : 0 };
            sets.set(key, set);
            make({ loops: set.steps.flatMap((rpm) => LOADS.map((load) => ['engine', 5, { engine, rpm, load }])), ...(prop ? { prop: [['prop', 5, { ...prop, rpm: set.most * 0.7 }]] } : {}) }).then((got) => { set.loops = got.loops.map(clip); set.prop = got.prop ? clip(got.prop[0]) : null; }, () => {});
        }
        return sets.get(key);
    };
    const around = (body) => [body.at[0], body.at[1] + 0.6, body.at[2]];

    return {
        get ready() { return made; },
        /** What every machine is heard by is made now, so that the first of them is heard from its start. */
        begin() { under(); },
        of(body, me) {
            const found = {}, { recipe } = body.home, { works } = recipe, at = around(body), v = Math.abs(me.going ?? 0), { run } = body;
            const feet = recipe.beast || recipe.bird ? [] : body.feet ??= wheelsOf(recipe);
            if (works && run?.rpm && (me.now || run.still < 5)) {
                const set = setOf(works), { steps, loops } = set, { engine } = works;
                if (loops) {
                    let i = 0;
                    while (i < steps.length - 2 && run.rpm > steps[i + 1]) i++;
                    const t = clamp(Math.log(run.rpm / steps[i]) / Math.log(steps[i + 1] / steps[i]), 0, 1), [full, least] = LOUD[engine.fuel], high = run.rpm / engine.redline, gain = full * (least + (1 - least) * (0.35 * high + 0.65 * run.load * (0.45 + 0.55 * high))) * (0.8 + 0.5 * (1 - engine.muffled)) * Math.cbrt(clamp(engine.power / 80, 0.05, 12)), pulls = clamp(run.load, 0, 1);
                    for (const [k, a] of [[i, Math.cos(t * Math.PI / 2)], [i + 1, Math.sin(t * Math.PI / 2)]]) for (const [j, b] of [[0, Math.cos(pulls * Math.PI / 2)], [1, Math.sin(pulls * Math.PI / 2)]]) if (a * b > 0.02) found[`engine ${k} ${j}`] = { clip: loops[2 * k + j], near: 2.5, gain: gain * a * b, at, s: 0.05, rate: run.rpm / steps[k] };
                }
                if (set.prop) { const turns = propAt(works, run.rpm) / (0.7 * set.most), n = run.rpm / engine.redline; found.prop = { clip: set.prop, near: 4, gain: 1.5 * n ** 1.6 * clamp(works.prop.r, 0.3, 2), at, s: 0.08, rate: turns }; }
            }
            if (feet.length && v > 0.15 && !me.air && !me.off) {
                const parts = under(), tyred = recipe.tyred ?? works, key = tyred ? 'tyre' : 'wood', heavy = clamp(feet.reduce((a, f) => a + f.r, 0) / 1.3, 0.3, 2);
                if (parts[key]) found[key] = { clip: parts[key], near: 2, gain: (tyred ? 0.5 * (v / 14) ** 1.1 : 0.55 * (v / 3) ** 0.8) * heavy, at: [at[0], body.at[1], at[2]], s: 0.1, rate: tyred ? clamp(0.55 + v / 22, 0.5, 2) : clamp(2.6 * v / (4 * Math.PI * feet[0].r), 0.3, 2.2) };
                const slips = Math.max(Math.abs(me.slip ?? 0) / 2.5, me.skid ?? 0);
                if (parts.slide && slips > 0.15) found.slide = { clip: parts.slide, near: 2, gain: 0.8 * Math.min(1, slips), at: [at[0], body.at[1], at[2]], s: 0.08, rate: 0.85 + 0.02 * v };
            }
            return found;
        },
        hit(body, me) {
            const { recipe } = body.home, { run } = body, all = [], on = !!(run && (me.now || run.still < 5));
            if (recipe.beast || recipe.bird || !(recipe.works || (body.feet ??= wheelsOf(recipe)).length)) return all;
            const parts = under();
            if (recipe.works && on && !body.ran && run.rpm) { if (recipe.works.engine.fuel === 'petrol' || recipe.works.engine.fuel === 'diesel') all.push(['start', 0.8]); }
            body.ran = on;
            if (run && (run.gear ?? 1) !== (body.gear ?? run.gear ?? 1) && !recipe.works?.flies) all.push(['shift', 0.35]);
            body.gear = run?.gear;
            if (body.off && !me.off && body.fell < -1.6) all.push(['thud', Math.min(1.4, -0.18 * body.fell)]);
            body.off = !!me.off;
            body.fell = me.off ? me.fall ?? 0 : 0;
            // (Who drives it here is told of what it ran into until it has been heard.)
            if (me.struck > 1.5) all.push(['crash', Math.min(1.6, 0.14 * me.struck)]);
            delete me.struck;
            return all.filter(([k]) => parts[k]).map(([k, gain]) => ({ clip: parts[k], gain, rate: 0.93 + 0.14 * rnd(), at: around(body) }));
        },
    };
}
