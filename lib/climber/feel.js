// lib/climber/feel.js — what the units' deeds look and sound like beyond the deed itself: a
// pane broken out showers its glass (shards that tumble, bounce and lie where they land,
// on the floor inside or the street) with a crack and a tinkle; a ram or a hard landing
// thuds and crunches and shakes the camera; a walker's feet clank and thump down and a
// scout's tick; a launch whooshes. Sounds are SynthGraph voices placed where they happen,
// heard from the camera.
//
// createFeel(scene, { cam, raycast }) -> { on(type, info), update(dt) }
//   on       units.js's events ('pane', 'dent', 'land', 'impact', 'plant', 'jump', 'ram')
//   update   each frame: the shards stepped and drawn, the listener moved to the camera

import { add, sub, scale, madd, dot, cross, len, norm } from "./vec.js";

const SHARDS = 768;
const GLASS = [0.62, 0.74, 0.8];

// The voices, each a fresh variation per trigger (SynthGraph's jitter).
const SOUNDS = {
    // A pane: the crack, the glass ringing as it breaks up, and the bits landing after.
    glass: {
        layers: {
            crack: { nodes: {
                cn: { type: 'noise', color: 'white', gain: 'ce' },
                ce: { type: 'env', attack: 0.0005, decay: { value: 0.07, jitter: 0.3 }, sustain: 0, release: 0.02 },
                chp: { type: 'filter', mode: 'highpass', input: 'cn', cutoff: { value: 2600, jitter: 0.2 }, q: 0.8 },
            }, output: 'chp' },
            ring: { offset: 0.004, gain: 0.55, nodes: {
                rk: { type: 'impulses', shape: 'impulse', rate: { value: 55, jitter: 0.3 }, jitter: 0.9, ampJitter: 0.8, gain: 'rke' },
                rke: { type: 'env', attack: 0.001, decay: { value: 0.5, jitter: 0.3 }, sustain: 0, release: 0.05 },
                rr: { type: 'resonator', input: 'rk', freq: { value: 3300, jitter: 0.2 }, modes: [
                    { ratio: 1, decay: 0.14, gain: 0.5 }, { ratio: 2.32, decay: 0.1, gain: 0.35 },
                    { ratio: 4.1, decay: 0.07, gain: 0.25 }, { ratio: 5.93, decay: 0.05, gain: 0.2 }] },
            }, output: 'rr' },
            fall: { offset: { value: 0.32, jitter: 0.25 }, gain: 0.35, nodes: {
                fk: { type: 'impulses', shape: 'impulse', rate: { value: 18, jitter: 0.4 }, jitter: 1, ampJitter: 0.9, gain: 'fke' },
                fke: { type: 'env', attack: 0.01, decay: { value: 0.9, jitter: 0.3 }, sustain: 0, release: 0.1 },
                fr: { type: 'resonator', input: 'fk', freq: { value: 2500, jitter: 0.25 }, modes: [
                    { ratio: 1, decay: 0.08, gain: 0.5 }, { ratio: 2.7, decay: 0.05, gain: 0.3 }, { ratio: 4.4, decay: 0.04, gain: 0.2 }] },
            }, output: 'fr' },
        },
    },
    // A blow on a building: a low body that drops, a crunch of masonry, rubble trickling.
    thud: {
        layers: {
            body: { nodes: {
                bo: { type: 'osc', wave: 'sine', freq: 'bsw', gain: 'be' },
                bsw: { type: 'sweep', from: { value: 120, jitter: 0.15 }, to: 36, time: 0.28, curve: 'exp' },
                be: { type: 'env', attack: 0.002, decay: { value: 0.5, jitter: 0.2 }, sustain: 0, release: 0.05 },
                bsh: { type: 'shaper', mode: 'tanh', input: 'bo', drive: 1.8 },
            }, output: 'bsh' },
            crunch: { gain: 0.8, nodes: {
                cn: { type: 'noise', color: 'brown' },
                csw: { type: 'sweep', from: { value: 1100, jitter: 0.2 }, to: 180, time: 0.35, curve: 'exp' },
                cbp: { type: 'filter', mode: 'bandpass', input: 'cn', cutoff: 'csw', q: 0.9, gain: 'ce' },
                ce: { type: 'env', attack: 0.001, decay: { value: 0.4, jitter: 0.3 }, sustain: 0, release: 0.05 },
                csh: { type: 'shaper', mode: 'tanh', input: 'cbp', drive: 2.2 },
            }, output: 'csh' },
            rubble: { offset: 0.05, gain: 0.3, nodes: {
                rk: { type: 'impulses', shape: 'impulse', rate: { value: 26, jitter: 0.3 }, jitter: 1, ampJitter: 0.9, gain: 'rke' },
                rke: { type: 'env', attack: 0.01, decay: { value: 0.8, jitter: 0.3 }, sustain: 0, release: 0.1 },
                rr: { type: 'resonator', input: 'rk', freq: { value: 650, jitter: 0.3 }, modes: [
                    { ratio: 1, decay: 0.05, gain: 0.5 }, { ratio: 1.9, decay: 0.04, gain: 0.35 }, { ratio: 3.3, decay: 0.03, gain: 0.25 }] },
            }, output: 'rr' },
        },
    },
    // A walker's foot: a low thump and the clank of its steel.
    stomp: {
        layers: {
            body: { nodes: {
                bo: { type: 'osc', wave: 'sine', freq: 'bsw', gain: 'be' },
                bsw: { type: 'sweep', from: { value: 75, jitter: 0.12 }, to: 34, time: 0.14, curve: 'exp' },
                be: { type: 'env', attack: 0.002, decay: { value: 0.22, jitter: 0.2 }, sustain: 0, release: 0.03 },
            }, output: 'bo' },
            grit: { gain: 0.35, nodes: {
                gn: { type: 'noise', color: 'brown' },
                glp: { type: 'filter', mode: 'lowpass', input: 'gn', cutoff: { value: 500, jitter: 0.3 }, q: 0.7, gain: 'ge' },
                ge: { type: 'env', attack: 0.001, decay: { value: 0.09, jitter: 0.3 }, sustain: 0, release: 0.02 },
            }, output: 'glp' },
            clank: { offset: 0.004, gain: 0.18, nodes: {
                kk: { type: 'impulses', shape: 'impulse', rate: 0 },
                kr: { type: 'resonator', input: 'kk', freq: { value: 430, jitter: 0.08 }, modes: [
                    { ratio: 1, decay: 0.3, gain: 0.4 }, { ratio: 2.76, decay: 0.18, gain: 0.25 }, { ratio: 5.4, decay: 0.1, gain: 0.12 }] },
            }, output: 'kr' },
        },
    },
    // A scout's foot: a light tick.
    tick: {
        layers: {
            tap: { nodes: {
                tn: { type: 'noise', color: 'white', gain: 'te' },
                te: { type: 'env', attack: 0.0005, decay: { value: 0.025, jitter: 0.3 }, sustain: 0, release: 0.01 },
                tbp: { type: 'filter', mode: 'bandpass', input: 'tn', cutoff: { value: 2400, jitter: 0.25 }, q: 1.4 },
            }, output: 'tbp' },
            ring: { gain: 0.15, nodes: {
                rk: { type: 'impulses', shape: 'impulse', rate: 0 },
                rr: { type: 'resonator', input: 'rk', freq: { value: 1700, jitter: 0.1 }, modes: [{ ratio: 1, decay: 0.05, gain: 0.5 }, { ratio: 2.4, decay: 0.03, gain: 0.3 }] },
            }, output: 'rr' },
        },
    },
    // A launch: air through the thrusters.
    whoosh: {
        nodes: {
            n: { type: 'noise', color: 'pink' },
            sw: { type: 'sweep', from: { value: 350, jitter: 0.2 }, to: { value: 1500, jitter: 0.2 }, time: 0.3, curve: 'exp' },
            bp: { type: 'filter', mode: 'bandpass', input: 'n', cutoff: 'sw', q: 0.8, gain: 'e' },
            e: { type: 'env', attack: 0.02, decay: { value: 0.4, jitter: 0.2 }, sustain: 0, release: 0.05 },
        },
        output: 'bp',
    },
};

export function createFeel(scene, { cam, raycast = null } = {}) {
    // --- sound --------------------------------------------------------------------------------
    let ctx = null;
    const graphs = {};
    try {
        ctx = new AudioContext();
        for (const [k, d] of Object.entries(SOUNDS)) graphs[k] = new SynthGraph(d);
    } catch (e) {
        console.warn('feel: no sound (' + (e.message ?? e) + ')');
        ctx = null;
    }
    const play = (name, position, gain = 1) => {
        if (!ctx || !(gain > 0.01)) return;
        try { ctx.playSynth(graphs[name], { position, gain: Math.min(4, gain) }); } catch { /* a voice refused: nothing heard */ }
    };

    // --- glass shards ---------------------------------------------------------------------------
    // Each: where it is, how it goes, its spin (an axis and rate), its two sides, how long it has.
    const shards = [];
    const rows = new Float32Array(SHARDS * 16);
    const node = scene.createInstancedMesh({
        name: 'glass_shards', mesh: Mesh.box(0.5, 0.5, 0.5), capacity: SHARDS, instances: new Float32Array(0),
        color: GLASS, metallic: 0, roughness: 0.04, castsShadow: false, receivesShadow: true,
    });
    const R = () => Math.random() * 2 - 1;

    function shower(pane, dir) {
        const up = [0, 1, 0], inward = pane.inward;
        const across = norm(cross(up, inward));
        const h = pane.half ?? [0.6, 0.8, 0.1];
        // (The pane's breadth along the face: the wider of its frame's two level halves; its
        // thickness the narrower.)
        const hw = Math.max(h[0], h[2]), hh = h[1];
        const count = Math.min(90, Math.max(30, Math.round(hw * hh * 60)));
        for (let i = 0; i < count; i++) {
            if (shards.length >= SHARDS) shards.shift();
            const p = madd(madd(pane.at, across, R() * hw), up, R() * hh);
            // (Most go in with the blow; some fall out of the frame to the street.)
            const out = Math.random() < 0.3;
            const sp = out ? 0.5 + Math.random() * 2 : 2 + Math.random() * 4.5;
            let v = scale(out ? scale(inward, -1) : inward, sp);
            if (dir) v = madd(v, dir, out ? 0 : 1.5);
            v = add(v, [R() * 1.2, Math.random() * 1.5, R() * 1.2]);
            // Where it comes down: the floor under where it is headed (or the street).
            let floor = p[1] - 40;
            if (raycast) {
                const ahead = madd(p, v, 0.35);
                const hit = raycast([ahead[0], p[1] + 0.2, ahead[2]], [0, -1, 0], 60);
                if (hit) floor = hit.point[1];
            }
            const s = 0.04 + Math.random() * Math.random() * 0.22;
            shards.push({
                p, v, floor,
                q: [R(), R(), R(), R()].map((x, _, a) => x / Math.hypot(...a)),
                w: scale(norm([R(), R(), R()]), 6 + Math.random() * 14),
                sx: s * (0.6 + Math.random() * 0.8), sy: s * (0.6 + Math.random() * 0.8),
                life: 6 + Math.random() * 6, rest: false,
            });
        }
    }

    function stepShards(dt) {
        if (!shards.length && !node.__drawn) return;
        let n = 0;
        for (let i = shards.length - 1; i >= 0; i--) {
            const S = shards[i];
            S.life -= dt;
            if (S.life <= 0) { shards.splice(i, 1); continue; }
            if (!S.rest) {
                S.v[1] -= 9.81 * dt;
                const drag = 1 - Math.min(1, 0.4 * dt);
                S.v = scale(S.v, drag);
                S.p = madd(S.p, S.v, dt);
                if (S.p[1] < S.floor + 0.004) {
                    S.p[1] = S.floor + 0.004;
                    // (A bounce: most of its fall lost, much of its slide, its spin slowed.)
                    S.v = [S.v[0] * 0.45, -S.v[1] * 0.22, S.v[2] * 0.45];
                    S.w = scale(S.w, 0.5);
                    if (len(S.v) < 0.35) {
                        S.rest = true;
                        // (Lying flat, turned only about up.)
                        const a = Math.random() * Math.PI;
                        S.q = [0, Math.sin(a), 0, Math.cos(a)];
                    }
                }
                const wl = len(S.w), a = wl * dt;
                if (a > 1e-6) {
                    const k = Math.sin(a / 2) / wl, dq = [S.w[0] * k, S.w[1] * k, S.w[2] * k, Math.cos(a / 2)];
                    const q = S.q;
                    S.q = [
                        dq[3] * q[0] + dq[0] * q[3] + dq[1] * q[2] - dq[2] * q[1],
                        dq[3] * q[1] - dq[0] * q[2] + dq[1] * q[3] + dq[2] * q[0],
                        dq[3] * q[2] + dq[0] * q[1] - dq[1] * q[0] + dq[2] * q[3],
                        dq[3] * q[3] - dq[0] * q[0] - dq[1] * q[1] - dq[2] * q[2],
                    ];
                }
            }
            // Its row: the rotation scaled to its size (a thin plate), shrinking away at the end.
            const fade = Math.min(1, S.life / 0.6);
            const [x, y, z, w] = S.q;
            const sx = S.sx * fade, sy = 0.006, sz = S.sy * fade;
            const o = n * 16;
            rows[o] = (1 - 2 * (y * y + z * z)) * sx; rows[o + 1] = 2 * (x * y - z * w) * sy; rows[o + 2] = 2 * (x * z + y * w) * sz; rows[o + 3] = S.p[0];
            rows[o + 4] = 2 * (x * y + z * w) * sx; rows[o + 5] = (1 - 2 * (x * x + z * z)) * sy; rows[o + 6] = 2 * (y * z - x * w) * sz; rows[o + 7] = S.p[1];
            rows[o + 8] = 2 * (x * z - y * w) * sx; rows[o + 9] = 2 * (y * z + x * w) * sy; rows[o + 10] = (1 - 2 * (x * x + y * y)) * sz; rows[o + 11] = S.p[2];
            rows[o + 12] = 1; rows[o + 13] = 1; rows[o + 14] = 1; rows[o + 15] = 1;
            n++;
        }
        node.setInstances(rows.subarray(0, n * 16));
        node.__drawn = n > 0;
    }

    // --- the events ---------------------------------------------------------------------------
    // How near the camera something is, as a share of `range` (1 at the camera, 0 past it).
    const near = (p, range) => (cam?.state?.eye ? Math.max(0, 1 - len(sub(p, cam.state.eye)) / range) : 1);

    function on(type, e) {
        const u = e.unit, size = u?.spec?.size ?? 1, heavy = (u?.T?.mass ?? 1000) / 12000;
        const at = u?.ctl?.state?.p ?? e.point;
        if (type === 'pane') {
            shower(e.pane, e.dir);
            play('glass', e.pane.at, 1.2);
            cam?.shake?.(0.22 * near(e.pane.at, 30));
        } else if (type === 'dent') {
            const k = Math.min(1, (e.depth ?? 0.2) * 2 + (e.ram ? 0.4 : 0));
            play('thud', e.point, 0.4 + 1.2 * k);
            cam?.shake?.((e.ram ? 0.55 : 0.2) * k * near(e.point, 60));
        } else if (type === 'land' || type === 'impact') {
            const k = Math.min(1, (e.speed ?? 0) / 14) * Math.min(1.5, heavy + 0.1);
            if (k > 0.05) {
                play(heavy > 0.3 ? 'thud' : 'tick', e.point ?? at, 0.3 + 1.4 * k);
                if (e.driven !== false) cam?.shake?.(0.5 * k * near(at, 60));
            }
        } else if (type === 'plant') {
            const sp = e.speed ?? 0;
            if (sp < 0.3 * size) return;
            if (heavy > 0.3) {
                play('stomp', e.foot.pos, 0.25 + Math.min(0.9, sp / 8) * heavy);
                if (u === undefined || sp > 4) cam?.shake?.(0.05 * Math.min(1, sp / 8) * near(e.foot.pos, 25));
            } else {
                play('tick', e.foot.pos, 0.15 + Math.min(0.4, sp / 15));
            }
        } else if (type === 'jump') {
            play('whoosh', at, 0.3 + 0.5 * size);
        } else if (type === 'ram' && !e.hit) {
            play('whoosh', at, 0.4 * size + 0.2);
        }
    }

    function update(dt) {
        stepShards(dt);
        if (ctx && cam?.state?.eye) {
            const c = cam.state, f = cam.aim ? cam.aim() : c.fwd;
            try {
                ctx.listener.setPosition(c.eye[0], c.eye[1], c.eye[2]);
                ctx.listener.setOrientation(f[0], f[1], f[2], c.up[0], c.up[1], c.up[2]);
            } catch { /* no listener */ }
        }
    }

    return { on, update, get shards() { return shards.length; } };
}
