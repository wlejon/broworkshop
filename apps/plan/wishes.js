// apps/plan/wishes.js: what one says without knowing the forms of words.js ("paint the kitchen", "move the paint to
// Friday", "Tom is sick tomorrow") put into them. One sentence may take several of them, one after another.
//
//     readied('buy paint on Monday', problem, answer, '2026-03-05')
//     // { texts: ['add Buy paint 1d', 'Buy paint not before 2026-03-09'], took: 'One day was taken for it.' }

import { DAY, dateOf, idOf, listed, many, minuteOf, nameOf, sayDay, weekdayOf } from '/lib/plan/common.js';
import { dayed, meaning, numbered } from '/lib/kit/plainly.js';
import { dayOf } from './words.js';

const D = String.raw`(\d{4}-\d{2}-\d{2}|\d{1,2} (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)`, L = String.raw`(\d+(?:\.\d+)?|a|an|half a) ?-?(minutes?|min|hours?|h|days?|d|weeks?|w)`;
const capital = (s) => s[0].toUpperCase() + s.slice(1), bare = (s) => s.trim().replace(/^(?:the|our|my) /i, ''), long = (n, unit) => `${/^an?$/i.test(n) ? 1 : /^half/i.test(n) ? 0.5 : n}${/^mi/i.test(unit) ? 'min' : unit[0].toLowerCase()}`;
const stem = (s) => (s.toLowerCase().match(/[\p{L}\d]+/gu) || []).map((w) => w.replace(/(?<=\p{L}{3})(?:ing|e|es|s)$/u, ''));
/** What work begins with: a sentence that starts so, and is nothing else, is a task. */
const VERBS = new Set('paint buy order call phone clean build install fix repair lay plaster tile pack book write send design test plan meet visit cut dig pour hang sand wash mow plant measure draw print cook bake invite rent hire sell ship deliver assemble demolish strip wire plumb connect prepare finish review research pick choose decide find tear glue mount drill weld collect fetch bring empty unpack renovate decorate wallpaper insulate level compact seal varnish prime grout remodel replace register apply pay sign translate edit record publish launch train interview announce organise organize sort shop wrap cover trim prune sow harvest dismantle ask talk present learn study read practise practice'.split(' '));

/** Several things some words may mean. `make(name)` is the sentence with one of them, for when it is then named. */
export class Which extends Error { constructor(words, names, make) { super(`“${words}” may be ${listed(names, 5).replace(/ and (?=[^,]*$)/, ' or ')}. Which one?`); this.name = 'Which'; this.names = names; this.make = make; } }

/** One of a list by its name or some words of it: null where there is none; throws Which where there are several. */
function oneOf(list, words, make = null) {
    const w = bare(words), l = many(list), exact = l.filter((x) => [idOf(x), nameOf(x)].some((n) => n.toLowerCase() === w.toLowerCase() || n.toLowerCase() === words.trim().toLowerCase()));
    if (exact.length) return exact[0];
    const s = stem(w), part = s.length ? l.filter((x) => { const own = stem(nameOf(x)); return s.every((k) => own.includes(k)); }) : [];
    if (part.length > 1 && make) throw new Which(words.trim(), part.map(nameOf), make);
    return part.length === 1 ? part[0] : null;
}

const CANNOT = [
    [/\b(?:every|each) (?:day|week|month|\w+day)\b|\b(?:daily|weekly|monthly)\b/i, 'Nothing repeats by itself here; each time is a task of its own'],
    [/\b(?:remind|reminder|notify|alarm)\b/i, 'There are no reminders; Export › Calendar puts the plan into one that has them'],
];
/** The day "Monday" is reckoned from: today while the plan runs and two weeks after, else the plan's first. */
export function reckoned(problem, answer, today) {
    const from = String(problem.start).slice(0, 10), last = answer && answer.finish ? answer.finish.slice(0, 10) : problem.days ? dateOf(minuteOf(from) + (problem.days - 1) * DAY) : from;
    return today >= from && minuteOf(today) <= minuteOf(last) + 14 * DAY ? today : from;
}
/** Days off, sickness and holidays, said in many ways, for people of either kind of plan. */
function away(t, people, make) {
    const m = new RegExp(`^(.+?) (?:is|are|will be|goes|has|'s) (?:off|away|out|absent|not (?:here|there|available|working)|unavailable|on (?:holidays?|vacation|leave)|on a holiday|sick|ill|(?:a |the )?(?:day |days )?off|(?:a )?holiday)(?:,? (?:on |from |for )?(.+))?$`, 'i').exec(t) || new RegExp(`^(.+?) (?:can(?:no|')?t|can not|won't|does ?n'?t|is not able to) (?:work|come|make it)(?:,? (?:on |from )?(.+))?$`, 'i').exec(t);
    const who = m && oneOf(people, m[1], make);
    if (!who) return null;
    const when = m[2] && new RegExp(`^${D}(?: (?:to|until|till|through|and) ${D})?$`, 'i').exec(m[2]);
    if (!when) throw new Error(`Say when: “${nameOf(who)} is off on Friday”`);
    return `${nameOf(who)} is off ${when[2] ? 'from' : 'on'} ${when[1]}${when[2] ? ` to ${when[2]}` : ''}`;
}

function project(t, p, answer, ref, took) {
    let m;
    const is = (form) => (m = new RegExp(`^(?:${form})$`, 'i').exec(t)), task = (w, make) => oneOf(p.tasks, w, make || ((name) => t.replace(w, name))), known = (w) => { try { return task(w); } catch (e) { return e instanceof Which ? e : null; } };
    const person = (w) => oneOf(p.resources, w), isPerson = (w) => !!person(w) || (/^\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+)?$/u.test(w.trim()) && !VERBS.has(w.trim().split(' ')[0].toLowerCase()) && !known(w));
    const must = (w) => { const x = task(w); if (!x) throw new Error(`There is no task “${bare(w)}”${p.tasks.length ? '' : ' yet'}. To have it, say “add ${bare(w)}”`); return x; };
    const named = (w) => capital(w.trim().replace(/^(?:a|an) (?:new )?task (?:called |named |for )?/i, '').replace(/,$/, ''));
    /** A task that is there, or a new one of a day: its name, with the sentence that makes it put first. */
    const texts = [], sure = (words, length = null) => {
        const s = words.replace(/^add (?:task )?/i, ''), k = new RegExp(`^(.+?)(?:,| for| takes| taking)? ${L}$`, 'i').exec(s), w = k ? k[1] : s, time = length || (k && long(k[2], k[3])), x = task(w);
        if (x) { if (time) texts.push(`${nameOf(x)} takes ${time}`); return nameOf(x); }
        texts.push(`add ${named(w)} ${time || '1d'}`);
        return named(w);
    };
    const all = (...more) => ({ texts: [...texts, ...more] });
    // "On Friday" of a task there is means the first one after where it stands.
    const at = (x) => answer && answer.tasks && answer.tasks.find((k) => k.id === idOf(x)), move = (x, day) => (at(x) ? { move: { id: idOf(x), to: dayOf(day, p.start) } } : all(`${nameOf(x)} not before ${day}`));
    if (is(`add (?:person|resource) .+ who can .+|add (?:task )?.+? ${L}(?: after .+)?(?: needs? .+)?`)) return all(t);

    // ---- the whole ----
    if (is(`(?:(?:it|everything|all|we|the (?:whole )?(?:project|thing|plan)) )?(?:(?:has|have|needs?) to|must|should|will|is to|are to)? ?(?:be )?(?:done|finished|finish|ready|complete|completed|over)(?: by| before| on)? ${D}`) || is(`(?:the |our )?deadline(?: is| of)?(?: on)? ${D}`)) return all(`done by ${m[1]}`);
    if (is(`(?:we |the project |it |the plan )?(?:start|starts|begin|begins)(?: work)?(?: the project)?(?: on)? ${D}`)) return all(`the project starts on ${m[1]}`);
    if (is('(?:we )?(?:also |can |do )?work (?:on |at )?(?:the )?(?:weekends?|saturdays? and sundays?)(?: too| as well)?')) return all('work mon-sun');
    if (is('(?:we )?(?:also |can |do )?work (?:on )?saturdays?(?: too| as well)?')) return all('work mon-sat');
    if (is('(?:we )?(?:(?:do not|don\'t|never) work|no work) (?:on |at )?(?:the )?(?:weekends?|saturdays? (?:and|or) sundays?)')) return all('work mon-fri');
    if (is('(?:we )?work (?:from )?(mon|tue|wed|thu|fri|sat|sun)[a-z]* (?:to|till|until|-) ?(mon|tue|wed|thu|fri|sat|sun)[a-z]*')) return all(`work ${m[1]}-${m[2]}`.toLowerCase());
    if (is(`(?:(?:we )?(?:do not|don't) work|no work|(?:it is |it's )?closed|(?:it is |there is )?(?:a |public |bank )*holiday) (?:on )?${D}`)) return all(`no work on ${m[1]}`);

    // ---- when ----
    if (is(`(?:move|shift|put|push|postpone|reschedule|delay|bring|start|begin|do|schedule|plan)(?: back| forward)? (.+?)(?: back| forward| up| on)? (?:to|until|till|onto|for|on) ${D}`)) { const x = known(m[1]); if (x instanceof Which) throw x; if (x) return move(x, m[2]); if (/^(?:start|begin|do|schedule|plan)\b/i.test(t)) { const name = sure(m[1]); return all(`${name} not before ${m[2]}`); } if (!/^put\b/i.test(t) || !p.tasks.length) must(m[1]); }
    if (is(`(.+?) (?:must|should|has to|needs to|is to) be (?:done|finished|ready)(?: by| before) ${D}`) || is(`(?:finish|complete) (.+?) (?:by|before) ${D}`)) return all(`${sure(m[1])} by ${m[2]}`);
    if (is(`(.+?) (?:starts?|begins?|is|are|happens|should (?:start|begin|be)|can (?:start|begin))(?: only)?(?: on)? ${D}`)) { const x = known(m[1]); if (x instanceof Which) throw x; if (x) return move(x, m[2]); }
    if (is(`(?:delay|postpone|move|push|shift|bring)(?: back| forward)? (.+?)(?: (back|forward|on|up))?(?: by)? ${L}(?: (later|earlier|sooner|back|forward|on))?`) || is(`(?:make |do )?(.+?)( )?(?: by)? ${L} (later|earlier|sooner)`)) {
        const x = known(m[1]); if (x instanceof Which) throw x;
        if (x) { const n = parseFloat(long(m[3], m[4])) * (/^w/i.test(m[4]) ? 7 : /^d/i.test(m[4]) ? 1 : 0), back = /earlier|sooner|forward|up/i.test(`${m[5] || ''} ${m[2] || ''}`) || /^bring\b/i.test(t); if (!n) throw new Error('A task is moved by whole days: “move it 2 days later”'); return { move: { id: idOf(x), days: back ? -n : n } }; }
    }
    if (is('(?:delay|postpone|push back) (.+)')) { const x = must(m[1]); took.push('One day was taken.'); return { move: { id: idOf(x), days: 1 } }; }

    // ---- how long ----
    if (is(`(?:make )?(.+?) (?:takes? )?(longer|shorter)(?: by ${L})?`) && known(m[1])) { const x = must(m[1]); if (!m[3]) took.push('One day was taken.'); return all(`${nameOf(x)} takes ${m[3] ? long(m[3], m[4]) : '1d'} ${m[2]}`); }
    if (is(`make (.+?) ${L} (longer|shorter)`)) { const l = long(m[2], m[3]); return all(`${nameOf(must(m[1]))} takes ${l} ${m[4]}`); }
    if (is(`(?:make )?(.+?) (?:takes?|will take|lasts?|needs|is|to take) (?:about |only |some )?${L}(?: long)?(?: (longer|more|shorter|less))?`)) { const l = long(m[2], m[3]); if (m[4]) return all(`${nameOf(must(m[1]))} takes ${l} ${m[4]}`); const x = task(m[1]); if (x) return all(`${nameOf(x)} takes ${l}`); sure(m[1], l); return all(); }

    // ---- one after another ----
    if (is('(?:first |start with )(.+?),? (?:and )?(?:then|after that) (.+)') || is('(.+?),? (?:and )?then (.+)')) { const [, a, b] = m, first = sure(a), next = sure(b); return all(`${next} after ${first}`); }
    if (is('(?:move |put |do )?(.+?) (?:only )?(before|after|when|once) (.+?)(?: (?:is|are) (?:done|finished|ready|dry|over|there))?') && !new RegExp(`^${D}$`, 'i').test(m[3]) && !/ not$/i.test(m[1]) && !/^add\b/i.test(t)) {
        const [, a, how, b] = m, x = known(a), y = known(b); if (x instanceof Which) throw x; if (y instanceof Which) throw y;
        if (y || (x && /before/i.test(how) && VERBS.has(stemless(b)))) { const one = sure(a), other = sure(b); return all(/before/i.test(how) ? `${other} after ${one}` : `${one} after ${other}`); }
    }

    // ---- who ----
    const off = away(t, p.resources, (name) => name && t.replace(/^\S+/, name)); if (off) return all(off);
    const does = (who, what) => { const have = person(who); if (!have) { took.push(`${who.trim()} was added.`); texts.push(`add person ${who.trim()}`); } const x = sure(what); return all(`${x} needs ${have ? nameOf(have) : who.trim()}`); };
    if (is('assign (.+?) to (.+)')) return isPerson(m[1]) ? does(m[1], m[2]) : does(m[2], m[1]);
    if (is('give (.+?) to (.+)') && isPerson(m[2])) return does(m[2], m[1]);
    if (is('(.+?) (?:does|will do|is doing|makes|handles|is on|works on|takes care of|should do|can do) (.+)') && isPerson(m[1])) return does(m[1], m[2]);
    // "Tom paints the kitchen", "Tom will paint it".
    if (is('(\\S+) (?:(?:will|should|can|is going to) (\\S+)|(\\S+?)(?:e?s)) (.+)') && isPerson(m[1])) { const [, who, a, b, rest] = m, verb = [a, b, b && `${b}e`].find((v) => v && VERBS.has(v.toLowerCase())); if (verb) return does(who, known(rest) && !(known(rest) instanceof Which) && !known(`${verb} ${rest}`) ? rest : `${verb} ${rest}`); }
    if (is('(?:(?:have|let) )?(.+?) (?:is (?:done|made) by|by|with|needs?) (.+)') && isPerson(m[2])) return does(m[2], m[1]);
    if (is('(?:add |new )(?:a )?(?:new )?(?:person|worker|helper|colleague)(?: called| named)? (.+)') && !/ who can /i.test(t)) { const l = m[1].split(/,| and /).map((s) => s.trim()).filter(Boolean); return all(...l.map((s) => `add person ${s}`)); }
    if (is('(\\S+) (?:helps|joins|is (?:here|there|in|on the team)|works with us)') && /^\p{Lu}/u.test(m[1]) && !person(m[1])) return all(`add person ${m[1]}`);

    // ---- others ----
    if (is('(?:rename|call) (.+?) (?:to |into |as )(.+)')) return all(`rename ${nameOf(must(m[1]))} to ${m[2]}`);
    if (is('(?:delete|cancel|drop|skip|take out|get rid of|forget(?: about)?|we (?:do not|don\'t) need|no) (?:the task )?(.+)')) { const x = task(m[1]); if (x) return all(`remove ${nameOf(x)}`); }
    if (is('(?:mark |tick off )?(.+?)(?: is| are| as| has been)? (?:done|finished|complete|completed|ready)') && known(m[1])) throw new Error('What is done is not ticked off here; “remove …” takes a task out');

    // ---- a new one ----
    const add = is('(?:add|new|plan|also|and|we (?:need|have|must|should) to|i (?:need|have|must|should) to|(?:we|i) must|there is|to ?do:?)(?: (?:a |another |new )*task(?: called| named| to| for|:)?)?:? (.+)') ? m[1] : null, plain = add || t;
    if (add || VERBS.has(stemless(plain))) {
        let rest = plain, length = null, day = null, after = null;
        if ((m = new RegExp(`^(.+?)(?:,| on| from| starting)? ${D}(?: for ${L})?$`, 'i').exec(rest))) { [, rest, day] = m; if (m[3]) length = long(m[3], m[4]); }
        if ((m = /^(.+?) after (.+)$/i.exec(rest)) && task(m[2])) { rest = m[1]; after = nameOf(task(m[2])); }
        if ((m = new RegExp(`^(.+?)(?:,| for| takes| taking| in)? ${L}$`, 'i').exec(rest))) { [, rest] = m; length = long(m[2], m[3]); }
        if (!rest.trim() || rest.split(' ').length > 9 || (!add && /\b(?:it|this|that|them|everything|all|is|are|was|has|have|does|should|must|can|will)\b/i.test(rest))) return null;
        const old = oneOf(p.tasks, rest);
        if (old) { if (day) return move(old, day); if (length) return all(`${nameOf(old)} takes ${length}`); if (after) return all(`${nameOf(old)} after ${after}`); throw new Error(`${nameOf(old)} is planned already${at(old) ? `, from ${sayDay(minuteOf(at(old).start))}` : ''}`); }
        if (add && !length && !day && /^\p{Lu}\p{Ll}+$/u.test(rest) && !VERBS.has(rest.toLowerCase())) throw new Which(rest, ['a person', 'a task'], (kind) => (/person/.test(kind) ? `add person ${rest}` : `add ${rest} 1 day`));
        const name = sure(rest, length); return all(...(after ? [`${name} after ${after}`] : []), ...(day ? [`${name} not before ${day}`] : []));
    }
    return null;
}
/** The first word of a sentence, as a verb would stand in a list. */
const stemless = (s) => (/^[\p{L}]+/u.exec(s.trim()) || [''])[0].toLowerCase();

const CLOCK = String.raw`(\d{1,2})(?:[:.](\d{2}))? ?(am|pm)?(?: o'clock)?`;
function roster(t, p, answer, took) {
    let m;
    const is = (form) => (m = new RegExp(`^(?:${form})$`, 'i').exec(t)), person = (w) => oneOf(p.people, w, (name) => t.replace(w, name)), shift = (w) => oneOf(p.shifts, w.replace(/ shifts?$/i, '')), who = (w) => { const x = person(w); if (!x) throw new Error(`Nobody is called ${w.trim()}. To add them, say “add ${w.trim()}”`); return nameOf(x); };
    const wish = is(`(.+?) (?:does ?n'?t want|would rather not|prefers not|does not want|would prefer not) to work on ${D}`) || is(`(.+?) (?:would like|wants|wishes for|asks for|needs) (?:to (?:have|be) )?(?:off )?(?:on )?${D}(?: off)?`);
    if (wish && person(m[1])) return [`${who(m[1])} wants off on ${m[2]}`];
    const off = away(t, p.people, (name) => t.replace(/^\S+/, name)); if (off) return [off];
    t = t.replace(/ on (?:the )?weekends?$/i, ' sat-sun').replace(/ on (?:weekdays|working days)$/i, ' mon-fri');
    const time = (h, min, half) => { let k = Number(h) % 24; if (/pm/i.test(half || '') && k < 12) k += 12; if (/am/i.test(half || '') && k === 12) k = 0; return `${k}:${min || '00'}`; };
    if ((is(`(?:add )?(?:(?:a|the|new) )*(?:shift )?(.+?)(?: shift)?(?: is| runs| goes)?(?: from)? ${CLOCK} ?(?:to|until|till|-|–) ?${CLOCK}`)) && !/^\d+$/.test(m[1])) { const a = time(m[2], m[3], m[4] || (m[7] && Number(m[2]) < Number(m[5]) && !/pm/i.test(m[7]) ? m[7] : m[4])), b = time(m[5], m[6], m[7]); const have = shift(m[1]); return [`shift ${have ? nameOf(have) : capital(m[1].trim())} from ${a} to ${b}`]; }
    if (is('(?:we (?:need|want)|put|have|there (?:must|should) be)?(?: at least)? ?(\\d+)(?: people| persons| staff| of us)?(?: working)? (?:on|in|at|for|per|during)(?: the| every| each| a)? (.+?)(?: shifts?)?(?: (?:on )?((?:mon|tue|wed|thu|fri|sat|sun)[a-z, -]*))?')) {
        const days = m[3] ? ` ${m[3].toLowerCase().replace(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*/g, '$1').replace(/ (?:to|until) /g, '-').replace(/ and /g, ',')}` : '', which = /^(?:shift|day)$/i.test(m[2]) || /^all$/i.test(m[2]) ? p.shifts : [shift(m[2])].filter(Boolean);
        if (which.length) return which.map((s) => `${m[1]} on ${nameOf(s)}${days}`);
    }
    if (is(`(?:put|have|let) (.+?) (?:on|do|work|in)(?: the)? (.+?)(?: shift)?(?:,? on)? ${D}`) || is(`(?:give )(.+?) (?:the )?(.+?)(?: shift)? on ${D}`) || is(`(.+?) (?:does|takes|has|works|should work|must work|will work)(?: the| on)? (.+?)(?: shift)?(?:,? on)? ${D}`)) { const s = shift(m[2]); if (s && person(m[1])) return [`${who(m[1])} works ${nameOf(s)} on ${m[3]}`]; }
    if (is(`swap (.+?) (?:and|with) (.+?) on ${D}`)) {
        const a = who(m[1]), b = who(m[2]), date = dayOf(m[3], p.start), of = (name) => { const k = answer && answer.people.find((x) => x.name === name); return k && k.days[answer.dates.indexOf(date)]; }, x = of(a), y = of(b);
        if (!x || !y) throw new Error(`${x ? b : a} is free on ${sayDay(minuteOf(date))}; drag the shift from one to the other`);
        const name = (id) => nameOf(p.shifts.find((s) => idOf(s) === id)); return [`${a} works ${name(y)} on ${date}`, `${b} works ${name(x)} on ${date}`];
    }
    if (is('(.+?) (?:works|has|does|should work|only works)(?: only)? (\\d+) ?(?:h|hours?)(?: (?:a|per|each) week)?')) return [`${who(m[1])} works ${m[2]} hours`];
    if (is('(?:no more than|max(?:imum)?(?: of)?|not more than|never more than|only) (\\d+) (days|nights|weekends)(?: in a row| running| on end)?')) return [`at most ${m[1]} ${m[2].toLowerCase()}${/week/i.test(m[2]) ? '' : ' in a row'}`];
    if (is('(?:delete|drop|take out|(?:.+ and )?we (?:do not|don\'t) need) (.+)') || is('(.+?) (?:left|quit|is gone|has left)')) { const x = person(m[1]); if (x) return [`remove ${nameOf(x)}`]; }
    if (is('(?:add|new|also) (?:(?:people|persons?|staff)(?: called| named|:)? )?([^\\d]+?)') && / and |,/.test(m[1]) && !/ who /i.test(m[1])) return m[1].split(/,| and /).map((s) => s.trim()).filter(Boolean).map((s) => `add ${s}`);
    if (is('(?:add|new) (?:a )?(?:new )?(?:person|colleague|worker|employee)(?: called| named)? (.+)')) return [`add ${m[1]}`];
    if (is('(?:add )?(?:the |an? )?(early|late|night|day|morning|evening) shift')) throw new Error(`Say from when to when: “${m[1].toLowerCase()} shift from ${{ late: '15:00 to 23:00', evening: '15:00 to 23:00', night: '23:00 to 7:00' }[m[1].toLowerCase()] || '7:00 to 15:00'}”`);
    return null;
}

/**
 * A sentence as those of words.js: { texts, took } done one after another, or { move: { id, to } | { id, days }, took } for a task
 * that is taken to another day. `topic` is the name of the task spoken of last. Throws what cannot be, or Which where it is not clear.
 */
export function readied(sentence, problem, answer, today, { topic = '' } = {}) {
    if (!problem || !['project', 'roster'].includes(problem.kind)) {
        const m = /^(?:new |start (?:a )?|make (?:a )?|plan (?:a )?|a )?(?:new )?project:? (?:called |named |to )?(?!.* from )(.+)$/i.exec(sentence);
        return m ? { texts: [`new project ${capital(m[1])} from ${today}`], took: 'It begins today; “start on Monday” changes that.' } : { texts: [sentence], took: '' };
    }
    if (/^new (?:project|roster) .+ from /i.test(sentence)) return { texts: [sentence], took: '' };
    for (const [re, hint] of CANNOT) if (re.test(sentence)) throw new Error(hint);
    const took = [], ref = reckoned(problem, answer, today), said = topic ? meaning(sentence, topic) : sentence;
    // "Next week" of somebody who is away is all of it.
    const monday = (n) => dateOf(minuteOf(ref) - weekdayOf(minuteOf(ref)) * DAY + n * 7 * DAY), week = (n) => `from ${monday(n)} to ${dateOf(minuteOf(monday(n)) + 6 * DAY)}`;
    let base = ref;
    if (problem.kind === 'project' && answer && answer.tasks && /^(?:move|shift|put|push|postpone|reschedule|delay|bring)\b/i.test(said)) { const m = /^\S+ (.+?) (?:to|until|till) /i.exec(said); let x = null; try { x = m && oneOf(problem.tasks, m[1]); } catch (_) { x = null; } const at = x && answer.tasks.find((k) => k.id === idOf(x)); if (at) base = at.start.slice(0, 10); }
    const t = dayed(numbered(said.replace(/\b(?:all )?next week\b(?=$|,)/i, week(1)).replace(/\bthis week\b(?=$|,)/i, week(0)).replace(/\b(?:on )?from (?=\d{4}-)/i, 'from ')), base).replace(/\s+/g, ' ').trim();
    const got = problem.kind === 'project' ? project(t, problem, answer, ref, took) : { texts: roster(t, problem, answer, took) || [t] };
    return { ...(got || { texts: [t] }), took: took.join(' ') };
}
