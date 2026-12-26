// lib/still: things on a table, what shows of them, and somebody who draws it.
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';
import { box, flat, named, posed, tube, turned } from '/lib/still/solids.js';
import { cup, key, table, toast, windowWall } from '/lib/still/things.js';
import { borders, look } from '/lib/still/seen.js';
import { PERSON, drawn, loosely, made } from '/lib/still/drawer.js';

const VIEW = { eye: [0, 0.6, 1.5], at: [0, 0, 0], page: [600, 440], focal: 700 }, long = (p) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0), all = (s) => s.reduce((n, l) => n + long(l.points), 0);
const top = () => named('table', flat([[-0.6, -0.4], [0.6, -0.4], [0.6, 0.4], [-0.6, 0.4]], { part: 'top', high: 0.03 })).map((s) => posed(s, { at: [0, -0.03, 0] })).flat();
const scene = () => [top(), named('cup', posed(cup({ full: 0.7 }), { at: [0.1, 0, 0.1] })), named('box', posed(box([0.12, 0.1, 0.08]), { at: [-0.2, 0, 0] }))];

test('uprights stay upright on the page, and what is looked at is at its middle', () => {
    const s = look(scene(), VIEW), [x, y] = s.to([0, 0, 0]); near(x, 300, 0.01); near(y, 220, 0.01);
    near(s.to([-0.5, 0, 0])[0], s.to([-0.5, 0.4, 0])[0], 0.01); check(Math.abs(look(scene(), { ...VIEW, upright: false }).to([-0.5, 0, 0])[0] - look(scene(), { ...VIEW, upright: false }).to([-0.5, 0.4, 0])[0]) > 5);
});
test('the back edges of a box do not show through it, and the coffee not through the cup', () => {
    const s = look(named('box', posed(box([0.12, 0.1, 0.08]), { turn: 0.6 })), VIEW); eq(s.lines.filter((l) => l.kind === 'edge' && l.long > 8).length, 9);
    const c = look(named('cup', cup({ full: 0.7 })), VIEW), below = c.to([0, 0.05, 0.041])[1]; check(!c.lines.some((l) => l.part === 'in it' && l.points.some((p) => p[1] > below)), 'the surface inside is seen only over the rim');
});
test('a floor that passes behind the eye is seen up to the page', () => { const w = windowWall(), s = look(w.solids, { ...VIEW, at: [0, -0.3, 0] }); eq(s.partAt(300, 435), 'floor'); eq(s.partAt(20, 200), 'wall'); });
test('the sun comes in at the window and not through the wall', () => {
    const w = windowWall(), sun = [-0.42, 0.6, -0.68], s = look([w.solids, top()], { ...VIEW, sun, through: w.through }), lit = []; for (let y = 0; y < 440; y += 4) for (let x = 0; x < 600; x += 4) if (s.whose(x, y) === 'table') lit.push(s.sunny(x, y)); const share = lit.filter(Boolean).length / lit.length; check(share > 0.15 && share < 0.85, `${share}`); check(s.lines.some((l) => l.kind === 'shadow'));
});
test('something standing in the sun is dark behind', () => { const s = look(scene(), { ...VIEW, sun: [-0.6, 0.5, 0] }), b = s.to([-0.08, 0, 0.0]), free = s.to([-0.4, 0, 0.0]); check(!s.sunny(...b)); check(s.sunny(...free)); check(s.dark(...b) > s.dark(...free) + 0.2); });
test('what is in shade still has a side to the light', () => { const s = look([named('wall', posed(box([2, 1, 0.02]), { at: [0, 0, -0.4] })), named('post', turned([[0, 0], [0.08, 0], [0.08, 0.3], [0, 0.3]]))], { ...VIEW, sun: [-0.8, 0.5, -0.5] }), [l, r] = [-0.06, 0.06].map((x) => s.to([x, 0.15, 0.05])); check(!s.sunny(...l) && !s.sunny(...r)); check(s.dark(...r) > s.dark(...l) + 0.05, `${s.dark(...l)} ${s.dark(...r)}`); });
test('lines of shade go another way on another side', () => { const b = look(named('box', posed(box([0.3, 0.25, 0.3]), { turn: 0.6 })), VIEW), ways = new Set(drawn(b, { drift: 0, wander: 0, tremor: 0, haste: 0, tones: [{ from: 0, every: 8, planes: [0, 1.5, 0.7] }] }).filter((s) => s.tone && long(s.points) > 20).map((s) => { const [a, c] = [s.points[0], s.points.at(-1)]; return Math.round(Math.atan2(c[1] - a[1], c[0] - a[0]) * 10) / 10; })); eq([...ways].sort(), [0, 0.7, 1.5]); });
test('wire is one line, and a rod has an outline', () => { eq(look(tube([[-0.1, 0, 0], [0.1, 0, 0]], 0.001), VIEW).lines.length, 1); check(look(tube([[-0.1, 0, 0], [0.1, 0, 0]], 0.01), VIEW).lines[0].kind === 'outline'); });
test('a sheet with a hole is open there', () => { const s = look([named('under', posed(top(), { at: [0, -0.02, 0] })), named('key', posed(key({ long: 0.4 }), { at: [0, 0, 0] }))], VIEW); eq(s.whose(...s.to([-0.4 * 0.31, 0.002, 0])), 'under'); eq(s.whose(...s.to([0.05, 0.002, 0])), 'key'); });
test('a bite is gone out of the toast, and its edge does not cross itself', () => {
    const o = toast({ bites: [[-0.03, -0.066, 0.03], [0.012, -0.066, 0.031]] }).lines[0].points, cross = (a, b, c) => (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]); let n = 0; for (let i = 0; i < o.length; i++) for (let j = i + 2; j < o.length - (i ? 0 : 1); j++) { const [a, b, c, d] = [o[i], o[(i + 1) % o.length], o[j], o[(j + 1) % o.length]]; if (cross(a, b, c) * cross(a, b, d) < -1e-16 && cross(c, d, a) * cross(c, d, b) < -1e-16) n++; } eq(n, 0); check(!o.some((p) => Math.hypot(p[0] + 0.03, p[2] + 0.066) < 0.026));
});
test('the border of a mask is one closed line', () => { const b = borders((x, y) => x > 3 && x < 12 && y > 3 && y < 9, 20, 20); eq(b.length, 1); });

const seen = look(scene(), VIEW);
test('the same person draws the same, another does not', () => { const a = JSON.stringify(drawn(seen, { haste: 0.5 })), b = JSON.stringify(drawn(seen, { haste: 0.5 })), c = JSON.stringify(drawn(seen, { haste: 0.5 }, { seed: 2 })); eq(a, b); check(a !== c); });
test('what is not cared for is not there; what is cared for less is begun', () => {
    const none = drawn(seen, { care: { box: 0 } }); check(!none.some((s) => s.thing === 'box')); check(none.some((s) => s.thing === 'cup'));
    const of = (care) => all(drawn(seen, { again: 0, haste: 0, care: { box: care } }).filter((s) => s.thing === 'box')), whole = of(1), some = of(0.25); check(some > whole * 0.2 && some < whole * 0.8, `${some} of ${whole}`);
});
test('things come in the order they are looked at', () => { const s = drawn(seen, { order: ['box', 'cup', 'table'] }).map((l) => l.thing); eq([...new Set(s)], ['box', 'cup', 'table']); });
test('patience ends, in the middle of a line', () => { const s = drawn(seen, { patience: 900, order: ['cup'] }); near(all(s), 900, 12); check(all(drawn(seen)) > 1800); const last = s.at(-1).points; check(last.at(-1)[2] < last[0][2], 'it is lifted, not cut'); });
test('a quick hand is further from the thing than a slow one, and less so on what it cares for', () => {
    const lines = seen.lines.filter((l) => l.thing === 'cup').map((l) => l.points), to = ([x, y], [a, b], [c, d]) => { const l = (c - a) ** 2 + (d - b) ** 2, t = l ? Math.min(1, Math.max(0, ((x - a) * (c - a) + (y - b) * (d - b)) / l)) : 0; return Math.hypot(x - a - t * (c - a), y - b - t * (d - b)); };
    const off = (h) => { const p = drawn(seen, { drift: 0, tremor: 0, again: 0, wander: 0, ...h }).filter((l) => l.thing === 'cup').flatMap((l) => l.points); return p.reduce((s, a) => s + Math.min(...lines.flatMap((l) => l.slice(1).map((b, i) => to(a, l[i], b)))), 0) / p.length; };
    const slow = off({ haste: 0 }), quick = off({ haste: 1, care: { cup: 0.5 } }), quickButFond = off({ haste: 1, care: { cup: 1 } }); check(slow < quick, `${slow} ${quick}`); check(quickButFond < quick, `${quickButFond} ${quick}`);
});
test('shade is laid only where it is dark, and a zigzag is not lifted', () => {
    const t = { from: 0.3, every: 6, things: ['box'] }, h = { drift: 0, wander: 0, tremor: 0, haste: 0 }, one = drawn(seen, { ...h, tones: [t] }).filter((s) => s.tone), zig = drawn(seen, { ...h, tones: [{ ...t, zigzag: true }] }).filter((s) => s.tone); check(one.length > 3, `${one.length}`); check(zig.length < one.length / 2, `${zig.length} of ${one.length}`); const p = one.flatMap((s) => s.points), out = p.filter(([x, y]) => seen.whose(x, y) !== 'box' || seen.dark(x, y) < 0.3); check(out.length < p.length * 0.05, `${out.length} of ${p.length}`);
});
test('a small corner is kept', () => { const k = look(named('key', posed(key(), { lean: 0.8, scale: 5 })), VIEW), p = drawn(k, { haste: 0.4, drift: 0, wander: 0, tremor: 0 }).flatMap((s) => s.points), turns = k.lines.flatMap((l) => l.points.filter((b, i, q) => { const a = q[i - 1], c = q[i + 1]; if (!a || !c) return false; const t = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); return Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) > 1; })), far = turns.map((t) => Math.min(...p.map((q) => Math.hypot(q[0] - t[0], q[1] - t[1])))); check(turns.length >= 8, `${turns.length} corners`); check(Math.max(...far) < 3, `${far.map((v) => v.toFixed(1))}`); });
test('a name nobody sees is refused', () => { throws(() => drawn(seen, { care: { cups: 1 } }), /nothing called 'cups'/); });
test('colour goes a little past the line and a little short of it', () => { const f = loosely((x) => (x < 100 ? 1 : 0), { stray: 8, soft: 1 }), ends = Array.from({ length: 60 }, (_, i) => { let x = 80; while (f(x, i * 20) > 0.5) x += 0.5; return x; }); check(Math.min(...ends) < 98 && Math.max(...ends) > 102, `${Math.min(...ends)} ${Math.max(...ends)}`); check(ends.every((x) => Math.abs(x - 100) < 10)); });
test('a line of no length is not a line', () => { eq(made([[3, 3]], PERSON, 1), null); });
test('a table has its nick, its ring and a card under its leg', () => { const t = table({ ring: [0, 0, 0.08] }); check(t.some((s) => s.part === 'card')); check(t[0].lines.filter((l) => l.kind === 'mark').length >= 4); check(turned([[0, 0], [0.1, 0.1, 'rim']]).lines.length === 1); });
done('test_still');
