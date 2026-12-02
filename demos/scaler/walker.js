// demos/scaler/walker.js — the machine drawn over the climber's capsule: a
// squat hull on four legs, there to make what the controller does read as
// something heavy walking. It moves nothing; it follows.
//
// Each foot has a home beside the hull (in the frame of the surface stood
// on) and stands on whatever is under it as drawn: a street, a roof, a
// facade, the bottom of a dent; failing that a place nearer the hull, the
// face past an edge, or a wall alongside. A standing foot stays put in the
// world, following its surface as that sags or is bent. A gait clock lifts
// the feet: the diagonal pairs each have a window of its cycle in the air,
// the cycle quicker the faster it goes, a foot standing for no more than
// STRIDE of ground (so a run bounds), and a step aims, as it swings, where
// its home will be when it has stood half its time. A foot set down is
// reported (onPlant: where, the surface, how hard), which is what dents the
// buildings. The hull leans to the plane its feet stand on and rides over
// the ground drawn under it, down to a foot below it and never into what is
// beneath it. In the air the legs draw up under it; jets on its back burn
// while it thrusts.

import { add, sub, scale, dot, cross, len, norm, madd, lerp, basisQuat } from "./vec.js";

const BODY_H = 1.15;          // the hull's centre above the ground it stands on
const THIGH = 1.0, SHIN = 1.25;
const STRIDE = 1.3;           // m: the most ground the hull covers over a standing foot
const MAX_REACH = 2.6;        // a planted foot this far from under the hull's centre steps at once
// Hips and the feet's homes in the hull's frame (x right, z forward), front-left first.
const LEGS = [
    { hip: [-0.62, -0.05, 0.62], home: [-1.3, 1.25] },
    { hip: [0.62, -0.05, 0.62], home: [1.3, 1.25] },
    { hip: [-0.62, -0.05, -0.62], home: [-1.3, -1.15] },
    { hip: [0.62, -0.05, -0.62], home: [1.3, -1.15] },
];
// Diagonal pairs: one pair steps while the other stands.
const PAIR = [0, 1, 1, 0];

const HULL = [0.55, 0.17, 0.035], DARK = [0.03, 0.035, 0.04], GLOW = [0.02, 0.6, 0.9], FLAME = [1.0, 0.45, 0.12];

export function createWalker(scene, { raycast, onPlant = null } = {}) {
    const body = scene.createNode({ name: 'walker' });
    const part = (mesh, color, position, { quaternion, ...extra } = {}) => {
        const m = scene.createMesh({ mesh, color, position, roughness: 0.5, metallic: 0.3, castsShadow: true, receivesShadow: true, ...extra });
        if (quaternion) m.quaternion = quaternion;
        body.add(m);
        return m;
    };
    part(Mesh.box(0.78, 0.26, 0.92), HULL, [0, 0, 0]);
    part(Mesh.box(0.62, 0.14, 0.7), DARK, [0, -0.32, -0.05]);
    part(Mesh.box(0.42, 0.2, 0.36), DARK, [0, 0.36, 0.42], { roughness: 0.15, metallic: 0.6 });
    part(Mesh.box(0.34, 0.045, 0.02), GLOW, [0, 0.4, 0.79], { emissive: 3, castsShadow: false });
    part(Mesh.box(0.06, 0.06, 0.3), DARK, [0.5, 0.3, 0.75]);
    // Two jets on its back, along -z, and their flames.
    const AXIS_Z = [Math.SQRT1_2, 0, 0, Math.SQRT1_2];   // a cylinder's y turned to z
    const flames = [];
    for (const x of [-0.42, 0.42]) {
        part(Mesh.cylinder(0.17, 0.2, 16), DARK, [x, 0.12, -0.98], { quaternion: AXIS_Z });
        const f = part(Mesh.cylinder(0.12, 0.5, 12), FLAME, [x, 0.12, -1.25], { quaternion: AXIS_Z, emissive: 8, castsShadow: false, roughness: 1, metallic: 0 });
        f.visible = false;
        flames.push(f);
    }
    const legMesh = (mesh, color) => scene.createMesh({ mesh, color, roughness: 0.45, metallic: 0.4, castsShadow: true, receivesShadow: true });
    const legs = LEGS.map((L) => ({
        ...L,
        hipNode: legMesh(Mesh.sphere(0.17, 12, 8), DARK),
        thigh: legMesh(Mesh.box(0.11, 0.5, 0.13), HULL),
        shin: legMesh(Mesh.box(0.075, 0.5, 0.09), DARK),
        footNode: legMesh(Mesh.box(0.2, 0.05, 0.26), DARK),
        pos: null,           // the foot in the world
        normal: [0, 1, 0],   // the surface under it
        planted: false,
        swing: null,         // { from, to, n, t, dur, lift }
        hit: null,           // what it stands on (the host's, for its weight)
    }));

    let flameT = 0;          // a launch's burst, s left
    let phase = 0;           // the gait's clock, 0..1 a cycle: pair 0 lifts at 0, pair 1 at 0.5
    let nextPair = 0;        // the pair that lifts first when it sets off from standing
    let beat = 0;            // cycles counted, so a foot lifts once a window
    let tick = 0;            // frames counted
    let rideH = 0;           // the hull's height off the controller's, from the feet, eased
    let tilt = null;         // the hull's up, eased toward the plane its feet stand on

    // The surface under a home point in the frame of `up`, or null. Reached from the hull: with
    // something in the way (a wall, a rooftop unit's side) the foot comes down short of it, on
    // this side, rather than inside it.
    // When nothing will do there (the ray starts inside a steep dent's wall, or finds only its
    // side) it takes the nearest of points further in toward the hull that will.
    // It stands, by preference, near the level the hull stands on: at the edge of a roof it
    // stops short of the edge, pulled in toward the hull, rather than reaching down past it;
    // only with no such place does it take the one further down.
    function under(home, up, from) {
        const base = madd(from, up, -dot(sub(from, home), up));   // under the hull, level with home
        const level = madd(from, up, -(0.6 + BODY_H));
        let low = null;
        for (const k of [1, 0.65, 0.35]) {
            const at = k === 1 ? home : lerp(base, home, k);
            let top = madd(at, up, 1.6);
            const d = sub(top, from), dl = len(d);
            const block = dl > 1e-3 ? raycast(from, scale(d, 1 / dl), dl) : null;
            if (block) top = madd(block.point, d, -0.35 / dl);
            const hit = raycast(top, scale(up, -1), 3.6);
            // (On a dented building the foot stands on the face as drawn, which bends between the
            // cells' boxes the ray meets: `drawn`.)
            if (!hit || dot(hit.normal, up) <= 0.2) continue;
            const found = { ...hit, point: hit.drawn ?? hit.point };
            if (dot(sub(level, found.point), up) < 1.2) return found;
            // (Further down: kept, the nearest to home, for want of a place at its level.)
            low ??= found;
        }
        if (low) return low;
        // Failing that it grips a face it reaches out to: one past an edge, reaching out and down
        // for it, or a wall beside it (a gap between buildings, a taller neighbour).
        const reachTo = (aim, ok) => {
            const dir = sub(aim, from), dl = len(dir);
            const hit = raycast(from, scale(dir, 1 / dl), Math.min(dl + 0.3, THIGH + SHIN + 0.9));
            return hit && dot(hit.normal, dir) < 0 && dot(hit.normal, up) > -0.3 && ok(hit) ? { ...hit, point: hit.drawn ?? hit.point } : null;
        };
        // (Past an edge: well below where it stands. A wall: one that goes on up past where it
        // stands. Not a cell's side inside a dent's staircase, which is not drawn.)
        return reachTo(madd(home, up, -1.4), (h) => dot(sub(level, h.point), up) > 0.6)
            ?? reachTo(madd(home, up, 0.3), (h) => {
                if (dot(h.normal, up) > 0.7) return false;
                const above = madd(h.point, up, dot(sub(level, h.point), up) + 0.8);
                return !!raycast(madd(above, h.normal, 0.3), scale(h.normal, -1), 0.6);
            });
    }

    // A standing foot stays on the surface as it sags under the weight or is bent by a blow:
    // found again along its normal each frame. Gone from under it, the foot lets go.
    function stick(L) {
        const hit = raycast(madd(L.pos, L.normal, 0.45), scale(L.normal, -1), 0.9);
        if (!hit || dot(hit.normal, L.normal) < 0.5) { L.planted = false; return; }
        const p = hit.drawn ?? hit.point;
        L.pos = madd(L.pos, L.normal, dot(sub(p, L.pos), L.normal));
        L.hit = hit;
    }

    // Hip and knee for a foot: two bones, the knee up and out.
    function knee(hip, foot, out, up) {
        const d = sub(foot, hip), dist = Math.max(0.2, Math.min(THIGH + SHIN - 0.01, len(d)));
        const dir = norm(d);
        const pole = norm(madd(add(scale(up, 1.0), scale(out, 0.7)), dir, -dot(add(scale(up, 1.0), scale(out, 0.7)), dir)));
        const a = (THIGH * THIGH - SHIN * SHIN + dist * dist) / (2 * dist);
        const h = Math.sqrt(Math.max(0, THIGH * THIGH - a * a));
        return { knee: add(madd(hip, dir, a), scale(pole, h)), foot: madd(hip, dir, dist) };
    }

    function place(node, a, b, ref) {
        const d = sub(b, a), l = len(d);
        node.position = lerp(a, b, 0.5);
        node.quaternion = basisQuat(l > 1e-4 ? scale(d, 1 / l) : [0, 1, 0], ref);
        node.scale = [1, Math.max(0.01, l), 1];
    }

    /**
     * Follow the climber. pose: { p (capsule centre, drawn), up, face, feetBelow (centre to
     * feet), v, grounded, thrust (0..1), squash }.
     */
    function update(dt, pose) {
        const U = pose.up, F = norm(madd(pose.face, U, -dot(pose.face, U))), R = cross(F, U);
        const ground = madd(pose.p, U, -pose.feetBelow);
        const vt = madd(pose.v, U, -dot(pose.v, U)), speed = len(vt);
        // The gait: a clock whose cycle is quicker the faster it goes. Each diagonal pair is in
        // the air for `stepDur` of it, pair 0 from 0 and pair 1 from 0.5. Walking, the swings
        // are shorter than half the cycle, so all four feet stand between them; running, a foot
        // stands only while the hull covers STRIDE, and the swings overlap: it bounds.
        const cycle = Math.max(0.3, Math.min(0.62, 0.62 - 0.028 * speed));
        const stance = Math.min(cycle * 0.58, STRIDE / Math.max(speed, 1e-3));
        const stepDur = cycle - stance;
        const centre = madd(ground, U, BODY_H);
        const from = madd(centre, U, 0.6);
        const homeOf = (L, ahead) => madd(madd(madd(ground, R, L.home[0]), F, L.home[1]), vt, ahead);
        // Where a foot lifting now should come down: its home where the hull will be when it lands,
        // and on by half the ground the hull covers while it stands, so it stands centred on home.
        const landing = (L, inAir) => under(homeOf(L, inAir + stance * 0.5), U, from);
        tick++;

        // (A swinging foot re-aims every other frame, a standing one looks to its surface every
        // third, the legs taking turns.)
        legs.forEach((L, i) => {
            if (!pose.grounded && (pose.airTime ?? 1) > 0.25) {
                // Drawn up under the hull (in a real flight: off a step it reaches down for the floor).
                L.planted = false;
                L.swing = null;
                const tuck = madd(madd(madd(centre, R, L.home[0] * 0.62), F, L.home[1] * 0.62), U, -BODY_H * 0.7);
                L.pos = L.pos ? lerp(L.pos, tuck, 1 - Math.exp(-14 * dt)) : tuck;
                L.normal = U;
                return;
            }
            if (L.swing) {
                const S = L.swing;
                // A step of the gait goes by the clock: it is down when its pair's window ends, as
                // the clock speeds up or slows. (A landing, or a step out of turn, goes by time.)
                const sw = stepDur / cycle;
                let left;
                if (S.win != null) {
                    const into = (phase - S.win * 0.5 + 1) % 1;
                    const t = into < S.into0 - 1e-6 ? 1 : (into - S.into0) / Math.max(1e-3, sw - S.into0);
                    S.t = Math.min(1, Math.max(S.t, t));
                    left = (sw - into) * cycle;
                } else {
                    S.t = Math.min(1, S.t + dt / S.dur);
                    left = (1 - S.t) * S.dur;
                }
                // In the air it keeps aiming where it should land, for a turn or a change of pace
                // begun since it lifted; late in the swing it holds where it is going.
                if (!S.drop && S.t < 0.7 && (tick + i) % 2 === 0) {
                    const t = landing(L, Math.max(0, left));
                    if (t) { S.to = t.point; S.n = t.normal; S.hit = t; }
                }
                const e = S.t * S.t * (3 - 2 * S.t);
                L.pos = madd(lerp(S.from, S.to, e), U, Math.sin(Math.PI * S.t) * S.lift);
                L.normal = norm(lerp(L.normal, S.n, e));
                if (S.t >= 1) {
                    L.swing = null;
                    L.planted = true;
                    L.pos = S.to;
                    L.normal = S.n;
                    L.hit = S.hit;
                    if (onPlant) onPlant(L, S.speed);
                }
                return;
            }
            const reach = THIGH + SHIN;
            if (L.planted && L.pos) {
                if ((tick + i) % 3 === 0) stick(L);
                // (Off the ground, a foot stays down only as long as its leg reaches it.)
                if (!pose.grounded && len(sub(L.pos, L.hipNode.position)) > reach + 0.05) L.planted = false;
            }
            if (L.planted && L.pos) return;   // a standing foot stays where it stands; the clock lifts it
            // Just landed (or new): straight down onto what is under it; in the air, only onto
            // what its leg reaches.
            const target = under(homeOf(L, 0), U, from);
            if (!target || (!pose.grounded && len(sub(target.point, L.hipNode.position)) > reach)) {
                // Nothing in reach under it (off an edge): it hangs, reaching down.
                L.planted = false;
                const hang = madd(madd(madd(centre, R, L.home[0] * 0.75), F, L.home[1] * 0.75), U, -BODY_H * 1.3);
                L.pos = L.pos ? lerp(L.pos, hang, 1 - Math.exp(-12 * dt)) : hang;
                L.normal = U;
                return;
            }
            L.pos ??= target.point;
            L.swing = { from: L.pos, to: target.point, n: target.normal, hit: target, t: 0, dur: 0.07, lift: 0.05, speed: 0, drop: true };   // (a landing strikes once, under its middle)
        });

        const lift = (L, dur = stepDur) => {
            const t = landing(L, dur);
            if (!t) return false;
            const far = len(sub(t.point, L.pos));
            L.swing = { from: L.pos, to: t.point, n: t.normal, hit: t, t: 0, dur, lift: Math.min(0.7, 0.16 + far * 0.2), speed };
            L.planted = false;
            return true;
        };
        // How far a standing foot is from where it would stand if the hull stood still here.
        const astray = (L) => { const d = sub(L.pos, homeOf(L, 0)); return len(madd(d, U, -dot(d, U))); };
        // (The gait runs on through a hop off a kerb or a block: only a real flight draws the legs up.)
        if (pose.grounded || (pose.airTime ?? 1) <= 0.25) {
            const standing = legs.filter((L) => L.planted && L.pos);
            const going = speed > 0.4 || legs.some((L) => L.swing) || standing.some((L) => astray(L) > 0.3);
            if (going) {
                // Each pair's feet are in the air through its window of the cycle (from its mark,
                // `stepDur` long). A foot lifts early in its window, once a window, unless it is
                // already where it would land; one that could not lift right at the mark (it was
                // still coming down) lifts late with a quicker step, so the pairs keep together.
                phase += dt / cycle;
                if (phase >= 1) { phase -= 1; beat++; }
                const sw = stepDur / cycle;
                for (const p of [0, 1]) {
                    const into = (phase - p * 0.5 + 1) % 1;
                    if (into > sw * 0.6) continue;
                    const win = beat * 2 + p;
                    const remain = Math.max(0.08, (sw - into) * cycle);
                    legs.forEach((L, i) => {
                        if (PAIR[i] !== p || L.lastWin === win) return;
                        if (L.swing && L.swing.quick) {
                            // (A foot already stepping out of turn takes this as its step, going on
                            // from where it is in the air to come down with its partner.)
                            Object.assign(L.swing, { from: L.pos.slice(), t: 0, quick: false, win: p, into0: into, lift: 0.15 });
                            L.lastWin = win;
                            return;
                        }
                        if (!L.planted || !L.pos) return;
                        L.lastWin = win;
                        const t = landing(L, remain);
                        if (t && len(sub(t.point, L.pos)) > (speed > 0.4 ? 0.1 : 0.15) && lift(L, remain)) {
                            Object.assign(L.swing, { win: p, into0: into });
                        }
                    });
                    nextPair = p ^ 1;
                }
            } else {
                // Standing: the clock waits just short of the next pair's mark, so setting off lifts it at once.
                phase = (nextPair * 0.5 + 0.9999) % 1;
            }
            // A standing foot its leg cannot reach (left behind by a drop, a corner) goes at once,
            // the furthest first, so long as two others stand (or it is far past reaching).
            const lost = legs.filter((L) => L.planted && L.pos)
                .map((L) => ({ L, over: Math.max(len(sub(L.pos, L.hipNode.position)) - (THIGH + SHIN + 0.15), astray(L) - MAX_REACH) }))
                .filter((x) => x.over > 0).sort((a, b) => b.over - a.over);
            for (const { L, over } of lost) {
                if (legs.filter((K) => K.planted).length <= 2 && over < 0.8) break;
                if (lift(L)) { L.swing.dur = Math.min(stepDur, 0.14); L.swing.quick = true; }
                else if (over > 1) L.planted = false;   // nowhere to go and left far behind: it lets go
            }
        }

        // The hull leans to the plane its feet stand on (a foot in the air by where it will land),
        // eased, so a step does not rock it.
        const ground4 = legs.map((L) => (L.swing ? L.swing.to : L.pos));
        let up = U;
        if (ground4.every(Boolean)) {
            let n = norm(cross(sub(ground4[0], ground4[3]), sub(ground4[1], ground4[2])));
            if (dot(n, U) < 0) n = scale(n, -1);
            if (dot(n, U) > 0.6) up = norm(add(scale(U, 1.2), n));
        }
        tilt = tilt && dot(tilt, U) > 0.5 ? norm(lerp(tilt, up, 1 - Math.exp(-10 * dt))) : up;
        up = tilt;
        // Where the hull is is the controller's; the feet say only how high it rides (most of how far
        // their mean sits above or below the ground under it: down into a dent the drawn roof sags
        // below the box the capsule stands on; eased and kept small) and how it tilts.
        const planted = legs.filter((L) => L.planted && L.pos);
        let want = 0;
        if (pose.grounded) {
            // The ground as drawn straight under it (a dented roof is drawn bent below the boxes
            // the capsule rests on), and the feet's mean beside it.
            const below = raycast(madd(centre, U, 0.5), scale(U, -1), BODY_H + 4);
            const drop = below ? dot(sub(below.drawn ?? below.point, ground), U) : 0;
            const feetOff = planted.length
                ? dot(sub(scale(planted.reduce((a, L) => add(a, L.pos), [0, 0, 0]), 1 / planted.length), ground), U) : drop;
            want = Math.max(-3, Math.min(0.35, 0.65 * drop + 0.35 * feetOff));
            // ... and low enough that every planted foot below it is in its leg's reach (a foot
            // too far to the side is the next step's to bring in, not the hull's to reach down for).
            const reach = THIGH + SHIN - 0.08;
            for (const L of planted) {
                const hip = add(madd(madd(centre, U, want + L.hip[1]), R, L.hip[0]), scale(F, L.hip[2]));
                const below = -dot(sub(L.pos, ground), U);
                const d = sub(L.pos, hip), down = -dot(d, U), side = len(madd(d, U, down));
                if (below <= 0.1 || side >= reach || down <= 0) continue;
                const need = down - Math.sqrt(reach * reach - side * side);
                if (need > 0) want -= Math.min(need, below);
            }
            // ... but never into what is under it (on a post or a narrow block, its feet down
            // either side): its belly clears the surface straight below.
            want = Math.max(-3, want, drop - (BODY_H - 0.5));
        }
        rideH += (want - rideH) * (1 - Math.exp(-12 * dt));
        const sinking = legs.filter((L) => L.swing).length * 0.03 + Math.max(-0.25, Math.min(0.25, pose.squash)) * 0.5;
        const placed = madd(madd(centre, U, rideH), up, -sinking);
        body.position = placed;
        // (Its parts are laid out nose to +z; basisQuat's forward is -z.)
        body.quaternion = basisQuat(up, scale(F, -1));
        const Fb = norm(madd(F, up, -dot(F, up))), Rb = cross(Fb, up);

        legs.forEach((L) => {
            const hip = add(add(madd(placed, Rb, L.hip[0]), scale(up, L.hip[1])), scale(Fb, L.hip[2]));
            const out = scale(Rb, Math.sign(L.hip[0]));
            const k = knee(hip, L.pos, out, up);
            L.hipNode.position = hip;
            place(L.thigh, hip, k.knee, out);
            place(L.shin, k.knee, k.foot, out);
            L.footNode.position = k.foot;
            L.footNode.quaternion = basisQuat(L.normal, Fb);
        });

        // Jets: a launch's burst, and a steady burn while it thrusts.
        flameT = Math.max(0, flameT - dt);
        const burn = Math.max(pose.thrust, flameT > 0 ? flameT / 0.25 : 0);
        for (const f of flames) {
            f.visible = burn > 0.02;
            const flick = 0.85 + 0.3 * Math.random();
            f.scale = [0.7 + 0.5 * burn, (0.4 + 1.6 * burn) * flick, 0.7 + 0.5 * burn];
        }
    }

    return {
        update,
        legs,
        body,
        /** A launch: the jets flare. */
        burst() { flameT = 0.25; },
        /** The feet standing (each { pos, normal, hit }). */
        planted: () => legs.filter((L) => L.planted),
        setVisible(v) {
            body.visible = v;
            for (const L of legs) for (const n of [L.hipNode, L.thigh, L.shin, L.footNode]) n.visible = v;
        },
    };
}
