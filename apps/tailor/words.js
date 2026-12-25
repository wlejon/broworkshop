// apps/tailor/words.js: a sentence taken apart: which garment, for whom, of what cloth; what is left goes to lib/tailor,
// which knows lengths, sleeves, pockets and the like. What nobody knows is refused with examples, never guessed at.

import { Lost } from '/lib/kit/plainly.js';
import { BLOCKS, MEASURES, sized } from '/lib/tailor/index.js';
import { cm } from '/lib/tailor/curve.js';
import { hours } from '/lib/tailor/guide.js';
import { CLOTHS, COLOURS, mix } from './prints.js';

export const EXAMPLES = {
    make: ['a knee-length half-circle skirt with pockets, in linen, for 68 / 96', 'a blue striped shirt for a man, chest 102, neck 40', 'a gathered dress in viscose, size 40', 'a loose T-shirt for a girl of 6', 'a tote bag 40 cm wide, in red canvas'],
    change: ['make it longer', 'looser', 'add pockets', 'size 42', 'in dark green corduroy', 'gingham', 'waist 72', 'let the side out 1 cm'],
    ask: ['how much cloth does it take?', 'where is it tight?', 'how long does it take to sew?', 'what is there to buy?'],
};
const N = '(\\d+(?:[.,]\\d+)?)', num = (s) => parseFloat(s.replace(',', '.'));
// By the word for it; of two that begin at the same place the longer is meant.
const NOUNS = { 'baby hat': 'baby hat', hat: 'baby hat', 'tote bag': 'tote bag', tote: 'tote bag', bag: 'tote bag', skirt: 'skirt', 't-shirt': 'T-shirt', 't shirt': 'T-shirt', tee: 'T-shirt', shirt: 'shirt', blouse: 'shirt', dress: 'dress', jacket: 'jacket', coat: 'jacket', trousers: 'trousers', pants: 'trousers', shorts: 'trousers', apron: 'apron', cushion: 'cushion', pillow: 'cushion', curtains: 'curtain', curtain: 'curtain' };
const CALLED = { chest: 'chest', bust: 'chest', waist: 'waist', hips: 'hip', hip: 'hip', height: 'height', neck: 'neck', arms: 'arm', arm: 'arm', shoulder: 'shoulder', thigh: 'thigh', knee: 'knee', wrist: 'wrist', head: 'head', 'upper arm': 'upperArm', rise: 'rise', inseam: 'inseam' };
// A child's height by its age.
const TALL = [56, 76, 89, 97, 104, 110, 117, 123, 129, 135, 140, 146, 152];
const YEARS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const PRINTED = [['wide stripes|wide-striped|wide striped|broad stripes', 'wide stripes'], ['cross stripes|cross-striped|stripes across|horizontal stripes', 'cross stripes'], ['pin-?stripes?d?|stripes|striped', 'stripes'], ['gingham', 'gingham'], ['checks|checked|check|tartan|plaid', 'check'], ['(?:polka )?dots|dotted|spotted|spots', 'dots'], ['sprigs|sprigged|flowers|flowered|floral', 'sprigs'], ['plain|without a print|no print', 'plain']];

/** Takes sentences apart one form after another: `take` gives what a form matched and strikes it out. */
class Text {
    constructor(s) { this.s = ` ${s} `; }
    take(form) { const m = new RegExp(`(?<![\\w-])(?:${form})(?![\\w-])`, 'i').exec(this.s); if (m) this.s = `${this.s.slice(0, m.index)} ${this.s.slice(m.index + m[0].length)}`; return m; }
}

function nounIn(text) {
    let best = null;
    for (const [word, block] of Object.entries(NOUNS)) { const m = new RegExp(`(?<![\\w-])${word}(?![\\w-])`, 'i').exec(text); if (m && (!best || m.index < best.at || (m.index === best.at && word.length > best.word.length))) best = { at: m.index, word, block }; }
    return best;
}
/** Measures and who it is, struck out of the text: { kind, size, height, given } or null. */
function person(t, block) {
    const given = {}, out = {};
    let m = t.take('(?:for )?(?:a |my |an? little )?(girl|boy|child|kid|toddler|daughter|son|baby)(?:\'s)?(?:,? (?:of |aged? (?:of )?|who is )?(\\d+|' + YEARS.join('|') + ')(?: years?(?: old)?)?(?! ?cm| ?m\\b| ?/))?');
    if (m) { out.kind = 'child'; const n = m[2] ? Number(m[2]) || YEARS.indexOf(m[2].toLowerCase()) + 1 : null; if (n !== null) { if (n > 12) out.height = n; else out.height = TALL[n]; } else if (/baby/i.test(m[1])) out.height = 68; } else if ((m = t.take('(?:for )?(?:a |my )?(woman|women|lady|her|wife|mother|man|men|him|husband|father)(?:\'s)?'))) out.kind = /^(?:man|men|him|husband|father)$/i.test(m[1]) ? 'man' : 'woman';
    if ((m = t.take(`(?:for |i am |she is |he is )?${N} ?m tall|(?:for |i am |she is |he is )?(\\d)[.,](\\d\\d)(?: m)?(?: tall| high)?(?! ?cm)`))) given.height = Math.round((m[1] ? num(m[1]) : num(`${m[2]}.${m[3]}`)) * 100);
    if ((m = t.take(`${N} ?cm tall`))) given.height = num(m[1]);
    for (const [word, name] of Object.entries(CALLED).sort((a, b) => b[0].length - a[0].length)) if ((m = t.take(`(?:the |my |with (?:a |an )?)?${word}(?: measure)?(?: is| of|:)? ?${N}(?: ?cm)?(?! ?(?:cm )?(?:longer|shorter|deep))`))) given[name] = num(m[1]);
    if ((m = t.take(`(?:for |to )?(?:measures? )?${N} ?/ ?${N}(?: ?/ ?${N})?(?: ?cm)?`))) {
        const v = [m[1], m[2], m[3]].filter(Boolean).map(num), names = v.length === 3 ? ['chest', 'waist', 'hip'] : ['skirt', 'trousers', 'apron'].includes(block) ? ['waist', 'hip'] : ['chest', 'waist'];
        names.forEach((n, i) => { given[n] = v[i]; });
    }
    if ((m = t.take('(?:for |in )?(?:a |an )?(?:size )(\\d+)'))) out.size = Number(m[1]);
    if (Object.keys(given).length) out.given = given;
    return Object.keys(out).length ? out : null;
}
/** The measures for it, from what was said and the body there was. */
export function bodyFor(who, had = null) {
    if (!who) return null;
    const { size, height, given = {} } = who, kind = who.kind || (size ? (size > 66 ? 'child' : had && had.kind !== 'child' ? had.kind : 'woman') : had ? had.kind : 'woman');
    if (size) { if (kind !== 'child' && (size < 30 || size > 66)) throw new Error(`Size ${size} is none of a ${kind}'s: a woman's are 36 to 50, a man's 44 to 60`); const b = sized(kind, size); return { kind, name: b.name, ...b.given, ...given }; }
    // Of the same person what was measured before still holds; given all round, it is somebody else.
    const same = had && had.kind === kind && !height && !(given.waist && (given.hip || given.chest));
    const all = { ...(same ? had.given : {}), ...(height ? { height } : {}), ...given };
    if (kind === 'child' && !all.height && !all.chest) all.height = 116;
    if (kind !== 'child' && !all.chest && !all.waist && !all.hip) { const b = sized(kind, kind === 'man' ? 50 : 40); return { kind, name: b.name, ...b.given, ...all }; }
    return { kind, name: '', ...all };
}
/** Cloth, colour and print, struck out of the text: { cloth, color, called, print } with what was said; `called` is the colour in words. */
function look(t) {
    const out = {}, names = CLOTHS.slice().sort((a, b) => b.length - a.length), more = { cotton: 'cotton poplin', wool: 'wool flannel', poplin: 'cotton poplin', cord: 'corduroy' };
    let m = t.take(names.concat(Object.keys(more)).join('|'));
    if (m) out.cloth = more[m[0].toLowerCase()] || names.find((n) => n === m[0].toLowerCase());
    for (const [form, name] of PRINTED) if ((m = t.take(form))) { out.print = name; break; }
    if ((m = t.take(`(light |pale |dark |deep )?(${Object.keys(COLOURS).join('|')}|gray)(?: and white)?`))) { const c = COLOURS[m[2].toLowerCase() === 'gray' ? 'grey' : m[2].toLowerCase()]; out.color = !m[1] ? c : /light|pale/i.test(m[1]) ? mix(c, '#f6f2ea', 0.45) : mix(c, '#15171c', 0.4); out.called = `${m[1] || ''}${m[2]}`.toLowerCase(); }
    t.take('(?:that|which) (?:meet|match)(?: at the (?:sides?|seams?))?|matched|cloth|fabric|colou?r|print');
    return Object.keys(out).length ? out : null;
}

const EDGES = { side: 'side', sides: 'side', waist: 'waist', hem: 'hem', armhole: 'armhole', armholes: 'armhole', shoulder: 'shoulder', shoulders: 'shoulder', inseam: 'inseam', middle: 'middle', neckline: 'neck', neck: 'neck' };
/**
 * What a sentence asks for: { do: 'undo' | 'redo' | 'ask' | 'drafted' }, { do: 'pull', edge, piece, by }, or { do: 'make' |
 * 'change', block, who, look, rest }, where `rest` are words for lib/tailor. `has`: whether there is a garment, and which.
 */
export function understand(sentence, has = null) {
    const text = String(sentence).trim().replace(/\s+/g, ' ').replace(/^please /i, ''), bare = text.replace(/[.!]+$/, '');
    if (!bare) throw new Error('Nothing was said');
    if (/^(?:undo|go back|back)$/i.test(bare)) return { do: 'undo' };
    if (/^redo$/i.test(bare)) return { do: 'redo' };
    if (/\?$/.test(text) || /^(?:how|what|which|where|is|are|does|do|why|describe)\b/i.test(bare)) return { do: 'ask' };
    if (/^(?:as (?:it was )?drafted|take back (?:all )?(?:moves|pulls)|straighten it)$/i.test(bare)) return { do: 'drafted' };
    let m = new RegExp(`^(let out|let|take in|take|widen|narrow) (?:the )?(?:(front|back) )?(${Object.keys(EDGES).join('|')})(?: seams?)?(?: (?:of|on) the (front|back))?(?: (in|out))?(?: by)? ${N} ?cm(?: (in|out))?$`, 'i').exec(bare);
    if (m && has) {
        const inn = /in|narrow/i.test(`${m[1].replace(/^let$|^take$/i, '')} ${m[5] || ''} ${m[7] || ''}`) && !/widen/i.test(m[1]);
        return { do: 'pull', edge: EDGES[m[3].toLowerCase()], piece: (m[2] || m[4] || 'front').toLowerCase(), by: num(m[6]) * (inn ? -1 : 1) };
    }
    const noun = nounIn(bare), fresh = noun && (!has || /^(?:i(?: would|'d)? (?:want|like|need) |make (?:me |us )?|sew (?:me )?|draw (?:me )?|design (?:me )?)?(?:an?|new|some|two|one)\b/i.test(bare) || (noun.block !== has && !/\bthe\b/i.test(bare)));
    const t = new Text(bare);
    if (fresh) t.take('i(?: would|\'d)? (?:want|like|need)|make (?:me|us)?|sew(?: me)?|draw(?: me)?|design(?: me)?|new|some|two');
    if (noun && (fresh || noun.block === has)) t.take(noun.word);
    if (/^shorts$/i.test(noun?.word || '')) t.s += ' shorts ';
    const block = fresh ? noun.block : has, bib = t.take('with (?:a )?bib') ? { bib: true } : null, who = person(t, block), wears = look(t);
    if (block === 'jacket') t.take('lined');
    if (!block) throw new Error(`Which garment is it to be? There are ${Object.keys(BLOCKS).join(', ')}`);
    const rest = t.s.replace(/ (?:in|for|with|of|to|as)(?= *(?:[,.]|$))/gi, ' ').replace(/\s*,(?:\s*,)*\s*/g, ', ').replace(/^[ ,]+|[ ,]+$/g, '').replace(/\s+/g, ' ');
    return { do: fresh ? 'make' : 'change', block, who, look: wears, options: bib, rest };
}

// ---- Questions ----

const listed = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || '');
/** The answer to a question about a garment; `worn` is the report of how it hangs, once there is one. */
export function answer(question, g, worn = null) {
    const q = question.toLowerCase().replace(/[?.!]+$/, '').trim();
    if (!g) return 'There is no garment yet.';
    if (/how much|metres?|meters?|cloth|fabric/.test(q) && !/buy|shop/.test(q)) return `${(g.lay.buy / 100).toFixed(1)} m of ${g.pattern.fabric.name}, ${cm(g.lay.fabric.width)} cm wide; the pieces cover ${Math.round(g.lay.used * 100)} % of it.${Object.entries(g.lays).filter(([n, l]) => n !== 'main' && l.buy).map(([n, l]) => ` And ${(l.buy / 100).toFixed(1)} m of ${n}.`).join('')}`;
    if (/buy|shop|\bneed\b|needle|thread|material/.test(q)) return `To buy: ${listed(g.shopping)}.`;
    if (/how long|time|hours|minutes/.test(q)) return `Cutting out takes about ${hours(g.time.cutting)}, sewing ${hours(g.time.sewing)}.`;
    if (/tight|pull|strain|sag|fit|hang|sit/.test(q)) { if (!g.body) return 'It is worn by nobody.'; const room = g.pattern.girths.map((k) => `${k.where} ${cm(k.garment - k.body)} cm`), words = worn ? worn.words : null; return `${words === null ? 'It is still being hung on the figure.' : words.length ? words.map((s) => `${s}.`).join('\n') : 'On the figure it neither pulls nor sags.'}\nRoom: ${listed(room)}.`; }
    if (/wrong|fault|problem|check|right|ok\b/.test(q)) return g.problems.length ? g.problems.map((s, i) => `${i + 1}. ${s}.`).join('\n') : 'The seams match, it goes on, there is room to move, and every step can be reached.';
    if (/measure|for whom|who|size/.test(q)) return g.body ? `For ${{ woman: 'a woman', man: 'a man', child: 'a child' }[g.body.kind]}: ${Object.keys(MEASURES).filter((n) => ['height', 'chest', 'waist', 'hip'].includes(n) || g.body.from[n] === 'given').map((n) => `${n} ${cm(g.body[n])}${g.body.from[n] === 'given' ? '' : ' (worked out)'}`).join(', ')} cm.` : 'It is made for no body.';
    const step = g.pattern.steps.findIndex((s) => q.includes(s.id) || q.includes(s.id.replace(/s$/, '')));
    if (step >= 0) return `Step ${step + 1}: ${g.pattern.steps[step].text}`;
    if (/pieces?|parts?/.test(q)) return `${g.pattern.real.length} pieces: ${listed(g.pattern.real.map((p) => p.name))}.`;
    if (/^(?:describe|what (?:is (?:it|this|that)|have i|do i have|does it look like))\b/.test(q)) return g.summary;
    throw new Lost(question, 'Ask how much cloth it takes, where it is tight, how long it is, or what there is to buy');
}
