// apps/strength/words.js: a sentence turned into a task. Plain forms, tried one after another; what fits none is refused with
// examples, never guessed at. Where a part is held and loaded is read by lib/strength itself, which knows the part's faces.

import { amountIn, materialIn, measuresIn, plain, SHAPES, shapeIn } from './shapes.js';

export const EXAMPLES = {
    parts: ['a shelf bracket for 20 kg, 3 mm steel', 'a beam 1 m long, 40 by 60 mm, aluminium, for 3 t', 'a leg 1.2 m long, 20 mm across, for 100 kg', 'a lever 120 mm long, 8 mm thick, for 2 kN', 'a plate 300 by 200 mm, 4 mm, aluminium, for 60 kg', 'a shaft 20 mm across for 80 Nm'],
    how: ['held at the bottom', '40 kg down on the top', 'made of aluminium', 'three times over'],
    change: ['make it hold 40 kg', 'make it lighter', 'make it 5 mm thick', 'with a rib'],
    ask: ['will it hold 40 kg?', 'where does it give first?', 'how sure is that?', 'how does it swing?', 'does it buckle?', 'how far does it bend?', 'how much can it hold?'],
};
const COUNT = { one: 1, twice: 2, two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8, ten: 10 };
const HOLDS = /\b(?:held|fixed|clamped|bolted|screwed|welded|glued|resting|standing|supported|mounted|attached)\b|^(?:it |also |and )*(?:hold|fix|clamp|bolt|screw|weld|glue|rests?|stands?)\b/;

/**
 * What a sentence asks for: { do: 'part' | 'hold' | 'lighter' | 'load' | 'try' | 'measures' | 'material' | 'target' | 'how' | 'settle' |
 * 'ring' | 'ask' | 'unit' | 'undo' | 'redo' | 'stop', ... }. `now` is the state that stands there, or null.
 */
export function understand(sentence, now) {
    const t = plain(sentence).replace(/[.!]+$/, '').replace(/^(?:please|now|and now|ok|then) /, ''), said = t.replace(/\?+$/, '');
    // 'what if it were aluminium?' is the change itself: it can be undone.
    const wonder = /^(?:(?:and )?(?:what|how) (?:if|about)|and if)(?: (?:it|this|that|i|we))?(?: (?:were|was|is|had to|has to|had|has|made))?(?: (?:made|it))?(?: (?:of|from|in|out of))? (.+)$/.exec(said), q = wonder ? wonder[1] : said, amount = amountIn(q);
    if (wonder && now && amount && !/\b(?:on|at|to|along|about) /.test(q.slice(amount.at))) return { do: 'try', amount };
    if (/^undo\b/.test(t)) return { do: 'undo' };
    if (/^redo\b/.test(t)) return { do: 'redo' };
    if (/^(?:stop|give up|cancel)$/.test(t)) return { do: 'stop' };

    // A new part: "a ...", or a shape's name before anything stands there.
    const wish = q.replace(/^(?:i (?:want|need)|make(?: me)?|give me|design(?: me)?|build(?: me)?|try|take|draw(?: me)?) (?=an? )/, '');
    if (!/^(?:with|without|an? (?:force|weight|load|torque|pressure|push|pull|rib)) /.test(`${wish} `) && (/^(?:an?|one) /.test(wish) || !now)) { const part = shapeIn(wish); if (part) return { do: 'part', part }; }
    if (!now) throw new Error(`There is no part yet. Say one, as "${EXAMPLES.parts[0]}"`);

    if (/\b(?:lighter|less (?:weight|material)|save (?:weight|material)|leave (?:something )?out|lighten)\b/.test(q)) return { do: 'lighter' };
    if (amount && /^(?:will|does|can|would|could) (?:it|this|that)\b.*\b(?:hold|bear|carry|take|stand|survive)/.test(q)) return { do: 'try', amount };
    if (amount && /^(?:(?:make|let) it (?:hold|bear|carry|take|stand)|(?:it )?(?:must|should|has to|needs to) (?:hold|bear|carry|take|stand)|(?:hold|bear|carry|for)) /.test(q) && !/\b(?:on|at|to the|along|about) /.test(q.slice(amount.at))) return { do: 'hold', amount };
    if (/^(?:make it (?:hold|strong enough|stronger|safe)|mend it|strengthen it|what would make it hold)\b/.test(q)) return { do: 'hold' };
    if (/\b(?:how (?:sure|exact|certain|good)|refine|finer|smaller elements|settled?|is (?:that|this|it) (?:right|sure|true)|trust)\b/.test(q)) return { do: 'settle' };
    if (/\b(?:ring|rings|swing|swings|vibrat\w*|frequenc\w*|shake|shakes|hum|resonan\w*|natural)\b/.test(q)) return { do: 'ring' };
    const unit = /\bfile is in (mm|millimet(?:er|re)s|cm|centimet(?:er|re)s|m|met(?:er|re)s|inch(?:es)?|in)\b/.exec(q);
    if (unit) { if (now.source.kind !== 'mesh') throw new Error('Only a mesh, as from an STL file, does not say what its numbers are'); return { do: 'unit', scale: /^mm|^milli/.test(unit[1]) ? 1 : /^c/.test(unit[1]) ? 10 : /^m/.test(unit[1]) ? 1000 : 25.4, said: `the file is in ${unit[1]}` }; }

    const times = /\b(?:(\d+(?:\.\d+)?)|(one|twice|two|three|four|five|six|eight|ten))(?: times)? over\b|\bsafety(?: factor)?(?: of| is|:)? ?(\d+(?:\.\d+)?)|^twice$/.exec(q);
    if (times && !amount) { const v = Number(times[1] || times[3]) || COUNT[times[2]] || 2; if (!(v >= 1 && v <= 20)) throw new Error('It may be held to between 1 and 20 times over'); return { do: 'target', target: v }; }

    if (/^(?:what|where|why|how|when|which|does|do|is|will|can|describe)\b/.test(q)) { const about = aboutOf(q); if (about) return { do: 'ask', about }; throw lost(); }

    // Forms that name a place are read against the part's own faces.
    const material = materialIn(q);
    if (HOLDS.test(q) || (amount && /\b(?:on|at|to|along|about|down|up|push\w*|pull\w*|into|each)\b/.test(q)) || /\b(?:own weight|gravity)\b/.test(q) || /\d ?(?:pa|kpa|mpa|bar|psi|n\/mm2)\b/.test(q)) return { do: 'how', text: q.replace(/^(?:it is |it's |also |and )/, ''), add: /^(?:also|and) /.test(q) };
    if (now.source.kind === 'shape') {
        const { out, rest } = measuresIn(q, now.source.shape);
        if (/\bthicker\b/.test(q) && !Object.keys(out).length) { const [g] = SHAPES[now.source.shape].grow, [v] = g.values(now.source.params); if (v) return { do: 'measures', params: g.change(now.source.params, v), material }; }
        if (Object.keys(out).length && !/\d/.test(rest)) { const params = { ...now.source.params, ...out }; if (params.rib === true) params.rib = params.thick; return { do: 'measures', params, material }; }
    } else if (/\d ?(?:mm|cm)\b|\brib\b|\bthicker\b/.test(q)) throw new Error('Only a part that was said in words has measures to change; "make it hold ..." thickens this one where it is weakest');
    if (material) return { do: 'material', material };
    if (amount) return { do: 'load', amount };
    throw lost();
}
const lost = () => new Error(`Not understood. Try "${EXAMPLES.change[0]}" or "${EXAMPLES.ask[1]}"`);
function aboutOf(q) {
    if (/buckl/.test(q)) return 'buckling';
    if (/how (?:far|much).*(?:bend|move|sag|give way|deflect)|bend|sag|move/.test(q)) return 'movement';
    if (/how (?:much|many|heavy a).*(?:hold|bear|carry|load|take)|safety|how strong|\bmost\b/.test(q)) return 'safety';
    if (/^(?:is|will|does|can|would) (?:it|this|that)\b.*\b(?:safe|strong|ok|fine|enough|hold|holds|stand|last)\b/.test(q)) return 'holds';
    if (/\bmade (?:of|from|out of)\b|\bmaterial\b/.test(q)) return 'material';
    if (/how (?:big|large|long|wide|high|tall|thick|deep)\b|\bsize\b/.test(q)) return 'size';
    if (/heavy|weigh|mass/.test(q)) return 'mass';
    if (/first|weak|break|give|yield|fail|worst|stress/.test(q)) return 'weakest';
    if (/held|loaded|hold it|holds it|faces|understood/.test(q)) return 'how';
    return /^describe|^what (?:is (?:this|it)|was found|did you find)$/.test(q) ? 'all' : null;
}
