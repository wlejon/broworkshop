// A round played by dragging: what find() proposes is laid piece by piece with the
// pointer, and no two sets ever lie on one another.
import { game } from '/app/main.js';
import { find, kindOf } from '/lib/together/table.js';

assert(waitUntil(() => document.querySelector('#go').textContent), 'the page is there');
game.start(7);
flush();
const ev = (type, x, y) => (document.elementFromPoint(x, y) || document.body).dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 }));
const middle = (id) => { const r = game.pieces[id].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const settle = () => { advanceTime(260); flush(); };
function drag(id, to) {
    const [x, y] = middle(id);
    ev('pointerdown', x, y); ev('pointermove', x + 8, y + 8); ev('pointermove', ...to); ev('pointerup', ...to);
    settle();
}
function apart() {
    const at = game.places.at;
    for (let i = 0; i < at.length; i++) {
        assert(Number.isInteger(at[i].row), 'a set lies in a row: ' + at[i].row);
        for (let j = 0; j < i; j++) assert(at[i].row !== at[j].row || at[i].x + at[i].ids.length <= at[j].x || at[j].x + at[j].ids.length <= at[i].x, 'sets lie apart');
    }
}
/** A free place of the table for five pieces. */
function room() {
    const r = document.querySelector('#table').getBoundingClientRect(), boxes = game.pieces.filter((p) => !p.hidden).map((p) => p.getBoundingClientRect());
    for (let y = r.top + 60; y < r.bottom - 70; y += 20) for (let x = r.left + 90; x < r.right - 420; x += 30)
        if (boxes.every((b) => b.right < x - 90 || b.left > x + 400 || b.bottom < y - 90 || b.top > y + 90)) return [x, y];
    return null;
}
let landed = 0, remade = 0;
for (let go = 0; go < 60 && !game.state.over; go++) {
    settle();
    const me = game.state.seats[0], got = find(game.state.table, me.hand, { deep: 2, tries: 1500 });
    if (!got) { advanceTime(1500); flush(); apart(); continue; }
    const before = me.landings;
    for (const set of got.plan) {
        if (me.landings > before || game.state.table.some((t) => t.length === set.length && t.every((id) => set.includes(id)))) continue;
        const free = room();
        if (!free) break;
        drag(set[0], free);
        for (const id of set.slice(1)) { if (me.landings > before) break; drag(id, middle(set[0])); }
        apart();
    }
    if (me.landings > before) { landed++; if (got.moved) remade++; } else { dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); settle(); }
    assert(game.state.table.every((t) => kindOf(t)), 'the table is never broken');
}
console.log('landed ' + landed + ', of them remakes ' + remade + ', hand ' + game.state.seats[0].hand.length + ', over: ' + game.state.over + ' at ' + Math.round(game.state.tick / 60) + ' s');
assert(landed >= 3, 'dragging lays pieces down');
