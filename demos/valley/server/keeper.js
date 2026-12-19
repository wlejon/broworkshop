// keeper.js — who listens in the valley and does what is asked: a language
// model with the valley's tools (tools.js). It is told what it is once
// (prompt.js), and with each thing that is said to it how the valley is then
// (situation.js). It answers at once in a few words, and then sets to work.
import { contentText, createAgent } from "/lib/kit/agent.js";
import { PROMPT } from "/app/server/prompt.js";
import { situation } from "/app/server/situation.js";
import { createSketches } from "/app/server/sketch.js";
import { keeperTools } from "/app/server/tools.js";

/** Tokens of talk kept; when there is more, the oldest goes, but for the words themselves. */
const KEEPS = 18000;
/** Tokens it may write in one turn, and the most a talk may come to with all that is done for one wish. */
const WRITES = 12000, ROOM = 72000;
/** What a message comes to in tokens, about. */
const sizeOf = (m) => (typeof m.content === 'string' ? m.content.length / 3.5 : m.content.reduce((n, b) => n + (b.type === 'image' ? 500 : JSON.stringify(b.text ?? b.thinking ?? b.arguments ?? '').length / 3.3), 0));
const SAYS = 'The visitor says:';
const DOING = { make: (a) => `making ${a.name ?? 'something'}`, copy: () => 'making more of them', edit: (a) => `going over the ${a.id}`, read: () => 'thinking it over', remove: (a) => `taking away the ${a.id}`, weather: () => 'calling the weather', pass_time: () => 'letting time go by', look: () => 'having a look' };

/**
 * A keeper for the world of `host`. `stream` is an agent's provider that also
 * takes opts.think (model.js), `land()`, `visitor()` and `paint()` are as
 * tools.js has them, `tell(message)` says it to every page (net/far.js's
 * onHear), `log(entry)` is told of each step.
 * Returns { hear(text), stop(), busy, idle() }.
 */
export function createKeeper(host, { stream, land, visitor, paint, tell, log = () => {} }) {
    const drafts = new Map(), wish = { said: '', tries: new Map() }, tools = keeperTools(host, { drafts, wish,land, visitor, paint, onMade: ({ pictures, ...m }) => log({ step: 'made', ...m, pictures: pictures?.length ?? 0 }) }), waiting = [];
    const sketches = createSketches(host, (sketch) => { tell({ sketch }); log({ step: 'sketch', id: sketch.id, pieces: sketch.recipe.makes.length }); });
    let writes = null, since = host.world.time, busy = false, stopped = false, idlers = [];

    const agent = createAgent({
        stream, tools, systemPrompt: PROMPT, maxTurns: 14, maxTokens: WRITES,
        onEvent(ev) {
            // (What is being made is seen taking shape as it is written.)
            if (ev.event?.type === 'writing') { const { name, arguments: a } = ev.event.call; if (name === 'make') { if (a.name && a.name !== writes) tell({ doing: DOING.make(a) }); writes = a.name; sketches.write(a); } }
            else if (ev.type === 'tool_execution_start') sketches.end(), writes = null, tell({ doing: DOING[ev.toolName]?.(ev.args) ?? 'at work' });
            else if (ev.type === 'tool_execution_end') { log({ step: 'tool', tool: ev.toolName, ok: !ev.isError }); tell({ doing: 'looking it over' }); }
            else if (ev.type === 'message_end' && ev.message.role === 'assistant') {
                const { usage, stopReason, errorMessage } = ev.message, says = contentText(ev.message).trim();
                log({ step: 'turn', tokens: usage.output, context: usage.input, stop: stopReason, ...(errorMessage ? { error: errorMessage } : {}) });
                if (says && stopReason === 'stop') { tell({ says }); log({ step: 'says', says }); }
            }
        },
    });

    /** What is said at once, before the work: the same talk read on from, with no thought taken. */
    async function answer(messages, again = true) {
        const t0 = Date.now(), ask = { role: 'user', content: again ? 'First, before you do anything, answer the visitor in one short spoken sentence of at most fifteen words: what you are about to do, or the answer if nothing is to be done. Only the sentence.' : 'Say to the visitor now, aloud, in one short sentence, what you are about to do for them.', timestamp: 0 };
        // (The model's place is kept before this question: the work goes on from there.)
        const got = await stream({ systemPrompt: PROMPT, tools, messages: [...messages, ask], keeps: messages.length }, { maxTokens: 60, think: false, temperature: again ? 0.3 : 0.8, enough: (s) => /[.!?]["”]?\s|\n|<tool_call>/.test(s.trimStart()) }, () => {}), says = contentText(got).trim().split('\n')[0].replace(/^["“]|["”]$/g, '');
        log({ step: 'answer', says, ms: Date.now() - t0, ...(got.errorMessage ? { error: got.errorMessage } : {}) });
        // (Now and then it has nothing to say: it is asked again.)
        if (!says && again && !got.errorMessage && !stopped) return answer(messages, false);
        if (says) tell({ says });
        return says;
    }

    async function serve(text) {
        const content = `${situation(host, land(), visitor(), since)}\n\n${SAYS} "${text}"`, t0 = Date.now();
        since = host.world.time;
        wish.said = text;
        wish.tries.clear();
        log({ step: 'heard', content });
        tell({ doing: 'listening' });
        const said = await answer([...agent.messages, { role: 'user', content, timestamp: 0 }]);
        if (stopped) return;
        const at = visitor()?.gaze;
        tell({ doing: 'thinking it over', ...(at ? { ponders: at } : {}) });
        if (said) agent.messages.push({ role: 'user', content, timestamp: 0 });
        await agent.prompt(said ? `(You have already answered them: "${said}" Now do it.)` : content);
        // (Never left without an end to it.)
        const last = agent.messages.at(-1);
        if (last?.role === 'assistant' && last.stopReason !== 'stop' && !stopped) { log({ step: 'fell', why: last.errorMessage ?? last.stopReason }); tell({ says: 'That has got the better of me. Ask me again, perhaps another way.' }); }
        log({ step: 'done', ms: Date.now() - t0 });
        if (!tidy() || stopped || waiting.length) return;
        // (What is left is read again now, while nobody waits for it.)
        tell({ idle: true });
        await stream({ systemPrompt: PROMPT, tools, messages: [...agent.messages, { role: 'user', content: '.', timestamp: 0 }], keeps: agent.messages.length }, { maxTokens: 1, think: false }, () => {});
    }
    /**
     * Let go of what was seen and written long ago, and of the last wish's too
     * if that alone is long: what was said is kept, and the code is in the
     * valley. True if anything went.
     */
    function tidy() {
        const m = agent.messages, used = m.findLast((x) => x.role === 'assistant')?.usage?.input ?? 0;
        if (used < KEEPS) return false;
        const last = m.findLastIndex((x) => x.role === 'user' && x.content.includes(SAYS)), kept = [];
        const from = m.slice(last).reduce((n, x) => n + sizeOf(x), 0) > KEEPS / 3 ? m.length : last;
        for (const x of m.slice(0, from)) {
            if (x.role === 'user' && x.content.includes(SAYS)) kept.push({ ...x, content: x.content.slice(x.content.indexOf(SAYS)) });
            else if (x.role === 'assistant' && contentText(x).trim()) kept.push({ role: 'assistant', content: [{ type: 'text', text: contentText(x) }], timestamp: 0 });
        }
        m.splice(0, from, ...kept.slice(-16));
        return true;
    }

    async function work() {
        if (busy) return;
        busy = true;
        while (waiting.length) {
            stopped = false;
            // (What was given up on is not taken up again unasked.)
            drafts.clear();
            try { await serve(waiting.shift()); }
            catch (e) { log({ step: 'fell', why: String(e?.stack ?? e) }); tell({ says: 'Something went wrong with me. Say it once more.' }); }
        }
        busy = false;
        sketches.end();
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
            const t0 = Date.now(), got = await stream({ systemPrompt: PROMPT, tools, messages: [{ role: 'user', content: 'Good morning.', timestamp: 0 }] }, { maxTokens: ROOM, think: false, enough: () => true }, () => {});
            log({ step: 'woken', ms: Date.now() - t0, ...(got.errorMessage ? { error: got.errorMessage } : {}) });
        },
        hear(text) { waiting.push(text); work(); },
        stop() { if (!busy) return; stopped = true; waiting.length = 0; agent.abort(); tell({ says: 'I have stopped.' }); },
        get busy() { return busy; },
        /** Resolves when there is nothing left to do. */
        idle: () => (busy ? new Promise((yes) => idlers.push(yes)) : Promise.resolve()),
    };
}
