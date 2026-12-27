// view.js — draws the festival: the street with its stalls and guests, who is expected
// tonight, the market and one's bench. It only looks; what is done is in main.js.
import { COLS, PLOTS, STALLS, GUESTS, TASTES, TABLE, worth } from "./stalls.js";
import { wants, CALLED } from "./street.js";
import { DAY, NIGHT, CHARM, OVER, BENCH, ON_STREET, OFFERS, LANTERNS, lineUp, lies, placed, whyNot, streetOf, mates, owned, copies } from "./rules.js";
import { TAU, TASTE_COLOURS, OWNERS, glow, taste, ghost, tall, stall, wares, stars, lantern, coin, bun, dish, keeper } from "./shapes.js";
import * as scene from "./scene.js";
import { sign } from "./signs.js";

const FLIES = 13, /* So long, in thousandths of a second, one sees where somebody has pointed. */ SHOWN = 9000;
export function createView(canvas) {
    const greats = [], g = canvas.getContext('2d'), behind = document.createElement('canvas');
    let drawn = '',/* How far the night has come, 0 to 1. */ dark = 0.12, W = 0, H = 0, U = 1, streets = [], flies = [], floats = [], out = new Map(), slots = [], hits = [];
    const font = (n, bold = 600) => { g.font = `${bold} ${Math.round(n * 10) / 10}px system-ui, "Helvetica Neue", sans-serif`; };
    const text = (s, x, y, c = '#efe9dc', align = 'center') => { g.fillStyle = c; g.textAlign = align; g.fillText(s, x, y); };
    const panel = (x, y, w, h, c, r = 10) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
    function size() { const d = globalThis.devicePixelRatio || 1; W = innerWidth; H = innerHeight; canvas.width = W * d; canvas.height = H * d; canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; g.setTransform(d, 0, 0, d, 0, 0); }
    size();

    /** Where everything stands. A street: `x(col)`, its road's middle `y`, `u`, and `foot(side)` of its stalls. */
    function lay(s, me) {
        const low = 290, high = 150, room = H - low - high, two = s.streets.length > 1, mine = s.players[me]?.street ?? 0, k0 = mine;
        // One's own street, and at its right, smaller, that of the others.
        streets = s.streets.map((st, k) => {
            const own = k === k0, a = own ? 0 : 0.63 * W, wide = two ? (own ? 0.63 : 0.37) * W : W;
            const gate = own ? 136 : 66, above = 1.85, below = 1.98, cols = st.parts * COLS, u = Math.min((wide - 2 * gate) / (cols + 0.3), room / (above + below), 150), x0 = a + (wide - cols * u) / 2, y = high + (room - (above + below) * u) * 0.74 + above * u;
            return { k, own, u, x0, y, left: a, right: a + wide, end: x0 + cols * u, x: (c) => x0 + (c + 0.5) * u, foot: (side) => (side ? y + u * 1.36 : y - u * 0.42), cols };
        });
        // (Both streets begin at one horizon.)
        U = streets[k0].u; const line = streets[k0].y - 1.42 * U; for (const L of streets) { if (!L.own) { L.y = line + 1.42 * L.u; L.foot = (side) => (side ? L.y + L.u * 1.36 : L.y - L.u * 0.42); } L.line = line; }
        const cw = Math.min(158, (W - 620) / OFFERS), left = Math.round((W - cw * OFFERS) / 2) - 20;
        slots = { left, cw, offers: H - 252, offerH: 122, bench: H - 118, bw: Math.min(82, cw * OFFERS / 6.6), right: left + cw * OFFERS };
    }
    const place = (s, p, at) => {
        if (at < BENCH) return { x: slots.left + slots.bw * (at + 0.5), y: slots.bench + slots.bw * 0.94, u: slots.bw };
        const n = at - ON_STREET, L = streets[p.street];
        return { x: L.x(p.part * COLS + n % COLS), y: L.foot(Math.floor(n / COLS)), u: L.u };
    };

    function road(L, s, st, at) {
        const { x0, y, u } = L, by = s.phase === NIGHT;
        g.save(); g.beginPath(); g.rect(L.left, 0, L.right - L.left, H); g.clip();
        scene.shine(g, L, st.stalls, dark, at, (o) => (by && o.hush > st.t ? 0.1 : 0.6 + 0.13 * o.level + (by ? 0.35 * Math.max(0, 1 - (st.t - o.shot) / 16) : 0)));
        scene.strings(g, L.left, L.right, L.line - u * 0.4, u, dark, at);
        g.restore();
        if (!L.own) { g.fillStyle = '#0a0a18'; g.fillRect(L.left - 3, L.line - u * 0.3, 6, H); }
        for (const p of mates(s, st.k)) {
            const a = x0 + p.part * COLS * u, w = COLS * u, c = OWNERS[p.i];
            if (p.late) continue;
            if (p.part) { g.strokeStyle = '#ffffff30'; g.setLineDash([6, 7]); g.lineWidth = 2; g.beginPath(); g.moveTo(a, y - u * 1.3); g.lineTo(a, y + u * 1.4); g.stroke(); g.setLineDash([]); }
            g.fillStyle = c; g.fillRect(a + 4, y - u * 1.43, w - 8, 3);
        }
    }
    /** One of the two gates, at the left (0) or the right end, with half of the lanterns: they go out by turns. */
    function gate(L, st, at, side) {
        const small = L.u * (L.own ? 1 : 0.9), s = L.own ? Math.min(40, L.u * 0.44) : 17, far = L.own ? Math.max(72, L.u * 0.62) : 40, x = side ? Math.min(L.right - s * 1.75, L.end + far) : Math.max(L.left + s * 1.75, L.x0 - far), wide = s * 2.4, top = L.y - s * 2.6, lit = (i) => i < st.lanterns, mine = [...Array(LANTERNS).keys()].filter((i) => i % 2 === side);
        g.fillStyle = '#7c2f2c'; g.fillRect(x - wide * 0.52, top, s * 0.3, L.y + small * 0.6 - top); g.fillRect(x + wide * 0.52 - s * 0.3, top, s * 0.3, L.y + small * 0.6 - top);
        g.fillStyle = '#a03c35'; g.beginPath(); g.moveTo(x - wide * 0.72, top - s * 0.34); g.quadraticCurveTo(x, top, x + wide * 0.72, top - s * 0.34); g.lineTo(x + wide * 0.66, top + s * 0.05); g.quadraticCurveTo(x, top + s * 0.3, x - wide * 0.66, top + s * 0.05); g.fill();
        mine.forEach((i, k) => { lantern(g, x + (k % 2 - 0.5) * s * 1.1, top + s * (0.95 + (k >> 1) * 1.15), s * 0.88, lit(i), { at, fresh: i >= st.lanterns && i < st.lanterns + (out.get(st.k)?.n || 0) ? Math.max(0, 1 - (at - out.get(st.k).at) / 60) : 0 }); });
        const foot = L.y + small * 0.6; font(L.own ? 17 : 13, 700); if (side) text(`${st.lanterns}`, Math.min(x, L.right - (L.own ? 56 : 44)), foot + (L.own ? 22 : 15), st.lanterns > 4 ? '#ffd9a0' : '#ff9a80');
        for (const c of [0, 1]) { const n = mine.filter((i, k) => k % 2 === c && lit(i)).length; if (n) scene.mirrored(g, x + (c - 0.5) * s * 1.1, foot + (L.own ? 30 : 20), s * 0.8, small * 0.5, '#ff9d3c', 0.05 + 0.06 * n * (0.5 + 0.5 * dark), at); }
        return { x, y: top + s * 2.5 };
    }
    function street(s, st, ui, at) {
        const L = streets[st.k], { u } = L, night = s.phase === NIGHT, looks = L.own && ui.look;
        road(L, s, st, at);
        const goal = [0, 1].map((side) => gate(L, st, at, side));
        // Empty plots of whoever looks: while something is in hand, all it can go to; else only that they are there.
        for (const p of mates(s, st.k)) {
            if (p.late) continue;
            const own = p.i === ui.me, free = own && placed(s, p).length < p.places, holds = own && s.phase === DAY && ui.from >= 0;
            for (let n = 0; n < PLOTS; n++) {
                const x = L.x(p.part * COLS + n % COLS), y = L.foot(Math.floor(n / COLS)), there = lies(s, p, ON_STREET + n);
                if (there) continue;
                const can = holds && (free || ui.from >= ON_STREET), on = own && ui.over === ON_STREET + n;
                g.strokeStyle = can ? '#ffe08a' : own && free ? '#ffffff4a' : '#ffffff1c'; g.lineWidth = on && can ? 3.5 : 1.6; g.setLineDash([5, 6]); g.beginPath(); g.roundRect(x - u * 0.36, y - u * 0.62, u * 0.72, u * 0.62, 6); g.stroke(); g.setLineDash([]);
                if (on && can) { g.fillStyle = '#ffe08a22'; g.fill(); }
            }
        }
        // How far the stall one looks at reaches along the road.
        if (looks && looks.at >= ON_STREET) { const o = lies(s, s.players[looks.by], looks.at); if (o) { const w = worth(st.stalls, o, s.players[o.owner].charms), a = Math.max(-0.5, o.col - w.reach), b = Math.min(L.cols - 0.5, o.col + w.reach); g.fillStyle = TASTE_COLOURS[STALLS[o.kind].taste] + '48'; g.fillRect(L.x(a), L.y - u * 0.37, (b - a) * u, u * 0.74); } }
        for (const side of [0, 1]) {
            if (side) guests(s, st, L, at, goal, ui);
            for (const o of st.stalls) {
                if (o.side !== side) continue;
                const p = s.players[o.owner], n = ON_STREET + o.side * COLS + o.col - p.part * COLS, x = L.x(o.col), y = L.foot(side), busy = night ? Math.max(0, 1 - (st.t - o.shot) / 12) : 0, gone = o.owner === ui.me && ui.from === n && ui.drags;
                if (gone) g.globalAlpha = 0.35;
                stall(g, x, y, u, o, { colour: OWNERS[o.owner], busy, hush: night && o.hush > st.t });
                if (!gone && !(night && o.hush > st.t)) scene.rises(g, x, y, u, o, at, 0.45 + 0.55 * dark);
                g.globalAlpha = 1;
                if (o.owner === ui.me && ui.from === n && !ui.drags) { g.strokeStyle = '#ffe08a'; g.lineWidth = 3; g.beginPath(); g.roundRect(x - u * 0.48, y - u * 1.06, u * 0.96, u * 1.1, 8); g.stroke(); }
                hits.push({ x: x - u * 0.45, y: y - u, w: u * 0.9, h: u, stall: n, by: o.owner });
                // By day: what it served last night, as a bar for all to compare.
                if (s.phase === DAY && L.own && o.fed) { const most = Math.max(...st.stalls.map((q) => q.fed || 0), 1); panel(x - u * 0.3, y + 4, u * 0.6, 5, '#0007', 2); panel(x - u * 0.3, y + 4, Math.max(3, u * 0.6 * o.fed / most), 5, '#ffe08a', 2); }
            }
        }
        // How full a great guest is, before everything else.
        for (const f of greats.splice(0)) f();
        // Neighbours that help each other are tied together.
        if (L.own && s.phase === DAY) ties(st, L);
        for (const p of mates(s, st.k)) {
            if (p.late) continue;
            const x = L.x0 + p.part * COLS * u + u * 0.1, joy = night && st.closed ? 0.6 : 0;
            if (L.own) { const ky = L.y + u * 1.86; if (p.i !== ui.me) { const on = ui.from >= 0 && s.phase === DAY && p.i === ui.gift; if (on) { g.strokeStyle = '#ffe08a'; g.lineWidth = 3; g.beginPath(); g.roundRect(x - u * 0.06, ky - 40, 190, 50, 9); g.stroke(); } hits.push({ x: x - u * 0.06, y: ky - 40, w: 190, h: 50, keeper: p.i }); } keeper(g, x + 10, ky, Math.min(70, u * 0.7), OWNERS[p.i], joy); font(15, 650); const label = p.i === ui.me ? 'You' : p.name; text(label, x + 30, ky - 4, '#efe9dc', 'left'); const w = g.measureText(label).width + (p.computer ? 26 : 0); if (p.computer) sign(g, 'bot', x + 30 + w - 22, ky - 20, 20); if (s.phase === DAY) { font(14, 500); const out = placed(s, p).length; const say = ui.word(p.i); if (say) text(say, x + 38 + w, ky - 4, '#ffd166', 'left'); else if (p.done) sign(g, 'yes', x + 38 + w, ky - 20, 20); else if (p.i === ui.me) for (let k = 0; k < p.places; k++) sign(g, k < out ? 'place' : 'plot', x + 38 + w + k * 21, ky - 20, 20); if (p.i !== ui.me) spare(p, x + 50 + w + (say ? g.measureText(say).width : p.done ? 20 : 0), ky + 4, x + COLS * u - 24); } }
            else { font(14, 600); if (s.phase === DAY && p.done) sign(g, 'yes', L.x0 + (p.part + 0.5) * COLS * u + g.measureText(p.name).width / 2 + 5, L.y + u * 1.45 + 3, 18); if (p.computer) sign(g, 'bot', L.x0 + (p.part + 0.5) * COLS * u - g.measureText(p.name).width / 2 - 24, L.y + u * 1.45 + 2, 19); text(p.name, L.x0 + (p.part + 0.5) * COLS * u, L.y + u * 1.45 + 18, '#d8d1dc'); }
        }
        fly(st, L);
    }
    /** What a partner has on the bench, small, beside their name: whoever gives wants to know it. */
    const spare = (p, x, y, to) => { const n = p.bench.filter(Boolean).length, w = Math.min(38, (to - x) / Math.max(1, n)); if (w < 20) return; p.bench.filter(Boolean).forEach((o, k) => { const c = x + (k + 0.5) * w; panel(c - w / 2 + 1, y - 32, w - 2, 36, '#2a243dd8', 5); wares(g, c, y, 25, o.kind); if (o.level > 1) stars(g, c - 5, y - 27, 3.5, o.level); }); };
    const ties = (st, L) => {
        const { u } = L;
        for (const a of st.stalls) for (const b of st.stalls) {
            if (a === b || a.col > b.col || (a.col === b.col && a.side >= b.side) || !((a.side === b.side && b.col === a.col + 1) || a.col === b.col)) continue;
            const same = STALLS[a.kind].taste === STALLS[b.kind].taste, helps = STALLS[a.kind].helps || STALLS[b.kind].helps;
            if (!same && !helps) continue;
            const x = (L.x(a.col) + L.x(b.col)) / 2, y = a.col === b.col ? L.y : L.foot(a.side) - u * 0.12;
            g.strokeStyle = '#1a1626'; g.lineWidth = 7; g.lineCap = 'round'; const seg = () => { g.beginPath(); if (a.col === b.col) { g.moveTo(x, L.y - u * 0.36); g.lineTo(x, L.y + u * 0.34); } else { g.moveTo(x - u * 0.13, y); g.lineTo(x + u * 0.13, y); } g.stroke(); }; if (a.col === b.col) g.globalAlpha = 0.55; seg(); g.strokeStyle = same ? TASTE_COLOURS[STALLS[a.kind].taste] : '#cfeed4'; g.lineWidth = 3.5; if (!same) g.setLineDash([2, 6]); seg(); g.setLineDash([]); g.globalAlpha = 1;
        }
        // A full table: four tastes on two columns.
        const tables = []; for (let c = 0; c < L.cols - 1; c++) { const four = st.stalls.filter((o) => o.col === c || o.col === c + 1); if (four.length === 4 && new Set(four.map((o) => STALLS[o.kind].taste)).size === 4) { g.strokeStyle = '#ffe9a6'; g.lineWidth = 2.5; g.setLineDash([10, 5]); g.beginPath(); g.roundRect(L.x(c) - u * 0.49, L.y - u * 1.4, u * 1.98, u * 2.84, 12); g.stroke(); g.setLineDash([]); tables.push(c); } }
        font(Math.max(12, u * 0.13), 700); for (const c of tables) { const full = `\u00D7${TABLE}`, w = g.measureText(full).width + 16; panel(L.x(c + 0.5) - w / 2, L.y - 11, w, 22, '#1a1626e8', 8); text(full, L.x(c + 0.5), L.y + 5, '#ffe9a6'); }
    };
    function guests(s, st, L, at, goal, ui) {
        const { u } = L;
        for (const q of [...st.guests].sort((a, b) => a.id % 3 - b.id % 3)) {
            const lane = (q.id % 3 - 1) * u * 0.13, x = L.x(q.x), y = L.y + u * 0.3 + (GUESTS[q.kind].great ? u * 0.08 : lane), k = GUESTS[q.kind], left = Math.min(1, q.fed / q.need);
            const o = { full: left, craves: q.craves, at: st.t + q.id * 31, hit: st.t - q.hit < 5 };
            if (q.home) { const f = (st.t - q.home) / 70; ghost(g, x, y - f * u * 0.9, u, q.kind, { ...o, full: 1, mood: 1, fade: 1 - f }); continue; }
            if (q.gone) { const f = Math.min(1, (st.t - q.gone) / 30), to = goal[q.dir > 0 ? 1 : 0]; ghost(g, x + (to.x - x) * f, y + (to.y - y) * f, u * (1 - 0.5 * f), q.kind, { ...o, mood: -1, fade: 1 - f * 0.8 }); continue; }
            scene.mirrored(g, x, y + u * 0.04, tall(q.kind, u) * 0.5, u * 0.26, left > 0.02 ? TASTE_COLOURS[q.craves] : '#aebcec', 0.16, at);
            ghost(g, x, y, u, q.kind, o);
            const top = y - tall(q.kind, u) - u * 0.12;
            // (Whoever has caught a bun is served first for a while: a ring at the feet, which runs down.)
            if (q.called > st.t) { const wide = tall(q.kind, u) * 0.5; g.lineCap = 'round'; g.lineWidth = Math.max(3, u * 0.035); for (const [c, part] of [['#1a162690', 1], ['#ffe08a', (q.called - st.t) / CALLED]]) { g.strokeStyle = c; g.beginPath(); g.ellipse(x, y + u * 0.02, wide, wide * 0.32, 0, -TAU / 4, -TAU / 4 + TAU * part); g.stroke(); } }
            // (Which way it goes: a small arrow beside what it craves. Who bears coins shows one.)
            const r = Math.max(7, u * 0.1), ax = x + q.dir * r * 1.5; g.fillStyle = '#efe9dccc'; g.beginPath(); g.moveTo(ax, top - r * 0.6); g.lineTo(ax + q.dir * r * 0.8, top); g.lineTo(ax, top + r * 0.6); g.fill();
            taste(g, q.craves, x, top, r);
            if (q.party || q.stranger) coin(g, x - q.dir * r * 2, top, r * 0.8);
            if (k.great) greats.push(() => { const y0 = Math.max(150, top - u * 0.3); panel(x - u * 0.62, y0, u * 1.24, 12, '#0c0a18e0', 6); panel(x - u * 0.62 + 2, y0 + 2, (u * 1.24 - 4) * Math.max(0.04, left), 8, TASTE_COLOURS[q.craves], 4); font(14, 700); text(`${Math.round(100 * left)} %${q.turns ? ' \u2190' : ''}`, Math.max(L.left + 130, Math.min(L.right - 130, x)), y0 - 6, '#ffe9a6'); });
            if (L.own) hits.push({ x: x - u * 0.26, y: y - tall(q.kind, u) - u * 0.2, w: u * 0.52, h: tall(q.kind, u) + u * 0.25, ghost: q.id });
        }
    }
    function fly(st, L) {
        const { u } = L;
        flies = flies.filter((f) => f.k !== st.k || (st.t >= f.at && st.t - f.at < FLIES));
        for (const f of flies) { if (f.k !== st.k) continue; const q = st.guests.find((o) => o.id === f.to); if (!q) continue; const t = (st.t - f.at) / FLIES, x = f.x + (L.x(q.x) - f.x) * t, y = f.y + (L.y - u * 0.05 - f.y) * t - Math.sin(t * Math.PI) * u * 0.22; if (f.bun) bun(g, x, y, u * 0.11); else dish(g, x, y, Math.max(3, u * (0.05 + 0.012 * f.level)), f.taste); }
        const now = performance.now(); floats = floats.filter((f) => now - f.at < 1300);
        for (const f of floats) { if (f.k !== st.k) continue; const t = (now - f.at) / 1300; g.globalAlpha = 1 - t * t; coin(g, L.x(f.x), f.y - t * u * 0.5, u * 0.09); g.globalAlpha = 1; }
    }
    /** What has flown since the last frame: a stall that has just served sends a dish to each it served. */
    let last = new Map();
    function served(s) {
        for (const st of s.streets) {
            const L = streets[st.k], before = last.get(st.k) ?? 0, was = before > st.t ? 0 : Math.max(before, st.t - FLIES); last.set(st.k, st.t);
            if (s.phase !== NIGHT) continue;
            for (const o of st.stalls) if (o.shot > was && o.shot <= st.t) for (const q of STALLS[o.kind].all ? st.guests.filter((q) => q.hit >= o.shot && Math.abs(q.x - o.col) <= o.reach + 0.1) : [{ id: o.at }]) flies.push({ k: st.k, at: o.shot, to: q.id, x: L.x(o.col), y: L.foot(o.side) - L.u * 0.45, taste: STALLS[o.kind].taste, level: o.level });
        }
        if (flies.length > 160) flies.splice(0, flies.length - 160);
    }
    function hear(e, s) {
        if (e.what === 'hungry') { const o = out.get(e.street); out.set(e.street, { n: (o && s.frame - o.at < 60 ? o.n : 0) + e.out, at: s.frame }); }
        if (e.what === 'coin') { const L = streets[e.street]; if (L) floats.push({ k: e.street, x: e.x, y: L.foot(e.side) - L.u, at: performance.now() }); }
        if (e.what === 'bun') { const L = streets[e.street], p = s.players[e.p]; if (L) flies.push({ k: e.street, at: s.streets[e.street].t, to: e.to, x: L.x((p.part + 0.5) * COLS - 0.5), y: L.y + L.u * 1.5, bun: true }); }
    }

    /** Who comes tonight, in their order. */
    function expected(s, ui) {
        const me = s.players[ui.me], st = me ? streetOf(s, me) : s.streets[0], line = lineUp(s, st);
        const n = line.length, w = Math.min(42, (W * 0.74 - 222) / Math.max(1, n + 1)), x0 = 222, done = s.phase === NIGHT ? st.next : 0;
        font(20, 700); sign(g, 'crowd', 24, 54, 34); text(`${n}`, 64, 80, '#efe9dc', 'left');
        // What most of them crave.
        const crave = [0, 1, 2, 3].map((t) => [t, line.filter((q) => q.craves === t).length]).sort((a, b) => b[1] - a[1]); font(17, 650); for (let k = 0; k < 2; k++) if (crave[k][1]) { taste(g, crave[k][0], 38 + k * 62, 118, 12); text(`${crave[k][1]}`, 56 + k * 62, 124, '#efe9dc', 'left'); }
        // Two rows, by the end of the street they come from; the first to come stands at the left in both.
        for (const from of [0, 1]) { const y = from ? 122 : 74, d = from ? -1 : 1, x = x0 - 26; g.fillStyle = '#c9c0d6'; g.beginPath(); g.moveTo(x - 9 * d, y - 10); g.lineTo(x + 9 * d, y); g.lineTo(x - 9 * d, y + 10); g.fill(); }
        let x = x0;
        line.forEach((q, k) => {
            const great = GUESTS[q.kind].great, wide = great ? w * 1.7 : w, u = Math.min(great ? 30 : 44, w * 1.5), foot = q.from ? 140 : 92, r = Math.min(9, w * 0.26); x += wide / 2;
            g.globalAlpha = k < done ? 0.22 : 1; ghost(g, x - r * 0.5, foot, u, q.kind, { icon: true, craves: q.craves, at: k * 9 }); taste(g, q.craves, x + wide * 0.5 - r - 1, foot - r, r);
            if (q.stranger || q.party) coin(g, x + wide * 0.5 - r - 1, foot - r * 3.2, r * 0.7);
            g.globalAlpha = 1; hits.push({ x: x - wide / 2, y: foot - 46, w: wide, h: 48, guest: q }); x += wide / 2;
        });
    }
    function market(s, ui) {
        const p = s.players[ui.me]; if (!p || p.late) return;
        const { left, cw, offers, offerH, bench, bw, right } = slots, day = s.phase === DAY;
        panel(left - 14, offers - 32, right - left + 28, H - offers + 26, '#1b1729f0', 14);
        font(14, 650); text('Market', left, offers - 11, '#c9c0d6', 'left');
        if (p.hold && day) { sign(g, 'yes', right - 20, offers - 26, 18); sign(g, 'moon', right - 42, offers - 26, 18); }
        if (!day) g.globalAlpha = 0.35;
        p.offers.forEach((kind, k) => {
            const x = left + k * cw + 4, w = cw - 8, y = offers;
            if (kind < 0) { panel(x, y, w, offerH, '#251f36', 9); return; }
            const o = STALLS[kind], no = whyNot(s, p, kind), all = owned(s, p).filter((q) => q.o.kind === kind), have = all.reduce((a, q) => a + copies(q.o.level), 0), best = Math.max(0, ...all.map((q) => q.o.level)), third = have % 3 === 2, friend = third ? null : mates(s, p.street).find((q) => q !== p && !q.computer && p.gave !== s.night && owned(s, q).filter((x) => x.o.kind === kind && x.o.level === 1).length === 2), on = day && ui.offer === k;
            panel(x, y, w, offerH, on && !no ? '#4a4064' : '#332c49', 9); panel(x, y, w, 5, TASTE_COLOURS[o.taste], 3);
            if (third && day) { g.strokeStyle = '#ffe08a'; g.lineWidth = 2.5; g.beginPath(); g.roundRect(x, y, w, offerH, 9); g.stroke(); }
            if (no && day) g.globalAlpha = 0.5;
            wares(g, x + w * 0.44, y + 76, 58, kind); taste(g, o.taste, x + 17, y + 24, 11);
            for (let c = 0; c < o.cost; c++) coin(g, x + w - 15 - c * 15, y + 23, 8);
            // (How filling it is, at its first level: guests need about as much as is written on them.)
            font(12, 600); { const rate = `+${Math.round(o.food * 60 / o.every)}/s`; text(rate, x + w - 8, y + 50, '#d8d0e4', 'right'); if (w > 140) sign(g, 'full', x + w - 28 - g.measureText(rate).width, y + 35, 18); } if (o.all) sign(g, 'crowd', x + w - 30, y + 53, 24);
            font(15, 650); text(o.name, x + w / 2, y + 98);
            // Below: how many of the three that make a better one there are (a friend's in their colour), and the best one has.
            const got = friend ? 2 : have % 3, c = friend ? OWNERS[friend.i] : '#ffe08a'; if (best > 1) stars(g, x + 24, y + 112, 6, best);
            if (friend) sign(g, 'gift', x + 10, y + 102, 18);
            // (There are the coins, but no room on the bench.)
            if (no && p.coins >= o.cost && day) sign(g, 'no', x + w - 26, y + 102, 20);
            for (let d = 0; d < 3; d++) { g.beginPath(); g.arc(x + w / 2 + (d - 1) * 16, y + 112, 5, 0, TAU); g.lineWidth = 1.5; g.strokeStyle = d === got && (third || friend) ? '#fff' : '#8a80a0'; if (d < got) { g.fillStyle = c; g.fill(); } else g.stroke(); }
            if (day) g.globalAlpha = 1;
            hits.push({ x, y, w, h: offerH, offer: k });
        });
        g.globalAlpha = 1;
        font(14, 650);
        for (let k = 0; k < BENCH; k++) {
            const x = left + k * bw, o = p.bench[k], on = ui.over === k && ui.from >= 0 && day;
            panel(x + 3, bench, bw - 6, bw + 6, on ? '#5a4d2f' : '#2a243d', 8);
            if (o) { if (ui.from === k && ui.drags) g.globalAlpha = 0.35; taste(g, STALLS[o.kind].taste, x + 16, bench + 14, 8); wares(g, x + bw / 2, bench + bw * 0.86, bw * 0.56, o.kind); stars(g, x + bw * 0.62, bench + 13, 5.5, o.level); g.globalAlpha = 1; }
            if (ui.from === k && !ui.drags) { g.strokeStyle = '#ffe08a'; g.lineWidth = 3; g.beginPath(); g.roundRect(x + 3, bench, bw - 6, bw + 6, 8); g.stroke(); }
            hits.push({ x: x + 3, y: bench, w: bw - 6, h: bw + 6, bench: k });
        }
    }
    /** The first move, shown again and again as long as nothing stands: a stall glides from the market to a plot, and by night a bun to a ghost. */
    function shown(s, ui) {
        const p = s.players[ui.me]; if (!p || s.night !== 1 || ui.drags || p.late) return;
        const f = performance.now() / 2200 % 1, t = Math.min(1, f / 0.7), k = t * t * (3 - 2 * t); let a, b, draw;
        if (s.phase === DAY && !placed(s, p).length) {
            const from = ui.from >= 0 ? ui.from : p.bench.findIndex(Boolean), n = p.offers.findIndex((o) => o >= 0 && !whyNot(s, p, o)), o = from >= 0 ? lies(s, p, from) : n >= 0 ? { kind: p.offers[n] } : null; if (!o) return;
            const q = place(s, p, ON_STREET + 1); a = from >= 0 ? { x: slots.left + (from + 0.5) * slots.bw, y: slots.bench + slots.bw * 0.7 } : { x: slots.left + (n + 0.5) * slots.cw, y: slots.offers + 76 }; b = { x: q.x, y: q.y - 8 }; draw = (x, y) => wares(g, x, y, 62, o.kind);
        } else if (s.phase === NIGHT && p.buns && !p.did.buns) {
            const h = hits.find((q) => q.ghost !== undefined && q.x > W * 0.25 && q.x < W * 0.75); if (!h) return; a = { x: h.x + h.w / 2, y: h.y + 190 }; b = { x: h.x + h.w / 2, y: h.y + h.h * 0.6 }; draw = (x, y) => bun(g, x, y, 15);
        } else return;
        const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k - Math.sin(k * Math.PI) * 30;
        g.globalAlpha = Math.min(1, f * 8, (1 - f) * 5) * 0.9; draw(x, y);
        // (The pointer that carries it.)
        g.fillStyle = '#fff'; g.strokeStyle = '#1a1626'; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath(); for (const [i, j] of [[0, 0], [0, 27], [7, 21], [12, 32], [17, 30], [12, 19], [21, 19]]) g.lineTo(x + 8 + i, y - 12 + j); g.closePath(); g.fill(); g.stroke(); g.globalAlpha = 1;
    }
    /** What is in hand goes with the pointer. */
    function carried(s, ui) { const p = s.players[ui.me], o = p && ui.drags && ui.from >= 0 && lies(s, p, ui.from); if (o) stall(g, ui.x, ui.y + U * 0.4, Math.min(U, 100), o, { colour: OWNERS[p.i] }); }
    /** The sky, and under it all that is written at the top. By day it is dusk; when the street opens it gets dark. */
    function stage(s) {
        dark += ((s.phase === NIGHT ? 1 : s.phase === DAY ? 0.12 : 0.7) - dark) * 0.035;
        const now = [W, H, canvas.width, Math.round(dark * 40), ...streets.flatMap((L) => [L.k, L.left, L.right, L.line, L.y, L.u])].join();
        if (now !== drawn) { drawn = now; backdrop(Math.round(dark * 40) / 40); }
        g.drawImage(behind, 0, 0, W, H);
    }
    /** What stands still behind it all is one picture, made anew only as the light changes: sky, town and stones, darker at the top for what is written there. */
    function backdrop(night) {
        const d = canvas.width / W, { line } = streets.find((L) => L.own); behind.width = canvas.width; behind.height = canvas.height;
        const b = behind.getContext('2d'); b.setTransform(d, 0, 0, d, 0, 0);
        b.fillStyle = '#14111f'; b.fillRect(0, 0, W, H);
        scene.sky(b, W, H, line, night); if (line >= 300) scene.moon(b, W * 0.79, line * (0.78 - 0.3 * night), Math.min(54, line * 0.16), night);
        for (const L of [...streets].sort((p, q) => p.own - q.own)) {
            b.save(); b.beginPath(); b.rect(L.left, 0, L.right - L.left, H); b.clip();
            scene.town(b, L.left, L.right, L.line, Math.max(L.u, 84), L.line - 150, night, L.k); scene.ground(b, L.left, L.right, L.y, L.u, night, H);
            b.restore();
        }
        const c = b.createLinearGradient(0, 0, 0, 190); c.addColorStop(0, '#0c0a18e0'); c.addColorStop(0.7, '#0c0a18a8'); c.addColorStop(1, '#0c0a1800'); b.fillStyle = c; b.fillRect(0, 0, W, 190);
        // (Where the town reaches up to the writing, the moon stands beside that.)
        if (line < 300) scene.moon(b, W - 150, 104 - 8 * night, 32, night);
    }

    return {
        size, hear,
        fresh() { dark = 0.12; flies = []; floats = []; out.clear(); last.clear(); },
        draw(s, ui) {
            hits = []; lay(s, ui.me); stage(s); served(s);
            for (const st of [...s.streets].sort((a, b) => streets[a.k].own - streets[b.k].own)) street(s, st, ui, s.frame);
            expected(s, ui);
            market(s, ui);
            for (const o of ui.points) { const at = mark(s, o), age = performance.now() - o.when; if (!at || age > SHOWN) continue; g.globalAlpha = Math.min(1, (SHOWN - age) / 900); const f = (performance.now() - o.when) / 900 % 1; g.strokeStyle = OWNERS[o.by]; g.lineWidth = 4; g.beginPath(); g.ellipse(at.x, at.y, at.u * (0.42 + 0.14 * f), at.u * (0.42 + 0.14 * f), 0, 0, TAU); g.stroke(); font(15, 700); const w = g.measureText(s.players[o.by].name).width + 14; panel(at.x - w / 2, at.y - at.u * 0.82, w, 23, '#1a1626f0', 7); text(s.players[o.by].name, at.x, at.y - at.u * 0.82 + 17, OWNERS[o.by]); g.globalAlpha = 1; }
            shown(s, ui); carried(s, ui);
        },
        /** What lies at (x, y), the uppermost first: { offer } or { bench } or { stall, by } or { ghost } or { guest } or { keeper }, or null. */
        what: (x, y) => { for (let i = hits.length - 1; i >= 0; i--) { const h = hits[i]; if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h; } return null; },
        /** The ghost nearest to (x, y), if one is near enough that it must be meant: they walk, and a hand is slower. */
        nearest: (x, y) => { let best = null, least = 70; for (const h of hits) { if (h.ghost === undefined) continue; const d = Math.hypot(Math.max(h.x - x, 0, x - h.x - h.w), Math.max(h.y - y, 0, y - h.y - h.h)); if (d < least) { least = d; best = h; } } return best; },
        /** Whose plot, and which: { by, at }. */
        plot(s, me, x, y) { const L = streets.find((o) => o.own); if (!L || Math.abs(y - L.y) > L.u * 1.55 || x < L.x0 || x >= L.end) return null; const c = Math.floor((x - L.x0) / L.u), p = mates(s, L.k).find((q) => !q.late && q.part === Math.floor(c / COLS)); return p ? { by: p.i, at: ON_STREET + (y > L.y ? COLS : 0) + c % COLS } : null; },
        selling: (x, y) => y > slots.offers - 32 && y < slots.bench - 8 && x > slots.left - 14 && x < slots.right + 14,
        slots: () => slots, spot: (s, p, at) => place(s, p, at), ghosts: () => hits.filter((h) => h.ghost !== undefined),
    };
    function mark(s, o) { const p = s.players[o.of]; return p && p.on ? { ...place(s, p, o.at), y: place(s, p, o.at).y - U * 0.42 } : null; }
}
export { TASTES, OVER, CHARM, wants };
