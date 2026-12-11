// flocks.js — birds on the wing over a place, kind by kind. Each steers
// itself, leaning into its turns as far as they are tight, and keeps off the
// land and the eye; or it soars in circles that wander. None fly by night or
// under rain: what was about goes off before it is gone.
import { hook, Rows } from "/lib/nature/build.js";
import { random } from "/lib/nature/noise.js";
import { flier } from "/lib/nature/plumage.js";
import { fair } from "/lib/nature/weather.js";

/** Steer b for dt s towards where it is bound, off the land and the eye. */
function fly(kind, b, dt, eye, rnd, high) {
    b.left -= dt;
    let to = b.to.map((v, i) => v - b.p[i]), far = Math.hypot(...to);
    if (far < (kind.near ?? 2.5) || b.left < 0) {
        b.to = kind.next(eye, rnd);
        b.left = (kind.bound ?? 2) * (1 + 2 * rnd());
        b.pace = kind.speed[0] + (kind.speed[1] - kind.speed[0]) * rnd();
        to = b.to.map((v, i) => v - b.p[i]);
        far = Math.hypot(...to);
    }
    const want = to.map((v) => v / far), { steep = 1 } = kind;
    want[1] = Math.max(-steep, Math.min(steep, want[1]));
    // Over what the land will be a third of a second on.
    const ahead = [0, 0.18, 0.4].map((t) => high(b.p[0] + b.v[0] * t, b.p[2] + b.v[2] * t));
    const room = b.p[1] - Math.max(...ahead) - kind.floor;
    if (room < 1) want[1] += 1.6 * (1 - Math.max(-1, room));
    // Past the eye, not through it.
    const off = b.p.map((v, i) => v - eye[i]), near = Math.hypot(...off);
    if (near < 4) for (let i = 0; i < 3; i++) want[i] += off[i] / near * (4 - near) * 0.9;
    const speed = Math.hypot(...b.v), way = b.v.map((v) => v / speed), n = Math.hypot(...want);
    // It turns as hard as it can, and no harder at once.
    let side = want.map((v, i) => v / n - way[i]);
    const hard = Math.hypot(...side), most = Math.min(kind.turn, hard * 4);
    side = side.map((v) => v / Math.max(hard, 1e-4) * most);
    for (let i = 0; i < 3; i++) b.a[i] += (side[i] - b.a[i]) * Math.min(1, dt * kind.quick);
    const pace = b.pace - 0.25 * b.v[1], next = speed + (pace - speed) * Math.min(1, dt * 1.5);
    const turned = way.map((v, i) => v + b.a[i] * dt), m = Math.hypot(...turned);
    for (let i = 0; i < 3; i++) { b.v[i] = turned[i] / m * next; b.p[i] += b.v[i] * dt; }
    // Where the land would yet come too near under it, it is borne up, in
    // time to be over what it comes to in the next two seconds.
    let lift = 0;
    for (let t = 0; t < 2.1; t += 0.2) lift = Math.max(lift, (high(b.p[0] + b.v[0] * t, b.p[2] + b.v[2] * t) + 0.8 * kind.floor - b.p[1]) / Math.max(t - 0.1, 0.15) - b.v[1]);
    b.lift += (lift - b.lift) * Math.min(1, dt * 12);
    b.p[1] = Math.max(b.p[1] + b.lift * dt, high(b.p[0], b.p[2]) + 0.15 * kind.floor);
    b.yaw = Math.atan2(b.v[0], b.v[2]);
    b.tilt = -Math.asin(b.v[1] / next) * 0.9;
    // Leant as a thing held up by its wings leans to turn so.
    const round = (b.a[0] * Math.cos(b.yaw) - b.a[2] * Math.sin(b.yaw)) * next;
    const lean = Math.max(-kind.lean, Math.min(kind.lean, -Math.atan2(round, 9.8)));
    b.roll += (lean - b.roll) * Math.min(1, dt * 10);
    b.hard = Math.abs(round) / 14;
}

/** Round and round, its circles wandering after kind.round(b, own, eye, going)'s middle. */
function soar(kind, b, dt, eye, own, going, high) {
    b.t += dt;
    const r = 34 + 9 * Math.sin(b.t * 0.05 + own), w = 9.5 / r * (own % 2 ? -1 : 1), mid = kind.round(b, own, eye, going);
    b.a0 += w * dt;
    // (Its circles follow the eye at a glider's leisure; home it goes straighter.)
    b.mid ??= [...mid];
    const fast = (going ? 15 : 4) * dt;
    for (const [i, c] of mid.entries()) b.mid[i] += Math.max(-fast, Math.min(fast, c - b.mid[i]));
    const x = b.mid[0] + r * Math.cos(b.a0), z = b.mid[1] + r * Math.sin(b.a0), up = Math.max(36 + 4 * own + 9 * Math.sin(b.t * 0.03 + own), high(x, z) + 18);
    b.high = (b.high ?? up) + Math.max(-2 * dt, Math.min(2 * dt, up - (b.high ?? up)));
    b.p = [x, b.high, z];
    b.yaw = Math.atan2(-Math.sin(b.a0) * w, Math.cos(b.a0) * w);
    b.tilt = 0.02;
    b.roll = 0.28 * Math.sign(w);
}

/**
 * `kinds` by name, over landAt(x, z) (the water at 0): shape (plumage.js's
 * flier's), count, wrist, gloss, thin (bird.bk's); when(day), whether they
 * are about; gone, how far off (m) one going home is out of sight; wings(b,
 * dt, rnd) -> [the arm's lift, the hand's, how far it is folded, the tail's
 * spread]. One that flies from place to place has next(eye, rnd), the next of
 * them, `bound`, s it keeps to one (to thrice that), `near`, m from it that
 * is there, home(eye, rnd, going), whence it comes or whither it goes, speed,
 * turn (rad/s), quick, lean, steep (how much of its way it climbs or falls at
 * the most), and floor, m it keeps over the land; one that soars, round().
 */
export async function createFlocks(scene, landAt, kinds) {
    const rnd = random(5150), flocks = {}, high = (x, z) => Math.max(0, landAt(x, z));
    for (const [name, kind] of Object.entries(kinds)) {
        const birds = Array.from({ length: kind.count }, () => ({
            p: [0, 5, 0], v: [0, 0, 8], a: [0, 0, 0], to: [0, 5, 0], left: -1, pace: 8, yaw: 0, tilt: 0, roll: 0, hard: 0, lift: 0,
            beat: rnd() * 6, work: 0, bout: rnd(), stroking: false, a0: rnd() * 6.283, t: rnd() * 100,
        }));
        const node = scene.createInstancedMesh({ name, mesh: flier(kind.shape), capacity: kind.count, castsShadow: false, followInstances: true });
        node.cullMargin = 0.7;
        node.visible = false;
        await hook(node, 'bird', { shoulder: kind.shape.shoulder, wrist: kind.wrist, gloss: kind.gloss, thin: kind.thin });
        flocks[name] = { node, birds, kind };
    }
    return {
        flocks,
        /** Fly them on dt s about the eye, those of the hour. */
        update(dt, eye, day) {
            for (const [name, { node, birds, kind }] of Object.entries(flocks)) {
                const out = kind.when(day) && fair(day), flies = Boolean(kind.next);
                if (out && flies && (!node.visible || birds.every((b) => Math.hypot(b.p[0] - eye[0], b.p[2] - eye[2]) > kind.gone + 40))) {
                    // They come in from where they go home to; or, as the place is first seen, are there.
                    for (const b of birds) {
                        b.p = flocks[name].seen ? kind.home(eye, rnd) : kind.next(eye, rnd);
                        const way = [eye[0] - b.p[0], eye[2] - b.p[2]], l = Math.hypot(...way) + 0.01;
                        b.v = [8 * way[0] / l + 0.01, 0, 8 * way[1] / l];
                        b.left = -1;
                    }
                    flocks[name].seen = true;
                }
                // (Out of the light a small one is lost to sight a good deal sooner.)
                const lost = flies ? kind.gone * (1 - 0.58 * (day.dark ?? 0)) : kind.gone;
                const going = !out && node.visible && birds.some((b) => Math.hypot(b.p[0] - eye[0], b.p[2] - eye[2]) < lost);
                node.visible = out || going;
                if (!node.visible) continue;
                const rows = new Rows();
                for (const [i, b] of birds.entries()) {
                    b.home = going && flies ? b.home ?? kind.home(eye, rnd, true) : null;
                    if (b.home) { b.to = b.home; b.left = 9; b.pace = 1.4 * kind.speed[1]; }
                    if (flies) fly(kind, b, dt, eye, rnd, high); else soar(kind, b, dt, eye, i, going, high);
                    rows.add(b.yaw, b.tilt, b.roll, 1, ...b.p, ...kind.wings(b, dt, rnd));
                }
                node.setInstances(rows.data);
            }
        },
    };
}
