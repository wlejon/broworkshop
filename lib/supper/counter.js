// counter.js — the rest of the evening as a table that runs away from us: how far off a thing stands is how long it is until somebody has to come to it.
//
//   import { createCounter } from '/lib/supper/counter.js';
//   const c = createCounter({ width: 1180, height: 820 });
//   c.draw(ctx, supper.at(now), { now, seconds });       // every frame, or once a second: the things come nearer by themselves
//   c.knocked(seconds, 2);                                // all that stands on it jumps
//   c.ink(x, y)                                           // the colour words can have over the picture there
//
// Near minutes are long and far ones short, as distance is. The place laid for supper stands at the other end and comes too, and when it is here one eats. What is on the fire or
// in the oven glows from below and steams. The window has the evening's own light, for a latitude about 50 in spring. `now` in minutes after midnight; `seconds` is what moves the steam.
import { THINGS, createPen, mix } from '/lib/supper/things.js';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k;
const LIGHT = [[1080, '#9fc0cf', '#f0d9a8', '#4d6f6b', 0], [1140, '#86a9c4', '#f3bd84', '#456562', 0.12], [1185, '#55719f', '#ec8f62', '#365354', 0.4], [1215, '#2f4474', '#8d5a72', '#2a4347', 0.7], [1250, '#16224a', '#2b3563', '#223a40', 0.9], [1320, '#0d1735', '#16224a', '#1d3338', 1]];
const evening = (t) => { const i = clamp(LIGHT.findIndex((l) => l[0] > t) < 0 ? LIGHT.length - 1 : LIGHT.findIndex((l) => l[0] > t), 1, LIGHT.length - 1), a = LIGHT[i - 1], b = LIGHT[i], k = clamp((t - a[0]) / (b[0] - a[0])); return { top: mix(a[1], b[1], k), low: mix(a[2], b[2], k), wall: mix(a[3], b[3], k), night: lerp(a[4], b[4], k) }; };

export function createCounter({ width: W, height: H, near = 9 } = {}) {
    const wide = W / H > 1.05, vx = W * (wide ? 0.79 : 0.72), vy = H * (wide ? 0.27 : 0.4), floor = H * 0.985, unit = Math.min(W * (wide ? 0.3 : 0.42), H * 0.42), state = new Map(); let hop = null, last = null, sky = evening(1110);
    const size = (away) => 0.93 / (1 + Math.max(0, away) / near), Y = (s) => vy + (floor - vy) * s, X = (across, s) => vx + across * s, LANES = wide ? [-0.63 * W, -0.31 * W, 0.02 * W] : [-0.5 * W, -0.05 * W], END = 0.072, left = -1.02 * W, right = wide ? 0.29 * W : 0.42 * W;
    const top = H * (wide ? 0.035 : 0.225), pane = { x: vx - W * (wide ? 0.115 : 0.2), y: top, w: W * (wide ? 0.27 : 0.4), h: Y(END) - H * 0.035 - top };
    /** Where each thing goes: nearest first, in its old lane if that is free of what stands about as far off. */
    function place(list, dt) {
        const taken = []; for (const q of list) {
            const s = size(q.away), was = state.get(q.thing); let best = 0, most = Infinity; LANES.forEach((x, i) => { let cost = was ? (was.lane === i ? 0 : 0.35) : 0.1 * Math.abs(i - 1); if (q.now) cost += i === (wide ? 1 : 0) ? 0 : 0.6; for (const o of taken) if (o.lane === i) cost += Math.max(0, 1 - Math.abs(o.s - s) / (0.42 * Math.max(o.s, s))) * 1.4; if (cost < most - 1e-9) { most = cost; best = i; } }); taken.push({ lane: best, s });
            if (!was) state.set(q.thing, { lane: best, x: LANES[best], s, q, fade: 0 }); else { const k = 1 - Math.exp(-dt / 0.35); was.lane = best; was.x = lerp(was.x, LANES[best], k); was.s = lerp(was.s, s, k); was.q = q; }
        }
        const here = new Set(list.map((q) => q.thing)); for (const [name, o] of state) { o.fade = clamp(o.fade + (here.has(name) ? dt : -dt) / 0.5); if (!here.has(name) && o.fade <= 0) state.delete(name); }
    }
    function table(g, now) {
        const y1 = Y(END), wood = mix('#a8693c', '#5e3b33', 0.75 * sky.night), edge = (x, s) => [X(x, s), Y(s)]; const quad = (x0, x1, s0, s1, col) => { g.beginPath(); for (const [x, s] of [[x0, s0], [x1, s0], [x1, s1], [x0, s1]]) g.lineTo(...edge(x, s)); g.closePath(); g.fillStyle = col; g.fill(); };
        quad(left, right, 1.1, END, wood); const n = 8, w = (right - left) / n; for (let i = 0; i < n; i++) { const c = [0, 0.09, -0.06, 0.13, 0.03, -0.09, 0.07, -0.03][i]; quad(left + i * w, left + (i + 1) * w, 1.1, END, mix(wood, c > 0 ? '#ffd9a0' : '#2a1720', Math.abs(c) * 1.3)); }
        g.strokeStyle = mix(wood, '#23131c', 0.55); for (let i = 1; i < n; i++) { g.lineWidth = 1; g.beginPath(); const [a, b] = edge(left + i * w, END), [c, d] = edge(left + i * w, 1.1), q = H / 420; g.moveTo(a, b); g.lineTo(c - q, d); g.lineTo(c + q, d); g.closePath(); g.fillStyle = g.strokeStyle; g.fill(); }
        // A line across for every ten minutes, a stronger one each half hour, with its time on the edge.
        for (let m = Math.ceil((now + 0.5) / 10) * 10; m < now + 130; m += 10) { const s = size(m - now); if (s < END + 0.004) break; const half = m % 30 === 0, h = (half ? 0.011 : 0.005) * H * s; g.fillStyle = mix(wood, '#ffe9c4', half ? 0.5 : 0.24); g.beginPath(); g.moveTo(X(left, s), Y(s) - h); g.lineTo(X(right, s), Y(s) - h); g.lineTo(X(right, s), Y(s) + h); g.lineTo(X(left, s), Y(s) + h); g.fill(); }
        g.fillStyle = mix(wood, '#1b0f18', 0.6); g.beginPath(); g.moveTo(X(right, END), y1); g.lineTo(X(right, 1.1), Y(1.1)); g.lineTo(X(right, 1.1), Y(1.1) + 40); g.lineTo(X(right, END), y1 + H * 0.012); g.fill();
    }
    function room(g, now) {
        const q = g.createLinearGradient(0, 0, W, 0); q.addColorStop(0, mix(sky.wall, '#0c1a1e', 0.28)); q.addColorStop(1, sky.wall); g.fillStyle = q; g.fillRect(0, 0, W, H); g.fillStyle = mix(sky.wall, '#0c1a1e', 0.55); g.fillRect(0, Y(END) - H * 0.0, W, H);
        const { x: wx, y: wy, w: ww, h: wh } = pane, f = H * 0.011, frame = mix('#e7dcc4', '#4b5a66', 0.8 * sky.night); g.fillStyle = mix(sky.wall, '#0c1a1e', 0.4); g.fillRect(wx - f, wy - f, ww + 3 * f, wh + 3 * f); g.fillStyle = frame; g.fillRect(wx - f, wy - f, ww + 2 * f, wh + 2 * f);
        g.save(); g.beginPath(); g.rect(wx, wy, ww, wh); g.clip(); const s = g.createLinearGradient(0, wy, 0, wy + wh); s.addColorStop(0, sky.top); s.addColorStop(1, sky.low); g.fillStyle = s; g.fillRect(wx, wy, ww, wh);
        if (sky.night > 0.75) for (let i = 0; i < 9; i++) { g.globalAlpha = (sky.night - 0.75) * 3; g.fillStyle = '#fff6d8'; g.beginPath(); g.arc(wx + ww * ((i * 0.377 + 0.07) % 1), wy + wh * ((i * 0.23 + 0.06) % 0.5), H * 0.0016 * (1 + i % 2), 0, 7); g.fill(); } g.globalAlpha = 1;
        const hill = mix('#5c7a6a', '#0c1428', 0.35 + 0.65 * sky.night), roofs = mix('#7a5a54', '#0a1022', 0.3 + 0.7 * sky.night); g.fillStyle = hill; g.beginPath(); g.moveTo(wx, wy + wh); for (let i = 0; i <= 20; i++) g.lineTo(wx + ww * i / 20, wy + wh * (0.7 - 0.09 * Math.sin(i * 0.42 + 0.6))); g.lineTo(wx + ww, wy + wh); g.fill();
        g.fillStyle = roofs; for (const [a, b, h] of [[0.02, 0.2, 0.2], [0.2, 0.34, 0.27], [0.62, 0.8, 0.24], [0.8, 1.02, 0.17]]) { g.beginPath(); g.moveTo(wx + ww * a, wy + wh); g.lineTo(wx + ww * a, wy + wh * (1 - h)); g.lineTo(wx + ww * (a + b) / 2, wy + wh * (1 - h - 0.1)); g.lineTo(wx + ww * b, wy + wh * (1 - h)); g.lineTo(wx + ww * b, wy + wh); g.fill(); }
        const lamps = clamp((sky.night - 0.3) * 2.5); if (lamps) { g.globalAlpha = lamps; g.fillStyle = '#ffcf7a'; for (const [a, b] of [[0.08, 0.86], [0.25, 0.8], [0.69, 0.83], [0.88, 0.9]].slice(0, 1 + Math.floor(now / 17) % 4)) g.fillRect(wx + ww * a, wy + wh * b, ww * 0.035, wh * 0.07); g.globalAlpha = 1; }
        g.restore(); g.fillStyle = mix(frame, '#ffffff', 0.15 * (1 - sky.night)); g.fillRect(wx - f * 2, wy + wh, ww + 4 * f, f * 1.4);
        // Darker where the words are.
        const v = g.createLinearGradient(0, 0, W * 0.75, H * 0.2); v.addColorStop(0, `rgba(8,18,24,${0.25 + 0.2 * sky.night})`); v.addColorStop(1, 'rgba(8,18,24,0)'); g.fillStyle = v; g.fillRect(0, 0, W, Y(END));
    }
    /** A clock on the wall, for `till 7:42` is no use without; the time one has to oneself is a piece of its face. */
    function dialOf(g, now, free) {
        const r = H * (wide ? 0.083 : 0.052), x = W * (wide ? 0.037 : 0.06) + r, y = H * (wide ? 0.545 : 0.47), turn = (m) => (m / 60) * 2 * Math.PI - Math.PI / 2, hand = (a, long, w) => { g.beginPath(); g.lineCap = 'round'; g.moveTo(x - Math.cos(a) * r * 0.1, y - Math.sin(a) * r * 0.1); g.lineTo(x + Math.cos(a) * long * r, y + Math.sin(a) * long * r); g.strokeStyle = '#26232e'; g.lineWidth = w * r; g.stroke(); };
        const face = mix('#f3ead6', '#b9b3a6', 0.55 * sky.night); g.fillStyle = 'rgba(6,14,18,0.4)'; g.beginPath(); g.arc(x + r * 0.07, y + r * 0.09, r * 1.06, 0, 7); g.fill(); g.fillStyle = mix('#a8693c', '#5e3b33', 0.7 * sky.night); g.beginPath(); g.arc(x, y, r * 1.06, 0, 7); g.fill(); g.fillStyle = face; g.beginPath(); g.arc(x, y, r * 0.94, 0, 7); g.fill();
        if (free > 1.5 && free < 60) { g.fillStyle = '#e39a3f'; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r * 0.94, turn(now % 60), turn(now % 60 + free)); g.fill(); }
        for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * Math.PI, d = r * 0.8; g.fillStyle = '#26232e'; g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (i % 3 ? 0.024 : 0.05), 0, 7); g.fill(); } hand((now / 720) * 2 * Math.PI - Math.PI / 2, 0.46, 0.1); hand(turn(now % 60), 0.72, 0.065);
    }
    return {
        width: W, height: H, window: pane, get night() { return sky.night; }, wide,
        knocked(seconds, n = 2) { hop = { at: seconds, n }; },
        ink(over = 'wall') { return over === 'wall' ? '#fbf1dc' : sky.night < 0.3 ? '#1d2c3c' : '#fbf1dc'; },
        draw(g, view, { now, seconds = 0 } = {}) {
            const dt = last === null ? 9 : clamp(seconds - last, 0, 1); last = seconds; sky = evening(now); g.save(); room(g, now); table(g, now);
            const laid = !view.left || !view.things.some((q) => q.thing === 'plates'), list = view.things.map((q) => ({ ...q })); if (view.free > (state.has('rest') ? 2.5 : 5) && !view.over && !view.eating && view.away > 14) list.unshift({ thing: 'rest', away: 0.4, now: true }); place(list, dt);
            // The lamp over this end, more of it the darker it gets.
            const lx = W * 0.4, ly = H * 1.0, lamp = g.createRadialGradient(lx, ly, 0, lx, ly, H * 1.05); lamp.addColorStop(0, `rgba(255,206,130,${0.2 + 0.24 * sky.night})`); lamp.addColorStop(0.6, `rgba(255,180,100,${0.05 + 0.07 * sky.night})`); lamp.addColorStop(1, 'rgba(255,170,90,0)'); g.fillStyle = lamp; g.fillRect(0, 0, W, H); dialOf(g, now, view.free);
            const all = [...state].map(([name, o]) => ({ name, ...o })), end = size(view.away); all.push({ name: 'supper', s: Math.max(END * 1.04, end), x: lerp(-0.02 * W, wide ? -0.36 * W : -0.22 * W, clamp((end - 0.1) / 0.8)), fade: 1, supper: true }); all.sort((a, b) => a.s - b.s);
            for (const o of all) {
                if (o.supper && view.over && view.away < -30) continue; const age = hop ? seconds - hop.at - 0.03 * (1 - o.s) * 4 : 9, up = hop ? [0, 0.24, 0.48].slice(0, hop.n).reduce((m, d) => { const u = (age - d) / 0.2; return m + (u > 0 && u < 1 ? Math.sin(Math.PI * u) * 0.055 : 0); }, 0) : 0;
                const s = o.s, flat = lerp(0.16, 0.42, clamp(s)), out = (1 - o.fade) * 0.35; g.save(); g.globalAlpha = o.fade; const p = createPen(g, { x: X(o.x, s), y: Y(s) - (up + out) * unit * s, size: unit * s * (o.supper ? 0.86 : 0.88), flat, seconds, tint: mix(sky.wall, '#182236', 0.5 * sky.night), veil: clamp(0.42 * (1 - s) * (0.4 + 0.6 * sky.night) + 0.1 * sky.night) });
                if (o.supper) THINGS.supper(p, { laid, lit: laid && (sky.night > 0.35 || view.eating), food: view.eating }); else (THINGS[o.name] ?? THINGS.other)(p, { ...o.q, seconds }); g.restore();
            }
            g.restore();
        },
    };
}
