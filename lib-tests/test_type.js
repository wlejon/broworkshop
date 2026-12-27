// What lib/type promises: outlines that fill as drawn, a font the engine reads, and even room.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_type.js
import { bounds, createPen } from '/lib/type/pen.js';
import { join } from '/lib/type/join.js';
import { kernPairs, space } from '/lib/type/space.js';
import { curves, makeFont } from '/lib/type/font.js';
import { build } from '/lib/type/hearth/build.js';
import { createLettering, trace } from '/lib/type/lettering.js';
import { build as quay } from '/lib/type/quay.js';
import { steps } from '/lib/kit/steps.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const area = (cs) => cs.reduce((t, c) => t - c.reduce((s, [x, y], i) => { const [u, v] = c[(i + 1) % c.length]; return s + x * v - u * y; }, 0) / 2, 0);
const box = (x, y, w, h) => [[x, y], [x, y + h], [x + w, y + h], [x + w, y]];

const cross = join([box(0, 40, 100, 20), box(40, 0, 20, 100)]);
check(cross.length === 1 && Math.abs(area(cross) - 3600) < 1, 'two bars crossed are one outline', [cross.length, area(cross)]);
const flush1 = join([box(0, 0, 50, 100), box(0, 0, 120, 30)]);
check(flush1.length === 1 && Math.abs(area(flush1) - 7100) < 1, 'edges that lie along one another are one edge', [flush1.length, area(flush1)]);
const holed = join([box(0, 0, 100, 100), box(20, 20, 60, 60).reverse(), box(45, -10, 10, 120)]);
check(holed.length === 3 && Math.abs(area(holed) - (10000 - 3600 + 600 + 200)) < 1, 'a hole stays one, and a bar goes over it', [holed.length, area(holed)]);

const pen = createPen({ thick: 80, thin: 40, tilt: 10 });
check(Math.abs(pen.wide(-Math.PI / 2) - 80) < 1e-9 && Math.abs(pen.wide(0) - 40) < 1e-9, 'the pen is thick going down and thin going along');
const o = pen.glyph((g) => g.ring(0, 0, 400, 500)), b = bounds(o);
check(o.contours.length === 2 && b.every((v, i) => Math.abs(v - [0, 0, 400, 500][i]) < 1.5), 'a ring reaches its edges and has a hole', b);
const c = curves(o.contours[0]);
check(c.length < o.contours[0].length && c.some((p) => !p.on), 'and becomes curves', c.length);

const zone = { zone: [0, 500], white: 80, deep: 120 }, i = pen.glyph((g) => g.stem(0, 0, 500)), si = space(i, zone), so = space(o, zone);
check(Math.abs(si.left - 80) < 0.5 && so.left < si.left - 5 && so.left > 0, 'a round letter stands closer than a straight one', [si, so]);
const T = { name: 'T', advance: 500, contours: pen.glyph((g) => { g.stem(210, 0, 700); g.bar(20, 480, 680); }).contours }, dot = { name: 'dot', advance: 180, contours: pen.glyph((g) => g.dot(90, 45, 45)).contours };
const pair = kernPairs([T], [dot], { zoneOf: () => [0, 90], even: 150, deep: 130, near: 30 });
check(pair.length === 1 && pair[0].by < -20, 'a full stop goes in under a T', pair);

let said = ''; try { makeFont({ family: 'X', ascent: 800, descent: -200, glyphs: [{ name: 'a', codes: [97], advance: 1, contours: [] }, { name: 'b', codes: [97], advance: 1, contours: [] }] }); } catch (e) { said = e.message; }
check(/61.*a.*b/.test(said), 'two glyphs for one letter are named', said);

const { file, glyphs } = build(), missing = [];
const codes = new Set(glyphs.flatMap((g) => g.codes));
for (let k = 0x41; k < 0x180; k++) if (/\p{L}/u.test(String.fromCodePoint(k)) && !codes.has(k)) missing.push(String.fromCodePoint(k));
check(missing.every((k) => 'ªºµĲĳĿŀŉ'.includes(k)), 'Hearth has every letter of Latin-1 and Latin Extended-A but ligature forms', missing);
const face = new FontFace('Hearth test', file);
check(face.status === 'loaded', 'the engine reads it', face.status);
document.fonts.add(face);
const wide = (t) => { document.body.innerHTML = `<span style="font:100px 'Hearth test';white-space:pre">${t}</span>`; return document.body.firstChild.getBoundingClientRect().width; };
const n = glyphs.find((g) => g.name === 'n');
// (Where a page's own fonts are hinted, as on Linux, a letter is a whole number of pixels wide.)
check(Math.abs(wide('n') - n.advance / 10) <= 0.5, 'a letter is as wide as it was given', [wide('n'), n.advance / 10]);
check(wide('To') < wide('T') + wide('o') - 3 && Math.abs(wide('nn') - 2 * wide('n')) < 1, 'T and o are drawn together, n and n are not', [wide('To'), wide('T') + wide('o')]);
check(Math.abs(wide('é') - wide('e')) < 0.01, 'an accent takes no room');

// The same letters as outlines, to be painted.
const hearth = createLettering(build()), word = hearth.set('To n', { size: 100, x: 300, y: 80, align: 'middle' }), [capT, letterO] = word.letters;
check(Math.abs(word.letters[0].x - (300 - word.width / 2)) < 1e-6 && word.letters.length === 3, 'a word set about its middle');
check(letterO.x < capT.x + capT.width - 3, 'kerned as the font is', [capT.x + capT.width, letterO.x]);
const ys = capT.contours.flat().map((q) => q[1]); check(Math.max(...ys) < 82 && Math.min(...ys) < 20, 'standing on its line', [Math.min(...ys), Math.max(...ys)]);
{ const c = document.createElement('canvas'); c.width = 600; c.height = 100; const g = c.getContext('2d'); trace(g, letterO.contours); g.fill('evenodd'); const at = (x, y) => g.getImageData(Math.round(x), Math.round(y), 1, 1).data[3], xs = letterO.contours.flat().map((q) => q[0]), v = letterO.contours.flat().map((q) => q[1]), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...v) + Math.max(...v)) / 2; check(at(mx, my) === 0 && at(Math.min(...xs) + 4, my) > 200, 'an o has its hole', [at(mx, my), at(Math.min(...xs) + 4, my)]); }
let unknown = ''; try { hearth.set('雪'); } catch (e) { unknown = e.message; } check(unknown.includes('雪'), 'a letter it has not is named', unknown);

const signs = quay(), soon = createLettering(signs, { run: steps() }), before = soon.set('A PIER', { size: 50 }); check(before.letters.length === 0 && signs.glyphs.every((g) => !g.drawn), 'a line is empty while its letters are not drawn', before.letters.length);
assert(waitUntil(() => soon.set('A PIER', { size: 50 }).letters.length, 5000), 'the letters come'); check(JSON.stringify(soon.set('A PIER', { size: 50 })) === JSON.stringify(createLettering(quay()).set('A PIER', { size: 50 })), 'and then is what it is when set at once'); check(signs.glyphs.filter((g) => g.drawn).length === 5, 'no letter is drawn that nobody asked for', signs.glyphs.filter((g) => g.drawn).length);

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
