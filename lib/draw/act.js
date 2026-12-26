// act.js — what a figure does with its face: looks, feels, speaks.
//
//   import { createActor } from '/lib/draw/act.js';
//   const line = read('Where does a *duck* go?');              // lib/sing/say.js; a song laid out will do too
//   const her = createActor({ until: 9, seed: 3,
//       looks: [[0, [0, 0]], [1.2, [0.7, 0.2]], [3, [0, -0.5], { head: 0.3 }]],   // at a time, toward: [yaw, pitch]
//       feels: [[0, 'calm'], [1.3, 'worried'], [4, 'glad']],
//       says: [{ at: 2, line }] });
//   const a = her.at(t);                                       // { face, head: { yaw, pitch, roll }, chest: { yaw, pitch } }
//   figure.draw(ctx, { chest: a.chest, head: a.head, face: a.face }, ...)
//
// The eyes go first, the head comes after, and the chest a little after that; with a wide
// turn she blinks. She nods on the words she means. A blink comes now and then by itself.
//
// `face` is { open, look: [x, y], brow, tilt, smile, mouth: { open, wide, round, teeth } | null }:
//   open 0 shut to 1; look -1 to 1 across and down; brow up in the figure's units; tilt
//   1 worried to -1 cross; smile -1 to 1; mouth while she speaks. mouthMarks() draws the last two.
import { PHONES } from '/lib/sing/phones.js';
import { chance } from '/lib/draw/line.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => Object.fromEntries(Object.keys(a).map((n) => [n, a[n] + (b[n] - a[n]) * k]));

/** What a face is at rest in a mood. Another is another of these. */
export const MOODS = {
    calm: { open: 1, brow: 0, tilt: 0, smile: 0.45, pitch: 0, roll: 0 },
    glad: { open: 1, brow: 4, tilt: 0.1, smile: 1, pitch: -0.05, roll: 0.05 },
    worried: { open: 1.04, brow: 4, tilt: 1, smile: -0.6, pitch: 0.05, roll: 0 },
    sad: { open: 0.72, brow: 1, tilt: 1, smile: -0.9, pitch: 0.16, roll: 0.05 },
    puzzled: { open: 0.94, brow: 3, tilt: 0.35, smile: -0.25, pitch: 0, roll: 0.13 },
    thinking: { open: 0.86, brow: 2, tilt: -0.3, smile: -0.15, pitch: -0.05, roll: -0.09 },
    surprised: { open: 1.2, brow: 9, tilt: 0.2, smile: 0, pitch: -0.06, roll: 0 },
    cosy: { open: 0.6, brow: 1, tilt: 0.1, smile: 0.8, pitch: 0.04, roll: 0.08 },
};

const LIPS = { M: [0, 0.9], B: [0, 0.9], P: [0, 0.9], F: [0.1, 0.9, 0, 1], V: [0.1, 0.9, 0, 1], S: [0.16, 1.05, 0, 1], Z: [0.16, 1.05, 0, 1], T: [0.2, 0.95, 0, 1], D: [0.2, 0.95, 0, 1], N: [0.2, 0.95], DX: [0.24, 0.95], TH: [0.22, 0.95, 0, 0.6], DH: [0.22, 0.95, 0, 0.6], SH: [0.24, 0.62, 0.6, 1], ZH: [0.24, 0.62, 0.6, 1], CH: [0.24, 0.62, 0.6, 1], JH: [0.24, 0.62, 0.6, 1], K: [0.26, 0.9], G: [0.26, 0.9], NG: [0.26, 0.9], HH: [0.35, 0.9] };
const ROUND = { UW: 1, OW: 0.8, AO: 0.6, OY: 0.6, UH: 0.5, W: 1, R: 0.5, ER: 0.4 };
const lipsOf = (phone, u) => {
    const l = LIPS[phone];
    if (l) return { open: l[0], wide: l[1], round: l[2] ?? 0, teeth: l[3] ?? 0 };
    const p = PHONES[phone], [a, b] = [p.f, p.to ?? p.f], f1 = a[0] + (b[0] - a[0]) * u, f2 = a[1] + (b[1] - a[1]) * u;
    const round = phone === 'AW' ? u : phone === 'OY' ? 0.7 * (1 - u) : phone === 'OW' ? 0.6 + 0.4 * u : ROUND[phone] ?? 0;
    return { open: clamp((f1 - 280) / 560, 0.14, 1) * (p.kind === 'vowel' ? 1 : 0.6), wide: (0.62 + 0.5 * clamp((f2 - 900) / 1700, 0, 1)) * (1 - 0.35 * round), round, teeth: f2 > 2000 ? 0.7 : 0 };
};

/**
 * The mouth over a line or a song laid out: `mouth(t)` is its shape, or null between
 * phrases. `every` is the seconds a drawing lasts: a drawing shows the lips meeting for an M
 * even if the M is over before the next.
 */
export function createMouth({ sounds }, { every = 1 / 12 } = {}) {
    const shape = (t) => { const s = sounds.find((q) => t >= q.from && t < q.to); return s ? lipsOf(s.phone, PHONES[s.phone].to ? ease((t - s.from - (s.to - s.from) * 0.35) / ((s.to - s.from) * 0.5)) : 0) : null; };
    const shuts = sounds.filter((s) => 'MBP'.includes(s.phone));
    return (t) => {
        const shut = shuts.find((s) => s.from < t + every && s.to > t && Math.min(s.to, t + every) - Math.max(s.from, t) > Math.min(0.02, (s.to - s.from) / 2));
        if (shut) return lipsOf(shut.phone, 0);
        // The mouth is a little ahead of the sound, and passes through what is quick.
        const near = [0.02, 0.045, 0.07].map((d) => shape(t + d * every * 12)).filter(Boolean);
        if (!near.length) return null;
        return near.reduce((s, m) => { for (const k in m) s[k] += m[k] / near.length; return s; }, { open: 0, wide: 0, round: 0, teeth: 0 });
    };
}

/** Where she looks over time, eyes before head: at(t) → { eyes: [x, y] in -1 to 1, head, chest, turning }. */
function createGaze(looks, reach) {
    const list = looks.map(([t, to, { head = 0.75, quick = 1 } = {}]) => ({ t, to, head, quick }));
    const goes = (t, late, slow, part) => {
        let v = [list[0].to[0] * part(list[0]), list[0].to[1] * part(list[0])];
        for (let i = 1; i < list.length; i++) {
            const q = list[i], to = q.to.map((n) => n * part(q)), far = Math.hypot(to[0] - v[0], to[1] - v[1]), len = (0.12 + slow * far ** 0.6) / q.quick, u = (t - q.t - late) / len;
            if (u <= 0) break;
            const k = ease(u);
            // A turned head dips on its way.
            v = [v[0] + (to[0] - v[0]) * k, v[1] + (to[1] - v[1]) * k + (u < 1 ? Math.sin(Math.PI * k) * far * 0.12 * slow * 3 : 0)];
        }
        return v;
    };
    return (t) => {
        const head = goes(t, 0.07, 0.3, (q) => q.head), chest = goes(t, 0.16, 0.42, (q) => q.head * 0.3), eyes = goes(t, 0, 0.03, () => 1);
        const wide = list.find((q, i) => i && t >= q.t + 0.04 && t < q.t + 0.2 && Math.hypot(q.to[0] - list[i - 1].to[0], q.to[1] - list[i - 1].to[1]) * q.head > 0.45);
        return { eyes: [0, 1].map((i) => clamp((eyes[i] - head[i]) / reach, -1, 1)), head: { yaw: head[0] - chest[0], pitch: head[1] }, chest: { yaw: chest[0] }, turning: !!wide };
    };
}

/** See the head of this file. `reach` (radians) is how far eyes go in their sockets; `nod` how much she nods on a word. */
export function createActor({ looks = [[0, [0, 0]]], feels = [[0, 'calm']], says = [], until = 60, seed = 1, reach = 0.5, nod = 0.07, blinks = [], every = 1 / 12 }) {
    const mood = (m) => { if (typeof m === 'object') return { ...MOODS.calm, ...m }; if (!MOODS[m]) throw new Error(`no mood '${m}': ${Object.keys(MOODS).join(', ')}, or { open, brow, tilt, smile, pitch, roll }`); return MOODS[m]; };
    const felt = feels.map(([t, m]) => [t, mood(m)]), gaze = createGaze(looks, reach);
    const lines = says.map(({ at = 0, line }) => ({ at, line, mouth: createMouth(line, { every }), words: line.words ?? [] }));
    const own = []; for (let t = 1 + 2 * chance(seed, 1), i = 0; t < until; i++, t += 1.7 + 3.4 * chance(seed, i, 5)) { own.push(t); if (chance(seed, i, 9) > 0.8) own.push(t + 0.26); }
    const shut = [...own, ...blinks];
    const at = (t) => {
        let m = felt[0][1];
        for (let i = 1; i < felt.length && felt[i][0] <= t; i++) { const u = (t - felt[i][0]) / 0.28; m = mix(m, felt[i][1], u >= 1 ? 1 : 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2); }
        const g = gaze(t), on = lines.find((l) => t >= l.at + (l.line.sounds[0].from - 0.2) && t < l.at + l.line.end + 0.1);
        let mouth = null, push = 0;
        if (on) {
            mouth = on.mouth(t - on.at);
            for (const w of on.words) if (w.stress >= 1) { const u = (t - on.at - w.from + 0.06) / 0.34; if (u > 0 && u < 1) push += Math.sin(Math.PI * u) * (w.stress > 1 ? 1.5 : 0.6) * (u < 0.5 ? 1 : 0.8); }
        }
        const blink = g.turning || shut.some((b) => t >= b && t < b + 0.125);
        return {
            face: { open: blink ? 0 : m.open, look: g.eyes, brow: m.brow + 3 * push, tilt: m.tilt, smile: m.smile, mouth },
            head: { yaw: g.head.yaw, pitch: g.head.pitch + m.pitch + nod * push, roll: m.roll + (on ? 0.02 * Math.sin(t * 3.1 + seed) : 0) },
            chest: { yaw: g.chest.yaw, pitch: 0.02 * push }, speaking: !!mouth,
        };
    };
    return { at };
}

/**
 * Two eyes and their brows, as marks for a turned part of a figure, for the `face` an actor
 * gives: at `lon` degrees to either side and height `y`, half `w` wide and `h` tall. `white`, a
 * colour, puts a ball round each that the pupil moves in, for a face too dark to show a pupil
 * by itself. `brow` is how far the brows stand over the eyes (0: none). An eye all but shut is a line.
 */
export function eyeMarks({ open = 1, look = [0, 0], brow: up = 0, tilt = 0, smile = 0 } = {}, { lon = 26, y = -60, w = 7, h = 11, brow = 24, reach = 6, cheat = 10, keep = 0.62, width = 3, color = '#33262c', white = null, brows = color, lids = w, glad = Infinity } = {}) {   // `lids`: half the width of an eye that is shut, for eyes that are tall and narrow; a smile over `glad` bows it upward
    return [-1, 1].flatMap((s) => {
        const bow = smile > glad ? -0.42 : 0.36;
        const at = s * lon, lid = y + h * (1 - Math.min(1, open)) * 0.4, lean = tilt * h * 0.38, k = white ? 0.62 : 1;
        // (An iris goes as far as the white does, and no further.)
        const far = white ? Math.min(reach * 0.8, w * (1 - k)) : reach, x = at + look[0] * far, v = lid + look[1] * far * 0.7;
        const eye = open <= 0.3 ? [{ cheat, line: [[at - lids, y], [at - lids * 0.5, y + h * bow * 0.75], [at, y + h * bow], [at + lids * 0.5, y + h * bow * 0.75], [at + lids, y]], width: width * 1.25, color: white ?? color }] : [
            ...(white ? [{ cheat, keep, dot: [at, lid, w, h * open], fill: white }] : []),
            { cheat, keep, dot: [x, v, w * k, Math.min(h * k, h * open * (white ? 0.86 : 1))], fill: color },
            { cheat, dot: [x - w * k * 0.36, v - h * k * 0.4 * open, w * k * 0.36, h * k * 0.3 * open], fill: '#fff' },
        ];
        const b = y - brow - up;
        return brow ? [...eye, { cheat, line: [[at - Math.max(w, lids * 0.7) * 1.05, b - s * lean + 0.8], [at, b - h * 0.24], [at + Math.max(w, lids * 0.7) * 1.05, b + s * lean + 0.8]], width, color: brows }] : eye;
    });
}

/**
 * A mouth, as marks for a turned part of a figure: `at` [lon, y] its middle, `size` half its
 * width at rest (units), for the `face` an actor gives. Shut it is one line, up or down at its
 * ends; open it is a shape with a tongue, and teeth where the sound has them.
 */
export function mouthMarks({ smile = 0.4, mouth = null } = {}, { at: [lon, y] = [0, -30], size = 13, deep = 13, cheat = 9, inside = '#8e3b3f', tongue = '#d9777a', width = 3.2 } = {}) {
    if (!mouth || mouth.open < 0.09) {
        const w = size * (mouth ? 0.85 * mouth.wide : 1) * (1 - 0.12 * Math.max(0, -smile)), c = smile * size * 0.36;
        return [{ cheat, line: [[-w, -c], [-w * 0.45, c * 0.5], [0, c * 0.85], [w * 0.45, c * 0.5], [w, -c]].map(([a, b]) => [lon + a, y + b]), width }];
    }
    // An upper lip that is flatter, a lower one that is fuller; smaller all round for an O.
    const { open, wide, round, teeth } = mouth, w = size * wide * (1 - 0.38 * round), h = deep * (0.12 + 0.88 * open), c = smile * size * 0.22 * (1 - round), n = 22, flat = 0.55 - 0.25 * round - 0.1 * Math.max(0, smile);
    const lip = Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI, x = -Math.cos(a), v = Math.sin(a), e = 1 - Math.abs(x) ** 2; return [lon + w * x, y + (v > 0 ? -h * (1 - flat) * 0.7 * v ** 0.8 : h * 1.15 * (-v) ** 0.75) - c * (1 - e) * (1 + open)]; });
    const top = y - h * (1 - flat) * 0.7, low = y + h * 1.15;
    return [
        { cheat, edge: lip, fill: inside, width: width * 0.8 },
        ...(teeth > 0.3 && !round ? [{ cheat, edge: [[lon - w * 0.62, top + h * 0.12], [lon + w * 0.62, top + h * 0.12], [lon + w * 0.5, top + h * 0.12 + Math.min(4, h * 0.4)], [lon - w * 0.5, top + h * 0.12 + Math.min(4, h * 0.4)]], fill: '#fff8ee', edgeLine: false }] : []),
        ...(open > 0.42 ? [{ cheat, dot: [lon, low - h * 0.28, w * 0.55, h * 0.24], fill: tongue }] : []),
    ];
}
