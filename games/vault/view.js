// view.js — the room as it is seen: from above, and it never moves. Everything
// is drawn from the state; what is only for the eye (where a piece is on its way
// to, sparks, numbers that rise) is kept here.
import { PIECES, DRILL, BRACE, LURE, COIL, kindOf, numberOf, misfits, isCircuit } from "./sets.js";
import { WIDE, DEEP, BENCHES, EXIT, EXIT_R, QUIET, SWEEP, OVER, LEAD, BEAT, BLAST, ROUNDS, HABITS, FPS, onBench, handOf, preview, foresee, forecast } from "./rules.js";

export const KIND = [
    { ink: '#c8452a', glow: '#ff8a5c' }, { ink: '#2567b8', glow: '#6fb2ff' }, { ink: '#9a3fa8', glow: '#e79af2' }, { ink: '#23804a', glow: '#74dc98' },
];
export const PEOPLE = ['#ffd166', '#6fd3e8', '#ff9fb2', '#b6e36b'];
const TEXT = '#ece7da', SOFT = '#94a3a8', FONT = 'system-ui, "Helvetica Neue", sans-serif', TAU = 2 * Math.PI;

/** A kind's own shape, so that colour is never alone. */
export function mark(g, kind, x, y, r) {
    g.beginPath();
    if (kind === DRILL) { g.moveTo(x, y - r); g.lineTo(x + r * 0.95, y + r * 0.75); g.lineTo(x - r * 0.95, y + r * 0.75); }
    else if (kind === BRACE) g.rect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6);
    else if (kind === LURE) g.arc(x, y, r * 0.92, 0, TAU);
    else { const a = r * 0.34, b = r * 0.98; g.moveTo(x - a, y - b); for (const [u, v] of [[a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a]]) g.lineTo(x + u, y + v); }
    g.closePath(); g.fill();
}

export function createView(canvas) {
    const g = canvas.getContext('2d');
    let W = 0, H = 0, u = 60, ox = 0, oy = 0, tw = 34, th = 45;
    /** Of every piece: where it is drawn now, how large, and since when it glows. */
    const at = Array.from({ length: PIECES }, () => ({ x: 0, y: 0, seen: false, flash: -1e9, fell: -1e9 }));
    const pops = [], rings = [];
    let seen = 0, clock = 0, handBox = null, chute = null;

    function size() {
        const k = globalThis.devicePixelRatio || 1;
        W = innerWidth; H = innerHeight;
        canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
        canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
        g.setTransform(k, 0, 0, k, 0, 0);
        u = Math.min((W - 330) / WIDE, (H - 262) / DEEP);
        ox = (W - u * WIDE) / 2; oy = 112;
        tw = Math.min(46, u * 0.5); th = tw * 1.32;
        handBox = { x: 90, y: H - 128, w: W - 330, h: 112 };
        chute = { x: W - 208, y: H - 122, w: 178, h: 100 };
    }
    const sx = (x) => ox + x * u, sy = (y) => oy + y * u;
    const round = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
    const write = (s, x, y, px, colour = TEXT, align = 'center', weight = 500) => { g.font = `${weight} ${px}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = colour; g.fillText(s, x, y); };

    /** Where the k-th of n pieces of bench b lies: its middle, on the screen. */
    const slot = (b, k, n) => { const w = Math.min(tw + 2, u * 3.35 / Math.max(1, n)); return [sx(BENCHES[b][0]) + (k - (n - 1) / 2) * w, sy(BENCHES[b][1])]; };

    function piece(id, x, y, { scale = 1, ghost = '', bad = false, dim = false, held = false } = {}) {
        const w = tw * scale, h = th * scale, k = kindOf(id), glow = Math.max(0, 1 - (clock - at[id].flash) / 34);
        g.save();
        g.globalAlpha = dim ? 0.4 : 1;
        if (held) { g.shadowColor = '#000a'; g.shadowBlur = 14; g.shadowOffsetY = 7; }
        round(x - w / 2, y - h / 2, w, h, 5 * scale);
        g.fillStyle = glow > 0 ? KIND[k].glow : bad ? '#f0b36a' : '#f1ecdf'; g.fill();
        g.shadowColor = 'transparent';
        if (ghost) { g.lineWidth = 2.5; g.strokeStyle = ghost; g.stroke(); }
        g.fillStyle = KIND[k].ink;
        g.font = `700 ${Math.round(w * 0.62)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(numberOf(id)), x, y - h * 0.17);
        mark(g, k, x, y + h * 0.27, w * 0.19);
        if (glow > 0) { g.globalAlpha = glow * 0.8; g.lineWidth = 3; g.strokeStyle = KIND[k].glow; round(x - w / 2 - 5 * (1 - glow) - 3, y - h / 2 - 5 * (1 - glow) - 3, w + 10 * (1 - glow) + 6, h + 10 * (1 - glow) + 6, 8); g.stroke(); }
        g.restore();
    }

    /** What has happened since the last picture, as things for the eye. */
    function take(state) {
        for (const e of state.events) {
            if (e.id <= seen) continue;
            seen = e.id;
            const rise = (x, y, s, colour, px = 22) => pops.push({ x: sx(x), y: sy(y), s, colour, px, t: clock });
            if (e.what === 'fire') for (const id of e.ids) at[id].flash = clock;
            if (e.what === 'grab') rise(e.x, e.y, '+' + e.v, '#ffd98a', 15 + Math.min(16, e.v));
            if (e.what === 'held') { rings.push({ x: sx(e.x), y: sy(e.y), r: BLAST * u, colour: KIND[BRACE].glow, t: clock }); rise(...BENCHES[e.by], 'held', KIND[BRACE].glow, 24); }
            if (e.what === 'struck') { rings.push({ x: sx(e.x), y: sy(e.y), r: BLAST * u, colour: '#ff5a48', t: clock, full: true }); for (const id of e.ids) at[id].fell = clock; }
            if (e.what === 'hit') { const p = state.players[e.p]; rise(p.x, p.y - 0.6, 'hit', '#ff7a66', 24); }
            if (e.what === 'banked') { const p = state.players[e.p]; rise(p.x, p.y - 0.6, 'banked ' + e.v, '#ffe9b0', 28); }
            if (e.what === 'landed' && e.moved) { const p = state.players[e.p]; rise(p.x, p.y - 0.6, e.moved + ' remade', PEOPLE[e.p], 18); }
        }
    }

    function room(state) {
        round(ox, oy, u * WIDE, u * DEEP, 14); g.fillStyle = '#1b2428'; g.fill();
        // The way out.
        const [ex, ey] = EXIT, armed = state.phase === QUIET;
        g.beginPath(); g.arc(sx(ex), sy(ey), EXIT_R * u, 0, TAU); g.fillStyle = '#26343a'; g.fill();
        g.setLineDash([7, 7]); g.lineWidth = 2; g.strokeStyle = armed ? '#d9c48a' : '#4a5b60'; g.stroke(); g.setLineDash([]);
        write('BANK', sx(ex), sy(ey) - 8, 17, armed ? '#d9c48a' : SOFT, 'center', 700);
        write('be here at the bell', sx(ex), sy(ey) + 13, 12, SOFT);
    }

    function draw(state, ui) {
        clock++;
        take(state);
        g.fillStyle = '#12181b'; g.fillRect(0, 0, W, H);
        room(state);
        const me = state.players[ui.me], plan = preview(state, me), seen_ = new Set(), others = state.players.filter((p) => p.on && p !== me && p.plan.length);
        const theirs = new Map(others.flatMap((p) => p.plan.map(([id]) => [id, PEOPLE[p.i]])));

        // What the next strike is after, now.
        g.save(); round(ox, oy, u * WIDE, u * DEEP, 14); g.clip();
        for (const s of state.strikes) {
            if (s.done) continue;
            const f = s.locked ? s : foresee(state, s);
            if (f.x < 0) continue;
            const near = state.phase === SWEEP && s.locked, left = LEAD + (s.beat - 1) * BEAT - state.t;
            g.lineWidth = near ? 4 : 1.5; g.strokeStyle = near ? '#ff5a48' : '#ff5a4855';
            if (near) {
                g.beginPath(); g.arc(sx(f.x), sy(f.y), BLAST * u, 0, TAU); g.fillStyle = '#ff5a4822'; g.fill(); g.stroke();
                g.beginPath(); g.arc(sx(f.x), sy(f.y), BLAST * u * Math.max(0, Math.min(1, left / BEAT)), 0, TAU); g.stroke();
            }
        }

        g.restore();

        const tags = new Map();
        for (const s of state.strikes) if (!s.done) { const { target } = s.locked ? s : foresee(state, s); if (target >= 0) tags.set(target, [...(tags.get(target) || []), s]); }

        for (let b = 0; b < BENCHES.length; b++) {
            const [x, y] = BENCHES[b], touched = plan.benches.get(b), ids = touched || onBench(state, b), bad = touched && ids.length && !isCircuit(ids), odd = bad ? misfits(ids) : [];
            const w = u * 3.42, h = th + 22, over = ui.over === b;
            round(sx(x) - w / 2, sy(y) - h / 2, w, h, 10); g.fillStyle = over ? '#35474e' : '#232f34'; g.fill();
            g.lineWidth = 2; g.strokeStyle = touched ? (bad ? '#f0a04a' : PEOPLE[ui.me]) : '#34444a'; g.stroke();
            ids.forEach((id, k) => {
                seen_.add(id);
                const [px, py] = slot(b, k, ids.length), moved = touched && me.plan.some((m) => m[0] === id);
                go(id, px, py);
                if (ui.drag && ui.drag.ids.includes(id)) return;
                piece(id, at[id].x, at[id].y, { ghost: moved ? PEOPLE[ui.me] : theirs.get(id) || (ui.picked.has(id) ? '#fff' : ''), bad: odd.includes(id) });
            });
            // The strikes that would fall here, as things lie: on which beat.
            (tags.get(b) || []).forEach((s, k) => {
                const tx = sx(x) + w / 2 - 14 - k * 27, ty = sy(y) + (y < 4 ? 1 : -1) * (h / 2 + 15);
                g.beginPath(); g.arc(tx, ty, 12, 0, TAU); g.fillStyle = '#ff5a48'; g.fill();
                write(String(s.beat), tx, ty + 1, 15, '#210a07', 'center', 800);
            });
        }

        for (const c of state.coins) {
            const r = 5 + Math.min(9, c.v * 0.7), fade = Math.min(1, c.left / 50);
            g.globalAlpha = fade; g.beginPath(); g.arc(sx(c.x), sy(c.y), r, 0, TAU); g.fillStyle = '#ffcf5c'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#8a6418'; g.stroke(); g.globalAlpha = 1;
        }

        warden(state);
        for (const p of state.players) if (p.on) runner(state, p, p === me);

        for (const r of rings) { const k = (clock - r.t) / 26; if (k > 1) continue; g.globalAlpha = 1 - k; g.lineWidth = 7 * (1 - k) + 1; g.strokeStyle = r.colour; g.beginPath(); g.arc(r.x, r.y, r.r * (0.35 + 0.75 * k), 0, TAU); g.stroke(); if (r.full) { g.globalAlpha = 0.35 * (1 - k); g.fillStyle = r.colour; g.fill(); } g.globalAlpha = 1; }
        while (rings.length && clock - rings[0].t > 26) rings.shift();
        for (const p of pops) { const k = (clock - p.t) / 62; g.globalAlpha = Math.max(0, 1 - k ** 3); write(p.s, p.x, p.y - 44 * (1 - (1 - k) ** 2), p.px, p.colour, 'center', 750); g.globalAlpha = 1; }
        while (pops.length && clock - pops[0].t > 62) pops.shift();

        // What was struck falls away.
        for (let id = 0; id < PIECES; id++) { const k = (clock - at[id].fell) / 24; if (k < 1 && !seen_.has(id)) { g.globalAlpha = 1 - k; piece(id, at[id].x, at[id].y + 30 * k * k, { scale: 1 - 0.4 * k }); g.globalAlpha = 1; } }

        hand(state, me, ui, seen_);
        track(state, ui, plan, me);
        people(state, ui);
        if (ui.drag) ui.drag.ids.forEach((id, k) => { at[id].x = ui.x + (k - ui.drag.ids.indexOf(ui.drag.id)) * (tw + 3); at[id].y = ui.y; piece(id, at[id].x, at[id].y, { scale: 1.12, held: true }); });
        for (let id = 0; id < PIECES; id++) at[id].seen = seen_.has(id);
    }

    /** A piece on its way to where it lies. */
    function go(id, x, y) { const a = at[id]; if (!a.seen) { a.x = x; a.y = y; } else { a.x += (x - a.x) * 0.28; a.y += (y - a.y) * 0.28; } }

    function warden(state) {
        const { x, y } = state.warden, s = state.strikes.find((q) => !q.done), awake = state.phase === SWEEP;
        const X = sx(x), Y = sy(y), r = u * 0.42;
        g.beginPath(); g.ellipse(X, Y + r * 0.9, r * 0.9, r * 0.3, 0, 0, TAU); g.fillStyle = '#0006'; g.fill();
        g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(X + r * Math.cos(i * TAU / 6 + TAU / 12), Y + r * Math.sin(i * TAU / 6 + TAU / 12)); g.closePath(); g.fillStyle = awake ? '#5c2620' : '#3a3336'; g.fill(); g.lineWidth = 3; g.strokeStyle = awake ? '#ff5a48' : '#8d5a55'; g.stroke();
        g.beginPath(); g.arc(X, Y, r * 0.34, 0, TAU); g.fillStyle = s ? '#ff7a66' : '#6b5350'; g.fill();
    }

    function runner(state, p, mine) {
        const X = sx(p.x), Y = sy(p.y), r = u * 0.24, c = PEOPLE[p.i];
        if (p.going && p.route.length) { g.setLineDash([4, 6]); g.lineWidth = 2; g.strokeStyle = c + 'aa'; g.beginPath(); g.moveTo(X, Y); for (const b of p.route) g.lineTo(sx(BENCHES[b][0]), sy(BENCHES[b][1])); g.stroke(); g.setLineDash([]); }
        g.beginPath(); g.ellipse(X, Y + r, r * 0.95, r * 0.35, 0, 0, TAU); g.fillStyle = '#0006'; g.fill();
        g.globalAlpha = p.stun && (p.stun >> 3) & 1 ? 0.35 : 1;
        g.beginPath(); g.arc(X, Y, r, 0, TAU); g.fillStyle = c; g.fill(); g.lineWidth = mine ? 4 : 2; g.strokeStyle = mine ? '#fff' : '#12181b'; g.stroke();
        write('ABCD'[p.i], X, Y + 1, r * 1.1, '#1a1a1a', 'center', 800);
        g.globalAlpha = 1;
        if (p.haul) write(String(p.haul), X, Y - r - 10, 14, c, 'center', 700);
    }

    function hand(state, me, ui, seen_) {
        const planned = new Set(me.plan.map((m) => m[0])), ids = ui.sort(handOf(state, me.i)).filter((id) => !planned.has(id) && !me.trade.includes(id)), step = Math.min(tw * 1.32 + 4, handBox.w / Math.max(1, ids.length));
        round(handBox.x - 8, handBox.y, handBox.w + 16, handBox.h, 12); g.fillStyle = '#182024'; g.fill();
        if (!ids.length) write('Nothing left in your hand', handBox.x + handBox.w / 2, handBox.y + 56, 16, SOFT);
        ids.forEach((id, k) => {
            seen_.add(id);
            go(id, handBox.x + handBox.w / 2 + (k - (ids.length - 1) / 2) * step, handBox.y + 56);
            if (!ui.drag || !ui.drag.ids.includes(id)) piece(id, at[id].x, at[id].y, { scale: 1.3, ghost: ui.picked.has(id) ? '#fff' : ui.no === id ? '#f0a04a' : '' });
        });
        round(chute.x, chute.y, chute.w, chute.h, 12); g.fillStyle = ui.overChute ? '#35474e' : '#182024'; g.fill(); g.setLineDash([6, 6]); g.lineWidth = 2; g.strokeStyle = '#4a5b60'; g.stroke(); g.setLineDash([]);
        write('Swap up to 3 for new ones', chute.x + chute.w / 2, chute.y + 16, 13, SOFT);
        me.trade.forEach((id, k) => { seen_.add(id); go(id, chute.x + chute.w / 2 + (k - 1) * (tw + 12), chute.y + 60); if (!ui.drag || !ui.drag.ids.includes(id)) piece(id, at[id].x, at[id].y); });
    }

    /** The nine beats along the top: what goes off on each, what it brings, and where the warden comes. */
    function track(state, ui, plan, me) {
        const w = Math.min(92, (W - 520) / 9), x0 = W / 2 - 4.5 * w, y0 = 14, h = 80, where = [...state.where];
        if (plan.ok) for (const [id, , to] of me.plan) where[id] = to;
        const f = state.phase === SWEEP ? null : forecast(state, where), beat = state.phase === SWEEP ? (state.t - LEAD) / BEAT + 1 : 0;
        for (let n = 1; n <= 9; n++) {
            const x = x0 + (n - 1) * w, s = state.strikes.find((q) => q.beat === n), live = [0, 0, 0, 0];
            for (let id = 0; id < PIECES; id++) if (where[id] >= 0 && where[id] < 10 && numberOf(id) === n) live[kindOf(id)]++;
            const on = beat >= n && beat < n + 1, past = beat >= n + 1;
            round(x + 2, y0, w - 4, h, 8); g.fillStyle = on ? '#4a5f55' : s && !s.done ? '#3d2322' : '#1f2a2e'; g.globalAlpha = past ? 0.45 : 1; g.fill();
            write(String(n), x + 15, y0 + 17, 19, s ? '#ffb3a6' : TEXT, 'center', 750);
            let k = 0;
            for (let kind = 0; kind < 4; kind++) for (let i = 0; i < live[kind]; i++, k++) { g.fillStyle = KIND[kind].glow; mark(g, kind, x + 34 + (k % 4) * 14, y0 + 13 + Math.floor(k / 4) * 13, 5); }
            if (s) {
                const held = live[BRACE] >= s.need;
                // As many squares as braces are needed, filled for those that are there.
                for (let i = 0; i < s.need; i++) { g.fillStyle = g.strokeStyle = KIND[BRACE].glow; g.lineWidth = 1.5; g.beginPath(); g.rect(x + w - 19 - i * 14, y0 + 59, 10, 10); if (live[BRACE] > i) g.fill(); else g.stroke(); }
                write(HABITS[s.habit].name, x + w / 2, y0 + 43, 13, held ? KIND[BRACE].glow : '#ff9a8a', 'center', 700);
            }
            if (f && f.by[n]) write('+' + f.by[n], x + 9, y0 + 64, 14, '#ffd98a', 'left', 700);
            g.globalAlpha = 1;
        }
        const left = state.phase === QUIET ? (state.long - state.t) / FPS : 0;
        if (state.phase === QUIET) {
            round(x0, y0 + h + 6, 9 * w, 6, 3); g.fillStyle = '#1f2a2e'; g.fill();
            round(x0, y0 + h + 6, 9 * w * Math.max(0.01, (state.long - state.t) / state.long), 6, 3); g.fillStyle = left < 6 ? '#ff7a66' : '#d9c48a'; g.fill();
            write(String(Math.ceil(left)), x0 + 9 * w + 34, y0 + 34, 38, left < 6 ? '#ff7a66' : TEXT, 'center', 700);
            write('to the bell', x0 + 9 * w + 34, y0 + 62, 13, SOFT);
        } else if (state.phase === SWEEP) write('Sweep', x0 + 9 * w + 46, y0 + 40, 24, '#ff9a8a', 'center', 700);
        write('Round ' + state.round, x0 - 46, y0 + 28, 20, TEXT, 'center', 700);
        write('of ' + ROUNDS, x0 - 46, y0 + 50, 14, SOFT);
        if (f) write('This bell brings ' + f.coins, x0 - 150, y0 + 72, 14, '#ffd98a', 'center', 700);
    }

    function people(state, ui) {
        let y = 128;
        for (const p of state.players) {
            if (!p.on) continue;
            const x = 14;
            g.beginPath(); g.arc(x + 13, y, 12, 0, TAU); g.fillStyle = PEOPLE[p.i]; g.fill(); write('ABCD'[p.i], x + 13, y + 1, 14, '#1a1a1a', 'center', 800);
            write(ui.names[p.i], x + 34, y, 15, TEXT, 'left', 650);
            write('banked ' + p.bank, x, y + 26, 15, TEXT, 'left', 600);
            write(`carries ${p.haul}`, x, y + 46, 14, SOFT, 'left');
            write(`\u00d7${p.times / 2}`, x + 100, y + 46, 17, '#ffd98a', 'left', 750);
            if (p.ready && state.phase === QUIET) write('ready', x + 100, y + 26, 13, '#9ad8a6', 'left', 650);
            y += 78;
        }
    }

    /** What is under a point of the screen: the place, and the piece, taken where it is seen, also on its way. */
    function under(state, me, sort, x, y) {
        const to = placeAt(state, me, sort, x, y);
        let id, d = 1e9;
        for (let k = 0; k < PIECES; k++) {
            const a = at[k], big = state.where[k] >= 100 && !me.plan.some((m) => m[0] === k) && !me.trade.includes(k) ? 1.3 : 1, dx = Math.abs(a.x - x), dy = Math.abs(a.y - y);
            if (a.seen && dx <= tw * big / 2 + 2 && dy <= th * big / 2 + 3 && dx + dy < d) { d = dx + dy; id = k; }
        }
        if (id === undefined) return { ...to, id };
        const planned = me.plan.find((m) => m[0] === id), b = planned ? planned[2] : state.where[id];
        return b < BENCHES.length ? { ...to, place: to.place === 'floor' ? 'bench' : to.place, id, ids: preview(state, me).benches.get(b) || onBench(state, b) } : { ...to, id };
    }
    function placeAt(state, me, sort, x, y) {
        if (x > chute.x && y > chute.y && x < chute.x + chute.w && y < chute.y + chute.h) {
            const id = me.trade.find((t) => Math.abs(at[t].x - x) < tw * 0.6);
            return { place: 'chute', id };
        }
        if (y > handBox.y) {
            const id = sort(handOf(state, me.i)).filter((t) => !me.plan.some((m) => m[0] === t) && !me.trade.includes(t)).find((t) => Math.abs(at[t].x - x) < tw * 0.68 && Math.abs(at[t].y - y) < th * 0.7);
            return { place: 'hand', id };
        }
        const benches = preview(state, me).benches;
        for (let b = 0; b < BENCHES.length; b++) {
            const [bx, by] = BENCHES[b];
            if (Math.abs(sx(bx) - x) > u * 1.72 || Math.abs(sy(by) - y) > th / 2 + 18) continue;
            const ids = benches.get(b) || onBench(state, b);
            return { place: 'bench', b, ids, id: ids.find((t, k) => Math.abs(slot(b, k, ids.length)[0] - x) <= Math.min(tw + 2, u * 3.35 / ids.length) / 2 + 0.5 && Math.abs(sy(by) - y) < th / 2 + 2) };
        }
        return { place: 'floor', x: (x - ox) / u, y: (y - oy) / u };
    }

    size();
    return { draw, size, under, toRoom: (x, y) => [(x - ox) / u, (y - oy) / u], toScreen: (x, y) => [sx(x), sy(y)], pieceAt: (id) => at[id], chute: () => chute, OVER };
}
