// intent.js — what the computer's partners will do once the bell is asked for, and
// what the bell then brings: worked out on a copy of the court that is on the
// screen, a partner a frame, and said in words. It is what will happen, as long as
// nobody changes the court (rules.js, `plan`).
import { MASKS, PUSH, TURN, SWAP, copy, ring, can, act, walk } from "./court.js";
import { OPS, plan, touched } from "./rules.js";
import { played } from "/lib/together/still.js";

const WAYS = ['up', 'right', 'down', 'left'], TURNS = ['', 'right', 'round', 'left'];

/** Does `words` on court c for p. Gives each deed: { deed, id, turn, f, x, y, says }, and where p walks: { to }. */
export function carryOut(c, p, words) {
    const out = [];
    for (const [op, a, b, turn] of words) {
        if (op === OPS.WALK) { if (walk(c, p, a, b)) out.push({ to: [a, b] }); continue; }
        const m = c.masks.find((o) => o.id === b), line = m && can(c, p, a, m);
        if (!line) continue;
        const name = MASKS[m.kind].name.replace('The ', ''), { x, y } = m;
        const says = a === PUSH ? `push the ${name} ${WAYS[line.f]}` : a === TURN ? `turn the ${name} ${TURNS[turn]}` : a === SWAP ? `change places with the ${name}` : `call the ${name} closer`;
        act(c, p, a, b, turn);
        out.push({ deed: a, id: b, turn, f: line.f, x, y, says });
    }
    return out;
}
/** In a few words what became of a mask that ran to the other court (game.js, `sentOf`). */
export const fate = (o) => ({ way: 'is on its way', came: 'stands there', fell: `fell there: ${o.cost} for them`, stays: 'was not felled' })[o.what] + (o.out ? `, ${o.out} ${o.out === 1 ? 'lantern' : 'lanterns'} out` : '') + (o.brought ? `: +${o.brought} for you` : '');
/** Those in one sentence, or what is said when there is nothing. */
export const sentence = (steps, none = 'stay where they are') => {
    const did = steps.filter((o) => o.says), said = [], to = steps.some((o) => o.to);
    // (The same thing to the same mask over and over is said once.)
    for (let k = 0; k < did.length;) {
        let n = 1;
        while (did[k + n] && did[k + n].id === did[k].id && did[k + n].says === did[k].says) n++;
        said.push(did[k].says + ['', '', ' twice', ' three times', ' four times', ' five times'][n]);
        k += n;
    }
    return said.length ? said.join(', then ') : to ? 'only walk' : none;
};

const keyOf = (s, c) => JSON.stringify([s.court, s.bell, s.wit, s.luck, s.takes, s.asks, c.boons, c.masks.map((m) => [m.id, m.x, m.y, m.face, m.hp]), c.lamps.map((l) => l.lit), c.players.map((p, i) => p.on && [p.x, p.y, p.role, p.steps, p.deeds, played(s.players[i])])]);

/** Looks ahead for a page: look(s, c, tried) once a frame, `c` the court that is shown, s itself or one with a deed tried on it, to the mask `tried`. */
export function lookahead() {
    let key = '', job = null, wait = 0, done = null;
    return {
        /** { mates: [{ i, from, steps }], after } or null while it is not known yet. */
        look(s, c, tried = 0) {
            const theirs = [...touched(s), tried], now = keyOf(s, c) + theirs;
            if (now !== key) { key = now; done = null; wait = 4; job = { court: { ...copy(c), theirs }, left: s.players.filter((p) => p.on && played(p)).map((p) => p.i), mates: [] }; return null; }
            if (done || --wait > 0) return done;
            const i = job.left.shift();
            if (i !== undefined) { const p = job.court.players[i], from = [p.x, p.y]; job.mates.push({ i, from, steps: carryOut(job.court, p, plan(job.court, p, s.wit, s.luck)) }); }
            if (!job.left.length) done = { mates: job.mates, after: ring(job.court) };
            return done;
        },
    };
}
