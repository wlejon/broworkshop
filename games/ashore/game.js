// game.js — Call It Ashore as a room of lib/together plays it: who sits, who plays for whom, and what is asked for on the first page.
import { NIGHT, SEATS, bring, newNight, newPlayer, step } from './rules.js';
import { mateKeys, newMind } from './mates.js';
/** WISH mates sea: how many computer mates and how rough. GO: a night begins, if none is on. */
export const WISH = 1, GO = 2;
const SKILL = 0.62;
const people = (s) => s.sits.filter(Boolean).length, heads = (s) => Math.min(SEATS, people(s) + s.wish.mates);

export const isMate = (s, i) => s.night.players[i].here && !s.sits[i];
/** Mates sit where nobody does, as many as were asked for. Nobody who comes takes a mate's place while there is another. */
function fill(s) {
    let want = heads(s) - people(s);
    for (const keep of [true, false]) s.night.players.forEach((p, i) => { if (s.sits[i] || p.here !== keep || p.asked === s.night.f + 1) return; p.asked = s.night.f + 1; if (want > 0) { want--; if (!p.here) s.night.players[i] = { ...newPlayer(i), here: true, asked: p.asked }; } else if (p.here) { bring(s.night, i); p.here = false; } });
    s.night.players.forEach((p) => { delete p.asked; });
}
function begin(s) {
    s.nights++; s.on = true; s.night = newNight(s.seed + s.nights * 7919, Math.max(1, heads(s)), s.wish.sea); s.minds = Array.from({ length: SEATS }, newMind);
    s.sits.forEach((on, i) => { s.night.players[i].here = !!on; }); fill(s);
}
export const game = {
    id: 'ashore', version: 2, seats: SEATS, fps: 60,
    begin(seed) { return { seed, nights: 0, on: false, sits: Array(SEATS).fill(0), wish: { mates: 1, sea: 0 }, minds: Array.from({ length: SEATS }, newMind), night: newNight(seed, 3, 0) }; },
    /** Whoever comes plays at once; a mate who had the seat hands over what they carry and goes to a free one. */
    sit(s, seat) {
        s.sits[seat] = 1; if (!s.on || s.night.over) return;
        const n = s.night, was = n.players[seat].here, free = n.players.findIndex((p, i) => !p.here && !s.sits[i]);
        if (was && free >= 0) { n.players[free] = n.players[seat]; s.minds[free] = newMind(); n.players[seat] = newPlayer(seat); }
        n.players[seat].here = true; fill(s);
    },
    /** Whoever goes has brought home what they carried; a mate goes on in their place, so that the others are as many as before. */
    leave(s, seat) { s.sits[seat] = 0; if (!s.on || s.night.over) return; bring(s.night, seat); s.minds[seat] = newMind(); if (!people(s)) s.on = false; },
    step(s, held, commands) {
        commands.forEach((c) => { if (!c) return;
            if (c[0] === WISH && (!s.on || s.night.over)) s.wish = { mates: Math.min(3, c[1] | 0), sea: Math.min(2, c[2] | 0) };
            if (c[0] === GO && (!s.on || s.night.over)) begin(s); });
        if (!s.on || s.night.over) return; const led = people(s) > 0 && s.sits.some((on, i) => on && s.night.players[i].called > s.night.f - 2400 || on && s.night.f < 1500);
        s.night.players.forEach((p, i) => { p.slow = led && !s.sits[i]; });
        step(s.night, s.night.players.map((p, i) => (s.sits[i] ? held[i] : p.here ? mateKeys(s.night, i, s.minds[i], SKILL, led, (k) => !s.sits[k]) : 0)));
    },
    result(s) { return s.night.over ? { at: s.nights, home: s.night.home, all: s.night.all, score: s.night.score } : null; },
};
export { NIGHT };
