// draw.js — what is written and ringed over the shore (stage.js): numbers, dangers, the clock, the hand. It reads the state and changes nothing.
import { DEEP, FPS, H, SURGES, W, WALL, groundOf, heightAt, levelAt, partOf, surgeAt, surgesOf, tideOf } from './shore.js';
import { layOut } from './hand.js';
import { STRETCHES, strengthOf } from './wall.js';
import { drawTip } from './tips.js';
import { signs } from './signs.js';
import { ENOUGH, EVENTS, HERON, KEYS, ROLES, TIDES, headUp, holds, litAt, onBack, under } from './rules.js';

export const COLOURS = ['#ffd166', '#ef6f6c', '#7ad0ff', '#b9e769'], KINDS = ['#f79a45', '#4fd68f', '#c38cff', '#79cdf5'], SIGNS = '▲●■◆';
const clamp = (v) => Math.min(1, Math.max(0, v)), INK = '#0c1820';

/** What one should have time to read. */
const SLOW = ['swept', 'struck', 'yes', 'busy', 'cannot', 'loose'];
export function createDraw(canvas) {
    const x = canvas.getContext('2d'), flown = []; let night = -1, missed = -99;      // words that rise from where something happened
    const text = (t, a, b, size = 18, col = '#fff', align = 'center') => signs(x, t, a, b, size, col, align);
    const disc = (a, b, r, fill, line, w = 2) => { x.beginPath(); x.arc(a, b, r, 0, 7); if (fill) { x.fillStyle = fill; x.fill(); } if (line) { x.strokeStyle = line; x.lineWidth = w; x.stroke(); } };

    const token = (a, b, i, r = 13) => { disc(a, b, r, KINDS[i.kind], INK, 2); text(String(i.num || ''), a, b + 1, r * 1.25, INK); text(SIGNS[i.kind], a + r * 0.95, b - r * 0.85, r * 0.8, KINDS[i.kind]); };

    return function draw(s, me = 0, names = [], tip = null) {
        const k = Math.min(canvas.width / W, canvas.height / H), level = levelAt(s.tide, s.f), t = tideOf(s.tide), part = partOf(s.tide, s.f), f = s.frame;
        x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, canvas.width, canvas.height); x.setTransform(k, 0, 0, k, (canvas.width - W * k) / 2, (canvas.height - H * k) / 2);
        const back = s.f - t.ebb - t.slack, surge = part === 'back' ? surgeAt(s.tide, back) + 1 : part === 'slack' && back > -5 * FPS ? 1 : 0;
        const bell = litAt(s); s.posts.forEach((o) => { const lit = s.players[me]?.posts.includes(o.row), sunk = level - heightAt(groundOf(s.seed), o.x, o.y) > DEEP; if (bell && !lit && !sunk) disc(o.x, o.y, 42, null, '#ffd166', 5); if (lit) disc(o.x, o.y, 40, 'rgba(255,214,102,0.28)'); if (bell || lit) text(lit ? '✓' : '+1', o.x, o.y + 21, 17, sunk ? '#fff' : INK); else { x.globalAlpha = 0.55; text('▼ ' + '+1', o.x, o.y + 21, 15, sunk ? '#fff' : INK); x.globalAlpha = 1; } });
        for (const i of s.items) {
            const sunk = level - heightAt(groundOf(s.seed), i.x, i.y) > DEEP; x.globalAlpha = sunk ? 0.25 : 1;
            if (i.chest) { if (i.ask) { x.beginPath(); x.arc(i.x, i.y, 32, -1.571, -1.571 + 6.283 * i.ask / 180); x.strokeStyle = '#ffd166'; x.lineWidth = 6; x.stroke(); } }
            else { text(String(i.num || ''), i.x, i.y + 1, 19, INK); if (i.fake && !sunk) { x.globalAlpha = 0.5; x.beginPath(); x.moveTo(i.x, i.y - 15); x.bezierCurveTo(i.x + 9, i.y - 30, i.x - 9, i.y - 44, i.x + 3, i.y - 64); x.strokeStyle = INK; x.lineWidth = 2; x.stroke(); } }
            x.globalAlpha = 1;
        }
        const own = s.players[me]; if (own?.here && own.y < WALL && !own.held) { const near = under(s, own); if (near) { disc(near.x, near.y, near.chest ? 34 : 19, null, '#fff', 5); disc(near.x, near.y, near.chest ? 38 : 23, null, INK, 2); } }
        for (const q of s.seals) {
            if (level - heightAt(groundOf(s.seed), q.x, q.y) > 0.16) continue; const d = q.dir;
            if (q.wake) { const u = 1 - q.wake / 48; x.fillStyle = 'rgba(255,120,90,0.35)'; x.fillRect(q.x - 24, d > 0 ? q.y : q.y - 560 * u, 48, 560 * u); text('!', q.x, q.y - 40, 34, '#ff7a5a'); }
        }
        for (const q of s.herons) {
            if (level - heightAt(groundOf(s.seed), q.x, q.y) > 0.1) continue; const up = q.aim || headUp(q), soon = !up && q.t % 222 > 72, me0 = s.players[me], close = !me0?.here || (me0.x - q.x) ** 2 + (me0.y - q.y) ** 2 < (HERON + 130) ** 2;
            // Only what is near oneself is drawn in full: many circles over each other tell nobody anything.
            if (!close && !q.aim) { disc(q.x, q.y, HERON, null, up ? 'rgba(200,40,40,0.28)' : 'rgba(30,50,60,0.12)', 2); if (up) text('◉', q.x, q.y - 104, 20, '#ff5a5a'); continue; }
            if (up) disc(q.x, q.y, HERON, 'rgba(255,90,90,0.10)', 'rgba(200,40,40,0.75)', 3); else disc(q.x, q.y, HERON, null, soon ? 'rgba(200,60,40,0.55)' : 'rgba(30,50,60,0.25)', 2);
            if (up) text('◉', q.x, q.y - 104, 24, '#ff5a5a');
            if (q.aim) { const u = 1 - q.up / 34; disc(q.aim.x, q.aim.y, 34, 'rgba(255,60,60,0.35)', '#ff3c3c', 4); disc(q.aim.x, q.aim.y, 34 * u, 'rgba(255,60,60,0.5)'); }
        }
        const q = s.grey; if (q && part === 'back' && q.y > -70) { if (!q.up) for (const i of onBack(q)) text(String(i.num), i.x, i.y - (q.lie ? 34 : 20), 19, INK); if (q.up) { x.strokeStyle = `rgba(255,60,60,${0.75 - q.up / 110})`; x.lineWidth = 84; x.lineCap = 'round'; x.beginPath(); x.moveTo(q.x, q.y); x.lineTo(q.tx, q.ty); x.stroke(); x.lineCap = 'butt'; } }
        s.players.forEach((p, n) => {
            if (!p.here) return; const r = 17; if (n === me) disc(p.x, p.y, r + 8, null, '#fff', 3); if (p.loud) disc(p.x, p.y, 40 + (80 - p.loud) * 4, null, 'rgba(255,255,255,0.6)', 4);
            if (p.held) text('stunned', p.x, p.y - 78, 20, '#ffb199'); if (p.load.length) { p.load.forEach((i, a) => disc(p.x - (p.load.length - 1) * 5 + a * 10, p.y + r + 11, 6, KINDS[i.kind], INK, 2)); text(String(p.load.length), p.x + r + 16, p.y - 14, n === me ? 24 : 18, '#fff'); if (n === me && p.load.length >= holds(p)) text('full', p.x, p.y - 78, 18, '#ffd166'); }
        });
        // The water is about to be where one stands, too deep to stand in: said over one's own head, and where to.
        if (own?.here && own.y < WALL && part !== 'ebb') { const g = heightAt(groundOf(s.seed), own.x, own.y); if ([20, 45, 70, 95].some((d) => levelAt(s.tide, s.f + d) - g > DEEP)) { const b = own.y + 46 + 8 * Math.abs(Math.sin(f * 0.15)); x.beginPath(); x.moveTo(own.x - 22, b); x.lineTo(own.x + 22, b); x.lineTo(own.x, b + 30); x.closePath(); x.fillStyle = '#ff5a4a'; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 3; x.stroke(); } }
        if (night !== s.seed) { night = s.seed; flown.length = 0; }
        for (const m of s.moments) if (m.f > (flown.at(-1)?.f ?? -1) || (m.f === flown.at(-1)?.f && !flown.some((q) => q.f === m.f && q.kind === m.kind && q.player === m.player))) { flown.push({ ...m }); if (flown.length > 40) flown.shift(); }
        const SAYS = { haul: (m) => `Haul! +${m.n}`, home: (m) => `+${m.n}`, struck: (m) => (m.n > 10 ? `−${m.n - 10}` : m.n && m.n < 10 ? '−1' : '!'), swept: (m) => `${m.n % 100 ? 'lost' : 'swept'}${m.n % 100 ? `  −${m.n % 100}` : ''}${m.n > 99 ? `   −${Math.floor(m.n / 100)} clamp` : ''}`, yes: (m) => `${ROLES[s.players[m.player].role].name}  ✓`, busy: (m) => `${ROLES[s.players[m.player].role].name}  …`, cannot: (m) => `${ROLES[s.players[m.player].role].name}  ✕`, loose: () => '✕ clamp:  bring 3 pieces', lure: () => '✕', beak: () => 'open!', missed: () => 'missed!', rode: () => 'riding!', shoved: (m) => `+${m.n}`, post: (m) => (s.players[m.player]?.load.length >= 3 ? `clamp ${m.n}  ▼` : `clamp ${m.n}:  ${s.players[m.player]?.load.length ?? 0} / 3 pieces`), clamp: (m) => `+${m.n} clamp`, dark: (m) => `−${'◍'.repeat(m.n)}`, relit: () => '+◍' };
        const said = []; for (const m of flown) { const a = (f - m.f) / (m.kind === 'swept' && m.player === me ? 320 : SLOW.includes(m.kind) ? 200 : 80); if (a < 0 || a > 1 || !SAYS[m.kind]) continue; x.globalAlpha = 1 - a * a; const big = m.kind === 'haul' || m.kind === 'dark', X = Math.max(m.kind === 'swept' ? 330 : 130, Math.min(W - (m.kind === 'swept' ? 330 : 130), m.x)); let Y = Math.min(m.y, WALL + 10) - 44 - a * 36; while (said.some((q) => Math.abs(q.X - X) < 330 && Math.abs(q.Y - Y) < 34)) Y -= 34; said.push({ X, Y }); text(SAYS[m.kind](m), X, Y, big || m.kind === 'swept' && m.player === me ? 34 : 24, m.kind === 'dark' || m.kind === 'swept' || m.kind === 'struck' ? '#ff8f7a' : '#fff'); x.globalAlpha = 1; }
        // The wall: its lamps, and how much of tonight's stone is there.
        // Along the wall: what is about to strike each stretch, and what stands there already.
        for (let i = 0; i < STRETCHES; i++) { const q = s.wall.strikes[i]; if (!q) continue; const a = 40 + i * 304, sum = strengthOf(s.wall, i), ok = sum >= q.weight; x.fillStyle = '#cfc6ae'; x.fillRect(a, H - 24, 292, 20); x.fillStyle = ok ? '#8bd17c' : '#ffd166'; x.fillRect(a, H - 24, 292 * clamp(sum / q.weight), 20); text(!q.weight ? '0' : `${ok ? '✓  ' : ''}${sum} / ${q.weight}${q.no >= 0 ? `     ${SIGNS[q.no]} ✕` : q.half ? `     ${q.half === 'run' ? '1 2 3' : '3 3 3'} ½` : ''}`, a + 146, H - 13, 16, INK); }
        // The tide's clock: out, still, and four surges home.
        const cx = W - 250, cw = 230, whole = t.ebb + t.slack + t.back, at = (v) => cx + cw * v / whole; x.fillStyle = 'rgba(12,24,32,0.72)'; x.fillRect(cx - 14, 12, cw + 28, 64); x.fillStyle = '#5b8ea0'; x.fillRect(cx, 24, at(t.ebb) - cx, 12); x.fillStyle = '#d6be92'; x.fillRect(at(t.ebb), 24, at(t.ebb + t.slack) - at(t.ebb), 12);
        x.fillStyle = '#26475a'; x.fillRect(at(t.ebb + t.slack), 24, cw * t.back / whole, 12); surgesOf(s.tide).forEach(([a, b], i) => { x.fillStyle = part === 'back' && surge > i ? '#ff7a5a' : '#7fc4de'; const l = at(t.ebb + t.slack + t.back * a); x.fillRect(l, 20, at(t.ebb + t.slack + t.back * b) - l, 20); }); x.fillStyle = '#fff'; x.fillRect(at(Math.min(s.f, whole)) - 2, 18, 4, 24);
        if (s.event >= 0) { x.fillStyle = 'rgba(12,24,32,0.72)'; x.fillRect(W / 2 - 170, 48, 340, 30); text(EVENTS[s.event].name, W / 2, 64, 18, '#ffd166'); }
        text({ ebb: '▲', slack: '', back: `▼  ${Math.min(surge, SURGES)} / ${SURGES}`, rest: '▼' }[part], cx + cw / 2, 58, 19, part === 'back' ? '#ffb199' : '#fff');
        x.fillStyle = 'rgba(12,24,32,0.72)'; x.fillRect(10, 12, 190, 34 + s.players.filter((p) => p.here).length * 26); text(`Tide ${s.tide}/${TIDES}`, 22, 30, 19, '#fff', 'left'); let row = 0; s.players.forEach((p, n) => { if (!p.here) return; const b = 58 + row++ * 26; disc(30, b, 9, COLOURS[n], INK, 2); if (s.other) text(p.side === s.side ? '♥' : '⚑', 172 - 34, b, 15, p.side === s.side ? '#8bd17c' : '#ffb199'); text(names[n] ? names[n].slice(0, s.other ? 9 : 12) : ROLES[p.role].name, 48, b, 16, '#dfe7ec', 'left'); text(String(p.bank), 188, b, 17, '#fff', 'right'); });
        // Home with empty hands: nobody has to wait for the water.
        if (own?.here && !own.load.length && own.y > WALL && partOf(s.tide, s.f) !== 'ebb') { const slow = s.players.findIndex((p) => p.here && !p.mate && p.enough < ENOUGH && p !== own), say = own.enough < ENOUGH ? '[Space]  to the wall' : `✓  … ${slow >= 0 ? names[slow] || '' : 'mates'}`; x.fillStyle = 'rgba(12,24,32,0.85)'; x.fillRect(W / 2 - 130, 704, 260, 42); if (own.enough) { x.fillStyle = '#4d8f5a'; x.fillRect(W / 2 - 130, 704, 260 * own.enough / ENOUGH, 42); } text(say, W / 2, 726, 20, '#fff'); }
        // My hand, laid out: what stands in a set is joined by a bar and counts twice.
        const p = s.players[me]; if (p?.here && p.load.length) { const { inSet } = layOut(p.load), hold = holds(p), order = p.load.map((i, a) => [inSet[a] || 9, i.kind, i.num, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]), a0 = W / 2 - hold * 23 + 23; x.fillStyle = 'rgba(12,24,32,0.85)'; x.fillRect(a0 - 128, H - 74, hold * 46 + 290, 46); for (let i = 0; i < 5; i++) { const on = clamp(5 - p.load.length * 0.5 - i); text('›', a0 - 112 + i * 16, H - 53, 32, on > 0.75 ? '#8bd17c' : on > 0.25 ? '#5f8a62' : '#33424d'); } /* how fast one still is: each piece takes some of it */ for (let i = 0; i < hold; i++) { const o = order[i], a = a0 + i * 46; if (!o) { disc(a, H - 50, 15, null, '#52626d', 2); continue; } if (o[0] < 9) { x.fillStyle = '#ffd166'; const more = order[i + 1]?.[0] === o[0]; x.fillRect(a - 18, H - 33, more ? 46 : 36, 5); } token(a, H - 51, o[3], 16); } text(p.posts.length ? `+${p.posts.length} clamp${p.load.length < 3 ? `  ${p.load.length}/3` : ' ✓'}` : '', a0 + hold * 46 - 18, H - 51, 20, p.load.length < 3 ? '#ffb199' : '#8bd17c', 'left'); }
        // Space pressed, and nothing in reach: why nothing happens, for as long as it takes to read.
        if (p?.here && p.was & KEYS.act && !under(s, p)) missed = f; if (p?.here && f - missed < 70 && f >= missed && !p.held && p.y < WALL && !under(s, p)) {
            const by = (l, d) => l.map((i) => [(i.x - p.x) ** 2 + (i.y - p.y) ** 2, i]).filter(([a]) => a < d * d).sort((a, b) => a[0] - b[0])[0]?.[1], o = by(s.posts, 60), i = by(s.items, 130);
            if (o && !p.posts.includes(o.row)) text(litAt(s) ? 'closer' : '▼', Math.max(200, Math.min(W - 200, o.x)), o.y - 58, 20, '#fff'); else if (i) text('closer', i.x, i.y - 50, 22, '#fff');
        }
        if (tip) drawTip(x, tip);
        if (p) { const ready = !p.cool && (p.role !== 3 || p.planks); x.fillStyle = 'rgba(12,24,32,0.72)'; x.fillRect(W / 2 - 110, 10, 220, 40); text(ready ? `[Shift]  ${ROLES[p.role].power}` : `${ROLES[p.role].power}  ${p.cool ? (p.cool / FPS).toFixed(0) : '✕'}`, W / 2, 31, 18, ready ? '#8bd17c' : '#9aa7b0'); }
    };
}
