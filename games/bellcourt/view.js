// view.js — the court as it is seen, from above; it never moves. Everything is
// drawn from the state; what is only for the eye (where something is on its way
// to, numbers that rise) is kept here.
import { WIDE, DEEP, MASKS, ROLES, PUSH, TURN, SWAP, PULL, DRUM, copy, ring, strikes, reach, act, can, hurtOf } from "./court.js";
import { PLAY, MATES, BELL, COURTS } from "./rules.js";

export const PEOPLE = ['#ffd166', '#6fd3e8', '#ff9fb2', '#b6e36b'];
const TEXT = '#efe9dc', SOFT = '#a39fa8', RED = '#ff5d4d', FONT = 'system-ui, "Helvetica Neue", sans-serif', TAU = 2 * Math.PI;

export function createView(canvas) {
    const g = canvas.getContext('2d');
    let W = 0, H = 0, u = 80, ox = 0, oy = 0, clock = 0, seen = 0;
    const at = new Map(), pops = [], flashes = [], buttons = [];

    function size() {
        const k = globalThis.devicePixelRatio || 1;
        W = innerWidth; H = innerHeight;
        canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
        canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
        g.setTransform(k, 0, 0, k, 0, 0);
        u = Math.floor(Math.min((W - 500) / WIDE, (H - 210) / DEEP));
        ox = Math.round((W - u * WIDE) / 2); oy = 84;
    }
    const cx = (x) => ox + (x + 0.5) * u, cy = (y) => oy + (y + 0.5) * u;
    const box = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
    const write = (s, x, y, px, colour = TEXT, align = 'center', weight = 500) => { g.font = `${weight} ${px}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = colour; g.fillText(s, x, y); };
    function lines(s, x, y, px, wide, colour) { let line = ''; g.font = `500 ${px}px ${FONT}`; for (const w of s.split(' ')) { if (line && g.measureText(line + ' ' + w).width > wide) { write(line, x, y, px, colour, 'left'); y += px * 1.35; line = w; g.font = `500 ${px}px ${FONT}`; } else line = line ? line + ' ' + w : w; } write(line, x, y, px, colour, 'left'); return y + px * 1.35; }

    /** What has happened since the last picture. */
    function take(s) {
        for (const e of s.events) {
            if (e.id <= seen) continue;
            seen = e.id;
            const pop = (text, colour, px = 24, up = 0) => pops.push({ x: cx(e.x), y: cy(e.y) - up * u, text, colour, px, t: clock });
            if (e.what === 'strike') flashes.push({ squares: e.squares, t: clock, colour: RED });
            if (e.what === 'bump') flashes.push({ squares: [[e.x, e.y]], t: clock, colour: '#ffe3a0' });
            if (e.what === 'hurt') pop('\u2212' + e.n, '#ffd0c4', 28, 0.1);
            if (e.what === 'fell') pop('falls', '#ffe08a', 24, 0.4);
            if (e.what === 'out') pop('a lantern is out', '#ff8d7d', 20);
            if (e.what === 'reel') pop('reels', '#ff8d7d', 20);
            if (e.what === 'flees') pop('the last one runs', '#ffe08a', 24);
            if (e.what === 'sum') pops.push({ x: W / 2, y: oy + u * 3, text: e.n > 1 ? `${e.n} at one bell: +${e.got}` : `+${e.got}`, colour: '#ffe08a', px: 26 + 6 * Math.min(5, e.n), t: clock, long: 95 });
        }
    }
    const go = (key, x, y) => { const a = at.get(key); if (!a) { at.set(key, { x, y }); return { x, y }; } a.x += (x - a.x) * 0.24; a.y += (y - a.y) * 0.24; return a; };

    function lamp(l, dies) {
        const x = cx(l.x), y = cy(l.y), r = u * 0.3;
        if (l.lit) { const glow = g.createRadialGradient(x, y, 2, x, y, u * 0.75); glow.addColorStop(0, '#ffd98a66'); glow.addColorStop(1, '#ffd98a00'); g.fillStyle = glow; g.fillRect(x - u, y - u, 2 * u, 2 * u); }
        box(x - r, y - r, 2 * r, 2 * r, 9); g.fillStyle = l.lit ? '#ffcf66' : '#3b363f'; g.fill(); g.lineWidth = 3; g.strokeStyle = l.lit ? '#8f6a1f' : '#544d59'; g.stroke();
        if (l.lit) { g.beginPath(); g.moveTo(x, y - r * 0.6); g.quadraticCurveTo(x + r * 0.7, y + r * 0.1, x, y + r * 0.6); g.quadraticCurveTo(x - r * 0.7, y + r * 0.1, x, y - r * 0.6); g.fillStyle = '#fff6d8'; g.fill(); }
        if (dies) { g.lineWidth = 5; g.strokeStyle = RED; g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.stroke(); }
    }
    function mask(m, k, how) {
        const { x, y } = go('m' + m.id, cx(m.x), cy(m.y)), great = MASKS[m.kind].great, r = u * (great ? 0.43 : 0.36);
        g.save(); g.translate(x, y);
        g.beginPath(); g.ellipse(0, r * 0.95, r * 0.8, r * 0.25, 0, 0, TAU); g.fillStyle = '#0007'; g.fill();
        g.save(); g.rotate(m.face * TAU / 4);
        // The nose shows where it looks.
        if (m.kind !== DRUM && m.kind !== 4 && m.kind !== 7) { g.beginPath(); g.moveTo(-r * 0.42, -r * 0.8); g.lineTo(0, -r * 1.36); g.lineTo(r * 0.42, -r * 0.8); g.closePath(); g.fillStyle = RED; g.fill(); }
        g.restore();
        if (great) { g.beginPath(); for (let i = 0; i < 8; i++) g.lineTo(r * Math.cos((i + 0.5) * TAU / 8), r * Math.sin((i + 0.5) * TAU / 8)); g.closePath(); } else { g.beginPath(); g.moveTo(-r * 0.82, -r * 0.8); g.lineTo(r * 0.82, -r * 0.8); g.lineTo(r * 0.82, r * 0.2); g.quadraticCurveTo(r * 0.6, r * 0.95, 0, r); g.quadraticCurveTo(-r * 0.6, r * 0.95, -r * 0.82, r * 0.2); g.closePath(); }
        g.fillStyle = how.falls ? '#6b2b2a' : great ? '#583a66' : '#4a4152'; g.fill(); g.lineWidth = how.chosen ? 4 : 2.5; g.strokeStyle = how.chosen ? '#fff' : great ? '#d6a7ea' : '#9c90a8'; g.stroke();
        write(MASKS[m.kind].name.replace('The ', ''), 0, -r * 0.24, Math.round(u * 0.17), TEXT, 'center', 700);
        const w = Math.min(r * 1.4 / m.most, u * 0.13);
        for (let i = 0; i < m.most; i++) { g.beginPath(); g.arc((i - (m.most - 1) / 2) * w, r * 0.18, w * 0.38, 0, TAU); g.fillStyle = i < m.hp - (how.lose || 0) ? '#ff9d8b' : i < m.hp ? '#ffffff' : '#2a2530'; g.fill(); }
        if (how.falls) write('falls', 0, r * 0.58, Math.round(u * 0.16), '#ffe08a', 'center', 750); else if (how.lose) write('\u2212' + how.lose, 0, r * 0.58, Math.round(u * 0.19), '#fff', 'center', 750);
        // In which turn it strikes.
        g.beginPath(); g.arc(-r * 0.85, -r * 0.85, u * 0.13, 0, TAU); g.fillStyle = '#1b1720'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#9c90a8'; g.stroke(); write(String(k + 1), -r * 0.85, -r * 0.85 + 1, Math.round(u * 0.16), TEXT, 'center', 700);
        g.restore();
    }
    function person(p, mine, reels) {
        const { x, y } = go('p' + p.i, cx(p.x), cy(p.y)), r = u * 0.27;
        g.beginPath(); g.ellipse(x, y + r, r * 0.9, r * 0.3, 0, 0, TAU); g.fillStyle = '#0007'; g.fill();
        g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = PEOPLE[p.i]; g.fill(); g.lineWidth = mine ? 4 : 2; g.strokeStyle = mine ? '#fff' : '#1b1720'; g.stroke();
        write('ABCD'[p.i], x, y + 1, r * 1.1, '#201a10', 'center', 800);
        if (reels) write('struck', x, y + r + 9, 13, '#ff8d7d', 'center', 700);
    }

    /** What can be done to a mask, as round buttons about it. */
    // (At the corners: straight beside it stands whoever does it.)
    const DEEDS = [[TURN, 3, '\u21BA', -0.88, -0.88], [TURN, 1, '\u21BB', 0.88, -0.88], [TURN, 2, 'About', 0, -1.08], [PUSH, 1, 'Push', 0.88, 0.88], [SWAP, 1, 'Swap', -0.88, 0.88], [PULL, 1, 'Call', 0, 1.08]];
    function wheel(s, me, m, ui) {
        buttons.length = 0;
        for (const [deed, turn, name, dx, dy] of DEEDS) {
            const way = can(s, me, deed, m);
            if (deed === PULL && me.role !== 3) continue;
            const ok = way && !(deed === PULL && way.d === 1), bx = Math.max(ox + 20, Math.min(ox + u * WIDE - 20, cx(m.x) + dx * u * 0.72)), by = cy(m.y) + dy * u * 0.72, r = u * 0.24, over = Math.hypot(ui.x - bx, ui.y - by) < r + 3;
            buttons.push({ x: bx, y: by, r: r + 3, deed, turn, id: m.id, ok });
            g.beginPath(); g.arc(bx, by, r, 0, TAU); g.fillStyle = !ok ? '#2c2731ee' : over ? '#fff3cf' : '#e9d9a6'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#1b1720'; g.stroke();
            write(name, bx, by + 1, name.length > 1 ? u * 0.135 : u * 0.27, ok ? '#2a2110' : '#77707d', 'center', 750);
        }
    }

    function draw(s, ui) {
        clock++;
        take(s);
        g.fillStyle = '#17131b'; g.fillRect(0, 0, W, H);
        const me = s.players[ui.me], play = s.phase === PLAY && me.on, chosen = play && s.masks.find((m) => m.id === ui.chosen);
        // Over a button the court is shown as it would be after that deed.
        let c = s, trying = null;
        if (chosen) { const b = buttons.find((q) => q.id === chosen.id && Math.hypot(ui.x - q.x, ui.y - q.y) < q.r); if (b && b.ok) { const there = copy(s); if (act(there, there.players[me.i], b.deed, b.id, b.turn)) { c = there; trying = b; } } } else buttons.length = 0;
        const quiet = s.phase === PLAY || s.phase === MATES, after = quiet ? ring(c) : null, hits = new Map();
        if (quiet) for (const m of c.masks) if (m.kind !== DRUM) for (const [x, y] of strikes(c, m)) hits.set(y * WIDE + x, (hits.get(y * WIDE + x) || 0) + 1);

        const far = play && !me.done && !chosen ? reach(s, me) : new Map();
        for (let y = 0; y < DEEP; y++) for (let x = 0; x < WIDE; x++) {
            const k = y * WIDE + x, X = ox + x * u, Y = oy + y * u;
            box(X + 2, Y + 2, u - 4, u - 4, 8); g.fillStyle = (x + y) % 2 ? '#262029' : '#2a242e'; g.fill();
            if (hits.has(k)) { g.fillStyle = `rgba(255,80,62,${0.16 + 0.1 * Math.min(3, hits.get(k))})`; g.fill(); }
            if (far.has(k) && far.get(k)) { if (ui.square === k) { g.lineWidth = 2; g.strokeStyle = PEOPLE[me.i]; g.stroke(); } g.beginPath(); g.arc(X + u / 2, Y + u / 2, ui.square === k ? 9 : 4, 0, TAU); g.fillStyle = PEOPLE[me.i]; g.fill(); }
        }
        // The strike of the mask one looks at stands out.
        const look = chosen || s.masks.find((m) => m.y * WIDE + m.x === ui.square);
        if (look && quiet) { const m = c.masks.find((o) => o.id === look.id); if (m) for (const [x, y] of strikes(c, m)) { box(ox + x * u + 5, oy + y * u + 5, u - 10, u - 10, 7); g.lineWidth = 3; g.strokeStyle = RED; g.stroke(); } }
        for (const n of s.coming) { const X = cx(n.x), Y = cy(n.y); g.setLineDash([6, 6]); g.lineWidth = 2; g.strokeStyle = '#b79fc4'; box(ox + n.x * u + 8, oy + n.y * u + 8, u - 16, u - 16, 8); g.stroke(); g.setLineDash([]); write(MASKS[n.kind].name.replace('The ', ''), X, Y - 6, u * 0.15, '#c9b6d4', 'center', 650); write('comes', X, Y + 12, u * 0.13, '#8f8199'); }
        c.lamps.forEach((l, i) => lamp(l, after && l.lit && !after.court.lamps[i].lit));
        for (const f of flashes) { const k = (clock - f.t) / 24; if (k < 1) for (const [x, y] of f.squares) { box(ox + x * u + 3, oy + y * u + 3, u - 6, u - 6, 8); g.globalAlpha = 0.75 * (1 - k); g.fillStyle = f.colour; g.fill(); g.globalAlpha = 1; } }
        while (flashes.length && clock - flashes[0].t > 24) flashes.shift();
        c.masks.forEach((m, k) => { const then = after && after.court.masks.find((o) => o.id === m.id); mask(m, k, { chosen: chosen && chosen.id === m.id, falls: after && !then, lose: after && then ? m.hp - then.hp : 0 }); });
        for (const p of c.players) if (p.on) person(p, p.i === ui.me, after && after.court.players[p.i].reels);
        if (chosen) wheel(s, me, chosen, ui);
        for (const p of pops) { const long = p.long || 60, k = (clock - p.t) / long; if (k >= 1) continue; g.globalAlpha = 1 - k ** 3; g.lineWidth = 5; g.strokeStyle = '#17131bcc'; g.font = `750 ${p.px}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeText(p.text, p.x, p.y - 34 * k); write(p.text, p.x, p.y - 34 * k, p.px, p.colour, 'center', 750); g.globalAlpha = 1; }
        for (let i = pops.length - 1; i >= 0; i--) if (clock - pops[i].t > (pops[i].long || 60)) pops.splice(i, 1);
        top(s, after, trying); left(s, ui); right(s, look, c);
        return { after };
    }

    function top(s, after) {
        write(`Court ${s.court} of ${COURTS}`, ox, 30, 22, TEXT, 'left', 700);
        write(`Bell ${s.bell}${s.bell >= 8 ? ': the masks tire' : ''}`, ox, 57, 15, SOFT, 'left');
        write(String(s.points), ox + u * WIDE, 30, 26, '#ffe08a', 'right', 750);
        write(s.worth > 1 ? `points, here times ${s.worth}` : 'points', ox + u * WIDE, 57, 14, SOFT, 'right');
        const mid = W / 2;
        if (after) {
            const n = after.court.fell, out = s.lamps.filter((l, i) => l.lit && !after.court.lamps[i].lit).length;
            write(n ? `${n} ${n === 1 ? 'falls' : 'fall'}: +${n * n * 10 * s.worth}` : 'Nobody falls', mid, 30, 21, n ? '#ffe08a' : SOFT, 'center', 700);
            write(out ? `${out} ${out === 1 ? 'lantern goes' : 'lanterns go'} out` : 'All lanterns hold', mid, 57, 16, out ? '#ff8d7d' : '#9ad8a6', 'center', 650);
        } else if (s.phase === BELL) write('The bell', mid, 40, 26, RED, 'center', 750);
    }
    function left(s, ui) {
        let y = oy + 14;
        for (const p of s.players) {
            if (!p.on) continue;
            g.beginPath(); g.arc(34, y, 13, 0, TAU); g.fillStyle = PEOPLE[p.i]; g.fill(); write('ABCD'[p.i], 34, y + 1, 15, '#201a10', 'center', 800);
            write(p.i === ui.me ? 'You' : p.name, 56, y, 16, TEXT, 'left', 650);
            if (p.done) write('done', 150, y, 14, '#9ad8a6', 'left', 700);
            write(ROLES[p.role].name, 21, y + 27, 15, '#e9d9a6', 'left', 650);
            if (s.phase === PLAY && !p.computer) {
                write(`${p.steps} ${p.steps === 1 ? 'step' : 'steps'}, ${p.deeds} ${p.deeds === 1 ? 'deed' : 'deeds'}`, 21, y + 48, 15, p.deeds ? TEXT : SOFT, 'left');
            } else if (p.computer) write('goes after you', 21, y + 48, 14, SOFT, 'left');
            y += 84;
        }
        if (s.boons.length) { write('This run', 21, y + 4, 14, SOFT, 'left'); s.boons.forEach((b, k) => write(ui.boon(b), 21, y + 27 + k * 22, 15, '#c9b6d4', 'left', 600)); }
    }
    function right(s, look, c) {
        const x = ox + u * WIDE + 22, wide = W - x - 14;
        let y = oy + 14;
        const m = look && (c.masks.find((o) => o.id === look.id) || look), next = s.coming.length ? s.coming.length : 0;
        if (m) {
            write(MASKS[m.kind].name, x, y, 22, TEXT, 'left', 700);
            y = lines(MASKS[m.kind].says[0].toUpperCase() + MASKS[m.kind].says.slice(1), x, y + 30, 16, wide, TEXT);
            if (m.kind !== DRUM) write(`Takes ${hurtOf(c, m)} ${hurtOf(c, m) === 1 ? 'heart' : 'hearts'}`, x, y + 8, 16, '#ff9d8b', 'left', 650);
            y += 34;
        } else y = lines('Point at a mask to see where it strikes. Click it to push, turn or swap it.', x, y, 16, wide, SOFT) + 10;
        write(`${s.reserve.length} still to come${next ? `, ${next} next` : ''}`, x, y + 12, 15, SOFT, 'left');
    }

    const squareAt = (x, y) => { const a = Math.floor((x - ox) / u), b = Math.floor((y - oy) / u); return a >= 0 && b >= 0 && a < WIDE && b < DEEP ? b * WIDE + a : -1; };
    function fresh() { seen = 0; at.clear(); pops.length = flashes.length = 0; }
    size();
    return { draw, size, fresh, squareAt, centre: (x, y) => [cx(x), cy(y)], buttonAt: (x, y) => buttons.find((b) => Math.hypot(x - b.x, y - b.y) < b.r) || null, buttons: () => buttons };
}
