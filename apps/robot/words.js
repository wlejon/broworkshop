// apps/robot/words.js: a sentence turned into a task, a change of what stands there, or a question. Plain forms,
// matched one after another; what fits none is refused with what can be done instead, never guessed at.

import { heard, Lost, metric, numbered } from '/lib/kit/plainly.js';
import { CALLED, COLORS, dropped, inWay, named, onto, spare, underOf } from './cell.js';

export const EXAMPLES = {
    arm: ['stack the three boxes on the pallet', 'put box 2 on box 1', 'pick up the red box', 'go to 40, 20, 30 cm', 'go to 40, 20, 30 cm with 3 kg in 1 s', 'go to box 2', 'down 5 cm', 'move the red box 10 cm to the left', 'go home', 'can it reach 90, 30, 40 cm?', 'turn joint 1 to 40 degrees', 'swap box 1 and box 2', 'wave'],
    things: ['a box at 30, 0 cm', 'a wall of 2 by 20 by 30 cm at 45, -2 cm', 'the boxes weigh 4 kg', 'take box 3 away'],
    pair: ['stack the boxes in two piles', 'put the boxes back', 'stack boxes 1, 2 and 4 in one pile', 'stack the boxes in three piles in 60 s', 'can they stack the boxes in one pile?'],
    cart: ['map this floor', 'go to the shower room', 'drive to 1.2, 4', 'go back', 'the cart is 60 cm wide', 'can it get to the bunk room?'],
    ask: ['what stops it?', 'how much can it carry?', 'how far does it reach?', 'where is the hand?', 'what is nearest?'],
};
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const N = String.raw`(-?\d+(?:\.\d+)?)`, UNIT = String.raw`(?: ?(mm|cm|m|metres?|meters?))?`, XY = `${N}[ ,]+${N}${UNIT}`, XYZ = `${N}[ ,]+${N}[ ,]+${N}${UNIT}`;
const metres = (n, unit = 'm') => +(Number(n) * (/^mm/.test(unit) ? 0.001 : /^cm/.test(unit) ? 0.01 : 1)).toPrecision(12), RAD = Math.PI / 180;
// A place about an arm: no table is 5 m long, so what is that large without a unit is centimetres, as in the fields.
const place = (list, unit) => list.map((n) => metres(n, unit || (list.some((v) => Math.abs(v) >= 5) ? 'cm' : 'm')));
const listed = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || '');
const plain = (t) => t.trim().toLowerCase().replace(/^(?:the|a|an|my|that|this) /, ''), error = (text) => new Error(text), upper = (t) => t[0].toUpperCase() + t.slice(1);
/** What the sentence that is being read leaves open and was taken for granted, for the reply. */
let taken = [];
const grant = (text) => { if (!taken.includes(text)) taken.push(text); };

const COLORED = [...new Set(CALLED.flat())], COLOR = COLORED.join('|');
/** The loose things of a colour, by what people call it. */
const ofColor = (things, word) => things.flatMap((t, i) => (t.loose && (CALLED[COLORS.indexOf(t.color)] || []).includes(word) ? [i] : []));
/** What makes one of several boxes the one that is meant. */
const MOST = [
    [/^(?:left|leftmost|left hand)$/, (t) => t.at[1]], [/^(?:right|rightmost|right hand)$/, (t) => -t.at[1]], [/^(?:top|topmost|upper|uppermost|highest)$/, (t) => t.at[2]], [/^(?:bottom|lowest|lowermost)$/, (t) => -t.at[2]],
    [/^(?:nearest|closest|near)$/, (t) => -Math.hypot(t.at[0], t.at[1])], [/^(?:farthest|furthest|far)$/, (t) => Math.hypot(t.at[0], t.at[1])], [/^(?:heavy|heavier|heaviest)$/, (t) => t.mass], [/^(?:light|lighter|lightest)$/, (t) => -t.mass],
    [/^(?:big|bigger|biggest|large|larger|largest)$/, (t) => t.size[0] * t.size[1] * t.size[2]], [/^(?:small|smaller|smallest|little)$/, (t) => -t.size[0] * t.size[1] * t.size[2]], [/^(?:tall|taller|tallest)$/, (t) => t.size[2]],
];
/** The number of the thing somebody means: by its name, its colour, what sets it apart, or a part of its name that only one has. */
export function thingOf(things, words) {
    const w = plain(words).replace(/^box number (?=\d)/, 'box '), exact = things.findIndex((t) => t.name.toLowerCase() === w), part = things.flatMap((t, i) => (t.name.toLowerCase().includes(w) ? [i] : [])), loose = things.flatMap((t, i) => (t.loose ? [i] : []));
    if (exact >= 0) return exact;
    if (part.length === 1) return part[0];
    // "A box" is any of them.
    if (/^(?:an?|any|some)\b/i.test(words.trim()) && /^(?:any |some )?(?:box|one)$/.test(w) && loose.length) { const i = loose.reduce((a, b) => (Math.hypot(...things[b].at) < Math.hypot(...things[a].at) ? b : a)); if (loose.length > 1) grant(`${upper(things[i].name)} is the nearest.`); return i; }
    const nth = /^(first|second|third|fourth|fifth|last)(?: box| one)?$/.exec(w);
    if (nth) { const i = nth[1] === 'last' ? loose[loose.length - 1] : loose[['first', 'second', 'third', 'fourth', 'fifth'].indexOf(nth[1])]; if (i !== undefined) return i; }
    const m = /^([a-z]+(?: hand)?)(?: (?:box|one|part|thing))?$/.exec(w), colored = m ? ofColor(things, m[1]) : [];
    if (colored.length === 1) return colored[0];
    if (colored.length) throw error(`"${words}" may be ${listed(colored.map((i) => things[i].name))}`);
    const most = m && MOST.find(([re]) => re.test(m[1]));
    if (most && loose.length) { const v = loose.map((i) => most[1](things[i])), top = Math.max(...v), at = loose.filter((_, k) => v[k] > top - 1e-6); if (at.length === 1) return at[0]; throw error(`${upper(listed(at.map((i) => things[i].name)))} are alike in that; say which`); }
    throw error(part.length ? `"${words}" may be ${listed(part.map((i) => things[i].name))}` : `There is no "${words}"; there are ${listed(things.map((t) => t.name))}`);
}
/** Those that are meant by "the three boxes", "boxes 1 and 3", "everything", "box 2": numbers of loose things. */
export function thingsOf(things, words) {
    const w = plain(words).replace(/^all (?:of )?(?:the )?/, '').replace(/^both (?:the )?/, '2 '), loose = things.flatMap((t, i) => (t.loose ? [i] : [])), m = /^(?:(\d+|[a-z]+) )?(?:boxes|things)$/.exec(w);
    if (!loose.length) throw error('There is nothing here that it could take. Say: a box at 30, 0 cm');
    if (/^(?:all|everything|them|them all|every box|each box|the lot)$/.test(w)) return loose;
    if (m && !(m[1] && COLORED.includes(m[1]))) {
        const n = m[1] === undefined ? loose.length : /^\d+$/.test(m[1]) ? Number(m[1]) : /^other$/.test(m[1]) ? -1 : WORDS.indexOf(m[1]);
        if (n < 0) throw error(`It is not clear which boxes "${words}" are`);
        if (n > loose.length || (n < loose.length && /^(?:the|both) /i.test(words.trim()))) throw error(`There are ${WORDS[loose.length] || loose.length}, not ${WORDS[n] || n}: ${listed(loose.map((i) => things[i].name))}`);
        return loose.slice(0, n);
    }
    if (m) { const list = ofColor(things, m[1]); if (list.length) return list; }
    // "The red and the blue box": the word box stands for both.
    const parts = w.replace(/^boxes /, '').split(/,? and (?:the )?|, ?/), out = parts.map((p) => thingOf(things, /^\d+$/.test(p) ? `box ${p}` : /^(?:an?|any) /i.test(words) && parts.length === 1 ? words : p.replace(/ boxes$/, ' box'))), fixed = out.find((i) => !things[i].loose);
    if (fixed !== undefined) throw error(`The ${things[fixed].name} stays where it is`);
    return [...new Set(out)];
}
const one = (s, words, what) => { const list = thingsOf(s.things, words); if (list.length > 1) throw error(what || 'Only one thing can stand at one place; say which'); return list[0]; };

// What an arm is told: each form gives a task for work.js.
const WAY = { up: [0, 0, 1], upwards: [0, 0, 1], higher: [0, 0, 1], down: [0, 0, -1], downwards: [0, 0, -1], lower: [0, 0, -1], forward: [1, 0, 0], forwards: [1, 0, 0], out: [1, 0, 0], away: [1, 0, 0], back: [-1, 0, 0], backward: [-1, 0, 0], backwards: [-1, 0, 0], closer: [-1, 0, 0], nearer: [-1, 0, 0], left: [0, 1, 0], right: [0, -1, 0] };
const waysOf = (list) => `(${list.sort((a, b) => b.length - a.length).join('|')})`, WAYS = waysOf(Object.keys(WAY)), FLAT = waysOf(Object.keys(WAY).filter((k) => !WAY[k][2])), BIT = '(?: a (?:little )?bit| a little| slightly| some| a bit more| further)?';
const by = (n, unit, way) => ({ do: 'go', by: WAY[way.toLowerCase()].map((v) => v * metres(n, unit)) });
const jointOf = (arm, words) => { const w = plain(words), i = /^\d+$/.test(w) ? Number(w) - 1 : arm.joints.findIndex((j) => j.name.toLowerCase() === w || j.name.toLowerCase() === `joint ${w}`); if (!arm.joints[i]) throw error(`There is no joint "${words}"; there are ${listed(arm.joints.map((j) => j.name))}`); return i; };
const PUT = '(?:put|place|set|lay|move|bring|take|carry|stand|get|drop)', SHIFT = '(?:move|shift|slide|push|pull|nudge|put|bring|take|carry)', TAKE = '(?:pick up|pick|lift up|lift|raise|grab|grip|grasp|hold|fetch|take hold of|take|get)';
/** Moves one thing by so much over what it stands on. */
function shifted(s, what, n, unit, bit, way) {
    const i = one(s, what), t = s.things[i], far = n !== undefined ? metres(n, unit || 'cm') : bit ? 0.05 : 0.1;
    if (n === undefined && !bit) grant('10 cm were taken.');
    return { do: 'carry', way: 'at', things: [i], at: WAY[way.toLowerCase()].slice(0, 2).map((v, k) => +(t.at[k] + v * far).toFixed(6)) };
}
// Beside another thing, as seen from the arm's foot. "In front of" is on the arm's side.
const SIDE = [[/left/, [[0, 1]]], [/right/, [[0, -1]]], [/behind/, [[1, 0]]], [/front|before/, [[-1, 0]]], [/./, [[0, 1], [0, -1], [-1, 0], [1, 0]]]];
function beside(s, what, side, other) {
    const i = one(s, what), k = thingOf(s.things, other), t = s.things[i], o = s.things[k];
    if (i === k) throw error('Say what it is to stand beside');
    let hit = null;
    for (const d of SIDE.find(([re]) => re.test(side))[1]) {
        // How far a turned box reaches that way.
        const reach = (b, a = b.angle) => Math.abs(Math.cos(a) * d[0] + Math.sin(a) * d[1]) * b.size[0] / 2 + Math.abs(Math.cos(a) * d[1] - Math.sin(a) * d[0]) * b.size[1] / 2, far = reach(t) + reach(o) + 0.04, at = [0, 1].map((a) => +(o.at[a] + d[a] * far).toFixed(4)), let_ = dropped(s.things, t, at);
        if (!let_) { hit ||= 'There is no table at that place'; continue; }
        const way = inWay(s.things, { ...t, at: let_.at }, { skip: [let_.on.name] });
        if (way) { hit = `${way.loose ? upper(way.name) : `The ${way.name}`} is in the way there`; continue; }
        return { do: 'carry', way: 'at', things: [i], at };
    }
    throw error(hit);
}
/** Sets down what is in the hand, or what is lifted off something, where it is or on the table. */
function letDown(s, what) {
    const i = s.held ? s.things.findIndex((t) => t.name === s.held) : -1;
    if (i < 0) throw error('It holds nothing now');
    if (what && thingOf(s.things, what) !== i) throw error(`It holds ${s.held}, not ${s.things[thingOf(s.things, what)].name}`);
    const t = s.things[i], d = dropped(s.things, t, t.at), free = d && !inWay(s.things, { ...t, at: d.at }, { skip: [d.on.name] });
    return free ? { do: 'carry', way: 'at', things: [i], at: t.at.slice(0, 2) } : { do: 'carry', way: 'put', things: [i], on: thingOf(s.things, 'table') };
}
/** Puts what stands on something on the table. */
function off(s, what, from) {
    const table = thingOf(s.things, 'table'), on = from === undefined ? null : thingOf(s.things, from), all = /^(?:the )?(?:boxes|everything|all|them|things)$/i.test(what || 'all'), list = (all ? s.things.flatMap((t, i) => (t.loose ? [i] : [])) : thingsOf(s.things, what)).filter((i) => (on === null ? underOf(s.things, s.things[i]) !== table : standsUpon(s.things, i, on)));
    if (!list.length) throw error(on === null ? `${all ? 'All of them stand' : 'It stands'} on the table already` : `Nothing${all ? '' : ' of that'} stands on the ${s.things[on].name}`);
    return { do: 'carry', way: 'put', things: list, on: table };
}
const standsUpon = (things, i, on) => { for (let u = underOf(things, things[i]), k = 0; u >= 0 && k < things.length; u = underOf(things, things[u]), k++) if (u === on) return true; return false; };
const ARM = [
    [`(?:go |move |drive |back |return )*home|(?:go|return) to (?:the )?(?:start|rest)|rest`, () => ({ do: 'joints', home: true })],
    [`(?:wave|greet)(?: (?:hello|goodbye|bye|hi|again|at me|to me|(?:your|the) hand))*|say (?:hello|hi|goodbye)`, () => ({ do: 'wave' })],
    [`(?:swap|exchange|switch)(?: round| around)? (.+?) (?:and|with) (.+?)(?: around| round)?`, ([, a, b], s) => { const list = [thingOf(s.things, a), thingOf(s.things, b)], fixed = list.find((i) => !s.things[i].loose); if (fixed !== undefined) throw error(`The ${s.things[fixed].name} stays where it is`); if (list[0] === list[1]) throw error('Say two different things'); return { do: 'carry', way: 'swap', things: list }; }],
    [`(?:unstack|unpile)(?: (.+))?`, ([, what], s) => off(s, what)],
    [`(?:clear|empty|unload) (?:the )?(pallet)`, ([, from], s) => off(s, null, from)],
    [`${PUT} (.+?) (?:off|down from|down off)(?: of)? (.+)`, ([, what, from], s) => off(s, what, from)],
    [`(?:build|make) (?:a |one )?(?:tower|stack|pile)(?: (?:of|with|from|out of) (.+?))?(?: (?:on|onto) (.+))?`, ([, what, on], s) => ({ do: 'carry', way: 'stack', things: thingsOf(s.things, what || 'the boxes'), on: thingOf(s.things, on || 'pallet') })],
    [`(?:stack|pile)(?: up)? (.+?)(?: up)? (?:on|onto|upon) (?:top of )?(?!top$|each other$|one another$)(.+)`, ([, what, on], s) => ({ do: 'carry', way: 'stack', things: thingsOf(s.things, what), on: thingOf(s.things, on) })],
    [`(?:stack|pile)(?: up)? (.+?)(?: up)?(?: on (?:top of )?(?:each other|one another))?`, ([, what], s) => ({ do: 'carry', way: 'stack', things: thingsOf(s.things, what), on: thingOf(s.things, 'pallet') })],
    [`(?:let go|release|drop|open (?:the |your |its )?(?:gripper|hand|claw|fingers))(?: of)?(?: (.+))?`, ([, what], s) => letDown(s, what)],
    [`(?:put|set|lay|bring) (.+?) down(?: again)?|(?:put|set|lay) down (.+)`, ([, what, more], s) => letDown(s, what || more)],
    [`${PUT} (.+?) (?:(?:to|at|on|directly|right|just|close) )?(?:the )?(next to|beside|alongside|close to|near|left of|left side of|right of|right side of|behind|in front of|before) (.+)`, ([, what, side, other], s) => beside(s, what, side, other)],
    [`${PUT} (.+?) between (.+?) and (.+)`, ([, what, a, b], s) => { const [p, q] = [a, b].map((w) => s.things[thingOf(s.things, w)].at); return { do: 'carry', way: 'at', things: [one(s, what)], at: [0, 1].map((k) => +((p[k] + q[k]) / 2).toFixed(6)) }; }],
    [`(?:turn|rotate|spin) (?!joint|the hand|the arm)(.+?)(?: by)?(?: ${N} ?(?:degrees|°|deg)| (a quarter)(?: turn)?| (round|around))?`, ([, what, n, quarter, half], s) => { const i = one(s, what), t = s.things[i]; if (n === undefined && !quarter && !half) grant('A quarter turn was taken.'); return { do: 'carry', way: 'at', things: [i], at: t.at.slice(0, 2), turn: (n !== undefined ? Number(n) : half ? 180 : 90) * RAD }; }],
    [`${SHIFT} (?!the hand|the arm|joint )(.+?)(?: by)?(?: ${N}${UNIT})(?: further)?(?: (?:to|towards) the)? ${FLAT}`, ([, what, n, u, way], s) => shifted(s, what, n, u, false, way)],
    [`${SHIFT} (?!the hand|the arm|joint )(.+?)( a (?:little )?bit| a little| slightly)?(?: further| over)?(?: (?:to|towards) the)? ${FLAT}( a (?:little )?bit| a little| slightly)?(?: by)?(?: ${N}${UNIT})?`, ([, what, bit, way, bit2, n, u], s) => shifted(s, what, n, u, bit || bit2, way)],
    [`${PUT} (.+?) (?:to|at|on) ${XY}`, ([, what, x, y, u], s) => ({ do: 'carry', way: 'at', things: [one(s, what)], at: place([x, y], u) })],
    [`${PUT} (.+?) (?:down |back |over )*(?:to|on|onto|upon|in|into) (?:the )?(?:top of )?((?!-?\\d).+)`, ([, what, on], s) => ({ do: 'carry', way: 'put', things: thingsOf(s.things, what), on: thingOf(s.things, on) })],
    [`(?:put|place|move|bring) (.+?) back`, ([, what], s) => off(s, what)],
    [`${TAKE} (.+?)(?: up)?(?: (?:by )?${N} ?(mm|cm|m))?(?: up| high)?`, ([, what, n, u], s) => ({ do: 'lift', things: [one(s, what, 'It takes one thing at a time; say which')], ...(n === undefined ? {} : { up: metres(n, u || 'cm') }) })],
    [`${SHIFT} (?!the hand|the arm|joint )(.+?) up(?: (?:by )?${N}${UNIT})?`, ([, what, n, u], s) => ({ do: 'lift', things: [one(s, what, 'It takes one thing at a time; say which')], ...(n === undefined ? {} : { up: metres(n, u || 'cm') }) })],
    [`(?:go|move|reach|come|get)(?: the hand| the arm)?(?: to| over)? ${XYZ}`, ([, x, y, z, u]) => ({ do: 'go', to: place([x, y, z], u) })],
    [`(?:go|move|come)(?: the hand| the arm)? ${N}${UNIT} (?:to the )?${WAYS}`, ([, n, u, way]) => by(n, u, way)],
    [`(?:go |move |come )?(?:the hand |the arm )?(?:to the )?${WAYS}(?: by)? ${N}${UNIT}`, ([, way, n, u]) => by(n, u, way)],
    // No number: 5 cm. "Go back" alone may mean two things, and is not taken.
    [`(?!(?:go |move |come )?(?:back|away|out)$)(?:go |move |come |raise |lower )?(?:the hand |the arm )?(?:to the |a (?:little )?bit |a little )?${WAYS}${BIT}`, ([, way]) => by(5, 'cm', way)],
    [`(raise|lift|lower) the (?:hand|arm)(?: by)?(?: ${N}${UNIT})?`, ([, how, n, u]) => by(n === undefined ? 5 : n, n === undefined ? 'cm' : u, /^lower/i.test(how) ? 'down' : 'up')],
    [`(?:go|move|reach|come|get|point)(?: the hand| the arm)? (?:to|over|above|at|for) (.+)`, ([, what], s) => ({ do: 'go', over: thingOf(s.things, what) })],
    [`(?:reach|touch) (.+)`, ([, what], s) => ({ do: 'go', over: thingOf(s.things, what) })],
    [`(?:turn|rotate|swing)(?: the arm| the hand)?(?: to the)? (left|right)(?:(?: by)? ${N} ?(?:degrees|°|deg))?`, ([, way, n]) => { if (n === undefined) grant('30° at the base were taken.'); return { do: 'joints', joint: 0, by: (/^l/i.test(way) ? 1 : -1) * Number(n ?? 30) * RAD }; }],
    [`(?:turn|move|set|rotate|bend) (?:the )?(joint .+?|\\S+) (to|by) ${N} ?(?:degrees|°|deg)`, ([, name, how, n], s) => ({ do: 'joints', joint: jointOf(s.arm, name.replace(/^joint /i, '')), [how.toLowerCase()]: Number(n) * RAD })],
];
// What two arms are told, for pair.js.
const PAIR = [
    [`(?:put|carry|bring|take|move) (.+?) back(?: to where .+| on the table)?|unstack (.+)`, ([, what, other], s) => ({ do: 'share', way: 'back', things: thingsOf(s.things, what || other) })],
    [`(?:build|make) (.+? (?:towers?|stacks?|piles?))(?: (?:of|with|from) (.+))?`, ([, how, what], s) => pilesOf(` in ${how}`, what || 'the boxes', s)],
    [`(?:stack|pile|share|put|place|carry)(?: up| out)? (.+?)((?: (?:in|into|on|onto|as) (?:(?:a|[a-z]+|\\d+) (?:piles?|stacks?|towers?)|(?:the )?pallet))*)(?: up)?`, ([, what, how], s) => pilesOf(how, what, s)],
];
function pilesOf(how, what, s) {
    const m = / (\w+) (?:pile|stack|tower)/i.exec(how), piles = !m ? 2 : /^an?$/i.test(m[1]) ? 1 : /^\d+$/.test(m[1]) ? Number(m[1]) : WORDS.indexOf(m[1].toLowerCase());
    if (!(piles >= 1 && piles <= 3)) throw error('The pallet has room for one, two or three piles');
    if (!m) grant('Two piles were taken.');
    return { do: 'share', way: 'piles', piles, things: thingsOf(s.things, what) };
}
// What a cart is told.
const straightOn = (s, n, u, way) => { const d = metres(n, u) * (/^b/i.test(way) ? -1 : 1), a = s.at[2]; return { do: 'drive', to: [+(s.at[0] + d * Math.cos(a)).toFixed(4), +(s.at[1] + d * Math.sin(a)).toFixed(4)] }; };
const CART = [
    [`(?:map|explore|scan|look at|look round|look around|survey|learn)(?: (?!.*\\b(?:with)?in (?:under |less than )?\\d).*)?|(?:make|draw|build) (?:a |the )?(?:map|plan)(?: .*)?`, () => ({ do: 'map' })],
    [`(?:go|drive|come|get|return)? ?(?:back|home|to the start)(?: to (?:where it began|the start))?|return`, () => ({ do: 'drive', back: true })],
    [`(?:go|drive|move|come)? ?(forwards?|ahead|back(?:wards?)?|straight on)(?: by)? ${N}${UNIT}`, ([, way, n, u], s) => straightOn(s, n, u, way)],
    [`(?:go|drive|move|come) ${N}${UNIT} (forwards?|ahead|back(?:wards?)?)`, ([, n, u, way], s) => straightOn(s, n, u, way)],
    [`(?:go|drive|come|get|move)(?: to)? ${XY}`, ([, x, y, u]) => ({ do: 'drive', to: [metres(x, u), metres(y, u)] })],
    [`(?:go|drive|come|get|move|visit)(?: over)?(?: (?:to|into))? (?:the )?(.+)`, ([, room], s) => ({ do: 'drive', room: roomOf(s.floor.rooms, room) })],
];
function roomOf(rooms, words) { const w = plain(words), found = rooms.filter((r) => r.name.toLowerCase() === w), part = found.length ? found : rooms.filter((r) => r.name.toLowerCase().includes(w)); if (part.length !== 1) throw error(`${part.length ? `"${words}" may be ${listed(part.map((r) => r.name))}` : `There is no room "${words}"`}; there are ${listed(rooms.map((r) => r.name))}`); return part[0].name; }

const change = (act) => ({ do: 'change', act });
const SIZE = `${N} by ${N} by ${N}${UNIT}`, KIND = '(boxes|box|crates?|parts?|walls?|posts?|shelf|shelves|blocks?|obstacles?)';
const single = (w) => (/^boxes$/i.test(w) ? 'box' : /^shelves$/i.test(w) ? 'shelf' : w.toLowerCase().replace(/s$/, ''));
// What a box is like in one word: its size in metres.
const LIKE = { big: [0.16, 0.12, 0.1], large: [0.16, 0.12, 0.1], small: [0.06, 0.06, 0.05], little: [0.06, 0.06, 0.05], tiny: [0.05, 0.05, 0.04], tall: [0.08, 0.08, 0.16], flat: [0.12, 0.12, 0.04], long: [0.2, 0.08, 0.08] };
const setTo = (s, list, what, said) => ({ things: s.things.map((t, i) => (list.includes(i) ? { ...t, ...what } : t)), said: `${listed(list.map((i) => s.things[i].name))} ${said}` });
const weigh = (s, what, kg) => { const list = thingsOf(s.things, what), many = list.length > 1; return change(() => setTo(s, list, { mass: Number(kg) }, `weigh${many ? '' : 's'} ${Number(kg)} kg${many ? ' each' : ''}`)); };
// What is changed at once, without the robot: `act(state)` gives what is new of the state and words for it.
const THINGS = [
    [`(?:add |put (?:down )?|place |make |there is |there are )?(?:(?:a|an|another|one|one more) |(\\d) (?:more )?)(?:new |more )?(?:(big|large|small|little|tiny|tall|flat|long) )?(?:(${COLOR}) )?${KIND}(?: called (.+?))?(?: of ${N} ?kg)?(?: of ${SIZE})?(?: (?:of|with|weighing) ${N} ?kg)?(?: (?:at|on|to) ${XY}| (?:on|onto|to) the table)?`, ([, count, like, color, kind, name, kg, a, b, c, u, more, x, y, v], s) => {
        const word = single(kind), loose = /box|crate|part/.test(word), many = Number(count || 1);
        if (many > 1 && (x !== undefined || name)) throw error('Only one thing can stand at one place');
        if (loose && like && !a) grant(`${LIKE[like.toLowerCase()].map((n) => Math.round(100 * n)).join(' by ')} cm were taken.`);
        return change(() => {
            let things = s.things;
            const names = [], called = name && name.replace(/^["“]|["”]$/g, '');
            for (let n = 0; n < many; n++) {
                const size = a ? [a, b, c].map((k) => metres(k, u)) : loose ? (like ? LIKE[like.toLowerCase()] : [0.1, 0.1, 0.08]) : /wall/.test(word) && x === undefined ? [0.02, 0.3, 0.2] : [0.06, 0.06, 0.4], k = things.length;
                if (!size.every((d) => d > 0.004)) throw error('A thing has three sizes above 4 mm');
                if (called && things.some((t) => t.name === called)) throw error(`There is a ${called} already`);
                const t = { name: called || named(things, word), size, at: [0, 0, 0], angle: 0, mass: loose ? Number(kg || more || 1.2) : 0, loose, color: !loose ? '#7d8894' : color ? COLORS[CALLED.findIndex((l) => l.includes(color.toLowerCase()))] : COLORS[k % COLORS.length] };
                if (x === undefined) Object.assign(t, spare({ ...s, things }, t)); else {
                    const down = dropped(things, t, place([x, y], v));
                    if (!down) throw error('There is no table at that place');
                    t.at = down.at;
                    const hit = inWay(things, t, { skip: [down.on.name] });
                    if (hit) throw error(`${hit.loose ? upper(hit.name) : `The ${hit.name}`} is in the way there`);
                    names.on = down.on.name;
                }
                things = [...things, t]; names.push(t.name);
            }
            return { things, said: names.on ? `${names[0]} stands on the ${names.on}` : `${listed(names)} ${many > 1 ? 'were' : 'was'} added` };
        });
    }],
    [`(?:the )?(.+?) (?:weighs?|(?:is|are)(?: now)?|should weigh|has a weight of) ${N} ?kg(?: each)?(?: heavy)?`, ([, what, kg], s) => weigh(s, what, kg)],
    [`(?:make|set|let) (?:the (?:weight|mass) of )?(.+?)(?: to| weigh)? ${N} ?kg(?: each| heavy)?`, ([, what, kg], s) => weigh(s, what, kg)],
    [`(?:paint|colou?r|make) (.+?) (${COLOR})`, ([, what, color], s) => { const list = thingsOf(s.things, what); return change(() => setTo(s, list, { color: COLORS[CALLED.findIndex((l) => l.includes(color.toLowerCase()))] }, `${list.length > 1 ? 'are' : 'is'} ${color.toLowerCase()} now`)); }],
    [`(?:(?:remove|delete|clear|get rid of)(?: away)? (?!the pallet$)(.+?)|take away (.+)|take (.+?) away)`, ([, p, q, r], s) => change(() => {
        const what = (p || q || r).replace(/^the table$/i, 'everything'), list = /^(?:the )?(?:wall|post|shelf|block|obstacle)/i.test(what) ? [thingOf(s.things, what)] : thingsOf(s.things, what), names = list.map((i) => s.things[i].name), above = list.flatMap((i) => onto(s.things, i)).find((t) => !names.includes(t.name));
        if (above) throw error(`${above.name} stands on it; take that away first`);
        return { things: s.things.filter((_, i) => !list.includes(i)), said: `${listed(names)} ${list.length > 1 ? 'are' : 'is'} gone` };
    })],
];
const WIDER = [[`(?:the |make the )?cart (?:is )?${N}${UNIT} wide`, ([, n, u], s) => change(() => { const r = metres(n, u) / 2; if (!(r >= 0.08 && r <= 1)) throw error('The cart is 16 cm to 2 m wide'); return { cart: { ...s.cart, radius: r, track: 1.5 * r }, said: `the cart is ${Math.round(200 * r)} cm wide` }; })]];
const compiled = (list) => list.map(([form, act]) => [new RegExp(`^(?:${form})$`, 'i'), act]), FORMS = { arm: compiled([...THINGS, ...ARM]), pair: compiled([...THINGS, ...PAIR]), cart: compiled([...WIDER, ...CART]) };
const other = { arm: compiled(CART), pair: compiled([...ARM, ...CART]), cart: compiled([...THINGS, ...ARM]) };
const NOT = { arm: 'An arm stands where it is; choose the cart for that', pair: 'The two arms stack boxes in piles and put them back; choose one arm for its hand and joints, or the cart to drive', cart: 'The cart has no hand; choose an arm for that' };
const HINT = { arm: 'It can pick things up, put them somewhere, go to a place, or wave: “pick up box 1”.', pair: 'They can stack the boxes and put them back: “stack the boxes in two piles”.', cart: 'It can map the floor and drive to a room: “map this floor”.' };
// Wishes that are understood and that it has no means for, and what helps instead.
const CANNOT = [
    [/^(?:throw|toss|kick|hit|smash|crush|break)\b/, 'It does not throw or strike; it sets things down: “put box 1 on the pallet”'],
    [/^(?:open|close|shut|squeeze)\b.*\b(?:gripper|hand|claw|fingers?)\b/, 'The hand takes hold and lets go by itself: “pick up box 1”'],
    [/^(?:go|move|work|be|do (?:it|that)|make it)\b.*\b(?:faster|quicker|quickly|slower|slowly|fast|slow)\b|^(?:faster|slower|speed up|slow down)$/, 'It goes as fast as its joints may. A time can be asked for: “go to box 1 in 2 s”'],
    [/\b(?:and|then) (?:then )?(?:go|put|pick|move|take|stack|lift|wave|drive|set|drop|turn)\b/, 'One thing after another, please: say the first, then the next'],
];

/** A length list has one unit at its end: "10, 5 and 12 inches" in centimetres. */
const inches = (t) => t.replace(/(-?\d+(?:\.\d+)?)[ ,]+(-?\d+(?:\.\d+)?)(?:[ ,]+(-?\d+(?:\.\d+)?))? ?(inch(?:es)?|in(?= |$)(?! \d)|feet|foot|ft|")/gi, (_, a, b, c, u) => `${[a, b, c].filter((v) => v !== undefined).map((v) => +(v * (/^(?:i|")/i.test(u) ? 2.54 : 30.48)).toFixed(3)).join(', ')} cm`);
/** The words of the forms above: figures, centimetres and kilograms, and one word for a box. */
const normal = (t, things) => {
    const has = (w) => (things || []).some((o) => o.name.toLowerCase().includes(w));
    // The number of a box is no length, though one may follow: "move box 2 4 inches".
    const kept = numbered(t).replace(/\b(box|joint|wall|post|shelf|block|part|crate) (\d+)(?![\d.])/gi, (_, w, n) => `${w} ${[...n].map((d) => String.fromCharCode(0xe000 + Number(d))).join('')}`);
    let out = metric(inches(kept), { of: ['length', 'mass'] }).replace(/[\ue000-\ue009]/g, (c) => String(c.charCodeAt(0) - 0xe000)).replace(/\b(\d+(?:\.\d+)?) ?(?:kilos?|kilograms?|kgs)\b/gi, '$1 kg').replace(/\b(\d+(?:\.\d+)?) ?(?:g|grams?)\b(?! ?\w)/gi, (_, n) => `${n / 1000} kg`).replace(/\b(\d+(?:\.\d+)?) ?(?:centimet(?:er|re)s?|centis?)\b/gi, '$1 cm').replace(/\b(\d+(?:\.\d+)?) ?millimet(?:er|re)s?\b/gi, '$1 mm').replace(/\b(box|boxes|joint|wall|post) one\b/gi, '$1 1');
    for (const w of ['cube', 'package', 'parcel', 'carton', 'brick']) if (!has(w)) out = out.replace(new RegExp(`\\b${w}(s?)\\b`, 'gi'), (_, s) => (s ? 'boxes' : 'box'));
    if (!has('block')) out = out.replace(new RegExp(`\\b(${COLOR}) block\\b`, 'gi'), '$1 box').replace(/\bthe blocks\b/gi, 'the boxes');
    return has('desk') ? out : out.replace(/\bthe (?:desk|bench)\b/gi, 'the table');
};

const HANDLED = /^(?:put|place|set|lay|move|bring|take|carry|stand|get|drop|stack|pile|unstack|pick|lift|raise|grab|grip|grasp|hold|fetch|let|release|swap|switch|exchange|turn|rotate|spin|shift|slide|push|pull|nudge|remove|delete|clear|make|paint|colou?r|go|reach|touch|point)\b/i;
/** "It" and "them" as the things that were named or handled last; the hand where nothing was, and it only moves. */
function pointed(text, asked, state, topic) {
    if (!state.things) return text;
    const there = topic.filter((n) => state.things.some((t) => t.name === n)), names = there.length ? there : state.held ? [state.held] : [], what = names.length > 1 ? `boxes ${listed(names)}`.replace(/^boxes (?!box )/, '') .replace(/^boxes box /, 'box ') : names[0], swap = (t, re) => t.replace(re, (all) => (/^(?:them|they|those|both)$/i.test(all) && names.length < 2 ? all : what));
    if (asked) {
        if (names.length !== 1) return text;
        return text.replace(/^(where|how (?:heavy|big|large|high|tall|wide|long|far(?: away)?)|what colou?r|what size|what) (is|'s) it\b(?! (?:hold|carry|do|near|on\b))/i, (all, w) => (/^what$/i.test(w) ? all : `${w} is ${what}`)).replace(/\b(?:does it weigh)\b/i, `does ${what} weigh`).replace(/\b(lift|carry|hold|pick up|take|reach) (?:it|that)\b/i, `$1 ${what}`).replace(/\bon it\b/i, `on ${what}`);
    }
    if (/^(?:it|this|that|they) (?:weighs?|is|are|should weigh) \d/i.test(text) && what) return text.replace(/^\w+/, what);
    if (!HANDLED.test(text) || !/\b(?:it|them|that|this|those|both)\b(?! (?:box|boxes|one|of)\b)/i.test(text)) return text;
    if (/^make it \d.* wide/i.test(text)) return text;
    if (what) return swap(text, /\b(?:it|them|that|this|those|both)\b(?! (?:boxe?s?|one|of|pallet|table|thing|wall|post)\b)/gi);
    if (/\b(?:them|those)\b/i.test(text)) return text.replace(/\bthose\b/i, 'them');
    if (/^(?:move|turn|raise|lift|lower|rotate|swing) (?:it|this|that) /i.test(text)) return text.replace(/\b(?:it|this|that)\b/i, 'the hand');
    throw error(`Say which one: “pick up ${(state.things.find((t) => t.loose) || { name: 'box 1' }).name}”`);
}

/** What a sentence is about, for the "it" of the next one: names of loose things. */
export function topicOf(task, state) {
    if (!state.things) return [];
    const list = task.do === 'ask' ? state.things.filter((t) => t.loose && new RegExp(`\\b${t.name.replace(/[^\w ]/g, '\\$&')}\\b`, 'i').test(task.text || '')).map((t) => state.things.indexOf(t)) : task.things || (task.over !== undefined ? [task.over] : []);
    return list.map((i) => state.things[i]).filter((t) => t && t.loose).map((t) => t.name);
}

/**
 * What a sentence asks for: { do: 'carry' | 'lift' | 'wave' | 'go' | 'joints' | 'map' | 'drive', ... } for work.js, { do: 'share', ... } for pair.js (`ask` where it is only asked whether it can), { do: 'change', act },
 * { do: 'robot', name }, { do: 'undo' | 'redo' | 'play' | 'stop' } or { do: 'ask', text }; `took` says what was taken for granted. `state` is what is there now, `robots` the names of the list, `topic` the names of what "it" is.
 */
export function understand(sentence, state, robots = [], topic = []) {
    if (!String(sentence).trim()) throw error('Nothing was said');
    const kind = state.arms ? 'pair' : state.arm ? 'arm' : 'cart', known = [...EXAMPLES[kind], ...EXAMPLES.things, ...EXAMPLES.ask, ...robots, ...COLORED, ...(state.things || []).map((t) => t.name), ...(state.floor ? state.floor.rooms.map((r) => r.name) : []), 'pallet table gripper boxes stack unstack lift between beside behind forward backwards explore degrees joint rotate heavy weigh'];
    const { got, took } = heard(sentence, (text) => { taken = []; const task = read(text, sentence, state, robots, topic, kind); return { ...task, granted: taken }; }, { known }), { granted, ...task } = got, all = [took, ...granted].filter(Boolean).join(' ');
    return all ? { ...task, took: all } : task;
}
function read(text, sentence, state, robots, topic, kind) {
    let asked = /\?$/.test(text), bare = normal(text.replace(/[.!?]+$/, ''), state.things);
    if (/^(?:undo|undo (?:that|it|this)|take that back)$/i.test(bare)) return { do: 'undo' };
    if (/^(?:redo|redo (?:that|it|this))$/i.test(bare)) return { do: 'redo' };
    if (/^(?:play|again|once more|(?:do|play|show) (?:it|that|this|me)(?: again| once more)?|repeat(?: (?:it|that))?)$/i.test(bare)) return { do: 'play' };
    if (/^(?:stop|halt|wait|pause|freeze|hold (?:still|on)|stand still|stop (?:it|that|moving))$/i.test(bare)) return { do: 'stop' };
    if (/^(?:reset|start (?:over|again|afresh)|begin again|new scene)$/i.test(bare) && robots.includes(state.robot)) return { do: 'robot', name: state.robot };
    const pick = /^(?:use|choose|show|take|switch to|try) (?:me )?(?:the |an? )?(.+?)[.!?]*$/i.exec(text), simple = (r) => r.toLowerCase().replace(/ arm$/, ''), name = pick && robots.find((r) => r.toLowerCase() === pick[1].toLowerCase() || simple(r) === simple(pick[1]));
    if (name) return { do: 'robot', name };
    const can = /^(?:can|could|is) (?:it|you|they|the (?:arms?|robot|cart|hand)) (?:able to )?(.+)$/i.exec(bare), able = can && !/^is /i.test(bare) ? can[1] : null;
    if (able) bare = able; else if (asked || /^(?:how|what|which|where|is|are|does|why|who|describe|help)\b/i.test(bare)) return { do: 'ask', text: pointed(bare, true, state, topic) };
    // Whether it bears something is a question; the rest is shown as it would be done.
    if (able && /^(?:carry|lift|hold|pick up|take)\b/i.test(bare) && !/ (?:to|on|onto|off) /i.test(bare)) return { do: 'ask', text: `can it ${pointed(bare, true, state, topic)}` };
    // Taking and setting down is one task.
    bare = bare.replace(/^(?:pick up|grab|take|lift|fetch|get) (.+?),? and (?:then )?(?:put|place|set|lay|move|stack) (?:it|them|\1) /i, 'put $1 ');
    if (kind !== 'cart') bare = pointed(bare, false, state, topic);

    // What may stand at the end of any task.
    const more = {}, tail = (form, put) => { const m = form.exec(bare); if (m) { bare = bare.slice(0, m.index).trim().replace(/,$/, ''); put(m); } return !!m; };
    const whole = bare;
    for (let k = 0; k < 3; k++) if (!(tail(/,? (?:with)?in (?:under |less than )?(\d+(?:\.\d+)?) ?(?:s|sec|seconds?)$/i, (m) => { more.within = Number(m[1]); }) || tail(/ (?:with|holding|carrying) (\d+(?:\.\d+)?) ?kg$/i, (m) => { more.hold = Number(m[1]); }) || tail(/ (?:in a )?straight(?: line)?$/i, () => { more.straight = true; }))) break;
    const tried = [], cannot = CANNOT.find(([re]) => re.test(bare.toLowerCase()) && !(state.held && /^open/i.test(bare)));
    if (cannot && kind !== 'cart') throw error(cannot[1]);
    for (const said of bare === whole ? [bare] : [whole, bare]) for (const [form, act] of FORMS[kind]) {
        const m = form.exec(said);
        if (!m) continue;
        const before = taken.length;
        // A form that matches but names what is not there may still be another one's.
        try { const task = act(m, state); return { ...task, ...(said === bare && task.do !== 'change' ? more : {}), ...(able ? { ask: true } : {}) }; } catch (e) { taken.length = before; tried.push(e); }
    }
    if (tried.length) throw tried[0];
    if (able && /\b(?:carry|lift|hold|reach|pick)\b/i.test(bare)) return { do: 'ask', text: bare };
    if (other[kind].some(([form]) => form.test(bare)) && (kind === 'pair' || !/^(?:go|move|get|come)\b/i.test(bare))) throw error(NOT[kind]);
    throw new Lost(sentence, HINT[kind]);
}
export { listed };
