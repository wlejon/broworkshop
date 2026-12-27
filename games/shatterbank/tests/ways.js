// ways.js — simple ways of playing Shatterbank against each other: if one of them is
// always best there is nothing to decide. Each smashes by a rule of its own, and
// does the rest as the computer would.
//   bro-headless --no-gpu --grant declared games/shatterbank games/shatterbank/tests/ways.js -- [nights] [how many play]
import { createState, tick, order, OPS, OVER, RINGS, MATES, GIFTS, BELLS, STEP, MARKS } from "/app/rules.js";
import { plan } from "/app/partner.js";
import { SMASH, growth, near, sum, THROWER, HAMMER, copy, act } from "/app/floor.js";

const args = bro.app.argv.slice(bro.app.argv.indexOf('--') + 1), NIGHTS = Number(args[0]) || 16, MANY = Number(args[1]) || 2;
/** The best pile of at least `least` beside a guard of these kinds, or null. */
const blow = (f, least, kinds) => { let best = null; for (const g of f.guards) if (kinds.includes(g.kind)) f.gold.forEach((n, t) => { if (n >= least && growth(n) && near(t, g.at) === 1 && (!best || n > best.n)) best = { n, w: [SMASH, t, g.at, 0] }; }); return best && best.w; };
const ANY = [0, 1, 2, 3], WAYS = {
    'never smashes': () => null,
    'whatever is eight or more, always': (f) => blow(f, 8, ANY),
    'eight or more, first floor only': (f, bell) => (bell <= 4 ? blow(f, 8, ANY) : null),
    'twelve or more, up to bell eight': (f, bell) => (bell <= 8 ? blow(f, 12, ANY) : null),
    'twenty or more, up to bell nine': (f, bell) => (bell <= 9 ? blow(f, 20, ANY) : null),
    'only Hammers, twelve or more, up to bell eight': (f, bell) => (bell <= 8 ? blow(f, 12, [HAMMER]) : null),
    'only Throwers, twelve or more, up to bell eight': (f, bell) => (bell <= 8 ? blow(f, 12, [THROWER]) : null),
    'as the computer weighs it': 'plan',
};
for (const [name, way] of Object.entries(WAYS)) {
    const ends = [];
    for (let k = 0; k < NIGHTS; k++) {
        const s = createState(300 + k * 17, Array.from({ length: MANY }, (_, i) => ({ computer: i > 0 }))), p = s.players[0];
        let bell = 0, x = 5 + k; const draw = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
        for (let i = 0; i < 1e6 && s.phase !== OVER; i++) {
            if (s.phase === GIFTS && p.gift < 0) order(s, p, [OPS.GIFT, Math.floor(draw() * 3)]);
            if (s.phase === 0 && bell !== s.bell) {
                bell = s.bell;
                const w = way === 'plan' ? null : way(s.floor, bell);
                if (w && act(copy(s.floor), ...w)) order(s, p, [OPS.DEED, ...w]);
                for (const q of plan(s.floor, p.hands, BELLS - bell, 0.6, draw, { smashes: way === 'plan' })) order(s, p, [OPS.DEED, ...q]);
                order(s, p, [OPS.DONE]);
            }
            if (s.phase === RINGS) s.t = s.steps * STEP + 999;
            if (s.phase === MATES) s.t = 27;
            tick(s);
        }
        ends.push(s.won ? sum(s.floor) : 0);
    }
    ends.sort((a, b) => a - b);
    console.log(`RESULT ${name}: ${Math.round(ends.reduce((a, b) => a + b, 0) / NIGHTS)} on average, middle ${ends[NIGHTS >> 1]}, best ${ends.at(-1)}, lost ${ends.filter((n) => !n).length} of ${NIGHTS}, marks ${MARKS[MANY].map((m) => ends.filter((n) => n >= m).length).join('/')}`);
}
