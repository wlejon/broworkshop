// A folding carton: the flat sheet, the inks, the words, and the box it makes (lib/carton).
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { createNet } from '/lib/carton/net.js';
import { createInks } from '/lib/carton/inks.js';
import { check as last, createCopy, ean, readEan } from '/lib/carton/copy.js';
import { see, worn } from '/lib/carton/seen.js';
import { build } from '/lib/type/even.js';
import { createLettering } from '/lib/type/lettering.js';

const net = createNet({ wide: 90, tall: 120, deep: 45 }), inks = () => createInks({ green: '#9ed0b8', red: '#c93a26', black: '#2a1a22' }, { paper: '#fff6e6' }), corners = (n, f, name) => { const p = n.panels[name]; return [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => f[name].at(p.x + u * p.w, p.y + v * p.h)); };

test('folded, the sheet is a box: every corner of every side in its place', () => {
    const f = net.folded(), span = (name, i) => { const v = corners(net, f, name).map((c) => c[i]); return [Math.min(...v), Math.max(...v)]; }, is = (name, i, a, b) => { const [x, y] = span(name, i); near(x, a, 0.5, `${name} ${'xyz'[i]}`); near(y, b, 0.5, `${name} ${'xyz'[i]}`); };
    is('front', 0, 0, 90); is('front', 1, 0, 120); is('front', 2, 0, 0); is('left', 0, 0, 0); is('left', 2, -45, 0); is('right', 0, 90, 90); is('right', 2, -45, 0); is('back', 2, -45, -45); is('back', 0, 0, 90); is('lid', 1, 120, 120); is('lid', 2, -45, 0); is('base', 1, 0, 0); is('base', 2, -45, 0); is('lidTuck', 1, 106, 120); is('baseTuck', 1, 0, 14); is('glue', 0, 90, 90);
    for (const [name, n] of Object.entries({ front: [0, 0, 1], left: [-1, 0, 0], right: [1, 0, 0], back: [0, 0, -1], lid: [0, 1, 0], base: [0, -1, 0], leftFlap: [0, 1, 0] })) f[name].n.forEach((v, i) => near(v, n[i], 1e-9, `${name} has its print outside`));
});

test('what goes in lies behind what it goes behind, never in it', () => {
    const f = net.folded(); check(corners(net, f, 'lidTuck').every((c) => c[2] < -0.3), 'the lid behind the front'); check(corners(net, f, 'baseTuck').every((c) => c[2] > -44.7), 'the base before the back'); check(corners(net, f, 'glue').every((c) => c[0] < 89.7), 'the glued strip inside'); check(corners(net, f, 'leftFlap').every((c) => c[1] < 119.7), 'the flaps under the lid');
});

test('each side is read the right way up by whoever turns the box to it', () => {
    const f = net.folded(), way = (name) => { const a = f[name].at(...net.flat(name, 0, 0)), r = f[name].at(...net.flat(name, 1, 0)), u = f[name].at(...net.flat(name, 0, -1)); return [r.map((v, i) => Math.round(v - a[i])).join(), u.map((v, i) => Math.round(v - a[i])).join()].join(' '); };
    eq(way('front'), '1,0,0 0,1,0'); eq(way('back'), '-1,0,0 0,1,0'); eq(way('left'), '0,0,1 0,1,0'); eq(way('right'), '0,0,-1 0,1,0'); for (const name of ['lid', 'leftFlap', 'rightFlap']) eq(way(name), '1,0,0 0,0,-1', `${name}, from the front and above`); eq(way('base'), '1,0,0 0,0,1', 'the base, the box tipped back');
});

test('cut round and creased inside: a crease at every fold, and no cut along one', () => {
    eq(net.lines.crease.length, Object.keys(net.panels).length - 1); const long = (l) => l.reduce((s, [a, b]) => s + Math.hypot(a[0] - b[0], a[1] - b[1]), 0); check(long(net.lines.cut) > 1000 && long(net.lines.cut) < 1900, `${long(net.lines.cut)} mm of knife`);
    check(!net.lines.cut.some(([a, b]) => Math.abs(a[0] - net.panels.front.x) < 0.02 && Math.abs(b[0] - net.panels.front.x) < 0.02 && Math.abs(a[1] - b[1]) > 60), 'the front is not cut from the left'); check(net.lines.cut.every((l) => l.every(([x, y]) => x > 4 && y > 4 && x < net.sheet.w - 4 && y < net.sheet.h - 4)), 'and there is room round it');
});

test('two inks over each other are a third colour, and each plate has its own', () => {
    const ink = inks(), both = ink('green', 'red'); eq(both, '#7d2e19', 'what each lets through, on this board'); const svg = `<rect fill="${both}"/><rect fill="${ink('red:0.5')}"/><rect fill="${ink()}"/>`; eq(ink.plate('green', svg).match(/#\w+/g).join(), '#000000,#ffffff,#ffffff'); eq(ink.plate('red', svg).match(/#\w+/g).join(), '#000000,#808080,#ffffff'); eq(ink.used(svg).join(), 'green,red');
    throws(() => ink.plate('red', '<rect fill="#123456"/>'), /no ink makes #123456/); throws(() => ink('blue'), /no ink 'blue'/); check(ink('green', 'black') !== ink('black') && ink.over(ink('green'), 'black') === ink('green', 'black'), 'black over green keeps the green');
});

test('bars: read back, checked, refused', () => {
    eq(last('400638133393'), 1); eq(readEan(ean('4006381333931')), '4006381333931'); for (let i = 0; i < 40; i++) { const c = String(200000000000 + i * 7919 * 104729), all = c + last(c); eq(readEan(ean(all)), all); } throws(() => ean('4006381333932'), /should be 1/);
});

const face = Object.assign(createLettering(build({ weight: 100 }), { space: 230 }), { stroke: 0.1 });
test('what a printer would send back is said, and what is right is let be', () => {
    const ink = inks(), mint = ink('green'), said = (f) => { const say = createCopy(net, ink, { faces: { face } }); f(say); return say.faults().join('\n'); };
    eq(said((s) => { s('front', 'plasters', { x: 20, y: 40, size: 8, on: mint }); s('front', 'thirty', { x: 20, y: 60, size: 3 }); }), ''); check(/0\.90 mm high/.test(said((s) => s('front', 'tiny', { x: 20, y: 20, size: 1.8 }))), 'too small'); check(/of an edge/.test(said((s) => s('left', 'as wide as the box', { x: 1, y: 20, size: 5 }))), 'too near a fold');
    check(/too like its ground/.test(said((s) => s('front', 'pale', { x: 20, y: 40, size: 5, fill: ink(), on: mint }))), 'pale on pale'); check(/green and black at once/.test(said((s) => s('front', 'thin', { x: 20, y: 40, size: 4, fill: ink('black'), on: mint }))), 'knocked out of two plates'); check(/lie on each other/.test(said((s) => { s('front', 'one', { x: 20, y: 40 }); s('front', 'two', { x: 22, y: 41 }); })), 'on each other');
    check(/thumb hole/.test(said((s) => s('lidTuck', 'open', { x: 40, y: 5 }))), 'seen through the hole'); check(/red light/.test(said((s) => s.bars('back', '4006381333931', { x: 10, y: 10, fill: ink('red') }))), 'bars a till cannot see'); eq(said((s) => s.bars('back', '4006381333931', { x: 10, y: 10 })), '');
});

await test('printed and seen: the right colour on the right side, and worn at the folds first', async () => {
    const ink = inks(), whole = (c) => `<path fill="${c}" d="M-5 -5h200v200h-200Z"/>`, svg = whole(ink()) + net.put('front', whole(ink('red'))) + net.put('right', whole(ink('green'))) + net.put('lid', whole(ink('black'))), p = await ink.printed(svg, { ...net.sheet, per: 3, grain: 0 }), a = see([{ net, print: p, turn: -35 }], { eye: [0, 330, 420], look: [0, 60, 0], width: 160, height: 120, focal: 60, rays: 1, shade: 4 });
    const count = (f) => { let n = 0; for (let i = 0; i < a.data.length; i += 4) if (f(a.data[i], a.data[i + 1], a.data[i + 2])) n++; return n; }; check(count((r, g, b) => r > 2.2 * g) > 600, 'the front is red'); check(count((r, g, b) => g > r * 1.15) > 200, 'the right is green'); check(count((r, g, b) => r < 60 && g < 50) > 300, 'the lid is dark');
    const old = worn(net, p, 0.8), f = net.panels.front, at = (d, x, y) => d.data[(Math.round(y * 3) * p.width + Math.round(x * 3)) * 4 + 1]; near(at(old, f.x + 45, f.y + 60), at(p, f.x + 45, f.y + 60), 0, 'the middle as it was'); let paler = 0; for (let y = 2; y < 118; y++) if (at(old, f.x, f.y + y) > at(p, f.x, f.y + y) + 20) paler++; check(paler > 30, `${paler} places of the fold`);
});

test('what cannot be is said', () => { throws(() => createNet({ wide: 90, tall: 120 }), /needs deep/); throws(() => createNet({ wide: 20, tall: 120, deep: 20 }), /thumb hole/); throws(() => net.put('top', ''), /has no 'top'/); throws(() => net.folded({ top: 1 }), /has no 'top'/); });
done('test_carton');
