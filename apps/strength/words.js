// apps/strength/words.js: a sentence turned into a task. Plain forms, tried one after another; what fits none is refused with
// what can be done instead, never guessed at. Where a part is held and loaded is read by lib/strength itself, which knows the
// part's faces. Politeness, inches, pounds and a wrong letter are lib/kit/plainly.js's.

import { heard, Lost, plainly } from '/lib/kit/plainly.js';
import { SAID } from '/lib/strength/materials.js';
import { amountIn, isWood, materialIn, measuresIn, NOUNS, plain, relative, sawn, SHAPES, shapeIn } from './shapes.js';

export const EXAMPLES = {
    parts: ['a shelf bracket for 20 kg, 3 mm steel', 'a beam 1 m long, 40 by 60 mm, aluminium, for 3 t', 'a leg 1.2 m long, 20 mm across, for 100 kg', 'a lever 120 mm long, 8 mm thick, for 2 kN', 'a plate 300 by 200 mm, 4 mm, aluminium, for 60 kg', 'a shaft 20 mm across for 80 Nm'],
    how: ['held at the bottom', '40 kg down on the top', 'made of aluminium', 'three times over'],
    change: ['make it hold 40 kg', 'make it lighter', 'make it 5 mm thick', 'make it longer', 'with a rib'],
    ask: ['will it hold 40 kg?', 'how thick should it be?', 'would oak be better?', 'where does it give first?', 'how sure is that?', 'how does it swing?', 'does it buckle?', 'how far does it bend?', 'how much can it hold?'],
};
const COUNT = { one: 1, twice: 2, two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8, ten: 10 };
const HOLDS = /\b(?:held|fixed|clamped|bolted|screwed|welded|glued|resting|standing|supported|mounted|attached)\b|^(?:it |also |and )*(?:hold|fix|clamp|bolt|screw|weld|glue|rests?|stands?)\b/;
const BEAR = '(?:hold|bear|carry|take|stand|support|survive|withstand)';
/** One letter off these is that word (lib/kit/plainly.js). */
const KNOWN = [...Object.values(EXAMPLES).flat(), ...SAID.map(([s]) => s), 'shelf shelves bracket brackets beam post column pillar plate panel board plank lever shaft axle pipe tube square round thicker thinner longer shorter wider narrower higher taller deeper stronger lighter heavier hollow solid strong enough weight weigh thickness length width height depth diameter material wooden'];

/** Somebody or something whose weight is known well enough: { text, took }. */
const HEAVY = [[/\b(?:(\d+) )?(?:an? |one )?(?:grown |heavy |fat )?(?:person|people|persons|man|men|woman|women|adults?|human|someone|somebody|guys?)\b/, 100, 'A person'], [/\b(?:(\d+) )?(?:an? |one )?(?:child|children|kids?|toddlers?)\b/, 35, 'A child'], [/\b(?:(\d+) )?(?:an? |one )?cars?\b/, 2000, 'A car']];
function weighed(t) {
    if (/\b(?:for|hold|bear|carry|take|support|stand) me\b|\bmy weight\b|\bif i (?:sit|stand|step|climb|lean)\b/.test(t)) throw new Error('How heavy are you? Say it with the weight, as "will it hold 80 kg?"');
    for (const [re, kg, who] of HEAVY) { const m = !amountIn(t) && re.exec(t); if (m && new RegExp(`\\b(?:for|under|with|${BEAR.slice(3, -1)}|if|on it)\\b`).test(t)) return { text: `${t.slice(0, m.index)}${kg * Number(m[1] || 1)} kg${t.slice(m.index + m[0].length)}`, took: `${who} is taken as ${kg} kg.` }; }
    return { text: t, took: '' };
}
/** The sentence as the forms below take it: { text, took }. */
export function normal(sentence) {
    const s = sawn(plain(plainly(sentence))), w = weighed(s.text);
    return { text: w.text, took: [s.took, w.took].filter(Boolean).join(' ') };
}

/**
 * What a sentence asks for: { do: 'part' | 'hold' | 'lighter' | 'load' | 'try' | 'measures' | 'material' | 'target' | 'how' | 'settle' |
 * 'ring' | 'ask' | 'advise' | 'compare' | 'unit' | 'undo' | 'redo' | 'yes' | 'stop', ... }, with `took`, what was taken for
 * granted. `now` is the state that stands there, or null.
 */
export function understand(sentence, now) {
    let mean = '';
    const { got, took } = heard(sentence, (text) => { const n = normal(text); mean = n.took; return tasked(n.text, now, sentence); }, { known: KNOWN }), all = [took, mean].filter(Boolean).join(' ');
    return all ? { ...got, took: all } : got;
}
/** "How thick should it be": the measure that is asked for, 'any' for "how big", or null. */
function wanted(q) {
    const m = /\b(?:how (thick|wide|high|tall|deep|big|large|strong|heavy)|(?:what|which) (thickness|width|height|depth|diameter|size))\b.*\b(?:should|must|ought|does|do|would|has|need)\b.*\b(?:be|have|need|needed|needs|use|take)\b/.exec(q);
    return !m ? null : m[1] ? (/^(?:big|large|strong|heavy)$/.test(m[1]) ? 'any' : m[1]) : NOUNS[m[2]] || 'any';
}
function tasked(t, now, sentence) {
    const said = t.replace(/\?+$/, ''), lost = (hint) => new Lost(sentence, hint || hintFor(said, now));
    // 'what if it were aluminium?' is the change itself: it can be undone.
    const wonder = /^(?:(?:and )?(?:what|how) (?:if|about)|and if)(?: (?:it|this|that|i|we))?(?: (?:were|was|is|had to|has to|had|has|made))?(?: (?:made|it))?(?: (?:of|from|in|out of))? (.+)$/.exec(said), q = wonder ? wonder[1] : said, amount = amountIn(q);
    if (wonder && now && amount && !/\b(?:on|at|to|along|about) /.test(q.slice(amount.at))) return { do: 'try', amount };
    if (/^undo\b/.test(t)) return { do: 'undo' };
    if (/^redo\b/.test(t)) return { do: 'redo' };
    if (/^(?:stop|give up|cancel)$/.test(t)) return { do: 'stop' };
    if (/^(?:yes|ok|okay|sure|do (?:it|that|so)|make it so|go ahead|take (?:it|that))$/.test(q)) return { do: 'yes' };

    // A question about a part that is not there yet: "how much can a 2x4 hold", "will a shelf 1 m long hold 50 kg".
    const about = /^(?:will|can|could|would|does|do|is|are|how .+? (?:will|can|could|would|should|does|do|must|is)|(?:what|which) (?:thickness|size|width|height|diameter) (?:should|must|does|would)) (?:an? |one )(.+)$/.exec(q), other = about && shapeIn(about[1]);
    if (other) return { do: 'part', part: other, then: wanted(q) ? { do: 'advise', of: wanted(q) } : /^how (?:much|many|strong)/.test(q) && !amount ? { do: 'ask', about: 'safety' } : null };

    // A new part: "a ...", or a shape's name before anything stands there.
    const wish = q.replace(/^(?:i (?:want|need)|make(?: me)?|give me|design(?: me)?|build(?: me)?|try|take|draw(?: me)?) (?=an? )/, '');
    if (!/^(?:with|without|an? (?:force|weight|load|torque|pressure|push|pull|rib|bit|little)) /.test(`${wish} `) && (/^(?:an?|one) /.test(wish) || (!now && !/^(?:how|what|where|why|will|is|does|can)\b/.test(wish)))) { const part = shapeIn(wish); if (part) return { do: 'part', part }; }
    if (!now) throw /^(?:how|what|where|why|will|is|does|can|make it|undo|yes)\b/.test(q) ? new Error(`There is no part yet. Say one first, as "${EXAMPLES.parts[0]}"`) : lost();

    const { source } = now, shaped = source.kind === 'shape';
    // "Make it square": the same leg of another section.
    const section = /^(?:make it |a? ?)?(square|round)$/.exec(q);
    if (section && shaped && /post$/.test(source.shape)) {
        const { long, wall, across, wide } = source.params, square = section[1] === 'square', side = square ? across || wide : wide || across;
        return { do: 'part', part: { shape: square ? 'square post' : 'post', params: square ? { long, wide: side, deep: side, wall } : { long, across: side, wall }, material: now.material, load: source.load, guessed: [] } };
    }

    const of = wanted(q);
    if (of) return { do: 'advise', of };
    if (/^(?:what|which) (?:material|wood|metal|steel)\b.*\b(?:best|better|should|use)\b/.test(q)) throw lost('Name one to hold against this, as "would oak be better?"');
    const than = /^(?:is|are|would|will|does|do|could|can) (?:it (?:hold|be (?:better|stronger|lighter|enough)|work) (?:in|of|from|out of|with) )?(.+?)(?: (?:be|is|do|hold|work|make it)\b.*| (?:better|stronger|lighter|enough|ok|good).*)?$/.exec(q), one = than && materialIn(than[1]);
    if (one && !amount && !/^(?:it|this|that)\b/.test(than[1])) return { do: 'compare', material: one };

    if (/\b(?:lighter|less (?:weight|material)|save (?:weight|material)|leave (?:something )?out|lighten)\b/.test(q)) return { do: 'lighter' };
    if (amount && new RegExp(`^(?:will|does|can|would|could|is) (?:it|this|that)\\b.*\\b(?:${BEAR}|enough|ok|safe)\\b`).test(q)) return { do: 'try', amount };
    if (amount && new RegExp(`^(?:(?:make|let) it ${BEAR}|(?:it )?(?:must|should|has to|needs to) (?:be able to )?${BEAR}|make it (?:strong enough|safe|stronger) (?:for|to ${BEAR})|${BEAR}|for) `).test(q) && !/\b(?:on|at|to the|along|about) /.test(q.slice(amount.at))) return { do: 'hold', amount };
    if (/^(?:make (?:it|this) (?:hold|strong enough|strong|stronger|safe|safer|sturdier|sturdy|work)|mend it|fix it|reinforce it|strengthen it|what would make it hold|how (?:can|do) (?:i|we) make it (?:hold|stronger))\b/.test(q)) return { do: 'hold' };
    if (/\b(?:how (?:sure|exact|accurate|certain|good)|refine|finer|smaller elements|settled?|is (?:that|this|it) (?:right|sure|true)|trust)\b/.test(q)) return { do: 'settle' };
    if (/\b(?:ring|rings|swing|swings|vibrat\w*|frequenc\w*|shake|shakes|wobbl\w*|hum|resonan\w*|natural)\b/.test(q)) return { do: 'ring' };
    const unit = /\bfile is in (mm|millimet(?:er|re)s|cm|centimet(?:er|re)s|m|met(?:er|re)s|inch(?:es)?|in)\b/.exec(q);
    if (unit) { if (source.kind !== 'mesh') throw new Error('Only a mesh, as from an STL file, does not say what its numbers are'); return { do: 'unit', scale: /^mm|^milli/.test(unit[1]) ? 1 : /^c/.test(unit[1]) ? 10 : /^m/.test(unit[1]) ? 1000 : 25.4, said: `the file is in ${unit[1]}` }; }

    const times = /\b(?:(\d+(?:\.\d+)?)|(one|twice|two|three|four|five|six|eight|ten))(?: times)? over\b|\bsafety(?: factor)?(?: of| is|:)? ?(\d+(?:\.\d+)?)|^twice$/.exec(q);
    if (times && !amount) { const v = Number(times[1] || times[3]) || COUNT[times[2]] || 2; if (!(v >= 1 && v <= 20)) throw new Error('It may be held to between 1 and 20 times over'); return { do: 'target', target: v }; }

    if (/^(?:what|where|why|how|when|which|does|do|is|will|can|could|would|describe)\b/.test(q)) { const topic = aboutOf(q); if (topic) return { do: 'ask', about: topic }; throw lost(); }

    // Longer, 5 cm wider, twice as thick.
    const by = shaped && !amount ? relative(q, source.shape, source.params) : null;
    if (by && by.none) throw new Error(`A ${source.shape} has no such measure; it is ${Object.entries(source.params).filter(([, v]) => v).map(([k, v]) => `${v} mm ${k}`).join(', ')}`);
    if (by) return { do: 'measures', params: { ...source.params, ...by.params }, material: materialIn(q) };
    if (shaped && /^(?:make it )?(?:bigger|larger|smaller)$/.test(q)) { const k = /smaller/.test(q) ? 0.8 : 1.25; return { do: 'measures', params: Object.fromEntries(Object.entries(source.params).map(([n, v]) => [n, +(v * k).toPrecision(3)])), material: null }; }

    // Forms that name a place are read against the part's own faces.
    const material = materialIn(q);
    if (HOLDS.test(q) || (amount && /\b(?:on|at|to|along|about|down|up|push\w*|pull\w*|into|each)\b/.test(q)) || /\b(?:own weight|gravity)\b/.test(q) || /\d ?(?:pa|kpa|mpa|bar|psi|n\/mm2)\b/.test(q)) return { do: 'how', text: q.replace(/^(?:it is |it's |also |and )/, ''), add: /^(?:also|and) /.test(q) };
    if (shaped) {
        const { out, rest } = measuresIn(q, source.shape);
        if (Object.keys(out).length && !/\d/.test(rest)) { const params = { ...source.params, ...out }; if (params.rib === true) params.rib = params.thick; return { do: 'measures', params, material }; }
    } else if (/\d ?(?:mm|cm)\b|\brib\b|\b(?:thicker|thinner|longer|shorter|wider|narrower|higher|taller|deeper)\b/.test(q)) throw new Error('Only a part that was said in words has measures to change; "make it hold ..." thickens this one where it is weakest');
    // Walls of sheet are not made of wood: it is solid then, which the reply says.
    if (material) return shaped && isWood(material) && source.params.wall ? { do: 'measures', params: { ...source.params, wall: 0 }, material, solid: true } : { do: 'material', material };
    if (amount && !/[a-z]/.test(q.replace(amount.text, ' ').replace(/\b(?:now|with|for|under|bearing|load|loaded|it|is|to|be|a|the|weight|of|put|set|bears|carries|holds|change|make|only|instead)\b/g, ' '))) return { do: 'load', amount };
    throw lost();
}
/** What can be done instead, by what the sentence is about. */
function hintFor(q, now) {
    if (/\b(?:hole|drill|cut|notch)\b/.test(q)) return 'Holes are only cut where they save weight: "make it lighter".';
    if (/\b(?:tables?|chairs?|beds?|desks?|stools?|bookcases?|ladders?|roofs?|bridges?|houses?|frames?|sofas?|swings?|bench)\b/.test(q)) return 'One part at a time is worked out here, such as "a wooden table leg 70 cm tall for 50 kg".';
    return now ? `Try "${EXAMPLES.change[0]}" or "${EXAMPLES.ask[3]}".` : `Say a part and its load, as "${EXAMPLES.parts[0]}".`;
}
function aboutOf(q) {
    if (/\b(?:cost|price|expensive|cheap\w*)\b/.test(q)) return 'cost';
    if (/buckl/.test(q)) return 'buckling';
    if (/how (?:far|much).*(?:bend|move|sag|give way|deflect|droop)|bend|sag|droop|move/.test(q)) return 'movement';
    if (/how (?:much|many|heavy an?).*(?:hold|bear|carry|load|take|support)|safety|how strong|\bmost\b|max/.test(q)) return 'safety';
    if (/^(?:is|will|does|can|would) (?:it|this|that)\b.*\b(?:safe|strong|ok|okay|fine|enough|hold|holds|stand|last|break|fail|snap|collapse|work)\b/.test(q)) return 'holds';
    if (/\bmade (?:of|from|out of)\b|\bmaterial\b/.test(q)) return 'material';
    // "How long can it be?" is another question.
    if (/how (?:big|large|long|wide|high|tall|thick|deep)\b|\bsize\b/.test(q)) return /\b(?:can|may|could|should|must|might)\b/.test(q) ? null : 'size';
    if (/heavy|weigh|mass/.test(q)) return 'mass';
    if (/first|weak|break|give|yield|fail|worst|stress/.test(q)) return 'weakest';
    if (/held|loaded|hold it|holds it|faces|understood/.test(q)) return 'how';
    return /^describe|^what (?:is (?:this|it)|was found|did you find)$/.test(q) ? 'all' : null;
}
