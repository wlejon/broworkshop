// model.js — the mind of the keeper: a Qwen4 of brolm's, in the server's own
// process, with a small model that guesses ahead of it if there is one.
import { qwen4Stream } from "/lib/kit/agent-qwen4.js";

/** How it guesses: so many tokens ahead, and fewer where it is not sure (docs/lm-api.js). */
const DRAFT = { draftStep: 4, draftStopMargin: 3 };

/**
 * The model in `dir`, with the drafter in `draft` if one is given: a provider
 * for lib/kit/agent.js. `thinks` is how many tokens it may think before it
 * sets to work, 0 for as long as it likes; `step` is how far it guesses, 0 for not at all. `onStats` is told of each reply: { promptTokens,
 * reusedTokens, promptMs, tokens, ms }, and `onProgress` of each 100 tokens.
 */
export function loadMind({ dir, draft = null, effort = 'high', thinks = 1200, step = DRAFT.draftStep, onStats, onProgress }) {
    const { model, tokenizer } = bro.lm.loadHf(dir, { q4Trunk: true, ...(draft ? { draftPath: draft } : {}) });
    return qwen4Stream({ model, tokenizer, effort, thinks: Number(thinks), maxPixels: 400000, generate: draft ? { ...DRAFT, draftStep: Number(step) } : {}, onStats, onProgress });
}
