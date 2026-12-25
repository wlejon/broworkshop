// bidi.js — the order in which right-to-left letters are seen among the others: the
// levels of Unicode's bidirectional algorithm (UAX #9) for a line that goes left to
// right. An even level is read to the right, an odd one to the left. The marks that
// set a direction by themselves are not followed: they have no say over code.

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc\u200f]|[\ud802\ud803\ud83a\ud83b][\udc00-\udfff]/;

/** Whether a text has letters that go right to left. */
export const hasRtl = (text) => RTL.test(text);

const MARK = /[\u0300-\u036f\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e4\u06e7\u06e8\u06ea-\u06ed\u0711\u0730-\u074a\u07a6-\u07b0\u07eb-\u07f3\u0816-\u082d\u0859-\u085b\u08d3-\u08ff\u200b-\u200d\u202a-\u202e\u2066-\u2069\u20d0-\u20ff\ufb1e\ufe00-\ufe0f]/;
const NEUTRAL = /[\s!"&'()*;<=>?@[\\\]^_`{|}~\u00a1\u00a6-\u00a9\u00ab\u00ac\u00ae\u00af\u00b4\u00b6-\u00b8\u00bb-\u00bf\u00d7\u00f7\u2010-\u2027\u2030-\u205e\u2190-\u2bff\u3000-\u3004\u3008-\u3020]/;

// Classes: L, R, A (an Arabic letter), E (a digit), N (an Arabic digit), S (a sign
// between digits), T (beside a number), C (a comma or point), M (a mark), O (the rest).
function classOf(text, i) {
    const c = text.charCodeAt(i);
    if (c >= 48 && c <= 57) return 'E';
    if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) return 'L';
    if (c === 43 || c === 45) return 'S';
    if (c === 44 || c === 46 || c === 47 || c === 58 || c === 0xa0) return 'C';
    if ((c >= 35 && c <= 37) || (c >= 0xa2 && c <= 0xa5) || c === 0xb0 || c === 0xb1 || (c >= 0x20a0 && c <= 0x20cf)) return 'T';
    const s = text[i];
    if (NEUTRAL.test(s)) return 'O';
    if (MARK.test(s)) return 'M';
    if (c >= 0x590 && c <= 0x8ff) {
        if ((c >= 0x660 && c <= 0x669) || c === 0x66b || c === 0x66c || c === 0x6dd) return 'N';
        if (c >= 0x6f0 && c <= 0x6f9) return 'E';
        if (c === 0x60c) return 'C';
        if (c === 0x66a) return 'T';
        return (c >= 0x600 && c <= 0x7bf) || c >= 0x860 ? 'A' : 'R';
    }
    if (c >= 0xfb1d && c <= 0xfb4f || c === 0x200f) return 'R';
    if ((c >= 0xfb50 && c <= 0xfdff) || (c >= 0xfe70 && c <= 0xfefc)) return 'A';
    // A pair of surrogates has one class: that of its first half says enough.
    const lead = c >= 0xdc00 && c < 0xe000 && i ? text.charCodeAt(i - 1) : c;
    if (lead === 0xd802 || lead === 0xd803 || lead === 0xd83a) return 'R';
    if (lead === 0xd83b) return 'A';
    return c >= 0xd800 && c < 0xe000 && lead >= 0xd83c && lead <= 0xd83e ? 'O' : 'L';
}

/** Write the levels of text[from, to) into `out`, as if the text had nothing before or after it. */
export function levels(text, from, to, out) {
    const n = to - from, t = new Array(n);
    let strong = 'L', prev = 'L';
    for (let i = 0; i < n; i++) {
        let c = classOf(text, from + i);
        if (c === 'M') c = prev;
        prev = c;
        if (c === 'L' || c === 'R' || c === 'A') strong = c;
        t[i] = c === 'E' && strong === 'A' ? 'N' : c === 'A' ? 'R' : c;
    }
    // Signs and points inside numbers, and what stands beside one.
    for (let i = 1; i < n - 1; i++) {
        if (t[i] === 'S' && t[i - 1] === 'E' && t[i + 1] === 'E') t[i] = 'E';
        else if (t[i] === 'C' && t[i - 1] === t[i + 1] && (t[i - 1] === 'E' || t[i - 1] === 'N')) t[i] = t[i - 1];
    }
    for (let i = 0; i < n;) {
        if (t[i] !== 'T') { i++; continue; }
        let k = i;
        while (k < n && t[k] === 'T') k++;
        const number = (i && t[i - 1] === 'E') || (k < n && t[k] === 'E');
        for (; i < k; i++) t[i] = number ? 'E' : 'O';
    }
    strong = 'L';
    for (let i = 0; i < n; i++) {
        if (t[i] === 'L' || t[i] === 'R') strong = t[i];
        else if (t[i] === 'E' && strong === 'L') t[i] = 'L';
        else if (t[i] === 'S' || t[i] === 'C') t[i] = 'O';
    }
    // What has no direction takes that of both its sides, or the line's.
    const side = (c) => (c === 'L' ? 'L' : 'R');
    for (let i = 0; i < n;) {
        if (t[i] !== 'O') { i++; continue; }
        let k = i;
        while (k < n && t[k] === 'O') k++;
        const both = i && k < n && side(t[i - 1]) === 'R' && side(t[k]) === 'R';
        for (; i < k; i++) t[i] = both ? 'R' : 'L';
    }
    for (let i = 0; i < n; i++) out[from + i] = text[from + i] === '\t' || t[i] === 'L' ? 0 : t[i] === 'R' ? 1 : 2;
    return out;
}

/** Things with a `level`, in the order they are written, put in the order they are seen from left to right. */
export function reorder(items) {
    const out = items.slice();
    for (let level = out.reduce((m, r) => Math.max(m, r.level), 0); level > 0; level--) {
        for (let i = 0; i < out.length;) {
            if (out[i].level < level) { i++; continue; }
            let k = i;
            while (k < out.length && out[k].level >= level) k++;
            for (let a = i, b = k - 1; a < b; a++, b--) [out[a], out[b]] = [out[b], out[a]];
            i = k;
        }
    }
    return out;
}
