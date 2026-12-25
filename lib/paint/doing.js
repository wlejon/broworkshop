// doing.js — what people do, by the verb: how a body is when it does it, and what else there is when it is done.
//
//   postureOf('digging in the garden').acts                  // ['dig']: DOINGS.dig bends the body and puts a spade in its hands
//   addDoing('fan', { words: 'fan(s|ning)?', pose: { right: 'heart', nod: -0.05 } });      // another verb, for every sentence from then on
//
// `pose` holds the numbers and words of posture.js. The rest is for scene.js: `ahead` metres before them stands the thing the sentence names, or
// `needs`; `under` it is what they are on, `behind` it comes after them, `beside` it goes with them, and `high` is how far it is off the ground;
// `up` is how far they are off it themselves. Whoever's pose has a `seat` is given something to sit on. `pair` is how two do it together: at a
// 'board' between them, or by the hands ('shake', 'dance'), or 'hug'.
import { ARM_WORDS } from '/lib/paint/arms.js';

const hold = (what, right, more = {}) => ({ holds: { right: what }, right, ...more }), SAT = { seat: 0.45, weight: 0 }, DOWN = { nod: 0.24, gaze: [0, 0.7] };
export const DOINGS = {
    // ── moving things ──
    push: { words: 'push(es|ing)?|wheel(s|ing)', pose: { lean: 0.34, stride: 1.5, swing: 0, weight: 0, right: 'push', left: 'push' }, ahead: 1 }, pull: { words: 'pull(s|ing)?|drag(s|ging)?|haul(s|ing)?|tow(s|ing)?', pose: { lean: 0.26, stride: 1.4, swing: 0, weight: 0, right: 'trail', left: 'side' }, behind: 1.3 },
    lift: { words: 'lift(s|ing)?|pick(s|ing)? up', pose: { lean: 0.62, drop: 0.7, wide: 0.5, weight: 0, right: 'low', left: 'low', ...DOWN }, ahead: 0.5 }, lead: { words: 'lead(s|ing)?', pose: { stride: 1.4, swing: 0.6, weight: 0, left: 'front' }, beside: 0.9 },
    throw: { words: 'throw(s|ing)?|toss(es|ing)?', pose: { ...hold('ball', 'throw'), left: 'out', stride: 1.4, lead: 1, lean: -0.08, twist: -0.3 } }, catch: { words: 'catch(es|ing)?', pose: { right: 'out', left: 'out', wide: 0.5, lean: 0.12, drop: 0.3 }, needs: 'ball', ahead: 0.8, high: 1.2 }, kick: { words: 'kick(s|ing)?', pose: { stride: 1.5, kick: 0.5, swing: 2, weight: 0, lean: -0.06 }, needs: 'ball', ahead: 0.8 },
    gather: { words: 'pick(s|ing)? (some |the |wild )?(flowers|berries|mushrooms|shells)|gather(s|ing)? (some |the |wild )?(flowers|berries|mushrooms|shells|wood|sticks)', pose: { lean: 0.7, right: 'low', left: 'knee', drop: 0.6, weight: 0, ...DOWN } }, reach: { words: 'pick(s|ing)?|gather(s|ing)?|hang(s|ing)?( out)?', pose: { right: 'up', left: 'front', nod: -0.25, weight: 0.5 } },
    // ── the ground ──
    dig: { words: 'dig(s|ging)?|shovel(s|ling|ing)?', pose: { ...hold('spade', 'broom'), left: 'broomtoo', lean: 0.32, curve: 0.14, stride: 0.7, weight: 0, ...DOWN } }, rake: { words: 'rak(es|ing)', pose: { ...hold('rake', 'broom'), left: 'broomtoo', lean: 0.2, curve: 0.1, stride: 0.6, ...DOWN } }, plant: { words: 'plant(s|ing)?|weed(s|ing)?', pose: { kneel: true, weight: 0, lean: 0.55, right: 'low', left: 'low', ...DOWN }, needs: 'flowerpot', ahead: 0.75 },
    water: { words: 'water(s|ing)', pose: { ...hold('bucket', 'front'), left: 'side', lean: 0.16, ...DOWN } }, chop: { words: 'chop(s|ping)?|split(s|ting)?', pose: { ...hold('axe', 'overhead'), left: 'overhead', wide: 0.6, weight: 0, lean: -0.05, nod: 0.12 }, needs: 'stump', ahead: 1 }, scythe: { words: 'mow(s|ing)?|reap(s|ing)?|harvest(s|ing)?', pose: { ...hold('rake', 'broom'), left: 'broomtoo', lean: 0.24, twist: 0.35, wide: 0.5, ...DOWN } },
    feed: { words: 'feed(s|ing)?', pose: { right: 'scatter', left: 'side', lean: 0.16, curve: 0.08, smile: 0.2, ...DOWN }, feeds: true }, stroke: { words: 'strok(es|ing)|pat(s|ting)?|brush(es|ing)?|groom(s|ing)?|milk(s|ing)?', pose: { right: 'scatter', left: 'side', lean: 0.34, smile: 0.35, ...DOWN }, beside: 0.8 },
    // ── on and in things ──
    ride: { words: 'rid(es|ing)|cycl(es|ing)', pose: { seat: 0.62, astride: 1, weight: 0, right: 'reins', left: 'reins', nod: 0.06 }, needs: 'horse', under: true }, row: { words: 'row(s|ing)?|paddl(es|ing)|sail(s|ing)?', pose: { seat: 0.36, lean: 0.24, curve: 0.08, weight: 0, right: 'pushlow', left: 'pushlow' }, needs: 'boat', under: true }, swing: { words: 'swing(s|ing)?', pose: { ...SAT, right: 'reins', left: 'reins', lean: -0.16, smile: 0.4 }, needs: 'swing', under: true },
    climb: { words: 'climb(s|ing)?', pose: { stride: 0.9, kick: 1.5, weight: 0, right: 'overhead', left: 'overhead', nod: -0.25 }, needs: 'ladder', climbs: true }, sleep: { words: 'a?sleep(s|ing)?|doz(es|ing)|naps?|napping|nod(s|ding)? off', pose: { ...SAT, right: 'lap', left: 'lap', curve: 0.24, nod: 0.4, tilt: 0.2, open: 0, smile: 0.05, gaze: [0, 1] } }, rest: { words: 'rest(s|ing)?', pose: { ...SAT, right: 'lap', left: 'lap', curve: 0.12 } }, jump: { words: 'jump(s|ing)?|leap(s|ing)?|skip(s|ping)?', pose: { stride: 1.5, kick: 1, weight: 0, right: 'up', left: 'wave', smile: 0.6 }, up: 0.22 },
    // ── making ──
    cook: { words: 'cook(s|ing)?|stir(s|ring)?|bak(es|ing)', pose: { ...hold('spoon', 'front'), left: 'hip', lean: 0.12, ...DOWN }, needs: 'stove', ahead: 0.72 }, eat: { words: 'eat(s|ing)?|din(es|ing)', pose: { ...SAT, ...hold('spoon', 'mouth'), left: 'lap', nod: 0.12 } }, wash: { words: 'wash(es|ing)?|scrub(s|bing)?', pose: { lean: 0.55, right: 'low', left: 'low', weight: 0, ...DOWN }, needs: 'bucket', ahead: 0.62 }, build: { words: 'build(s|ing)?|hammer(s|ing)?|saw(s|ing)|carv(es|ing)|mak(es|ing)|works?|working|repair(s|ing)?|fix(es|ing)?', pose: { ...hold('hammer', 'front'), left: 'front', lean: 0.16, ...DOWN } },
    paint: { words: 'paint(s|ing)?|draw(s|ing)?|sketch(es|ing)?', pose: { ...hold('pen', 'out'), left: 'side', tilt: 0.08, nod: 0.05 }, needs: 'easel', ahead: 0.85 }, spin: { words: 'spin(s|ning)?', pose: { ...SAT, right: 'work', left: 'front', nod: 0.18 }, needs: 'spinningwheel', ahead: 0.75 },
    fish: { words: 'fish(es|ing)?|angl(es|ing)', pose: { ...hold('rod', 'front'), left: 'side', weight: 0.5 } }, buy: { words: 'buy(s|ing)?|shop(s|ping)', pose: { ...hold('basket', 'carry') } }, sell: { words: 'sell(s|ing)?', pose: { right: 'out', smile: 0.3 } },
    // ── music and play ──
    violin: { words: '(?:play(?:s|ing)? )?(?:(?:the|a|an|his|her) )?(?:violins?|fiddles?|fiddling)', pose: { holds: { right: 'bow', left: 'violin' }, right: 'bow', left: 'fiddle', tilt: 0.2, turn: 0.2, nod: 0.08 } }, guitar: { words: '(?:play(?:s|ing)? )?(?:(?:the|a|an|his|her) )?guitars?', pose: { ...SAT, holds: { left: 'guitar' }, right: 'strum', left: 'neck', nod: 0.14 } }, flute: { words: '(?:play(?:s|ing)? )?(?:(?:the|a|an|his|her) )?(?:flutes?|pipes?|whistles?)', pose: { ...hold('flute', 'pipe'), left: 'pipe', tilt: 0.1 } },
    accordion: { words: '(?:play(?:s|ing)? )?(?:(?:the|a|an|his|her) )?(?:accordions?|concertinas?)', pose: { holds: { right: 'accordion' }, right: 'box', left: 'box', smile: 0.3 } }, piano: { words: '(?:play(?:s|ing)? )?(?:(?:the|a|an|his|her) )?pianos?', pose: { ...SAT, right: 'table', left: 'table', surface: 0.76, nod: 0.14 }, needs: 'piano', ahead: 0.75 }, drum: { words: '(?:play(?:s|ing)? |beat(?:s|ing)? )?(?:(?:the|a|an|his|her) )?drums?', pose: { ...SAT, right: 'work', left: 'work' }, needs: 'drum', ahead: 0.45 },
    sing: { words: 'sing(s|ing)?', pose: { right: 'heart', nod: -0.12, speak: 0.9, smile: 0.2 } }, pray: { words: 'pray(s|ing)?', pose: { right: 'clasped', left: 'clasped', nod: 0.3, open: 0.1 } }, kite: { words: 'fl(?:y|ies|ying) (?:a |the |his |her )?kites?', pose: { right: 'up', left: 'front', nod: -0.35, gaze: [0, -0.6] }, needs: 'kite', ahead: 1.5, high: 2.7 },
    // ── two together ──
    chess: { words: '(?:play(?:s|ing)? )?(?:a game of )?(?:chess|draughts|checkers|cards|dominoes)', pose: { ...SAT, right: 'lap', left: 'lap', surface: 0.74, lean: 0.16, ...DOWN }, pair: 'board' }, shake: { words: '(?:shak(?:es?|ing) hands|handshake|greet(?:s|ing)?|meet(?:s|ing)?)', pose: { smile: 0.35 }, pair: 'shake' }, dance: { words: 'danc(es?|ing)|waltz(es|ing)?', pose: { stride: 0.8, kick: 0.6, side: 0.05, smile: 0.5, weight: 0, right: 'up', left: 'wave' }, pair: 'dance' }, hug: { words: 'hug(s|ging)?|embrac(es?|ing)|cuddl(es?|ing)', pose: { smile: 0.5, open: 0.4, lean: 0.05, right: 'hug', left: 'hug' }, pair: 'hug' },
    play: { words: 'play(s|ing)?( (ball|catch|games?|a game))?', pose: { ...hold('ball', 'throw'), left: 'out', stride: 1.2, smile: 0.5 } }, help: { words: 'help(s|ing)?', pose: { right: 'front', left: 'front', lean: 0.12, smile: 0.2 } }, call: { words: 'call(s|ing)?|shout(s|ing)?', pose: { right: 'mouth', nod: -0.1, speak: 1 } },
};
const patterns = new Map();
/** The words of a verb, as a pattern. */
export const saysOf = (name) => { if (!patterns.has(name)) patterns.set(name, new RegExp(`\\b(?:${DOINGS[name].words})\\b`)); return patterns.get(name); };
/** Another verb, or another way of an old one: { words, pose, needs, ahead, behind, beside, under, high, up, pair }. */
export function addDoing(name, doing) {
    if (!doing?.words || !doing.pose) throw new TypeError(`'${name}' needs its words, a pattern, and its pose`);
    for (const side of ['right', 'left']) if (typeof doing.pose[side] === 'string' && !ARM_WORDS.includes(doing.pose[side])) throw new TypeError(`'${name}': an arm does not do '${doing.pose[side]}'; there are ${ARM_WORDS.join(', ')}`);
    patterns.delete(name);
    DOINGS[name] = doing;
}
