// evidence.js — each sentence of an answer tied to the view that showed it.
//
// The companion answers from the numbers Data Lens drew, round by round. Here
// every sentence's checkable claims (dates, and numbers of two digits or more)
// are looked up in what each round drew: the round that holds most of them is
// the sentence's evidence, and a claim no round drew is marked as not read off
// any view. A number written rounded ("about 668", "114.5 million") matches the
// drawn value it rounds. The companion's own arithmetic ("4x a typical day",
// "69,000 ahead") passes when it follows from two values the answer is about.
//
// A number written just after a name must also have been drawn for that name:
// one drawn for another name is mispaired ("the largest city spans 16,410 km²
// with 37.4 million" joins Beijing's area to Tokyo's people).
//
//   groundAnswer(answer, rounds, drawnText) ->
//     [{ text, round: index | null, found: [token], worked: [token],
//        missing: [token], mispaired: [{ text, said, drawnFor }],
//        overclaimed: [{ text, kept, all, said }],   names said to be "all" that aren't, or out of `said` when it is `all`
//        backwards: [{ text, a, b }],          "faster than" the wrong way round
//        notExtreme: [{ text, said, is }],     "the lowest" said of a name that isn't
//        miscounted: [{ text, said, listed or drawn }],   "eight" before a list of seven
//        notAllOthers: [{ text, name, value }],   "every other is at 5 or below"
//        wrongWhole: [{ text, name, kept, all, whole }],   "accounts for 22%" of the rate within it
//        wrongUnit: [{ text, n }] }]   "70 missing days" of 70 missing rows

import { runSums } from './spans.js';

const SCALE = { thousand: 1e3, k: 1e3, million: 1e6, m: 1e6, billion: 1e9, bn: 1e9, b: 1e9 };

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';

function sentencesOf(text) {
    // A stop ends a sentence only before a space: "3.9" and "Alpine.js" are
    // whole. The pieces join back to the text, nothing lost.
    return text.split(/(?<=[.!?])(?=\s)/).filter((s) => s.trim());
}

// "more than 15 million": 15.8 is right, though it rounds to 16. 1 when the
// number at `at` is given as a floor, -1 as a ceiling, else 0.
function boundOf(s, at) {
    const lead = s.slice(Math.max(0, at - 24), at).toLowerCase();
    return /(more than|over|at least|above)\s*[~$€£]?$/.test(lead) ? 1 : /(less than|under|nearly|almost|below|up to)\s*[~$€£]?$/.test(lead) ? -1 : 0;
}

/**
 * An answer with what a model running on leaves in it taken out: a sentence
 * said again, and the piece it was cut off in when it reached `maxLength`.
 */
export function tidy(text, maxLength) {
    const all = sentencesOf(String(text || ''));
    const said = new Set();
    let kept = all.filter((s) => {
        const key = s.toLowerCase().replace(/\s+/g, ' ').trim();
        return said.has(key) ? false : !!said.add(key);
    });
    // Nearly there counts: the limit is in bytes, and a dash is three.
    const ranOn = kept.length < all.length || String(text || '').length >= maxLength * 0.9;
    if (ranOn && kept.length > 1 && !/[.!?)"”]\s*$/.test(kept[kept.length - 1])) kept = kept.slice(0, -1);
    return kept.join('').trim();
}

// Multiples said in words. Looser than a written number: "double" is 2.2 as
// well, but "nearly double" is not 1.1.
const TIMES = { twice: 2, double: 2, doubled: 2, triple: 3, tripled: 3, quadruple: 4, quadrupled: 4, 'two times': 2, 'three times': 3, 'four times': 4, 'five times': 5, 'six times': 6, 'seven times': 7, 'eight times': 8, 'nine times': 9, 'ten times': 10 };

// Claims in a sentence: ISO dates, month-day dates, and numbers (with their
// written precision and any scale word after them).
export function claimsOf(s) {
    const claims = [];
    const dateSpans = [];
    s.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (d, at) => { claims.push({ kind: 'date', text: d, value: d }); dateSpans.push([at, at + d.length]); return d; });
    s.replace(/\b(\d{2})-(\d{2})\b/g, (d, a, b, at) => {
        if (dateSpans.some(([x, y]) => at >= x && at < y)) return d;
        if (+a >= 1 && +a <= 12 && +b >= 1 && +b <= 31) { claims.push({ kind: 'monthday', text: d, value: `-${a}-${b}` }); dateSpans.push([at, at + d.length]); }
        return d;
    });
    // "31 December", "June 15th": the same day, written in words.
    const words = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTH})\\b|\\b(${MONTH}) (\\d{1,2})(?:st|nd|rd|th)?\\b(?![.,]?\\d)`, 'gi');
    s.replace(words, (d, d1, m1, m2, d2, at) => {
        const day = +(d1 || d2), month = MONTHS.indexOf((m1 || m2).slice(0, 3).toLowerCase()) + 1;
        if (day < 1 || day > 31 || dateSpans.some(([x, y]) => at >= x && at < y)) return d;
        claims.push({ kind: 'monthday', text: d, value: `-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` });
        dateSpans.push([at, at + d.length]);
        return d;
    });
    s.replace(new RegExp(`\\b(${Object.keys(TIMES).join('|')})\\b(?!-)`, 'gi'), (w, _k, at) => {
        const n = TIMES[w.toLowerCase()];
        claims.push({ kind: 'times', text: w, value: n, step: n * 0.4, bound: boundOf(s, at), at, inWords: true });
        return w;
    });
    const re = /(\d(?:,?\d)*(?:\.\d+)?)(\s*(?:%|x\b|×|times\b|thousand\b|million\b|billion\b|bn\b|[kKmMbB]\b))?/g;
    let m;
    while ((m = re.exec(s))) {
        const at = m.index;
        if (dateSpans.some(([x, y]) => at >= x && at < y)) continue;
        const rangeEnd = /\d-$/.test(s.slice(0, at)) && /^\s*(x\b|×|times\b)/.test(m[2] || '');   // the 3x of "2-3x"
        if (at > 0 && /[\w.-]/.test(s[at - 1]) && !rangeEnd) continue;   // inside a word or a range's tail is fine, a name like "id[1]" is not
        if (/^-\p{L}/u.test(s.slice(at + m[1].length))) continue;        // a name: "11-material-color-management"
        const raw = m[1].replace(/,/g, '');
        if (!/\d/.test(raw)) continue;
        // The start of a range is in the unit of its end ("2.5–5.5×", "4-6%").
        // "Priced 950 — 19.8x the next" is two of them, with a break between.
        const range = m[2] ? null : /^(?:\s*[-–]\s*|—|\s+to\s+)\d[\d,]*(?:\.\d+)?\s*(%|x\b|×|times\b)/.exec(s.slice(re.lastIndex));
        const suffix = (m[2] || (range && range[1]) || '').trim().toLowerCase();
        const n = parseFloat(raw);
        const decimals = (raw.split('.')[1] || '').length;
        const bound = boundOf(s, at);
        if (suffix === 'x' || suffix === '×' || suffix === 'times') {
            claims.push({ kind: 'times', text: m[0].trim(), value: n, step: Math.pow(10, -decimals), bound, at });
            continue;
        }
        if (!suffix && decimals === 0 && Math.abs(n) < 10) continue;   // "two", "3 stores": not a reading
        if (!suffix && decimals === 0 && n >= 1900 && n <= 2100) continue; // a year
        const scale = SCALE[suffix] || 1;
        // "About 200" may be 203, where "200" is 200: within a twentieth.
        const zeros = !suffix && decimals === 0 && /\b(?:about|around|roughly|some|approximately)\s+$/i.test(s.slice(0, at)) ? /0*$/.exec(raw)[0].length : 0;
        claims.push({ kind: suffix === '%' ? 'pct' : 'num', text: m[0].trim(), value: n * scale, step: (zeros ? Math.max(1, Math.min(Math.pow(10, zeros), n / 10)) : Math.pow(10, -decimals)) * scale, bound, at });
    }
    return claims;
}

// What a round drew, as numbers and text to look claims up in.
function drawnOf(text) {
    // A comma separates (table rows are JSON: [18,950,17100]); a number
    // grouped in thousands ("1,825") is read whole as well.
    const nums = [];
    const noDates = text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ');
    let m;
    const re = /-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi;
    while ((m = re.exec(noDates))) nums.push(parseFloat(m[0]));
    const grouped = /\d{1,3}(?:,\d{3})+(?:\.\d+)?/g;
    while ((m = grouped.exec(noDates))) nums.push(parseFloat(m[0].replace(/,/g, '')));
    // Numbers that may be said as a percentage, 0.2323 as 23.2%: not those on
    // a line about a field already in percent, where -0.091 is 0.09%, not 9.1%.
    const ratios = noDates.split('\n').filter((l) => !/pct|percent/i.test(l) || /ratio|share|fraction/i.test(l))
        .flatMap((l) => (l.match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi) || []).map((x) => Math.abs(parseFloat(x)))).filter((v) => v > 0 && v <= 1);
    return { text, nums, ratios };
}

function holds(drawn, c) {
    if (c.kind === 'date') return drawn.text.includes(c.value);
    if (c.kind === 'monthday') return drawn.text.includes(c.value);
    // A multiple the view states itself ("the highest is 3.9x the typical").
    if (c.kind === 'times') return !c.inWords && (drawn.text.match(/\d+(?:\.\d+)?(?=x\b)/g) || []).some((t) => Math.abs(parseFloat(t) - c.value) <= c.step / 2 + 1e-9);
    const want = c.value;
    if (c.kind === 'pct' && drawn.ratios.some((v) => Math.abs(v * 100 - want) <= c.step / 2 + 1e-9)) return true;
    return drawn.nums.some((d) => {
        const v = Math.abs(d);
        // Written to a precision: the drawn value rounds to it, or is within
        // half a percent (an answer may round 667.9 to "about 668").
        return Math.abs(v - Math.abs(want)) <= c.step / 2 + 1e-9 || (v && Math.abs(v - Math.abs(want)) / v <= 0.005);
    });
}

// The companion's own arithmetic: whether a claim no view drew follows from
// two values in `pool`, as their difference or sum, one as a percentage of or
// change from the other, or one as a multiple of the other. Held to the
// precision it is written in; the pool is kept to what the answer is about,
// since any number is the difference of some two in a large enough one.
function matches(c, d) {
    return Math.abs(d - c.value) <= c.step / 2 + 1e-9 * Math.max(1, Math.abs(d)) ||
        (c.bound > 0 && d >= c.value && d < c.value + c.step) || (c.bound < 0 && d <= c.value && d > c.value - c.step);
}

// A multiple relates what is said before it to what comes right after it ("8.8,
// more than double css-transforms at 7.9"): any two numbers of the sentence
// would do too much, as its "the other 19" over 8.8 is 2.2.
// `before` and `after` are the values standing there.
function multipleHolds(c, before, after) {
    return before.some((a) => after.some((b) => a && b && matches(c, Math.max(Math.abs(a / b), Math.abs(b / a)))));
}

function workedOut(c, pool) {
    if (c.kind === 'date' || c.kind === 'monthday') return false;
    const right = (d) => matches(c, d);
    const vals = [...new Set(pool.map(Math.abs))];
    return vals.some((a) => vals.some((b) => {
        if (a <= b) return false;
        if (c.kind === 'times') return b > 0 && right(a / b);
        if (c.kind === 'pct') return b > 0 && [(a - b) / b, (a - b) / a, b / a, a / b].some((r) => right(r * 100));
        return right(a - b) || right(a + b);
    }));
}

// The name -> values a view drew together: a bar's label and its value, a
// line's dates, a table row's text cells and its numbers, a scatter edge's
// name and its x and y.
export function pairsOf(m) {
    const pairs = new Map();
    const put = (name, v) => {
        if (name == null || typeof v !== 'number' || !isFinite(v)) return;
        const k = String(name).toLowerCase();
        if (!pairs.has(k)) pairs.set(k, []);
        pairs.get(k).push(v);
    };
    if (!m) return pairs;
    const s = m.series;
    if (Array.isArray(s) && m.view === 'table') {
        for (const row of s) {
            const names = row.filter((c) => typeof c === 'string');
            for (const n of names) for (const v of row) put(n, v);
        }
        for (const t of m.tallies || []) for (const [n, c] of t.counts) put(n, c);
    } else if (Array.isArray(s)) {
        for (const [k, v] of s) put(k, v);
    } else if (s && s.edges) {
        for (const [, n, x, y] of s.edges) { put(n, x); put(n, y); }
    }
    for (const [n, , second] of (m.versus && m.versus.rows) || []) put(n, second);
    for (const [n, kept, all] of m.outOf || []) { put(n, kept); put(n, all); }
    for (const [n, x, y] of m.pointsMarked || []) { put(n, x); if (y != null) put(n, y); }
    for (const l of m.lines || []) {
        for (const [k, v] of [l.first, l.last, ...(l.highest || []), ...(l.lowest || [])]) put(k, v);
        for (const [a, b] of l.gapEdges || []) { put(a[0], a[1]); put(b[0], b[1]); }
        if (l.name) {
            for (const [, v] of [l.first, l.last, ...(l.highest || []), ...(l.lowest || []), ...(l.gapEdges || []).flat()]) put(l.name, v);
            for (const v of [l.median, l.p10, l.p90]) put(l.name, v);
        }
    }
    return pairs;
}

// A number written right after a name ("Tokyo (2,194 km², 37.4 million)",
// "Cairo leads at 20,076,000") or before one in brackets ("16,411 km²
// (Beijing)") is a claim about that name: when the views
// drew the name with values, the number must be one of them. Returns the
// claims a view drew for another name instead. A small number must be another
// name's in this answer's own views (`ownPairs`): an earlier question's count
// of 10 is easily equal and of something else.
// `lines` are those of the text it was given (the notes, the field list): one
// that has both the name and the number says it of that name.
function mispaired(text, claims, allPairs, ownPairs, lines) {
    const lower = text.toLowerCase();
    const stated = (n, c) => lines.some((l) => l.text.toLowerCase().includes(n) && holds(l, c));
    const names = namesIn(text, allPairs), paired = respectively(text, names);
    const bad = [];
    for (const c of claims) {
        if (c.kind !== 'num') continue;
        const at = c.at;
        // The name just before the number, with no other name between and
        // within a short reach: what the number is said of.
        // A name in brackets right after it is the number's own ("2.4 km²
        // (Funafuti) to 16,411 km² (Beijing)"), whatever came before.
        const end = at + c.text.length;
        // So is one it is said to be of ("the 0.005 of the other 11",
        // "1,850 ms on d3").
        // Not past another name: "Cairo 20,076,000, Lagos (Nigeria)".
        const bracketed = names.filter((x) => x.at >= end).slice(0, 1).find((x) => x.at > end && x.at - end <= 24 &&
            (/^[^.;,()\d]*\($/.test(lower.slice(end, x.at)) || /^ (?:[a-z²%]{1,4} )?(?:(?:vs\.?|versus|against) [\d.,]*\d )?(?:of|for|on|in|at) (?:the )?$/.test(lower.slice(end, x.at))));
        // A name in brackets closed before the number is an aside: in "the mug
        // row (2025-11-05, Market) has revenue 17,100" that is not Market's.
        const aside = (x) => /^[^()]*\)/.test(lower.slice(x.end, at)) && /\([^()]*$/.test(lower.slice(0, x.at));
        const before = names.filter((x) => x.end <= at && at - x.end <= 40 && !aside(x) && !lower.slice(x.end, at).includes(';'));
        const told = paired.find((p) => p.at <= at && p.end > at);
        const owner = told ? told.name : bracketed || before[before.length - 1];
        // The far end of a range is of another: "preact (11–12 each)",
        // "from 799 ms (pixijs) to 4858 ms".
        if (!owner || (!bracketed && /\d\S*(?:\s[a-z²%]{1,4})?\s*(?:\([^)]*\)\s*)?(?:[-–—]|to)\s*$/.test(lower.slice(0, at)))) continue;
        const has = (n) => (allPairs.get(n) || []).some((d) => Math.abs(d - c.value) <= c.step / 2 + 1e-9 || (d && Math.abs(d - c.value) / Math.abs(d) <= 0.005));
        // "82 console errors, 38 JS-behavior and 16 pixel-diff": the name
        // comes after its number, so either neighbour may be the one.
        const next = names.find((x) => x.at === end + 1);
        // "katex, swiper and pixijs diverge in every case (12 of 12, 11 of
        // 11)": a list of counts for a list of names, and one is its own.
        const run = Array.from(text.matchAll(/\b\d[\d,]* (?:out )?of \d[\d,]*(?:(?:, and |, | and | or )\d[\d,]* (?:out )?of \d[\d,]*)+/g)).find((m) => m.index <= at && m.index + m[0].length > at);
        if (run &&Array.from(run[0].matchAll(/(\d[\d,]*) (?:out )?of/g)).some((m) => (allPairs.get(owner.n) || []).includes(Number(m[1].replace(/,/g, ''))))) continue;
        // "The remaining 300 cases" are the bar "other (300)".
        const inName = /^other \((\d+)\)$/.exec(owner.n);
        if ((inName && Number(inName[1]) === c.value) || has(owner.n) || (next && has(next.n)) || stated(owner.n, c)) continue;
        // Only a mispairing when some other name was drawn with that value.
        const other = Array.from((Math.abs(c.value) < 1000 ? ownPairs : allPairs).entries()).find(([n, vs]) => n !== owner.n && vs.some((d) => d && Math.abs(d - c.value) / Math.abs(d) <= 0.005));
        // "cpp at 347, and js at 473": a name too short to be looked for in
        // prose is still the one when it stands right before its number.
        // Or right after it: "472 for js".
        const near = lower.slice(Math.max(0, at - 16), at), past = lower.slice(end, end + 16);
        const short = Array.from(allPairs.keys()).some((n) => {
            if (nameLike(n) || !has(n)) return false;
            const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            return new RegExp(`(^|[^a-z0-9])${esc}[^a-z0-9][^,;()\\d]*\\(?$`).test(near) || new RegExp(`^ (?:lines? |rows? )?(?:for|on|in) ${esc}(?![a-z0-9])`).test(past);
        });
        if (other && !short) bad.push({ text: c.text, said: owner.n, drawnFor: other[0] });
    }
    return bad;
}

// "Six libraries diverge on every case they have: alpinejs, katex and chartjs"
// when a view counted 12 of chartjs's 16: the names a sentence puts under
// "all of their" or "every" whose counts say otherwise.
const ALL_OF = /\ball (?:\d[\d,]* )?(?:of )?(?:its|their)\b|\b(?:on|in) every (?:single )?\w+|\bevery (?:single )?\w+ (?:of (?:its|theirs?)|they have|it has)\b/i;
function overclaimed(text, names, rounds) {
    const outOf = new Map(rounds.flatMap((r) => (r.manifest && r.manifest.outOf) || []).map(([n, kept, all]) => [n.toLowerCase(), [kept, all]]));
    const bad = [];
    let from = 0;
    for (const part of text.split(/(;|\b(?:then|while|whereas|but|followed by)\b)/i)) {
        const to = from + part.length;
        if (ALL_OF.test(part)) for (const x of names) {
            const [kept, all] = outOf.get(x.n) || [];
            if (x.at >= from && x.at < to && kept < all) bad.push({ text: text.slice(x.at, x.end), kept, all });
        }
        from = to;
    }
    // "alpinejs, chartjs and katex each diverge in 12 of their 12": out of how
    // many is known of each. Not "82 of the 136 cases", which is of the view.
    const ofAll = new Set(rounds.flatMap((r) => (r.manifest ? [r.manifest.rowsMatched, r.manifest.rowsAll] : [])));
    const paired = respectively(text, names);
    let start = 0;
    for (const m of text.matchAll(/\b(\d[\d,]*) (?:out )?of (?:its |their )?(\d[\d,]*)\b/g)) {
        const all = Number(m[2].replace(/,/g, ''));
        const clause = Math.max(start, ...Array.from(text.slice(0, m.index).matchAll(/;|\b(?:then|while|whereas|but|followed by)\b/gi), (b) => b.index));
        start = m.index + m[0].length;
        if (ofAll.has(all)) continue;
        const told = paired.find((p) => p.at <= m.index && p.end > m.index);
        for (const x of told ? [told.name] : names) {
            const [kept, has] = outOf.get(x.n) || [];
            // "in every case (12 of 12, 11 of 11)": one of the list is its own.
            const run = /^(?:(?:, and |, | and | or )\d[\d,]* (?:out )?of \d[\d,]*)+/.exec(text.slice(start));
            if (!told && run && new RegExp(`\\b${kept} (?:out )?of ${has}\\b`).test(run[0])) continue;
            if ((told || (x.at >= clause && x.at < m.index)) && has != null && has !== all && !bad.some((b) => b.text === text.slice(x.at, x.end))) bad.push({ text: text.slice(x.at, x.end), kept, all: has, said: all });
        }
    }
    return bad;
}

// "The slowest run, 5255 ms, still finished faster than Chromium's 723 ms": a
// comparison whose own two numbers say the opposite. Faster and slower are
// read only of times, where the smaller number is the faster.
const COMPARES = /\b(?<!\bno |\bnot )(faster|quicker|slower|higher|larger|bigger|greater|more|longer|lower|smaller|less|fewer|shorter)\b[^.;,\d]{0,20}?\bthan\b(?!\s+(?:double|twice|triple|half|\d))|\b(beats?|above|below)\b/gi;
const UP = /^(higher|larger|bigger|greater|more|longer|above)$/, DOWN = /^(lower|smaller|less|fewer|shorter|below)$/;
function backwards(text, nums) {
    const times = /\d\s*(?:ms|s|sec|seconds?|minutes?|hours?)\b|\b(?:time|duration|latency)/i.test(text);
    const bad = [];
    for (const m of text.matchAll(COMPARES)) {
        const word = (m[1] || m[2]).toLowerCase(), end = m.index + m[0].length;
        // "16 million more than South Asia's 98": the 16 is the difference, not
        // a side. What is compared stands before it.
        const isGap = (x) => /^\s*(?:(?!is\b|was\b|are\b|were\b|ran\b)[\p{L}²%]+\s+)?$/u.test(text.slice(x.at + x.text.length, m.index));
        const before = nums.filter((x) => x.at < m.index && m.index - x.at <= 90 && !isGap(x));
        // "10% below the start, but well above the typical 16.1": the number
        // after the next comparison is that one's.
        const nextWord = Array.from(text.slice(end).matchAll(COMPARES), (x) => end + x.index)[0];
        const a = before.pop(), b = nums.find((x) => x.at >= end && x.at - end <= 60 && !(nextWord < x.at));
        if (!a || !b || a.value === b.value || /;/.test(text.slice(a.at, b.at))) continue;
        // "3.9x the typical 480, and well above the usual 336": a new clause,
        // whose subject is not the number before it.
        if (/^(above|below)$/.test(word) && /\b(and|but|which|while)\b/i.test(text.slice(a.at, m.index))) continue;
        const up = UP.test(word) ? true : DOWN.test(word) ? false : times ? word === 'slower' : null;
        if (up !== null && (a.value > b.value) !== up) bad.push({ text: m[0], a: a.text, b: b.text });
    }
    return bad;
}

// "videojs and fabricjs diverge least" with d3 drawn lower: a name said to be
// the most or the least that no view drew so. Only of names drawn as bars:
// a line or a table has many values to be the most in. A part that says it is
// of some ("second", "among", "in Africa") is left alone.
const MOST = /\b(?:the most(?! recent)|highest|largest|biggest|greatest)\b/i, LEAST = /(?<!\bat )\bleast\b|\b(?:fewest|lowest|smallest)\b/i;
const OF_SOME = /\b(second|third|fourth|next|after|among|others?|rest|except|besides|one of|shown|drawn|named|top)\b/i;
function notExtreme(text, names, rounds) {
    const views = rounds.map((r) => r.manifest).filter(Boolean);
    const bars = views.filter((m) => Array.isArray(m.series) && m.view === 'bar');
    const elsewhere = new Set(views.filter((m) => !bars.includes(m)).flatMap((m) => Array.from(pairsOf(m).keys())));
    // Each thing the bars show of a name, as lists of [name, value].
    const lists = bars.flatMap((m) => {
        const v = (m.versus && m.versus.rows) || [], o = m.outOf || [];
        return [{ rows: m.series, cut: m.categoriesShown < m.categoriesTotal }, { rows: v.map((r) => [r[0], r[2]]) }, { rows: v.map((r) => [r[0], r[3]]) },
            { rows: o.map(([n, , all]) => [n, all]) }, { rows: o.map(([n, kept, all]) => [n, kept / all]) }];
    }).map((l) => ({ cut: l.cut, rows: l.rows.filter(([n, x]) => typeof x === 'number' && isFinite(x) && !/^other \(\d+\)$/i.test(n)).map(([n, x]) => [String(n).toLowerCase(), x]) }))
        .filter((l) => l.rows.length >= 2);   // one bar alone is neither
    const bad = [];
    let from = 0;
    for (const part of text.split(/(;|\b(?:then|while|whereas|but|followed by)\b)/i)) {
        const start = from;
        from += part.length;
        const most = MOST.exec(part), least = LEAST.exec(part), word = most || least;
        if (!word || (most && least) || OF_SOME.test(part) || /^[^.;,]*?\b(?:in|of|for|on) (?:the )?\p{Lu}/u.test(part.slice(word.index + word[0].length))) continue;
        const said = [...new Set(names.filter((x) => x.at >= start && x.at < from).map((x) => x.n))];
        if (!said.length || said.some((n) => elsewhere.has(n) || !lists.some((l) => l.rows.some((r) => r[0] === n)))) continue;
        const isSo = (n) => lists.some((l) => {
            const mine = l.rows.filter((r) => r[0] === n).map((r) => r[1]);
            if (!mine.length || (least && l.cut)) return false;
            const all = l.rows.map((r) => r[1]);
            return most ? Math.max(...mine) >= Math.max(...all) : Math.min(...mine) <= Math.min(...all);
        });
        if (said.some(isSo)) continue;
        // Who is, in a view that drew the name.
        const l = lists.find((x) => x.rows.some((r) => r[0] === said[0]));
        const top = l.cut && least ? null : l.rows.reduce((a, b) => ((most ? b[1] > a[1] : b[1] < a[1]) ? b : a));
        bad.push({ text: word[0], said: said.join(' and '), is: top ? `${top[0]} at ${top[1]}` : 'one the view does not name' });
    }
    return bad;
}

// Counts in words, from two.
const COUNTS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

// "lit, pixijs and preact diverge in 11 of 12, 11 of 11 and 11 of 11
// respectively": which name each number is for, [{ at, end, name }].
function respectively(text, names) {
    const word = text.search(/\brespectively\b/i);
    if (word < 0) return [];
    const from = text.lastIndexOf(';', word) + 1;
    const all = names.filter((x) => x.at >= from && x.end <= word);
    if (all.length < 2) return [];
    const values = Array.from(text.slice(0, word).matchAll(/\d[\d,]*(?:\.\d+)?(?: (?:out )?of (?:its |their )?\d[\d,]*)?/g), (m) => ({ at: m.index, end: m.index + m[0].length }))
        .filter((v) => v.at >= all[all.length - 1].end);
    if (values.length < 2 || values.length > all.length) return [];
    return values.map((v, i) => Object.assign(v, { name: all[all.length - values.length + i] }));
}

// "The other 22 account for 21.7% of divergences", when 21.7% of the other
// 22's own rows diverge: the rate within a group is not its part of them all.
const PART = /\b(?:accounts? for|accounting for|makes? up|making up)\b[^.;\d%]{0,30}(\d+(?:\.\d+)?)%/gi;
function wrongWhole(text, rounds) {
    const views = rounds.map((r) => r.manifest).filter((m) => m && m.view === 'bar');
    const bad = [];
    for (const m of text.matchAll(PART)) {
        const said = Number(m[1]), step = /\./.test(m[1]) ? 0.051 : 0.51;
        const near = (v) => Math.abs(v - said) <= step;
        const groups = views.filter((v) => v.shareOf).flatMap((v) => (v.outOf || []).concat(v.otherOutOf ? [['the others', ...v.otherOutOf]] : []).map(([n, kept, all]) => ({ n, kept, all, whole: v.rowsMatched })));
        const rate = groups.find((g) => near(100 * g.kept / g.all));
        // Right if some group is that part of a whole: of the rows kept, or of a view's counts.
        const part = groups.some((g) => near(100 * g.kept / g.whole)) ||
            views.some((v) => !v.shareOf && v.series.some(([, n]) => near(100 * n / v.series.reduce((t, r) => t + r[1], 0))));
        if (rate && !part) bad.push({ text: m[1] + '%', name: rate.n, kept: rate.kept, all: rate.all, whole: rate.whole });
    }
    return bad;
}

// "No rows for 14 days, about 70 missing days": 70 is the rows those days
// would have had. A count of days that everything shown gives as missing rows.
function wrongUnit(text, texts) {
    return Array.from(text.matchAll(/\b(\d+) (?:(?:missing|lost|absent|closed|empty) )?days\b/gi))
        .filter(([, n]) => texts.some((t) => new RegExp(`\\b${n} rows missing\\b`).test(t)) && !texts.some((t) => new RegExp(`\\b${n} (?:\\w+ )?days\\b`).test(t)))
        .map((m) => ({ text: m[0], n: m[1] }));
}

// "More lines than the next two modules combined": the bars after it added up.
const NEXT = new RegExp(`\\b(?:more|larger|bigger|greater|higher|longer)\\b[^.;,]{0,20}\\bthan the next (${COUNTS.join('|')}|\\d{1,2}) (?:[\\p{L}-]+ ){0,2}?(?:combined|together|put together)\\b`, 'iu');
function nextTogether(text, names, rounds) {
    const m = NEXT.exec(text);
    const who = m && names.filter((x) => x.at < m.index).pop();
    if (!who) return [];
    const n = countOf(m[1]);
    const sums = rounds.map((r) => r.manifest).filter((v) => v && v.view === 'bar' && Array.isArray(v.series)).map((v) => {
        const s = v.series.filter(([k]) => !/^other \(\d+\)$/i.test(k)).slice().sort((a, b) => b[1] - a[1]), i = s.findIndex(([k]) => String(k).toLowerCase() === who.n);
        return i >= 0 && s.length >= i + 1 + n ? [s[i][1], s.slice(i + 1, i + 1 + n).reduce((t, r) => t + r[1], 0)] : null;
    }).filter(Boolean);
    if (!sums.length || sums.some(([a, b]) => a > b)) return [];
    const [a, b] = sums[sums.length - 1];
    return [{ text: m[0], a: `${who.n} at ${a}`, b: `${+b.toPrecision(6)} for the next ${m[1]} together` }];
}

// "Far higher than every other library, which all sit at 0.045 or below", with
// videojs drawn at 0.072: a bound on the others holds of each bar the sentence
// doesn't name. Any of the answer's bar views may be the one meant.
const OTHERS = /\b(?:every|all|each)(?: of)?(?: the)? (?:others?|rest|remaining)\b|\b(?:the )?(?:others|rest) all\b/i;
function notAllOthers(text, names, nums, rounds) {
    const o = OTHERS.exec(text);
    const n = o && nums.find((x) => x.at > o.index && x.at - o.index <= 70);
    const way = n && /^\s*(?:%|ms)?\s*or (below|less|under|lower|fewer|above|more|higher)\b/i.exec(text.slice(n.at + n.text.length));
    if (!way) return [];
    const up = /above|more|higher/i.test(way[1]), said = new Set(names.map((x) => x.n));
    const breaks = rounds.map((r) => r.manifest).filter((m) => m && m.view === 'bar' && Array.isArray(m.series)).map((m) =>
        m.series.find(([k, v]) => !said.has(String(k).toLowerCase()) && (up ? v < n.value - n.step / 2 : v > n.value + n.step / 2)));
    if (!breaks.length || breaks.some((b) => !b)) return [];
    const [name, value] = breaks[breaks.length - 1];
    return [{ text: o[0], name, value }];
}

// "Eight libraries diverge in every case: alpinejs, animejs, …" and seven
// names: a count before a list must be the list's. Read only when every item
// of the list starts with a name a view drew.
const COUNTED = new RegExp(`\\b(${COUNTS.join('|')}|\\d{1,2})\\s+(?:of (?:the |all )?(?:\\d+ )?)?(?:[\\p{L}-]+ ){0,2}?[\\p{L}-]*s\\b([^.;:—–]*)(?:\\s*[—–:]\\s+)([^;—–]+)`, 'iu');
const countOf = (w) => (COUNTS.includes(w.toLowerCase()) ? COUNTS.indexOf(w.toLowerCase()) + 2 : Number(w));
const NEVER = new RegExp(`\\b(${COUNTS.join('|')}|\\d{1,2})\\s+(?:(?:of|the|other|others|remaining)\\s+)*(?:[\\p{L}-]+ )?(?:[\\p{L}-]*s )?never\\b`, 'iu');
function miscounted(text, allPairs, rounds) {
    // "Nine libraries never diverge": as many as some view drew at 0.
    const none = NEVER.exec(text);
    if (none) {
        const zeros = rounds.map((r) => r.manifest).filter((v) => v && v.view === 'bar' && Array.isArray(v.series))
            .map((v) => v.series.filter((r) => r[1] === 0).length).filter((n) => n > 0);
        if (zeros.length && !zeros.includes(countOf(none[1]))) return [{ text: none[1], said: countOf(none[1]), drawn: zeros[zeros.length - 1] }];
    }
    const m = COUNTED.exec(text);
    if (!m || /\b(including|such as|like|led by|e\.g|mostly)\b/i.test(`${m[2]} ${m[3].slice(0, 12)}`) || /\bamong (?:them|these|those)\b/i.test(m[3])) return [];
    const said = countOf(m[1]);
    const items = m[3].replace(/\([^)]*\)/g, ' ').replace(/(\d),(?=\d)/g, '$1').split(/,|\band\b|\bplus\b|&/).map((s) => s.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s));
    const first = items.map((s) => namesIn(s, allPairs)[0]);
    if (items.length < 2 || first.some((x) => !x || x.at !== 0)) return [];
    const listed = new Set(first.map((x) => x.n)).size;
    return listed === said ? [] : [{ text: m[1], said, listed }];
}

/**
 * What is wrong with a grounded answer, as one list: [{ text, kind, why }].
 * `text` is the words at fault, `why` a clause to tell the companion.
 */
export function faultsOf(evidence) {
    return evidence.flatMap((s) =>
        s.missing.map((t) => ({ text: t, kind: 'answer-unread', why: `${t} is not among the numbers shown${s.sumsTo ? ` (${s.sumsTo})` : ''}` }))
            .concat(s.mispaired.map((w) => ({ text: w.text, kind: 'answer-mispaired', why: `${w.text} is drawn for ${w.drawnFor}, not ${w.said}` })))
            .concat(s.overclaimed.map((w) => ({ text: w.text, kind: 'answer-overclaims', why: `${w.text} is ${w.kept} of ${w.all}, ${w.said != null ? `not of ${w.said}` : 'so not all or every'}: say that of the others only, and count them again` })))
            .concat(s.backwards.map((w) => ({ text: w.text, kind: 'answer-backwards', why: `"${w.text}" is the wrong way round for ${w.a} and ${w.b}` })))
            .concat(s.notExtreme.map((w) => ({ text: w.text, kind: 'answer-not-extreme', why: `"${w.text}" is said of ${w.said}, but is ${w.is}` })))
            .concat(s.miscounted.map((w) => ({ text: w.text, kind: 'answer-miscounts', why: w.drawn != null ? `it says ${w.text} never do, and ${w.drawn} are drawn at 0` : `it says ${w.text} and then names ${w.listed}` })))
            .concat(s.notAllOthers.map((w) => ({ text: w.text, kind: 'answer-overclaims', why: `"${w.text}" is not so of ${w.name}, at ${w.value}` })))
            .concat(s.wrongUnit.map((w) => ({ text: w.text, kind: 'answer-wrong-unit', why: `${w.n} is how many rows are missing, not days` })))
            .concat(s.wrongWhole.map((w) => ({ text: w.text, kind: 'answer-wrong-whole', why: `${w.text} is the rate within ${w.name}, ${w.kept} of their own ${w.all} rows; of the ${w.whole} in all they are ${+(100 * w.kept / w.whole).toPrecision(3)}%` }))));
}

// Long enough not to be found inside ordinary words: three letters, or two
// characters with a digit ("d3").
const nameLike = (n) => /\p{L}/u.test(n) && (n.length >= 3 || (n.length === 2 && /\d/.test(n)));

// Where a sentence says the names the views drew, in order.
function namesIn(text, allPairs) {
    const lower = text.toLowerCase();
    return Array.from(allPairs.keys()).filter(nameLike)
        .flatMap((n) => {
            const out = [];
            // The bar "other (11)" is "the other 11", "the others" or "the
            // remaining libraries" in a sentence.
            const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            // "11-material-color-management" is said without its number.
            const bare = /^\d+-(?=[a-z]{3})/.test(n) ? n.replace(/^\d+-/, '') : null;
            const said = /^other \(\d+\)$/.test(n) ? '(?:others?|remaining|rest|unnamed)' : bare ? `(?:${n.slice(0, n.length - bare.length)})?${esc(bare)}` : esc(n);
            const re = new RegExp(`(^|[^a-z0-9])(${said})(?=$|[^a-z0-9])`, 'g');
            let mm;
            while ((mm = re.exec(lower))) out.push({ n, at: mm.index + mm[1].length, end: mm.index + mm[0].length });
            return out;
        }).sort((a, b) => a.at - b.at)
        // The module "dom" is not said by the file "host_dom_events.cpp".
        .filter((x, _i, all) => !all.some((o) => o !== x && o.at <= x.at && o.end >= x.end && o.end - o.at > x.end - x.at));
}

/**
 * One sentence from the companion (a caption, a change note), held to the
 * same checks as an answer: numbers nothing drew, or drawn for another name,
 * go back to it once. `field` is the reply key holding the sentence; `sources`
 * are the views and text it was given, as groundAnswer's rounds.
 * Returns the reply with `json[field]`, `retried`, and `unread`: what still fails.
 */
export async function askGrounded(companion, req, field, sources, drawnText) {
    const faults = (r) => faultsOf(groundAnswer(r.json[field], sources, drawnText));
    const r = await companion.ask(req);
    if (!r.json) return r;
    let bad = faults(r);
    if (!bad.length) return Object.assign(r, { unread: [] });
    const again = await companion.ask(Object.assign({}, req, {
        user: `${req.user}\n\nYou wrote: ${JSON.stringify(r.json[field])}\nBut ${bad.map((b) => b.why).join('; ')}. Write it again using only the numbers shown.`,
    }));
    const best = again.json ? again : r;
    if (again.json) bad = faults(again);
    return Object.assign(best, { retried: true, unread: bad.map((b) => b.text) });
}

// `earlier`: what else the companion was given and may cite, which counts as
// read but is no view of this answer: the rounds of the answers before this
// one, and text Data Lens counted itself ({ text }: the field list, the notes).
export function groundAnswer(answer, rounds, drawnText, earlier = []) {
    const drawnIn = (rs) => rs.map((r) => (r.text ? drawnOf(r.text) : r.manifest ? drawnOf(drawnText(r.manifest)) : null));
    const drawn = drawnIn(rounds), before = drawnIn(earlier);
    const pairsIn = (rs) => {
        const all = new Map();
        for (const r of rs) for (const [k, vs] of pairsOf(r.manifest)) all.set(k, (all.get(k) || []).concat(vs));
        return all;
    };
    const allPairs = pairsIn(earlier.concat(rounds)), ownPairs = pairsIn(rounds);
    const lines = earlier.concat(rounds).flatMap((r) => (r.text ? r.text.split('\n').map(drawnOf) : []));
    const read = (c) => drawn.concat(before).some((d) => d && holds(d, c));
    // What its arithmetic may start from: the numbers the answer cites, and
    // those drawn for the names in the same sentence.
    const cited = claimsOf(String(answer || '')).filter((c) => c.kind === 'num' && read(c)).map((c) => c.value);
    const named = (text) => Array.from(allPairs.entries()).filter(([n]) => n.length >= 3 && !/^\d+$/.test(n) && text.toLowerCase().includes(n)).flatMap(([, vs]) => vs);
    return sentencesOf(String(answer || '')).map((text, i, all) => {
        const claims = claimsOf(text);
        let best = null, bestN = 0;
        drawn.forEach((d, i) => {
            if (!d) return;
            const n = claims.filter((c) => holds(d, c)).length;
            if (n > 0 && n >= bestN) { best = i; bestN = n; }
        });
        // "Cairo 20,076,000, Lagos 13,463,000 and Nairobi 4,735,000, about 38.3
        // million in total": the sum of the others in its sentence is the
        // companion's own, even when a view drew that sum under another name.
        const nums = claims.filter((c) => c.kind === 'num');
        const isTotal = (c) => {
            const rest = nums.filter((x) => x !== c).map((x) => x.value);
            const adds = (vs) => vs.length >= 2 && Math.abs(vs.reduce((a, b) => a + b, 0) - c.value) <= c.step / 2 + 1e-9 * c.value;
            // "Three of the 30 cities" counts cities, not people: left out of
            // a sum of millions.
            return c.kind === 'num' && (adds(rest) || (c.value >= 1e5 && adds(rest.filter((v) => v >= 1000))));
        };
        // A ratio some view drew is read off it, but "1.7 times the next" says
        // which two numbers it is of.
        const ofNext = (c) => c.kind === 'times' && /^ (?:the )?(?:next|second|runner)\b/i.test(text.slice(c.at + c.text.length));
        const unread = claims.filter((c) => !read(c) || ofNext(c));
        const pool = unread.length ? cited.concat(named(text)) : [];
        const standing = namesIn(text, allPairs);
        const multiple = (c) => {
            // A percentage may be a drawn ratio: 23.1% is 0.231 beside 0.0716.
            const values = claims.filter((x) => x.kind === 'num' || x.kind === 'pct').sort((a, b) => a.at - b.at);
            const valueOf = (x) => (x.kind === 'pct' ? [x.value, x.value / 100] : [x.value]);
            const numAfter = values.find((x) => x.at > c.at), nameAfter = standing.find((x) => x.at > c.at);
            // "1.7 times the next, the render commit (37,648)": of that number,
            // not of whatever else was drawn for "render".
            const next = numAfter && ofNext(c);
            const after = (numAfter ? valueOf(numAfter) : []).concat(nameAfter && !next ? allPairs.get(nameAfter.n) : []);
            const here = values.filter((x) => x.at < c.at).flatMap(valueOf)
                .concat(standing.filter((x) => x.at < c.at).flatMap((x) => allPairs.get(x.n)));
            // Nothing after it ("4858 ms against 280, about 17x"): any two of
            // the answer's. Nothing before: what the answer said earlier.
            // "Errors dominate: 80. … So that is 2.6x JS-behavior": what it is
            // of stands after it; what is measured may be a sentence back.
            const earlierOn = all.slice(0, i).flatMap((t) => claimsOf(t).filter((x) => x.kind === 'num' && read(x)).map((x) => x.value));
            return after.length ? multipleHolds(c, here.length || earlierOn.length ? here.concat(earlierOn) : cited, after) : workedOut(c, pool);
        };
        // "14 libraries tie at 12": how many names were drawn with a value the
        // sentence gives.
        const isTally = (c) => c.kind === 'num' && nums.some((x) => x !== c &&
            Array.from(ownPairs.values()).filter((vs) => vs.includes(x.value)).length === c.value);
        // "The filter excludes 194 rows": those it doesn't keep.
        // A side of a pair over all its rows is no category's.
        const isOverall = (c) => rounds.some((r) => r.manifest && r.manifest.versus && r.manifest.versus.overall &&
            r.manifest.versus.overall.slice(0, 2).concat(...r.manifest.versus.others.map((x) => x.slice(1))).some((v) => Math.abs(v - c.value) <= c.step / 2 + 1e-9));
        const isRest = (c) => c.kind === 'num' && rounds.some((r) => r.manifest && r.manifest.filtered && r.manifest.rowsAll - r.manifest.rowsMatched === c.value);
        // "23:00–04:00 totals 1,356, about 30%": the bars of that run added up.
        const runs = unread.length ? runSums(text, rounds) : [];
        const isRun = (c) => runs.some((r) => r.sums.concat(c.kind === 'num' ? r.whole : []).some((v) => (c.kind === 'num' ? Math.abs(v - c.value) <= c.step / 2 + 1e-9
            : c.kind === 'pct' && Math.abs(100 * v / r.whole - c.value) <= (c.step || 1) / 2 + 0.05)));
        const sumsTo = runs.map((r) => `the bars ${r.from} to ${r.to} add up to ${r.sums.map((v) => `${+v.toPrecision(8)} (${+(100 * v / r.whole).toPrecision(3)}%)`).join(`, or without ${r.to} `)}`).join('; ');
        const worked = unread.filter((c) => isRun(c) || isTotal(c) || isRest(c) || isTally(c) ||(c.kind === 'times' ? multiple(c) : workedOut(c, pool))).map((c) => c.text);
        const missing = unread.map((c) => c.text).filter((t) => !worked.includes(t));
        const seen = claims.filter((c) => read(c));
        // A number the sentence's own view doesn't have, and which of this
        // answer's views does: "price 950 and revenue 17,100" is two views.
        const elsewhere = best == null ? [] : seen.filter((c) => !holds(drawn[best], c))
            .map((c) => ({ text: c.text, at: c.at != null ? c.at : text.indexOf(c.text), round: drawn.findLastIndex((d) => d && holds(d, c)) }))
            .filter((c) => c.round >= 0 && c.at >= 0);
        return { elsewhere, text, sumsTo, wrongWhole: wrongWhole(text, rounds), wrongUnit: wrongUnit(text, drawn.concat(before).filter(Boolean).map((d) => d.text)), round: best, found: seen.map((c) => c.text), worked, missing, overclaimed: overclaimed(text, standing, rounds), backwards: backwards(text, nums).concat(nextTogether(text, standing, rounds)),notExtreme: notExtreme(text, standing, earlier.concat(rounds)), miscounted: miscounted(text, allPairs, rounds), notAllOthers: notAllOthers(text, standing, nums, rounds), mispaired: mispaired(text, seen.filter((c) => !isTotal(c) && !isOverall(c)),allPairs, ownPairs, lines) };
    });
}
