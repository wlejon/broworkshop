// stage.js — a scene in words, as who does what and when.
//
//   MIA comes in from the left to the bench.
//   She sees the tree, laughs.
//   MIA: Is this seat *taken*?
//   (0.5)
//   TOM [points at the tree]: Yes. By *Gerald*. [MIA smiles]
//   [rain] TOM looks up. Meanwhile MIA opens the umbrella.
//
// A line of its own is a paragraph: a direction, what someone says after their name and a colon, or a pause in
// seconds. Sentences come one after another; one that begins with `while`, `as` or `meanwhile` comes with the
// one before it. `[rain]`, a word that is no direction, is a cue: its time is given back. In what is said, a word
// between *stars* is the one that is meant, and a direction in brackets is done at the word after it.
//
//   const plan = stageWords(script, { cast: { mia: { she: true, x: -900 }, tom: { he: true, x: 190, seat: 88 } },
//                                     places: { bench: { x: -120 } }, things: { tree: { x: 60, y: -90 } }, takes });
//   plan.acts.mia;      // for perform.js
//   plan.lines;         // [{ who, text, at, to, words }]
//   plan.cues.rain;     // seconds
//   plan.unknown;       // what it made nothing of, and why: nothing is passed over in silence
//
// WORDS lists what may be said.

import { FEELINGS, GESTURES } from './perform.js';
import { lipsFor, plainOf } from './speech.js';

const PACE = { walk: 170, run: 400 };
const MOOD_WORDS = { happy: 'glad', pleased: 'glad', angry: 'cross', annoyed: 'cross', unsure: 'doubtful', confused: 'puzzled', shocked: 'surprised', startled: 'surprised', embarrassed: 'shy', sleepy: 'tired', unhappy: 'sad', anxious: 'worried' };
const moodIn = (words) => { for (const w of words.toLowerCase().match(/[a-z]+/g) || []) { if (FEELINGS[w]) return w; if (MOOD_WORDS[w]) return MOOD_WORDS[w]; } return null; };

/** The verbs there are, for whoever writes a script, each with what may follow it. */
export const WORDS = [
    'comes in | enters (from the left | right) (to PLACE)', 'walks | goes | steps | runs | hurries (to PLACE | WHO | THING, left, right, back)', 'leaves (to the left | right)',
    'turns (to WHO, away, to us)', 'looks | glances | stares (at WHO | THING | PLACE, up, down, away, at us)', 'sees | notices (WHO | THING)',
    'laughs', 'smiles', 'frowns', 'sighs', 'gasps', `is | feels | looks MOOD: ${Object.keys(FEELINGS).join(' ')}`,
    'nods', 'shakes his | her head', 'waves', 'points (at)', 'shrugs', 'claps', 'thinks', 'explains', 'crosses her arms', 'puts his hands on his hips', 'puts a hand on her heart', 'covers her mouth',
    'sits', 'stands up', 'leans out (a little) (to the left | right)', 'leans back', 'bows', 'cheers', 'jumps', 'takes | picks up THING', 'gives THING to WHO', 'puts THING on PLACE', 'opens | closes THING', 'holds THING over WHO | THING', 'waits (2 seconds)',
];

/**
 * `cast[name]` says where each begins, { x, z, yaw, seat, mood, he | she | they }, `places[name]` { x, z, y, seat },
 * `things[name]` { x, y, z, hold, opened, by } (`hold` a gesture that carries it, `opened` one for when it is open, `by` who has it at first).
 * `takes` are the spoken lines in order, { words, duration } as recordScript gives them; without them each
 * line takes about as long as saying it does. `edges` are where out of the picture is.
 */
export function stageWords(script, { cast, places = {}, things = {}, takes = null, edges = [-1150, 1150], begin = 0 }) {
    const names = Object.keys(cast), acts = Object.fromEntries(names.map((n) => [n, []])), lines = [], cues = {}, unknown = [], moves = Object.fromEntries(Object.keys(things).map((n) => [n, []]));
    const state = Object.fromEntries(names.map((n) => [n, { x: 0, z: 0, yaw: 0, mood: 'calm', ...cast[n], sits: !!cast[n].seat, looks: null }])), holds = {};
    let now = begin, last = begin, who = names[0];
    const find = (words, list) => list.filter((n) => new RegExp(`\\b${n}\\b`, 'i').test(words)).sort((a, b) => b.length - a.length)[0];
    const pronoun = (w) => ({ she: 'she', her: 'she', he: 'he', him: 'he', his: 'he', they: 'they', them: 'they' }[w.toLowerCase()]);
    const add = (name, act) => acts[name].push(act);

    // What is spoken of: someone else, a thing, a place, or a way.
    function target(words, self) {
        const person = find(words, names.filter((n) => n !== self));
        if (person) return { person };
        const thing = find(words, Object.keys(things));
        if (thing) return { thing };
        const place = find(words, Object.keys(places));
        if (place) return { place };
        const m = /\b(him|her|them)\b/i.exec(words), other = m && names.find((n) => n !== self && cast[n][pronoun(m[1])]);
        if (other) return { person: other };
        const way = /\b(up|down|left|right|away|back|forward|ahead|us|it|round|around)\b/i.exec(words);
        return way ? { way: way[1].toLowerCase() } : null;
    }
    const spot = (to) => (to.person ? state[to.person] : to.place ? places[to.place] : to.thing ? (holds[to.thing] ? state[holds[to.thing].by] : moved[to.thing]) : null);
    const moved = Object.fromEntries(Object.entries(things).map(([n, q]) => [n, { x: q.x || 0, y: q.y || 0, z: q.z || 0 }]));
    const toward = (self, to) => {
        const s = state[self];
        if (to.way) return { left: -Math.PI / 2, right: Math.PI / 2, us: 0, ahead: s.yaw, away: s.yaw + Math.PI * 0.85, back: s.yaw + Math.PI, round: s.yaw + Math.PI, around: s.yaw + Math.PI }[to.way];
        const p = spot(to);
        return p ? Math.atan2(p.x - s.x, (p.z || 0) - s.z) : undefined;
    };
    function release(thing, t) { const h = holds[thing]; if (h) { h.act.long = Math.max(0.4, t - h.act.at + 0.35); delete holds[thing]; } }
    function hold(thing, name, t, kind = things[thing].hold || 'carry', given = null) {
        if (!GESTURES[kind]) throw new Error(`animate: ${thing} is held by "${kind}", which is no gesture`);
        release(thing, t);
        // A second thing goes into the other hand.
        const busy = Object.values(holds).filter((h) => h.by === name).map((h) => h.hand), hand = given || things[thing].hand || (busy.includes('R') ? 'L' : 'R'), act = { do: 'gesture', kind, at: t, long: 1e6, hand };
        add(name, act);
        holds[thing] = { by: name, hand, act };
        moves[thing].push({ at: t + 0.12, by: name, hand: GESTURES[kind].both ? 'both' : hand });
    }
    for (const [thing, q] of Object.entries(things)) if (q.by) hold(thing, q.by, begin - 2);

    // What is held up toward a side is in the hand of that side, so that it does not stand before the face: of whoever has turned that way it is the far one.
    const clear = (right) => (right ? 'L' : 'R');

    // Each verb: what it is known by, and what it does at `t`; gives how long until the next begins, or a string that says what is amiss.
    const quicker = (words) => (/\b(slowly|gently)\b/i.test(words) ? 0.65 : /\b(quickly|fast|suddenly)\b/i.test(words) ? 1.5 : 1);
    function goes(name, t, x, z, pace) {
        const s = state[name], far = Math.hypot(x - s.x, z - s.z), asked = t;
        if (far < 2) return 0;
        if (s.sits) { add(name, { do: 'stand', at: t }); s.sits = false; t += 0.55; }
        const time = Math.max(0.5, far / pace + 0.4);
        add(name, { do: 'go', at: t, x, z, time });
        add(name, { do: 'look', at: t - 0.1, to: null });
        s.yaw = Math.atan2(x - s.x, z - s.z);
        s.x = x; s.z = z;
        return time + t - asked;
    }
    const beside = (name, to) => {
        const p = spot(to), s = state[name];
        if (!p) return null;
        const apart = to.person ? 170 : to.thing ? 130 : 0, side = s.x <= p.x ? -1 : 1;
        return [p.x + side * apart, to.place ? p.z || 0 : s.z];
    };
    const does = (kind, wait) => (name, t, rest) => { const to = target(rest, name); add(name, { do: 'gesture', kind, at: t, to, ...(GESTURES[kind].points && !to ? { hand: 'R' } : {}) }); if (to && !to.way) add(name, { do: 'look', at: t - 0.12, to }); return wait === undefined ? GESTURES[kind].long * 0.7 : wait; };
    const feels = (mood, wait = 0.35) => (name, t) => { add(name, { do: 'feel', at: t, mood }); state[name].mood = mood; return wait; };
    const looksAt = (name, t, rest, how) => {
        const to = target(rest, name);
        if (!to) return `nothing I know to look at in "${rest.trim()}"`;
        add(name, { do: 'look', at: t, to, quick: how });
        state[name].looks = to;
        return 0.45;
    };
    const VERBS = [
        [/^(?:comes? in|enters?|walks? in|runs? in)\b/, (name, t, rest, words) => {
            const s = state[name], left = /\bright\b/i.test(rest) ? 1 : /\bleft\b/i.test(rest) ? 0 : s.x > 0 ? 1 : 0, to = target(rest.replace(/from the (left|right)/i, ''), name), p = to && !to.way ? beside(name, to) : [left ? edges[1] - 700 : edges[0] + 700, s.z];
            if (!p) return `no place to come to in "${rest.trim()}"`;
            // It begins outside, wherever they were said to be.
            if (!acts[name].some((a) => a.do === 'go')) { s.x = edges[left]; cast[name] = { ...cast[name], x: s.x }; }
            return goes(name, t, p[0], p[1], (/^run/.test(words) ? PACE.run : PACE.walk) * quicker(words));
        }],
        [/^(?:leaves?|goes out|walks? out|walks? off|runs? off)\b/, (name, t, rest, words) => goes(name, t, edges[/\bleft\b/i.test(rest) ? 0 : /\bright\b/i.test(rest) || state[name].x > 0 ? 1 : 0], state[name].z, (/^run/.test(words) ? PACE.run : PACE.walk) * quicker(words))],
        [/^(?:walks?|goes|go|steps?|runs?|hurr(?:y|ies)|strolls?|comes?)\b/, (name, t, rest, words) => {
            const to = target(rest, name), s = state[name], pace = (/^run/.test(words) ? PACE.run : /^hurr/.test(words) ? 240 : /^stroll/.test(words) ? 110 : PACE.walk) * quicker(words), step = /^step/.test(words) ? 90 : 320;
            if (!to) return `nowhere to go in "${rest.trim()}"`;
            if (to.way) {
                const by = { left: [-step, 0], right: [step, 0], us: [0, step / 2], forward: [Math.sin(s.yaw) * step, Math.cos(s.yaw) * step], ahead: [Math.sin(s.yaw) * step, Math.cos(s.yaw) * step], back: [-Math.sin(s.yaw) * step, -Math.cos(s.yaw) * step], away: [-Math.sin(s.yaw) * step, 0] }[to.way];
                return by ? goes(name, t, s.x + by[0], s.z + by[1], pace) : `no way to go "${to.way}"`;
            }
            const p = beside(name, to);
            return goes(name, t, p[0], p[1], pace);
        }],
        [/^turns?\b/, (name, t, rest) => {
            const to = target(rest, name) || (state[name].looks && !state[name].looks.way ? state[name].looks : { way: 'round' }), yaw = toward(name, to);
            if (yaw === undefined) return `no way to turn in "${rest.trim()}"`;
            add(name, { do: 'turn', at: t + 0.1, yaw });
            add(name, { do: 'look', at: t, to: to.way ? null : to });
            state[name].yaw = yaw;
            return 0.6;
        }],
        [/^(?:is|are|feels?|looks?|seems?|becomes?)\b(?!\s+(?:at|to|up|down|away|back|left|right|round|around|over|for)\b)/, (name, t, rest) => { const mood = moodIn(rest); return mood ? feels(mood)(name, t) : `no feeling I know in "${rest.trim()}"; there are ${Object.keys(FEELINGS).join(', ')}`; }],
        [/^(?:glances?)\b/, (name, t, rest) => { const back = state[name].looks, wait = looksAt(name, t, rest, 1.5); if (typeof wait === 'string') return wait; add(name, { do: 'look', at: t + 0.8, to: back }); state[name].looks = back; return 1; }],
        [/^(?:looks?|stares?|gazes?|peers?)\b/, (name, t, rest, words) => looksAt(name, t, rest, quicker(words))],
        [/^(?:sees?|notices?|spots?)\b/, (name, t, rest) => {
            const wait = looksAt(name, t, rest, 1.4);
            if (typeof wait === 'string') return wait;
            // It is a moment before one knows what one sees.
            add(name, { do: 'feel', at: t + 0.22, mood: 'surprised', quick: true });
            add(name, { do: 'feel', at: t + 0.85, mood: state[name].mood });
            return 0.8;
        }],
        [/^(?:laughs?|giggles?|chuckles?)\b/, (name, t, rest, words) => { const long = /^(gig|chu)/.test(words) ? 1.1 : 1.7; add(name, { do: 'laugh', at: t, long }); return long * 0.75; }],
        [/^(?:smiles?|grins?|beams?)\b/, feels('glad')],
        [/^(?:frowns?|scowls?)\b/, feels('cross')],
        [/^sighs?\b/, (name, t) => { add(name, { do: 'feel', at: t, mood: 'tired' }); add(name, { do: 'feel', at: t + 1.1, mood: state[name].mood }); return 0.9; }],
        [/^gasps?\b/, (name, t) => { add(name, { do: 'feel', at: t, mood: 'surprised', quick: true }); state[name].mood = 'surprised'; return 0.5; }],
        [/^nods?\b/, (name, t) => { add(name, { do: 'nod', at: t }); return 0.65; }],
        [/^shakes? (?:his|her|their) head\b/, (name, t) => { add(name, { do: 'shake', at: t }); return 0.75; }],
        [/^waves?\b/, does('wave')], [/^points?\b/, does('point')], [/^shrugs?\b/, does('shrug')], [/^claps?\b/, does('clap')], [/^thinks?\b/, does('think')], [/^explains?\b/, does('explain', 0.4)],
        [/^cross(?:es)? (?:his|her|their) arms\b/, does('arms', 0.5)], [/^puts? (?:his|her|their) hands? on (?:his|her|their) hips?\b/, does('hips', 0.5)], [/^puts? (?:a|his|her|their) hand on (?:his|her|their) (?:heart|chest)\b/, does('heart')], [/^covers? (?:his|her|their) mouth\b/, does('cover')],
        [/^leans? out\b/, (name, t, rest) => { const m = /\b(left|right)\b/i.exec(rest); if (!m) return 'to the left or to the right?'; add(name, { do: 'lean', at: t, to: (/l/i.test(m[1][0]) ? -1 : 1) * (/\ba little\b/i.test(rest) ? 0.4 : 1) }); return 0.6; }],
        [/^(?:leans? back|sits? up|straightens)\b/, (name, t) => { add(name, { do: 'lean', at: t, to: 0 }); return 0.5; }],
        [/^bows?\b/, (name, t) => { add(name, { do: 'bow', at: t }); return 1.2; }], [/^cheers?\b/, does('cheer')],
        [/^sits?\b/, (name, t, rest) => {
            const s = state[name], to = target(rest, name), p = to && to.place ? places[to.place] : null, wait = p ? goes(name, t, p.x, p.z || 0, PACE.walk) : 0, seat = (p && p.seat) || (Object.values(places).filter((q) => q.seat && Math.abs(q.x - s.x) < 160)[0] || { seat: 88 }).seat;
            add(name, { do: 'turn', at: t + wait, yaw: 0 });
            add(name, { do: 'sit', at: t + wait + 0.3, seat });
            s.sits = true; s.yaw = 0;
            return wait + 0.95;
        }],
        [/^(?:stands?|gets?) up\b|^rises?\b/, (name, t) => { add(name, { do: 'stand', at: t }); state[name].sits = false; return 0.7; }],
        [/^(?:jumps?|leaps?|hops?)\b/, (name, t, rest, words) => { add(name, { do: 'jump', at: t + 0.3, high: /^hop/.test(words) ? 28 : 60 }); return 1.05; }],
        [/^(?:takes?|picks? up|grabs?|lifts?)\b/, (name, t, rest) => {
            const thing = find(rest, Object.keys(things));
            if (!thing) return `nothing to take in "${rest.trim()}"`;
            add(name, { do: 'look', at: t - 0.1, to: { thing } });
            add(name, { do: 'gesture', kind: 'reach', at: t, long: 0.75, hand: 'R' });
            hold(thing, name, t + 0.38);
            return 0.9;
        }],
        [/^(?:gives?|hands?|passes)\b/, (name, t, rest) => {
            const thing = find(rest, Object.keys(things)), to = target(thing ? rest.replace(new RegExp(thing, 'i'), '') : rest, name);
            if (!thing || !to || !to.person) return `who gives what to whom? "${rest.trim()}"`;
            add(name, { do: 'gesture', kind: 'give', at: t, long: 0.95 });
            add(name, { do: 'look', at: t - 0.1, to });
            add(to.person, { do: 'gesture', kind: 'reach', at: t + 0.2, long: 0.8, hand: 'R' });
            hold(thing, to.person, t + 0.62);
            return 1.1;
        }],
        [/^(?:puts?|sets?|places?)\b/, (name, t, rest) => {
            const thing = find(rest, Object.keys(things)), place = find(rest, Object.keys(places)), p = place ? places[place] : { x: state[name].x + 70 * Math.sign(Math.sin(state[name].yaw) || 1), y: 0, z: state[name].z };
            if (!thing) return `nothing to put down in "${rest.trim()}"`;
            add(name, { do: 'gesture', kind: 'reach', at: t, long: 0.8, hand: 'R' });
            release(thing, t + 0.4);
            moved[thing] = { x: p.x, y: p.y || 0, z: p.z || 0 };
            moves[thing].push({ at: t + 0.35, ...moved[thing] });
            return 0.9;
        }],
        [/^(?:opens?|closes?|shuts?)\b/, (name, t, rest, words) => {
            const thing = find(rest, Object.keys(things));
            if (!thing) return `nothing to open or close in "${rest.trim()}"`;
            const open = /^open/.test(words), { opened } = things[thing];
            if (open && opened) hold(thing, name, t, opened, clear(Math.sin(state[name].yaw) >= 0));
            else if (!holds[thing] || holds[thing].by !== name || opened) hold(thing, name, t);
            moves[thing].push({ at: t + 0.35, open: open ? 1 : 0 });
            return 0.8;
        }],
        [/^holds?\b.*\bover\b/, (name, t, rest, words) => {
            const thing = find(words.split(/\bover\b/i)[0], Object.keys(things));
            if (!thing) return `nothing to hold in "${words}"`;
            const over = target(words.split(/\bover\b/i).pop(), name), p = over && spot(over);
            hold(thing, name, t, 'shelter', clear(p ? p.x >= state[name].x : Math.sin(state[name].yaw) >= 0));
            return 0.7;
        }],
        [/^waits?\b/, (name, t, rest) => { const m = /(\d+(?:\.\d+)?)/.exec(rest); return m ? Number(m[1]) : 1; }],
    ];

    /** One thing done, from `t`: how long it takes. */
    function clause(words, t, line, self = null) {
        let rest = words.trim().replace(/^(?:and|then|but)\s+/i, '');
        const first = /^([\w-]+)\b/.exec(rest), named = first && names.find((n) => n.toLowerCase() === first[1].toLowerCase()), p = first && pronoun(first[1]);
        if (named) { who = named; rest = rest.slice(first[0].length).trim(); } else if (p && !/^(her|his|them)$/i.test(first[1])) {
            const same = cast[who][p] ? who : names.find((n) => cast[n][p]);
            if (!same) { unknown.push({ line, words, why: `nobody is "${first[1]}"` }); return 0; }
            who = same;
            rest = rest.slice(first[0].length).trim();
        } else if (self) who = self;
        rest = rest.replace(/^(?:(?:slowly|quickly|suddenly|gently|just|now|still|softly|also)\s+)+/i, '');
        const low = rest.toLowerCase();
        for (const [verb, act] of VERBS) {
            const m = verb.exec(low);
            if (!m) continue;
            const doing = who, took = act(doing, t, rest.slice(m[0].length), `${low} ${words}`);
            if (typeof took !== 'string') return took;
            unknown.push({ line, words, why: took });
            return 0;
        }
        unknown.push({ line, words, why: `no verb I know; there are: ${WORDS.map((w) => w.split(' (')[0]).join('; ')}` });
        return 0;
    }
    const isAct = (words) => /\s/.test(words.trim()) || VERBS.some(([v]) => v.test(words.trim().toLowerCase()));
    const cue = (name) => { if (name in cues) throw new Error(`animate: the cue ${name} is in the script twice`); cues[name] = now; };

    function direction(text, line) {
        for (const piece of text.split(/(\[[^\]]*\]|\(\d+(?:\.\d+)?\))/)) {
            if (/^\[/.test(piece)) { if (isAct(piece.slice(1, -1))) clause(piece.slice(1, -1), now, line); else cue(piece.slice(1, -1).trim()); continue; }
            if (/^\(\d/.test(piece)) { now += Number(piece.slice(1, -1)); last = now; continue; }
            for (const sentence of piece.replace(/,\s+(to|towards?|on|at|from)\s/gi, ' $1 ').split(/[.;!]\s*|,\s*(?:and\s+)?|\s+and\s+(?=[a-z]+s\b)|\s+then\s+/i)) {
                const words = (sentence || '').trim();
                if (!words) continue;
                const also = /^(?:while|as|meanwhile)\b,?\s*/i.exec(words), from = also ? last : now, before = now;
                now = from;
                const took = clause(also ? words.slice(also[0].length) : words, from, line);
                last = from;
                now = Math.max(before, from + took);
            }
        }
    }

    function speech(name, early, text, line) {
        const tokens = [...text.matchAll(/\[([^\]]+)\]|[^\s[]+/g)], words = [], at = [];
        for (const m of tokens) if (m[1] === undefined) words.push(m[0]); else at.push([m[1], words.length]);
        const { text: plain, meant } = plainOf(words.join(' ')), take = takes ? takes[lines.length] : null, count = words.length;
        if (takes && !take) throw new Error(`animate: there is no take for "${plain}"`);
        const guess = () => { let t = 0; return words.map((w) => { const long = 0.12 + 0.055 * w.length, q = { from: t, to: t + long, text: w.replace(/\*/g, '') }; t += long + (/[.,!?]\*?$/.test(w) ? 0.28 : 0.03); return q; }); };
        const said = take ? take.words : guess(), long = take ? take.duration : said[count - 1].to + 0.1, start = now;
        if (said.length !== count) throw new Error(`animate: ${said.length} words are timed, of ${count} in "${plain}"`);
        who = name;
        if (early) clause(early, start - 0.15, line, name);
        for (const [does1, i] of at) {
            const t = start + (i < count ? said[i].from : said[count - 1].to);
            if (isAct(does1)) clause(does1, t, line, name); else { if (does1 in cues) throw new Error(`animate: the cue ${does1} is in the script twice`); cues[does1] = t; }
        }
        who = name;
        add(name, { do: 'say', at: start, line: lipsFor(plain, said, { meant }) });
        // Whoever is spoken to looks at who speaks, if they were looking at nothing; and of two, each at the other.
        for (const n of names) {
            const to = n !== name ? name : names.length === 2 ? names.find((o) => o !== name) : null;
            if (!to || state[n].looks) continue;
            add(n, { do: 'look', at: n === name ? start - 0.2 : start + 0.25, to: { person: to } });
            state[n].looks = { person: to };
        }
        lines.push({ who: name, text: plain, at: start, to: start + long, words: said });
        now = start + long + 0.28;
        last = start;
    }

    script.split('\n').forEach((source, i) => {
        const text = source.trim();
        if (!text) return;
        const m = /^([\w-]+)\s*(?:[[(]([^\])]+)[\])])?\s*:\s*(.+)$/.exec(text), name = m && names.find((n) => n.toLowerCase() === m[1].toLowerCase());
        if (name) speech(name, m[2], m[3], i + 1);
        else if (m && /^[A-Z][A-Z-]+$/.test(m[1])) unknown.push({ line: i + 1, words: text, why: `nobody is called ${m[1]}` });
        else direction(text, i + 1);
    });
    if (takes && takes.length !== lines.length) throw new Error(`animate: ${takes.length} takes, of ${lines.length} lines that are spoken`);
    for (const name of names) acts[name].sort((a, b) => a.at - b.at);
    for (const m of Object.values(moves)) m.sort((a, b) => a.at - b.at);
    return { acts, lines, cues, moves, unknown, end: now, cast };
}

/** The lines that are spoken in a script, in order, to have them recorded: [{ who, text }]. */
export function linesOf(script, cast) {
    const out = [];
    for (const source of script.split('\n')) {
        const m = /^\s*([\w-]+)\s*(?:[[(][^\])]+[\])])?\s*:\s*(.+)$/.exec(source), who = m && Object.keys(cast).find((n) => n.toLowerCase() === m[1].toLowerCase());
        if (who) out.push({ who, text: plainOf(m[2].replace(/\[[^\]]*\]/g, ' ').trim()).text });
    }
    return out;
}
