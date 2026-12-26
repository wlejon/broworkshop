// dawn.js — a wood waking: birds who each begin at their own light, and hear one another.
//
//   import { dawn, sound } from '/lib/foley/dawn.js';
//   const morning = dawn({ seconds: 600, sun: (t) => -11 + 0.03 * t, birds: [
//       { kind: 'robin', at: [-5, 4, -7] }, { kind: 'robin', at: [40, 5, 20] }, { kind: 'wren', at: [5, 1, 3] }],
//       hawk: { at: 380, from: [-90, -40], to: [80, 10] } });
//   morning.events;       // [{ bird, at, seconds, what: 'song' | 'call' | 'moves', name, song, strong, answers, place, cut }]: to be drawn, counted or heard
//   const [l, r] = await sound(morning, { among: trunks(), share: [0, 4] });     // pascals, for one of four processes; add them up
//
// Nothing here is a timetable. A bird begins when it is light enough for its kind, sooner if one of its own is already at it; softly and in part at first. Then it
// sings when it is due, but lets a rival it can hear finish, and is quick to answer, with the same song if it has it; it waits a while for a gap when
// somebody louder sings where its own voice lies; and it goes quiet as the sun gets up and there is food to find. What each hears is what is left of the others over
// the distance and the leaves. A hawk is told of by whoever sees it, and those who hear that stop in the middle of a song; those who do not, go on.
import { RATE } from '/lib/sing/voice.js';
import { addTo } from '/lib/sing/accompany.js';
import { flutter } from './birds.js';
import { KINDS, songster } from './songster.js';
import { response, through, wood } from './space.js';
import { dice } from './touch.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** What is left, in dB, of a voice of `dB` over `d` metres of wood. */
export const left = (dB, d) => dB - 20 * Math.log10(Math.max(1, d)) - 0.07 * d;
/** How long after sunrise a kind goes on as at first: the sun's height at which it sings half as much. */
const TIRES = { robin: 1.2, blackbird: 0.8, thrush: 1.6, wren: 3, tit: 3.4, chiffchaff: 9, finch: 5.5, pigeon: 9, cuckoo: 4, owl: -7.6, woodpecker: 12 };

/**
 * `birds`: { kind, at: [x, y, z], seed, dialect (1), wakes (degrees of the sun, its kind's own), roams (m, 8: how far its other perches are), quiet: [[from, to], ...] s it keeps out of }.
 * `sun(t)` the sun's height in degrees; `hush` dB under which nothing is heard. `hawk` { at (s), from: [x, z], to: [x, z], seconds (6) }.
 */
export function dawn({ birds, sun, seconds, hawk = null, hush = 24, seed = 1 }) {
    const rnd = dice(seed), some = (a, b) => a + (b - a) * rnd(), events = [], STEP = 0.05;
    const all = birds.map((b, i) => {
        const who = songster(b.kind, { seed: b.seed ?? i * 3 + seed * 101, dialect: b.dialect ?? 1 }), roams = b.roams ?? 8, own = dice(seed * 13 + i * 7 + 1), high = KINDS[b.kind].perch;
        return { i, who, kind: b.kind, k: KINDS[b.kind], quiet: b.quiet ?? [], perches: Array.from({ length: 4 }, (_, j) => (j ? [b.at[0] + roams * 2 * (own() - 0.5), clamp(b.at[1] + 3 * (own() - 0.5), ...high), b.at[2] + roams * 2 * (own() - 0.5)] : b.at)), here: 0, wakes: (b.wakes ?? KINDS[b.kind].wakes + 1.4 * (own() - 0.5)), woke: null, due: Infinity, until: 0, now: null, song: Math.floor(own() * who.songs), left: 0, answers: null, patience: 0, still: 0, hears: 0, sits: 40 + 80 * own() };
    });
    const place = (b) => b.perches[b.here], loud = (from, to) => left(from.who.dB, far(place(from), place(to)));
    const strength = (b, t) => clamp(0.25 + (t - b.woke) / 70), keen = (b, s) => clamp((s - b.wakes) / 1.2, 0.35, 1) * (1 / (1 + Math.exp((s - TIRES[b.kind]) * 1.1))) * 0.94 + 0.06, rest = (b, t) => some(...b.k.rests) / keen(b, sun(t));
    const free = (b, t) => !b.quiet.some(([a, z]) => t >= a && t < z) && t >= b.still;
    function alarm(b, t, turn) {
        // It gives the alarm itself, or only shuts its beak.
        if (b.still > t + 3) return; if (b.now && b.now.at + b.now.seconds > t) { b.now.cut = b.now.seconds = Math.max(0.05, t - b.now.at); b.now = null; }
        b.still = t + (b.kind === 'wren' ? some(11, 14) : some(15, 34)); b.due = b.still + some(0, 6); if (b.kind === 'owl' || b.kind === 'pigeon' || b.kind === 'woodpecker' || turn > 2) return;
        if (rnd() < [1, 0.5, 0.25][turn]) { const e = { bird: b.i, at: t + 0.1, seconds: 1.5, what: 'call', name: 'alarm', strong: 1, answers: null, place: place(b) }; events.push(e); told.push({ e, turn }); }
    }
    let told = [], passed = false;
    for (let t = 0; t < seconds; t += STEP) {
        const s = sun(t);
        if (hawk && t >= hawk.at && t < hawk.at + (hawk.seconds ?? 6)) { const u = (t - hawk.at) / (hawk.seconds ?? 6), p = [hawk.from[0] + (hawk.to[0] - hawk.from[0]) * u, 5, hawk.from[1] + (hawk.to[1] - hawk.from[1]) * u]; passed = true; for (const b of all) if (b.woke !== null && far(p, place(b)) < 38 && b.still < t) alarm(b, t + some(0, 0.3), 0); }
        for (const w of told.splice(0)) for (const b of all) { if (b.woke === null || b.i === w.e.bird) continue; const d = far(w.e.place, place(b)); if (left(72, d) > hush) { const when = t + d / 343 + some(0.15, 0.5); if (b.still < t) alarm(b, when, w.turn + 1); } }
        for (const b of all) {
            // Somebody has just finished: whoever is of his kind and heard him wants to answer.
            if (b.now && t >= b.now.at + b.now.seconds) { const e = b.now; b.now = null; b.due = Math.max(b.due, t + 0.2); for (const o of all) if (o !== b && o.kind === b.kind && !o.now) { const l = loud(b, o); if (l < hush + 6) continue; if (o.woke === null) { if (s > o.wakes - 0.35) { o.wakes = s; } } else if (o.due > t + 1.6 && rnd() < (0.3 + 0.5 * clamp((l - hush) / 30)) * keen(o, s) * (o.k.talks ?? 1)) { o.due = t + some(0.3, 1.5); o.answers = e; } } }
            if (b.woke === null) { if (s >= b.wakes && (TIRES[b.kind] > s)) { b.woke = t; b.due = t + some(0, 3); } continue; }
            if (b.now || t < b.due || !free(b, t)) continue;
            if (b.kind === 'owl' && s > TIRES.owl) { b.due = Infinity; continue; }
            // Between songs it may go somewhere else.
            b.sits -= STEP; if (t > (b.moved ?? b.woke) + b.sits + 40) { const to = (b.here + 1 + Math.floor(rnd() * 3)) % 4, d = far(place(b), b.perches[to]); events.push({ bird: b.i, at: t, seconds: 0.4 + d / 9, what: 'moves', name: 'wings', strong: 1, answers: null, place: place(b), to: b.perches[to] }); b.here = to; b.moved = t; b.sits = some(30, 110); b.due = t + 1 + d / 9; continue; }
            const rival = all.find((o) => o !== b && o.kind === b.kind && o.now && loud(o, b) > hush + 8), over = !rival && all.some((o) => o !== b && o.now && o.k.band[0] < b.k.band[1] && o.k.band[1] > b.k.band[0] && loud(o, b) > left(b.who.dB, 12));
            if (rival) { b.due = t + 0.15; b.waited = true; continue; } if (over && b.patience < 4) { b.patience += STEP; b.due = t + STEP; continue; } b.patience = 0;
            const a = b.answers && t - (b.answers.at + b.answers.seconds) < 3 ? b.answers : null; b.answers = null;
            // Which: his rival's, if he has it; else as his kind goes through them.
            const same = a ? b.who.names.indexOf(a.name) : -1; if (same >= 0 && b.k.songs > 1 && rnd() < 0.6) { b.song = same; b.left = 2; } else if (b.k.goes === 'on') b.song = (b.song + 1 + Math.floor(rnd() * 3)) % b.who.songs; else if (b.left-- <= 0) { b.song = Math.floor(rnd() * b.who.songs); b.left = Math.floor(some(4, 12)); }
            const e = { bird: b.i, at: t, seconds: b.who.lasts(b.song), what: 'song', name: b.who.names[b.song], song: b.song, strong: strength(b, t), answers: a ? a.bird : null, place: place(b), waited: !!b.waited }; b.waited = false; events.push(e); b.now = e; b.due = t + e.seconds + rest(b, t);
        }
    }
    events.sort((a, b) => a.at - b.at); return { events, seconds, birds: all.map((b) => ({ i: b.i, kind: b.kind, at: b.perches[0], perches: b.perches, who: b.who, woke: b.woke })), hawk: passed ? hawk : null };
}

/**
 * A morning as it is heard by somebody who sits still at `ear`: [left, right] in pascals. `share` [i, n] makes a part of it, bird by bird, for one of n processes: added up they are the whole.
 * `leaf` how much is in leaf; `least` dB, what would come softer than that is left out.
 */
export async function sound(morning, { among, ear = [0, 1.3, 0], leaf = 0.5, least = 8, share: [part, of] = [0, 1], progress = null } = {}) {
    const N = Math.round(morning.seconds * RATE), out = [new Float32Array(N), new Float32Array(N)], jobs = [];
    for (const b of morning.birds) for (const p of b.perches) { const mine = morning.events.filter((e) => e.bird === b.i && e.place === p); if (mine.length && left(b.who.dB, far(p, ear)) > least) jobs.push({ b, p, mine }); }
    for (const [j, { b, p, mine }] of jobs.entries()) {
        if (j % of !== part) continue; const d = far(p, ear), ears = await response(wood({ from: p, ear, among, leaf, many: d < 60 ? 110 : 45, seed: b.i + 1 }));
        // What is near in time goes through the wood together.
        let run = []; const send = () => { if (!run.length) return; const from = run[0].at, to = run.reduce((m, q) => Math.max(m, q.at + q.x.length), 0), x = new Float32Array(to - from); for (const q of run) addTo(x, q.x, q.at - from, 1); const y = through(x, ears); for (const c of [0, 1]) for (let i = 0; i < y[c].length && from + i < N; i++) out[c][from + i] += y[c][i]; run = []; };
        for (const e of mine) {
            let x = null; if (e.what === 'song') x = b.who.sing(e.song, { strong: e.strong }).sound; else if (e.what === 'call') x = b.who.call(e.name).sound; else if (d < 30) { const f = flutter({ seconds: Math.min(1.4, e.seconds), rate: { pigeon: 7, blackbird: 11, thrush: 11 }[b.kind] ?? 17, hard: (u) => 0.9 - 0.5 * u, size: b.kind === 'pigeon' ? 2.4 : 0.8, seed: b.i + e.at }); x = f.map((v) => v * (b.kind === 'pigeon' ? 0.12 : 0.02)); }
            if (!x) continue; if (e.cut !== undefined && e.cut * RATE < x.length) { const k = Math.round(e.cut * RATE); x = x.slice(0, k); for (let i = 0, m = Math.min(k, 500); i < m; i++) x[k - 1 - i] *= i / m; }
            const at = Math.round(e.at * RATE); if (run.length && at - (run.at(-1).at + run.at(-1).x.length) > 0.5 * RATE) send(); run.push({ at, x });
        }
        send(); progress?.(j / jobs.length);
    }
    return out;
}
