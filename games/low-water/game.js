// game.js — Low Water as a room plays it (lib/together/room.js): who sits where, mates in the empty places, one night after another.
import { KEYS, ROLE, away, createNight, tick } from './rules.js';
import { mateKeys, newMind } from './mates.js';
import { planFor } from './mason.js';
import { STRETCHES, build, clampOn, dareTo, stretchOf } from './wall.js';
import { spotsFromBytes } from '/lib/together/commands.js';

export const SEATS = 4, GO = 1, WISH = 2, LAND = 3, READY = 4, CLAMP = 5, DARE = 6, SKILLS = [0.3, 0.6, 0.9], CALM = 720;
/** How many are out there: the people, and mates up to the wished number. */
export const isMate = (s, seat) => { if (s.people[seat]) return false; let room = s.wish.all - s.people.filter(Boolean).length; for (let i = 0; i < SEATS; i++) if (!s.people[i] && room-- > 0 && i === seat) return true; return false; };
/** A role nobody who sits before it has. */
function roleOf(s, seat) { const taken = s.night.players.filter((p, i) => i !== seat && (s.people[i] || i < seat && isMate(s, i))).map((p) => p.role); return [0, 1, 2, 3].find((r) => !taken.includes(r)) ?? 0; }

/** What a person does at the wall. */
function atWall(s, seat, c) {
    const n = s.night, w = n.wall; if (n.phase !== 'wall' || n.rest) return; if (c[0] === READY) n.ready[seat] = c[1] ? 1 : 0; if (c[0] === CLAMP && clampOn(w, c[1])) n.ready[seat] = 0;
    if (c[0] === DARE && dareTo(w, c[1])) n.ready = [0, 0, 0, 0];
    if (c[0] === LAND) { const r = build(w, seat, [], spotsFromBytes(c.slice(1))); if (r.ok) { n.players[seat].laid += r.laid.length; s.turns.people++; s.turns.wait = 90; n.ready = [0, 0, 0, 0]; } }
}
/** Mates at the wall: never more than one landing ahead of the people, so that it stays theirs to solve; once all people are ready, they do what is left. */
function mates(s) {
    const n = s.night, w = n.wall, { turns } = s; if (n.rest || turns.wait-- > 0) { if (n.rest) { turns.people = turns.mates = 0; turns.wait = 60; } return; } const people = s.people.every((p, i) => !p || n.ready[i]) && s.people.some(Boolean), seats = [0, 1, 2, 3].filter((i) => isMate(s, i));
    turns.wait = people ? 40 : 100; const skill = SKILLS[s.wish.skill];
    if (people || turns.mates <= turns.people) for (const i of seats) { const plan = planFor(w, [], { skill, seat: i }); if (!plan) continue; const r = build(w, i, [], plan); if (r.ok) { n.players[i].laid += r.laid.length; turns.mates++; return; } }
    if (!people) return; const at = Math.max(0, w.at); if (at < STRETCHES && w.clamps > 2) { const o = w.spots.find((q) => stretchOf(q.place) === at && !w.clamped.includes(q.place)); if (o && clampOn(w, o.place)) return; } for (const i of seats) n.ready[i] = 1;
}

export const game = {
    id: 'low-water', version: 4, seats: SEATS, fps: 60,
    begin: (seed) => ({ seed, nights: 0, on: 0, people: Array(SEATS).fill(0), wish: { all: 3, skill: 1, sea: 0 }, minds: Array.from({ length: SEATS }, newMind), roles: Array(SEATS).fill(0), turns: { people: 0, mates: 0, wait: 0 }, night: createNight({ seed: seed % 100000 + 1, seats: SEATS }) }),
    sit(s, seat) { away(s.night, seat); s.people[seat] = 1; },
    leave(s, seat) { away(s.night, seat); s.people[seat] = 0; s.minds[seat] = newMind(); },
    step(s, held, commands) {
        commands.forEach((c, seat) => {
            if (!c || !s.people[seat]) return; if (s.on && !s.night.over) { atWall(s, seat, c); return; }
            if (c[0] === WISH) s.wish = { all: Math.min(SEATS, Math.max(1, c[1])), skill: Math.min(2, c[2]), sea: Math.min(2, c[3]) };
            if (c[0] === GO) { s.nights++; s.on = 1; s.minds = s.minds.map(newMind); s.night = createNight({ seed: (s.seed + s.nights * 7919) % 100000 + 1, seats: SEATS, sea: s.wish.sea, here: held.map((_, i) => (s.people[i] || isMate(s, i) ? 1 : 0)) }); }
        });
        if (!s.on) return; if (s.night.phase === 'wall' && !s.night.over) mates(s); else s.turns = { people: 0, mates: 0, wait: 90 };
        s.night.players.forEach((p, i) => { p.mate = s.people[i] ? 0 : 1; });
        tick(s.night, held.map((h, i) => {
            if (s.people[i]) return h & 511 | KEYS.here; if (!isMate(s, i)) return 0; if (s.night.phase === 'wall') return KEYS.here;
            // At the wall with empty hands a mate takes a role that is missing.
            const p = s.night.players[i]; if (!p.here || p.y > 820 && !p.load.length) s.roles[i] = roleOf(s, i); return mateKeys(s.night, i, s.minds[i], { skill: SKILLS[s.wish.skill], role: s.roles[i], calm: CALM });
        }));
    },
    result: (s) => (s.on && s.night.over ? { at: s.nights, bank: s.night.players.reduce((a, p) => a + p.bank, 0), lamps: s.night.lamps, held: s.night.wall.held, tides: s.night.sums.length, sea: s.wish.sea, by: s.night.players.map((p) => p.bank) } : null),
};
export const roleBits = (role) => role << ROLE;
