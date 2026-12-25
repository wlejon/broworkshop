// lib/survey/ask/wording.js: the faults of a questionnaire that change what is
// answered, found by its words (English ones) and by its order. Each finding is
//   { question, kind, severity: 'fault' | 'warning' | 'note', words, sentence, remedy }
// Words are only signs: a finding says what may go wrong, and the asker decides.

import { clean, count, listed, short } from '../common.js';

const NEGATIVE = /\b(dis(?:satisf|agree|like|approv|honest|courteous)\w*|un(?:happy|satisf|likely|important|fair|safe|friendly|helpful|pleasant|clear|acceptable|comfortable|reliable)\w*|bad(?:ly)?|poor(?:ly)?|terrible|awful|worse|worst|never|not at all|difficult|hard|slow|wors\w+|weak|low|oppose\w*|too \w+|dreadful|horrible|useless|negative|not (?:very|really|important|satisfied|good|likely|useful|helpful))\b/i;
const POSITIVE = /\b(satisf\w*|agree\w*|happy|good|great|excellent|very good|fair|likely|important|useful|helpful|easy|fast|better|best|strong|high|support\w*|favou?r\w*|perfect|outstanding|positive|well|love\w*|like|pleasant|safe|superb|fantastic)\b/i;
const NEUTRAL = /(?:\b|^)(neither|neutral|average|ok|okay|^fair$|no difference|about the same|mixed|so-so|unsure|middling|moderate\w*)\b/i;

// Two words that belong together ask one thing.
const ONE_THING = /\b(pros and cons|terms and conditions|friends and family|family and friends|food and drinks?|health and safety|research and development|bed and breakfast|arts and crafts|black and white|and so on|and\/or|back and forth|more or less|now and then|between \S+ and|both \S+ and|[\w-]+ing up and down|time and again|law and order|profit and loss|supply and demand|salt and pepper|once or twice|or (?:not|other|so|more|less|another)|one or more|up and running|over and above|first and last|trial and error|peace and quiet)\b/gi;
const OPPOSITES = [['satisfied', 'dissatisfied'], ['likely', 'unlikely'], ['agree', 'disagree'], ['support', 'oppose'], ['favour', 'oppose'], ['favor', 'oppose'], ['good', 'bad'], ['good', 'poor'], ['easy', 'difficult'], ['easy', 'hard'], ['better', 'worse'], ['for', 'against'], ['happy', 'unhappy'], ['important', 'unimportant'], ['safe', 'unsafe'], ['clean', 'dirty'], ['fast', 'slow'], ['high', 'low'], ['much', 'little'], ['yes', 'no'], ['like', 'dislike'], ['fair', 'unfair'], ['strong', 'weak'], ['comfortable', 'uncomfortable'], ['more', 'less'], ['clear', 'unclear'], ['friendly', 'unfriendly'], ['increase', 'decrease'], ['light', 'dark'], ['quiet', 'loud']];

const LEADING = [
    [/\b(?:do|does|did|would|are|is|was|were|should|could|have|has)n['’]t (?:you|it|we|they|there)\b[^?]*/i, 'is put so that yes is the easy answer'],
    [/(?<!how (?:far|much|strongly) )\b(?:do|would) you (?:also |not )?agree\b(?! or dis)/i, 'asks people to agree; most would sooner say yes than no'],
    [/\b(?:surely|obviously|clearly|of course|naturally|needless to say|as you know|as we all know|everyone knows)\b/i, 'says that the answer is plain already'],
    [/\b(?:most people|many people|everyone|everybody|experts|doctors|scientists|studies|research) (?:say|says|think|thinks|believe|believes|agree|agrees|show|shows|recommend|recommends|know|knows|feel|feels)\b/i, 'says first what others think'],
    [/\bhow (?:much|well) (?:do|did|will|would) you (?:enjoy|like|love|appreciate|value)\b/i, 'takes it that they did'],
    [/(?<!\bhow )\b(?:excellent|amazing|wonderful|award-winning|popular|world-class|high-quality|innovative|terrible|awful|harmful|dangerous|unfair|wasteful|ridiculous|outrageous|shocking|greedy|exciting|much-loved|beautiful)\b/i, 'praises or blames the thing before asking about it'],
    [/\b(?:given|considering|in view of|despite) (?:that|the|how|all)\b/i, 'gives a reason for one of the answers first'],
];
const VAGUE = /\b(often|regularly|frequently|occasionally|sometimes|usually|normally|recently|lately|nowadays|these days|many|a lot|several|soon|big|small|large|nearby|local area|reasonable|adequate|heavily)\b/i;
const SPAN = /\b(?:in|over|during|within|for) (?:the |an |your )?(?:last|past|previous|average|typical|usual|normal|next|coming)\b|\b(?:last|past|this|yesterday|today|per|each|every|a|typical|average|usual) (?:day|night|week|weekend|month|year|quarter|term|season|visit|time)\b|\byesterday\b|\btoday\b|\bsince\b|\bever\b/i;
const DOING = /\b(?:do|did|have|has|does) (?:you|your household|your children|your family)\b/i;
const NEGATED = /\b(?:not|no longer|never|cannot|can't|don['’]t|doesn['’]t|shouldn['’]t|isn['’]t|without)\b/i;
const AGAINST = /\b(?:forbid|forbidden|ban|banned|prohibit\w*|oppose\w*|against|abolish\w*|stop\w*|refuse\w*|reject\w*|un(?:fair|safe|necessary|acceptable|reasonable|helpful)|dis(?:agree|like|satisf|allow)\w*|reduce\w*|fail\w*)\b/i;
const ABSOLUTE = /\b(always|never|everyone|everybody|nobody|no one|completely|entirely|absolutely|all of the time|nothing)\b/i;
const HYPOTHETICAL = /\b(?:would you|how likely (?:is it|are you)|do you (?:plan|intend|expect)) [^?]*\b(?:buy|pay|use|visit|come|attend|join|donate|give|recommend|switch|move|vote|subscribe|take part|order|try)\b/i;
const PRESUMES = /^\s*why (?:do|did|are|have|don['’]t|didn['’]t|haven['’]t) you\b|\bhow (?:often|much|many) [^?]*\b(?:smoke|drink|cheat|lie|gamble|steal|argue|speed)\b|\bhave you stopped\b/i;
const WHO = /\b(?:your (?:full |first |last |e-?mail |home |street |postal |phone |telephone |mobile )*(?:name|e-?mail|address|telephone|phone|mobile|signature|social security number|date of birth|birthday|employee number|payroll number))\b/i;
const TOUCHY = /\b(?:income|salary|earn|wages?|debts?|religion|religious|faith|pray|sexual\w*|sexuality|drugs?|alcohol|smok\w+|vote\w*|voting|political party|disabilit\w+|illness|mental health|depress\w+|weight|pregnan\w+|criminal|arrest\w*|ethnic\w*|citizenship|immigration)\b/i;
const OVERALL = /\b(?:overall|in general|generally|all in all|all things considered|on the whole|as a whole|taking everything)\b/i;
const STOP = new Set('a an the of to in on at for with and or is are was were do did does have has had you your we our us i my it its this that these those how what which who when where why would could should will can much many often far any all some there their they be been from by about as not no more most very one last past month months week weeks year years day days please think feel use used'.split(' '));

const wordsOf = (text) => (clean(text).toLowerCase().match(/[a-z][a-z'’-]*/g) || []);
const content = (text) => new Set(wordsOf(text).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(?:ies|es|s|ing|ed)$/, '')));
const shares = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n; };
const isOpposite = (l, r) => OPPOSITES.some(([a, b]) => (l === a && r === b) || (l === b && r === a)) || r === `un${l}` || r === `dis${l}` || l === `un${r}` || l === `dis${r}`;

/** The two things a question joins, or null: `[left, right]` in its own words. */
export function joined(text, words = /\s(and|or|as well as)\s/gi) {
    const bare = clean(text).replace(ONE_THING, (m) => m.replace(/ /g, '_'));
    for (const m of bare.matchAll(words)) {
        const left = bare.slice(0, m.index).split(/[,;:.?(]\s*/).pop().split(' ').filter(Boolean), right = bare.slice(m.index + m[0].length).split(/[,;:.?)]/)[0].split(' ').filter(Boolean);
        if (!left.length || !right.length) continue;
        const l = left[left.length - 1].toLowerCase(), r = right[0].toLowerCase();
        if (isOpposite(l, r) || (right.length > 1 && isOpposite(l, right[1].toLowerCase())) || /^\d/.test(l) || /^\d/.test(r)) continue;
        return [left.slice(-3).join(' '), right.slice(0, 3).join(' ')].map((x) => x.replace(/_/g, ' '));
    }
    return null;
}

/** The numbers an answer such as "18 to 24", "under 18" or "65 or older" stands for. */
export function rangeOf(option) {
    const t = clean(option).toLowerCase().replace(/(\d)[, ](?=\d{3}\b)/g, '$1').replace(/[£$€]/g, ''), n = '(\\d+(?:\\.\\d+)?)';
    let m;
    if ((m = new RegExp(`^${n}\\s*(?:-|–|—|to|and)\\s*${n}\\b`).exec(t))) return [+m[1], +m[2]];
    if ((m = new RegExp(`^(?:under|less than|fewer than|below|younger than)\\s*${n}`).exec(t))) return [-Infinity, +m[1], 'open'];
    if ((m = new RegExp(`^(?:up to|at most)\\s*${n}`).exec(t)) || (m = new RegExp(`^${n}\\s*(?:or|and)\\s*(?:less|under|fewer|younger|below)`).exec(t))) return [-Infinity, +m[1]];
    if ((m = new RegExp(`^(?:over|more than|above|older than)\\s*${n}`).exec(t))) return [+m[1], Infinity, 'open'];
    if ((m = new RegExp(`^(?:at least|from)\\s*${n}`).exec(t)) || (m = new RegExp(`^${n}(?:\\s+(?:times?|years?|people|days?|hours?|children))?\\s*(?:\\+|or more|or over|or older|and over|and above|or above|and older)`).exec(t))) return [+m[1], Infinity];
    if ((m = new RegExp(`^${n}(?:\\s+(?:times?|years?|people|days?|hours?|children))?$`).exec(t))) return [+m[1], +m[1]];
    if (/^(?:none|never|not at all|no times)$/.test(t)) return [0, 0];
    if (/^once$/.test(t)) return [1, 1];
    if (/^once or twice$/.test(t)) return [1, 2];
    if (/^twice$/.test(t)) return [2, 2];
    return null;
}

/** Faults of answers that are ranges of numbers. */
function ranges(q, say) {
    const r = q.options.filter((o) => !/prefer not|don['’]t know|not sure/i.test(o)).map((o) => ({ o, at: rangeOf(o) })), some = r.filter((x) => x.at), all = some.length === r.length;
    if (some.length < 3 || some.length < r.length - 1) return false;
    some.sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1]);
    for (let i = 1; i < some.length; i++) {
        const a = some[i - 1], b = some[i], top = a.at[1], low = b.at[0], openly = a.at[2] || b.at[2];
        if (low < top || (low === top && !openly)) say('choices', 'fault', `${a.o} | ${b.o}`, `"${a.o}" and "${b.o}" both take ${low}, so one person has two right answers.`, `Begin the second at ${top + 1}.`);
        else if (low === top && a.at[2] && b.at[2]) say('choices', 'fault', `${a.o} | ${b.o}`, `${low} itself is in neither "${a.o}" nor "${b.o}".`, `Write "${low} or more" for the second.`);
        else if (!all) continue;
        else if (low > top + 1 ||(low === top + 1 && openly)) say('choices', 'fault', `${a.o} | ${b.o}`, `Between "${a.o}" and "${b.o}" some numbers have no answer.`, 'Let each range begin where the one before it ends.');
    }
    if (all && some[some.length - 1].at[1] !== Infinity) say('choices', 'warning', some[some.length - 1].o, `Nobody above ${some[some.length - 1].at[1]} finds an answer.`, `End with "${some[some.length - 1].at[1] + 1} or more".`);
    return true;
}

/** Faults of a scale. */
function scaleFaults(q, say) {
    const { labels, from, to } = q.scale, n = labels.length, given = labels.filter(Boolean);
    if (n > 11) say('scale', 'note', `${from} to ${to}`, `A scale of ${n} places is finer than people can tell apart.`, 'Five to seven places with a label each, or 0 to 10.');
    if (!given.length) say('scale', 'fault', `${from} to ${to}`, 'The scale has no labels, so nobody knows which end is good.', 'Label both ends at least.');
    if (given.length < n) return;
    const kind = labels.map((l) => (NEUTRAL.test(l) ? 0 : NEGATIVE.test(l) ? -1 : POSITIVE.test(l) ? 1 : null)), plus = kind.filter((k) => k === 1).length, minus = kind.filter((k) => k === -1).length;
    // A scale that begins at none ("Not at all important") has no other side to balance.
    if (/^(?:not at all|never|none|nothing|no\b)/i.test(labels[0]) || /^(?:not at all|never|none|nothing|no\b)/i.test(labels[n - 1])) return;
    if (plus + minus >= 2 && plus !== minus && kind.filter((k) => k === null).length < 2) say('scale', 'fault', labels.join(' | '), `The scale has ${count(plus, 'answer')} on the good side and ${minus} on the bad one, which moves everybody's answer ${plus > minus ? 'up' : 'down'}.`, 'Give both sides as many answers.');
    else if (n % 2 === 0 && plus === minus && plus > 1 && !q.scale.none) say('scale', 'note', labels.join(' | '), 'The scale has no middle and no way out, so people with no opinion must make one up.', 'Add a middle, or "none: No opinion".');
}

/** The faults of one question's words and answers. */
export function judgeQuestion(q, { anonymous = false } = {}) {
    const out = [], judged = ['scale', 'grid'].includes(q.kind);
    const say = (kind, severity, words, sentence, remedy) => out.push({ question: q.id, kind, severity, words: clean(words), sentence, remedy });
    const yesNo = q.kind === 'choice' && q.options.some((o) => /^yes\b/i.test(o)) && q.options.some((o) => /^no\b/i.test(o));
    const statement = (text, row) => {
        const name = row ? `The row "${short(text)}"` : 'The question', n = wordsOf(text).length;
        let m;
        for (const [pattern, why] of LEADING) if ((m = pattern.exec(text)) && !(row && (pattern === LEADING[2][0] || pattern === LEADING[5][0]))) { say('leading', 'fault', m[0], `${name} ${why}: "${short(m[0], 50)}".`, 'Ask it so that either answer is as easy to give.'); break; }
        if ((judged || yesNo) && q.kind !== 'note') { const two = joined(text, judged ? undefined : /\s(and|as well as)\s/gi); if (two) say('double', 'fault', two.join(' / '), `${name} asks about "${two[0]}" and about "${two[1]}" at once; somebody who thinks differently of the two has no answer.`, 'Make two questions of it.'); }
        if (!row && (text.match(/\?/g) || []).length > 1) say('double', 'fault', text, 'There are two questions in one, and one answer.', 'Ask each by itself.');
        if (NEGATED.test(text) && (AGAINST.test(text.replace(NEGATED, '')) || (judged && NEGATIVE.test(q.scale.labels[0])))) say('negative', 'warning', NEGATED.exec(text)[0], `${name} says no to something that is itself a no; people lose count and tick the wrong side.`, 'Say it without the "not".');
        if (judged && (m = ABSOLUTE.exec(text))) say('absolute', 'warning', m[0], `${name} says "${m[0]}": one exception is enough to disagree, whatever one thinks.`, 'Say what usually holds, or ask how often.');
        if (n > (row ? 20 : 30)) say('hard', 'warning', '', `${name} has ${n} words; many will answer before the end.`, 'Under twenty words; put explanations in "help".');
        const hard = wordsOf(text).filter((w) => w.length > 14), capitals = (text.match(/\b[A-Z]{3,}\b/g) || []);
        if (hard.length || capitals.length) say('hard', 'note', [...hard, ...capitals].join(', '), `${name} uses ${listed([...hard, ...capitals].map((w) => `"${w}"`))}, which not everybody knows.`, 'Say it in everyday words, or explain it.');
    };
    if (q.kind === 'note') return out;
    const text = q.text, how = /\bhow (?:often|many times|frequently)\b/i.test(text);
    statement(text, false);
    for (const t of q.kind === 'grid' ? q.items : []) statement(t.text, true);
    const loose = text.replace(/\bhow (?:often|many)\b/gi, '').match(VAGUE);
    if (loose) say('vague', 'warning', loose[0], `"${loose[0]}" means something different to each person.`, 'Give a number or a time: "in the last 7 days", "3 times or more".');
    if (DOING.test(text) && how && !SPAN.test(text)) say('vague', 'warning', 'how often', 'It asks how often without saying in what time.', 'Name it: "in the last 4 weeks".');
    if (/\b(?:last|past) (?:\d+|two|three|five|ten|few|several) years\b|\b(?:last|past) (?:12|twelve) months\b/i.test(text) && (how || q.kind === 'number')) say('memory', 'note', '', 'Nobody counts so far back; the answers will be guesses, mostly round ones.', 'Ask about the last week or month, or for the last time it happened.');
    if (PRESUMES.test(text)) say('presumes', 'warning', PRESUMES.exec(text)[0], 'It takes for granted something that may not be so of this person.', 'Ask first whether, and ask this only of those who say yes ("if:").');
    if (HYPOTHETICAL.test(text)) say('hypothetical', 'note', '', 'What people say they would do is more than what they do.', 'Ask what they did last time, or compare offers ("cards"); do not read the share as a forecast.');
    if (anonymous && WHO.test(text)) say('anonymity', 'fault', WHO.exec(text)[0], `The questionnaire says it is anonymous, and this asks for ${WHO.exec(text)[0].toLowerCase()}.`, 'Leave it out, or do not call it anonymous.');
    if (q.kind === 'scale' || q.kind === 'grid') scaleFaults(q, say);
    const lead = /\bhow (satisfied|happy|likely|good|easy|important|safe|helpful|clear)\b(?! or\b)/i.exec(text), other = lead && (OPPOSITES.find((p) => p[0] === lead[1].toLowerCase()) || [])[1];
    if (judged && other && other !== 'unimportant' && NEGATIVE.test(q.scale.labels[0]) && !/^not at all/i.test(q.scale.labels[0]) && !new RegExp(`\\b${other}\\b`, 'i').test(text)) say('leading', 'note', lead[0], `"${lead[0]}" names one side of the scale only.`, `"How ${lead[1].toLowerCase()} or ${other}".`);
    if (q.kind === 'grid' && q.items.length > 3 && /agree/i.test(q.scale.labels.join(' ')) && !q.items.some((t) => t.reversed)) say('scale', 'note', '', 'All rows point one way, so those who agree with everything cannot be told from those who mean it.', 'Turn one or two of them round, and mark them "reversed:".');
    if (q.options) {
        const every = [...q.options, q.other || ''].join(' | '), numeric = ranges(q, say), fuzzy = q.options.filter((o) => /^(?:very |quite |fairly )?(?:often|sometimes|rarely|regularly|occasionally|seldom|frequently)$/i.test(o));
        if (fuzzy.length > 1) say('vague', 'warning', fuzzy.join(' | '), `${listed(fuzzy.map((o) => `"${o}"`))} are different numbers for different people.`, 'Use numbers: "once a week", "2 or 3 times a month".');
        const wayOut = /\b(?:other|none|neither|something else|somewhere else|someone else|not sure|don['’]t know|does not apply|doesn['’]t apply|not applicable|no opinion|prefer not|nothing|never|not at all|no\b)/i.test(every);
        if (q.kind === 'many' && !q.alone.length && !/\bnone|nothing\b/i.test(every)) say('choices', 'warning', '', 'Whoever does none of these ticks nothing, and cannot be told from whoever skipped it.', 'Add "[ ] alone: None of these".');
        else if (!numeric && !yesNo && !q.other && !wayOut && q.options.length > 2 && !fuzzy.length) say('choices', 'note', '', 'Whoever fits none of these answers must tick a wrong one.', 'Add "( ) other: Something else", if the list could be short of something.');
        const places = q.options.filter((o) => POSITIVE.test(o) || NEGATIVE.test(o));
        if (yesNo && !/don['’]t know|not sure|unsure|no opinion/i.test(every)) say('choices', 'note', '', 'There is no answer for whoever does not know.', "Add \"( ) Don't know\".");
        if (q.options.length > 6 && !q.shuffle && !numeric && places.length < q.options.length / 2) say('order', 'note', '', `There are ${q.options.length} answers in one order; on a page the first ones are ticked more often.`, 'Mark it "shuffle", unless the order means something.');
        if (q.options.length > 15) say('choices', 'warning', '', `${q.options.length} answers are more than anyone reads.`, 'Join some, or ask in two steps.');
    }
    return out;
}

/** The faults of the order in which things are asked. */
export function judgeOrder(s) {
    const out = [], asked = s.questions.filter((q) => q.kind !== 'note'), say = (q, kind, severity, sentence, remedy) => out.push({ question: q.id, kind, severity, words: '', sentence, remedy });
    const topic = new Map(asked.map((q) => [q.id, content([q.text, ...(q.items || []).map((t) => t.text), ...(q.options || [])].join(' '))]));
    asked.forEach((q, i) => {
        const before = asked.slice(0, i), judged = (x) => ['scale', 'grid'].includes(x.kind);
        if (OVERALL.test(q.text) && judged(q)) { const parts = before.filter(judged); if (parts.length) say(q, 'order', 'warning', `"${short(q.text)}" comes after ${parts.length === 1 ? 'a question' : 'questions'} about parts of it, so the answer is about those parts.`, 'Ask for the whole first, and for the parts after it.'); }
        if (q.kind === 'text') {
            const told = before.find((x) => (x.options?.length > 3 || x.items) && x.kind !== 'grid' && shares(content(q.text), topic.get(x.id)) >= 2);
            if (told) say(q, 'order', 'note', `"${short(q.text)}" is asked after "${short(told.text)}" has listed answers, and many will repeat the list.`, 'Ask it in their own words first, then with the list.');
        }
        if (i < Math.min(3, asked.length / 3) && (TOUCHY.test(q.text) || (q.background && /\b(?:age|old|born|sex|gender|income|education|married)\b/i.test(q.text))) && !asked.some((x) => x.stop)) say(q, 'order', TOUCHY.test(q.text) ? 'warning' : 'note', `"${short(q.text)}" is personal and comes at the beginning, where it makes people stop.`, 'Put it near the end, unless what follows depends on it.');
        if (TOUCHY.test(q.text) && q.kind === 'choice' && !/prefer not/i.test(q.options.join(' '))) say(q, 'choices', 'note', `"${short(q.text)}" is touchy; some will leave the questionnaire rather than answer.`, 'Add "( ) Prefer not to say".');
    });
    for (let i = 1; i < asked.length; i++) { const a = asked[i - 1], b = asked[i]; if (a.kind === 'scale' && b.kind === 'scale' && a.scale.labels.length === b.scale.labels.length && a.scale.labels[0] && b.scale.labels[0] && NEGATIVE.test(a.scale.labels[0]) !== NEGATIVE.test(b.scale.labels[0]) && POSITIVE.test(b.scale.labels[0]) !== POSITIVE.test(a.scale.labels[0])) say(b, 'scale', 'warning', `The scale of "${short(b.text)}" runs the other way from the one before it, and many will not see that.`, 'Let all scales run one way.'); }
    const back = asked.filter((q) => q.background), few = back.filter((q) => q.kind === 'number' && /\b(?:age|old|born)\b/i.test(q.text));
    if (s.anonymous) for (const q of few) say(q, 'anonymity', 'note', `The exact answer to "${short(q.text)}" together with other questions can point to one person.`, 'Ask for a range of ten years or more.');
    if (s.anonymous && back.length > 4) say(back[4], 'anonymity', 'warning', `${back.length} questions ask who someone is; together they single people out even without a name.`, 'Keep those by which you will really compare.');
    if (!s.about) out.push({ question: null, kind: 'about', severity: 'note', words: '', sentence: 'Nothing says what the questions are for, and people answer more when they know.', remedy: 'Add "about:" with who asks, why, and what happens with the answers.' });
    return out;
}

const RANK = { fault: 0, warning: 1, note: 2 };

/** Every finding about the words, the answers and the order, worst first. */
export function judgeWording(s) {
    const found = [...s.questions.flatMap((q) => judgeQuestion(q, { anonymous: !!s.anonymous })), ...judgeOrder(s)];
    return found.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
}
