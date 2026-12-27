// test_shown.js — the first move as the hand shows it: every piece dragged from
// where the hand takes it up to where the hand lets go of it lies there afterwards,
// and together they are a circuit. Many nights, one after the other.
//   bro-headless --grant declared,files games/vault games/vault/tests/test_shown.js
import { onBench, BENCHES } from '/app/rules.js';
import { isCircuit } from '/app/sets.js';

const ok = (v, what) => { if (!v) throw new Error(what); };
ok(waitUntil(() => globalThis.vault, 20000), 'the page is there');
document.getElementById('go').click();
ok(waitUntil(() => vault.state), 'Start starts');
vault.running = false;
const go = (k) => { for (let i = 0; i < k; i++) { vault.step(); advanceTime(17); flush(); } };
let shown = 0, none = 0;
for (let seed = 1; seed <= 20; seed++) {
    vault.forget(); vault.begin({ partners: 0, seed }); go(150);
    const { lesson } = vault.ui, { state, view } = vault;
    if (!lesson?.moves.length) { none++; continue; }
    shown++;
    const b = lesson.moves[0][1], before = onBench(state, b).length, moves = lesson.moves.map(([id]) => id), ways = view.shownWays(lesson, state);
    ok(ways.length === moves.length && lesson.moves.every((m) => m[1] === b), `night ${seed}: all of it goes to one bench`);
    for (const { id, to } of ways) {
        const a = view.pieceAt(id); mouseMove(a.x, a.y); mouseDown(a.x, a.y); mouseMove((a.x + to[0]) / 2, (a.y + to[1]) / 2); mouseMove(...to); mouseUp(...to); go(12);
    }
    const lies = onBench(state, b);
    ok(moves.every((id) => lies.includes(id)) && lies.length === before + moves.length && isCircuit(lies), `night ${seed}: dragged as shown it lies there: ${JSON.stringify([b, moves, lies, vault.state.players[0].plan])}`);
}
ok(shown >= 15, `a first move is shown in nearly every night: ${shown}, not in ${none}`);
console.log(`shown ${shown}, none ${none}`);
