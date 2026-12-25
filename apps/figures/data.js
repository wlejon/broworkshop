// apps/figures/data.js — the gallery's data, made up from a seed so that every
// figure is the same each time. Examples see it as `data`.

function dice(seed) {
    let s = seed >>> 0;
    const u = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const g = (m = 0, d = 1) => m + d * Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
    return { u, g };
}
const DAY = 86400000, round = (v, d = 1) => Number(v.toFixed(d));
const kept = new Map(), once = (name, make) => () => { if (!kept.has(name)) kept.set(name, make()); return kept.get(name); };

const make = {
    birds() {
        const r = dice(1), kinds = [['Heather', 38.8, 3700, 190, 18.3], ['Strand', 48.8, 3730, 196, 18.4], ['Skerry', 47.5, 5080, 217, 15]];
        return kinds.flatMap(([kind, bill, mass, wing, depth]) => Array.from({ length: 70 }, () => { const s = r.g(); return { kind, bill: round(bill + 1.6 * s + r.g(0, 2)), mass: Math.round((mass + 300 * s + r.g(0, 230)) / 25) * 25, wing: Math.round(wing + 4 * s + r.g(0, 4)), depth: round(depth + 0.6 * s + r.g(0, 0.8)), sex: r.u() < 0.5 ? 'female' : 'male' }; }));
    },
    weather() {
        const r = dice(2), towns = [['Norhavn', 6, 9], ['Port Sel', 14, 6], ['Almira', 21, 5]], out = [];
        for (const [town, mean, swing] of towns) { let w = 0; for (let d = 0; d < 365; d += 5) { w = 0.6 * w + r.g(0, 1.3); out.push({ day: new Date(Date.UTC(2025, 0, 1) + d * DAY), town, temp: round(mean - swing * Math.cos(((d - 20) / 365) * 2 * Math.PI) + w), rain: round(Math.max(0, r.g(2, 4))) }); } }
        return out;
    },
    energy() {
        const r = dice(3), kinds = [['Coal', 180, -9], ['Gas', 120, 1], ['Hydro', 60, 0.4], ['Wind', 4, 7], ['Solar', 0.5, 6]], out = [];
        for (let y = 2000; y <= 2025; y++) for (const [source, base, slope] of kinds) out.push({ year: new Date(Date.UTC(y, 0, 1)), source, twh: round(Math.max(0.3, base + slope * (source === 'Solar' || source === 'Wind' ? ((y - 2000) ** 1.6) / 6.2 : (y - 2000) * 0.8) + r.g(0, 3))) });
        return out;
    },
    crops() { return [['Potatoes', 41.2], ['Sugar beet', 74.6], ['Winter wheat', 8.4], ['Spring barley', 6.1], ['Oilseed rape', 3.4], ['Field beans', 3.9], ['Grain maize', 9.8], ['Onions', 47.5]].map(([crop, yieldT]) => ({ crop, yield: yieldT })); },
    survey() {
        const out = [], shares = { 'Under 30': [12, 21, 25, 27, 15], '30 to 49': [16, 24, 24, 24, 12], '50 to 69': [22, 27, 22, 19, 10], '70 and over': [31, 28, 20, 14, 7] }, answers = ['Never', 'Seldom', 'Monthly', 'Weekly', 'Daily'];
        for (const age in shares) shares[age].forEach((people, i) => out.push({ age, answer: answers[i], people }));
        return out;
    },
    trial() {
        const r = dice(5), out = [], effect = { Control: 0, 'Low dose': 4, 'High dose': 9 };
        for (const arm in effect) for (let p = 0; p < 24; p++) { const own = r.g(0, 5); for (let week = 0; week <= 12; week += 2) out.push({ arm, week, person: `${arm} ${p}`, score: round(50 + own + effect[arm] * (1 - Math.exp(-week / 4)) + r.g(0, 3)) }); }
        return out;
    },
    waits() { const r = dice(6), out = []; for (const [clinic, m, s] of [['North', 2.9, 0.5], ['Harbour', 3.2, 0.35], ['Mill Lane', 2.5, 0.7], ['Old Town', 3.5, 0.4], ['Park', 3.0, 0.6]]) for (let i = 0; i < 160; i++) out.push({ clinic, minutes: round(Math.exp(r.g(m, s))) }); return out; },
    months() {
        const r = dice(7), names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], out = [];
        names.forEach((month, k) => { for (let i = 0; i < 90; i++) out.push({ month, temp: round(9 - 9 * Math.cos(((k - 0.5) / 12) * 2 * Math.PI) + r.g(0, 3.2)) }); });
        return out;
    },
    traffic() { const r = dice(8), days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], out = []; days.forEach((day, d) => { for (let hour = 0; hour < 24; hour++) { const rush = d < 5 ? 900 * Math.exp(-(((hour - 8) / 1.6) ** 2)) + 1000 * Math.exp(-(((hour - 17) / 2) ** 2)) : 650 * Math.exp(-(((hour - 14) / 4) ** 2)); out.push({ day, hour, cars: Math.round(80 + rush + r.u() * 90) }); } }); return out; },
    stars() {
        const r = dice(9), n = 1000000, colour = new Float32Array(n), light = new Float32Array(n);
        for (let i = 0; i < n; i++) { if (r.u() < 0.86) { const c = 0.2 + 1.5 * Math.pow(r.u(), 0.8); colour[i] = c + r.g(0, 0.05); light[i] = 0.8 + 5.6 * c - 0.6 * Math.sin(3 * c) + r.g(0, 0.35); } else { const u = r.u(); colour[i] = 0.95 + 0.5 * u + r.g(0, 0.06); light[i] = 3.2 - 4 * u + r.g(0, 0.5); } }
        return { colour, light };
    },
    places() {
        const r = dice(10), region = ['North', 'East', 'South', 'West'], first = ['Ar', 'Bel', 'Cor', 'Dun', 'Es', 'Far', 'Gal', 'Hol', 'Is', 'Kar', 'Lor', 'Mar'], last = ['land', 'mark', 'ia', 'stan', 'avia'], out = [];
        for (let i = 0; i < 48; i++) { const gdp = Math.exp(r.g(9.2, 1.1)); out.push({ country: first[i % 12] + last[(i * 7 + (i / 12 | 0)) % 5], region: region[i % 4], gdp: Math.round(gdp), life: round(Math.min(86, 24 + 5.4 * Math.log(gdp) + r.g(0, 2.6))), people: Math.round(Math.exp(r.g(16, 1.4))) }); }
        return out;
    },
    prices() { const r = dice(11), out = []; let p = 82; for (let d = 0; out.length < 70; d++) { const t = new Date(Date.UTC(2025, 2, 3) + d * DAY); if (t.getUTCDay() % 6 === 0) continue; const open = p + r.g(0, 0.5), close = open + r.g(0.12, 1.5); out.push({ day: t, open: round(open, 2), close: round(close, 2), high: round(Math.max(open, close) + Math.abs(r.g(0, 0.8)), 2), low: round(Math.min(open, close) - Math.abs(r.g(0, 0.8)), 2) }); p = close; } return out; },
    steps() { const r = dice(12); return Array.from({ length: 730 }, (_, d) => ({ day: new Date(Date.UTC(2024, 0, 1) + d * DAY).toISOString().slice(0, 10), steps: Math.max(0, Math.round(7600 + (d % 7 > 4 ? 2600 : 0) + 1800 * Math.sin((d / 366) * 2 * Math.PI - 1.4) + r.g(0, 2300))) })); },
    budget: () => [['Housing', 34], ['Food', 17], ['Transport', 14], ['Energy', 9], ['Leisure', 11], ['Other', 15]].map(([item, share]) => ({ item, share })),
    wind() { const out = []; for (let y = -5; y <= 5; y++) for (let x = -8; x <= 8; x++) { const d = Math.hypot(x, y * 1.2) + 0.6, s = 6 * Math.exp(-(((d - 3) / 3) ** 2)) + 1; out.push({ x: x * 20, y: y * 20, u: round((-s * y) / d, 2), v: round((s * x) / d, 2), speed: round(s, 2) }); } return out; },
    flows: () => [['Gas', 'Power stations', 42], ['Gas', 'Homes', 31], ['Oil', 'Transport', 52], ['Oil', 'Industry', 9], ['Wind', 'Power stations', 24], ['Solar', 'Power stations', 11], ['Power stations', 'Homes', 28], ['Power stations', 'Industry', 25], ['Power stations', 'Transport', 6], ['Power stations', 'Lost as heat', 18], ['Biomass', 'Homes', 7], ['Biomass', 'Industry', 6]].map(([source, target, value]) => ({ source, target, value })),
    moves: () => { const t = ['Norhavn', 'Port Sel', 'Almira', 'Westry', 'Kell'], m = [[0, 12, 5, 3, 2], [9, 0, 14, 4, 3], [4, 11, 0, 8, 5], [3, 5, 9, 0, 7], [2, 4, 6, 6, 0]]; return m.flatMap((row, i) => row.map((people, j) => ({ from: t[i], to: t[j], people })).filter((q) => q.people)); },
    friends() { const r = dice(14), names = 'Ada Ben Cleo Dov Edda Finn Gus Hana Ivo Jun Kit Lena Milo Nora Otto Pia Quin Rosa Sven Tess Uma Vito Wren Yara Zeno Ari Bea Cai Dina Eli Fay Gil Hugo Ida Jo Kaz'.split(' '), out = []; names.forEach((a, i) => { for (let j = 0; j < i; j++) if (r.u() < (i % 3 === j % 3 ? 0.24 : 0.015)) out.push({ source: a, target: names[j] }); }); return { links: out, group: Object.fromEntries(names.map((n, i) => [n, ['Chess', 'Choir', 'Rowing'][i % 3]])) }; },
    files: () => ['src/render/canvas.cpp 412', 'src/render/text.cpp 388', 'src/render/gpu.cpp 640', 'src/layout/flex.cpp 350', 'src/layout/grid.cpp 520', 'src/layout/table.cpp 280', 'src/dom/node.cpp 300', 'src/dom/events.cpp 260', 'src/dom/parser.cpp 210', 'tests/render.js 180', 'tests/layout.js 240', 'tests/dom.js 150', 'docs/guide.md 160', 'docs/api.md 330', 'tools/pack.sh 60', 'tools/bench.js 140'].map((s) => { const [path, kb] = s.split(' '); return { path, kb: Number(kb) }; }),
    cars: () => { const r = dice(16), out = []; for (const [type, kg, kw, cost] of [['Small', 1100, 70, 19], ['Family', 1550, 120, 34], ['Van', 2100, 110, 41]]) for (let i = 0; i < 40; i++) { const s = r.g(); out.push({ type, weight: Math.round(kg + 110 * s + r.g(0, 60)), power: Math.round(kw + 18 * s + r.g(0, 10)), price: round(cost + 4 * s + r.g(0, 2.5)), use: round(3.4 + kg / 480 + 0.5 * s + r.g(0, 0.35), 2) }); } return out; },
    phones: () => [['Fjord', [8, 6, 9, 5, 7]], ['Tarn', [6, 9, 6, 8, 5]]].flatMap(([phone, v]) => ['Camera', 'Battery', 'Screen', 'Price', 'Weight'].map((axis, i) => ({ phone, axis, score: v[i] }))),
    gusts: () => { const r = dice(18), out = []; ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].forEach((from, i) => ['0 to 5', '5 to 10', 'over 10'].forEach((speed, k) => out.push({ from, speed: speed + ' m/s', hours: Math.round((60 + 150 * Math.exp(-(((i - 5.4) / 1.5) ** 2))) * [1, 0.7, 0.35][k] * (0.8 + 0.4 * r.u())) }))); return out; },
    soils: () => { const r = dice(19), out = []; for (const [field, a, b] of [['Hill', 0.62, 0.26], ['Valley', 0.25, 0.45], ['Shore', 0.84, 0.1]]) for (let i = 0; i < 30; i++) { const sand = Math.max(0.02, a + r.g(0, 0.06)), silt = Math.max(0.02, b + r.g(0, 0.05)); out.push({ field, sand: round(100 * sand), silt: round(100 * silt), clay: round(100 * Math.max(0.02, 1 - sand - silt)) }); } return out; },
    stations() { const r = dice(20); return Array.from({ length: 60 }, (_, i) => ({ name: `Station ${i + 1}`, lon: round(-12 + 40 * r.u(), 2), lat: round(37 + 28 * r.u(), 2), rain: Math.round(400 + 900 * r.u()) })); },
    helix() { const r = dice(21); return Array.from({ length: 300 }, (_, i) => { const t = i / 24, s = i % 2; return { x: round(Math.cos(t + s * Math.PI) + r.g(0, 0.05), 3), y: round(Math.sin(t + s * Math.PI) + r.g(0, 0.05), 3), z: round(t * 0.5, 3), strand: s ? 'second' : 'first' }; }); },
};

export const data = {};
for (const name in make) Object.defineProperty(data, name, { get: once(name, make[name]), enumerable: true });
