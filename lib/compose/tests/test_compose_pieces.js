// The pieces of lib/compose: whole, playable, and without a fault in the voices. No sound is made.
import { check, done, eq, test } from '/lib/kit/test.js';
import { interpret, report, review } from '../index.js';
import { MEANT, PIECES } from '../pieces/index.js';

const BARS = { tideTable: 28, assembly: 24, wrongUmbrella: 24, whereItFalls: 20, goatOnTheRoof: 24, windowLate: 24, stairwell: 37, sameStreet: 128, harbourBeforeRain: 132 };

for (const name of Object.keys(PIECES)) test(name, () => {
    const score = PIECES[name]();
    eq(score.bars.length, BARS[name], 'bars');
    eq(score.check(), []);
    const found = review(score, MEANT[name]);
    for (const rule of ['no-entry', 'answer', 'no-stretto', 'subject-away', 'second-theme', 'second-theme-away', 'no-motif']) check(!found.some((f) => f.rule === rule), rule);
    console.log(`${score.title}\n${report(found)}`);
    eq(found.filter((f) => f.severity === 'error').map((f) => f.text), []);
    const played = interpret(score, { seed: 1 });
    check(played.duration > 20 && played.duration < 330, `${Math.round(played.duration)} seconds`);
    check(played.notes.every((n) => n.time >= 0 && n.duration > 0 && n.velocity >= 1 && n.velocity <= 127), 'every note can be played');
    // Written and read again it is the same piece.
    eq(bro.score.parse(score.encode('json')).check(), []);
});

done('lib/compose pieces');
