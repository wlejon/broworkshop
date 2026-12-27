// draw.js — the bay at night, seen from above, in plain shapes: what is dry is sand, what can hurt is red, what one is after glows.
import { BANKS, BODY, FPS, H, KEYS, LONG, MOST, NIGHT, QUAY, ROCKS, SEAS, TIDE, W, WARN, anger, dry, leftOf, levelAt, pullOf, pulls } from './rules.js';
export const COLOURS = ['#ffb347', '#7be0a0', '#8fc7ff', '#f29bd0'], MARKS = ['▲', '●', '◆', '■'];
const GLOW = '255, 214, 120';

export function createDraw(canvas) {
    const x = canvas.getContext('2d'), glide = new Map(), body = { x: 800, y: 90, dx: 0, dy: 1 }; let clock = 0;
    const disc = (a, b, r, fill) => { x.beginPath(); x.arc(a, b, r, 0, 7); x.fillStyle = fill; x.fill(); };
    const oval = (a, b, r, s, fill, turn = 0) => { x.beginPath(); x.ellipse(a, b, r, s, turn, 0, 7); x.fillStyle = fill; x.fill(); };
    const glow = (a, b, r, much) => { const g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, `rgba(${GLOW}, ${much})`); g.addColorStop(1, `rgba(${GLOW}, 0)`); x.fillStyle = g; x.fillRect(a - r, b - r, r * 2, r * 2); };
    const lamp = (a, b, r = 7) => { glow(a, b, r * 5, 0.5); disc(a, b, r, '#ffe9a8'); disc(a, b, r * 0.5, '#fffdf2'); };
    const text = (t, a, b, size, col, align = 'center') => { x.font = `700 ${size}px system-ui, sans-serif`; x.textAlign = align; x.textBaseline = 'middle'; x.lineWidth = size / 5; x.strokeStyle = 'rgba(6, 16, 26, 0.85)'; x.lineJoin = 'round'; x.strokeText(t, a, b); x.fillStyle = col; x.fillText(t, a, b); };
    const key = (t, a, b, col = '#fff') => { x.font = '700 20px system-ui, sans-serif'; const w = x.measureText('Space').width + 18; x.fillStyle = '#fbf7ea'; x.beginPath(); x.roundRect(a - w / 2, b - 16, w, 32, 6); x.fill(); x.fillStyle = '#12202b'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('Space', a, b + 1); text(t, a + w / 2 + 9, b + 1, 20, col, 'left'); };

    function bay(n) {
        const l = levelAt(n.f), g = x.createLinearGradient(0, 0, 0, H), dawn = Math.max(0, n.f / NIGHT - 0.75) * 4;
        g.addColorStop(0, `rgb(${14 + dawn * 60}, ${44 + dawn * 52}, ${72 + dawn * 46})`); g.addColorStop(1, `rgb(${22 + dawn * 60}, ${76 + dawn * 40}, ${98 + dawn * 30})`); x.fillStyle = g; x.fillRect(0, 0, W, H);
        x.strokeStyle = 'rgba(190, 225, 235, 0.13)'; x.lineWidth = 2;
        for (let k = 0; k < 34; k++) { const a = (k * 419) % W, b = 50 + (k * 233) % (QUAY - 80), s = Math.sin(clock * 0.8 + k) * 14; x.beginPath(); x.moveTo(a - 34 + s, b); x.quadraticCurveTo(a + s, b - 8, a + 34 + s, b); x.stroke(); }
        BANKS.forEach((b, i) => {
            const up = Math.max(0, Math.min(1, (b.h - l) / b.h)), out = dry(n, i), it = n.it;
            oval(b.x, b.y, b.a * 1.08, b.b * 1.1, `rgba(120, 176, 170, ${0.2 + 0.25 * (1 - l)})`);
            if (!out) { x.setLineDash([10, 12]); x.strokeStyle = 'rgba(230, 240, 230, 0.35)'; x.beginPath(); x.ellipse(b.x, b.y, b.a, b.b, 0, 0, 7); x.stroke(); x.setLineDash([]); return; }
            const k = 0.72 + 0.28 * Math.min(1, up * 2.4), known = it.wary.includes(i);
            oval(b.x, b.y, b.a * k + 9, b.b * k + 8, 'rgba(240, 250, 250, 0.55)'); oval(b.x, b.y, b.a * k, b.b * k, known ? '#8d8778' : '#d9bf8b'); oval(b.x - 14, b.y - 9, b.a * k * 0.72, b.b * k * 0.66, known ? '#989282' : '#e6d09f');
            // It knows this one: its furrow is in it.
            if (known) { x.strokeStyle = '#5f5a50'; x.lineWidth = 14; x.lineCap = 'round'; x.beginPath(); x.moveTo(b.x - 46, b.y - 24); x.lineTo(b.x + 46, b.y + 24); x.moveTo(b.x + 46, b.y - 24); x.lineTo(b.x - 46, b.y + 24); x.stroke(); x.lineWidth = 2; }
        });
        for (const r of ROCKS) { disc(r.x, r.y + 6, r.r + 8, 'rgba(240, 250, 250, 0.35)'); disc(r.x, r.y, r.r, '#59636b'); disc(r.x - 8, r.y - 9, r.r * 0.7, '#717d86'); }
        x.fillStyle = 'rgba(240, 250, 250, 0.5)'; x.fillRect(0, QUAY - 5, W, 6); x.fillStyle = '#4b4438'; x.fillRect(0, QUAY, W, H - QUAY); x.fillStyle = '#5d5547'; for (let a = 0; a < W; a += 80) x.fillRect(a + 2, QUAY + 4, 76, 26);
        // One post for every lamp of the harbour: that is what the night is about.
        for (let k = 0; k < n.all; k++) { const a = W / 2 + (k - (n.all - 1) / 2) * Math.min(52, 1500 / n.all), b = 884; x.fillStyle = '#1d2226'; x.fillRect(a - 2, b - 14, 4, 26); if (k < n.home) lamp(a, b - 18, 8); else { x.strokeStyle = '#a89f8c'; x.lineWidth = 2; x.beginPath(); x.arc(a, b - 18, 7, 0, 7); x.stroke(); } }
    }
    function beast(n, dt) {
        const it = n.it, fast = 1 - Math.exp(-dt * 30), mad = anger(n); body.x += (it.x - body.x) * fast; body.y += (it.y - body.y) * fast; body.dx += (it.dx - body.dx) * Math.min(1, dt * 12); body.dy += (it.dy - body.dy) * Math.min(1, dt * 12);
        if (it.does === 'wind') {
            // Where it is going to be, before it is there.
            const p = n.players[it.who], long = Math.max(460, Math.min(760, Math.hypot(p.x - it.x, p.y - it.y) + 300)), u = Math.min(1, it.t / (SEAS[n.sea].wind - mad * 8));
            x.save(); x.translate(it.x, it.y); x.rotate(Math.atan2(it.dy, it.dx)); x.fillStyle = 'rgba(255, 92, 72, 0.2)'; x.fillRect(0, -BODY - 12, long, BODY * 2 + 24); x.fillStyle = 'rgba(255, 92, 72, 0.4)'; x.fillRect(0, -BODY - 12, long * u, BODY * 2 + 24); x.restore();
        }
        const left = it.does === 'stuck' ? leftOf(n) : 0, shake = it.does === 'stuck' && left < WARN ? Math.sin(clock * 60) * 5 : 0, turn = Math.atan2(body.dy, body.dx), wag = Math.sin(clock * (it.does === 'charge' ? 16 : it.does === 'stuck' ? 9 : 5));
        if (it.does === 'stuck') { x.strokeStyle = left < WARN ? '#ff5c48' : '#ffe9a8'; x.lineWidth = 7; x.beginPath(); x.arc(it.x, it.y, LONG + BODY + 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left / SEAS[n.sea].stuck); x.stroke(); }
        x.save(); x.translate(body.x + shake, body.y); x.rotate(turn); if (it.does === 'charge') { x.fillStyle = 'rgba(240, 250, 250, 0.35)'; x.beginPath(); x.moveTo(110, 0); x.lineTo(-190, -80); x.lineTo(-190, 80); x.fill(); }
        x.fillStyle = '#26323d'; x.beginPath(); x.moveTo(-84, 0); x.lineTo(-150, -44 + wag * 16); x.lineTo(-132, wag * 16); x.lineTo(-150, 44 + wag * 16); x.fill(); oval(10, -44, 34, 13, '#26323d', 0.7); oval(10, 44, 34, 13, '#26323d', -0.7);
        oval(0, 0, LONG + 34, BODY, '#33424f'); oval(8, 0, LONG + 8, BODY * 0.68, '#43555f'); for (const s of [-1, 1]) { disc(82, s * 21, 7, '#f7f3e4'); disc(84, s * 21, 3.5, mad > 1 || it.does === 'wind' ? '#e0452f' : '#12202b'); }
        x.restore();
        const c = Math.cos(turn), s = Math.sin(turn), loose = it.does === 'stuck' ? it.slack : it.on;
        for (let k = it.on - 1; k >= 0; k--) { const row = k % 3 - 1, a = 50 - Math.floor(k / 3) * Math.min(24, 130 / Math.max(1, Math.ceil(it.on / 3) - 1)), b = row * 19, X = body.x + shake + a * c - b * s, Y = body.y + a * s + b * c; if (k < loose) lamp(X, Y, it.does === 'stuck' ? 9 + Math.sin(clock * 8 + k) * 1.5 : 6); else disc(X, Y, 5, '#8d7f55'); }
        it.heard.forEach((i, k) => text(MARKS[i], it.x + (k - (it.heard.length - 1) / 2) * 30, it.y - 74, 26, COLOURS[i]));
        if (it.does === 'roam' && it.gone < 40) text('…', it.x, it.y - 70, 30, '#cfe3ea');
    }
    function people(n, me, names, mates, dt) {
        n.players.forEach((p, i) => {
            if (!p.here) { glide.delete(i); return; } let g = glide.get(i); if (!g || i === me || Math.hypot(g.x - p.x, g.y - p.y) > 200) glide.set(i, g = { x: p.x, y: p.y }); g.x += (p.x - g.x) * (1 - Math.exp(-dt * 25)); g.y += (p.y - g.y) * (1 - Math.exp(-dt * 25));
            const own = i === me, col = COLOURS[i], up = p.leap ? 16 : 0;
            if (p.call) for (let k = 0; k < 3; k++) { const r = ((150 - p.call) * 3 + k * 60) % 180; x.strokeStyle = col; x.globalAlpha = Math.max(0, 1 - r / 180) * 0.8; x.lineWidth = 4; x.beginPath(); x.arc(g.x, g.y, 20 + r, 0, 7); x.stroke(); x.globalAlpha = 1; }
            oval(g.x, g.y + 15, 18, 7, 'rgba(0, 0, 0, 0.35)'); if (own) { x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.ellipse(g.x, g.y + 15, 25, 11, 0, 0, 7); x.stroke(); }
            const y = g.y - up; x.fillStyle = p.stun ? '#7c858b' : col; x.beginPath(); x.roundRect(g.x - 13, y - 14, 26, 30, 10); x.fill(); disc(g.x, y - 21, 11, '#f4dcc0'); x.font = '700 15px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#12202b'; x.fillText(MARKS[i], g.x, y + 2);
            for (let k = 0; k < p.load; k++) lamp(g.x + (k - (p.load - 1) / 2) * 18, y - 44, 7);
            if (p.pull) { x.strokeStyle = '#ffe9a8'; x.lineWidth = 5; x.beginPath(); x.arc(g.x, y - 4, 27, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.pull / pullOf(p)); x.stroke(); }
            if (p.stun) text('～', g.x, y - 44, 24, '#cfe3ea');
            if (!own) text(mates[i] ? '⚙' : names[i] || '', g.x, y + 34, mates[i] ? 15 : 16, col);
        });
    }
    /** The whole night as its tides, where one is in it, and the morning at its end. */
    function night(n) {
        const a = 500, w = 600, b = 34; x.fillStyle = 'rgba(6, 16, 26, 0.55)'; x.beginPath(); x.roundRect(a - 24, 8, w + 84, 50, 12); x.fill(); x.lineWidth = 3;
        for (const past of [true, false]) { x.strokeStyle = past ? '#4f6b78' : '#a9d6e6'; x.beginPath(); for (let k = 0; k <= 300; k++) { const f = NIGHT * k / 300; if (past ? f > n.f : f < n.f) continue; const X = a + w * k / 300, Y = b + 12 - levelAt(Math.min(f, NIGHT - 1)) * 22; if (past ? k === 0 : f - NIGHT / 300 < n.f) x.moveTo(X, Y); else x.lineTo(X, Y); } x.stroke(); }
        disc(a + w * n.f / NIGHT, b + 12 - levelAt(n.f) * 22, 8, '#fff'); disc(a + w + 32, b, 11, n.f > NIGHT * 0.85 ? '#ffb347' : '#c98d3c'); x.strokeStyle = '#c98d3c'; for (let k = 0; k < 8; k++) { const c = Math.cos(k * Math.PI / 4), s = Math.sin(k * Math.PI / 4); x.beginPath(); x.moveTo(a + w + 32 + c * 14, b + s * 14); x.lineTo(a + w + 32 + c * 18, b + s * 18); x.stroke(); }
    }
    /** @param {{ names: string[], mates: boolean[], points: { x: number, y: number, seat: number }[], hint: string }} o */
    return (n, me, w, h, dt, o) => {
        clock += dt; const k = Math.min(w / W, h / H); x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#0a1c2a'; x.fillRect(0, 0, w, h); x.setTransform(k, 0, 0, k, (w - W * k) / 2, (h - H * k) / 2); x.lineCap = 'round';
        x.save(); x.beginPath(); x.rect(0, 0, W, H); x.clip(); bay(n); for (const l of n.loose) { lamp(l.x, l.y + Math.sin(clock * 3 + l.x) * 3, 8); x.strokeStyle = 'rgba(255, 233, 168, 0.6)'; x.lineWidth = 2; x.beginPath(); x.arc(l.x, l.y, 20, 0, 7); x.stroke(); }
        beast(n, dt); people(n, me, o.names, o.mates, dt); night(n);
        for (const m of n.news) { const age = n.f - m.f; if (m.kind === 'home' && age < 90) text(`+${m.much * (m.much + 1) / 2 * 10}`, m.x, m.y - 40 - age * 0.6, 24 + m.much * 5, '#ffe9a8'); if (m.kind === 'wary' && age < 70) text('✕', m.x, m.y - 60, 44, '#ff8a73'); }
        for (const q of o.points) { x.strokeStyle = COLOURS[q.seat]; x.lineWidth = 5; const r = 22 + Math.sin(clock * 6) * 5; x.beginPath(); x.arc(q.x, q.y, r, 0, 7); x.stroke(); text(o.names[q.seat] || '', q.x, q.y - 40, 18, COLOURS[q.seat]); }
        const p = n.players[me]; if (p?.here && !p.stun) { if (o.hint === 'home') text('▼', p.x, p.y + 46 + Math.sin(clock * 6) * 5, 34, '#ffe9a8'); else if (o.hint) key(o.hint, p.x, p.y - 58 - (p.load ? 24 : 0)); }
        x.restore();
    };
}
/** What the hand could do just now, for whoever has not done it yet. */
export function hintFor(n, me, done) {
    const p = n.players[me]; if (!p?.here) return ''; if (pulls(n, p)) return done.pull < 3 ? 'hold' : ''; if (p.load && n.it.does !== 'stuck') return done.home < 2 ? 'home' : '';
    return done.call < 3 && n.it.does === 'roam' && !p.call && !p.load && BANKS.some((b, i) => dry(n, i)) && p.y < QUAY ? 'call it' : '';
}
