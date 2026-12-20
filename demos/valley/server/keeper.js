// keeper.js — who listens in the valley and does what is asked: a language
// model with the valley's tools (tools.js). It is told what it is once
// (prompt.js), and with each thing that is said to it how the valley is then
// (situation.js). It answers each at once in a few words, at work or not, and
// says with that what is to come of it: nothing, for mere talk; something to
// make, when what it is at is done; or that in place of what it is at.
import { contentText, createAgent } from "/lib/kit/agent.js";
import { createFloor } from "/app/server/floor.js";
import { kindsIn, nearLine } from "/app/server/near.js";
import { createProgress } from "/app/server/progress.js";
import { PROMPT } from "/app/server/prompt.js";
import { situation } from "/app/server/situation.js";
import { createSketches } from "/app/server/sketch.js";
import { keeperTools } from "/app/server/tools.js";
import { FLOOR } from "/app/world/range.js";

/** Tokens of talk kept; when there is more, the oldest goes, but for the words themselves. */
const KEEPS = 22000;
/** Tokens it may write in one turn, and the most a talk may come to with all that is done for one wish. */
const WRITES = 12000, ROOM = 72000;
/** What a message comes to in tokens, about. */
const sizeOf = (m) => (typeof m.content === 'string' ? m.content.length / 3.5 : m.content.reduce((n, b) => n + (b.type === 'image' ? 500 : JSON.stringify(b.text ?? b.thinking ?? b.arguments ?? '').length / 3.3), 0));
const SAYS = 'The visitor says:';
const DOING = { put: (a) => `seeing to ${a.name ?? `the ${a.id ?? a.kind}`}`, player: () => 'seeing to you', make: (a) => `making ${a.name ?? 'something'}`, copy: () => 'making more of them', edit: (a) => `going over the ${a.id}`, read: () => 'thinking it over', remove: (a) => `taking away the ${[a.ids ?? a.id ?? 'things'].flat().slice(0, 3).join(', the ')}`, land: (a) => (a.what === 'hill' ? 'raising the land' : 'seeing to the stream'), weather: () => 'calling the weather', pass_time: () => 'letting time go by', look: () => 'having a look' };

const userSays = (content) => ({ role: 'user', content, timestamp: 0 }), keeperSays = (text) => ({ role: 'assistant', content: [{ type: 'text', text }], timestamp: 0 });
/** One exchange, in the words alone. */
const exchange = ({ text, said }) => [userSays(`${SAYS} "${text}"`), ...(said ? [keeperSays(said)] : [])];

/** How it is asked to answer, `wish` being what it is at work on, if it is. */
const askOf = (wish) => `First, before you do anything, answer what the visitor said just now${wish ? ` (you are still at work on "${wish}", which is not done yet)` : ''}. Write one of these words, a colon, and one short spoken sentence of at most fifteen words:
TALK: if they only greet you, talk, test whether you hear them, or ask something, or want what you cannot do: the sentence is your answer, and nothing is made.
DO: if they want something made, changed, moved or taken away, or shown to them on a panel, or want to be, ride, drive or fly something, or go faster${wish ? ', besides what you are at' : ''}: the sentence says what you are about to do. ("Make me a mouse" is DO: they want to be one, and are not till you have done it.)${wish ? `
INSTEAD: if they take back what you are at, or want it quite otherwise: the sentence says what you will do in its place.
STOP: if they only want you to leave off.` : ''}
Answer only what they said just now, nothing from before. (They walk with W, A, S and D, run while they hold shift, and get on what can be ridden with E.) Never say that something is done which is not.`;
/** What it says aloud when it is done, if anything. */
const SAYS_SO = /(?:^|\n)\W*SAY\W*:\s*([^\n]+)/;
const KIND = /^\W*(talk|do|instead|stop)\s*:\s*/i;
/** What is only a question or a greeting, as it is said: nothing is to be done for it. */
const ONLY_TALK = /^\W*((what|who|where|when|why|how|which|whose)(?! about)\b|(is|are|am|was|were|does|did|has) (it|there|that|this|the|you|we|i|they|he|she|any|my)\b|(do|have) (you|we|i|they)\b|can you (hear|see)\b|(hello|hi|hey|good (morning|day|evening|night)|thanks?|thank you|yes|no|okay|ok|nice|great|wow|lovely|testing|test)\b\W*(\w+\W*){0,3}$)/i;

/**
 * A keeper for the world of `host`. `stream` is an agent's provider that also
 * takes opts.think and opts.pause (model.js), `land()` and `paint()` are as
 * tools.js has them, `visitor(who)` and `become(who, self)` too, for the one who speaks, `tell(message)` says it to every page (net/far.js's
 * onHear), or to those in the room it is given besides, `log(entry)` is told of each step.
 * `shop` (world/shop.js) joins that world to the chamber, where what it writes is tried; who speaks there has things done there.
 * Returns { hear(text, who), stop(), busy, idle() }.
 */
export function createKeeper(host, { stream, land, visitor, paint, tell, become = () => {}, log = () => {}, shop = null }) {
    // (Where they were when they said it is where "here" is; what they are by then is as it is.)
    const drafts = new Map(), wish = { said: '', tries: new Map(), who: undefined, here: null }, progress = shop && createProgress((making) => tell({ making }));
    /** The world that `here` is in (hands.js's where): the chamber's, or the valley's. */
    const worldOf = (here) => (shop && here?.room === 'chamber' ? shop.chamber : host);
    const toolsOf = (world) => keeperTools(world, { drafts, wish, shop, progress, land: () => land(world), visitor: () => wish.here ?? visitor(wish.who), become: (self) => become(wish.who, self), paint, onMade: ({ pictures, ...m }) => log({ step: 'made', ...m, ...(world === host ? {} : { room: 'chamber' }), pictures: pictures?.length ?? 0 }) });
    // (What it can do is the same in both, and is done in the one that is meant.)
    const ours = toolsOf(host), theirs = shop && toolsOf(shop.chamber), tools = ours.map((tool, i) => ({ ...tool, execute: (...a) => (worldOf(wish.here) === host ? ours : theirs)[i].execute(...a) }));
    const floor = createFloor(stream), sketches = createSketches(host, (sketch) => {
        const pieces = sketch.recipe.makes.length, inside = worldOf(wish.here) !== host;
        // (In the chamber it is seen where it will be tried, and in the valley where it is to stand.)
        if (!inside) tell({ sketch }, 'valley');
        if (shop) { tell({ sketch: { ...sketch, ...(inside ? {} : shop.spot(host.things[sketch.id]?.item ?? sketch.id)), y: FLOOR } }, 'chamber'); progress.step(writes ?? sketch.id, { written: `${pieces} piece${pieces === 1 ? '' : 's'}` }); }
        log({ step: 'sketch', id: sketch.id, pieces });
    }, (m) => log({ step: 'no sketch', ...m, why: String(m.why).slice(0, 200) }));
    // Wishes answered and not yet begun; and what was only talked of since the one it is at was begun.
    const waiting = [], asides = [], idlers = [];
    const since = new Map([host, shop?.chamber].filter(Boolean).map((w) => [w, w.world.time]));
    let writes = null, asked = null, working = false, stopped = false, refused = false, changed = false, hearing = 0, talk = Promise.resolve(), turns = 0, now = null;
    const doing = (what, more) => { now = what; tell({ doing: what, ...more }); };

    const agent = createAgent({
        stream: floor.work, tools, systemPrompt: PROMPT, maxTurns: 14, maxTokens: WRITES,
        onEvent(ev) {
            // (What is being made is seen taking shape as it is written.)
            if (ev.event?.type === 'writing') { const { name, arguments: a } = ev.event.call; if (name === 'make') { if (a.name && a.name !== writes) { doing(DOING.make(a)); progress?.step(a.name, { written: 'begun' }); } writes = a.name; sketches.write(a); } }
            else if (ev.type === 'tool_execution_start') asked = ev.args, sketches.end(), writes = null, doing(DOING[ev.toolName]?.(ev.args) ?? 'at work');
            else if (ev.type === 'tool_execution_end') { refused = Boolean(ev.isError); changed ||= !ev.isError && !['read', 'look'].includes(ev.toolName); log({ step: 'tool', tool: ev.toolName, ok: !ev.isError, ...(ev.isError ? { why: contentText(ev.result).slice(0, 300), asked: JSON.stringify(asked ?? {}).slice(0, 500) } : {}) }); doing('looking it over'); }
            else if (ev.type === 'message_end' && ev.message.role === 'assistant') {
                const { usage, stopReason, errorMessage } = ev.message, says = contentText(ev.message).trim();
                log({ step: 'turn', tokens: usage.output, context: usage.input, stop: stopReason, ...(errorMessage ? { error: errorMessage } : {}) });
                if (!says || stopReason !== 'stop') return;
                // (They have been told what is to come of it, and they see it come: only what
                // they cannot know is said besides, that it could not be done, or what it is told to say with SAY.)
                const [, more] = says.match(SAYS_SO) ?? [], rest = says.replace(/(?:^|\n)\W*DONE\W*(?=\n|$)/g, '').trim();
                const aloud = waiting.length ? '' : more ?? (!wish.answered || refused ? rest : '');
                if (aloud) tell({ says: aloud });
                log({ step: aloud ? 'says' : 'unsaid', says });
            }
        },
    });

    /** What has been said and done so far, whole: without a call that has no result yet, or a reply that was broken off. */
    function settled() {
        const m = agent.messages, i = m.findLastIndex((x) => x.role === 'assistant');
        if (i < 0) return m.slice();
        const { content, stopReason } = m[i], calls = content.filter((b) => b.type === 'toolCall').length;
        return stopReason === 'aborted' || m.slice(i + 1).filter((x) => x.role === 'toolResult').length < calls ? m.slice(0, i) : m.slice();
    }

    /** What is said at once, before any work, with no thought taken: { kind: 'talk', 'do', 'instead' or 'stop', said }. */
    async function answer(content, turn, again = true) {
        const t0 = Date.now(), before = settled(), messages = [...before, ...[...asides, ...waiting].flatMap(exchange), userSays(content)];
        const ask = userSays(again ? askOf(wish.said) : 'Say to the visitor now, aloud, in one short sentence, what you are about to do for them.');
        // (The model's place is kept where the work goes on from.)
        const got = await floor.talk({ systemPrompt: PROMPT, tools, messages: [...messages, ask], keeps: wish.said ? before.length : messages.length }, { maxTokens: 70, think: false, temperature: again ? 0.3 : 0.8, enough: (s) => /[.!?]["”]?\s|\n|<tool_call>/.test(s.replace(KIND, '').trimStart()) });
        const all = contentText(got).trim(), kind = all.match(KIND)?.[1].toLowerCase() ?? 'do', said = all.replace(KIND, '').trim().split('\n')[0].replace(/^["“]|["”]$/g, '');
        log({ step: 'answer', kind, says: said, ms: Date.now() - t0, ...(got.errorMessage ? { error: got.errorMessage } : {}) });
        // (Now and then it has nothing to say: it is asked again.)
        if (!said && again && !got.errorMessage && turn === turns) return answer(content, turn, false);
        return { kind: wish.said || kind === 'talk' ? kind : 'do', said };
    }

    /** Whether `text` by itself asks for something, whatever was answered to it. */
    async function asks(text) {
        const before = settled(), ask = userSays(`The visitor said: "${text}"
Is that a request: do these words themselves tell you to make, change, move, take away or show something, or to have the visitor be, ride or drive something? Liking something, thanking you, saying how it is here, or wanting nothing more is no request. "Put a wagon here": YES. "That is lovely": NO. "That will do": NO. "It is cold today": NO. "I could use a lamp": YES.
Write only YES or NO.`);
        const got = await floor.talk({ systemPrompt: PROMPT, tools, messages: [...before, ask], keeps: before.length }, { maxTokens: 4, think: false, temperature: 0, enough: (s) => /yes|no/i.test(s) }), yes = /yes/i.test(contentText(got));
        log({ step: 'again', asks: yes });
        return yes;
    }

    /** Answer what was said, and see to it that what is to come of it does. */
    async function attend(text, turn, who) {
        if (turn !== turns) return;
        // (How it is as they say it: "here" is where they look now, not when its turn comes.)
        const here = visitor(who), gaze = here?.gaze, world = worldOf(here), content = `${situation(world, land(world), here, since.get(world), shop)}\n\n${SAYS} "${text}"`, was = now;
        log({ step: 'heard', content });
        tell({ doing: 'listening' });
        const { kind, said } = await answer(content, turn);
        if (turn !== turns) return;
        if (said) tell({ says: said });
        if (wish.said && was) tell({ doing: now });
        // (What was asked for and only talked of is done all the same.)
        const talked = kind === 'talk' && said, missed = talked && !ONLY_TALK.test(text) && await asks(text);
        if (turn !== turns) return;
        if (talked && !missed) {
            if (wish.said) asides.push({ text, said });
            else { agent.messages.push(userSays(content), keeperSays(said)); tidy(); }
            return;
        }
        if (kind === 'stop') { asides.push({ text, said }); leave(); return; }
        const next = { text, content, said, gaze, here, who, instead: kind === 'instead' };
        if (next.instead) { waiting.unshift(next); stopped = true; agent.abort(); } else waiting.push(next);
        work();
    }
    /** Give up what it is at, and all that waits. */
    function leave() { turns++; stopped = true; waiting.length = 0; agent.abort(); }

    async function serve({ text, content, said, gaze, here, who, instead }) {
        const t0 = Date.now(), m = agent.messages, near = nearLine(text);
        if (near) log({ step: 'near', kinds: kindsIn(text) });
        since.set(worldOf(here), worldOf(here).world.time);
        Object.assign(wish, { said: text, answered: Boolean(said), here, who });
        wish.tries.clear();
        refused = changed = false;
        sketches.end();
        if (instead) tell({ leaves: true });
        doing('thinking it over');
        if (gaze) tell({ ponders: gaze }, here.room ?? 'valley');
        try {
            if (said) m.push(userSays(content));
            await agent.prompt(said ? `(You have already answered them: "${said}" ${instead ? 'They want it in place of what you were at: if any of that is in the valley already and does not serve, take it away. ' : ''}Now do it, and no more than they asked for; if they are to be, ride or drive something, with player. When it is done write DONE and nothing else. Only if something of it could not be done, or they must know what they can neither see nor guess, write SAY: and one short sentence, with nothing in it that you have told them already.)${near && `\n${near}`}` : `${content}${near && `\n${near}`}`);
            // (Told that it would be done, and nothing was: it is sent back to it, once.)
            if (said && !changed && !stopped && m.at(-1)?.stopReason === 'stop' && !SAYS_SO.test(contentText(m.at(-1)))) {
                log({ step: 'undone' });
                await agent.prompt(`(Nothing in the valley is otherwise than before, and you told them: "${said}" They said: "${text}" Do it now, changing what is there if that does not do it yet. If it cannot be done, or is so already, write SAY: and tell them in one short sentence.)`);
            }
            // (Never left without an end to it.)
            const last = m.at(-1);
            if (last?.role === 'assistant' && last.stopReason !== 'stop' && !stopped) { log({ step: 'fell', why: last.errorMessage ?? last.stopReason }); tell({ says: 'That has got the better of me. Ask me again, perhaps another way.' }); }
            log({ step: 'done', ms: Date.now() - t0, ...(stopped ? { left: true } : {}) });
        } finally {
            m.splice(settled().length);
            m.push(...asides.splice(0).flatMap(exchange));
            wish.said = '';
            now = null;
            progress?.end();
        }
        if (!tidy() || stopped || waiting.length) return;
        // (What is left is read again now, while nobody waits for it.)
        if (!hearing) tell({ idle: true });
        await floor.work({ systemPrompt: PROMPT, tools, messages: [...m, userSays('.')], keeps: m.length }, { maxTokens: 1, think: false }, () => {});
    }
    /**
     * Let go of what was seen and written long ago, and of the last wish's too
     * if that alone is long: what was said is kept, and the code is in the
     * valley. True if anything went.
     */
    function tidy() {
        const m = agent.messages, read = m.findLastIndex((x) => x.usage?.input), used = (read < 0 ? PROMPT.length / 3 : m[read].usage.input) + m.slice(read + 1).reduce((n, x) => n + sizeOf(x), 0);
        if (used < KEEPS) return false;
        const last = m.findLastIndex((x) => x.role === 'user' && x.content.includes(SAYS)), kept = [];
        const from = m.slice(last).reduce((n, x) => n + sizeOf(x), 0) > KEEPS / 3 ? m.length : last;
        for (const x of m.slice(0, from)) {
            if (x.role === 'user' && x.content.includes(SAYS)) kept.push({ ...x, content: x.content.slice(x.content.indexOf(SAYS)) });
            else if (x.role === 'assistant' && contentText(x).trim()) kept.push(keeperSays(contentText(x)));
        }
        m.splice(0, from, ...kept.slice(-16));
        return true;
    }

    async function work() {
        if (working) return;
        working = true;
        while (waiting.length) {
            stopped = false;
            // (What was given up on is not taken up again unasked.)
            drafts.clear();
            try { await serve(waiting.shift()); }
            catch (e) { log({ step: 'fell', why: String(e?.stack ?? e) }); tell({ says: 'Something went wrong with me. Say it once more.' }); }
        }
        working = false;
        sketches.end();
        rest();
    }
    /** Say so, if there is nothing left to do. */
    function rest() {
        if (working || hearing) return;
        tell({ idle: true });
        for (const yes of idlers.splice(0)) yes();
    }
    return {
        /**
         * Read what it is told once and for all, before anyone speaks: what
         * comes after is read on from there. (The model's cache is made for
         * as long a talk as there may be: made longer later, it would have all
         * to read again.)
         */
        async wake() {
            const t0 = Date.now(), got = await floor.work({ systemPrompt: PROMPT, tools, messages: [userSays('Good morning.')] }, { maxTokens: ROOM, think: false, enough: () => true }, () => {});
            log({ step: 'woken', ms: Date.now() - t0, ...(got.errorMessage ? { error: got.errorMessage } : {}) });
        },
        /** Take in what a visitor says: each is answered in its turn, before the work goes on. */
        hear(text, who) {
            const turn = turns;
            hearing++;
            talk = talk.then(() => attend(text, turn, who)).catch((e) => { log({ step: 'fell', why: String(e?.stack ?? e) }); tell({ says: 'Something went wrong with me. Say it once more.' }); }).then(() => { hearing--; rest(); });
        },
        stop() { if (!working && !hearing) return; leave(); tell({ says: 'I have stopped.' }); },
        get busy() { return working || hearing > 0; },
        /** Resolves when there is nothing left to do. */
        idle: () => (working || hearing ? new Promise((yes) => idlers.push(yes)) : Promise.resolve()),
    };
}
