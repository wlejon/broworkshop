// place.js — where a sound comes from: made for headphones, as two ears would have it.
//
//   import { place } from '/lib/foley/place.js';
//   const [l, r] = await place([
//       { clip: footfall({ seed: 1 }), at: 0.5, turn: -60, up: -30, level: 0.4 },     // left, by the feet
//       { clip: wind({ seconds: 8 }), turn: (t) => -90 + 20 * t, level: 0.2 },         // going round
//   ], { seconds: 8 });
//
// `turn` is degrees round from straight ahead, + to the right, 180 behind; `up` degrees above.
// The head is the engine's (PannerNode's HRTF). Two things are the caller's, because only the
// caller knows them: how long a sound took to come (`at`), and what is left of it: `air()`.
import { RATE } from '/lib/sing/voice.js';
import { addTo } from '/lib/sing/accompany.js';

const RAD = Math.PI / 180, WINDOW = 10;
const point = (turn, up) => [Math.sin(turn * RAD) * Math.cos(up * RAD), Math.sin(up * RAD), -Math.cos(turn * RAD) * Math.cos(up * RAD)];
const val = (v, t, or = 0) => typeof v === 'function' ? v(t) : v ?? or;

/**
 * Sounds put where they are. Each part: `clip` (mono samples at RATE), `at` s, `level`, `turn` and
 * `up` in degrees, either a number or a function of the seconds since the part began. Parts within
 * `near` degrees of one another share a place, so that thousands of drops cost what a few do.
 * Gives [left, right], `seconds` long; without `seconds`, as long as the last part lasts.
 */
export async function place(parts, { seconds, near = 5 } = {}) {
    if (!parts.length && !seconds) return [new Float32Array(0), new Float32Array(0)];
    const long = seconds ?? parts.reduce((m, p) => Math.max(m, (p.at ?? 0) + p.clip.length / RATE + 0.01), 0), N = Math.round(long * RATE), out = [new Float32Array(N), new Float32Array(N)];
    const windows = new Map();
    for (const p of parts) { const w = Math.floor((p.at ?? 0) / WINDOW); if (!windows.has(w)) windows.set(w, []); windows.get(w).push(p); }
    for (const some of windows.values()) {
        const from = Math.max(0, Math.floor(some.reduce((m, p) => Math.min(m, p.at ?? 0), Infinity) * RATE)), to = Math.min(N, Math.ceil(some.reduce((m, p) => Math.max(m, (p.at ?? 0) * RATE + p.clip.length), 0)) + 480);
        if (to <= from) continue;
        const ctx = new OfflineAudioContext(2, to - from, RATE), places = new Map();
        for (const p of some) {
            const still = typeof p.turn !== 'function' && typeof p.up !== 'function', up = Math.round(val(p.up, 0) / near) * near, wide = near / Math.max(near / 180, Math.cos(up * RAD)), turn = Math.round(val(p.turn, 0) / wide) * wide, key = still ? `${turn},${up}` : p;
            if (!places.has(key)) places.set(key, { parts: [], turn, up, moves: still ? null : p, a: Infinity, b: 0 });
            const g = places.get(key), a = (p.at ?? 0) * RATE - from; g.parts.push(p); g.a = Math.min(g.a, a); g.b = Math.max(g.b, a + p.clip.length + 1);
        }
        for (const g of places.values()) {
            const a = Math.max(0, Math.floor(g.a)), n = Math.min(to - from, Math.ceil(g.b)) - a; if (n <= 0) continue;
            const buffer = ctx.createBuffer(1, n, RATE), x = buffer.getChannelData(0);
            for (const p of g.parts) addTo(x, p.clip, (p.at ?? 0) * RATE - from - a, p.level ?? 1);
            const source = ctx.createBufferSource(), head = ctx.createPanner();
            source.buffer = buffer; head.panningModel = 'HRTF'; head.rolloffFactor = 0;
            const [px, py, pz] = [head.positionX, head.positionY, head.positionZ], set = (t, how) => point(val(g.moves.turn, t), val(g.moves.up, t)).forEach((v, k) => [px, py, pz][k][how](v, a / RATE + t));
            if (g.moves) { set(0, 'setValueAtTime'); for (let t = 0.02; t < n / RATE; t += 0.02) set(t, 'linearRampToValueAtTime'); } else head.setPosition(...point(g.turn, g.up));
            source.connect(head).connect(ctx.destination); source.start(a / RATE);
        }
        const heard = await ctx.startRendering();
        for (const c of [0, 1]) { const y = heard.getChannelData(c), o = out[c]; for (let i = 0; i < y.length; i++) o[from + i] += y[i]; }
    }
    return out;
}

/** What a metre of air takes from a tone, in dB (ISO 9613-1): 10 km leave a rumble of a crack. `humid` in %. */
export function air(hz, { celsius = 18, humid = 80, kPa = 101.325 } = {}) {
    const T = celsius + 273.15, t = T / 293.15, p = kPa / 101.325, h = humid * 10 ** (-6.8346 * (273.16 / T) ** 1.261 + 4.6151) / p;
    const o = p * (24 + 40400 * h * (0.02 + h) / (0.391 + h)), n = p * t ** -0.5 * (9 + 280 * h * Math.exp(-4.17 * (t ** (-1 / 3) - 1)));
    return 8.686 * hz * hz * (1.84e-11 / p * Math.sqrt(t) + t ** -2.5 * (0.01275 * Math.exp(-2239.1 / T) / (o + hz * hz / o) + 0.1068 * Math.exp(-3352 / T) / (n + hz * hz / n)));
}
