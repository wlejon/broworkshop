// The country and everything on it: `raise` makes the land, `settle` the rivers, places, ways and names. `keep(name, make)`
// may answer with what an earlier run made, for the two parts that take long. The rest is made in steps (lib/kit/steps.js), and
// `add(kind, things)` hears of what there is as it comes.
import { country, WIDE, HIGH } from './country.js';
import { noiseOf, surface } from '/lib/atlas/land.js';
import { rivers } from '/lib/atlas/lines.js';
import { whole } from '/lib/kit/steps.js';
import { sites, routes, neighbours } from '/lib/atlas/routes.js';
import { naming } from '/lib/atlas/names.js';
import { areas } from './areas.js';

// The great towns have names of their own; the rest are called by where they are.
const CHIEF = ['Farringate', 'Arrenhaven', 'Sennford', 'Sorrelby', 'Sennaham', 'Glasmeet', 'Corriemeet'];
// Land without what works on it, to be kept, and with it again.
const bare = ({ height, slope, noise, ...rest }) => rest, shaped = r => ({ ...r, ...surface(r), noise: noiseOf(5) });

export async function raise({ keep }) {
    return { L: shaped(await keep('land', () => bare(country()))), N: naming({ seed: 12 }), R: [], P: [], roads: [], rail: [], ferries: [], peaks: [], passes: [], areas, WIDE, HIGH };
}

export async function settle(M, { keep, run = async work => whole(work), say = () => {}, add = () => {} }) {
    const { L, N, P } = M;
    say('Following the rivers'); const R = M.R = await run(rivers(L, { from: 5 }), r => add('rivers', [r]));
    // Rivers first: places are called after them.
    for (const r of R) if (r.long > 9) r.name = N.river(); else if (r.long > 4.5) r.name = N.river() + ' Beck';
    const onRiver = (x, y, r) => { let best = r, hit = null, end = 0; for (const v of R) if (v.name && v.long > 9) for (let i = 0; i < v.line.length; i += 6) { const d = Math.hypot(v.line[i][0] - x, v.line[i][1] - y); if (d < best) { best = d; hit = v; end = (v.line.length - i) / v.line.length; } } return hit && { river: hit, end }; };
    say('Settling the valleys');
    const seen = s => add('sites', [s]), towns = await run(sites(L, { count: 90, apart: 8, likes: { harbour: 0.8 } }), seen); P.push(...await run(sites(L, { count: 470, apart: 3.1, keep: towns, open: 1.6, edge: 3 }), seen));
    P.forEach((p, i) => { p.rank = i === 0 ? 0 : i < 7 ? 1 : i < 26 ? 2 : i < 90 ? 3 : 4; p.size = [1, 0.8, 0.5, 0.3, 0.1][p.rank]; p.radius = [1.9, 1.35, 0.8, 0.46, 0.17][p.rank] * (0.85 + 0.3 * N.dice()); });
    await run(function* () { for (const p of P) { const w = onRiver(p.x, p.y, 1.2); p.name = CHIEF[P.indexOf(p)] ? N.take(CHIEF[P.indexOf(p)]) : N.place({ why: p.why, height: p.height, river: w?.river.name ?? null, mouth: w ? w.river.mouth === 'sea' && w.end < 0.06 && p.rank < 4 : false }); p.people = Math.round((p.rank === 0 ? 410000 : [0, 92000, 16000, 3400, 420][p.rank]) * (0.6 + 0.8 * N.dice()) / 10) * 10;  yield; } }());
    await add('places', P);
    say('Laying the roads');
    const some = (n, k) => neighbours(P.slice(0, n)).map(([a, b]) => [a, b, k]);
    const { roads, missed, rail } = await keep('ways', () => { const roads = routes(L, P, [...some(26, 0), ...some(90, 1), ...some(P.length, 2)]); return { roads: [...roads], missed: roads.missed, rail: [...routes(L, P, some(17, 0), { steep: 0.024, ford: 5, line: { passes: 14 } })] }; });
    // Boats, where no road can go: from each island to the nearest greater harbour.
    const { ferries, peaks, passes } = M, isle = new Map(); for (const [a, b] of missed) for (const [p, q] of [[P[a], P[b]], [P[b], P[a]]]) if (p.why.includes('harbour') && q.why.includes('harbour') && p.x < q.x === (p.x < 60)) { const d = Math.hypot(p.x - q.x, p.y - q.y), k = Math.round(p.x / 14) + ',' + Math.round(p.y / 14); if (!isle.has(k) || isle.get(k).d > d) isle.set(k, { d, p, q }); }
    for (const { p, q } of isle.values()) ferries.push({ from: p, to: q, line: Array.from({ length: 25 }, (_, i) => { const u = i / 24, bow = Math.sin(u * Math.PI) * 1.6; return [p.x + (q.x - p.x) * u + bow * 0.5, p.y + (q.y - p.y) * u + bow]; }) });
    Object.assign(M, { roads, rail }); await add('roads', roads); await add('rail', rail); await add('ferries', ferries);
    say('Climbing the hills');
    // Tops: higher than all within a few km, the greatest first.
    const tops = [], { nx, ny, cell, z } = L; for (let y = 8; y < ny - 8; y++) for (let x = 8, c = y * nx + 8; x < nx - 8; x++, c++) if (z[c] > 190 && z[c] >= z[c - 1] && z[c] >= z[c + 1] && z[c] > z[c - nx] && z[c] > z[c + nx]) tops.push({ x: x * cell, y: y * cell, h: z[c] });
    tops.sort((a, b) => b.h - a.h);
    await run(function* () { for (const p of tops) { if (peaks.length >= 260) return; if (peaks.every(q => Math.hypot(q.x - p.x, q.y - p.y) > 3.4)) { p.name = N.of(p.h > 700 ? 'peak' : 'hill'); peaks.push(p); yield; } } }());
    // Passes: where a road goes highest between two places, and high.
    for (const r of roads) if (r.kind < 2) { let m = 0; r.cells.forEach((c, i) => { if (z[c] > z[r.cells[m]]) m = i; }); const h = z[r.cells[m]]; if (m > 1 && m < r.cells.length - 2 && h > 420) { const q = r.line[Math.round(m / (r.cells.length - 1) * (r.line.length - 1))]; if (passes.every(p => Math.hypot(p.x - q[0], p.y - q[1]) > 5)) passes.push({ x: q[0], y: q[1], h, name: N.of('pass') }); } }
}
