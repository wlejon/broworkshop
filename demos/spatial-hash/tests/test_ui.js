// The page: pointing, the box, how many, the squares and pausing.

import { check, eq, frames, test, done, q, text, clickOn, setValue, shot } from "/lib/kit/test.js";
import { world, fishHash, jellyHash, bruteRadius, rebuild, WIDTH, SLAB } from "/app/shoal.js";

frames(30);
const box = q('#view').getBoundingClientRect();
const at = (fx, fy) => [box.left + box.width * fx, box.top + box.height * fy];
const sorted = (ids) => [...ids].sort((a, b) => a - b);

test('begins with a shoal swimming, and what to do', () => {
    eq(world.count, 3000);
    eq(fishHash.size, 3000);
    check(fishHash.maxRadius === 0 && jellyHash.maxRadius > 0, 'the jellyfish have an index of their own');
    eq(text('#found'), 'Point at the shoal, or drag a box');
    const x = world.px[0];
    frames(5);
    check(world.px[0] !== x, 'they move');
});

test('pointing finds the ones around it, the same as asking them all', () => {
    mouseMove(...at(0.5, 0.5));
    frames(20);
    rebuild();
    const p = world.pointer;
    eq(sorted(fishHash.radiusQuery(p.x, 0, p.z, world.reach)), sorted(bruteRadius(p.x, 0, p.z, world.reach)));
    check(world.near.length > 0 && world.nearest >= 0, 'some near, one nearest');
    check(/^\d+ near the pointer$/.test(text('#found')), text('#found'));
});

test('a dragged box counts what is in it; a click puts it away', () => {
    mouseDown(...at(0.6, 0.2), 0);
    mouseMove(...at(0.75, 0.4));
    mouseMove(...at(0.9, 0.6));
    mouseUp(...at(0.9, 0.6), 0);
    mouseMove(...at(0.3, 0.55));
    frames(15);
    const b = world.box;
    check(Math.abs(b.x0 - WIDTH * 0.6) < 4 && Math.abs(b.x1 - WIDTH * 0.9) < 4, 'where it was dragged');
    check(world.inBox.length > 0 && world.inBox.every((i) => Math.abs(world.py[i]) <= SLAB), 'fish in it');
    check(/ in the box$/.test(text('#found')), text('#found'));
    frames(300);
    shot('shoal');
    click(...at(0.2, 0.5), 0);
    frames(2);
    check(world.box === null, 'put away');
});

test('more fish, the squares, and a pause', () => {
    setValue('#count', 8000);
    frames(3);
    eq(fishHash.size, 8000);
    setValue('#count', 1000);
    frames(3);
    eq(fishHash.size, 1000);
    check(q('#cellRow').hidden, 'no size yet');
    clickOn('#squares');
    setValue('#cell', 80);
    frames(3);
    check(!q('#cellRow').hidden && fishHash.cellSize === 80 && fishHash.size === 1000, 'bigger squares');
    shot('squares');
    clickOn('#pause');
    const x = world.px[0];
    frames(5);
    check(world.px[0] === x && text('#pause') === 'Go on', 'still');
    clickOn('#pause');
    frames(5);
    check(world.px[0] !== x, 'and on');
});

done('shoal ui');
