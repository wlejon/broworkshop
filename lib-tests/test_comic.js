// What lib/comic and the two under it promise. Balloons: words fit their oval, faces stay clear, order is kept, a tail stops at
// the head it comes from, and what could not be had is owned up to. place.js: a place is where perspective has it, behind the eye
// is nothing, and what hides what is right from any side. stance.js: feet stand, hands get there, eyes look, and turning keeps it.
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_comic.js
import { fitWords, misread, outlineOf, placeBalloons } from '/lib/comic/balloon.js';
import { createLetters } from '/lib/comic/letters.js';
import { drawPage, panelsOf } from '/lib/comic/page.js';
import { createFigure } from '/lib/draw/figure.js';
import { block, card, createPlace, group } from '/lib/draw/place.js';
import { createStance, seen } from '/lib/draw/stance.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const throws = (f, about) => { try { f(); } catch (e) { return about.test(e.message); } return false; };
const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d'); };
const near = (a, b, by = 0.01) => a.every((v, i) => Math.abs(v - b[i]) <= by), pen = createLetters({ size: 20 });
const within = (b, x, y) => ((Math.abs(x - b.x) / b.rx) ** 2.35 + (Math.abs(y - b.y) / b.ry) ** 2.35) <= 1;

{   // Letters.
    check(pen.width('I') > pen.width('AIA') - pen.width('AA'), 'the word I has its bars, and an I in a word has none', [pen.width('I')]);
    check(pen.width('*NO*') > pen.width('NO') && throws(() => pen.width('\u00df'), /is written/), 'loud is wider, and a letter there is none of is said', 0);
}
{   // Words in an oval.
    const text = 'THE COUNCIL TURNS THE LAMP *OFF AT* MIDNIGHT TO SAVE MONEY.', all = fitWords(text, pen), b = { ...all[0], x: 0, y: 0 };
    check(all.every((s) => s.lines.map((l) => l.text).join(' ').replace(/\*/g, '') === text.replace(/\*/g, '')), 'no word is lost in any number of lines', all[0].lines);
    check(b.lines.every((l, i) => [0, pen.size].every((d) => within(b, l.width / 2, -b.height / 2 + i * b.lead + d))), 'every line is inside its oval', b);
    check(all.every((s) => s.lines.every((l) => (l.text.match(/\*/g) ?? []).length % 2 === 0)), 'what is loud stays so over the end of a line', all.map((s) => s.lines));
    check(fitWords('ONE\nTWO', pen).every((s) => s.lines.length === 2), 'a line ends where it is told to', 0);
}
{   // Balloons in a panel, about two heads.
    const panel = { x: 100, y: 50, width: 700, height: 420 }, a = [220, 250, 320, 370], b = [560, 220, 660, 350], keep = [{ box: a, much: 1 }, { box: b, much: 1 }];
    const list = [{ text: 'WHAT TIME DO YOU MAKE IT?', by: [290, 340], head: a }, { text: 'TWO MINUTES TO TWELVE.', by: [600, 320], head: b }, { text: 'WHY?', by: [600, 320], head: b, join: true }], { balloons: q, report } = placeBalloons(panel, list, { pen, keep });
    check(report.covered < 0.01 && report.misread === 0 && report.crossed === 0, 'nothing is covered, misread or crossed', report);
    check(q.every((o) => o.x - o.rx >= 100 && o.x + o.rx <= 800 && o.y - o.ry >= 50 && o.y + o.ry <= 470), 'they are in the panel', q.map((o) => [o.x, o.y]));
    check(!misread(q[0], q[1]) && !misread(q[1], q[2]) && q[2].tail === null, 'they are read in order, and one that goes on has no tail', 0);
    check([[q[0], a], [q[1], b]].every(([o, [x0, y0, x1, y1]]) => ((o.tail.to[0] - (x0 + x1) / 2) / (x1 - x0) * 2) ** 2 + ((o.tail.to[1] - (y0 + y1) / 2) / (y1 - y0) * 2) ** 2 >= 1), 'no tail goes over the face it comes from', q.map((o) => o.tail));
    const full = placeBalloons({ x: 0, y: 0, width: 260, height: 200 }, [{ text: 'THERE IS NO ROOM HERE AT ALL', by: [130, 100], head: [20, 10, 240, 190] }], { pen, keep: [{ box: [20, 10, 240, 190], much: 1 }] }); check(full.report.covered > 0.05, 'a head that had to be covered is owned up to', full.report);
    check(throws(() => placeBalloons({ x: 0, y: 0, width: 60, height: 40 }, list, { pen }), /does not fit/), 'and what does not fit is said', 0);
    check(outlineOf({ ...q[0], how: 'caption' }).length === 4 && outlineOf({ ...q[0], how: 'shout' }).length > 20, 'a caption is a box and a shout has points', 0);
}
{   // Panels.
    const p = panelsOf({ width: 1000, height: 1500, margin: 50, gutter: 20, bleed: 10 }, [{ row: [{ name: 'a', bleed: 'top left right' }] }, { tall: 2, row: [{ name: 'b', wide: 2 }, { name: 'c', lean: 30 }, { column: [{ name: 'd' }, { name: 'e' }] }] }]), of = (n) => p.get(n);
    check([...p.keys()].join('') === 'abcde' && of('a').x === -10 && of('a').seen.width === 1000 && of('e').y + of('e').height === 1450, 'panels are where their rows and columns put them, in reading order', [...p.values()]);
    const gap = (i, j) => of('c').shape[i][0] - of('b').shape[j][0]; check(Math.abs(gap(0, 1) - 20) < 1e-6 && Math.abs(gap(3, 2) - 20) < 1e-6 && of('b').shape[1][0] - of('b').shape[2][0] === 30, 'a leaning gutter is as wide all along', [gap(0, 1), gap(3, 2)]);
    const scenes = Object.fromEntries([...p.keys()].map((k) => [k, { draw: () => ({}) }])); check(throws(() => drawPage(sheet(1000, 1500), p, { ...scenes, b: { draw: () => ({}), says: [{ who: 'ida', text: 'HERE' }] } }, { pen }), /is not there/) && drawPage(sheet(1000, 1500), p, scenes, { pen }).length === 0, 'who speaks has to be there', 0);
}
{   // A place in perspective.
    const frame = { x: 0, y: 0, width: 400, height: 300 }, place = createPlace([]), v = place.look({ from: [0, -100, 500], to: [0, -100, 0], wide: Math.PI / 2 }, frame), q = v.at([100, -100, 300]);
    check(near([q.x, q.y, q.far, q.scale], [300, 150, 200, 1]), 'a place is on the page where it should be', q);
    check(v.at([0, 0, 600]) === null && v.area([[0, 0, 600], [9, 0, 600], [9, 9, 700]]).length === 0 && v.line([0, -100, 600], [0, -100, 0]) !== null, 'behind the eye is nothing, and what comes through is cut', 0);
    // What hides what, from eight sides: a card behind, somebody, a post before them. Read off the colours in the middle.
    const boxes = createPlace([block('red', [-60, -100, -60], [60, 0, -40], '#ff0000'), block('blue', [-60, -100, 40], [60, 0, 60], '#0000ff'), group('seat', [block('top', [-80, -40, -20], [80, -30, 20], '#00aa00'), block('foot', [60, -30, -10], [70, 0, 10], '#008800')])]);
    const seenFirst = (from) => { const c = sheet(200, 200), order = []; const view = boxes.look({ from, to: [0, -50, 0], wide: 0.5 }, { x: 0, y: 0, width: 200, height: 200 }); boxes.draw(c, view, { pen: 0.5, paint: (color) => { order.push(color); return color; }, with: [{ name: 'who', at: [0, 0], tall: 100, round: 15, on: 'seat', draw: () => { order.push('who'); } }] }); return order; };
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + 0.2, o = seenFirst([600 * Math.sin(a), -140, 600 * Math.cos(a)]), front = Math.cos(a) > 0, first = (n) => o.findIndex((c) => n(c)), red = first((c) => c[1] === 'f' || /^#[a-f0-9]{2}0000/.test(c)), blue = first((c) => /^#0000/.test(c)), who = o.indexOf('who'), last = o.map((c) => /^#00[a-f0-9]{2}00/.test(c)).lastIndexOf(true); check((front ? red < blue && who < blue : blue < red && who < red) && last < who, `seen from ${Math.round(a * 57.3)} degrees, the further is behind and who sits is over the seat`, o); }
    const c = sheet(200, 200), s = createPlace([card('sign', [[-50, -100, 0], [50, -100, 0], [50, 0, 0], [-50, 0, 0]], '#ff0000', { back: '#0000ff', edge: false })]), at = (z) => { s.draw(c, s.look({ from: [0, -50, z], to: [0, -50, 0], wide: 0.4 }, { x: 0, y: 0, width: 200, height: 200 })); return [...c.getImageData(100, 100, 1, 1).data].slice(0, 3); };
    check(near(at(300), [255, 0, 0], 2) && near(at(-300), [0, 0, 255], 2), 'a card has a front and a back', [at(300), at(-300)]);
}
{   // Bodies.
    const body = createStance({ leg: 200, trunk: 135, arm: 150 }), g = body({ at: [40, 10], yaw: 0.5, hands: { L: { to: [100, -260, 60] } }, looks: [400, -330, 300] });
    check(near([g.points.handL[0] + 40, g.points.handL[1], g.points.handL[2] + 10], [100, -260, 60]), 'a hand gets where it is told', g.points.handL);
    check(near([g.points.ankleL[1], g.points.ankleR[1]], [-14, -14]) && Math.hypot(...g.points.hipL.map((v, i) => v - g.points.ankleL[i])) <= 200, 'feet stand, and no leg is longer than it is', g.points);
    const far = body({ hands: { R: { to: [-900, -300, 0] } } }).points; check(Math.abs(Math.hypot(...far.handR.map((v, i) => v - far.shoulderR[i])) - 150 * 0.985) < 0.01, 'a hand told to go too far goes as far as it can', far.handR);
    check(Math.abs(body({ sits: 80 }).points.pelvis[1] + 100) < 0.01 && throws(() => body({ hands: { L: 'nowhere' } }), /no hands/), 'who sits is on the seat, and hands there are none of are said', 0);
    const t = seen(g, 0.5); check(Math.abs(t.pose.hips.yaw) < 1e-9 && near([Math.hypot(...t.points.handL)], [Math.hypot(...g.points.handL)]) && t.points.shoulderL[0] > 0, 'seen from where they face, they face us', t.points.shoulderL);
}
{   // figure.js: a hat over a head thrown back, and a part whose layer is null.
    const hat = (worn) => createFigure({ joints: { head: { at: [0, 0, 0] } }, parts: [{ name: 'hat', on: 'head', worn, fill: '#000', rings: [[-50, 5], [-40, 35], [-10, 40]] }, { name: 'none', on: 'head', layer: null, rings: [[0, 5], [9, 5]] }] }).shapes({ head: { pitch: -0.5 } }, { tilt: 0 }), mid = (l) => Math.max(...l[0].outline.filter(([x]) => Math.abs(x) < 6).map((p) => p[1]));
    check(mid(hat(true)) < mid(hat(false)) - 20 && hat(true).length === 1, 'a worn hat ends at its near brim, and a part of no layer is not drawn', [mid(hat(true)), mid(hat(false))]);
}
console.log(failed ? `${failed} FAILED` : 'all passed'); if (failed) throw new Error(`${failed} failed`);
