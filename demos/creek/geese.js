// geese.js — a skein of greylag geese, now and then, going over high along the
// glen: each off the wing of the one before it, beating steadily and calling.
import { hook, Rows } from "/lib/nature/build.js";
import { flier, mix } from "/lib/nature/plumage.js";
import { random, smooth, middle, landAt } from "/app/land.js";
import { fair } from "/lib/nature/weather.js";

const GREY = [0.12, 0.1, 0.085], DUSK = [0.07, 0.058, 0.05], FAWN = [0.24, 0.21, 0.18], ASH = [0.3, 0.31, 0.32], SNOW = [0.6, 0.6, 0.58], BILL = [0.5, 0.2, 0.05];
const GREYLAG = {
    body: [[0.46, 0.004, 0.005, 0.005, BILL, BILL], [0.42, 0.014, 0.018, 0.008, BILL, BILL], [0.395, 0.026, 0.03, 0.012, GREY, GREY], [0.35, 0.03, 0.033, 0.012, GREY, GREY], [0.29, 0.024, 0.026, 0.006, GREY, GREY], [0.2, 0.03, 0.033, 0, GREY, FAWN], [0.12, 0.07, 0.075, -0.004, GREY, FAWN], [0, 0.095, 0.1, -0.008, GREY, FAWN], [-0.12, 0.08, 0.082, 0, DUSK, FAWN], [-0.22, 0.045, 0.045, 0.01, SNOW, SNOW], [-0.29, 0.015, 0.015, 0.014, SNOW, SNOW]],
    shoulder: 0.06, half: 0.8,
    lead: (t) => 0.13 + 0.05 * smooth(0, 0.4, t) - 0.3 * Math.max(0, t - 0.42) ** 1.6,
    trail: (t) => -0.09 - 0.02 * t - 0.03 * t * t + (t > 0.75 ? 0.02 * (0.5 + 0.5 * Math.cos((t - 0.75) * 150)) : 0),
    // (The fore half of the arm is pale as ash, above and below, its flight feathers dark.)
    upper: (t, k) => mix(mix(ASH, GREY, smooth(0.3, 0.6, k)), DUSK, smooth(0.6, 0.9, Math.max(k, t * 0.9))),
    under: (t, k) => mix(ASH, DUSK, smooth(0.3, 0.6, k)),
    tail: [-0.24, -0.4, 0.085, -0.15, DUSK, SNOW], spans: 24,
};

const MOST = 27, HIGH = 58, FAST = 16.5, REACH = 620;
/** s before the first comes, and between two. */
const FIRST = 75, BETWEEN = [200, 420];

/** update(dt, eye, day); onCall([x, y, z]) as one of them calls. */
export async function createGeese(scene) {
    const rnd = random(2709), each = [];
    const node = scene.createInstancedMesh({ name: 'geese', mesh: flier(GREYLAG), capacity: MOST, castsShadow: false, followInstances: true });
    node.cullMargin = 0.8;
    node.visible = false;
    await hook(node, 'bird', { shoulder: GREYLAG.shoulder, wrist: 0.36, gloss: 0.3, thin: 0.12 });
    let until = FIRST, way = null, gone = 0, call = 0;
    const geese = {
        node, each, onCall: null,
        get aloft() { return Boolean(way); },
        /** Have a skein come over now, from up the glen or down it. */
        pass(eye, from = rnd() < 0.5 ? -1 : 1) {
            // A long arm and a short one behind the leader.
            const count = 13 + Math.floor(rnd() * (MOST - 13)), share = 0.3 + 0.3 * rnd(), arms = [0, 0], side = rnd() < 0.5 ? -1 : 1;
            each.length = 0;
            for (let i = 0; i < count; i++) {
                const arm = i === 0 ? 0 : arms[1] < share * i ? 1 : 0, k = i === 0 ? 0 : ++arms[arm];
                each.push({ back: 2.1 * k + 0.5 * (rnd() - 0.5), out: (arm ? -1 : 1) * side * (1.75 * k + 0.4 * (rnd() - 0.5)), own: rnd() * 6.283, pace: 0.96 + 0.08 * rnd(), beat: -0.55 * k + 0.8 * rnd(), p: [0, 0, 0] });
            }
            const z0 = eye[2] + from * REACH, z1 = eye[2] - from * REACH, x0 = middle(eye[2] + from * 160) + from * 30, x1 = middle(eye[2] - from * 160) - from * 30;
            const a = Math.atan2(x1 - x0, z1 - z0), mid = [(x0 + x1) / 2, (z0 + z1) / 2];
            way = { a, from: [mid[0] - REACH * Math.sin(a), mid[1] - REACH * Math.cos(a)], high: HIGH + 25 * rnd() };
            gone = 0;
            call = 0;
        },
        update(dt, eye, day) {
            until -= dt;
            if (until < 0 && !way) {
                until = BETWEEN[0] + (BETWEEN[1] - BETWEEN[0]) * rnd();
                // (Most in the morning and the evening; none in the dark or the rain, nor in summer, when they are in the north.)
                if (day.dark < 0.3 && !(day.warm > 0.8) && !day.grey && fair(day) && rnd() < (day.elevation < 25 ? 1 : 0.5)) geese.pass(eye);
            }
            node.visible = Boolean(way);
            if (!way || dt <= 0) return;
            // (Caught out by the dark or a shower, they make haste, and in either are soon lost to sight.)
            const late = !fair(day) || day.dark > 0.5;
            gone += FAST * (late ? 1.8 : 1) * dt;
            if (gone > 2 * REACH + 60 || (late && Math.abs(gone - REACH) > 230)) { way = null; node.visible = false; return; }
            const rows = new Rows(), s = Math.sin(way.a), c = Math.cos(way.a);
            for (const [i, b] of each.entries()) {
                b.beat += dt * 6.283 * 3.6 * b.pace;
                // Each keeps its place behind the next, never quite.
                const t = gone * 0.02, back = b.back + 0.5 * Math.sin(1.3 * t + b.own), out = b.out + 0.35 * Math.sin(1.7 * t + 2 * b.own) + 0.02 * b.back * 6 * Math.sin(0.6 * t - 0.05 * b.back);
                const along = gone - back, x = way.from[0] + along * s + out * c, z = way.from[1] + along * c - out * s;
                b.p = [x, way.high + 0.6 * Math.sin(0.9 * t + b.own) + 0.12 * Math.sin(b.beat - 1.6) - 0.06 * b.back, z];
                const lift = Math.sin(b.beat);
                rows.add(way.a, 0.01, 0.06 * Math.sin(t + b.own), 1, ...b.p, 0.1 + 0.42 * lift, -0.08 + 0.3 * Math.sin(b.beat - 0.9), 0.12 - 0.1 * Math.cos(b.beat), 0.1);
            }
            node.setInstances(rows.data);
            if ((call -= dt) < 0) {
                call = 0.15 + 0.95 * rnd() ** 1.5;
                const b = each[Math.floor(rnd() * each.length)];
                if (Math.hypot(b.p[0] - eye[0], b.p[2] - eye[2]) < 480) geese.onCall?.(b.p);
            }
        },
        /** m between the lowest of them and the land under it. */
        get room() { return Math.min(...each.map((b) => b.p[1] - landAt(b.p[0], b.p[2]))); },
    };
    return geese;
}
