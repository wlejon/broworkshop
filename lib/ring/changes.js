// changes.js — bells rung in changes, full circle, by people on ropes: the order, the time each strikes, and how it swings.
//
//   import { METHODS, changes, ringing, swing } from '/lib/ring/changes.js';
//   const rows = changes('Plain Bob Doubles', { calls: 'pppb pppb pppb', cover: true });     // 120 rows, no two alike
//   const blows = ringing([...rounds(6, 8), ...rows], { gap: 0.28 });        // [{ bell, at, hand, row, place, hard }]
//   const angle = swing({ wide: 1.2, next: 2.1 });                          // degrees from hanging, by the seconds since its blow
//
// A row is bells by number, 0 the lightest. A bell can only move one place from one row to the next, since it weighs hundreds
// of kilos and goes once round for each blow: all of change ringing comes of that.

/** `lead` is what stays at each change: 'x' all swap, else the places that stand (from 1). `plain`, `bob` and `single` end a lead. */
export const METHODS = {
    'Plain Hunt Minimus': { bells: 4, lead: 'x 14 x 14 x 14 x', plain: '14' },
    'Plain Bob Minimus': { bells: 4, lead: 'x 14 x 14 x 14 x', plain: '12' },
    'Plain Bob Doubles': { bells: 5, lead: '5 1 5 1 5 1 5 1 5', plain: '125', bob: '145' },
    'Grandsire Doubles': { bells: 5, lead: '3 1 5 1 5 1 5 1 5', plain: '1' },
    'Plain Bob Minor': { bells: 6, lead: 'x 16 x 16 x 16 x 16 x 16 x', plain: '12', bob: '14', single: '1234' },
    'Plain Bob Triples': { bells: 7, lead: '7 1 7 1 7 1 7 1 7 1 7 1 7', plain: '127', bob: '147', single: '12347' },
    'Plain Bob Major': { bells: 8, lead: 'x 18 x 18 x 18 x 18 x 18 x 18 x 18 x', plain: '12', bob: '14', single: '1234' },
};
const CALLS = { p: 'plain', b: 'bob', s: 'single' };

/** From one row to the next: those in the places named stay, the others change in pairs. */
export function change(row, stay) {
    const still = new Set(stay === 'x' ? [] : Array.from(stay, (c) => Number(c) - 1)), next = row.slice();
    for (let i = 0; i < row.length;) if (still.has(i)) i++; else { if (i + 1 >= row.length || still.has(i + 1)) throw new Error(`'${stay}' leaves place ${i + 1} nobody to change with`); next[i] = row[i + 1]; next[i + 1] = row[i]; i += 2; }
    return next;
}
/** The lightest down to the heaviest, `times` over. */
export const rounds = (bells, times = 1) => Array.from({ length: times }, () => Array.from({ length: bells }, (_, i) => i));

/**
 * The rows of a method after rounds, to where rounds come back or the calls are done. `calls` has a letter for each lead:
 * p plain, b bob, s single; without them it is the plain course. `cover` puts the heaviest behind, always last.
 */
export function changes(method, { calls = '', cover = false } = {}) {
    const m = typeof method === 'string' ? METHODS[method] : method; if (!m) throw new Error(`no method '${method}': ${Object.keys(METHODS).join(', ')}`);
    const said = calls.replace(/\s/g, '').toLowerCase(), home = rounds(m.bells)[0].join(), out = []; let row = rounds(m.bells)[0];
    for (let lead = 0; lead < 400 && (said ? lead < said.length : true); lead++) {
        const call = said ? CALLS[said[lead]] : 'plain'; if (!m[call]) throw new Error(`no call '${said[lead]}' in this method`);
        for (const stay of [...m.lead.split(' '), m[call]]) { row = change(row, stay); out.push(row); if (row.join() === home) return finish(); }
    }
    return finish();
    function finish() { return cover ? out.map((r) => [...r, m.bells]) : out; }
}
/** Whether no row comes twice. */
export const isTrue = (rows) => new Set(rows.map((r) => r.join())).size === rows.length;

/**
 * When each bell strikes. `gap` s from one to the next; at every second row (handstroke) the first waits one gap more, which is
 * how ringing breathes. The ringers are people: `sure` 1 as a good band is, some 14 ms off by chance; each with a habit of his own, and later by a
 * little when he must hold his bell up to go back a place, sooner when he cuts it in. Gives blows in time, `hard` near 1.
 */
export function ringing(rows, { gap = 0.28, sure = 1, seed = 1, at = 0.5 } = {}) {
    let s = (Math.imul(seed, 48271) ^ 0x51ed27) >>> 0; const r = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }, bell = () => (r() + r() + r() + r() - 2) * 1.73;
    for (let i = 0; i < 9; i++) r();
    const n = rows[0].length, habit = Array.from({ length: n }, () => [bell() * 0.006, bell() * 0.006]), off = 0.014 / sure, was = new Array(n).fill(0), out = []; let t = at;
    rows.forEach((row, k) => {
        const hand = k % 2 === 0; if (hand && k) t += gap;
        row.forEach((b, place) => {
            const before = k ? rows[k - 1].indexOf(b) : place, moves = place - before;
            // Half of a slip is carried into the next blow, which is made to mend it.
            was[b] = -0.35 * was[b] + bell() * off; out.push({ bell: b, at: t + habit[b][hand ? 0 : 1] / sure + was[b] + moves * 0.004 / sure, hand, row: k, place, hard: 1 + 0.06 * bell() + (hand ? -0.03 : 0.03) }); t += gap;
        });
    });
    return out.sort((a, b) => a.at - b.at);
}

/**
 * A bell going round: degrees from hanging (180: mouth up), by the seconds since a blow, till the next one `next` s later,
 * which it swings to the other way. It falls from standing nearly on its head, and the clapper catches it up at `strikes`
 * degrees on its way up again.
 */
export function swing({ wide = 1, next = 2, strikes = 115 } = {}) {
    // A bell on its headstock swings as a pendulum of about its own width.
    const k = Math.sqrt(9.81 / (0.95 * wide)), lead = Math.atanh(Math.sin(strikes * Math.PI / 360)) / k, angle = (t) => 2 * Math.asin(Math.tanh(k * (t + lead))) * 180 / Math.PI;
    return (t) => Math.min(angle(t), -angle(t - next));
}

/**
 * Where a listener is, seen from a swinging bell: `turn` degrees round from the way it swings, `up` degrees above it. Gives `from` and
 * `round`, functions of time as `sound()` (strike.js) takes them. `hand` false for the stroke that goes the other way.
 */
export function facing(angle, { turn = 0, up = 0, hand = true } = {}) {
    const R = Math.PI / 180, d = [Math.cos(turn * R) * Math.cos(up * R) * (hand ? 1 : -1), Math.sin(turn * R) * Math.cos(up * R), Math.sin(up * R)];
    // The bell's top leans one way as its mouth goes the other; it is struck on the side it goes to.
    const at = (t) => { const a = angle(t) * R, c = Math.cos(a), s = Math.sin(a); return [d[0] * c + d[2] * s, d[1], -d[0] * s + d[2] * c]; };
    let last = null;
    return { from: (t) => Math.acos(Math.max(-1, Math.min(1, at(t)[2]))) / R, round: (t) => { const [x, y] = at(t); let a = Math.atan2(y, x) / R; if (last !== null) a += 360 * Math.round((last - a) / 360); last = a; return a; } };
}
