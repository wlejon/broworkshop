// day.js — a forecast read for somebody who is about to go out: what to wear, what to take along, and when that changes.
//
//   import { readForecast } from '/lib/forecast/day.js';
//   const f = readForecast({ place: { name: 'Saltham', lat: 54, lon: -1 }, date: '2027-03-09', zone: 0,
//       hours: [{ temp: 6, wind: 14, cloud: 0.4, rain: 0 }, ...] });         // one an hour from midnight of `date`, as many days as there are
//   const p = f.plan(7.5);       // at half past seven: { wear, take, turns, says: ['Coat.', 'Rain from three. Take the umbrella.'], ... }
//   f.at(15.2);                  // the weather then, with `sun` and `moon` (degrees up), `felt`, `need`
//
// Hours are counted from the first midnight and go on past 24. In an hour: `temp` °C, `wind` km/h, `cloud` 0 to 1, `rain` mm, `snow` mm (of water),
// `sight` km, `thunder` 0 to 1; what is left out is a still, clear, dry day with nothing in the air.
//
// What is worn follows from what a body loses: walking at an easy pace makes about 87 W for each m² that must leave through clothes and the air about them, from a skin
// of 33 degrees. So the clothes needed (in clo, 1 a business suit) grow by one for every 13.5 degrees, wind takes the still air away, and the sun gives some back.
import { altitude, moonPhase } from '/lib/sky/index.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, u) => a + (b - a) * u;
/** What there is to wear over trousers and shoes, thin to thick: `clo` of the whole outfit, `short` how one would call it. */
export const WEAR = [
    { name: 'tee', clo: 0.32, short: 'T-shirt' }, { name: 'shirt', clo: 0.55, short: 'shirt' }, { name: 'jumper', clo: 0.85, short: 'jumper' },
    { name: 'jacket', clo: 1.15, short: 'jacket' }, { name: 'coat', clo: 1.55, short: 'coat' }, { name: 'winter', clo: 2.2, short: 'big coat' },
];
/** The clothes a walk needs, in clo. `sun` 0 to 1: how much of it falls on one. */
export function clothesFor({ temp, wind = 0, sun = 0 }) { const air = 0.7 / (1 + (wind + 4) / 22) ** 0.8; return (33 - temp - 5 * sun) / 13.5 - air; }
/** As the wind makes it feel (the usual formula, below 10 degrees and above 5 km/h). */
export const feltAs = ({ temp, wind = 0 }) => (temp > 10 || wind < 5 ? temp : 13.12 + 0.6215 * temp - 11.37 * wind ** 0.16 + 0.3965 * temp * wind ** 0.16);
const step = (need) => { let k = 0; while (k < WEAR.length - 1 && need > WEAR[k].clo + 0.17) k++; return k; };
const NUMBERS = ['midnight', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'noon'];
/** An hour as one says it: 'three', 'noon', 'half past nine'. */
export function hourWord(h) { const q = Math.round((((h % 24) + 24) % 24) * 2) / 2, n = Math.floor(q) % 24, w = NUMBERS[n > 12 ? n - 12 : n]; return q % 1 ? (n === 0 || n === 12 ? `half past twelve` : `half past ${w}`) : w; }

export function readForecast({ place, date, zone = 0, hours }) {
    if (!hours?.length) throw new Error('a forecast needs hours'); const start = Date.parse(date + 'T00:00:00Z') - zone * 3600e3, KEYS = { temp: 10, wind: 0, cloud: 0, rain: 0, snow: 0, sight: 30, thunder: 0 }, last = hours.length - 1; if (Number.isNaN(start)) throw new Error(`'${date}' is no date`);
    const suns = new Map(), up = (what, h) => { const k = what + Math.round(h * 4); if (!suns.has(k)) suns.set(k, altitude(what, place, start + Math.round(h * 4) / 4 * 3600e3)); return suns.get(k); };
    /** The weather at an hour, between the ones given. */
    function at(h) {
        const x = clamp(h, 0, last), i = Math.min(last, Math.floor(x)), a = hours[i], b = hours[Math.min(last, i + 1)], out = { h }; for (const [k, d] of Object.entries(KEYS)) out[k] = lerp(a[k] ?? d, b[k] ?? d, x - i);
        out.sun = up('sun', h); out.moon = up('moon', h); out.shine = clamp(Math.sin(Math.max(0, out.sun) * Math.PI / 180) * 1.6) * (1 - clamp(out.cloud * 1.15 - 0.1)); out.felt = feltAs(out); out.need = clothesFor({ temp: out.temp, wind: out.wind, sun: out.shine }); out.step = step(out.need); return out;
    }
    const falls = (w) => w.rain + w.snow, wet = (w) => falls(w) >= 0.15;
    /** Rain and snow between two hours, as spells: { from, to, sum, most, snow }. Two with less than an hour and a half between them are one. */
    function spells(a, b) {
        const out = []; let cur = null; for (let h = a; h <= b + 1e-9; h += 0.25) { const w = at(h); if (wet(w)) { if (cur && h - cur.to <= 1.5) cur.to = h; else out.push(cur = { from: h, to: h, sum: 0, most: 0, snow: 0 }); cur.sum += falls(w) / 4; cur.snow += w.snow / 4; cur.most = Math.max(cur.most, falls(w)); } }
        return out.filter((s) => s.sum > 0.2).map((s) => ({ ...s, to: s.to + 0.25, snow: s.snow > s.sum / 2 }));
    }
    /** What is put on for an hour's weather: { body, umbrella (up), hood, hat, scarf, gloves, shades, boots }. Under a wind that turns umbrellas (45 km/h) it is the raincoat and its hood. */
    function dress(h, { ready = false, step: given = null } = {}) {
        const w = at(h), k = given ?? w.step, blown = w.wind > 45, rain = wet(w) && w.snow <= w.rain; return { body: rain && blown && k < 5 ? 'raincoat' : WEAR[k].name, umbrella: rain && !blown && !ready, hood: rain && blown, hat: k >= 5 ? 'wool' : k <= 1 && w.shine > 0.55 ? 'sun' : null, scarf: k >= 5 || (k === 4 && w.felt < 3), gloves: k >= 5 && w.felt < 1, shades: w.shine > 0.7, boots: w.snow > 0.1 || (rain && w.rain > 1.5) };
    }
    /** A whole day in what one would take from the peg in the morning: { body, umbrella, hat, scarf, high, low, rain, snow }. `n` 0 is the day of `date`. */
    function peg(n) {
        const all = [], out = []; for (let h = n * 24; h < Math.min(hours.length, n * 24 + 24); h++) { const w = at(h); all.push(w); if (h % 24 >= 8 && h % 24 <= 19) out.push(w); } if (!out.length) return null;
        const need = out.map((w) => w.need).sort((a, b) => b - a), k = step(need[Math.floor(out.length / 4)]), s = spells(n * 24 + 7.5, n * 24 + 20), sum = s.reduce((v, q) => v + q.sum, 0), windy = Math.max(...out.map((w) => w.wind)) > 45, snow = s.some((q) => q.snow), shine = out.reduce((v, w) => v + w.shine, 0) / out.length;
        return { n, body: sum > 0.6 && !snow && windy && k < 5 ? 'raincoat' : WEAR[k].name, umbrella: sum > 0.6 && !snow && !windy, hat: k >= 5 ? 'wool' : k <= 1 && shine > 0.4 ? 'sun' : null, scarf: k >= 5, high: Math.round(Math.max(...all.map((w) => w.temp))), low: Math.round(Math.min(...all.map((w) => w.temp))), rain: sum, snow, day: new Date(start + zone * 3600e3 + n * 864e5) };
    }
    /** For somebody at the door at `now`, out for `out` hours at most and home by eleven. In the night it is for the morning after, from seven. */
    function plan(now, { out = 13 } = {}) {
        const hour = ((now % 24) + 24) % 24, asleep = hour >= 21.5 || hour < 5, from = asleep ? now + ((31 - hour) % 24) : now, day = Math.floor(from / 24), to = Math.min(last, from + out, day * 24 + 23), here = at(from), list = []; if (asleep) { const k = WEAR.findIndex((q) => q.name === peg(day)?.body); if (k >= 0) here.step = k; } for (let h = from; h <= to; h += 0.25) list.push(at(h));
        const wear = dress(from, { ready: asleep, step: here.step }), wets = spells(from, to), first = wets[0] ?? null, soon = first && first.from - from < 0.6, sunk = list.filter((w) => w.h > from + 1), later = sunk.length ? sunk.reduce((m, w) => (w.need > m.need ? w : m)) : here, mild = sunk.length ? sunk.reduce((m, w) => (w.need < m.need ? w : m)) : here;
        const most = (k, d = -Infinity) => list.reduce((m, w) => (w[k] > m[k] ? w : m), { [k]: d }), gale = most('wind'), storm = most('thunder', 0), thick = list.filter((w) => w.sight < 1.2), take = [], turns = [];
        if (first && !first.snow) { const blown = at((first.from + first.to) / 2).wind > 45; if (soon) { if (!blown) wear.umbrella = !asleep; } else take.push(blown ? 'raincoat' : 'umbrella'); turns.push({ at: (first.from + first.to) / 2, why: 'rain', wear: dress((first.from + first.to) / 2) }); }
        else if (first && !soon) turns.push({ at: (first.from + first.to) / 2, why: 'snow', wear: dress((first.from + first.to) / 2) });
        if (later.step > here.step + (here.step === 0 ? 1 : 0) && later.need > here.need + 0.28) { if (!take.includes('raincoat')) take.push(WEAR[later.step].name); turns.push({ at: later.h, why: 'cold', wear: dress(later.h) }); }
        else if (mild.step < here.step - 1) turns.push({ at: mild.h, why: 'warm', wear: dress(mild.h) });
        const k = here.step, body = wear.body === 'raincoat' ? 'Raincoat, hood up.' : ['No coat.', 'No coat.', 'No coat. A jumper.', 'A jacket will do.', 'Coat.', 'Big coat, hat, gloves.'][k], w = hourWord, says = [];
        /* Whole hours, and on the safe side of them. */ const e = (h) => w(Math.floor(h + 0.3)), l = (h) => w(Math.ceil(h - 0.3)), span = (s) => (s.from - from < 0.6 ? (s.to >= to - 0.5 ? 'all day' : `till ${l(s.to)}`) : s.to >= to - 0.5 ? `from ${e(s.from)} on` : s.to - s.from < 1.6 ? `about ${w((s.from + s.to) / 2)}` : `from ${e(s.from)} to ${l(s.to)}`), dark = list.find((q) => q.sun < -1)?.h ?? null, bright = list.filter((q) => q.sun > 3), grey = bright.length && bright.every((q) => q.cloud > 0.75);
        if (storm.thunder > 0.3) says.push(`Thunder about ${w(storm.h)}.`, take.includes('umbrella') ? 'Be in by then.' : ''); else if (first?.snow) says.push(`Snow ${span(first)}.`); else if (first) { const one = first.most < 0.6 ? 'Drizzle' : first.most > 4 ? 'Hard rain' : 'Rain'; says.push(`${one} ${span(first)}.`, take.includes('umbrella') ? 'Take the umbrella.' : take.includes('raincoat') ? 'Too much wind for an umbrella.' : ''); }
        else if (gale.wind > 50) says.push(`Hold on to your hat ${gale.h - from < 1.5 ? 'now' : `about ${w(gale.h)}`}.`); else if (thick.length > 2) { const end = thick.at(-1).h; says.push(thick[0].h - from > 1 ? `Fog from ${w(thick[0].h)}.` : end >= to - 0.5 ? 'Fog all day.' : `Fog till ${l(end)}${at(end + 2.5).shine > 0.3 ? ', then sun' : ''}.`); }
        const cold = turns.find((q) => q.why === 'cold'), warm = turns.find((q) => q.why === 'warm'); if (cold && says.length < 2) { const from1 = list.find((q) => q.h > from + 1 && q.step >= later.step); says.push(`Cold from ${w(from1.h)}: take ${WEAR[later.step].name === 'jumper' ? 'a' : 'the'} ${WEAR[later.step].short}.`); } else if (warm && !says.length) says.push(`Too warm for it by ${w(list.find((q) => q.step <= mild.step + 1 && q.h > from).h)}.`);
        if (!says.length) { const top = most('temp'); says.push(grey && (asleep || hour < 17) ? 'Grey, dry, and no surprises.' : top.temp > 27 ? `Hot by ${w(list.find((q) => q.temp > top.temp - 2).h)}. Keep to the shade.` : bright.length && bright.reduce((v, q) => v + q.shine, 0) / bright.length > 0.4 ? (hour < 14 ? 'Sun all day.' : 'Sun till evening.') : asleep || hour < 12 ? 'Dry all day.' : hour < 17 ? 'Dry from here on.' : 'A dry evening.'); }
        return { now, from, to, asleep, wear: asleep ? { ...wear, body: 'gown', umbrella: false, hood: false, hat: null, scarf: false, gloves: false, shades: false, boots: false } : wear, put: wear, take, turns: turns.sort((a, b) => a.at - b.at), spells: wets, dark, gale: gale.wind, thunder: storm.thunder > 0.3 ? storm.h : null, says: [(asleep ? (hour < 5 ? 'Later: ' : 'Tomorrow: ') + body[0].toLowerCase() + body.slice(1) : body), says.filter(Boolean).join(' ')] };
    }
    return { place, date, zone, hours, at, plan, dress, peg, spells, days: Math.ceil(hours.length / 24), moment: (h) => start + h * 3600e3, moonAge: (h) => moonPhase(start + h * 3600e3) };
}
