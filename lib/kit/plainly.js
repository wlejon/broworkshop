// plainly.js — what sentences have in common whatever an app is about: politeness, numbers in words, inches and
// pounds, "it", and a known word with one letter wrong. No DOM.
//
//     plainly('Could you please make it brighter?')            // 'make it brighter'
//     numbered('three and a half inches')                      // '3.5 inches'
//     metric('a shelf 3 feet long for 20 lb')                  // 'a shelf 91.44 cm long for 9.072 kg'
//     dayed('buy paint on Monday', '2026-03-05')               // 'buy paint on 2026-03-09'
//     meaning('put it on the table', 'box 2')                 // 'put box 2 on the table'
//     mended('make the kichen bigger', ['kitchen'])            // { text: 'make the kitchen bigger', said: '"kichen" was read as "kitchen".' }
//     heard(sentence, (text) => understand(text), { known })   // { got, took }
//
// `heard` tries the sentence as it stands first, and with its spelling mended only where that is refused; `took` is
// what was taken for granted, to be told in the reply.

/** What was not understood: the sentence, so that one sees which, and `hint`: what can be done instead. */
export class Lost extends Error {
    constructor(sentence, hint = '') { super(`Not understood: “${String(sentence).trim().replace(/[.!]+$/, '')}”.${hint ? ` ${hint}` : ''}`); this.name = 'Lost'; this.hint = hint; }
}

// ---- Politeness -----------------------------------------------------------------------------

/** After "can you": what asks whether one is able to, not that it be done. */
const ABLE = /^(?:see|hear|reach|carry|lift|hold|bear|understand|help|also)\b/;
const BEFORE = [
    /^(?:hi|hey|hello|ok|okay|so|now|and now|then|and then|please|pls|just|yes|great|thanks|thank you|alright|oh)[,!]? +(?=\S)/i,
    /^(?:can|could|would|will) (?:you|we) (?:please |kindly |maybe |just )+/i,
    /^(?:could|would|will) you (?:be able to |mind )?/i,
    /^(?:can|may|could) (?:i|we) (?:please )?(?:have|get|see) (?=(?:an?|the|some|another|\d) )/i,
    /^(?:i(?:'d| would) (?:like|love)|i (?:want|need|wish))(?: you)? to (?:have |get |see )?(?=\S)/i,
    /^(?:i(?:'d| would) (?:like|love)|i (?:want|need)|we (?:want|need)|give me|let(?:'s| us) have) (?=(?:an?|the|some|another|\d|one|two|three) )/i,
    /^(?:let(?:'s| us)|let me|go ahead and|try to|you (?:can|may|should)) (?=\S)/i,
    /^(?:please|kindly) /i,
];
const ASKED = /^(?:(?:can|could|would) you |please )?(?:tell me|show me|say|let me know|work out|find out|do you know|i(?:'d| would) like to know|i want to know|i wonder|any idea) (?=(?:how|what|when|where|who|which|why|whether|if)\b)/i;
const AFTER = /[, ]+(?:please|pls|thanks|thank you|thx|for me|if you can|if possible|would you|will you|right now|ok|okay)$/i;

/** A sentence without what is only polite, in the letters it was written with. A wish put as a question loses its question mark. */
export function plainly(sentence) {
    let t = String(sentence).trim().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').replace(/([.!])+$/, ''), asks = /\?$/.test(t), was;
    t = t.replace(/[ ?]+$/, '');
    do {
        was = t;
        t = t.replace(AFTER, '').trim();
        const told = ASKED.exec(t);
        if (told) { t = t.slice(told[0].length); asks = true; continue; }
        const can = /^can you (?=\S)/i.exec(t);
        if (can && !ABLE.test(t.slice(can[0].length).toLowerCase())) { t = t.slice(can[0].length); asks = false; }
        for (const re of BEFORE) { const m = re.exec(t); if (m && m[0].length < t.length) { t = t.slice(m[0].length); if (/ (?:you|we|i) /i.test(` ${m[0]}`)) asks = false; } }
        // "I want it brighter", "it should be longer".
        t = t.replace(/^(?:i (?:want|need|would like)|i'd like) (it|this|that|them|the .+?) (?:to be |to get )?(?=(?:\w+er|more|less|bigger|\d[\d.,]*|half|twice|as) ?)/i, 'make $1 ').replace(/^(it|this|that|they) (?:should|must|ought to|has to|have to|needs? to) (?:be|get|become) (?=(?:\w+er|more|less|half|twice)\b)/i, 'make $1 ').replace(/^(?:way |a bit |much )?too (\w+)$/i, 'it is too $1').replace(/^(it|this|that)(?:'s| is) (?:(?:way |a bit |much )?too|not) (\w+)(?: enough)?$/i, (all, it, how) => (OTHER[how.toLowerCase()] && / too /i.test(all) ? `make ${it} ${OTHER[how.toLowerCase()][0]}` : OTHER[how.toLowerCase()] && / not /i.test(all) && / enough$/i.test(all) ? `make ${it} ${OTHER[how.toLowerCase()][1]}` : all));
    } while (t !== was);
    return asks || /^(?:how|what|when|where|who|which|why|is|are|does|did|do i|do we)\b/i.test(t) && /\?$/.test(String(sentence).trim()) ? `${t}?` : t;
}
/** What helps against being too much of something, and against not being enough of it. */
const OTHER = {
    long: ['shorter', 'longer'], short: ['longer', 'shorter'], big: ['smaller', 'bigger'], large: ['smaller', 'larger'], small: ['bigger', 'smaller'], tight: ['looser', 'tighter'], loose: ['tighter', 'looser'], wide: ['narrower', 'wider'], narrow: ['wider', 'narrower'],
    thick: ['thinner', 'thicker'], thin: ['thicker', 'thinner'], heavy: ['lighter', 'heavier'], weak: ['stronger', 'weaker'], strong: ['weaker', 'stronger'], bright: ['dimmer', 'brighter'], dim: ['brighter', 'dimmer'], dark: ['brighter', 'darker'], fast: ['slower', 'faster'], slow: ['faster', 'slower'],
    high: ['lower', 'higher'], low: ['higher', 'lower'], tall: ['shorter', 'taller'], loud: ['quieter', 'louder'], quiet: ['louder', 'quieter'], full: ['narrower', 'fuller'],
};

// ---- Numbers and units ----------------------------------------------------------------------

const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const PARTS = { '\u00bd': '1/2', '\u00bc': '1/4', '\u00be': '3/4', '\u2153': '1/3', '\u2154': '2/3', '\u215b': '1/8', '\u215c': '3/8', '\u215d': '5/8', '\u215e': '7/8' };
const MEASURED = String.raw`(?:mm|cm|m|km|g|kg|mg|ml|l|v|w|hz|lbs?|oz|ft|inch(?:es)?|foot|feet|yards?|miles?|pounds?|ounces?|stones?|tons?|tonnes?|kilos?|kilograms?|grams?|met(?:er|re)s?|centimet(?:er|re)s?|millimet(?:er|re)s?|kilomet(?:er|re)s?|lit(?:er|re)s?|cups?|(?:tea|table)spoons?|seconds?|minutes?|hours?|days?|weeks?|months?|years?|volts?|percent|degrees?|times|hundred|thousand|million)\b`;
const WORD = Object.keys({ ...ONES, ...TENS }).join('|');

/** Numbers in words as figures: "twenty-five" is 25, "a dozen" 12, "one and a half" 1.5, "3/4" 0.75. "One" stays a word unless something is counted or measured by it. */
export function numbered(text) {
    const round = (v) => String(+v.toFixed(4));
    return String(text).replace(/[\u00bc-\u00be\u2153\u2154\u215b-\u215e]/g, (c) => ` ${PARTS[c]}`).replace(/ {2,}/g, ' ').trim()
        .replace(new RegExp(`\\b(${Object.keys(TENS).join('|')})[- ](one|two|three|four|five|six|seven|eight|nine)\\b`, 'gi'), (_, a, b) => String(TENS[a.toLowerCase()] + ONES[b.toLowerCase()]))
        .replace(new RegExp(`\\bone(?= (?:and a half |and a quarter )?${MEASURED})`, 'gi'), '1')
        .replace(new RegExp(`\\b(${WORD})\\b`, 'gi'), (all, w) => { const k = w.toLowerCase(); return k === 'one' ? all : String(ONES[k] ?? TENS[k]); })
        .replace(/\b(\d+) and a (half|quarter)\b/gi, (_, n, p) => String(Number(n) + (/^h/i.test(p) ? 0.5 : 0.25)))
        .replace(/\ba half (?=(?:an? )?(?:inch|foot|met|cent|hour|pound|cup|kilo|ton|mile|lit|day|week|year))/gi, 'half ')
        .replace(new RegExp(`\\ban? (${MEASURED}) and a half\\b`, 'gi'), '1.5 $1')
        .replace(new RegExp(`\\b(half|(?:a )?quarter)(?: an?| of an?)? (?=${MEASURED})`, 'gi'), (_, p) => (/^h/i.test(p) ? '0.5 ' : '0.25 '))
        // Without a unit after it, 3/4 may as well be a day.
        .replace(new RegExp(`\\b(\\d+)[ -](\\d)/(\\d{1,2})(?= ?(?:${MEASURED}|["']|in\\b))`, 'gi'), (all, n, a, b) => (Number(a) < Number(b) ? round(Number(n) + a / b) : all))
        .replace(new RegExp(`(?<![\\d/.-])(\\d)/(\\d{1,2})(?:(?= ?(?:${MEASURED}|["']|in\\b))| of an?(?= ${MEASURED}))`, 'gi'), (all, a, b) => (Number(a) < Number(b) ? round(a / b) : all))
        .replace(/\b(?:a|1) dozen\b/gi, '12').replace(/\bhalf a dozen\b/gi, '6').replace(/\b(?:a couple(?: of)?|a pair of) /gi, '2 ')
        .replace(/\b(?:a )?(\d[\d.]*)? ?hundred(?: and (\d+))?\b/gi, (_, n, m) => String(Number(n || 1) * 100 + Number(m || 0)))
        .replace(/\b(?:a )?(\d[\d.]*)? ?thousand\b/gi, (_, n) => String(Number(n || 1) * 1000));
}

const N = String.raw`(\d+(?:[.,]\d+)?)`, fine = (v) => String(+v.toPrecision(4));
const LENGTH = [['(?:inch(?:es)?|["\u2033]|in(?=$|[.,;)]| (?:x|by|long|wide|thick|high|tall|deep|across|diameter|shorter|longer|wider|thicker|deeper|higher|taller|narrower|thinner|lower)\\b))', 2.54], ["(?:feet|foot|ft|['\u2032])", 30.48], ['(?:yards?|yd)', 91.44]], AFTERWARDS = String.raw`(?![\w])`;
/**
 * Inches, feet, yards, miles, pounds, ounces, stones, cups and degrees Fahrenheit as metric ones. Only what is named as such
 * is turned: `of` says which kinds an app takes ('length', 'mass', 'volume', 'heat', 'area'). Lengths come in cm.
 */
export function metric(text, { of = ['length', 'mass', 'volume', 'heat', 'area'] } = {}) {
    let t = String(text).replace(/-(?=(?:inch|foot|feet|pound|yard|ounce|gallon|mile|cup|met(?:er|re)|centimet|kilo|lit(?:er|re)|cm|mm|kg|lb|ft)\w*\b)/gi, ' ');
    const has = (k) => of.includes(k), turn = (unit, by, to) => { t = t.replace(new RegExp(`${N} ?${unit}${AFTERWARDS}`, 'gi'), (_, n) => `${fine(Number(n.replace(',', '.')) * by)} ${to}`); };
    if (has('area')) { turn('(?:square (?:feet|foot)|sq\\.? ?(?:ft|feet|foot)|ft2|ft\u00b2)', 0.09290304, 'm2'); turn('acres?', 4046.856, 'm2'); }
    if (has('length')) {
        t = t.replace(new RegExp(`${N} ?(?:feet|foot|ft|['\u2032]) ?(?:and )?${N}(?: ?(?:inch(?:es)?|["\u2033]|in\\b)(?!\\w)|(?=$|[,;]))`, 'gi'), (_, a, b) => `${fine(30.48 * a + 2.54 * b)} cm`);
        // "12 by 24 inches": the unit is that of both.
        for (const [unit, by] of LENGTH) t = t.replace(new RegExp(`${N} ?(?:${unit} ?)?(x|by|to) ?${N} ?(?:${unit} ?(x|by) ?${N} ?|(x|by) ?${N} ?)?${unit}${AFTERWARDS}`, 'gi'), (_, a, x, b, y, c, z, d) => `${fine(a * by)} ${x} ${fine(b * by)}${c || d ? ` ${y || z} ${fine((c || d) * by)}` : ''} cm`);
        for (const [unit, by] of LENGTH) turn(unit, by, 'cm');
        turn('miles?', 1.609344, 'km');
    }
    if (has('mass')) { turn('(?:lbs?|pounds?)(?! ?-?f(?:t|eet|oot))', 0.45359237, 'kg'); turn('(?:oz|ounces?)', 28.3495, 'g'); turn('stones?', 6.35029, 'kg'); }
    if (has('volume')) { turn('cups?', 236.6, 'mL'); turn('(?:tablespoons?|tbsp)', 14.79, 'mL'); turn('(?:teaspoons?|tsp)', 4.929, 'mL'); turn('(?:gallons?|gal)', 3.785, 'L'); turn('pints?', 473.2, 'mL'); turn('quarts?', 946.4, 'mL'); }
    if (has('heat')) t = t.replace(/(-?\d+(?:\.\d+)?) ?(?:\u00b0 ?f|degrees? f(?:ahrenheit)?|fahrenheit)\b/gi, (_, n) => `${fine(((Number(n) - 32) * 5) / 9)} °C`);
    return t;
}

// ---- Days -------------------------------------------------------------------------------------

const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], MONTH = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const DAYNAME = '(mon|tues?|wednes|thurs?|fri|satur|sun)day', SHORTDAY = '(mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)';
/**
 * Days as people say them, "on Monday", "3 days ago", "March 5th", as written ones: 2026-03-05. `today` is such a date. A weekday is
 * the next there is, today counting; with `past` the last one there was. "Next" and "last" say it themselves.
 */
export function dayed(text, today, { past = false } = {}) {
    const [y, m, d] = today.split('-').map(Number), now = Date.UTC(y, m - 1, d), at = (n) => new Date(now + n * 864e5).toISOString().slice(0, 10), here = (new Date(now).getUTCDay() + 6) % 7;
    const months = (n) => { const k = new Date(Date.UTC(y, m - 1 + n, 1)), last = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth() + 1, 0)).getUTCDate(); k.setUTCDate(Math.min(d, last)); return k.toISOString().slice(0, 10); };
    const weekday = (how, name) => {
        const to = WEEK.indexOf(name.toLowerCase().slice(0, 3)), ahead = (to - here + 7) % 7, back = (here - to + 7) % 7, h = (how || '').trim().toLowerCase();
        return h === 'last' ? at(-(back || 7)) : h === 'next' ? at(ahead || 7) : past && h !== 'this' && h !== 'coming' ? at(-back) : at(ahead);
    };
    const many = (n, unit, sign) => { const k = sign * (/^an?$/i.test(n) ? 1 : Number(n)); return /^month/i.test(unit) ? months(k) : at(k * (/^week/i.test(unit) ? 7 : 1)); };
    return String(text)
        .replace(/\b(?:the )?day before yesterday\b/gi, at(-2)).replace(/\b(?:the )?day after tomorrow\b/gi, at(2)).replace(/\byesterday(?: (?:morning|evening|night|afternoon))?\b/gi, at(-1)).replace(/\btomorrow(?: (?:morning|evening|night|afternoon))?\b/gi, at(1)).replace(/\btoday\b|\bthis (?:morning|evening|afternoon)\b|\btonight\b/gi, at(0))
        .replace(/\b(\d+|an?) (days?|weeks?|months?) ago\b/gi, (_, n, unit) => many(n, unit, -1)).replace(/\bin (\d+|an?) (days?|weeks?|months?)(?: time)?\b(?! (?:from|of|to|for)\b)/gi, (all, n, unit) => many(n, unit, 1))
        .replace(/\b(?:the )?end of (?:the|this) month\b/gi, () => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)).replace(/\b(?:the )?end of (?:the|this) week\b/gi, () => at((4 - here + 7) % 7))
        .replace(new RegExp(`\\b(?:(this|next|last|coming) )?${DAYNAME}\\b(?![-])`, 'gi'), (all, how, name, i, whole) => {
            // The Monday of "a Monday meeting" is a name.
            const before = whole.slice(0, i), after = whole.slice(i + all.length);
            return how || /(?:^|\b(?:on|by|until|till|to|from|before|after|since|due|is|for|and)|,)\s*$/i.test(before) || /^\s*(?:$|[,;?]|and\b)/.test(after) ? weekday(how, name) : all;
        })
        .replace(new RegExp(`\\b(on|by|until|till|to|from|before|after|this|next|last) ${SHORTDAY}\\b(?!\\s*[-,/])`, 'gi'), (_, how, name) => (/^(?:this|next|last)$/i.test(how) ? weekday(how, name) : `${how} ${weekday('', name)}`))
        .replace(new RegExp(`\\b(${MONTH})\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b(?:,? (\\d{4}))?`, 'gi'), (_, name, n, year) => `${n} ${name}${year ? ` ${year}` : ''}`)
        .replace(new RegExp(`\\b(?:the )?(\\d{1,2})(?:st|nd|rd|th)? of (${MONTH})\\b`, 'gi'), '$1 $2').replace(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th) (?=${MONTH})`, 'gi'), '$1 ');
}

// ---- "It" -----------------------------------------------------------------------------------

/** A sentence with the thing that "it", "that" or "them" stands for; as it was where nothing is known to be meant, or nothing is said of it. */
export function meaning(text, thing) {
    if (!thing) return text;
    return String(text).replace(/\b(?:it|this one|that one)\b(?!'s\b)|\b(?:this|that|them)\b(?= (?:on|to|onto|in|into|at|by|with|away|back|down|up|out|from|over|under|next|beside)\b|$)/gi, thing);
}

// ---- One letter wrong -----------------------------------------------------------------------

const COMMON = new Set(`sing song wing ring rings king kiss joke jump dance game gone lamp lane lake lion load loan loop luck lump mice milk moon nose oven pant pale park path pine pink pipe plan plot plug poem poor pray race rain rent rice rich ride rise risk road rock roll roof rope rose rule safe sail salt sand seat ship shoe shop shot sign sink skin sleep smile snow soap soup spin star storm story suit swim table tail tank tape task tent test ticket tide tile tire tone tool tour town toys trap tree trip tube tune type ugly unit vary vase view vote wage wake wash wave wear weed wife wild wind wine wipe wise wood wool yard zero ableabout above across after again against alone along also always among another answer anything apart around away back badly been before began begin behind being below beside best better between both bottom bring brought call called came cannot carry change check clean clear close cold colour color come comes copy cost costs could count cover cross dark date days deep delete does done door down draw drop each early easy edge eight either else empty end enough even ever every everything exact example face fall fast feel feet felt fill find fine first five flat floor follow food foot form forth found four free from front full gave gets give given goes gone good great green grow half hand hang hard have hear heavy held help here high hold hole home hour hours house huge idea inch inside into join just keep kept kind know known large last late later lead least leave left length less level lift light like line list little live long look loose lose lost lots loud lower made main make makes many mark matter mean means meet mend might mine minutes month more most move much must name near need needs never next nice night nine none north note nothing number often once only open other over page paid pair part pass past people pick piece place plain play please point press price pull push quick quiet quite rather reach read ready really rest right ring room round same save says seem seen sell send sent seven shape sharp short should show side since size slow small soft some something soon sort south space stand start stay step stick still stop straight strong such sure swap take taken takes talk tall tell than thank that their them then there these they thick thin thing things think third this those three through time times today together told tomorrow took turn twice under until upon used very wait walk want wants warm watch water week well went were west what when where which while white whole wide will wish with without word words work works world would write wrong year yellow yesterday your yours`.split(' '));

/** Words of three letters that are what they are; another one may lack a letter ("pik"). */
const SHORT = new Set('act add age ago aid aim air all and ant any apt arc are ark arm art ash ask ate axe bad bag ban bar bat bay bed bee beg bet bid big bin bit bob bow box boy bud bug bun bus but buy bye cab can cap car cat cop cow cry cub cue cup cut dad dam day den dew did die dig dim dip dog dot dry due dug ear eat egg ego end era eve eye fan far fat fax fed fee few fig fin fit fix flu fly fog for fox fry fun fur gap gas gel gem get god got gum gun gut guy gym had ham has hat hay hen her hey hid him hip his hit hog hop hot how hub hug hut ice ill ink inn its jam jar jaw jet job jog joy jug key kid kin kit lab lad lap law lay led leg let lid lie lip lit log lot low mad man map mat may men met mid mix mob mop mud mug nap net new nod nor not now nut oak odd off oil old one orb our out owe own pad pan pat paw pay pea pen pet pie pig pin pit pod pop pot pub put rag ram ran rat raw ray red rib rid rim rip rob rod row rub rug run sad sat saw say sea see set sew she shy sir sit six ski sky sly sob son sow soy spa spy sum sun tab tag tan tap tar tax tea ten the tie tin tip toe ton too top toy try tub two use van vat vet via war was wax way web wed wet who why wig win wit won wow yes yet you zip zoo etc max min led usb pcb lux ohm sum mol cal'.split(' '));

/** Whether one letter more, less, other, or two changed about make one word of the other. */
export function near(a, b) {
    if (a === b || Math.abs(a.length - b.length) > 1) return a === b;
    let i = 0, j = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    const x = a.slice(i, a.length - j), y = b.slice(i, b.length - j);
    return (x.length <= 1 && y.length <= 1) || (x.length === 2 && y.length === 2 && x[0] === y[1] && x[1] === y[0]);
}
/**
 * A text with the words that are one letter off a known one: { text, said }, or null where there is none. `known` are words or
 * sentences. Only words of three letters or more that are no common word are looked at, and only where one known word fits.
 */
export function mended(text, known) {
    const words = new Set([...known].flatMap((k) => String(k).toLowerCase().match(/\p{L}+/gu) || []).filter((w) => w.length >= 4)), first = new Set([...known].map((k) => /^\p{L}+(?= )/u.exec(String(k).toLowerCase())?.[0])), said = [];
    const isKnown = (w) => words.has(w) || COMMON.has(w) || ['s', 'es', 'd', 'ed', 'ing', 'er'].some((e) => w.endsWith(e) && (words.has(w.slice(0, -e.length)) || COMMON.has(w.slice(0, -e.length))));
    const out = String(text).replace(/(?<![\p{L}\d.])\p{L}{3,}(?![\p{L}\d])/gu, (w, at) => {
        const low = w.toLowerCase();
        if (isKnown(low) || SHORT.has(low)) return w;
        let fits = [...words].filter((k) => near(low, k)&& (k[0] === low[0] || k.length > 5 || (k[1] === low[0] && k[0] === low[1])));
        // "windws" is windows, not window.
        if (fits.length > 1) { const same = fits.filter((k) => k.endsWith('s') === low.endsWith('s')); fits = same.length === 1 ? same : fits; }
        // What a known sentence begins with stands at the beginning.
        if (fits.length > 1 && !at) fits = fits.filter((k) => first.has(k));
        if (fits.length !== 1) return w;
        // It is told as it is written: a town with its capital.
        const written = [...known].flatMap((k) => String(k).match(/\p{L}+/gu) || []).find((k) => k.toLowerCase() === fits[0]);
        said.push([w, written || fits[0]]);
        return fits[0];
    });
    return said.length ? { text: out, said: said.map(([a, b]) => `\u201c${a}\u201d was read as \u201c${b}\u201d.`).join(' ') } : null;
}

/** Reads a sentence with `read(text)`, which throws what it does not take: { got, took, text }. Where it is refused, once more with its spelling mended by `known`, words or a function that gives them. */
export function heard(sentence, read, { known = [], plain = plainly } = {}) {
    const text = plain(sentence);
    try { return { got: read(text), took: '', text }; } catch (e) {
        const m = e instanceof Error ? mended(text, typeof known === 'function' ? known() : known) : null;
        if (!m) throw e;
        try { return { got: read(m.text), took: m.said, text: m.text }; } catch (again) { throw again instanceof Lost || !(again instanceof Error) ? e : again; }
    }
}
/** A reply with what was taken for granted before it. */
export const told = (took, reply) => (took ? `${took} ${reply}` : reply);
