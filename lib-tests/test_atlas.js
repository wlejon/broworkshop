// lib/atlas: land worn by its rivers, lines and ways over it, a town, and names that do not come and go.
import { land, surface } from '/lib/atlas/land.js';
import { rivers, thin, lengthOf } from '/lib/atlas/lines.js';
import { whole } from '/lib/kit/steps.js';
import { sites, routes, neighbours, way } from '/lib/atlas/routes.js';
import { naming } from '/lib/atlas/names.js';
import { labels } from '/lib/atlas/labels.js';
import { town } from '/lib/atlas/town.js';

// A ridge down the middle, the sea to the west.
const L = land({ wide: 60, high: 40, cell: 0.5, seed: 3, peak: 1200, beyond: 6, steps: 30, ground: x => x - 8, rise: x => 0.05 + Math.exp(-(((x - 38) / 8) ** 2)) });
assert(Math.abs(Math.max(...L.z) - 1200) < 60, 'as high as was asked: ' + Math.max(...L.z));
let up = 0, stuck = 0; for (let c = 0; c < L.to.length; c++) { const r = L.to[c]; if (L.sea[c]) continue; if (r >= 0 && L.z[r] > L.z[c] + 1e-3) up++; let s = c, n = 0; while (s >= 0 && !L.sea[s] && n++ < 5000) s = L.to[s]; if (n >= 5000) stuck++; }
assert(up === 0, 'no water runs uphill: ' + up); assert(stuck === 0, 'and all of it gets away: ' + stuck);
assert(L.height(2, 20) < 0 && L.height(38, 20) > 300, 'sea and ridge lie where they were put');
assert(Math.abs(surface(L).height(31.3, 12.7) - L.height(31.3, 12.7)) < 1e-9, 'kept land answers as made land does');

const R = whole(rivers(L, { from: 8 })); assert(R.length > 4, 'rivers: ' + R.length);
for (const r of R) if (r.into) { const [x, y] = r.line.at(-1), d = Math.min(...r.into.line.map(p => Math.hypot(p[0] - x, p[1] - y))); assert(d < 0.12, 'a side stream ends on the river it joins, not ' + d.toFixed(3) + ' km off'); }
const wave = Array.from({ length: 200 }, (_, i) => [i / 10, Math.sin(i / 10)]), few = thin(wave, 0.02); assert(few.length < 60 && Math.abs(lengthOf(few) - lengthOf(wave)) < 0.1, 'thinned, and the same line');

const P = whole(sites(L, { count: 12, apart: 5, edge: 2, open: 1 })), roads = routes(L, P, neighbours(P)); assert(P.every(p => p.height > 0), 'nobody settles in the sea');
assert(roads.missed.length === 0, 'every pair on one shore is joined'); assert(roads.every(r => r.line.every(([x, y]) => L.height(x, y) > -8)), 'and no road goes through the sea');
const w = way(L, roads, P, 0, 7), straight = Math.hypot(P[0].x - P[7].x, P[0].y - P[7].y); assert(w.km >= straight * 0.97 && w.km < straight * 4, `a way of ${w.km.toFixed(1)} km for ${straight.toFixed(1)}`);
assert(Math.hypot(w.line[0][0] - P[0].x, w.line[0][1] - P[0].y) < 0.5 && Math.hypot(w.line.at(-1)[0] - P[7].x, w.line.at(-1)[1] - P[7].y) < 0.5, 'from the one place to the other');
let jump = 0; for (let i = 1; i < w.line.length; i++) jump = Math.max(jump, Math.hypot(w.line[i][0] - w.line[i - 1][0], w.line[i][1] - w.line[i - 1][1])); assert(jump < 1.2, 'in one piece: ' + jump);
assert(way(L, [], P, 0, 7) === null, 'no road, no way');

const N = naming({ seed: 4 }), all = Array.from({ length: 600 }, () => N.place({ why: ['river'] })); assert(new Set(all).size === 600, 'no name twice');
let refused = ''; try { N.of('volcano'); } catch (e) { refused = e.message; } assert(refused.includes('peak'), 'a kind it lacks is refused, with those it has');

const T = whole(town({ x: 0, y: 0, radius: 0.5, seed: 2, ways: [[[-2, 0], [2, 0.1]]], free: x => x < 0.25 })), h = T.houses; assert(h.length / 5 > 100, 'houses: ' + h.length / 5); let wet = 0; for (let i = 0; i < h.length; i += 5) if (h[i] > 0.27) wet++; assert(wet === 0, 'none where it may not be built');

// Names: tried at every scale, none lies on another that shows, and none goes once it is in.
const list = P.map((p, i) => ({ text: `Place ${i}`, at: [p.x, p.y], font: '14px sans-serif', dot: 4, rank: 50 - i })); for (const r of R.slice(0, 5)) list.push({ text: 'River', line: r.line, font: 'italic 12px sans-serif', every: 300, rank: 5 });
const S = labels({ from: 5, to: 400 }), first = list.slice(0, 6); whole(S.add(first)); const stood = S.all.map(n => [n, n.shows, n.dx, n.dy]); whole(S.add(list.slice(6))); assert(stood.length > 3 && stood.every(([n, ...at]) => [n.shows, n.dx, n.dy].every((v, i) => v === at[i])), 'names added later move none that is there');
const boxed = (n, s) => [n.at[0] * s + n.dx, n.at[1] * s + n.dy - n.tall / 2, n.at[0] * s + n.dx + n.wide, n.at[1] * s + n.dy + n.tall / 2];
for (let s = 5; s <= 400; s *= 1.09) { const on = S.all.filter(n => !n.line && S.shown(n, s) > 0).map(n => boxed(n, s)); for (let i = 0; i < on.length; i++) for (let j = 0; j < i; j++) { const [a, b] = [on[i], on[j]]; assert(!(a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]), `two names lie on each other at ${s.toFixed(1)}`); } }
assert(S.all.filter(n => !n.line).length === P.length, 'near enough, every place has its name'); for (const n of S.all) { let was = 0; for (let s = 5; s < 400; s *= 1.05) { const k = S.shown(n, s); assert(k >= was - 1e-9, 'a name that is in stays in'); was = k; } }
refused = ''; try { whole(labels().add([{ text: 'x', font: '12px a' }])); } catch (e) { refused = e.message; } assert(refused.includes('at: [x, y]'), 'a name with no place is refused');
console.log('RESULT PASS');
