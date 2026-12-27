// A keeper that cannot stand any longer falls by itself, if that costs no light. Who did not want the
// next one woken is known up there. A creature joins the one the pointer drops it on, however it is held.
import { view } from '/app/main.js';
import { game, SEATS, PICK, READY, DARE, forecast } from '/app/rules.js';
const id = (c, n) => c * 9 + n - 1, run = (c, a, b) => Array.from({ length: b - a + 1 }, (_, i) => id(c, a + i)), none = Array(SEATS).fill(null);
const begin = (people) => { const s = game.begin(5); for (let i = 0; i < people; i++) game.sit(s, i, 'p' + i, null); s.keeper = { ...s.keeper, habits: [], fears: 0, turn: 0, drowsy: false }; s.charms = []; return s; };
/** What stands after one turn, with strikes of `might` and `life` to spare. */
function after(might, life) {
    const s = begin(1); s.table = [run(0, 1, 9)]; s.started = []; s.charms = ['wakeful']; Object.assign(s.keeper, { life, full: life, might });
    for (let n = 0; n < 3000 && s.keeper.turn < 1 && s.phase !== 'spoils'; n++) game.step(s, [2, 0, 0, 0], s.phase === 'plan' ? [[READY, 1], null, null, null] : none);
    return s;
}
const first = after(0, 900), hit = 900 - first.keeper.life, next = forecast(first).dealt;
assert(hit > 0 && next > 0, 'the long set strikes awake and asleep: ' + hit + ', ' + next);
const falls = after(0, hit + next);
for (let n = 0; n < 2000 && falls.phase !== 'spoils'; n++) game.step(falls, [2, 0, 0, 0], none);
assert(falls.phase === 'spoils' && falls.log.some((o) => o.t === 'ends'), 'nobody has to press anything: ' + falls.phase);
const stands = after(0, 900);
for (let n = 0; n < 600; n++) game.step(stands, [2, 0, 0, 0], none);
assert(stands.phase === 'plan' && !stands.log.some((o) => o.t === 'ends'), 'one that stands on waits for people');
console.log('PASS falls by itself');

const s = begin(2); s.keeper.life = 1; s.table = [run(0, 1, 5)]; s.started = [];
for (let n = 0; n < 2000 && s.phase !== 'spoils'; n++) game.step(s, [2, 2, 0, 0], s.phase === 'plan' ? [[READY, 1], [READY, 1], null, null] : none);
game.step(s, [2, 2, 0, 0], [[DARE, 1], null, null, null]);
game.step(s, [2, 2, 0, 0], [[PICK, 0], [PICK, 0], null, null]);
for (let n = 0; n < 3000 && s.floor < 2; n++) game.step(s, [2, 2, 0, 0], none);
assert(s.floor === 2 && !s.keeper.woken && s.spared.join() === 'p1', 'the second did not want to: ' + s.spared);
console.log('PASS spared');

const go = (ms) => { for (let t = 0; t < ms; t += 50) { advanceTime(50); flush(); } };
const ev = (t, x, y) => (document.elementFromPoint(x, y) || document.body).dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 }));
const tag = (i) => { const r = view.pieces[i].firstChild.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
view.party(false); view.alone(3, 0); go(800);
const v = view.s, six = id(0, 6), seven = id(0, 7);
v.table = [run(0, 3, 7), run(2, 1, 4)]; v.started = v.table.map((t) => [...t]); v.keeper.life = v.keeper.full = 900; v.seats[0].hand = [id(3, 1)];
view.draft.clear(); view.draft.sets = [[six], [seven]]; go(600);
const body = view.pieces[six].getBoundingClientRect(), [x, y] = tag(seven), to = [body.left + body.width / 2, body.top + body.height * 0.4];
ev('pointerdown', x, y); ev('pointermove', x + 8, y + 8); ev('pointermove', ...to); ev('pointerup', ...to); go(400);
assert(view.draft.sets.length === 1 && view.draft.sets[0].length === 2, 'held by its number and dropped on the other: ' + JSON.stringify(view.draft.sets));
console.log('PASS joins');
