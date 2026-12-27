// helm.js — the water ahead as somebody at the helm would see it if it were clear and light: what we would run on stands up out of it, as high as it is short of water for us.
//
//   import { createHelm } from '/lib/passage/helm.js';
//   const h = createHelm(passage, { width: 1100, height: 640, lights });
//   h.draw(ctx, passage.look(boat), boat, { seconds, roll });      // the glass of the instrument, its corner at 0, 0
//
// Up is ahead and far is later: every place is drawn as it will be in the minute we could be there, so sand grows on a falling tide. A dot is a minute of our way as we steer
// now, up to where it ends. The mark over the horizon is where the bow ought to be. Wind to come is drawn where it will meet us. `lights` { name, x, y, on(seconds) } stand on the
// horizon where they stand outside and flash as they do. One colour, a red that is dear only to the eye by day; whatever is nothing to worry about is nearly dark (see
// lib/night.js), and what matters is large and light. The words are quay.js, heavy along, for a boat throws one up and down. `lamp` 0 to 1 dims all of it.
import { build } from '/lib/type/quay.js';
import { createLettering, trace } from '/lib/type/lettering.js';
import { hour } from '/lib/passage/plan.js';
const RAD = Math.PI / 180, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k, chance = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
export const red = (k, lamp = 1) => { const v = clamp(k) * lamp; return `rgb(${Math.round(255 * v)},${Math.round(18 * v)},${Math.round(6 * v)})`; };

const alphabet = build({ slab: 150, stem: 84 });
/** `run`: lib/kit/steps.js's, to show the picture at once and each line of words as soon as its letters are drawn. */
export function createHelm(passage, { width: W, height: H, lights = [], lamp = 1, run = null } = {}) {
    const words = createLettering(alphabet, { space: 250, run }), wide = W / H > 1.05, cx = W * (wide ? 0.56 : 0.5), vy = H * (wide ? 0.485 : 0.4), B = wide ? W * 0.62 : W * 0.95, F0 = B * 0.78, foot = H * 0.93 - vy, { speed, spare, far } = passage;
    const near = (f) => F0 / (f + F0), at = (f, l) => { const s = near(f); return [cx + l * B / F0 * s, vy + foot * s, s]; }; let sway = 0, was = null, bright = null;
    const write = (g, text, size, x, y, k, align = 'start') => { g.fillStyle = red(k, lamp); for (const l of words.set(text.toUpperCase(), { size, x, y, align }).letters) { trace(g, l.contours); g.fill(); } };
    const fits = (text, size, room) => Math.min(size, size * room / words.set(text.toUpperCase(), { size }).width);

    function ground(g, v, boat) {
        const s0 = Math.sin(boat.heading * RAD), c0 = Math.cos(boat.heading * RAD), rows = 74, cols = 130, most = far * speed; const track = v.track.map((p) => [(p.x - boat.x) * s0 + (p.y - boat.y) * c0, (p.x - boat.x) * c0 - (p.y - boat.y) * s0]);
        // As much light from steep ground as from flat: the closer its lines come together, the finer each is.
        const SHADES = 18, last = new Float32Array(cols + 1).fill(-1e9), cares = v.hit && (v.turning || v.hit.m < 6 || v.kind === 'ground') ? 0.75 : 0.28;
        const roadAt = (f) => { const i = clamp(Math.round(f / speed * 2), 0, track.length - 1); return track[i][1]; };
        for (let r = 0; r < rows; r++) {
            const u = r / (rows - 1), s = lerp(near(most), near(-F0 * 0.12), u ** 1.35), f = F0 / s - F0, y = vy + foot * s, road = roadAt(f), pts = [], lit = Array.from({ length: SHADES }, () => []), flat = []; let any = false;
            for (let c = 0; c <= cols; c++) { const x = W * (c / cols * 1.16 - 0.08), l = (x - cx) * F0 / B / s, wx = boat.x + f * s0 + l * c0, wy = boat.y + f * c0 - l * s0, w = passage.clear(wx, wy, boat.t + Math.hypot(f, l) / speed), up = clamp((spare - w) / 2.4, 0, 1.9), e = up > 0 ? (0.05 + up ** 0.75) * H * 0.115 * s ** 0.85 : 0; pts.push([x, y - e, e, l, w]); if (e > 0) any = true; }
            if (any) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts) g.lineTo(p[0], p[1]); for (let c = cols; c >= 0; c--) g.lineTo(pts[c][0], pts[c][2] ? y + 3 : y); g.fillStyle = red(0.045, lamp); g.fill(); }
            const haze = 0.35 + 0.65 * Math.min(1, s * 2.4); for (let c = 1; c < pts.length; c++) { const a = pts[c - 1], b = pts[c], w = (a[4] + b[4]) / 2; if (a[2] || b[2]) { const apart = H * (0.0068 + 0.007 * Math.min(1, s)), dense = clamp(Math.abs(b[1] - last[c]) / apart, 0.12, 1); last[c] = b[1]; const close = Math.exp(-((((a[3] + b[3]) / 2 - road) / 230) ** 2)), k = haze * dense * (0.24 + 0.1 * clamp(-w / 4) + close * cares); lit[clamp(Math.floor(k * SHADES), 0, SHADES - 1)].push(a, b); } else if (w < spare + 1 && (c + r * 3) % 5 < 2) flat.push(a, b); }
            lit.forEach((seg, i) => { if (!seg.length) return; g.beginPath(); for (let k = 0; k < seg.length; k += 2) { g.moveTo(seg[k][0], seg[k][1]); g.lineTo(seg[k + 1][0], seg[k + 1][1]); } g.strokeStyle = red((i + 0.8) / SHADES, lamp); g.lineWidth = Math.max(1, H * 0.0034 * (0.5 + 0.8 * Math.min(1, s)) * (1 + 0.7 * i / SHADES)); g.stroke(); });
            if (flat.length) { g.beginPath(); for (let k = 0; k < flat.length; k += 2) { g.moveTo(flat[k][0], flat[k][1]); g.lineTo(flat[k + 1][0], flat[k + 1][1]); } g.strokeStyle = red(0.2 * haze, lamp); g.lineWidth = Math.max(1, H * 0.002); g.stroke(); }
        }
        return track;
    }
    /** Little seas, each where it will be: more and steeper the more wind there is when we come. */
    function seas(g, v, boat, seconds) {
        const s0 = Math.sin(boat.heading * RAD), c0 = Math.cos(boat.heading * RAD), cell = 150, reach = far * speed * 0.8, i0 = Math.floor((boat.x - reach) / cell), i1 = Math.ceil((boat.x + reach) / cell), j0 = Math.floor((boat.y - reach) / cell), j1 = Math.ceil((boat.y + reach) / cell);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const px = (i + chance(i, j)) * cell - boat.x, py = (j + chance(j, i + 9)) * cell - boat.y, f = px * s0 + py * c0, l = px * c0 - py * s0; if (f < -250 || f > reach) continue; const [x, y, s] = at(f, l); if (x < -40 || x > W + 40) continue; const kn = passage.wind(boat.t + Math.hypot(f, l) / speed, px + boat.x, py + boat.y).kn, much = clamp((kn - 9) / 22); if (chance(i + 3, j + 5) > 0.12 + 0.88 * much) continue; if (passage.clear(px + boat.x, py + boat.y, boat.t + Math.hypot(f, l) / speed) < spare) continue;
            const live = 0.5 + 0.5 * Math.sin(seconds * (0.9 + much) + 6.3 * chance(i, j + 31)), size = H * (0.012 + 0.03 * much) * (0.25 + s) * (0.7 + 0.3 * live), k = (0.1 + 0.42 * much ** 1.3) * (0.45 + 0.55 * live) * (0.4 + 0.6 * Math.min(1, s * 2.5)); g.strokeStyle = red(k, lamp); g.lineWidth = Math.max(1, H * 0.0034 * (0.4 + s) * (1 + much)); g.beginPath(); g.moveTo(x - size, y); g.quadraticCurveTo(x - size * 0.15, y - size * (0.1 + 0.8 * much), x + size * 0.2, y - size * (0.15 + 0.85 * much)); g.quadraticCurveTo(x + size * 0.25, y - size * 0.1, x + size, y); g.stroke(); }
    }
    function way(g, v, boat, k) {
        if (!v.way || v.kind === 'home' || k < 0.02) return; const s0 = Math.sin(boat.heading * RAD), c0 = Math.cos(boat.heading * RAD), here = v.aim ? v.way.indexOf(v.aim) : v.way.findIndex((p) => p.t > boat.t), straight = v.way[Math.max(0, here)], list = [boat, ...[0.25, 0.5, 0.75].map((u) => ({ x: boat.x + (straight.x - boat.x) * u, y: boat.y + (straight.y - boat.y) * u })), ...v.way.slice(Math.max(1, here))].map((p) => [(p.x - boat.x) * s0 + (p.y - boat.y) * c0, (p.x - boat.x) * c0 - (p.y - boat.y) * s0]); for (let n = 0; n < 3; n++) for (let i = 1; i < list.length - 1; i++) list[i] = [0, 1].map((q) => (list[i - 1][q] + 2 * list[i][q] + list[i + 1][q]) / 4);
        const some = list.filter(([f], i) => f > -60 && f < far * speed && list.slice(0, i).every((p) => p[0] < f + 60)); if (some.length < 2) return; g.beginPath(); some.forEach(([f, l], i) => { const [x, y, s] = at(f, l); g[i ? 'lineTo' : 'moveTo'](x - 34 * s * B / F0, y); }); [...some].reverse().forEach(([f, l]) => { const [x, y, s] = at(f, l); g.lineTo(x + 34 * s * B / F0, y); }); g.closePath(); g.fillStyle = red(0.34 * k, lamp); g.fill();
    }
    function ours(g, v, track) {
        const end = v.hit ? v.hit.m : far, worry = v.hit && (v.turning || v.hit.m < 6); for (let m = 1; m < end && m <= 30; m++) { const [f, l] = track[m * 2]; if (f < 0) break; const [x, y, s] = at(f, l), r = H * (m % 5 ? 0.0085 : 0.014) * (0.22 + s); g.fillStyle = red((worry ? 0.95 : 0.5) * (0.5 + 0.5 * Math.min(1, s * 2)), lamp); g.beginPath(); g.ellipse(x, y, r * 1.5, r * 0.85, 0, 0, 7); g.fill(); }
        if (worry && v.hit.m > 0) { const [f, l] = track[Math.min(track.length - 1, Math.round(v.hit.m * 2))], [x, y, s] = at(f, l), w = H * 0.09 * (0.3 + s); g.fillStyle = red(1, lamp); g.fillRect(x - w, y - H * 0.007, 2 * w, H * 0.014); }
    }
    /** The boat from astern, heeled by its wind, with as much sail as it has up. */
    function hull(g, v, boat, seconds) {
        const from = Math.sin((v.wind.from - boat.heading) * RAD), heel = -from * clamp(v.wind.kn / 30) * (1 - 0.16 * v.reefs) * 17 * RAD + 0.02 * Math.sin(seconds * 1.3), u = H * 0.056, [x, y] = at(0, 0), lee = -Math.sign(from) || 1; g.save(); g.translate(x, y + u * 0.5); g.rotate(heel); g.lineJoin = 'round'; g.lineWidth = H * 0.0062;
        g.fillStyle = red(0.07, lamp); g.strokeStyle = red(0.62, lamp); g.beginPath(); g.moveTo(-u, -u * 0.55); g.quadraticCurveTo(-u * 0.95, u * 0.25, 0, u * 0.42); g.quadraticCurveTo(u * 0.95, u * 0.25, u, -u * 0.55); g.quadraticCurveTo(0, -u * 0.38, -u, -u * 0.55); g.fill(); g.stroke();
        const tall = u * 4.1, up = tall * (0.94 - 0.2 * v.reefs), foot2 = lee * u * 0.95; g.fillStyle = red(0.11, lamp); g.beginPath(); g.moveTo(0, -u * 0.95); g.lineTo(0, -u * 0.95 - up); g.quadraticCurveTo(foot2 * 1.05, -u * 0.95 - up * 0.5, foot2, -u * 0.98); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.moveTo(0, -u * 0.45); g.lineTo(0, -u * 0.95 - tall); g.stroke(); g.restore();
    }
    function horizon(g, v, boat, seconds) {
        g.fillStyle = red(0.26, lamp); g.fillRect(-W, vy - H * 0.0015, 3 * W, H * 0.003); const taken = [];
        for (const q of lights) { const rel = ((Math.atan2(q.x - boat.x, q.y - boat.y) / RAD - boat.heading + 540) % 360) - 180, d = Math.hypot(q.x - boat.x, q.y - boat.y); if (Math.abs(rel) > 47) continue; const x = cx + B * Math.tan(rel * RAD), y = vy - H * (0.012 + (q.high ?? 0) * 0.02 + 6 / Math.max(300, d)); if (x < 0 || x > W) continue; const on = q.on(seconds); g.fillStyle = red(on ? 1 : 0.2, lamp); g.beginPath(); g.arc(x, y, H * (on ? 0.0125 : 0.006), 0, 7); g.fill(); if (on) { const h = g.createRadialGradient(x, y, 0, x, y, H * 0.05); h.addColorStop(0, `rgba(255,34,12,${0.5 * lamp})`); h.addColorStop(1, 'rgba(255,34,12,0)'); g.fillStyle = h; g.fillRect(x - H * 0.05, y - H * 0.05, H * 0.1, H * 0.1); } if (!taken.some((a) => Math.abs(a - x) < W * 0.13) && q.name) { taken.push(x); write(g, q.name, H * 0.026, clamp(x, W * 0.06, W * 0.94), y - H * 0.034, 0.42, 'middle'); } }
        // Where the bow is, and over the horizon where it ought to be.
        const b = H * 0.02; g.fillStyle = red(0.6, lamp); g.beginPath(); g.moveTo(cx, vy + H * 0.008); g.lineTo(cx + b, vy + H * 0.045); g.lineTo(cx - b, vy + H * 0.045); g.fill();
        if (v.way) { const to = B * Math.tan(clamp(v.turn, -60, 60) * RAD), x = clamp(cx + to, W * 0.05, W * 0.95), k = v.turning ? 1 : 0.45, w = b * (v.turning ? 1.9 : 1); g.fillStyle = red(k, lamp); g.beginPath(); g.moveTo(x, vy - H * 0.004); g.lineTo(x + w, vy - w * 1.75); g.lineTo(x - w, vy - w * 1.75); g.fill(); if (v.turning) { g.fillRect(Math.min(cx, x), vy - H * 0.006, Math.abs(x - cx), H * 0.012); } }
    }
    /** `now` is given when the boat is one some minutes from now, looked ahead to. */
    return {
        width: W, height: H, get lamp() { return lamp; }, set lamp(v) { lamp = clamp(v, 0.05, 1); },
        draw(g, v, boat, { seconds = 0, roll = 0, now = null } = {}) {
            const dt = was === null ? 9 : clamp(seconds - was, 0, 1); was = seconds; bright = bright === null ? v.weight : lerp(bright, v.weight, 1 - Math.exp(-dt / 0.35)); sway = lerp(sway, v.turning || v.kind === 'ground' ? 1 : 0.22, 1 - Math.exp(-dt / 0.5));
            g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip(); g.fillStyle = '#070203'; g.fillRect(0, 0, W, H); g.save(); g.translate(cx, vy); g.rotate(roll); g.translate(-cx, -vy); way(g, v, boat, sway); const track = ground(g, v, boat); seas(g, v, boat, seconds); ours(g, v, track); horizon(g, v, boat, seconds); hull(g, v, boat, seconds); g.restore();
            // One thing to do, as large as it will go; and how much water, as large as it matters.
            const [big, small] = v.says, room = W * (wide ? 0.9 : 0.88), left = W * 0.045, size = fits(big, H * (wide ? 0.235 : 0.13), room); write(g, big, size, left, H * 0.055 + size * 0.7, 0.34 + 0.66 * bright); const s2 = fits(small, H * (wide ? 0.086 : 0.052), room); write(g, small, s2, left, H * 0.055 + size * 0.7 + s2 * 1.22, 0.34 + 0.5 * bright);
            for (const x of [0, W]) { const d = g.createRadialGradient(x, H, 0, x, H, H * 0.36); d.addColorStop(0, 'rgba(7,2,3,0.92)'); d.addColorStop(0.55, 'rgba(7,2,3,0.75)'); d.addColorStop(1, 'rgba(7,2,3,0)'); g.fillStyle = d; g.fillRect(x ? W - H * 0.4 : 0, H * 0.6, H * 0.4, H * 0.4); }
            const then = now !== null, little = clamp((4.5 - v.under) / 3.2), n = H * lerp(0.075, 0.17, little) * (wide ? 1 : 0.7), k = lerp(0.36, 1, little), text = v.under > 9.95 ? String(Math.round(v.under)) : v.under.toFixed(1); write(g, text, n, W * 0.955, H * 0.955, k, 'end'); write(g, then ? 'under us then' : 'under us', H * 0.03, W * 0.955, H * 0.955 - n * 0.7 - H * 0.02, 0.8 * k, 'end');
            write(g, hour(now ?? boat.t), H * 0.075 * (wide ? 1 : 0.8), left, H * 0.955, 0.36); write(g, 'now', H * 0.03, left, H * 0.955 - H * 0.075 * (wide ? 0.7 : 0.56) - H * 0.02, 0.29); g.restore();
        },
    };
}
