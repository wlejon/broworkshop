// The map drawn at any scale: the ground on one canvas, the ink on another over it. It can be drawn from the start, with what
// there is: `add` gives it more, which comes in as it would be drawn, a river from its source down.
import { ground } from '/lib/atlas/ground.js';
import { labels } from '/lib/atlas/labels.js';
import { thin, lengthOf } from '/lib/atlas/lines.js';
import { town } from '/lib/atlas/town.js';

export const FROM = 6, TO = 700;
const ease = (a, b, x) => { const t = Math.max(0, Math.min(1, (Math.log2(x) - Math.log2(a)) / (Math.log2(b) - Math.log2(a)))); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const INK = '#2d2a28', WATER = '#2c5f7c', RIVER = '#5f9ab8', serif = "Hearth, 'Iowan Old Style', Georgia, serif";

export async function view(M, { run, say = () => {}, face = serif }) {
    const { L, P, peaks } = M, G = await ground(L), R = [], roads = [], rail = [], ferries = [], signs = [], found = [], box = l => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of l) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); } return [a, b, c, d]; };
    // Each line at four finenesses, so that far off it is not drawn a thousand points to an inch.
    const lines = l => ({ box: box(l), at: [0.12, 0.03, 0.008, 0].map(e => e ? thin(l, e) : l) }), fine = per => per < 12 ? 0 : per < 45 ? 1 : per < 170 ? 2 : 3;
    // When each thing came, and how much of it is there by now, 0 to 1. The map is still once it was drawn with all of it there.
    let until = 0, still = false, settled = Infinity, fields = Infinity; const SLOW = { rivers: 900, roads: 700, rail: 700, ferries: 700, places: 350, name: 450, fields: 1100 };
    const come = (o, wait, slow) => { o.born = performance.now() + wait; o.slow = slow; until = Math.max(until, o.born + slow); still = false; }, there = o => { if (!o.slow) return 1; const t = (performance.now() - o.born) / o.slow; if (t >= 1) { o.slow = 0; return 1; } return t <= 0 ? 0 : t * (2 - t); };
    const part = (l, k) => k >= 1 ? l : l.slice(0, Math.max(2, Math.ceil(l.length * k)));
    const far = p => Math.hypot(p[0] - P[0].x, p[1] - P[0].y);
    /** More for the map: rivers, places, roads, rail, ferries. The ways go out from the first town; what is settled is tilled. */
    async function add(kind, things) {
        if (kind === 'sites') { for (const s of things) { const o = { x: s.x, y: s.y, big: found.length < 90 }; come(o, found.length * 2, SLOW.places); found.push(o); } return; }
        if (kind === 'places') { await run(G.settle(things)); things.forEach((p, i) => { come(p, i * 2, SLOW.places); signs.push(p); }); fields = performance.now(); settled = fields; until = Math.max(until, fields + SLOW.fields); still = false; return; }
        if (kind === 'rivers') for (const r of things) { r.lod = lines(r.line); come(r, 0, SLOW.rivers); R.push(r); }
        else { await run(function* () { for (const l of things) { l.lod = lines(l.line); yield; } }()); for (const l of things) come(l, far(l.line[0]) * 9, SLOW[kind]); ({ roads, rail, ferries })[kind].push(...things); }
    }
    const near = new Map(); const waysAt = p => roads.filter(r => r.lod.box[0] < p.x + 3 && r.lod.box[2] > p.x - 3 && r.lod.box[1] < p.y + 3 && r.lod.box[3] > p.y - 3).map(r => r.line);
    // A town looked at before it is planned keeps its ring, and is planned next.
    const asked = new Set(), planned = i => { if (near.has(i)) return true; if (!asked.has(i)) { asked.add(i); run.first(function* () { yield* planning(i); still = false; }()); } return false; };
    function* planning(i) {
        let t = near.get(i); if (t) return t; const p = P[i], m = p.radius * 1.6 + 0.3, bits = [];
        for (const r of R) { const b = r.lod.box; if (b[0] > p.x + m || b[2] < p.x - m || b[1] > p.y + m || b[3] < p.y - m) continue; const l = r.lod.at[2]; for (let j = 1; j < l.length; j++) if (Math.min(l[j][0], l[j - 1][0]) < p.x + m && Math.max(l[j][0], l[j - 1][0]) > p.x - m && Math.min(l[j][1], l[j - 1][1]) < p.y + m && Math.max(l[j][1], l[j - 1][1]) > p.y - m) bits.push([...l[j - 1], l[j][0] - l[j - 1][0], l[j][1] - l[j - 1][1]]); }
        const dry = (x, y) => { for (const [a, b, w, dx, dy] of bits) { const u = x - a, v = y - b, k = Math.max(0, Math.min(1, (u * dx + v * dy) / (dx * dx + dy * dy || 1))), e = u - k * dx, f = v - k * dy, r = w / 2000 + 0.018; if (e * e + f * f < r * r) return false; } return true; };
        near.set(i, t = yield* town({ x: p.x, y: p.y, radius: p.radius, seed: i + 1, ways: waysAt(p), free: (x, y) => dry(x, y) && L.height(x, y) > 1.2 && L.slope(x, y) < 0.16 })); return t;
    }
    const T = (w, s, k = '') => `${k} ${w} ${s}px ${face}`, up = s => mix(1, 1.35, ease(10, 300, s));
    const N = labels({ from: FROM, to: TO }), named = [], name = async list => { await run(N.add(list), n => { if (n.place !== undefined) named[n.place] = n; come(n, 0, SLOW.name); }); };
    /** The names: first of what is seen from far, then of the streets. */
    async function write() {
        say('Writing the names');
        await name([
            ...P.map((p, i) => ({ text: [p.name.toUpperCase(), p.name.toUpperCase(), p.name, p.name, p.name][p.rank], at: [p.x, p.y], font: T([700, 600, 600, 400, 400][p.rank], [17, 13, 14.5, 12.5, 11.5][p.rank]), space: [2.2, 1.4, 0.2, 0, 0][p.rank], dot: [8, 6, 4.5, 3.5, 2.5][p.rank], fill: INK, sides: p.x > M.WIDE - 22 ? [[-1, 0], [-1, -1], [-1, 1], [0, -1], [0, 1]] : undefined, size: up, rank: [100, 98, 80, 60, 30][p.rank] + p.worth, least: [0, 0, 0, 12, 26][p.rank], place: i })),
            ...R.filter(r => r.name).map(r => ({ text: r.name, line: r.line, font: T(400, r.long > 60 ? 14 : r.long > 20 ? 12.5 : 11, 'italic'), space: r.long > 60 ? 1.6 : 0.6, off: 0, every: 620, fill: WATER, halo: 'rgba(232,240,238,0.8)', size: up, rank: r.long > 60 ? 88 : 40 + Math.min(20, r.long / 3), least: r.long > 60 ? 0 : r.long > 25 ? 10 : r.long > 9 ? 22 : 60 })),
            ...peaks.map((p, i) => ({ text: `${p.name}\n${Math.round(p.h)}`, at: [p.x, p.y], font: T(400, 11.5, 'italic'), dot: 4, fill: '#5a3a22', size: up, rank: 35 + p.h / 80, least: p.h > 2300 ? 9 : p.h > 1500 ? 18 : p.h > 700 ? 28 : 45, peak: i })),
            ...M.passes.map(p => ({ text: `${p.name}\n${Math.round(p.h)}`, at: [p.x, p.y], font: T(600, 11.5), dot: 5, fill: '#7a3b24', size: up, rank: 70, least: 14, pass: true })),
            ...M.areas.map(a => ({ halo: null, rank: 95, ...a, font: a.font ?? T(a.weight ?? 400, a.px ?? 20, a.slant ? 'italic' : '') })),
        ]);
        say('Naming the streets');
        // The streets of the towns, called what such streets are called: by what stands there, or where they go.
        const D = M.N.dice, of = a => a[Math.floor(D() * a.length)], STREETS = 'Mill,Church,Market,Bridge,Castle,Weaver,Cooper,Tanner,Baker,Fuller,Chandler,Smith,Potter,Garden,Orchard,Well,Spring,Meadow,Barley,Linden,Elm,Alder,Hazel,Chapel,School,Station,Granary,Wharf,Lantern,Bell,Dyer,Saddler,Swan,Heron,Kingfisher,Salter,Glover,Priory,Almond,Quarry,Kiln,Harp,Crown,Juniper,Bakehouse,Friar,Tower,Rope,Candle,Fiddler'.split(','), called = [];
        await run(function* () { for (const [i, p] of P.entries()) if (p.rank < 4) {
            yield;
            const t = yield* planning(i), taken = new Set(), long = t.streets.map(s => ({ s, l: lengthOf(s.line) })).filter(s => s.l > 0.13).sort((a, b) => b.s.wide - a.s.wide || b.l - a.l).slice(0, [260, 150, 60, 24][p.rank]);
            for (const [j, { s, l }] of long.entries()) { let n; for (let k = 0; k < 40; k++) { n = j === 0 ? 'High Street' : s.wide > 8 ? of(STREETS) + ' Street' : of(STREETS) + ' ' + of(['Street', 'Street', 'Lane', 'Row', 'Road', 'Yard', 'Walk', 'Court']); if (k > 25) n = of(['Upper', 'Lower', 'Old', 'New', 'Little', 'North', 'South']) + ' ' + n; if (!taken.has(n)) break; } taken.add(n); called.push({ text: n, line: s.line, l, main: s.wide > 8 }); }
        } }());
        await name(called.map(c => ({ text: c.text, line: c.line, font: T(c.main ? 600 : 400, 9.5), fill: '#5c463a', halo: 'rgba(255,253,246,0.9)', size: s => mix(1, 1.15, ease(200, 700, s)), every: 900, rank: c.main ? 20 : 8 + c.l, least: c.main ? 190 : 270, space: 0.2 })));
    }
    const path = (g, l, x, y, s, more = false) => { if (!more) g.beginPath(); for (let i = 0; i < l.length; i++) { const u = (l[i][0] - x) * s, v = (l[i][1] - y) * s; if (i) g.lineTo(u, v); else g.moveTo(u, v); } };

    /** Everything at `per` px a km, the sheet's x, y at the top left. */
    function draw(canvas, g, { x, y, per }, wide, high, way = null) {
        still = performance.now() >= until;
        G.draw(canvas, { x, y, per }, { tilled: Math.max(0, Math.min(1, (performance.now() - fields) / SLOW.fields)) });
        g.clearRect(0, 0, wide, high); g.lineCap = g.lineJoin = 'round'; const f = fine(per), seen = b => b[2] > x - 0.5 && b[0] < x + wide / per + 0.5 && b[3] > y - 0.5 && b[1] < y + high / per + 0.5, km = per / 1000;
        // Built-up ground: every street drawn as wide as its houses reach. It takes over from the round signs.
        const streets = (t, all) => { g.beginPath(); for (const s of all) if (seen(s.box ??= box(s.line))) path(g, per > 300 ? s.near ??= thin(s.line, 0.0012) : s.far ??= thin(s.line, 0.005), x, y, per, true); g.stroke(); };
        const built = ease(16, 34, per), close = ease(95, 190, per), here = built > 0 && roads.length ? P.map((p, i) => i).filter(i => { const p = P[i], r = p.radius * 1.6; return (p.rank < 4 || per > 40) && seen([p.x - r, p.y - r, p.x + r, p.y + r]) && planned(i); }) : [];
        for (const i of here) { const t = near.get(i), a = built * (P[i].rank < 4 ? 1 : ease(40, 80, per)); g.globalAlpha = a; g.strokeStyle = close > 0.5 ? '#e9dccb' : '#dfc3b0'; g.lineWidth = 0.085 * per; streets(t, t.streets); }
        g.globalAlpha = 1;
        // Water. A stream comes in when there is room for it; near to, a river is as wide as it is.
        for (const r of R) {
            const shows = ease(1, 2.2, per * r.long / 38); if (shows <= 0 || !seen(r.lod.box)) continue; const l = part(r.lod.at[f], there(r)); g.globalAlpha = shows; g.strokeStyle = RIVER;
            const parts = r.long * per > 300 ? 8 : 3, size = Math.ceil((l.length - 1) / parts) || 1;
            for (let i = 0; i < l.length - 1; i += size) { const p = l.slice(i, i + size + 1), w = p[p.length >> 1][2]; g.lineWidth = Math.max(0.55 + Math.min(2.6, w * 0.022) * mix(0.8, 1.3, ease(6, 40, per)), w * km); path(g, p, x, y, per); g.stroke(); }
        }
        g.globalAlpha = 1;
        // Ways: a case, then the fill, lanes first so the greater lie over them.
        const show = [1, ease(7, 11, per), ease(22, 42, per)], wideOf = k => Math.max([1.5, 1.05, 0.7][k] * mix(1, 2.3, ease(12, 150, per)), [11, 8, 5][k] * km);
        for (const r of rail) if (seen(r.lod.box) && there(r)) { const l = part(r.lod.at[f], there(r)); g.strokeStyle = '#4b4745'; g.lineWidth = mix(0.9, 2.2, ease(12, 150, per)); path(g, l, x, y, per); g.stroke(); const k = ease(18, 40, per); if (k > 0) { g.globalAlpha = k; g.strokeStyle = '#f6f1e6'; g.lineWidth = mix(0.4, 1.2, ease(12, 150, per)); g.setLineDash([7, 7]); g.lineCap = 'butt'; g.stroke(); g.setLineDash([]); g.lineCap = 'round'; g.globalAlpha = 1; } }
        const cased = ease(14, 30, per), order = [2, 1, 0];
        for (const pass of [0, 1]) for (const k of order) { if (show[k] <= 0) continue; for (const r of roads) if (r.kind === k && seen(r.lod.box) && there(r)) { const w = wideOf(k); g.globalAlpha = show[k] * (pass ? 1 : cased); if (g.globalAlpha <= 0) continue; if (pass) { g.strokeStyle = mixed(['#b4472e', '#b8683a', '#94806c'][k], ['#e9a06f', '#f5d796', '#fffaf0'][k], cased); g.lineWidth = w; } else { g.strokeStyle = ['#8a3f28', '#8d6a3c', '#94806c'][k]; g.lineWidth = w + 1.5; } path(g, part(r.lod.at[f], there(r)), x, y, per); g.stroke(); } }
        g.globalAlpha = 1; g.strokeStyle = WATER; g.lineWidth = 1; g.setLineDash([5, 4]); for (const r of ferries) if (seen(r.lod.box) && there(r)) { path(g, part(r.lod.at[f], there(r)), x, y, per); g.stroke(); } g.setLineDash([]);
        // The way that was asked for, over the roads it takes.
        if (way) { g.lineWidth = wideOf(0) + 5; g.strokeStyle = 'rgba(44,95,124,0.85)'; path(g, way, x, y, per); g.stroke(); g.lineWidth = wideOf(0) + 1.5; g.strokeStyle = '#cfe6ee'; g.stroke(); }
        // Streets and houses.
        if (close > 0) for (const i of here) {
            const t = near.get(i); g.globalAlpha = close; t.kinds ??= [...new Set(t.streets.map(s => s.wide))].sort((a, b) => a - b).map(w => [w, t.streets.filter(s => s.wide === w)]); for (const pass of [0, 1]) for (const [wd, some] of t.kinds) { const w = Math.max(1.2, wd * km); g.strokeStyle = pass ? '#fffdf6' : '#b7a48f'; g.lineWidth = pass ? w : w + 1; streets(t, some); }
            g.fillStyle = '#c98f74'; g.strokeStyle = '#8d5a45'; g.lineWidth = 0.5; g.beginPath(); const h = t.houses;
            for (let k = 0; k < h.length; k += 5) { const u = (h[k] - x) * per, v = (h[k + 1] - y) * per; if (u < -20 || v < -20 || u > wide + 20 || v > high + 20) continue; const c = Math.cos(h[k + 4]) * per / 2, s = Math.sin(h[k + 4]) * per / 2, a = h[k + 2], b = h[k + 3]; g.moveTo(u - a * c + b * s, v - a * s - b * c); g.lineTo(u + a * c + b * s, v + a * s - b * c); g.lineTo(u + a * c - b * s, v + a * s + b * c); g.lineTo(u - a * c - b * s, v - a * s + b * c); g.closePath(); }
            g.fill(); if (!t.square) continue; g.fillStyle = '#f3ead6'; path(g, t.square, x, y, per); g.closePath(); g.fill(); g.stroke();
            const [a, b, q] = t.church; g.save(); g.translate((a - x) * per, (b - y) * per); g.rotate(q); g.scale(per, per); g.fillStyle = '#6d4436'; g.fillRect(-0.016, -0.005, 0.032, 0.010); g.fillRect(0.002, -0.011, 0.008, 0.022); g.restore();
        }
        g.globalAlpha = 1;
        // Where somebody settled, until the fields are cleared round them and the places have their signs.
        const left = settled < Infinity ? 1 - (performance.now() - settled) / SLOW.fields : 1;
        if (left <= 0) found.length = 0;
        for (const o of found) { const u = (o.x - x) * per, v = (o.y - y) * per; g.globalAlpha = there(o) * left; g.fillStyle = '#8d4a35'; g.beginPath(); g.arc(u, v, (o.big ? 2.6 : 1.5) * (2 - there(o)), 0, 7); g.fill(); }
        g.globalAlpha = 1;
        // Signs: a ring for a town, while its streets are too small to see. It comes with its name, the greatest before.
        for (const [i, p] of signs.entries()) { const s = Math.max(named[i] ? N.shown(named[i], per) * there(named[i]) : 0, p.rank < 2 ? there(p) : 0) * (!near.has(i) ? 1 : 1 - ease(...(p.rank < 3 ? [24, 44] : p.rank < 4 ? [34, 62] : [60, 110]), per)); if (s <= 0) continue; const u = (p.x - x) * per, v = (p.y - y) * per; if (u < -20 || v < -20 || u > wide + 20 || v > high + 20) continue; g.globalAlpha = s; const r = [6, 4.6, 3.4, 2.4, 1.7][p.rank]; g.beginPath(); g.arc(u, v, r, 0, 7); g.fillStyle = '#fffaf0'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.3; g.stroke(); if (p.rank < 2) { g.beginPath(); g.arc(u, v, r * 0.42, 0, 7); g.fillStyle = INK; g.fill(); } }
        for (const n of N.all) if (n.peak !== undefined) { const p = peaks[n.peak], s = N.shown(n, per) * there(n), u = (p.x - x) * per, v = (p.y - y) * per; if (s <= 0 || u < 0 || v < 0 || u > wide || v > high) continue; g.globalAlpha = s; g.fillStyle = '#5a3a22'; g.beginPath(); g.moveTo(u, v - 3.4); g.lineTo(u + 3.2, v + 2.4); g.lineTo(u - 3.2, v + 2.4); g.closePath(); g.fill(); }
        g.globalAlpha = 1; const n = N.draw(g, { x, y, per, wide, high }, there);
        // The sheet's edge: a neat line, the map's own scale ruled along it in tens of km, and a heavier line outside.
        const u = -x * per, v = -y * per, w = M.WIDE * per, h = M.HIGH * per;
        if (u > -20 || v > -20 || u + w < wide + 20 || v + h < high + 20) {
            g.strokeStyle = INK; g.lineWidth = 1; g.strokeRect(u, v, w, h); g.strokeRect(u - 7, v - 7, w + 14, h + 14); g.lineWidth = 2.4; g.strokeRect(u - 12, v - 12, w + 24, h + 24); g.fillStyle = INK;
            for (let k = 0; k < M.WIDE; k += 20) for (const q of [v - 7, v + h]) g.fillRect(u + k * per, q, 10 * per, 7); for (let k = 0; k < M.HIGH; k += 20) for (const q of [u - 7, u + w]) g.fillRect(q, v + k * per, 7, Math.min(10, M.HIGH - k) * per);
        }
        return n;

    }
    return { draw, add, write, names: N, plan: i => near.get(i), ground: G, changing: () => !still };
}
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), mixed = (a, b, t) => { const p = hex(a), q = hex(b); return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * t)).join()})`; };
