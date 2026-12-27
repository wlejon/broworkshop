// lib/cards and lib/draw/cut.js: corners told apart, backs that tell nothing, the rules of patience. Run: bro-headless lib-tests lib-tests/test_cards.js
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { along, cut, face, hand, paint, strip } from '/lib/draw/cut.js';
import { createCards, H, tells, W } from '/lib/cards/card.js';
import { mistaken } from '/lib/cards/corners.js';
import { createPatience, shuffled, winnable } from '/lib/cards/patience.js';
import { createTable, fan } from '/lib/cards/table.js';
import { PLACES } from '/lib/cards/pips.js';

const four = createCards({ ink: { spades: '#1d2433', clubs: '#1f7257', hearts: '#d5392b', diamonds: '#e36c17' } });

/** An SVG's px, 200 by 200 with 0, 0 in the middle. */
const pixels = async (inner) => { const c = document.createElement('canvas'); c.width = c.height = 200; const g = c.getContext('2d'), im = new Image(); im.src = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="-100 -100 200 200">${inner}</svg>`); await im.decode(); g.drawImage(im, 0, 0); return g.getImageData(0, 0, 200, 200).data; };
const nosed = await Promise.all([-1, 1].map((lit) => pixels(face({ skin: '#ffffff', shade: '#0000ff', cheeks: '#ff0000', nose: 40, lit, mouth: null, brow: { thick: 0 }, wide: 68, tall: 96 }).svg)));
test('the blush of a cheek stays behind the nose', () => {
    // A little inside the tip of the nose, at its height, is skin; the other cheek is whole.
    nosed.forEach((d, i) => { const s = i ? -1 : 1, at = (x, y) => [...d.slice(((100 + y) * 200 + 100 + x) * 4, ((100 + y) * 200 + 100 + x) * 4 + 3)].join(); eq(at(s * 33, 25), '255,255,255', 'the nose'); eq(at(-s * 38, 29), '255,0,0', 'the cheek away from it'); });
});

test('a hand that points does it with the forefinger, and none can be rude', () => {
    const reach = (o) => [...hand({ skin: '#a', shade: '#b', thumb: 0, ...o }).matchAll(/<path[^>]*d="([^"]*)"/g)].slice(1, 5).map((m) => Math.min(...m[1].match(/-?[\d.]+ -?[\d.]+/g).map((q) => +q.split(' ')[1])));
    const [fore, ...rest] = reach({ curl: 0.95, point: true }); check(rest.every((y) => y > fore + 15), 'only the forefinger is out', [fore, ...rest]);
    throws(() => hand({ skin: '#a', shade: '#b', curl: [1, 0, 1, 1] }), /middle finger/); eq(reach({ curl: 0 }).length, 4);
});

test('a cut shape goes through its places, a strip is as wide as it is told', () => {
    const line = along([[0, 0], [50, 30], [100, 0]], 2); check(line.some(([x, y]) => Math.hypot(x - 50, y - 30) < 0.01), 'through the middle one'); check(cut([[0, 0], [10, 0], [10, 10]]).endsWith('Z'), 'closed');
    const ys = strip([[0, 0], [100, 0]], 10, { flat: true }).match(/-?[\d.]+ -?[\d.]+/g).map((q) => +q.split(' ')[1]); eq(Math.max(...ys) - Math.min(...ys), 10); eq(paint('#000', 'M0 0Z', 'M1 1Z').match(/<path/g).length, 2, 'each shape its own path'); check(!/NaN/.test(face({ eyes: { open: [0, 1.2] }, mouth: { open: 0.5, teeth: true } }).svg), 'a face is whole');
});

const sample = (ink) => mistaken(createCards({ ink }), { scale: 0.3 });
const two = await sample({ spades: '#1d2433', clubs: '#1d2433', hearts: '#d5392b', diamonds: '#d5392b' }), many = await mistaken(four, { scale: 0.3 });
test('in one look a black club is a black spade, and a green one is not', () => { check(two.pairs.some((p) => p.a.split(' ')[0] === p.b.split(' ')[0] && /spades/.test(p.a) && /clubs/.test(p.b)), 'two colours', two.worst); check(many.worst[0].apart > 2 * two.worst[0].apart, 'four', [many.worst[0], two.worst[0]]); });

const back = async (inner) => tells(await four.canvas(four.back({ ground: '#22344f', inner })), { drift: 0.6 });
const plain = await back('<circle cx="250" cy="260" r="90" fill="#d5392b"/>'), rim = await back('<rect x="20" y="20" width="590" height="60" fill="#d5392b"/>'), over = await back('<circle cx="300" cy="440" r="60" fill="#d5392b"/><circle cx="380" cy="440" r="60" fill="#e9a93a"/>');
test('what a back gives away', () => { check(plain.turned < 24 && plain.cut < 8, 'a figure in the middle, nothing', plain); check(rim.cut > 80, 'a border shows how it was cut', rim); check(over.turned > 60, 'two that cross in the middle lie the other way when it is turned', over); });

test('pips stand where they should, and sheets hold every card', () => { for (const n of Object.keys(PLACES)) eq(PLACES[n].length, +n); const pages = four.sheet(Array.from({ length: 20 }, () => four.face({ rank: '7', suit: 'hearts' }))); eq(pages.length, 3); eq(pages.reduce((s, p) => s + p.svg.match(/aria-label/g).length, 0), 20); eq([W, H], [630, 880]); });

test('patience: deals that can be won, moves by the rules, all of it taken back', () => {
    eq([...shuffled(3)].sort((a, b) => a - b), Array.from({ length: 52 }, (_, i) => i)); const p = createPatience({ seed: 5 }), first = JSON.stringify(p.state), dark = (id) => Math.floor(id / 13) % 2 === 0; check(winnable(p.state) === true, 'can be won'); let made = 0;
    for (let n = 0; n < 300; n++) { const s = p.state; let did = false; for (let k = 0; k < 7 && !did; k++) { const at = s.columns[k].findIndex((q) => q.up); if (at < 0) continue; const to = p.best('column', k, at); if (to && (at > 0 || to[0] === 'h')) did = p.move('column', k, at, to); } if (!did && p.best('waste')) did = p.move('waste', 0, undefined, p.best('waste')); if (did) made++; else if (!p.turn()) break;
        const t = p.state, ids = [...t.stock, ...t.waste, ...t.home.flat(), ...t.columns.flat().map((q) => q.id)]; if (new Set(ids).size !== 52 || ids.length !== 52) check(false, 'a card was lost', n); for (const c of t.columns) c.forEach((q, i) => { if (i && c[i - 1].up && (dark(q.id) === dark(c[i - 1].id) || c[i - 1].id % 13 !== q.id % 13 + 1)) check(false, 'laid against the rules', c); }); }
    check(made > 5, 'played', made); eq(p.move('column', 0, 0, 'column 9'), false); while (p.undo()); eq(JSON.stringify(p.state), first);
});

test('cards go to their places and are found there', () => {
    const c = document.createElement('canvas'); c.style.cssText = 'position:fixed;left:0;top:0;width:800px;height:600px'; document.body.append(c); flush(); const pic = document.createElement('canvas'); pic.width = 63; pic.height = 88; const t = createTable(c, { faces: Array(52).fill(pic), back: pic }), hand = fan(5, { x: 400, y: 200, radius: 900, wide: 160, step: 0.08 }).map((q, i) => ({ ...q, id: i }));
    t.lay(hand, { from: { x: 0, y: 900 } }); let now = 0, n = 0; while (t.frame(now += 16) && n++ < 400); check(n > 5 && n < 200, 'comes to rest', n); near(t.place(3).x, hand[3].x, 0.01); eq(t.at(400, 200), 2 + (Math.abs(hand[3].x - 400) < 80 ? 1 : 0) + (Math.abs(hand[4].x - 400) < 60 ? 1 : 0)); eq(t.at(5, 5), null); t.hold([4], hand[4].x, hand[4].y); t.hold([4], 100, 500); for (let i = 0; i < 40; i++) t.frame(now += 16); near(t.place(4).x, 100, 3); eq(t.drop(), [4]); c.remove();
});
done('cards');
