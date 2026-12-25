// A tour of apps/robot, about a minute: a task in words, what the motion asks of the arm, the hand moved by hand, and a no with its reason.
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files --seed 1 apps/robot apps/film/examples/tour_robot.js
//   ... tour_robot.js -- --silent --sheet        no voice, and no video: the sheet, the findings and the stills
//
// It runs as the script of the robot app, and works that app as a person does. Into tests/out/tour-robot.

import { makeTour } from '/lib/film/tour/index.js';

const SOURCE = `
# Robot

(0.3) Here is a robot [arm]arm that you cannot break, with a table, a pallet and three boxes.
    > arm: zoom #box by 1.5

You tell it what to [do]do, the way you would tell a person.
    > do: zoom out; type "stack the three boxes on the pallet" in #words; press Enter; wait until the motion is worked out; zoom #space

It has found a way round everything on the table, and [see]now it does it.
    > see: watch until the first box is down; still stacking

[strips]Underneath is what that asks of each joint: how fast it turns, how hard it pulls, and how close the arm comes to anything. The red lines are the limits.
    > strips: zoom #under; rest 4; still strips of #under

[hand]Or take the arm by the hand.
    > hand: zoom out; wait until the motion is over; drag the hand to up and to the left; still hand

Now ask for something it can [far]not do.
    > far: type "go to 2, 0, 0.3" in #words; press Enter; wait until #log > div:first-child .bad is there; highlight #log > div:first-child for 3.5

It stays where it is, and says why. And once a motion is right, you can [save]save it.
    > save: point "Save as"
`;

const { desk } = globalThis.__robot;
/** A place in the window so far from the ring at the arm's hand. */
const fromHand = (x, y) => () => { const r = document.querySelector('.ring').getBoundingClientRect(); return [r.left + r.width / 2 + x, r.top + r.height / 2 + y]; };

makeTour('robot', SOURCE, {
    voice: { instruct: 'A man of about forty who builds machines, dry and warm, to the point, never selling.', seed: 23, made: { pitch: 118, size: 1.12, seed: 23 } },
    ready: () => desk.now && document.querySelector('.ring') && !document.querySelector('.ring').hidden,
    names: { 'the hand': '.ring', 'up and to the left': fromHand(-85, -60) },
    when: {
        'the motion is worked out': () => !desk.busy && !!desk.take,
        'the first box is down': () => desk.take && desk.take.t > desk.take.carries[0].to + 0.3,
        'the motion is over': () => desk.take && desk.take.ended,
    },
});
