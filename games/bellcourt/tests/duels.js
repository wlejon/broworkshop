// duels.js — whole runs of two courts, for balance: somebody in the first seat who
// plays with a wit of their own, against the court of the computer; and what the
// masks that run from one court to the other do there.
//   bro-headless --no-gpu --grant declared games/bellcourt games/bellcourt/tests/duels.js -- [runs] [the person's wit, 0 to 100] [the computer's wit] [courts] [apart]
// With `apart` no mask gets from one court to the other.
import { OPS, PLAY, DOORS, OVER, faults, strays, mayRun } from "/app/rules.js";
import { ring } from "/app/court.js";
import { choose } from "/app/partner.js";
import { game } from "/app/game.js";

const args = bro.app.argv.slice(bro.app.argv.indexOf('--') + 1).map(Number), RUNS = args[0] || 16, WIT = args[1] ?? 60, THEIRS = args[2] ?? 60, COURTS = args[3] || 6, APART = bro.app.argv.at(-1) === 'apart', none = [null, null, null, null];
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0), points = [[], []], lit = [[], []], came = [0, 0], felled = [0, 0], left = [0, 0]; let won = 0, even = 0;
for (let k = 0; k < RUNS; k++) {
    const g = game.begin(700 + k * 17); game.sit(g, 0, 'Ann', null); game.step(g, none, [[OPS.RUN, 0, THEIRS, 1, COURTS], null, null, null]);
    if (APART) g.sent = [NaN, NaN];
    const s = g.runsOf[0], p = s.players[0], seen = [0, 0], here = [0, 0]; let bell = -1, queue = [], x = 5 + k;
    const draw = (n) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor(x / 2147483648 * n); };
    for (let i = 0; i < 1e6 && !g.counted; i++) {
        if (s.phase === PLAY && s.t > 2 && bell !== s.court * 100 + s.bell) { bell = s.court * 100 + s.bell; queue = [...choose(s, p, WIT / 100, draw), ['send'], [OPS.DONE]]; }
        // (Once all is done they send a mask over as the computer does.)
        if (s.phase === PLAY && queue[0]?.[0] === 'send') { queue.shift(); const all = ring(s).court.masks, may = all.filter((m) => mayRun(s, m)).sort((a, b) => b.hp - a.hp || a.id - b.id); if (all.length > 1 && may.length && !APART) queue.unshift([OPS.SEND, may[0].id]); }
        const say = s.phase === DOORS && p.door < 0 ? [OPS.DOOR, s.lamps.filter((l) => l.lit).length < 3 ? 0 : 1] : s.phase === PLAY ? queue.shift() || null : null;
        game.step(g, none, [say, null, null, null]);
        g.runsOf.forEach((o, h) => {
            const n = strays(o.masks); if (n > here[h]) came[h]++; here[h] = n;
            for (const e of o.events) if (e.id > seen[h]) { seen[h] = e.id; if (e.what === 'sum' && e.stray) felled[h] += e.stray; if (e.what === 'turn') { const wrong = faults(o); if (wrong) throw new Error(`run ${k}: ${wrong}`); } }
        });
    }
    if (!g.counted) throw new Error(`run ${k} does not end`);
    g.runsOf.forEach((o, h) => { points[h].push(o.points); lit[h].push(o.lamps.filter((l) => l.lit).length); left[h] += o.phase === OVER && o.won ? 1 : 0; });
    const [a, b] = g.runsOf.map((o) => o.points); if (a > b) won++; else if (a === b) even++;
}
console.log(`RESULT ${COURTS} courts, wit ${WIT} against ${THEIRS}: won ${won}, even ${even} of ${RUNS}; points ${points.map((a) => mean(a).toFixed(0)).join(' against ')}; got through all courts ${left.join(' and ')}, lanterns at the end ${lit.map((a) => mean(a).toFixed(1)).join(' and ')}; masks that came over ${came.join(' and ')}, of them felled ${felled.join(' and ')}`);
