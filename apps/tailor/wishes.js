// apps/tailor/wishes.js: what one says without knowing the trade ("add pockets", "make it longer", "size 12", "jeans")
// put into the words that words.js and lib/tailor take, with what was taken for granted; and what there is none of here.

import { heard, metric, numbered } from '/lib/kit/plainly.js';
import { cm } from '/lib/tailor/curve.js';
import { hours } from '/lib/tailor/guide.js';

const N = '(\\d+(?:[.,]\\d+)?)', num = (s) => parseFloat(s.replace(',', '.')), capital = (s) => s[0].toUpperCase() + s.slice(1);
const ALOT = '(?:much|a lot|far|way) ', ABIT = '(?:a (?:little |tiny )?bit|slightly|a little|somewhat|bit) ';
/** By how much where only the way was said: a little, plainly, a lot. */
const amount = (how, plain) => (new RegExp(`^${ALOT}$`, 'i').test(how || '') ? plain * 2 : new RegExp(`^${ABIT}$`, 'i').test(how || '') ? plain / 2 : plain);
const HOW = `(${ALOT}|${ABIT}|even |still )?`;

/** Names of clothes that are one of the patterns, cut or clothed in a certain way. */
const KNOWN_AS = [
    ['(?:a pair of )?(?:blue )?jeans', 'trousers in denim', /denim/], ['(?:a pair of )?chinos|(?:a pair of )?khakis', 'trousers in twill', /twill/], ['(?:a pair of )?slacks|(?:a pair of )?pantaloons', 'trousers'],
    ['(?:pyjama|pajama|jogging|sweat) ?(?:bottoms|trousers|pants)|joggers|leggings', 'close trousers, elastic waist'], ['tank ?top|singlet', 'T-shirt without sleeves'], ['ball ?gown|evening (?:gown|dress)|wedding dress', 'dress, ankle length'],
    ['gown|frock|sun ?dress', 'dress'], ['tee ?shirt|tshirt', 'T-shirt'], ['(?:shopping|shoulder) bag', 'tote bag'], ['blazer', 'jacket'], ['drapes', 'curtains'], ['pinafore|pinny', 'apron with bib'], ['beanie', 'baby hat'],
];
/** What there is none of, with what comes nearest. */
const CANNOT = [
    [/\bhood(?:ie|y|ies|s|ed)?\b/i, 'There is no pattern for a hood; a “jacket in sweatshirt” comes nearest'],
    [/\b(?:jumper|sweater|pullover|cardigan|jersey top)\b/i, 'There is no knitted wear; a “T-shirt with long sleeves in sweatshirt” comes nearest'],
    [/\b(?:sock|glove|mitten|scarf|shawl|tie|bow ?tie|hat|cap|belt|shoe|slipper|veil)s?\b/i, 'There is no pattern for that. There are skirts, dresses, T-shirts, shirts, jackets, trousers, aprons, bags, cushions and curtains'],
    [/\b(?:bra|underwear|knickers|panties|boxers|swimsuit|bikini|lingerie|jumpsuit|overalls?|dungarees|romper|onesie|cape|cloak|poncho|suit|waistcoat|vest|kimono|robe|corset|costume|uniform)\b/i, 'There is no pattern for that. There are skirts, dresses, T-shirts, shirts, jackets, trousers and aprons'],
    [/\b(?:silk|satin|chiffon|lace|tulle|polyester|nylon)\b/i, 'That cloth is not here; viscose and voile fall most like it: “in viscose”'],
    [/\b(?:leather|suede|fur|fleece|felt|tweed|cashmere|merino)\b/i, 'That cloth is not here; the warm and firm ones are wool flannel, corduroy, sweatshirt and denim: “in corduroy”'],
    [/\b(?:warmer|for (?:the )?winter|cooler|for (?:the )?summer|thicker|thinner|lighter cloth|heavier)\b/i, 'That is the cloth’s doing: “in wool flannel” is warm, “in linen” cool, “in voile” thin'],
    [/\b(?:buttons?|embroider\w*|ruffles?|frills?|lace|slits?|vents?|epaulettes?|bows?|appliqu\w*|patch(?:es)?|logo|letters?|pleats?|pleated|studs|straps?|strapless|off.the.shoulder|halter|backless|drawstring|asymmetric\w*|wrap)\b/i, 'That cannot be drawn here. Lengths, sleeves, neckline, collar, pockets, the fit and the cloth can be chosen'],
    [/\b(?:high|low|higher|lower)[- ](?:waist|waisted|rise|cut)\b/i, 'How high the waist sits is dragged on the pattern: take hold of the waist seam of the front'],
    [/^(?:knit|crochet)\b/i, 'Knitting is not done here, only sewing'],
];
/** What is known by its words here but is said against a garment one has. */
const PICK = [
    [/^(?:change |choose |pick |use )?(?:the |it to |to )?(?:a |an )?(?:different|another|other|new|nicer) (colou?r|cloth|fabric|material|print|pattern)$/i, (m) => (/^colou?r/i.test(m[1]) ? 'Say which: “in dark green”' : /print|pattern/i.test(m[1]) ? 'Say which: “striped”, “gingham”, “with dots” or “plain”' : 'Say which: “in linen”, “in corduroy”, “in jersey”')],
    [/^change (?:the )?(?:colou?r|cloth|fabric|material|print)$/i, () => 'Say to what: “in dark green”, “in linen”, “striped”'],
];
const YEARS = [56, 76, 89, 97, 104, 110, 117, 123, 129, 135, 140, 146, 152];
const LETTER = { xs: [34, 44], s: [36, 46], small: [36, 46], m: [40, 50], medium: [40, 50], l: [44, 54], large: [44, 54], xl: [48, 58], 'extra large': [48, 58], xxl: [50, 60] };
const MAN = /\b(?:man|men|mens|men's|him|husband|father|dad|boyfriend|brother)\b/i, CHILD = /\b(?:girl|boy|child|children|kid|kids|toddler|daughter|son|baby)\b/i, WOMAN = /\b(?:woman|women|lady|her|wife|mother|mum|mom|girlfriend|sister)\b/i;

/** Sizes as they are counted where one lives, and inches where only they can be meant. */
function sizes(text, body, took) {
    const kind = CHILD.test(text) ? 'child' : MAN.test(text) ? 'man' : WOMAN.test(text) ? 'woman' : body ? body.kind : 'woman';
    const LAND = '(us|u\\.s\\.|uk|u\\.k\\.|eu|american|british|english|european|german|french)';
    let t = text.replace(new RegExp(`(?:\\b${LAND} )?\\bsize (?:${LAND} )?(\\d+)(?: ${LAND})?(?![\\w/])|(?<!make )\\b${LAND} (\\d+)(?![\\w/])`, 'gi'), (all, a, b, n1, c, d, n2) => {
        const land = (a || b || c || d || '').toLowerCase().replace(/\./g, ''), n = Number(n1 || n2), us = /^us|american/.test(land), uk = /^uk|british|english/.test(land);
        if (kind === 'child') { if (n > 14) return `size ${n}`; if (YEARS[n]) { took.push(`Size ${n} was taken as that of a child of ${n} years, ${YEARS[n]} cm tall.`); return `size ${YEARS[n]}`; } return all; }
        if (kind === 'man') { if (us || uk || (!land && n >= 32 && n < 44)) { took.push(`Size ${n} is ${n + 10} in Europe.`); return `size ${n + 10}`; } return `size ${n}`; }
        if (us) { took.push(`American size ${n} is ${n + 32} in Europe.`); return `size ${n + 32}`; }
        if (uk) { took.push(`British size ${n} is ${n + 28} in Europe.`); return `size ${n + 28}`; }
        if (!land && n >= 4 && n < 30) { took.push(`Size ${n} was taken as a British one, ${n + 28} in Europe; say “US ${n}” for an American one.`); return `size ${n + 28}`; }
        return `size ${n}`;
    });
    t = t.replace(/\b(big|large|small|little) ((?:tote )?bag|tote|cushion|pillow)\b/gi, (all, how, what) => { const up = /big|large/i.test(how), [w, tall] = /bag|tote/i.test(what) ? (up ? [45, 48] : [28, 30]) : up ? [60, 60] : [35, 35]; took.push(`${capital(how)} was taken as ${w} by ${tall} cm.`); return `${what} ${w} cm wide, ${tall} cm high`; });
    if (kind !== 'child') t = t.replace(/\b(?:(?:in )?(?:a )?size (xs|s|m|l|xl|xxl|small|medium|large|extra large)|(?:in )?(medium|extra large|xs|xl|xxl|(?:small|large)(?= (?:\w+ )?(?:t-?shirt|shirt|dress|skirt|jacket|coat|trousers|pants|blouse)\b)))\b(?! (?:check|dots|stripes))/gi, (all, a, b) => { const k = (a || b).toLowerCase(), n = LETTER[k][kind === 'man' ? 1 : 0]; took.push(`${(a || b).length > 3 ? capital(a || b) : (a || b).toUpperCase()} was taken as size ${n}.`); return `size ${n}`; });
    if (kind !== 'child') {
        const inches = [];
        t = t.replace(/\b(waist|chest|bust|hips?)(?: size)?(?: is| of|:)? ?(\d\d)(?![\d.,]|\d| ?cm| ?\/)/gi, (all, what, n) => { if (Number(n) > 50) return all; inches.push(n); return `${what} ${cm(num(n) * 2.54)}`; });
        t = t.replace(/(?<![\d./])(\d\d) ?[/-] ?(\d\d)(?: ?[/-] ?(\d\d))?(?![\d./]| ?cm)/g, (all, a, b, c) => { const l = [a, b, c].filter(Boolean); if (l.some((n) => Number(n) > 50 || Number(n) < 20)) return all; inches.push(...l); return l.map((n) => cm(num(n) * 2.54)).join(' / '); });
        if (inches.length) took.push(`${inches.join(', ')} ${inches.length > 1 ? 'were' : 'was'} taken as inches.`);
    }
    return t.replace(/\b(?:for )?(?:an? |my )?(\d+)[- ]years?[- ]olds?(?: (girl|boy|child|kid|daughter|son))?\b/gi, (_, n, who) => `for a ${who || 'child'} of ${n}`);
}

/** One wish about the garment there is, in the words lib/tailor takes; the wish itself where it is none of these. */
function wished(part, g, took) {
    const o = g.plan.options, said = part.trim().replace(/^(?:make|give|get) (?:it|this|that|them|the (?:garment|thing|skirt|dress|shirt|t-shirt|jacket|coat|trousers|pants|shorts|apron|bag|cushion|pillow|curtains?|hat)) /i, '').replace(/^(?:it|this|the (?:skirt|dress|shirt|t-shirt|jacket|trousers|pants|shorts|apron|bag|cushion|curtains?)) (?:should|must|is to) (?:be|have) /i, '');
    let m;
    const is = (form) => (m = new RegExp(`^(?:${form})$`, 'i').exec(said)), took1 = (n, for_) => took.push(`${cm(n)} cm were taken for “${for_}”.`);
    if (is('(?:remove|delete|drop|lose|take off|take away|cut off|get rid of|leave out|skip|i don\'t (?:want|like|need)|don\'t (?:want|like|need)|not? any|has no) (?:the |its |any )?(.+)')) return `without ${m[1]}`;
    if (is('(?:add|put(?: on)?|insert|include|with|have|has|sew on|give it)? ?(?:some |the |a |an )?(?:\\d |two |more )?((?:(?:side|slanted|slant|hip|front|back|patch) )?pockets?)(?: (?:on it|to it|in it|on|too|as well))?')) { if (o.pockets && !/side|slant|hip|back|patch/i.test(m[1])) throw new Error('It has pockets already'); return `with ${m[1]}`; }
    if (is('(?:add|put on|with|have|give it) (?:some |the )?sleeves')) { took.push('Short sleeves were taken; “long sleeves” is the other way.'); return 'short sleeves'; }
    if (is('(?:add|put on|have|use|with) (?:a |an |some )?(.+)') && !/\bzip/i.test(m[1])) return m[1];
    if (is('(?:make |have )?(?:the |its )?(?:sleeves?|arms) (?:to be )?' + HOW + '(longer|shorter)') || is(HOW + '(longer|shorter) (?:sleeves?|arms)')) { const n = amount(m[1], 4); took1(n, `${m[2]} sleeves`); return `${n} cm ${m[2]} sleeves`; }
    if (is(`(?:make |have )?(?:the |its )?sleeves? (?:to be )?${N} ?cm (longer|shorter)`)) return `${m[1]} cm ${m[2]} sleeves`;
    if (is('(?:make |have )?(?:the |its )?sleeves? (?:to be )?(short|long|elbow[- ]length)')) return `${m[1]} sleeves`;
    if (is('(?:make |have )?(?:the |its )?(?:legs?|skirt|hem) (?:to be )?' + HOW + '(longer|shorter)') || is(HOW + '(longer|shorter)') || is('(lengthen|shorten)(?: it)?')) {
        const way = m[2] || (/^l/i.test(m[1]) ? 'longer' : 'shorter');
        if (g.plan.block === 'tote bag') { const n = amount(m[2] && m[1], 5) * (way === 'longer' ? 1 : -1); took1(Math.abs(n), way); return `${o.height + n} cm high`; }
        if (typeof o.length !== 'number') return said;
        const n = amount(m[2] && m[1], g.plan.block === 'curtain' ? 20 : 5); took1(n, way); return `${n} cm ${way}`;
    }
    if (is(`(lengthen|shorten)(?: it| them)? by ${N} ?cm`)) return `${m[2]} cm ${/^l/i.test(m[1]) ? 'longer' : 'shorter'}`;
    if (is(`(longer|shorter) by ${N} ?cm`)) return `${m[2]} cm ${m[1]}`;
    // A thing made for no body has a width and a height; for a body "bigger" is its next size, and "wider" what hangs looser.
    if (is(`${HOW}(bigger|larger|smaller)`) || is('(?:one |a )?size (up|down|bigger|larger|smaller)') || is('(?:one |a )?(bigger|larger|smaller) size')) {
        const way = m[2] || m[1], up = !/smaller|down/i.test(way), sign = up ? 1 : -1;
        if (!g.body) { const k = 1 + sign * 0.15, dims = ['width', 'height', 'length'].filter((n) => typeof o[n] === 'number').map((n) => `${Math.round(o[n] * k)} cm ${{ width: 'wide', height: 'high', length: 'long' }[n]}`); took.push(`It is ${up ? 'larger' : 'smaller'} by 15 %.`); return dims.join(', '); }
        const b = g.body, no = /^size (\d+)$/.exec(b.name), step = b.kind === 'child' ? 6 : 2;
        if (no) { took.push(`That is one size ${up ? 'up' : 'down'}; “looser” gives more room for the same size.`); return `size ${Number(no[1]) + sign * step}`; }
        const round = ['chest', 'waist', 'hip'].filter((n) => b.from[n] === 'given'); took.push(`It is cut for 4 cm ${up ? 'more' : 'less'} round the body.`);
        return round.length ? round.map((n) => `${n} ${cm(b[n] + 4 * sign)}`).join(', ') : `height ${cm(b.height + 6 * sign)}`;
    }
    if (is(`(?:${HOW}|${N} ?cm )(wider|narrower)`) || is(`(widen|narrow)(?: it)?(?: by ${N} ?cm)?`)) {
        const word = m[3] || m[1], less = /^narrow/i.test(word), by = m[2] ? num(m[2]) : null;
        if (!g.body) { const n = by || (g.plan.block === 'curtain' ? 40 : 5); if (!by) took1(n, word); return `${o.width + (less ? -n : n)} cm wide`; }
        if (by) return said;
        if (g.plan.block === 'trousers') { took.push(`That was taken for the legs.`); return less ? 'narrow legs' : 'wide legs'; }
        if (o.shape === 'gathered' || o.skirt === 'gathered') return less ? 'less full' : 'fuller';
        if ('flare' in o && (!o.shape || o.shape === 'a-line')) { took.push('That was taken for the hem.'); return less ? 'less flare' : 'more flare'; }
        return less ? 'closer' : 'looser';
    }
    if (is(`${HOW}(?:higher|taller)`) && typeof o.height === 'number') { took1(5, 'higher'); return `${o.height + 5} cm high`; }
    if (is(`(?:make )?(?:the )?handles? (?:to be )?${HOW}(longer|shorter)|${HOW}(longer|shorter) handles?`) && o.handle) { const w = m[2] || m[4]; took1(10, `${w} handles`); return `handles of ${o.handle + (/^l/i.test(w) ? 10 : -10)} cm`; }
    // Round one part of the body.
    const PART = '(waist|hips?|chest|bust)';
    if (is(`(?:make |have )?(?:the |it )?${PART} (?:to be )?(?:(?:${ALOT}|${ABIT})?|${N} ?cm )(looser|wider|bigger|larger|tighter|narrower|smaller|closer)`) || is(`(?:(?:${ALOT}|${ABIT})?|${N} ?cm )(looser|wider|bigger|tighter|narrower|smaller|closer) (?:in|at|on|round|around) the ${PART}`) || is(`(take in|let out|take it in at|let it out at|take in at|let out at)(?: the)? ${PART}(?: by)?(?: ${N} ?cm)?`) || is(`(let|take) the ${PART} (?:in|out)(?: by)?(?: ${N} ?cm)?(?: (?:in|out))?`)) {
        const part = m.slice(1).find((s) => s && new RegExp(`^${PART}$`, 'i').test(s)).toLowerCase(), name = { hips: 'hip', bust: 'chest' }[part] || part, by = m.slice(1).find((s) => s && /^\d/.test(s)), more = /loose|wide|bigger|larger|let/i.test(said);
        if (!g.body) return said;
        const n = by ? num(by) : 2; took.push(`The ${part} is cut for ${cm(n)} cm ${more ? 'more' : 'less'}.`); return `${name} ${cm(g.body[name] + (more ? n : -n))}`;
    }
    if (is('(?:change |turn |switch )(?:it |this |the colou?r |the cloth |the fabric |the print )?(?:to |into |in )?(.+)') || is('use (.+)') || is('(?:in |the )?colou?r (?:should be |to |is )?(.+)')) return /^(?:a |an )/i.test(m[1]) ? m[1] : `in ${m[1]}`;
    return said;
}

/**
 * A sentence in the words of words.js: { text, took, shade }. `shade` is 1 for a lighter colour and -1 for a darker one.
 * Throws what cannot be made here, with what comes nearest.
 */
export function readied(sentence, g) {
    const took = [], asks = /\?$/.test(sentence) || /^(?:how|what|which|where|is|are|does|do|why|describe|will|can)\b/i.test(sentence);
    if (asks) return { text: sentence, took: '' };
    let t = metric(numbered(sentence.replace(/\ba pair of /gi, '')), { of: ['length'] }).replace(/(\d+(?:\.\d+)?) ?m(?:et(?:er|re)s?)?(?= (?:long|wide|high|longer|shorter)\b)/gi, (_, n) => `${cm(num(n) * 100)} cm`);
    t = t.replace(/^(?:i(?:'m| am)|she(?:'s| is)|he(?:'s| is)) (\d{2,3}(?:\.\d+)?) ?cm$/i, '$1 cm tall').replace(/\bwith white (?=dots|stripes|checks|sprigs|flowers)/i, 'with ').replace(/\bwith (dots|stripes|checks|sprigs|flowers|a print of \w+)\b/i, '$1');
    if (/^(?:a )?(?:bit |little |much )?(?:darker|lighter|brighter|paler)(?: colou?r| shade)?$/i.test(t.replace(/^make (?:it|the colou?r) /i, '').replace(/^in a /i, ''))) return { text: t, took: '', shade: /darker/i.test(t) ? -1 : 1 };
    for (const [form, name, cloth] of KNOWN_AS) { const m = new RegExp(`\\b(?:${form})\\b`, 'i').exec(t); if (m) { const [base, extra] = name.split(/ (?=in )/); t = extra && !(cloth && / in \w/i.test(t.slice(m.index)) ) ? `${t.slice(0, m.index)}${base}${t.slice(m.index + m[0].length)} ${extra}` : t.replace(m[0], base); break; } }
    for (const [re, how] of PICK) { const m = re.exec(t); if (m) throw new Error(how(m)); }
    // A baby's hat is there, a patch pocket too, and what is to be left out need not be there.
    if (!/^(?:no|without|remove|delete|drop|take off)\b/i.test(t)) for (const [re, hint] of CANNOT) if (re.test(t.replace(/baby(?:'s)? hat/gi, '').replace(/patch pockets?/gi, '').replace(/wrist|no buttons/gi, ''))) throw new Error(hint);
    if (/^(?:it |this )?(?:for me|fits? me|my size|in my size|my measures?)$/i.test(t.replace(/^make (?:it )?/i, ''))) throw new Error('Say your size or your measures: “size 40”, or “chest 92, waist 74, hips 98”');
    t = sizes(t, g && g.body, took);
    t = t.replace(/\b(summer|winter|warm|nice|simple|pretty|beautiful|cute|basic|elegant|everyday|casual|formal|comfy) (?=(?:\w+ )?(?:t-?shirt|shirt|blouse|dress|skirt|jacket|coat|trousers|pants|shorts|apron|bag|cushion|curtains?)\b)/i, (all, how) => { took.push(`“${capital(how)}” chooses nothing here; the cloth and the cut do.`); return ''; });
    if (g) {
        const parts = t.split(/(?:, (?:and )?| and (?!white\b))/i), joints = t.match(/, (?:and )?| and (?!white\b)/gi) || [];
        // Of several wishes one that is so already does not stop the others.
        t = parts.map((part, i) => { try { return wished(part, g, took) + (joints[i] || ''); } catch (e) { if (parts.length < 2) throw e; took.push(`${e.message}.`); return ''; } }).join('');
    }
    return { text: t, took: took.join(' ') };
}

/** Questions that are about the garment itself rather than its making; null for another. */
export function asked(question, g) {
    const q = question.toLowerCase().replace(/[?.!]+$/, '').trim(), o = g.plan.options, b = g.body;
    if (/^how (?:long|wide|high|tall|big|deep|large)(?: is| are| will)\b(?!.*\b(?:take|sew|make)\b)|^what (?:length|width|size) is (?:it|the)|\bdimensions\b/.test(q)) {
        const sleeves = /sleeve/.test(q);
        if (sleeves) return o.sleeves === undefined ? `A ${g.plan.block} has no sleeves.` : `The sleeves are ${typeof o.sleeves === 'number' ? `${cm(o.sleeves)} cm long` : o.sleeves === 'none' ? 'left out' : o.sleeves === 'elbow' ? 'to the elbow' : o.sleeves}.`;
        if (/what size/.test(q)) return null;
        return `It is ${[['length', 'long'], ['width', 'wide'], ['height', 'high'], ['depth', 'deep']].filter(([n]) => typeof o[n] === 'number' && o[n] > 0 && (n !== 'depth' || !b)).map(([n, w]) => `${cm(o[n])} cm ${w}`).join(', ') || 'as large as the head it is for'}${b && g.pattern.girths.length ? `, and measures ${g.pattern.girths.map((k) => `${cm(k.garment)} cm round the ${k.where}`).join(', ')}` : ''}.`;
    }
    if (/\b(?:cost|price|expensive|cheap)\b/.test(q)) return `Prices are not known here. It takes ${(g.lay.buy / 100).toFixed(1)} m of ${g.pattern.fabric.name}: ask what a metre of it costs.`;
    if (/\b(?:easy|hard|difficult|beginner)\b/.test(q)) return `There are ${g.pattern.steps.length} steps and ${g.pattern.real.length} pieces, about ${hours(g.time.cutting + g.time.sewing)} in all. A cushion, a tote bag or an elastic skirt is the easiest to begin with.`;
    if (/\bwash|shrink|iron\b/.test(q)) return `Wash the ${g.pattern.fabric.name} once before it is cut: it shrinks by about ${g.pattern.fabric.shrink} %, which is counted in.`;
    if (/^(?:will|does|would|can) (?:it|this|i) (?:fit|suit|wear)/.test(q)) return b ? `It is cut for ${['chest', 'waist', 'hip'].map((n) => `${n} ${cm(b[n])}`).join(', ')} cm. If yours differ, say them: “waist 72, hips 98”.` : 'It is made for no body.';
    const has = /^(?:has it|does it have|is there|are there|has it got|does it come with) (?:a |an |any )?(\w+)/.exec(q);
    if (has) { const k = { pocket: 'pockets', pockets: 'pockets', sleeves: 'sleeves', zip: 'zip', collar: 'collar', bib: 'bib', fly: 'fly', darts: 'dart' }[has[1]]; if (k) return k in o && o[k] && o[k] !== 'none' ? `Yes${typeof o[k] === 'string' ? `: ${o[k]}` : typeof o[k] === 'number' ? `, of ${cm(o[k])} cm` : ''}.` : 'No.'; }
    if (/\bwhat colou?r\b/.test(q)) return 'Its colour is the marked one at the left; “in dark green” changes it.';
    return null;
}

/** `heard` with the sentence made ready first; `act(text, shade)` does it. */
export function wish(sentence, g, act, known) {
    let took = '';
    const r = heard(sentence, (text) => { const w = readied(text, g); const got = act(w.text, w.shade); took = w.took; return got; }, { known });
    return { ...r, took: [r.took, took].filter(Boolean).join(' ') };
}
