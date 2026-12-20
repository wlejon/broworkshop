// lib/kit/agent-qwen4.js — Qwen4's own conversation format, and a provider for
// lib/kit/agent.js over a bro.lm model that speaks it.
//
//   const { model, tokenizer } = bro.lm.loadHf(dir, { draftPath });
//   const agent = createAgent({ stream: qwen4Stream({ model, tokenizer }), ... });
//
// The format is the checkpoint's (encoding_qwen4.py): a first system turn says
// how much to reason and carries the tools, a tool call is
//   <tool_call>\n<function=name>\n<parameter=key>\nvalue\n</parameter>\n</function>\n</tool_call>
// with values as plain text, and every assistant turn has one think block.
// What people and tools say is encoded as plain text, so a "<|im_end|>" in it
// ends nothing.
//
//   renderQwen4(context, { effort }) -> { segments: [{ text, special }], images, keep }
//   encodeQwen4(tokenizer, context, opts) -> { ids, images, keep }
//   createQwen4Parser(tokenizer, tools, emit)   token ids -> blocks

const START = '<|im_start|>', END = '<|im_end|>';
const CONTROLS = { thinkOpen: '<think>', thinkClose: '</think>', callOpen: '<tool_call>', callClose: '</tool_call>', end: END };
/** How a thought that has gone on long enough is brought to its end. */
const ENOUGH = '\n\nThat is enough thought. I know what to do, and do it now.\n';
export const EFFORTS =['xhigh', 'high', 'low', 'off'];

/** The checkpoint's sampling, with reasoning and without. */
export const SAMPLING = {
    thinking: { temperature: 1, topP: 0.95, topK: 20 },
    plain: { temperature: 0.7, topP: 0.8, topK: 20, presencePenalty: 1.5 },
};

/** JSON spaced as Python's json.dumps spaces it, which is what the model was shown. */
export function spacedJson(v) {
    if (Array.isArray(v)) return '[' + v.map((x) => spacedJson(x === undefined ? null : x)).join(', ') + ']';
    if (v && typeof v === 'object') {
        return '{' + Object.keys(v).filter((k) => v[k] !== undefined).map((k) => JSON.stringify(k) + ': ' + spacedJson(v[k])).join(', ') + '}';
    }
    return JSON.stringify(v === undefined ? null : v);
}

const asText = (v) => (typeof v === 'string' ? v : spacedJson(v));

/**
 * A conversation (agent.js's messages) as segments. An image block is
 * { type: 'image', image: { data, width, height, next? } }: RGBA, as
 * bro.lm.generate's opts.images has it. `keep` counts the leading segments
 * that the next prompt of this agent begins with too: all before the first
 * user turn, or as many messages more as `context.keeps` says. A reply that
 * has its token ids with it (`raw`, as qwen4Stream's have) stands as it was
 * written, to the token. `think` false has this one reply given without reasoning, after
 * the same prompt that a reasoned one would have.
 */
export function renderQwen4(context, { effort = 'high', think = true } = {}) {
    if (!EFFORTS.includes(effort)) throw new Error('qwen4: effort must be one of ' + EFFORTS.join(', '));
    const segments = [], images = [];
    const sp = (text) => segments.push({ text, special: true });
    const data = (text) => { if (text) segments.push({ text, special: false }); };
    const content = (c) => {
        if (typeof c === 'string') return data(c);
        for (const b of c || []) {
            if (b.type === 'text') data(b.text);
            else if (b.type === 'image' && b.image) {
                images.push(b.image);
                sp('<|vision_start|>' + (b.image.next ? '<|video_pad|>' : '<|image_pad|>') + '<|vision_end|>');
            }
        }
    };

    sp(START + 'system\n');
    data('Reasoning effort is set to ' + effort + '.');
    if (context.tools && context.tools.length) {
        sp('\n\n');
        sp('# Tools\n\nYou may call one or more functions to assist with the user query.\n\n' +
           'You are provided with function signatures within <tools></tools> XML tags:\n<tools>\n');
        for (const t of context.tools) {
            data(spacedJson({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
            sp('\n');
        }
        sp('</tools>\n\nIf you choose to call a function, use exactly this format:\n');
        sp('<tool_call>\n');
        data('<function={function-name}>\n<parameter={parameter-name}>\n{parameter-value}\n</parameter>\n</function>\n');
        sp('</tool_call>');
    }
    sp(END + '\n');
    if (context.systemPrompt) {
        sp(START + 'system\n');
        data(context.systemPrompt);
        sp(END + '\n');
    }
    let keep = segments.length;

    for (const [i, m] of context.messages.entries()) {
        if (i === context.keeps) keep = segments.length;
        if (m.role === 'user') {
            sp(START + 'user\n');
            content(m.content);
            sp(END + '\n');
        } else if (m.role === 'toolResult') {
            sp(START + 'tool\n');
            content(m.content);
            sp('\n' + END + '\n');
        } else if (m.role === 'assistant') {
            const of = (type, key) => m.content.filter((b) => b.type === type).map((b) => b[key]).join('').trim();
            sp(START + 'assistant\n');
            sp('<think>');
            if (m.raw) {
                segments.push({ ids: m.raw });
                sp(END);
                sp('\n');
                continue;
            }
            data(of('thinking', 'thinking'));
            sp('</think>');
            data(of('text', 'text'));
            for (const b of m.content) {
                if (b.type !== 'toolCall') continue;
                let body = '<function=' + b.name + '>\n';
                for (const k of Object.keys(b.arguments || {})) body += '<parameter=' + k + '>\n' + asText(b.arguments[k]) + '\n</parameter>\n';
                sp('<tool_call>\n');
                data(body + '</function>\n');
                sp('</tool_call>');
            }
            sp(END);
            sp('\n');
        }
    }
    if (context.keeps === context.messages.length) keep = segments.length;
    sp(START + 'assistant\n');
    sp('<think>');
    if (effort === 'off' || !think) sp('</think>');
    return { segments, images, keep };
}

/** The same as token ids: { ids, images, keep } for bro.lm.generate, `keep` its keepPrefix. */
export function encodeQwen4(tokenizer, context, opts) {
    const { segments, images, keep } = renderQwen4(context, opts);
    const ids = [];
    let kept = 0;
    segments.forEach((s, i) => {
        if (i === keep) kept = ids.length;
        for (const id of s.ids ? s.ids : s.special ? tokenizer.encode(s.text) : tokenizer.encodeOrdinary(s.text)) ids.push(id);
    });
    return { ids, images, keep: kept };
}

/** A tool call's inside as { name, arguments }, or null when it is not one. `tools` say which values stay text. */
export function parseCall(inner, tools) {
    const m = /^\s*<function=([^>\n]*)>\r?\n([\s\S]*?)<\/function>\s*$/.exec(inner);
    if (!m) return null;
    const tool = (tools || []).find((t) => t.name === m[1]);
    const props = (tool && tool.parameters && tool.parameters.properties) || {};
    const args = {}, each = /(?:^|\r?\n)<parameter=([^>\n]*)>\r?\n([\s\S]*?)\r?\n<\/parameter>/g;
    for (let p; (p = each.exec(m[2]));) {
        let v = p[2];
        if (!props[p[1]] || props[p[1]].type !== 'string') { try { v = JSON.parse(v); } catch (_) { const type = props[p[1]] && props[p[1]].type; if (type === 'object' || type === 'array') v = looseJson(v); } }
        args[p[1]] = v;
    }
    return { name: m[1], arguments: args };
}

/**
 * An object or a list written as JavaScript has it, { who: 'me', near: [1, 2,] },
 * as its value: bare names, single quotes, commas too many. Text it stays if it is neither.
 */
export function looseJson(text) {
    const json = text.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[A-Za-z_$][\w$]*|,(?=\s*[}\]])/g, (t, at) => {
        if (t === ',') return '';
        if (t[0] === '"') return t;
        if (t[0] === "'") return JSON.stringify(t.slice(1, -1).replace(/\\(['"\\])/g, '$1').replace(/\\n/g, '\n'));
        // (The e of 1e-3 is no name.)
        if (/[\d.]/.test(text[at - 1] || '')) return t;
        return /^(true|false|null)$/.test(t) && !/^\s*:/.test(text.slice(at + t.length)) ? t : JSON.stringify(t);
    });
    try { return JSON.parse(json); } catch (_) { return text; }
}

/** A call still being written, as far as it goes: { name, arguments }, the last of them perhaps unfinished; null before its name is. */
export function parsePartialCall(inner) {
    const m = /^\s*<function=([^>\n]*)>\r?\n/.exec(inner);
    if (!m) return null;
    const args = {};
    for (const part of inner.slice(m[0].length).split(/(?:^|\r?\n)<parameter=/).slice(1)) {
        const at = part.search(/>\r?\n/);
        if (at < 0) continue;
        args[part.slice(0, at)] = part.slice(part.indexOf('\n', at) + 1).replace(/\r?\n<\/?[\w=]*>?[\s\S]{0,12}$/, '');
    }
    return { name: m[1], arguments: args };
}

let calls = 0;

/**
 * Token ids to blocks, by the control tokens themselves: what merely spells
 * one is text. push(id) for each token (`emit` gets { type: 'update', partial },
 * and while a call is written, each second or so, { type: 'writing', call, partial },
 * `call` parsePartialCall's, all its arguments still text) and finish() once. `thinking`: the prompt opened a think block. A call cut
 * short, or not written as one, is left out of blocks() and told in `broken`.
 */
export function createQwen4Parser(tokenizer, tools, emit, thinking = true) {
    const id = {};
    for (const k in CONTROLS) id[k] = tokenizer.encode(CONTROLS[k])[0];
    const blocks = [], broken = [];
    let mode = thinking ? 'thinking' : 'text', run = [], block = null, shown = 0;

    const open = () => {
        if (!block) blocks.push(block = mode === 'thinking' ? { type: 'thinking', thinking: '' } : { type: 'text', text: '' });
        block[mode] = tokenizer.decode(run);
    };
    const tell = () => emit && emit({ type: 'update', mode, partial: { role: 'assistant', content: blocks.map((b) => ({ ...b })), stopReason: 'stop' } });
    const close = () => {
        if (run.length && mode !== 'call') {
            open();
            if (!block[mode].trim()) blocks.pop();
        }
        run = [];
        block = null;
    };
    return {
        push(t) {
            if (t === id.end) return;
            if (t === id.thinkOpen && mode === 'text') { close(); mode = 'thinking'; return; }
            if (t === id.thinkClose && mode === 'thinking') { close(); mode = 'text'; return; }
            if (t === id.callOpen && mode !== 'call') { close(); mode = 'call'; return; }
            if (t === id.callClose && mode === 'call') {
                const inner = tokenizer.decode(run), call = parseCall(inner, tools);
                if (call) blocks.push({ type: 'toolCall', id: 'call_' + calls++, ...call });
                else broken.push('a tool call was not written as one: ' + inner.trim().slice(0, 120));
                close();
                mode = 'text';
                tell();
                return;
            }
            run.push(t);
            // (Decoding goes over the whole run, so not for every token.)
            const now = Date.now();
            if (!emit || now - shown < (mode === 'call' ? 800 : 60)) return;
            shown = now;
            if (mode === 'call') {
                const call = parsePartialCall(tokenizer.decode(run));
                if (call) emit({ type: 'writing', call, partial: { role: 'assistant', content: blocks.map((b) => ({ ...b })), stopReason: 'stop' } });
                return;
            }
            open();
            tell();
        },
        finish() {
            if (mode === 'call') broken.push('a tool call was cut short');
            close();
        },
        blocks: () => blocks,
        broken,
        get mode() { return mode; },
    };
}

/**
 * A provider over bro.lm.generate. cfg: { model, tokenizer, effort = 'high',
 * maxPixels?, thinks? (the tokens it may think before it has to answer),
 * generate? (more options for bro.lm.generate, as draftStep),
 * onStats?({ promptTokens, reusedTokens, promptMs, tokens, ms }),
 * onProgress?({ tokens, mode: 'thinking', 'text' or 'call', ms }), each 100 tokens }.
 * opts.maxTokens defaults to 8192; opts.think false is renderQwen4's;
 * opts.enough(text), asked after each token of a short reply, ends it there.
 * opts.pause lets the model be had for something else in the midst of a reply:
 * its holds(hold) is given what to call for that, and once the model is free
 * rest() is called, whose promise says when to write on from the same token.
 */
export function qwen4Stream(cfg) {
    const { model, tokenizer } = cfg;
    return (context, opts, emit) => new Promise((resolve) => {
        const effort = cfg.effort || 'high', think = !opts || opts.think !== false, plain = effort === 'off' || !think, most = (opts && opts.maxTokens) || 8192;
        const said = [];
        let parser = null, used = { input: 0, output: 0 }, enough = false, cut = false, thinks = plain ? 0 : cfg.thinks || 0, handle = null, stopped = false, held = false;
        const done = (stopReason, errorMessage) => {
            const content = parser ? parser.blocks() : [];
            // (What was written, token for token: read back so, the model goes on from where it stood.)
            const raw = stopReason === 'stop' || stopReason === 'toolUse' ? { raw: [...(plain ? tokenizer.encode(CONTROLS.thinkClose) : []), ...said] } : {};
            resolve({ role: 'assistant', content, ...raw, usage: used, stopReason, timestamp: Date.now(), ...(errorMessage ? { errorMessage } : {}) });
        };
        try {
            const { ids, images, keep } = encodeQwen4(tokenizer, context, { effort, think });
            parser = createQwen4Parser(tokenizer, context.tools, emit, !plain);
            const sampling = { ...(plain ? SAMPLING.plain : SAMPLING.thinking) };
            if (opts && opts.temperature != null) sampling.temperature = opts.temperature;
            // (By the wall's clock: a server's performance.now() goes by its frames.)
            const t0 = Date.now();
            let read = null;
            const end = (info) => {
                parser.finish();
                used = { input: read.prompt, output: said.length };
                if (cfg.onStats) cfg.onStats({ promptTokens: read.prompt, reusedTokens: read.reused, promptMs: read.ms, tokens: said.length, ms: Date.now() - t0 });
                if (info.error) return done('error', String(info.error));
                if (enough) return done('stop');
                if (info.cancelled) return done('aborted', 'aborted');
                if (parser.broken.length) return done(said.length >= most ? 'length' : 'error', parser.broken.join('; '));
                done(parser.blocks().some((b) => b.type === 'toolCall') ? 'toolUse' : said.length >= most ? 'length' : 'stop');
            };
            const goOn = async () => {
                try {
                    while (held && !stopped) { held = false; await opts.pause.rest(); }
                    if (stopped) end({ cancelled: true }); else go();
                } catch (e) { done('error', String(e?.message ?? e)); }
            };
            const go = () => { handle = bro.lm.generate(model, ids.concat(said), {
                ...cfg.generate,
                maxNewTokens: Math.max(1, most - said.length), sampling, keepPrefix: keep,
                ...(images.length ? { images, maxPixels: cfg.maxPixels || 1 << 20 } : {}),
                onToken: (t) => {
                    parser.push(t);
                    said.push(t);
                    // (Thought for long enough: at the end of a line, or a little past it.)
                    if (thinks && said.length >= thinks) {
                        if (parser.mode !== 'thinking') thinks = 0;
                        else if (said.length >= 1.1 * thinks || tokenizer.decode([t]).includes('\n')) { cut = true; return false; }
                    }
                    if (cfg.onProgress && said.length % 100 === 0) cfg.onProgress({ tokens: said.length, mode: parser.mode, ms: Date.now() - t0 });
                    if (opts && opts.enough && opts.enough(tokenizer.decode(said))) { enough = true; return false; }
                },
                onDone: (out, info) => {
                    read = read || { prompt: info.promptTokens || ids.length, reused: info.reusedTokens || 0, ms: 0 };
                    read.ms += info.promptMs || 0;
                    if (cut && !info.error && !stopped) {
                        cut = false;
                        thinks = 0;
                        for (const t of [...tokenizer.encodeOrdinary(ENOUGH), ...tokenizer.encode(CONTROLS.thinkClose)]) { parser.push(t); said.push(t); }
                        return goOn();
                    }
                    if (held && info.cancelled && !enough && !info.error && !stopped) return goOn();
                    end(info);
                },
            }); };
            go();
            opts?.pause?.holds(() => { held = true; handle.cancel(); });
            const signal = opts && opts.signal;
            if (signal) {
                const cancel = () => { stopped = true; handle.cancel(); };
                if (signal.aborted) cancel(); else signal.addEventListener('abort', cancel, { once: true });
            }
        } catch (e) {
            done('error', (e && e.message) || String(e));
        }
    });
}
