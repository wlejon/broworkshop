// duels.js — whole nights of two houses, for balance: somebody in the first seat who
// plays with a wit of their own, against the house of the computer.
//   bro-headless --no-gpu --grant declared games/shatterbank games/shatterbank/tests/duels.js -- [nights] [mode 1 to 3] [the person's wit] [the computer's wit] [never: the person never raises a wager]
import { OPS, PLAY, RINGS, GIFTS, OVER, BELLS, STEP } from "/app/rules.js";
import { plan } from "/app/partner.js";
import { game, mayRaise, RAISE } from "/app/game.js";

const args = bro.app.argv.slice(bro.app.argv.indexOf('--') + 1), NIGHTS = Number(args[0]) || 16, MODE = Number(args[1]) || 1, WIT = Number(args[2] ?? 0.6), THEIRS = Number(args[3] ?? 0.6), BOLD = args[4] !== 'never', none = [null, null, null, null];
let won = 0, even = 0, bets = [0, 0, 0]; const mine = [], theirs = [];
for (let k = 0; k < NIGHTS; k++) {
    const g = game.begin(900 + k * 13); game.sit(g, 0, 'Ann', null); game.step(g, none, [[OPS.RUN, 0, Math.round(THEIRS * 100), MODE], null, null, null]);
    const [s, o] = g.houses, p = s.players[0]; let told = null, bell = 0, queue = [], x = 5 + k;
    const draw = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
    for (let i = 0; i < 1e6 && !g.counted; i++) {
        if (s.wagered && s.wagered !== told) { told = s.wagered; if (told.theirs !== null) bets[told.prize === 0 ? 2 : told.mine === told.theirs ? 1 : 0]++; }
        if (s.phase === PLAY && bell !== s.bell) { bell = s.bell; queue = []; if (BOLD && bell % 4 === 3 && mayRaise(g, 0) && s.floor.aim.rival !== null && s.marks.at(-1) > s.floor.aim.rival) queue.unshift([RAISE]); }
        // (One deed is thought of at a time, from the floor as it is then, and it stays the same thought: as the computer does it. All at once, from new chances, is worse.)
        if (s.phase === PLAY && s.t > 1 && !p.done && !queue.length) { const w = p.hands && plan(s.floor, p.hands, BELLS - s.bell, WIT, null, { first: 1, pick: (d) => { let y = s.luck ^ Math.imul(p.hands + 1, 40503); for (const v of d) { y = Math.imul(y ^ (v + 1), 1540483477); y ^= y >>> 15; } return (y >>> 0) / 4294967296; } })[0]; queue.push(w ? [OPS.DEED, ...w] : [OPS.DONE]); }
        const say = s.phase === GIFTS && !s.waits && p.gift < 0 ? [OPS.GIFT, Math.floor(draw() * 3)] : queue.shift() || null;
        for (const h of g.houses) if (h.phase === RINGS) h.t = h.steps * STEP + 999;
        game.step(g, none, [say, null, null, null]);
    }
    mine.push(s.sum); theirs.push(o.sum); if (s.sum > o.sum) won++; else if (s.sum === o.sum) even++;
}
const mean = (a) => Math.round(a.reduce((x, y) => x + y, 0) / a.length);
console.log(`RESULT mode ${MODE}, wit ${WIT} against ${THEIRS}: won ${won}, even ${even} of ${NIGHTS}; ${mean(mine)} against ${mean(theirs)} on average; wagers won, even, lost: ${bets.join(', ')}; lost everything ${mine.filter((n) => !n).length} and ${theirs.filter((n) => !n).length}`);
