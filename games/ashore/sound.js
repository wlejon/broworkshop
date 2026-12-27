// sound.js — what is heard, all of it made in code.
import { breath, createEars, make, modes, ring, whoosh } from '/lib/together/sound.js';
const SOUNDS = {
    call: [() => make(0.5, (o) => { ring(o, 620, 0.35, 0.12, { rise: 0.02, bend: 0.25 }); ring(o, 820, 0.3, 0.14, { from: 0.16, rise: 0.02 }); }), 0.35],
    wind: [() => make(1.1, (o) => { ring(o, 74, 0.7, 0.5, { rise: 0.25, bend: 0.3 }); ring(o, 111, 0.35, 0.4, { rise: 0.3 }); }), 0.6],
    charge: [() => make(1, (o) => whoosh(o, 4, 420, 0.9, 0.7)), 0.55], leap: [() => make(0.3, (o) => whoosh(o, 9, 1300, 0.25, 0.5)), 0.25],
    aground: [() => make(1.2, (o) => { ring(o, 52, 1, 0.35); breath(o, 6, 300, 1.2, (t) => 0.6 * Math.exp(-t * 5)); }), 0.8],
    warn: [() => make(0.9, (o) => { for (let k = 0; k < 5; k++) ring(o, 96, 0.5, 0.08, { from: k * 0.16 }); }), 0.6], free: [() => make(1, (o) => whoosh(o, 12, 600, 0.9, 0.8)), 0.5],
    lamp: [() => make(0.7, (o) => modes(o, 880, [[1, 0.4, 0.3], [2.76, 0.14, 0.14]])), 0.35], home: [() => make(1.4, (o) => { modes(o, 523, [[1, 0.4, 0.6], [2, 0.12, 0.3]]); modes(o, 784, [[1, 0.35, 0.6]], { from: 0.12 }); }), 0.45],
    hit: [() => make(0.4, (o) => { ring(o, 130, 0.7, 0.1); whoosh(o, 3, 800, 0.3, 0.4); }), 0.5], gulp: [() => make(0.4, (o) => ring(o, 190, 0.6, 0.12, { bend: -0.4 })), 0.4], wary: [() => make(0.3, (o) => ring(o, 160, 0.4, 0.1)), 0.4],
    won: [() => make(3, (o) => [392, 494, 587, 784].forEach((hz, k) => modes(o, hz, [[1, 0.35, 1.2], [2, 0.1, 0.6]], { from: k * 0.16 }))), 0.6],
};
export function createSound(loud) {
    const ears = createEars({ loud, tail: 1.6 }); for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, () => ears.begin(), true); let night = null, at = 0;
    return { loud: (v) => ears.loud(v), try: () => { ears.begin(); ears.play('home', SOUNDS.home[0], { g: 0.4 }); },
        look(n) { if (n !== night && (!night || n.f < at)) at = n.f; night = n; for (const m of n.news) if (m.f > at && SOUNDS[m.kind]) ears.play(m.kind, SOUNDS[m.kind][0], { g: SOUNDS[m.kind][1], pan: (m.x - 800) / 900, rate: m.kind === 'lamp' ? 1 + (m.much - 1) * 0.12 : 1 }); at = n.f; } };
}
