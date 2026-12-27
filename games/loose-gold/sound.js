// sound.js — what one hears in Loose Gold.
import { make, ring, modes, breath, whoosh, many, createEars } from "/lib/together/sound.js";
import { WIDE, U } from "./rooms.js";

const clink = (out, from, loud, one) => modes(out, 1100 + 700 * one(), [[1, loud, 0.02], [1.43, loud * 0.4, 0.014]], { from, rise: 0.002 });
export const SOUNDS = {
    coin: () => make(0.2, (out) => { modes(out, 880, [[1, 0.35, 0.05], [2.7, 0.08, 0.02]], { rise: 0.003 }); }),
    throw: () => make(0.4, (out) => whoosh(out, 5, 620, 0.32, 0.5)),
    catch: () => make(0.5, (out) => { ring(out, 170, 0.5, 0.04, { rise: 0.003 }); many(4, 8, 0.12, (from, one) => clink(out, from, 0.2, one)); }),
    more: () => make(0.8, (out) => { [523, 659, 784].forEach((hz, k) => ring(out, hz, 0.25, 0.14, { from: k * 0.06, rise: 0.005 })); }),
    caught: () => make(0.9, (out) => { ring(out, 110, 0.7, 0.09, { bend: 0.6, rise: 0.004 }); breath(out, 7, 380, 0.9, (t) => 0.4 * Math.exp(-t * 18)); many(9, 22, 0.5, (from, one) => clink(out, from, 0.14, one), 1.6); }),
    safe: () => make(1.2, (out) => { [392, 523, 659, 784].forEach((hz, k) => ring(out, hz, 0.24, 0.22, { from: k * 0.07, rise: 0.006 })); many(12, 16, 0.4, (from, one) => clink(out, from, 0.1, one)); }),
    jewel: () => make(1.8, (out) => modes(out, 659, [[1, 0.3, 0.5], [1.5, 0.2, 0.45], [2.01, 0.1, 0.3]], { rise: 0.02 })),
    warden: () => make(0.8, (out) => { for (const from of [0, 0.22]) modes(out, 147, [[1, 0.5, 0.09], [2, 0.2, 0.06]], { from, rise: 0.01 }); }),
};
export function createSound(loud) {
    const ears = createEars({ loud, tail: 1.6, dark: 0.35 }), play = (name, o) => ears.play(name, SOUNDS[name], o);
    return { ...ears, begin: () => ears.begin(), loud: ears.loud, play,
        hear(e, s, me) {
            const p = s.players[e.p ?? e.from], pan = p ? (p.x / U / WIDE - 0.5) * 1.2 : 0, g = e.p === me ? 0.5 : 0.22;
            if (e.what === 'coin') play('coin', { g: g * 0.5, pan, rate: 1 + e.n * 0.035, tuned: true });
            if (e.what === 'throw') play('throw', { g, pan });
            if (e.what === 'catch') { play('catch', { g: 0.4, pan }); if (e.more) play('more', { g: 0.35, pan, wait: 0.05, tuned: true }); }
            if (e.what === 'caught' || e.what === 'struck') play('caught', { g: 0.45, pan });
            if (e.what === 'safe') play('safe', { g: 0.5, pan, tuned: true });
            if (e.what === 'jewel') play('jewel', { g: 0.45, tuned: true });
            if (e.what === 'warden') play('warden', { g: 0.4 });
        } };
}
