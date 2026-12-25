/**
 * Where a window is seen and does its work: a stone room, the window in one of its walls, the sun outside.
 *
 *   const r = room([paneA, paneB, paneC], { wide: 8, high: 6.5, deep: 11 });       // metres
 *   const { pixels } = r.see({ eye: [1, 1.6, 9], at: [0, 2.2, 0], ...daylight({ altitude: 30, turn: -20 }) }, { width: 1280, height: 720 });
 *
 * The window's wall is z = 0, the room lies at z > 0, x to the right as one looks at the window, y up from the floor.
 */
import { readBk } from './bake.js';
let kernels = null;
const load = () => kernels ??= bro.kernel.compile(readBk('./room.bk'), { file: 'glass/room.bk' });
const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * Sun and sky for an altitude (degrees) and a `turn`: where the sun stands seen from the room, from the middle of the window to the right.
 * The lower it is the redder and weaker; under the horizon the sky goes blue and out. `haze` 0 to 1, `cloud` 0 to 1.
 */
export function daylight({ altitude, turn = 0, haze = 0.25, cloud = 0.3 }) {
    const a = altitude * Math.PI / 180, b = turn * Math.PI / 180, sun = [Math.sin(b) * Math.cos(a), Math.sin(a), -Math.cos(b) * Math.cos(a)];
    // How much air it comes through (Kasten and Young), and what that takes from each colour.
    const h = Math.max(altitude, -1), air = 1 / (Math.sin(Math.max(0, h) * Math.PI / 180) + 0.50572 * (h + 6.07995) ** -1.6364), up = Math.max(0, Math.min(1, (altitude + 0.6) / 1.6));
    const light = [0.085, 0.16, 0.33].map((k) => 20 * up * Math.exp(-(k * (0.55 + 0.9 * haze)) * air)), dusk = 1 / (1 + Math.exp(-(altitude + 3.5) / 1.7)), low = Math.exp(-(((altitude - 1) / 7) ** 2)), day = Math.max(0, Math.min(1, altitude / 30));
    const zenith = [0.32, 0.52, 1.0].map((v, i) => (v * (0.35 + 0.65 * day) * [1 - 0.1 * low, 1 - 0.12 * low, 1][i] + 0.4 * cloud * (0.3 + day)) * 1.5 * dusk + [0.004, 0.007, 0.016][i]), rim = [0.95, 1.05, 1.15].map((v, i) => (v * (0.4 + 0.6 * day) * (1 - low) + [1.5, 0.72, 0.34][i] * low * 0.8) * 1.5 * dusk + [0.004, 0.006, 0.012][i]);
    return { sun, sunlight: light, zenith, rim, cloud };
}

/** A plain oak bench as boxes, its middle on the floor at x, z, its back away from the window: for `things`. */
export function bench(x, z, long = 2.4) {
    const h = long / 2, out = [[[x - h, 0.42, z - 0.2], [x + h, 0.455, z + 0.17]], [[x - h, 0.66, z + 0.2], [x + h, 0.86, z + 0.225]], [[x - h + 0.02, 0.1, z - 0.05], [x + h - 0.02, 0.17, z - 0.02]]];
    for (const s of [-1, 1]) out.push([[x + s * (h - 0.05), 0, z - 0.19], [x + s * (h - 0.11), 0.42, z + 0.19]], [[x + s * (h - 0.05), 0.42, z + 0.165], [x + s * (h - 0.11), 0.9, z + 0.2]]);
    return out;
}

/**
 * `foot` of the glass above the floor, `gap` between two lights, `sill` how deep in the wall the glass lies, `splay` how much wider the
 * opening is on the room's side, `bars` the iron bars' distance (0 none), `stone` its colour, `walls` 'lime' or 'stone', `things` boxes of
 * oak that stand in the room, [[x, y, z], [x, y, z]] from corner to corner (`bench()` makes some), `patches` along each side of a face.
 */
export function room(panes, { wide = 8, high = 6.5, deep = 11, foot = 1.5, gap = 0.3, sill = 0.42, splay = 0.12, bars = 0.5, walls = 'lime', things = [], stone = [0.62, 0.58, 0.51], patches = 14 } = {}) {
    if (!panes.length) throw new Error('room: a window has one light or more'); const [p] = panes; if (panes.some((q) => q.W !== p.W || q.H !== p.H)) throw new Error('room: the lights of one window are of one size');
    if (splay >= gap / 2) throw new Error(`room: a splay of ${splay} m leaves nothing of the stone ${gap} m wide between two lights`);
    const m = load(), n = panes.length, stride = p.levels.at(-1)[0] + p.levels.at(-1)[1] * p.levels.at(-1)[2], flat = p.W * p.H, LAMPS = 24, all = patches * patches * 6;
    // The lights one after another, in one store.
    const join = (key, long) => { const b = bro.kernel.createBuffer(n * long * 16); panes.forEach((q, i) => m.kernel('k_join').dispatch(long, b, q[key], i * long)); return b; };
    const through = join('through', stride), cast = join('cast', stride), form = join('form', flat), levels = bro.kernel.createBuffer(new Int32Array(p.levels.flatMap(([a, x, y]) => [a, x, y, p.levels.length]))), lamp = bro.kernel.createBuffer(n * LAMPS * 16), first = bro.kernel.createBuffer(all * 16), light = [0, 1].map(() => bro.kernel.createBuffer(all * 16));
    const stand = bro.kernel.createBuffer(new Float32Array(things.length ? things.flatMap(([a, b]) => [...a.map((v, i) => Math.min(v, b[i])), 0, ...a.map((v, i) => Math.max(v, b[i])), 0]) : 8));
    let sizes = '', film = [], print = null, turn = 0;
    /** `fov` degrees from top to bottom; `open` the exposure; `glow` how much bright glass spreads; `dust`; `within` light from elsewhere in the building. */
    function see({ eye, at, fov = 45, tilt = 0, sun, sunlight, zenith, rim, cloud = 0.3, drift = 0, trees = 0.16, dust = 0.02, within = 0.004, open = 1, glow = 0.12, corner = 0.5, disc = 0.0093 }, { width = 1280, height = 720, samples = 2, into = null } = {}) {
        const ahead = unit(at.map((v, i) => v - eye[i])), r0 = unit(cross(ahead, [Math.sin(tilt * Math.PI / 180), Math.cos(tilt * Math.PI / 180), 0])), up = cross(r0, ahead);
        const R = { size: [wide / 2, high, deep, n], eye: [...eye, Math.tan(fov * Math.PI / 360)], right: [...r0, 0], up: [...up, 0], ahead: [...ahead, 0], sun: [...unit(sun), disc], sunlight: [...sunlight, dust], zenith: [...zenith, cloud], rim: [...rim, trees], wall: [sill, splay, gap / 2, walls === 'lime' ? 1 : 0], stone: [...stone, within], glass: [p.wide / 100, p.high / 100, foot, p.per * 100], grid: [patches, patches, LAMPS, samples], more: [turn++, bars, drift, things.length] };
        m.kernel('k_lamp').dispatch([LAMPS, n], R, lamp, through, levels, stride); m.kernel('k_first').dispatch(all, R, first, cast, lamp, levels, stand, stride); m.kernel('k_bounce').dispatch(all, R, light[0], first, first); m.kernel('k_bounce').dispatch(all, R, light[1], first, light[0]); m.kernel('k_bounce').dispatch(all, R, light[0], first, light[1]);
        if (sizes !== `${width},${height}`) { sizes = `${width},${height}`; film.forEach((f) => f.b.destroy()); print?.destroy(); film = []; for (let x = width, y = height; film.length < 8 && Math.min(x, y) > 4; x = x + 1 >> 1, y = y + 1 >> 1) film.push({ x, y, b: bro.kernel.createBuffer(x * y * 16) }); print = bro.kernel.createBuffer(width * height * 4); }
        // In strips, so that no one piece of work holds the GPU for long.
        const bands = Math.max(1, Math.ceil(width * height * samples / 1.2e6)); for (let i = 0, y = 0; i < bands; i++) { const e = Math.round(height * (i + 1) / bands); m.kernel('k_see').dispatch([width, e - y], R, film[0].b, through, form, cast, levels, lamp, light[0], stand, stride, flat, width, height, y); y = e; }
        for (let i = 1; i < film.length; i++) m.kernel('k_down').dispatch([film[i].x, film[i].y], film[i].b, film[i - 1].b, film[i - 1].x, film[i - 1].y, film[i].x, i === 1 ? 1 : 0);
        for (let i = film.length - 1; i > 0; i--) m.kernel('k_up').dispatch([film[i - 1].x, film[i - 1].y], film[i - 1].b, film[i].b, film[i - 1].x, film[i].x, film[i].y, i === 1 ? glow : 0.62);
        m.kernel('k_print').dispatch([width, height], print, film[0].b, width, height, open, corner, turn);
        const pixels = into ?? new Uint8Array(width * height * 4); print.read(pixels); return { pixels, width, height };
    }
    return { see, light: () => light[0].read(new Float32Array(all * 4)), destroy() { for (const b of [through, cast, form, levels, lamp, first, stand, ...light, print, ...film.map((f) => f.b)]) b?.destroy(); } };
}
