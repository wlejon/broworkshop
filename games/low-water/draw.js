// draw.js — what the night looks like: plain shapes, seen straight from above, with nothing that sways. It reads the state and changes nothing.
import { DEEP, FPS, H, HIGH, SURGES, W, WALL, groundOf, heightAt, levelAt, partOf, surgeAt, surgesOf, tideOf } from './shore.js';
import { layOut } from './hand.js';
import { STRETCHES, strengthOf } from './wall.js';
import { HERON, LAMPS, ROLES, TIDES, headUp, holds, litAt } from './rules.js';

export const COLOURS = ['#ffd166', '#ef6f6c', '#7ad0ff', '#b9e769'], KINDS = ['#f4a259', '#5dd39e', '#c99bff', '#8ecae6'], SIGNS = '▲●■◆';
const FX = 160, FY = 90, mix = (a, b, k) => a + (b - a) * k, clamp = (v) => Math.min(1, Math.max(0, v)), INK = '#0c1820';
const DRY = [214, 190, 146], DAMP = [128, 112, 92], SHALLOW = [86, 158, 172], DARK = [16, 52, 82];

export function createDraw(canvas) {
    const x = canvas.getContext('2d'), small = document.createElement('canvas'); small.width = FX; small.height = FY; const sx = small.getContext('2d'), img = sx.createImageData(FX, FY);
    let seed = null, high = new Float32Array(FX * FY); const flown = [];      // words that rise from where something happened
    const text = (t, a, b, size = 18, col = '#fff', align = 'center') => { x.font = `600 ${size}px system-ui, sans-serif`; x.textAlign = align; x.textBaseline = 'middle'; x.fillStyle = col; x.fillText(t, a, b); };
    const disc = (a, b, r, fill, line, w = 2) => { x.beginPath(); x.arc(a, b, r, 0, 7); if (fill) { x.fillStyle = fill; x.fill(); } if (line) { x.strokeStyle = line; x.lineWidth = w; x.stroke(); } };

    function ground(s, level, next) {
        if (seed !== s.seed) { seed = s.seed; const g = groundOf(seed); for (let j = 0; j < FY; j++) for (let i = 0; i < FX; i++) high[j * FX + i] = heightAt(g, (i + 0.5) * W / FX, (j + 0.5) * H / FY); }
        const d = img.data; for (let k = 0; k < high.length; k++) {
            const h = high[k], wet = level - h, o = k * 4; let c, u;
            if (h > 1.1) { d[o] = 62; d[o + 1] = 66; d[o + 2] = 74; d[o + 3] = 255; continue; }
            if (wet > 0) { u = clamp(wet / (DEEP * 1.6)); c = wet < 0.012 ? [226, 240, 240] : [mix(SHALLOW[0], DARK[0], u), mix(SHALLOW[1], DARK[1], u), mix(SHALLOW[2], DARK[2], u)]; }
            else { u = clamp(-wet / 0.22); c = [mix(DAMP[0], DRY[0], u), mix(DAMP[1], DRY[1], u), mix(DAMP[2], DRY[2], u)]; const e = next - h; if (e > 0 && e < 0.014) c = [250, 236, 160]; else if (e > 0) c = [c[0] * 0.86, c[1] * 0.9, c[2]]; }
            d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
        }
        sx.putImageData(img, 0, 0); x.imageSmoothingEnabled = true; x.drawImage(small, 0, 0, W, H);
    }
    const token = (a, b, i, r = 13) => { disc(a, b, r, KINDS[i.kind], INK, 2); text(String(i.num || ''), a, b + 1, r * 1.25, INK); text(SIGNS[i.kind], a + r * 0.95, b - r * 0.85, r * 0.8, KINDS[i.kind]); };
    /** Two winks, or a lure's three, and then a pause. */
    const wink = (i, f) => { const t = (f + i.id * 37) % 150, n = i.fake ? 3 : 2, k = Math.floor(t / 16); return k < n && t % 16 < 8 ? 1 - (t % 16) / 8 : 0; };

    return function draw(s, me = 0, names = [], tip = null) {
        const k = Math.min(canvas.width / W, canvas.height / H), level = levelAt(s.tide, s.f), t = tideOf(s.tide), part = partOf(s.tide, s.f), f = s.frame;
        x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = INK; x.fillRect(0, 0, canvas.width, canvas.height); x.setTransform(k, 0, 0, k, (canvas.width - W * k) / 2, (canvas.height - H * k) / 2);
        const back = s.f - t.ebb - t.slack, surge = part === 'back' ? surgeAt(s.tide, back) + 1 : part === 'slack' && back > -5 * FPS ? 1 : 0, next = surge ? t.low + (HIGH - t.low) * Math.min(1, surge / SURGES) : -1;
        ground(s, level, next);
        for (const q of s.planks) { x.fillStyle = '#a9743c'; x.fillRect(q.x - 24, q.y - 58, 48, 116); x.fillStyle = '#7d5228'; for (let a = -46; a < 58; a += 22) x.fillRect(q.x - 24, q.y + a, 48, 3); }
        const bell = litAt(s); s.posts.forEach((o) => { const lit = s.players[me]?.posts.includes(o.row), sunk = level - heightAt(groundOf(s.seed), o.x, o.y) > DEEP; if (bell && !lit && !sunk) disc(o.x, o.y, 42, null, '#ffd166', 5); if (lit) disc(o.x, o.y, 40, 'rgba(255,214,102,0.28)'); x.fillStyle = INK; x.fillRect(o.x - 3, o.y - 26, 6, 34); disc(o.x, o.y - 30, 10, lit ? '#ffd166' : bell ? '#fff6d0' : '#8b949b', INK, 3); text(lit ? '✓' : ['Ⅰ', 'Ⅱ', 'Ⅲ'][o.row], o.x, o.y + 21, 17, sunk ? '#fff' : INK); });
        for (const i of s.items) {
            const sunk = level - heightAt(groundOf(s.seed), i.x, i.y) > DEEP; x.globalAlpha = sunk ? 0.25 : 1;
            if (i.chest) { x.fillStyle = '#8a5a2b'; x.fillRect(i.x - 22, i.y - 16, 44, 32); x.strokeStyle = INK; x.lineWidth = 3; x.strokeRect(i.x - 22, i.y - 16, 44, 32); x.fillStyle = '#ffd166'; x.fillRect(i.x - 5, i.y - 5, 10, 11); if (i.ask) { x.beginPath(); x.arc(i.x, i.y, 32, -1.571, -1.571 + 6.283 * i.ask / 180); x.strokeStyle = '#ffd166'; x.lineWidth = 6; x.stroke(); } }
            else { token(i.x, i.y, i); const w = wink(i, f); if (w) { x.globalAlpha = w; disc(i.x, i.y, 21, null, '#fff', 4); } }
            x.globalAlpha = 1;
        }
        for (const q of s.seals) {
            if (level - heightAt(groundOf(s.seed), q.x, q.y) > 0.16) continue; x.fillStyle = '#4b5563'; x.beginPath(); x.ellipse(q.x, q.y, q.run ? 17 : 30, q.run ? 32 : 17, 0, 0, 7); x.fill(); x.strokeStyle = INK; x.lineWidth = 3; x.stroke();
            const d = q.wake || q.run ? q.dir : part === 'back' ? 1 : -1; disc(q.x + (q.run ? 0 : 24), q.y + (q.run ? d * 28 : -8), 10, '#6b7280', INK, 3);
            if (q.wake) { const u = 1 - q.wake / 48; x.fillStyle = 'rgba(255,120,90,0.35)'; x.fillRect(q.x - 24, d > 0 ? q.y : q.y - 560 * u, 48, 560 * u); text('!', q.x, q.y - 40, 34, '#ff7a5a'); }
        }
        for (const q of s.herons) {
            if (level - heightAt(groundOf(s.seed), q.x, q.y) > 0.1) continue; const up = q.aim || headUp(q), soon = !up && q.t % 222 > 72;
            if (up) disc(q.x, q.y, HERON, 'rgba(255,90,90,0.10)', 'rgba(200,40,40,0.75)', 3); else disc(q.x, q.y, HERON, null, soon ? 'rgba(200,60,40,0.55)' : 'rgba(30,50,60,0.25)', 2);
            x.strokeStyle = INK; x.lineWidth = 4; x.beginPath(); x.moveTo(q.x - 5, q.y); x.lineTo(q.x - 5, q.y + 24); x.moveTo(q.x + 6, q.y); x.lineTo(q.x + 6, q.y + 24); x.stroke(); x.fillStyle = '#e8edf2'; x.beginPath(); x.ellipse(q.x, q.y - 4, 22, 13, 0, 0, 7); x.fill(); x.stroke();
            const hx = up ? q.x + 16 : q.x + 28, hy = up ? q.y - 44 : q.y + 14; x.beginPath(); x.moveTo(q.x + 14, q.y - 8); x.lineTo(hx, hy); x.strokeStyle = '#e8edf2'; x.lineWidth = 8; x.stroke(); disc(hx, hy, 8, '#e8edf2', INK, 3); if (up) text('◉', q.x, q.y - 66, 22, '#ff5a5a');
            if (q.aim) { const u = 1 - q.up / 34; disc(q.aim.x, q.aim.y, 34, 'rgba(255,60,60,0.35)', '#ff3c3c', 4); disc(q.aim.x, q.aim.y, 34 * u, 'rgba(255,60,60,0.5)'); }
        }
        const q = s.grey; if (q && part === 'back' && q.y > -70) { if (q.up) { x.strokeStyle = `rgba(255,60,60,${0.75 - q.up / 110})`; x.lineWidth = 84; x.lineCap = 'round'; x.beginPath(); x.moveTo(q.x, q.y); x.lineTo(q.tx, q.ty); x.stroke(); x.lineCap = 'butt'; } const out = q.up || q.lie; x.fillStyle = out ? '#5d6b7a' : 'rgba(20,34,48,0.75)'; x.beginPath(); x.ellipse(q.x, q.y, out ? 44 : 60, out ? 44 : 20, 0, 0, 7); x.fill(); if (out) { x.strokeStyle = INK; x.lineWidth = 4; x.stroke(); disc(q.x - 16, q.y + 8, 7, q.lie ? '#334' : '#ffec8a', INK, 2); disc(q.x + 16, q.y + 8, 7, q.lie ? '#334' : '#ffec8a', INK, 2); } }
        s.players.forEach((p, n) => {
            if (!p.here) return; const r = 17; if (n === me) disc(p.x, p.y, r + 8, null, '#fff', 3); if (p.loud) disc(p.x, p.y, 40 + (80 - p.loud) * 4, null, 'rgba(255,255,255,0.6)', 4);
            disc(p.x, p.y, r, COLOURS[n], INK, 3); text('RHWP'[p.role], p.x, p.y + 1, 18, INK); x.beginPath(); x.moveTo(p.x + p.dx * r, p.y + p.dy * r); x.lineTo(p.x + p.dx * (r + 10), p.y + p.dy * (r + 10)); x.strokeStyle = COLOURS[n]; x.lineWidth = 6; x.stroke();
            if (p.held) text('✶', p.x, p.y - 32, 28, '#fff'); if (p.load.length) { p.load.forEach((i, a) => disc(p.x - (p.load.length - 1) * 5 + a * 10, p.y + r + 11, 6, KINDS[i.kind], INK, 2)); text(String(p.load.length), p.x + r + 16, p.y - 14, n === me ? 24 : 18, '#fff'); if (n === me && p.load.length >= holds(p)) text('full', p.x, p.y - 34, 18, '#ffd166'); }
        });
        for (const m of s.moments) if (m.f > (flown.at(-1)?.f ?? -1) || (m.f === flown.at(-1)?.f && !flown.some((q) => q.f === m.f && q.kind === m.kind && q.player === m.player))) { flown.push({ ...m }); if (flown.length > 40) flown.shift(); }
        const SAYS = { haul: (m) => `Haul! +${m.n}`, home: (m) => `+${m.n}`, struck: () => 'struck', swept: (m) => (m.n ? 'swept home, load lost' : 'swept home'), lure: () => 'a lure!', open: () => 'open!', beak: () => 'the heron opened it!', missed: () => 'it missed!', rode: () => 'riding the seal!', shoved: (m) => `the seal brought it in! +${m.n}`, post: (m) => `${m.n} clamp${m.n > 1 ? 's' : ''}, if it gets home`, clamp: (m) => `${m.n} clamp${m.n > 1 ? 's' : ''} for the wall`, dark: (m) => `${m.n} lamp${m.n > 1 ? 's' : ''} out`, relit: () => 'a lamp lit again' };
        for (const m of flown) { const a = (f - m.f) / 80; if (a < 0 || a > 1 || !SAYS[m.kind]) continue; x.globalAlpha = 1 - a * a; const big = m.kind === 'haul' || m.kind === 'dark'; text(SAYS[m.kind](m), m.x, Math.min(m.y, WALL + 10) - 44 - a * 36, big ? 34 : 24, m.kind === 'dark' || m.kind === 'swept' || m.kind === 'struck' ? '#ff8f7a' : '#fff'); x.globalAlpha = 1; }
        // The wall: its lamps, and how much of tonight's stone is there.
        // Along the wall: what is about to strike each stretch, and what stands there already.
        x.fillStyle = '#2b3038'; x.fillRect(0, WALL - 6, W, 8); for (let i = 0; i < STRETCHES; i++) { const q = s.wall.strikes[i]; if (!q) continue; const a = 40 + i * 304, sum = strengthOf(s.wall, i), ok = sum >= q.weight; x.fillStyle = 'rgba(12,24,32,0.55)'; x.fillRect(a, H - 24, 292, 20); x.fillStyle = ok ? '#8bd17c' : '#ffd166'; x.fillRect(a, H - 24, 292 * clamp(sum / q.weight), 20); text(`${sum} of ${q.weight}${q.no >= 0 ? '   not ' + SIGNS[q.no] : q.half ? (q.half === 'run' ? '   rows half' : '   same numbers half') : ''}`, a + 146, H - 13, 15, sum > q.weight * 0.4 ? INK : '#fff'); }
        for (let i = 0; i < LAMPS; i++) disc(32 + i * 24, H - 44, 8, i < s.lamps ? '#ffd166' : '#39414b', INK, 2);
        // The tide's clock: out, still, and four surges home.
        const cx = W - 250, cw = 230, whole = t.ebb + t.slack + t.back, at = (v) => cx + cw * v / whole; x.fillStyle = 'rgba(12,24,32,0.72)'; x.fillRect(cx - 14, 12, cw + 28, 64); x.fillStyle = '#5b8ea0'; x.fillRect(cx, 24, at(t.ebb) - cx, 12); x.fillStyle = '#d6be92'; x.fillRect(at(t.ebb), 24, at(t.ebb + t.slack) - at(t.ebb), 12);
        x.fillStyle = '#26475a'; x.fillRect(at(t.ebb + t.slack), 24, cw * t.back / whole, 12); surgesOf(s.tide).forEach(([a, b], i) => { x.fillStyle = part === 'back' && surge > i ? '#ff7a5a' : '#7fc4de'; const l = at(t.ebb + t.slack + t.back * a); x.fillRect(l, 20, at(t.ebb + t.slack + t.back * b) - l, 20); }); x.fillStyle = '#fff'; x.fillRect(at(Math.min(s.f, whole)) - 2, 18, 4, 24);
        text({ ebb: 'the sea draws back', slack: 'low water', back: `the sea returns: ${Math.min(surge, 4)} of ${SURGES}`, rest: 'high water' }[part], cx + cw / 2, 58, 19, part === 'back' ? '#ffb199' : '#fff');
        x.fillStyle = 'rgba(12,24,32,0.72)'; x.fillRect(10, 12, 190, 34 + s.players.length * 26); text(`Tide ${s.tide} of ${TIDES}`, 22, 30, 19, '#fff', 'left'); s.players.forEach((p, n) => { const b = 58 + n * 26; disc(30, b, 9, p.here ? COLOURS[n] : '#555', INK, 2); text(p.here ? (names[n] ? names[n].slice(0, 12) : ROLES[p.role].name) : 'nobody', 48, b, 16, '#dfe7ec', 'left'); text(String(p.bank), 188, b, 17, '#fff', 'right'); });
        // My hand, laid out: what stands in a set is joined by a bar and counts twice.
        const p = s.players[me]; if (p?.here && p.load.length) { const { inSet } = layOut(p.load), hold = holds(p), order = p.load.map((i, a) => [inSet[a] || 9, i.kind, i.num, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]), a0 = W / 2 - hold * 23 + 23; x.fillStyle = 'rgba(12,24,32,0.85)'; x.fillRect(a0 - 28, H - 74, hold * 46 + 190, 46); for (let i = 0; i < hold; i++) { const o = order[i], a = a0 + i * 46; if (!o) { disc(a, H - 50, 15, null, '#52626d', 2); continue; } if (o[0] < 9) { x.fillStyle = '#ffd166'; const more = order[i + 1]?.[0] === o[0]; x.fillRect(a - 18, H - 33, more ? 46 : 36, 5); } token(a, H - 51, o[3], 16); } text(p.posts.length ? `+${p.posts.length} clamp${p.posts.length > 1 ? 's' : ''}` : '', a0 + hold * 46 - 18, H - 51, 22, '#fff', 'left'); }
        if (tip) {
            x.font = '600 21px system-ui, sans-serif'; const lines = ['']; for (const w of tip.text.split(' ')) { const next = lines.at(-1) ? `${lines.at(-1)} ${w}` : w; if (x.measureText(next).width > 430) lines.push(w); else lines[lines.length - 1] = next; }
            const w = Math.max(...lines.map((l) => x.measureText(l).width)) + 36, h = lines.length * 28 + 22, right = tip.x < W / 2, a = Math.min(W - w - 12, Math.max(12, right ? tip.x + 60 : tip.x - 60 - w)), b = Math.min(WALL - h - 14, Math.max(90, tip.y - h - 30));
            x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.moveTo(right ? a : a + w, b + h / 2); x.lineTo(tip.x, tip.y); x.stroke(); x.fillStyle = '#fbf7ea'; x.fillRect(a, b, w, h); x.strokeStyle = INK; x.strokeRect(a, b, w, h); lines.forEach((l, i) => text(l, a + 18, b + 25 + i * 28, 21, INK, 'left'));
        }
        if (p) { const ready = !p.cool && (p.role !== 3 || p.planks); x.fillStyle = 'rgba(12,24,32,0.72)'; x.fillRect(W / 2 - 170, 12, 340, 34); text(`${ROLES[p.role].power}: ${ready ? 'ready (Shift)' : p.cool ? (p.cool / FPS).toFixed(0) + ' s' : 'none left this tide'}`, W / 2, 30, 18, ready ? '#8bd17c' : '#9aa7b0'); }
    };
}
