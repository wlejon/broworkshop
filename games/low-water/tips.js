// tips.js — each thing explained once, when it first turns up, in the place where it is. What has been understood is not said again.
import { FPS, SURGES, W, WALL, partOf, tideOf } from './shore.js';
import { headUp, holds, litAt } from './rules.js';
import { layOut } from './hand.js';

const near = (p, o, d) => (p.x - o.x) ** 2 + (p.y - o.y) ** 2 < d * d;
/** [name, when (night, me, part) gives a place or null, what is said, when it need not be said any more] */
const TIPS = [
    ['out', (s, p, part) => part === 'ebb' && p.y > WALL && s.f > FPS && p, 'The sea draws back. Go out: arrows or W A S D', (s, p) => p.y < WALL - 60],
    ['take', (s, p) => p.y < WALL && !p.load.length && s.items.find((i) => !i.chest && !i.fake && near(p, i, 60)), 'Hold Space to pick up', (s, p) => p.load.length > 0],
    ['hand', (s, p) => p.load.length === 2 && p, 'Three of one number in different colours make a set. So do three in a row in one colour. The wall is built of sets', (s, p) => layOut(p.load).inSet.some(Boolean)],
    ['full', (s, p) => p.load.length === holds(p) && p, 'Hands full. Take what is better, and what helps least is laid down. Or bring it home', (s, p) => p.y > WALL],
    ['home', (s, p, part) => part === 'slack' && p.load.length >= 3 && !litAt(s) && p, 'Only what you bring over the wall can be built with', (s, p) => p.y > WALL],
    ['heron', (s, p) => s.herons.find((h) => near(p, h, 260)), 'A heron. Head up, it strikes at what moves: stand still. Head down, walk by', (s, p) => false],
    ['chest', (s, p) => s.items.find((i) => i.chest && near(p, i, 110)), 'A chest. Hold Space for three seconds, or let a heron strike it', (s) => false],
    ['bell', (s, p) => litAt(s) && s.f < tideOf(s.tide).ebb + tideOf(s.tide).slack + 2 * FPS && p.load.length && (s.posts.filter((o) => !p.posts.includes(o.row)).sort((a, b) => (a.x - p.x) ** 2 + (a.y - p.y) ** 2 - (b.x - p.x) ** 2 - (b.y - p.y) ** 2)[0]), 'The bell: the sea is about to turn. Touch this post on the way home with three pieces, and there is a clamp for the wall', (s, p) => p.posts.length > 0],
    ['posts', (s, p) => p.posts.length === 1 && p, 'One clamp. Every row of posts on the way is one more. A clamped set loses nothing to the wave', (s, p) => p.y > WALL || p.posts.length > 1],
    ['surge', (s, p, part) => part === 'back' && p.y < WALL && p, `The sea comes in ${SURGES} surges. The yellow line is where the next one ends, the clock says when`, (s, p) => p.y > WALL],
    ['need', (s, p, part) => part === 'ebb' && p.y < WALL && { x: 190, y: WALL + 60 }, 'So hard will the wave strike each stretch of the wall afterwards. Bring what makes sets for it', () => false],
    ['seal', (s, p) => s.seals.find((q) => near(p, q, 200)), 'A seal. Come close and it runs, for the sea, or for the wall once the sea returns. It takes along what is in its way', () => false],
    ['lure', (s, p) => s.items.find((i) => i.fake && near(p, i, 200)), 'Salvage winks twice. This winks three times: leave it', () => false],
    ['grey', (s) => s.grey && partOf(s.tide, s.f) === 'back' && s.grey.y > 0 && { x: s.grey.x, y: s.grey.y + 60 }, 'The grey one goes after the heaviest load. When it lifts its head, step off its line', () => false],
];

/** @param {string[]} seen names of what has been said before; grows */
export function createTips(seen) {
    let now = null, until = 0, rest = 0;
    return {
        seen,
        /** What to say now, and where: { text, x, y } or null. */
        look(s, me) {
            const p = s.players[me]; if (!p?.here || s.over) return null; const part = partOf(s.tide, s.f);
            if (now) { const at = now[1](s, p, part); if (at) now.at = { x: at.x, y: at.y }; if (s.frame > until || s.frame > until - 5 * FPS && now[3](s, p) || s.frame < until - 9 * FPS) { now = null; rest = s.frame + FPS / 2; } }
            if (!now && s.frame >= rest || s.frame < rest - FPS) { for (const t of TIPS) if (!seen.includes(t[0])) { const at = t[1](s, p, part); if (!at) continue; now = [...t]; now.at = { x: at.x, y: at.y }; until = s.frame + 7 * FPS; seen.push(t[0]); break; } }
            return now && { text: now[2], ...now.at };
        },
    };
}
