// stage.js — where a scene is heard from, and what of it: sounds laid at their time and place, in rooms with a door between them.
//
//   import { createStage } from '/lib/foley/stage.js';
//   const stage = createStage({ seconds: 52, size: [5.6, 2.6, 3.4], ear: (t) => cameraAt(t), echo: 0.35,
//       next: { size: [3, 2.6, 3], door: [-0.5, 1.1, -1.6], open: (t) => 0 .. 1 } });
//   stage.put(clip, 12.4, [1.2, 0.9, -1], { kind: 'keys', matter: 0.8 });
//   stage.put(cup, 30, [0, 0.8, 0], { next: true });        // behind the door
//   const { ears, heard } = await stage.hear();
//
// Everything that happens in a room is not what one hears of it. One hears what matters: `matter` 0 to 1 (0.5) of each sound; what is near
// one that matters more, in time, gives way to it by up to `yields` dB, and what has been heard again and again (the same `kind`) sinks by up to
// `tires` dB until it has been away for a while. `heard` is what became of each: [{ at, kind, matter, by }], `by` in dB, so that a thing that is
// lost is known and can be left out. Metres and places as space.js; clips in pascals at 1 m.
import { response, room, through } from '/lib/foley/space.js';
import { lay } from '/lib/foley/touch.js';
import { RATE } from '/lib/sing/voice.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), db = (g) => 20 * Math.log10(Math.max(1e-9, g));
const loudest = (x) => { let p = 0; for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i])); return p; };

/** What is left to be heard of each of a list of { at, long, kind, matter }: factors, in the list's order. */
export function attended(list, { yields = 9, tires = 6, within = 0.5, rests = 6 } = {}) {
    const last = new Map(), order = list.map((e, i) => [e, i]).sort((a, b) => a[0].at - b[0].at), out = new Array(list.length).fill(1);
    for (const [e, i] of order) {
        let less = 0; for (const [o] of order) { if (o === e || o.matter <= e.matter) continue; const gap = Math.max(0, o.at - (e.at + (e.long ?? 0)), e.at - (o.at + (o.long ?? 0))); if (gap < within) less = Math.max(less, (o.matter - e.matter) * (1 - gap / within)); }
        const was = e.kind ? last.get(e.kind) : null, worn = was ? clamp(was.worn - (e.at - was.at) / rests) + 0.34 : 0; if (e.kind) last.set(e.kind, { at: e.at, worn: Math.min(1.34, worn) });
        out[i] = 10 ** (-(yields * less + tires * clamp(worn) * (1 - e.matter)) / 20);
    }
    return out;
}

/** What a shut door lets by: little, and of the high tones less. `open` 0 to 1. */
export function throughDoor(clip, open = 0) {
    const out = new Float32Array(clip.length), shut = 1 - clamp(open), k = 1 - Math.exp(-2 * Math.PI * 620 / RATE), k2 = 1 - Math.exp(-2 * Math.PI * 1500 / RATE); let a = 0, b = 0;
    for (let i = 0; i < clip.length; i++) { a += (clip[i] - a) * k; b += (a - b) * k2; out[i] = clip[i] * (1 - shut) + shut * (0.5 * b + 0.045 * (clip[i] - a)); }
    return out;
}

/** `size` [wide, high, deep], `echo` s, `dull` as room() has them; `ear` a place, or one for each time; `next` a room behind a door, `door` its place in this one. */
export function createStage({ seconds, size, ear = [0, 1.5, 1], echo = 0.35, dull = 0.35, mirrored = 2, next = null, cell = 0.45, attend = {} }) {
    const N = Math.round(seconds * RATE), list = [], earAt = typeof ear === 'function' ? ear : () => ear, half = size.map((v) => v / 2 - 0.05);
    const inside = (p) => [clamp(p[0], -half[0], half[0]), clamp(p[1], 0.03, size[1] - 0.05), clamp(p[2], -half[2], half[2])];
    /** `at` s; `place` [x, y, z], from this room's middle (with `next`, from the other's). `g` once more by hand. */
    function put(clip, at, place, { kind = null, matter = 0.5, g = 1, next: behind = false } = {}) {
        if (!clip?.length) throw new Error(`stage: nothing to hear at ${at}`); if (behind && !next) throw new Error('stage: there is no next room');
        list.push({ clip, at, place, kind, matter, g, behind, long: clip.length / RATE });
    }
    async function hear({ all = false } = {}) {
        // (For attention a sound is as long as it is loud: its echo keeps nothing else away.)
        const spans = list.map((e) => { const top = loudest(e.clip) * 0.12; let b = e.clip.length - 1; while (b > 0 && Math.abs(e.clip[b]) < top) b--; let a = 0; while (a < b && Math.abs(e.clip[a]) < top) a++; return { at: e.at + a / RATE, long: (b - a) / RATE, kind: e.kind, matter: e.matter }; });
        const left = all ? list.map(() => 1) : attended(spans, attend), groups = new Map(), snap = (p, c) => p.map((v) => Math.round(v / c) * c);
        for (const [i, e] of list.entries()) {
            const from = e.behind ? next.door : e.place, p = inside(snap(from, cell / 2)), o = inside(snap(earAt(e.at), cell)), key = [...p, ...o].map((v) => v.toFixed(2)).join();
            if (!groups.has(key)) groups.set(key, { p, o, dry: null, from: Infinity, to: 0, items: [] });
            groups.get(key).items.push([e, left[i]]);
        }
        const L = new Float32Array(N), R = new Float32Array(N), other = new Map();
        for (const q of groups.values()) {
            const clips = []; for (const [e, g] of q.items) {
                let x = e.clip; if (e.behind) { const k = e.place.join(); if (!other.has(k)) other.set(k, await response(room({ size: next.size, from: e.place, ear: next.ear ?? [0, 1.2, next.size[2] / 2 - 0.2], seconds: next.echo ?? echo, dull, mirrored: 1 }))); const [a, b] = through(x, other.get(k)), m = new Float32Array(a.length); for (let i = 0; i < m.length; i++) m[i] = (a[i] + b[i]) * 0.7; x = throughDoor(m, next.open ? next.open(e.at) : 0); }
                clips.push([x, e.at, g * e.g]);
            }
            const from = Math.max(0, Math.min(...clips.map((c) => c[1]))), to = Math.max(...clips.map((c) => c[1] + c[0].length / RATE)), dry = new Float32Array(Math.ceil((to - from) * RATE) + 1); for (const [x, at, g] of clips) lay(dry, x, at - from, g);
            // (Nothing is in one's ear.)
            const d = Math.hypot(...q.p.map((v, i) => v - q.o[i])), o = d < 0.4 ? [q.o[0], q.o[1], clamp(q.o[2] + 0.5, -half[2], half[2])] : q.o, [l, r] = through(dry, await response(room({ size, from: q.p, ear: o, seconds: echo, dull, mirrored }))), a = Math.round(from * RATE);
            for (let i = 0; i < l.length && a + i < N; i++) { L[a + i] += l[i]; R[a + i] += r[i]; }
        }
        return { ears: [L, R], heard: list.map((e, i) => ({ at: e.at, kind: e.kind, matter: e.matter, by: db(left[i]), peak: loudest(e.clip) * e.g })).sort((a, b) => a.at - b.at), rooms: groups.size };
    }
    return { put, hear, list };
}
