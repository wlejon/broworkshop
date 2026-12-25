// lib/draw/{tree,flock,bird}.js, glide(), a stage's depth, and lib/foley/birds.js: a tree that bears what sits in it and breaks where
// it is told; a crowd that keeps the shape it is given, comes down each to its own place and takes fright from one place outward;
// one of them on its own errand, on time; and a sound for every stroke.
import { check, eq, near, test, done } from '/lib/kit/test.js';
import { createPercher, drawFlying, drawSmall } from '/lib/draw/bird.js';
import { cloth, createFlock } from '/lib/draw/flock.js';
import { glide } from '/lib/draw/move.js';
import { createStage } from '/lib/draw/stage.js';
import { createTree } from '/lib/draw/tree.js';
import { beat, cheep, chatter, flutter, wings } from '/lib/foley/birds.js';

const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d'); }, marks = (g) => { const d = g.getImageData(0, 0, g.canvas.width, g.canvas.height).data; let n = 0, x = 0, y = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) { n++; x += (i >> 2) % g.canvas.width; y += Math.floor((i >> 2) / g.canvas.width); } return { n, x: x / n, y: y / n }; };
const throws = (f, says) => { try { f(); } catch (e) { return says.test(e.message); } return false; }, far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])), grow = (more) => createTree({ crown: [[0, -300, 170], [-90, -240, 100]], fork: -110, places: 700, apart: 12, seed: 3, ...more });

test('a glide goes through its keys and stops at none between', () => {
    const f = glide([[0, [0, 5]], [1, [10, 5]], [3, [30, 9]], [4, [20, 5]]]); for (const [t, v] of [[0, [0, 5]], [1, [10, 5]], [3, [30, 9]], [4, [20, 5]], [9, [20, 5]]]) near(far(f(t), v), 0, 1e-9, `at ${t}`);
    check(Math.abs(f(1.01)[0] - f(0.99)[0]) > 0.1, 'it is under way at a key'); let jump = 0; for (let t = 0; t < 4; t += 0.01) jump = Math.max(jump, far(f(t), f(t + 0.01))); check(jump < 0.4, `no jumps: ${jump}`); near(glide([[0, 1], [2, 3]])(1), 2, 1e-9, 'numbers as well');
});
test('a place with depth agrees with the stage it is on', () => {
    const s = createStage({ width: 1000, height: 500, home: [0, -100], wide: 1000, eye: 2000, level: -80 }); s.look([50, -120, 500]); const [x, y, k] = s.place([30, -200, 0]), [u, v] = s.to([30, -200]); near(x, u, 1e-6, 'x'); near(y, v, 1e-6, 'y'); near(k, s.size(), 1e-9, 'size');
    const b = s.place([30, -80, -90000]), c = s.place([30, -80, 0]); near(b[1], c[1], 1e-6, 'what is level with the eye is on the horizon however far'); check(s.place([400, -200, -2000])[2] < k * 0.51 && s.place([400, -200, 1000])[2] > k * 1.9, 'far is small, near is big');
});
test('a tree is as thick as what it carries, and its perches are apart', () => {
    const t = grow(), n = t.nodes; check(n[0].r > 6 * Math.min(...n.map((q) => q.r)), 'a trunk and twigs'); check(n.every((q) => q.up < 0 || q.r <= n[q.up].r + 1e-9), 'nothing is thicker than what it grows from'); check(t.perches.length > 60, `${t.perches.length} perches`);
    check(t.perches.every((a, i) => t.perches.every((b, j) => i >= j || Math.hypot(a.x - b.x, a.y - b.y) >= 12)), 'apart'); const g = sheet(500, 500); g.setTransform(1, 0, 0, 1, 250, 490); t.draw(g, 0); check(marks(g).n > 6000, 'and it is drawn'); eq(JSON.stringify(grow().perches), JSON.stringify(t.perches), 'the same seed, the same tree');
});
test('a twig gives under a bird, a trunk does not, and it springs back', () => {
    const t = grow({ wind: 0 }), k = t.perches.reduce((b, p, i) => (Math.abs(p.x) > Math.abs(t.perches[b].x) ? i : b), 0), load = new Float64Array(t.perches.length), before = t.perch(k); load[k] = 6; for (let i = 0; i < 200; i++) t.step(1 / 48, load, 0); const held = t.perch(k); check(held[1] > before[1] + 2, `it dips ${(held[1] - before[1]).toFixed(1)}`);
    load.fill(1); for (let i = 0; i < 300; i++) t.step(1 / 48, load, 0); check(t.perches.every((_, i) => t.perch(i)[1] < 0), 'full, it still stands'); load.fill(0); for (let i = 0; i < 600; i++) t.step(1 / 48, load, 0); near(far(t.perch(k), before), 0, 0.2, 'and is as it was');
});
test('a branch that snaps is gone, with what was on it', () => {
    const t = grow({ wind: 0 }), line = t.lines.filter((l) => l.length > 10 && t.nodes[l[0]].up > 8)[0], cut = line[4], g = sheet(500, 500), ink = (at) => { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 500, 500); g.setTransform(1, 0, 0, 1, 250, 490); t.draw(g, at); return marks(g).n; }, whole = ink(1); t.snap(cut, 2); eq(ink(1), whole, 'whole till then'); check(ink(5) < whole - 20, 'less of it after'); check(t.perches.some((p) => p.gone === 2) && t.perches.some((p) => !p.gone), 'its perches with it, and no others');
});

const PATH = glide([[0, [-1500, -500, -600]], [3, [0, -620, -200]], [6, [1200, -560, 0]], [9, [0, -450, 0]], [30, [0, -450, 0]]]), way = cloth({ path: PATH, size: () => [220, 90, 120], fold: () => 40 });
const set = (more = {}) => { const tree = grow(); const seat = tree.perches.findIndex((p) => p.x > 40); return { tree, seat, flock: createFlock({ count: 60, until: 14, way, perches: tree, seed: 2, acts: [{ at: 6, over: 2, does: 'settle' }, { at: 11, does: 'rise', from: [150, -250, 0], fast: 600 }], solos: [{ who: 0, keeps: true, legs: [{ at: 0, from: [-900, -200, 0] }, { at: 4, go: [200, -600, 100], stops: true }, { at: 8, perch: seat }] }], ...more }) }; };
const one = set();
test('a crowd is where it is told to be, and nobody is on anybody', () => {
    for (const t of [2.5, 4, 5.5]) { const all = one.flock.at(t).filter((b) => b.i), mid = [0, 1, 2].map((k) => all.reduce((s, b) => s + b.p[k] / all.length, 0)); check(far(mid, PATH(t)) < 170, `at ${t} its middle is ${far(mid, PATH(t)).toFixed(0)} off`); let close = 0; for (const a of all) for (const b of all) if (a.i < b.i && far(a.p, b.p) < 9) close++; check(close < 4, `${close} touch`); }
    let most = 0; for (let t = 0; t < 13.9; t += 1 / 24) { const a = one.flock.at(t), b = one.flock.at(t + 1 / 24); for (let i = 0; i < 60; i++) most = Math.max(most, far(a[i].p, b[i].p) * 24); } check(most < 760 * 2.6, `the quickest goes ${most.toFixed(0)}`);
});
test('all come down, each to a place of its own; and one on its own errand', () => {
    const all = one.flock.at(10.5); check(all.every((b) => b.sits), `${all.filter((b) => !b.sits).length} are still about`); eq(new Set(all.map((b) => b.p.map((v) => v.toFixed(0)).join())).size, 60, 'none in another’s place'); check(far(one.flock.at(4)[0].p, [200, -600, 100]) < 25, 'ours was where it should be at 4');
    const land = one.flock.heard.find((h) => h.who === 0 && h.does === 'lands'); near(land.at, 8, 0.06, 'and lands on time'); near(far(one.flock.at(10)[0].p, one.tree.perch(one.seat, 10)), 0, 0.2, 'on its perch, to a step'); eq(one.flock.heard.filter((h) => h.does === 'lands').length, 60, 'every landing is written down');
});
test('a fright goes out from where it began, and one stays', () => {
    const left = one.flock.heard.filter((h) => h.does === 'leaves' && h.at > 10.9), d = (h) => Math.hypot(h.x - 150, h.y + 250); eq(left.length, 59, 'all but one go'); const near_ = left.filter((h) => d(h) < 150), far_ = left.filter((h) => d(h) > 250), mean = (l) => l.reduce((s, h) => s + h.at, 0) / l.length; check(near_.length && far_.length && mean(far_) > mean(near_) + 0.12, 'the near ones first'); check(one.flock.at(13)[0].sits, 'ours sits');
    eq(JSON.stringify(set().flock.at(12.5)), JSON.stringify(one.flock.at(12.5)), 'the same seed, the same evening'); check(throws(() => set({ count: 600 }), /599 birds are to settle and there are \d+ places/), 'too many birds are refused'); check(throws(() => set({ acts: [{ at: 1, does: 'dance' }] }), /no act 'dance'/), 'and what is no act');
});
test('a bird is drawn from every side, flying and sitting', () => {
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, g = sheet(200, 200); drawFlying(g, { to: [Math.cos(a), -0.1, Math.sin(a)], up: [0, -1, 0.3], wing: Math.cos(i), fold: 0, brake: (i % 3) / 2 }, { x: 100, y: 100, scale: 70, line: i % 2 ? 2 : 0 }); const m = marks(g); check(m.n > 500 && Math.hypot(m.x - 100, m.y - 100) < 30, `flying, ${i}: ${m.n}`); const h = sheet(300, 300); createPercher().draw(h, { x: 150, y: 260, scale: 0.9, turn: a, look: 0.4, wings: i % 2, flap: 0.5, lids: [i / 11, 0], ruffle: 1, beak: 0.5 }, { width: 3 }); check(marks(h).n > 9000, `sitting, ${i}`); }
    const g = sheet(60, 60); drawSmall(g, {}, { x: 30, y: 50, scale: 30 }); check(marks(g).n > 150, 'and small');
});
test('every stroke is heard when and where it is', () => {
    const [l, r] = wings([{ at: 0.5, near: 1, pan: -1 }, { at: 1.5, near: 0.5, pan: 1 }], { seconds: 2 }), sum = (x, a, b) => { let s = 0; for (let i = a * 48000; i < b * 48000; i++) s += x[i] ** 2; return s; }; check(sum(l, 0.5, 0.7) > 100 * sum(r, 0.5, 0.7) && sum(r, 1.5, 1.7) > 100 * sum(l, 1.5, 1.7), 'each to its side'); eq(sum(l, 0, 0.5) + sum(l, 0.8, 1.4), 0, 'and nothing between'); near(sum(r, 1.5, 1.7) / sum(l, 0.5, 0.7), 0.25, 0.2, 'half as near');
    for (const x of [beat(), flutter({ seconds: 0.5 }), cheep(), cheep({ says: 'grump' }), ...chatter({ seconds: 1 })]) { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); check(m > 0.3 && m <= 1.0001 && x.every(Number.isFinite), 'sound'); } check(throws(() => cheep({ says: 'moo' }), /no bird here says 'moo'/), 'no bird says moo');
});
done('flock');
