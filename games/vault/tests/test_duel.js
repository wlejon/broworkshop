// The page in one of two vaults, against the computer in the other: how it is begun, what is told of the other, and the end.
//   bro-headless --grant declared,files games/vault games/vault/tests/test_duel.js [-- <folder for pictures>]
import { OPS, QUIET, SWEEP, DOORS, OVER } from '/app/rules.js';
import { choose, think } from '/app/partner.js';

const last = bro.app.argv.at(-1) || '', folder = last.startsWith('/') && !last.endsWith('.js') ? last : '', $ = (id) => document.getElementById(id);
const shot = (name) => { if (folder) { advanceTime(17); flush(); screenshot(`${folder}/vault-duel-${name}.png`); } }, go = (k = 1) => { for (let i = 0; i < k; i++) vault.step(); advanceTime(17); flush(); };
assert(waitUntil(() => globalThis.vault, 20000), 'the page is there');
vault.running = false;
$('known').click(); document.querySelector('[data-set="mode=1"]').click(); shot('start');
assert($('mates').hidden && document.querySelector('[data-set="mode=1"]').dataset.says.includes('one of you in each'), 'against each other nobody asks for partners');
vault.begin({ seed: 21, wit: 60 }); go(8);
const s = () => vault.state, g = () => vault.room.state, theirs = () => g().vaults[1], say = (w) => vault.room.say(w);
console.log('reads: ' + $('say').textContent, $('rivals').hidden, $('rival-sums').hidden); assert($('say').dataset.signs.startsWith('You : Edda') && !$('rivals').hidden && $('rival-sums').hidden, 'one reads against whom, and nothing of them yet');
let x = 7; const draw = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
/** Plays on: lays what the computer would, and runs by its aim. */
function on(until) {
    // (Drawn only at the end: drawing every frame of a night takes minutes.)
    const pass = (k) => { for (let i = 0; i < k; i++) vault.step(); };
    for (let i = 0, laid = 0, round = 0; i < 40000 && !until(); i++) {
        const p = s().players[0];
        if (s().round !== round) { round = s().round; laid = 0; }
        if (s().phase === QUIET && s().t > 5 && !p.done) { const best = laid < 6 ? choose(s(), p, 0.8, draw) : null; if (best) { laid++; for (const [id, b] of best) say([OPS.STAGE, id, b]); } else { say([OPS.CLEAR]); say([OPS.DONE]); } pass(24); }
        else if (s().phase === SWEEP) { for (let k = 0; k < 6; k++) vault.room.once(think(s(), { ...p, mind: null }, 0.9)); pass(1); } else if (s().phase === DOORS && p.door < 0) { say([OPS.DOOR, 0]); pass(3); } else pass(6);
    }
    go(1); assert(until(), 'it goes on');
}
on(() => s().round === 3 && s().phase === QUIET); go(300);
assert(theirs().round <= 3, 'the computer waits'); assert(!$('rival-sums').hidden && $('rival-bell').dataset.signs === '{bell} 2', 'one sees how the other vault did'); shot('play');
on(() => s().phase === OVER); go(1);
assert(!$('over').hidden && !$('against').hidden, 'the sums say how the other vault stands'); console.log($('against').textContent); shot('over');
for (let i = 0; i < 20000 && theirs().phase !== OVER; i++) vault.step();
go(3); assert(/\{cup\}|=/.test($('against').dataset.signs), 'at the end they say who has won'); console.log($('against').textContent); shot('end');
console.log('RESULT one against another, to the end');
