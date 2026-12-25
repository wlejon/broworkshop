// What the narrated films say is true of the numbers that they are drawn from.
import { check, done, eq, near, test } from '/lib/kit/test.js';
import { CODES, FLOOR, LOWER, PINS, PLUG, crossing, heightOf, lifts, project } from '../examples/lock/plan.js';
import { BIRTHDAYS, dateOf, nobody, pairsOf, somebody } from '../examples/birthday/chances.js';
import { filmLength, parseScript, silentVoice, takeOf } from '/lib/film/index.js';
import { explain, readExplainer } from '/lib/film/explain/index.js';
import * as hashmap from '../examples/hashmap/board.js';
import { PEOPLE, boxOf, looksInList, looksInMap, sumOf } from '../examples/hashmap/hash.js';
import * as sky from '../examples/sky/board.js';
import { entry, sunAt } from '../examples/sky/drawing.js';
import { BLUE, left, scattered } from '../examples/sky/light.js';
import * as gps from '../examples/gps/board.js';
import { ANGLES, MIDDLE, OTHER, SATELLITES, SCALE, YOU, radiusOf } from '../examples/gps/drawing.js';
import { ahead } from '../examples/gps/music.js';
import { EARTH, LIGHT, ORBIT, astray, distanceTo, faster, given, placeFrom, slower, speed, together } from '../examples/gps/sums.js';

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

test('the sums of the hash map', () => {
    eq(sumOf('Ada'), 262);
    eq(PEOPLE.map((p) => boxOf(p, 4)), [2, 1, 3, 3], 'two share a box of four');
    eq(PEOPLE.map((p) => boxOf(p, 8)), [6, 5, 3, 7], 'and none of eight');
    eq(looksInList(1000), 500.5);
    near(looksInMap(1000), 1.488, 1e-3);
});

test('light in air', () => {
    near(scattered(BLUE), 5.86, 0.01);
    check(left(700, 38) > 20 * left(BLUE, 38), 'at sunset it is red');
    for (const low of [0, 1]) { const u = entry(sunAt(low)); check(u > 0.05 && u < 1, 'the sun is outside the air'); }
    check(1 - entry(sunAt(1)) > 0.7, 'and in the evening its light goes far in it');
});

test('clocks in orbit', () => {
    near(speed, 3874, 1);
    eq([slower, faster, together].map((x) => x.toFixed(1)), ['7.2', '45.8', '38.6']);
    near(astray, 11565, 1);
    near(given, 10229999.99543, 1e-5, 'what the satellites are given');
    near(distanceTo(0), ORBIT - EARTH, 1e-3);
    near(distanceTo(ANGLES[1]) / LIGHT, 0.07, 5e-6);
});

test('a place and the time, from four satellites and a bad clock', () => {
    // In space: directions from the middle of the earth, you at its top.
    const up = (from, round) => { const a = from * Math.PI / 180, b = round * Math.PI / 180; return [ORBIT * Math.sin(a) * Math.cos(b), ORBIT * Math.sin(a) * Math.sin(b), ORBIT * Math.cos(a)]; };
    const all = [up(12, 20), up(55, 100), up(48, 215), up(60, 330)], here = [0, 0, EARTH], found = placeFrom(all, all.map((s) => Math.hypot(...s.map((x, k) => x - here[k])) + 1e-3 * LIGHT));
    found.at.forEach((x, k) => near(x, here[k], 0.01));
    near(found.clock, 1e-3, 1e-10);
    // And in the drawing, whose circles are to scale.
    const flat = SATELLITES.map(([x, y]) => [(x - MIDDLE[0]) / SCALE, (y - MIDDLE[1]) / SCALE]), drawn = placeFrom(flat, flat.map((_, i) => radiusOf(i, 1) / SCALE));
    near(drawn.at[0], 0, 0.01);
    near(drawn.at[1], -EARTH, 0.01);
    near(drawn.clock, 1e-3, 1e-10);
    for (const i of [0, 3]) near(Math.hypot(OTHER[0] - SATELLITES[i][0], OTHER[1] - SATELLITES[i][1]), radiusOf(i), 1e-6, 'the other crossing is on both circles');
    check(OTHER[1] > 0 && OTHER[1] < YOU[1] - 100, 'and in the picture');
});

test('the clocks of the tune part and meet again', () => {
    eq([ahead(10, 20, 60), ahead(20, 20, 60), ahead(70, 20, 60)], [0, 0, 0]);
    near(ahead(60, 20, 60), 0.45, 1e-9);
    for (let t = 21; t < 60; t++) check(ahead(t, 20, 60) > ahead(t - 1, 20, 60));
});

// The texts, spoken by nobody: every command has something to do it to, nothing comes much too late, and all can be read.
for (const [name, { SOURCE, board }, least, most] of [['hashmap', hashmap, 40, 90], ['sky', sky, 40, 90], ['gps', gps, 130, 220]]) test(`the text of ${name}`, () => {
    const text = readExplainer(SOURCE), voice = silentVoice();
    // (A file each: what has the same path is the same sound, as long as the first of them.)
    const takes = parseScript(text.script).map((l, i) => { const { samples, sampleRate, words } = voice.speak(l.text); return takeOf(l, { path: `silent${i}.wav`, duration: samples.length / sampleRate, words: words.map((w) => ({ from: w.start, to: w.end, text: w.text })) }); });
    const { film, plan, late, small } = explain(text, takes, { path: `/app/examples/${name}/board.js`, board }), seconds = filmLength(film) / film.fps;
    console.log(`${name}: ${seconds.toFixed(1)} s${late.length ? `\n${late.join('\n')}` : ''}`);
    check(seconds > least && seconds < most, `${seconds} s`);
    check(plan.late.every((l) => l.by < 2), late.join('; '));
    eq(small, []);
});

done('film examples');
