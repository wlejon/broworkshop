// Qwen3-0.6B as a CEGIS proposer: the model reads the task and the
// counterexamples the solver has found so far and writes the next candidate
// expression. A bro.lm.Grammar restricts its output to the integer
// expressions the bitvector verifier parses (the params, decimal literals,
// + - * & | ^ << >> ~, comparisons and ?:), so every proposal is checkable.
// The verifier, not the model, decides what is correct.

import { findWeights } from '/lib/kit/index.js';

const CANDIDATES = [
    'brolm/weights/Qwen3-0.6B-GGUF/Qwen3-0.6B-Q8_0.gguf',
    'brolm/weights/Qwen3-0.6B-GGUF/Qwen3-0.6B-BF16.gguf',
];

/** Absolute path of a local Qwen3-0.6B GGUF, or null. */
export function findQwenWeights() {
    return findWeights(CANDIDATES);
}

const lit = (s) => '"' + s + '"';

function expressionGrammar(params) {
    return bro.lm.Grammar.bnf([
        'root ::= expr',
        'expr ::= chain (" ? " expr " : " expr)?',
        'chain ::= unary (" " op " " unary)*',
        'unary ::= "-" atom | "~" atom | atom',
        'atom ::= "(" expr ")" | param | num',
        'param ::= ' + params.map(lit).join(' | '),
        'num ::= "0" | [1-9] [0-9]? [0-9]? [0-9]? [0-9]? [0-9]? [0-9]? [0-9]? [0-9]?',
        'op ::= "+" | "-" | "*" | "&" | "|" | "^" | ">>" | "<<" | "<=" | ">=" | "<" | ">" | "==" | "!="',
    ].join('\n'));
}

function tuple(params, cex) {
    return params.map((p, i) => p + ' = ' + cex.inputs[i]).join(', ');
}

/** The chat prompt for one proposal. */
export function proposalPrompt(task, counterexamples, tried) {
    const { params, domain, summary, reference } = task;
    const lines = [
        'Write a JavaScript expression of ' + params.join(', ') + ' (32-bit signed integers, each in [' +
            domain[0] + ', ' + domain[1] + ']).',
        summary ? 'Task: ' + summary : 'It must always equal: ' + reference,
        'Use only ' + params.join(', ') + ', integer literals and + - * & | ^ << >> ~ < > <= >= == != ?: and parentheses.',
    ];
    const n = Math.min(counterexamples.length, tried.length);
    for (let i = Math.max(0, n - 4); i < n; i++) {
        const c = counterexamples[i];
        const want = c.expectedOutput == null ? 'something else' : String(c.expectedOutput);
        lines.push('Wrong: ' + tried[i] + ' gives ' + c.candidateOutput + ' at ' + tuple(params, c) +
            ', but the answer there is ' + want + '.');
    }
    lines.push('Reply with the expression only. /no_think');
    return [
        { role: 'system', content: 'You are an expert in bit manipulation and integer overflow.' },
        { role: 'user', content: lines.join('\n') },
    ];
}

/**
 * Loads the model on a worker thread. `onReady(proposer)` gets an object with
 * `propose(task, counterexamples, tried)` returning an expression string, or ''
 * when the model produced nothing the grammar completes.
 */
export function loadQwenProposer(path, onReady, onError) {
    return bro.lm.loadQwen(path, {
        onReady: ({ model, tokenizer }) => {
            const grammars = new Map();
            onReady({
                path,
                propose(task, counterexamples, tried) {
                    const key = task.params.join(',');
                    if (!grammars.has(key)) grammars.set(key, expressionGrammar(task.params));
                    // Qwen3's no-think form: the empty think block is prefilled, so
                    // the grammar applies from the answer's first token.
                    const prompt = tokenizer.applyChatTemplate(proposalPrompt(task, counterexamples, tried), true) +
                        '<think>\n\n</think>\n\n';
                    const ids = tokenizer.encode(prompt);
                    // Greedy first; a small model often repeats a refuted answer,
                    // so then sample (seeded, so a run replays) for a new one.
                    const samplings = [
                        { temperature: 0 },
                        { temperature: 0.9, topP: 0.95, seed: 1 + tried.length },
                        { temperature: 1.1, topP: 0.98, seed: 101 + tried.length },
                    ];
                    for (const sampling of samplings) {
                        model.allocateCache(ids.length + 64);
                        const out = model.generate(ids, {
                            maxNewTokens: 48,
                            eosId: tokenizer.imEndId,
                            grammar: grammars.get(key),
                            sampling,
                        });
                        const text = tokenizer.decode(out).trim();
                        const check = grammars.get(key).clone();
                        check.reset();
                        if (check.accept(text) && check.isAccepted() && !tried.includes(text)) return text;
                    }
                    return '';
                },
            });
        },
        onError,
    });
}
