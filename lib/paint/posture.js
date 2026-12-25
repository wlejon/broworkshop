// posture.js — how someone stands, from words: 'leaning on the counter, tired' as the numbers person.js bends a body by.
//
//   const { pose, read, unread } = postureOf('sitting at the table, reading, tired');
//   person({ say: 'leaning on the counter, tired', pose: { nod: 0.3 } });              // words, and a number put right
//
// Angles are radians. lean is forward from the hips, curve the back's own bend over that, side to our right; twist turns
// the shoulders, turn, nod and tilt the head; shrug lifts the shoulders; weight -1 to 1 is on the leg to our left or
// right. lead 1 or -1 is which leg is before the other in a stride, and kick how high the one behind is lifted. seat and surface are heights in metres,
// astride half the width of what one sits across. An arm is one of ARMS (arms.js), or { at: [right, down, toward us] in heads }.
// What people do besides (dig, feed, row, dance) is in doing.js, where more is added.
import { DOINGS, saysOf } from '/lib/paint/doing.js';

/** Standing at ease: what every posture begins from. */
export const STILL = { astride: 0, speak: 0, lean: 0.02, curve: 0.04, side: 0, twist: 0, weight: 0.25, shrug: 0, turn: 0, nod: 0.03, tilt: 0, seat: 0, surface: 0, stride: 0, swing: 0, lead: 1, kick: 0.3, wide: 0, drop: 0, kneel: false, cross: false, forward: 0, right: 'side', left: 'side', holds: {}, open: 1, smile: 0.1, lift: 0, gaze: [0, 0] };
// What moods and looks do is added to the rest; anything else is put in its place.
const ADDED = ['lean', 'curve', 'side', 'twist', 'shrug', 'turn', 'nod', 'tilt', 'smile', 'lift', 'wide', 'drop'];
/** What can be said to be in a hand, and what of HELD (furniture.js) it is. */
export const HOLDABLE = { spade: 'spade', shovel: 'spade', rake: 'rake', axe: 'axe', bucket: 'bucket', pail: 'bucket', ball: 'ball', rod: 'rod', flute: 'flute', cup: 'cup', mug: 'cup', tea: 'cup', coffee: 'cup', glass: 'glass', pen: 'pen', pencil: 'pen', stick: 'stick', cane: 'stick', broom: 'broom', hammer: 'hammer', tool: 'hammer', spoon: 'spoon', book: 'book', letter: 'book', bag: 'bag', basket: 'basket', umbrella: 'umbrella', flower: 'flower' };
const CARRIED = { spade: 'broom', rake: 'broom', axe: 'carry', bucket: 'carry', ball: 'front', rod: 'front', flute: 'front', bag: 'carry', basket: 'carry', stick: 'cane', broom: 'broom', umbrella: 'umbrella', book: 'read', pen: 'write', cup: 'front', glass: 'front', hammer: 'front', spoon: 'front', flower: 'front' };

/** Each a word or some, and what it does. Those of how one stands come first, then (at the null) all of DOINGS, then what else is done, then the mood. */
const WORDS = [
    [/\bstand(s|ing)?( still)?\b/, {}],
    [/\bwalk(s|ing)?\b/, { stride: 1.5, swing: 1, lean: 0.06, weight: 0 }], [/\b(strid(es|ing)|hurry(ing)?|hurries)\b/, { stride: 2.1, swing: 1.5, lean: 0.14, weight: 0 }], [/\brun(s|ning)?\b/, { stride: 2.6, swing: 2.2, kick: 0.9, lean: 0.24, weight: 0, right: 'run', left: 'run' }],
    [/\b(sit(s|ting)?|seated)( down)?\b/, { seat: 0.45, right: 'lap', left: 'lap', weight: 0 }], [/\bkneel(s|ing)?\b/, { kneel: true, weight: 0 }], [/\b(crouch(es|ing)?|squat(s|ting)?)\b/, { drop: 1.7, lean: 0.5, right: 'knee', left: 'knee', weight: 0, wide: 0.5 }],
    [/\bbend(s|ing)?( (down|over))?\b/, { lean: 0.95, right: 'down', left: 'down', weight: 0 }], [/\bstoop(s|ing|ed)?\b/, { lean: 0.12, curve: 0.3, nod: -0.15 }],
    [/\blean(s|ing)? (back )?against (the |a )?(wall|door|tree|post)?\b/, { lean: -0.17, forward: 0.9, weight: 0.5, curve: 0.08 }], [/\blean(s|ing)? (on|over|at) (the |a |his |her )?(counter|bar|rail|railing|sill|fence|gate|table|desk)?/, { lean: 0.5, curve: 0.12, nod: -0.2, surface: 1.02, right: 'forearm', left: 'forearm', weight: 0.7 }],
    [/\bat (the |a |his |her )?(table|desk)\b/, { surface: 0.74, right: 'table', left: 'table' }], [/\b(counter|bar|rail|railing|sill|fence|gate)\b/, { surface: 1.02 }], [/\b(table|desk)\b/, { surface: 0.74 }],
    null,
    [/\blegs? crossed|cross(es|ing)? (his |her |the )?legs\b/, { cross: true }],
    [/\barms? (crossed|folded)|(crosse[sd]|crossing|fold(s|ed|ing)) (his |her |the )?arms\b/, { right: 'crossed', left: 'crossed' }], [/\bhands on (his |her |the )?hips\b/, { right: 'hip', left: 'hip' }], [/\b(a|one) hand on (his |her |the )?hip\b/, { left: 'hip' }],
    [/\bhands in (his |her |the )?pockets\b/, { right: 'pocket', left: 'pocket' }], [/\b(a|one) hand in (his |her |the )?pocket\b/, { left: 'pocket' }], [/\bhands behind( (his|her) back)?\b/, { right: 'behind', left: 'behind' }], [/\bhands (folded|clasped)\b/, { right: 'clasped', left: 'clasped' }],
    [/\bchin (in|on) (a |his |her )?hand\b/, { right: 'chin', nod: 0.08, tilt: -0.12 }], [/\bhand (on|to) (his |her )?(heart|chest)\b/, { right: 'heart' }],
    [/\bread(s|ing)?( (a|the) (book|letter))?\b/, { right: 'read', left: 'readtoo', holds: { right: 'book' }, nod: 0.34, gaze: [0, 0.7] }], [/\bwrit(es|ing)\b/, { right: 'write', left: 'table', holds: { right: 'pen' }, nod: 0.32, lean: 0.2, gaze: [0, 0.8], surface: 0.74 }],
    [/\b(mend|sew|knit)(s|ing)?\b/, { seat: 0.45, right: 'work', left: 'work', weight: 0, curve: 0.1, lean: 0.08, nod: 0.18, gaze: [0, 0.8] }], [/\b(talk|chat|speak)(s|ing)?\b/, { right: 'front', tilt: 0.06, smile: 0.25 }], [/\bwait(s|ing)?\b/, { right: 'clasped', left: 'clasped' }], [/\bwatch(es|ing)?\b/, { nod: 0.04, lean: 0.04 }],
    [/\bdrink(s|ing)?\b/, { right: 'mouth', holds: { right: 'cup' }, nod: -0.06, open: 0.6 }], [/\bpour(s|ing)?\b/, { right: 'front', holds: { right: 'cup' }, nod: 0.25 }], [/\bsweep(s|ing)?\b/, { right: 'broom', left: 'broomtoo', holds: { right: 'broom' }, lean: 0.24, curve: 0.1, nod: 0.22 }],
    [/\bwav(es|ing)\b/, { right: 'wave', smile: 0.4 }], [/\bpoint(s|ing)?\b/, { right: 'point' }], [/\breach(es|ing)? up\b/, { right: 'up', nod: -0.35, weight: 0.6 }], [/\breach(es|ing)?( out)?\b/, { right: 'out', lean: 0.1 }], [/\boffer(s|ing)?\b/, { right: 'out' }],
    [/\blook(s|ing)? up\b/, { nod: -0.35, gaze: [0, -0.5] }], [/\blook(s|ing)? down\b/, { nod: 0.38, gaze: [0, 0.7], open: 0.6 }], [/\blook(s|ing)? (to the |to our )?left\b/, { turn: -0.75, gaze: [-0.4, 0] }], [/\blook(s|ing)? (to the |to our )?right\b/, { turn: 0.75, gaze: [0.4, 0] }], [/\blook(s|ing)? (away|aside)\b/, { turn: 0.9, nod: 0.12, gaze: [0.5, 0.1] }],
    [/\b(tired|weary|exhausted|sleepy)\b/, { curve: 0.22, nod: 0.16, shrug: -0.5, tilt: 0.06, open: 0.45, smile: -0.1, lift: 0.2, drop: 0.1 }], [/\b(sad|unhappy|lonely)\b/, { curve: 0.16, nod: 0.24, shrug: -0.3, open: 0.7, smile: -0.5, lift: 0.5, gaze: [0, 0.6] }],
    [/\b(proud|confident)(ly)?\b/, { curve: -0.12, nod: -0.1, shrug: 0.05, lean: -0.03, smile: 0.2 }], [/\bshy(ly)?\b/, { curve: 0.08, nod: 0.18, tilt: 0.14, shrug: 0.35, smile: 0.25, gaze: [0.3, 0.6] }], [/\b(happy|happily|cheerful(ly)?|laughing|smiling|pleased)\b/, { curve: -0.05, nod: -0.05, smile: 0.7, lift: 0.3 }],
    [/\b(cold|shivering)\b/, { curve: 0.14, shrug: 0.9, nod: 0.1, wide: -0.1 }], [/\b(angry|angrily|cross with)\b/, { lean: 0.06, shrug: 0.3, nod: 0.08, smile: -0.4, lift: -0.8 }], [/\blisten(s|ing)?\b/, { tilt: 0.18, turn: 0.15, lean: 0.05 }], [/\b(thinking|thoughtful(ly)?|wondering)\b/, { tilt: -0.1, nod: -0.08, gaze: [0.5, -0.5] }],
    [/\b(surprised|startled)\b/, { lean: -0.08, shrug: 0.4, lift: 1, smile: 0 }], [/\b(at ease|relaxed|easy)\b/, { weight: 0.85, side: 0.03, curve: 0.05 }], [/\b(stiff(ly)?|upright|straight)\b/, { weight: 0, curve: -0.06, nod: 0 }], [/\bold\b/, { curve: 0.2, nod: -0.1, drop: 0.12 }],
];
const PASSED = new Set('a an the and with in on at of to his her their it is are be by up down while who someone man woman boy girl child person quite very little one hand hands back wall door tree post rail holding holds carrying carries'.split(' '));

/** The posture words say: { pose, read, unread, acts }, `acts` the names of what is done in DOINGS. What nothing here knows is in `unread`; when nothing at all is known it throws. */
export function postureOf(said) {
    let left = ` ${said.toLowerCase().replace(/[^a-z ]+/g, ' ')} `.replace(/ +/g, ' ');
    const pose = { ...STILL, holds: {} }, read = [], acts = [];
    const put = (more) => { for (const [k, v] of Object.entries(more)) pose[k] = k === 'holds' ? { ...pose.holds, ...v } : ADDED.includes(k) ? pose[k] + v : v; };
    for (const m of left.matchAll(/\b(?:holding|carrying|holds|carries|with) (?:a |an |the |his |her )?(?:cup of |glass of )?([a-z]+)\b/g)) if (HOLDABLE[m[1]]) { const what = HOLDABLE[m[1]]; put({ holds: { right: what }, right: CARRIED[what], ...(what === 'book' ? { left: 'readtoo' } : {}) }); read.push(m[0].trim()); }
    const held = { ...pose.holds }, armed = pose.right, other = pose.left;
    const take = (words, does) => { const m = left.match(words); if (!m) return false; put(does); read.push(m[0].trim()); left = left.replace(words, ' '); return true; };
    // (Two things at once are too many for two hands: the pose is that of the first of them there is, and the others are only known.)
    for (const entry of WORDS) if (entry) take(...entry); else for (const [name, doing] of Object.entries(DOINGS)) if (take(saysOf(name), acts.length ? {} : doing.pose)) acts.push(name);
    // (What was said to be in the hand stays there, unless that hand was given something of its own to do.)
    if (held.right && !acts.length && !read.some((r) => /^(read|writ|drink|sweep)/.test(r))) { pose.right = armed; if (other !== 'side') pose.left = other; }
    const unread = left.split(' ').filter((w) => w && !PASSED.has(w) && !HOLDABLE[w]);
    if (!read.length) throw new Error(`no posture is known in '${said}'; try standing, sitting, walking, kneeling, crouching, leaning on or against; reading, writing, drinking, waving, arms crossed, hands on hips; tired, proud, shy, cold, listening`);
    return { pose, read, unread, acts };
}
