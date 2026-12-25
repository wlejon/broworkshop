// apps/robot/take.js: a motion that was worked out (work.js), to be played: where everything is at any time of it.

import { compose, GridMap } from '/lib/robot/index.js';
import { standing } from './cell.js';
import { mapFrom } from './work.js';

export class Take {
    /** `data` from work.js or pair.js, `arm` or `arms` and `before` (the things as they stood) where it is an arm's. `asked` is one that was only asked for: nothing is changed by it. */
    constructor(data, { arm = null, arms = null, before = [], asked = false } = {}) { Object.assign(this, data, { arm, arms: arms || (arm ? [arm] : []), before, asked, t: 0, playing: false, rate: data.duration > 90 ? 16 : 1 }); this.whole = data.kind === 'cart' && data.end.map ? mapFrom(data.end.map) : null; }
    /** Between which two steps a time is: [the first, the share of the second]. */
    step(t) { const x = Math.max(0, Math.min(this.count - 1, t / this.dt)), i = Math.min(this.count - 2, Math.floor(x)); return [i, x - i]; }
    /** The joints of an arm, or of two in one list. */
    joints(t = this.t) { const [i, u] = this.step(t), { n, q } = this; return Array.from({ length: n }, (_, j) => q[i * n + j] + u * (q[(i + 1) * n + j] - q[i * n + j])); }
    /** Those of arm k alone. */
    jointsOf(k, t = this.t) { const from = this.arms.slice(0, k).reduce((s, a) => s + a.n, 0); return this.joints(t).slice(from, from + this.arms[k].n); }
    /** The poses of all things: where they stood, in a hand, or where they were set down. */
    poses(t = this.t) {
        const out = this.before.map(standing);
        for (const c of this.carries) if (t >= c.from) out[c.thing] = t <= c.to ? compose(this.arms[c.arm || 0].fk(this.jointsOf(c.arm || 0, t)), c.grip) : standing(c.after);
        return out;
    }
    /** What is in the hand (of arm k), or -1. */
    holds(t = this.t, arm = 0) { const c = this.carries.find((k) => (k.arm || 0) === arm && t >= k.from && t <= k.to); return c ? c.thing : -1; }
    /** Where a cart is, or thinks it is: [x, y, heading]. */
    place(t = this.t, list = this.at) { const [i, u] = this.step(t), a = 3 * i, d = list[a + 5] - list[a + 2]; return [list[a] + u * (list[a + 3] - list[a]), list[a + 1] + u * (list[a + 4] - list[a + 1]), list[a + 2] + u * Math.atan2(Math.sin(d), Math.cos(d))]; }
    /** What of the map was known: a GridMap. */
    mapAt(t = this.t) {
        if (!this.since || !this.whole) return this.whole;
        const { cell, lo, w, h, odds } = this.whole, m = new GridMap({ cell, lo, size: [w * cell, h * cell] });
        for (let c = 0; c < odds.length; c++) if (this.since[c] <= t) m.odds[c] = odds[c];
        return m;
    }
    /** What it (arm k) is doing, in a few words. */
    mark(t = this.t, arm = 0) { let text = ''; for (const m of this.marks) if ((m.arm || 0) === arm && m.t <= t + 1e-9) text = m.text; return text; }
    /** Goes on by `dt` seconds of the clock. */
    go(dt) { if (!this.playing) return; this.t += dt * this.rate; if (this.t >= this.duration) { this.t = this.duration; this.playing = false; } }
    get ended() { return this.t >= this.duration; }
    /** The values as rows of text, for a spreadsheet. */
    csv() {
        const arm = this.kind !== 'cart', head = ['time', ...(arm ? this.arms.flatMap((a) => a.joints.map((j) => (this.arms.length > 1 ? `${a.name}, ${j.name}` : j.name))) : ['x', 'y', 'heading']), ...this.strips.flatMap((s) => s.lines.map((l) => `${s.title.split(',')[0]} ${l.name} (${s.unit})`))], out = [head.map((t) => `"${t.replace(/"/g, '""')}"`).join(',')];
        for (let i = 0; i < this.count; i++) out.push([i * this.dt, ...(arm ? this.joints(i * this.dt) : this.place(i * this.dt)), ...this.strips.flatMap((s) => s.values.map((v) => v[i]))].map((v) => +v.toPrecision(7)).join(','));
        return `${out.join('\n')}\n`;
    }
}
