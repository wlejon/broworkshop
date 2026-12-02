// demos/scaler/biped.js — the scout drawn over its capsule: a small machine on
// two legs, with two arms. It moves nothing; it follows.
//
// On what it can stand on it walks upright: its feet take turns by a gait
// clock (quicker the faster it goes, a foot standing for no more than STRIDE
// of ground, so a run is a run), each foot standing still in the world, set
// down where it should be when it has stood half its time, found under it as
// drawn. Its arms swing against its legs, more and more bent the faster it
// goes. On a wall (held there by grip: the controller's ground is the wall)
// it climbs: it turns its chest to the wall, upright along it, and hands and
// feet hold the wall, a hand and the foot across from it moving together;
// near the top its hands reach over onto what is on top. Hauled onto a ledge,
// its hands are on the ledge. In the air its legs draw up, its arms out; a
// jet on its back burns while it thrusts. Each foot set down is reported
// (onPlant: where, the surface, how hard).

import { add, sub, scale, dot, cross, len, norm, madd, lerp, basisQuat } from "./vec.js";

const WORLD_UP = [0, 1, 0];
// Its build for a capsule 1 m tall (m); a `height` of another scales every length, and its
// gait's times by the root of it.
const B = {
    hipH: 0.47,               // the pelvis above the ground, standing
    hipW: 0.075,              // each hip out from the middle
    thigh: 0.255, shin: 0.255,
    torso: 0.27,              // pelvis to shoulders
    shoulderW: 0.13,
    upper: 0.18, fore: 0.18,
    stride: 0.55,             // the most ground the pelvis covers over a standing foot
    off: 0.2,                 // climbing: the pelvis off the wall
};
const SHELL = [0.08, 0.34, 0.38], DARK = [0.03, 0.035, 0.04], GLOW = [1.0, 0.55, 0.1], FLAME = [0.4, 0.7, 1.0];

const proj = (v, n) => madd(v, n, -dot(v, n));

export function createBiped(scene, { raycast, onPlant = null, height = 1, shell = SHELL, name = 'biped' } = {}) {
    const k = height, ts = Math.sqrt(height);
    const HIP_H = B.hipH * k, HIP_W = B.hipW * k, THIGH = B.thigh * k, SHIN = B.shin * k;
    const TORSO = B.torso * k, SH_W = B.shoulderW * k, UPPER = B.upper * k, FORE = B.fore * k;
    const STRIDE = B.stride * k, OFF = B.off * k;
    const LEG = THIGH + SHIN, ARM = UPPER + FORE;

    // The trunk: pelvis, chest and head, laid out nose to +z, up +y, at the pelvis.
    const body = scene.createNode({ name });
    const trunk = scene.createNode({ name: name + '_trunk' });
    body.add(trunk);
    const part = (mesh, color, position, extra = {}) => {
        const m = scene.createMesh({ mesh, color, position, roughness: 0.5, metallic: 0.3, castsShadow: true, receivesShadow: true, ...extra });
        trunk.add(m);
        return m;
    };
    part(Mesh.box(0.09 * k, 0.05 * k, 0.06 * k), DARK, [0, 0, 0]);
    part(Mesh.box(0.12 * k, 0.11 * k, 0.08 * k), shell, [0, TORSO * 0.62, 0.005 * k]);
    part(Mesh.box(0.06 * k, 0.05 * k, 0.05 * k), DARK, [0, TORSO * 0.25, 0]);
    part(Mesh.box(0.065 * k, 0.06 * k, 0.065 * k), shell, [0, TORSO + 0.1 * k, 0]);
    part(Mesh.box(0.05 * k, 0.014 * k, 0.01 * k), GLOW, [0, TORSO + 0.105 * k, 0.068 * k], { emissive: 4, castsShadow: false });
    // A pack on its back, its jet pointing down and back.
    part(Mesh.box(0.08 * k, 0.09 * k, 0.04 * k), DARK, [0, TORSO * 0.6, -0.11 * k]);
    const flame = part(Mesh.cylinder(0.025 * k, 0.12 * k, 10), FLAME, [0, TORSO * 0.6 - 0.14 * k, -0.12 * k], { emissive: 8, castsShadow: false, roughness: 1, metallic: 0 });
    flame.visible = false;

    const mesh = (m, color) => scene.createMesh({ mesh: m, color, roughness: 0.45, metallic: 0.4, castsShadow: true, receivesShadow: true });
    // A limb: two bones and its end (a foot or a hand). side -1 left, 1 right.
    const limb = (kind, side) => ({
        kind, side,
        a: mesh(Mesh.box(kind === 'foot' ? 0.03 * k : 0.022 * k, 0.5, kind === 'foot' ? 0.035 * k : 0.024 * k), shell),
        b: mesh(Mesh.box(kind === 'foot' ? 0.022 * k : 0.017 * k, 0.5, kind === 'foot' ? 0.026 * k : 0.018 * k), DARK),
        end: mesh(kind === 'foot' ? Mesh.box(0.032 * k, 0.012 * k, 0.055 * k) : Mesh.box(0.022 * k, 0.03 * k, 0.014 * k), DARK),
        pos: null, normal: [0, 1, 0], planted: false, swing: null, hit: null, lastWin: -1,
    });
    const feet = [limb('foot', -1), limb('foot', 1)];
    const hands = [limb('hand', -1), limb('hand', 1)];
    const limbs = [...feet, ...hands];
    // Climbing, a hand and the foot across from it move together.
    const PAIR = new Map([[feet[0], 0], [hands[1], 0], [feet[1], 1], [hands[0], 1]]);

    let phase = 0, beat = 0, nextPair = 0, tick = 0, flameT = 0;
    let mode = 'stand';                 // 'stand' | 'climb'
    let bu = [0, 1, 0], bf = [0, 0, 1]; // the trunk's up and forward as drawn, eased
    let ride = 0;                       // how far the pelvis is lowered for its feet, eased

    // Bones from a root to an end: the joint bent toward `pole`.
    function bones(root, end, l1, l2, pole) {
        const d = sub(end, root), dist = Math.max(0.05 * k, Math.min(l1 + l2 - 0.002 * k, len(d)));
        const dir = norm(d);
        const p = norm(proj(pole, dir));
        const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
        const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
        return { mid: add(madd(root, dir, a), scale(p, h)), end: madd(root, dir, dist) };
    }
    function place(node, a, b, ref) {
        const d = sub(b, a), l = len(d);
        node.position = lerp(a, b, 0.5);
        node.quaternion = basisQuat(l > 1e-5 ? scale(d, 1 / l) : [0, 1, 0], ref);
        node.scale = [1, Math.max(0.001, l), 1];
    }

    // Where a limb holds, about `home` on a surface whose normal is `n`: found along -n from off
    // it; for a hand on a wall with nothing there (above its top), on what is on top, reached over.
    function holdAt(home, n, from, over) {
        let top = madd(home, n, 0.3 * k);
        const d = sub(top, from), dl = len(d);
        const block = dl > 1e-4 ? raycast(from, scale(d, 1 / dl), dl) : null;
        if (block) top = madd(block.point, d, -0.04 * k / dl);
        const hit = raycast(top, scale(n, -1), 0.6 * k);
        if (hit && dot(hit.normal, n) > 0.3) return { ...hit, point: hit.drawn ?? hit.point };
        if (over) {
            // Over the lip: down onto the top, just past the wall's face.
            const o = madd(madd(home, n, -0.08 * k), over, 0.25 * k);
            const h2 = raycast(o, scale(over, -1), 0.45 * k);
            if (h2 && dot(h2.normal, over) > 0.5) return { ...h2, point: h2.drawn ?? h2.point };
        }
        return null;
    }

    function stick(L) {
        const hit = raycast(madd(L.pos, L.normal, 0.08 * k), scale(L.normal, -1), 0.16 * k);
        if (!hit || dot(hit.normal, L.normal) < 0.5) { L.planted = false; return; }
        const p = hit.drawn ?? hit.point;
        L.pos = madd(L.pos, L.normal, dot(sub(p, L.pos), L.normal));
        L.hit = hit;
    }

    /**
     * Follow the capsule. pose: { p (its centre, drawn), up (its surface's), face, feetBelow
     * (centre to feet), v, grounded, airTime, thrust (0..1), squash, crouch (0..1), mantle
     * (where a haul onto a ledge puts its centre, or null) }.
     */
    function update(dt, pose) {
        tick++;
        const U = pose.up;
        const ground = madd(pose.p, U, -pose.feetBelow);
        const vt = proj(pose.v, U), speed = len(vt);
        const air = !pose.grounded && (pose.airTime ?? 1) > 0.2;
        // On a wall (not stood on, not the world's floor): climbing.
        const want = !air && dot(U, WORLD_UP) < 0.62 ? 'climb' : 'stand';
        if (want !== mode) {
            mode = want;
            // Every hold is taken again: hands go to the wall (or off it), feet under it.
            for (const L of limbs) { if (L.planted) { L.swing = null; L.planted = false; L.quick = true; } }
        }

        // The trunk's frame: upright on its surface, facing where it faces; climbing, upright
        // along the wall (the world's up laid on it) with its chest to the wall.
        let tu, tf;
        if (mode === 'climb') {
            tu = proj(WORLD_UP, U);
            tu = len(tu) > 0.3 ? norm(tu) : norm(proj(pose.face, U));
            tf = scale(U, -1);
        } else {
            tu = U;
            tf = norm(proj(pose.face, U));
        }
        const e = 1 - Math.exp(-14 * dt);
        bu = norm(lerp(bu, tu, e));
        bf = proj(lerp(bf, tf, e), bu);
        bf = len(bf) > 1e-3 ? norm(bf) : norm(proj(tf, bu));
        const br = cross(bf, bu);   // its right

        // The gait clock.
        const cycle = ts * Math.max(0.26, Math.min(0.55, 0.55 - 0.045 * speed / ts));
        const sw = mode === 'climb' ? 0.45 : Math.min(0.62, 0.4 + 0.035 * speed / ts);
        const stance = Math.min(cycle * (1 - sw), STRIDE / Math.max(speed, 1e-3));
        const stepDur = Math.max(0.06 * ts, cycle - stance);

        // Where the pelvis wants to be, and each hold's home.
        let pelvis;
        const crouch = pose.crouch ?? 0;
        const contacts = mode === 'climb' ? limbs : feet;
        const homeOf = (L, ahead) => {
            let h;
            if (mode === 'climb') {
                h = L.kind === 'hand'
                    ? madd(madd(ground, bu, 0.46 * k), br, L.side * 0.15 * k)
                    : madd(madd(ground, bu, -0.22 * k), br, L.side * 0.12 * k);
            } else {
                h = madd(ground, br, L.side * HIP_W * 1.1);
            }
            return madd(h, vt, ahead);
        };
        if (mode === 'climb') pelvis = madd(madd(ground, U, OFF), bu, 0.02 * k);
        else pelvis = madd(ground, U, HIP_H * (1 - 0.3 * crouch));
        const from = mode === 'climb' ? madd(ground, U, OFF + 0.15 * k) : madd(pelvis, U, 0.2 * k);
        const target = (L, ahead) => {
            const home = homeOf(L, ahead);
            if (mode === 'climb') return holdAt(home, U, from, L.kind === 'hand' ? bu : null);
            return holdAt(home, U, madd(home, U, 0.35 * k), null) ?? holdAt(home, U, from, null);
        };

        if (air) {
            for (const L of limbs) { L.planted = false; L.swing = null; }
        } else {
            // Holds swinging go on to where they land.
            for (const L of contacts) {
                if (!L.swing) continue;
                const S = L.swing;
                S.t = Math.min(1, S.t + dt / S.dur);
                if (S.t < 0.7 && tick % 2 === 0) {
                    const t = target(L, Math.max(0, (1 - S.t) * S.dur) + stance * 0.5);
                    if (t) { S.to = t.point; S.n = t.normal; S.hit = t; }
                }
                const s = S.t * S.t * (3 - 2 * S.t);
                L.pos = madd(lerp(S.from, S.to, s), S.n, Math.sin(Math.PI * S.t) * S.lift);
                L.normal = norm(lerp(L.normal, S.n, s));
                if (S.t >= 1) {
                    L.swing = null; L.planted = true; L.pos = S.to; L.normal = S.n; L.hit = S.hit;
                    if (onPlant && L.kind === 'foot') onPlant(L, S.speed);
                }
            }
            const lift = (L, dur, quick) => {
                const t = target(L, dur + stance * 0.5);
                if (!t) return false;
                const from = L.pos ?? t.point;
                L.swing = { from, to: t.point, n: t.normal, hit: t, t: 0, dur, speed, lift: Math.min(0.12 * k, 0.03 * k + len(sub(t.point, from)) * 0.25) };
                L.planted = false;
                L.quick = !!quick;
                return true;
            };
            // Unheld (just landed, a new stance): to its place at once.
            for (const L of contacts) {
                if (L.planted && L.pos && tick % 3 === 0) stick(L);
                if (!L.planted && !L.swing && !lift(L, 0.12 * ts, true)) L.planted = false;
            }
            const astray = (L) => len(proj(sub(L.pos, homeOf(L, 0)), U));
            const going = speed > 0.15 * ts || contacts.some((L) => L.swing) || contacts.some((L) => L.planted && astray(L) > 0.06 * k);
            if (going) {
                phase += dt / cycle;
                if (phase >= 1) { phase -= 1; beat++; }
                for (const p of [0, 1]) {
                    const into = (phase - p * 0.5 + 1) % 1;
                    if (into > sw * 0.5) continue;
                    const win = beat * 2 + p;
                    const remain = Math.max(0.06 * ts, (sw - into) * cycle);
                    for (const L of contacts) {
                        const lp = mode === 'climb' ? PAIR.get(L) : (L.side < 0 ? 0 : 1);
                        if (lp !== p || L.lastWin === win || !L.planted || !L.pos) continue;
                        L.lastWin = win;
                        const t = target(L, remain + stance * 0.5);
                        if (t && len(sub(t.point, L.pos)) > 0.03 * k) lift(L, remain);
                    }
                    nextPair = p ^ 1;
                }
            } else {
                phase = (nextPair * 0.5 + 0.9999) % 1;
            }
            // A hold its limb cannot reach goes at once.
            for (const L of contacts) {
                if (!L.planted || !L.pos) continue;
                const reach = L.kind === 'foot' ? LEG : ARM;
                if (astray(L) > reach * 1.1) lift(L, Math.min(stepDur, 0.1 * ts), true);
            }
        }
        // Not holding (upright, the hands; in the air, all): no hold.
        for (const L of limbs) if (!contacts.includes(L) || air) { L.planted = false; L.swing = null; }

        // Upright, the pelvis rides low enough that its standing feet are in reach, and bobs.
        if (mode === 'stand' && !air) {
            let need = 0;
            for (const L of feet) {
                if (!L.pos) continue;
                const at = L.swing ? L.swing.to : L.pos;
                const hip = madd(pelvis, br, L.side * HIP_W);
                const d = sub(at, hip), down = -dot(d, U), side = len(madd(d, U, down));
                if (side < LEG && down > 0) need = Math.max(need, down - Math.sqrt(LEG * LEG - side * side));
            }
            ride += (Math.min(need, HIP_H * 0.6) - ride) * (1 - Math.exp(-14 * dt));
            const bob = Math.abs(Math.sin(Math.PI * 2 * phase)) * Math.min(0.025 * k, 0.006 * k * speed / ts);
            pelvis = madd(pelvis, U, -ride - bob);
        } else {
            ride = 0;
        }
        pelvis = madd(pelvis, bu, -Math.max(-0.25, Math.min(0.25, pose.squash ?? 0)) * 0.1 * k);
        // (A change of stance moves the pelvis over, not at once: the gap from where it was drawn
        // eased out.)
        if (mode !== modeDrawn && lastP) gap = sub(lastP, pelvis);
        modeDrawn = mode;
        gap = scale(gap, Math.exp(-10 * dt));
        lastP = add(pelvis, gap);
        trunk.position = lastP;
        trunk.quaternion = basisQuat(bu, scale(bf, -1));

        // The legs.
        const shoulder = madd(lastP, bu, TORSO * 0.95);
        for (const L of feet) {
            const hip = madd(madd(lastP, br, L.side * HIP_W), bu, -0.02 * k);
            let at;
            if (air || !L.pos) {
                // Drawn up under it, one a little ahead.
                at = madd(madd(madd(hip, bu, -LEG * 0.78), bf, (L.side < 0 ? 0.06 : -0.04) * k), br, L.side * 0.02 * k);
                L.pos = L.pos ? lerp(L.pos, at, 1 - Math.exp(-14 * dt)) : at;
                L.normal = bu;
            }
            const pole = mode === 'climb' ? add(scale(U, 1), scale(br, L.side * 0.5)) : add(bf, scale(br, L.side * 0.15));
            const j = bones(hip, L.pos, THIGH, SHIN, pole);
            place(L.a, hip, j.mid, bf);
            place(L.b, j.mid, j.end, bf);
            L.end.position = j.end;
            L.end.quaternion = basisQuat(L.normal, scale(proj(bf, L.normal), -1));
        }
        // The arms.
        const swingOf = (side) => {
            // Against the leg on its side: the leg's swing phase, as a forward reach.
            const into = (phase - (side < 0 ? 0.5 : 0) + 1) % 1;
            return Math.cos(Math.PI * 2 * into);
        };
        const mantleHold = pose.mantle ? madd(pose.mantle, pose.up, -pose.feetBelow) : null;
        for (const L of hands) {
            const sh = madd(shoulder, br, L.side * SH_W);
            let at, pole;
            if (mode === 'climb' && !air && L.pos) {
                at = L.pos;
                pole = add(add(scale(U, 0.6), scale(br, L.side)), scale(bu, -0.4));
            } else if (mantleHold) {
                // Hauling onto a ledge: hands on its top, either side.
                at = madd(madd(mantleHold, br, L.side * 0.13 * k), bf, -0.05 * k);
                pole = add(scale(bf, -1), scale(br, L.side * 0.6));
                L.normal = pose.up;
            } else if (air) {
                // Out a little, for balance; up past the head while it thrusts.
                const up = pose.thrust > 0.1 ? 0.25 : -0.55;
                at = madd(madd(madd(sh, br, L.side * ARM * 0.55), bu, ARM * up), bf, ARM * 0.2);
                pole = add(scale(bf, -1), scale(br, L.side));
            } else {
                // Walking: swung against its legs, bent more the faster it goes.
                const a = swingOf(L.side) * Math.min(0.9, 0.15 + 0.12 * speed / ts);
                const bend = Math.min(1.4, 0.25 + 0.16 * speed / ts);
                const dn = scale(bu, -1);
                const elbowDir = norm(add(scale(dn, Math.cos(a)), scale(bf, Math.sin(a))));
                const elbow = madd(madd(sh, elbowDir, UPPER), br, L.side * 0.012 * k);
                const handDir = norm(add(scale(dn, Math.cos(a + bend)), scale(bf, Math.sin(a + bend))));
                at = madd(elbow, handDir, FORE);
                pole = add(scale(bf, -1), scale(br, L.side * 0.3));
                L.normal = bf;
            }
            const eased = L.drawn ? lerp(L.drawn, at, 1 - Math.exp(-(mode === 'climb' ? 40 : 20) * dt)) : at;
            L.drawn = eased;
            const j = bones(sh, eased, UPPER, FORE, pole);
            place(L.a, sh, j.mid, bf);
            place(L.b, j.mid, j.end, bf);
            L.end.position = j.end;
            L.end.quaternion = basisQuat(norm(sub(j.end, j.mid)), bf);
        }

        flameT = Math.max(0, flameT - dt);
        const burn = Math.max(pose.thrust ?? 0, flameT > 0 ? flameT / 0.25 : 0);
        flame.visible = burn > 0.02;
        flame.scale = [0.8 + 0.4 * burn, (0.5 + 1.5 * burn) * (0.85 + 0.3 * Math.random()), 0.8 + 0.4 * burn];
    }
    let modeDrawn = 'stand', lastP = null, gap = [0, 0, 0];

    return {
        update,
        limbs,
        legs: feet,
        body,
        /** A launch: the jet flares. */
        burst() { flameT = 0.25; },
        /** What it stands or hangs on (each { pos, normal, hit }). */
        planted: () => limbs.filter((L) => L.planted),
        setVisible(v) {
            body.visible = v;
            for (const L of limbs) for (const n of [L.a, L.b, L.end]) n.visible = v;
        },
    };
}
