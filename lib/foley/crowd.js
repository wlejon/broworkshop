// crowd.js — a hall full of people: who sits by whom, who says what to whom and how loud, and how they all fall silent.
//
//   import { gather, evening, voices, together } from '/lib/foley/crowd.js';
//   const hall = gather({ count: 200, seed: 3 });                         // people in their seats, in parties
//   const night = evening(hall, { seconds: 90, mood: (t) => ({ busy: 0.8, warm: 0.4 }), lights: 60 });
//   const [l, r] = await together(night, [await voices(night)]);          // as heard from hall.ear
//
// It is not a noise. Everybody has a throat of their own (sing/folk.js) and talks to those they came with: they take turns, now and then two at
// once, hum along, laugh. Each speaks up over what they hear, and everybody is what the others hear, so a room gets louder by itself. When the
// lights go (`lights`, s) some see it at once, and some only notice that those about them have stopped; so a hush has places where it begins, and
// spreads, and leaves somebody talking. `night.events` says all of it: { kind, who, at, to }, for a picture or for a count.
//
// Voices are made one by one, at about ten times the speed they sound: `voices(night, { share: [k, n] })` makes a kth of n, for as many processes.
import { RATE, sing } from '/lib/sing/voice.js';
import { brokenOff, read } from '/lib/sing/say.js';
import { cough, dice, hum, hush, laugh, person, tongue } from '/lib/sing/folk.js';
import { response, room, through } from './space.js';
import { creak, rustle, step } from './things.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), soft = (a, b, t) => { const u = clamp((t - a) / (b - a)); return u * u * (3 - 2 * u); }, far = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]), LEAD = 0.5;

/**
 * People in the seats of a hall. The stage is towards -z, the floor rises to the back by `rake` m a row. `rows` of `wide` seats with
 * an aisle in the middle; `count` people, most in twos and threes, the seats about `seat` ([row, place], where it is heard from) taken too.
 * `old` is the share of them who are, `children` of those who are small.
 */
export function gather({ count = 200, size = [21, 11, 30], seconds = 1.5, rows = 17, wide = 14, rake = 0.09, seat = [8, 8], old = 0.25, children = 0.04, seed = 1 } = {}) {
    if (count > rows * wide - 1) throw new Error(`gather: ${count} people, and ${rows * wide - 1} seats`);
    const rnd = dice(seed), at = (r, s, y = 1.2) => [(s - (wide - 1) / 2) * 0.56 + (s >= wide / 2 ? 0.6 : -0.6), y + r * rake, -size[2] / 2 + 7.5 + r * 0.95], taken = new Set([seat.join()]), people = [], parties = [], order = [];
    for (let r = 0; r < rows; r++) for (let s = 0; s < wide; s++) order.push([rnd() + 0.03 * Math.abs(r - rows * 0.4) + (Math.abs(r - seat[0]) < 2 && Math.abs(s - seat[1]) < 4 ? -2 : 0), r, s]);
    order.sort((a, b) => a[0] - b[0]);
    for (const [, r, s] of order) {
        if (people.length >= count) break;
        const u = rnd(), n = Math.min(count - people.length, u < 0.09 ? 1 : u < 0.62 ? 2 : u < 0.8 ? 3 : u < 0.93 ? 4 : 5), way = s < wide / 2 ? 1 : -1, mine = [];
        for (let i = 0; i < wide && mine.length < n; i++) { const q = s + way * i; if (q < 0 || q >= wide || taken.has(`${r},${q}`)) break; mine.push(q); }
        if (!mine.length) continue;
        const party = { i: parties.length, who: [], about: tongue(seed * 100 + parties.length), row: r }; parties.push(party);
        for (const q of mine) { taken.add(`${r},${q}`); const small = party.who.length > 0 && rnd() < children * 1.6, p = person(seed * 1000 + people.length, small ? 'child' : rnd() < 0.52 ? 'woman' : 'man', { old: !small && rnd() < old ? 0.4 + 0.6 * rnd() : 0 }); party.who.push(people.length); people.push({ ...p, i: people.length, at: at(r, q), row: r, place: q, party: party.i, chatty: 0.4 + rnd() }); }
    }
    return { people, parties, size, seconds, ear: at(seat[0], seat[1], 1.25), row: seat[0], seed };
}

/**
 * What they do for `seconds`. `mood(t)` gives { busy, warm, loud }: how little a talk halts, how easily it laughs, how much livelier than the noise
 * asks for (all 0 to 1). `lights` is when the lights begin to go, over `dims` s; nobody begins to talk who has noticed. `moments`:
 * [{ at, party, big }], where a whole party laughs. `restless` is how often in a minute one coughs, a seat creaks, paper rustles or somebody
 * walks the length of the aisle. `knows` in what it gives is when each has noticed that the lights go, `still` when the last word is over.
 */
export function evening(hall, { seconds = 60, mood = () => ({}), lights = Infinity, dims = 5, moments = [], restless = 14, seed = 1 } = {}) {
    // (Everybody's luck begins anew, so that an evening is the same whatever was before it.)
    const rnd = dice(hall.seed * 31 + seed), people = hall.people.map((p) => ({ ...p, dice: dice(p.seed + 0.37 * seed) })), parties = hall.parties.map((q) => ({ ...q })), events = [], one = (list) => list[Math.floor(list.length * rnd())], about = people.map((p) => people.filter((q) => q !== p && far(p.at, q.at) < 2.6)), knows = people.map(() => Infinity), speaking = people.map(() => null);
    const moodAt = (t) => ({ busy: 0.75, warm: 0.35, loud: 0, ...mood(t) }), power = (e) => e.now <= 0 ? 0 : 10 ** ((-20 + 20 * e.now) / 10);
    // How loud it is about somebody: all of the hall, and more of those near by. In dB, of one who shouts a metre away.
    const noise = (p) => { let s = 1e-3; for (const e of speaking) if (e && e.who !== p.i) { const d = far(people[e.who].at, p.at); s += power(e) * (1 / 30 + 0.6 / Math.max(0.5, d * d)); } return 10 * Math.log10(s); };
    const say = (kind, p, at, line, more = {}) => { const e = { kind, who: p.i, at, to: at + line.end - LEAD, line, ...more }; events.push(e); return e; }, how = (p, loud) => ({ ...p.how, loud, lead: LEAD });
    const effort = (p, m) => clamp(0.24 + 0.022 * (noise(p) + 18) + 0.12 * m.loud + 0.2 * (p.dice() - 0.5), 0.12, 0.95), giggle = (p, t, big) => { const l = laugh(p, { big, seed: Math.floor(t * 10), lead: LEAD }); return say('laugh', p, t, l, { now: 0.3 + 0.5 * big }); };
    for (const q of parties) { q.next = 4 * rnd() - 3.5; q.last = -1; q.busy = 0.7 + 0.6 * rnd(); }
    const jokes = moments.map((m) => ({ ...m })); let shushed = -9;
    const start = -4;
    for (let t = start; t < seconds; t += 0.05) {
        const m = moodAt(Math.max(0, t));
        for (const e of [...speaking]) if (e && t >= e.to) speaking[e.who] = null;
        // Who notices: by the light, or because it has become quiet about them. One who is talking hears it last.
        if (t > lights) {
            const dark = soft(0, dims, t - lights);
            for (const p of people) {
                if (knows[p.i] < Infinity) continue;
                const near = about[p.i], quiet = near.length ? near.filter((q) => knows[q.i] <= t - 0.35).length / near.length : dark, front = 1 - p.row / 24;
                const chance = (0.30 * dark * front + 2.1 * quiet * quiet) * (speaking[p.i] ? 0.42 : 1); if (rnd() > chance * 0.05) continue;
                knows[p.i] = t; const e = speaking[p.i]; if (!e || e.kind !== 'say') continue;
                // Caught in the middle of it: finished low, broken off, or the rest of it whispered.
                const left = e.to - t, u = rnd(), low = t - e.at + LEAD + 0.1, was = e.line.effort;
                e.line = { ...e.line, effort: (s) => was(s) - 0.36 * soft(low, low + 0.5, s) }; e.now *= 0.6;
                if (u < 0.3) e.line.whisper = (s) => soft(low, low + 0.25, s);
                if (left > 1.5 || u > 0.7) { const cut = brokenOff(e.line, low + (u > 0.7 ? 0.1 : 0.5 + 0.7 * rnd())); if (cut) { e.line = cut; e.to = e.at + cut.end - LEAD; e.broken = true; } }
            }
            // Someone who has noticed, beside someone who has not.
            const quiet = knows.filter((k) => k <= t).length / people.length;
            if (quiet > 0.72 && t - shushed > 1.1 && rnd() < 0.09) { const loud = speaking.find((e) => e && knows[e.who] === Infinity); if (loud) { const p = one(people.filter((q) => knows[q.i] < t && far(q.at, people[loud.who].at) < 5).concat(people[parties[people[loud.who].party].who[0]])); if (p.i !== loud.who) { shushed = t; say('hush', p, t, hush(p, { seconds: 0.45 + 0.4 * rnd(), loud: 0.5 + 0.4 * rnd(), lead: LEAD }), { now: 0.2 }); for (const q of parties[people[loud.who].party].who) if (knows[q] === Infinity && rnd() < 0.6) knows[q] = t + 0.6; } } }
        }
        while (jokes.length && t >= jokes[0].at) { const j = jokes.shift(), q = parties[j.party ?? 0]; for (const i of q.who) if (!speaking[i]) speaking[i] = giggle(people[i], t + 0.35 * rnd(), clamp((j.big ?? 0.8) * (0.75 + 0.4 * rnd()))); q.next = t + 1.6 + rnd(); }
        for (const q of parties) {
            if (t < q.next || q.who.length < 2) continue;
            const free = q.who.filter((i) => knows[i] > t && !speaking[i]); if (!free.length) { q.next = t + 0.3; continue; }
            if (rnd() > 0.35 + 0.65 * m.busy * q.busy) { q.next = t + 0.5 - (1.2 + 5 * (1 - m.busy)) * Math.log(1 - 0.98 * rnd()); continue; }
            // The next to speak is seldom the last who did.
            const some = free.filter((i) => i !== q.last || rnd() < 0.15), w = (some.length ? some : free).map((i) => [i, people[i].chatty * rnd()]).sort((a, b) => b[1] - a[1]), p = people[w[0][0]], u = rnd(), words = u < 0.27 ? 1 + Math.floor(3 * rnd()) : u < 0.8 ? 4 + Math.floor(6 * rnd()) : 10 + Math.floor(10 * rnd()), v = rnd();
            const loud = effort(p, m), line = read({ ipa: q.about(p.dice, words, v < 0.2 ? '?' : v < 0.22 + 0.25 * m.warm ? '!' : '.') }, how(p, loud)), e = say('say', p, t, line, { now: loud }); speaking[p.i] = e; q.last = p.i;
            const others = q.who.filter((i) => i !== p.i && knows[i] > t), long = e.to - t;
            if (others.length && long > 1.6 && rnd() < 0.4) { const o = people[one(others)], says = one(['yes', 'yes', 'go on', 'what']); say('hum', o, t + long * (0.35 + 0.5 * rnd()), hum(o, { says, loud: loud * 0.7, seed: Math.floor(t * 9), lead: LEAD }), { now: loud * 0.5 }); }
            q.next = e.to + (v < 0.2 ? 0.02 : 0.1) + 0.32 * (rnd() + rnd() - 0.9);
            if (rnd() < 0.05 + 0.42 * m.warm * m.warm) { const big = clamp(0.15 + m.warm * rnd() * 1.1); for (const i of others) if (rnd() < 0.72) speaking[i] = giggle(people[i], e.to - 0.15 + 0.45 * rnd(), big * (0.6 + 0.5 * rnd())); if (rnd() < 0.4) giggle(p, e.to + 0.1, big * 0.6); q.next = e.to + 0.5 + 0.9 * rnd(); }
        }
    }
    // Laughter and humming that was promised to come after somebody had noticed does not.
    const kept = events.filter((e) => !((e.kind === 'laugh' || e.kind === 'hum') && e.at > knows[e.who] + 0.2) && e.to > 0 && e.at < seconds);
    const still = Math.max(...knows.map((k) => (k < Infinity ? k : -1)), ...kept.filter((e) => e.kind === 'say').map((e) => (lights < Infinity ? e.to : -1)));
    if (lights < Infinity && still < seconds) {
        // Somebody who talked on alone has been heard by all, and it is hard not to laugh.
        const said = kept.filter((e) => e.kind === 'say').sort((a, b) => b.to - a.to), alone = said[0].to - Math.max(said[1].to, said[0].at);
        if (alone > 0.7) { const at = people[said[0].who].at, by = people.filter((q) => q.i !== said[0].who && far(q.at, at) < 7).sort(() => rnd() - 0.5).slice(0, Math.min(7, Math.round(2 + 2 * alone))); for (const p of by) { const e = giggle(p, still + 0.25 + 1.1 * rnd(), 0.1 + 0.25 * rnd()); events.pop(); kept.push(e); } }
        // A word more, whispered; and everything they had kept back.
        for (const q of parties) if (q.who.length > 1 && rnd() < 0.07) { const p = people[one(q.who)], l = read({ ipa: q.about(p.dice, 2 + Math.floor(3 * rnd()), '.') }, how(p, 0.2)); const e = { kind: 'whisper', who: p.i, at: still + 0.3 + 3.5 * rnd(), line: { ...l, whisper: () => 1 } }; e.to = e.at + l.end - LEAD; if (e.to < seconds) kept.push(e); }
        for (let i = 0; i < people.length * 0.022; i++) { const p = one(people); kept.push({ kind: 'cough', who: p.i, at: still + 0.6 + 4.5 * rnd() ** 1.3, times: 1 + Math.floor(2.3 * rnd()), held: 0.3 + 0.6 * rnd() }); }
        for (let i = 0; i < people.length * 0.05; i++) kept.push({ kind: one(['creak', 'rustle', 'rustle']), who: one(people).i, at: lights + 1 + (still - lights + 4) * rnd() });
    }
    for (let t = -60 / restless * Math.log(1 - rnd()); t < Math.min(seconds, lights); t -= 60 / restless * Math.log(1 - rnd())) { const kind = one(['cough', 'creak', 'rustle', 'step', 'step']), p = one(people); if (kind === 'step') { const a = -hall.size[2] / 2 + 5.5, b = hall.size[2] / 2 - 2, n = Math.floor((b - a) / 0.72), down = rnd() < 0.5; for (let k = 0; k < n && t + 0.53 * k < lights; k++) { const z = down ? b - 0.72 * k : a + 0.72 * k; kept.push({ kind, who: p.i, at: t + 0.53 * k, walks: [k % 2 ? 0.09 : -0.09, 0.1 + 0.09 * Math.max(0, (z - a - 2) / 0.95), z], down }); } } else kept.push({ kind, who: p.i, at: t, times: 1 + Math.floor(2 * rnd()), held: 0.5 * rnd() }); }
    for (const e of kept) if (e.to === undefined) e.to = e.at + 0.5;
    return { hall, events: kept.filter((e) => e.at < seconds).sort((a, b) => a.at - b.at), seconds, lights, knows, still, seed };
}

const NEAR = 1.0;
function clipOf(e, p, i) {
    if (e.line) return sing(e.line, p.singer).map((v) => v * p.level * (e.kind === 'hum' ? 0.8 : 1));
    const seed = i + 1, rnd = dice(seed), scaled = (x, g) => x.map((v) => v * g);
    if (e.kind === 'cough') return scaled(cough(p, { times: e.times, held: e.held, seed }), 1.8);   // (as loud as a shout)
    if (e.kind === 'creak') return scaled(creak({ seconds: 0.25 + 0.4 * rnd(), of: 'wood', loud: 0.6, seed }), 0.07);
    if (e.kind === 'rustle') return scaled(rustle({ seconds: 0.3 + 0.9 * rnd(), coarse: 0.5 + 0.4 * rnd(), seed }), 0.06);
    if (e.kind === 'step') return scaled(step({ on: 'grass', heavy: 0.6, soft: 0.8, hard: 0.35, seed }), 0.09);
    throw new Error(`crowd: nothing sounds like '${e.kind}'`);
}

/** Everything that is said and done, from where it is, with the first echo of each wall: { ways: [left, right], air }, `air` being what the hall is given to ring with. */
export async function voices(night, { share: [part, of] = [0, 1], progress = null } = {}) {
    const { hall, events } = night, n = Math.ceil((night.seconds + 0.5) * RATE), ways = [new Float32Array(n), new Float32Array(n)], air = new Float32Array(n), mine = events.map((e, i) => [e, i]).filter(([e]) => e.who % of === part), ears = new Map(); let done = 0;
    const add = (to, x, at) => { const i0 = Math.round(at * RATE); for (let i = Math.max(0, -i0); i < x.length && i0 + i < n; i++) to[i0 + i] += x[i]; };
    for (const [e, i] of mine) {
        const p = hall.people[e.who], from = e.walks ?? p.at, key = e.walks ? `${i}` : p.i; let h = ears.get(key);
        if (!h) {
            // They turn to those they came with, not all the way; one who came alone looks at the stage.
            const by = hall.parties[p.party].who.filter((k) => k !== p.i).map((k) => hall.people[k].at), to = by.length ? by.reduce((s, q) => [s[0] + q[0] / by.length, 0, s[2] + q[2] / by.length], [0, 0, 0]) : p.at, side = Math.sign(to[0] - p.at[0]), apart = Math.abs(p.row - hall.row);
            h = await response({ ...room({ size: hall.size, from, ear: hall.ear, seconds: hall.seconds, faces: e.walks ? null : [side * 0.85, -0.1, -0.5], over: apart > 2 ? 0.003 * apart : 0, mirrored: 1 }), tail: null }); if (!e.walks) ears.set(key, h);
        }
        const clip = clipOf(e, p, i), at = e.at - (e.line ? LEAD : 0), [l, r] = through(clip, h); add(ways[0], l, at); add(ways[1], r, at); add(air, clip, at + NEAR * far(from, hall.ear) / 343);
        if (progress && ++done % 50 === 0) progress(done, mine.length);
    }
    return { ways, air };
}

/** The shares put together, and the hall ringing with them: [left, right]. */
export async function together(night, shares) {
    const { hall } = night, n = shares[0].air.length, air = new Float32Array(n), out = [new Float32Array(n), new Float32Array(n)];
    for (const s of shares) for (let i = 0; i < n; i++) { air[i] += s.air[i]; out[0][i] += s.ways[0][i]; out[1][i] += s.ways[1][i]; }
    const { tail } = room({ size: hall.size, from: [0, 1.5, 0], ear: hall.ear, seconds: hall.seconds, faces: [0, 0, -1], mirrored: 1, seed: hall.seed }), rings = through(air, await response({ taps: [], tail }));
    for (const c of [0, 1]) for (let i = 0; i < n; i++) out[c][i] += rings[c][i];
    return out;
}
