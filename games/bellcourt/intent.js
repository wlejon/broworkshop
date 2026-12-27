// intent.js — what the computer's partners will do once the bell is asked for, and
// what the bell then brings: worked out on a copy of the court that is on the
// screen, a partner a frame, and said in signs (marks.js). It is what will happen, as
// long as nobody changes the court (rules.js, `plan`).
import { DX, DY, PUSH, TURN, SWAP, PULL, copy, ring, can, act, walk, approach, inside, lampAt, maskAt, playerAt } from "./court.js";
import { FACES } from "./marks.js";
import { OPS, plan, touched } from "./rules.js";
import { played } from "/lib/together/still.js";

const WAYS = ['{n}', '{e}', '{s}', '{w}'], TURNS = ['', '{cw}', '{round}', '{ccw}'];
/** The sign of a deed: `f` the way of a push, `turn` how far a mask is turned. */
export const signOf = (deed, turn, f) => (deed === PUSH ? WAYS[f] : deed === TURN ? TURNS[turn] : deed === SWAP ? '{swap}' : '{call}');
/** Why p cannot do it, in signs; '' when nothing is known to stand against it. `f`: the way of a push. */
export function whyNot(c, p, deed, m, f = -1) {
    if (p.done) return '{bell}{ok}';
    if (!p.deeds) return '{hand}0';
    if (deed === PUSH && f >= 0) { const o = playerAt(c, m.x + DX[f], m.y + DY[f]); if (o) return `{no}{p${o.i}}`; }
    const { steps } = p;
    p.steps = 99;
    const to = approach(c, p, deed, m, f);
    p.steps = steps;
    if (to) return `{foot}${to.steps} > ${steps}`;
    if (deed === PUSH && f >= 0) {
        const x = m.x - DX[f], y = m.y - DY[f];
        if (!inside(x, y)) return '{no}{wall}';
        const o = playerAt(c, x, y);
        return `{no}${lampAt(c, x, y) ? '{lantern}' : maskAt(c, x, y) ? FACES[maskAt(c, x, y).kind] : o ? `{p${o.i}}` : '{foot}'}`;
    }
    return deed === PULL || deed === SWAP || deed === TURN ? '{no}{foot}' : '';
}

/** Does `words` on court c for p. Gives each deed: { deed, id, turn, f, x, y, says }, and where p walks: { to }. */
export function carryOut(c, p, words) {
    const out = [];
    for (const [op, a, b, turn] of words) {
        if (op === OPS.WALK) { if (walk(c, p, a, b)) out.push({ to: [a, b] }); continue; }
        const m = c.masks.find((o) => o.id === b), line = m && can(c, p, a, m);
        if (!line) continue;
        const { x, y } = m, says = signOf(a, turn, line.f) + FACES[m.kind];
        act(c, p, a, b, turn);
        out.push({ deed: a, id: b, turn, f: line.f, x, y, says });
    }
    return out;
}
/** What became of a mask that ran to the other court (game.js, `sentOf`). */
export const fate = (o) => ({ way: '{slow}', came: '{eye}', fell: '{broken}', stays: '{ok}' })[o.what] + (o.out ? ` {out}${o.out}` : '') + (o.brought ? ` +${o.brought}` : '');
/** Those in one line, or what is said when there is nothing. */
export const sentence = (steps, none = '{no}') => {
    const did = steps.filter((o) => o.says), said = [], to = steps.some((o) => o.to);
    // (The same thing to the same mask over and over is said once.)
    for (let k = 0; k < did.length;) {
        let n = 1;
        while (did[k + n] && did[k + n].id === did[k].id && did[k + n].says === did[k].says) n++;
        said.push(did[k].says + (n > 1 ? `\u00d7${n}` : ''));
        k += n;
    }
    return said.length ? said.join('  ') : to ? '{foot}' : none;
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
