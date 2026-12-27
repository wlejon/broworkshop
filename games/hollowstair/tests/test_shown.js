// The first move that is shown on the stair works exactly as shown: whoever drags the same
// pieces from where they are to where they are led has laid a set, one after the other.
import { view } from '/app/main.js';

const go = (ms) => { for (let t = 0; t < ms; t += 50) { advanceTime(50); flush(); } };
const ev = (t, x, y) => (document.elementFromPoint(x, y) || document.body).dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 }));
const middle = (id) => { const r = view.pieces[id].firstChild.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
function drag(id, to) { const [x, y] = middle(id); ev('pointerdown', x, y); ev('pointermove', x + 8, y - 8); ev('pointermove', ...to); ev('pointerup', ...to); go(500); }
view.party(false);
let tried = 0; const wrong = [];
for (let seed = 1; seed <= 30; seed++) {
    view.alone(seed, 0); view.kept.tip = 0; view.kept.laid = 0; go(900);
    const led = [...document.querySelectorAll('.ghost')].map((e) => ({ text: e.textContent, from: [parseFloat(e.style.left), parseFloat(e.style.top)], by: [parseFloat(e.style.getPropertyValue('--x')), parseFloat(e.style.getPropertyValue('--y'))] }));
    if (!led.length) continue;
    tried++;
    const hand = [...view.s.seats[0].hand], ids = led.map((g) => hand.filter((id) => view.pieces[id].textContent.includes(g.text[0])).sort((a, b) => Math.abs(middle(a)[0] - g.from[0]) - Math.abs(middle(b)[0] - g.from[0]))[0]);
    led.forEach((g, i) => drag(ids[i], [g.from[0] + g.by[0], g.from[1] + g.by[1]]));
    if (!view.s.table.some((t) => ids.every((id) => t.includes(id)))) wrong.push(seed + ': ' + led.map((g) => g.text).join(' ') + ' ' + JSON.stringify([ids, view.draft.sets, view.s.table]));
}
assert(tried > 15, 'most first hands have one: ' + tried);
assert(!wrong.length, wrong.length + ' of ' + tried + ' do not work as shown:\n' + wrong.join('\n'));
console.log('PASS shown: ' + tried);
