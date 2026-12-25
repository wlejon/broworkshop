/**
 * A theatre for cut paper: sheets stand one behind another, lamps hang before, between and behind them, one looks in from the front.
 *
 *   const t = theatre({ moon, hill, girl });                                              // pieces from cut.js, by name
 *   t.see({ sheets: [{ of: 'hill', z: -10 }, { of: 'girl', x: 3, y: 2, z: -6, turn: 4 }], lamps: [{ at: [0, 14, -14], light: [2, 1.6, 1] }],
 *           eye: [0, 11, 70], look: [0, 10, 0], fov: 22 }, { width: 1280, height: 720 });   // { pixels, width, height }
 *
 * Centimetres; x right, y up, z towards the audience. Light is followed, not drawn on: a sheet is bright from its own side by what falls
 * on it and from behind by what comes through, with the shadows of all that stands between; what is lit lights its neighbours.
 */
import { darkroom } from '../darkroom/darkroom.js';
let kernels = null;
const load = () => kernels ??= bro.kernel.compile(require('fs').readFileSync(new URL('./theatre.bk', import.meta.url).pathname, 'utf8'), { file: 'papercut/theatre.bk' });
const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function theatre(pieces, { boards = [0.16, 0.1, 0.06], from = -60, to = 6 } = {}) {
    const names = Object.keys(pieces), at = {}; let cells = 0; for (const n of names) { at[n] = cells; cells += pieces[n].W * pieces[n].H; } if (!cells) throw new Error('theatre: no pieces');
    const m = load(), store = ['edge', 'face', 'back'].map((k) => { const b = bro.kernel.createBuffer(cells * 4); for (const n of names) b.write(pieces[n][k], at[n] * 4); return b; }), dark = darkroom();
    let sheets = null, room = 0, nth = 0; const lamps = bro.kernel.createBuffer(32 * 32);
    /**
     * A sheet: `of` which piece, `x`, `y`, `z` where its 0, 0 is, `turn` degrees left about, `size`, `flip` turned over, `glow` light of its own, `through` if not the piece's own.
     * A lamp: `at`, `light` its colour as it falls on paper 10 cm away, `size` its radius. `room` light from nowhere; `lens` its opening; `sharp` a z in focus.
     */
    function see({ sheets: list, lamps: lit = [], eye = [0, 11, 70], look = [0, 10, 0], fov = 24, room: air = [0.004, 0.004, 0.005], lens = 0.25, sharp = look[2], open = 1, glow = 0.08, corner = 0.4 }, { width = 1280, height = 720, samples = 16, into = null } = {}) {
        if (lit.length > 32) throw new Error('theatre: 32 lamps at most'); const order = [...list].filter((s) => s.size !== 0).sort((a, b) => a.z - b.z), data = new Float32Array(Math.max(1, order.length) * 24);
        order.forEach((s, i) => { const p = pieces[s.of]; if (!p) throw new Error(`theatre: no piece '${s.of}': ${names.join(', ')}`); const a = (s.turn ?? 0) * Math.PI / 180, k = s.size ?? 1; data.set([Math.cos(a) * k, Math.sin(a) * k, s.x ?? 0, s.y ?? 0, s.z, p.thick, s.flip ? -1 : 1, p.curl, p.x0, p.y1, p.per, s.through ?? p.through, at[s.of], p.W, p.H, names.indexOf(s.of) + 1, ...p.core, p.tissue ? 1 : 0, ...(s.glow ?? [0, 0, 0]), 0], i * 24); });
        if (data.length > room) { sheets?.destroy(); room = data.length * 2; sheets = bro.kernel.createBuffer(room * 4); } sheets.write(data); if (lit.length) lamps.write(new Float32Array(lit.flatMap((l) => [...l.at, l.size ?? 0.4, ...l.light, 0])));
        const ahead = unit(look.map((v, i) => v - eye[i])), right = unit(cross(ahead, [0, 1, 0])), up = cross(right, ahead);
        const S = { eye: [...eye, Math.tan(fov * Math.PI / 360)], right: [...right, 0], up: [...up, 0], ahead: [...ahead, Math.max(1, (sharp - eye[2]) / ahead[2])], count: [order.length, lit.length, samples, nth++ % 64], room: [...air, lens], ground: [...(boards ?? [0, 0, 0]), boards ? 1 : 0], deep: [from, to, 0, 0] };
        const film = dark.film(width, height), bands = Math.max(1, Math.ceil(width * height * samples * (order.length + 4) / 2e7)); for (let i = 0, y = 0; i < bands; i++) { const e = Math.round(height * (i + 1) / bands); if (e > y) m.kernel('k_theatre').dispatch([width, e - y], film, S, sheets, ...store, lamps, width, height, y); y = e; }
        return { pixels: dark.print({ open, glow, corner, turn: nth, into }), width, height };
    }
    return { see, destroy() { for (const b of [...store, lamps, sheets]) b?.destroy(); dark.destroy(); } };
}
