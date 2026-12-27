// A gust at Gustwork by the mouse: a set laid by dragging, one taken back, a storey moved, and what stands counts.
//   bro-headless --grant declared games/gustwork games/gustwork/tests/test_play.js
import { kindOf } from "/lib/together/table.js";
import { stand } from "/app/tower.js";
const $ = (id) => document.getElementById(id), run = (n) => runFrames(n, { stepMs: 1000 / 60 }), piece = (n, k, c = 0) => c * 36 + k * 9 + n - 1;
// What stands and what falls, by hand: a pillar on the middle of a row, on its end, and beside it.
const row = [4, 5, 6].map((n) => piece(n, 0)), pillar = (n) => [1, 2, 3].map((k) => piece(n, k));
assert(stand([row, pillar(5)]).high === 4, 'a pillar on a row stands');
assert(stand([row, pillar(8)]).high === 1, 'one beside it does not');
assert(stand([pillar(5), row, [4, 5, 6].map((n) => piece(n, 1))], 0).high === 5, 'rows balance on a pillar');
const pushed = stand([pillar(5), [1, 2, 3].map((k) => piece(5, k, 1))], 0.2); assert(pushed.high < 6 && pushed.side === 1 && pushed.broken, 'a hard wind throws a thin tower over');

assert(waitUntil(() => globalThis.gustwork, 60000), 'the page is there');
document.querySelector('#mates [data-v="0"]').click(); $('go').click(); run(5);
assert(waitUntil(() => gustwork.state.runs >= 2 && gustwork.state.players.filter((p) => p.on).length === 1), 'alone');
const s = () => gustwork.state; s().yard = [...row, ...pillar(5), piece(9, 0), piece(1, 3)]; s().bag = s().bag.filter((id) => !s().yard.includes(id)); s().wind = 4; run(150);
const canvas = $('stage'), fire = (type, x, y, button = 0) => canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button, buttons: type === 'pointerup' ? 0 : 1, pointerId: 1, bubbles: true, cancelable: true }));
const at = (id) => { const p = gustwork.spots.get(id); return gustwork.eyeOf([p.x, p.y, p.z + 0.38]); };
const drag = (id, x, y, button = 0) => { const p = at(id), e = gustwork.eyeOf([x, y, 0]); fire('pointerdown', p.x, p.y, button); fire('pointermove', (p.x + e.x) / 2, (p.y + e.y) / 2, button); run(3); fire('pointermove', e.x, e.y, button); run(3); fire('pointerup', e.x, e.y, button); run(25); };
drag(row[0], -1, 0.5); assert(s().storeys.length === 1, 'a lantern on the rock begins a storey');
drag(row[1], -0.6, 0.5); drag(row[2], 0, 0.5);
assert(s().storeys.length === 1 && kindOf(s().storeys[0].ids) === 'run', 'two more beside it make a row');
for (const [i, id] of pillar(5).entries()) drag(id, 0, 1.6 + 0.2 * i);
assert(s().storeys.length === 2 && kindOf(s().storeys[1].ids) === 'group', 'and three of a number a pillar on it: ' + JSON.stringify(s().storeys));
assert($('high').textContent === '4', 'the page says how high it is');
drag(s().storeys[1].ids[0], 0, 0.1, 2); assert(kindOf(s().storeys[0].ids) === 'group', 'the right button takes a whole storey, here to the bottom');
$('undo').click(); run(10); assert(kindOf(s().storeys[0].ids) === 'run', 'taken back');
const p = at(s().storeys[1].ids[2]); fire('pointerdown', p.x, p.y); fire('pointerup', p.x, p.y); run(20); assert(s().storeys[1].ids.length === 2 && $('high').textContent === '1', 'a click sends one down to the ledge again');
$('undo').click(); run(10); $('bet').click(); run(10); assert($('high').textContent === '4 ×2', 'twice as much');
$('done').click(); assert(waitUntil(() => s().gust === 2, 20000), 'the gust goes by');
assert(s().sum === 8 && s().storeys.length === 2 && !s().yard.includes(piece(9, 0)) | s().yard.length === 13, 'what stood counts and stays, and new ones have come: ' + s().sum);
console.log('PASS  by the mouse');
