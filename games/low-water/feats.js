// feats.js — the book: thirty-six things worth doing, each by reading the sea or by remaking the wall well, none by playing long. This watches a night
// and notes who did what; it changes nothing that counts. What a person at the wall does for all is written into everybody's book.
import { kindOf } from '/lib/together/table.js';
import { BLOWS, SLOTS, STRETCHES, strengthOf } from './wall.js';
import { HERON, LAMPS, TIDES, headUp, holds } from './rules.js';
import { layOut } from './hand.js';
import { partOf, surgeAt, tideOf } from './shore.js';

export const PAGES = ['On the sand', 'At the wall', 'By the night'];
/** [page, name, what it takes] */
export const FEATS = [
    [0, 'Nothing loose', 'Bring home a full hand in which every piece stands in a set'],
    [0, 'Four in a row', 'Bring home four or more in a row, of one colour'],
    [0, 'One of each', 'Bring home one number in all four colours'],
    [0, 'Wet heels', 'Bring home three or more after the third surge has come'],
    [0, 'Three fires', 'Light all three rows of posts in one run, and get home with three pieces'],
    [0, 'Worth the walk', 'Bring home pieces that add up to 28'],
    [0, 'Borrowed beak', 'Let a heron open a chest for you'],
    [0, 'Side step', 'Have the grey one throw itself at you, and miss'],
    [0, 'A ride home', 'Let a seal carry you shorewards'],
    [0, 'Driven in', 'Have a seal push a chest to the wall'],
    [0, 'Under its eye', 'Take something close to a heron that has its head up'],
    [0, 'Not a scratch', 'Bring in 40 in one tide without being struck, held or swept home'],
    [1, 'To the stone', 'Hold a stretch with exactly what it takes'],
    [1, 'Twice to the stone', 'Hold two stretches of one wave with exactly what they take'],
    [1, 'Called and kept', 'Call the wave twice as high, and hold all of it'],
    [1, 'Three times the sea', 'Call the wave three times as high, and hold all of it'],
    [1, 'It remembered, so did we', 'Hold all of a wave that remembers four stretches'],
    [1, 'No room left', 'Have fifteen sets in the wall'],
    [1, 'Nothing for the sea', 'Let the wave come with ten sets in the wall and nothing at its foot'],
    [1, 'Long course', 'Have seven or more in a row stand in one set'],
    [1, 'All about', 'Move ten pieces that stood in the wall in one landing'],
    [1, 'One piece, new wall', 'Lay a single piece by remaking three sets or more'],
    [1, 'Nothing new, all better', 'Without laying a piece, make two more stretches hold'],
    [1, 'Between two waves', 'With the one landing between two strikes, make the next stretch hold'],
    [2, 'Ten on a calm sea', 'End a night on a calm sea with all ten lamps burning'],
    [2, 'Ten on a strong sea', 'End a night on a strong sea with all ten lamps burning'],
    [2, 'Ten on a wild sea', 'End a night on a wild sea with all ten lamps burning'],
    [2, 'Eye to eye', 'Hold all three blows of the grey one, at the end of a night'],
    [2, 'A thousand', 'Hold back 1000 in a night'],
    [2, 'Two thousand', 'Hold back 2000 in a night'],
    [2, 'By two lamps', 'Be down to two lamps, and still see the morning'],
    [2, 'Never taken in', 'Bring in 60 in a whole night without touching a lure'],
    [2, 'Dry all night', 'Bring in 60 in a whole night without being swept home'],
    [2, 'Alone out there', 'See the morning with nobody beside you'],
    [2, 'Side by side', 'See the morning with another person'],
    [2, 'Unbroken', 'See the morning without one stretch broken through'],
];
const SAND = 0, STONE = 12, NIGHT = 24;
export const newMarks = () => ({ done: [[], [], [], []], hurt: [0, 0, 0, 0], lured: [0, 0, 0, 0], swept: [0, 0, 0, 0], since: [0, 0, 0, 0], own: [0, 1].map(() => ({ least: LAMPS, exact: 0, broke: 0, before: null })) });

/** Before a tick: what it may use up. */
export const before = (n) => ({ loads: n.players.map((p) => [...p.load]), posts: n.players.map((p) => p.posts.length), phase: n.phase, at: n.wall.at, over: n.over, lamps: n.lamps, tide: n.tide });
/** After it. `people` says for each seat whether a person sits there, behind this wall. */
export function watch(n, k, was, people, side = 0) {
    const give = (seat, i) => { if (people[seat] && !k.done[seat].includes(i)) k.done[seat].push(i); }, all = (i) => people.forEach((_, seat) => give(seat, i)), w = n.wall, own = k.own[side];
    for (const m of n.moments) {
        if (m.f !== n.frame || m.player < 0 || !people[m.player]) continue; const seat = m.player;
        if (m.kind === 'home' || m.kind === 'haul') {
            const load = was.loads[seat], p = n.players[seat]; if (load.length < 3) continue; const ids = load.map((i) => i.id), sets = subsets(ids);
            if (load.length >= holds(p) && layOut(load).inSet.every(Boolean)) give(seat, SAND); if (sets.some((s) => s.length >= 4 && kindOf(s) === 'run')) give(seat, SAND + 1); if (sets.some((s) => s.length === 4 && kindOf(s) === 'group')) give(seat, SAND + 2);
            const t = tideOf(n.tide); if (was.phase === 'run' && partOf(n.tide, n.f) === 'back' && surgeAt(n.tide, n.f - t.ebb - t.slack) >= 2) give(seat, SAND + 3);
            if (was.posts[seat] === 3) give(seat, SAND + 4); if (load.reduce((v, i) => v + i.num, 0) >= 28) give(seat, SAND + 5);
        }
        if (m.kind === 'beak') give(seat, SAND + 6); if (m.kind === 'missed') give(seat, SAND + 7); if (m.kind === 'rode') give(seat, SAND + 8); if (m.kind === 'shoved') give(seat, SAND + 9);
        if ((m.kind === 'take' || m.kind === 'swap') && n.herons.some((h) => headUp(h) && !h.aim && (h.x - m.x) ** 2 + (h.y - m.y) ** 2 < HERON * HERON)) give(seat, SAND + 10);
        if (m.kind === 'struck' || m.kind === 'swept' || m.kind === 'lure') k.hurt[seat] = 1; if (m.kind === 'lure') k.lured[seat] = 1; if (m.kind === 'swept') k.swept[seat] = 1;
    }
    if (was.phase === 'run' && n.phase === 'wall') { n.players.forEach((p, seat) => { if (!k.hurt[seat] && p.got >= 40) give(seat, SAND + 11); }); k.hurt = k.hurt.map((v, seat) => (people[seat] ? 0 : v)); own.exact = 0; }
    own.least = Math.min(own.least, n.lamps); if (was.phase === 'wall' && n.lamps < was.lamps) own.broke++;
    if (was.phase === 'wall' && w.last && w.at !== was.at && n.phase === 'wall' && !w.storm) {
        if (was.at < 0) { if (w.spots.length + w.last.taken.length >= 10 && own.before?.sets >= 10 && !own.before.foot) all(STONE + 6); if (own.before?.sets === STRETCHES * SLOTS) all(STONE + 5); }
        if (w.last.held && w.last.strength === w.last.weight) { all(STONE); if (++own.exact === 2) all(STONE + 1); }
        if (w.at === STRETCHES && w.hits.every(Boolean)) { if (w.dare === 2) all(STONE + 2); if (w.dare === 3) all(STONE + 3); if (w.strikes.filter((q) => q.kept).length >= 4) all(STONE + 4); }
    }
    if (n.phase === 'wall') { own.before = { sets: w.spots.length, foot: w.foot.length }; if (w.spots.some((s) => s.ids.length >= 7)) all(STONE + 7); }
    if (n.over && !was.over) {
        const held = w.held; [1000, 2000].forEach((v, i) => { if (held >= v) all(NIGHT + 4 + i); }); if (w.storm > BLOWS && w.hits.every(Boolean)) all(NIGHT + 3); if (n.lamps <= 0 || n.tide < TIDES) return;      // the other wall gone dark early is a win, but no morning
        const company = people.filter(Boolean).length;
        if (n.lamps === LAMPS) all(NIGHT + n.sea); if (own.least <= 2) all(NIGHT + 6); if (!own.broke) all(NIGHT + 11); if (n.players.filter((p) => p.here).length === 1) all(NIGHT + 9); if (company > 1) all(NIGHT + 10);
        // Of a whole night only who was there for it.
        people.forEach((_, seat) => { if (k.since[seat] > 1 || n.players[seat].bank < 60) return; if (!k.lured[seat]) give(seat, NIGHT + 7); if (!k.swept[seat]) give(seat, NIGHT + 8); });
    }
}
/** Three or more of a load that make a set, in every way. */
function subsets(ids) { const out = []; for (let m = 7; m < 1 << ids.length; m++) { const s = ids.filter((_, i) => m >> i & 1); if (s.length > 2 && kindOf(s)) out.push(s); } return out; }

const holding = (w) => w.strikes.filter((q, i) => strengthOf(w, i) >= q.weight).length;
/** Before a landing, and after it: `r` is what build() gave. */
export const beforeLanding = (w) => ({ holding: holding(w), next: w.at >= 0 && w.at < STRETCHES && strengthOf(w, w.at) >= w.strikes[w.at].weight, spots: w.spots.map((s) => [s.place, s.ids.join()]) });
export function landed(w, k, was, r, seat) {
    const give = (i) => { if (!k.done[seat].includes(i)) k.done[seat].push(i); }, now = new Map(w.spots.map((s) => [s.place, s.ids.join()])), sets = new Set([...now.values()]), broken = was.spots.filter(([, ids]) => !sets.has(ids)).length;
    if (r.moved >= 10) give(STONE + 8); if (r.laid.length === 1 && broken >= 3) give(STONE + 9); if (!r.laid.length && holding(w) >= was.holding + 2) give(STONE + 10);
    if (w.at > 0 && w.at < STRETCHES && !was.next && strengthOf(w, w.at) >= w.strikes[w.at].weight) give(STONE + 11);
}
