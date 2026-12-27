// What Hint shows never leaves the climb worse off than striking as things lie; and whoever
// has brought a keeper down meets the one of the same floor again, on another stair.
import { view } from '/app/main.js';
import { forecast } from '/app/rules.js';
import { find, withPlan } from '/lib/together/table.js';
const run = (ms) => { for (let t = 0; t < ms; t += 16) advanceTime(16); };
view.party(false);
let lit = 0, spared = 0;
for (let seed = 1; seed <= 12; seed++) {
    view.alone(seed, 0); run(200);
    const s = view.s, hand = s.seats[0].hand;
    // Half of them on a second turn, when what stands there sleeps unless it is remade.
    if (seed % 2) { s.keeper.turn = 1; s.started = s.table.map((t) => [...t]); s.keeper.life = s.keeper.full = 900; }
    const now = forecast(s), first = find(s.table, hand, { deep: 3, tries: 4000 });
    document.querySelector('#hint').click(); run(50);
    const shown = [...document.querySelectorAll('.piece.shown:not([hidden])')].map((e) => +e.dataset.id);
    if (!shown.length) { if (first && forecast({ ...s, table: withPlan(s.table, first.plan).map((o) => o.ids) }).life > now.life) spared++; continue; }
    lit++;
    const plans = [first, ...hand.map((id) => find(s.table, [id], { deep: 2, tries: 500 }))].filter((o) => o && o.plan.flat().every((id) => shown.includes(id)) && o.plan.flat().length === shown.length);
    assert(plans.some((o) => forecast({ ...s, table: withPlan(s.table, o.plan).map((x) => x.ids) }).life <= now.life), 'seed ' + seed + ': what is shown helps');
}
assert(lit > 5, 'most hands have one: ' + lit);
view.alone(17, 0); run(3000);
const s = view.s; s.keeper.life = 1; document.querySelector('#ready').click();
assert(waitUntil(() => { run(100); return view.s.phase === 'spoils'; }), 'won');
run(4000); assert(!view.stage.sinking, 'it has gone down');
view.alone(18, 0);
assert(waitUntil(() => { run(100); return view.stage.sinking; }), 'on another stair the keeper of the same floor stands there');
console.log('PASS hint: ' + lit + ' shown, ' + spared + ' better left');
