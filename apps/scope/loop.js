// apps/scope/loop.js — a control loop tuned by where its poles are: the pair that
// says most of how it answers is dragged, and kp and ki are those that put it there
// (two unknowns for the two parts of 1 + C(s) G(s) = 0, dead time and all).
// The other poles go where they must, and are shown.

import { $, trackDrag } from '/lib/kit/dom.js';
import { firstOrder, margins, Pid, pid, simulate, tf, tunePid } from '/lib/signal/index.js';
import { deadTime } from '/lib/signal/systems.js';
import { sayInfo, stepInfo } from '/lib/signal/loop.js';
import { C } from '/lib/model/num/dense.js';
import { say, sayTime } from '/lib/signal/common.js';
import { axes, begin, INK, ticks } from './draw.js';

/** Plant, controller and what they do together. */
export class Loop {
    constructor() { this.low = -Infinity; this.high = Infinity; this.weight = 1; this.set([1], [1, 2, 1], 0.2).gains({ kp: 1.5, ki: 0.9, kd: 0.6 }); }
    /** gain(s) = num / den, highest power first, with dead time; begins tuned. */
    plant(num, den, delay = 0) { return this.set(num, den, delay).tune({}); }
    set(num, den, delay) {
        const G = tf(num, den);
        if (G.num.length > G.den.length || G.den.length < 2) throw new Error('a plant has at least one pole, and no more zeros than poles');
        if (!(delay >= 0)) throw new Error('dead time is no less than 0');
        this.num = num; this.den = den; this.delay = delay; this.G = G;
        const rates = G.poles.map((p) => Math.abs(p[0])).filter((v) => v > 1e-9);
        /** The plant's own pace, by which time is shown. */
        this.slow = rates.length ? 1 / Math.min(...rates) + delay : 10;
        return this;
    }
    /** By tunePid. */
    tune({ overshoot = 0.05, sensitivity = 1.6 }) {
        const t = tunePid(this.G, { delay: this.delay, overshoot, sensitivity, low: this.low, high: this.high, kind: this.G.den.length > 2 ? 'PID' : 'PI' });
        this.kp = t.kp; this.ki = t.ki; this.kd = t.kd; this.weight = t.weight; this.filter = Math.max(t.filter, 1e-6); this.tuned = t.text;
        return this.work();
    }
    /** Other gains. */
    gains({ kp = this.kp, ki = this.ki, kd = this.kd }) { if (kd !== this.kd) this.filter = Math.max(1e-6, 0.1 * Math.abs(kd / (kp || 1))); Object.assign(this, { kp, ki, kd, tuned: null }); return this.work(); }
    /** The gains that make s = re ± i im a pole of the closed loop. */
    pole(re, im) {
        const s = [re, Math.max(im, 1e-4 / this.slow)], e = C.exp([-s[0] * this.delay, -s[1] * this.delay]), g = C.mul(this.G.at(s), e), c = C.div([-1, 0], g), d = this.kd ? C.div(C.mul([this.kd, 0], s), [1 + this.filter * s[0], this.filter * s[1]]) : [0, 0], rest = C.sub(c, d), size = s[0] ** 2 + s[1] ** 2;
        // rest = kp + ki / s, whose imaginary part is -ki im / |s|².
        const ki = (-rest[1] * size) / s[1], kp = rest[0] - (ki * s[0]) / size;
        if (!Number.isFinite(kp) || !Number.isFinite(ki)) return this;
        this.kp = kp; this.ki = ki; this.tuned = null;
        return this.work(s);
    }
    get system() { return pid(this.kp, this.ki, this.kd, 1 / this.filter); }
    /** Poles, margins and the answer. `pair` is the pair just put in place, else the slowest that swings is taken. */
    work(pair = null) {
        const L = this.system.times(this.G);
        // Dead time as a ratio of polynomials, for the picture only; margins has it exactly.
        this.poles = (this.delay ? L.times(deadTime(this.delay, 3)) : L).feedback().poles;
        const swing = this.poles.filter((p) => p[1] > 1e-6 / this.slow).sort((a, b) => b[0] - a[0]), still = this.poles.filter((p) => Math.abs(p[1]) <= 1e-6 / this.slow).sort((a, b) => b[0] - a[0]);
        this.pair = pair || swing[0] || [still.length > 1 ? (still[0][0] + still[1][0]) / 2 : still[0][0], 1e-3 / this.slow];
        this.wrong = null;
        try { this.margins = margins(L, { delay: this.delay }); } catch (e) { if (!e.kind) throw e; this.margins = null; this.wrong = e.message; }
        this.stable = this.margins ? this.margins.stable : this.poles.every((p) => p[0] < 0);
        const end = 16 * this.slow, dt0 = end / 1600, late = this.delay > dt0 / 4 ? this.delay : 0, dt = late ? late / Math.ceil(late / dt0) : dt0, still0 = this.G.stable ? this.G.dcGain : 0, push = still0 ? 0.5 / still0 : 0;
        this.controller = (more = {}) => new Pid({ kp: this.kp, ki: this.ki, kd: this.kd, filter: this.filter, weight: this.weight, low: this.low, high: this.high, dt, ...more });
        this.run = simulate({ plant: this.G, controller: this.controller(), reference: 1, disturbance: (t) => (t >= end / 2 ? push : 0), end, dt, delay: late, low: this.low, high: this.high });
        // What is said of the step is of the half before the push.
        const k = Math.floor(this.run.t.length / 2), cut = (v) => v.subarray(0, k);
        this.info = k > 2 ? stepInfo(cut(this.run.t), cut(this.run.y[0]), cut(this.run.r[0]), cut(this.run.u[0]), { low: this.low, high: this.high }) : null;
        return this;
    }
    /** The plant nearest an answer in data: from identify's model, as a first order with dead time. */
    fromModel(model) { const f = firstOrder(model.system); this.plant([f.gain], [f.tau, 1], f.delay); this.found = f; return this; }
    /** What a stable loop does, as [name, value, what it means]. */
    get facts() {
        const { info: i, margins: m } = this;
        return [
            ...(i ? [['Rise', i.rise === null ? '–' : sayTime(i.rise), 'From 10 to 90% of a step'], ['Settling', i.settle === null ? '–' : sayTime(i.settle), 'Until it stays within 2%'], ['Overshoot', `${say(100 * i.overshoot, 2)}%`, 'Past what was asked for']] : []),
            ...(m ? [['Gain margin', m.gain === Infinity ? 'any' : `× ${say(m.gain)}`, 'What the gain can be multiplied by before it swings'], ['Phase margin', m.phase === Infinity ? 'any' : `${say(m.phase)}°`, m.phase === Infinity ? '' : `Room for ${sayTime(m.delay)} more of dead time`], ['Sensitivity', say(m.sensitivity), 'The most a disturbance is made larger']] : []),
            ...(i && i.limited > 0.005 ? [['Input at its limit', `${say(100 * i.limited, 2)}%`, 'Of the time']] : []),
        ];
    }
    get text() { return this.stable ? `${this.info ? sayInfo(this.info) : ''} ${this.margins ? this.margins.text.replace(/^Stable\. /, '') : this.wrong}` : `Not stable: ${this.margins ? this.margins.text.replace(/^Unstable: /, '') : this.wrong}`; }
    get code() { const n = (v) => +v.toPrecision(4), lim = (k, v) => (Number.isFinite(v) ? `, ${k}: ${n(v)}` : ''); return `new Pid({ kp: ${n(this.kp)}, ki: ${n(this.ki)}, kd: ${n(this.kd)}${this.kd ? `, filter: ${n(this.filter)}` : ''}${this.weight !== 1 ? `, weight: ${n(this.weight)}` : ''}${lim('low', this.low)}${lim('high', this.high)}, dt })`; }
}

/** The plane of poles and the answer in time. */
export class LoopView {
    constructor(plane, time, loop, changed) {
        this.plane = $(plane); this.time = $(time); this.loop = loop; this.changed = changed; this.reach = 1; this.wide();
        this.plane.addEventListener('mousedown', (e) => {
            const p = this.at(e), h = this.spot;
            if (e.button || Math.hypot(p.x - h.x, Math.min(Math.abs(p.y - h.y), Math.abs(p.y - h.y2))) > 16) return;
            e.preventDefault(); this.plane.focus();
            trackDrag((m) => { const q = this.at(m); this.go(...this.value(q)); }, () => { this.wide(); this.draw(); changed(true); });
        });
        this.plane.addEventListener('keydown', (e) => {
            const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
            if (!d) return;
            e.preventDefault();
            const step = 0.02 * this.reach, [re, im] = this.loop.pair;
            this.go(re + d[0] * step, Math.max(0, im + d[1] * step)); changed(true);
        });
    }
    go(re, im) { this.loop.pole(re, Math.abs(im)); this.draw(); this.changed(false); }
    /** How far is shown: twice as far as the pair lies, and the plant's slower poles. */
    wide() { this.reach = 2.2 * Math.max(C.abs(this.loop.pair), 0.5 / this.loop.slow); }
    at(e) { const r = this.plane.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    get frame() { const r = this.plane.getBoundingClientRect(), y1 = r.height - 18, k = y1 / 2 / this.reach; return { k, ox: r.width - 0.28 * (r.width - 52), oy: y1 / 2 }; }
    /** Where the pair is on the canvas; its other half is at y2. */
    get spot() { const { k, ox, oy } = this.frame, [re, im] = this.loop.pair; return { x: ox + re * k, y: oy - im * k, y2: oy + im * k }; }
    value({ x, y }) { const { k, ox, oy } = this.frame; return [(x - ox) / k, (oy - y) / k]; }
    draw() {
        const { loop } = this, P = begin(this.plane), { ctx, w, x0, y1 } = P, { k, ox, oy } = this.frame, X = (v) => ox + v * k, Y = (v) => oy - v * k;
        ctx.fillStyle = 'rgba(255, 133, 133, 0.08)'; ctx.fillRect(ox, 0, w - ox, y1);
        axes(P, ticks((x0 - ox) / k, (w - ox) / k, 5).map((v) => [X(v), say(v)]), ticks(-this.reach, this.reach, 5).map((v) => [Y(v), say(v)]));
        ctx.save(); ctx.beginPath(); ctx.rect(x0, 0, w - x0, y1); ctx.clip();
        // Along these a swing overshoots by a twentieth.
        ctx.strokeStyle = '#33415a'; ctx.setLineDash([4, 4]);
        const far = 4 * this.reach;
        for (const s of [1, -1]) { ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(X(-0.69 * far), Y(s * 0.724 * far)); ctx.stroke(); }
        ctx.setLineDash([]); ctx.strokeStyle = INK.text; ctx.beginPath(); ctx.moveTo(ox, 0); ctx.lineTo(ox, y1); ctx.stroke();
        const cross = (p, color, size) => { const x = X(p[0]), y = Y(p[1]); ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(x - size, y - size); ctx.lineTo(x + size, y + size); ctx.moveTo(x - size, y + size); ctx.lineTo(x + size, y - size); ctx.stroke(); };
        for (const p of loop.G.poles) cross(p, '#5a667a', 4);
        ctx.lineWidth = 2;
        for (const p of loop.poles) cross(p, p[0] < 0 ? INK.line : INK.bad, 5);
        const h = this.spot;
        ctx.strokeStyle = INK.over;
        for (const y of [h.y, h.y2]) { ctx.beginPath(); ctx.arc(h.x, y, 9, 0, 2 * Math.PI); ctx.stroke(); }
        ctx.lineWidth = 1; ctx.restore();
        this.drawTime();
    }
    drawTime() {
        const P = begin(this.time), { ctx, w, x0, y1 } = P, { t, y, u } = this.loop.run, end = 16 * this.loop.slow, span = (v, a, b) => { let lo = a, hi = b; for (const q of v) { if (q < lo) lo = q; if (q > hi) hi = q; } const top = Math.min(hi, 4), low = Math.max(lo, -3); return [low - 0.06 * (top - low), top + 0.06 * (top - low)]; }, X = (s) => x0 + (s / end) * (w - x0);
        const mid = 0.62 * y1, [lo, hi] = span(y[0], 0, 1.05);
        let a = 0, b = 0;
        for (const q of u[0]) { if (q < a) a = q; if (q > b) b = q; }
        const Y = (v) => mid - ((v - lo) / (hi - lo)) * mid, U = (v) => y1 - 3 - ((v - a) / (b - a || 1)) * (y1 - mid - 12);
        axes(P, ticks(0, end, 5).map((v) => [X(v), `${say(v)} s`]), [...ticks(lo, hi, 4).map((v) => [Y(v), say(v)]), ...[a, b].map((v) => [U(v), say(v)])]);
        ctx.save(); ctx.beginPath(); ctx.rect(x0, 0, w - x0, y1); ctx.clip();
        const line = (v, F, color) => { ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath(); for (let i = 0; i < t.length; i++) if (i) ctx.lineTo(X(t[i]), F(v[i])); else ctx.moveTo(X(t[i]), F(v[i])); ctx.stroke(); ctx.lineWidth = 1; };
        ctx.strokeStyle = INK.mark; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x0, Y(1)); ctx.lineTo(w, Y(1)); ctx.stroke(); ctx.setLineDash([]);
        line(y[0], Y, this.loop.stable ? INK.line : INK.bad); line(u[0], U, INK.over);
        ctx.fillStyle = INK.line; ctx.fillText('output', w - 52, 9); ctx.fillStyle = INK.over; ctx.fillText('input', w - 52, mid + 9);
        ctx.restore();
    }
}
