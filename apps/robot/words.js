// apps/robot/words.js: a sentence turned into a task, a change of what stands there, or a question. Plain forms,
// matched one after another; what fits none is refused with examples, never guessed at.

import { CALLED, COLORS, dropped, inWay, named, onto, spare } from './cell.js';

export const EXAMPLES = {
    arm: ['stack the three boxes on the pallet', 'put box 2 on box 1','put box 1 at 30, 0 cm', 'go to 40, 20, 30 cm', 'go to 40, 20, 30 cm with 3 kg in 1 s', 'go to box 2', 'down 5 cm', 'turn joint 1 to 40 degrees', 'go home', 'can it reach 90, 30, 40 cm?'],
    things: ['a box at 30, 0 cm', 'a wall of 2 by 20 by 30 cm at 45, -2 cm', 'the boxes weigh 4 kg', 'take box 3 away'],
    pair: ['stack the boxes in two piles', 'put the boxes back', 'stack boxes 1, 2 and 4 in one pile', 'stack the boxes in three piles in 60 s', 'can they stack the boxes in one pile?'],
    cart: ['map this floor', 'go to the shower room', 'drive to 1.2, 4', 'go back', 'the cart is 60 cm wide', 'can it get to the bunk room?'],
    ask: ['what stops it?', 'how much can it carry?', 'how far does it reach?', 'where is the hand?', 'what is nearest?'],
};
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const N = String.raw`(-?\d+(?:\.\d+)?)`, UNIT = String.raw`(?: ?(mm|cm|m|metres?|meters?))?`, XY = `${N}[ ,]+${N}${UNIT}`, XYZ = `${N}[ ,]+${N}[ ,]+${N}${UNIT}`;
const metres = (n, unit = 'm') => Number(n) * (/^mm/.test(unit) ? 0.001 : /^cm/.test(unit) ? 0.01 : 1), RAD = Math.PI / 180;
// A place about an arm: no table is 5 m long, so what is that large without a unit is centimetres, as in the fields.
const place = (list, unit) => list.map((n) => metres(n, unit || (list.some((v) => Math.abs(v) >= 5) ? 'cm' : 'm')));
const listed = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || '');
const plain = (t) => t.trim().toLowerCase().replace(/^(?:the|a|an|my) /, ''), error = (text) => new Error(text);

/** The number of the thing somebody means: by its name, or a part of it that only one has. */
export function thingOf(things, words) {
    const w = plain(words), exact = things.findIndex((t) => t.name.toLowerCase() === w), part = things.flatMap((t, i) => (t.name.toLowerCase().includes(w) ? [i] : []));
    if (exact >= 0) return exact;
    if (part.length === 1) return part[0];
    const m = /^([a-z]+)(?: (?:box|one|crate|part))?$/.exec(w), colored = m ? things.flatMap((t, i) => (t.loose && (CALLED[COLORS.indexOf(t.color)] || []).includes(m[1]) ? [i] : [])) : [];
    if (colored.length === 1) return colored[0];
    if (colored.length) throw error(`"${words}" may be ${listed(colored.map((i) => things[i].name))}`);
    throw error(part.length ? `"${words}" may be ${listed(part.map((i) => things[i].name))}` : `There is no "${words}"; there are ${listed(things.map((t) => t.name))}`);
}
/** Those that are meant by "the three boxes", "boxes 1 and 3", "everything", "box 2": numbers of loose things. */
export function thingsOf(things, words) {
    const w = plain(words).replace(/^all (?:of )?(?:the )?/, ''), loose = things.flatMap((t, i) => (t.loose ? [i] : [])), m = /^(?:(\d+|[a-z]+) )?(?:boxes|things)$/.exec(w);
    if (!loose.length) throw error('There is nothing here that it could take. Say: a box at 30, 0 cm');
    if (/^(?:all|everything|them|them all)$/.test(w)) return loose;
    if (m) {
        const n = m[1] === undefined ? loose.length : /^\d+$/.test(m[1]) ? Number(m[1]) : WORDS.indexOf(m[1]);
        if (n < 0) throw error(`It is not clear which boxes "${words}" are`);
        if (n > loose.length || (n < loose.length && /^the /i.test(words.trim()))) throw error(`There are ${WORDS[loose.length] || loose.length}, not ${m[1]}: ${listed(loose.map((i) => things[i].name))}`);
        return loose.slice(0, n);
    }
    const out = w.replace(/^boxes /, '').split(/,? and |, ?/).map((p) => thingOf(things, /^\d+$/.test(p) ? `box ${p}` : p)), fixed = out.find((i) => !things[i].loose);
    if (fixed !== undefined) throw error(`The ${things[fixed].name} stays where it is`);
    return [...new Set(out)];
}

// What an arm is told: each form gives a task for work.js.
const WAY = { up: [0, 0, 1], down: [0, 0, -1], forward: [1, 0, 0], forwards: [1, 0, 0], out: [1, 0, 0], back: [-1, 0, 0], backwards: [-1, 0, 0], left: [0, 1, 0], right: [0, -1, 0] }, WAYS = `(${Object.keys(WAY).sort((a, b) => b.length - a.length).join('|')})`;
const by = (n, unit, way) => ({ do: 'go', by: WAY[way.toLowerCase()].map((v) => v * metres(n, unit)) });
const jointOf = (arm, words) => { const w = plain(words), i = /^\d+$/.test(w) ? Number(w) - 1 : arm.joints.findIndex((j) => j.name.toLowerCase() === w || j.name.toLowerCase() === `joint ${w}`); if (!arm.joints[i]) throw error(`There is no joint "${words}"; there are ${listed(arm.joints.map((j) => j.name))}`); return i; };
const ARM = [
    [`(?:go |move |drive |back )*home`, () => ({ do: 'joints', home: true })],
    [`(?:stack|pile)(?: up)? (.+?) (?:on|onto|upon) (?:top of )?(.+)`, ([, what, on], s) => ({ do: 'carry', way: 'stack', things: thingsOf(s.things, what), on: thingOf(s.things, on) })],
    [`(?:stack|pile)(?: up)? (.+)`, ([, what], s) => ({ do: 'carry', way: 'stack', things: thingsOf(s.things, what), on: thingOf(s.things, 'pallet') })],
    [`(?:put|place|set|lay|move|bring|take|carry) (.+?) (?:to|at|on) ${XY}`, ([, what, x, y, u], s) => { const things = thingsOf(s.things, what); if (things.length > 1) throw error('Only one thing can stand at one place; say which'); return { do: 'carry', way: 'at', things, at: place([x, y], u) }; }],
    [`(?:put|place|set|lay|move|bring|take|carry) (.+?) (?:to|on|onto|upon) (?:top of )?((?!-?\\d).+)`, ([, what, on], s) => ({ do: 'carry', way: 'put', things: thingsOf(s.things, what), on: thingOf(s.things, on) })],
    [`(?:go|move|reach|come|get)(?: the hand)?(?: to| over)? ${XYZ}`, ([, x, y, z, u]) => ({ do: 'go', to: place([x, y, z], u) })],
    [`(?:go|move|come)(?: the hand)? ${N}${UNIT} ${WAYS}`, ([, n, u, way]) => by(n, u, way)],
    [`(?:go |move |come )?(?:the hand )?${WAYS}(?: by)? ${N}${UNIT}`, ([, way, n, u]) => by(n, u, way)],
    // No number: 5 cm. "Go back" alone may mean two things, and is not taken.
    [`(?!(?:go |move |come )?back$)(?:go |move |come )?(?:the hand )?${WAYS}(?: a (?:little )?bit| a little| slightly| some)?`, ([, way]) => by(5, 'cm', way)],
    [`(?:go|move|reach|come|get)(?: the hand)? (?:to|over|above) (.+)`, ([, what], s) => ({ do: 'go', over: thingOf(s.things, what) })],
    [`(?:turn|move|set) (?:the )?(joint .+?|\\S+) (to|by) ${N} ?(?:degrees|°|deg)`, ([, name, how, n], s) => ({ do: 'joints', joint: jointOf(s.arm, name.replace(/^joint /i, '')), [how.toLowerCase()]: Number(n) * RAD })],
];
// What two arms are told, for pair.js.
const PAIR = [
    [`(?:put|carry|bring|take|move) (.+?) back(?: to where .+)?`, ([, what], s) => ({ do: 'share', way: 'back', things: thingsOf(s.things, what) })],
    [`(?:stack|pile|share|put|place|carry)(?: up| out)? (.+?)((?: (?:in|into|on|onto|as) (?:(?:a|[a-z]+|\\d+) (?:piles?|stacks?)|(?:the )?pallet))*)`, ([, what, how], s) => {
        const m = / (\w+) (?:pile|stack)/i.exec(how), piles = !m ? 2 : /^an?$/i.test(m[1]) ? 1 : /^\d+$/.test(m[1]) ? Number(m[1]) : WORDS.indexOf(m[1].toLowerCase());
        if (!(piles >= 1 && piles <= 3)) throw error('The pallet has room for one, two or three piles');
        return { do: 'share', way: 'piles', piles, things: thingsOf(s.things, what) };
    }],
];
// What a cart is told.
const CART = [
    [`(?:map|explore|scan|look at|look round)(?: (?!.*\\b(?:with)?in (?:under |less than )?\\d).*)?`, () => ({ do: 'map' })],
    [`(?:go|drive|come|get)? ?(?:back|home)(?: to where it began)?`, () => ({ do: 'drive', back: true })],
    [`(?:go|drive|come|get|move)(?: to)? ${XY}`, ([, x, y, u]) => ({ do: 'drive', to: [metres(x, u), metres(y, u)] })],
    [`(?:go|drive|come|get|move) (?:to|into) (?:the )?(.+)`, ([, room], s) => ({ do: 'drive', room: roomOf(s.floor.rooms, room) })],
];
function roomOf(rooms, words) { const w = plain(words), found = rooms.filter((r) => r.name.toLowerCase() === w), part = found.length ? found : rooms.filter((r) => r.name.toLowerCase().includes(w)); if (part.length !== 1) throw error(`There is no room "${words}"; there are ${listed(rooms.map((r) => r.name))}`); return part[0].name; }

const change = (act) => ({ do: 'change', act });
const SIZE = `${N} by ${N} by ${N}${UNIT}`;
// What is changed at once, without the robot: `act(state)` gives what is new of the state and words for it.
const THINGS = [
    [`(?:add |put |there is )?(?:a|an|another) (?:new )?(box|crate|part|wall|post|shelf|block|obstacle)(?: called (.+?))?(?: of ${N} ?kg)?(?: of ${SIZE})?(?: of ${N} ?kg)?(?: (?:at|on) ${XY}| (?:on|onto) the table)?`, ([, word, name, kg, a, b, c, u, more, x, y, v], s) => change(() => {
        const loose = /box|crate|part/i.test(word), size = a ? [a, b, c].map((n) => metres(n, u)) : loose ? [0.1, 0.1, 0.08] : /wall/i.test(word) && x === undefined ? [0.02, 0.3, 0.2] : [0.06, 0.06, 0.4], k = s.things.length, called = name && name.replace(/^["“]|["”]$/g, '');
        if (!size.every((d) => d > 0.004)) throw error('A thing has three sizes above 4 mm');
        if (called && s.things.some((t) => t.name === called)) throw error(`There is a ${called} already`);
        const t = { name: called || named(s.things, word.toLowerCase()), size, at: [0, 0, 0], angle: 0, mass: loose ? Number(kg || more || 1.2) : 0, loose, color: loose ? COLORS[k % COLORS.length] : '#7d8894' };
        if (x === undefined) return { things: [...s.things, { ...t, ...spare(s, t) }], said: `${t.name} was added` };
        const down = dropped(s.things, t, place([x, y], v));
        if (!down) throw error('There is no table at that place');
        t.at = down.at;
        const hit = inWay(s.things, t, { skip: [down.on.name] });
        if (hit) throw error(`The ${hit.name} is in the way there`);
        return { things: [...s.things, t], said: `${t.name} stands on the ${down.on.name}` };
    })],
    [`(?:the )?(.+?) weighs? ${N} ?kg(?: each)?`, ([, what, kg], s) => change(() => { const list = thingsOf(s.things, what); return { things: s.things.map((t, i) => (list.includes(i) ? { ...t, mass: Number(kg) } : t)), said: `${listed(list.map((i) => s.things[i].name))} weigh${list.length > 1 ? '' : 's'} ${Number(kg)} kg${list.length > 1 ? ' each' : ''}` }; })],
    [`(?:(?:remove|delete|clear)(?: away)? (.+?)|take away (.+)|take (.+?) away)`, ([, p, q, r], s) => change(() => {
        const what = p || q || r, list = /^(?:the )?(?:wall|post|shelf|block|obstacle)/i.test(what) ? [thingOf(s.things, what)] : thingsOf(s.things, what), names = list.map((i) => s.things[i].name), above = list.flatMap((i) => onto(s.things, i)).find((t) => !names.includes(t.name));
        if (above) throw error(`${above.name} stands on it; take that away first`);
        return { things: s.things.filter((_, i) => !list.includes(i)), said: `${listed(names)} ${list.length > 1 ? 'are' : 'is'} gone` };
    })],
];
const WIDER = [[`(?:the |make the )?cart (?:is )?${N}${UNIT} wide`, ([, n, u], s) => change(() => { const r = metres(n, u) / 2; if (!(r >= 0.08 && r <= 1)) throw error('The cart is 16 cm to 2 m wide'); return { cart: { ...s.cart, radius: r, track: 1.5 * r }, said: `the cart is ${Math.round(200 * r)} cm wide` }; })]];
const compiled = (list) => list.map(([form, act]) => [new RegExp(`^${form}$`, 'i'), act]), FORMS = { arm: compiled([...THINGS, ...ARM]), pair: compiled([...THINGS, ...PAIR]), cart: compiled([...WIDER, ...CART]) };
const other = { arm: compiled(CART), pair: compiled([...ARM, ...CART]), cart: compiled([...THINGS, ...ARM]) };
const NOT = { arm: 'An arm stands where it is; choose the cart for that', pair: 'The two arms stack boxes in piles and put them back; choose one arm for its hand and joints, or the cart to drive', cart: 'The cart has no hand; choose an arm for that' };

/**
 * What a sentence asks for: { do: 'carry' | 'go' | 'joints' | 'map' | 'drive', ... } for work.js, { do: 'share', ... } for pair.js (`ask` where it is only asked whether it can), { do: 'change', act },
 * { do: 'robot', name }, { do: 'undo' | 'redo' | 'play' | 'stop' } or { do: 'ask' }. `state` is what is there now, `robots` the names of the list.
 */
export function understand(sentence, state, robots = []) {
    const said = String(sentence).trim().replace(/\s+/g, ' ').replace(/^please /i, ''), asked = /\?$/.test(said);
    let bare = said.replace(/[.!?]+$/, '');
    if (!bare) throw error('Nothing was said');
    if (/^undo$/i.test(bare)) return { do: 'undo' };
    if (/^redo$/i.test(bare)) return { do: 'redo' };
    if (/^(?:play|again|once more|show (?:it|me)(?: again)?)$/i.test(bare)) return { do: 'play' };
    if (/^(?:stop|halt|wait|pause)$/i.test(bare)) return { do: 'stop' };
    const pick = /^(?:use|choose|show|take|give me) (?:the |a )?(.+)$/i.exec(bare), name = pick && robots.find((r) => r.toLowerCase() === pick[1].toLowerCase() || r.toLowerCase().replace(/ arm$/, '') === pick[1].toLowerCase().replace(/ arm$/, ''));
    if (name) return { do: 'robot', name };
    const can = /^(?:can|could) (?:it|you|they|the (?:arms?|robot|cart|hand)) (.+)$/i.exec(bare);
    if (can) bare = can[1]; else if (asked || /^(?:how|what|which|where|is|does|why|describe|help)\b/i.test(bare)) return { do: 'ask' };
    // Taking and setting down is one task.
    bare = bare.replace(/^(?:pick up|grab|take|lift|fetch|get) (.+?),? and (?:then )?(?:put|place|set|lay|move|stack) (?:it|them) /i, 'put $1 ');

    // What may stand at the end of any task.
    const more = {}, tail = (form, put) => { const m = form.exec(bare); if (m) { bare = bare.slice(0, m.index).trim().replace(/,$/, ''); put(m); } return !!m; };
    const whole = bare;
    for (let k = 0; k < 3; k++) if (!(tail(/,? (?:with)?in (?:under |less than )?(\d+(?:\.\d+)?) ?(?:s|sec|seconds?)$/i, (m) => { more.within = Number(m[1]); }) || tail(/ (?:with|holding|carrying) (\d+(?:\.\d+)?) ?kg$/i, (m) => { more.hold = Number(m[1]); }) || tail(/ (?:in a )?straight(?: line)?$/i, () => { more.straight = true; }))) break;
    const kind = state.arms ? 'pair' : state.arm ? 'arm' : 'cart', tried = [];
    for (const text of bare === whole ? [bare] : [whole, bare]) for (const [form, act] of FORMS[kind]) {
        const m = form.exec(text);
        if (!m) continue;
        // A form that matches but names what is not there may still be another one's.
        try { const task = act(m, state); return { ...task, ...(text === bare && task.do !== 'change' ? more : {}), ...(can ? { ask: true } : {}) }; } catch (e) { tried.push(e); }
    }
    if (tried.length) throw tried[0];
    if (can && /\b(?:carry|lift|hold|reach|pick)\b/i.test(bare)) return { do: 'ask' };
    const pickUp = kind === 'arm' && /^(?:pick up|grab|take|lift|hold|fetch|pick) (.+?)(?: up)?$/i.exec(bare);
    if (pickUp) { const t = state.things[thingsOf(state.things, pickUp[1])[0]].name; throw error(`Say where to put it: "put ${t} on the pallet"`); }
    if (other[kind].some(([form]) => form.test(bare)) && (kind === 'pair' || !/^(?:go|move|get|come)\b/i.test(bare))) throw error(NOT[kind]);
    throw error(`Not understood. Try "${EXAMPLES[kind][kind === 'arm' ? 1 : 0]}" or "${EXAMPLES[kind][kind === 'arm' ? 3 : 1]}"`);
}
export { listed };
