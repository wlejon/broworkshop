// lib/wreck/sound.js — delegates wreck audio (GPU fractures/landings via
// `wreck.audioStream`, blasts, rolling balls, and external CAR impacts) to
// the engine's physical audio system (`bro.audio`).
//
//   const sound = createWreckSound(scene, wreck);
//   ... each frame: sound.update();
//   sound.add([[x, y, z, size, CAR, speed, 1]]): external impact (e.g. a car thrown).

import { audioContext } from "/lib/kit/audio.js";
import { IMPACT } from "./blows.js";

const NBALL = 8;
const MAX_DELAY = 5;
const TNT = 4.184e6;
export const CAR = 20;

export function createWreckSound(scene, wreck, opts = {}) {
    const ctx = opts.ctx ?? audioContext();
    ctx.setSpatialMetresPerUnit(1);
    ctx.setSpatialMaxPropagationDelay(MAX_DELAY);
    ctx.setSpatialAirConditions(15, 60);

    const clock = wreck?.audioClock ?? 0;
    let master = opts.gain ?? 1;
    const extra = [];
    const ballEmitters = new Array(NBALL).fill(null);
    const blastEmitters = [];
    const carEmitters = [];
    const stats = {
        heard: 0,
        played: 0,
        dropped: 0,
        stolen: 0,
        by: { crack: 0, blast: 0, grind: 0, thud: 0, crash: 0, impact: 0 },
        roar: 0,
    };

    function syncListener() {
        const e = scene?.cameraEye, v = scene?.viewMatrix;
        if (!e) return null;
        const fwd = v ? [-v[2], -v[6], -v[10]] : [0, 0, -1];
        const up = v ? [v[1], v[5], v[9]] : [0, 1, 0];
        bro.audio?.setListener?.([e[0], e[1], e[2]], fwd, up);
        return e;
    }

    function updateBalls() {
        if (!wreck?.ballMotion || !bro.audio?.createEmitter) return;
        for (let id = 0; id < NBALL; id++) {
            const mo = wreck.ballMotion(id);
            const speed = mo && mo[3] ? Math.hypot(mo[0], mo[2]) : 0;
            if (!ballEmitters[id]) {
                if (speed < 0.5) continue;
                ballEmitters[id] = bro.audio.createEmitter({
                    material: 'stone',
                    size: Math.max(0.4, (mo?.[5] ?? 1) * 2),
                    mass: mo?.[4] ?? 2000,
                    shape: 'sphere',
                    clock,
                });
            }
            const em = ballEmitters[id];
            if (!em) continue;
            if (mo) {
                const p = wreck.ballPose(id);
                em.setPose([p[0], p[1] - mo[5], p[2]], [mo[0], mo[1], mo[2]]);
            }
            const rollMag = speed >= 0.5
                ? Math.min(1.4, master * 0.25 * Math.cbrt((mo?.[4] ?? 1000) / 1000) * Math.pow(speed / 15, 1.1))
                : 0;
            em.excite('roll', rollMag);
        }
    }

    function emitExtra(s) {
        if (!bro.audio?.createEmitter) return;
        const kindCode = s[4] | 0;
        const size = Math.max(0.3, s[3] ?? 1);
        const hard = s[5] ?? 1;
        let material = 'concrete', kind = 'impact', mag = Math.min(2.0, master * 0.25 * Math.pow(Math.max(hard, 0.5), 0.4));
        if (kindCode === CAR) {
            material = 'sheet_metal';
            kind = 'impact';
            mag = Math.min(1.8, master * 0.35 * Math.pow(Math.max(hard, 1), 0.45));
            stats.by.crash++;
        } else if (kindCode === 2) {
            material = 'concrete';
            kind = 'blast';
            mag = Math.min(2.2, master * 1.4 * Math.pow(Math.max(size, 1), 0.2));
            stats.by.blast++;
        } else if (kindCode === IMPACT) {
            material = 'stone';
            kind = 'blast';
            const kg = Math.max(hard / TNT, 0.01);
            mag = Math.min(2.2, master * 0.85 * Math.cbrt(kg));
            stats.by.impact++;
        } else {
            stats.by.crack++;
        }
        const pool = kindCode === CAR ? carEmitters : blastEmitters;
        let em = pool.length < 16 ? bro.audio.createEmitter({ material, size, shape: 'box', position: [s[0], s[1], s[2]], clock })
                                  : pool[stats.played % pool.length];
        if (pool.length < 16 && em) pool.push(em);
        if (!em) return;
        em.setMaterial(material);
        em.setGeometry(size, 'box', Math.max(1, size * size * size * 200));
        em.setPose([s[0], s[1], s[2]], [0, 0, 0]);
        em.excite(kind, mag);
        stats.played++;
    }

    return {
        stats,
        get gain() { return master; },
        set gain(g) { master = g; ctx.masterGain = Math.min(1.5, Math.max(0, g)); },
        add(list) { for (const s of list) extra.push(s); },
        update() {
            syncListener();
            wreck?.audioStream?.poll?.();
            updateBalls();
            const own = wreck?.takeSounds ? wreck.takeSounds() : [];
            const list = extra.length ? own.concat(extra.splice(0)) : own;
            if (list.length) {
                stats.heard += list.length;
                for (const s of list) emitExtra(s);
            }
            const ws = bro.audio?.stats?.();
            if (ws) {
                stats.roar = ws.clusteredVoices;
                stats.dropped = ws.droppedExcitations;
            }
        },
        destroy() {
            for (const em of ballEmitters) em?.destroy();
            for (const em of blastEmitters) em?.destroy();
            for (const em of carEmitters) em?.destroy();
            ballEmitters.fill(null);
            blastEmitters.length = 0;
            carEmitters.length = 0;
        },
    };
}
