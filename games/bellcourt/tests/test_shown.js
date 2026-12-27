// The first deed as the hand shows it, done by clicking where it points, over many courts:
// the button is there, the court shows beforehand what it would do, and the click does it.
const out = bro.app.argv.at(-1);
waitUntil(() => globalThis.bellcourt, 60000);
const page = bellcourt, { ui, view } = page; page.running = false;
const go = (k = 1) => { for (let i = 0; i < k; i++) page.step(); advanceTime(17); flush(); };
const until = (done, long) => { for (const end = Date.now() + long; Date.now() < end && !done();) go(); return done(); };
let shown = 0, none = 0;
for (let seed = 21; seed < 33; seed++) {
    const partners = seed % 3;
    page.begin({ partners, wit: 50, seed, mode: 0 });
    mouseMove(5, 5); go(4);
    until(() => page.state.players.filter((p) => p.on).length === partners + 1, 4000); go(4);
    const l = ui.lesson; if (!l) { none++; continue; }
    const s = page.state, m = s.masks.find((o) => o.id === l.id), [x, y] = view.centre(m.x, m.y);
    mouseMove(x, y); click(x, y); go(8);
    assert(ui.chosen === l.id, `${seed}: a click where the hand points chooses that mask`);
    const b = view.buttons().find((o) => o.sign === l.sign);
    assert(b && b.ok, `${seed}: what the hand shows can be done: ${l.sign}`);
    mouseMove(5, 5);
    assert(until(() => view.trying()?.sign === l.sign, 5000), `${seed}: the court shows it before it is done`);
    if (!shown) screenshot(out + '/bell-shown.png');
    for (const from = performance.now(); performance.now() - from < 300;) go(); // (A second click at once would count as a double click.)
    const deeds = s.players[ui.me].deeds;
    mouseMove(b.x, b.y); go(2); click(b.x, b.y); go(8);
    assert(page.state.players[ui.me].deeds === deeds - 1, `${seed}: and the click does it`);
    assert(!ui.lesson, `${seed}: then the hand is gone`);
    shown++;
}
console.log(`SHOWN ${shown} first deeds, ${none} courts without one`);
assert(shown >= 8, 'most courts show one');
