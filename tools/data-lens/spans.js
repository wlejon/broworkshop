// spans.js — which bars a sentence means when the bars have an order of their
// own: "23:00–04:00", "9am", "midnight", "Mon to Fri", "2019–2021". The sum of
// such a run is drawn nowhere and is still read off the chart; and the digits
// of "3.5 times" are not the bars 3 and 5.

const RANGE = '\\s*(?:–|—|-|to|through|until|till|and)\\s*';
const CLOCK = '(?:(\\d{1,2})(?::00)?\\s?(am|pm)|(\\d{1,2}):00|(midnight|noon))';

const MONTHS = ['Jan(?:uary)?', 'Feb(?:ruary)?', 'Mar(?:ch)?', 'Apr(?:il)?', 'May', 'June?', 'July?', 'Aug(?:ust)?', 'Sept?(?:ember)?', 'Oct(?:ober)?', 'Nov(?:ember)?', 'Dec(?:ember)?'];

const isHours =(keys) => keys.length >= 12 && keys.every((k) => /^\d{1,2}$/.test(k) && Number(k) < 24);

function hourOf(m, i) {
    if (m[i + 3]) return m[i + 3].toLowerCase() === 'noon' ? 12 : 0;
    if (m[i + 1]) return (Number(m[i]) % 12) + (m[i + 1].toLowerCase() === 'pm' ? 12 : 0);
    return Number(m[i + 2]) % 24;
}

/** The run from one key to another, going round past the last ("23 to 4"). */
function run(keys, a, b) {
    const i = keys.indexOf(a), j = keys.indexOf(b);
    if (i < 0 || j < 0) return [];
    return i <= j ? keys.slice(i, j + 1) : keys.slice(i).concat(keys.slice(0, j + 1));
}

/**
 * What `text` says of the ordered bars `keys`: [{ at, end, keys, upTo }], a
 * single bar or a run. `upTo` is a clock run's end, which "23:00–04:00" may
 * leave out: the hour that begins at four.
 */
export function spansIn(text, keys) {
    keys = keys.map(String);
    const out = [];
    const add = (m, ks, upTo) => { if (ks.length && !out.some((s) => s.at < m.index + m[0].length && s.end > m.index)) out.push({ at: m.index, end: m.index + m[0].length, keys: ks, upTo: upTo || null }); };
    if (isHours(keys)) {
        for (const m of text.matchAll(new RegExp(`\\b${CLOCK}${RANGE}${CLOCK}`, 'gi'))) {
            const b = String(hourOf(m, 5));
            add(m, run(keys, String(hourOf(m, 1)), b), b);
        }
        // "9–10am", "hours 22–5": one mark says it of both ends.
        for (const m of text.matchAll(/\b(\d{1,2})\s*(?:–|—|-|to)\s*(\d{1,2})\s?(am|pm)\b/gi)) {
            const h = (d) => String((Number(d) % 12) + (m[3].toLowerCase() === 'pm' ? 12 : 0));
            add(m, run(keys, h(m[1]), h(m[2])));
        }
        for (const m of text.matchAll(/\bhours? (\d{1,2})\s*(?:–|—|-|to|through)\s*(\d{1,2})\b/gi)) add(m, run(keys, String(Number(m[1])), String(Number(m[2]))));
        for (const m of text.matchAll(new RegExp(`\\b${CLOCK}`, 'gi'))) add(m, keys.filter((k) => Number(k) === hourOf(m, 1)));
        for (const m of text.matchAll(/\bhour (\d{1,2})\b/gi)) add(m, keys.filter((k) => Number(k) === Number(m[1])));
        return out.sort((a, b) => a.at - b.at);
    }
    // Bars "2026-03" are said as "March", "Mar 2026", "March to May". With a
    // capital, or it is the verb; with a day beside it, it is that day.
    if (keys.every((k) => /^\d{4}-\d{2}$/.test(k))) {
        const month = `(?<!\\d )\\b(${MONTHS.join('|')})(?: (\\d{4}))?\\b(?! \\d{1,2}\\b)`;
        // Without a year, one the bars have only once.
        const keyOfMonth = (w, y) => {
            const mm = '-' + String(MONTHS.findIndex((p) => new RegExp(`^(?:${p})$`).test(w)) + 1).padStart(2, '0');
            const ks = keys.filter((k) => k.endsWith(mm) && (!y || k.startsWith(y)));
            return ks.length === 1 ? ks[0] : null;
        };
        for (const m of text.matchAll(new RegExp(`${month}\\s*(?:–|—|-|to|through)\\s*${month}`, 'g'))) {
            const a = keyOfMonth(m[1], m[2] || m[4]), b = keyOfMonth(m[3], m[4]);
            if (a && b && a <= b) add(m, run(keys, a, b));
        }
        for (const m of text.matchAll(new RegExp(month, 'g'))) { const k = keyOfMonth(m[1], m[2]); if (k) add(m, [k]); }
    }
    // Words, and numbers long enough to be a year or a date.
    const said = keys.filter((k) => !/^[\d.]{1,3}$/.test(k));
    if (!said.length) return out;
    const any = `(${said.slice().sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`;
    const keyOf = (w) => said.find((k) => k.toLowerCase() === w.toLowerCase());
    for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${any}\\s*(?:–|—|-|to|through)\\s*${any}(?![\\p{L}\\p{N}])`, 'giu'))) add(m, run(keys, keyOf(m[1]), keyOf(m[2])));
    for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${any}(?![\\p{L}\\p{N}])`, 'giu'))) add(m, [keyOf(m[1])]);
    return out.sort((a, b) => a.at - b.at);
}

/** The sums of the runs a sentence names: [{ from, to, sums, whole }]; two sums where the last hour may be left out. */
export function runSums(text, rounds) {
    const out = [];
    for (const { manifest: m } of rounds) {
        if (!m || m.view !== 'bar' || !m.inOrder || m.versus || !/^(number of rows|total)\b/.test(m.measure || '')) continue;
        const v = new Map(m.series.map(([k, n]) => [String(k), n]));
        const add = (ks) => ks.reduce((t, k) => t + v.get(k), 0);
        for (const s of spansIn(text, Array.from(v.keys()))) {
            if (s.keys.length < 2) continue;
            const sums = [add(s.keys)];
            if (s.upTo && s.keys.length > 2) sums.push(add(s.keys.slice(0, -1)));
            if (!out.some((o) => o.from === s.keys[0] && o.to === s.keys[s.keys.length - 1])) out.push({ from: s.keys[0], to: s.keys[s.keys.length - 1], sums, whole: add(Array.from(v.keys())) });
        }
    }
    return out;
}
