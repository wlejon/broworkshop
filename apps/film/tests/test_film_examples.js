// What the narrated films say is true of the numbers that they are drawn from.
import { check, done, eq, near, test } from '/lib/kit/test.js';
import { CODES, FLOOR, LOWER, PINS, PLUG, crossing, heightOf, lifts, project } from '../examples/lock/plan.js';
import { BIRTHDAYS, dateOf, nobody, pairsOf, somebody } from '../examples/birthday/chances.js';

test('the lock turns for its key and for no other', () => {
    eq(crossing('right', 1), []);
    eq(crossing('wrong', 1).map(([i]) => i), [1], 'one pin holds it');
    near(crossing('wrong', 1)[0][1], 0.8, 1e-6, 'by less than a millimetre');
    eq(lifts('right', 0), PINS.map(() => FLOOR), 'with the key out the pins are down');
    eq(crossing('right', 0).length, 5);
    lifts('right', 1).forEach((y, i) => near(y, heightOf(CODES.right[i]), 1e-6));
    for (let i = 0; i < 100; i++) check(crossing('right', i / 100).length > 0, `not before the key is in: ${i}%`);
    check(LOWER.every((l) => FLOOR + l < PLUG), 'and the upper pins then reach into the plug');
});

test('a place of the lock in the picture', () => {
    const view = [0, 0, 100, 0, 0, 0], [x, y] = project(view, [0, 0, 0], 1920, 1080), [x1, y1] = project(view, [10, 10, 0], 1920, 1080);
    near(x, 960, 1e-6);
    near(y, 540, 1e-6);
    check(x1 > x && y1 < y, 'right is right and up is up');
    near(x1 - x, y - y1, 1e-6);
});

test('the chances', () => {
    eq(pairsOf(23), 253);
    near(somebody(23), 0.5073, 1e-4);
    near(somebody(50), 0.9704, 1e-4);
    near(somebody(30), 0.7063, 1e-4);
    check(nobody(22) > 0.5 && nobody(23) < 0.5);
    eq(new Set(BIRTHDAYS.days).size, 22, 'one day is shared');
    eq(BIRTHDAYS.days[BIRTHDAYS.pair[0]], BIRTHDAYS.days[BIRTHDAYS.pair[1]]);
    eq([dateOf(0), dateOf(31), dateOf(364)], [[0, 0], [1, 0], [11, 30]]);
});

done('film examples');
