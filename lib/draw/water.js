// water.js — water as it is drawn: a splash, its drops and rings, and a wave that gets up, hangs, and comes down.
//
//   import { createBreaker, createSplash, createWake } from '/lib/draw/water.js';
//   const wake = createWake({ from: (t) => [boat(t) - 130, 20] });         drawShapes(ctx, wake.at(t), { fill: '#eee', ink: '#123' });
//   const splash = createSplash({ at: [600, 0], size: 120, time: 3.2 });
//   splash.draw(ctx, t, { water: '#4a8', light: '#cfe', ink: '#123', width: 4, before: () => theThing(ctx) });
//   const wave = createBreaker({ height: 420, x: (t) => 200 - 60 * t, rises: [0, 3], curls: 3, breaks: 4.4, gone: 8 });
//
// All of it is a function of the time, and all that flies goes up and comes down as things do, by one `g`: that is where weight
// comes from, and why a large splash is slow and a small one quick. Lengths are the picture's, y down; times are seconds.
import { chance, handLine, ink as stroke, waver } from '/lib/draw/line.js';
import { drawShapes, massOf } from '/lib/draw/smoke.js';

const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), soft = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, k) => a + (b - a) * k;

const along = (list, i) => { const k = Math.min(list.length - 2, Math.floor(i)), f = i - k; return [mix(list[k][0], list[k + 1][0], f), mix(list[k][1], list[k + 1][1], f)]; };

/** A drop at [x, y] that goes [vx, vy] a second: round at rest, long and pointed behind when it is quick. */
export function dropShape([x, y], r, [vx, vy] = [0, 0]) {
    const v = Math.hypot(vx, vy), long = Math.min(1.9, v / 420), a = Math.atan2(vy, vx), c = Math.cos(a), s = Math.sin(a), thin = 1 / Math.sqrt(1 + long * 0.5);
    return Array.from({ length: 24 }, (_, i) => { const q = i / 24 * TAU, u = Math.cos(q), behind = u < 0 ? 1 + long : 1, w = Math.sin(q) * thin * (u < 0 ? 1 - Math.min(0.75, long * 0.6) * u * u : 1), p = u * behind * r, o = w * r; return [x + c * p - s * o, y + s * p + c * o]; });
}

/** Rings on water about a place: [{ points, width }] lines, broken where they were weak from the start, more as they widen. */
export function ringsAt([x, y], a, { size = 100, speed = size * 1.5, flat = 0.28, count = 3, apart = 0.22, life = 2.4, seed = 1 } = {}) {
    const out = [];
    for (let k = 0; k < count; k++) {
        const b = a - k * apart, u = b / life; if (b <= 0 || u >= 1) continue; const r = size * 0.35 + speed * (1 - Math.exp(-b * 0.9)) / 0.9; let run = [];
        const shut = () => { if (run.length > 4) out.push({ points: run, width: (1 - u) ** 0.7 * (1 - 0.2 * k) }); run = []; };
        for (let i = 0; i <= 96; i++) { const q = i / 96 * TAU - Math.PI / 2, hold = 0.5 + 0.5 * waver(2.2 * Math.cos(q) + 7 + k * 5, seed) * 0.6 + 0.2 * waver(3 * Math.sin(q) + 20, seed + k); if (hold > 0.1 + 0.95 * u ** 0.8) run.push([x + r * Math.cos(q), y + r * Math.sin(q) * flat]); else shut(); }
        shut();
    }
    return out;
}

/**
 * The foam a boat leaves: lump after lump, let go at `from(t)` every `every` s between `since` and `until`. Each hops (`hop`, lengths a second
 * upward), lies down, spreads at `spread` [x, y] a second as it was let go, one to one side and one to the other, and opens from its middle till a
 * broken ring of it is left. `level(x, t)` is how high the water stands there now, if it is not still. at(t) as in smoke.js.
 */
export function createWake({ from, since = 0, until = 1e9, every = 0.11, life = 2.6, size = 18, hop = 0, spread = [0, 10], flat = 0.42, g = 1500, level = null, seed = 1, step = 2.5, shade = [0, -0.3] }) {
    const lump = (i, t) => {
        const c = (k) => chance(seed, i, k), b = i * every, long = life * (0.65 + 0.35 * c(1)), a = t - b, u = a / long; if (a <= 0 || u >= 1) return null;
        const side = i % 2 ? 1 : -1, v = hop * (0.4 + 0.6 * c(2)), h = Math.max(0, v * a - g * a * a / 2), [X, Y] = from(b), r = size * (0.6 + 0.5 * c(3)) * soft(-0.05, 0.14, u) * (1 + 0.5 * u), x = X + spread[0] * a + side * r * 0.3 + (c(4) - 0.5) * size * 0.6, y = Y + (level ? level(x, t) : 0) + (0.55 + 0.45 * side * c(5)) * spread[1] * a - h, turn = c(6) * TAU, e = soft(0.3, 1, u);
        const circles = Array.from({ length: 7 }, (_, k) => { const q = turn + k / 6 * TAU; return k === 6 ? [x, y, r * 0.75] : [x + Math.cos(q) * r * 0.8, y + Math.sin(q) * r * 0.8 * flat, r * (0.42 + 0.2 * chance(seed, i, 10 + k))]; });
        const bites = e > 0 ? [[x, y, r * 1.25 * e], ...[0, 1, 2].map((k) => { const q = turn + 0.5 + k * 2.1; return [x + Math.cos(q) * r * 1.1, y + Math.sin(q) * r * 1.1 * flat, r * 1.05 * clamp(e * 1.5 - 0.3 - 0.12 * k)]; })] : []; return { circles, bites };
    };
    return { at(t) { const out = []; for (let i = Math.max(Math.ceil(since / every), Math.ceil((t - life) / every)); i * every <= Math.min(t, until); i++) { const l = lump(i, t); if (l) out.push(l); } return { ...massOf(out, { round: size * 0.25, between: size * 0.3, step, flat, shade: shade && [shade[0] * size, shade[1] * size] }), lines: [] }; } };
}

/**
 * Something heavy has gone into the water. `size` is the thing's half width; `strong` how hard it went in. A sheet is thrown up in a ring and goes to
 * fingers; each finger lets go of drops; the sheet falls; then the hole shuts, and a column gets up in its middle, lets go of one large drop, and sinks.
 */
export function createSplash({ at: [X, Y], size = 100, time = 0, strong = 1, g = 1500, flat = 0.28, fingers = 11, seed = 1, column = 1 }) {
    const up = Math.sqrt(2 * g * size * 2.1 * strong), T = 2 * up / g, c = (...k) => chance(seed, ...k), W = 180;
    const each = Array.from({ length: fingers }, (_, i) => ({ a: (i + 0.55 * (c(i, 1) - 0.5)) / fingers * TAU + 0.2, v: 0.74 + 0.26 * c(i, 2), thin: 0.6 + 0.5 * c(i, 3) }));
    const radius = (t) => size * (0.75 + 0.95 * (1 - Math.exp(-t / (T * 0.42)))), lean = 0.32;
    // How fast the rim went up at each place round it: the sheet, and the fingers out of it.
    const speeds = Array.from({ length: W + 1 }, (_, i) => { const q = i / W * TAU; let k = 0.5 + 0.06 * waver(q * 1.3, seed); for (const f of each) { const d = Math.atan2(Math.sin(q - f.a), Math.cos(q - f.a)) * fingers / TAU; k = Math.max(k, mix(0.5, f.v, Math.exp(-((d / (0.26 * f.thin)) ** 2)))); } return k * up; });
    const rise = (v, t) => Math.max(0, v * t - g * t * t / 2), rim = (i, t) => { const q = i / W * TAU, h = rise(speeds[i], t), r = radius(t) + lean * h * (0.7 + 0.5 * t / T); return [X + r * Math.cos(q), Y + r * Math.sin(q) * flat - h, h]; }, foot = (i, t) => { const q = i / W * TAU, r = radius(t); return [X + r * Math.cos(q), Y + r * Math.sin(q) * flat]; };
    // Drops: from each finger's end when it is thinnest, two of them, and more quickly than it by a little.
    const drops = each.flatMap((f, i) => [0, 1].map((k) => { const n = Math.round(((f.a % TAU) + TAU) % TAU / TAU * W), t0 = f.v * up / g * (0.42 + 0.3 * k + 0.1 * c(i, k, 5)), p = rim(n, t0), q = rim(n, t0 - 0.01), more = 1.05 + 0.2 * c(i, k, 6); return { t0, p, v: [(p[0] - q[0]) * 100 * more + 30 * (c(i, k, 8) - 0.5), (p[1] - q[1]) * 100 * more - up * 0.1 * more], r: size * (0.07 + 0.07 * c(i, k, 7)) * (k ? 0.7 : 1), ground: Y + Math.sin(f.a) * flat * size * 2, front: Math.sin(f.a) > 0 }; }));
    // The column: later, slower to come, one thick thing with a round head.
    const t1 = T * 0.62, cup = Math.sqrt(2 * g * size * 2.6 * strong * column), Tc = 2 * cup / g, head = size * 0.2 * Math.sqrt(column), off = cup / g * 0.9;
    const ball = { t0: t1 + off, p: [X, Y - rise(cup, off) - head * 0.4], v: [size * 0.12, -(cup - g * off) - up * 0.05], r: head, ground: Y, front: true };
    const flying = (d, t) => { const a = t - time - d.t0; if (a < 0) return null; const p = [d.p[0] + d.v[0] * a, d.p[1] + d.v[1] * a + g * a * a / 2]; return p[1] > d.ground && a > 0.05 ? null : { p, v: [d.v[0], d.v[1] + g * a] }; };
    const lands = (d) => { const v = d.v[1], h = d.ground - d.p[1]; return time + d.t0 + (-v + Math.sqrt(Math.max(0, v * v + 2 * g * h))) / g; };
    const events = [{ at: time, what: 'in', big: 1 }, ...[...drops, ball].map((d) => ({ at: lands(d), what: 'drop', big: d.r / size, p: [d.p[0] + d.v[0] * (lands(d) - time - d.t0), d.ground] }))].sort((a, b) => a.at - b.at);
    const wall = (t, from, to) => { const top = [], low = []; for (let i = from; i <= to; i++) { const j = (i + W) % W, p = rim(j, t), q = foot(j, t); top.push(p); low.push(q); } return { top, low, tall: Math.max(...top.map((p) => p[2])) }; };

    return {
        events, ends: time + Math.max(T, t1 + Tc) + 1.4,
        /** Draws it. `before()` is called between its far side and its near one: for what is going in. */
        draw(ctx, t, { water = '#4b8fa3', light = '#d6eef0', ink = '#1f2a3a', width = 4, seed: s = 1, before = null } = {}) {
            const a = t - time; if (a < 0) { before?.(); return; } const pen = { closed: false, color: ink, seed: s, wander: 0.7, heavy: 0.25 };
            for (const r of ringsAt([X, Y], a - 0.05, { size: size * 1.5, speed: size * 1.9, flat, life: 2.6 * Math.sqrt(size / 100) + 0.6, seed })) handLine(ctx, r.points, { ...pen, width: width * r.width * 0.8 });
            for (const e of events) if (e.what === 'drop') for (const r of ringsAt(e.p, t - e.at, { size: size * (0.12 + e.big * 0.6), count: e.big > 0.15 ? 2 : 1, flat, life: 0.5 + 2 * e.big, seed: seed + 3 })) stroke(ctx, r.points, { width: width * 0.6 * r.width, color: ink, seed: s, wander: 0.3 });
            const fill = (p, color) => { ctx.fillStyle = color; ctx.beginPath(); p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); }, shown = (l) => (x, y, i) => i >= 0 && l > 0;
            const side = (from, to, color) => { const w = wall(a, from, to); if (w.tall < 1.5) return; const f = color === water ? wall(a, from - 4, to + 4) : { top: w.top, low: w.low.slice(9, -9) }; fill([...f.top, ...[...f.low].reverse()], color); /* (the near side covers the far one's two edges) */handLine(ctx, w.top.map(([x, y]) => [x, y]), { ...pen, width, reach: 180, show: shown(w.tall) }); };
            if (a < T) side(W / 2, W, light); before?.();
            const b = a - t1; if (b > 0 && b < Tc) {
                const h = rise(cup, b), let_go = soft(off * 0.72, off, b), after = soft(off, off + Tc * 0.2, b), base = size * 0.62 * Math.sqrt(column) * (0.7 + 0.6 * soft(0, Tc, b)), n = 26, L = [], R = [];
                // Its waist thins till the head is let go; what is left behind draws itself in to a rounded end.
                for (let i = 0; i <= n; i++) { const k = i / n, y = Y - h * k, neck = head * mix(1, 0.62, k), bulb = head * Math.sqrt(clamp(1 - ((k - 1 + head / Math.max(h, head)) * Math.max(h, head) / head) ** 2)) * (1 - after * 0.45), waist = k > 1 - 2.2 * head / Math.max(h, head) ? 1 - let_go * 0.95 * (1 - after) : 1, w = Math.max(base * Math.exp(-k * h / (size * 0.42)), Math.max(k < 1 - head / Math.max(h, head) ? neck * waist : 0, bulb * (b < off ? 1 : 0.8)) * soft(0, head * 1.2, h)), x = X + size * 0.1 * k * k; L.push([x - w, y + base * 0.1 * Math.cos(k * 1.5)]); R.push([x + w, y + base * 0.1 * Math.cos(k * 1.5)]); }
                const line = [...L, ...R.reverse()]; fill(line, water); fill(L.map(([x, y], i) => [mix(x, R[n - i][0], 0.2), y]).concat([...L].reverse().map(([x, y], j) => { const i = n - j; return [mix(x, R[n - i][0], 0.42), y]; })), light); handLine(ctx, line, { ...pen, width });
            }
            if (a < T) side(0, W / 2, water);
            for (const d of [...drops, ball]) { const f = flying(d, t); if (!f) continue; const p = dropShape(f.p, d.r * (d === ball ? 1 : soft(0, 0.05, t - time - d.t0) * 0.5 + 0.5), f.v); fill(p, d === ball ? water : light); handLine(ctx, p, { ...pen, closed: true, width: width * clamp(d.r / (width * 3), 0.4, 0.9) }); }
        },
    };
}

/**
 * A wave that breaks. `x(t)` is where its crest is; it goes toward `way` (-1: to the left). It gets up from `rises[0]` to `rises[1]`, its lip goes
 * over from `curls` on and falls by its weight to the water, and from then (`breaks`, given back) it is foam, that climbs, spreads, opens in holes, and is `gone` s later nothing.
 */
export function createBreaker({ x, y = 0, height = 400, way = -1, rises = [0, 3], curls = 2.8, hang = 1, g = 1500, gone = 5, long = 2.4, seed = 1, claws = 9 }) {
    // The lip is thrown ahead and falls; `hang` over 1 lets it hang longer than it could: a drawn wave takes a breath.
    const slow = 1 / (hang * hang), fall = Math.sqrt(2 * height * 0.94 / (g * slow)), breaks = curls + fall, c = (...k) => chance(seed, ...k);
    const now = (t) => { const up = soft(rises[0], rises[1], t), over = Math.max(0, t - curls), after = Math.max(0, t - breaks); return { X: x(t), H: height * up * Math.exp(-after * 0.95) * (after > 0 ? 1 - 0.55 * soft(0, 1.4, after) : 1), steep: soft(mix(rises[0], rises[1], 0.35), curls, t), over, after, L: Math.min(over, fall) * height * 0.62 / fall * (0.55 + 0.45 * Math.min(1, over / fall)) * (1 - 0.6 * soft(0.1, 0.6, after)), D: Math.min(height * 0.94, 0.5 * g * slow * Math.min(over, fall) ** 2) }; };
    /** Its outline from behind it to before it: { line, lip: from the crest to the tip, tip, face }. */
    function outline(t) {
        const s = now(t), { H, L, D, steep } = s, at = (u, v) => [s.X + way * u, y - v], back = [], lip = [], under = [], face = [], W = height * long, thick = H * 0.24, open = clamp(s.over / fall), full = H * 0.95 * soft(0, 0.26, s.after);   // (once it is down, its hollow fills)
        for (let i = 0; i <= 40; i++) { const u = i / 40, q = -W * (1 - u) ** 1.25, k = 0.5 + 0.5 * Math.cos(Math.PI * clamp(-q / W)); back.push(at(q, H * k ** mix(1, 1.35, steep))); }
        for (let i = 1; i <= 22; i++) { const q = i / 22; lip.push(at(L * q, H + H * 0.05 * Math.sin(Math.PI * q) * open - D * q * q * (H / height))); }
        for (let i = 21; i >= 0; i--) { const q = i / 21; under.push(at(L * q * 0.985 - thick * 0.3 * open * (1 - q), H + H * 0.05 * Math.sin(Math.PI * q) * open - D * q * q * (H / height) - open * (thick * (1 - q) ** 0.8 + H * 0.035) - full).map((v, e) => (e ? Math.min(v, y) : v))); }
        const [rx, ry] = [(under.at(-1)[0] - s.X) * way, y - under.at(-1)[1]], F = mix(W, height * 0.62, steep) + L * 0.45, hollow = H * 0.36 * steep * (1 - soft(0, 0.26, s.after));
        for (let i = 1; i <= 34; i++) { const q = i / 34, k = 0.5 + 0.5 * Math.cos(Math.PI * q), sharp = (1 - q) ** mix(1.2, 1.9, steep); face.push(at(rx + (F - rx) * q ** mix(1, 1.5, steep) - hollow * Math.sin(Math.PI * Math.min(1, q * 1.15)) * (1 - q) * 1.6, ry * mix(k, sharp, steep))); }
        return { ...s, open, back, lip, under, face, line: [...back, ...lip, ...under, ...face], tip: lip.at(-1), thick };
    }
    // Claws of foam on the lip: born one after another out of it, reaching ahead and curling under; each keeps its place on it.
    const claw = Array.from({ length: claws }, (_, i) => ({ q: 0.1 + 0.9 * (i + 0.6 * c(i, 1)) / claws, big: 0.6 + 0.6 * c(i, 2), late: 0.3 * c(i, 3), bend: 0.8 + 0.7 * c(i, 4) }));
    function crestFoam(o) {
        const bodies = [], grown = soft(0.02, 0.5, o.open) * (1 - soft(0.0, 0.5, o.after)), k = soft(0.4, 1, o.steep) * (1 - soft(0, 0.4, o.after)); if (k <= 0.01) return bodies; const from = o.back.slice(33), all = [...from.flatMap((p, i) => (i + 1 < from.length ? [0, 1, 2, 3].map((j) => along(from, i + j / 4)) : [p])), ...o.lip];
        const circles = all.map(([a, b], i) => [a, b + height * 0.012, height * (0.012 + 0.016 * i / all.length + 0.012 * (0.5 + 0.5 * Math.sin(i * 1.9))) * k * (0.45 + 0.55 * o.open) * Math.min(1, (i + 1) / 14)]); bodies.push({ circles });
        for (const w of claw) { const m = clamp((grown - w.late) / (1 - w.late)); if (m <= 0) continue; const i = Math.min(all.length - 2, Math.round(w.q * (all.length - 1))), p = all[i], n = all[i + 1], a0 = Math.atan2(n[1] - p[1], n[0] - p[0]), arm = []; let [px, py] = p, a = a0 - way * 0.75; const l = height * 0.05 * w.big * m; for (let j = 0; j < 9; j++) { arm.push([px, py, height * 0.027 * w.big * (1 - j / 10) * Math.sqrt(m)]); px += Math.cos(a) * l * (1 - j * 0.07); py += Math.sin(a) * l * (1 - j * 0.07); a += way * (0.12 + 0.075 * j) * w.bend * m; } bodies.push({ circles: arm }); }
        return bodies;
    }
    // Where it comes down: lumps thrown up by their weight's worth, each with its own way, then lying on the water, opening.
    const lumps = Array.from({ length: 34 }, (_, i) => { const u = i % 3 ? c(i, 11) : i / 33, h = i % 3 ? 0.14 + 0.86 * c(i, 12) : 0.06 + 0.1 * c(i, 12); return { ahead: height * (0.62 + 0.25 * (u - 0.5)), go: height * (1.5 * (u - 0.32)), v: Math.sqrt(2 * g * height * 0.62 * h * (1 - 0.5 * Math.abs(u - 0.4))), late: 0.16 * c(i, 14), r: height * (0.07 + 0.08 * c(i, 15)), life: gone * (0.55 + 0.45 * c(i, 16)), hole: c(i, 17) * TAU }; }), tipAt = x(breaks);
    function landed(a) {
        if (a <= 0) return []; return lumps.map((l) => { const b = a - l.late; if (b <= 0 || b > l.life) return null; const fly = 2 * l.v / g, u = b / l.life, grow = l.r * (0.5 + 0.5 * soft(0, 0.18, b)) * (1 + 0.75 * soft(fly * 0.6, fly * 1.8, b)), h = Math.max(0, l.v * b - g * b * b / 2), px = tipAt + way * (l.ahead + l.go * (1 - Math.exp(-b * 1.1)) / 1.1), on = soft(fly * 0.7, fly * 1.25, b), sink = 1 - 0.8 * on, e = soft(0.3, 1, u), low = y + height * 0.085 * (l.hole / TAU) * on;
            const circles = Array.from({ length: 9 }, (_, k) => { const q = k / 8 * TAU + l.hole + b * 0.8 * way * (1 - on), o = k < 8 ? 0.72 : 0; return [px + Math.cos(q) * o * grow * (1 + 1.1 * on), low - h - grow * 0.3 * (1 - on) + Math.sin(q) * o * grow * sink, grow * (k < 8 ? 0.55 : 0.8) * (1 - 0.77 * on)]; });
            // Lying there, it opens: a hole in its middle, and the ring round it goes to pieces.
            const bites = e > 0 ? [0, 1, 2, 3, 4].map((k) => { const q = l.hole + k * 1.9; return [px + (k ? Math.cos(q) * grow * 1.2 : 0), low + (k ? Math.sin(q) * grow * 0.12 : 0), grow * 0.75 * clamp(e * 1.35 - k * 0.09)]; }) : []; return { circles, bites, h, u, r: grow, on, turn: l.hole + b * 0.8 * way }; }).filter(Boolean);
    }
    const spray = Array.from({ length: 30 }, (_, i) => { const u = c(i, 21), v = Math.sqrt(2 * g * height * (0.35 + 0.8 * c(i, 22))); return { t0: breaks + 0.1 * c(i, 23), p: [tipAt + way * height * (0.55 + 0.3 * u), y - 8], v: [way * height * (1.7 * u - 0.55), -v], r: height * (0.008 + 0.02 * c(i, 24) ** 2) }; });
    return {
        breaks, now, outline,
        /** The water that carries what floats at `at`, under any lip: { y, slope }, the slope over `wide` lengths of it. */
        under(at, t, wide = height * 0.3) {
            const o = outline(t), line = [...o.back, ...o.face], find = (q) => { let low = null; for (let i = 0; i + 1 < line.length; i++) { const [a, b] = [line[i], line[i + 1]]; if (i !== o.back.length - 1 && (a[0] - q) * (b[0] - q) <= 0 && a[0] !== b[0]) { const v = mix(a[1], b[1], (q - a[0]) / (b[0] - a[0])); if (low === null || v > low) low = v; } } return low ?? y; };
            const l = find(at - wide / 2), r = find(at + wide / 2); return { y: find(at), slope: (r - l) / wide };
        },
        /** Draws it. `behind()` is called when its back is drawn and its lip and foam are not: for a boat that it comes over. */
        draw(ctx, t, { water = '#3b7f95', deep = '#2c6377', light = '#7dbcc4', foam = '#f4f7ef', shade = '#bcd8da', ink = '#1f2a3a', width = 5, seed: s = 1, floor = 200, behind = null, step = Math.max(4, height / 70) } = {}) {
            const o = outline(t), pen = { color: ink, seed: s, wander: 1, heavy: 0.2 }, way_ = (p) => p.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
            if (o.H > 2) {
                const shut = [...o.line, [o.line.at(-1)[0], y + floor], [o.line[0][0], y + floor]]; ctx.beginPath(); way_(shut); ctx.closePath(); ctx.fillStyle = water; ctx.fill();
                // The hollow under the lip is dark, and lines run up it into the lip, bending as it does: they go up as the water does.
                ctx.save(); ctx.clip(); if (o.steep > 0.05) { const hol = [...o.under, ...o.face]; ctx.fillStyle = deep; ctx.beginPath(); way_(hol.map(([a, b]) => [a - way * height * 0.13 * o.steep, b])); way_([...hol].reverse().map(([a, b], i) => [a + way * 3, b + (i ? 0 : 0)]).map((p) => p)); ctx.fill(); }
                for (let k = 0; k < 7; k++) { const f = (k + 1) / 8, run = [], go = (t * 0.55 + k * 0.37) % 1; for (let i = 0; i <= 30; i++) { const j = i / 30, b = along(o.back, mix(12, 40, j)), q = along(o.face, mix(33, 0, j)); run.push([mix(b[0], q[0], 0.1 + f * 0.75), mix(b[1], q[1], 0.1 + f * 0.75) + height * 0.02 * k * (1 - j)]); } const from = Math.round(go * 22), piece = run.slice(from, from + 9); if (piece.length > 5) stroke(ctx, piece, { width: width * 0.9 * o.steep * Math.sin(Math.PI * go) * soft(height * 0.06, height * 0.3, o.H), color: light, seed: s + k, wander: 0.6, taper: 0.45 }); }
                ctx.restore(); handLine(ctx, o.line.filter((p, i) => !i || Math.hypot(p[0] - o.line[i - 1][0], p[1] - o.line[i - 1][1]) > 0.5), { ...pen, width, reach: 420, show: o.after > 0 ? (a, b) => b < y - 2 : null });
            }
            behind?.();
            const rim = crestFoam(o); if (rim.length) drawShapes(ctx, massOf(rim, { round: height * 0.02, step, shade: [0, -height * 0.02] }), { fill: foam, shade, ink, width: width * 0.8, seed: s });
            const mass = landed(o.after); if (mass.length) drawShapes(ctx, { ...massOf(mass, { round: height * 0.02, step, shade: [-height * 0.018, -height * 0.032], between: height * 0.02 }), lines: mass.filter((l, i) => i % 2 && l.on < 0.5).map((l) => ({ much: (1 - 2 * l.on) * soft(0, 0.05, l.u), points: Array.from({ length: 16 }, (_, i) => { const q = l.turn + way * i / 15 * 2.6, k = l.r * (0.8 - 0.4 * (i / 15) ** 2); return [l.circles[8][0] + Math.cos(q) * k, l.circles[8][1] + Math.sin(q) * k]; }) })) }, { fill: foam, shade, ink, width, seed: s, least: height * 0.05 });
            for (const d of spray) { const b = t - d.t0; if (b < 0) continue; const p = [d.p[0] + d.v[0] * b, d.p[1] + d.v[1] * b + g * b * b / 2]; if (p[1] > y + 10) continue; const q = dropShape(p, d.r, [d.v[0], d.v[1] + g * b]); ctx.fillStyle = foam; ctx.beginPath(); way_(q); ctx.closePath(); ctx.fill(); handLine(ctx, q, { ...pen, closed: true, width: width * 0.45, wander: 0.2 }); }
        },
    };
}
