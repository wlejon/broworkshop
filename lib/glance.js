// glance.js — a picture as one look at it catches it: sharp where the eye rests, coarser the farther from there, and all of it coarser from across a room.
//
//   import { atAGlance, sharpness } from '/lib/glance.js';
//   const seen = atAGlance(canvas, { wide: 0.065, from: 0.35 });                  // a phone 6.5 cm wide in the hand, the eye at its middle
//   atAGlance(canvas, { wide: 1.1, from: 4, at: [400, 300] });                    // a television four metres off, looked at there
//   sharpness({ wide: 0.065, from: 0.35, px: 390, away: 100 });                   // px: how small a thing can be, 100 px from where one looks, and still be seen apart
//
// A look lasts a quarter of a second and does not move; what is not caught in it has to be searched for or read. The eye parts lines one minute of
// arc from each other where it rests, two minutes at 2.3 degrees beside that, and so on in a straight line: this blurs each place by that much. `eye` 1 is a good
// eye, 2 needs everything twice as large, as many do without their glasses. It does not know crowding: letters beside letters are lost sooner than this shows.
const E2 = 2.3, MINUTE = Math.PI / 180 / 60;
/** The smallest gap seen, in px of a picture `px` wide that is `wide` m across, `from` m off, at `away` px from where one looks. */
export function sharpness({ wide, from, px, away = 0, eye = 1 }) { const m = wide / px, off = Math.atan(away * m / from) * 180 / Math.PI; return eye * MINUTE * (1 + off / E2) * from / m; }

/** The mean of the picture over all the places it was in, [across, down] px in all. */
function smeared(source, [dx, dy]) { const W = source.width, H = source.height, n = Math.max(1, Math.ceil(Math.hypot(dx, dy))), g = source.getContext('2d'), s = g.getImageData(0, 0, W, H).data, sum = new Float32Array(s.length); for (let k = 0; k < n; k++) { const u = n > 1 ? k / (n - 1) - 0.5 : 0, ox = Math.round(u * dx), oy = Math.round(u * dy); for (let y = 0, i = 0; y < H; y++) { const sy = Math.min(H - 1, Math.max(0, y + oy)) * W; for (let x = 0; x < W; x++, i += 4) { const j = 4 * (sy + Math.min(W - 1, Math.max(0, x + ox))); sum[i] += s[j]; sum[i + 1] += s[j + 1]; sum[i + 2] += s[j + 2]; sum[i + 3] += s[j + 3]; } } } const c = document.createElement('canvas'); c.width = W; c.height = H; const o = c.getContext('2d'), d = o.createImageData(W, H); for (let i = 0; i < sum.length; i++) d.data[i] = sum[i] / n; o.putImageData(d, 0, 0); return c; }

/** The canvas as it is seen: a new canvas of its size. `at` where the eye rests, px (the middle if left out). `shaken` [across, down]: metres it moves against the eye while one looks, on a boat or a bus. */
export function atAGlance(source, { wide, from, at = null, eye = 1, shaken = null } = {}) {
    if (!(wide > 0 && from > 0)) throw new Error('atAGlance needs `wide` and `from`: how broad the picture is and how far off, in metres'); if (shaken) source = smeared(source, shaken.map((m) => m * source.width / wide)); const W = source.width, H = source.height, [ax, ay] = at ?? [W / 2, H / 2], sig = (away) => 0.6 * sharpness({ wide, from, px: W, away, eye });
    const least = sig(0), most = sig(Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => Math.hypot(x - ax, y - ay)))), sigmas = [0]; for (let s = Math.max(0.5, least); ; s *= 1.5) { sigmas.push(s); if (s >= most) break; }
    // The same picture, softer and softer, and each place takes the two nearest to what it needs.
    const soft = sigmas.map((s) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); if (s) { const p = Math.ceil(s * 3), big = document.createElement('canvas'); big.width = W + 2 * p; big.height = H + 2 * p; const b = big.getContext('2d'); b.drawImage(source, 0, 0, 1, H, 0, p, p, H); b.drawImage(source, W - 1, 0, 1, H, W + p, p, p, H); b.drawImage(source, p, p); b.drawImage(big, 0, p, W + 2 * p, 1, 0, 0, W + 2 * p, p); b.drawImage(big, 0, H + p - 1, W + 2 * p, 1, 0, H + p, W + 2 * p, p); g.filter = `blur(${s}px)`; g.drawImage(big, -p, -p); g.filter = 'none'; } else g.drawImage(source, 0, 0); return g.getImageData(0, 0, W, H).data; });
    const out = document.createElement('canvas'); out.width = W; out.height = H; const g = out.getContext('2d'), d = g.createImageData(W, H), o = d.data; for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) { const s = sig(Math.hypot(x - ax, y - ay)); let k = 0; while (k < sigmas.length - 2 && sigmas[k + 1] < s) k++; const u = Math.min(1, Math.max(0, (s - sigmas[k]) / (sigmas[k + 1] - sigmas[k]))), a = soft[k], b = soft[k + 1]; for (let q = 0; q < 4; q++) o[i + q] = a[i + q] + (b[i + q] - a[i + q]) * u; }
    g.putImageData(d, 0, 0); return out;
}
