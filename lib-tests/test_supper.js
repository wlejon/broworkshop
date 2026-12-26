// lib/supper and lib/knock.js: an evening planned for one pair of hands, the table it is drawn on, and two knocks heard in a kitchen
import { check, done, near, test, throws } from '/lib/kit/test.js';
import { chop, fry, pour } from '/lib/foley/cook.js';
import { bar, cup, dice, disc, knock, lay, panel } from '/lib/foley/touch.js';
import { createKnock } from '/lib/knock.js';
import { createCounter } from '/lib/supper/counter.js';
import { clock, createSupper } from '/lib/supper/plan.js';

const STEPS = [
    { id: 'oven', do: 'Oven on', hands: 1, then: 10, thing: 'dial' }, { id: 'slice', do: 'Slice potatoes', hands: 6, thing: 'board' }, { id: 'in', do: 'Potatoes in', hands: 1, then: 40, hold: 5, after: ['oven', 'slice'], thing: 'tin', shows: 'potatoes' },
    { id: 'trim', do: 'Trim the beans', hands: 5, thing: 'beans' }, { id: 'water', do: 'Water on', hands: 1, then: 8, hold: 15, thing: 'pot', shows: 'lid' }, { id: 'beans', do: 'Beans in', hands: 0.5, then: 4, hold: 2, after: ['water', 'trim'], thing: 'pot', shows: 'beans' }, { id: 'drain', do: 'Drain them', hands: 1, hold: 8, after: ['beans'], thing: 'pot' },
    { id: 'lay', do: 'Lay the table', hands: 3, thing: 'plates' }, { id: 'out', do: 'Potatoes out', hands: 1, hold: 10, after: ['in'], thing: 'tin' },
], EAT = 20 * 60, FROM = 18 * 60 + 30;
/** An evening with a cook who takes `took(step)` minutes; gives when each was asked and done, and what was said. */
function evening(took = (s) => s.hands, o = {}) { const s = createSupper({ steps: STEPS }, { eat: EAT, now: FROM, ...o }), log = new Map(), said = []; let from = null, t = FROM, v; for (; t < 22 * 60; t = Math.round((t + 0.1) * 10) / 10) { v = s.at(t); if (said.at(-1)?.[0] !== v.says[0]) said.push([...v.says, t]); if (v.over) break; if (v.step) { from ??= t; if (t - from >= took(v.step) - 0.01) { s.done(t); log.set(v.step.id, { from, to: t }); from = null; } } } return { s, log, said, ends: t, eat: s.eat }; }

test('supper is ready when it was wanted, everything in its order and nothing kept waiting too long', () => {
    const { log, eat } = evening(); check(eat === EAT, `eaten at ${clock(eat)}`); check(log.size === STEPS.length, 'all of it done');
    for (const s of STEPS) for (const a of s.after ?? []) { const p = STEPS.find((q) => q.id === a), gap = log.get(s.id).from - log.get(a).to - (p.then ?? 0); check(gap > -0.15 && gap <= (p.hold ?? Infinity) + 0.6, `${s.id} ${gap.toFixed(1)} after ${a}`); }
    const last = Math.max(...[...log.values()].map((l) => l.to)); check(last <= EAT + 0.2 && last > EAT - 11, `the last thing at ${clock(last)}`);
});
test('it says one thing at a time, and leaves the free time in one piece', () => {
    const { said } = evening(), free = said.filter((s) => s[0].startsWith('Nothing till')).map((s) => { const [h, m] = s[0].slice(13).split(':').map(Number); return (h + 12) * 60 + m - s[2]; }).filter((f, i) => i > 0); check(Math.max(...free) > 0.6 * free.reduce((a, b) => a + b, 0), `the longest ${Math.max(...free)}, of ${free.map((f) => f.toFixed(0))}`);
    const s = createSupper({ steps: STEPS }, { eat: EAT, now: FROM }); check(/^Nothing till [67]:\d\d$/.test(s.at(FROM).says[0]) || s.at(FROM).step, s.at(FROM).says[0]);
});
test('being late is taken from the free time first, and only then moves supper, by five minutes and no more than it must', () => {
    const early = evening((s) => s.hands + (s.id === 'trim' ? 9 : 0)); check(early.eat === EAT, `nine minutes over the beans: still ${clock(early.eat)}`);
    const slow = evening((s) => s.hands + (s.id === 'in' ? 14 : 0)); check(slow.eat > EAT && slow.eat <= EAT + 15 && slow.eat % 5 === 0, `fourteen before the oven: ${clock(slow.eat)}`); check(slow.log.size === STEPS.length, 'and all of it is still done');
    const born = createSupper({ steps: STEPS }, { eat: EAT, now: EAT - 30 }); born.at(EAT - 30); check(born.eat > EAT && born.eat < EAT + 45, `begun half an hour before: ${clock(born.eat)}`);
});
test('what will not wait comes before what is being done, which then comes again', () => {
    const s = createSupper({ steps: STEPS }, { eat: EAT, now: FROM }), seen = []; let away = 0; for (let t = FROM; t < 21 * 60; t += 0.1) { const v = s.at(t), id = v.step?.id; if (id && seen.at(-1) !== id) { seen.push(id); away = t; } if (id && id !== 'water' && t - away > v.step.hands) s.done(t); else if (id === 'water' && seen.includes('out')) s.done(t); } check(seen.indexOf('out') > seen.indexOf('water') && seen.lastIndexOf('water') > seen.indexOf('out'), seen.join(' '));
});
test('a slower cook is believed, the next thing can be begun early, and a knock too many is taken back', () => {
    check(evening((s) => s.hands * 1.5).s.pace > 1.15, 'slower'); near(evening().s.pace, 1, 0.08, 'as the recipe says');
    const s = createSupper({ steps: STEPS }, { eat: EAT, now: FROM - 30 }); check(!s.at(FROM - 30).step, 'nothing yet'); const n = s.done(FROM - 30); check(n && s.at(FROM - 30).step === n, 'begun at once'); s.done(FROM - 28); check(s.at(FROM - 28).step !== n, 'done'); s.back(); check(s.at(FROM - 28).step === n, 'not done');
});
test('a recipe that cannot be is refused', () => {
    throws(() => createSupper({ steps: [{ id: 'a', do: 'A', after: ['b'] }, { id: 'b', do: 'B', after: ['a'] }] }, { eat: 1, now: 0 }), /wait for itself/); throws(() => createSupper({ steps: [{ id: 'a', do: 'A', after: ['c'] }] }, { eat: 1, now: 0 }), /not a step/);
});
test('on the table what is sooner is nearer, and it jumps when one knocks', () => {
    const c = document.createElement('canvas'); c.width = 600; c.height = 420; const g = c.getContext('2d'), t = createCounter({ width: 600, height: 420 }), thing = (away) => ({ thing: 'pot', for: 'x', away, now: away === 0, shows: 'lid', going: false, part: 1 }), blue = () => { const d = g.getImageData(0, 0, 600, 420).data; let n = 0, y = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 2] > d[i] + 50 && d[i + 2] > 80 && i / 4 / 600 > 118) { n++; y += Math.floor(i / 4 / 600); } return { n, y: y / n }; }, view = (away) => ({ things: [thing(away)], away: 60, left: 1, free: 0, eating: false, over: false });
    const seen = [40, 10, 0].map((a, i) => { t.draw(g, view(a), { now: 1110, seconds: i * 100 }); for (let k = 1; k < 40; k++) t.draw(g, view(a), { now: 1110, seconds: i * 100 + k * 0.2 }); return blue(); }); check(seen[0].n > 30 && seen[1].n > 3 * seen[0].n && seen[2].n > 2 * seen[1].n && seen[2].y > seen[1].y && seen[1].y > seen[0].y, JSON.stringify(seen));
    t.knocked(300, 2); t.draw(g, view(0), { now: 1110, seconds: 300.1 }); check(blue().y < seen[2].y - 3, `${blue().y} from ${seen[2].y}`);
});

const RATE = 48000, table = panel({ long: 0.8, wide: 0.5, thick: 0.03, rests: 0.1 }), knuckle = { ...bar({ of: 'hand', long: 0.08, wide: 0.02, thick: 0.02 }), skin: 4e7 }, ears = (x, gain = 1) => { const got = [], k = createKnock({ rate: RATE, heard: (n) => got.push(n) }); for (let i = 0; i < x.length; i += 1024) k.push(x.subarray(i, i + 1024).map((v) => v * gain)); return got; };
const scene = (seconds, put) => { const out = new Float32Array(seconds * RATE); put(out); return out; }, raps = (out, at, many, gap = 0.24, speed = 0.7, seed = 1) => { for (let i = 0; i < many; i++) lay(out, knock(table, knuckle, { speed: speed * (1 - 0.12 * (i % 2)), mass: 0.25, round: 0.008, held: [0.05, 0.02], seconds: 0.4, seed: seed + i }), at + i * gap); };
test('two knocks are heard, loud or soft, quick or slow, and three as three', () => {
    for (const [gap, speed] of [[0.16, 0.7], [0.25, 0.3], [0.4, 1.2], [0.3, 0.7]]) { const x = scene(4, (o) => raps(o, 1.2, 2, gap, speed)); check(ears(x, 0.5).join() === '2', `${gap} s at ${speed} m/s: ${ears(x, 0.5)}`); } check(ears(scene(4, (o) => raps(o, 1, 3)), 0.5).join() === '3', 'three'); check(ears(scene(8, (o) => { raps(o, 1, 2); raps(o, 5, 2, 0.3); }), 0.5).join() === '2,2', 'and again');
});
test('two knocks are heard over a pan and a tap', () => {
    // (Both a metre off, as the hand is; three evenings of it.)
    for (const seed of [1, 2, 3]) { const x = scene(6, (o) => { lay(o, fry([{ at: 0, add: 'onions', grams: 200 }], { seconds: 6, start: 160, seed }).sound, 0, 1); lay(o, pour({ into: null, seconds: 5, seed }).sound, 0.5, 1); raps(o, 3, 2, 0.25, 0.9, seed); }); check(ears(x, 0.5).join() === '2', `${seed}: heard ${JSON.stringify(ears(x, 0.5))}`); }
});
test('what a kitchen does is not a knock', () => {
    const r = dice(4), not = {
        chopping: scene(8, (o) => { for (let t = 0.5, i = 0; t < 7; t += 0.27 + 0.05 * r(), i++) lay(o, chop({ seed: i }), t); }), plate: scene(4, (o) => lay(o, knock(disc(), table, { speed: 0.5 }), 1)), forks: scene(5, (o) => { for (let i = 0; i < 7; i++) lay(o, knock(bar(), bar(), { speed: 0.4, seed: i }), 1 + i * 0.13 + 0.1 * r()); }), glasses: scene(4, (o) => { lay(o, knock(cup(), cup(), { speed: 0.3 }), 1); lay(o, knock(cup(), cup(), { speed: 0.3, seed: 2 }), 1.3); }),
        frying: fry([{ at: 0, add: 'onions', grams: 200 }], { seconds: 6, start: 160 }).sound, tap: pour({ into: null, seconds: 4 }).sound, one: scene(4, (o) => raps(o, 1, 1)), steps: scene(8, (o) => raps(o, 0.5, 10, 0.55)), quiet: new Float32Array(4 * RATE),
    }; for (const [name, x] of Object.entries(not)) check(!ears(x, 0.5).length, `${name}: ${ears(x, 0.5)}`);
});
done('supper');
