// spread.js — how fast a flame creeps along a piece of wood on its own (no
// gas, no other fire), lit at one end: up a stick leaning 60°, down it,
// and along a log lying flat, in still air and in a breeze along it.
// Prints when each segment's flame took, and the mean rate.
//   bro-headless demos/bonfire demos/bonfire/tests/spread.js
import { stepWoodBatch, SEG_IN_STRIDE, SEG_GAS_STRIDE, SEG_OUT_STRIDE, FIRE_IN_STRIDE } from "/lib/fire/wood_sim.js";

const T0 = 290, N = 8;

function run(name, { dir, radius = 0.03, length = 0.64, from = 0, wind = [0, 0], up = 0, most = 240 }) {
    const segIn = new Float32Array(N * SEG_IN_STRIDE), segGas = new Float32Array(N * SEG_GAS_STRIDE), segOut = new Float32Array(N * SEG_OUT_STRIDE);
    const fireIn = new Float32Array(FIRE_IN_STRIDE);
    const each = length / N;
    const segs = Array.from({ length: N }, (_, i) => ({ Ts: T0, Tc: T0, char: 0, ash: 0, r: radius, torch: 0, torchFor: 0, flaming: false, took: null }));
    segs[from].torch = 50e3; segs[from].torchFor = 14;
    const dt = 1 / 20;
    for (let t = 0; t < most; t += dt) {
        for (let i = 0; i < N; i++) {
            const s = segs[i], o = i * SEG_IN_STRIDE, a = (i + 0.5) * each;
            segIn.set([dir[0] * a, 0.3 + dir[1] * a, dir[2] * a, s.Ts, s.Tc, s.char, s.ash, s.r, 0.08 / 0.75, 2 * Math.PI * s.r * each, s.torch, s.torchFor], o);
            let flags = (s.flaming ? 1 : 0) | 16;
            if (i > 0 && segs[i - 1].flaming) flags |= 4;
            if (i + 1 < N && segs[i + 1].flaming) flags |= 8;
            segIn[o + 12] = flags;
            segIn[o + 13] = 0;
            segGas.set([T0, 0, 1, up], i * SEG_GAS_STRIDE);
        }
        stepWoodBatch(dt, N, segIn, segGas, 0, fireIn, segOut, wind);
        for (let i = 0; i < N; i++) {
            const s = segs[i], o = i * SEG_OUT_STRIDE;
            s.Ts = segOut[o]; s.Tc = segOut[o + 1]; s.char = segOut[o + 2]; s.ash = segOut[o + 3]; s.r = segOut[o + 4]; s.torchFor = segOut[o + 8];
            s.flaming = segOut[o + 9] > 0.5;
            if (s.flaming && s.took === null) s.took = t;
        }
    }
    const took = segs.map((s) => s.took);
    const far = from === 0 ? N - 1 : 0;
    const reached = took.filter((v) => v !== null).length;
    const first = took[from], last = took[far];
    const rate = last !== null && first !== null ? (Math.abs(far - from) - 0) * each / Math.max(last - first, 1e-3) : null;
    console.log(`${name.padEnd(28)} ${took.map((v) => v === null ? '  -  ' : v.toFixed(0).padStart(5)).join(' ')}  ${reached}/${N} lit, ${rate === null ? `not across in ${most} s` : `${(rate * 1000).toFixed(1)} mm/s`}`);
}

const lean = [0, Math.sin(Math.PI / 3), Math.cos(Math.PI / 3)];
run('up a 60° stick, r 15 mm', { dir: lean, radius: 0.015, from: 0 });
run('down a 60° stick, r 15 mm', { dir: lean, radius: 0.015, from: N - 1 });
run('flat, r 15 mm', { dir: [1, 0, 0], radius: 0.015 });
run('flat, r 40 mm', { dir: [1, 0, 0], radius: 0.04 });
run('flat r 15, breeze with it', { dir: [1, 0, 0], radius: 0.015, wind: [2, 0] });
run('flat r 15, breeze against', { dir: [1, 0, 0], radius: 0.015, wind: [-2, 0] });
run('up a 60° stick, r 40 mm', { dir: lean, radius: 0.04, from: 0 });
run('down a 60° stick, r 40 mm', { dir: lean, radius: 0.04, from: N - 1 });
