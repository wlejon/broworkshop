// apps/scope/wishes.js: a sentence as what the page is to do, or as a question to lib/signal's study. No DOM.
//
//     understand('remove everything above 5 kHz', { rec, part, spectrum })    // { act: 'filter', spec, say }
//
// `part()` gives the stretch in question as { x, rate, from }. What comes back has `act`: 'ask' with `question` ('' for
// all there is), 'filter' with `spec` (null for none), 'hum', 'look' or 'select' or 'play' with `span`, 'stop', 'save',
// 'column', 'compare', 'orders', 'report', 'tab', 'record', 'count', 'tempo' or 'tell'; and `say`, the reply where it is known already.

import { asksFor } from '/lib/signal/study.js';
import { say, sayTime } from '/lib/signal/common.js';
import { heard, Lost, numbered, plainly } from '/lib/kit/plainly.js';

const hz = (f) => (f >= 1000 ? `${say(f / 1000, 4)} kHz` : `${say(f, 4)} Hz`), SHARE = 1.5;
const CANNOT = [
    [/\b(?:louder|quieter|volume|normali[sz]e|amplify|boost|gain|more bass|more treble|less treble|equali[sz]er)\b/, 'Its loudness cannot be changed here; “cut below 100 Hz” or “cut above 5 kHz” takes a part of it out'],
    [/\b(?:slower|faster|speed (?:it )?up|slow (?:it )?down|half speed|backwards?|reverse|pitch (?:it )?(?:up|down)|higher pitch|lower pitch)\b/, 'It is played as fast as it was recorded; nothing here changes that'],
    [/^(?:delete|trim|cut off|cut out|crop|erase|split|join|merge|fade) (?!.*\b(?:hum|hz|khz|above|below)\b)/, 'Nothing is cut out of a recording here; “save the first 2 seconds” writes just that part'],
    [/^(?:remove|take out|get rid of|filter out|cut|clean|reduce) .*\b(?:voice|speech|singing|music|drums?|clicks?|crackle|echo|reverb|wind|silence|breath\w*|birds?|cars?|traffic|clap\w*|knock\w*)\b/, 'Only what lies at other frequencies can be taken out: the hum, or all above, below or between so many Hz'],
    [/\b(?:what (?:song|bird|animal|instrument|language|machine|voice|word|kind of sound)|who (?:is|says|plays|sings)|transcri\w*|what (?:is|does) (?:he|she) say)\b/, 'What it is is not known here, only what is in it: tones, hum, knocks, and when'],
];
const T = String.raw`(\d+(?:\.\d+)?) ?(ms|milliseconds?|s|secs?|seconds?|m|mins?|minutes?|h|hours?)?`, times = (n, unit = 's') => Number(n) * (/^ms|^milli/.test(unit) ? 0.001 : /^m/.test(unit) ? 60 : /^h/.test(unit) ? 3600 : 1);
/** The stretch that words name, in seconds, or null. */
function spanIn(t, seconds) {
    let m;
    if ((m = new RegExp(`(?:from |between )?${T} ?(?:to|and|until|till|-|–) ?${T}`).exec(t))) { const unit = m[4] || 's', a = times(m[1], m[2] || unit), b = times(m[3], unit); return a < b ? [a, b] : null; }
    if ((m = new RegExp(`(?:the )?(first|last|beginning|end) (?:${T})?`).exec(`${t} `)) && (m[2] || m[3])) { const n = times(m[2], m[3]); return m[1] === 'first' ? [0, n] : [seconds - n, seconds]; }
    if (/\bfirst (?:one )?(?:second)\b/.test(t)) return [0, 1];
    if (/\blast (?:one )?(?:second)\b/.test(t)) return [seconds - 1, seconds];
    if (/\b(?:the )?first half\b/.test(t)) return [0, seconds / 2];
    if (/\b(?:the )?(?:second|last|other) half\b/.test(t)) return [seconds / 2, seconds];
    if (/\b(?:the )?(?:beginning|start)\b/.test(t)) return [0, seconds / 10];
    if (/\b(?:the )?end\b/.test(t)) return [seconds * 0.9, seconds];
    if ((m = new RegExp(`(?:at|around|near|from|after) ${T}`).exec(t))) { const at = times(m[1], m[2]); return /from|after/.test(m[0]) ? [at, seconds] : [at - seconds / 20, at + seconds / 20]; }
    return null;
}
const NOTES = ['C', 'C sharp', 'D', 'E flat', 'E', 'F', 'F sharp', 'G', 'A flat', 'A', 'B flat', 'B'];
/** The note a frequency is, with how far off it is. */
export function noteOf(f) {
    const k = 69 + 12 * Math.log2(f / 440), n = Math.round(k), cents = Math.round(100 * (k - n));
    return `${NOTES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}${Math.abs(cents) < 3 ? '' : `, ${Math.abs(cents)} cents too ${cents > 0 ? 'high' : 'low'}`}`;
}
/** When it is loudest, by stretches of 50 ms or a hundredth of it; [time, level]. */
function loudest({ x, rate, from }, least = false) {
    const wide = Math.max(4, Math.round(Math.min(0.05 * rate, x.length / 20))), out = [0, least ? Infinity : -1];
    for (let i = 0; i + wide <= x.length; i += wide) { let s = 0; for (let k = i; k < i + wide; k++) s += x[k] * x[k]; const v = Math.sqrt(s / wide); if (least ? v < out[1] : v > out[1]) { out[0] = from + (i + wide / 2) / rate; out[1] = v; } }
    return out;
}
const levels = ({ x }) => { let lo = Infinity, hi = -Infinity, s = 0, q = 0, a = 0, b = 0; for (let i = 0; i < x.length; i++) { const v = x[i]; if (v < lo) { lo = v; a = i; } if (v > hi) { hi = v; b = i; } s += v; q += v * v; } return { lo, hi, a, b, mean: s / x.length, rms: Math.sqrt(q / x.length) }; };

function wish(sentence, { rec, part, spectrum }) {
    const t = numbered(sentence).toLowerCase().replace(/[?!]+/g, ' ').replace(/\bkilo ?hertz\b/g, 'khz').replace(/\bhertz\b/g, 'hz').replace(/(\d) ?k\b(?!hz)/g, '$1 khz').replace(/\s+/g, ' ').trim(), top = rec.rate / 2, unit = rec.unit ? ` ${rec.unit}` : '', tell = (text, more) => ({ act: 'tell', say: text, ...more });
    let m;
    const is = (form) => (m = new RegExp(`^(?:${form})$`).exec(t)), F = String.raw`(\d+(?:\.\d+)?) ?(k?hz)?`, freq = (n, u) => Number(n) * (u === 'khz' ? 1000 : 1);
    for (const [re, hint] of CANNOT) if (re.test(t)) throw new Error(hint);

    // ---- the filter ----
    const inside = (f) => { if (!(f > 0 && f < 0.45 * rec.rate)) throw new Error(`The recording goes up to ${hz(top)}; ${hz(f)} is not in it`); return f; };
    const CUT = '(?:remove|take out|get rid of|filter out|filter|cut(?: off)?|drop|kill|block|suppress)', KEEP = '(?:keep|leave|pass|let through|only(?: keep| hear)?|hear only|play only|keep only|just)';
    if (is('(?:no|remove the|remove all|take (?:out|off|away) the|turn off the|switch off the|clear the|without(?: the| a)?|undo the) filters?|(?:back to )?(?:the )?original(?: sound)?|as it was|undo|unfiltered')) return { act: 'filter', spec: null, say: 'Without a filter' };
    if (is(`${CUT} (?:the |that |this )?(?:mains )?(?:hum|buzz|humming|buzzing|mains|power line noise|drone)(?: (?:noise|sound|out|away))?(?: please)?|clean it(?: up)?|take the (?:hum|buzz) (?:out|away)`)) return { act: 'hum' };
    if (is(`${CUT} (?:the |all (?:the )?|some )?(?:background )?(?:noise|hiss|static|hissing)(?: (?:out|away))?|make it (?:clearer|cleaner)|denoise(?: it)?|clean (?:up )?the (?:sound|noise|recording)`)) throw new Error('Noise is spread over all of it; “cut above 5 kHz” takes most of a hiss out, “remove the hum” the hum');
    const above = `(?:(?:everything|all|anything|what is|frequencies|the frequencies|sounds?) )*(?:above|over|higher than)`, below = `(?:(?:everything|all|anything|what is|frequencies|the frequencies|sounds?) )*(?:below|under|lower than)`;
    const hear = (note, said) => `${note || `${said} is taken out; `}${!rec.sound ? 'the filtered line lies over the other' : note ? '“Play it” to hear' : '“play it” to hear'}`;
    const low = (f, note = '') => ({ act: 'filter', spec: { type: 'lowpass', pass: inside(f), stop: Math.min(f * SHARE, (f + top) / 2) }, say: hear(note, `What is above ${hz(f)}`) }), high = (f, note = '') => ({ act: 'filter', spec: { type: 'highpass', pass: inside(f), stop: f / SHARE }, say: hear(note, `What is below ${hz(f)}`) });
    if (is(`${CUT} ${above} ${F}`) || is(`${KEEP} ${below} ${F}`) || is(`low[- ]?pass(?: filter)?(?: at| of)? ${F}`) || is(`${CUT} (?:the )?(?:highs|treble|high (?:frequencies|tones|sounds|notes)) ${`(?:above|over) ${F}`}`)) return low(freq(m[1], m[2]));
    if (is(`${CUT} ${below} ${F}`) || is(`${KEEP} ${above} ${F}`) || is(`high[- ]?pass(?: filter)?(?: at| of)? ${F}`)) return high(freq(m[1], m[2]));
    if (is(`${KEEP} (?:(?:everything|what is|the part|frequencies) )?(?:between |from )?${F} ?(?:to|and|-|–) ?${F}`) && m[4] || is(`band[- ]?pass(?: filter)?(?: from| between)? ${F} ?(?:to|and|-|–) ?${F}`)) { const a = freq(m[1], m[2] || m[4]), b = inside(freq(m[3], m[4])); if (!(a < b)) return null; return { act: 'filter', spec: { type: 'bandpass', pass: [a, b], stop: [a / SHARE, Math.min(b * SHARE, (b + top) / 2)] }, say: `Only ${hz(a)} to ${hz(b)} is left; “play it” to hear` }; }
    if (is(`${CUT} (?:(?:everything|what is|the part|frequencies) )?(?:between |from )?${F} ?(?:to|and|-|–) ?${F}`) && m[4]) { const a = freq(m[1], m[2] || m[4]), b = inside(freq(m[3], m[4])); if (!(a < b)) return null; return { act: 'filter', spec: { type: 'bandstop', pass: [a / SHARE, Math.min(b * SHARE, (b + top) / 2)], stop: [a, b] }, say: `${hz(a)} to ${hz(b)} is taken out; “play it” to hear` }; }
    if (is(`${CUT} (?:the |a )?(?:tone |whine |whistle |line |hum )?(?:at |of )?${F}(?: tone| whine| hum| line)?`) && m[2]) { const f = inside(freq(m[1], m[2])); return { act: 'filter', spec: { hum: f, of: [1] }, say: `${hz(f)} is taken out, 3 Hz about it; “play it” to hear` }; }
    if (rec.sound && is(`${CUT} (?:the )?(?:rumble|rumbling|low (?:frequencies|tones|sounds|notes)|lows)`)) return high(80, 'That is taken as all below 80 Hz. ');
    if (rec.sound && is(`${CUT} (?:the )?(?:bass)|less bass`)) return high(250, 'Bass is taken as all below 250 Hz. ');
    if (rec.sound && is(`${KEEP} (?:the )?bass`)) return low(250, 'Bass is taken as all below 250 Hz. ');
    if (rec.sound && is(`${CUT} (?:the )?(?:highs|treble|high (?:frequencies|tones|sounds|notes))`)) return low(5000, 'That is taken as all above 5 kHz. ');
    if (!rec.sound && is('(?:smooth|filter)(?: it| the (?:line|curve|data))?(?: out)?|make it smooth(?:er)?|less jagged')) return low(rec.rate / 20, `Smoothed over some ${sayTime(20 / rec.rate)}; `);

    // ---- hearing it, and what is seen of it ----
    if (is('(?:stop|pause|silence|quiet|be quiet|hush)(?: (?:it|playing|the sound))?')) return { act: 'stop' };
    const cut = (span) => { if (!span) return null; const a = Math.max(0, span[0]), b = Math.min(rec.seconds, span[1]); if (!(b > a)) throw new Error(`The recording is only ${sayTime(rec.seconds)} long`); return [a, b]; }, last = (s) => `${sayTime(s[0])} to ${sayTime(s[1])}`;
    if ((m = /^(?:play|hear|listen(?: to)?|let me hear)\b ?(.*)$/.exec(t))) {
        const span = cut(spanIn(m[1], rec.seconds)), filtered = /\b(?:filtered|with(?: the)? filter|clean(?:ed)?)\b/.test(m[1]) ? true : /\b(?:original|unfiltered|without)\b/.test(m[1]) ? false : null;
        if (span || /^(?:it|this|that|the (?:sound|recording|selection|part|original|filtered(?: (?:sound|one|recording))?)|all(?: of it)?|filtered|again|it again|it (?:filtered|with(?:out)? the filter)|)$/.test(m[1])) return { act: 'play', span: span || (/^all/.test(m[1]) ? [0, rec.seconds] : null), filtered };
    }
    if (is('(?:show|see|zoom (?:out )?to)(?: me)? (?:all(?: of it)?|everything|the whole (?:thing|recording|signal))|zoom out(?: all the way| completely)|show all')) return { act: 'look', span: [0, rec.seconds] };
    if (is('zoom in(?: more| further| again)?|closer|nearer')) return { act: 'zoom', by: 0.5 };
    if (is('zoom out(?: more| further| again)?|farther')) return { act: 'zoom', by: 2 };
    if ((m = /^(show(?: me)?|zoom(?: in)?(?: to| on)?|go to|look at|see|select|mark|choose|take|save|keep|export) (.+)$/.exec(t))) {
        const span = cut(spanIn(m[2], rec.seconds)), what = m[1];
        if (span && /^(?:select|mark|choose|take)/.test(what)) return { act: 'select', span, say: `${last(span)} is selected; what is asked now is of that` };
        if (span && /^(?:save|keep|export)/.test(what)) return { act: 'save', span, filtered: /filtered/.test(t) };
        if (span) return { act: 'look', span };
        if (/^(?:save|export)/.test(what) && /^(?:it|this|all(?: of it)?|the (?:sound|recording|file|table|result|selection|filtered.*)|as .*|to .*)$/.test(m[2])) return { act: 'save', span: null, selection: /selection/.test(m[2]), filtered: /filtered|result/.test(m[2]) };
    }
    if (is('save')) return { act: 'save', span: null };
    if (is('(?:select|show) nothing|(?:un|de)select(?: it| all)?|no selection')) return { act: 'select', span: null, say: 'Nothing is selected' };
    if (is('record(?: something| a sound| me| from the mic(?:rophone)?)?|(?:use|start) the mic(?:rophone)?|start recording')) return { act: 'record' };
    if (is('(?:make |write |show |give me )?(?:a |the )?report')) return { act: 'report' };
    if (is('(?:tune|make|design) (?:a |the )?(?:controller|loop|pid)')) return { act: 'tab', tab: 'loop' };
    // Another column, by its name.
    const other = rec.columns.find((c) => new RegExp(`\\b${c.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '.')}\\b`, 'u').test(t));
    if (/^(?:compare\b|what (?:is|has) .*(?:to do with|between)|how (?:much )?later)/.test(t)) {
        const others = rec.columns.filter((c) => c !== rec.column), one = others.includes(other) ? other : others.length === 1 ? others[0] : null;
        if (one) return { act: 'compare', column: one };
        throw new Error(others.length ? `Compare it with ${others.slice(0, 4).join(' or ')}?` : 'There is only this one signal; “Another recording” under Compare puts a second beside it');
    }
    if (other && is('(?:show|switch to|go to|look at|see|open|use|take)(?: me)?(?: the)? .+')) return other === rec.column ? tell(`${other} is what you see`) : { act: 'column', column: other };
    if (is('where does (?:it|the sound|the noise) come from|(?:which|what) direction.*')) return { act: 'tab', tab: 'pair', say: rec.columns.length > 1 ? 'Give the distance of the two microphones, and press Compare' : 'That takes two microphones: a recording with two channels' };
    if (/\brpm\b|\bturns a minute\b|\bhow fast (?:does|is) it (?:turn|spin|rotat|run)/.test(t)) return { act: 'orders' };

    // ---- numbers ----
    if (is('how (?:long|big) is (?:it|this|the (?:sound|recording|signal|file)).*|what is (?:its|the) (?:length|duration)')) return tell(`${sayTime(rec.seconds)}, ${rec.x.length.toLocaleString('en-US')} samples`);
    if (is('(?:what is |what\'s )?(?:its|the) sampl(?:e|ing) rate.*|how (?:many|often).*\\bsampl(?:es|ed)\\b.*')) return tell(rec.rate >= 1 ? `${say(rec.rate, 5)} samples a second` : `A sample every ${sayTime(1 / rec.rate)}`);
    const p = () => part(), value = (v) => `${say(v)}${unit}`;
    if (is('(?:when|where) (?:is|was) (?:it|the sound|the noise) (?:the )?(loudest|quietest|noisiest|strongest)|(?:where |when )?(?:is |was )?(?:the )?(loudest|quietest|strongest) (?:part|point|moment|bit|spot|place)|(?:show|find|go to|play) (?:me )?(?:the )?(loudest|quietest|strongest) (?:part|point|moment|bit|spot|place)')) { const least = /quietest/.test(t), [at] = loudest(p(), least); if (/^play/.test(t)) return { act: 'play', span: [Math.max(0, at - 0.5), Math.min(rec.seconds, at + 0.5)], filtered: null, say: `A second about ${sayTime(at)}` }; return tell(`It is ${least ? 'quietest' : 'loudest'} at ${sayTime(at)}`, { at }); }
    if (is('how loud is (?:it|the (?:sound|recording|noise))|(?:what is |how high is )?(?:its|the) (?:loudness|peak level|level)')) {
        const { lo, hi, rms } = levels(p()), dB = (v) => `${Math.round(20 * Math.log10(Math.max(1e-6, v)))} dB`.replace('-', '−');
        return tell(rec.sound ? `At most ${dB(Math.max(-lo, hi))}, on average ${dB(rms)}; 0 dB is as loud as a recording can be, not the loudness in the room` : `From ${value(lo)} to ${value(hi)}`);
    }
    const HIGH = 'highest|largest|hottest|warmest|maximum|max|biggest|greatest|peak|most', LOW = 'lowest|smallest|coldest|coolest|minimum|min|least';
    if (!rec.sound || /\b(?:value|average|mean)\b/.test(t)) {
        if (is(`(when|where|how|what|which)(?:'s| is| was)? (?:it |the )?(?:it )?(?:the |its )?(${HIGH}|${LOW})(?: (?:value|point|temperature|${(rec.column || 'value').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '.')}))?|how (hot|high|warm|cold|low) (?:did|does|was|is) it (?:get|go|become)?`)) { const { lo, hi, a, b } = levels(p()), k = new RegExp(`^(?:${LOW}|cold|low)$`).test(m[2] || m[3]), at = p().from + (k ? a : b) / rec.rate; return tell(`The ${k ? 'lowest' : 'highest'} is ${value(k ? lo : hi)}, at ${sayTime(at)}`, { at }); }
        if (is('(?:what is |what\'s )?(?:its|the) (?:average|mean)(?: .+)?|how (?:hot|high|warm) is it on average')) return tell(`On average ${value(levels(p()).mean)}`);
        if ((m = new RegExp(`^(?:what|how) .*\\b(?:at|after) ${T}$`).exec(t))) { const at = times(m[1], m[2]); if (at > rec.seconds) throw new Error(`The recording is only ${sayTime(rec.seconds)} long`); return tell(`${value(rec.x[Math.min(rec.x.length - 1, Math.round(at * rec.rate))])} at ${sayTime(at)}`, { at }); }
    }
    if (is('(?:what|which) (?:note|pitch|key|tone|string|frequency|frequencies) (?:is|are|do|does) (?:it|this|that|there|i|you|hear|played|in it|the strongest)?.*|(?:what|which)(?: is|\'s)? (?:the |its )?(?:note|pitch|(?:main|strongest|loudest|dominant|basic) (?:frequency|tone|note))|is (?:it|the (?:string|note|guitar)|this) in tune|how high is (?:it|the (?:tone|note|pitch))')) {
        // Mains hum is no note that was played.
        const s = spectrum(), peaks = s ? s.peaks({ count: 8 }) : [], mains = (f) => rec.sound && f < 310 && [50, 60].some((q) => Math.abs(f - q * Math.round(f / q)) < 0.8), top1 = peaks.find((q) => !mains(q.f)) || peaks[0]; if (!top1) throw new Error('No tone stands out in it');
        return tell(`The strongest${top1 === peaks[0] ? '' : ' but for the hum'} is ${hz(top1.f)}${top1.f >= 25 && top1.f <= 5000 && rec.sound ? `, the note ${noteOf(top1.f)}` : ''}`);
    }
    if (is('(?:what is |what\'s )?(?:its|the) (?:tempo|bpm|beat)|how many beats (?:per|a) minute|how fast is (?:it|the (?:beat|music|rhythm))')) return { act: 'tempo' };
    if (is('how (?:many|often) (?:(?:times )?(?:does|did|do|is|was) .*|(claps?|knocks?|beats?|events?|hits?|bangs?|notes?|spikes?|bursts?|impacts?|pulses?|sounds?).*)')) return { act: 'count', what: (m[1] || 'events').replace(/([^s])$/, '$1s') };
    const BANG = '(clap|knock|bang|hit|event|note|sound|spike|burst|impact|pulse)s?';
    if (is(`when (?:does|did|do|is|are|was|were) (?:it|the|they|there)(?: (?:a|the))? ?${BANG}.*`)) return { act: 'count', what: `${m[1]}s`, when: true };
    if (is(`(?:zoom(?: in)?(?: to| on)?|go to|show(?: me)?|find|look at) the (first|last) ${BANG}`)) return { act: 'count', what: `${m[2]}s`, go: m[1] };

    // ---- all there is ----
    if (is('(?:please )?(?:analy[sz]e|study|examine|check|look at|inspect)(?: (?:it|this|that|the (?:sound|recording|signal|data)|everything))?|what (?:is|can (?:i|you|one) (?:hear|see|find)|do you (?:hear|see|find|notice))(?: (?:in|of|about|on))?(?: (?:it|this|here|there|the (?:sound|recording|signal|data)))?|what (?:is|\'s) (?:in (?:it|this|here)|going on|this|it|there|to (?:see|hear))|tell me (?:about it|everything|more)|what stands out')) return { act: 'ask', question: '' };
    if (is('(?:what is|what\'s|is (?:anything|something|there anything)) (?:wrong|broken|bad|off|strange|odd|unusual|weird|amiss)(?: (?:with|in|about) .+)?|is (?:it|this|everything) (?:ok|okay|fine|good|normal|broken|all right|alright|healthy)|(?:any|are there any) (?:problems?|faults?|errors?|issues?)(?: .*)?')) return { act: 'ask', question: 'faults, gaps, clipping, odd events, hum', none: 'Nothing wrong stands out' };
    if (is('(?:is|does) (?:it|the .+) (?:getting|get|become|becoming) (?:louder|quieter|stronger|weaker).*')) {
        const { x } = p(), third = Math.floor(x.length / 3), dB = 20 * Math.log10(Math.max(1e-9, levels({ x: x.subarray(x.length - third) }).rms) / Math.max(1e-9, levels({ x: x.subarray(0, third) }).rms));
        return tell(Math.abs(dB) < 1 ? 'No, its last third is as loud as its first' : `Its last third is ${say(Math.abs(dB), 2)} dB ${dB > 0 ? 'louder' : 'quieter'} than its first`);
    }
    if (is('is (?:it|the .+) getting (?:warmer|hotter|colder|cooler|higher|lower).*|(?:does|is) (?:it|the .+) (?:rise|fall|go up|go down|going up|going down|increas\\w*|decreas\\w*|stable|steady|constant).*')) return { act: 'ask', question: 'drift, trend, level' };
    if (asksFor(t).length) return { act: 'ask', question: t };
    return null;
}

const WORDS = ['filter remove above below frequency frequencies knocking knocks drift hum mains tones resonance repeat loudest louder select compare spectrum analyse seconds first last between noise play report events temperature'];
/** What a sentence is to do; throws where it is not understood. `took` is what was read into it. */
export function understand(sentence, ctx) {
    const { got, took } = heard(sentence, (s) => { const w = wish(s, ctx); if (!w) throw new Lost(s, ctx.rec.sound ? 'Ask about hum, tones, knocks or how loud it is, or say “cut above 5 kHz”' : 'Ask about drift, events or the highest value, or say “smooth it”'); return w; }, { known: [...WORDS, ...ctx.rec.columns], plain: (s) => (/^(?:is|does) .*\bok(?:ay)?\W*$/i.test(s.trim()) ? s.trim() : plainly(s)) });
    return { ...got, took };
}
