// test_shown.js — what the hand shows does what it shows: the first move at the
// first bell, and at the next ones a pile smashed into the guard beside it, dragged
// from where the hand takes it to where it lets go. Many nights.
//   bro-headless --no-gpu --grant declared,files games/shatterbank games/shatterbank/tests/test_shown.js [-- <folder for pictures>]
import { growth, gain } from '/app/floor.js';
import { PLAY } from '/app/rules.js';

const last = bro.app.argv.at(-1) || '', folder = last.startsWith('/') && !last.endsWith('.js') ? last : '';
const ok = (v, what) => { if (!v) throw new Error(what); };
ok(waitUntil(() => globalThis.shatterbank, 60000), 'the page is there');
const page = shatterbank, { ui, view } = page; page.running = false;
const go = (k = 1) => { for (let i = 0; i < k; i++) page.step(); advanceTime(17); flush(); };
const drag = ({ from, to }) => { const [ax, ay] = view.foot(from), [bx, by] = view.foot(to); mouseMove(ax, ay - 5); mouseDown(ax, ay - 5); for (let k = 1; k < 5; k++) { mouseMove(ax + (bx - ax) * k / 4, ay - 5 + (by - ay) * k / 4); go(); } mouseUp(bx, by - 5); go(4); };
let first = 0, smashed = 0;
for (let seed = 1; seed <= 12; seed++) {
    page.forget(); page.begin({ mode: 0, partners: 0, wit: 60, seed }); go(4);
    const f = () => page.state.floor;
    if (ui.lesson) { const { from, to } = ui.lesson, n = f().gold[from], had = f().gold[to]; drag(ui.lesson); ok(f().gold[to] === n + had && !f().gold[from], `night ${seed}: the first move goes where it is shown`); ok(!ui.lesson, 'and is not shown again'); first++; }
    for (let bell = 2; bell <= 4 && page.state.phase === PLAY; bell++) {
        page.state.players[0].hands = 0; for (let i = 0; i < 6000 && page.state.bell < bell; i++) { if (page.state.phase === PLAY) page.state.players[0].done = true; page.step(); } go(50);
        if (page.state.phase !== PLAY || !ui.lesson?.smash) continue;
        const { from, to, smash } = ui.lesson, o = f().guards.find((g) => g.at === to), was = o.grown, n = f().gold[from];
        ok(growth(n) && gain(o.kind, n) === smash, 'it says by how much'); if (folder && !smashed) { for (let i = 0; i < 60; i++) go(); screenshot(`${folder}/shatter-shown.png`); }
        drag(ui.lesson); ok(!f().gold[from] && f().guards.find((g) => g.at === to).grown > was, `night ${seed}, bell ${bell}: smashed as shown`); smashed++;
        ok(!ui.lesson, 'and whoever has done it is not shown it again'); break;
    }
}
ok(first === 12 && smashed >= 4, `shown: ${first} first moves, ${smashed} smashed piles`);
console.log(`SHOWN ${first} first moves, ${smashed} smashed piles`);
