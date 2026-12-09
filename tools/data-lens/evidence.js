// evidence.js — each sentence of an answer tied to the view that showed it.
//
// The companion answers from the numbers Data Lens drew, round by round. Here
// every sentence's checkable claims (dates, and numbers of two digits or more)
// are looked up in what each round drew: the round that holds most of them is
// the sentence's evidence, and a claim no round drew is marked as not read off
// any view. Multiples ("4x") are the companion's own arithmetic and are left
// alone; a number written rounded ("about 668", "114.5 million") matches the
// drawn value it rounds.
//
//   groundAnswer(answer, rounds, drawnText) ->
//     [{ text, round: index | null, found: [token], missing: [token] }]

const SCALE = { thousand: 1e3, k: 1e3, million: 1e6, m: 1e6, billion: 1e9, bn: 1e9, b: 1e9 };

function sentencesOf(text) {
    const out = [];
    const re = /[^.!?]+(?:[.!?]+(?=\s|$)|$)/g;
    let m;
    // A decimal point is not a sentence end: split only before a space.
    const glued = text.replace(/(\d)\.(\d)/g, '$1\u0000$2');
    while ((m = re.exec(glued))) {
        const s = m[0].replace(/\u0000/g, '.');
        if (s.trim()) out.push(s);
    }
    return out;
}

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
    const re = /(\d[\d,]*(?:\.\d+)?)(\s*(?:%|x\b|×|thousand\b|million\b|billion\b|bn\b|[kKmMbB]\b))?/g;
    let m;
    while ((m = re.exec(s))) {
        const at = m.index;
        if (dateSpans.some(([x, y]) => at >= x && at < y)) continue;
        if (at > 0 && /[\w.-]/.test(s[at - 1]) && !/\s/.test(s[at - 1])) continue;   // inside a word or a range's tail is fine, a name like "id[1]" is not
        const raw = m[1].replace(/,/g, '');
        if (!/\d/.test(raw)) continue;
        const suffix = (m[2] || '').trim().toLowerCase();
        if (suffix === 'x' || suffix === '×') continue;
        const n = parseFloat(raw);
        const decimals = (raw.split('.')[1] || '').length;
        if (!suffix && decimals === 0 && Math.abs(n) < 10) continue;   // "two", "3 stores": not a reading
        if (!suffix && decimals === 0 && n >= 1900 && n <= 2100) continue; // a year
        const scale = SCALE[suffix] || 1;
        claims.push({ kind: suffix === '%' ? 'pct' : 'num', text: m[0].trim(), value: n * scale, step: Math.pow(10, -decimals) * scale });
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
    return { text, nums };
}

function holds(drawn, c) {
    if (c.kind === 'date') return drawn.text.includes(c.value);
    if (c.kind === 'monthday') return drawn.text.includes(c.value);
    const want = c.value;
    return drawn.nums.some((d) => {
        const v = Math.abs(d);
        // Written to a precision: the drawn value rounds to it, or is within
        // half a percent (an answer may round 667.9 to "about 668").
        return Math.abs(v - Math.abs(want)) <= c.step / 2 + 1e-9 || (v && Math.abs(v - Math.abs(want)) / v <= 0.005);
    });
}

export function groundAnswer(answer, rounds, drawnText) {
    const drawn = rounds.map((r) => (r.manifest ? drawnOf(drawnText(r.manifest)) : null));
    return sentencesOf(String(answer || '')).map((text) => {
        const claims = claimsOf(text);
        let best = null, bestN = 0;
        drawn.forEach((d, i) => {
            if (!d) return;
            const n = claims.filter((c) => holds(d, c)).length;
            if (n > 0 && n >= bestN) { best = i; bestN = n; }
        });
        const missing = claims.filter((c) => !drawn.some((d) => d && holds(d, c))).map((c) => c.text);
        const found = claims.filter((c) => !missing.includes(c.text)).map((c) => c.text);
        return { text, round: best, found, missing };
    });
}
