// birds.js — the city's pigeons (lib/nature/flocks.js): a flock about the
// eye, from roof to roof and down over the streets, by day. Their floor is
// the highest standing mass under them, so they go over the buildings, not
// through them. None by night; and after a strike they are off for a while.
//
//   const birds = await createBirds(scene, city, terrainHeight);
//   birds.update(dt, eye, { elevation, dark }, scared);

import { mix } from "/lib/nature/plumage.js";
import { createFlocks } from "/lib/nature/flocks.js";
import { MASS_FLOATS } from "/lib/city/buildings.js";

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// A feral pigeon: blue-grey, the neck glossed green and violet, two dark
// bars over the wing, the tail's tip dark.
const GREY = [0.165, 0.175, 0.2], PALE = [0.24, 0.25, 0.28], DARK = [0.05, 0.05, 0.06], NECK = [0.07, 0.11, 0.1], BILL = [0.06, 0.05, 0.05];
const PIGEON = {
    body: [[0.165, 0.002, 0.002, -0.004, BILL, BILL], [0.15, 0.007, 0.008, -0.002, BILL, BILL], [0.14, 0.017, 0.018, 0, GREY, GREY], [0.118, 0.024, 0.024, 0.002, NECK, NECK], [0.09, 0.03, 0.03, 0.002, NECK, GREY], [0.05, 0.042, 0.04, -0.002, GREY, PALE], [-0.01, 0.043, 0.04, -0.004, GREY, PALE], [-0.07, 0.027, 0.024, 0, GREY, GREY], [-0.11, 0.01, 0.009, 0, GREY, GREY]],
    shoulder: 0.03, half: 0.33,
    // (Pointed: a fast flier's hand.)
    lead: (t) => 0.06 + 0.035 * smooth(0, 0.4, t) - 0.2 * Math.max(0, t - 0.45) ** 1.6,
    trail: (t) => -0.07 - 0.01 * Math.sin(t * 3) + 0.05 * smooth(0.65, 1, t),
    upper: (t, k) => (t > 0.25 && t < 0.45 && (Math.abs(k - 0.35) < 0.06 || Math.abs(k - 0.6) < 0.06) ? DARK : t > 0.75 ? mix(GREY, DARK, 0.6) : PALE),
    under: (t, k) => mix(PALE, [0.32, 0.33, 0.35], smooth(0.2, 0.8, k)),
    tail: [-0.1, -0.22, 0.045, 0.08, GREY, DARK], spans: 36,
};

/**
 * The flock over `city`, `ground(x, z)` the land's height. update(dt, eye,
 * day, scared): day { elevation (deg), dark (0..1) }, scared true while a
 * strike has them off.
 */
export async function createBirds(scene, city, ground) {
    // The masses by 16 m cells, for the highest standing one over a point.
    const MD = city.masses.data, nM = city.masses.count, cells = new Map(), C = 16;
    for (let i = 0; i < nM; i++) {
        const o = i * MASS_FLOATS, r = Math.hypot(MD[o + 4], MD[o + 6]);
        for (let a = Math.floor((MD[o] - r) / C); a <= Math.floor((MD[o] + r) / C); a++)
            for (let b = Math.floor((MD[o + 2] - r) / C); b <= Math.floor((MD[o + 2] + r) / C); b++) {
                const k = a * 100003 + b;
                (cells.get(k) ?? cells.set(k, []).get(k)).push(i);
            }
    }
    const landAt = (x, z) => {
        let top = ground(x, z);
        for (const i of cells.get(Math.floor(x / C) * 100003 + Math.floor(z / C)) ?? []) {
            const o = i * MASS_FLOATS;
            if ((MD[o + 14] & 12) !== 0) continue;
            const c = Math.cos(MD[o + 3]), s = Math.sin(MD[o + 3]), dx = x - MD[o], dz = z - MD[o + 2];
            // (A margin round it, that a wing does not clip its edge.)
            if (Math.abs(c * dx - s * dz) < MD[o + 4] + 2 && Math.abs(s * dx + c * dz) < MD[o + 6] + 2)
                top = Math.max(top, MD[o + 1] + MD[o + 5] + (MD[o + 12] > 0 ? MD[o + 13] : 0));
        }
        return top;
    };
    // Where they are all making for a while: a roof or a street near the eye.
    let bound = null;
    let scared = false;
    const flocks = await createFlocks(scene, landAt, {
        pigeon: {
            shape: PIGEON, count: 14, speed: [11, 15], turn: 1.8, quick: 3.5, wrist: 0.12, gloss: 0.35, thin: 0.1, floor: 4, lean: 1.0, steep: 0.45, gone: 300, bound: 6, near: 7,
            when: ({ elevation }) => elevation > 3 && !scared,
            next: (eye, rnd) => {
                if (!bound || rnd() < 0.08 || Math.hypot(bound[0] - eye[0], bound[1] - eye[2]) > 180) {
                    const a = rnd() * 6.283, r = 25 + 90 * rnd();
                    bound = [eye[0] + r * Math.cos(a), eye[2] + r * Math.sin(a)];
                }
                // (The streets and the low roofs: the lowest of three places.)
                let best = null;
                for (let k = 0; k < 3; k++) {
                    const x = bound[0] + (rnd() - 0.5) * 50, z = bound[1] + (rnd() - 0.5) * 50, y = landAt(x, z);
                    if (!best || y < best[1]) best = [x, y, z];
                }
                return [best[0], best[1] + 5 + 12 * rnd(), best[2]];
            },
            // Off over the roofs, a long way.
            home: (eye, rnd) => { const a = rnd() * 6.283; const x = eye[0] + 380 * Math.cos(a), z = eye[2] + 380 * Math.sin(a); return [x, landAt(x, z) + 30 + 20 * rnd(), z]; },
            wings: (b, dt, rnd) => {
                // Strong quick beats, and glides on raised wings between.
                b.bout -= dt;
                if (b.bout < 0) { b.stroking = !b.stroking; b.bout = b.stroking ? 1.5 + 3 * rnd() : 0.6 + 1.4 * rnd(); }
                b.work += ((b.stroking || b.v[1] > 1 ? 1 : 0) - b.work) * Math.min(1, dt * 4);
                b.beat += dt * 2 * Math.PI * 6.5 * (0.6 + 0.4 * b.work);
                return [0.3 - 0.15 * b.work + 0.6 * b.work * Math.sin(b.beat), 0.05 + 0.4 * b.work * Math.sin(b.beat - 1), 0.1 + 0.12 * b.work * (0.5 + 0.5 * Math.cos(b.beat)), 0.25];
            },
        },
    });
    return {
        flocks,
        update(dt, eye, day, isScared) {
            scared = isScared;
            // The eye flies far and fast: a flock it has left behind is about
            // it again (flocks.js brings one in only once all are out of sight).
            const F = flocks.flocks.pigeon;
            if (!scared && F.node.visible && F.birds.every((b) => Math.hypot(b.p[0] - eye[0], b.p[2] - eye[2]) > 200)) {
                bound = null;
                F.seen = false;
                F.node.visible = false;
            }
            flocks.update(dt, eye, day);
        },
    };
}
