// The page in one of two courts, against the computer in the other: what is told of it, the end, and watching it.
//   bro-headless --grant declared,files games/bellcourt games/bellcourt/tests/test_duel.js [-- <folder for pictures>]
import { OPS, PLAY, DOORS, OVER, mayRun } from '/app/rules.js';
import { search } from '/app/partner.js';

const last = bro.app.argv.at(-1) || '', folder = last.startsWith('/') && !last.endsWith('.js') ? last : '', $ = (id) => document.getElementById(id);
const shot = (name) => { if (folder) { perf.settle(); screenshot(`${folder}/duel-${name}.png`); } }, go = (k = 1) => { for (let i = 0; i < k; i++) { bellcourt.step(); } advanceTime(17); flush(); };
assert(waitUntil(() => globalThis.bellcourt, 20000), 'the page is there');
bellcourt.running = false;
document.querySelector('[data-set="mode=1"]').click(); document.querySelector('[data-set="courts=3"]').click(); shot('start');
assert($('mates').hidden, 'against each other nobody asks for partners');
bellcourt.begin({ seed: 21, wit: 95 }); go(2);
const s = () => bellcourt.state, g = () => bellcourt.room.state, theirs = () => g().runsOf[1], say = (w) => bellcourt.room.say(w);
/** Plays on, as the hint would for `well` bells and then without a deed. */
function on(until, well = 99) {
    for (let i = 0; i < 40000 && !until(); i++) {
        if (s().phase === PLAY && s().t > 5 && !s().players[0].done) { if (s().court * 10 + s().bell <= well) for (const w of search(s(), s().players[0], 4).words) say(w); say([OPS.DONE]); go(3); } else if (s().phase === DOORS && s().t > 90) { say([OPS.DOOR, 0]); go(3); } else go(6);
    }
    assert(until(), 'it goes on');
}
on(() => s().bell === 2 && s().phase === PLAY); go(400);
assert(theirs().bell <= 2 && theirs().court === 1, 'the computer waits'); assert(bellcourt.ui.they.then && !bellcourt.ui.they.over, 'one sees how the other court did'); shot('play');
// A mask is sent over also when no deed is left: the button first, then the mask.
{
    on(() => s().phase === PLAY && s().t > 5 && s().masks.some((m) => mayRun(s(), m))); const m = s().masks.find((o) => mayRun(s(), o)), { deeds } = s().players[0]; s().players[0].deeds = 0;
    $('send').click(); go(2); assert($('send').dataset.said === '{mask}?' && /\{out\} \+50/.test($('say').dataset.said), 'it says what sending does'); shot('send');
    { const [x, y] = bellcourt.view.centre(m.x, m.y); mouseMove(x, y); click(x, y); } go(8); assert(s().send === m.id, 'that one runs'); $('send').click(); go(2); assert(!s().send, 'or stays after all'); s().players[0].deeds = deeds;
    s().beside = false; const was = $('send').disabled; assert(!was, 'the button can be asked why it is not one\u2019s turn');
}
// One's own lanterns go out in the second court; the other plays on, and can be watched.
on(() => s().phase === OVER, 20); go(120);
assert(!$('over').hidden && !$('against').hidden, 'the sums say how the other court stands'); console.log($('against').textContent); shot('over');
if (theirs().phase !== OVER) {
    assert(!$('look').hidden, 'one may look on'); bellcourt.running = true; $('look').click(); flush(); assert($('over').hidden && !$('watching').hidden, 'and sees the other court');
    waitUntil(() => theirs().phase !== DOORS, 4000); shot('watching'); $('enough').click(); assert(!$('over').hidden && $('watching').hidden, 'and goes back'); $('look').click(); bellcourt.running = false;
}
for (let i = 0; i < 20000 && theirs().phase !== OVER; i++) go(6);
if (!$('watching').hidden) { go(3); assert(!$('watching').hidden, 'the last bell is seen to its end'); shot('last'); go(250); }
go(3); assert(!$('over').hidden && $('watching').hidden && $('look').hidden, 'at the end one is back at the sums'); assert(document.querySelectorAll('#courts small').length > 0, 'which say what doors were taken'); assert(/^\{cup\}\S+ +\d+ : \d+/.test($('against').dataset.said) || /^\d+ = \d+/.test($('against').dataset.said), 'which say who has won'); console.log($('against').textContent); shot('end');
console.log('RESULT one against another, to the end');
