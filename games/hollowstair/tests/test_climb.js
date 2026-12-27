// Floors climbed by dragging creatures with the pointer: laying, remaking, taking
// back, striking, picking a charm and choosing who climbs on.
import { view } from '/app/main.js';
import { find, numberOf, kindOf } from '/lib/together/table.js';

const go = (ms) => { for (let t = 0; t < ms; t += 50) { advanceTime(50); flush(); } };
const ev = (t, x, y) => (document.elementFromPoint(x, y) || document.body).dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 }));
const middle = (id) => { const r = view.pieces[id].firstChild.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
function drag(id, to) { const [x, y] = middle(id); ev('pointerdown', x, y); ev('pointermove', x + 8, y + 8); ev('pointermove', ...to); ev('pointerup', ...to); go(400); }
const press = (q) => { const r = document.querySelector(q).getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; assert(document.querySelector(q).contains(document.elementFromPoint(x, y)), q + ' can be clicked'); document.elementFromPoint(x, y).click(); };
/** A row of the stair where nothing stands. */
function empty() { const rows = new Set(view.places.at.flatMap((o) => o.cells.map((c) => c.row))); let r = 0; while (rows.has(r) || rows.has(r + 1)) r++; const [x, y] = view.spot({ col: 5, row: r }); return [x + 30, y + 30]; }

view.alone(11, 0);
go(800);
const me = () => view.s.seats[0];
assert(me().hand.length === 9 && find(view.s.table, me().hand, { deep: 1 }), 'a first hand that can be played');
let laid = 0, back = false, wins = 0, sent = false, turns = 0;
for (let n = 0; n < 40 && wins < 3 && view.s.phase !== 'fallen'; n++) {
    if (view.s.phase === 'plan') {
        const got = find(view.s.table, me().hand, { deep: 1, tries: 600 });
        if (got && view.s.table.length < 6) {
            const before = me().laid;
            for (const set of got.plan) {
                if (view.s.table.some((t) => t.length === set.length && t.every((id) => set.includes(id)))) continue;
                const seed = view.s.table.find((t) => t.filter((id) => set.includes(id)).length > 1 && t.every((id) => set.includes(id)));
                const first = seed ? seed[0] : set[0];
                if (!seed) drag(first, empty());
                for (const id of set) if (id !== first && !(seed && seed.includes(id))) drag(id, middle(first));
            }
            go(400);
            if (me().laid === before) { dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); go(200); }
            else {
                laid++;
                if (!back) {
                    const id = me().fresh[0], hand = me().hand.length;
                    drag(id, [innerWidth * 0.3, innerHeight - 40]);
                    assert(me().hand.length > hand && me().hand.includes(id), 'what was laid goes back to the hand');
                    back = true;
                    continue;
                }
            }
            if (me().laid !== before) continue;
        }
        assert(view.s.table.every((t) => kindOf(t)), 'every set is whole');
        press('#ready'); turns++;
        for (let w = 0; w < 20 && view.s.phase === 'plan'; w++) go(50);
        assert(view.s.phase !== 'plan', 'the turn begins');
        for (let w = 0; w < 200 && view.s.phase === 'act'; w++) go(100);
    } else if (view.s.phase === 'spoils') {
        wins++;
        if (globalThis.SHOTS) screenshot(SHOTS + 'spoils.png');
        if (!sent && view.s.table.length > 2) {
            const k = view.s.table.findIndex((_, i) => !view.s.carry.includes(i)), id = view.s.table[k][0], [x, y] = middle(id);
            ev('pointerdown', x, y); ev('pointerup', x, y); go(300);
            assert(view.s.carry.includes(k) && view.s.carry.length === 2, 'a clicked set climbs on');
            sent = true;
        }
        press('#over .offer button');
        press('#over .go');
        go(600);
        assert(view.s.table.length <= 2 && me().bank > 0, 'the others go home');
        assert(view.s.phase === 'plan' && view.s.floor === wins + 1, 'on to the next floor');
        if (globalThis.SHOTS) screenshot(SHOTS + 'floor' + view.s.floor + '.png');
    }
}
console.log('PASS climb: ' + laid + ' plans by dragging, ' + turns + ' turns, ' + wins + ' floors, light ' + view.s.us.light);
assert(wins >= 1 && back && laid > 2, 'a floor is climbed by hand');
