// game.js — Low Water as a room plays it (lib/together/room.js): who sits where, mates in the empty places, one night after another.
import { KEYS, ROLE, away, createNight, seenBy, take, tell, tick, winner, enough } from './rules.js';
import { mateKeys, newMind } from './mates.js';
import { planFor } from './mason.js';
import { DRY, STRETCHES, unlay, build, clampOn, dareTo, strengthOf, stretchOf, weakest, holding } from './wall.js';
import { before, beforeLanding, landed, newMarks, watch } from './feats.js';
import { H, W } from './shore.js';
import { goWithout, isStill as still, stir } from '/lib/together/still.js';
import { spotsFromBytes } from '/lib/together/commands.js';

export const SEATS = 4, GO = 1, WISH = 2, LAND = 3, READY = 4, CLAMP = 5, DARE = 6, HUSH = 7, WITHOUT = 8, ASK = 9, TAKE = 10, UNLAY = 11, SKILLS = [0.3, 0.6, 0.9], AHEAD = 20, UPTO = [5, 5, 7];
/** On the sand mates bring in the small pieces, the sharp ones up to 7, and never get far ahead of the people: the chests and the deep are theirs. Mates behind
 * a wall of their own, against the people, take what they can get. */
const sideOf = (s, seat) => (s.night.other ? s.night.players[seat].side : 0), alone = (s, side) => !s.people.some((p, i) => p && sideOf(s, i) === side);
/** How many are out there: the people, and mates up to the wished number. */
export const isMate = (s, seat) => { if (s.people[seat]) return false; let room = s.wish.all - s.people.filter((p, i) => p && !s.late[i]).length; for (let i = 0; i < SEATS; i++) if (!s.people[i] && room-- > 0 && i === seat) return true; return false; };
/** A role nobody who sits before it has. */
function roleOf(s, seat) { const taken = s.night.players.filter((p, i) => i !== seat && (s.people[i] || i < seat && isMate(s, i))).map((p) => p.role); return [0, 1, 2, 3].find((r) => !taken.includes(r)) ?? 0; }

/** Somebody asks the mates for something by pointing at it: on the sand one of them goes for that piece or chest, at the wall one lays on that stretch what
 * makes it hold. Whoever is asked answers, also when it cannot. */
const REACHED = 70, ERRAND = 25 * 60;
function ask(s, seat, [, a, b]) {
    const n = s.night, side = sideOf(s, seat), x = a / 255 * W, y = b / 255 * H, mates = [0, 1, 2, 3].filter((i) => isMate(s, i) && n.players[i].here && sideOf(s, i) === side), far = (o) => (o.x - x) ** 2 + (o.y - y) ** 2; if (!mates.length) return;
    if (n.phase === 'run') {
        const o = n.items.filter((i) => far(i) < REACHED ** 2 && !s.errands.some((e) => e?.id === i.id)).sort((p, q) => far(p) - far(q))[0]; if (!o) return;
        const who = mates.filter((i) => !s.errands[i] && !n.players[i].held).sort((p, q) => (n.players[p].x - o.x) ** 2 + (n.players[p].y - o.y) ** 2 - (n.players[q].x - o.x) ** 2 - (n.players[q].y - o.y) ** 2)[0];
        if (who === undefined) { tell(n, 'busy', mates[0], o.x, o.y, 0, side); return; } s.errands[who] = { id: o.id, x: o.x, y: o.y, until: n.frame + ERRAND }; s.minds[who].at = -999; tell(n, 'yes', who, o.x, o.y, 0, side); return;
    }
    const v = seenBy(n, side), w = v.wall, i = Math.floor((x - 40) / 304); if (v.rest || v.done || y < 60 || y > 590 || i < 0 || i >= STRETCHES || w.at < STRETCHES && i < w.at) return;
    const say = (kind) => tell(n, kind, mates[0], 188 + i * 304, 226, 0, side), only = { ...w, strikes: w.strikes.map((q, j) => (j === i ? q : { ...q, weight: 0 })) }; if (strengthOf(w, i) >= w.strikes[i].weight) { say('holds'); return; }
    for (const m of mates) { const plan = planFor(only, [], { skill: 0.9, seat: m, rest: false, lent: true }), r = plan && build(w, m, [], plan); if (r?.ok) { n.players[m].laid += r.laid.length; s.turns[side].quiet = 0; say('laid'); return; } } say('cannot');
}

/** What a person does at the wall. Who has said "let it come" has said it, whatever others still lay: the wave waits for those too. Only a higher call asks
 * everybody again, and a change after which a stretch no longer holds that held before: that is not what they agreed to. Nor does a word count that is said
 * in the moment somebody else has done that (`LOOK`): whoever said it was looking at the wall as it stood before. */
const LOOK = 60;
function atWall(s, seat, c) {
    const side = sideOf(s, seat), n = seenBy(s.night, side), w = n.wall, turns = s.turns[side], calm = () => n.players.forEach((p, i) => { if (!n.other || p.side === side) n.ready[i] = 0; }); if (n.phase !== 'wall' || n.rest || n.done) return; const shake = (was) => { if (holding(w).some((h, i) => !h && was[i])) { calm(); w.shaken = { seat, f: s.night.frame }; } };
    if (c[0] === READY) n.ready[seat] = c[1] && !(w.shaken && w.shaken.seat !== seat && s.night.frame - w.shaken.f < LOOK) ? 1 : 0; if (c[0] === HUSH) s.hush = s.hush.with(side, c[1] ? 1 : 0); if (c[0] === CLAMP && clampOn(w, c[1])) n.ready[seat] = 0;
    if (c[0] === DARE && dareTo(w, c[1])) { w.caller = seat; calm(); }
    if (c[0] === UNLAY) { const held = holding(w), n1 = unlay(w, seat); if (n1 >= 0) { n.players[seat].laid -= n1; turns.people = Math.max(0, turns.people - 1); turns.wait = 600; n.ready[seat] = 0; shake(held); } }
    if (c[0] === TAKE && take(s.night, c[1], seat)) calm();
    if (c[0] === LAND) { const was = beforeLanding(w), held = holding(w), r = build(w, seat, [], spotsFromBytes(c.slice(1))); if (r.ok) { landed(w, s.marks, was, r, seat); n.players[seat].laid += r.laid.length; turns.people++; turns.wait = 600; turns.quiet = 0; n.ready[seat] = 0; shake(held); turns.own = [...new Set([...turns.own, ...spotsFromBytes(c.slice(1)).map((o) => o.place)])]; } }
}
/** Mates at the wall answer: one landing for each of the people's, and one to begin with when nobody has built for a while. While somebody has a piece in hand
 * they wait. They only add then, and only small pieces: the high ones, and moving what stands, are the people's. Once all people are ready, they see to it that
 * every stretch holds that can, but for what a person has laid since the last strike. Two people or more have the building to themselves until then. Told to leave it to the people, they lay nothing. */
const QUIET = 25 * 60;
/** Whether the others at the wall may go on without somebody (lib/together/still.js). */
export const isStill = (s, seat) => s.night.phase === 'wall' && !s.night.over && !s.night.ready[seat] && still(s.calls[seat]);
/** Whoever the others go on without counts as ready, strike after strike, until they stir: then they are asked again like everybody. */
function stirring(s, held, commands) {
    const n = s.night, wall = n.phase === 'wall', was = s.calls.map((p) => p.away), of = (i) => seenBy(n, sideOf(s, i)); s.calls.forEach((p, i) => { p.on = !!s.people[i]; });
    stir(s.calls, held.map((h) => h & (wall ? KEYS.power : KEYS.here - 1)), commands, (p) => { const i = s.calls.indexOf(p); return wall && !of(i).rest && !n.ready[i]; });
    if (!wall) return; s.calls.forEach((p, i) => { if (was[i] && !p.away) n.ready[i] = 0; }); commands.forEach((c, i) => { if (c?.[0] === WITHOUT && s.people[i]) goWithout(s.calls, i, c[1], n.ready[i] || of(i).done); });
    s.calls.forEach((p, i) => { if (p.away && !of(i).rest && !of(i).done) n.ready[i] = 1; });
}
function mates(s, side, busy) {
    const n = seenBy(s.night, side), w = n.wall, turns = s.turns[side], ours = (i) => sideOf(s, i) === side; if (n.done) return;
    const people = s.people.every((p, i) => !p || !ours(i) || n.ready[i]) && s.people.some(Boolean); if (people) turns.wait = Math.min(turns.wait, 30);      // all have said that it may come: no more waiting for them
    if (n.rest || turns.wait-- > 0) { if (n.rest) { turns.people = turns.mates = turns.quiet = 0; turns.own = []; turns.wait = 60; } else turns.quiet++; return; } const seats = [0, 1, 2, 3].filter((i) => isMate(s, i) && ours(i));
    turns.quiet++; if (busy) { turns.wait = 40; return; } turns.wait = people ? 40 : 100; const skill = skillOf(s, n.other && alone(s, side)), keep = turns.own.filter((o) => w.spots.some((q) => q.place === o));
    const rival = n.other && alone(s, side), lent = !people && !rival, several = s.people.filter((p, i) => p && ours(i)).length > 1; if (!s.hush[side] && (people || !several && (turns.mates < turns.people || turns.mates === turns.people && turns.quiet > QUIET))) for (const i of seats) { const plan = planFor(w, [], { skill, seat: i, keep, rest: rival || w.foot.length > DRY, lent, upTo: lent ? UPTO[s.wish.skill] : 9 }); if (!plan) continue; const r = build(w, i, [], plan); if (r.ok) { n.players[i].laid += r.laid.length; turns.mates++; turns.quiet = 0; return; } }
    if (!people) return; const at = w.storm ? weakest(w) : Math.max(0, w.at); if (at < STRETCHES && w.clamps > 2 && !s.hush[side]) { const o = w.spots.find((q) => stretchOf(q.place) === at && !w.clamped.includes(q.place)); if (o && clampOn(w, o.place)) return; } for (const i of seats) n.ready[i] = 1;
}

/** Two places change hands, with all that belongs to whoever has them. */
function swap(s, a, b) {
    const n = s.night; for (const l of [n.players, n.ready, s.roles, s.minds, s.errands, s.calls]) [l[a], l[b]] = [l[b], l[a]];
    for (const w of [n.wall, n.other?.wall]) if (w) { for (const id in w.by) w.by[id] = w.by[id] === a ? b : w.by[id] === b ? a : w.by[id]; for (const p in w.masons) w.masons[p] = w.masons[p] === a ? b : w.masons[p] === b ? a : w.masons[p]; if (w.hand === a || w.hand === b) w.hand = a + b - w.hand; if (w.back && (w.back.seat === a || w.back.seat === b)) w.back.seat = a + b - w.back.seat; [w.landed[a], w.landed[b]] = [w.landed[b], w.landed[a]]; }
    for (const i of n.items) if (i.by === a || i.by === b) i.by = a + b - i.by;
}

export const game = {
    id: 'low-water', version: 40, seats: SEATS, fps: 60,
    begin: (seed) => ({ seed, nights: 0, on: 0, people: Array(SEATS).fill(0), sat: Array(SEATS).fill(0), late: Array(SEATS).fill(0), errands: Array(SEATS).fill(null), calls: Array.from({ length: SEATS }, newCall), mated: 0, wish: { all: 3, skill: 1, sea: 0, walls: 0 }, minds: Array.from({ length: SEATS }, newMind), roles: Array(SEATS).fill(0), turns: newTurns(0), hush: [0, 0], marks: newMarks(), night: createNight({ seed: seed % 100000 + 1, seats: SEATS }) }),
    /** Who comes into a running night is one more: the mate whose place it is goes on in a free one, and the sea asks no more of the wall for them. Only with no
     *  place free do they go on for the mate. Who sits down in a mate's place begins with nothing brought in: that was the mates'. Where people have sat before, it stays with the place. */
    sit(s, seat) { const comes = s.on && !s.night.over && !s.sat[seat]; if (comes) { const free = isMate(s, seat) ? [3, 2, 1, 0].find((i) => i !== seat && !s.people[i] && !isMate(s, i) && !s.sat[i]) : seat; if (free !== undefined && free !== seat) swap(s, seat, free); s.late[seat] = free === undefined ? 2 : 1; } away(s.night, seat); s.people[seat] = 1; s.calls[seat] = newCall(); if (s.on && !s.night.over && !s.sat[seat]) { const p = s.night.players[seat]; s.mated += p.bank; p.bank = p.best = p.laid = p.wet = 0; } s.sat[seat] = 1; Object.assign(s.marks, { done: s.marks.done.with(seat, []), hurt: s.marks.hurt.with(seat, 1), lured: s.marks.lured.with(seat, 0), swept: s.marks.swept.with(seat, 0), since: s.marks.since.with(seat, s.on ? s.night.tide + (s.night.phase === 'wall' ? 1 : 0) : 0) }); },
    leave(s, seat) { away(s.night, seat); s.people[seat] = 0; s.calls[seat] = newCall(); s.minds[seat] = newMind(); },
    step(s, held, commands) {
        commands.forEach((c, seat) => {
            if (!c || !s.people[seat]) return; if (s.on && !s.night.over) { if (c[0] === ASK) ask(s, seat, c); else atWall(s, seat, c); return; }
            if (c[0] === WISH) s.wish = { all: Math.min(SEATS, Math.max(1, c[1])), skill: Math.min(2, c[2]), sea: Math.min(2, c[3]), walls: Math.min(2, c[4] ?? 0) };
            if (c[0] === GO) { s.nights++; s.on = 1; s.calls = s.calls.map(newCall); s.errands.fill(null); s.sat = [...s.people]; s.late.fill(0); s.mated = 0; s.marks = newMarks(); s.minds = s.minds.map(newMind); s.night = createNight({ seed: (s.seed + s.nights * 7919) % 100000 + 1, seats: SEATS, sea: s.wish.sea, walls: s.wish.all > 1 ? s.wish.walls : 0, mates: s.people.map((p) => (p ? 0 : 1)), here: held.map((_, i) => (s.people[i] || isMate(s, i) ? 1 : 0)) }); s.hush = [0, 0]; }
        });
        if (!s.on) return; stirring(s, held, commands); if (s.night.phase === 'wall' && !s.night.over) for (const side of s.night.other ? [0, 1] : [0]) mates(s, side, held.some((h, i) => s.people[i] && sideOf(s, i) === side && !seenBy(s.night, side).ready[i] && h & KEYS.act)); else s.turns = newTurns(90);
        s.night.players.forEach((p, i) => { p.mate = s.people[i] ? 0 : 1; p.late = s.people[i] ? s.late[i] : 0; });
        const sides = s.night.other ? [0, 1] : [0], was = sides.map((side) => before(seenBy(s.night, side))), most = s.night.players.reduce((v, p, i) => (s.people[i] ? Math.max(v, p.got) : v), 0); tick(s.night, held.map((h, i) => {
            if (s.people[i]) return h & 511 | KEYS.here; if (!isMate(s, i)) return 0; if (s.night.phase === 'wall') return KEYS.here;
            // At the wall with empty hands a mate takes a role that is missing.
            const p = s.night.players[i]; if (!p.here || p.y > 820 && !p.load.length) s.roles[i] = roleOf(s, i); const rival = s.night.other && alone(s, sideOf(s, i));
            const e = s.errands[i]; if (e && (s.night.frame > e.until || !s.night.items.some((o) => o.id === e.id))) { if (s.night.frame > e.until) tell(s.night, 'cannot', i, e.x, e.y, 0, sideOf(s, i)); s.errands[i] = null; }
            const keys = mateKeys(seenBy(s.night, sideOf(s, i)), i, s.minds[i], { errand: s.errands[i]?.id ?? 0, skill: skillOf(s, rival), role: s.roles[i], home: enough(s.night), waits: !s.errands[i] && !rival && p.got > most + AHEAD, upTo: rival ? 9 : UPTO[s.wish.skill] });
            if (s.minds[i].no) { s.minds[i].no = 0; const q = s.errands[i]; if (q) { s.errands[i] = null; tell(s.night, 'cannot', i, q.x, q.y, 0, sideOf(s, i)); } } return keys;
        })); for (const side of sides) watch(seenBy(s.night, side), s.marks, was[side], s.people.map((p, i) => (p && sideOf(s, i) === side ? 1 : 0)), side);
    },
    result: (s) => (s.on && s.night.over ? { at: s.nights, bank: s.night.players.reduce((a, p) => a + p.bank, s.mated), lamps: s.night.lamps, held: s.night.wall.held, ...(s.night.other ? { theirs: s.night.other.lamps, won: winner(s.night) } : {}), tides: s.night.sums.length, sea: s.wish.sea, by: s.night.players.map((p) => p.bank) } : null),
};
const newCall = () => ({ on: false, still: 0, away: false });
const newTurns = (wait) => [0, 1].map(() => ({ people: 0, mates: 0, wait, quiet: 0, own: [] }));
/** How well mates play. As rivals of people on the calm sea a notch less: there people learn the game. */
const skillOf = (s, rival) => SKILLS[s.wish.skill] - (rival && !s.wish.sea ? 0.25 : 0);
export const roleBits = (role) => role << ROLE;
