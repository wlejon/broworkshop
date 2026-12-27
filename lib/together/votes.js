// votes.js — everybody points at one of a few things, and one is taken: the one most
// point at. Where as many point at another nothing is taken yet: somebody changes over,
// or somebody lets chance decide. Nobody is overruled by a die they did not ask for.

/** Said in place of what one points at: let chance decide. It counts only while there is a tie. */
export const CHANCE = 9;

/**
 * @param {number[]} picks what each person who counts points at, or -1
 * @returns {null | { k: number } | { tied: number[] }} null while somebody has not pointed
 */
export function tally(picks) {
    if (!picks.length || picks.some((k) => k < 0)) return null;
    const count = new Map(); for (const k of picks) count.set(k, (count.get(k) || 0) + 1);
    const most = Math.max(...count.values()), tied = [...count.keys()].filter((k) => count.get(k) === most).sort((a, b) => a - b);
    return tied.length > 1 ? { tied } : { k: tied[0] };
}
/** For a page: what stands above the choice. `slow`: the names of those one waits for, as words. */
export const asking = (many, vote, mine, slow) => (many < 2 ? '' : vote && vote.tied ? 'You point at different ones: somebody changes over, or you let chance decide' : 'Everybody points at one, and the one most point at is taken' + (mine >= 0 && slow ? `. Waiting for ${slow}` : ''));
