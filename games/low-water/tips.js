// tips.js — each thing explained once, when it first turns up, in the place where it is. What has been understood is not said again.
import { FPS, SURGES, WALL, groundOf, heightAt, levelAt, partOf, tideOf } from './shore.js';
import { TIDES, headUp, holds, litAt } from './rules.js';
import { DRY, STRETCHES, stretchOf, strengthOf, weakest } from './wall.js';
import { layOut } from './hand.js';
import { kindOf } from '/lib/together/table.js';

const near = (p, o, d) => (p.x - o.x) ** 2 + (p.y - o.y) ** 2 < d * d;
const POWER = ['Shift: you dash, however much you carry. Good when the water is close behind', 'Shift throws your whole load ten steps towards the wall, and you run back light', 'Shift whistles: herons strike at you and seals wake. So others get by, or a chest breaks open', 'Shift lays a plank over the water before you: a shorter way, for everybody. Three a tide'];
/** [name, when (night, me, part) gives a place or null, what is said, when it need not be said any more, whether it is a danger: then it does not wait] */
const TIPS = [
    ['out', (s, p, part) => part === 'ebb' && p.y > WALL && s.f > FPS / 2 && { x: p.x, y: WALL - 110, arrow: 1 }, 'The sea draws back. Go up, out onto the sand: ↑ or W', (s, p) => p.y < WALL - 60],
    ['take', (s, p) => p.y < WALL && !p.load.length && s.items.filter((i) => !i.chest && !i.fake && near(p, i, 260) && levelAt(s.tide, s.f) - heightAt(groundOf(s.seed), i.x, i.y) < 0.02 && !s.players.some((q) => q.mate && q.here && q.y < WALL && (q.x - i.x) ** 2 + (q.y - i.y) ** 2 < (p.x - i.x) ** 2 + (p.y - i.y) ** 2)).sort((a, b) => (a.x - p.x) ** 2 + (a.y - p.y) ** 2 - (b.x - p.x) ** 2 - (b.y - p.y) ** 2)[0], 'Go close to a piece and hold Space to take it. Then carry it home, over the wall: only that counts', (s, p) => p.load.length > 0, 1],
    ['hand', (s, p) => p.load.length > 0 && p.load.length < 5 && p.y < WALL && p, 'Three of one number in different colours make a set. So do three in a row in one colour. The wall is built of sets', (s, p) => layOut(p.load).inSet.some(Boolean)],
    ['full', (s, p) => p.load.length === holds(p) && p, 'Hands full. Take what is better, and what helps least is laid down. Or bring it home', (s, p) => p.y > WALL],
    ['home', (s, p, part) => part === 'slack' && p.load.length >= 3 && !litAt(s) && p, 'Only what you bring over the wall can be built with', (s, p) => p.y > WALL],
    ['heron', (s, p) => s.herons.find((h) => near(p, h, 330) && levelAt(s.tide, s.f) - heightAt(groundOf(s.seed), h.x, h.y) < 0.1), 'A heron. Head up, it strikes at what moves: stand still. Head down, walk by. When its ring turns red, it is about to look up', (s, p) => false, 1],
    ['chest', (s, p) => s.items.find((i) => i.chest && near(p, i, 130)), 'A chest. Hold Space for three seconds, or let a heron strike it', (s) => false, 1],
    ['deep', (s, p, part) => part !== 'back' && p.y < WALL && s.players.some((q) => q.mate && q.here) && s.items.filter((i) => i.chest || !i.fake && i.num > 5).sort((a, b) => (a.x - p.x) ** 2 + (a.y - p.y) ** 2 - (b.x - p.x) ** 2 - (b.y - p.y) ** 2)[0], 'Your mates bring in the small ones. The chests, and what lies far out, are for you. Or right click one: a mate goes for it, if it can', (s, p) => p.load.some((i) => i.num > 5)],
    ['idle', (s, p, part) => part === 'slack' && s.f > tideOf(s.tide).ebb + 5 * FPS && s.players.find((q) => q.mate && q.here && q.side === p.side && q.y > WALL && !q.load.length), 'A mate has brought its share, and leaves the rest to you. Right click a thing out here, and a mate fetches it', () => false],
    // The first time a load is in danger is the moment to know what saves it.
    ...['Shift, now: you dash, and keep what you carry', 'Shift, now: you throw all you carry ten steps towards the wall'].map((said, role) => ['save' + role, (s, p, part) => p.role === role && !p.cool && p.load.length > 1 && p.y < WALL - (role ? 270 : 110) && (part === 'back' || s.grey?.up) && p, said, (s, p) => p.cool > 0, 1]),
    ['third', (s, p) => p.load.length > 0 && s.moments.some((m) => m.kind === 'open' && s.frame - m.f < 300 && near(p, m, 160)) && p, 'Two of a chest go together, and one does not. What would make them three lies somewhere out here, on this same sand', () => false],
    ['bell', (s, p) => s.tide > 1 && litAt(s) && s.f < tideOf(s.tide).ebb + tideOf(s.tide).slack + 2 * FPS && p.load.length && (s.posts.filter((o) => !p.posts.includes(o.row)).sort((a, b) => (a.x - p.x) ** 2 + (a.y - p.y) ** 2 - (b.x - p.x) ** 2 - (b.y - p.y) ** 2)[0]), 'The posts are lit from the bell on. Touch this one on the way home with three pieces, and there is a clamp for the wall. The posts stand in rows, I, II and III: each row you touch is one clamp', (s, p) => p.posts.length > 0],
    ['posts', (s, p) => p.posts.length === 1 && p.y < WALL && p, 'You lit a post: one clamp, if you get home. At the wall a clamp holds a set fast, so that the next strike takes nothing off it', (s, p) => p.posts.length > 1, 1],
    ['surge', (s, p, part) => (part === 'back' || litAt(s)) && p.y < WALL && p, `The bell: the sea turns, and comes in ${SURGES} surges. The yellow line is where the next one ends, the clock says when`, (s, p) => p.y > WALL, 1],
    ['need', (s, p, part) => (part === 'ebb' && p.y < WALL && s.tide > 1 || p.y > WALL && p.got > 0 && !p.load.length) && { x: 190, y: WALL + 60 }, 'After the tide a wave strikes the wall, stretch by stretch, left to right. In each stretch the numbers must add up to what stands here. That is what the pieces are for', () => false],
    ['seal', (s, p) => s.seals.find((q) => near(p, q, 200)), 'A seal. Come close and it runs, for the sea, or for the wall once the sea returns. It takes along what is in its way', () => false],
    ['lure', (s, p) => s.items.find((i) => i.fake && near(p, i, 420)), 'A thin line runs from this one towards the sea. It is a lure: leave it', () => false, 1],
    ['grey', (s) => s.grey && partOf(s.tide, s.f) === 'back' && s.grey.y > -60 && { x: s.grey.x, y: Math.max(20, s.grey.y + 60) }, 'The grey one goes after the heaviest load. When it lifts its head, step off its line. If it meets nobody, what it has on its back slides off: the left piece to the left, the right one to the right', () => false, 1],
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
const AT_WALL = [
    ['two', (w, s) => s.other && w.at < 0 && !w.storm && { x: 1180, y: 854 }, 'Two walls, one sea; it comes as heavy to each as it has hands. The one with more lamps at the end has it; with as many, the one that held back more. Look over there whenever you like'],
    ['storm', (w) => { if (!w.storm || w.aim >= 0) return false; const i = weakest(w); return { x: 188 + i * 304, y: 220, w: 290 }; }, 'The last hour. The grey one waits before the stretch where least stands, and moves when that is another. Make them level: each has to hold'],
    ['alone', (w) => w.aim >= 0 && { x: 188 + w.aim * 304, y: 220, w: 290 }, 'Now it stays here. The other places no longer matter: take them apart, drag whole sets over by their handle, and make the three best you can'],
    ['build', (w) => w.at < 0 && w.foot.length > 2 && { x: 84, y: 665 }, 'Three make a set: one number in different colours, or a row in one colour. Click them and then a stretch, or drag them there'],
    ['others', (w, s) => s.players.filter((q) => q.here && !q.mate && (!s.other || q.side === s.side)).length > 1 && { x: 811, y: 862, w: 510, h: 38 }, 'With the right button you point at something, for all to see. Take that back then means that set. What somebody else has marked or is building carries their name'],
    ['offer', (w, s) => w.at >= STRETCHES && !w.storm && s.offer >= 0 && { x: 545, y: 762, w: 348, h: 62 }, 'Each low water something special is offered, for one tide. Go for it or let it lie: whoever changes it, everybody is asked again'],
    ['clamp', (w) => w.at < 0 && w.clamps > 0 && w.spots.length > 1 && { x: 510, y: 28, w: 130, h: 38 }, 'A clamp holds a set fast: the next strike carries nothing off it. Then it is used up. Press “clamp it” on a set'],
    ['ask', (w, s, short) => w.at < 0 && w.spots.length > 1 && short >= 0 && s.players.some((q) => q.here && q.mate) && { x: 188 + short * 304, y: 138, w: 190 }, 'Right click a place, and a mate lays there what makes it hold, if it can'],
    ['twice', (w) => w.at < 0 && w.spots.length > 1 && w.foot.length > 2 && { x: 440, y: 665, w: 780, h: 74 }, 'Quicker: click a piece down here twice, and it goes to a set it fits, or gathers its own'],
    ['short', (w, s, short) => w.at < 0 && !w.storm && w.spots.length > 0 && short >= 0 && { x: 188 + short * 304, y: 138, w: 190 }, 'So much stands here, of what it takes. If it stays short, the wave breaks through and a lamp goes out, or two if not even half of it stands'],
    ['dry', (w, s) => w.at < 0 && s.tide < TIDES && w.spots.length > 1 && w.foot.length > DRY && { x: 1312, y: 612, w: 480, h: 32 }, `What is still here after the wave the sea takes back, all but the ${DRY} lowest`],
    ['remember', (w) => { const i = w.at < 0 ? w.strikes.findIndex((q) => q.kept) : -1; return i >= 0 && { x: 188 + i * 304, y: 93, w: 302 }; }, 'The sea remembers what stood here, and comes against it. Drag a set by its handle onto another one, and the two change places'],
    ['remake', (w) => w.at < 0 && w.spots.length > 3 && { x: 433, y: 338, w: 168 }, 'What stands can be taken apart, by anybody, as long as every rest is a set again. A row can be nine long'],
    ['call', (w, s, short) => w.at < 0 && !w.storm && short < 0 && { x: 440, y: 777, w: 464, h: 74 }, 'All of it will hold. Call the wave higher, and as much more counts as held back; what breaks costs lamps as ever'],
    ['taken', (w) => w.at === 1 && w.last && { x: 188, y: 138, w: 190 }, 'The strike carried off the highest piece of every set it met. It lies on the sand at the next low water'],
    ['landing', (w) => w.at >= 1 && w.at < 4 && { x: 188 + w.at * 304, y: 138, w: 190 }, 'Now each of you may lay once before the next strike, but change as much as you like for it'],
    ['ahead', (w) => { if (w.at < 1 || w.at >= STRETCHES || !w.strikes.some((q, i) => i >= w.at && strengthOf(w, i) < q.weight)) return null; const o = w.spots.find((q) => stretchOf(q.place) < w.at); return o ? { x: 188 + stretchOf(o.place) * 304, y: 338, w: 290, h: 190 } : null; }, 'This has done its work: the wave is past it. Drag the set by its handle to a stretch further on, and it holds there once more'],
    ['mark', (w, s) => w.at >= 2 && w.at < 5 && { x: 1520, y: 28, w: 150, h: 38 }, 'So much of the sea has been held back tonight: that is the score of the night, everybody\'s together. The lamps are how long the wall lasts'],
    ['ebb', (w, s) => w.at >= 5 && s.tide < TIDES && { x: 985, y: 813, w: 306, h: 60 }, 'The wave is over. The wall stays as it is. Lay what is left, then go out again'],
];
/** @param {string[]} seen shared with createTips */
export function createWallTips(seen) {
    let now = null, since = 0;
    return (s, short, frame) => { const w = s.wall; if (now && (!now[1](w, s, short) || frame - since > 60 * 14)) now = null; if (!now) for (const t of AT_WALL) if (!seen.includes('w-' + t[0]) && t[1](w, s, short)) { now = t; since = frame; seen.push('w-' + t[0]); break; } return now && { text: now[2], ...now[1](w, s, short) }; };
}
/** Draws what is said in its place `box`, with a ring round what is meant; from the sand (`up`: the box grows upwards) a line leads there too. `x` a 2d context
 * in the 1600 by 900 of the picture. */
export function drawTip(x, tip, box) {
    x.font = `600 ${box.up ? 19 : 21}px system-ui, sans-serif`; x.textAlign = 'left'; x.textBaseline = 'middle'; const most = (box.w ?? 434) - 36, lines = ['']; for (const w of tip.text.split(' ')) { const next = lines.at(-1) ? `${lines.at(-1)} ${w}` : w; if (x.measureText(next).width > most) lines.push(w); else lines[lines.length - 1] = next; }
    const each = box.up ? 24 : 28, w = Math.max(...lines.map((l) => x.measureText(l).width)) + 36, h = lines.length * each + (box.up ? 14 : 22), a = box.x, b = box.up ? box.y - h : box.y;
    if (tip.x !== undefined) for (const [c, l] of [['#0c1820', 9], ['#fbf7ea', 5]]) { x.strokeStyle = c; x.lineWidth = l; x.beginPath(); if (tip.w) x.roundRect(tip.x - tip.w / 2, tip.y - (tip.h ?? 54) / 2, tip.w, tip.h ?? 54, 14); else x.arc(tip.x, tip.y, 30, 0, 7); x.stroke(); if (!box.up) continue; const o = { x: Math.min(a + w - 20, Math.max(a + 20, tip.x)), y: b }, d = Math.hypot(tip.x - o.x, tip.y - o.y); if (d < 40) continue; x.lineWidth = l - 3; x.beginPath(); x.moveTo(o.x, o.y); x.lineTo(tip.x + (o.x - tip.x) * 31 / d, tip.y + (o.y - tip.y) * 31 / d); x.stroke(); }
    if (tip.arrow) { x.beginPath(); x.moveTo(tip.x - 26, tip.y); x.lineTo(tip.x, tip.y - 44); x.lineTo(tip.x + 26, tip.y); x.fill(); x.fillRect(tip.x - 9, tip.y - 4, 18, 60); }
    x.fillStyle = '#fbf7ea'; x.fillRect(a, b, w, h); x.strokeStyle = '#0c1820'; x.lineWidth = 3; x.strokeRect(a, b, w, h); x.fillStyle = '#0c1820'; lines.forEach((l, i) => x.fillText(l, a + 18, b + (box.up ? 20 : 25) + i * each));
}
