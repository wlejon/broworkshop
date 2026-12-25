// apps/plan/asks.js: a question answered from the plan that stands there, in a line; nothing is changed.

import { Lost } from '/lib/kit/plainly.js';
import { count, DAY, idOf, listed, many, minuteOf, nameOf, round, sayDay, weekdayOf } from '/lib/plan/common.js';
import { linkOf } from '/lib/plan/project/network.js';
import { DATE, dayOf, meant } from './words.js';

/** What can be asked, for the field and for a question that was not understood. */
export const ASKS = {
    project: ['what is the longest task?', 'when is it finished?', 'what holds up the end?', 'who is busiest?', 'what does it cost?'],
    roster: ['who works on 5 March?', 'who has the most hours?', 'what is not filled?'],
};

const day = (time) => sayDay(minuteOf(time)), days = (n) => count(n, 'working day');
const form = (text) => new RegExp(`^(?:${text})$`, 'i'), DONE = '(?:done|finished|ready|over|complete)', IT = '(?:it|this|everything|all of it|the (?:whole )?(?:project|plan))';
const bare = (words) => words.trim().replace(/^the /i, '');

function project(q, problem, answer, ref) {
    const { tasks, use } = answer, by = new Map(tasks.map((t) => [t.id, t])), ids = new Set(tasks.map((t) => t.id)), people = new Map(use.map((u) => [u.id, u.name]));
    const task = (w) => by.get(idOf(meant(problem.tasks, bare(w), 'task'))), about = (t, say) => ({ say, select: { task: t.id } }), names = (list) => listed(list.map((t) => t.name), 8);
    const span = (t) => (t.milestone || day(t.start) === day(t.finish) ? `on ${day(t.start)}` : `${day(t.start)} to ${day(t.finish)}`);
    let m;
    // What there is to do on a day, in a week, next, or at all.
    const real = tasks.filter((t) => !t.milestone), on = (a, b) => real.filter((t) => minuteOf(t.start) < b && minuteOf(t.finish) > a), told = (list, when) => (list.length ? about(list[0], `${when}: ${names(list)}`) : { say: `Nothing is to be done ${when.toLowerCase()}` });
    if ((m = form(`(?:what|who|which tasks?)(?: is| are|'s|'re| do| does| am| have| must| should| will)?(?: i| we| you| there| anyone| works?)?(?: (?:have|need) to)?(?: to)?(?: do| doing| done| be done| on| planned| happening| happens| work| working| there)*(?: on)? (${DATE})`).exec(q))) { const d = minuteOf(dayOf(m[1], problem.start)); return told(on(d, d + DAY), `On ${sayDay(d)}`); }
    if ((m = form('(?:what|which tasks?)(?: is| are|\'s| do| am| have)?(?: i| we| there)?(?: (?:have|need) to)?(?: to)?(?: do| doing| done| be done| on| planned| happening| happens)* (this|next) week').exec(q))) { const d = minuteOf(ref) - weekdayOf(minuteOf(ref)) * DAY + (/next/i.test(m[1]) ? 7 * DAY : 0); return told(on(d, d + 7 * DAY), `In the week of ${sayDay(d)}`); }
    if (form('(?:what|which task)(?: is|\'s| comes| do (?:i|we) do| happens| should (?:i|we) do)? (?:first|next|now)(?: to do)?|where do (?:i|we) (?:start|begin)').test(q)) {
        const now = minuteOf(ref), later = real.filter((t) => (/first|where/i.test(q) ? true : minuteOf(t.finish) > now)).sort((a, b) => minuteOf(a.start) - minuteOf(b.start)), first = later.filter((t) => t.start === later[0].start);
        return later.length ? about(first[0], `${names(first)}, ${span(first[0])}`) : { say: 'Nothing is left to do' };
    }
    if (form('how many tasks(?: are there| do (?:i|we) have| are left)?|what(?: is|\'s)? (?:there )?to do|(?:what|which) tasks (?:are there|do (?:i|we) have)|what (?:is|are) (?:the |all the )?tasks').test(q)) return { say: `${count(real.length, 'task')}: ${names(real)}` };
    if (form('when (?:do|can|does|will|should) (?:i|we|it|the project|the work) (?:start|begin)').test(q)) return { say: `It begins on ${day(answer.start)}` };
    if ((m = form('(?:what|which)(?: is| are|\'s)? (?:the )?(longest|shortest)(?: tasks?)?|(?:what|which)(?: task)? takes (?:the )?(longest|shortest)').exec(q))) {
        const short = /short/i.test(m[1] || m[2]), most = (short ? Math.min : Math.max)(...real.map((t) => t.days)), like = real.filter((t) => Math.abs(t.days - most) < 1e-6);
        return about(like[0], like.length > 1 ? `${names(like)} take ${days(most)} each` : `${like[0].name} takes ${days(most)}, ${span(like[0])}`);
    }
    if (form(`(?:when|how soon)(?: is| are| will| does| do| can)? (?:${IT}|we)(?: be)?(?: ${DONE}| end| finish)`).test(q)) return { say: `It is finished on ${day(answer.finish)}` };
    if (form(`how long (?:does|will|is) (?:${IT})(?: take)?`).test(q)) return { say: `It takes ${days(answer.days)},${day(answer.start)} to ${day(answer.finish)}` };
    if (form(`(?:what|how much) (?:does|will|is) (?:(?:${IT}) )?(?:the )?costs?|what are the costs`).test(q)) return { say: answer.cost ? `It costs ${Math.round(answer.cost).toLocaleString('en-US')}` : 'No task or person has a cost yet' };
    if (form('(?:what|which)(?: tasks?)? (?:holds?(?: up)?(?: the end| it| us)?(?: up)?|(?:is|are) critical|(?:must|can) ?not (?:slip|be late)|can\'t (?:slip|be late)|sets the end)').test(q)) {
        const chain = answer.chain.map((c) => by.get(c.task));
        return about(chain[chain.length - 1], `The end waits for ${names(chain)}, one after another`);
    }
    if (form('who is (?:the )?busiest|who (?:works|has|does) (?:the )?most(?: work)?').test(q)) {
        const top = use.slice().sort((a, b) => b.days - a.days)[0];
        return top && top.days ? { say: `Busiest: ${top.name}, ${count(new Set(top.spans.map((s) => s.task)).size, 'task')}, ${days(top.days)}`, select: { person: top.id } } : { say: 'Nobody is on a task yet' };
    }
    if (form(`(?:is|are|will|what is|what's|which(?: tasks?)? (?:is|are)|is anything) ?(?:${IT}|anything|we)?(?: be)? ?(?:late|in time|on time)`).test(q)) {
        const late = tasks.filter((t) => t.late > 0), due = problem.deadline && Date.parse(answer.finish) > Date.parse(`${String(problem.deadline).slice(0, 10)}T24:00`);
        if (late.length) return about(late[0], `Late: ${listed(late.map((t) => `${t.name} by ${days(t.late)}`))}`);
        return { say: due ? `It ends on ${day(answer.finish)}, after ${day(problem.deadline)}` : problem.deadline || tasks.some((t) => t.late !== undefined) ? 'Nothing is late' : 'There is no deadline yet' };
    }
    if ((m = form('what (?:waits|has to wait) for (.+)').exec(q))) {
        const t = task(m[1]), after = problem.tasks.filter((x) => many(x.after).some((a) => linkOf(a, ids).task === t.id)).map(nameOf);
        return about(t, after.length ? `${listed(after, 8)} ${after.length > 1 ? 'wait' : 'waits'} for ${t.name}` : `Nothing waits for ${t.name}`);
    }
    if ((m = form('what does (.+?) wait for|what comes before (.+)').exec(q))) {
        const t = task(m[1] || m[2]), before = many(problem.tasks.find((x) => idOf(x) === t.id).after).map((a) => by.get(linkOf(a, ids).task)).filter(Boolean);
        return about(t, before.length ? `${t.name} waits for ${names(before)}` : `${t.name} waits for nothing`);
    }
    if ((m = form('how long (?:does|will|is) (.+?)(?: take)?').exec(q))) { const t = task(m[1]); return about(t, `${t.name} takes ${days(t.days)}, ${span(t)}`); }
    if ((m = form('how much (?:slack|time|room) (?:has|does|is there for) (.+?)(?: have)?|how (?:late|long) (?:can|may) (.+?) (?:be|slip|wait)|can (.+?) (?:slip|wait|be late)').exec(q))) { const t = task(m[1] || m[2] || m[3]); return about(t, t.slack >= 0.05 ? `${t.name} can slip ${days(t.slack)} without moving the end` : `${t.name} cannot slip: the end would move`); }
    if ((m = form('who (?:does|is on|works on|is needed for|is doing|makes) (.+)').exec(q))) { const t = task(m[1]); return about(t, t.people.length ? `${listed(t.people.map((p) => people.get(p) || p))} ${t.people.length > 1 ? 'are' : 'is'} on ${t.name}, ${span(t)}` : `Nobody is named for ${t.name}`); }
    if ((m = form('what (?:does|is|has) (.+?) (?:do|doing|to do|on)|when (?:does|is) (.+?) (?:work|busy|needed)').exec(q))) {
        const who = idOf(meant(problem.resources, m[1] || m[2], 'person')), u = use.find((x) => x.id === who), on = [...new Set(u.spans.map((s) => s.task))].map((id) => by.get(id));
        return { say: on.length ? `${u.name}: ${listed(on.map((t) => `${t.name} ${span(t)}`), 5)}` : `${u.name} is on no task`, select: { person: who } };
    }
    if ((m = form(`when (?:is|are|does|do|will|can) (.+?)(?: (start|begin|end|finish|happen|be|${DONE})(?: (?:${DONE}))?)?`).exec(q))) {
        const t = task(m[1]), how = (m[2] || '').toLowerCase();
        return about(t, /start|begin/.test(how) ? `${t.name} begins on ${day(t.start)}` : how && how !== 'happen' ? `${t.name} is done on ${day(t.finish)}` : `${t.name} is ${span(t)}`);
    }
    return null;
}

function roster(q, problem, answer) {
    const { people, dates, shifts, gaps } = answer, shiftOf = new Map(shifts.map((s) => [s.id, s])), hours = (p) => `${round(p.hours)} h`, about = (p, say) => ({ say, select: { person: p.id } });
    let m;
    if ((m = form(`who (?:works|is(?: working)?)(?! (?:off|free|away|not))(?:(?: (?:on )?(.+?))? on)? (${DATE})`).exec(q))) {
        const date = dayOf(m[2], problem.start), at = dates.indexOf(date), only = m[1] && idOf(meant(problem.shifts, m[1].replace(/ shift$/i, ''), 'shift'));
        if (at < 0) return { say: `${sayDay(minuteOf(date))} is not in this roster: it is from ${day(dates[0])} to ${day(dates[dates.length - 1])}` };
        const on = shifts.filter((s) => !only || s.id === only).map((s) => [s.name, people.filter((p) => p.days[at] === s.id).map((p) => p.name)]).filter(([, l]) => l.length);
        return { say: on.length ? `${sayDay(minuteOf(date))}: ${on.map(([name, l]) => `${name} ${listed(l, 12)}`).join('; ')}` : `Nobody works on ${sayDay(minuteOf(date))}` };
    }
    if ((m = form(`who (?:is|has) (?:off|free|away|not working)(?: on)? (${DATE})`).exec(q))) { const date = dayOf(m[1], problem.start), at = dates.indexOf(date); if (at >= 0) { const l = people.filter((p) => !p.days[at]).map((p) => p.name); return { say: `${sayDay(minuteOf(date))}: ${l.length ? `${listed(l, 12)} ${l.length > 1 ? 'are' : 'is'} free` : 'nobody is free'}` }; } }
    if ((m = form('who (?:has|works)(?: the)? (most|least|fewest)(?: hours)?').exec(q))) { const most = /most/i.test(m[1]), end = (most ? Math.max : Math.min)(...people.map((p) => p.hours)), l = people.filter((p) => p.hours === end); return about(l[0], `${listed(l.map((p) => p.name))} ${l.length > 1 ? 'have' : 'has'} the ${most ? 'most' : 'fewest'} hours, ${hours(l[0])}`); }
    if (form('(?:what|which(?: shifts?)?|is anything) ?(?:is|are)? ?(?:not filled|open|missing|unfilled|short)|is (?:everything|it) filled|where is somebody missing').test(q)) return { say: gaps.length ? `Not filled: ${listed(gaps.map((g) => `${g.shift ? `${shiftOf.get(g.shift).name} ` : ''}${day(g.date)}`), 6)}` : 'All shifts are filled' };
    if ((m = form('how (?:many hours|much|long) (?:does|has|is) (.+?)(?: (?:have|work|working))?').exec(q))) { const id = idOf(meant(problem.people, m[1], 'person')), p = people.find((x) => x.id === id); return about(p, `${p.name} has ${hours(p)}${p.target ? ` of ${round(p.target)} h` : ''}`); }
    if ((m = form('(when|what) (?:does|is|has) (.+?) (work|working|do|on|off|free)').exec(q))) {
        const id = idOf(meant(problem.people, m[2], 'person')), p = people.find((x) => x.id === id), free = /off|free/i.test(m[3]), on = dates.map((d, i) => [d, p.days[i]]).filter(([, s]) => !s === free);
        return about(p, on.length ? `${p.name} ${free ? 'is free' : 'works'} ${listed(on.map(([d, s]) => (free ? day(d) : `${day(d)} ${shiftOf.get(s).name}`)), 7)}` : `${p.name} ${free ? 'has no day free' : 'does not work'}`);
    }
    return null;
}

/**
 * The answer to a question, { say, select } with `select` what it is about, or null for a sentence that asks nothing.
 * `ref` is the day "this week" and "next" are reckoned from. Throws an Error that says what can be asked for one that is not understood.
 */
export function asked(sentence, problem, answer, ref = null) {
    const text = sentence.trim().replace(/\s+/g, ' ');
    if (!/\?$/.test(text) && !/^(?:who|what|when|which|how|is|are|can|does|will)(?:'s)? /i.test(text)) return null;
    if (!answer) throw new Error('Nothing is planned yet; say first what is to be done, as in “paint the kitchen”');
    const know = { project, roster }[answer.kind], found = know && know(text.replace(/[?.! ]+$/, '').replace(/^(what|who|when)'s /i, '$1 is '), problem, answer, ref || String(problem.start).slice(0, 10));
    if (found) return found;
    throw know ? new Lost(sentence, answer.kind === 'project' ? 'Ask when it is finished, what is next, how long a task takes, or who does it' : 'Ask who works on a day, how many hours somebody has, or what is not filled') : new Error('Questions are for projects and rosters');
}
