// tips.js — each thing explained once, when it first turns up, in the place where it is. What has been understood is not said again.
import { FPS, WALL, groundOf, heightAt, levelAt, partOf, tideOf } from './shore.js';
import { headUp, litAt } from './rules.js';
import { signs, signsWidth } from './signs.js';
import { SLOTS, STRETCHES, stretchOf, strengthOf, weakest } from './wall.js';
import { layOut } from './hand.js';
import { kindOf } from '/lib/together/table.js';

const near = (p, o, d) => (p.x - o.x) ** 2 + (p.y - o.y) ** 2 < d * d;
const POWER = ['[Shift]  dash', '[Shift]  throw', '[Shift]  whistle', '[Shift]  plank'];
/** [name, when (night, me, part) gives a place or null, what is said, when it need not be said any more, whether it is a danger: then it does not wait] */
const TIPS = [
    ['out', (s, p, part) => part === 'ebb' && p.y > WALL && s.f > FPS / 2 && { x: p.x, y: WALL - 110, arrow: 1 }, '[↑]', (s, p) => p.y < WALL - 60],
    ['take', (s, p) => p.y < WALL && !p.load.length && s.items.filter((i) => !i.chest && !i.fake && near(p, i, 260) && levelAt(s.tide, s.f) - heightAt(groundOf(s.seed), i.x, i.y) < 0.02 && !s.players.some((q) => q.mate && q.here && q.y < WALL && (q.x - i.x) ** 2 + (q.y - i.y) ** 2 < (p.x - i.x) ** 2 + (p.y - i.y) ** 2)).sort((a, b) => (a.x - p.x) ** 2 + (a.y - p.y) ** 2 - (b.x - p.x) ** 2 - (b.y - p.y) ** 2)[0], '[Space]', (s, p) => p.load.length > 0, 1],
    ['hand', (s, p) => p.load.length > 0 && p.load.length < 5 && p.y < WALL && p, '{3▲}{3●}{3■}    {1▲}{2▲}{3▲}', (s, p) => layOut(p.load).inSet.some(Boolean)],
    ['home', (s, p, part) => part === 'slack' && p.load.length >= 3 && !litAt(s) && p, '↓ home', (s, p) => p.y > WALL],
    ['heron', (s, p) => s.herons.find((h) => near(p, h, 330) && (h.aim || headUp(h)) && levelAt(s.tide, s.f) - heightAt(groundOf(s.seed), h.x, h.y) < 0.1), 'freeze!', (s, p) => false, 1],
    ['chest', (s, p) => s.items.find((i) => i.chest && near(p, i, 130)), 'hold [Space]', (s) => false, 1],
    ['deep', (s, p, part) => part !== 'back' && p.y < WALL && s.players.some((q) => q.mate && q.here) && s.items.filter((i) => i.chest || !i.fake && i.num > 5).sort((a, b) => (a.x - p.x) ** 2 + (a.y - p.y) ** 2 - (b.x - p.x) ** 2 - (b.y - p.y) ** 2)[0], '[Right click]  mate fetches', (s, p) => p.load.some((i) => i.num > 5)],
    // The first time a load is in danger is the moment to know what saves it.
    ...['[Shift]!', '[Shift]!'].map((said, role) => ['save' + role, (s, p, part) => p.role === role && !p.cool && p.load.length > 1 && p.y < WALL - (role ? 270 : 110) && (part === 'back' || s.grey?.up) && p, said, (s, p) => p.cool > 0, 1]),
    ['bell', (s, p) => s.tide > 1 && litAt(s) && s.f < tideOf(s.tide).ebb + tideOf(s.tide).slack + 2 * FPS && p.load.length && (s.posts.filter((o) => !p.posts.includes(o.row)).sort((a, b) => (a.x - p.x) ** 2 + (a.y - p.y) ** 2 - (b.x - p.x) ** 2 - (b.y - p.y) ** 2)[0]), 'touch:  +1 clamp', (s, p) => p.posts.length > 0],
    ['surge', (s, p, part) => (part === 'back' || litAt(s)) && p.y < WALL && p, 'run home ↓', (s, p) => p.y > WALL, 1],
    ['need', (s, p, part) => (part === 'ebb' && p.y < WALL && s.tide > 1 || p.y > WALL && p.got > 0 && !p.load.length) && { x: 190, y: WALL + 60 }, 'collect this', () => false],
    ['seal', (s, p) => s.seals.find((q) => near(p, q, 200)), 'chase it ↓', () => false],
    ['lure', (s, p) => s.items.find((i) => i.fake && near(p, i, 420)), '✕ lure', () => false, 1],
    ['grey', (s) => s.grey && partOf(s.tide, s.f) === 'back' && s.grey.y > -60 && { x: s.grey.x, y: Math.max(20, s.grey.y + 60) }, '◀  dodge  ▶', () => false, 1],
    ...POWER.map((said, role) => ['power' + role, (s, p, part) => s.tide >= 2 && part === 'slack' && p.role === role && p.planks === 3 && !p.cool && p.y < WALL && p, said, (s, p) => p.cool > 0]),
];

/** @param {string[]} seen names of what has been said before; grows */
export function createTips(seen) {
    let now = null, until = 0, rest = 0, from = 0;
    return {
        seen,
        /** What to say now, and where: { text, x, y } or null. */
        look(s, me) {
            const p = s.players[me]; if (!p?.here || s.over) return null; const part = partOf(s.tide, s.f);
            if (now) { const at = now[1](s, p, part); if (at) now.at = { x: at.x, y: at.y, arrow: at.arrow }; else if (s.frame - from > 3 * FPS) until = Math.min(until, s.frame); if (s.frame > until || s.frame > until - 5 * FPS && now[3](s, p) || s.frame < until - 9 * FPS) { now = null; rest = s.frame + FPS / 2; } }
            if (now && !now[4]) { const t = TIPS.find((o) => o[4] && !seen.includes(o[0]) && o[1](s, p, part)); if (t) { if (s.frame - from < 3 * FPS) seen.splice(seen.indexOf(now[0]), 1); now = null; rest = 0; } }
            if (!now && s.frame >= rest || s.frame < rest - FPS) { for (const t of [...TIPS.filter((o) => o[4]), ...TIPS]) if (!seen.includes(t[0])) { const at = t[1](s, p, part); if (!at) continue; now = [...t]; now.at = { x: at.x, y: at.y, arrow: at.arrow }; from = s.frame; until = s.frame + 7 * FPS; seen.push(t[0]); break; } }
            return now && { ...now.at, text: now[2] };
        },
    };
}

/** At the wall: [name, when (wall, state) gives a place or null, what is said]. The places are those of wallview.js. */
const spare = (w) => { const f = w.foot; for (let i = f.length - 1; i >= 0; i--) for (let j = i - 1; j >= 0; j--) for (let k = j - 1; k >= 0; k--) if (kindOf([f[i], f[j], f[k]])) return [f[k], f[j], f[i]]; return null; };
/** A free place in the first stretch that is still short, or null. */
const gap = (w) => { for (let p = Math.max(0, w.at) * SLOTS; p < STRETCHES * SLOTS; p++) if (!w.spots.some((o) => o.place === p) && strengthOf(w, stretchOf(p)) < (w.strikes[stretchOf(p)]?.weight ?? 0)) return p; return null; };
const AT_WALL = [
    ['storm', (w) => { if (!w.storm || w.aim >= 0) return false; return { x: 188 + weakest(w) * 304, y: 220, w: 290 }; }, 'weakest'],
    ['alone', (w) => w.aim >= 0 && { x: 188 + w.aim * 304, y: 220, w: 290 }, 'all here ↓'],
    // How a set is built, and that one behind the wave can go on ahead of it, is shown by the pieces going there.
    ['build', (w) => { if (w.at >= 0 || w.spots.length > 1) return null; const ids = spare(w), place = gap(w); return ids && place !== null ? { ghost: { ids, place } } : null; }, ''],
    ['others', (w, s) => s.players.filter((q) => q.here && !q.mate && (!s.other || q.side === s.side)).length > 1 && { x: 796, y: 414, w: 290, h: 330 }, '[Right click]  show the others a place'],
    ['clamp', (w) => w.at < 0 && w.clamps > 0 && w.spots.length > 1 && { x: 510, y: 28, w: 130, h: 38 }, 'set loses nothing'],
    ['ask', (w, s, short) => w.at < 0 && w.spots.length > 1 && short >= 0 && s.players.some((q) => q.here && q.mate) && { x: 188 + short * 304, y: 138, w: 190 }, '[Right click]  mate builds'],
    ['call', (w, s, short) => w.at < 0 && !w.storm && short < 0 && { x: 280, y: 777, w: 340, h: 74 }, 'sea ×2 = score ×2'],
    ['landing', (w) => w.at >= 1 && w.at < 4 && { x: 188 + w.at * 304, y: 138, w: 190 }, 'rebuild anything, lay once'],
    ['ahead', (w) => { if (w.at < 1 || w.at >= STRETCHES || w.storm) return null; const o = w.spots.find((q) => stretchOf(q.place) < w.at), place = gap(w); return o && place !== null ? { ghost: { ids: o.ids, place } } : null; }, ''],
];
/** @param {string[]} seen shared with createTips */
export function createWallTips(seen) {
    let now = null, since = 0;
    return (s, short, frame) => { const w = s.wall; if (now && (!now[1](w, s, short) || frame - since > 60 * 14)) now = null; if (!now) for (const t of AT_WALL) if (!seen.includes('w-' + t[0]) && t[1](w, s, short)) { now = t; since = frame; seen.push('w-' + t[0]); break; } return now && { text: now[2], ...now[1](w, s, short) }; };
}
/** Draws a sign beside what it means, which has a ring round it. `x` a 2d context in the 1600 by 900 of the picture. */
export function drawTip(x, tip) {
    for (const [c, l] of [['#0c1820', 9], ['#fbf7ea', 5]]) { x.strokeStyle = c; x.lineWidth = l; x.beginPath(); if (tip.w) x.roundRect(tip.x - tip.w / 2, tip.y - (tip.h ?? 54) / 2, tip.w, tip.h ?? 54, 14); else x.arc(tip.x, tip.y, 30, 0, 7); x.stroke(); }
    if (tip.arrow) { x.fillStyle = '#fbf7ea'; x.beginPath(); x.moveTo(tip.x - 26, tip.y); x.lineTo(tip.x, tip.y - 44); x.lineTo(tip.x + 26, tip.y); x.fill(); x.fillRect(tip.x - 9, tip.y - 4, 18, 60); }
    if (!tip.text) return; const w = signsWidth(x, tip.text, 22) + 30, half = tip.w ? (tip.h ?? 54) / 2 : 30, below = tip.y < 170, a = Math.min(1590 - w, Math.max(10, tip.x - w / 2)), b = Math.min(850, Math.max(10, tip.y + (below ? half + 12 : -half - 58 - (tip.arrow ? 26 : 0))));
    x.beginPath(); x.roundRect(a, b, w, 46, 10); x.fillStyle = '#fbf7ea'; x.fill(); x.strokeStyle = '#0c1820'; x.lineWidth = 3; x.stroke(); signs(x, tip.text, a + w / 2, b + 24, 22, '#0c1820');
}
