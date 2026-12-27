// game.js — Low Water as a room plays it (lib/together/room.js): who sits where, mates in the empty places, one night after another.
import { KEYS, ROLE, away, createNight, tick } from './rules.js';
import { mateKeys, newMind } from './mates.js';

export const SEATS = 4, GO = 1, WISH = 2, SKILLS = [0.3, 0.6, 0.9];
/** How many are out there: the people, and mates up to the wished number. */
export const isMate = (s, seat) => { if (s.people[seat]) return false; let room = s.wish.all - s.people.filter(Boolean).length; for (let i = 0; i < SEATS; i++) if (!s.people[i] && room-- > 0 && i === seat) return true; return false; };
/** A role nobody who sits before it has. */
function roleOf(s, seat) { const taken = s.night.players.filter((p, i) => i !== seat && (s.people[i] || i < seat && isMate(s, i))).map((p) => p.role); return [0, 1, 2, 3].find((r) => !taken.includes(r)) ?? 0; }

export const game = {
    id: 'low-water', version: 1, seats: SEATS, fps: 60,
    begin: (seed) => ({ seed, nights: 0, on: 0, people: Array(SEATS).fill(0), wish: { all: 3, skill: 1, sea: 0 }, minds: Array.from({ length: SEATS }, newMind), roles: Array(SEATS).fill(0), night: createNight({ seed: seed % 100000 + 1, seats: SEATS }) }),
    sit(s, seat) { away(s.night, seat); s.people[seat] = 1; },
    leave(s, seat) { away(s.night, seat); s.people[seat] = 0; s.minds[seat] = newMind(); },
    step(s, held, commands) {
        commands.forEach((c, seat) => {
            if (!c || !s.people[seat] || s.on && !s.night.over) return;
            if (c[0] === WISH) s.wish = { all: Math.min(SEATS, Math.max(1, c[1])), skill: Math.min(2, c[2]), sea: Math.min(2, c[3]) };
            if (c[0] === GO) { s.nights++; s.on = 1; s.minds = s.minds.map(newMind); s.night = createNight({ seed: (s.seed + s.nights * 7919) % 100000 + 1, seats: SEATS, sea: s.wish.sea, here: held.map((_, i) => (s.people[i] || isMate(s, i) ? 1 : 0)) }); }
        });
        if (!s.on) return;
        tick(s.night, held.map((h, i) => {
            if (s.people[i]) return h & 511 | KEYS.here; if (!isMate(s, i)) return 0;
            // At the wall with empty hands a mate takes a role that is missing.
            const p = s.night.players[i]; if (!p.here || p.y > 820 && !p.load.length) s.roles[i] = roleOf(s, i); return mateKeys(s.night, i, s.minds[i], { skill: SKILLS[s.wish.skill], role: s.roles[i] });
        }));
    },
    result: (s) => (s.on && s.night.over ? { at: s.nights, bank: s.night.bank[0], lamps: s.night.lamps[0], tides: s.night.sums.length, sea: s.wish.sea, by: s.night.players.map((p) => p.bank) } : null),
};
export const roleBits = (role) => role << ROLE;
