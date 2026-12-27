// nights.js — whole nights played by the computer, and what they show: what is
// broken, unwinnable or lopsided. (Whether it is fun they cannot show.)
//   bro-headless --no-gpu --grant declared games/shatterbank games/shatterbank/tests/nights.js -- [nights] [wit] [how many play, 0 for all] [idle or -] [how hard the third floor]
import { createState, tick, order, OPS, OVER, RINGS, MATES, GIFTS, BELLS, STEP, HARDER, forecast } from "/app/rules.js";
import { plan } from "/app/partner.js";
import { sum } from "/app/floor.js";

const args = bro.app.argv.slice(bro.app.argv.indexOf('--') + 1), NIGHTS = Number(args[0]) || 12, WIT = args[1] === undefined ? 0.6 : Number(args[1]), MANY = +args[2] ? [Number(args[2])] : [1, 2, 4], IDLE = args[3] === 'idle'; if (args[4]) HARDER[2] = +args[4];
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0), f = (v, d = 0) => v.toFixed(d);
for (const many of MANY) {
    const t0 = Date.now(), ends = [], by = Array.from({ length: BELLS }, () => ({ sum: [], stolen: [], lost: [], bears: [], felled: [], come: [], idle: [], grown: [] })), broke = [], kinds = [0, 0, 0, 0]; let longest = 0;
    for (let g = 0; g < NIGHTS; g++) {
        // (The first seat is a person's, who plays as well as the computer, or does nothing at all.)
        const s = createState(700 + g * 31 + many, Array.from({ length: many }, (_, i) => ({ computer: i > 0 })), WIT), p = s.players[0];
        let bell = 0, x = 9 + g; const draw = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
        for (let i = 0; i < 1e6 && s.phase !== OVER; i++) {
            const b = by[s.bell - 1];
            if (s.phase === GIFTS && p.gift < 0) order(s, p, [OPS.GIFT, Math.floor(draw() * 3)]);
            if (bell !== s.bell && s.phase === 0) { if (!IDLE) for (const w of plan(s.floor, p.hands, BELLS - s.bell, WIT, draw)) order(s, p, [OPS.DEED, ...w]); order(s, p, [OPS.DONE]); bell = s.bell; b.come.push(s.floor.thieves.length); b.idle.push(sum(forecast(s.floor)) - sum(s.floor)); }
            if (s.phase === RINGS && !s.t) { for (const k of ['sum', 'stolen', 'lost', 'bears', 'felled']) b[k].push(s.last[k]); b.grown.push(s.floor.guards.reduce((a, o) => a + o.grown, 0)); s.t = s.steps * STEP + 999; }
            // (Nobody watches: the waits between one thing and the next are left out.)
            if (s.phase === MATES) s.t = 27;
            const seen = s.nextId, a = Date.now(); tick(s); longest = Math.max(longest, Date.now() - a);
            for (const e of s.events) if (e.id >= seen && e.what === 'deed') kinds[e.deed]++;
        }
        ends.push(s.won ? s.last.sum : 0); if (!s.won) broke.push(s.bell);
    }
    const line = (k) => by.map((b) => f(mean(b[k]))).join(' ');
    console.log(`RESULT ${many} playing: at the end ${f(mean(ends))} (${Math.min(...ends)}-${Math.max(...ends)}), broke in ${broke.length} of ${NIGHTS} at bells ${broke}\n   gold ${line('sum')}\n   thieves ${line('come')}, felled ${line('felled')}\n   stolen ${line('stolen')}, fell through ${line('lost')}, interest ${line('bears')}\n   doing nothing ${line('idle')}\n   grown in all ${line('grown')}\n   carried ${f(kinds[1] / NIGHTS)}, guards moved ${f(kinds[2] / NIGHTS)}, smashed ${f(kinds[3] / NIGHTS)} a night; longest thought ${longest} ms; ${f((Date.now() - t0) / 1000, 1)} s`);
}
