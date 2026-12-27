// view.js — draws the rooms of Loose Gold from above, in daylight: who is after whom,
// to whom one would throw and what that brings, and what has come of it.
import { U, WIDE, DEEP, ROOMS, WAYS, far } from "./rooms.js";
import { PLAY, CLEAR, NEAR, MARKS, JEWELS, present, catcher, gains, between } from "./rules.js";
import { TAU, PEOPLE, INK, GOLD, person, warden, coin, sack, jewel, hatch, hand, plate, line, star } from "./figures.js";

/** The floors: two shades of tile, the pillars' top and side. */
const LOOKS = [['#efe9dc', '#e7dfce', '#fdfcf8', '#bfb8a8'], ['#dfe9e6', '#d3e0dc', '#fbfefd', '#a9bbb6'], ['#ece1e4', '#e2d4d9', '#fffafb', '#bfa9b1']];

export function createView(canvas) {
    const g = canvas.getContext('2d'); let W = 0, H = 0, u = 60, ox = 0, oy = 0, clock = 0, seen = 0, pops = [], shown = 0;
    const strides = new Map();
    function size() {
        const k = globalThis.devicePixelRatio || 1; W = innerWidth; H = innerHeight; canvas.width = W * k; canvas.height = H * k; canvas.style.width = `${W}px`; canvas.style.height = `${H}px`; g.setTransform(k, 0, 0, k, 0, 0);
        u = Math.min((W - 60) / WIDE, (H - 72 - 54) / DEEP); ox = (W - u * WIDE) / 2; oy = 72;
    }
    size();
    const at = (o) => [ox + o.x / U * u, oy + o.y / U * u], text = (s, x, y, px, o) => { g.font = `750 ${px}px system-ui, "Helvetica Neue", sans-serif`; line(g, s, x, y, px, o); };
    function floor(room, t) {
        const [a, b, top, side] = LOOKS[room], { solid } = ROOMS[room];
        g.fillStyle = '#8d9a98'; g.fillRect(ox - 10, oy - 10, WIDE * u + 20, DEEP * u + 20);
        for (let y = 0; y < DEEP; y++) for (let x = 0; x < WIDE; x++) { g.fillStyle = (x + y) % 2 ? a : b; g.fillRect(ox + x * u, oy + y * u, u + 0.6, u + 0.6); }
        // Light from the windows above.
        g.save(); g.beginPath(); g.rect(ox, oy, WIDE * u, DEEP * u); g.clip(); g.fillStyle = '#ffffff50'; for (let k = 0; k < 4; k++) { const x = ox + (k * 5.6 - 0.6) * u; g.beginPath(); g.moveTo(x, oy); g.lineTo(x + 2.4 * u, oy); g.lineTo(x + 4.4 * u, oy + DEEP * u); g.lineTo(x + 2 * u, oy + DEEP * u); g.fill(); } g.restore();
        // (Within this ring a catch brings nothing more.)
        { const [x, y] = at(ROOMS[room].hatch); g.save(); g.beginPath(); g.rect(ox, oy, WIDE * u, DEEP * u); g.clip(); g.fillStyle = '#2d9c6c1c'; g.strokeStyle = '#2d9c6c88'; g.lineWidth = u * 0.04; g.beginPath(); g.arc(x, y, NEAR / U * u, 0, TAU); g.fill(); g.stroke(); g.restore(); }
        hatch(g, ...at(ROOMS[room].hatch), u, t);
        return { solid, top, side };
    }
    /** A row of pillars: drawn with what stands in it, from the back to the front. */
    function pillars(y, { solid, top, side }) {
        for (let x = 0; x < WIDE; x++) if (solid[y * WIDE + x]) {
            const X = ox + x * u, Y = oy + y * u, front = y === DEEP - 1 || !solid[(y + 1) * WIDE + x]; g.fillStyle = '#22303a22'; if (front) g.fillRect(X + u * 0.1, Y + u, u, u * 0.14);
            g.fillStyle = top; g.fillRect(X, Y - u * 0.32, u + 0.6, u + 0.6); if (front) { g.fillStyle = side; g.fillRect(X, Y + u * 0.68, u + 0.6, u * 0.32); }
            g.fillStyle = '#22303a14'; if (!solid[y * WIDE + x + 1]) g.fillRect(X + u - 2, Y - u * 0.32, 2, u);
        }
    }
    function events(s) {
        for (const e of s.events) if (e.id > seen) {
            seen = e.id; const p = s.players[e.p], [x, y] = p ? at(p) : [0, 0];
            if (e.what === 'catch') pops.push({ t: clock, x, y: y - u * 1.25, s: e.more ? `+${e.more}` : '', c: '#1d7f58', big: e.more > 0 });
            if (e.what === 'safe') pops.push({ t: clock, x, y: y - u * 1.2, s: `+${e.worth}`, c: '#a86e00', big: true, ring: true });
            if (e.what === 'caught' || e.what === 'struck') { const [cx, cy] = at(e); pops.push({ t: clock, x: cx, y: cy - u * 0.4, s: '', burst: true }); }
            if (e.what === 'warden' || e.what === 'jewel') { const [cx, cy] = at(e); pops.push({ t: clock, x: cx, y: cy - u * 0.3, s: '', ring: true, c: e.what === 'jewel' ? '#19b59d' : '#e0402c' }); }
        }
        pops = pops.filter((o) => clock - o.t < 75);
    }
    function popping() {
        for (const o of pops) {
            const f = (clock - o.t) / 75; g.globalAlpha = 1 - f * f;
            if (o.ring) { g.strokeStyle = o.c; g.lineWidth = u * 0.1 * (1 - f); g.beginPath(); g.arc(o.x, o.y + u * 0.8, u * (0.4 + f * 1.6), 0, TAU); g.stroke(); }
            if (o.burst) { g.strokeStyle = '#e0402c'; g.lineWidth = u * 0.07 * (1 - f); g.beginPath(); for (let k = 0; k < 10; k++) { const a = k * TAU / 10; g.moveTo(o.x + Math.cos(a) * u * (0.3 + f), o.y + Math.sin(a) * u * (0.3 + f)); g.lineTo(o.x + Math.cos(a) * u * (0.55 + f * 1.3), o.y + Math.sin(a) * u * (0.55 + f * 1.3)); } g.stroke(); }
            if (o.s) plate(g, o.s, o.x, o.y - f * u * 0.6, u * (o.big ? 0.42 : 0.28), { back: o.c });
            g.globalAlpha = 1;
        }
    }
    /** The way a bag would fly from p to o. */
    function arc(p, o, colour) {
        const [ax, ay] = at(p), [bx, by] = at(o); g.strokeStyle = colour; g.lineWidth = u * 0.065; g.lineCap = 'round'; g.setLineDash([u * 0.02, u * 0.17]); g.lineDashOffset = -clock * u * 0.02; g.beginPath(); g.moveTo(ax, ay - u * 0.5); g.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 - u * 1.6, bx, by - u * 0.55); g.stroke(); g.setLineDash([]);
        g.lineWidth = u * 0.075; g.beginPath(); g.ellipse(bx, by, u * 0.42, u * 0.25, 0, 0, TAU); g.stroke();
    }
    /** `ui`: { me, lesson }. */
    function draw(s, ui) {
        clock++; g.fillStyle = '#cfd6d3'; g.fillRect(0, 0, W, H);
        if (seen > s.told) seen = 0;
        events(s);
        const look = floor(s.room, clock), me = s.players[ui.me], play = s.phase === PLAY;
        for (const c of s.coins) { const [x, y] = at(c); coin(g, x, y - (c.wait ? Math.sin(c.wait / 36 * Math.PI) * u * 0.4 : 0), u); }
        // Who is after whom.
        if (play) for (const w of s.wardens) { const p = s.players[w.after]; if (!p) continue; const [ax, ay] = at(w), [bx, by] = at(p), hot = p.i === ui.me; g.strokeStyle = hot ? '#e0402c' : '#e0402c66'; g.lineWidth = u * (hot ? 0.06 : 0.035); g.setLineDash([u * 0.12, u * 0.14]); g.lineDashOffset = -clock * 0.6; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); g.setLineDash([]); }
        if (me && me.on && play) { const [x, y] = at(me); g.strokeStyle = PEOPLE[me.i]; g.lineWidth = u * 0.06; g.beginPath(); g.ellipse(x, y, u * 0.36, u * 0.21, 0, 0, TAU); g.stroke(); }
        const all = [...s.wardens.map((w, k) => ({ o: w, y: w.y, k })), ...present(s).map((p) => ({ o: p, y: p.y, p }))]; if (s.jewel) all.push({ o: s.jewel, y: s.jewel.y, j: true }); all.sort((a, b) => a.y - b.y);
        let n = 0;
        for (let row = 0; row <= DEEP; row++) {
            for (; n < all.length && all[n].y < row * U; n++) one(all[n]);
            if (row < DEEP) pillars(row, look);
        }
        for (; n < all.length; n++) one(all[n]);
        function one({ o, p, j, k }) {
            const [x, y] = at(o), key = p ? p.i : 10 + k, was = strides.get(key) || { x, y, s: 0 }, d = Math.hypot(x - was.x, y - was.y); strides.set(key, { x, y, s: d > 0.1 && d < u ? was.s + d / u * 5.5 : 0 }); const stride = strides.get(key).s;
            if (j) { jewel(g, x, y - u * (0.35 + 0.07 * Math.sin(clock / 15)), u * 0.32); plate(g, String(o.worth), x, y + u * 0.22, u * 0.24, { back: '#0c6a5b' }); return; }
            const side = Math.sign(Math.round(WAYS[o.face][0] / 300));
            if (!p) { warden(g, x, y, u * 1.05, { after: o.after >= 0, look: WAYS[o.face][0] / U, stride }); return; }
            // (Whoever has just been caught is left alone for a while: they flicker.)
            if (p.safe && !p.dazed && clock % 10 < 4) g.globalAlpha = 0.45;
            person(g, x, y, u, PEOPLE[p.i], { stride, look: side, bag: p.bag, jewel: p.jewel, dazed: p.dazed }); g.globalAlpha = 1;
            if (p.bag) plate(g, String(p.worth), x, y - u * (p.jewel ? 1.45 : 1.02), u * (p.i === ui.me ? 0.3 : 0.25), { back: p.jewel ? '#0c6a5b' : p.worth > p.bag ? '#1d7f58' : INK, colour: p.bag >= 16 ? '#ffd05a' : '#fff' });
            if (s.phase === PLAY) text(p.i === ui.me ? 'You' : p.name, x, y + u * 0.32, Math.max(11, u * 0.2), { colour: PEOPLE[p.i], align: 'center' });
            const word = ui.word?.(p.i); if (word) plate(g, word, x, y - u * 1.4, u * 0.25, { back: PEOPLE[p.i] });
        }
        for (const b of s.flying) { const [x, y] = at(b), f = b.t / b.long, up = Math.sin(f * Math.PI) * u * 1.2 + u * 0.4; g.fillStyle = '#22303a30'; g.beginPath(); g.ellipse(x, y, u * 0.2, u * 0.1, 0, 0, TAU); g.fill(); if (b.jewel) jewel(g, x, y - up, u * 0.26); else sack(g, x, y - up, u * (0.15 + b.bag * 0.012)); }
        // To whom one would throw, and what it would bring.
        if (play && me && me.on && me.bag && !me.dazed) {
            const o = catcher(s, me);
            if (o) { const bad = between(s, me, o), more = gains(s, me, o), [x, y] = at(o); arc(me, o, bad ? '#e0402c' : more ? '#1d9c68' : '#6f7d86'); if (more && !bad) plate(g, `+${more}`, x + u * 0.62, y - u * 0.45, u * 0.3, { back: '#1d9c68' }); }
        }
        popping();
        if (play && ui.lesson && me) teach(s, me);
        head(s);
    }
    /** The first moves, shown by a hand: run to the coins; throw to a partner; take it to the hatch. */
    function teach(s, me) {
        const f = (clock % 110) / 110, e = Math.min(1, f / 0.55), k = e * e * (3 - 2 * e), o = me.bag >= 5 && catcher(s, me), c = !me.bag || me.bag < 5 ? s.coins.reduce((a, b) => (!a || far(me, b) < far(me, a) ? b : a), null) : null, to = o ? o : c; if (!to) return;
        const [ax, ay] = at(me), [bx, by] = at(to), y = o ? by - u * 0.3 : by; hand(g, ax + (bx - ax) * k, ay + (y - ay) * k, u * 0.95, !!o && f > 0.62 && f < 0.8);
    }
    function head(s) {
        const y = 36, n = Math.max(2, present(s).length), marks = MARKS[n] || MARKS[2], top = marks[2] * 1.08, x = W * 0.3, wide = W * 0.42;
        for (let k = 0; k < 3; k++) { const X = ox + 22 + k * 58; if (k === s.room) { g.fillStyle = '#ffffffb0'; g.beginPath(); g.roundRect(X - 26, y - 24, 52, 48, 12); g.fill(); } g.globalAlpha = k <= s.room ? 1 : 0.35; jewel(g, X, y, 15); g.globalAlpha = 1; if (k < s.room || (k === s.room && s.phase !== PLAY)) text('✓', X + 13, y + 11, 20, { colour: '#1d7f58', align: 'center' }); }
        shown += (s.sum - shown) * 0.12; if (Math.abs(s.sum - shown) < 0.6 || s.sum < shown) shown = s.sum;
        text(`{coin}${Math.round(shown)}`, x - 18, y, 34, { colour: '#7a5000', align: 'right' });
        g.fillStyle = '#ffffff90'; g.beginPath(); g.roundRect(x, y - 7, wide, 14, 7); g.fill(); g.fillStyle = GOLD; g.beginPath(); g.roundRect(x, y - 7, Math.max(14, wide * Math.min(1, shown / top)), 14, 7); g.fill();
        for (const m of marks) star(g, x + wide * m / top, y, 17, s.sum >= m);
        // How much of this room is still about.
        const left = s.coins.length + s.players.reduce((a, p) => a + (p.on && !p.jewel ? p.bag : 0), 0) + s.flying.reduce((a, b) => a + (b.jewel ? 0 : b.bag), 0);
        text(s.phase === CLEAR ? '' : left ? `{coin}${left}` : `{jewel}${JEWELS[s.room]}`, x + wide + 34, y, 22);
    }
    return { draw, size, at, /** Where on the floor a point of the page is. */ spot: (x, y) => ({ x: (x - ox) / u * U, y: (y - oy) / u * U }), fresh() { seen = 0; pops = []; strides.clear(); }, get tile() { return u; } };
}
/** The first page's picture: gather, be hunted, throw, bring. */
export function createTale(canvas) {
    const w = 860, h = 190, k = globalThis.devicePixelRatio || 1, g = canvas.getContext('2d'); canvas.width = w * k; canvas.height = h * k; canvas.style.width = `${w}px`; canvas.style.height = `${h}px`; g.scale(k, k); let t = 0;
    return () => {
        t++; g.clearRect(0, 0, w, h); const u = 84, f = (t % 150) / 150;
        for (let n = 0; n < 4; n++) {
            const x = n * 220, y = 138, q = (d) => x + d; g.save(); g.beginPath(); g.roundRect(x, 0, 200, h, 16); g.clip(); g.fillStyle = '#efe9dc'; g.fillRect(x, 0, 200, h); g.fillStyle = '#e7dfce'; g.fillRect(x, 0, 100, 95); g.fillRect(x + 100, 95, 100, 95);
            if (n === 0) { const got = Math.floor(f * 5.5); for (let c = got; c < 5; c++) coin(g, q(60 + c * 28), y, u); person(g, q(22 + f * 150), y, u, PEOPLE[0], { stride: t / 5, look: 1, bag: got * 3 }); }
            if (n === 1) { const a = 125 + f * 25; g.strokeStyle = '#e0402c'; g.lineWidth = 4; g.setLineDash([8, 9]); g.beginPath(); g.moveTo(q(a - 80), y - 10); g.lineTo(q(a), y - 10); g.stroke(); g.setLineDash([]); warden(g, q(a - 88 + f * 22), y, u, { after: true, look: 1, stride: t / 7 }); person(g, q(a), y, u, PEOPLE[0], { stride: t / 6, look: 1, bag: 15 }); }
            if (n === 2) { const fly = Math.min(1, Math.max(0, (f - 0.2) / 0.35)), done = fly >= 1; person(g, q(38), y, u, PEOPLE[0], { look: 1, bag: fly ? 0 : 10 }); person(g, q(160), y, u, PEOPLE[1], { look: -1, bag: done ? 10 : 0 }); if (fly && !done) sack(g, q(38 + 122 * fly), y - 40 - Math.sin(fly * Math.PI) * 50, 22); plate(g, done ? '20' : '10', q(done ? 160 : 38 + 122 * fly), y - 88 - (done ? 0 : Math.sin(fly * Math.PI) * 28), 24, { back: done ? '#1d7f58' : INK }); }
            if (n === 3) { hatch(g, q(145), y, u * 0.62, t); if (f < 0.6) person(g, q(25 + f * 190), y, u, PEOPLE[1], { stride: t / 5, look: 1, bag: 12 }); else { person(g, q(100), y, u, PEOPLE[1], { look: 1 }); plate(g, '+20', q(145), y - 60 - (f - 0.6) * 60, 26, { back: '#a86e00' }); } }
            g.restore();
        }
    };
}
