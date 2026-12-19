// The valley's rules changed while its world goes on: what holds is taken, and
// what does not changes nothing.
// Run: scripts/validate.sh demos/valley
import { check, eq, test, done } from "/lib/kit/test.js";
import { made, live, refused, names, shipped, soon, DAY } from "/app/tests/worlds.js";

const m = made(), host = await m.open(), herd = () => host.world.herd;
const inRecord = () => { const { rules, course, past } = JSON.parse(m.store.text); return { rules, course, past }; };

await test('how shy they are is changed while they graze', async () => {
    await live(m, host, 20);
    const edited = shipped.deer.replace('const SHY = 24;', 'const SHY = 4;'), before = herd().each, t = host.world.time;
    check(edited !== shipped.deer, 'the rule has SHY');
    await host.change({ rule: 'deer', text: edited });
    check(host.changed('deer') && host.rule('deer') === edited, 'the rule is the new one');
    check(host.world.time >= t, 'the clock did not go back');
    eq(herd().each.map((d) => d.name), before.map((d) => d.name), 'the same deer');
    check(herd().each.every((d, i) => d.eaten >= before[i].eaten && Math.hypot(d.x - before[i].x, d.z - before[i].z) < 3), 'each is where it was, having eaten what it had');
    // Someone 15 m from the nearest: they go on grazing now, and before they would have run.
    const by = () => { const d = herd().each.reduce((a, b) => (a.x > b.x ? a : b)); return [d.x + 15, d.z]; };
    await live(m, host, 4, by, 0.5);
    check(herd().fled <= 0, 'they ran, though they are not shy');
    await host.undo();
    check(!host.changed('deer'), 'undone');
    await live(m, host, 1, by, 0.5);
    check(herd().fled > 0, 'shy again, they run');
    await live(m, host, 20);
});

for (const [what, rule, text, says] of [
    ['a rule that does not compile', 'deer', 'const A = ;\nexport default {};', /SyntaxError/],
    ['a rule that throws as it loads', 'deer', 'const a = null; a.b;\nexport default {};', /TypeError/],
    ['a rule with a part missing', 'deer', 'export default { begin() {}, step() {} };', /no pass/],
    ['a rule that is none', 'deer', 'const a = 1;', /export default/],
    ['a rule that throws in its step', 'deer', shipped.deer.replace('step(world, dt, about) {', '$& nobody();'), /nobody is not defined/],
    ['a rule that throws only when a week has gone by', 'deer', shipped.deer.replace('pass(world, seconds, about) {', '$& nobody();'), /nobody is not defined/],
    ['a rule that never ends', 'deer', shipped.deer.replace('step(world, dt, about) {', '$& while (true) {}'), /never came to an end/],
    ['a rule that makes numbers that are none', 'deer', shipped.deer.replace('d.x += going', 'd.x += undefined * going'), /x is NaN/],
    ['a rule that loses a deer', 'deer', shipped.deer.replace('herd.thirst = within(THIRST, chance) * chance();', '$& herd.each.pop();'), /not the same deer|deer are gone/],
    ['a rule that loses the grass', 'grass', shipped.grass.replace('world.grown++;', 'world.grass = null;'), /grass|null/],
]) {
    await test(`${what} changes nothing`, async () => {
        check(text !== shipped[rule], 'the rule is another');
        const was = inRecord(), t = host.world.time;
        let ticks = 0, going = true;
        const refusal = refused(host.change({ rule, text })).finally(() => { going = false; });
        while (going) { m.clock.ms += 100; const w = host.world; host.go(null); await soon(10); if (host.world !== w) ticks++; }
        const e = await refusal;
        check(says.test(e.message), `it says why: ${e.message}`);
        eq(e.rule, rule, 'and which rule');
        if (/nobody|TypeError|SyntaxError/.test(e.message) && rule === 'deer') check(e.line > 0, 'and which line');
        check(!host.changed(rule), 'the rule is as it was');
        host.save();
        eq(inRecord(), was, 'what is saved');
        eq(names(host), 'Bran,Ailsa,Iona,Morven,Skye,Una');
        await live(m, host, 2);
        check(host.world.time > t + 1, 'the world goes on');
        console.log(`       ${e.line ? `line ${e.line}: ` : ''}${e.message} (${ticks} steps meanwhile)`);
    });
}

await test('an error says its line in the rule', async () => {
    const e = await refused(host.change({ rule: 'sky', text: shipped.sky.replace('    begin(world', '    broken here\n$&') }));
    eq(e.line, shipped.sky.split('\n').findIndex((l) => l.includes('    begin(world')) + 1);
});

await test('a rule that fails only after it was taken is put back, and the world is not lost', async () => {
    const good = shipped.deer.replace('const SHY = 24;', 'const SHY = 20;');
    await host.change({ rule: 'deer', text: good });
    const late = good.replace('pass(world, seconds, about) {', `$& if (world.time > ${host.world.time + 9 * DAY}) nobody();`);
    await host.change({ rule: 'deer', text: late });
    let trouble = null;
    host.onTrouble = (e) => { trouble = e; };
    host.skip(10 * DAY);
    m.clock.ms += 1000;
    host.go(null);
    for (let i = 0; i < 600 && !trouble; i++) await soon();
    check(/put back.*nobody is not defined/.test(trouble?.message), `the host was told: ${trouble?.message}`);
    check(host.rule('deer') === good, 'it is the one before, not the one it came with');
    eq(names(host), 'Bran,Ailsa,Iona,Morven,Skye,Una');
    const t = host.world.time;
    await live(m, host, 2);
    check(host.world.time > t, 'the world goes on');
    host.close();
});

done('valley: the rules');
