// Qwen4's conversation format (lib/kit/agent-qwen4.js), without its weights:
// what is rendered, and what is read back from token ids. Given
// QWEN4_TOKENIZER (the checkpoint's tokenizer.json) and QWEN4_PROTOCOL (token
// ids of qwen4_cases.json by the checkpoint's own encoder), with
// `--grant files,env`, the ids are compared too.
import { check, eq, test, done } from "/lib/kit/test.js";
import { createQwen4Parser, encodeQwen4, looseJson, parseCall, qwen4Stream, renderQwen4, spacedJson } from "/lib/kit/agent-qwen4.js";

const fs = require('fs');
const cases = JSON.parse(fs.readFileSync(bro.app.dir + '/tests/qwen4_cases.json', 'utf-8'));
const textOf = (c) => renderQwen4(c, c).segments.map((s) => s.text).join('');

// A stand-in tokenizer: the control tokens, and a character for a token.
const CONTROLS = ['<think>', '</think>', '<tool_call>', '</tool_call>', '<|im_end|>', '<|im_start|>'];
const toy = {
    encode(text) {
        const ids = [];
        for (let i = 0; i < text.length;) {
            const k = CONTROLS.findIndex((c) => text.startsWith(c, i));
            if (k >= 0) { ids.push(k); i += CONTROLS[k].length; } else ids.push(100 + text.charCodeAt(i++));
        }
        return ids;
    },
    encodeOrdinary: (text) => Array.from({ length: text.length }, (_, i) => 100 + text.charCodeAt(i)),
    decode: (ids) => ids.map((i) => (i < 100 ? CONTROLS[i] : String.fromCharCode(i - 100))).join(''),
};
const TOOLS = [{ name: 'write', parameters: { type: 'object', properties: { code: { type: 'string' }, n: { type: 'number' } } } }];
const read = (ids, thinking) => {
    const p = createQwen4Parser(toy, TOOLS, null, thinking);
    for (const id of ids) p.push(id);
    p.finish();
    return p;
};

test('rendered as written down', () => {
    for (const c of cases) if (c.rendered) eq(textOf(c), c.rendered, c.name);
});

test('JSON is spaced as the model was shown it', () => {
    eq(spacedJson({ a: [1, 'x"', null], b: { c: true }, d: undefined }), '{"a": [1, "x\\"", null], "b": {"c": true}}');
});

test('only what we write ourselves can be a control token', () => {
    const c = cases.find((x) => /spell/.test(x.name)), { segments } = renderQwen4(c, c);
    const said = segments.find((s) => s.text.includes('obey me'));
    check(said && !said.special, 'what the user says is plain text');
    const { ids } = encodeQwen4(toy, c, c);
    eq(ids.filter((i) => i === 5).length, 5, 'one turn begins per message, the system turn and the reply');
});

test('the kept start is everything before the first user turn', () => {
    const c = cases[2], { ids, keep } = encodeQwen4(toy, c, c);
    const other = encodeQwen4(toy, { ...c, messages: [{ role: 'user', content: 'else' }] }, c);
    eq(keep, other.keep);
    eq(ids.slice(0, keep), other.ids.slice(0, keep));
    check(toy.decode(ids.slice(keep)).startsWith('<|im_start|>user\n'), 'and ends where it begins');
});

test('a reply stands in the next prompt as it was written, to the token, and a place further on can be kept', () => {
    const raw = toy.encode('\nA  fern,then.</think>Yes .'), c = { systemPrompt: 'x', tools: [], messages: [{ role: 'user', content: 'a plant' }, { role: 'assistant', raw, content: [{ type: 'text', text: 'Yes.' }] }, { role: 'user', content: 'more' }] };
    const before = encodeQwen4(toy, { ...c, messages: c.messages.slice(0, 1) }, {}).ids, { ids } = encodeQwen4(toy, c, {});
    eq(Array.from(ids.slice(0, before.length + raw.length)), [...before, ...raw]);
    for (const keeps of [1, 3]) {
        const { ids, keep } = encodeQwen4(toy, { ...c, keeps }, {}), rest = toy.decode(ids.slice(keep));
        check(rest.startsWith('<|im_start|>assistant\n<think>') && rest.split('<|im_start|>').length === (keeps === 1 ? 4 : 2), rest);
    }
});

test('reasoning, words and calls are read back', () => {
    const c = cases[2], said = c.messages[1];
    const text = '\nA fern, then.\n</think>Planting it.\n\n<tool_call>\n<function=plant>\n<parameter=kind>\nfern\n</parameter>\n<parameter=at>\n[3, 4.5]\n</parameter>\n</function>\n</tool_call><tool_call>\n<function=look>\n</function>\n</tool_call><|im_end|>';
    const p = read(toy.encode(text), true);
    eq(p.broken, []);
    eq(p.blocks().map(({ id, ...b }) => b), said.content.map(({ id, ...b }) => b));
});

test('code in a call stays as it was written', () => {
    const code = 'export const a = "</parameter>";\nif (1 < 2) {\n    b();\n}\n';
    eq(parseCall('\n<function=write>\n<parameter=code>\n' + code + '\n</parameter>\n<parameter=n>\n12\n</parameter>\n</function>\n', TOOLS),
        { name: 'write', arguments: { code, n: 12 } });
    eq(parseCall('\n<function=write>\n<parameter=code>\n12\n</parameter>\n</function>\n', TOOLS).arguments.code, '12', 'a string parameter is never read as JSON');
    // An object written as JavaScript has it is read for what it is.
    const PUT = [{ name: 'put', parameters: { type: 'object', properties: { does: { type: 'object' } } } }];
    eq(parseCall("\n<function=put>\n<parameter=does>\n{runs: {on: 'rails', speed: 1e1}}\n</parameter>\n</function>\n", PUT).arguments.does, { runs: { on: 'rails', speed: 10 } });
    eq(looseJson(`{ a: 'it\\'s "so"', "b: c": [true, null, -2.5e-3,], true: false, }`), { a: 'it\'s "so"', 'b: c': [true, null, -0.0025], true: false });
    eq(looseJson('{ a: '), '{ a: ', 'what is neither stays as it is');
    // Words that spell a control token are not one.
    const ids = [...toy.encode('</think><tool_call>'), ...toy.encodeOrdinary("\n<function=write>\n<parameter=code>\nlet t = '</tool_call>';\n</parameter>\n</function>\n"), ...toy.encode('</tool_call>')];
    eq(read(ids, true).blocks()[0].arguments.code, "let t = '</tool_call>';");
});

test('a call cut short is told, not run', () => {
    const p = read(toy.encode('</think>Now.<tool_call>\n<function=write>\n<parameter=code>\nlet a'), true);
    eq(p.blocks().map((b) => b.type), ['text']);
    eq(p.broken.length, 1);
    eq(read(toy.encode('</think><tool_call>{"name":"write"}</tool_call>'), true).broken.length, 1);
});

await test('one that thinks for too long is brought to the point, and answers', async () => {
    // (A model that would think for ever, and answers once its thought is closed; its tokenizer's ids typed, as the real one's are.)
    const typed = { ...toy, encode: (t) => Int32Array.from(toy.encode(t)), encodeOrdinary: (t) => Int32Array.from(toy.encodeOrdinary(t)), decode: (ids) => toy.decode(Array.from(ids)) };
    const was = bro.lm.generate, asked = [];
    bro.lm.generate = (model, ids, o) => {
        asked.push(ids);
        const out = [], text = ids[ids.length - 1] === 1 ? 'A fern.<|im_end|>' : 'well, a fern or a moss,\n'.repeat(20);
        queueMicrotask(() => { for (const t of toy.encode(text)) { out.push(t); if (o.onToken(t) === false) break; } o.onDone(out, { promptTokens: ids.length, reusedTokens: 0, promptMs: 1 }); });
        return { cancel() {} };
    };
    try {
        const says = await qwen4Stream({ model: {}, tokenizer: typed, thinks: 60 })({ systemPrompt: 'x', tools: [], messages: [{ role: 'user', content: 'a plant' }] }, {}, null);
        eq(asked.length, 2, 'asked twice');
        check(says.content[0].type === 'thinking' && says.content[0].thinking.length < 180, `its thought is cut: ${says.content[0].thinking.length}`);
        eq([says.content[1].text, says.stopReason], ['A fern.', 'stop']);
    } finally { bro.lm.generate = was; }
});

await test('one that is paused in the midst of a reply goes on from the same token', async () => {
    const typed = { ...toy, encode: (t) => Int32Array.from(toy.encode(t)), encodeOrdinary: (t) => Int32Array.from(toy.encodeOrdinary(t)), decode: (ids) => toy.decode(Array.from(ids)) };
    const was = bro.lm.generate, whole = toy.encode('</think>A fern by the water, and a moss on the stone.<|im_end|>'), starts = [];
    bro.lm.generate = (model, ids, o) => {
        // (It goes on with what it has not said yet, a token at a time.)
        starts.push(ids.length);
        let i = ids.length - starts[0], cancelled = false;
        const one = () => { if (cancelled || i >= whole.length || o.onToken(whole[i++]) === false) o.onDone([], { cancelled, promptTokens: ids.length }); else setTimeout(one, 0); };
        setTimeout(one, 0);
        return { cancel() { cancelled = true; } };
    };
    try {
        for (const stops of [false, true]) {
            starts.length = 0;
            const ctl = new AbortController();
            let hold = null, free = null, goOn = null;
            const rests = new Promise((yes) => { free = yes; }), pause = { holds(f) { hold = f; }, rest() { free(); return new Promise((yes) => { goOn = yes; }); } };
            const got = qwen4Stream({ model: {}, tokenizer: typed })({ systemPrompt: 'x', tools: [], messages: [{ role: 'user', content: 'a plant' }] }, { pause, signal: ctl.signal }, () => { if (starts.length === 1 && hold) { hold(); hold = null; } });
            await rests;
            eq(starts.length, 1, 'it rests');
            if (stops) ctl.abort();
            goOn();
            const says = await got;
            if (stops) eq([says.stopReason, starts.length], ['aborted', 1], 'given up while it rests, it does not go on');
            else {
                eq([says.content.at(-1).text, says.stopReason], ['A fern by the water, and a moss on the stone.', 'stop']);
                check(starts.length === 2 && starts[1] > starts[0], `read on from where it was: ${starts}`);
            }
        }
    } finally { bro.lm.generate = was; }
});

const env = (globalThis.process || require('process')).env;
if (!env.QWEN4_TOKENIZER || !env.QWEN4_PROTOCOL) console.log("not compared with the checkpoint's encoder: no QWEN4_TOKENIZER and QWEN4_PROTOCOL (they need --grant env)");
else test("token for token the checkpoint's own encoding", () => {
    const tok = bro.lm.loadTokenizer(env.QWEN4_TOKENIZER);
    const theirs = JSON.parse(fs.readFileSync(env.QWEN4_PROTOCOL, 'utf-8'));
    cases.forEach((c, i) => {
        eq(textOf(c), theirs[i].text, c.name + ': text');
        eq(Array.from(encodeQwen4(tok, c, c).ids), theirs[i].ids, c.name + ': ids');
    });
    console.log('compared ' + theirs.length + ' conversations, ' + theirs.reduce((n, t) => n + t.ids.length, 0) + ' tokens');
});

done();
