// lib/impact/yielding.js — what a strike's blast pushes hard but does not overwhelm
// (blast.js's onYield), met as a structure where the eye is near enough to see it: the
// building woken ahead of the front (lib/city/destruction.js), and when the front reaches it
// its face to the blast struck all over (a dent where the wall is struck hardest, cells torn
// through where it is past bearing it) and its windows broken out. Further from the eye, or
// past the budget, it stands as it was: a few woken buildings near the eye carry the look.
//
// createYielding({ destruction, masses, eye, near, most, late })
//   -> { yieldTo(i, dir, v, t), update(t, budget), pending, struck, ms }
//   destruction  lib/city/destruction.js (wake, isWoken, buildingOf, raycast, strike, breakPane)
//   eye          () -> [x, y, z]: where it is seen from
//   near         m from the eye a building is woken out to (500)
//   most         buildings woken for one strike at most (6)
//   late         s past the front it may be met yet, waking slow (3); past that it stands
//
// The blow: the blast's overpressure on a face, about rho c v (air's density, its speed of
// sound, the wind behind the front: 8 kPa at 20 m/s), for the fifth of a second it bears on
// it, is an impulse of about 80 kg m/s for each m^2 and m/s, a blow of 80 kg a m^2 at v.

import { MASS_FLOATS } from "../city/buildings.js";

const KG_PER_M2 = 1.2 * 340 * 0.2;

export function createYielding({ destruction, masses, eye, near = 500, most = 6, late = 3 }) {
    const D = masses;
    // Buildings to be met: g -> { g, dir, v, t, masses: [i] }.
    const pending = new Map();
    let struck = 0;
    // (The wall ms the rays, the blows and the panes have taken, all told.)
    const ms = { rays: 0, blows: 0, panes: 0, wake: 0, worstWake: 0, worstPatch: 0 };
    // (On the wall's clock: a headless run's performance.now() rides its virtual one.)
    const now = () => (globalThis.perf?.now ? globalThis.perf.now() : performance.now());
    // The patches of faces being met, a few each call: { g, o, d, vel, mass, size, widest }.
    const patches = [];
    let eyeAt = null;
    // (The buildings met, as they were: { g, mass (one of its), dir, v }.)
    const met = [];

    // Building g's face to the blast laid out as patches, a grid across it, each to be met
    // by a ray along the blast: what of it stands first there struck, its window broken.
    function meet(e) {
        const d = e.dir, ux = -d[2], uz = d[0];
        for (const i of e.masses) {
            const k = i * MASS_FLOATS, cx = D[k], y0 = D[k + 1], cz = D[k + 2];
            const hw = D[k + 4], h = D[k + 5], hd = D[k + 6], r = Math.hypot(hw, hd);
            const nu = Math.max(3, Math.min(10, Math.round(2 * r / 6))), nv = Math.max(2, Math.min(24, Math.round(h / 4)));
            const du = 2 * r / nu, dv = h / nv, area = du * dv;
            for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) {
                const s = -r + (a + 0.5) * du, y = y0 + (b + 0.5) * dv;
                patches.push({
                    g: e.g, o: [cx + ux * s - d[0] * (r + 5), y, cz + uz * s - d[2] * (r + 5)], d, max: 2 * r + 10,
                    // (A blow for each patch: as wide as the patch, no wider.)
                    vel: [d[0] * e.v, 0, d[2] * e.v], mass: KG_PER_M2 * area, size: Math.min(du, dv), widest: Math.max(du, dv),
                });
            }
        }
        struck++;
        met.push({ g: e.g, mass: e.masses[0], dir: e.dir, v: e.v });
    }
    function strikePatch(p) {
        let a = now();
        const hit = destruction.raycast(p.o, p.d, p.max);
        let b = now();
        ms.rays += b - a;
        if (!hit || hit.g !== p.g) return;
        destruction.strike(p.g, hit.point, p.vel, p.mass, p.size, p.widest);
        a = now();
        ms.blows += a - b;
        destruction.breakPane(p.g, hit.cell, hit.point, 0.8);
        ms.panes += now() - a;
    }

    return {
        /** Mass i pushed along dir (unit, flat) at v m/s when the front reaches it at time t. */
        yieldTo(i, dir, v, t) {
            const g = destruction.buildingOf(i);
            if (g == null || g < 0) return;
            const e = pending.get(g);
            if (e) { e.masses.push(i); e.v = Math.max(e.v, v); e.t = Math.min(e.t, t); return; }
            // (The eye asked once a strike: hundreds of masses are pushed in its frame.)
            const p = (eyeAt ??= eye()), k = i * MASS_FLOATS;
            if (Math.hypot(D[k] - p[0], D[k + 2] - p[2]) > near) return;
            pending.set(g, { g, dir, v, t, masses: [i], dist: Math.hypot(D[k] - p[0], D[k + 2] - p[2]) });
            // (The nearest `most` kept; each woken at once, so it is ready by the time the front comes.)
            if (pending.size > most) {
                let far = null;
                for (const x of pending.values()) if (!x.asked && (!far || x.dist > far.dist)) far = x;
                if (far) pending.delete(far.g);
            }
        },
        /**
         * At time t: the buildings asked woken, those the front has reached laid out, and their
         * patches met for `budget` wall ms at most (one at the least), the rest the next call.
         */
        update(t, budget = 1.5) {
            eyeAt = null;
            let asked = false;
            for (const e of pending.values()) {
                // (One asked a call: a building's waking is a plan made and adopted.)
                if (!e.asked && !asked) {
                    const a = now();
                    destruction.wake([e.g]);
                    ms.wake += now() - a; ms.worstWake = Math.max(ms.worstWake, now() - a);
                    e.asked = asked = true;
                }
                if (t < e.t) continue;
                if (destruction.isWoken(e.g)) { meet(e); pending.delete(e.g); }
                else if (t > e.t + late) pending.delete(e.g);
            }
            const t0 = now();
            let n = 0;
            while (n < patches.length && (n === 0 || now() - t0 < budget)) {
                const a = now();
                strikePatch(patches[n++]);
                ms.worstPatch = Math.max(ms.worstPatch, now() - a);
            }
            if (n) patches.splice(0, n);
        },
        get pending() { return pending.size + patches.length; },
        /** Buildings met so far. */
        get struck() { return struck; },
        /** The buildings met: { g, mass (one of its masses), dir (the blast's way), v (m/s) }. */
        met,
        /** The wall ms the rays, the blows and the panes have taken, all told. */
        ms,
    };
}
