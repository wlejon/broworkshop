// ball.js — a heavy soft ball that means what it does: it has no face and no limbs, only its weight, its skin and a spot it looks with.
//
//   import { createBall, drawBall, drawShadow } from '/lib/draw/ball.js';
//   const ball = createBall({ x: 400, size: 95, acts: [
//       { do: 'wait', for: 1 },
//       { do: 'look', at: [1300, -500], for: 0.8 },                  // the spot turns to it, and stays on it until it rolls
//       { do: 'roll', to: 1100, in: 1.6 },                           // back a little first; past it a little, and rocks to rest
//       { do: 'jump', high: 300, to: 1200, name: 'up' },             // gathers as deep as it is high, and is let go of where it lands
//       { do: 'bounce', high: 60 },                                  // out of that landing, without gathering
//       { do: 'pose', tall: -0.12, over: 1.5 },                      // sinks into itself
//   ] });
//   ball.marks.up;                                                    // { from, leaves, top, lands }: when, to be heard or answered
//   ball.lands;                                                       // [{ at, x, hard }]: every blow on the floor
//   drawBall(ctx, ball.at(t), { skin: '#c8452f' });
//
// The floor is y = 0 and up is negative, as on a canvas. What is written is what it wants; how that looks comes from what it weighs. A
// jump's fall is a fall; the skin is a spring that a landing drives in, stiffer the deeper; what it gains in height it loses in width; it
// turns by exactly as much as it rolls. The spot is at the pole of its own +z: rings about that pole are drawn on it.

const TAU = 2 * Math.PI, STEP = 1 / 480, KEEP = 4, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), soft = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }, ease = (u) => { u = clamp(u, 0, 1); return u * u * u * (u * (6 * u - 15) + 10); };
const turnBy = (m, w) => { const a = Math.hypot(...w); if (a < 1e-9) return m; const [x, y, z] = w.map((v) => v / a), c = Math.cos(a), s = Math.sin(a), k = 1 - c, r = [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k]; return [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => r[3 * i] * m[j] + r[3 * i + 1] * m[3 + j] + r[3 * i + 2] * m[6 + j])); };
/** How far down it reaches from its middle, stretched by q along an axis leaning th from upright. */
const reach = (r, q, th) => r * Math.hypot((1 + q) * Math.cos(th), Math.sin(th) / Math.sqrt(1 + q));

const ACTS = {
    * wait(s, a) { yield* s.stay(a.for ?? 1); },
    /** `at` a point, or a function of the time that gives one; `way` [x, y, z] a direction, z toward us. `quick` 1 a turn as it likes, 3 startled. */
    * look(s, a) { s.gaze = a.way ? () => a.way : typeof a.at === 'function' ? (t) => s.toward(a.at(t)) : () => s.toward(a.at); s.quick = a.quick ?? 1; yield* s.stay(a.for ?? 0.6); },
    /** `tall` 0 as it is, -0.2 sunk, 0.1 drawn up; `lean` how far its top is to the side, of its size; `breath` [how much, how long]. */
    * pose(s, a) { const { tall, lean } = s.hold, over = a.over ?? 0.5; if (a.breath) s.breath = a.breath; for (let t = 0; t < over; t += STEP) { const k = soft(t / over); s.hold = { tall: tall + ((a.tall ?? tall) - tall) * k, lean: lean + ((a.lean ?? lean) - lean) * k }; yield; } yield* s.stay(a.for ?? 0); },
    /** `in` s on the way; `back` how far it takes itself back first, 0 to 1; `rock` how much it goes on past it. */
    * roll(s, a) {
        const from = s.x, far = a.to - from, way = Math.sign(far), long = a.in ?? 0.5 + Math.abs(far) / (6 * s.r), back = way * s.r * 0.3 * (a.back ?? 0.5), set = 0.24 + 0.3 * (a.back ?? 0.5), w = TAU / (1.05 * Math.sqrt(s.r / 95)), end = far / long * 0.5 * (a.rock ?? 0.5);
        s.gaze = null; if (back) for (let t = 0; t < set; t += STEP) { s.go(from - back * ease(t / set)); s.want.lean = -0.16 * way * soft(t / set); s.want.tall = -0.07 * soft(t / set); yield; }
        // From rest to where it is meant to be, still with some way on it; then it rocks.
        const x0 = from - back, d = a.to - x0; for (let t = 0; t < long; t += STEP) { const u = t / long; s.go(x0 + d * ease(u) + end * long * u ** 3 * (-4 + u * (7 - 3 * u))); yield; }
        s.after = { to: a.to, amp: end / w, w, t: 0 }; yield* s.stay(a.for ?? 0.6);
    },
    /** `high` above where it stands, `to` where it comes down, `gather` s to go down for it, `hold` s down there. */
    * jump(s, a) {
        const high = a.high ?? s.r, k = Math.min(1, Math.sqrt(high / (5 * s.r))), down = -(0.1 + 0.28 * k) * (a.deep ?? 1), set = a.gather ?? 0.22 + 0.36 * k, way = Math.sign((a.to ?? s.x) - s.x);
        for (let t = 0; t < set + (a.hold ?? 0.06 + 0.12 * k); t += STEP) { s.want.tall = (down - s.hold.tall) * soft(t / set); s.want.lean = way * 0.12 * soft(t / set); yield; }
        yield* s.leap(high, a);
    },
    /** Out of a landing: at its deepest it pushes. */
    * bounce(s, a) { for (let t = 0; s.qv < 0 && t < 0.4; t += STEP) yield; yield* s.leap(a.high ?? s.r, a); },
    /** It cannot keep still. */
    * shiver(s, a) { const x = s.x, much = a.much ?? 1, long = a.for ?? 0.8; for (let t = 0; t < long; t += STEP) { const k = Math.sin(Math.PI * t / long) ** 0.7 * much; s.want.tall = 0.05 * k * Math.sin(TAU * 7.5 * t); s.go(x + 2.2 * k * Math.sin(TAU * 11 * t), false); yield; } s.go(x, false); },
};

/**
 * A ball and all it does. `size` its radius (px), `g` the pull on it (px/s²: less is bigger, further off), `soft` how long its skin swings (s),
 * `calm` how soon that dies (0.1 jelly, 0.5 leather). `acts` one after another, each with a `name` if its times are wanted, and until `until`
 * it goes on being where it is.
 */
export function createBall({ x = 0, size = 95, acts = [], until = 0, g = 2600, soft: swing = 0.36, calm = 0.26, breath = [0.012, 3.4], way = [0, 0, 1] }) {
    const r = size, w0 = TAU / swing, log = [], marks = {}, lands = [], s = {
        r, x, vx: 0, ax: 0, c: r, vc: 0, q: 0, qv: 0, th: 0, lean: 0, lv: 0, R: [1, 0, 0, 0, 1, 0, 0, 0, 1], w: [0, 0, 0], gaze: () => way, quick: 1, on: true, t: 0, hold: { tall: 0, lean: 0 }, want: { tall: 0, lean: 0 }, breath, pushed: 0, slid: 0, after: null, push: 0, phase: 0,
        /** Where the spot goes to look at a point: half to it and half to us, or it would be out of sight. */
        toward([X, Y]) { const d = [X - s.x, Y + s.c], l = Math.hypot(...d) || 1, k = Math.min(1, l / (1.5 * r)); return [d[0] / l * k, d[1] / l * k, 0.72]; },
        go(to, rolls = true) { s.next = to; s.rolls = rolls; s.after = null; },
        * stay(long) { for (let t = 0; t < long; t += STEP) yield; },
        * leap(high, a) {
            const mark = s.mark, v = Math.sqrt(2 * g * high), q0 = s.q, top = 0.08, a0 = (v / r) ** 2 / (2 * Math.max(0.12, top - q0)), T = 2 * v / g, vx = ((a.to ?? s.x) - s.x) / (T + v / r / a0 * 0.5);
            s.qv = Math.max(0, s.qv); s.push = a0; s.after = null; while (s.q < top) { s.vx = vx * clamp((s.q - q0) / (top - q0), 0, 1); s.go(s.x + s.vx * STEP, !s.gaze); s.want.lean = 0; yield; }
            s.push = 0; s.on = false; s.vc = v; s.vx = vx; s.qv *= 0.25; if (!s.gaze || a.spin != null) { s.gaze = null; s.w = [0, 0, a.spin != null ? a.spin * TAU / T : vx / r * 0.45]; }
            mark.leaves = s.t; mark.top = s.t + v / g; mark.high = high; while (!s.on) yield; mark.lands = s.t;
        },
    };
    const step = () => {
        const { want, hold } = s, u = s.vx; s.phase += STEP / s.breath[1];
        if (s.on) {
            // Where it is on the floor, by what it wants or by the rest of its rocking.
            let to = s.next; if (to == null && s.after) { const a = s.after; a.t += STEP; to = a.to + a.amp * Math.exp(-2.6 * a.t) * Math.sin(a.w * a.t); s.rolls = true; if (a.t > 2.5) s.after = null; }
            if (to == null) { s.slid *= Math.exp(-STEP / 0.1); to = s.x + s.slid * STEP; s.rolls = true; } else s.slid = 0;
            const dx = to - s.x; s.x = to; s.vx = dx / STEP; if (s.rolls && Math.abs(dx) > 1e-7 && (!s.gaze || Math.abs(s.vx) > 0.5 * r)) { s.R = turnBy(s.R, [0, 0, dx / r]); s.w = [0, 0, 0]; }
            const Q = hold.tall + want.tall + s.breath[0] * Math.sin(TAU * s.phase), e = s.q - Q, force = s.push || -w0 * w0 * (e < 0 ? e / Math.max(0.12, 1 - (s.q / 0.56) ** 2 * (s.q < 0 ? 1 : 0)) : e) - 2 * calm * w0 * s.qv;
            s.qv += force * STEP; s.q = clamp(s.q + s.qv * STEP, -0.52, 0.5); s.th *= Math.exp(-STEP / 0.07); s.c = reach(r, s.q, s.th); s.vc = 0;
        } else {
            s.vc -= g * STEP; s.c += s.vc * STEP; s.x += s.vx * STEP; const speed = Math.hypot(s.vc, s.vx), Q = 0.11 * Math.min(1, speed / (9 * r)) ** 1.5; s.qv += (-w0 * w0 * 1.6 * (s.q - Q) - 2 * calm * 1.4 * w0 * s.qv) * STEP; s.q += s.qv * STEP;
            s.th += (Math.atan2(s.vx * Math.tanh(s.vc / 300), Math.abs(s.vc) + 300) - s.th) * STEP / 0.05; const low = reach(r, s.q, s.th);
            if (s.c <= low && s.vc < 0) { s.on = true; s.c = low; s.qv = s.vc / r * 0.62; s.slid = s.vx * 0.3; lands.push({ at: s.t, x: s.x, hard: -s.vc }); s.vc = 0; }
        }
        s.next = null; s.ax += ((s.vx - u) / STEP - s.ax) * STEP / 0.03;
        // Its top comes after its foot.
        const L = hold.lean + want.lean - (s.on ? clamp(s.ax / g * 0.5, -0.25, 0.25) : 0); s.lv += (-190 * (s.lean - L) - 9 * s.lv) * STEP; s.lean += s.lv * STEP; want.tall *= Math.exp(-STEP / 0.03); want.lean *= Math.exp(-STEP / 0.06);
        if (s.gaze) { const d = s.gaze(s.t), l = Math.hypot(...d), n = [s.R[2], s.R[5], s.R[8]], m = d.map((v) => v / l); let ax = [n[1] * m[2] - n[2] * m[1], n[2] * m[0] - n[0] * m[2], n[0] * m[1] - n[1] * m[0]]; const sin = Math.hypot(...ax), cos = n[0] * m[0] + n[1] * m[1] + n[2] * m[2], angle = Math.atan2(sin, cos); ax = sin > 1e-4 ? ax.map((v) => v / sin * angle) : cos < 0 ? [0, angle, 0] : [0, 0, 0]; const k = 9 * s.quick; s.w = s.w.map((v, i) => v + (k * k * ax[i] - 1.5 * k * v) * STEP); }
        else if (s.on) s.w = s.w.map((v) => v * Math.exp(-STEP / 0.08));
        s.R = turnBy(s.R, s.w.map((v) => v * STEP)); s.t += STEP;
    };
    let n = 0; const keep = () => { if (n++ % KEEP === 0) log.push({ x: s.x, y: -s.c, tall: s.q, axis: s.th, lean: s.lean, turn: s.R, up: s.c - reach(r, s.q, s.th), on: s.on, vx: s.vx, vy: -s.vc, size: r }); };
    for (const a of acts) { if (!Object.hasOwn(ACTS, a.do)) throw new Error(`ball: it cannot '${a.do}'; it can ${Object.keys(ACTS).join(', ')}`); s.mark = { from: s.t }; if (a.name) marks[a.name] = s.mark; for (const _ of ACTS[a.do](s, a)) { keep(); step(); } s.mark.to = s.t; }
    while (s.t < until) { keep(); step(); } keep();
    return {
        marks, lands, until: s.t, size: r,
        /** How it is at a moment: `x`, `y` its middle, `up` how far it is off the floor, `tall`, `axis`, `lean`, `turn` (a matrix), `on` the floor or not, `vx`, `vy`. */
        at(t) { const f = clamp(t / STEP / KEEP, 0, log.length - 1), i = Math.floor(f), k = f - i, a = log[i], b = log[Math.min(log.length - 1, i + 1)]; if (k < 1e-6) return a; const out = { ...(k < 0.5 ? a : b) }; for (const e of ['x', 'y', 'tall', 'axis', 'lean', 'up', 'vx', 'vy']) out[e] = a[e] + (b[e] - a[e]) * k; return out; },
    };
}

/** From a point of the round, still ball [x, y, z], as it is turned, to where that is on the page: [x, y, z]. */
export function skinOf(b) {
    const { size: r, tall: q, axis } = b, long = 1 + q, wide = 1 / Math.sqrt(long), sx = Math.sin(axis), sy = -Math.cos(axis), low = reach(r, q, axis), press = b.on ? r * clamp(0.035 - 0.22 * q, 0, 0.12) : 0, m = b.turn;
    const lay = ([X, Y, Z]) => {
        const along = X * sx + Y * sy, x = X * wide + sx * along * (long - wide), y = Y * wide + sy * along * (long - wide); let h = low - y * r; const full = h;
        // Its foot is flat, the flatter the more is on it.
        if (press) { const p = h - press, k = press * 0.9; h = (p + Math.sqrt(p * p + k * k)) / 2 * (2 * low / (2 * low - press)); }
        return [b.x + x * r + b.lean * full, b.y + low - h, Z];
    };
    return { lay, on: ([x, y, z]) => lay([m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z]), outline: (n = 72) => Array.from({ length: n }, (_, i) => lay([Math.cos(i / n * TAU), Math.sin(i / n * TAU), 0])), turned: ([x, y, z]) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z] };
}

const trace = (ctx, p) => { ctx.beginPath(); p.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); };

/**
 * The ball in flat paint: `skin` its colour, `rings` [[from, to, colour], ...] in degrees from the middle of the spot, `shade` and `shine` laid
 * over them, `light` where that comes from. The line round it is the caller's, by what is given back: its outline.
 */
export function drawBall(ctx, b, { skin = '#c8452f', rings = [[0, 27, '#f3e3c3'], [0, 6.5, '#3a2430'], [54, 63, '#f3e3c3'], [122, 131, '#f3e3c3']], shade = 'rgba(70,16,48,0.34)', shine = 'rgba(255,240,214,0.55)', light = [-0.5, -0.7] } = {}) {
    const s = skinOf(b), out = s.outline(), N = 72, R = b.size; ctx.save(); trace(ctx, out); ctx.fillStyle = skin; ctx.fill(); ctx.clip();
    for (const [from, to, color] of rings) {
        ctx.fillStyle = color; ctx.beginPath(); const at = (deg, i) => { const a = deg / 360 * TAU, p = i / N * TAU; return s.turned([Math.sin(a) * Math.cos(p), Math.sin(a) * Math.sin(p), Math.cos(a)]); };
        // What has gone round the side ends at the side.
        const put = (p) => { if (p[2] >= 0) return s.lay(p); const l = Math.hypot(p[0], p[1]) || 1; return s.lay([p[0] / l, p[1] / l, 0]); };
        for (let i = 0; i < N; i++) { const q = [at(from, i), at(from, i + 1), at(to, i + 1), at(to, i)]; if (q.every((p) => p[2] < 0)) continue; const e = q.map(put); let area = 0; for (let k = 0; k < 4; k++) area += e[k][0] * e[(k + 1) % 4][1] - e[(k + 1) % 4][0] * e[k][1]; if (area < 0) e.reverse(); const [cx, cy] = [0, 1].map((d) => (e[0][d] + e[1][d] + e[2][d] + e[3][d]) / 4); e.forEach(([x, y], k) => { const l = Math.hypot(x - cx, y - cy) || 1, X = x + (x - cx) / l * 0.5, Y = y + (y - cy) / l * 0.5; k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath(); }
        ctx.fill();
    }
    // The side away from the light: all but a round that is moved toward it.
    const l = Math.hypot(...light), [lx, ly] = light.map((v) => v / l), lit = Array.from({ length: 48 }, (_, i) => s.lay([Math.cos(i / 48 * TAU) * 0.98 + lx * 0.3, Math.sin(i / 48 * TAU) * 0.98 + ly * 0.3, 0]));
    ctx.beginPath(); ctx.rect(b.x - 3 * R, b.y - 3 * R, 6 * R, 6 * R); lit.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fillStyle = shade; ctx.fill('evenodd');
    const [hx, hy] = s.lay([lx * 0.66, ly * 0.66, 0]); ctx.translate(hx, hy); ctx.rotate(Math.atan2(ly, lx) + Math.PI / 2); ctx.beginPath(); ctx.ellipse(0, 0, R * 0.17, R * 0.075, 0, 0, TAU); ctx.fillStyle = shine; ctx.fill(); ctx.restore();
    return out;
}

/** Its shadow on the floor, that says how high it is: small, dark and close under it, wide and faint from high up. */
export function drawShadow(ctx, b, { color = '60,24,44', dark = 0.5, flat = 0.17, shift = 0.12, from = 0 } = {}) {
    const k = 1 / (1 + b.up / (3 * b.size)), wide = b.size * (1 / Math.sqrt(1 + b.tall)) * (0.94 + 0.55 * (1 - k)), x = b.x + shift * (b.size + b.up), y = from + b.size * 0.03, g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [o, a] of [[0, 1], [0.25 + 0.5 * k, 0.92], [1, 0]]) g.addColorStop(o, `rgba(${color},${(dark * a * (0.25 + 0.75 * k)).toFixed(3)})`);
    ctx.save(); ctx.translate(x, y); ctx.scale(wide * 1.12, wide * flat * 1.2); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.fill(); ctx.restore();
}
