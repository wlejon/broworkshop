// lib/strength/fatigue.js — loads that repeat: how many times a part bears them, and what
// share of its strength they use up.
//
//   study.fatigue({ cycles: 1e6 });                        // from no load to the whole of it and back
//   study.fatigue({ cycles: 1e6, from: -1, to: 1 });       // to and fro
//   study.fatigue({ blocks: [{ to: 1, cycles: 1e4 }, { from: 0.3, to: 0.6, cycles: 1e7 }] });
//
// At each place of the surface the stress goes between states. Half its change, as von Mises
// weighs it, is the swing; what it swings about counts where it pulls (Goodman, by the sum of
// the three pulls, as Sines has it), so that each cycle becomes one to and fro about nothing.
// A material bears 0.9 of its tensile strength a thousand times and its endurance stress, less
// for finish, size and certainty, as often as is said of it; between lies a straight line in
// logarithms. Steels bear what is under that for ever, unless other cycles go above it: then
// the line goes on, less steep (Haibach). Cycles of several kinds add up (Miner).

import { vonMises } from './stress.js';

/** What a finish leaves of the endurance stress, by the tensile strength in N/mm2 (Shigley, for steel). */
export const FINISH = { polished: () => 1, ground: (t) => 1.58 * t ** -0.085, machined: (t) => 4.51 * t ** -0.265, rolled: (t) => 57.7 * t ** -0.718, forged: (t) => 272 * t ** -0.995 };
/** The same by how many of a hundred are to live. */
export const SURVIVAL = [[0.5, 1], [0.9, 0.897], [0.95, 0.868], [0.99, 0.814], [0.999, 0.753], [0.9999, 0.702]];
/** And by how thick the wall is, in mm. */
const byThickness = (t) => (t < 7.5 ? 1 : t < 51 ? 1.24 * t ** -0.107 : 1.51 * Math.min(t, 254) ** -0.157);

const three = (v) => +v.toPrecision(3), count = (n) => (n >= 1e4 ? n.toExponential(1).replace('.0', '').replace('e+', 'e') : String(Math.round(n)));

/** The swing between two states of stress, and what it swings about where that pulls. */
function swing(p, q) {
    const half = [0, 0, 0, 0, 0, 0];
    let mean = 0;
    for (let k = 0; k < 6; k++) { half[k] = (q[k] - p[k]) / 2; if (k < 3) mean += (p[k] + q[k]) / 2; }
    return { amplitude: vonMises(half), mean: Math.max(0, mean) };
}
/** As one to and fro about nothing. */
const reversed = ({ amplitude: a, mean: m }, tensile, c = 1) => (a === 0 ? 0 : c * m >= tensile ? Infinity : (c * a) / (1 - (c * m) / tensile));
/** Of all pairs of states, the one that asks most. */
function hardest(states, tensile) {
    let best = { amplitude: 0, mean: 0 }, most = -1;
    for (let i = 0; i < states.length; i++) for (let j = i + 1; j < states.length; j++) { const s = swing(states[i], states[j]), r = reversed(s, tensile); if (r > most) { most = r; best = s; } }
    return best;
}

export class Fatigue {
    /**
     * `blocks`: [{ cycles, states: [{ stress (six numbers a corner of the surface), at(place) -> { stress }, by }] }],
     * `by` a factor on all of the state's stress.
     */
    constructor(walls, material, blocks, { finish = 'machined', survival = 0.99, notch = 2, target = 1.5, ...rest }) {
        for (const k in rest) throw new RangeError(`strength: fatigue has no option '${k}'; there are cycles, from, to, blocks, finish, survival, notch and target`);
        if (!(material.tensile > 0) || !material.endurance) throw new RangeError(`strength: no endurance is known of ${material.name}; give the material tensile and endurance: { stress, cycles, forever } from its data sheet`);
        if (!FINISH[finish]) throw new RangeError(`strength: a finish is ${Object.keys(FINISH).join(', ')}, not '${finish}'`);
        const sure = SURVIVAL.find(([s]) => s === survival);
        if (!sure) throw new RangeError(`strength: survival is ${SURVIVAL.map(([s]) => s).join(', ')}, not ${survival}`);
        if (!(notch >= 1)) throw new RangeError('strength: notch is 1 or more');
        const { tensile, endurance: e } = material, whole = blocks.reduce((s, b) => s + b.cycles, 0);
        Object.assign(this, { material, finish, survival, notch, target, wanted: whole, share: Math.min(1, FINISH[finish](tensile)) * sure[1] });
        // Which places to look at: the swings of all blocks as one that does the same harm.
        const slope = Math.log((0.9 * tensile) / (this.share * e.stress)) / Math.log(e.cycles / 1e3), n = walls.asked.length, harm = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            if (walls.skip && walls.skip(walls.at(i))) continue;
            let sum = 0;
            for (const b of blocks) { const r = reversed(hardest(b.states.map((s) => [0, 1, 2, 3, 4, 5].map((k) => s.by * s.stress[6 * i + k])), tensile), tensile); sum += (b.cycles / whole) * Math.min(r, 1e6) ** (1 / slope); }
            harm[i] = sum ** slope;
        }
        /** The places that tire first, the first first. */
        this.spots = Object.entries(walls.pick(harm)).flatMap(([k, list]) => list.map((i) => {
            const sharp = k === 'plain' ? null : k, wall = walls.wall(i);
            const swings = blocks.map((b) => hardest(b.states.map((s) => {
                const w = sharp && wall ? walls.wall(i, s) : null;
                return w ? w.mean.map((v, c) => notch * s.by * (v + w.bend[c])) : [0, 1, 2, 3, 4, 5].map((q) => s.by * s.stress[6 * i + q]);
            }), tensile));
            return { index: i, point: walls.at(i), where: walls.where(i), sharp, thickness: wall ? wall.thickness : null, swings, ...this.judge(swings, blocks, byThickness(Math.min(wall ? wall.thickness : Infinity, ...walls.f.sides))) };
        })).sort((p, q) => p.factor - q.factor);
        if (!this.spots.length) throw new RangeError('strength: the load does not change the stress, so nothing tires');
        const w = this.spots[0];
        /** By how much all loads could be larger, and the part still bear them as often as is wanted. */
        this.factor = w.factor;
        /** What share of its life the wanted cycles use up; over 1 it breaks before. */
        this.damage = w.damage;
        /** How many cycles it bears, in the mixture that was given; Infinity where it bears them for ever. */
        this.life = w.damage > 0 ? whole / w.damage : Infinity;
        this.first = w;
    }
    /** How often a place whose endurance is `size` of the usual bears a stress to and fro; `above` when other cycles go over the endurance. */
    often(stress, size, above) {
        const { tensile, endurance: e } = this.material, end = this.share * size * e.stress, top = 0.9 * tensile, slope = Math.log(top / end) / Math.log(e.cycles / 1e3);
        if (!(stress > 0)) return Infinity;
        if (stress >= end || !e.forever) return 1e3 * (top / stress) ** (1 / slope);
        return above ? e.cycles * (end / stress) ** (2 / slope - 1) : Infinity;
    }
    judge(swings, blocks, size) {
        const { tensile, endurance: e } = this.material, harm = (c) => { const r = swings.map((s) => reversed(s, tensile, c)), above = r.some((v) => v > this.share * size * e.stress); return r.reduce((d, v, i) => d + (v === Infinity ? Infinity : blocks[i].cycles / this.often(v, size, above)), 0); };
        let lo = 0, hi = 1;
        while (harm(hi) <= 1 && hi < 1e6) hi *= 2;
        for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (harm(m) <= 1) lo = m; else hi = m; }
        return { factor: lo, damage: harm(1), size };
    }
    get ok() { return this.factor >= this.target; }
    get text() {
        const { first: w, material: m, life } = this, most = w.swings.reduce((a, b) => (reversed(b, m.tensile) > reversed(a, m.tensile) ? b : a));
        const lines = [`${count(this.wanted)} cycles, ${this.finish}, ${100 * this.survival} of 100 parts to live: it bears the load ${three(this.factor)} times over, ${this.target} wanted.`];
        lines.push(`It tires first ${w.where}: the stress swings by ${three(most.amplitude)} N/mm2 either way${most.mean > 0 ? `, about a pull of ${three(most.mean)}` : ''}${w.sharp ? `, with ${this.notch} times the straightened stress taken for ${w.sharp === 'held' ? 'the edge of what is held' : 'an inner corner without a radius'}` : ''}.`);
        lines.push(life === Infinity ? 'It bears that for ever.' : life < 1e3 ? 'It breaks before a thousand cycles, where these numbers no longer hold.' : `It lasts some ${count(life)} cycles.`);
        return lines.join('\n');
    }
    toString() { return this.text; }
}

/** The blocks of { cycles, from, to } or { blocks }, for a stress that goes with the load. */
export function blocksOf(solver, { cycles, from = 0, to = 1, blocks, ...rest }) {
    if (blocks && cycles !== undefined) throw new RangeError('strength: fatigue takes cycles or blocks, not both');
    const list = blocks || [{ cycles, from, to }];
    if (!list.length || !list.every((b) => b.cycles > 0 && Number.isFinite(b.cycles))) throw new RangeError('strength: fatigue wants cycles, how often the load comes');
    return { rest, blocks: list.map((b) => ({ cycles: b.cycles, states: [b.from === undefined ? 0 : b.from, b.to === undefined ? 1 : b.to].map((by) => ({ by, stress: solver.surface.stress, at: (p) => solver.at(p) })) })) };
}
