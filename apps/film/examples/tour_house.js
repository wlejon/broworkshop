// A tour of apps/house, about a minute: three plans from a sentence, a wall pulled, a room stood in, a question.
//
//   ../bro/build/Release/bro-headless.exe --grant declared,files --seed 1 --date 2026-06-21T10:00:00 apps/house apps/film/examples/tour_house.js
//   ... tour_house.js -- --silent --sheet        no voice, and no video: the sheet, the findings and the stills
//
// It runs as the script of the house app, and works that app as a person does. Into tests/out/tour-house.

import { pullWall } from '/lib/building/index.js';
import { makeTour } from '/lib/film/tour/index.js';

const SOURCE = `
# House

(0.3) This is House. Tell it what you want in plain [words]words, and it draws the plans.
    > words: zoom #say

(0.2) Let's ask for a [ask]bungalow for a couple, with the garden to the west.
    > ask: type "a bungalow for a couple, 80 m2, garden to the west" in #words; press Enter; wait until the plans are there; zoom out

It comes back with a few [plans]plans to choose from.
    > plans: highlight #cards for 2; click the second plan; still plans

Everything on the paper can be taken hold of. Pull a [wall]wall, and the rooms on both sides follow, until a rule of building says stop.
    > wall: zoom #plan; drag the wall to where it is pulled to; still plan of #plan

And what it costs is [cost]worked out again each time.
    > cost: zoom out; highlight #total as "after every change"

Then go inside. Choose a [room]room, and stand in it.
    > room: click the living room; click "Stand in it"; zoom .space; rest 2

Or take a [walk]walk through the whole house.
    > walk: click #modes [data-mode=walk]; click #play; rest 3.5; still walk of .space

If you want to know something, [know]ask.
    > know: zoom out; click #play; type "what does it cost?" in #words; press Enter; wait until #log > div:first-child shows "Most of it"; highlight #log > div:first-child for 3

And when you are happy with it, the [print]drawings are one click away.
    > print: point "Sheets as PDF"
`;

const { desk, plan } = globalThis.__house;
/** A place of the plan, in metres, as one of the window. */
const onPage = (p) => { const r = document.querySelector('.plan').getBoundingClientRect(), [x, y] = plan.pixels(p); return [r.left + x, r.top + y]; };

/** A place in the living room, or the largest, where nothing stands: the nearest to its middle. */
function inLivingRoom() {
    const rooms = desk.building.rooms.filter((r) => r.id && r.storey === 0), room = rooms.find((r) => r.use === 'living') || rooms.sort((a, b) => b.area - a.area)[0], { lo, hi } = room.box;
    let best = null, least = Infinity;
    for (let x = lo[0] + 0.3; x < hi[0] - 0.2; x += 0.1) for (let y = lo[1] + 0.3; y < hi[1] - 0.2; y += 0.1) {
        const what = plan.pick([x, y]), far = Math.hypot(x - room.middle[0], y - room.middle[1]);
        if (what && what.kind === 'room' && what.id === room.id && far < least) { least = far; best = [x, y]; }
    }
    if (!best) throw new Error(`there is no free place in the ${room.name}`);
    return onPage(best);
}

/** An inner wall that can be moved by half a metre or so, taken where it has no door: { from, to } in metres, `to` further than it goes. */
let pulled = null;
function wallToPull() {
    // It is asked for several times on the way there, and to try every wall takes long.
    if (!pulled || pulled.building !== desk.building) pulled = { building: desk.building, wall: tryWalls() };
    return pulled.wall;
}
function tryWalls() {
    const b = desk.building, edges = b.plan(0).net.edges.filter((e) => !e.exterior && !e.wall.height).sort((p, q) => q.length - p.length);
    let best = null;
    for (const e of edges) {
        const s = bare(e);
        if (s === null) continue;
        for (const by of [1.4, -1.4]) {
            const went = Math.abs(pullWall(b, e.wall.id).to(by).by);
            if (went < 1.3 && (!best || Math.abs(went - 0.6) < Math.abs(best.went - 0.6))) best = { went, from: at(e, s), to: at(e, s).map((v, i) => v + e.normal[i] * Math.sign(by) * (went + 0.25)) };
        }
    }
    if (!best || best.went < 0.15) throw new Error('no inner wall of this plan can be moved');
    return best;
}
const at = (e, s) => e.wall.a.map((v, i) => v + e.dir[i] * s);
/** The place on an edge that is furthest from its doors and its ends. */
function bare(e) {
    let best = null, most = 0.12;
    for (let s = e.s0 + 0.25; s < e.s1 - 0.2; s += 0.05) { const free = Math.min(s - e.s0, e.s1 - s, ...e.wall.openings.map((o) => Math.abs(o.at - s) - o.width / 2)); if (free > most) { most = free; best = s; } }
    return best;
}

makeTour('house', SOURCE, {
    voice: { instruct: 'A friendly woman in her thirties showing a friend something she likes, relaxed, clear, a smile in her voice.', seed: 11, made: { pitch: 205, seed: 11 } },
    ready: () => desk.building && plan.view && globalThis.__house.space.stage,
    names: {
        'the second plan': '#cards button:nth-child(2)',
        'the wall': () => onPage(wallToPull().from),
        'where it is pulled to': () => onPage(wallToPull().to),
        'the living room': inLivingRoom,
    },
    when: { 'the plans are there': () => !desk.busy && document.querySelectorAll('#cards button').length > 1 },
});
