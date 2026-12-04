// Each scripted style teaches the apprentice; the fitted rule moves like its
// teacher more than like the others, and plays a fresh skirmish much as its
// teacher does.
import { check, test, done } from "/lib/kit/test.js";
import { play } from "/app/arena.js";
import { STYLES } from "/app/styles.js";
import { loadRule, compileRule, pack, fitRule, rulePolicy, moveError, KNOBS } from "/app/learn.js";

const rule = compileRule(await loadRule());
const ids = Object.keys(STYLES);
const taught = {}, heldOut = {};

test('each style teaches the apprentice', () => {
    for (const id of ids) {
        const lesson = [];
        for (const seed of [1, 2, 3]) lesson.push(...play(seed, STYLES[id].make(), 60).rows);
        const packed = pack(lesson);
        const t0 = Date.now();
        taught[id] = fitRule(rule, packed);
        const held = [];
        for (const seed of [11, 12]) held.push(...play(seed, STYLES[id].make(), 60).rows);
        heldOut[id] = pack(held);
        console.log(`${id}: ${packed.n} moments, fitted in ${Date.now() - t0} ms: ` +
            KNOBS.map((k) => `${k} ${taught[id][k].toFixed(2)}`).join(', '));
    }
});

test('the apprentice of a style moves like that style', () => {
    const asWritten = rulePolicy(rule, rule.hand);
    console.log('move error on held-out play (rows: apprentice of, cols: teacher)');
    console.log('            ' + ids.map((s) => s.padStart(11)).join(''));
    console.log('as written  ' + ids.map((t) => moveError(asWritten, heldOut[t]).toFixed(3).padStart(11)).join(''));
    for (const a of ids) {
        const p = rulePolicy(rule, taught[a]);
        const errs = ids.map((t) => moveError(p, heldOut[t]));
        console.log(a.padEnd(12) + errs.map((e) => e.toFixed(3).padStart(11)).join(''));
        const own = errs[ids.indexOf(a)];
        check(errs.every((e, j) => j === ids.indexOf(a) || own < e), a + "'s apprentice is closest to " + a);
        check(own < moveError(asWritten, heldOut[a]) * 0.7, a + "'s apprentice is closer to it than the rule as written");
    }
});

test('and plays a fresh skirmish as its teacher does', () => {
    for (const id of ids) {
        const stat = (f) => { const r = [21, 22, 23].map((s) => play(s, f(), 60)); return { kills: r.reduce((a, b) => a + b.kills, 0) / 3, taken: r.reduce((a, b) => a + b.taken, 0) / 3, alive: r.filter((x) => x.alive).length }; };
        const t = stat(STYLES[id].make), ap = stat(rulePolicy(rule, taught[id]));
        console.log(`${id}: teacher ${t.kills.toFixed(1)} kills, ${t.taken.toFixed(0)} taken, ${t.alive}/3 alive; apprentice ${ap.kills.toFixed(1)} kills, ${ap.taken.toFixed(0)} taken, ${ap.alive}/3 alive`);
    }
});

done('apprentice');
