/**
 * The window made: a cartoon leaded, its pieces cut from sheets, painted, stained and set, as textures on the GPU that room.js looks through.
 *
 *   const pane = bake(c, { per: 12, paint(ctx) { ... }, stain(ctx) { ... } });
 *
 * `paint` and `stain` draw on a canvas in cm, y down from the light's top, in black: iron paint that keeps light out (thin where the
 * alpha is), and silver stain that turns glass yellow. `per` is texels to the cm.
 */
import { along, leaded } from './cartoon.js';
import { sheet } from './sheets.js';

let kernels = null;
export const readBk = (name) => require('fs').readFileSync(new URL(name, import.meta.url).pathname, 'utf8');
const load = () => kernels ??= bro.kernel.compile(readBk('./bake.bk'), { file: 'glass/bake.bk' });

function drawn(c, W, H, per, draw) {
    if (!draw) return null; const cv = new OffscreenCanvas(W, H), g = cv.getContext('2d', { willReadFrequently: true }); g.scale(per, per); g.lineCap = g.lineJoin = 'round'; draw(g, c); return g.getImageData(0, 0, W, H).data;
}

/** `solder` 1 is a blob at every joint as large as is usual. */
export function bake(c, { per = 12, paint = null, stain = null, solder = 1, ...rules } = {}) {
    if (!bro.kernel.gpu) throw new Error('bake: needs a GPU'); const w = c.leaded ? leaded(c, rules) : c, made = w.cartoon, W = Math.ceil(made.wide * per), H = Math.ceil(made.high * per), n = W * H;
    const lead = new Float32Array(n).fill(-9), set = (half) => (i, d) => { const v = half - d; if (v > lead[i]) lead[i] = v; };
    for (const l of w.leads) along(l.points, false, l.came / 2 + 0.7, per, W, H, set(l.came / 2));
    // At the edge the glass goes into the stone, and a wider lead is seen of it.
    along(made.outline, true, 1.6, per, W, H, set(0.8));
    for (const [x, y, r] of w.joints) along([[x, y], [x + 0.01, y]], false, r * solder + 0.4, per, W, H, set(r * solder));
    const piece = new Int32Array(n), scale = 1 / per / w.cell; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) piece[y * W + x] = w.label[Math.min(w.H - 1, Math.floor((y + 0.5) * scale)) * w.W + Math.min(w.W - 1, Math.floor((x + 0.5) * scale))];
    const names = [], of = new Int32Array(w.pieces.length); w.pieces.forEach((p, i) => { let k = names.indexOf(p.glass); if (k < 0) k = names.push(p.glass) - 1; of[i] = k; });
    const sheets = new Float32Array(names.length * 12); names.forEach((g, i) => { const s = sheet(g); sheets.set([...s.t, s.streak, ...s.to, s.ream, s.haze, s.seed], i * 12); });
    const a = drawn(made, W, H, per, paint), b = drawn(made, W, H, per, stain), on = new Uint32Array(n); for (let i = 0; i < n; i++) on[i] = (a ? a[i * 4 + 3] : 0) | (b ? b[i * 4 + 3] << 8 : 0);
    const m = load(), buf = (x) => bro.kernel.createBuffer(x), levels = []; let size = 0; for (let x = W, y = H; ; x = x + 1 >> 1, y = y + 1 >> 1) { levels.push([size, x, y]); size += x * y; if (Math.min(x, y) <= 8) break; }
    const pane = { wide: made.wide, high: made.high, per, W, H, levels, made: w, through: buf(size * 16), form: buf(n * 16), cast: buf(size * 16) }, parts = [buf(sheets), buf(piece), buf(of), buf(lead), buf(on)];
    m.kernel('k_glass').dispatch([W, H], pane.through, pane.form, ...parts, W, H, per); m.kernel('k_cast').dispatch([W, H], pane.cast, pane.through, pane.form, W);
    for (let k = 1; k < levels.length; k++) for (const s of [pane.cast, pane.through]) m.kernel('k_half').dispatch([levels[k][1], levels[k][2]], s, levels[k - 1][0], levels[k][0], levels[k - 1][1], levels[k - 1][2], levels[k][1]);
    parts.forEach((p) => p.destroy()); pane.destroy = () => { pane.through.destroy(); pane.form.destroy(); pane.cast.destroy(); };
    return pane;
}
