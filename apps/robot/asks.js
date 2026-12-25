// apps/robot/asks.js: what is answered to a question. Short, in centimetres and kilograms, and only what was asked;
// what fits none is refused with two examples. `desk` is the Desk (desk.js).

import { Room } from '/lib/robot/index.js';
import { placeOf, say } from '/lib/robot/common.js';
import { CALLED, onto, underOf } from './cell.js';
import { listed, thingOf } from './words.js';

const upper = (t) => t[0].toUpperCase() + t.slice(1), cm = (v) => String(+(100 * Math.abs(v)).toFixed(1));
const its = (t) => (t.loose ? t.name : `the ${t.name}`), many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
/** A place as somebody standing at the arm's foot says it: '30 cm forward and 24 cm to the right'. */
export function sayWhere([x, y, z = 0]) {
    const parts = [[x, 'forward', 'back'], [y, 'to the left', 'to the right'], [z, 'up', 'down']].filter(([v]) => Math.abs(v) >= 0.0005).map(([v, a, b]) => `${cm(v)} cm ${v > 0 ? a : b}`);
    return parts.length ? listed(parts) : 'at the foot of the arm';
}
const within = (ring, [x, y]) => ring.reduce((is, [ax, ay], i) => { const [bx, by] = ring[(i + 1) % ring.length]; return (ay > y) !== (by > y) && x < ax + ((y - ay) * (bx - ax)) / (by - ay) ? !is : is; }, false);

/** What the robot is, in a line. */
export function about(s) {
    if (s.arms) return `Two six-axis arms with ${many(s.things.filter((t) => t.loose).length, 'box', 'boxes')} to share out.`;
    if (s.cart) return `A cart, ${say(200 * s.cart.radius)} cm wide, in the ${s.floor.name}. ${s.map ? 'It has a map of the floor.' : 'It has no map of the floor yet.'}`;
    const mass = s.arm.joints.reduce((sum, j) => sum + j.link.mass, 0);
    return `${upper(s.arm.name.replace(/^the /, ''))}: ${s.arm.n} joints, reaches ${say(s.arm.span)} m${mass ? `, its moving parts weigh ${say(mass)} kg` : ''}.`;
}

/** The thing a question names, by its name or its colour, or null. */
function meant(things, q) {
    const byName = things.filter((t) => new RegExp(`\\b${t.name.toLowerCase().replace(/[^\w ]/g, '\\$&')}\\b`).test(q)).sort((a, b) => b.name.length - a.name.length)[0];
    if (byName) return byName;
    const m = /\b([a-z]+) (?:box|one|crate|part)\b/.exec(q);
    return m && CALLED.some((l) => l.includes(m[1])) ? things[thingOf(things, m[0])] : null;
}
function ofThing(desk, s, t, q) {
    const i = s.things.indexOf(t), above = onto(s.things, i);
    if (/heavy|weigh|kg|kilo|mass/.test(q)) return t.loose ? `${upper(t.name)} weighs ${say(t.mass)} kg.` : `The ${t.name} stays where it is.`;
    if (s.arm && /lift|carry|hold|pick|take/.test(q)) return t.loose ? lifts(desk, t.mass) : `No: the ${t.name} stays where it is.`;
    if (/\bon\b/.test(q) && /what|anything|how many/.test(q)) return above.length ? `${upper(listed(above.map(its)))}.` : 'Nothing.';
    if (/big|large|size|wide|high|tall|long/.test(q)) return `${upper(its(t))} is ${t.size.map(cm).join(' by ')} cm.`;
    if (/where|far|stand|place/.test(q)) { const on = s.things[underOf(s.things, t)]; return `${upper(its(t))} stands ${on ? `on ${its(on)}, ` : ''}${sayWhere(t.at.slice(0, 2))}.`; }
    return null;
}
function lifts(desk, kg) { const { most } = desk.carries(); return most === Infinity ? 'What its joints bear is not known.' : `${kg <= most ? 'Yes' : 'No'}: ${say(most)} kg at most, held still where the hand is now.`; }

const LOST = { pair: ['how near do they come?', 'how long does it take?'], arm: ['how much can it carry?', 'where is box 1?'], cart: ['where is it?', 'what stops it?'] };

/** The answer to a question about what is there now, or about the last motion; throws where there is none. */
export function answer(desk, question) {
    const s = desk.now, q = question.toLowerCase().replace(/[?.!]+$/, ''), { last } = desk, kind = s.arms ? 'pair' : s.arm ? 'arm' : 'cart';
    if (/stop|why|fail|wrong|cannot|can't|hold.* back|limit(?:s|ing)? it/.test(q)) return last ? (last.ok ? `Nothing stops it. ${last.margin ? `It would first be stopped by ${last.margin.what}, of which ${say(100 * last.margin.left)} % is left.` : last.text}` : last.text) : 'Nothing was asked of it yet.';
    const thing = s.things && meant(s.things, q), of = thing && ofThing(desk, s, thing, q);
    if (of) return of;
    if (/how long|how many seconds|how much time/.test(q) && !/\barm\b/.test(q)) return last && last.took ? `${+last.took.toFixed(1)} s.` : 'Nothing was asked of it yet.';
    if (s.things && /how many (?:boxes|things)|which boxes|what (?:is|stands|lies|do you see)(?: there)?(?: on the table)?$/.test(q)) { const loose = s.things.filter((t) => t.loose); return loose.length ? `${upper(listed(loose.map((t) => t.name)))}.` : 'There are no boxes.'; }
    if (kind === 'pair') {
        if (/near|close|touch|clear|apart|who|which arm|carr|share|wait|take/.test(q)) return last ? last.text : `Nothing was asked of them yet; at home they are ${say(100 * new Room(s.arms, [], { own: false }).clearance(s.q, { upTo: 2 }).left)} cm apart.`;
        if (/hand|where|stand/.test(q)) return desk.describe();
    } else if (kind === 'arm') {
        const kg = /(\d+(?:\.\d+)?) ?(?:kg|kilos?|kilograms?)/.exec(q);
        if (kg) return lifts(desk, Number(kg[1]));
        if (/carry|lift|hold|heavy|load|kg|strong/.test(q)) { const c = desk.carries(); return `${c.most === Infinity ? 'What its joints bear is not known.' : `Up to ${say(c.most)} kg in its hand, held still where it is now; ${c.joint} gives in first.`}${last && last.most !== null ? ` On its last motion, ${say(last.most)} kg.` : ''}`; }
        if (/far|reach/.test(q)) return `${say(s.arm.span)} m from its first joint, at most.`;
        if (/near|close|touch|clear/.test(q)) return `${desk.nearest()}.`;
        if (/freely|singular|stuck/.test(q)) return s.arm.singular(desk.seen.q).text;
        if (/hand|tool|where/.test(q)) return `The hand is ${sayWhere(placeOf(s.arm.fk(desk.seen.q)))}.`;
    } else {
        if (/where|stand/.test(q)) { const room = s.floor.rooms.find((r) => within(r.ring, s.at)), off = Math.hypot(s.at[0] - s.thought[0], s.at[1] - s.thought[1]); return `${room ? `In the ${room.name.toLowerCase()}` : `In the ${s.floor.name}`}${off > 0.01 ? `; it takes itself to be ${cm(off)} cm from where it is` : ''}.`; }
        if (/near|close|touch|clear/.test(q)) return `The nearest thing is ${say(100 * (s.floor.world.offAt(s.at[0], s.at[1])[0] - s.cart.radius))} cm from it.`;
        if (/rooms?\b/.test(q)) return `${upper(listed(s.floor.rooms.map((r) => r.name.toLowerCase())))}.`;
        if (/map|seen|know|floor/.test(q)) return last && s.map ? last.text : about(s);
    }
    if (/what can|\bhelp\b|what do you do/.test(q)) return { pair: 'Stack the boxes in piles and put them back: "stack the boxes in two piles".', arm: 'Stack and move boxes, or go to a place: "put box 1 on the pallet", "go to 40, 20, 30 cm".', cart: 'Map the floor and drive to a room: "map this floor", "go to the shower room".' }[kind];
    if (/describe|about|what (?:is|are) (?:it|this|that|you|they)|which (?:robot|arm)|how (?:big|large|wide)|joints?|weigh/.test(q)) return about(s);
    throw new Error(`Not understood. Try "${LOST[kind][0]}" or "${LOST[kind][1]}"`);
}
