// meant.js — what was asked of a thing written by hand that it cannot do as it
// is: a carpet to fly on that nobody can get on, a button that heeds no touch.
// Its looks tell nothing of that, so its maker is told in words, and how to mend it.
import { legsOf } from "/app/world/limbs.js";

const put = (id, does) => `: call put {id: '${id}', does: ${does}}, and no more`;
/** What can be wanted of it: the words for it, whether it does that, and what is said if it does not. */
const WISHES = [
    {
        asked: /\b(i|we|me|us) (can|could|may|will)?\s*(to )?(ride|drive|fly|sail|steer|pilot)\b|\b(let me|for me to|want to|like to) (ride|drive|fly|sail|steer|pilot)\b|\bflying (carpet|broom|broomstick|machine|car|saucer|chair|bed|sofa)\b|\b(rideable|drivable|driveable)\b/,
        does: ({ does }) => does.drives || does.carried || does.seats,
        // (What is said to fly is said to be flown.)
        says: ({ id, said, recipe }) => `they asked to ride it, and nobody can get on it${put(id, `{drives: {how: '${/\bfly|\bpilot/.test(said) ? 'fly' : /\bsail|\bboat|\bship/.test(said) ? 'sail' : recipe && legsOf(recipe) ? 'walk' : 'roll'}'}}`)}`,
    },
    {
        asked: /\b(trampoline|bouncy|bounce)\b/,
        does: ({ does }) => does.bounces,
        says: ({ id }) => `it throws nobody up who leaps on it${put(id, '{bounces: {high: 4}}')}`,
    },
    {
        asked: /\b(when|if|as|once) (i|we|you) (touch|press|push|pull|click|tap|poke|hit|strike|open|wind)\b/,
        does: ({ does, text }) => does.answers || does.plays || does.drives || does.casts?.touched || /['"`]touch['"`]/.test(text ?? ''),
        says: ({ id }) => `it heeds no touch: give it put {id: '${id}', does: {answers: {how}}} if it is to fall, swing, spin, open, light up or be launched, or else have its step() look for me.pressed === 'touch', which is so for one step when they press E at it`,
    },
    {
        asked: /\b(to|can|could) sit (down )?(on|in|at|around|round)\b|\bsit (on|in) it\b/,
        does: ({ does }) => does.seats || does.drives,
        says: ({ id, recipe }) => `nobody can sit on it${Object.values(recipe.spots ?? {}).some((s) => s.seat !== undefined) ? '' : ", and it has no places for it: give look() one for each, kit.spot('seat 1', [x, y of the ground there, z], {seat: how high over that they sit, yaw})"}${put(id, '{seats: {}}')}`,
        only: ({ recipe }) => recipe.makes?.length && !recipe.beast && !recipe.bird,
    },
    {
        asked: /\b(slide|zip ?(wire|line)|helter|chute)\b/,
        does: ({ recipe }) => recipe.slides?.length,
        says: () => 'nobody can slide down it: what they slide on must be made with kit.slide({line: [[x, y, z], ...] its top first}), outside any part',
        only: ({ recipe }) => recipe.makes?.length && !recipe.beast && !recipe.bird,
    },
    {
        asked: /\b(ladder|climb)\b/,
        does: ({ recipe }) => recipe.ladders?.length,
        says: () => 'nobody can climb it: its ladder must be made with kit.ladder({from, to}), outside any part',
        only: ({ recipe }) => recipe.makes?.length && !recipe.beast && !recipe.bird,
    },
];

/** What the thing `id` of `does`, code `text` and `recipe` lacks of what was `said`: a list of sentences, empty if nothing. */
export function lacks(said, { id, does, text, recipe }) {
    const it = { id, said: String(said ?? '').toLowerCase(), does: does ?? {}, text, recipe: recipe ?? {} };
    return WISHES.filter((w) => w.asked.test(it.said) && (!w.only || w.only(it)) && !w.does(it)).map((w) => w.says(it));
}
